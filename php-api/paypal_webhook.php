<?php
/**
 * paypal_webhook.php — webhook PayPal (pengganti IPN notify_url yang dihapus di v2).
 *
 * Daftar webhook di dashboard PayPal dan arahkan ke URL file ini, lalu isi
 * `webhook_id` pada php-api/paypal_config.php. Event yang dipakai:
 *   PAYMENT.CAPTURE.COMPLETED  → saldo dikreditkan (idempoten)
 *   PAYMENT.CAPTURE.PENDING / DENIED / REFUNDED, CHECKOUT.ORDER.APPROVED /
 *   CHECKOUT.ORDER.COMPLETED   → status disinkronkan
 *
 * Keamanan:
 *  1. Signature WAJIB diverifikasi lewat POST /v1/notifications/verify-webhook-signature.
 *  2. Isi event TIDAK dipercaya mentah-mentah: order dibaca ulang dari PayPal
 *     (GET /v2/checkout/orders/{id}) lalu divalidasi terhadap invoice tersimpan.
 *  3. Kredit saldo dijaga ledger `deposits` (merchant_ref unik) sehingga event
 *     ganda/bersamaan tidak menambah saldo dua kali.
 */
ob_start();
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function pw_out($data, $code = 200) { while (ob_get_level()) ob_end_clean(); http_response_code($code); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;
if ($_SERVER['REQUEST_METHOD'] !== 'POST') pw_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);
set_exception_handler(function ($e) { error_log('paypal webhook: ' . $e->getMessage()); pw_out(['ok' => false, 'message' => 'Webhook gagal diproses.'], 500); });
require __DIR__ . '/configdb.php';
require_once __DIR__ . '/deposit_invoice_lib.php';
require_once __DIR__ . '/paypal_lib.php';

$raw = file_get_contents('php://input');
$event = json_decode((string)$raw, true);
if (!is_array($event) || strlen((string)$raw) > 200000) pw_out(['ok' => false, 'message' => 'Body webhook tidak valid.'], 400);
$cfg = pp_cfg();
if (!pp_configured($cfg) || $cfg['webhook_id'] === '') {
    error_log('paypal webhook: konfigurasi belum lengkap (client_id/secret/webhook_id).');
    pw_out(['ok' => false, 'message' => 'Webhook PayPal belum dikonfigurasi di server.'], 501);
}

$transmission = [
    'transmission_id' => (string)($_SERVER['HTTP_PAYPAL_TRANSMISSION_ID'] ?? ''),
    'transmission_time' => (string)($_SERVER['HTTP_PAYPAL_TRANSMISSION_TIME'] ?? ''),
    'cert_url' => (string)($_SERVER['HTTP_PAYPAL_CERT_URL'] ?? ''),
    'auth_algo' => (string)($_SERVER['HTTP_PAYPAL_AUTH_ALGO'] ?? ''),
    'transmission_sig' => (string)($_SERVER['HTTP_PAYPAL_TRANSMISSION_SIG'] ?? ''),
];
foreach ($transmission as $key => $value) {
    if ($value === '') { error_log('paypal webhook: header ' . $key . ' kosong.'); pw_out(['ok' => false, 'message' => 'Header transmisi PayPal tidak lengkap.'], 400); }
}

try {
    di_ready($conn);
    $verify = pp_api($conn, '/v1/notifications/verify-webhook-signature', 'POST', $transmission + [
        'webhook_id' => $cfg['webhook_id'],
        'webhook_event' => $event,
    ]);
    if (strtoupper((string)($verify['verification_status'] ?? '')) !== 'SUCCESS') {
        error_log('paypal webhook: signature ditolak (' . (string)($verify['verification_status'] ?? '-') . ').');
        pw_out(['ok' => false, 'message' => 'Signature webhook tidak valid.'], 400);
    }

    $type = strtoupper((string)($event['event_type'] ?? ''));
    $resource = is_array($event['resource'] ?? null) ? $event['resource'] : [];
    $merchantRef = (string)($resource['custom_id'] ?? ($resource['invoice_id'] ?? ''));
    $orderId = (string)($resource['id'] ?? '');
    if ($merchantRef === '' && $orderId !== '') {
        // Event capture memakai id capture; order induk ada di supplementary_data.
        $orderId = (string)($resource['supplementary_data']['related_ids']['order_id'] ?? $orderId);
    }
    $r = null;
    if ($merchantRef !== '') {
        $st = cp_q($conn, "SELECT *,UNIX_TIMESTAMP(created_at) AS created_epoch FROM deposit_invoices WHERE merchant_ref=? AND method='PAYPAL' LIMIT 1", 's', $merchantRef);
        $r = $st->get_result()->fetch_assoc();
        $st->close();
    }
    if (!$r && $orderId !== '') {
        $st = cp_q($conn, "SELECT *,UNIX_TIMESTAMP(created_at) AS created_epoch FROM deposit_invoices WHERE reference=? AND method='PAYPAL' LIMIT 1", 's', $orderId);
        $r = $st->get_result()->fetch_assoc();
        $st->close();
    }
    if (!$r) { error_log('paypal webhook: invoice tidak ditemukan untuk ' . ($merchantRef ?: $orderId) . ' (' . $type . ').'); pw_out(['ok' => true, 'ignored' => true]); }

    $handled = ['PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.PENDING', 'PAYMENT.CAPTURE.DENIED',
                'PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED', 'CHECKOUT.ORDER.APPROVED',
                'CHECKOUT.ORDER.COMPLETED', 'CHECKOUT.ORDER.VOIDED'];
    if (!in_array($type, $handled, true)) pw_out(['ok' => true, 'ignored' => true, 'event_type' => $type]);

    $updated = pp_sync($conn, $r);
    file_put_contents(__DIR__ . '/paypal_raw.txt', date('Y-m-d H:i:s') . ' ' . $type . ' ' . $r['merchant_ref'] . ' ' . $updated['status'] . PHP_EOL, FILE_APPEND);
    pw_out(['ok' => true, 'event_type' => $type, 'merchant_ref' => $r['merchant_ref'], 'status' => $updated['status']]);
} catch (Throwable $e) {
    error_log('paypal webhook lifecycle: ' . $e->getMessage());
    // 500 membuat PayPal mengulang pengiriman; aman karena pp_sync idempoten.
    pw_out(['ok' => false, 'message' => 'Webhook gagal diproses.'], 500);
}
