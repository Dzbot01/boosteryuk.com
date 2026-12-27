<?php
/**
 * pending_order.php — endpoint BARU khusus pesanan ber-ID slug PENDING.
 * POST {token, id, status: 'proses'|'batal'|'cenceled'}
 * Hanya admin; status 'batal' otomatis me-refund saldo sebesar harga pesanan saat order.
 * Tidak mengubah admin_data.php / action order_status yang sudah ada.
 */
ob_start();
ini_set('display_errors', 0);
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
function pm_out($d, $code = 200) {
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') pm_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);

require __DIR__ . '/configdb.php';
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/pending_order_lib.php';
if (isset($conn) && $conn instanceof mysqli) $conn->set_charset('utf8mb4');

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) pm_out(['ok' => false, 'message' => 'Body JSON tidak valid.'], 400);

$adminId = cp_require_admin($conn, (string)($in['token'] ?? ''), function ($msg, $code) {
    pm_out(['ok' => false, 'message' => $msg], (int)$code);
});

try {
    $res = pm_order_action($conn, (int)($in['id'] ?? 0), (string)($in['status'] ?? ''), $adminId);
    pm_out($res, $res['ok'] ? 200 : 400);
} catch (Throwable $e) {
    error_log('pending_order.php: ' . $e->getMessage());
    pm_out(['ok' => false, 'message' => 'Gagal memproses permintaan.'], 500);
}
