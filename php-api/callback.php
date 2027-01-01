<?php
/**
 * callback.php — callback pembayaran Tripay (diteruskan Worker) → tambah saldo user.
 *
 * Keamanan (setelah insiden deposit palsu BY-<uid>-<unix> +Rp1.000):
 *  1. Secret dibaca dari callback_config.php (TIDAK di-commit). WAJIB dirotasi bila pernah
 *     tertulis di file/chat. Secret hanyalah autentikasi Worker → PHP, BUKAN bukti pembayaran.
 *  2. merchant_ref wajib berformat ketat BY-<uid>-<24 hex> (sama dengan deposit.php,
 *     heleket.php, paypal.php). Ref timestamp lama DITOLAK.
 *  3. Invoice yang ada → verifikasi live via Worker (di_sync), nominal/bonus dari reservasi server.
 *  4. Invoice tidak ada (integrasi lama) → TIDAK PERNAH kredit dari body callback;
 *     wajib diverifikasi dulu ke Worker `/status?reference=...` (merchant_ref, reference, PAID,
 *     nominal cocok), baru insert ledger unik + tambah saldo dalam satu transaksi InnoDB.
 *  5. Tidak lagi menulis `tripay_raw.txt` di folder publik /api (data callback berisiko terbaca).
 *     `tripay_log.txt` hanya berisi baris yang sudah terverifikasi gateway.
 */
ini_set('display_errors', 0);
error_reporting(0);
date_default_timezone_set('Asia/Jakarta');
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Callback-Secret, X-Callback-Signature");
header('Content-Type: application/json');
if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') exit(0);

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    echo json_encode(["ok" => true, "msg" => "callback active - GET ok"]);
    exit;
}

$raw = file_get_contents("php://input");
$data = json_decode($raw, true);

$cfg = is_file(__DIR__ . '/callback_config.php') ? (include __DIR__ . '/callback_config.php') : [];
$SECRET = (is_array($cfg) ? ($cfg['secret'] ?? '') : '') ?: (getenv('CALLBACK_SECRET') ?: '');
if ($SECRET === '') {
    http_response_code(500);
    echo json_encode(["ok" => false, "message" => "callback_config.php belum dibuat (secret kosong)"]);
    exit;
}
$headerSecret = $_SERVER['HTTP_X_CALLBACK_SECRET'] ?? '';
if (!hash_equals($SECRET, (string)$headerSecret)) {
    http_response_code(403);
    echo json_encode(["ok" => false, "message" => "Forbidden"]);
    exit;
}

$merchant_ref = mb_substr(trim((string)($data['merchant_ref'] ?? '')), 0, 80);
$status = strtoupper(trim((string)($data['status'] ?? '')));
$amount_callback = intval($data['amount_received'] ?? $data['amount'] ?? $data['total_amount'] ?? 0);

if ($merchant_ref === '' || $status !== 'PAID' || $amount_callback <= 0) {
    echo json_encode(["ok" => true, "message" => "ignore $status or invalid amount"]);
    exit;
}

// Format ketat: BY-<ID_USER>-<24 karakter hex acak> (deposit) atau RK-<ID_USER>-<24 hex> (jasa rekber).
// Menolak format timestamp palsu.
if (!preg_match('/^(BY|RK)-([1-9][0-9]{0,9})-([0-9a-f]{24})$/D', $merchant_ref, $m)) {
    http_response_code(400);
    echo json_encode(["ok" => false, "message" => "Format merchant_ref tidak valid"]);
    exit;
}
$ref_kind = $m[1];
$user_id = (int)$m[2];

try {
    include __DIR__ . "/configdb.php";
} catch (Throwable $e) {
    echo json_encode(["ok" => false, "message" => "configdb error"]);
    exit;
}
if (!isset($conn) || $conn->connect_error) {
    echo json_encode(["ok" => false, "message" => "DB connect failed"]);
    exit;
}
if ($conn instanceof mysqli) {
    $conn->set_charset('utf8mb4');
    $conn->query("SET time_zone = '+07:00'");
}
require_once __DIR__ . '/deposit_lib.php';
require_once __DIR__ . '/deposit_invoice_lib.php';

// Jasa Rekber: TIDAK pernah kredit saldo user. Verifikasi live gateway lalu kirim
// pesan pembayaran sukses otomatis ke room chat tersebut.
if ($ref_kind === 'RK') {
    require_once __DIR__ . '/rekber_lib.php';
    rk_schema($conn);
    $reference = mb_substr(trim((string)($data['reference'] ?? '')), 0, 80);
    if ($reference === '') {
        http_response_code(400);
        echo json_encode(["ok" => false, "message" => "Reference gateway wajib untuk verifikasi"]);
        exit;
    }
    try {
        $live = di_gateway('/status?reference=' . rawurlencode($reference));
        $st = $conn->prepare("SELECT id,payment_reference,payment_amount,payment_status FROM rekber_rooms WHERE payment_merchant_ref=? LIMIT 1");
        $st->bind_param("s", $merchant_ref);
        $st->execute();
        $room = $st->get_result()->fetch_assoc();
        $st->close();
        if (!$room) {
            http_response_code(404);
            echo json_encode(["ok" => false, "message" => "Room Rekber untuk merchant_ref ini tidak ditemukan"]);
            exit;
        }
        if (!is_array($live) || ($live['merchant_ref'] ?? '') !== $merchant_ref ||
            ($live['reference'] ?? '') !== $reference || strtoupper((string)($live['status'] ?? '')) !== 'PAID' ||
            abs(((int)($live['amount'] ?? 0) - (int)($live['fee_customer'] ?? 0)) - (int)$room['payment_amount']) > 1 ||
            ($room['payment_reference'] && $room['payment_reference'] !== $reference)) {
            http_response_code(403);
            echo json_encode(["ok" => false, "message" => "Pembayaran Rekber tidak terverifikasi oleh gateway"]);
            exit;
        }
        $fresh = rk_mark_paid($conn, $room['id'], $reference, (int)$room['payment_amount'], $merchant_ref);
        echo json_encode(["ok" => true, "message" => $fresh ? "Pembayaran Rekber sukses, pesan dikirim ke room" : "Already processed $merchant_ref", "room_id" => $room['id']]);
        exit;
    } catch (Throwable $e) {
        http_response_code(503);
        echo json_encode(["ok" => false, "message" => "Query fail; retry callback"]);
        exit;
    }
}

try {
    dep_schema($conn);
    dep_import_log($conn);
    di_ready($conn);
    $invoice = di_row($conn, $merchant_ref);
    if ($invoice) {
        // Invoice reservasi server: identitas & nominal diverifikasi ke Worker oleh di_sync().
        if ((int)$invoice['user_id'] !== $user_id) {
            http_response_code(403);
            echo json_encode(["ok" => false, "message" => "Pemilik invoice tidak cocok"]);
            exit;
        }
        $updated = di_sync($conn, $invoice, (string)($data['reference'] ?? ''));
        echo json_encode(['ok' => true, 'message' => 'Invoice synchronized', 'status' => $updated['status']]);
        exit;
    }

    // Alur legacy (tidak ada reservasi di deposit_invoices):
    // JANGAN pernah percayai user_id / nominal / metode dari body callback.
    // Verifikasi dulu ke Worker Tripay agar tidak bisa di-spoof walau secret bocor.
    $reference = mb_substr(trim((string)($data['reference'] ?? '')), 0, 80);
    if ($reference === '') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'message' => 'Reference gateway wajib untuk verifikasi']);
        exit;
    }
    $live = di_gateway('/status?reference=' . rawurlencode($reference));
    if (!is_array($live) || ($live['merchant_ref'] ?? '') !== $merchant_ref ||
        ($live['reference'] ?? '') !== $reference || strtoupper((string)($live['status'] ?? '')) !== 'PAID') {
        http_response_code(403);
        echo json_encode(['ok' => false, 'message' => 'Pembayaran tidak terverifikasi oleh gateway']);
        exit;
    }
    $credit = (int)($live['amount'] ?? 0) - (int)($live['fee_customer'] ?? 0);
    if ($credit <= 0 || abs($credit - $amount_callback) > 1) {
        http_response_code(403);
        echo json_encode(['ok' => false, 'message' => 'Nominal pembayaran tidak cocok dengan gateway']);
        exit;
    }
    $method = mb_substr((string)($live['payment_method'] ?? $data['payment_method'] ?? ''), 0, 60) ?: null;

    $conn->begin_transaction();
    $st = $conn->prepare("INSERT IGNORE INTO deposits (merchant_ref, reference, user_id, amount, method, status, source, paid_at) VALUES (?,?,?,?,?,'paid','tripay',NOW())");
    $st->bind_param("ssids", $merchant_ref, $reference, $user_id, $credit, $method);
    $st->execute();
    $isNew = $st->affected_rows === 1;
    $st->close();
    if (!$isNew) {
        $conn->rollback();
        echo json_encode(["ok" => true, "message" => "Already processed $merchant_ref"]);
        exit;
    }
    $st = $conn->prepare("SELECT id FROM users WHERE id = ? FOR UPDATE");
    $st->bind_param("i", $user_id);
    $st->execute();
    $found = (bool)$st->get_result()->fetch_assoc();
    $st->close();
    if (!$found) {
        $conn->rollback();
        echo json_encode(["ok" => false, "message" => "User $user_id not found"]);
        exit;
    }
    $st = $conn->prepare("UPDATE users SET balance = balance + ? WHERE id = ?");
    $st->bind_param("ii", $credit, $user_id);
    $st->execute();
    $st->close();
    $conn->commit();
} catch (Throwable $e) {
    try { $conn->rollback(); } catch (Throwable $e2) { /* abaikan */ }
    http_response_code(503);
    echo json_encode(["ok" => false, "message" => "Query fail; retry callback"]);
    exit;
}

file_put_contents(__DIR__ . "/tripay_log.txt", date("Y-m-d H:i:s") . " $merchant_ref $user_id +$credit PAID\n", FILE_APPEND);
echo json_encode(["ok" => true, "message" => "Balance updated $user_id +$credit", "balance_added" => $credit]);
$conn->close();
