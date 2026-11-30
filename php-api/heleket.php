<?php
/**
 * heleket.php — endpoint deposit kripto (Heleket).
 *
 * Amplop respon sengaja disamakan dengan deposit.php / paypal.php
 * ({ok,invoice,server_time}) supaya invoice kripto tersimpan di deposit_invoices
 * (method = HELEKET) dan ikut tampil di /riwayat-deposit.
 *
 * Aksi:
 *   ping   → apakah Heleket sudah dikonfigurasi + kurs/batas nominal/koin
 *   create → reservasi invoice (satu deposit aktif per akun) lalu POST /v1/payment
 *   detail → invoice tersimpan (tanpa memanggil Heleket)
 *   status → baca ulang invoice dari Heleket, kredit saldo bila paid/paid_over
 *   cancel → batal lokal setelah jendela 10 menit (fail closed: status live
 *            dibaca dulu supaya invoice yang sudah dibayar tidak dibatalkan)
 *
 * Webhook: heleket_webhook.php (lewat Worker /api/heleket-webhook).
 * Kredensial merchant + API key hanya dibaca di server (heleket_config.php).
 */
ob_start();
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
function hk_out($data, $code = 200) { while (ob_get_level()) ob_end_clean(); http_response_code($code); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;
if ($_SERVER['REQUEST_METHOD'] !== 'POST') hk_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);
set_exception_handler(function ($e) { error_log('heleket: ' . $e->getMessage()); hk_out(['ok' => false, 'message' => 'Layanan deposit kripto belum siap. Hubungi admin.'], 500); });
require __DIR__ . '/configdb.php';
require_once __DIR__ . '/deposit_invoice_lib.php';
require_once __DIR__ . '/heleket_lib.php';
$raw = file_get_contents('php://input');
$in = json_decode($raw, true);
if (!is_array($in) || strlen($raw) > 10000) hk_out(['ok' => false, 'message' => 'Data tidak valid.'], 400);
$cfg = hk_cfg();
$action = (string)($in['action'] ?? '');

if ($action === 'ping') {
    $diagnosa = hk_diagnosa($cfg);
    hk_out([
        'ok' => true,
        'active' => hk_configured($cfg),
        'currency' => $cfg['currency'],
        'to_currency' => $cfg['to_currency'],
        'network' => $cfg['network'],
        'idr_rate' => $cfg['idr_rate'],
        'lifetime' => $cfg['lifetime'],
        'min_amount' => $cfg['min_amount'],
        'max_amount' => $cfg['max_amount'],
        // Diagnostik: IP keluar server yang harus didaftarkan ke API allowlist
        // merchant bila Heleket membalas 403 "restricted". Dari cache, tanpa
        // panggilan keluar, supaya ping tetap cepat.
        'server_ip' => hk_server_ip($cfg),
        // Diagnostik konfigurasi (tanpa nilai rahasia) + kesimpulan siap baca.
        'diagnosa' => $diagnosa,
        'message' => hk_configured($cfg) ? '' : $diagnosa['kesimpulan'],
    ]);
}

$uid = (int)cp_user_id($conn, $in['token'] ?? '');
if (!$uid) hk_out(['ok' => false, 'message' => 'Silakan login ulang.'], 401);

try {
    di_ready($conn);
    di_expire_user($conn, $uid);
    hk_release_stale($conn, $uid); // slot CREATING tanpa invoice tidak boleh mengunci akun

    if ($action === 'create') {
        if (!function_exists('curl_init')) throw new Exception('Ekstensi cURL server diperlukan.');
        if (!hk_configured($cfg)) {
            // Sebutkan penyebab pastinya (file belum ada / masih placeholder /
            // kunci kosong / bukan UUID) supaya tidak perlu menebak.
            throw new Exception('Deposit kripto belum aktif di server. ' . hk_diagnosa($cfg)['kesimpulan']);
        }
        $nominal = filter_var($in['amount'] ?? null, FILTER_VALIDATE_INT);
        if (!$nominal || $nominal < (int)$cfg['min_amount'] || $nominal > (int)$cfg['max_amount']) {
            throw new Exception('Nominal deposit kripto minimum ' . number_format((int)$cfg['min_amount'], 0, ',', '.') . ' dan maksimum ' . number_format((int)$cfg['max_amount'], 0, ',', '.') . '.');
        }
        $amount = hk_amount($nominal, $cfg);

        // Reservasi SEBELUM memanggil Heleket; unique active_user_id juga menutup
        // kemungkinan dua tab membuat dua invoice sekaligus.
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
                hk_out(['ok' => false, 'message' => 'Masih ada deposit menunggu pembayaran. Selesaikan atau batalkan invoice tersebut.',
                    'invoice' => hk_view(di_row($conn, $existing['merchant_ref']))], 409);
            }
            $ref = 'BY-' . $uid . '-' . bin2hex(random_bytes(12));
            $bonus = intdiv($nominal * 3, 100);
            cp_q($conn, 'INSERT INTO deposit_invoices (merchant_ref,user_id,active_user_id,nominal,bonus,method) VALUES (?,?,?,?,?,?)', 'siiiis', $ref, $uid, $uid, $nominal, $bonus, 'HELEKET')->close();
            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }

        try {
            $invoice = hk_op('create_invoice', hk_invoice_body($ref, $amount, $cfg));
        } catch (HkRejected $e) {
            // Penolakan tegas: invoice tidak pernah terbentuk → slot boleh dilepas.
            cp_q($conn, "UPDATE deposit_invoices SET status='FAILED',active_user_id=NULL WHERE merchant_ref=? AND status='CREATING' AND reference IS NULL", 's', $ref)->close();
            throw $e;
        }
        $snapshot = hk_snapshot($invoice, $nominal, $bonus, $amount, $ref, $cfg);
        $r = hk_apply($conn, $ref, $snapshot);
        hk_out(['ok' => true, 'invoice' => hk_view($r), 'heleket' => $snapshot['heleket'], 'server_time' => time()]);
    }

    if (!in_array($action, ['detail', 'status', 'cancel'], true)) throw new Exception('Aksi tidak valid.');
    $r = di_row($conn, (string)($in['merchant_ref'] ?? ''), $uid);
    if (!$r) hk_out(['ok' => false, 'message' => 'Invoice tidak ditemukan.'], 404);
    if (strtoupper((string)$r['method']) !== 'HELEKET') hk_out(['ok' => false, 'message' => 'Invoice ini bukan deposit kripto.'], 400);
    if ($action === 'detail') hk_out(['ok' => true, 'invoice' => hk_view($r), 'server_time' => time()]);
    if ($action === 'cancel' && time() < (int)$r['created_epoch'] + 600) throw new Exception('Deposit baru dapat dibatalkan setelah 10 menit.');

    // Fail closed: baca status live dulu supaya invoice yang sudah dibayar tidak dibatalkan.
    $r = hk_sync($conn, $r);

    if ($action === 'cancel' && in_array($r['status'], ['UNPAID', 'PENDING'], true)) {
        $conn->begin_transaction();
        try {
            cp_q($conn, 'SELECT id FROM users WHERE id=? FOR UPDATE', 'i', $uid)->close();
            $r = di_row($conn, $r['merchant_ref'], $uid, true);
            if (time() < (int)$r['created_epoch'] + 600) throw new Exception('Tunggu 10 menit sebelum membatalkan.');
            // Invoice Heleket tidak bisa ditarik kembali; pembatalan bersifat lokal.
            // Bila user terlanjur mengirim kripto, webhook/cek status tetap mengkredit saldo.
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
    hk_out(['ok' => true, 'invoice' => hk_view($r), 'server_time' => time()]);
} catch (Throwable $e) {
    error_log('heleket lifecycle: ' . $e->getMessage());
    $message = $e instanceof mysqli_sql_exception ? 'Layanan deposit kripto belum siap. Hubungi admin.' : $e->getMessage();
    hk_out(['ok' => false, 'message' => $message], 409);
}
