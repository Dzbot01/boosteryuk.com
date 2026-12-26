<?php
/**
 * agent.php — Proxy website -> VPS (Agen Sewa AI) lewat Cloudflare tunnel.
 * Upload ke: https://boosteryuk.com/api/agent.php
 *
 * Token & origin disimpan DI SERVER (bukan browser), dibaca lewat agent_vps.php:
 *   - env: AGENT_TOKEN, AGENT_ORIGIN (atau AGENT_BOT_ORIGIN)
 *   - atau file api/agent_config.php :  <?php return ['token'=>'...','origin'=>'https://wa-origin.boosteryuk.com'];
 *
 * Aksi (?action=):
 *   - resend  POST {token, orderId}      -> reset email pairing & minta kode baru ke VPS bot (hanya pemilik order)
 *   - config  GET  ?id=<orderId>&token=  -> { config (apikey disamarkan __KEEP__), hasApiKey, status, botRunning }
 *   - config  POST {token, orderId, config} -> perbarui config.json di VPS (apikey __KEEP__ = tidak diubah)
 *   - stop    POST {token, orderId}      -> hentikan bot (kredensial & config tetap)
 *   - restart POST {token, orderId}      -> jalankan ulang bot dari config.json & kredensial
 *   - status  GET  ?id=<orderId>&token=  -> { status, hasCode, code, phone, botJid, log, remainingSec, refunded? }
 *             Bila VPS mengeluarkan kode pairing, PHP mengirimkannya ke email user sekali
 *             (agent_reminder.php → agent_pairing_mail).
 *             status 'expired' (10 menit tanpa tautan) → saldo dikembalikan di database (agent_lifecycle.php)
 *   (create dinonaktifkan — pemesanan + potong saldo lewat agent_order.php)
 */

ob_start();
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

function out($d, $s = 200) {
    while (ob_get_level()) ob_end_clean();
    if (!headers_sent()) { http_response_code($s); header('Content-Type: application/json; charset=utf-8'); }
    echo json_encode($d);
    exit;
}
register_shutdown_function(function () {
    $e = error_get_last();
    if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        while (ob_get_level()) ob_end_clean();
        if (!headers_sent()) { http_response_code(200); header('Content-Type: application/json; charset=utf-8'); }
        echo json_encode(['ok' => false, 'message' => 'PHP error: ' . $e['message']]);
    }
});

require_once __DIR__ . '/agent_vps.php';
$cfg = agent_vps_credentials();
$TOKEN = $cfg['token'];
$ORIGIN = $cfg['origin'];
if (!$TOKEN) out(['ok' => false, 'message' => 'AGENT_TOKEN belum diset di server (agent_config.php / env).']);

function relay($code, $body) { return agent_vps_relay($code, $body); }
function vps($method, $pathUrl, $token, $json = null) {
    $path = parse_url($pathUrl, PHP_URL_PATH) ?: '';
    return agent_vps_request($method, $path, $json, 30);
}

$action = $_GET['action'] ?? '';

// Diagnostic tanpa token & tanpa DB: cek PHP → Cloudflare Tunnel → bot/server.js.
if ($action === 'ping') {
    $cfg = agent_vps_credentials();
    list($code, $body, $err) = agent_vps_request('GET', '/health', null, 8);
    $health = json_decode($body, true);
    out([
        'ok'         => empty($err) && $code === 200 && !empty($health['ok']),
        'configready'=> $cfg['token'] !== '',
        'origin'     => $cfg['origin'],
        'http'       => $code,
        'error'      => $err ?: null,
        'vps'        => is_array($health) ? $health : null,
    ]);
}

/**
 * Pastikan order milik user yang login (token -> sessions -> riwayat_pesanan).
 * Mencegah orang lain melihat log / mengirim ulang kode pairing order milik user lain.
 */
function require_owner($token, $orderId) {
    if (!is_file(__DIR__ . '/configdb.php')) out(['ok' => false, 'message' => 'configdb.php tidak ditemukan.']);
    require_once __DIR__ . '/configdb.php';
    // configdb.php di-include dari dalam fungsi -> $conn masih lokal; jadikan global
    // agar getUserIdByToken() (yang memakai `global $conn`) bisa memakainya.
    if (isset($conn) && !isset($GLOBALS['conn'])) $GLOBALS['conn'] = $conn;
    $conn = $GLOBALS['conn'] ?? null;
    if (!$conn) out(['ok' => false, 'message' => 'Koneksi database tidak tersedia.']);
    $token = trim((string)$token);
    $uid = ($token !== '' && function_exists('getUserIdByToken')) ? getUserIdByToken($token) : null;
    if (!$uid) out(['ok' => false, 'message' => 'Sesi tidak valid. Silakan login ulang.'], 401);
    $st = $conn->prepare("SELECT id, status FROM riwayat_pesanan WHERE order_id = ? AND user_id = ? LIMIT 1");
    $st->bind_param("si", $orderId, $uid);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) out(['ok' => false, 'message' => 'Order tidak ditemukan untuk akun ini.'], 403);
    return ['uid' => (int)$uid, 'status' => $row['status']];
}

if ($action === 'create') {
    // Dinonaktifkan: pembuatan agen WAJIB lewat agent_order.php (saldo dipotong di database dulu).
    out(['ok' => false, 'message' => 'Gunakan agent_order.php untuk memesan Agen AI.'], 410);
}

if ($action === 'resend') {
    $in = json_decode(file_get_contents('php://input'), true);
    $orderId = preg_replace('/[^a-zA-Z0-9_-]/', '', $in['orderId'] ?? '');
    if (!$orderId) out(['ok' => false, 'message' => 'orderId wajib.'], 400);
    $own = require_owner($in['token'] ?? '', $orderId);
    if ($own['status'] === 'batal') out(['ok' => false, 'status' => 'expired', 'message' => 'Waktu tautan sudah habis dan saldo sudah dikembalikan. Silakan pesan ulang.'], 410);
    list($code, $body, $err) = vps('POST', "$ORIGIN/session/$orderId/resend", $TOKEN, []);
    if ($code === 0) out(['ok' => false, 'message' => 'Tidak bisa menghubungi VPS bot: ' . $err]);
    $res = relay($code, $body);
    if (!empty($res['ok'])) {
        require_once __DIR__ . '/agent_reminder.php';
        agent_pairing_mail_reset($GLOBALS['conn'] ?? null, $orderId);
    }
    out($res);
}

/** Simpan salinan config (tanpa apikey) ke detail riwayat agar my_agents.php menampilkan data terbaru. */
function agent_save_detail_config($conn, $orderId, $uid, $publicConfig) {
    $st = $conn->prepare("SELECT detail FROM riwayat_pesanan WHERE order_id = ? AND user_id = ? LIMIT 1");
    $st->bind_param('si', $orderId, $uid);
    $st->execute();
    $detail = (string)($st->get_result()->fetch_assoc()['detail'] ?? '');
    $st->close();
    $d = $detail !== '' ? (json_decode($detail, true) ?: []) : [];
    $d['config'] = $publicConfig;
    $st = $conn->prepare("UPDATE riwayat_pesanan SET detail = ? WHERE order_id = ? AND user_id = ?");
    $json = json_encode($d, JSON_UNESCAPED_UNICODE);
    $st->bind_param('ssi', $json, $orderId, $uid);
    $st->execute();
    $st->close();
}

if ($action === 'config' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $orderId = preg_replace('/[^a-zA-Z0-9_-]/', '', $_GET['id'] ?? '');
    if (!$orderId) out(['ok' => false, 'message' => 'id wajib.'], 400);
    $own = require_owner($_GET['token'] ?? '', $orderId);
    list($code, $body, $err) = vps('GET', "$ORIGIN/session/$orderId/config", $TOKEN);
    $res = agent_vps_relay($code, $body);
    if (empty($res['ok']) || empty($res['config'])) {
        // Fallback: konfigurasi publik dari riwayat (order lama / sesi VPS belum ada).
        $st = $GLOBALS['conn']->prepare("SELECT detail, status FROM riwayat_pesanan WHERE order_id = ? AND user_id = ? LIMIT 1");
        $st->bind_param('si', $orderId, $own['uid']);
        $st->execute();
        $row = $st->get_result()->fetch_assoc() ?: [];
        $st->close();
        $d = json_decode((string)($row['detail'] ?? ''), true) ?: [];
        $cfg = is_array($d['config'] ?? null) ? $d['config'] : [];
        if (!$cfg) out(['ok' => false, 'message' => 'Konfigurasi agen tidak ditemukan.'], 404);
        if (!isset($cfg['kyyzz']) || !is_array($cfg['kyyzz'])) $cfg['kyyzz'] = [];
        $cfg['kyyzz']['apikey'] = '__KEEP__';
        $res = [
            'ok' => true, 'config' => $cfg, 'hasApiKey' => true,
            'status' => $row['status'] === 'selesai' ? 'linked' : 'starting',
            'botRunning' => $row['status'] === 'selesai',
        ];
    }
    out($res);
}

if ($action === 'config' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $in = json_decode(file_get_contents('php://input'), true);
    $orderId = preg_replace('/[^a-zA-Z0-9_-]/', '', $in['orderId'] ?? '');
    if (!$orderId) out(['ok' => false, 'message' => 'orderId wajib.'], 400);
    $own = require_owner($in['token'] ?? '', $orderId);
    if ($own['status'] === 'batal') out(['ok' => false, 'message' => 'Order sudah dibatalkan.'], 410);
    $config = is_array($in['config'] ?? null) ? $in['config'] : null;
    if (!$config) out(['ok' => false, 'message' => 'config wajib berupa objek.'], 400);
    // Pastikan kyyzz.apikey '__KEEP__' tetap dipertahankan bila user tidak mengisinya.
    if (!isset($config['kyyzz']) || !is_array($config['kyyzz'])) $config['kyyzz'] = [];
    if (trim((string)($config['kyyzz']['apikey'] ?? '')) === '') $config['kyyzz']['apikey'] = '__KEEP__';
    list($code, $body, $err) = vps('POST', "$ORIGIN/session/$orderId/config", $TOKEN, ['config' => $config]);
    $res = agent_vps_relay($code, $body);
    if (!empty($res['ok'])) {
        $public = $config;
        if (isset($public['kyyzz']['apikey'])) $public['kyyzz']['apikey'] = '__KEEP__';
        agent_save_detail_config($GLOBALS['conn'], $orderId, $own['uid'], $public);
    }
    out($res);
}

if ($action === 'stop' || $action === 'restart') {
    $in = json_decode(file_get_contents('php://input'), true);
    $orderId = preg_replace('/[^a-zA-Z0-9_-]/', '', $in['orderId'] ?? '');
    if (!$orderId) out(['ok' => false, 'message' => 'orderId wajib.'], 400);
    $own = require_owner($in['token'] ?? '', $orderId);
    if ($own['status'] === 'batal') out(['ok' => false, 'message' => 'Order sudah dibatalkan.'], 410);
    list($code, $body, $err) = vps('POST', "$ORIGIN/session/$orderId/$action", $TOKEN, []);
    $res = agent_vps_relay($code, $body);
    if (!empty($res['ok']) && $action === 'restart' && ($res['status'] ?? '') === 'linked') {
        require_once __DIR__ . '/agent_lifecycle.php';
        agent_mark_linked($GLOBALS['conn'], $orderId, $own['uid']);
    }
    out($res);
}

if ($action === 'status') {
    $orderId = preg_replace('/[^a-zA-Z0-9_-]/', '', $_GET['id'] ?? '');
    if (!$orderId) out(['ok' => false, 'message' => 'id wajib.'], 400);
    $own = require_owner($_GET['token'] ?? '', $orderId);
    list($code, $body, $err) = vps('GET', "$ORIGIN/session/$orderId", $TOKEN);
    if ($code === 0) out(['ok' => false, 'message' => 'Tidak bisa menghubungi VPS bot: ' . $err]);
    $res = relay($code, $body);
    // Kode pairing baru dari bot/server.js → kirim ke email user (idempoten per kode).
    if (!empty($res['ok']) && !empty($res['code']) && !empty($GLOBALS['conn'])) {
        require_once __DIR__ . '/agent_reminder.php';
        $st = $GLOBALS['conn']->prepare("SELECT u.email FROM riwayat_pesanan r JOIN users u ON u.id = r.user_id WHERE r.order_id = ? LIMIT 1");
        $st->bind_param('s', $orderId);
        $st->execute();
        $email = (string)($st->get_result()->fetch_assoc()['email'] ?? '');
        $st->close();
        if ($email !== '') agent_pairing_mail($GLOBALS['conn'], $orderId, $email, $res['code'], $res['phone'] ?? '');
    }
    // linked → riwayat 'selesai'; expired (10 menit tanpa tautan) → refund saldo di DATABASE.
    if (!empty($GLOBALS['conn'])) {
        require_once __DIR__ . '/agent_lifecycle.php';
        $sync = agent_sync_order($GLOBALS['conn'], $orderId, $own['uid'], $res);
        if (!empty($sync['refunded'])) {
            $st = $GLOBALS['conn']->prepare("SELECT balance FROM users WHERE id = ? LIMIT 1");
            $st->bind_param('i', $own['uid']);
            $st->execute();
            $res['new_balance'] = (float)($st->get_result()->fetch_assoc()['balance'] ?? 0);
            $st->close();
            $res['refunded'] = true;
            $res['refund_amount'] = $sync['amount'];
        } elseif (($res['status'] ?? '') === 'expired' && $own['status'] === 'batal') {
            $res['refunded'] = true; // sudah dikembalikan sebelumnya
        }
    }
    out($res);
}

out(['ok' => false, 'message' => 'Aksi tidak dikenal.'], 400);
