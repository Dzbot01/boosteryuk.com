<?php
/**
 * brand_ambassador.php — endpoint API Brand Ambassador (khusus root domain).
 * POST JSON { token, action, ... }:
 *   me                     { page? }          → ringkasan pendapatan, tabel transaksi user (root domain), riwayat withdraw
 *   withdraw               { method, account_number, account_name?, amount } → ajukan withdraw (min Rp5.000, DANA)
 *   admin_list             { status? }        → (admin) data user role brand_ambassador + tabel request withdraw
 *   admin_withdraw_status  { id, status }     → (admin) ubah status request withdraw: proses | sukses
 */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
error_reporting(0);

require 'configdb.php';
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/brand_ambassador_lib.php';
if (isset($conn) && $conn instanceof mysqli) $conn->set_charset('utf8mb4');

function ba_out($d, $c = 200) { http_response_code($c); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
set_exception_handler(function ($e) { ba_out(['ok' => false, 'message' => 'Kesalahan server: ' . $e->getMessage()], 500); });

// Fitur Brand Ambassador & komisinya hanya berlaku di root domain (bukan child panel).
if (!empty($_SERVER['HTTP_X_CHILD_PANEL'])) {
    ba_out(['ok' => false, 'message' => 'Fitur Brand Ambassador hanya tersedia di domain utama.'], 403);
}

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) ba_out(['ok' => false, 'message' => 'Body JSON tidak valid.'], 400);

$token = trim((string)($in['token'] ?? ''));
$action = (string)($in['action'] ?? '');
const BA_PAGE = 25;

/* ===================== ADMIN ===================== */
if ($action === 'admin_list' || $action === 'admin_withdraw_status') {
    $adminId = cp_require_admin($conn, $token, function ($m, $c) { ba_out(['ok' => false, 'message' => $c === 403 ? 'Hanya admin yang boleh membuka halaman ini.' : $m], $c); });
    ba_sync_commissions($conn);

    if ($action === 'admin_list') {
        $status = (string)($in['status'] ?? 'all');
        $ambs = ba_admin_members($conn);
        $wd = ba_admin_withdrawals($conn, $status);
        ba_out([
            'ok'          => true,
            'ambassadors' => $ambs,
            'withdrawals' => $wd['withdrawals'],
            'counts'      => $wd['counts'],
            'totals'      => $wd['totals'],
        ]);
    }

    // admin_withdraw_status
    $id = (int)($in['id'] ?? 0);
    $status = strtolower(trim((string)($in['status'] ?? '')));
    if ($id <= 0 || !in_array($status, ['proses', 'sukses'], true)) {
        ba_out(['ok' => false, 'message' => 'Status withdraw hanya boleh: proses atau sukses.'], 400);
    }
    $st = ba_q($conn, "SELECT id, user_id, amount, status FROM brand_ambassador_withdrawals WHERE id = ? LIMIT 1", 'i', $id);
    $existing = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$existing) ba_out(['ok' => false, 'message' => 'Data request withdraw tidak ditemukan.'], 404);

    if ($status === 'sukses') {
        ba_q($conn, "UPDATE brand_ambassador_withdrawals SET status = 'sukses', processed_at = NOW(), processed_by = ? WHERE id = ?", 'ii', (int)$adminId, $id)->close();
    } else {
        ba_q($conn, "UPDATE brand_ambassador_withdrawals SET status = 'proses', processed_at = NULL, processed_by = NULL WHERE id = ?", 'i', $id)->close();
    }

    $ambs = ba_admin_members($conn);
    $wd = ba_admin_withdrawals($conn, (string)($in['filter'] ?? 'all'));
    $uc = ba_table_cols($conn, 'users');
    $un = isset($uc['username']) ? 'u.username' : 'NULL';
    $stRow = ba_q($conn, "SELECT w.*, u.name AS user_name, $un AS username, u.email AS user_email
                          FROM brand_ambassador_withdrawals w LEFT JOIN users u ON u.id = w.user_id
                          WHERE w.id = ? LIMIT 1", 'i', $id);
    $rawUpdated = $stRow->get_result()->fetch_assoc();
    $stRow->close();
    $updatedRow = $rawUpdated ? ba_withdraw_row_public($rawUpdated) : null;
    ba_out([
        'ok'          => true,
        'message'     => 'Status withdraw diperbarui menjadi ' . ($status === 'sukses' ? 'Sukses' : 'Proses') . '.',
        'withdrawal'  => $updatedRow,
        'ambassadors' => $ambs,
        'withdrawals' => $wd['withdrawals'],
        'counts'      => $wd['counts'],
        'totals'      => $wd['totals'],
    ]);
}

/* ===================== BRAND AMBASSADOR (USER) ===================== */
if ($token === '') ba_out(['ok' => false, 'message' => 'Silakan login terlebih dahulu.'], 401);
$uid = cp_user_id($conn, $token);
if (!$uid) ba_out(['ok' => false, 'message' => 'Sesi tidak valid. Silakan login ulang.'], 401);
$st = ba_q($conn, "SELECT id, role FROM users WHERE id = ? LIMIT 1", 'i', (int)$uid);
$u = $st->get_result()->fetch_assoc();
$st->close();
if (!$u || strtolower((string)($u['role'] ?? '')) !== BA_ROLE) {
    ba_out(['ok' => false, 'message' => 'Halaman ini khusus untuk Brand Ambassador.'], 403);
}

ba_sync_commissions($conn, (int)$uid);

if ($action === 'me') {
    $page = max(1, (int)($in['page'] ?? 1));
    $off = ($page - 1) * BA_PAGE;
    $summary = ba_balance($conn, (int)$uid);

    // Hanya kembalikan kolom yang diperlukan halaman Brand Ambassador:
    // tanggal transaksi, nama layanan, harga, dan komisi (tanpa data pribadi pembeli).
    $st = ba_q($conn, "SELECT id, trx_created_at AS created_at, service_name, price, commission
                       FROM brand_ambassador_commissions
                       WHERE ambassador_user_id = ?
                       ORDER BY id DESC LIMIT " . BA_PAGE . " OFFSET $off", 'i', (int)$uid);
    $trx = [];
    foreach ($st->get_result()->fetch_all(MYSQLI_ASSOC) as $r) {
        $trx[] = [
            'id'           => (int)$r['id'],
            'created_at'   => $r['created_at'],
            'service_name' => (string)$r['service_name'],
            'price'        => (float)$r['price'],
            'commission'   => (float)$r['commission'],
        ];
    }
    $st->close();

    $st = ba_q($conn, "SELECT * FROM brand_ambassador_withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 50", 'i', (int)$uid);
    $wds = array_map('ba_withdraw_row_public', $st->get_result()->fetch_all(MYSQLI_ASSOC));
    $st->close();

    ba_out([
        'ok'           => true,
        'summary'      => $summary,
        'transactions' => $trx,
        'withdrawals'  => $wds,
        'total'        => $summary['total_transactions'],
        'page'         => $page,
        'per_page'     => BA_PAGE,
    ]);
}

if ($action === 'withdraw') {
    [$ok, $res, $code] = ba_withdraw_request($conn, (int)$uid, $in);
    if (!$ok) ba_out(['ok' => false, 'message' => $res], $code);
    $summary = ba_balance($conn, (int)$uid);
    $st = ba_q($conn, "SELECT * FROM brand_ambassador_withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 50", 'i', (int)$uid);
    $wds = array_map('ba_withdraw_row_public', $st->get_result()->fetch_all(MYSQLI_ASSOC));
    $st->close();
    ba_out([
        'ok'          => true,
        'message'     => 'Permintaan withdraw sebesar Rp' . number_format((float)$res['amount'], 0, ',', '.') . ' via DANA berhasil diajukan.',
        'withdrawal'  => $res,
        'summary'     => $summary,
        'withdrawals' => $wds,
    ]);
}

ba_out(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
