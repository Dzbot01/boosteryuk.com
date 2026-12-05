<?php
/** Uji satu kali untuk katalog. Aktif hanya bila file pemicu sudah diunggah admin. */
@ini_set('display_errors', '0');
header('Cache-Control: no-store');
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') { http_response_code(404); exit; }
$flag = __DIR__ . '/v1pedia_probe_once.php';
if (is_link($flag)) { http_response_code(404); exit; }
$handle = @fopen($flag, 'r');
if (!$handle) { http_response_code(404); exit; }
$armed = false;
if (@flock($handle, LOCK_EX)) {
    $expected = "<?php http_response_code(404); exit; ?>\n";
    $content = stream_get_contents($handle, strlen($expected) + 1);
    if ($content === $expected && !is_link($flag)) $armed = @unlink($flag);
    flock($handle, LOCK_UN);
}
fclose($handle);
if (!$armed) { http_response_code(404); exit; }

require_once __DIR__ . '/v1pedia_catalogue_log.php';
require_once __DIR__ . '/v1pedia_lib.php';

/** Percobaan JSON hanya untuk services: tidak digunakan oleh order/status/refill. */
function v1_probe_json(&$diagnostic) {
    $diagnostic['tahap'] = 'konfigurasi';
    $body = json_encode(v1_config());
    if ($body === false) throw new RuntimeException('Body tidak dapat dibuat.');
    $diagnostic['tahap'] = 'koneksi';
    $ch = curl_init('https://v1pedia.com/api/services');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_HTTPHEADER => ['Accept: application/json', 'Content-Type: application/json'],
        CURLOPT_HEADERFUNCTION => function ($curl, $header) use (&$diagnostic) {
            try { v1_debug_header($diagnostic, $header); } catch (Throwable $ignored) { $diagnostic['diagnostik'] = 'gagal'; }
            return strlen($header);
        }]);
    $raw = curl_exec($ch); $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $diagnostic['http'] = $status; $diagnostic['curl_errno'] = (int)curl_errno($ch); $diagnostic['tahap'] = 'respons';
    try { v1_debug_response($diagnostic, $raw); } catch (Throwable $ignored) { $diagnostic['diagnostik'] = 'gagal'; }
    curl_close($ch);
    return v1_parse_response($raw, $status);
}
foreach (['form', 'json'] as $format) {
    $diagnostic = ['tahap' => 'konfigurasi', 'percobaan_format' => $format];
    try {
        $rows = $format === 'form' ? v1_call('services', [], $diagnostic) : v1_probe_json($diagnostic);
        $diagnostic['tahap'] = 'filter';
        try { v1_debug_catalogue($diagnostic, $rows); } catch (Throwable $ignored) { $diagnostic['diagnostik'] = 'gagal'; }
        $services = v1_normalize_catalogue($rows);
        $diagnostic['diterima'] = count($services); $diagnostic['tahap'] = 'selesai';
    } catch (Throwable $e) {
        $diagnostic['gagal'] = $e instanceof V1Reject ? 'ditolak_provider' : 'kesalahan';
        if (($diagnostic['tahap'] ?? '') === 'konfigurasi') {
            $diagnostic['konfigurasi'] = !is_file(__DIR__ . '/v1pedia_config.php') ? 'file_tidak_ada' :
                ($e->getMessage() === 'Konfigurasi layanan belum lengkap.' ? 'tidak_lengkap' : 'gagal_dimuat');
        }
    }
    try { v1_debug_write($diagnostic); } catch (Throwable $ignored) { error_log('V1Pedia: log uji tidak dapat ditulis.'); }
}
http_response_code(204);
