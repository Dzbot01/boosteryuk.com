<?php
/**
 * rekber.php — API Jasa Rekber (Rekening Bersama).
 *
 * POST {token, action, ...}:
 *   create          : buat room + pesan sistem berisi URL undangan sementara (peran sebaliknya)
 *   room            : ambil state room + pesan baru (polling)
 *   join            : {invite_token, peran:'penjual'|'pembeli'} → user yang diundang otomatis masuk room
 *   send            : {id, body} → kirim pesan chat
 *   ready           : {id} → pembuat room panggil admin via email Resend ke boosteryukid@gmail.com
 *   admin_list      : (admin) daftar room aktif + penanda ready "segera bergabung"
 *   admin_join      : (admin, id) → admin Rekber bergabung ke room
 *   bubarkan        : (admin, id) → hapus room beserta riwayat chatnya
 *   my_rooms        : room aktif yang diikuti user (untuk masuk kembali setelah refresh)
 *   payment         : (admin, id) → buat link payment nominal harga barang + biaya jasa
 *   payment_status  : (id) → sinkronisasi status pembayaran live ke gateway
 *   buyer_decision  : (pembeli, id, keputusan:'done'|'batal') → pesan Done / Batal
 *   create_document : (admin, id) → buat PDF dokumen resmi + pesan sistem
 *
 * Pembayaran sukses juga masuk lewat callback.php → rk_mark_paid() → pesan sukses otomatis di room.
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
function rk_out($data, $code = 200) {
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rk_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);
set_exception_handler(function ($e) {
    error_log('rekber: ' . $e->getMessage());
    rk_out(['ok' => false, 'message' => 'Layanan Jasa Rekber sementara tidak dapat diproses. Coba lagi.'], 500);
});

require __DIR__ . '/configdb.php';
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/deposit_invoice_lib.php';
require_once __DIR__ . '/rekber_lib.php';
require_once __DIR__ . '/rekber_pdf_lib.php';
require_once __DIR__ . '/emeterai_lib.php';
if (isset($conn) && $conn instanceof mysqli) {
    $conn->set_charset('utf8mb4');
    $conn->query("SET time_zone = '+07:00'");
}
rk_schema($conn);

$raw = file_get_contents('php://input');
$in = json_decode((string)$raw, true);
if (!is_array($in) || strlen((string)$raw) > 20000) rk_out(['ok' => false, 'message' => 'Data tidak valid.'], 400);

$uid = (int)cp_user_id($conn, (string)($in['token'] ?? ''));
if (!$uid) rk_out(['ok' => false, 'message' => 'Silakan login ulang.'], 401);
$action = (string)($in['action'] ?? '');
$me = rk_user_name($conn, $uid);
$myName = trim((string)($me['name'] ?? '')) ?: ('User #' . $uid);
$isAdmin = rk_is_admin_user($conn, $uid);

function rk_clean($v, $max = 255) {
    return trim(preg_replace('/\s+/u', ' ', (string)$v) ?? '');
}
function rk_member_of($conn, $roomId, $uid) {
    $st = cp_q($conn, 'SELECT role FROM rekber_members WHERE room_id=? AND user_id=?', 'si', $roomId, (int)$uid);
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    return $r ? $r['role'] : null;
}

switch ($action) {
    case 'create': {
        $seller = rk_clean($in['seller_name'] ?? '', 120);
        $buyer  = rk_clean($in['buyer_name'] ?? '', 120);
        $item   = rk_clean($in['item_name'] ?? '', 255);
        $price  = filter_var($in['item_price'] ?? null, FILTER_VALIDATE_INT);
        $wantMeterai = !empty($in['with_meterai']);
        $peran = strtolower(rk_clean($in['peran'] ?? 'pembeli', 20));
        if (!in_array($peran, ['penjual', 'pembeli'], true)) $peran = 'pembeli';
        $inviteRole = $peran === 'penjual' ? 'pembeli' : 'penjual';
        if (mb_strlen($seller) < 2 || mb_strlen($seller) > 120 || mb_strlen($buyer) < 2 || mb_strlen($buyer) > 120 ||
            mb_strlen($item) < 2 || mb_strlen($item) > 255) {
            rk_out(['ok' => false, 'message' => 'Lengkapi nama penjual, nama pembeli, dan item/barang dengan benar.'], 400);
        }
        if (!$price || $price < 10000 || $price > 100000000) {
            rk_out(['ok' => false, 'message' => 'Harga item/barang minimal Rp10.000 dan maksimal Rp100.000.000.'], 400);
        }
        $required = rk_meterai_required($price);
        if ($required && !$wantMeterai) {
            rk_out(['ok' => false, 'message' => 'Harga barang di atas Rp1.000.000 wajib memilih Tambah Surat Perjanjian Bermeterai Resmi (e-Meterai Peruri).'], 400);
        }
        $serviceFee = rk_service_fee($price);
        $meteraiFee = $wantMeterai ? RK_METERAI_FEE : 0;
        $totalFee = $serviceFee + $meteraiFee;
        $id = 'RK' . strtoupper(bin2hex(random_bytes(6)));
        $token = bin2hex(random_bytes(24));

        $conn->begin_transaction();
        try {
            cp_q($conn, 'INSERT INTO rekber_rooms
                (id,creator_user_id,creator_role,seller_name,buyer_name,item_name,item_price,with_meterai,service_fee,meterai_fee,total_fee,status,invite_token,invite_expires_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,\'menunggu\',?,DATE_ADD(NOW(), INTERVAL ' . RK_INVITE_HOURS . ' HOUR))',
                'sissssiiiiis', $id, $uid, $peran, $seller, $buyer, $item, $price, $wantMeterai ? 1 : 0, $serviceFee, $meteraiFee, $totalFee, $token)->close();
            cp_q($conn, 'INSERT INTO rekber_members (room_id,user_id,role) VALUES (?,?,?)', 'sis', $id, $uid, $peran)->close();
            rk_add_message($conn, $id, null, 'Sistem', 'system',
                'Undang Penjual/Pembeli ke sessi Room ini untuk melanjutkan transaksi',
                ['type' => 'invite', 'invite_token' => $token, 'invite_role' => $inviteRole,
                 'invite_label' => 'Undang ' . ($inviteRole === 'penjual' ? 'Penjual' : 'Pembeli'),
                 'invite_path' => '/rekber/undang/' . rawurlencode($token) . '?peran=' . $inviteRole]);
            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }
        $room = rk_row($conn, $id);
        rk_out(['ok' => true, 'room' => rk_view($conn, $room, $uid)]);
    }

    case 'room': {
        $id = rk_clean($in['id'] ?? '', 32);
        $room = rk_row($conn, $id);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        $memberRole = rk_member_of($conn, $id, $uid);
        if (!$memberRole && !$isAdmin) rk_out(['ok' => false, 'message' => 'Anda belum bergabung ke room ini. Gunakan tautan undangan.'], 403);
        // Sinkronisasi pembayaran otomatis bila callback tertunda.
        if ($room['payment_status'] !== 'paid' && $room['payment_merchant_ref'] !== null &&
            (int)($room['last_payment_sync'] ?? 0) < time() - 20) {
            try { rk_sync_payment($conn, $room); $room = rk_row($conn, $id); } catch (Throwable $e) { /* polling berikutnya */ }
        }
        rk_out(['ok' => true, 'room' => rk_view($conn, $room, $uid, (int)($in['after_id'] ?? 0))]);
    }

    case 'join': {
        $token = rk_clean($in['invite_token'] ?? '', 64);
        $room = rk_row_by_invite($conn, $token);
        if (!$room) rk_out(['ok' => false, 'message' => 'Tautan undangan tidak valid.'], 404);
        // Peran undangan selalu kebalikan dari peran pembuat room (tidak bisa dipilih user).
        $peran = rk_invite_role($room);
        if (!$room['invite_expires_at'] || strtotime($room['invite_expires_at']) <= time()) {
            rk_out(['ok' => false, 'message' => 'Tautan undangan sementara sudah kedaluwarsa. Minta tautan baru ke pembuat room.'], 410);
        }
        $conn->begin_transaction();
        try {
            $st = cp_q($conn, 'INSERT IGNORE INTO rekber_members (room_id,user_id,role) VALUES (?,?,?)', 'sis', $room['id'], $uid, $peran);
            $new = $st->affected_rows === 1;
            $st->close();
            if ($new) {
                rk_add_message($conn, $room['id'], null, 'Sistem', 'system',
                    $myName . ' (' . ($peran === 'penjual' ? 'Penjual' : 'Pembeli') . ') telah bergabung ke room.');
            }
            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }
        rk_out(['ok' => true, 'room' => rk_view($conn, rk_row($conn, $room['id']), $uid)]);
    }

    case 'send': {
        $id = rk_clean($in['id'] ?? '', 32);
        $body = trim((string)($in['body'] ?? ''));
        $room = rk_row($conn, $id);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        if (!rk_member_of($conn, $id, $uid)) rk_out(['ok' => false, 'message' => 'Anda belum bergabung ke room ini.'], 403);
        if ($body === '' || mb_strlen($body) > 2000) rk_out(['ok' => false, 'message' => 'Pesan kosong atau terlalu panjang.'], 400);
        $conn->begin_transaction();
        try {
            rk_add_message($conn, $id, $uid, $myName, 'user', $body);
            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }
        rk_out(['ok' => true, 'room' => rk_view($conn, rk_row($conn, $id), $uid)]);
    }

    case 'ready': {
        $id = rk_clean($in['id'] ?? '', 32);
        $room = rk_row($conn, $id);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        if ((int)$room['creator_user_id'] !== $uid) {
            rk_out(['ok' => false, 'message' => 'Hanya pembuat room yang dapat menekan Ready.'], 403);
        }
        $emailSent = false;
        if ($room['ready_at'] === null) {
            $emailSent = rk_send_ready_email($conn, $room);
            $conn->begin_transaction();
            try {
                cp_q($conn, "UPDATE rekber_rooms SET status='ready', ready_at=NOW(), ready_notified_at=" . ($emailSent ? 'NOW()' : 'NULL') . " WHERE id=?", 's', $id)->close();
                rk_add_message($conn, $id, null, 'Sistem', 'system',
                    'Admin Rekber telah dipanggil (Ready). Admin akan segera bergabung ke room untuk melanjutkan transaksi.');
                $conn->commit();
            } catch (Throwable $e) {
                $conn->rollback();
                throw $e;
            }
        }
        rk_out(['ok' => true, 'email_sent' => $emailSent, 'room' => rk_view($conn, rk_row($conn, $id), $uid)]);
    }

    case 'admin_list': {
        if (!$isAdmin) rk_out(['ok' => false, 'message' => 'Hanya admin Rekber.'], 403);
        $st = cp_q($conn, "SELECT * FROM rekber_rooms WHERE status NOT IN ('selesai') ORDER BY (ready_at IS NOT NULL AND admin_user_id IS NULL) DESC, ready_at DESC, created_at DESC LIMIT 100");
        $rooms = [];
        $result = $st->get_result();
        while ($r = $result->fetch_assoc()) {
            $view = rk_view($conn, $r, $uid);
            $view['segera_bergabung'] = (bool)$view['ready_pending'];
            $view['tooltip'] = $view['ready_pending'] ? 'segera bergabung' : null;
            unset($view['messages']);
            $rooms[] = $view;
        }
        $st->close();
        rk_out(['ok' => true, 'rooms' => $rooms, 'server_time' => time()]);
    }

    case 'my_rooms': {
        $st = cp_q($conn, 'SELECT r.* FROM rekber_rooms r INNER JOIN rekber_members m ON m.room_id=r.id WHERE m.user_id=? ORDER BY r.updated_at DESC LIMIT 50', 'i', $uid);
        $rooms = [];
        $result = $st->get_result();
        while ($r = $result->fetch_assoc()) {
            $view = rk_view($conn, $r, $uid);
            unset($view['messages']);
            $rooms[] = $view;
        }
        $st->close();
        rk_out(['ok' => true, 'rooms' => $rooms, 'server_time' => time()]);
    }

    case 'bubarkan': {
        if (!$isAdmin) rk_out(['ok' => false, 'message' => 'Tombol Bubarkan khusus admin Rekber.'], 403);
        $id = rk_clean($in['id'] ?? '', 32);
        $room = rk_row($conn, $id);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        rk_bubarkan($conn, $id);
        rk_out(['ok' => true, 'deleted' => $id, 'message' => 'Room beserta riwayat chatnya telah dihapus.']);
    }

    case 'admin_join': {
        if (!$isAdmin) rk_out(['ok' => false, 'message' => 'Hanya admin Rekber yang dapat bergabung.'], 403);
        $id = rk_clean($in['id'] ?? '', 32);
        $room = rk_row($conn, $id);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        $conn->begin_transaction();
        try {
            $st = cp_q($conn, "INSERT IGNORE INTO rekber_members (room_id,user_id,role) VALUES (?,?,'admin')", 'si', $id, $uid);
            $new = $st->affected_rows === 1;
            $st->close();
            cp_q($conn, 'UPDATE rekber_rooms SET admin_user_id=? WHERE id=?', 'is', $uid, $id)->close();
            if ($new) rk_add_message($conn, $id, $uid, $myName, 'system', 'Admin Rekber telah bergabung ke room.');
            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }
        rk_out(['ok' => true, 'room' => rk_view($conn, rk_row($conn, $id), $uid)]);
    }

    case 'payment': {
        if (!$isAdmin) rk_out(['ok' => false, 'message' => 'Tombol payment khusus admin Rekber.'], 403);
        $id = rk_clean($in['id'] ?? '', 32);
        $room = rk_row($conn, $id);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        if (rk_member_of($conn, $id, $uid) !== 'admin') {
            rk_out(['ok' => false, 'message' => 'Admin harus bergabung ke room terlebih dahulu.'], 403);
        }
        $view = rk_view($conn, $room, $uid);
        if (!$view['all_joined']) {
            rk_out(['ok' => false, 'message' => 'Penjual, pembeli, dan admin harus sudah bergabung sebelum pembayaran.'], 409);
        }
        if ($room['payment_status'] === 'paid') rk_out(['ok' => false, 'message' => 'Pembayaran untuk room ini sudah sukses.'], 409);
        if ($view['payment_merchant_ref'] !== null && $view['payment_checkout_url']) {
            rk_out(['ok' => true, 'room' => $view, 'message' => 'Link payment sudah dibuat.']);
        }
        if (!function_exists('curl_init')) rk_out(['ok' => false, 'message' => 'Ekstensi cURL server diperlukan.'], 500);
        $ref = 'RK-' . $uid . '-' . bin2hex(random_bytes(12));
        $amount = rk_total_amount($room); // harga barang + biaya jasa/fee admin (+ e-Meterai)
        cp_q($conn, "UPDATE rekber_rooms SET payment_merchant_ref=?, payment_amount=?, payment_status='unpaid', status='menunggu_pembayaran' WHERE id=? AND payment_merchant_ref IS NULL",
            'sii', $ref, $amount, $id)->close();
        try {
            $data = di_gateway('/create', [
                'method' => 'QRIS',
                'merchant_ref' => $ref,
                'amount' => $amount,
                'customer_name' => $room['buyer_name'],
                'customer_email' => $me['email'] ?: 'noreply@cekidku.my.id',
            ]);
        } catch (Throwable $e) {
            cp_q($conn, "UPDATE rekber_rooms SET payment_merchant_ref=NULL, payment_status='belum' WHERE id=? AND payment_merchant_ref=? AND payment_status='unpaid'", 'ss', $id, $ref)->close();
            throw $e;
        }
        $checkout = (string)($data['checkout_url'] ?? '');
        $qrUrl = (string)($data['qr_url'] ?? '');
        $qrString = (string)($data['qr_string'] ?? '');
        $payCode = (string)($data['pay_code'] ?? '');
        $gatewayRef = (string)($data['reference'] ?? '');
        cp_q($conn, "UPDATE rekber_rooms SET payment_reference=?, payment_method=?, payment_checkout_url=?, payment_qr_url=?, payment_qr_string=?, payment_pay_code=?, payment_json=? WHERE id=?",
            'ssssssss', $gatewayRef, (string)($data['payment_method'] ?? 'QRIS'), $checkout, $qrUrl, $qrString, $payCode,
            json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $id)->close();
        rk_add_message($conn, $id, null, 'Sistem', 'payment',
            'Link payment dibuat. Total pembayaran ' . rk_rupiah($amount) . ' (harga barang + biaya jasa). Silakan bayar untuk melanjutkan transaksi.',
            ['type' => 'payment_link', 'amount' => $amount, 'checkout_url' => $checkout, 'reference' => $gatewayRef, 'merchant_ref' => $ref]);
        rk_out(['ok' => true, 'room' => rk_view($conn, rk_row($conn, $id), $uid)]);
    }

    case 'buyer_decision': {
        $id = rk_clean($in['id'] ?? '', 32);
        $keputusan = strtolower(rk_clean($in['keputusan'] ?? '', 16));
        if (!in_array($keputusan, ['done', 'batal'], true)) rk_out(['ok' => false, 'message' => 'Keputusan tidak valid.'], 400);
        $room = rk_row($conn, $id, true);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        if (rk_member_of($conn, $id, $uid) !== 'pembeli') {
            rk_out(['ok' => false, 'message' => 'Tombol Done/Batal hanya untuk user dengan peran pembeli.'], 403);
        }
        if ($room['payment_status'] !== 'paid') rk_out(['ok' => false, 'message' => 'Pembayaran belum sukses.'], 409);
        if (!empty($room['buyer_decision'])) rk_out(['ok' => false, 'message' => 'Keputusan pembeli sudah dikirim.'], 409);
        $item = $room['item_name'];
        $body = $keputusan === 'done'
            ? 'Barang/Item ' . $item . ' sudah saya Terima dengan aman. Saya pastikan sudah tidak ada kendala, sekarang admin dapat meneruskan uang ke penjual.'
            : 'Batalkan transaksi, Barang/Item ' . $item . ' Bermasalah. Saya tidak bisa melanjutkan transaksi ini.';
        $status = $keputusan === 'done' ? 'selesai' : 'dibatalkan';
        $conn->begin_transaction();
        try {
            cp_q($conn, "UPDATE rekber_rooms SET buyer_decision=?, status=?, updated_at=NOW() WHERE id=?", 'sss', $keputusan, $status, $id)->close();
            rk_add_message($conn, $id, $uid, $myName, 'user', $body, ['type' => 'buyer_decision', 'decision' => $keputusan]);
            $conn->commit();
        } catch (Throwable $e) {
            $conn->rollback();
            throw $e;
        }
        rk_out(['ok' => true, 'room' => rk_view($conn, rk_row($conn, $id), $uid)]);
    }

    case 'create_document': {
        if (!$isAdmin) rk_out(['ok' => false, 'message' => 'Tombol Buat dokumen resmi khusus admin Rekber.'], 403);
        $id = rk_clean($in['id'] ?? '', 32);
        $room = rk_row($conn, $id, true);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        if (rk_member_of($conn, $id, $uid) !== 'admin') rk_out(['ok' => false, 'message' => 'Admin harus bergabung ke room terlebih dahulu.'], 403);
        if ($room['payment_status'] !== 'paid') rk_out(['ok' => false, 'message' => 'Pembayaran belum sukses.'], 409);
        if (($room['buyer_decision'] ?? '') !== 'done') rk_out(['ok' => false, 'message' => 'Dokumen resmi dapat dibuat setelah pembeli menyatakan Done.'], 409);
        $first = $room['document_created_at'] === null;
        if ($first) {
            $conn->begin_transaction();
            try {
                cp_q($conn, 'UPDATE rekber_rooms SET document_created_at=NOW(), updated_at=NOW() WHERE id=?', 's', $id)->close();
                rk_add_message($conn, $id, null, 'Sistem', 'system',
                    'Dokumen resmi sedang dibuat, harap tunggu sebelum meninggalkan room.',
                    ['type' => 'document_ready']);
                $conn->commit();
            } catch (Throwable $e) {
                $conn->rollback();
                throw $e;
            }
            $room = rk_row($conn, $id);
        }
        $pdf = rk_build_document_pdf($room);
        $emeteraiInfo = ['status' => $room['emeterai_status'] ?? null, 'serial_number' => $room['emeterai_serial_number'] ?? null, 'error' => ''];
        // Bubuhkan e-Meterai Peruri yang sah (mode LIVE lewat Worker) bila room memakai e-Meterai.
        // Idempotency-Key tetap sama per room agar permintaan ulang tidak ditagih dua kali.
        $needStamp = !empty($room['with_meterai']) && em_enabled(false)
            && !in_array((string)($room['emeterai_status'] ?? ''), ['stamped', 'pending'], true);
        if ($needStamp) {
            try {
                $stamped = em_stamp_pdf($pdf, 'RK-' . $room['id'] . '-' . date('Ymd'), [
                    'test' => false,
                    'document_type' => (string)em_cfg()['document_type'],
                    'corner' => (string)em_cfg()['corner'],
                    'page' => (int)em_cfg()['page'],
                    'external_ref' => $room['id'],
                    'idempotency_key' => 'RK-DOC-' . $room['id'],
                ]);
                $job = is_array($stamped['job'] ?? null) ? $stamped['job'] : [];
                if (($job['mode'] ?? '') !== 'live') throw new EmApiException('Worker mengembalikan job di luar mode live.', 409, 'INVALID_MODE');
                $emStatus = !empty($stamped['pending']) ? 'pending' : 'stamped';
                cp_q($conn, 'UPDATE rekber_rooms SET emeterai_job_id=?, emeterai_status=?, emeterai_serial_number=?, emeterai_mode=?, updated_at=NOW() WHERE id=?',
                    'sssss', (string)($job['id'] ?? ''), $emStatus, (string)($job['serial_number'] ?? ''), 'live', $room['id'])->close();
                $emeteraiInfo = ['status' => $emStatus, 'serial_number' => (string)($job['serial_number'] ?? ''), 'error' => ''];
                if (!empty($stamped['pdf_base64'])) $pdf = base64_decode((string)$stamped['pdf_base64'], true) ?: $pdf;
            } catch (Throwable $e) {
                $msg = em_friendly_error($e);
                error_log('rekber create_document emeterai: ' . $e->getMessage());
                cp_q($conn, 'UPDATE rekber_rooms SET emeterai_status=?, updated_at=NOW() WHERE id=?', 'ss', 'failed', $room['id'])->close();
                $emeteraiInfo = ['status' => 'failed', 'serial_number' => '', 'error' => $msg];
            }
        }
        $room = rk_row($conn, $id);
        rk_out([
            'ok' => true,
            'filename' => 'Dokumen-Resmi-Rekber-' . $room['id'] . '.pdf',
            'pdf_base64' => base64_encode($pdf),
            'emeterai_status' => $emeteraiInfo['status'],
            'emeterai_serial_number' => $emeteraiInfo['serial_number'],
            'emeterai_error' => $emeteraiInfo['error'],
            'room' => rk_view($conn, $room, $uid),
        ]);
    }

    case 'payment_status': {
        $id = rk_clean($in['id'] ?? '', 32);
        $room = rk_row($conn, $id);
        if (!$room) rk_out(['ok' => false, 'message' => 'Room tidak ditemukan.'], 404);
        if (!rk_member_of($conn, $id, $uid) && !$isAdmin) rk_out(['ok' => false, 'message' => 'Anda bukan peserta room ini.'], 403);
        if ($room['payment_status'] !== 'paid' && $room['payment_merchant_ref'] !== null) {
            try { rk_sync_payment($conn, $room); } catch (Throwable $e) { /* belum berubah */ }
        }
        rk_out(['ok' => true, 'room' => rk_view($conn, rk_row($conn, $id), $uid)]);
    }

    default:
        rk_out(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
}
