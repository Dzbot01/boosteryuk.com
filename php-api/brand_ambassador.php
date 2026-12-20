<?php
/**
 * brand_ambassador.php — endpoint API Brand Ambassador (khusus root domain).
 * GET  ?banners=1                    → daftar gambar promo BA aktif untuk Dashboard & Overview
 * GET  ?banner_img=<slot>&v=<ver>    → file gambar promo BA (cache 1 tahun)
 * POST JSON { token, action, ... }:
 *   me                     { page? }          → ringkasan pendapatan, tabel pesanan (tanggal, layanan, komisi), withdraw, letak gambar BA, kelayakan resign
 *   withdraw               { method, account_number, account_name?, amount } → ajukan withdraw (min Rp5.000, DANA)
 *   resign                 {}                 → (minimal 3 bulan) cabut role ke user & hapus permanen komisi + foto promote
 *   admin_list             { status? }        → (admin) data user role brand_ambassador, request withdraw, & peta posisi gambar BA
 *   admin_manual_commission { ambassador_user_id, service_name, commission, trx_created_at } → (admin) tambah komisi manual
 *   admin_withdraw_status  { id, status }     → (admin) ubah status request withdraw: proses | sukses
 *   admin_banner_save      { slot, ambassador_user_id?, image_data?, link_url?, alt_text?, active? } → (admin) simpan foto promote pada slot posisi
 *   admin_banner_delete    { slot }           → (admin) hapus foto promote dari slot posisi
 */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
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

/* ===================== PUBLIK (GET) ===================== */
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    if (isset($_GET['banner_img'])) {
        $slot = trim((string)$_GET['banner_img']);
        if (!isset(BA_BANNER_SLOTS[$slot])) ba_out(['ok' => false, 'message' => 'Slot tidak valid.'], 400);
        ba_ensure_schema($conn);
        $st = ba_q($conn, "SELECT image_data, version, active FROM brand_ambassador_banners WHERE slot = ? LIMIT 1", 's', $slot);
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if (!$row || trim((string)($row['image_data'] ?? '')) === '') {
            http_response_code(404);
            exit;
        }
        $img = trim((string)$row['image_data']);
        if (preg_match('#^data:image/(jpeg|jpg|png|webp);base64,(.+)$#is', $img, $m)) {
            $mime = strtolower($m[1]) === 'jpg' ? 'image/jpeg' : 'image/' . strtolower($m[1]);
            $bin = base64_decode(preg_replace('/\s+/', '', $m[2]), true);
            if ($bin === false) { http_response_code(404); exit; }
            header('Content-Type: ' . $mime);
            header('Cache-Control: public, max-age=31536000, immutable');
            echo $bin;
            exit;
        }
        if (preg_match('#^https?://#i', $img)) {
            header('Location: ' . $img, true, 302);
            exit;
        }
        http_response_code(404);
        exit;
    }

    if (isset($_GET['banners'])) {
        $banners = ba_list_banners($conn, ['only_active' => true]);
        ba_out(['ok' => true, 'banners' => $banners]);
    }

    ba_out(['ok' => false, 'message' => 'Permintaan GET tidak valid.'], 400);
}

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) ba_out(['ok' => false, 'message' => 'Body JSON tidak valid.'], 400);

$token = trim((string)($in['token'] ?? ''));
$action = (string)($in['action'] ?? '');
const BA_PAGE = 25;

/* ===================== ADMIN ===================== */
if ($action === 'admin_list' || $action === 'admin_manual_commission' || $action === 'admin_withdraw_status' || $action === 'admin_banner_save' || $action === 'admin_banner_delete') {
    $adminId = cp_require_admin($conn, $token, function ($m, $c) { ba_out(['ok' => false, 'message' => $c === 403 ? 'Hanya admin yang boleh membuka halaman ini.' : $m], $c); });
    ba_sync_commissions($conn);

    if ($action === 'admin_list') {
        $status = (string)($in['status'] ?? 'all');
        $ambs = ba_admin_members($conn);
        $wd = ba_admin_withdrawals($conn, $status);
        $banners = ba_list_banners($conn);
        ba_out([
            'ok'          => true,
            'ambassadors' => $ambs,
            'withdrawals' => $wd['withdrawals'],
            'counts'      => $wd['counts'],
            'totals'      => $wd['totals'],
            'banners'     => $banners,
        ]);
    }

    if ($action === 'admin_manual_commission') {
        [$ok, $res, $code] = ba_admin_add_manual_commission($conn, (int)$adminId, $in);
        if (!$ok) ba_out(['ok' => false, 'message' => $res], $code);
        ba_out([
            'ok' => true,
            'message' => 'Komisi manual berhasil ditambahkan. Notifikasi email dijadwalkan ke alamat terdaftar jika valid.',
            'commission' => $res,
            'ambassadors' => ba_admin_members($conn),
        ]);
    }

    if ($action === 'admin_banner_save') {
        [$ok, $res, $code] = ba_save_banner($conn, (int)$adminId, $in);
        if (!$ok) ba_out(['ok' => false, 'message' => $res], $code);
        ba_out([
            'ok'      => true,
            'message' => 'Posisi gambar Brand Ambassador berhasil disimpan.',
            'banner'  => $res,
            'banners' => ba_list_banners($conn),
        ]);
    }

    if ($action === 'admin_banner_delete') {
        [$ok, $res, $code] = ba_delete_banner($conn, (string)($in['slot'] ?? ''));
        if (!$ok) ba_out(['ok' => false, 'message' => $res], $code);
        ba_out([
            'ok'      => true,
            'message' => 'Gambar Brand Ambassador pada posisi tersebut telah dihapus.',
            'banners' => ba_list_banners($conn),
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
        'banners'     => ba_list_banners($conn),
    ]);
}

/* ===================== USER LOGIN (CEK STATUS BA) ===================== */
if ($token === '') ba_out(['ok' => false, 'message' => 'Silakan login terlebih dahulu.'], 401);
$uid = cp_user_id($conn, $token);
if (!$uid) ba_out(['ok' => false, 'message' => 'Sesi tidak valid. Silakan login ulang.'], 401);
$st = ba_q($conn, "SELECT id, role FROM users WHERE id = ? LIMIT 1", 'i', (int)$uid);
$u = $st->get_result()->fetch_assoc();
$st->close();
if (!$u) ba_out(['ok' => false, 'message' => 'Akun tidak ditemukan.'], 404);

$isBa = ba_is_ambassador($conn, (int)$uid);

if ($action === 'status') {
    $joinedAt = null;
    if ($isBa) {
        $st = ba_q($conn, "SELECT joined_at FROM brand_ambassadors WHERE user_id = ? LIMIT 1", 'i', (int)$uid);
        $jRow = $st->get_result()->fetch_assoc();
        $st->close();
        $joinedAt = $jRow['joined_at'] ?? null;
    }
    ba_out([
        'ok'                  => true,
        'is_brand_ambassador' => $isBa,
        'joined_at'           => $joinedAt,
    ]);
}

/* ===================== BRAND AMBASSADOR (USER DENGAN FITUR TAMBAHAN BA) ===================== */
if (!$isBa) {
    ba_out(['ok' => false, 'message' => 'Halaman ini khusus untuk Brand Ambassador.'], 403);
}

ba_sync_commissions($conn, (int)$uid);

if ($action === 'me') {
    $page = max(1, (int)($in['page'] ?? 1));
    $off = ($page - 1) * BA_PAGE;
    $summary = ba_balance($conn, (int)$uid);
    $resign = ba_resign_eligibility($summary['joined_at'] ?? null);
    $banners = ba_list_banners($conn, ['only_amb_id' => (int)$uid]);

    // Hanya kembalikan 3 kolom data pesanan sesuai ketentuan:
    // tanggal pemesanan, nama layanan yang dipesan, dan komisi.
    $st = ba_q($conn, "SELECT id, trx_created_at AS created_at, service_name, commission
                       FROM brand_ambassador_commissions
                       WHERE ambassador_user_id = ?
                       ORDER BY id DESC LIMIT " . BA_PAGE . " OFFSET $off", 'i', (int)$uid);
    $trx = [];
    foreach ($st->get_result()->fetch_all(MYSQLI_ASSOC) as $r) {
        $trx[] = [
            'id'           => (int)$r['id'],
            'created_at'   => $r['created_at'],
            'service_name' => (string)$r['service_name'],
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
        'resign'       => $resign,
        'banners'      => $banners,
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

if ($action === 'resign') {
    [$ok, $res, $code] = ba_resign($conn, (int)$uid);
    if (!$ok) ba_out(['ok' => false, 'message' => $res], $code);
    ba_out([
        'ok'      => true,
        'message' => 'Status Brand Ambassador berhasil dicabut. Akun Anda kini kembali menjadi user biasa, dan semua pendapatan komisi serta foto promote telah dihapus permanen.',
        'result'  => $res,
    ]);
}

ba_out(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
