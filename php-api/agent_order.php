<?php
/**
 * agent_order.php — Order "Sewa Agen AI" dengan pemotongan saldo REAL di database.
 * Upload ke: https://boosteryuk.com/api/agent_order.php (satu folder dengan configdb.php,
 * agent_config.php, agent_vps.php, agent_reminder.php). Format mengikuti order.php:
 * token -> users, cek saldo, potong saldo, simpan ke riwayat_pesanan. order.php TIDAK diubah.
 *
 * POST JSON: { token, tier: 'starter'|'medium'|'bisnis', months: 1..12, config, pairingMethod?: 'code'|'qr' }
 *   pairingMethod = 'code' (bawaan) → nomor ownerNumbers[0] menerima kode pairing;
 *                   'qr'            → bot menampilkan QR untuk discan user.
 *   config = konfigurasi bot berbentuk persis config.json (botName, ownerName, botVersion,
 *            ownerNumbers[], stickerData{packname,author}, channelID,
 *            prefix{multi,single,list[]}, kyyzz{apikey,base},
 *            messages{wait[], permission{owner,group,private,admin,botAdmin,registered}}).
 * Resp     : { ok, orderId, status, new_balance, serviceName, price, dueDate }
 *
 * Alur:
 *  1. Validasi token (tabel sessions, belum kedaluwarsa) -> ambil user dari tabel users.
 *  2. Hitung harga DI SERVER dari paket x durasi (harga dari client diabaikan).
 *  3. Potong saldo secara atomik (UPDATE ... WHERE balance >= harga) -> anti saldo minus/double klik.
 *  4. Simpan riwayat_pesanan status 'pending'.
 *  5. Minta VPS (tunnel wa-origin) membuat sesi agen + kirim kode pairing ke email user.
 *     Gagal -> saldo DIKEMBALIKAN otomatis & riwayat diubah jadi 'batal'.
 *     Berhasil -> riwayat jadi 'proses'.
 */
header("Access-Control-Allow-Origin: *");
header("Content-Type: application/json; charset=UTF-8");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

error_reporting(0);
// Tangkap fatal/uncaught exception agar browser mendapat alasan jelas, bukan HTTP 500 polos.
ob_start();
register_shutdown_function(function () {
    $e = error_get_last();
    if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        while (ob_get_level()) ob_end_clean();
        if (!headers_sent()) { http_response_code(200); header('Content-Type: application/json; charset=UTF-8'); }
        echo json_encode(['ok' => false, 'message' => 'PHP error: ' . $e['message'], 'orderId' => null]);
    }
});

function reply($data, $code = 200) {
    while (ob_get_level()) ob_end_clean();
    http_response_code($code);
    echo json_encode($data);
    exit;
}

foreach (['configdb.php', 'riwayat_schema.php', 'agent_reminder.php', 'child_panel_lib.php', 'agent_vps.php'] as $lib) {
    if (!is_file(__DIR__ . '/' . $lib)) {
        reply(['ok' => false, 'message' => "File $lib belum di-upload ke folder /api hosting.", 'orderId' => null], 502);
    }
}
require 'configdb.php'; // menyediakan $conn (mysqli) + getUserIdByToken()
require_once __DIR__ . '/riwayat_schema.php'; // kolom order_type, paket, durasi_bulan, jatuh_tempo, ...
require_once __DIR__ . '/agent_reminder.php';
require_once __DIR__ . '/child_panel_lib.php'; // markup harga child panel (subdomain)
require_once __DIR__ . '/agent_vps.php'; // klien HTTP bersama ke bot/server.js di VPS bot
if (isset($conn) && $conn instanceof mysqli) $conn->set_charset('utf8mb4');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') reply(["ok" => false, "message" => "Gunakan POST"], 405);

$data   = json_decode(file_get_contents("php://input"), true) ?: [];
$token  = trim($data['token'] ?? '');
$tierId = strtolower(trim($data['tier'] ?? ''));
$months = (int)($data['months'] ?? 1);
$pairingMethod = ($data['pairingMethod'] ?? 'code') === 'qr' ? 'qr' : 'code';
$platform = 'whatsapp';

/** Validasi & normalisasi config.json bot → bentuk kanonik yang dikirim ke VPS. */
function clean_agent_config($raw) {
    if (!is_array($raw)) return [null, 'Konfigurasi agen (config) wajib berupa objek.'];
    $cut = function ($s, $max) { return function_exists('mb_substr') ? mb_substr($s, 0, $max, 'UTF-8') : substr($s, 0, $max * 2); };
    $str = function ($v, $max = 500) use ($cut) { return $cut(trim(strip_tags((string)$v)), $max); };
    $arr = function ($v, $max = 40) use ($str) {
        if (!is_array($v)) return [];
        return array_values(array_map(function ($x) use ($max, $str) { return $str($x, $max); }, array_slice($v, 0, $max)));
    };
    $botName    = $str($raw['botName'] ?? '', 80);
    $ownerName  = $str($raw['ownerName'] ?? '', 80);
    $botVersion = $str($raw['botVersion'] ?? '', 30);
    $channelID  = $str($raw['channelID'] ?? '', 120);
    if ($botName === '' || $ownerName === '' || $botVersion === '' || $channelID === '') {
        return [null, 'Field wajib config: botName, ownerName, botVersion, channelID.'];
    }
    $nums = [];
    foreach ($arr($raw['ownerNumbers'] ?? [], 20) as $n) {
        $d = preg_replace('/\D/', '', $n);
        if (strlen($d) >= 9) $nums[] = $d;
    }
    if (!$nums) return [null, 'ownerNumbers wajib berisi minimal satu nomor WhatsApp pemilik.'];

    $sticker = is_array($raw['stickerData'] ?? null) ? $raw['stickerData'] : [];
    $prefix  = is_array($raw['prefix'] ?? null) ? $raw['prefix'] : [];
    $kyyzz   = is_array($raw['kyyzz'] ?? null) ? $raw['kyyzz'] : [];
    $messages = is_array($raw['messages'] ?? null) ? $raw['messages'] : [];
    $perm    = is_array($messages['permission'] ?? null) ? $messages['permission'] : [];

    $cfg = [
        'botName'     => $botName,
        'ownerName'   => $ownerName,
        'botVersion'  => $botVersion,
        'ownerNumbers'=> $nums,
        'stickerData' => [
            'packname' => $str($sticker['packname'] ?? $botName, 80),
            'author'   => $str($sticker['author'] ?? $ownerName, 80),
        ],
        'channelID'   => $channelID,
        'prefix'      => [
            'multi'  => !empty($prefix['multi']),
            'single' => $str($prefix['single'] ?? '.', 10),
            'list'   => array_values(array_filter($arr($prefix['list'] ?? [], 20), 'strlen')),
        ],
        'kyyzz'       => [
            'apikey' => $cut(trim((string)($kyyzz['apikey'] ?? '')), 300),
            'base'   => $str($kyyzz['base'] ?? 'https://api.kyzzz.xyz', 200),
        ],
        'messages'    => [
            'wait'       => array_values(array_filter($arr($messages['wait'] ?? [], 40), 'strlen')),
            'permission' => [
                'owner'      => (string)($perm['owner'] ?? ''),
                'group'      => (string)($perm['group'] ?? ''),
                'private'    => (string)($perm['private'] ?? ''),
                'admin'      => (string)($perm['admin'] ?? ''),
                'botAdmin'   => (string)($perm['botAdmin'] ?? ''),
                'registered' => (string)($perm['registered'] ?? ''),
            ],
        ],
    ];
    if ($cfg['prefix']['single'] === '') return [null, 'prefix.single wajib diisi.'];
    if ($cfg['kyyzz']['apikey'] === '') return [null, 'kyyzz.apikey wajib diisi.'];
    return [$cfg, null];
}

list($config, $configErr) = clean_agent_config($data['config'] ?? null);
$phone = $config['ownerNumbers'][0] ?? '';
$nama  = $config['botName'] ?? '';

/* ===== Harga paket (sumber kebenaran ada di server) ===== */
$TIERS = [
    'starter' => ['name' => 'Starter', 'price' => 10000, 'pg' => false],
    'medium'  => ['name' => 'Medium',  'price' => 39000, 'pg' => false],
    'bisnis'  => ['name' => 'Bisnis',  'price' => 75000, 'pg' => true],
];
if (!isset($TIERS[$tierId])) reply(["ok" => false, "message" => "Paket tidak valid."], 400);
if ($months < 1 || $months > 12) reply(["ok" => false, "message" => "Durasi sewa 1–12 bulan."], 400);
if ($configErr) reply(["ok" => false, "message" => $configErr], 400);
if ($token === '') reply(["ok" => false, "message" => "Token wajib diisi."], 400);

$tier  = $TIERS[$tierId];
$basePrice = (float)($tier['price'] * $months);
// Child panel: harga = harga dasar + markup panel (dihitung di server, tidak pernah di bawah harga dasar).
$tenant = null;
try { $tenant = cp_resolve($conn); } catch (Throwable $e) { $tenant = null; }
$price = cp_apply_markup($basePrice, $tenant, 'agent');

/* ===== 1. Token -> user ===== */
$user_id = function_exists('getUserIdByToken') ? getUserIdByToken($token) : null;
if (!$user_id) {
    // cadangan: sama seperti order.php
    $st = $conn->prepare("SELECT user_id FROM sessions WHERE token = ? LIMIT 1");
    $st->bind_param("s", $token);
    $st->execute();
    $user_id = $st->get_result()->fetch_assoc()['user_id'] ?? null;
    $st->close();
}
if (!$user_id) reply(["ok" => false, "message" => "Token tidak valid", "orderId" => null], 401);

$st = $conn->prepare("SELECT id, balance, name, email FROM users WHERE id = ? LIMIT 1");
$st->bind_param("i", $user_id);
$st->execute();
$user = $st->get_result()->fetch_assoc();
$st->close();
if (!$user) reply(["ok" => false, "message" => "User tidak ditemukan"], 401);
if (empty($user['email'])) reply(["ok" => false, "message" => "Email akun kosong — kode pairing tidak bisa dikirim."], 400);

/* ===== 2-3. Potong saldo secara atomik ===== */
$st = $conn->prepare("UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?");
$st->bind_param("did", $price, $user_id, $price);
$st->execute();
$charged = $st->affected_rows === 1;
$st->close();
if (!$charged) {
    reply(["ok" => false, "message" => "Saldo tidak cukup. Butuh Rp " . number_format($price, 0, ',', '.') . ", saldo Rp " . number_format((float)$user['balance'], 0, ',', '.'), "orderId" => null], 400);
}

/* ===== 4. Simpan riwayat (pending) ===== */
$orderId = 'AI' . time() . mt_rand(100, 999);
$due     = strtotime("+$months month");
$bulan   = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
$dueStr  = date('j', $due) . ' ' . $bulan[(int)date('n', $due)] . ' ' . date('Y', $due);
$serviceName = "Agen AI WhatsApp {$tier['name']} - Jatuh tempo $dueStr";
$status  = 'pending';

$dueSql = date('Y-m-d 23:59:59', $due);
$saved  = false;
$dbErr  = '';
try {
    if (riwayat_ensure_columns($conn)) {
        $type   = 'agent_ai';
        $paket  = $tier['name'];
        // Konfigurasi bot dari form order (dipakai "Agen AI Saya" & sinkron ke VPS).
        // kyyzz.apikey sengaja TIDAK disimpan di riwayat pesanan — hanya dikirim ke VPS.
        $publicConfig = $config;
        unset($publicConfig['kyyzz']['apikey']);
        $detail = json_encode([
            'config'          => $publicConfig,
            'platform'        => $platform,
            'pairingMethod'   => $pairingMethod,
            'tier'            => $tierId,
            'child_panel_id'  => $tenant['id'] ?? null,
            'harga_dasar'     => $basePrice,
        ], JSON_UNESCAPED_UNICODE);
        $st = $conn->prepare("INSERT INTO riwayat_pesanan
            (user_id, order_id, service_name, quantity, price, status, order_type, paket, durasi_bulan, jatuh_tempo, target, detail)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
        if ($st) {
            $st->bind_param("issidsssisss", $user_id, $orderId, $serviceName, $months, $price, $status,
                $type, $paket, $months, $dueSql, $phone, $detail);
            $saved = $st->execute();
            $dbErr = (string)$st->error;
            $st->close();
        } else $dbErr = (string)$conn->error;
    }
    if (!$saved) {
        // cadangan bila ALTER TABLE tidak diizinkan hosting: format kolom lama
        $st = $conn->prepare("INSERT INTO riwayat_pesanan (user_id, order_id, service_name, quantity, price, status) VALUES (?,?,?,?,?,?)");
        if ($st) {
            $st->bind_param("issids", $user_id, $orderId, $serviceName, $months, $price, $status);
            $saved = $st->execute();
            $dbErr = (string)$st->error;
            $st->close();
        } else $dbErr = (string)$conn->error;
    }
} catch (Throwable $e) {
    $dbErr = $e->getMessage();
}
if (!$saved) {
    // riwayat gagal disimpan -> jangan biarkan saldo terpotong tanpa catatan
    try {
        $st = $conn->prepare("UPDATE users SET balance = balance + ? WHERE id = ?");
        $st->bind_param("di", $price, $user_id);
        $st->execute();
        $st->close();
    } catch (Throwable $e) { /* abaikan */ }
    reply(["ok" => false, "message" => "Gagal menyimpan riwayat pesanan. Saldo dikembalikan." . ($dbErr !== '' ? " (DB: $dbErr)" : ''), "refunded" => true], 500);
}

function refund_and_fail($conn, $user_id, $price, $orderId, $msg) {
    $st = $conn->prepare("UPDATE users SET balance = balance + ? WHERE id = ?");
    $st->bind_param("di", $price, $user_id);
    $st->execute();
    $st->close();
    $batal = 'batal';
    $st = $conn->prepare("UPDATE riwayat_pesanan SET status = ? WHERE order_id = ? AND user_id = ?");
    $st->bind_param("ssi", $batal, $orderId, $user_id);
    $st->execute();
    $st->close();
    reply(["ok" => false, "message" => "$msg Saldo sudah dikembalikan.", "orderId" => $orderId, "refunded" => true], 502);
}

/* ===== 5. Minta VPS bot membuat SESI BARU + config.json milik user ini ===== */
$vpsCfg = agent_vps_credentials();
if (!$vpsCfg['token']) refund_and_fail($conn, $user_id, $price, $orderId, "Server agen belum dikonfigurasi (agent_config.php / AGENT_TOKEN).");

list($code, $resp, $cerr) = agent_vps_request('POST', '/session', [
    'orderId' => $orderId,
    'phone'   => $phone,
    'email'   => $user['email'],
    'config'         => $config, // persis config.json bot, dipakai bot/server.js menulis config.json per sesi
    'pairingMethod'  => $pairingMethod, // 'code' → ownerNumbers[0] menerima pairing code; 'qr' → QR
    'paket'          => "WhatsApp {$tier['name']}",
], 25);
$vps = agent_vps_relay($code, $resp);

if (!$vps || empty($vps['ok'])) {
    $why = $cerr ?: ($vps['message'] ?? "VPS HTTP $code (body kosong)");
    refund_and_fail($conn, $user_id, $price, $orderId, "Gagal menyiapkan agen di VPS bot [HTTP $code]: $why.");
}

/* ===== Berhasil -> status proses ===== */
$proses = 'proses';
$st = $conn->prepare("UPDATE riwayat_pesanan SET status = ? WHERE order_id = ? AND user_id = ?");
$st->bind_param("ssi", $proses, $orderId, $user_id);
$st->execute();
$st->close();

// Child panel: pendapatan BELUM dicatat di sini. Dicatat setelah WhatsApp tertaut (riwayat 'selesai')
// oleh agent_lifecycle.php; bila waktu tautan habis, order 'batal' + saldo di-refund tanpa pendapatan.
if ($tenant) {
    try { cp_touch_activity($conn, $tenant['id'], $user_id, 'order'); } catch (Throwable $e) { /* abaikan */ }
}

$st = $conn->prepare("SELECT balance FROM users WHERE id = ? LIMIT 1");
$st->bind_param("i", $user_id);
$st->execute();
$new_balance = (float)($st->get_result()->fetch_assoc()['balance'] ?? 0);
$st->close();

// Jadwalkan email pengingat berdasarkan hitungan hari ke jatuh tempo (dijalankan setelah respons).
agent_reminder_after_response(fn() => agent_reminder_plan_order($conn, $orderId));

reply([
    "ok"          => true,
    "message"     => "Pesanan dibuat. Kode pairing dikirim ke email.",
    "orderId"     => $orderId,
    "status"      => $vps['status'] ?? 'starting',
    "new_balance" => $new_balance,
    "serviceName" => $serviceName,
    "price"       => $price,
    "dueDate"     => $dueStr,
    "jatuhTempo"  => $dueSql,
]);
