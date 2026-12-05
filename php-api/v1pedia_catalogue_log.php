<?php
/** Log diagnostik katalog: angka/label tetap saja, tanpa respons mentah atau kredensial. */
/** Simpan indikator tetap, bukan header, ray ID, cookie, URL, atau respons mentah. */
function v1_debug_header(&$diag, $header) {
    $pos = strpos($header, ':');
    if ($pos === false) return;
    $name = strtolower(trim(substr($header, 0, $pos)));
    $value = strtolower(trim(substr($header, $pos + 1)));
    if ($name === 'server' && $value === 'cloudflare') $diag['server_cloudflare'] = 'ya';
    if ($name === 'cf-ray' && $value !== '') $diag['cf_ray'] = 'ada';
    if ($name === 'cf-mitigated' && $value === 'challenge') $diag['cf_mitigated'] = 'challenge';
    if ($name === 'content-type') {
        $type = trim(explode(';', $value, 2)[0]);
        $diag['content_type'] = $type === 'text/html' ? 'html' : ($type === 'application/json' ? 'json' : 'lain');
    }
}
function v1_debug_response(&$diag, $raw) {
    if ($raw === false) { $diag['json'] = 'tidak_ada'; return; }
    // Hanya tanda tetap; jangan simpan potongan halaman yang bisa berisi data rahasia.
    $sample = substr((string)$raw, 0, 262144);
    if (preg_match('/^\s*<(?:!doctype\s+html|html)(?:\s|>)/i', $sample)) $diag['body_format'] = 'html';
    if (stripos($sample, '__cf_chl_') !== false || stripos($sample, 'challenges.cloudflare.com') !== false) $diag['cf_challenge_body'] = 'ada';
    $decoded = json_decode((string)$raw, true);
    if (json_last_error() !== JSON_ERROR_NONE) { $diag['json'] = 'tidak_valid'; return; }
    if (!is_array($decoded)) { $diag['json'] = 'bukan_objek'; return; }
    $diag['json'] = 'valid';
    $response = $decoded['response'] ?? null;
    $diag['response'] = $response === true ? 'true' : ($response === false ? 'false' : 'lain_atau_tidak_ada');
    if ($response === false) {
        $message = is_string($decoded['message'] ?? null) ? strtolower($decoded['message']) : '';
        if (strpos($message, 'ip') !== false) $diag['penolakan'] = 'ip';
        elseif (strpos($message, 'key') !== false || strpos($message, 'auth') !== false || strpos($message, 'credential') !== false) $diag['penolakan'] = 'autentikasi';
        elseif (strpos($message, 'limit') !== false || strpos($message, 'too many') !== false) $diag['penolakan'] = 'batas';
        else $diag['penolakan'] = 'lain_atau_tidak_diketahui';
    }
    $data = $decoded['data'] ?? null;
    $diag['data'] = !is_array($data) ? 'bukan_array' : (array_is_list($data) ? 'list' : 'objek');
}
function v1_debug_catalogue(&$diag, $rows) {
    if (!is_array($rows) || !array_is_list($rows)) { $diag['katalog'] = 'bukan_list'; return; }
    $diag['total'] = count($rows);
    $diag['baris_objek'] = 0; $diag['ada_category_name'] = 0; $diag['ada_category'] = 0;
    $diag['kategori_tepat'] = 0; $diag['kategori_legends'] = 0; $diag['kategori_mirip'] = 0;
    $diag['tipe_default'] = 0; $diag['tipe_lain_atau_kosong'] = 0;
    $diag['gagal_id_nama'] = 0; $diag['gagal_angka'] = 0; $diag['gagal_batas'] = 0;
    foreach ($rows as $row) {
        if (!is_array($row)) continue;
        $diag['baris_objek']++;
        if (isset($row['category_name'])) $diag['ada_category_name']++;
        if (isset($row['category'])) $diag['ada_category']++;
        $category = is_string($row['category_name'] ?? null) ? trim($row['category_name']) : '';
        if (strcasecmp($category, 'Mobile Legends Squad Verified') === 0) $diag['kategori_legends']++;
        if (stripos($category, 'mobile legend') !== false && stripos($category, 'squad') !== false) $diag['kategori_mirip']++;
        if (strcasecmp($category, 'Mobile Legend Squad Verified') !== 0) continue;
        $diag['kategori_tepat']++;
        if (!is_string($row['type'] ?? null) || strcasecmp(trim($row['type']), 'Default') !== 0) { $diag['tipe_lain_atau_kosong']++; continue; }
        $diag['tipe_default']++;
        $id = is_scalar($row['id'] ?? null) ? (string)$row['id'] : '';
        $name = is_string($row['service_name'] ?? null) ? trim($row['service_name']) : '';
        if (!preg_match('/^[1-9][0-9]{0,17}$/', $id) || $name === '') { $diag['gagal_id_nama']++; continue; }
        if (!is_numeric($row['price'] ?? null) || !is_numeric($row['rate'] ?? null) || !is_numeric($row['min'] ?? null) || !is_numeric($row['max'] ?? null)) { $diag['gagal_angka']++; continue; }
        $price = (float)$row['price']; $unit = (float)$row['rate']; $min = (int)$row['min']; $max = (int)$row['max'];
        if (!is_finite($price) || !is_finite($unit) || $price < 0 || $unit <= 0 || $min < 1 || $max < $min || !is_finite($price * 1000 / $unit)) $diag['gagal_batas']++;
    }
}
/** File PHP hanya berisi angka/label yang diizinkan dan berhenti saat dibuka lewat web. */
function v1_debug_write($diag) {
    $allowed = [
        'percobaan_format' => ['form','json'],
        'tahap' => ['memuat_library','konfigurasi','koneksi','respons','filter','selesai'],
        'gagal' => ['ditolak_provider','kesalahan'], 'konfigurasi' => ['file_tidak_ada','tidak_lengkap','gagal_dimuat'],
        'json' => ['tidak_ada','tidak_valid','bukan_objek','valid'], 'response' => ['true','false','lain_atau_tidak_ada'],
        'penolakan' => ['ip','autentikasi','batas','lain_atau_tidak_diketahui'], 'data' => ['bukan_array','list','objek'],
        'katalog' => ['bukan_list'], 'diagnostik' => ['gagal'],
        'server_cloudflare' => ['ya'], 'cf_ray' => ['ada'], 'cf_mitigated' => ['challenge'],
        'content_type' => ['html','json','lain'], 'body_format' => ['html'], 'cf_challenge_body' => ['ada'],
    ];
    $numbers = ['http','curl_errno','total','baris_objek','ada_category_name','ada_category','kategori_tepat',
        'kategori_legends','kategori_mirip','tipe_default','tipe_lain_atau_kosong','gagal_id_nama','gagal_angka','gagal_batas','diterima'];
    $safe = ['waktu_utc' => gmdate('c')];
    foreach ($allowed as $key => $values) {
        if (isset($diag[$key]) && in_array($diag[$key], $values, true)) $safe[$key] = $diag[$key];
    }
    foreach ($numbers as $key) {
        if (isset($diag[$key]) && is_int($diag[$key]) && $diag[$key] >= 0 && $diag[$key] <= 1000000000) $safe[$key] = $diag[$key];
    }
    $line = json_encode($safe, JSON_UNESCAPED_SLASHES);
    if ($line === false) return false;
    $guard = "<?php http_response_code(404); exit; ?>\n";
    $file = __DIR__ . '/v1pedia_catalogue_debug.php';
    if (is_link($file)) return false;
    $handle = @fopen($file, 'c+');
    if (!$handle) { error_log('V1Pedia: file log katalog tidak dapat ditulis.'); return false; }
    @chmod($file, 0600);
    $ok = false;
    if (@flock($handle, LOCK_EX)) {
        $size = fstat($handle)['size'] ?? 0;
        if ($size === 0) {
            if (fwrite($handle, $guard) !== strlen($guard)) { flock($handle, LOCK_UN); fclose($handle); return false; }
        } else {
            rewind($handle);
            if (fread($handle, strlen($guard)) !== $guard) { flock($handle, LOCK_UN); fclose($handle); return false; }
        }
        if ($size >= 262144) {
            if (!ftruncate($handle, 0)) { flock($handle, LOCK_UN); fclose($handle); return false; }
            rewind($handle);
            if (fwrite($handle, $guard) !== strlen($guard)) { flock($handle, LOCK_UN); fclose($handle); return false; }
        }
        fseek($handle, 0, SEEK_END);
        $ok = fwrite($handle, $line . "\n") === strlen($line) + 1;
        flock($handle, LOCK_UN);
    }
    fclose($handle);
    return $ok;
}
