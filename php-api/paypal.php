<?php
/**
 * paypal.php — endpoint deposit PayPal (Orders v2, intent CAPTURE).
 *
 * Amplop respon sengaja disamakan dengan deposit.php
 * ({ok,invoice,server_time}) supaya satu invoice PayPal tersimpan di
 * deposit_invoices dan ikut tampil di /riwayat-deposit.
 *
 * Aksi:
 *   ping   → apakah PayPal sudah dikonfigurasi + kurs/batas nominal
 *   create → reservasi invoice (satu deposit aktif per akun) lalu
 *            POST /v2/checkout/orders
 *   detail → invoice tersimpan (tanpa memanggil PayPal)
 *   status → GET order, capture bila APPROVED, kredit saldo bila COMPLETED
 *   cancel → batal lokal setelah jendela 10 menit (fail closed: status
 *            live dibaca dulu)
 *
 * Webhook: paypal_webhook.php (PAYMENT.CAPTURE.COMPLETED).
 */
ob_start();
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
function pp_out($data, $code = 200) { while (ob_get_level()) ob_end_clean(); http_response_code($code); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;
if ($_SERVER['REQUEST_METHOD'] !== 'POST') pp_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);
set_exception_handler(function ($e) { error_log('paypal: ' . $e->getMessage()); pp_out(['ok' => false, 'message' => 'Layanan deposit PayPal belum siap. Hubungi admin.'], 500); });
require __DIR__ . '/configdb.php';
require_once __DIR__ . '/deposit_invoice_lib.php';
require_once __DIR__ . '/paypal_lib.php';
$raw = file_get_contents('php://input');
$in = json_decode($raw, true);
if (!is_array($in) || strlen($raw) > 10000) pp_out(['ok' => false, 'message' => 'Data tidak valid.'], 400);
$cfg = pp_cfg();
$action = (string)($in['action'] ?? '');
if ($action === 'ping') {
    pp_out(['ok' => true, 'active' => pp_configured($cfg), 'mode' => $cfg['mode'], 'currency' => $cfg['currency'],
        'idr_rate' => $cfg['idr_rate'], 'min_amount' => $cfg['min_amount'], 'max_amount' => $cfg['max_amount']]);
}
$uid = (int)cp_user_id($conn, $in['token'] ?? '');
if (!$uid) pp_out(['ok' => false, 'message' => 'Silakan login ulang.'], 401);
try {
    di_ready($conn);
    di_expire_user($conn, $uid);
    pp_release_stale($conn, $uid); // slot CREATING tanpa order tidak boleh mengunci akun
    if ($action === 'create') {
        if (!function_exists('curl_init')) throw new Exception('Ekstensi cURL server diperlukan.');
        if (!pp_configured($cfg)) throw new Exception(pp_use_worker($cfg)
            ? 'Deposit PayPal belum aktif: secret Worker (PAYPAL_CLIENT_ID / PAYPAL_SECRET) belum diisi.'
            : 'Deposit PayPal belum diaktifkan di server. Isi paypal_config.php atau worker_key.');
        $nominal = filter_var($in['amount'] ?? null, FILTER_VALIDATE_INT);
        if (!$nominal || $nominal < (int)$cfg['min_amount'] || $nominal > (int)$cfg['max_amount']) {
            throw new Exception('Nominal PayPal minimum ' . number_format((int)$cfg['min_amount'], 0, ',', '.') . ' dan maksimum ' . number_format((int)$cfg['max_amount'], 0, ',', '.') . '.');
        }
        $amount = pp_amount($nominal, $cfg);
        // Reservasi SEBELUM memanggil PayPal; unique active_user_id juga menutup tab paralel.
        $conn->begin_transaction();
        try {
            $st = cp_q($conn, 'SELECT id,name,email FROM users WHERE id=? FOR UPDATE', 'i', $uid);
            $user = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$user) throw new Exception('Akun tidak ditemukan.');
            $st = cp_q($conn, 'SELECT merchant_ref FROM deposit_invoices WHERE active_user_id=?', 'i', $uid);
            $existing = $st->get_result()->fetch_assoc();
            $st->close();
            if ($existing) {
                $conn->rollback();
                pp_out(['ok' => false, 'message' => 'Masih ada deposit menunggu pembayaran. Selesaikan atau batalkan invoice tersebut.',
                    'invoice' => pp_view(di_row($conn, $existing['merchant_ref']))], 409);
            }
            $ref = 'BY-' . $uid . '-' . bin2hex(random_bytes(12));
            $bonus = intdiv($nominal * 3, 100);
            cp_q($conn, 'INSERT INTO deposit_invoices (merchant_ref,user_id,active_user_id,nominal,bonus,method) VALUES (?,?,?,?,?,?)', 'siiiis', $ref, $uid, $uid, $nominal, $bonus, 'PAYPAL')->close();
            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }
        try {
            $order = pp_ensure_link($conn, pp_op($conn, 'create_order', pp_order_body($ref, $nominal, $amount, $cfg)));
        } catch (PpRejected $e) {
            // Penolakan tegas: slot boleh dilepas karena order tidak pernah dibuat.
            cp_q($conn, "UPDATE deposit_invoices SET status='FAILED',active_user_id=NULL WHERE merchant_ref=? AND status='CREATING' AND reference IS NULL", 's', $ref)->close();
            throw $e;
        }
        $snapshot = pp_snapshot($order, $nominal, $bonus, $amount, $ref, $cfg);
        $r = pp_apply($conn, $ref, $snapshot);
        pp_out(['ok' => true, 'invoice' => pp_view($r), 'paypal' => $snapshot['paypal'], 'server_time' => time()]);
    }
    if (!in_array($action, ['detail', 'status', 'cancel'], true)) throw new Exception('Aksi tidak valid.');
    $r = di_row($conn, (string)($in['merchant_ref'] ?? ''), $uid);
    if (!$r) pp_out(['ok' => false, 'message' => 'Invoice tidak ditemukan.'], 404);
    if (strtoupper((string)$r['method']) !== 'PAYPAL') pp_out(['ok' => false, 'message' => 'Invoice ini bukan deposit PayPal.'], 400);
    if ($action === 'detail') pp_out(['ok' => true, 'invoice' => pp_view($r), 'server_time' => time()]);
    if ($action === 'cancel' && time() < (int)$r['created_epoch'] + 600) throw new Exception('Deposit baru dapat dibatalkan setelah 10 menit.');
    // Fail closed: baca status live dulu supaya order COMPLETED tidak dibatalkan.
    $r = pp_sync($conn, $r);
    if ($action === 'cancel' && in_array($r['status'], ['UNPAID', 'PENDING'], true)) {
        $conn->begin_transaction();
        try {
            cp_q($conn, 'SELECT id FROM users WHERE id=? FOR UPDATE', 'i', $uid)->close();
            $r = di_row($conn, $r['merchant_ref'], $uid, true);
            if (time() < (int)$r['created_epoch'] + 600) throw new Exception('Tunggu 10 menit sebelum membatalkan.');
            // Order PayPal tidak bisa di-void sebelum capture; pembatalan bersifat lokal.
            // Bila user terlanjur membayar, webhook/cek status tetap mengreditkan saldo.
            if (in_array($r['status'], ['UNPAID', 'PENDING'], true)) {
                cp_q($conn, "UPDATE deposit_invoices SET status='CANCELLED',active_user_id=NULL,cancelled_at=NOW() WHERE merchant_ref=?", 's', $r['merchant_ref'])->close();
            }
            $conn->commit();
            $r = di_row($conn, $r['merchant_ref'], $uid);
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }
    }
    pp_out(['ok' => true, 'invoice' => pp_view($r), 'server_time' => time()]);
} catch (Throwable $e) {
    error_log('paypal lifecycle: ' . $e->getMessage());
    $message = $e instanceof mysqli_sql_exception ? 'Layanan deposit PayPal belum siap. Hubungi admin.' : $e->getMessage();
    pp_out(['ok' => false, 'message' => $message], 409);
}
