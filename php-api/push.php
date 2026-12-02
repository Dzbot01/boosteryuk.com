<?php
/** FCM device registration and admin broadcast. See docs/push-notifications.md. */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
function push_image_data($imageData) {
    if (strlen($imageData) > 1333400 || !preg_match('#^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$#', $imageData, $match)) return null;
    $binary = base64_decode($match[2], true);
    $info = $binary !== false ? @getimagesizefromstring($binary) : false;
    if (!$info || strlen($binary) > 1000000 || ($info['mime'] ?? '') !== $match[1] || $info[0] > 8192 || $info[1] > 8192) return null;
    return ['mime'=>$match[1], 'base64'=>$match[2]];
}
function push_out($data, $status = 200) { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; }
function push_worker_key() {
    $key = trim((string)(getenv('PUSH_WORKER_KEY') ?: ''));
    if ($key === '') {
        $configPath = getenv('PUSH_CONFIG_FILE') ?: (__DIR__.'/push_config.php');
        if (is_file($configPath)) {
            if (!defined('PUSH_CONFIG_ACCESS')) define('PUSH_CONFIG_ACCESS', true);
            $config = include $configPath;
            if (is_array($config)) $key = trim((string)($config['worker_key'] ?? ''));
        }
    }
    return preg_match('/^[a-f0-9]{64}$/', $key) ? $key : '';
}
set_exception_handler(function ($e) { error_log('push: '.$e->getMessage()); push_out(['ok'=>false,'message'=>'Layanan notifikasi belum tersedia.'], 500); });
if ($_SERVER['REQUEST_METHOD'] !== 'POST' && !($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['image']))) push_out(['ok'=>false,'message'=>'Gunakan POST.'],405);
require __DIR__.'/configdb.php';
require_once __DIR__.'/child_panel_lib.php';
// Gambar notifikasi harus dapat diambil Firebase tanpa sesi. Hanya gambar yang
// diunggah admin dapat disajikan, melalui ID acak, bukan path file arbitrer.
if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['image'])) {
    $id = (string)$_GET['image'];
    if (!preg_match('/^[a-f0-9]{32}$/', $id)) push_out(['ok'=>false,'message'=>'Gambar tidak ditemukan.'],404);
    $st = cp_q($conn, 'SELECT mime, image_data FROM push_images WHERE image_id=? AND created_at >= DATE_SUB(NOW(), INTERVAL 31 DAY)', 's', $id);
    $row = $st->get_result()->fetch_assoc(); $st->close();
    if (!$row || !in_array($row['mime'], ['image/jpeg','image/png','image/webp'], true)) push_out(['ok'=>false,'message'=>'Gambar tidak ditemukan.'],404);
    $binary = base64_decode($row['image_data'], true);
    if ($binary === false) push_out(['ok'=>false,'message'=>'Gambar tidak ditemukan.'],404);
    header('Content-Type: '.$row['mime']);
    header('Cache-Control: public, max-age=86400');
    header('X-Content-Type-Options: nosniff');
    header('Content-Length: '.strlen($binary));
    echo $binary; exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') push_out(['ok'=>false,'message'=>'Gunakan POST.'],405);
// Cukup untuk gambar base64 1 MB; batasi seluruh body sebelum parsing JSON.
$raw = file_get_contents('php://input', false, null, 0, 1500001);
if ($raw === false || strlen($raw) > 1500000) push_out(['ok'=>false,'message'=>'Data terlalu besar.'],413);
$in = json_decode($raw, true);
if (!is_array($in)) push_out(['ok'=>false,'message'=>'Data tidak valid.'],400);
if (!empty($_SERVER['HTTP_X_CHILD_PANEL'])) push_out(['ok'=>false,'message'=>'Notifikasi ini hanya untuk domain utama.'],403);
$uid = cp_user_id($conn, $in['token'] ?? '');
if (!$uid) push_out(['ok'=>false,'message'=>'Silakan login ulang.'],401);
$conn->query("CREATE TABLE IF NOT EXISTS push_devices (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, device_id CHAR(64) NOT NULL, token_hash CHAR(64) NOT NULL, fcm_token VARCHAR(1024) NOT NULL, platform VARCHAR(16) NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, UNIQUE KEY device_id (device_id), UNIQUE KEY token_hash (token_hash), KEY user_id (user_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
$action = $in['action'] ?? '';
if ($action === 'register' || $action === 'remove') {
    $device = (string)($in['device_id'] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $device)) push_out(['ok'=>false,'message'=>'Identitas perangkat tidak valid.'],400);
    if ($action === 'remove') {
        cp_q($conn,'DELETE FROM push_devices WHERE device_id=? AND user_id=?','si',$device,(int)$uid)->close();
        push_out(['ok'=>true]);
    }
    $fcm = trim((string)($in['fcm_token'] ?? ''));
    $platform = $in['platform'] ?? '';
    if (strlen($fcm)<20 || strlen($fcm)>1024 || !in_array($platform,['web','android'],true)) push_out(['ok'=>false,'message'=>'Token perangkat tidak valid.'],400);
    $hash = hash('sha256', $fcm);
    // A token can rotate or move to another logged-in account. Only possession of
    // the opaque device identifier or FCM token allows replacing its registration.
    cp_q($conn,'DELETE FROM push_devices WHERE device_id=? OR token_hash=?','ss',$device,$hash)->close();
    cp_q($conn,'INSERT INTO push_devices (user_id,device_id,token_hash,fcm_token,platform) VALUES (?,?,?,?,?)','issss',(int)$uid,$device,$hash,$fcm,$platform)->close();
    push_out(['ok'=>true]);
}
cp_require_admin($conn, $in['token'] ?? '', function($m,$c){push_out(['ok'=>false,'message'=>$m],$c);});
if ($action === 'upload_image') {
    // Batas 1 MB mengikuti ukuran gambar notifikasi Android FCM. Data hanya
    // dipublikasikan setelah validasi dan otorisasi admin, bukan file eksekusi.
    $parsedImage = push_image_data((string)($in['image_data'] ?? ''));
    if ($parsedImage === null) push_out(['ok'=>false,'message'=>'Pilih gambar JPG, PNG, atau WebP yang valid, maksimal 1 MB dan 8192 piksel.'],400);
    $created = $conn->query("CREATE TABLE IF NOT EXISTS push_images (image_id CHAR(32) NOT NULL PRIMARY KEY, mime VARCHAR(32) NOT NULL, image_data MEDIUMTEXT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY created_at (created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    if (!$created) push_out(['ok'=>false,'message'=>'Tabel gambar broadcast belum tersedia.'],500);
    // Retensi melebihi masa berlaku maksimum pesan FCM; batasi pertumbuhan DB.
    $conn->query('DELETE FROM push_images WHERE created_at < DATE_SUB(NOW(), INTERVAL 31 DAY)');
    $imageId = bin2hex(random_bytes(16));
    cp_q($conn, 'INSERT INTO push_images (image_id,mime,image_data) VALUES (?,?,?)', 'sss', $imageId, $parsedImage['mime'], $parsedImage['base64'])->close();
    push_out(['ok'=>true,'image_url'=>'https://app.boosteryuk.com/api/push.php?image='.$imageId]);
}
if ($action === 'list') {
    $res = $conn->query('SELECT id, platform, updated_at FROM push_devices ORDER BY id DESC LIMIT 5000');
    $devices=[]; while ($row=$res->fetch_assoc()) $devices[]=['id'=>(int)$row['id'],'platform'=>$row['platform'],'updated_at'=>$row['updated_at']];
    push_out(['ok'=>true,'devices'=>$devices]);
}
// Aksi internal hanya untuk Worker: wajib kunci bersama DAN sesi admin valid.
// Token FCM tidak boleh dikirim ke browser, dan respons tidak boleh di-cache.
if ($action === 'worker_prepare' || $action === 'worker_cleanup') {
    $key = push_worker_key();
    if ($key === '') push_out(['ok'=>false,'message'=>'Kunci gateway push pada server belum valid.'],503);
    $supplied = (string)($_SERVER['HTTP_X_PUSH_GATEWAY_KEY'] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $supplied) || !hash_equals($key, $supplied)) push_out(['ok'=>false,'message'=>'Kunci gateway push tidak cocok.'],403);
    if ($action === 'worker_prepare') {
        $ids = $in['ids'] ?? [];
        if (!is_array($ids) || count($ids) < 1 || count($ids) > 5) push_out(['ok'=>false,'message'=>'Jumlah perangkat tidak valid.'],400);
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids), function($v){return $v > 0;})));
        if (!$ids) push_out(['ok'=>false,'message'=>'Pilih perangkat.'],400);
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $st = cp_q($conn, "SELECT id,fcm_token,token_hash FROM push_devices WHERE id IN ($marks)", str_repeat('i', count($ids)), ...$ids);
        $res = $st->get_result(); $devices = [];
        while ($row = $res->fetch_assoc()) $devices[] = ['id'=>(int)$row['id'], 'token'=>$row['fcm_token'], 'hash'=>$row['token_hash']];
        $st->close();
        push_out(['ok'=>true,'devices'=>$devices]);
    }
    $invalid = $in['invalid'] ?? [];
    if (!is_array($invalid) || count($invalid) > 5) push_out(['ok'=>false,'message'=>'Data perangkat tidak valid.'],400);
    foreach ($invalid as $item) {
        if (!is_array($item) || (int)($item['id'] ?? 0) <= 0 || !preg_match('/^[a-f0-9]{64}$/', (string)($item['hash'] ?? ''))) push_out(['ok'=>false,'message'=>'Data perangkat tidak valid.'],400);
    }
    foreach ($invalid as $item) cp_q($conn, 'DELETE FROM push_devices WHERE id=? AND token_hash=?', 'is', (int)$item['id'], $item['hash'])->close();
    push_out(['ok'=>true]);
}
if ($action !== 'send') push_out(['ok'=>false,'message'=>'Aksi tidak valid.'],400);
$title=trim((string)($in['title']??'')); $body=trim((string)($in['body']??'')); $image=trim((string)($in['image']??'')); $ids=$in['ids']??[];
if ($image !== '' && (strlen($image)>2048 || !filter_var($image, FILTER_VALIDATE_URL) || strtolower((string)parse_url($image, PHP_URL_SCHEME)) !== 'https')) push_out(['ok'=>false,'message'=>'URL gambar harus HTTPS.'],400);
if ($title==='' || $body==='' || mb_strlen($title)>100 || mb_strlen($body)>500 || !is_array($ids) || count($ids)<1 || count($ids)>5) push_out(['ok'=>false,'message'=>'Judul, pesan, atau jumlah perangkat tidak valid (maks. 5 per kirim).'],400);
$ids=array_values(array_unique(array_filter(array_map('intval',$ids), function($v){return $v>0;})));
if (!$ids) push_out(['ok'=>false,'message'=>'Pilih perangkat.'],400);
// Only an independent gateway key is stored by PHP; the Firebase private key
// stays in the Worker. Keep the shared key outside Git and never expose it.
$key = push_worker_key();
if ($key === '') push_out(['ok'=>false,'message'=>'Kunci gateway push belum valid. Isi worker_key di push_config.php dengan 64 karakter hasil openssl rand -hex 32, atau periksa PUSH_WORKER_KEY.'],503);
$placeholders=implode(',',array_fill(0,count($ids),'?'));
$st=cp_q($conn,"SELECT id,fcm_token,token_hash FROM push_devices WHERE id IN ($placeholders)",str_repeat('i',count($ids)),...$ids);
$res=$st->get_result(); $devices=[]; $hashes=[];
while ($row=$res->fetch_assoc()) {
    $id=(int)$row['id']; $devices[]=['id'=>$id,'token'=>$row['fcm_token']]; $hashes[$id]=$row['token_hash'];
}
$st->close();
if (!$devices) push_out(['ok'=>true,'sent'=>0,'failed'=>count($ids),'requested'=>count($ids)]);
$gatewayUrl='https://app.boosteryuk.com/api/push-gateway';
$ch=curl_init($gatewayUrl);
curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>json_encode(['title'=>$title,'body'=>$body,'image'=>$image,'devices'=>$devices],JSON_UNESCAPED_UNICODE),CURLOPT_HTTPHEADER=>['Content-Type: application/json','X-Push-Gateway-Key: '.$key],CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>5,CURLOPT_TIMEOUT=>25,CURLOPT_FOLLOWLOCATION=>false]);
$response=curl_exec($ch); $code=curl_getinfo($ch,CURLINFO_HTTP_CODE); curl_close($ch);
$answer=is_string($response) ? json_decode($response,true) : null;
if ($code===403) push_out(['ok'=>false,'message'=>'Kunci gateway push tidak cocok.'],503);
if ($code===503) push_out(['ok'=>false,'message'=>'Gateway atau service account Firebase di Worker belum dikonfigurasi.'],503);
if ($code!==200 || !is_array($answer) || empty($answer['ok']) || !isset($answer['results']) || !is_array($answer['results'])) {
    // A timeout after some requests reached FCM cannot prove whether they arrived.
    push_out(['ok'=>false,'message'=>'Gateway push gagal atau respons tidak valid; sebagian pesan mungkin sudah diterima Firebase. Periksa sebelum mengirim ulang.'],502);
}
$sent=0; $failed=count($ids)-count($devices); $seen=[];
foreach ($answer['results'] as $result) {
    $id=(int)($result['id']??0); $status=$result['status']??'';
    if (!isset($hashes[$id]) || isset($seen[$id]) || !in_array($status,['sent','invalid','failed'],true)) continue;
    $seen[$id]=true;
    if ($status==='sent') { $sent++; continue; }
    $failed++;
    // Avoid deleting a newer token if the device re-registered while the request ran.
    if ($status==='invalid') cp_q($conn,'DELETE FROM push_devices WHERE id=? AND token_hash=?','is',$id,$hashes[$id])->close();
}
$failed += count($devices)-count($seen);
push_out(['ok'=>true,'sent'=>$sent,'failed'=>$failed,'requested'=>count($ids)]);
