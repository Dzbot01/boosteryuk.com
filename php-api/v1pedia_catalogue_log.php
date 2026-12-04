<?php
/** Log diagnostik katalog: angka/label tetap saja, tanpa respons mentah atau kredensial. */
function v1_debug_response(&$diag, $raw) {
    if ($raw === false) { $diag['json'] = 'tidak_ada'; return; }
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
        if (strcasecmp($category, 'Mobile Legends Squad Verifed') === 0) $diag['kategori_legends']++;
        if (stripos($category, 'mobile legend') !== false && stripos($category, 'squad') !== false) $diag['kategori_mirip']++;
        if (strcasecmp($category, 'Mobile Legend Squad Verifed') !== 0) continue;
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
/** Jangan menyimpan log di dalam document root atau mencetak isi gagal tulis ke klien. */
function v1_debug_write($diag) {
    $configuredRoot = (string)($_SERVER['DOCUMENT_ROOT'] ?? '');
    $root = $configuredRoot !== '' ? realpath($configuredRoot) : false;
    if (!$root || $root === DIRECTORY_SEPARATOR) { error_log('V1Pedia: document root tidak tersedia; log katalog tidak ditulis.'); return false; }
    $parent = dirname($root);
    if ($parent === $root) return false;
    $dir = $parent . '/v1pedia-private-logs';
    if (is_link($dir)) return false;
    if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir)) {
        error_log('V1Pedia: direktori log privat tidak dapat dibuat.'); return false;
    }
    $realDir = realpath($dir);
    if (!$realDir || $realDir === $root || strpos($realDir . '/', $root . '/') === 0) return false;
    $file = $realDir . '/catalogue.log';
    if (is_link($file)) return false;
    $handle = @fopen($file, 'c');
    if (!$handle) { error_log('V1Pedia: log privat tidak dapat ditulis.'); return false; }
    @chmod($file, 0600);
    $ok = false;
    if (flock($handle, LOCK_EX)) {
        $size = fstat($handle)['size'] ?? 0;
        if ($size >= 262144) { ftruncate($handle, 0); rewind($handle); }
        else fseek($handle, 0, SEEK_END);
        $line = json_encode(['waktu_utc' => gmdate('c')] + $diag, JSON_UNESCAPED_SLASHES);
        if ($line !== false) $ok = fwrite($handle, $line . "\n") !== false;
        flock($handle, LOCK_UN);
    }
    fclose($handle);
    return $ok;
}
