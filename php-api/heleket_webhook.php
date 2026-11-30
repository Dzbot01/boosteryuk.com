<?php
/**
 * heleket_webhook.php — webhook pembayaran kripto Heleket.
 *
 * Heleket mengirim POST ke `url_callback` yang diisi saat membuat invoice.
 * URL yang didaftarkan adalah Worker (lihat heleket_config.example.php):
 *   https://app.boosteryuk.com/api/heleket-webhook
 * Worker meneruskan body apa adanya ke file ini — hosting PHP sering menolak
 * request masuk dari luar, pola yang sama dengan webhook Tripay dan PayPal.
 *
 * Keamanan:
 *  1. IP pengirim diperiksa (dokumen Heleket: 31.133.220.8) bila
 *     `webhook_ip` diisi; Worker meneruskan IP asli lewat X-Webhook-Source-IP.
 *  2. Signature WAJIB cocok: md5(base64_encode(json_encode(data tanpa `sign`,
 *     JSON_UNESCAPED_UNICODE)) . api_key) — rumus dari dokumen Heleket.
 *  3. Isi webhook TIDAK dipercaya mentah-mentah: invoice dibaca ulang dari
 *     POST /v1/payment/info lalu divalidasi terhadap baris tersimpan
 *     (order_id, nominal, referensi) sebelum status disimpan.
 *  4. Kredit saldo dijaga ledger `deposits` (merchant_ref unik) sehingga
 *     webhook ganda atau bersamaan tidak menambah saldo dua kali.
 *
 * Balasan 500 membuat Heleket mengulang pengiriman; aman karena hk_sync()
 * idempoten.
 */
ob_start();
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function hw_out($data, $code = 200) { while (ob_get_level()) ob_end_clean(); http_response_code($code); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;
if ($_SERVER['REQUEST_METHOD'] !== 'POST') hw_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);
set_exception_handler(function ($e) { error_log('heleket webhook: ' . $e->getMessage()); hw_out(['ok' => false, 'message' => 'Webhook gagal diproses.'], 500); });
require __DIR__ . '/configdb.php';
require_once __DIR__ . '/deposit_invoice_lib.php';
require_once __DIR__ . '/heleket_lib.php';

$raw = (string)file_get_contents('php://input');
$event = json_decode($raw, true);
if (!is_array($event) || strlen($raw) > 200000) hw_out(['ok' => false, 'message' => 'Body webhook tidak valid.'], 400);
$cfg = hk_cfg();
if (!hk_configured($cfg)) {
    error_log('heleket webhook: konfigurasi belum lengkap (merchant/api_key).');
    hw_out(['ok' => false, 'message' => 'Webhook Heleket belum dikonfigurasi di server.'], 501);
}

$orderId = (string)($event['order_id'] ?? '');
$uuid = (string)($event['uuid'] ?? '');
$ipAsal = trim((string)($_SERVER['HTTP_X_WEBHOOK_SOURCE_IP'] ?? ($_SERVER['REMOTE_ADDR'] ?? '')));

if (!hk_webhook_ip_ok($cfg)) {
    error_log('heleket webhook: IP pengirim tidak dikenali (' . $ipAsal . ') untuk order ' . $orderId);
    hw_out(['ok' => false, 'message' => 'Sumber webhook tidak dikenali.'], 403);
}
if (!hk_webhook_sign_ok($event, $cfg)) {
    error_log('heleket webhook: signature tidak cocok (order ' . $orderId . ', ip ' . $ipAsal . ')');
    hw_out(['ok' => false, 'message' => 'Signature webhook tidak valid.'], 400);
}

try {
    di_ready($conn);

    // Cari baris invoice: order_id Heleket = merchant_ref kita; cadangan lewat uuid.
    $r = null;
    if ($orderId !== '') {
        $st = cp_q($conn, "SELECT *,UNIX_TIMESTAMP(created_at) AS created_epoch FROM deposit_invoices WHERE merchant_ref=? AND method='HELEKET' LIMIT 1", 's', $orderId);
        $r = $st->get_result()->fetch_assoc();
        $st->close();
    }
    if (!$r && $uuid !== '') {
        $st = cp_q($conn, "SELECT *,UNIX_TIMESTAMP(created_at) AS created_epoch FROM deposit_invoices WHERE reference=? AND method='HELEKET' LIMIT 1", 's', $uuid);
        $r = $st->get_result()->fetch_assoc();
        $st->close();
    }
    if (!$r) {
        error_log('heleket webhook: invoice tidak ditemukan untuk order_id=' . $orderId . ' uuid=' . $uuid);
        hw_out(['ok' => true, 'ignored' => true]);
    }

    // Baca ulang dari Heleket; status di body webhook hanya dipakai untuk log.
    $updated = hk_sync($conn, $r);
    file_put_contents(
        __DIR__ . '/heleket_raw.txt',
        date('Y-m-d H:i:s') . ' ' . (string)($event['status'] ?? '-') . ' ' . $r['merchant_ref'] . ' ' . $updated['status']
            . ' txid=' . (string)($event['txid'] ?? '-') . ' ip=' . $ipAsal . PHP_EOL,
        FILE_APPEND
    );
    hw_out(['ok' => true, 'merchant_ref' => $r['merchant_ref'], 'status' => $updated['status'], 'heleket_status' => (string)($event['status'] ?? '')]);
} catch (Throwable $e) {
    error_log('heleket webhook lifecycle: ' . $e->getMessage());
    hw_out(['ok' => false, 'message' => 'Webhook gagal diproses.'], 500);
}
