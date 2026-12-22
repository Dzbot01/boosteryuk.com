<?php
/**
 * gift_checkin.php — Hadiah check-in harian (widget GIF pojok kanan bawah).
 *
 * Upload ke /api bersama configdb.php, child_panel_lib.php, plus_trial_lib.php.
 *
 * POST {action:'get'|'claim', token}
 *   - Satu check-in per akun per tanggal WIB (Asia/Jakarta); idempoten lewat receipt unik.
 *   - Check-in PERTAMA kali untuk SEMUA user → PLUS TRIAL 24 jam (tabel user_plus_trials).
 *   - Sesudahnya: 50% Saldo Rp 5, 5% PLUS TRIAL 24 jam, 45% ZONK.
 *   - User yang SUDAH memiliki PLUS (permanen / EXTRA / trial aktif): hadiah trial
 *     otomatis dikonversi menjadi Saldo Rp 5.
 *   - PLUS TRIAL memberi akses & harga termurah yang sama dengan PLUS PERMANENT
 *     lewat plus_trial_lib.php (dipakai order_price.php & plan_upgrade.php),
 *     habis dengan sendirinya setelah 24 jam tanpa perlu cron.
 *   - Saldo Rp 5 langsung menambah users.balance di database dalam transaksi yang sama
 *     dengan pencatatan receipt.
 */
ob_start();
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

function gc_out($r, $code = 200) {
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    echo json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
set_exception_handler(function ($e) {
    error_log('gift_checkin: ' . $e->getMessage());
    gc_out(['ok' => false, 'message' => 'Check-in belum dapat diproses. Coba lagi nanti.'], 500);
});

require __DIR__ . '/configdb.php';
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/plus_trial_lib.php';
if (isset($conn) && $conn instanceof mysqli) $conn->set_charset('utf8mb4');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') gc_out(['ok' => false, 'message' => 'Gunakan POST.'], 405);
$raw = file_get_contents('php://input');
$in = json_decode($raw, true);
if (!is_array($in) || strlen($raw) > 4000) gc_out(['ok' => false, 'message' => 'Data tidak valid.'], 400);

$uid = (int)cp_user_id($conn, $in['token'] ?? '');
if (!$uid) gc_out(['ok' => false, 'message' => 'Silakan login ulang untuk check-in.'], 401);
$action = (string)($in['action'] ?? '');
if (!in_array($action, ['get', 'claim'], true)) gc_out(['ok' => false, 'message' => 'Aksi tidak valid.'], 400);

/** Tanggal & batas hari berikutnya di WIB (Asia/Jakarta). */
function gc_calendar() {
    $d = (new DateTimeImmutable('@' . time()))->setTimezone(new DateTimeZone('Asia/Jakarta'));
    return [$d->format('Y-m-d'), $d->modify('+1 day')->setTime(0, 0, 0)->getTimestamp()];
}

function gc_ensure_schema($conn) {
    $conn->query("CREATE TABLE IF NOT EXISTS gift_checkin_receipts (
        user_id       INT NOT NULL,
        checkin_date  DATE NOT NULL,
        reward_type   VARCHAR(16) NOT NULL COMMENT 'zonk | balance | trial',
        reward_amount INT NOT NULL DEFAULT 0,
        trial_until   DATETIME NULL COMMENT 'UTC, untuk reward trial',
        converted     TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'trial dikonversi ke saldo karena sudah PLUS',
        created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, checkin_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    // Trial memakai tabel yang sama dengan Daily Streak; dibuat bila migrasi streak belum dijalankan.
    $conn->query("CREATE TABLE IF NOT EXISTS user_plus_trials (
        user_id    INT NOT NULL PRIMARY KEY,
        started_at DATETIME NOT NULL,
        expires_at DATETIME NOT NULL,
        updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/** Kolom flag Plus pada tabel users (nama bisa berbeda antar instalasi). */
function gc_users_plus_column($conn) {
    static $col = false;
    if ($col !== false) return $col;
    $col = null;
    try {
        $res = $conn->query('SHOW COLUMNS FROM users');
        $have = [];
        while ($res && ($r = $res->fetch_assoc())) $have[strtolower($r['Field'])] = $r['Field'];
        foreach (['plus_active', 'is_plus', 'plusactive', 'plus', 'is_vip', 'vip'] as $c) {
            if (isset($have[$c])) { $col = $have[$c]; break; }
        }
    } catch (Throwable $e) { $col = null; }
    return $col;
}

/** Apakah akun sudah memiliki PLUS (permanen, EXTRA, atau trial aktif)? */
function gc_has_plus($conn, $uid) {
    try {
        $st = cp_q($conn, 'SELECT plus_active, extra_until FROM user_plans WHERE user_id = ? LIMIT 1', 'i', $uid);
        $plan = $st->get_result()->fetch_assoc();
        $st->close();
        if ($plan && ((int)$plan['plus_active'] === 1 || (!empty($plan['extra_until']) && strtotime($plan['extra_until'] . ' UTC') > time()))) {
            return true;
        }
    } catch (Throwable $e) { /* tabel belum ada */ }
    $col = gc_users_plus_column($conn);
    if ($col) {
        $st = cp_q($conn, "SELECT `$col` AS p FROM users WHERE id = ? LIMIT 1", 'i', $uid);
        $r = $st->get_result()->fetch_assoc();
        $st->close();
        if (!empty($r['p']) && $r['p'] !== '0') return true;
    }
    return (bool)pt_trial_until($conn, $uid);
}

function gc_permanent_plus($conn, $uid) {
    try {
        $st = cp_q($conn, 'SELECT plus_active FROM user_plans WHERE user_id = ? LIMIT 1', 'i', $uid);
        $plan = $st->get_result()->fetch_assoc();
        $st->close();
        if ($plan && (int)$plan['plus_active'] === 1) return true;
    } catch (Throwable $e) { /* abaikan */ }
    $col = gc_users_plus_column($conn);
    if (!$col) return false;
    $st = cp_q($conn, "SELECT `$col` AS p FROM users WHERE id = ? LIMIT 1", 'i', $uid);
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    return !empty($r['p']) && $r['p'] !== '0';
}

function gc_reward_from_row($row) {
    $type = (string)($row['reward_type'] ?? 'zonk');
    if (!in_array($type, ['zonk', 'balance', 'trial'], true)) $type = 'zonk';
    $until = !empty($row['trial_until']) ? str_replace(' ', 'T', $row['trial_until']) . 'Z' : null;
    $converted = (bool)($row['converted'] ?? false);
    $amount = $type === 'balance' ? (int)($row['reward_amount'] ?? 5) : 0;
    $message = $type === 'trial'
        ? 'PLUS TRIAL 24 Jam aktif! Kamu mendapat harga termurah seperti PLUS PERMANENT selama 24 jam.'
        : ($type === 'balance'
            ? ($converted ? 'Kamu sudah memiliki PLUS, jadi hadiah trial dikonversi menjadi Saldo Rp 5.' : 'Saldo Rp 5 langsung ditambahkan ke akun kamu.')
            : 'Zonk! Belum beruntung hari ini, coba lagi besok.');
    return ['type' => $type, 'amount' => $amount, 'trial_until' => $until, 'converted' => $converted, 'message' => $message];
}

function gc_state($conn, $uid, $today, $next, $balance) {
    $st = cp_q($conn, 'SELECT * FROM gift_checkin_receipts WHERE user_id = ? AND checkin_date = ? LIMIT 1', 'is', $uid, $today);
    $todayRow = $st->get_result()->fetch_assoc();
    $st->close();
    $st = cp_q($conn, 'SELECT 1 FROM gift_checkin_receipts WHERE user_id = ? LIMIT 1', 'i', $uid);
    $ever = (bool)$st->get_result()->fetch_assoc();
    $st->close();
    $trialUntil = pt_trial_until($conn, $uid);
    $permanent = gc_permanent_plus($conn, $uid);
    return [
        'today' => $today,
        'next_day_at' => $next,
        'claimed_today' => (bool)$todayRow,
        'first_checkin_done' => $ever,
        'reward' => $todayRow ? gc_reward_from_row($todayRow) : null,
        'balance' => (float)$balance,
        'plus_active' => $permanent || (bool)$trialUntil,
        'plus_permanent' => $permanent,
        'plus_trial_active' => (bool)$trialUntil,
        'plus_trial_until' => $trialUntil,
    ];
}

try {
    gc_ensure_schema($conn);
    $conn->begin_transaction();
    // Lock baris user agar kredit saldo, trial, dan receipt atomik antar tab/request.
    $st = cp_q($conn, 'SELECT balance FROM users WHERE id = ? FOR UPDATE', 'i', $uid);
    $u = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$u) throw new DomainException('Akun tidak ditemukan.');
    [$today, $next] = gc_calendar();

    $reward = null;
    $alreadyClaimed = false;
    if ($action === 'claim') {
        $st = cp_q($conn, 'SELECT * FROM gift_checkin_receipts WHERE user_id = ? AND checkin_date = ? FOR UPDATE', 'is', $uid, $today);
        $existing = $st->get_result()->fetch_assoc();
        $st->close();
        if ($existing) {
            // Idempoten: klik ulang / refresh / tab lain TIDAK memberi hadiah kedua.
            $alreadyClaimed = true;
            $reward = gc_reward_from_row($existing);
        } else {
            $st = cp_q($conn, 'SELECT 1 FROM gift_checkin_receipts WHERE user_id = ? LIMIT 1', 'i', $uid);
            $firstCheckin = !(bool)$st->get_result()->fetch_assoc();
            $st->close();

            $hasPlus = gc_has_plus($conn, $uid);
            if ($firstCheckin) {
                // Semua user pertama kali check-in mendapat PLUS TRIAL 24 Jam.
                $type = 'trial';
            } else {
                // Setelahnya: 5% PLUS TRIAL, 50% Saldo Rp 5, 45% ZONK.
                $roll = random_int(1, 100);
                $type = $roll <= 5 ? 'trial' : ($roll <= 55 ? 'balance' : 'zonk');
            }
            $converted = 0;
            if ($type === 'trial' && $hasPlus) {
                // User yang sudah punya PLUS → konversi hadiah trial menjadi Saldo Rp 5.
                $type = 'balance';
                $converted = 1;
            }

            $amount = $type === 'balance' ? 5 : 0;
            $until = null;
            if ($type === 'trial') {
                // Perpanjang dari expiry trial aktif bila ada, jangan pernah memendekkan.
                $st = cp_q($conn, 'SELECT expires_at FROM user_plus_trials WHERE user_id = ? FOR UPDATE', 'i', $uid);
                $trial = $st->get_result()->fetch_assoc();
                $st->close();
                $base = $trial ? max(time(), strtotime($trial['expires_at'] . ' UTC')) : time();
                $until = gmdate('Y-m-d H:i:s', $base + 86400);
                cp_q($conn, 'INSERT INTO user_plus_trials (user_id, started_at, expires_at) VALUES (?, UTC_TIMESTAMP(), ?)
                            ON DUPLICATE KEY UPDATE started_at = UTC_TIMESTAMP(), expires_at = VALUES(expires_at)',
                    'is', $uid, $until)->close();
            }
            if ($amount) {
                cp_q($conn, 'UPDATE users SET balance = balance + ? WHERE id = ?', 'ii', $amount, $uid)->close();
                $u['balance'] = (float)$u['balance'] + $amount;
            }
            cp_q($conn, 'INSERT INTO gift_checkin_receipts (user_id, checkin_date, reward_type, reward_amount, trial_until, converted)
                         VALUES (?, ?, ?, ?, ?, ?)',
                'issisi', $uid, $today, $type, $amount, $until, $converted)->close();

            $reward = gc_reward_from_row([
                'reward_type' => $type,
                'reward_amount' => $amount,
                'trial_until' => $until,
                'converted' => $converted,
            ]);
        }
    }

    $state = gc_state($conn, $uid, $today, $next, $u['balance']);
    $conn->commit();
    gc_out(['ok' => true, 'already_claimed' => $alreadyClaimed, 'reward' => $reward, 'state' => $state]);
} catch (Throwable $e) {
    try { $conn->rollback(); } catch (Throwable $ignored) {}
    error_log('gift_checkin: ' . $e->getMessage());
    gc_out(['ok' => false, 'message' => $e instanceof DomainException ? $e->getMessage() : 'Check-in gagal diproses. Coba lagi nanti.'], 409);
}
