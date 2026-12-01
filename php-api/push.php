<?php
/** FCM device registration and admin broadcast. See docs/push-notifications.md. */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
function push_out($data, $status = 200) { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; }
set_exception_handler(function ($e) { error_log('push: '.$e->getMessage()); push_out(['ok'=>false,'message'=>'Layanan notifikasi belum tersedia.'], 500); });
if ($_SERVER['REQUEST_METHOD'] !== 'POST') push_out(['ok'=>false,'message'=>'Gunakan POST.'],405);
require __DIR__.'/configdb.php';
require_once __DIR__.'/child_panel_lib.php';
$in = json_decode(file_get_contents('php://input'), true);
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
if ($action === 'list') {
    $res = $conn->query('SELECT id, platform, updated_at FROM push_devices ORDER BY id DESC LIMIT 5000');
    $devices=[]; while ($row=$res->fetch_assoc()) $devices[]=['id'=>(int)$row['id'],'platform'=>$row['platform'],'updated_at'=>$row['updated_at']];
    push_out(['ok'=>true,'devices'=>$devices]);
}
if ($action !== 'send') push_out(['ok'=>false,'message'=>'Aksi tidak valid.'],400);
$title=trim((string)($in['title']??'')); $body=trim((string)($in['body']??'')); $image=trim((string)($in['image']??'')); $ids=$in['ids']??[];
if ($image !== '' && (strlen($image)>2048 || !filter_var($image, FILTER_VALIDATE_URL) || strtolower((string)parse_url($image, PHP_URL_SCHEME)) !== 'https')) push_out(['ok'=>false,'message'=>'URL gambar harus HTTPS.'],400);
if ($title==='' || $body==='' || mb_strlen($title)>100 || mb_strlen($body)>500 || !is_array($ids) || count($ids)<1 || count($ids)>5) push_out(['ok'=>false,'message'=>'Judul, pesan, atau jumlah perangkat tidak valid (maks. 5 per kirim).'],400);
$ids=array_values(array_unique(array_filter(array_map('intval',$ids), function($v){return $v>0;})));
if (!$ids) push_out(['ok'=>false,'message'=>'Pilih perangkat.'],400);
// A service-account private key is server-side only. google-services.json is NOT a sender credential.
$credentialsPath=getenv('FIREBASE_SERVICE_ACCOUNT_FILE');
$credentials=$credentialsPath && is_file($credentialsPath) ? json_decode(file_get_contents($credentialsPath),true) : null;
if (!is_array($credentials) || empty($credentials['client_email']) || empty($credentials['private_key']) || ($credentials['project_id']??'')!=='boosteryuk') push_out(['ok'=>false,'message'=>'Kredensial Firebase server belum dikonfigurasi.'],503);
function push_b64($s) { return rtrim(strtr(base64_encode($s),'+/','-_'),'='); }
function push_http($url,$body,$headers) {
    $ch=curl_init($url); curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_HTTPHEADER=>$headers,CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>3,CURLOPT_TIMEOUT=>5]);
    $response=curl_exec($ch); $code=curl_getinfo($ch,CURLINFO_HTTP_CODE); curl_close($ch);
    return [$code, is_string($response) ? json_decode($response,true) : null];
}
$now=time(); $jwt=push_b64(json_encode(['alg'=>'RS256','typ'=>'JWT'])).'.'.push_b64(json_encode(['iss'=>$credentials['client_email'],'scope'=>'https://www.googleapis.com/auth/firebase.messaging','aud'=>'https://oauth2.googleapis.com/token','iat'=>$now,'exp'=>$now+3600]));
if (!openssl_sign($jwt,$signature,$credentials['private_key'],OPENSSL_ALGO_SHA256)) push_out(['ok'=>false,'message'=>'Kredensial Firebase server tidak valid.'],503);
[$oauthCode,$oauth]=push_http('https://oauth2.googleapis.com/token',http_build_query(['grant_type'=>'urn:ietf:params:oauth:grant-type:jwt-bearer','assertion'=>$jwt.'.'.push_b64($signature)]),['Content-Type: application/x-www-form-urlencoded']);
if ($oauthCode!==200 || empty($oauth['access_token'])) push_out(['ok'=>false,'message'=>'Firebase menolak autentikasi server.'],503);
$placeholders=implode(',',array_fill(0,count($ids),'?'));
$st=cp_q($conn,"SELECT id,fcm_token FROM push_devices WHERE id IN ($placeholders)",str_repeat('i',count($ids)),...$ids); $res=$st->get_result();
$sent=0; $failed=0;
while ($row=$res->fetch_assoc()) {
    $notification=['title'=>$title,'body'=>$body]; if ($image !== '') $notification['image']=$image;
    $payload=['message'=>['token'=>$row['fcm_token'],'notification'=>$notification]];
    [$code,$answer]=push_http('https://fcm.googleapis.com/v1/projects/boosteryuk/messages:send',json_encode($payload),['Content-Type: application/json','Authorization: Bearer '.$oauth['access_token']]);
    if ($code===200 && !empty($answer['name'])) { $sent++; continue; }
    $failed++;
    foreach (($answer['error']['details']??[]) as $detail) if (($detail['errorCode']??'')==='UNREGISTERED') { cp_q($conn,'DELETE FROM push_devices WHERE id=?','i',(int)$row['id'])->close(); break; }
}
$st->close();
$failed += max(0, count($ids) - $sent - $failed);
push_out(['ok'=>true,'sent'=>$sent,'failed'=>$failed,'requested'=>count($ids)]);
