<?php
// Error diagnostik disimpan di server, bukan ditampilkan ke browser.
@ini_set('display_errors', '0');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
require_once __DIR__ . '/v1pedia_catalogue_log.php';
$diagnostic = ['tahap' => 'memuat_library'];
try {
    require_once __DIR__ . '/v1pedia_lib.php';
    $rows = v1_call('services', [], $diagnostic);
    $diagnostic['tahap'] = 'filter';
    try { v1_debug_catalogue($diagnostic, $rows); } catch (Throwable $ignored) { $diagnostic['diagnostik'] = 'gagal'; }
    $services = v1_normalize_catalogue($rows);
    $diagnostic['diterima'] = count($services);
    $diagnostic['tahap'] = 'selesai';
    try { v1_debug_write($diagnostic); } catch (Throwable $ignored) { error_log('V1Pedia: log privat tidak dapat ditulis.'); }
    echo json_encode(['ok' => true, 'services' => $services]);
} catch (Throwable $e) {
    $diagnostic['gagal'] = $e instanceof V1Reject ? 'ditolak_provider' : 'kesalahan';
    if (($diagnostic['tahap'] ?? '') === 'konfigurasi') {
        $diagnostic['konfigurasi'] = !is_file(__DIR__ . '/v1pedia_config.php') ? 'file_tidak_ada' :
            ($e->getMessage() === 'Konfigurasi layanan belum lengkap.' ? 'tidak_lengkap' : 'gagal_dimuat');
    }
    try { v1_debug_write($diagnostic); } catch (Throwable $ignored) { error_log('V1Pedia: log privat tidak dapat ditulis.'); }
    http_response_code(503); echo json_encode(['ok' => false, 'message' => 'Katalog tambahan belum tersedia.']);
}
