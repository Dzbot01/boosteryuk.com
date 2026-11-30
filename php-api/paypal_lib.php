<?php
/**
 * paypal_lib.php — deposit PayPal (Orders v2, intent CAPTURE) di sisi server.
 *
 * Semua panggilan PayPal dilakukan di sini; browser tidak pernah memegang
 * client_id/secret. Alur mengikuti dokumentasi REST API PayPal:
 *  1. OAuth2 client-credentials  POST /v1/oauth2/token (Basic auth
 *     client_id:secret, body grant_type=client_credentials) → access_token
 *     + expires_in. Token disimpan di tabel paypal_tokens dan diambil ulang
 *     otomatis bila kedaluwarsa (atau saat respon 401 INVALID_TOKEN).
 *  2. Buat order                 POST /v2/checkout/orders dengan
 *     intent=CAPTURE, purchase_units[].amount.{currency_code,value,breakdown},
 *     custom_id/invoice_id = merchant_ref, dan
 *     payment_source.paypal.experience_context.{return_url,cancel_url,
 *     brand_name,user_action=PAY_NOW}. Header Prefer: return=representation
 *     dikirim supaya body order lengkap dikembalikan, plus PayPal-Request-Id
 *     untuk idempotensi (jendela 6 jam di v2).
 *  3. Selesaikan                 POST /v2/checkout/orders/{id}/capture
 *     (tanpa payer_id). Capture yang masih PENDING dibaca ulang lewat
 *     GET /v2/payments/captures/{id}.
 *  4. Status                     GET /v2/checkout/orders/{id}; status PayPal
 *     selalu uppercase (CREATED, SAVED, APPROVED, VOIDED, COMPLETED,
 *     PAYER_ACTION_REQUIRED) dan dipetakan ke status deposit aplikasi.
 *
 * Invoice PayPal disimpan di tabel deposit_invoices yang sudah ada
 * (method = PAYPAL) sehingga riwayat, aturan satu deposit aktif, dan
 * pengkreditan saldo (tabel deposits, source = paypal) tetap satu jalur.
 */
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/deposit_lib.php';
require_once __DIR__ . '/deposit_invoice_lib.php';

/** Penolakan tegas dari PayPal (4xx) — slot reservasi boleh dilepas. */
class PpRejected extends Exception {
    public $debug_id = '';
}

function pp_cfg() {
    static $c = null;
    if ($c !== null) return $c;
    $f = is_file(__DIR__ . '/paypal_config.php') ? (include __DIR__ . '/paypal_config.php') : [];
    $c = (is_array($f) ? $f : []) + [
        'mode' => 'sandbox', 'client_id' => '', 'secret' => '', 'webhook_id' => '',
        // idr_rate = kurs tengah BI/JISDOR terbaru 2026 (Rp 18.375 per USD).
        'currency' => 'USD', 'idr_rate' => 18375, 'brand_name' => 'boosteryuk.com',
        'site_url' => '', 'order_ttl' => 1800, 'min_amount' => 50000,
        'max_amount' => 10000000, 'timeout' => 35,
        // Worker Cloudflare (worker/app-api-proxy.js) memegang client_id/secret PayPal.
        // worker_key kosong = PHP memanggil PayPal langsung (mode lama).
        'worker_url' => 'https://app.boosteryuk.com/api/paypal', 'worker_key' => '',
    ];
    foreach (['PAYPAL_MODE' => 'mode', 'PAYPAL_CLIENT_ID' => 'client_id', 'PAYPAL_SECRET' => 'secret',
              'PAYPAL_WEBHOOK_ID' => 'webhook_id', 'PAYPAL_CURRENCY' => 'currency',
              'PAYPAL_IDR_RATE' => 'idr_rate', 'PAYPAL_SITE_URL' => 'site_url',
              'PAYPAL_WORKER_URL' => 'worker_url', 'PAYPAL_WORKER_KEY' => 'worker_key'] as $env => $key) {
        $v = getenv($env);
        if ($v !== false && $v !== '') $c[$key] = $v;
    }
    $c['mode'] = strtolower(trim((string)$c['mode'])) === 'live' ? 'live' : 'sandbox';
    $c['client_id'] = trim((string)$c['client_id']);
    $c['secret'] = trim((string)$c['secret']);
    $c['webhook_id'] = trim((string)$c['webhook_id']);
    $c['currency'] = strtoupper(trim((string)$c['currency'])) ?: 'USD';
    $c['idr_rate'] = (float)$c['idr_rate'] > 0 ? (float)$c['idr_rate'] : 18375.0;
    $c['order_ttl'] = max(300, (int)$c['order_ttl']);
    $c['min_amount'] = max(1000, (int)$c['min_amount']);
    $c['max_amount'] = max($c['min_amount'], (int)$c['max_amount']);
    $c['timeout'] = max(10, (int)$c['timeout']);
    $c['worker_url'] = rtrim(trim((string)$c['worker_url']), '/');
    $c['worker_key'] = trim((string)$c['worker_key']);
    return $c;
}

/** Base URL REST API sesuai mode. */
function pp_base($cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    return $cfg['mode'] === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

function pp_configured($cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    return pp_use_worker($cfg) || ($cfg['client_id'] !== '' && $cfg['secret'] !== '');
}

/** True bila PayPal dipanggil lewat Worker Cloudflare (kredensial di Worker). */
function pp_use_worker($cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    return $cfg['worker_url'] !== '' && $cfg['worker_key'] !== '';
}

/** Domain halaman deposit untuk return_url / cancel_url (server-side saja). */
function pp_site_url($cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    if (trim((string)$cfg['site_url']) !== '') return rtrim(trim((string)$cfg['site_url']), '/');
    $host = (string)($_SERVER['HTTP_HOST'] ?? 'boosteryuk.com');
    $https = !empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off';
    return ($https ? 'https://' : 'http://') . rtrim($host, '/');
}

/** UUID v4 untuk header PayPal-Request-Id (idempotensi). */
function pp_uuid() {
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

/** Tabel cache access_token (satu baris per mode + client_id). */
function pp_schema($conn) {
    static $done = false;
    if ($done) return;
    $done = true;
    $conn->query("CREATE TABLE IF NOT EXISTS paypal_tokens (
        id           INT AUTO_INCREMENT PRIMARY KEY,
        mode         VARCHAR(8) NOT NULL COMMENT 'sandbox | live',
        client_hash  CHAR(32) NOT NULL COMMENT 'md5(client_id)',
        access_token TEXT NOT NULL,
        expires_at   INT NOT NULL COMMENT 'unix detik, sudah dikurangi margin',
        created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_client (mode, client_hash)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

/** curl sederhana → [http_code, decoded_body|null]. */
function pp_http($url, $method, $body, $headers, $cfg) {
    $ch = curl_init($url);
    $opts = [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 10,
             CURLOPT_TIMEOUT => (int)$cfg['timeout'], CURLOPT_CUSTOMREQUEST => strtoupper($method),
             CURLOPT_HTTPHEADER => $headers, CURLOPT_FOLLOWLOCATION => false];
    if (strtoupper($method) !== 'GET') $opts[CURLOPT_POSTFIELDS] = $body === null ? '{}' : (is_string($body) ? $body : json_encode($body));
    curl_setopt_array($ch, $opts);
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $decoded = json_decode((string)$raw, true);
    return [$code, is_array($decoded) ? $decoded : null];
}

/** Access token aktif; $force = ambil ulang (dipakai setelah 401). */
function pp_token($conn, $force = false) {
    $cfg = pp_cfg();
    if (!pp_configured($cfg)) throw new Exception('Deposit PayPal belum diaktifkan di server. Minta admin mengisi php-api/paypal_config.php.');
    if (!function_exists('curl_init')) throw new Exception('Ekstensi cURL server diperlukan.');
    pp_schema($conn);
    $hash = md5($cfg['client_id']);
    if (!$force) {
        $st = cp_q($conn, 'SELECT access_token,expires_at FROM paypal_tokens WHERE mode=? AND client_hash=? LIMIT 1', 'ss', $cfg['mode'], $hash);
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if ($row && (int)$row['expires_at'] > time() + 30) return (string)$row['access_token'];
    }
    list($code, $r) = pp_http(pp_base($cfg) . '/v1/oauth2/token', 'POST', 'grant_type=client_credentials',
        ['Accept: application/json', 'Content-Type: application/x-www-form-urlencoded',
         'Authorization: Basic ' . base64_encode($cfg['client_id'] . ':' . $cfg['secret'])], $cfg);
    if ($code !== 200 || !is_array($r) || empty($r['access_token'])) {
        $name = strtoupper((string)($r['error'] ?? ($r['name'] ?? '')));
        $desc = (string)($r['error_description'] ?? ($r['message'] ?? ''));
        error_log('paypal oauth2 HTTP ' . $code . ' ' . $name . ' ' . $desc . ' debug_id=' . (string)($r['debug_id'] ?? ''));
        throw new Exception(pp_oauth_message($code, $name, $desc, $cfg['mode']));
    }
    $expires = time() + max(60, (int)($r['expires_in'] ?? 3600)) - 60;
    cp_q($conn, 'INSERT INTO paypal_tokens (mode,client_hash,access_token,expires_at) VALUES (?,?,?,?)
        ON DUPLICATE KEY UPDATE access_token=VALUES(access_token),expires_at=VALUES(expires_at)',
        'sssi', $cfg['mode'], $hash, (string)$r['access_token'], $expires)->close();
    return (string)$r['access_token'];
}

/** Pesan user dari error PayPal; debug_id selalu masuk log server. */
function pp_message($name, $r) {
    $issue = '';
    if (is_array($r) && !empty($r['details'][0]['issue'])) $issue = ' (' . (string)$r['details'][0]['issue'] . ')';
    switch (strtoupper((string)$name)) {
        case 'INVALID_REQUEST':
        case 'UNPROCESSABLE_ENTITY':
            return 'PayPal menolak order ini' . $issue . '. Ubah nominal atau pilih metode lain.';
        case 'INVALID_CLIENT':
        case 'INVALID_TOKEN':
            return 'Kredensial PayPal di server tidak valid. Hubungi admin.';
        case 'NOT_AUTHORIZED':
            return 'Akun merchant belum diizinkan memakai Orders v2. Hubungi admin.';
        case 'RESOURCE_NOT_FOUND':
            return 'Order tidak ditemukan di PayPal. Jangan buat order ganda; hubungi admin dengan ID invoice.';
        case 'RATE_LIMIT_REACHED':
            return 'PayPal sedang membatasi permintaan. Coba beberapa saat lagi.';
        default:
            return 'Permintaan ke PayPal gagal' . ($name !== '' ? ' (' . $name . ')' : '') . '. Coba cek status lagi.';
    }
}

/**
 * Pesan 401 OAuth2 yang bisa ditindaklanjuti. Penyebab tersering: kredensial app
 * sandbox dipakai saat mode live (atau sebaliknya), secret di-reset, atau hosting
 * memblokir koneksi keluar ke api-m.paypal.com (solusinya: pakai Worker).
 */
function pp_oauth_message($code, $name, $desc, $mode) {
    $base = 'OAuth2 PayPal ditolak (HTTP ' . (int)$code . ($name !== '' ? ' ' . $name : '') . ')';
    if ($desc !== '') $base .= ': ' . mb_substr($desc, 0, 200);
    if ((int)$code === 401) {
        $base .= '. Pastikan kredensial berasal dari app mode ' . strtoupper((string)$mode) . ' (kredensial sandbox tidak berlaku di live dan sebaliknya).';
        if (!pp_use_worker()) $base .= ' Bila hosting memblokir koneksi keluar ke PayPal, aktifkan Worker: isi worker_key di paypal_config.php.';
    }
    return $base . '.';
}

/**
 * Panggil Worker PayPal (pola sama seperti Tripay: di_gateway()).
 * Worker memegang client_id/secret, menjalankan OAuth2 dari edge Cloudflare, dan
 * membalas {success,data} atau {success:false,http,name,message,debug_id}.
 */
function pp_worker($op, $payload = [], $cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    if (!function_exists('curl_init')) throw new Exception('Ekstensi cURL server diperlukan.');
    $url = $cfg['worker_url'] . '/' . $op;
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => (int)$cfg['timeout'],
        CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($payload ?: new stdClass()),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json', 'X-Paypal-Gateway-Key: ' . $cfg['worker_key']],
        CURLOPT_FOLLOWLOCATION => false]);
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $r = json_decode((string)$raw, true);
    if (!is_array($r)) throw new Exception('Worker PayPal tidak merespons JSON (HTTP ' . $code . '). Periksa worker_url di paypal_config.php dan pastikan Worker sudah di-deploy.');
    if (!empty($r['success'])) return is_array($r['data'] ?? null) ? $r['data'] : [];
    $http = (int)($r['http'] ?? $code);
    $name = strtoupper((string)($r['name'] ?? ''));
    $message = (string)($r['message'] ?? '');
    $detail = (string)($r['detail'] ?? '');
    $debug = (string)($r['debug_id'] ?? '');
    error_log('paypal worker ' . $op . ' HTTP ' . $http . ' ' . $name . ' ' . $message . ' debug_id=' . $debug);
    if ($name === 'WORKER_UNCONFIGURED' || $http === 503) {
        throw new Exception($message !== '' ? $message : 'Worker PayPal belum dikonfigurasi. Isi secret PAYPAL_CLIENT_ID / PAYPAL_SECRET / PAYPAL_GATEWAY_KEY di Worker.');
    }
    if ($http === 401 || $name === 'INVALID_CLIENT' || $name === 'INVALID_TOKEN' || $name === 'OAUTH_REJECTED') {
        throw new Exception($message !== '' ? $message : pp_oauth_message($http, $name, $detail, 'worker'));
    }
    if ($http === 403) throw new Exception('Kunci gateway Worker tidak cocok (X-Paypal-Gateway-Key vs PAYPAL_GATEWAY_KEY).');
    if (in_array($http, [400, 404, 409, 415, 422], true)) {
        $e = new PpRejected($message !== '' ? $message : pp_message($name, ['details' => $r['details'] ?? []]));
        $e->debug_id = $debug;
        throw $e;
    }
    if ($http === 429) throw new Exception(pp_message('RATE_LIMIT_REACHED', $r));
    // Timeout/5xx ambigu: jangan lepaskan reservasi atau membuat order baru otomatis.
    throw new Exception('PayPal belum mengonfirmasi transaksi (HTTP ' . $http . '). Gunakan tombol cek status; jangan membuat order baru.');
}

/**
 * Satu pintu untuk semua operasi PayPal: lewat Worker bila dikonfigurasi,
 * selain itu panggil REST API langsung dari PHP.
 * Operasi: create_order, get_order, capture_order, get_capture, verify_webhook.
 */
function pp_op($conn, $op, $payload = []) {
    if (pp_use_worker()) {
        if ($op === 'create_order') return pp_worker('create', ['order' => $payload]);
        if ($op === 'get_order') return pp_worker('order', ['order_id' => (string)($payload['order_id'] ?? '')]);
        if ($op === 'capture_order') return pp_worker('capture', ['order_id' => (string)($payload['order_id'] ?? '')]);
        if ($op === 'get_capture') return pp_worker('capture-status', ['capture_id' => (string)($payload['capture_id'] ?? '')]);
        if ($op === 'verify_webhook') return pp_worker('verify-webhook', $payload);
        throw new Exception('Operasi PayPal tidak dikenal: ' . $op);
    }
    if ($op === 'create_order') return pp_api($conn, '/v2/checkout/orders', 'POST', $payload);
    if ($op === 'get_order') return pp_api($conn, '/v2/checkout/orders/' . rawurlencode((string)($payload['order_id'] ?? '')));
    if ($op === 'capture_order') return pp_api($conn, '/v2/checkout/orders/' . rawurlencode((string)($payload['order_id'] ?? '')) . '/capture', 'POST', null);
    if ($op === 'get_capture') return pp_api($conn, '/v2/payments/captures/' . rawurlencode((string)($payload['capture_id'] ?? '')));
    if ($op === 'verify_webhook') return pp_api($conn, '/v1/notifications/verify-webhook-signature', 'POST', $payload);
    throw new Exception('Operasi PayPal tidak dikenal: ' . $op);
}

/** Panggil REST API PayPal dengan Bearer token + retry sekali saat 401. */
function pp_api($conn, $path, $method = 'GET', $body = null) {
    $cfg = pp_cfg();
    if (!function_exists('curl_init')) throw new Exception('Ekstensi cURL server diperlukan.');
    for ($attempt = 0; $attempt < 2; $attempt++) {
        $token = pp_token($conn, $attempt > 0);
        $headers = ['Authorization: Bearer ' . $token, 'Content-Type: application/json', 'Accept: application/json'];
        if (strtoupper($method) !== 'GET') {
            $headers[] = 'PayPal-Request-Id: ' . pp_uuid();
            $headers[] = 'Prefer: return=representation';
        }
        list($code, $r) = pp_http(pp_base($cfg) . $path, $method, $body, $headers, $cfg);
        if ($code === 401 && $attempt === 0) continue; // token kedaluwarsa → ambil ulang
        if ($code >= 200 && $code < 300) return is_array($r) ? $r : [];
        $name = is_array($r) ? strtoupper((string)($r['name'] ?? '')) : '';
        $debug = is_array($r) ? (string)($r['debug_id'] ?? '') : '';
        error_log('paypal ' . $method . ' ' . $path . ' HTTP ' . $code . ' ' . $name . ' debug_id=' . $debug);
        if (in_array($code, [400, 403, 404, 409, 415, 422], true)) {
            $e = new PpRejected(pp_message($name, $r));
            $e->debug_id = $debug;
            throw $e;
        }
        if ($code === 429) throw new Exception(pp_message('RATE_LIMIT_REACHED', $r));
        // Timeout/5xx ambigu: jangan lepaskan reservasi atau membuat order baru otomatis.
        throw new Exception('PayPal belum mengonfirmasi transaksi (HTTP ' . $code . '). Gunakan tombol cek status; jangan membuat order baru.');
    }
    throw new Exception('Token PayPal tidak valid. Hubungi admin.');
}

/** Konversi nominal Rupiah → Money object PayPal. */
function pp_amount($nominal, $cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    $decimals = in_array($cfg['currency'], ['JPY', 'KRW', 'TWD', 'HUF'], true) ? 0 : 2;
    $value = round(((int)$nominal) / $cfg['idr_rate'], $decimals);
    if ($value <= 0) throw new Exception('Nominal terlalu kecil untuk dikonversi ke ' . $cfg['currency'] . '. Naikkan nominal deposit.');
    return ['currency_code' => $cfg['currency'], 'value' => number_format($value, $decimals, '.', ''), 'rate' => (float)$cfg['idr_rate']];
}

/** Bandingkan Money object respon PayPal dengan yang kita kirim. */
function pp_amount_ok($amount, $expect) {
    if (!is_array($amount) || !is_array($expect)) return false;
    if (strtoupper((string)($amount['currency_code'] ?? '')) !== strtoupper((string)$expect['currency_code'])) return false;
    $got = (float)($amount['value'] ?? 0);
    $want = (float)$expect['value'];
    return $got > 0 && abs($got - $want) <= max(0.01, round($want * 0.005, 2));
}

/** Ambil link tertentu dari array links[] (approve / payer-action / self / up). */
function pp_link($order, $rel) {
    foreach ((array)($order['links'] ?? []) as $link) {
        if (isset($link['rel'], $link['href']) && strtolower((string)$link['rel']) === strtolower($rel)) return (string)$link['href'];
    }
    return '';
}

/**
 * Pastikan order membawa link bayar. Beberapa mode create (mis. order dibuat
 * dengan payment_source.paypal) tidak selalu mengirim `payer-action`/`approve`
 * pada respon pertama; order dibaca ulang (GET, bukan create baru) supaya
 * halaman deposit tidak kehabisan tombol bayar.
 */
function pp_ensure_link($conn, $order) {
    if (!is_array($order) || empty($order['id'])) return $order;
    if (pp_link($order, 'payer-action') !== '' || pp_link($order, 'approve') !== '') return $order;
    $read = pp_op($conn, 'get_order', ['order_id' => (string)$order['id']]);
    if (is_array($read) && !empty($read['links']) && (pp_link($read, 'payer-action') !== '' || pp_link($read, 'approve') !== '')) {
        error_log('paypal: link bayar order ' . (string)$order['id'] . ' diambil dari GET order');
        return array_merge($order, ['links' => $read['links'], 'status' => strtoupper((string)($read['status'] ?? ($order['status'] ?? 'CREATED')))]);
    }
    return $order;
}

/** Capture pertama dari purchase_units[0].payments.captures[0]. */
function pp_capture($order) {
    $captures = $order['purchase_units'][0]['payments']['captures'] ?? null;
    if (!is_array($captures) || !isset($captures[0]) || !is_array($captures[0])) return null;
    return ['id' => (string)($captures[0]['id'] ?? ''), 'status' => strtoupper((string)($captures[0]['status'] ?? ''))];
}

/**
 * Petakan status PayPal (uppercase) → status deposit aplikasi.
 * PAID hanya dari COMPLETED; terminal lain tidak pernah membangkitkan slot aktif.
 */
function pp_map_status($ppStatus, $captureStatus = null) {
    $ppStatus = strtoupper((string)$ppStatus);
    $captureStatus = $captureStatus === null ? null : strtoupper((string)$captureStatus);
    if ($captureStatus === 'COMPLETED' || $ppStatus === 'COMPLETED') return 'PAID';
    if ($captureStatus === 'DECLINED') return 'FAILED';
    if ($captureStatus === 'VOIDED' || $ppStatus === 'VOIDED') return 'EXPIRED';
    if ($ppStatus === 'APPROVED' || $captureStatus === 'PENDING') return 'PENDING';
    return 'UNPAID'; // CREATED, SAVED, PAYER_ACTION_REQUIRED
}

/** Snapshot order PayPal → bentuk invoice_json yang dibaca di_view(). */
function pp_snapshot($order, $nominal, $bonus, $amount, $merchantRef, $cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    $unit = is_array($order['purchase_units'][0] ?? null) ? $order['purchase_units'][0] : [];
    $source = is_array($order['payment_source']['paypal'] ?? null) ? $order['payment_source']['paypal'] : [];
    $ppStatus = strtoupper((string)($order['status'] ?? 'CREATED'));
    $capture = pp_capture($order);
    $live = pp_map_status($ppStatus, $capture['status'] ?? null);
    $orderId = (string)($order['id'] ?? '');
    $payUrl = pp_link($order, 'payer-action') ?: pp_link($order, 'approve');
    if ($payUrl === '' && strtoupper((string)($order['status'] ?? '')) !== 'COMPLETED') {
        // Tanpa link ini halaman deposit tidak bisa menampilkan tombol bayar.
        error_log('paypal: order ' . (string)($order['id'] ?? '?') . ' tidak mengirim link payer-action/approve (status=' . (string)($order['status'] ?? '-') . ')');
    }
    $expiryRaw = (string)($order['expiration_time'] ?? ($order['valid_until'] ?? ''));
    $expiry = $expiryRaw !== '' ? strtotime($expiryRaw) : 0;
    if (!$expiry || $expiry < time()) $expiry = time() + (int)$cfg['order_ttl'];
    $money = is_array($unit['amount'] ?? null) ? $unit['amount'] : [];
    if (!pp_amount_ok($money, $amount)) throw new Exception('Nominal order PayPal tidak sama dengan invoice tersimpan. Hubungi admin.');
    return [
        'reference' => $orderId,
        'payment_method' => 'PAYPAL',
        'payment_name' => 'PayPal',
        'custom_id' => $merchantRef,
        'customer_name' => trim(($source['name']['given_name'] ?? '') . ' ' . ($source['name']['surname'] ?? '')),
        'customer_email' => (string)($source['email_address'] ?? ''),
        'customer_phone' => null,
        'amount' => (int)$nominal,
        'fee_merchant' => 0,
        'fee_customer' => 0,
        'total_fee' => 0,
        'amount_received' => (int)$nominal,
        'deposit_amount' => (int)$nominal,
        'total_due' => (int)$nominal,
        'saldo_masuk' => (int)$nominal + (int)$bonus,
        'pay_code' => null,
        'pay_url' => $payUrl ?: null,
        'checkout_url' => (string)$payUrl,
        'status' => $live,
        'expired_time' => (int)$expiry,
        'order_items' => [],
        'instructions' => [[
            'title' => 'Cara bayar dengan PayPal',
            'steps' => [
                'Klik tombol <b>Selesaikan pembayaran di PayPal</b> — halaman resmi PayPal terbuka di tab baru.',
                'Login ke akun PayPal kamu, periksa nominal <b>' . $amount['currency_code'] . ' ' . $amount['value'] . '</b>, lalu pilih <b>Pay Now</b>.',
                'Kembali ke halaman ini dan tekan <b>Cek status</b>. Saldo masuk otomatis setelah status order COMPLETED.',
            ],
        ]],
        'qr_string' => null,
        'paypal' => [
            'order_id' => $orderId,
            'pp_status' => $ppStatus,
            'intent' => strtoupper((string)($order['intent'] ?? 'CAPTURE')),
            'currency_code' => (string)($money['currency_code'] ?? $amount['currency_code']),
            'value' => (string)($money['value'] ?? $amount['value']),
            'rate' => (float)$amount['rate'],
            'approve_url' => $payUrl ?: null,
            'capture_id' => $capture['id'] ?? null,
            'capture_status' => $capture['status'] ?? null,
            'payer_email' => isset($source['email_address']) ? (string)$source['email_address'] : null,
            'payer_id' => (string)($source['account_id'] ?? ''),
            'debug_id' => null,
            'updated_time' => time(),
        ],
    ];
}

/** Identitas order & nominal harus cocok dengan baris tersimpan. */
function pp_validate($r, $snapshot) {
    $pp = is_array($snapshot['paypal'] ?? null) ? $snapshot['paypal'] : null;
    $orderId = (string)($pp['order_id'] ?? '');
    if (!$pp || $orderId === '' ||
        ($snapshot['custom_id'] ?? '') !== $r['merchant_ref'] ||
        (int)($snapshot['deposit_amount'] ?? 0) !== (int)$r['nominal'] ||
        !in_array($snapshot['status'] ?? '', ['UNPAID', 'PENDING', 'PAID', 'FAILED', 'EXPIRED'], true) ||
        (!empty($r['reference']) && $r['reference'] !== $orderId)) {
        throw new Exception('Data PayPal tidak cocok dengan invoice tersimpan. Hubungi admin.');
    }
}

/** Simpan snapshot + kredit saldo sekali saja (ledger deposits unik per merchant_ref). */
function pp_apply($conn, $ref, $snapshot) {
    $before = di_row($conn, $ref);
    if (!$before) throw new Exception('Invoice tidak ditemukan.');
    pp_validate($before, $snapshot);
    $conn->begin_transaction();
    try {
        // Urutan lock sama seperti deposit Tripay: user dulu, lalu baris invoice.
        cp_q($conn, 'SELECT id FROM users WHERE id=? FOR UPDATE', 'i', (int)$before['user_id'])->close();
        $r = di_row($conn, $ref, null, true);
        pp_validate($r, $snapshot);
        $status = di_next_status($r['status'], $snapshot['status']);
        if (in_array($status, ['UNPAID', 'PENDING'], true) && di_due($snapshot)) $status = 'EXPIRED';
        if ($status === 'PAID') {
            $uid = (int)$r['user_id'];
            $credit = (int)$r['nominal'] + (int)$r['bonus'];
            $reference = (string)$snapshot['reference'];
            $st = cp_q($conn, "INSERT IGNORE INTO deposits (merchant_ref,reference,user_id,amount,method,status,source,paid_at) VALUES (?,?,?,?,?,'paid','paypal',NOW())", 'ssids', $ref, $reference, $uid, $credit, 'PAYPAL');
            $new = $st->affected_rows === 1;
            $st->close();
            if ($new) {
                $st = cp_q($conn, 'UPDATE users SET balance=balance+? WHERE id=?', 'ii', $credit, $uid);
                if ($st->affected_rows !== 1) throw new Exception('Akun penerima tidak ditemukan.');
                $st->close();
            }
        }
        $active = in_array($status, ['UNPAID', 'PENDING', 'CREATING'], true) ? (int)$r['user_id'] : null;
        $json = json_encode($snapshot, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        cp_q($conn, "UPDATE deposit_invoices SET reference=?,invoice_json=?,status=?,active_user_id=?,paid_at=IF(?='PAID',COALESCE(paid_at,NOW()),paid_at) WHERE merchant_ref=?",
            'sssiss', (string)$snapshot['reference'], $json, $status, $active, $status, $ref)->close();
        $conn->commit();
        return di_row($conn, $ref);
    } catch (Throwable $e) {
        $conn->rollback();
        throw $e;
    }
}

/** Body create order sesuai Orders v2 (payment_source + experience_context). */
function pp_order_body($merchantRef, $nominal, $amount, $cfg = null) {
    $cfg = $cfg ?: pp_cfg();
    $site = pp_site_url($cfg);
    $slug = $site . '/deposit/PAYPAL?order=' . rawurlencode($merchantRef);
    return [
        'intent' => 'CAPTURE',
        'purchase_units' => [[
            'reference_id' => 'default',
            'custom_id' => $merchantRef,
            'invoice_id' => $merchantRef,
            'description' => 'Deposit saldo ' . $cfg['brand_name'],
            'amount' => [
                'currency_code' => $amount['currency_code'],
                'value' => $amount['value'],
                'breakdown' => ['item_total' => ['currency_code' => $amount['currency_code'], 'value' => $amount['value']]],
            ],
        ]],
        'payment_source' => ['paypal' => [
            'experience_context' => [
                'return_url' => $slug . '&pp=done',
                'cancel_url' => $slug . '&pp=cancel',
                'brand_name' => (string)$cfg['brand_name'],
                'user_action' => 'PAY_NOW',
                'shipping_preference' => 'NO_SHIPPING',
            ],
        ]],
    ];
}

/**
 * Baca ulang order dari PayPal, selesaikan capture bila sudah APPROVED,
 * lalu simpan snapshot. Dipakai tombol cek status, webhook, dan cron.
 */
function pp_sync($conn, $r, $order = null) {
    $orderId = (string)($r['reference'] ?? '');
    if ($orderId === '') {
        $json = json_decode((string)($r['invoice_json'] ?? ''), true);
        $orderId = (string)($json['paypal']['order_id'] ?? '');
    }
    if ($orderId === '') throw new Exception('Order PayPal belum tercatat. Jangan membuat order baru; hubungi admin dengan ID ' . $r['merchant_ref'] . '.');
    if (!is_array($order)) $order = pp_op($conn, 'get_order', ['order_id' => $orderId]);
    $order = pp_ensure_link($conn, $order);
    $snapshot = pp_snapshot($order, (int)$r['nominal'], (int)$r['bonus'], pp_amount((int)$r['nominal']), (string)$r['merchant_ref']);
    $pp = $snapshot['paypal'];
    // intent CAPTURE: order APPROVED harus di-capture agar jadi COMPLETED.
    if ($pp['pp_status'] === 'APPROVED' && empty($pp['capture_id'])) {
        $captured = pp_op($conn, 'capture_order', ['order_id' => $orderId]);
        $snapshot = pp_snapshot($captured, (int)$r['nominal'], (int)$r['bonus'], pp_amount((int)$r['nominal']), (string)$r['merchant_ref']);
        $pp = $snapshot['paypal'];
    }
    // Capture PENDING/VOIDED dibaca dari resource capture (pengganti /v1/payments/sale/{id}).
    if (!empty($pp['capture_id']) && in_array($snapshot['status'], ['PENDING', 'UNPAID'], true)) {
        $capture = pp_op($conn, 'get_capture', ['capture_id' => (string)$pp['capture_id']]);
        $status = strtoupper((string)($capture['status'] ?? ''));
        if ($status !== '') {
            $snapshot['paypal']['capture_status'] = $status;
            $snapshot['status'] = pp_map_status($snapshot['paypal']['pp_status'], $status);
            $fee = $capture['seller_receivable_breakdown']['paypal_fee']['value'] ?? null;
            if ($fee !== null) $snapshot['paypal']['paypal_fee'] = (string)$fee;
        }
    }
    return pp_apply($conn, (string)$r['merchant_ref'], $snapshot);
}

/**
 * Baris invoice + snapshot PayPal untuk respon JSON.
 *
 * Mandiri (tidak bergantung pada versi deposit_invoice_lib.php di server):
 * kunci `paypal` selalu dipasang dari invoice_json, dan bila di_view() lama
 * belum mengirimnya, snapshot tetap terbaca karena seluruh invoice_json ikut
 * digabung ke `transaction`. Tanpa ini halaman /deposit/PAYPAL bisa tampil
 * "Link pembayaran belum dikirim gateway" walau order-nya ada.
 */
function pp_view($r) {
    $view = di_view($r);
    $data = json_decode((string)($r['invoice_json'] ?? ''), true);
    $snapshot = is_array($data) && is_array($data['paypal'] ?? null) ? $data['paypal'] : null;
    $view['paypal'] = $snapshot;
    // Jaring pengaman: link bayar juga dikirim di level atas agar klien tidak
    // bergantung pada bentuk transaction dari versi di_view mana pun.
    $view['approve_url'] = $snapshot['approve_url'] ?? (is_array($data) ? ($data['pay_url'] ?? ($data['checkout_url'] ?? null)) : null);
    return $view;
}

/**
 * Lepaskan slot deposit PayPal yang macet: status CREATING tanpa reference
 * berarti order tidak pernah tercatat (mis. respon PayPal hilang), sehingga
 * tidak mungkin ada yang bisa membayarnya. Tanpa ini akun user terkunci dari
 * deposit baru. Hanya baris PAYPAL yang disentuh; bila kelak webhook/cek status
 * membuktikan order itu COMPLETED, di_next_status tetap memenangkan PAID.
 */
function pp_release_stale($conn, $uid) {
    cp_q($conn, "UPDATE deposit_invoices SET status='FAILED',active_user_id=NULL
        WHERE method='PAYPAL' AND status='CREATING' AND reference IS NULL AND user_id=?
          AND created_at < (NOW() - INTERVAL 900 SECOND)", 'i', (int)$uid)->close();
}
