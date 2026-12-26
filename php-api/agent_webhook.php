<?php
/**
 * agent_webhook.php — Callback server-to-server dari bot/server.js di VPS bot.
 * Upload ke: https://boosteryuk.com/api/agent_webhook.php
 *
 * POST JSON { event: 'linked'|'expired', orderId }
 * Header   x-agent-token: <sama dengan AGENT_TOKEN / agent_config.php>
 *
 *   linked  → riwayat_pesanan.status = 'selesai' (agent_lifecycle.php → agent_mark_linked)
 *   expired → status = 'batal' + saldo user dikembalikan (agent_refund_expired)
 *
 * Dijalankan otomatis oleh VPS saat WhatsApp tertaut atau batas 10 menit pairing habis,
 * sehingga tidak bergantung pada user membuka halaman pairing / Agen AI Saya.
 * Idempoten: pemanggilan ulang tidak mengubah status/refund dua kali.
 */
header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Methods: POST');
error_reporting(0);
ob_start();

function wh_reply($data, $code = 200) {
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    echo json_encode($data);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') wh_reply(['ok' => false, 'message' => 'Gunakan POST'], 405);

foreach (['configdb.php', 'riwayat_schema.php', 'agent_vps.php', 'agent_lifecycle.php'] as $lib) {
    if (!is_file(__DIR__ . '/' . $lib)) wh_reply(['ok' => false, 'message' => "File $lib belum di-upload ke /api hosting."], 502);
}
require 'configdb.php';
require_once __DIR__ . '/riwayat_schema.php';
require_once __DIR__ . '/agent_vps.php';
require_once __DIR__ . '/agent_lifecycle.php';
if (isset($conn) && $conn instanceof mysqli) $conn->set_charset('utf8mb4');

$cfg = agent_vps_credentials();
$token = (string)($cfg['token'] ?? '');
$given = (string)($_SERVER['HTTP_X_AGENT_TOKEN'] ?? '');
if ($token === '' || !hash_equals($token, $given)) wh_reply(['ok' => false, 'message' => 'Token tidak valid'], 401);

$in = json_decode(file_get_contents('php://input'), true) ?: [];
$event = (string)($in['event'] ?? '');
$orderId = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($in['orderId'] ?? ''));
if (!in_array($event, ['linked', 'expired'], true) || $orderId === '') {
    wh_reply(['ok' => false, 'message' => 'event / orderId tidak valid'], 400);
}

$st = $conn->prepare("SELECT user_id FROM riwayat_pesanan WHERE order_id = ? AND (order_type = 'agent_ai' OR service_name LIKE 'Agen AI%') LIMIT 1");
$st->bind_param('s', $orderId);
$st->execute();
$uid = $st->get_result()->fetch_assoc()['user_id'] ?? null;
$st->close();
if (!$uid) wh_reply(['ok' => true, 'message' => 'Order tidak ditemukan (diabaikan)']);
$uid = (int)$uid;

if ($event === 'linked') {
    $changed = agent_mark_linked($conn, $orderId, $uid);
    wh_reply(['ok' => true, 'event' => 'linked', 'orderId' => $orderId, 'completed' => (bool)$changed]);
}

$refund = agent_refund_expired($conn, $orderId, $uid);
wh_reply([
    'ok' => true, 'event' => 'expired', 'orderId' => $orderId,
    'refunded' => (bool)$refund['refunded'], 'amount' => (float)($refund['amount'] ?? 0),
]);
