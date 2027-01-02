<?php
/**
 * emeterai.php — endpoint KHUSUS ADMIN untuk pengujian e-Meterai mode TEST.
 *
 * Mode test (dk_test_, gratis, simulasi tidak sah secara hukum HANYA boleh
 * dijalankan dari halaman uji di admin panel (/admin/emeterai-test). Endpoint
 * ini memaksa test=true dan memakai RESMI_TEST_GATEWAY_KEY; peran admin
 * diverifikasi langsung dari tabel users di database.
 *
 * POST {token, action, ...}:
 *   ping            : status konfigurasi Worker (termasuk ketersediaan kunci test)
 *   info            : GET /emeterai/info (harga, saldo, scopes)
 *   document_types  : GET /emeterai/document-types (nama resmi Peruri)
 *   sample_pdf      : hasilkan PDF contoh untuk langsung diuji
 *   submit          : {pdf_base64, document_number, document_type, corner, page} → POST /emeterai
 *   status          : {id} → GET /emeterai/{id}
 *   file            : {id} → GET /emeterai/{id}/file (pdf_base64)
 *   stamp           : submit + polling + unduh PDF bermeterai sekaligus
 */
ob_start();
ini_set('display_errors', '0');
error_reporting(0);
date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
// em_json_out() didefinisikan di emeterai_lib.php — wajib dimuat SEBELUM pengecekan
// method, kalau tidak GET/OPTIONS akan fatal "Call to undefined function em_json_out()".
require_once __DIR__ . '/emeterai_lib.php';
function em_endpoint_out($data, $code = 200) { em_json_out($data, $code); }
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') em_endpoint_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);
set_exception_handler(function ($e) {
    error_log('emeterai admin: ' . $e->getMessage());
    $http = $e instanceof EmApiException ? $e->http : 500;
    // Endpoint ini khusus admin: tampilkan pesan error asli agar ParseError/TypeError
    // (mis. emeterai_config.php rusak atau ekstensi cURL mati) tidak tertelan fallback.
    $msg = $e instanceof EmApiException
        ? em_friendly_error($e)
        : ('Kesalahan PHP e-Meterai: ' . mb_substr((string)$e->getMessage(), 0, 240));
    em_endpoint_out(['ok' => false, 'message' => $msg, 'code' => $e instanceof EmApiException ? $e->code : ''], $http >= 400 && $http < 600 ? $http : 500);
});

require __DIR__ . '/configdb.php';
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/rekber_lib.php';
// rekber_pdf_lib.php hanya diperlukan untuk action sample_pdf; dimuat malas agar
// ping/info/document_types/stamp tetap berjalan walau file PDF Rekber belum di-upload.
if (isset($conn) && $conn instanceof mysqli) {
    $conn->set_charset('utf8mb4');
    $conn->query("SET time_zone = '+07:00'");
}
rk_schema($conn);

$raw = file_get_contents('php://input');
$in = json_decode((string)$raw, true);
if (!is_array($in) || strlen((string)$raw) > 40 * 1024 * 1024) em_endpoint_out(['ok' => false, 'message' => 'Data tidak valid.'], 400);
$uid = cp_require_admin($conn, (string)($in['token'] ?? ''), function ($msg, $code) {
    em_endpoint_out(['ok' => false, 'message' => $msg], $code);
});
$action = (string)($in['action'] ?? '');
if (isset($in['mode']) && strtolower((string)$in['mode']) !== 'test') {
    em_endpoint_out(['ok' => false, 'message' => 'Endpoint ini hanya untuk mode test; mode live dipakai otomatis saat pembuatan dokumen resmi Rekber.'], 400);
}

/** Pastikan job yang dilihat admin benar-benar job mode test. */
function em_assert_test_job($job, $label = 'Job') {
    if (is_array($job) && isset($job['mode']) && $job['mode'] !== 'test') {
        throw new EmApiException($label . ' bukan job mode test; akses ditolak di halaman uji admin.', 403, 'LIVE_MODE_BLOCKED');
    }
    return $job;
}

function em_admin_pdf($in) {
    $b64 = (string)($in['pdf_base64'] ?? '');
    if ($b64 === '' || strlen($b64) > 36 * 1024 * 1024) throw new EmApiException('Unggah berkas PDF (maks. 25 MB).', 422, 'file_required');
    $pdf = base64_decode($b64, true);
    if ($pdf === false || substr($pdf, 0, 5) !== '%PDF-') throw new EmApiException('Berkas bukan PDF yang valid.', 422, 'invalid_pdf');
    return $pdf;
}

switch ($action) {
    case 'ping':
        em_endpoint_out(['ok' => true] + em_ping(true));
    case 'info':
        em_endpoint_out(['ok' => true, 'mode' => 'test'] + em_info(true));
    case 'document_types':
        em_endpoint_out(['ok' => true, 'mode' => 'test'] + em_document_types(true));
    case 'sample_pdf': {
        require_once __DIR__ . '/rekber_pdf_lib.php';
        $room = [
            'id' => 'TEST-' . date('Ymd-His'),
            'seller_name' => 'Penjual Contoh Boosteryuk',
            'buyer_name' => 'Pembeli Contoh Boosteryuk',
            'item_name' => 'Contoh Barang/Item Uji e-Meterai',
            'item_price' => 250000,
            'service_fee' => 5000,
            'meterai_fee' => 15000,
            'with_meterai' => 1,
            'paid_at' => date('Y-m-d H:i:s'),
            'created_at' => date('Y-m-d H:i:s'),
        ];
        em_endpoint_out([
            'ok' => true,
            'mode' => 'test',
            'document_number' => 'RK-TEST-' . date('Ymd-His'),
            'document_type' => (string)em_cfg()['document_type'],
            'pdf_base64' => base64_encode(rk_build_document_pdf($room)),
        ]);
    }
    case 'submit': {
        $pdf = em_admin_pdf($in);
        $fields = [
            'document_type' => trim((string)($in['document_type'] ?? em_cfg()['document_type'])),
            'document_number' => trim((string)($in['document_number'] ?? ('RK-TEST-' . date('Ymd-His')))),
            'page' => max(1, (int)($in['page'] ?? 1)),
            'corner' => (string)($in['corner'] ?? em_cfg()['corner']),
            'external_ref' => trim((string)($in['external_ref'] ?? 'ADMIN-TEST-' . $uid)),
            'filename' => 'dokumen-uji.pdf',
        ];
        $r = em_submit_multipart($pdf, $fields, true, (string)($in['idempotency_key'] ?? $fields['document_number']), null);
        $job = em_assert_test_job($r['data'] ?? []);
        em_endpoint_out(['ok' => true, 'mode' => 'test', 'replay' => !empty($r['replay']), 'job' => $job]);
    }
    case 'status': {
        $id = trim((string)($in['id'] ?? ''));
        if ($id === '') em_endpoint_out(['ok' => false, 'message' => 'id wajib diisi.'], 400);
        $r = em_status($id, true);
        em_endpoint_out(['ok' => true, 'mode' => 'test', 'job' => em_assert_test_job($r['data'] ?? [], 'Job')]);
    }
    case 'file': {
        $id = trim((string)($in['id'] ?? ''));
        if ($id === '') em_endpoint_out(['ok' => false, 'message' => 'id wajib diisi.'], 400);
        $r = em_file($id, true);
        em_endpoint_out([
            'ok' => true,
            'mode' => 'test',
            'filename' => 'dokumen-uji-bermeterai.pdf',
            'pdf_base64' => $r['pdf_base64'] ?? '',
            'size_bytes' => $r['size_bytes'] ?? 0,
        ]);
    }
    case 'stamp': {
        $pdf = em_admin_pdf($in);
        $docNumber = trim((string)($in['document_number'] ?? ('RK-TEST-' . date('Ymd-His'))));
        $r = em_stamp_pdf($pdf, $docNumber, [
            'test' => true,
            'document_type' => trim((string)($in['document_type'] ?? em_cfg()['document_type'])),
            'corner' => (string)($in['corner'] ?? em_cfg()['corner']),
            'page' => max(1, (int)($in['page'] ?? 1)),
            'external_ref' => trim((string)($in['external_ref'] ?? 'ADMIN-TEST-' . $uid)),
            'idempotency_key' => (string)($in['idempotency_key'] ?? $docNumber),
        ]);
        $job = em_assert_test_job($r['job'] ?? [], 'Job');
        em_endpoint_out([
            'ok' => true,
            'mode' => 'test',
            'pending' => !empty($r['pending']),
            'job' => $job,
            'filename' => 'dokumen-uji-bermeterai.pdf',
            'pdf_base64' => $r['pdf_base64'] ?? '',
        ]);
    }
    default:
        em_endpoint_out(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}
