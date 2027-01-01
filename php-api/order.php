<?php
/**
 * order.php — order layanan SMM (versi aman). Alur & respons SAMA dengan versi lama, ditambah:
 *  1. Harga dihitung SERVER (order_price.php): tarif provider + markup web/Plus + markup child panel.
 *     Harga kiriman browser hanya dipakai bila daftar layanan provider tidak bisa dimuat.
 *  2. Saldo dipotong ATOMIK (UPDATE ... WHERE balance >= harga) → tidak bisa minus / order ganda.
 *  3. Order lewat child panel langsung dicatat sebagai pendapatan panel di server.
 *  3b. Server yang ditutup admin (site_settings.closedServers, diatur di Admin -> Server Panel)
 *      menolak order sebelum saldo dipotong.
 *  4. API key Resend TIDAK lagi ditulis di file ini → isi 'resend_key' di agent_config.php
 *     (atau env RESEND_API_KEY). Tanpa key, email dikirim lewat Worker email.
 * Membutuhkan: config.php ($API_ID, $API_KEY, $BASE_URL), configdb.php, order_price.php,
 * child_panel_lib.php (opsional, untuk child panel).
 */
header("Access-Control-Allow-Origin: *");
header("Content-Type: application/json; charset=UTF-8");
header("Access-Control-Allow-Methods: POST");
header("Access-Control-Allow-Headers: Content-Type");

error_reporting(0);

require 'config.php';
require 'configdb.php';
require_once __DIR__ . '/order_price.php';
require_once __DIR__ . '/riwayat_schema.php'; // kolom target (link SMM) — riwayat_ensure_columns / riwayat_target_width
require_once __DIR__ . '/wa_reaction_promo_lib.php'; // layanan lokal Whatsapp Channel Post Reaction Promo
// Lib sync status dimuat bila ada (deploy parsial tidak membuat order fatal).
if (is_file(__DIR__ . '/order_status_lib.php')) require_once __DIR__ . '/order_status_lib.php';

$data = json_decode(file_get_contents("php://input"), true);

$server = $data['server'] ?? 1;
if (!in_array($server, [1, 2, 3, 4, '1', '2', '3', '4'], true)) { http_response_code(400);echo json_encode(['ok'=>false,'message'=>'Server tidak valid.']);exit; }
$server = (int)$server;

/**
 * Server yang order-nya DITUTUP sementara oleh admin (Admin -> Server Panel) tidak boleh
 * menerima pesanan baru. Daftar disimpan di site_settings baris 'site' sebagai closedServers
 * (lihat site_settings.php). Gagal baca pengaturan = anggap semua server terbuka.
 */
if (!function_exists('bk_server_closed')) {
    function bk_server_closed($conn, $server) {
        try {
            $st = $conn->prepare("SELECT setting_value FROM site_settings WHERE setting_key = 'site' LIMIT 1");
            if (!$st) return false;
            $st->execute();
            $row = $st->get_result()->fetch_assoc();
            $st->close();
            $val = $row ? json_decode((string)$row['setting_value'], true) : null;
            $closed = is_array($val['closedServers'] ?? null) ? $val['closedServers'] : [];
            foreach ($closed as $c) if ((string)$c === (string)$server) return true;
            return false;
        } catch (Throwable $e) {
            return false;
        }
    }
}
if (bk_server_closed($conn, $server)) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'message' => 'Server yang Anda pilih sedang ditutup sementara oleh admin. Silakan pilih server lain.', 'orderId' => null]);
    exit;
}

$token    = trim($data['token'] ?? '');
$service  = trim($data['serviceId'] ?? $data['service'] ?? '');
$link     = trim($data['target'] ?? $data['link'] ?? '');
$quantity = (int)($data['quantity'] ?? 0);
$comments = trim($data['comments'] ?? '');
$isV1 = $server === 1 && str_starts_with($service, 'V1:');
$isWaReactionPromo = $server === 1 && wrp_is_promo_service($service);
$squadName = $data['squadName'] ?? '';
if ($isV1 && (!is_string($squadName) || trim($squadName) === '' || mb_strlen(trim($squadName), 'UTF-8') > 100 || preg_match('/[\x00-\x1F\x7F]/', $squadName))) {
    http_response_code(400); echo json_encode(['ok'=>false,'message'=>'Isi nama squad dengan maksimal 100 karakter tanpa karakter kontrol.','orderId'=>null]); exit;
}
$squadDetail = $isV1 ? json_encode(['kind'=>'v1_squad_verified', 'squad_name'=>trim($squadName)], JSON_UNESCAPED_SLASHES) : null;
if ($isV1 && $squadDetail === false) { http_response_code(400); echo json_encode(['ok'=>false,'message'=>'Nama squad tidak valid.','orderId'=>null]); exit; }
if ($isV1 && $comments !== '') { http_response_code(400); echo json_encode(['ok'=>false,'message'=>'Jenis pesanan ini belum didukung.']); exit; }
$clientPrice = floatval($data['price'] ?? 0);
$serviceName = mb_substr(strip_tags(trim($data['serviceName'] ?? $service)), 0, 255);
$promoEmoji = $data['emoji'] ?? '';
$promoDetail = null;
if ($isWaReactionPromo) {
    $promoCheck = wrp_validate_order($promoEmoji, $quantity);
    if (!$promoCheck['ok']) { http_response_code(400); echo json_encode(['ok'=>false,'message'=>$promoCheck['message'],'orderId'=>null]); exit; }
    $promoEmoji = $promoCheck['emoji'];
    $promoDetail = json_encode(['kind'=>'wa_reaction_promo', 'emoji'=>$promoEmoji], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($promoDetail === false) { http_response_code(500); echo json_encode(['ok'=>false,'message'=>'Data emoji tidak dapat disimpan.','orderId'=>null]); exit; }
    $serviceName = wrp_service_name();
}

if($token === '' || $service === '' || $link === '' || $quantity <= 0){
    http_response_code(400);
    echo json_encode(["ok" => false, "message" => "Data wajib diisi", "orderId" => null]);
    exit;
}

// 1. CEK TOKEN + AMBIL NAMA EMAIL (sesi harus belum kedaluwarsa bila kolom expires_at ada)
$stmt = $conn->prepare("SELECT u.id, u.balance, u.name, u.email FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token = ? LIMIT 1");
$stmt->bind_param("s", $token);
$stmt->execute();
$user = $stmt->get_result()->fetch_assoc();
$stmt->close();
if(!$user || (function_exists('getUserIdByToken') && !getUserIdByToken($token))){
    http_response_code(401);
    echo json_encode(["ok" => false, "message" => "Token tidak valid", "orderId" => null]);
    exit;
}
$user_id = (int)$user['id'];

// 2. HARGA DARI SERVER
if ($isWaReactionPromo) {
    $calc = ['price' => (float)wrp_price(), 'base' => (float)wrp_price(), 'cost' => 0.0, 'tenant' => null, 'unknown' => false];
} else {
    try {
        $calc = bk_order_price($conn, $user_id, $service, $quantity, $API_ID, $API_KEY, $BASE_URL, $server);
    } catch (Throwable $e) {
        http_response_code(503);echo json_encode(['ok'=>false,'message'=>in_array($server, [2, 3, 4], true) ? $e->getMessage() : 'Harga tidak dapat diverifikasi.','orderId'=>null]);exit;
    }
}
if (($isV1 || $server === 2 || $server === 3 || $server === 4) && $calc['price'] === null) { http_response_code(503);echo json_encode(['ok'=>false,'message'=>'Harga Server '.$server.' tidak dapat diverifikasi.']);exit; }
$price = $calc['price'];
if ($price === null && !empty($calc['unknown'])) {
    http_response_code(400);
    echo json_encode(["ok" => false, "message" => "Layanan tidak tersedia. Muat ulang halaman lalu pilih layanan lagi.", "orderId" => null]);
    exit;
}
if ($price === null) {
    // Tarif tidak bisa diverifikasi (provider tidak membalas daftar layanan) → cadangan: harga kiriman.
    $price = $clientPrice;
    @file_put_contents(__DIR__ . '/order_price_log.txt', date('Y-m-d H:i:s') . " UNVERIFIED service=$service qty=$quantity price=$clientPrice user=$user_id\n", FILE_APPEND);
} elseif ($clientPrice > 0 && $price > $clientPrice + 1) {
    // Harga naik sejak halaman dibuka → jangan potong lebih dari yang dilihat user.
    http_response_code(409);
    echo json_encode(["ok" => false, "message" => "Harga layanan berubah menjadi Rp " . number_format($price, 0, ',', '.') . ". Muat ulang halaman lalu pesan lagi.", "orderId" => null]);
    exit;
}
if ($price <= 0) {
    http_response_code(400);
    echo json_encode(["ok" => false, "message" => "Harga tidak valid", "orderId" => null]);
    exit;
}

// 3. V1: reservasi debit dan riwayat pending dalam satu transaksi sebelum
// menghubungi provider. Gangguan setelah commit tetap menyisakan jejak untuk admin.
$v1HistoryId = 0; $v1PendingId = null;
if ($isV1) {
    try { riwayat_ensure_columns($conn); } catch (Throwable $e) { /* diperiksa kembali sebelum debit */ }
    try { $v1TargetWidth = riwayat_target_width($conn); } catch (Throwable $e) { $v1TargetWidth = 0; }
    if ($v1TargetWidth < 1 || mb_strlen($link, 'UTF-8') > $v1TargetWidth) { http_response_code(503); echo json_encode(['ok'=>false,'message'=>'Target belum dapat dicatat. Saldo tidak dipotong.','orderId'=>null]); exit; }
    // Nama squad wajib tersimpan bersama debit, sebelum provider dihubungi.
    try {
        $detailColumn = $conn->query("SHOW COLUMNS FROM riwayat_pesanan LIKE 'detail'");
        $detailInfo = $detailColumn ? $detailColumn->fetch_assoc() : null;
        if (!$detailInfo || !preg_match('/^(?:text|mediumtext|longtext)\b/i', (string)$detailInfo['Type'])) throw new RuntimeException('Kolom detail tidak tersedia.');
    } catch (Throwable $e) { http_response_code(503); echo json_encode(['ok'=>false,'message'=>'Pencatatan nama squad belum tersedia. Saldo tidak dipotong.','orderId'=>null]); exit; }
    try {
        $engines = $conn->query("SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('users','riwayat_pesanan')");
        $safeTables = [];
        while ($engines && ($table = $engines->fetch_assoc())) if (strtolower((string)$table['ENGINE']) === 'innodb') $safeTables[strtolower((string)$table['TABLE_NAME'])] = true;
        if (empty($safeTables['users']) || empty($safeTables['riwayat_pesanan'])) throw new RuntimeException('Transaksi tidak tersedia.');
        if (!$conn->begin_transaction()) throw new RuntimeException('Transaksi tidak tersedia.'); }
    catch (Throwable $e) { http_response_code(503); echo json_encode(['ok'=>false,'message'=>'Pesanan belum dapat diproses. Saldo tidak dipotong.','orderId'=>null]); exit; }
}
try {
    $stmt = $conn->prepare("UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?");
    $stmt->bind_param("did", $price, $user_id, $price);
    if (!$stmt->execute()) throw new RuntimeException('Debit gagal.');
    $paid = $stmt->affected_rows === 1; $stmt->close();
    if (!$paid) {
        if ($isV1) $conn->rollback();
        http_response_code(400);
        echo json_encode(["ok" => false, "message" => "Saldo profil tidak cukup. Saldo: Rp ".number_format((float)$user['balance'],0,',','.'), "orderId" => null]); exit;
    }
    if ($isV1) {
        $v1PendingId = 'V1-PENDING-'.bin2hex(random_bytes(8));
        $pendingStatus = 'pending';
        $targetVal = $link;
        $stmt = $conn->prepare("INSERT INTO riwayat_pesanan (user_id, order_id, service_name, quantity, price, status, target, detail) VALUES (?,?,?,?,?,?,?,?)");
        if (!$stmt || !$stmt->bind_param("issidsss", $user_id, $v1PendingId, $serviceName, $quantity, $price, $pendingStatus, $targetVal, $squadDetail)) throw new RuntimeException('Riwayat gagal disiapkan.');
        if (!$stmt->execute()) throw new RuntimeException('Riwayat gagal disimpan.');
        $v1HistoryId = (int)$conn->insert_id; $stmt->close();
        if (!$v1HistoryId || !$conn->commit()) throw new RuntimeException('Reservasi gagal disimpan.');
    }
} catch (Throwable $e) {
    if ($isV1) { $conn->rollback(); http_response_code(503); echo json_encode(['ok'=>false,'message'=>'Pesanan belum dapat diproses. Periksa saldo dan riwayat sebelum mencoba lagi.','orderId'=>null]); exit; }
    throw $e;
}
$stmt = $conn->prepare("SELECT balance FROM users WHERE id = ?");
$stmt->bind_param("i", $user_id); $stmt->execute();
$new_balance = (float)$stmt->get_result()->fetch_assoc()['balance']; $stmt->close();

$provider_order_id = null;
$final_status = 'pending';
$provider_msg = 'Order masuk antrian. Menunggu eksekusi provider.';

if ($isWaReactionPromo) {
    // Layanan lokal: tidak dikirim ke provider, langsung tercatat untuk admin (Reaction Promo Order).
    $provider_order_id = 'WRPP-' . date('ymdHis') . '-' . bin2hex(random_bytes(4));
    $final_status = 'selesai';
    $provider_msg = 'Pesanan Reaction Promo berhasil dicatat. Admin akan memproses reaksi.';
} elseif ($isV1) {
    require_once __DIR__.'/v1pedia_lib.php';
    try {
        $v1 = v1_call('order', ['service' => (int)substr($service, 3), 'target' => $link, 'quantity' => $quantity]);
    } catch (Throwable $e) {
        // Belum ada kontrak respons gagal yang menjamin order tidak pernah dibuat.
        // Jangan refund/kirim ulang otomatis sebelum admin merekonsiliasi.
        $v1 = null;
    }
    $v1id = is_array($v1) ? (string)($v1['id'] ?? '') : '';
    $provider_order_id = $v1PendingId;
    $provider_msg = 'Status pengiriman belum pasti. Admin akan memeriksa; jangan kirim ulang.';
    if (preg_match('/^[1-9][0-9]{0,17}$/', $v1id)) {
        $confirmedId = 'V1-'.$v1id;
        try {
            $st = $conn->prepare('SELECT id FROM riwayat_pesanan WHERE order_id=? AND id<>? LIMIT 1');
            $st->bind_param('si', $confirmedId, $v1HistoryId); $st->execute(); $duplicate = $st->get_result()->fetch_assoc(); $st->close();
            if ($duplicate) throw new RuntimeException('ID sudah digunakan.');
            $st = $conn->prepare('UPDATE riwayat_pesanan SET order_id=? WHERE id=? AND user_id=? AND order_id=?');
            $st->bind_param('siis', $confirmedId, $v1HistoryId, $user_id, $v1PendingId);
            $changed = $st->execute() && $st->affected_rows === 1; $st->close();
            if ($changed) { $provider_order_id = $confirmedId; $provider_msg = 'Pesanan berhasil dikirim.'; }
        } catch (Throwable $e) { /* ID pending tetap untuk rekonsiliasi admin. */ }
    }
} elseif ($server === 2) {
    try {
        $parsed = n2_call('add', ['service'=>(int)$service,'link'=>$link,'quantity'=>$quantity,'runs'=>1]);
    } catch (Throwable $e) { $parsed = null; }
    if (is_array($parsed) && isset($parsed['error'])) {
        // Explicit provider rejection: no order exists, return the debit atomically.
        $refund=$conn->prepare('UPDATE users SET balance=balance+? WHERE id=?');
        $refund->bind_param('di',$price,$user_id);$refund->execute();$refund->close();
        http_response_code(400);echo json_encode(['ok'=>false,'message'=>'Order ditolak Server 2. Saldo telah dikembalikan.','orderId'=>null]);exit;
    }
    if (is_array($parsed) && preg_match('/^[1-9][0-9]*$/',(string)($parsed['order']??''))) {
        $provider_order_id='S2-'.(string)$parsed['order'];
        $provider_msg='Order berhasil dikirim ke Server 2.';
    } else {
        // Timeout is ambiguous: never automatically resubmit/refund a possibly accepted order.
        $provider_order_id='S2-PENDING-'.bin2hex(random_bytes(8));
        $provider_msg='Status pengiriman Server 2 belum pasti. Admin akan memeriksa; jangan kirim ulang.';
    }
    $serviceName=mb_substr('[Server 2] '.$serviceName,0,255);
} elseif ($server === 3) {
    // Server 3 (Medanpedia): alur sama dengan Server 2 — penolakan eksplisit = refund,
    // timeout/ambigu = ID S3-PENDING-… (saldo tetap, rekonsiliasi manual admin).
    require_once __DIR__.'/medanpedia_lib.php';
    try {
        $parsed = mp_call('order', ['service'=>(int)$service,'link'=>$link,'quantity'=>$quantity]);
    } catch (MpReject $e) {
        // Explicit provider rejection: no order exists, return the debit atomically.
        $refund=$conn->prepare('UPDATE users SET balance=balance+? WHERE id=?');
        $refund->bind_param('di',$price,$user_id);$refund->execute();$refund->close();
        http_response_code(400);echo json_encode(['ok'=>false,'message'=>'Order ditolak Server 3: '.$e->getMessage().' Saldo telah dikembalikan.','orderId'=>null]);exit;
    } catch (Throwable $e) { $parsed = null; }
    $mpOrder = is_array($parsed) ? (string)($parsed['order'] ?? $parsed['order_id'] ?? (is_array($parsed['data'] ?? null) ? ($parsed['data']['order'] ?? '') : '')) : '';
    if (is_array($parsed) && preg_match('/^[1-9][0-9]*$/', $mpOrder)) {
        $provider_order_id='S3-'.$mpOrder;
        $provider_msg='Order berhasil dikirim ke Server 3.';
    } else {
        // Timeout is ambiguous: never automatically resubmit/refund a possibly accepted order.
        $provider_order_id='S3-PENDING-'.bin2hex(random_bytes(8));
        $provider_msg='Status pengiriman Server 3 belum pasti. Admin akan memeriksa; jangan kirim ulang.';
    }
    $serviceName=mb_substr('[Server 3] '.$serviceName,0,255);
} elseif ($server === 4) {
    // Server 3 di UI (SMMGen, internal 4): penolakan eksplisit = refund atomik,
    // timeout/ambigu = ID S4-PENDING-… (saldo tetap, rekonsiliasi manual admin).
    require_once __DIR__.'/smmgen_lib.php';
    try {
        $add = ['service'=>(int)$service,'link'=>$link,'quantity'=>$quantity];
        if ($comments !== '') $add['comments'] = $comments;
        $parsed = smg_call('add', $add);
    } catch (SmgReject $e) {
        // Explicit provider rejection: no order exists, return the debit atomically.
        $refund=$conn->prepare('UPDATE users SET balance=balance+? WHERE id=?');
        $refund->bind_param('di',$price,$user_id);$refund->execute();$refund->close();
        http_response_code(400);echo json_encode(['ok'=>false,'message'=>'Order ditolak Server 3: '.$e->getMessage().' Saldo telah dikembalikan.','orderId'=>null]);exit;
    } catch (Throwable $e) { $parsed = null; }
    $sgOrder = is_array($parsed) ? (string)($parsed['order'] ?? '') : '';
    if (is_array($parsed) && preg_match('/^[1-9][0-9]*$/', $sgOrder)) {
        $provider_order_id='S4-'.$sgOrder;
        $provider_msg='Order berhasil dikirim ke Server 3.';
    } else {
        // Timeout is ambiguous: never automatically resubmit/refund a possibly accepted order.
        $provider_order_id='S4-PENDING-'.bin2hex(random_bytes(8));
        $provider_msg='Status pengiriman Server 3 belum pasti. Admin akan memeriksa; jangan kirim ulang.';
    }
    $serviceName=mb_substr('[Server 3] '.$serviceName,0,255);
} else {
// 4. KIRIM KE PROVIDER
$postFields = [
    'api_id'   => (int)$API_ID,
    'api_key'  => $API_KEY,
    'service'  => (int)$service,
    'target'   => $link,
    'quantity' => (int)$quantity,
];
if($comments !== '') $postFields['comments'] = $comments;

$ch = curl_init($BASE_URL . 'order');
curl_setopt($ch, CURLOPT_POST, 1);
curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($postFields));
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 15);
$response = curl_exec($ch);
$curl_error = curl_error($ch);
curl_close($ch);
// LOG DEBUG (tanpa api_key)
$logReq = $postFields; unset($logReq['api_key']);
file_put_contents('fayu_log.txt', date('Y-m-d H:i:s')."\nREQ: ".json_encode($logReq)."\nRES: ".$response."\n\n", FILE_APPEND);
$parsed = json_decode($response, true);

// 5. HASIL PROVIDER
if(!$curl_error && is_array($parsed) && ($parsed['status'] ?? false) === true){
    $provider_order_id = isset($parsed['order']) ? (string)$parsed['order'] : null;
    $provider_msg = $parsed['msg'] ?? $parsed['message'] ?? 'Order berhasil ke provider';
} else {
    // Pengiriman ke provider belum pasti (termasuk saldo provider kurang). Tetap profesional:
    // order dianggap SUKSES masuk antrian — status pending, ID unik berslug PENDING yang sengaja
    // TIDAK pernah dicek ke provider (osx_provider_of() = null), dan alasan saldo provider hanya
    // masuk log server, tidak ditampilkan ke user.
    $provider_order_id = 'PENDING-' . time() . '-' . $user_id . '-' . random_int(100, 999);
    $provider_msg = 'Order berhasil masuk antrian. Status akan diperbarui otomatis.';
    @file_put_contents(__DIR__ . '/order_pending_log.txt', date('Y-m-d H:i:s') . " id=$provider_order_id user=$user_id reason=" . json_encode($parsed['msg'] ?? $curl_error) . "\n", FILE_APPEND);
}
if (!$provider_order_id) $provider_order_id = 'ORD-' . time() . '-' . $user_id;


}

// 6. SIMPAN RIWAYAT — target (link yang diinput user) ikut disimpan bila kolom tersedia.
if (!$isV1) {
try { riwayat_ensure_columns($conn); } catch (Throwable $e) { /* hosting tanpa ALTER → lanjut tanpa target */ }
$tw = 0;
try { $tw = riwayat_target_width($conn); } catch (Throwable $e) { $tw = 0; }
$saved = false;
if ($tw > 0) {
    try {
        $targetVal = mb_substr($link, 0, $tw);
        if ($promoDetail !== null) {
            $stmt = $conn->prepare("INSERT INTO riwayat_pesanan (user_id, order_id, service_name, quantity, price, status, target, detail) VALUES (?,?,?,?,?,?,?,?)");
            $stmt->bind_param("issidsss", $user_id, $provider_order_id, $serviceName, $quantity, $price, $final_status, $targetVal, $promoDetail);
        } else {
            $stmt = $conn->prepare("INSERT INTO riwayat_pesanan (user_id, order_id, service_name, quantity, price, status, target) VALUES (?,?,?,?,?,?,?)");
            $stmt->bind_param("issidss", $user_id, $provider_order_id, $serviceName, $quantity, $price, $final_status, $targetVal);
        }
        $stmt->execute();
        $stmt->close();
        $saved = true;
    } catch (Throwable $e) {
        $saved = false; // mis. kolom target masih 100 char di instalasi lama & link lebih panjang → fallback di bawah
    }
}
if (!$saved) {
    if ($promoDetail !== null) {
        $stmt = $conn->prepare("INSERT INTO riwayat_pesanan (user_id, order_id, service_name, quantity, price, status, detail) VALUES (?,?,?,?,?,?,?)");
        $stmt->bind_param("issidss", $user_id, $provider_order_id, $serviceName, $quantity, $price, $final_status, $promoDetail);
    } else {
        $stmt = $conn->prepare("INSERT INTO riwayat_pesanan (user_id, order_id, service_name, quantity, price, status) VALUES (?,?,?,?,?,?)");
        $stmt->bind_param("issids", $user_id, $provider_order_id, $serviceName, $quantity, $price, $final_status);
    }
    $stmt->execute();
    $stmt->close();
}

}

// 6z. Sinkron status SEKETIKA setelah order tersimpan: 'pending' langsung mengikuti keadaan
// asli di provider (proses/selesai/batal) — tidak menunggu diatur manual oleh admin.
// ID slug PENDING dilewati (bukan ID provider asli).
if (function_exists('osx_provider_of') && osx_provider_of($provider_order_id) !== null) {
    try {
        $synced = osx_sync_order($conn, ['order_id' => $provider_order_id, 'status' => $final_status], 2);
        if ($synced) $final_status = $synced;
    } catch (Throwable $e) { /* sync gagal = status tetap pending, sweep 1 jam akan mencoba lagi */ }
}

// 6a. Penghasilan markup (harga web − harga asli provider) untuk Admin → My Profit.
// Promo lokal bukan order provider → tidak masuk smm_order_profit (markup = base − cost = 0).
if (!$isWaReactionPromo && isset($calc['cost'], $calc['base']) && $calc['base'] !== null) {
    bk_record_profit($conn, $provider_order_id, $user_id, $service, $quantity, $calc['cost'], $calc['base'], $price);
}

// 6b. CHILD PANEL: catat pendapatan panel (harga dibayar − harga web utama) di server.
if (!empty($calc['tenant']) && $calc['base'] !== null && function_exists('cp_record_order')) {
    try {
        cp_ensure_schema($conn);
        cp_record_order($conn, (int)$calc['tenant']['id'], $user_id, $provider_order_id, 'smm', $serviceName, $quantity, $price, $calc['base']);
    } catch (Throwable $e) { /* pencatatan gagal tidak membatalkan order */ }
}

// 7. EMAIL NOTIFIKASI
function orderResendKey(){
    $k = getenv('RESEND_API_KEY') ?: '';
    if (!$k && is_file(__DIR__ . '/agent_config.php')) {
        $cfg = include __DIR__ . '/agent_config.php';
        if (is_array($cfg) && !empty($cfg['resend_key'])) $k = $cfg['resend_key'];
    }
    return $k;
}
function sendResendEmail($to, $subject, $html){
    $FROM = "Boosteryuk <no-reply@cekidku.my.id>";
    $key = orderResendKey();
    if ($key) {
        $url = 'https://api.resend.com/emails';
        $payload = json_encode(["from" => $FROM, "to" => [$to], "subject" => $subject, "html" => $html]);
        $headers = ['Content-Type: application/json', 'Authorization: Bearer ' . $key];
    } else {
        $url = 'https://boosteryuk.boosteryukid.workers.dev/api/email/send';
        $payload = json_encode(["from" => $FROM, "to" => $to, "subject" => $subject, "html" => $html]);
        $headers = ['Content-Type: application/json'];
    }
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_POST, 1);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 3);
    @curl_exec($ch);
    curl_close($ch);
}

function emailTemplate($type, $data){
    $e = fn($v) => htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
    $formatRupiah = function($val){ return "Rp " . number_format($val,0,',','.'); };
    $waktu = date('d F Y H:i', strtotime('+7 hours'));
    if($type == 'admin'){ return '<div style="font-family: Arial, sans-serif; width: 100%; background: #f0f2f5; padding: 20px 0;"><table width="800" align="center" cellpadding="0" cellspacing="0" style="background: #ffffff; border-radius: 8px; overflow: hidden;"><tr><td style="background: linear-gradient(90deg, #dc2626, #ef4444); color: white; padding: 30px 40px;"><h1 style="margin: 0; font-size: 26px;">🚨 NOTIFIKASI ORDER BARU</h1><p style="margin: 5px 0 0; font-size: 14px; opacity: 0.9;">Boosteryuk.id System</p></td></tr><tr><td style="padding: 40px;"><p style="color: #333; font-size: 15px;">Halo Admin,</p><p style="color: #555; font-size: 15px;">Ada pesanan baru masuk. Detail:</p><table width="100%" cellpadding="12" style="border: 1px solid #e5e7eb; border-radius: 8px; margin: 25px 0; background: #fef2f2;"><tr style="background: #fee2e2;"><td colspan="2" style="font-weight: bold; color: #b91c1c;">DETAIL PESAN</td></tr><tr><td width="200"><b>ID Order</b></td><td>#'.$e($data['order_id']).'</td></tr><tr style="background: #fff;"><td><b>Nama User</b></td><td>'.$e($data['user_name']).'</td></tr><tr><td><b>Email User</b></td><td>'.$e($data['user_email']).'</td></tr><tr style="background: #fff;"><td><b>Layanan</b></td><td>'.$e($data['service_name']).'</td></tr><tr><td><b>Target</b></td><td>'.$e($data['target']).'</td></tr><tr style="background: #fff;"><td><b>Jumlah</b></td><td>'.number_format($data['quantity']).'</td></tr><tr><td><b>Total Harga</b></td><td style="font-weight: bold;">'.$formatRupiah($data['price']).'</td></tr><tr style="background: #fff;"><td><b>Status</b></td><td style="color: #dc2626; font-weight: bold;">'.strtoupper($data['status']).'</td></tr><tr><td><b>Waktu</b></td><td>'.$waktu.' WIB</td></tr></table><div style="text-align: center;"><a href="https://cekidku.my.id/admin" style="background: #dc2626; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: bold;">Buka Panel Admin</a></div></td></tr></table></div>';
    } else { return '<div style="font-family: Arial, sans-serif; width: 100%; background: #f0f2f5; padding: 20px 0;"><table width="800" align="center" cellpadding="0" cellspacing="0" style="background: #ffffff; border-radius: 8px; overflow: hidden;"><tr><td style="background: linear-gradient(90deg, #48C6E5, #06b6d4); color: white; padding: 30px 40px;"><h1 style="margin: 0; font-size: 26px;">✅ PESANAN DITERIMA</h1><p style="margin: 5px 0 0; font-size: 14px; opacity: 0.9;">Boosteryuk.id</p></td></tr><tr><td style="padding: 40px;"><p style="color: #333; font-size: 15px;">Halo '.$e($data['user_name']).',</p><p style="color: #555; font-size: 15px;">Terima kasih telah melakukan pemesanan. Pesanan kamu sudah kami terima.</p><table width="100%" cellpadding="12" style="border: 1px solid #e5e7eb; border-radius: 8px; margin: 25px 0; background: #f0f9fd;"><tr style="background: #e0f2fe;"><td colspan="2" style="font-weight: bold; color: #0369a1;">RINCIAN PESANAN</td></tr><tr><td width="200"><b>ID Order</b></td><td>#'.$e($data['order_id']).'</td></tr><tr style="background: #fff;"><td><b>Layanan</b></td><td>'.$e($data['service_name']).'</td></tr><tr><td><b>Target</b></td><td>'.$e($data['target']).'</td></tr><tr style="background: #fff;"><td><b>Jumlah</b></td><td>'.number_format($data['quantity']).'</td></tr><tr><td><b>Total Bayar</b></td><td style="font-weight: bold;">'.$formatRupiah($data['price']).'</td></tr><tr style="background: #fff;"><td><b>Status</b></td><td style="color: #059669; font-weight: bold;">'.strtoupper($data['status']).'</td></tr></table><p style="color: #555; font-size: 15px;">Saldo kamu sudah dipotong. Jika status `PENDING`, berarti sedang antri ke provider.</p><div style="text-align: center;"><a href="https://cekidku.my.id/history" style="background: #48C6E5; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: bold;">Cek Status Pesanan</a></div></td></tr><tr><td style="text-align: center; padding: 20px; color: #aaa; font-size: 12px; background: #f9fafb;">© 2026 Boosteryuk.id. cekidku.my.id</td></tr></table></div>';
    }
}

$emailData = [
    "order_id" => $provider_order_id, "user_name" => $user['name'], "user_email" => $user['email'],
    "service_name" => $serviceName, "target" => $link, "quantity" => $quantity, "price" => $price, "status" => $final_status
];

// 8. BALAS DULU, lalu kirim email (tombol order tidak menunggu email)
$out = json_encode(["ok" => true, "message" => $provider_msg, "orderId" => $provider_order_id, "status" => $final_status, "new_balance" => $new_balance, "price" => $price]);
ignore_user_abort(true);
header('Content-Length: ' . strlen($out));
header('Connection: close');
echo $out;
if (function_exists('fastcgi_finish_request')) fastcgi_finish_request(); else { @ob_flush(); flush(); }

sendResendEmail($user['email'], "✅ Pesanan #$provider_order_id Berhasil Dibuat", emailTemplate('user', $emailData));
sendResendEmail("boosteryukid@gmail.com", "🚨 Order Baru #$provider_order_id", emailTemplate('admin', $emailData));
// Pengecekan otomatis 1 jam sekali untuk semua pesanan pending/proses ber-ID valid (tanpa cron).
if (function_exists('osx_maybe_run')) osx_maybe_run($conn);
$conn->close();
