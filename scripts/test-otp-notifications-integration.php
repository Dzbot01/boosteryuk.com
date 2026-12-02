<?php
// Integrasi khusus database uji MySQL dan dua PHP server lokal. JANGAN jalankan pada database produksi.
mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
$db = new mysqli('127.0.0.1', 'root', 'otp-test-password', 'otp_test', 3306);
$db->set_charset('utf8mb4');
function check_it($v, $message) { if (!$v) throw new Exception($message); }
function post_it($file, $body, $headers = []) {
    $ch = curl_init('http://127.0.0.1:18991/'.$file);
    curl_setopt_array($ch, [CURLOPT_POST=>true, CURLOPT_POSTFIELDS=>json_encode($body), CURLOPT_HTTPHEADER=>array_merge(['Content-Type: application/json'], $headers), CURLOPT_RETURNTRANSFER=>true, CURLOPT_TIMEOUT=>30]);
    $raw = curl_exec($ch); $status = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    $data = json_decode((string)$raw, true);
    if (!is_array($data)) throw new Exception("Respons PHP bukan JSON: HTTP $status " . substr((string)$raw,0,200));
    return [$status, $data];
}
function setting($action, $session, $device, $tenant = '', $extra = []) {
    return post_it('otp_notifications.php', ['action'=>$action,'token'=>$session,'device_id'=>$device]+$extra, $tenant ? ['X-Child-Panel: '.$tenant] : []);
}
function sql($db, $query) { return $db->query($query); }
function order_it($db, $id, $uid, $tenant, $activation, $until = 'DATE_ADD(NOW(), INTERVAL 10 MINUTE)') {
    $panel = $tenant ? (string)(int)$tenant : 'NULL';
    sql($db, "INSERT INTO otp_orders (order_id,user_id,child_panel_id,service_code,service_name,country_id,country_name,max_usd,price,base_price,activation_id,status,sms_until) VALUES ('$id',$uid,$panel,'wa','WhatsApp','6','Indonesia',0.1,5000,5000,'$activation','menunggu',$until)");
    sql($db, "INSERT INTO riwayat_pesanan (user_id,order_id,status) VALUES ($uid,'$id','proses')");
}
function row_it($db, $query) { return sql($db, $query)->fetch_assoc(); }

sql($db, "CREATE TABLE users (id INT PRIMARY KEY, balance DECIMAL(15,2) NOT NULL, role VARCHAR(20) NOT NULL)");
sql($db, "CREATE TABLE sessions (token VARCHAR(100) PRIMARY KEY, user_id INT NOT NULL, expires_at DATETIME NOT NULL)");
sql($db, "CREATE TABLE riwayat_pesanan (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, order_id VARCHAR(40), status VARCHAR(20))");
sql($db, "INSERT INTO users VALUES (11,100000,'user'),(12,200000,'user')");
sql($db, "INSERT INTO sessions VALUES ('session-a',11,DATE_ADD(NOW(),INTERVAL 1 DAY)),('session-b',12,DATE_ADD(NOW(),INTERVAL 1 DAY))");
$a=str_repeat('a',64); $b=str_repeat('b',64); $c=str_repeat('c',64);
$ta='token-a-'.str_repeat('x',40); $tb='token-b-'.str_repeat('y',40); $tc='token-c-'.str_repeat('z',40);
$key=str_repeat('f',64); $internal=['X-Push-Gateway-Key: '.$key];
[$status,$result]=setting('status','session-a',$a); check_it($status===200 && !$result['enabled'], 'Default harus off');
sql($db, "INSERT INTO child_panels (id,name,status) VALUES (1,'Panel satu','active'),(2,'Panel dua','active')");
sql($db, "INSERT INTO child_panel_domains (child_panel_id,hostname) VALUES (1,'toko1.boosteryuk.com'),(2,'toko2.boosteryuk.com')");
// Siapkan order sebelum aktivasi: penyelesaian lama tidak boleh dikirim setelah switch dinyalakan.
[$status,$data]=post_it('otp.php',['action'=>'list','token'=>'session-a']); check_it($status===200,'Inisialisasi OTP gagal');
order_it($db,'old',11,0,'ok');
[$status,$data]=post_it('otp.php',['action'=>'status','token'=>'session-a','order_id'=>'old']); check_it($status===200 && $data['order']['status']==='selesai','Order lama tidak selesai');
foreach ([[$a,$ta,'session-a',''],[$b,$tb,'session-a','toko1'],[$c,$tc,'session-b','toko2']] as [$device,$token,$session,$tenant]) {
    [$status,$data]=setting('enable',$session,$device,$tenant,['fcm_token'=>$token,'platform'=>'web']); check_it($status===200 && $data['ok'],'Aktivasi gagal');
}
[$status,$data]=setting('status','session-b',$a); check_it($status===200 && !$data['enabled'],'Akun lain tidak boleh melihat pengaturan perangkat');
[$status,$data]=setting('status','session-a',$a,'toko1'); check_it($status===200 && !$data['enabled'],'Pengaturan root dan panel harus terpisah');
[$status,$data]=setting('status','session-a',$a,'tidakada'); check_it($status===403,'Panel tidak dikenal harus ditolak');
[$status,$data]=setting('disable','session-b',$a); check_it($status===200,'Disable akun lain gagal aman');
[$status,$data]=setting('status','session-a',$a); check_it($data['enabled'],'Akun lain tidak boleh mematikan perangkat');
order_it($db,'root',11,0,'ok'); order_it($db,'child',11,1,'ok');
order_it($db,'other',12,0,'ok'); order_it($db,'wait',11,0,'wait');
order_it($db,'expired',11,0,'wait','DATE_SUB(NOW(),INTERVAL 1 MINUTE)');
// Jalur halaman terbuka juga wajib membuat event.
[$status,$data]=post_it('otp.php',['action'=>'status','token'=>'session-a','order_id'=>'root']); check_it($status===200 && $data['order']['status']==='selesai','Polling halaman gagal');
[$status,$data]=post_it('otp_notifications.php',['action'=>'worker_tick']); check_it($status===403 && empty($data['devices']),'Tick tanpa kunci harus ditolak');
[$status,$batch]=post_it('otp_notifications.php',['action'=>'worker_tick'],$internal); check_it($status===200 && $batch['ok'],'Tick gagal');
$tokens=array_column($batch['devices'],'token'); sort($tokens); $expected=[$ta,$tb]; sort($expected);
check_it($tokens===$expected, 'Penerima tidak sesuai akun/panel, atau event lama terkirim');
check_it(row_it($db,"SELECT status FROM otp_orders WHERE order_id='child'")['status']==='selesai','Order panel tidak disinkronkan');
check_it(row_it($db,"SELECT status FROM otp_orders WHERE order_id='other'")['status']==='menunggu','Order tanpa preferensi tidak boleh dipoll');
check_it(row_it($db,"SELECT status FROM otp_orders WHERE order_id='expired'")['status']==='menunggu','Cron tidak boleh refund order kedaluwarsa');
check_it((float)row_it($db,'SELECT balance FROM users WHERE id=11')['balance']===100000.0,'Saldo berubah');
$results=[]; foreach ($batch['devices'] as $d) $results[]=['id'=>$d['id'],'hash'=>$d['hash'],'status'=>'sent'];
[$status,$data]=post_it('otp_notifications.php',['action'=>'worker_ack','lease'=>$batch['lease'],'results'=>$results],$internal); check_it($status===200,'Ack gagal');
[$status,$batch]=post_it('otp_notifications.php',['action'=>'worker_tick'],$internal); check_it($status===200 && count($batch['devices'])===0,'Tidak boleh mengirim ulang yang sudah di-ack');
// Bila pengguna mematikan sebelum claim, notifikasi pending tidak terkirim.
order_it($db,'disabled',11,1,'ok');
[$status,$data]=post_it('otp.php',['action'=>'status','token'=>'session-a','order_id'=>'disabled']); check_it($status===200 && $data['order']['status']==='selesai','Selesai sebelum disable gagal');
setting('disable','session-a',$b,'toko1');
[$status,$batch]=post_it('otp_notifications.php',['action'=>'worker_tick'],$internal); check_it($status===200 && count($batch['devices'])===0,'Perangkat off tidak boleh dikirimi');
// Kode kosong dan respons menunggu tidak menghasilkan event dan tidak mengubah saldo/refund.
order_it($db,'empty',11,0,'empty');
[$status,$batch]=post_it('otp_notifications.php',['action'=>'worker_tick'],$internal);
check_it(row_it($db,"SELECT status FROM otp_orders WHERE order_id='empty'")['status']==='menunggu','Kode kosong tidak boleh menyelesaikan order di cron');
check_it((int)row_it($db,'SELECT COUNT(*) n FROM otp_notification_events WHERE order_id IN (\'empty\',\'wait\',\'expired\')')['n']===0,'Event tanpa kode tidak boleh dibuat');
// Kegagalan FCM dijadwalkan ulang; token yang telah berubah tidak boleh dihapus oleh ack lama.
order_it($db,'retry',11,0,'ok');
[$status,$data]=post_it('otp.php',['action'=>'status','token'=>'session-a','order_id'=>'retry']); check_it($status===200,'Selesai untuk retry gagal');
[$status,$batch]=post_it('otp_notifications.php',['action'=>'worker_tick'],$internal); check_it($status===200 && count($batch['devices'])===1 && $batch['devices'][0]['token']===$ta,'Antrean retry tidak ada');
$delivery=$batch['devices'][0];
[$status,$data]=post_it('otp_notifications.php',['action'=>'worker_ack','lease'=>$batch['lease'],'results'=>[['id'=>$delivery['id'],'hash'=>$delivery['hash'],'status'=>'failed']]],$internal); check_it($status===200,'Ack gagal tidak diterima');
[$status,$batch]=post_it('otp_notifications.php',['action'=>'worker_tick'],$internal); check_it(count($batch['devices'])===0,'Pesan gagal tidak boleh langsung dikirim berulang');
sql($db,"UPDATE otp_notification_deliveries SET lease_until=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE id=".(int)$delivery['id']);
[$status,$batch]=post_it('otp_notifications.php',['action'=>'worker_tick'],$internal); check_it(count($batch['devices'])===1 && $batch['devices'][0]['id']===$delivery['id'],'Retry tidak mengambil antrean yang sama');
$newToken='token-new-'.str_repeat('n',40);
[$status,$data]=setting('refresh','session-a',$a,'',['fcm_token'=>$newToken,'platform'=>'web']); check_it($status===200,'Refresh token gagal');
[$status,$data]=post_it('otp_notifications.php',['action'=>'worker_ack','lease'=>$batch['lease'],'results'=>[['id'=>$delivery['id'],'hash'=>$delivery['hash'],'status'=>'invalid']]],$internal); check_it($status===200,'Ack token lama gagal');
[$status,$data]=setting('status','session-a',$a); check_it($data['enabled'],'Ack lama tidak boleh menghapus token baru');
check_it(row_it($db,"SELECT fcm_token FROM otp_notification_devices WHERE device_id='$a'")['fcm_token']===$newToken,'Token baru berubah');
// Gangguan tabel notifikasi tidak boleh menghalangi order selesai.
sql($db,'RENAME TABLE otp_notification_events TO otp_events_test_hidden');
order_it($db,'fallback',11,0,'ok');
[$status,$data]=post_it('otp.php',['action'=>'status','token'=>'session-a','order_id'=>'fallback']);
check_it($status===200 && $data['order']['status']==='selesai','Gangguan tabel notifikasi menghalangi order');
sql($db,'RENAME TABLE otp_events_test_hidden TO otp_notification_events');
check_it((float)row_it($db,'SELECT balance FROM users WHERE id=11')['balance']===100000.0,'Saldo berubah setelah tes gangguan');
echo "PASS: PHP/MySQL, otorisasi, tenant, kode, switch, event atomik, cron, retry, token dan saldo.\n";
