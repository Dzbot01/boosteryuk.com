<?php
/** Preferensi per perangkat dan endpoint internal pemeriksaan OTP. */
define('OTP_LIBRARY_ONLY', true);
define('OTP_BACKGROUND_REQUEST', true);
require __DIR__ . '/otp.php';

function on_out($data, $status = 200) { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; }
function on_key() {
    $key = trim((string)(getenv('PUSH_WORKER_KEY') ?: ''));
    if ($key === '') {
        $path = getenv('PUSH_CONFIG_FILE') ?: (__DIR__ . '/push_config.php');
        if (is_file($path)) {
            if (!defined('PUSH_CONFIG_ACCESS')) define('PUSH_CONFIG_ACCESS', true);
            $config = include $path;
            if (is_array($config)) $key = trim((string)($config['worker_key'] ?? ''));
        }
    }
    return preg_match('/^[a-f0-9]{64}$/', $key) ? $key : '';
}
set_exception_handler(function ($e) { error_log('Notifikasi OTP gagal: ' . $e->getMessage()); on_out(['ok'=>false,'message'=>'Layanan notifikasi OTP belum tersedia.'], 500); });
if ($_SERVER['REQUEST_METHOD'] !== 'POST') on_out(['ok'=>false,'message'=>'Gunakan POST.'], 405);
$raw = file_get_contents('php://input', false, null, 0, 16385);
if ($raw === false || strlen($raw) > 16384 || !is_array($in = json_decode($raw, true))) on_out(['ok'=>false,'message'=>'Data tidak valid.'], 400);
$action = (string)($in['action'] ?? '');

if ($action === 'worker_tick' || $action === 'worker_ack') {
    $key = on_key();
    $supplied = (string)($_SERVER['HTTP_X_PUSH_GATEWAY_KEY'] ?? '');
    if ($key === '') on_out(['ok'=>false,'message'=>'Kunci gateway belum dikonfigurasi.'], 503);
    if (!preg_match('/^[a-f0-9]{64}$/', $supplied) || !hash_equals($key, $supplied)) on_out(['ok'=>false,'message'=>'Akses ditolak.'], 403);
    otp_schema($conn);
    otp_notification_schema($conn);
    if ($action === 'worker_ack') {
        $lease = (string)($in['lease'] ?? '');
        $results = $in['results'] ?? null;
        if (!preg_match('/^[a-f0-9]{32}$/', $lease) || !is_array($results) || count($results) > 5) on_out(['ok'=>false,'message'=>'Data tidak valid.'],400);
        foreach ($results as $r) {
            if (!is_array($r) || (int)($r['id'] ?? 0) <= 0 || !in_array($r['status'] ?? '', ['sent','invalid','failed'], true) || !preg_match('/^[a-f0-9]{64}$/', (string)($r['hash'] ?? ''))) on_out(['ok'=>false,'message'=>'Data tidak valid.'],400);
        }
        foreach ($results as $r) {
            $id = (int)$r['id']; $hash = $r['hash']; $status = $r['status'];
            // Jangan hapus token baru jika perangkat memperbarui token sewaktu FCM dipanggil.
            if ($status === 'invalid') cp_q($conn, "DELETE d FROM otp_notification_devices d JOIN otp_notification_deliveries q ON q.device_id=d.id WHERE q.id=? AND q.lease=? AND q.status='pending' AND d.token_hash=?", 'iss', $id, $lease, $hash)->close();
            if ($status === 'failed') {
                cp_q($conn, "UPDATE otp_notification_deliveries SET lease=NULL, lease_until=DATE_ADD(NOW(), INTERVAL 1 MINUTE) WHERE id=? AND lease=? AND status='pending'", 'is', $id, $lease)->close();
            } else {
                cp_q($conn, "UPDATE otp_notification_deliveries SET status=?, lease=NULL, lease_until=NULL WHERE id=? AND lease=? AND status='pending'", 'sis', $status, $id, $lease)->close();
            }
        }
        on_out(['ok'=>true]);
    }
    $lock = cp_q($conn, "SELECT GET_LOCK('boosteryuk_otp_notification_tick',0) AS acquired");
    $lockRow = $lock->get_result()->fetch_assoc(); $lock->close();
    if (!isset($lockRow['acquired'])) throw new Exception('Kunci pemeriksaan OTP tidak tersedia.');
    if ((int)$lockRow['acquired'] !== 1) on_out(['ok'=>true,'lease'=>'','devices'=>[]]);
    try {
        // Tidak memproses timeout/refund: hanya menyelesaikan bila provider benar-benar memberi kode.
        $res = $conn->query("SELECT o.* FROM otp_orders o LEFT JOIN otp_notification_checks c ON c.order_id=o.order_id
            WHERE o.status='menunggu' AND o.activation_id IS NOT NULL AND o.sms_until > NOW()
              AND (c.checked_at IS NULL OR c.checked_at <= NOW() - INTERVAL 50 SECOND)
              AND EXISTS (SELECT 1 FROM otp_notification_devices d WHERE d.user_id=o.user_id AND d.tenant_id=COALESCE(o.child_panel_id,0))
            ORDER BY COALESCE(c.checked_at, '1970-01-01 00:00:00'), o.id LIMIT 3");
        if (!$res) throw new Exception('Pemeriksaan order gagal.');
        $checked = 0;
        while ($o = $res->fetch_assoc()) {
            $checked++;
            cp_q($conn, 'INSERT INTO otp_notification_checks (order_id,checked_at) VALUES (?,NOW()) ON DUPLICATE KEY UPDATE checked_at=NOW()', 's', $o['order_id'])->close();
            try {
                $value = otp_call('getStatus', ['id'=>$o['activation_id']]);
                if (preg_match('/^STATUS_OK:(.+)$/is', $value, $m)) {
                    $code = mb_substr(trim($m[1]), 0, 255);
                    if ($code !== '') otp_complete($conn, $o, $code);
                }
            } catch (Throwable $e) { /* percobaan berikutnya; jangan refund */ }
        }
        // Event disisipkan atomik saat status selesai, termasuk saat halaman sedang terbuka.
        $ok = $conn->query("INSERT IGNORE INTO otp_notification_deliveries (event_id,device_id)
            SELECT e.id,d.id FROM otp_notification_events e JOIN otp_notification_devices d
              ON d.user_id=e.user_id AND d.tenant_id=e.tenant_id AND d.enabled_at <= e.occurred_at
            LEFT JOIN otp_notification_deliveries q ON q.event_id=e.id AND q.device_id=d.id
            WHERE e.occurred_at >= NOW() - INTERVAL 1 DAY AND q.id IS NULL ORDER BY e.id LIMIT 200");
        if (!$ok) throw new Exception('Pembuatan antrean gagal.');
        $lease = bin2hex(random_bytes(16));
        $res = $conn->query("SELECT q.id FROM otp_notification_deliveries q JOIN otp_notification_events e ON e.id=q.event_id
            JOIN otp_notification_devices d ON d.id=q.device_id AND d.user_id=e.user_id AND d.tenant_id=e.tenant_id AND d.enabled_at <= e.occurred_at
            WHERE q.status='pending' AND (q.lease_until IS NULL OR q.lease_until < NOW()) AND e.occurred_at >= NOW() - INTERVAL 1 DAY ORDER BY q.id LIMIT 5");
        if (!$res) throw new Exception('Pemilihan antrean gagal.');
        $ids = []; while ($row = $res->fetch_assoc()) $ids[] = (int)$row['id'];
        if ($ids) {
            $marks = implode(',', array_fill(0, count($ids), '?'));
            cp_q($conn, "UPDATE otp_notification_deliveries SET lease=?, lease_until=DATE_ADD(NOW(), INTERVAL 3 MINUTE), attempts=attempts+1 WHERE status='pending' AND (lease_until IS NULL OR lease_until < NOW()) AND id IN ($marks)", 's'.str_repeat('i', count($ids)), $lease, ...$ids)->close();
        }
        $st = cp_q($conn, "SELECT q.id,d.fcm_token,d.token_hash FROM otp_notification_deliveries q JOIN otp_notification_events e ON e.id=q.event_id JOIN otp_notification_devices d ON d.id=q.device_id AND d.user_id=e.user_id AND d.tenant_id=e.tenant_id AND d.enabled_at <= e.occurred_at WHERE q.lease=? AND q.status='pending'", 's', $lease);
        $devices = []; $res = $st->get_result();
        while ($d = $res->fetch_assoc()) $devices[] = ['id'=>(int)$d['id'],'token'=>$d['fcm_token'],'hash'=>$d['token_hash']];
        $st->close();
        // Retensi dibatasi; penghapusan tidak menyentuh pesanan atau saldo.
        $conn->query("DELETE FROM otp_notification_deliveries WHERE event_id IN (SELECT id FROM otp_notification_events WHERE occurred_at < NOW() - INTERVAL 1 DAY) LIMIT 200");
        $conn->query("DELETE FROM otp_notification_events WHERE occurred_at < NOW() - INTERVAL 1 DAY AND NOT EXISTS (SELECT 1 FROM otp_notification_deliveries q WHERE q.event_id=otp_notification_events.id) LIMIT 200");
        $conn->query("DELETE FROM otp_notification_checks WHERE checked_at < NOW() - INTERVAL 1 DAY LIMIT 200");
    } finally {
        cp_q($conn, "SELECT RELEASE_LOCK('boosteryuk_otp_notification_tick')")->close();
    }
    on_out(['ok'=>true,'lease'=>$lease,'devices'=>$devices,'more'=>($checked === 3 || count($devices) === 5)]);
}

$uid = cp_user_id($conn, $in['token'] ?? '');
if (!$uid) on_out(['ok'=>false,'message'=>'Silakan login untuk mengatur notifikasi OTP.'],401);
cp_ensure_schema($conn);
otp_notification_schema($conn);
$host = cp_request_host();
$tenant = cp_resolve($conn);
if ($host && !$tenant) on_out(['ok'=>false,'message'=>'Child panel tidak aktif atau tidak ditemukan.'],403);
$tenantId = $tenant ? (int)$tenant['id'] : 0;
$device = (string)($in['device_id'] ?? '');
if (!preg_match('/^[a-f0-9]{64}$/', $device)) on_out(['ok'=>false,'message'=>'Identitas perangkat tidak valid.'],400);
if ($action === 'status') {
    $st = cp_q($conn, 'SELECT id FROM otp_notification_devices WHERE device_id=? AND user_id=? AND tenant_id=? LIMIT 1', 'sii', $device, (int)$uid, $tenantId);
    $enabled = (bool)$st->get_result()->fetch_assoc(); $st->close();
    on_out(['ok'=>true,'enabled'=>$enabled]);
}
if ($action === 'disable') {
    cp_q($conn, 'DELETE FROM otp_notification_devices WHERE device_id=? AND user_id=? AND tenant_id=?', 'sii', $device, (int)$uid, $tenantId)->close();
    on_out(['ok'=>true]);
}
if ($action !== 'enable' && $action !== 'refresh') on_out(['ok'=>false,'message'=>'Aksi tidak valid.'],400);
$fcm = trim((string)($in['fcm_token'] ?? '')); $platform = (string)($in['platform'] ?? '');
if (strlen($fcm)<20 || strlen($fcm)>1024 || !in_array($platform, ['web','android'], true)) on_out(['ok'=>false,'message'=>'Token perangkat tidak valid.'],400);
$hash = hash('sha256', $fcm);
if ($action === 'refresh') {
    cp_q($conn, 'UPDATE otp_notification_devices SET fcm_token=?, token_hash=?, platform=?, updated_at=NOW() WHERE device_id=? AND user_id=? AND tenant_id=?', 'ssssii', $fcm, $hash, $platform, $device, (int)$uid, $tenantId)->close();
    on_out(['ok'=>true]);
}
$conn->begin_transaction();
try {
    // Identitas atau token yang sama hanya boleh terikat ke satu akun/panel.
    cp_q($conn, 'DELETE FROM otp_notification_devices WHERE device_id=? OR token_hash=?', 'ss', $device, $hash)->close();
    cp_q($conn, 'INSERT INTO otp_notification_devices (device_id,user_id,tenant_id,token_hash,fcm_token,platform,enabled_at,updated_at) VALUES (?,?,?,?,?,?,NOW(6),NOW())', 'siisss', $device, (int)$uid, $tenantId, $hash, $fcm, $platform)->close();
    $conn->commit();
} catch (Throwable $e) { $conn->rollback(); throw $e; }
on_out(['ok'=>true]);
