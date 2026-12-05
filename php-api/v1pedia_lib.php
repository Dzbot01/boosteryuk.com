<?php
/** V1Pedia: kredensial hanya di server, hanya kategori yang diminta diterbitkan. */
if (!function_exists('array_is_list')) {
    function array_is_list(array $a) { return $a === [] || array_keys($a) === range(0, count($a) - 1); }
}
class V1Reject extends RuntimeException {}

function v1_config() {
    $file = __DIR__ . '/v1pedia_config.php';
    if (!is_file($file)) throw new RuntimeException('Konfigurasi layanan belum tersedia.');
    $V1PEDIA_API_ID = 0; $V1PEDIA_API_KEY = ''; $V1PEDIA_SECRET_KEY = '';
    require $file;
    if (!is_numeric($V1PEDIA_API_ID) || (int)$V1PEDIA_API_ID < 1 || !is_string($V1PEDIA_API_KEY) || trim($V1PEDIA_API_KEY) === '' || !is_string($V1PEDIA_SECRET_KEY) || trim($V1PEDIA_SECRET_KEY) === '') {
        throw new RuntimeException('Konfigurasi layanan belum lengkap.');
    }
    return ['api_id' => (int)$V1PEDIA_API_ID, 'api_key' => $V1PEDIA_API_KEY, 'secret_key' => $V1PEDIA_SECRET_KEY];
}

/** Tidak mengirim rahasia ke URL, mengikuti redirect, atau meneruskan error mentah. */
function v1_call($path, array $fields = [], &$diagnostic = null) {
    if (!in_array($path, ['services', 'order', 'status', 'refill', 'status_refill'], true)) throw new RuntimeException('Permintaan tidak valid.');
    if (is_array($diagnostic)) $diagnostic['tahap'] = 'konfigurasi';
    $post = array_merge($fields, v1_config());
    if (is_array($diagnostic)) $diagnostic['tahap'] = 'koneksi';
    $ch = curl_init('https://v1pedia.com/api/' . $path);
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query($post), CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_HTTPHEADER => ['Accept: application/json']]);
    if (is_array($diagnostic)) {
        curl_setopt($ch, CURLOPT_HEADERFUNCTION, function ($curl, $header) use (&$diagnostic) {
            try { v1_debug_header($diagnostic, $header); } catch (Throwable $ignored) { $diagnostic['diagnostik'] = 'gagal'; }
            return strlen($header);
        });
    }
    $raw = curl_exec($ch); $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if (is_array($diagnostic)) {
        $diagnostic['http'] = $status;
        $diagnostic['curl_errno'] = (int)curl_errno($ch);
        $diagnostic['tahap'] = 'respons';
        try { v1_debug_response($diagnostic, $raw); } catch (Throwable $ignored) { $diagnostic['diagnostik'] = 'gagal'; }
    }
    curl_close($ch);
    return v1_parse_response($raw, $status);
}

/** Pisahkan penolakan eksplisit dari timeout/respons ambigu. */
function v1_parse_response($raw, $status) {
    if ($raw === false || $status < 200 || $status >= 300) throw new RuntimeException('Layanan belum dapat dihubungi.');
    $parsed = json_decode((string)$raw, true);
    if (!is_array($parsed)) throw new RuntimeException('Respons layanan tidak dikenali.');
    if (($parsed['response'] ?? null) === false) throw new V1Reject('Permintaan ditolak layanan.');
    if (($parsed['response'] ?? null) !== true || !is_array($parsed['data'] ?? null)) throw new RuntimeException('Respons layanan tidak dikenali.');
    return $parsed['data'];
}

/** price adalah harga untuk `rate` unit; aplikasi memakai harga per 1.000. */
function v1_normalize_catalogue($rows) {
    if (!is_array($rows) || !array_is_list($rows)) throw new RuntimeException('Katalog layanan tidak valid.');
    $out = [];
    foreach ($rows as $row) {
        if (!is_array($row) || strcasecmp(trim((string)($row['category_name'] ?? '')), 'Mobile Legend Squad Verified') !== 0) continue;
        $id = (string)($row['id'] ?? ''); $name = trim((string)($row['service_name'] ?? ''));
        $type = trim((string)($row['type'] ?? ''));
        // Endpoint order yang didokumentasikan hanya mendukung target dan quantity.
        if (strcasecmp($type, 'Default') !== 0 || !preg_match('/^[1-9][0-9]{0,17}$/', $id) || $name === '') continue;
        if (!is_numeric($row['price'] ?? null) || !is_numeric($row['rate'] ?? null) || !is_numeric($row['min'] ?? null) || !is_numeric($row['max'] ?? null)) continue;
        $price = (float)$row['price']; $unit = (float)$row['rate']; $min = (int)$row['min']; $max = (int)$row['max'];
        if (!is_finite($price) || !is_finite($unit) || $price < 0 || $unit <= 0 || $min < 1 || $max < $min) continue;
        $perK = $price * 1000 / $unit;
        if (!is_finite($perK)) continue;
        $out[] = ['id' => $id, 'name' => $name, 'category' => trim((string)$row['category_name']), 'type' => 'Default',
            'rate' => $perK, 'min' => $min, 'max' => $max, 'refill' => ($row['refill'] ?? false) === true,
            'cancel' => ($row['cancel'] ?? false) === true, 'description' => (string)($row['description'] ?? '')];
    }
    return $out;
}
function v1_catalogue() { return v1_normalize_catalogue(v1_call('services')); }
function v1_validate_service($service, $qty) { return v1_find_service(v1_catalogue(), $service, $qty); }
function v1_find_service($catalogue, $service, $qty) {
    if (!preg_match('/^V1:([1-9][0-9]{0,17})$/', (string)$service, $m)) throw new RuntimeException('Layanan tidak valid.');
    foreach ($catalogue as $item) {
        if ($item['id'] !== $m[1]) continue;
        if ((int)$qty < $item['min'] || (int)$qty > $item['max']) throw new RuntimeException('Jumlah di luar batas layanan.');
        return $item;
    }
    throw new RuntimeException('Layanan tidak tersedia.');
}
