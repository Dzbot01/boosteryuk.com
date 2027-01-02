<?php
/**
 * emeterai_webhook.php — catat event emeterai.stamped / emeterai.failed.
 *
 * Worker https://app.boosteryuk.com/api/emeterai-webhook memverifikasi
 * X-Resmi-Signature (HMAC-SHA256 atas body mentah dengan RESMI_WEBHOOK_SECRET)
 * sebelum meneruskan event ke file ini bersama X-Emeterai-Gateway-Key.
 * Pemrosesan idempoten berdasarkan data.id (job id), karena Resmi.ID dapat
 * mengirim event yang sama lebih dari sekali.
 */
ob_start();
ini_set('display_errors', '0');
error_reporting(0);
date_default_timezone_set('Asia/Jakarta');
header('Content-Type: application/json; charset=utf-8');
set_exception_handler(function ($e) {
    error_log('emeterai webhook: ' . $e->getMessage());
    em_json_out(['ok' => false, 'message' => 'Webhook gagal diproses.'], 500);
});

require __DIR__ . '/configdb.php';
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/rekber_lib.php';
require_once __DIR__ . '/emeterai_lib.php';
if (isset($conn) && $conn instanceof mysqli) {
    $conn->set_charset('utf8mb4');
    $conn->query("SET time_zone = '+07:00'");
}

$provided = trim((string)($_SERVER['HTTP_X_EMETERAI_GATEWAY_KEY'] ?? ''));
$expected = em_worker_key(false);
if ($expected === '' || $provided === '' || !hash_equals($expected, $provided)) {
    em_json_out(['ok' => false, 'message' => 'Kunci gateway tidak valid.'], 403);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') em_json_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);

$raw = file_get_contents('php://input');
$in = json_decode((string)$raw, true);
if (!is_array($in) || !is_array($in['data'] ?? null)) em_json_out(['ok' => false, 'message' => 'Body tidak valid.'], 400);
$event = (string)($in['event'] ?? '');
$job = $in['data'];
$jobId = trim((string)($job['id'] ?? ''));
if ($jobId === '' || !in_array($event, ['emeterai.stamped', 'emeterai.failed'], true)) {
    em_json_out(['ok' => true, 'ignored' => true]);
}

$mode = strtolower((string)($job['mode'] ?? '')) === 'test' ? 'test' : 'live';
$status = (string)($job['status'] ?? ($event === 'emeterai.stamped' ? 'stamped' : 'failed'));
$serial = trim((string)($job['serial_number'] ?? ''));
$docNumber = trim((string)($job['document_number'] ?? ''));
$externalRef = trim((string)($job['external_ref'] ?? ''));
$err = is_array($job['error'] ?? null) ? (string)(($job['error']['code'] ?? '') . ' ' . ($job['error']['message'] ?? '')) : '';

rk_schema($conn);
$conn->query("CREATE TABLE IF NOT EXISTS rekber_emeterai_jobs (
    job_id VARCHAR(80) NOT NULL PRIMARY KEY,
    mode VARCHAR(10) NOT NULL,
    status VARCHAR(24) NOT NULL,
    serial_number VARCHAR(100) NULL,
    document_number VARCHAR(120) NULL,
    external_ref VARCHAR(120) NULL,
    error_message TEXT NULL,
    price_idr INT NULL,
    charged TINYINT(1) NULL,
    refunded TINYINT(1) NULL,
    raw_json TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_rem_mode (mode, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

$st = cp_q($conn,
    'INSERT INTO rekber_emeterai_jobs (job_id,mode,status,serial_number,document_number,external_ref,error_message,price_idr,charged,refunded,raw_json)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE status=VALUES(status), serial_number=VALUES(serial_number), error_message=VALUES(error_message),
       price_idr=VALUES(price_idr), charged=VALUES(charged), refunded=VALUES(refunded), raw_json=VALUES(raw_json)',
    'sssssssiiis',
    substr($jobId, 0, 80), substr($mode, 0, 10), substr($status, 0, 24), substr($serial, 0, 100),
    substr($docNumber, 0, 120), substr($externalRef, 0, 120), mb_substr($err, 0, 500),
    isset($job['price_idr']) ? (int)$job['price_idr'] : null,
    isset($job['charged']) ? (int)!empty($job['charged']) : null,
    isset($job['refunded']) ? (int)!empty($job['refunded']) : null,
    mb_substr((string)$raw, 0, 60000)
);
if ($st === false) {
    error_log('emeterai webhook insert gagal: ' . $conn->error);
    em_json_out(['ok' => false, 'message' => 'Gagal menyimpan event.'], 500);
}
$st->close();

// Event mode TEST tidak boleh mengubah data room produksi.
if ($mode === 'live' && $externalRef !== '' && in_array($status, ['stamped', 'failed'], true)) {
    $room = rk_row($conn, $externalRef);
    if ($room) {
        cp_q($conn, 'UPDATE rekber_rooms SET emeterai_job_id=?, emeterai_status=?, emeterai_serial_number=?, emeterai_mode=?, updated_at=NOW() WHERE id=?',
            'sssss', substr($jobId, 0, 80), substr($status, 0, 24), substr($serial, 0, 100), 'live', $externalRef)->close();
    }
}

em_json_out(['ok' => true, 'job_id' => $jobId, 'status' => $status, 'mode' => $mode]);
