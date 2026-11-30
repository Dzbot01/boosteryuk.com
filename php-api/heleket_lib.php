<?php
/**
 * heleket_lib.php — deposit kripto (Heleket) di sisi server.
 *
 * Semua panggilan ke Heleket dilakukan di sini; browser tidak pernah memegang
 * merchant UUID maupun API key. Alur mengikuti dokumentasi Heleket
 * (https://doc.heleket.hk):
 *  1. Autentikasi  Setiap request POST JSON ke https://api.heleket.hk memakai
 *     dua header: `merchant` (UUID merchant) dan `sign` =
 *     md5(base64_encode(body_json) . api_key). Body yang di-hash HARUS sama
 *     byte-per-byte dengan body yang dikirim, jadi json_encode dilakukan sekali
 *     di hk_api() lalu dipakai untuk signature sekaligus POSTFIELDS.
 *  2. Buat invoice POST /v1/payment dengan amount + currency + order_id
 *     (order_id = merchant_ref kita; unik, dan bila sudah ada Heleket
 *     mengembalikan invoice lama, bukan membuat baru). Balasan:
 *     {state:0, result:{uuid, address, network, payer_amount, payer_currency,
 *     url, expired_at, payment_status, address_qr_code, ...}}.
 *  3. Cek status   POST /v1/payment/info dengan order_id (atau uuid) → bentuk
 *     result yang sama. Inilah yang dipakai tombol "Cek status", webhook, dan
 *     pembatalan: isi webhook TIDAK dipercaya mentah-mentah.
 *  4. Webhook      Heleket POST ke url_callback (Worker
 *     /api/heleket-webhook → heleket_webhook.php). Signature diverifikasi
 *     dengan rumus dokumen: ambil `sign` dari body, hapus dari data, lalu
 *     md5(base64_encode(json_encode(data, JSON_UNESCAPED_UNICODE)) . api_key).
 *
 * Status Heleket (payment_status) dipetakan ke status deposit aplikasi:
 *   paid/paid_over → PAID · cancel → EXPIRED · fail/system_fail/refund_fail →
 *   FAILED · refund_paid → REFUND · check → UNPAID · process/confirm_check/
 *   wrong_amount_waiting/refund_process/locked → PENDING · wrong_amount →
 *   PENDING (masih bisa menyusul) atau FAILED bila invoice sudah final.
 *
 * Invoice Heleket disimpan di tabel deposit_invoices yang sudah ada
 * (method = HELEKET) sehingga riwayat, aturan satu deposit aktif, dan
 * pengkreditan saldo (tabel deposits, source = heleket) tetap satu jalur —
 * sama persis dengan deposit PayPal.
 */
require_once __DIR__ . '/child_panel_lib.php';
require_once __DIR__ . '/deposit_lib.php';
require_once __DIR__ . '/deposit_invoice_lib.php';

/** Penolakan tegas dari Heleket (4xx) — slot reservasi boleh dilepas. */
class HkRejected extends Exception {}

function hk_cfg() {
    static $c = null;
    if ($c !== null) return $c;
    $f = is_file(__DIR__ . '/heleket_config.php') ? (include __DIR__ . '/heleket_config.php') : [];
    $c = (is_array($f) ? $f : []) + [
        'merchant' => '', 'api_key' => '', 'base_url' => 'https://api.heleket.hk',
        'currency' => 'USD', 'to_currency' => 'USDT', 'network' => 'TRON',
        // idr_rate = kurs tengah BI/JISDOR 2026 (Rp 18.375 per USD), sama dengan
        // yang dipakai deposit PayPal di proyek ini.
        'idr_rate' => 18375, 'decimals' => 2, 'lifetime' => 3600, 'subtract' => 0,
        'accuracy_payment_percent' => 0, 'is_payment_multiple' => true, 'theme' => 'dark',
        'site_url' => '', 'webhook_url' => 'https://app.boosteryuk.com/api/heleket-webhook',
        'webhook_ip' => '31.133.220.8', 'min_amount' => 50000, 'max_amount' => 10000000,
        'timeout' => 35,
    ];
    foreach (['HELEKET_MERCHANT' => 'merchant', 'HELEKET_API_KEY' => 'api_key', 'HELEKET_BASE_URL' => 'base_url',
              'HELEKET_CURRENCY' => 'currency', 'HELEKET_TO_CURRENCY' => 'to_currency', 'HELEKET_NETWORK' => 'network',
              'HELEKET_IDR_RATE' => 'idr_rate', 'HELEKET_DECIMALS' => 'decimals', 'HELEKET_LIFETIME' => 'lifetime',
              'HELEKET_SUBTRACT' => 'subtract', 'HELEKET_ACCURACY' => 'accuracy_payment_percent',
              'HELEKET_SITE_URL' => 'site_url', 'HELEKET_WEBHOOK_URL' => 'webhook_url',
              'HELEKET_WEBHOOK_IP' => 'webhook_ip', 'HELEKET_MIN_AMOUNT' => 'min_amount',
              'HELEKET_MAX_AMOUNT' => 'max_amount', 'HELEKET_TIMEOUT' => 'timeout'] as $env => $key) {
        $v = getenv($env);
        if ($v !== false && $v !== '') $c[$key] = $v;
    }
    $c['merchant'] = trim((string)$c['merchant']);
    $c['api_key'] = trim((string)$c['api_key']);
    $c['base_url'] = rtrim(trim((string)$c['base_url']) ?: 'https://api.heleket.hk', '/');
    $c['currency'] = strtoupper(trim((string)$c['currency'])) ?: 'USD';
    $c['to_currency'] = strtoupper(trim((string)$c['to_currency']));
    $c['network'] = trim((string)$c['network']);
    $c['idr_rate'] = (float)$c['idr_rate'] > 0 ? (float)$c['idr_rate'] : 18375.0;
    $c['decimals'] = min(8, max(0, (int)$c['decimals']));
    // Batas dokumen Heleket: lifetime 300-43200 detik, subtract 0-100, akurasi 0-5.
    $c['lifetime'] = min(43200, max(300, (int)$c['lifetime']));
    $c['subtract'] = min(100, max(0, (int)$c['subtract']));
    $c['accuracy_payment_percent'] = min(5, max(0, (float)$c['accuracy_payment_percent']));
    $c['is_payment_multiple'] = (bool)$c['is_payment_multiple'];
    $c['theme'] = strtolower(trim((string)$c['theme'])) === 'light' ? 'light' : 'dark';
    $c['site_url'] = rtrim(trim((string)$c['site_url']), '/');
    $c['webhook_url'] = trim((string)$c['webhook_url']);
    $c['webhook_ip'] = trim((string)$c['webhook_ip']);
    $c['min_amount'] = max(1000, (int)$c['min_amount']);
    $c['max_amount'] = max($c['min_amount'], (int)$c['max_amount']);
    $c['timeout'] = max(10, (int)$c['timeout']);
    // Konfigurasi contoh belum diganti dianggap belum dikonfigurasi.
    if (str_contains($c['merchant'], 'ISI_MERCHANT') || str_contains($c['api_key'], 'ISI_API_KEY')) {
        $c['merchant'] = '';
        $c['api_key'] = '';
    }
    return $c;
}

function hk_configured($cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    return $cfg['merchant'] !== '' && $cfg['api_key'] !== '';
}

/**
 * Diagnostik konfigurasi untuk admin: apa yang benar-benar terbaca di server.
 * Nilai merchant/api_key TIDAK pernah ikut dikirim - hanya boolean, nama kunci,
 * dan kesimpulan berbahasa Indonesia. Dipakai action=ping dan pesan error
 * "deposit kripto belum aktif" supaya admin tahu bagian mana yang kurang,
 * bukan menebak-nebak (file belum terunggah? masih placeholder? salah nama
 * kunci? bukan UUID?).
 */
function hk_diagnosa($cfg = null) {
    $cfg = $cfg ?: hk_cfg(); // sekaligus memastikan file config sudah ikut terbaca
    $file = __DIR__ . '/heleket_config.php';
    $ada = is_file($file);
    $mentah = $ada ? @include $file : null;
    $array = is_array($mentah);
    $merchantFile = $array ? trim((string)($mentah['merchant'] ?? '')) : '';
    $keyFile = $array ? trim((string)($mentah['api_key'] ?? '')) : '';
    $placeholderMerchant = str_contains($merchantFile, 'ISI_MERCHANT');
    $placeholderKey = str_contains($keyFile, 'ISI_API_KEY');
    $envMerchant = getenv('HELEKET_MERCHANT');
    $envKey = getenv('HELEKET_API_KEY');
    $uuidOk = (bool)preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', (string)$cfg['merchant']);

    if (!$ada) {
        $kesimpulan = 'File php-api/heleket_config.php belum ada di server. Salin heleket_config.example.php menjadi heleket_config.php di folder yang sama dengan heleket.php, lalu isi merchant dan api_key.';
    } elseif (!$array) {
        $kesimpulan = 'File php-api/heleket_config.php ada, tapi isinya tidak terbaca sebagai array PHP. Pastikan file diawali <?php dan diakhiri return [ ... ]; (bukan JSON, bukan $config = [...]), dan izin filenya bisa dibaca PHP (mis. 644).';
    } elseif ($placeholderMerchant || $placeholderKey) {
        $bagian = trim(($placeholderMerchant ? 'merchant' : '') . ($placeholderMerchant && $placeholderKey ? ' dan ' : '') . ($placeholderKey ? 'api_key' : ''));
        $kesimpulan = 'Masih ada teks contoh (placeholder) pada ' . $bagian . ' di php-api/heleket_config.php. Selama salah satunya masih placeholder, merchant dan api_key dianggap kosong.';
    } elseif ($cfg['merchant'] === '' || $cfg['api_key'] === '') {
        $kesimpulan = $cfg['merchant'] === ''
            ? 'merchant di php-api/heleket_config.php masih kosong. Isi dengan UUID merchant dari dashboard Heleket (Business - Merchants - Settings).'
            : 'api_key di php-api/heleket_config.php masih kosong. Isi dengan API key PAYMENT (key payout tidak bisa dipakai menerima pembayaran).';
    } elseif (!$uuidOk) {
        $kesimpulan = 'merchant di php-api/heleket_config.php bukan format UUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx). Salin ulang dari Settings merchant di dashboard Heleket.';
    } else {
        $kesimpulan = 'Konfigurasi Heleket terbaca lengkap di server.';
    }

    return [
        'file_config' => 'php-api/heleket_config.php',
        'file_ada' => $ada,
        'file_mengembalikan_array' => $array,
        // Nama kunci saja (tanpa nilai) supaya salah tulis seperti "merchant_id" langsung terlihat.
        'kunci_dalam_file' => $array ? array_values(array_map('strval', array_keys($mentah))) : [],
        'merchant_terisi' => $cfg['merchant'] !== '',
        'api_key_terisi' => $cfg['api_key'] !== '',
        'merchant_format_uuid' => $uuidOk,
        'placeholder_merchant' => $placeholderMerchant,
        'placeholder_api_key' => $placeholderKey,
        'env_merchant' => is_string($envMerchant) && trim($envMerchant) !== '',
        'env_api_key' => is_string($envKey) && trim($envKey) !== '',
        'base_url' => (string)$cfg['base_url'],
        'webhook_url' => (string)$cfg['webhook_url'],
        'idr_rate' => (float)$cfg['idr_rate'],
        'kesimpulan' => $kesimpulan,
    ];
}

/** Domain halaman deposit untuk url_return / url_success (server-side saja). */
function hk_site_url($cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    if ($cfg['site_url'] !== '') return $cfg['site_url'];
    $host = (string)($_SERVER['HTTP_HOST'] ?? 'boosteryuk.com');
    $https = !empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off';
    return ($https ? 'https://' : 'http://') . rtrim($host, '/');
}

/**
 * Signature request keluar: md5(base64_encode(body_json) . api_key).
 * $json HARUS string yang persis dikirim sebagai body.
 */
function hk_sign($json, $cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    return md5(base64_encode((string)$json) . $cfg['api_key']);
}

/** curl POST JSON → [http_code, decoded_body|null]. */
function hk_http($url, $json, $headers, $cfg) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => (int)$cfg['timeout'],
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => (string)$json,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = (string)curl_error($ch);
    curl_close($ch);
    if ($raw === false || $raw === null || $raw === '') {
        error_log('heleket http ' . $url . ' gagal: ' . ($err !== '' ? $err : 'body kosong (HTTP ' . $code . ')'));
        return [$code, null];
    }
    $decoded = json_decode((string)$raw, true);
    return [$code, is_array($decoded) ? $decoded : null];
}

/** Pesan error Heleket → bahasa user (detail teknis tetap masuk log server). */
function hk_message($r) {
    $msg = trim((string)($r['message'] ?? ''));
    // Validasi 422: {"state":1,"errors":{"amount":["validation.required"]}}
    if ($msg === '' && is_array($r['errors'] ?? null)) {
        $fields = [];
        foreach ($r['errors'] as $field => $list) $fields[] = $field . ' (' . implode(', ', (array)$list) . ')';
        $msg = 'parameter ditolak: ' . implode('; ', $fields);
    }
    if ($msg === '') $msg = 'Heleket menolak permintaan tanpa pesan.';
    $low = strtolower($msg);
    if (str_contains($low, 'currency was not found')) {
        return 'Mata uang tagihan kripto belum didukung Heleket. Hubungi admin untuk memperbaiki konfigurasi.';
    }
    if (str_contains($low, 'network was not found')) {
        return 'Jaringan kripto yang dikonfigurasi tidak dikenali Heleket. Hubungi admin.';
    }
    if (str_contains($low, 'not found service to_currency')) {
        return 'Koin yang dikonfigurasi tidak tersedia di akun merchant Heleket. Hubungi admin.';
    }
    if (str_contains($low, 'minimum amount')) {
        return 'Nominal terlalu kecil untuk deposit kripto. ' . $msg . '.';
    }
    if (str_contains($low, 'maximum amount')) {
        return 'Nominal terlalu besar untuk deposit kripto. ' . $msg . '.';
    }
    if (str_contains($low, 'wallet not found')) {
        return 'Dompet merchant untuk koin ini belum aktif di Heleket. Hubungi admin.';
    }
    if (str_contains($low, 'forbidden')) {
        return 'Penerimaan pembayaran kripto sedang diblokir di akun Heleket. Hubungi admin.';
    }
    if (str_contains($low, 'error convert')) {
        return 'Heleket gagal menukar nominal ke koin tujuan. Coba beberapa saat lagi.';
    }
    return 'Heleket menolak permintaan ini: ' . mb_substr($msg, 0, 180);
}

/* ---------------------------------------------------------------------------
   IP keluar server (egress IP)

   Heleket membatasi akses API per IP: 403 "You are restricted to access the
   site." artinya IP pemanggil belum terdaftar di API allowlist merchant
   (dashboard Heleket -> Settings merchant). Kredensial bisa saja sudah benar,
   jadi admin perlu tahu IP mana yang harus didaftarkan.

   Urutan sumber:
     1. cache file heleket_ip.txt (24 jam) supaya halaman deposit tidak menambah
        satu panggilan keluar setiap dibuka;
     2. Worker kita sendiri (/api/__source-ip) — Worker melihat IP publik
        hosting lewat cf-connecting-ip, yaitu IP yang juga dilihat Heleket;
        hanya dipakai saat $fresh=true (di jalur error 403);
     3. SERVER_ADDR bila berupa IP publik (hosting tanpa NAT).
--------------------------------------------------------------------------- */

/** Benar bila $ip adalah IP publik (bukan privat/loopback/link-local). */
function hk_ip_public($ip) {
    $ip = trim((string)$ip);
    if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP)) return false;
    if (in_array($ip, ['127.0.0.1', '::1'], true)) return false;
    // IPv4 privat / link-local: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16.
    foreach (['10.', '192.168.', '169.254.'] as $awalan) {
        if (strpos($ip, $awalan) === 0) return false;
    }
    if (preg_match('/^172\.(1[6-9]|2[0-9]|3[01])\./', $ip)) return false;
    // IPv6 unique-local (fc00::/7) dan link-local (fe80::/10).
    $v6 = strtolower($ip);
    foreach (['fc', 'fd', 'fe8', 'fe9', 'fea', 'feb'] as $awalan) {
        if (strpos($v6, $awalan) === 0 && strpos($v6, ':') !== false) return false;
    }
    return true;
}

/** Origin Worker (diturunkan dari webhook_url) untuk diagnostik IP keluar. */
function hk_worker_origin($cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    $url = trim((string)$cfg['webhook_url']);
    if ($url === '' || stripos($url, 'http') !== 0) return '';
    $pos = strpos($url, '/api/');
    return $pos !== false ? rtrim(substr($url, 0, $pos), '/') : rtrim($url, '/');
}

/**
 * IP keluar server sejauh yang bisa diketahui. Gagal mengambil IP tidak boleh
 * menggagalkan permintaan, jadi semua langkah di sini fail-soft.
 *
 * $fresh=false (action=ping): pakai cache, tanpa panggilan keluar.
 * $fresh=true  (jalur error 403): tanya Worker dulu supaya IP yang dilaporkan
 *                adalah IP keluar SAAT INI - IP hosting bisa berganti, dan angka
 *                basi justru menyesatkan admin yang mau mendaftarkannya.
 */
function hk_server_ip($cfg = null, $fresh = false) {
    $cfg = $cfg ?: hk_cfg();
    $file = __DIR__ . '/heleket_ip.txt';
    $cached = is_file($file) ? trim((string)@file_get_contents($file)) : '';
    $umurCache = is_file($file) ? time() - (int)@filemtime($file) : PHP_INT_MAX;
    if (!$fresh && $umurCache < 86400 && hk_ip_public($cached)) return $cached;

    $ip = '';
    // Hanya jalur error yang rela menunggu satu panggilan pendek ke Worker.
    if ($fresh && function_exists('curl_init')) {
        $worker = hk_worker_origin($cfg);
        if ($worker !== '') {
            $ch = curl_init($worker . '/api/__source-ip');
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 8,
                CURLOPT_HTTPHEADER => ['Accept: application/json'], CURLOPT_FOLLOWLOCATION => false]);
            $raw = curl_exec($ch);
            $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            $r = json_decode((string)$raw, true);
            if ($code === 200 && is_array($r) && hk_ip_public((string)($r['ip'] ?? ''))) $ip = trim((string)$r['ip']);
        }
    }
    if ($ip === '') {
        $addr = trim((string)($_SERVER['SERVER_ADDR'] ?? ''));
        if (hk_ip_public($addr)) $ip = $addr;
    }
    // Worker tidak terjangkau: cache lama masih lebih berguna daripada kosong.
    if ($ip === '' && hk_ip_public($cached)) $ip = $cached;
    if ($ip !== '' && $cached !== $ip) @file_put_contents($file, $ip . PHP_EOL);
    return $ip;
}

/**
 * Pesan 401/403 yang bisa ditindaklanjuti admin. Pesan Heleket dipetakan satu
 * per satu (dokumen API): penyebabnya berbeda-beda, jadi arahannya juga harus
 * berbeda — 403 "restricted" soal IP allowlist, bukan soal kredensial.
 */
function hk_auth_message($code, $r) {
    $msg = is_array($r) ? trim((string)($r['message'] ?? '')) : '';
    $low = strtolower($msg);
    $teknis = 'HTTP ' . (int)$code . ($msg !== '' ? ': ' . mb_substr($msg, 0, 140) : '');

    if ((int)$code === 403 && (str_contains($low, 'restricted') || str_contains($low, 'allowlist') || str_contains($low, 'whitelist'))) {
        $ip = hk_server_ip(null, true);
        $lokasi = 'daftar IP yang diizinkan (API allowlist) pada Settings merchant di dashboard Heleket';
        return $ip !== ''
            ? 'Deposit kripto belum bisa diproses: IP server ' . $ip . ' belum diizinkan memanggil API Heleket (' . $teknis
                . '). Tambahkan IP itu ke ' . $lokasi . ', tunggu sebentar, lalu coba lagi. Merchant UUID dan API key sudah terbaca benar.'
            : 'Deposit kripto belum bisa diproses: Heleket hanya menerima panggilan dari IP yang sudah didaftarkan (' . $teknis
                . '). Tambahkan IP keluar (egress IP) hosting ini ke ' . $lokasi . '. IP keluar bisa ditanyakan ke penyedia hosting bila tidak muncul di panel.';
    }
    if ((int)$code === 403) {
        return 'Heleket menolak operasi ini (' . $teknis . '). Pastikan merchant sudah boleh menerima pembayaran dan IP server sudah didaftarkan di API allowlist dashboard Heleket.';
    }
    if (str_contains($low, 'invalid sign')) {
        return 'Signature ditolak Heleket (' . $teknis . '). Pastikan api_key di php-api/heleket_config.php adalah API key PAYMENT milik merchant ini (key payout tidak berlaku) dan tidak ada spasi/baris baru ikut tersalin.';
    }
    if (str_contains($low, 'invalid merchant uuid')) {
        return 'Merchant UUID tidak valid (' . $teknis . '). Isi merchant di php-api/heleket_config.php dengan UUID dari Settings merchant, bukan nama merchant.';
    }
    if (str_contains($low, 'merchant unknown')) {
        return 'Merchant tidak dikenali Heleket (' . $teknis . '). Periksa kembali UUID merchant di php-api/heleket_config.php.';
    }
    if (str_contains($low, 'api not active')) {
        return 'API merchant belum aktif (' . $teknis . '). Merchant masih dalam moderasi atau belum disetujui; deposit kripto bisa dipakai setelah disetujui Heleket.';
    }
    if (str_contains($low, 'empty sign key')) {
        return 'API key payment belum diterbitkan untuk merchant ini (' . $teknis . '). Ajukan request di Settings merchant (Leave a request), konfirmasi domain, lalu salin API key payment ke php-api/heleket_config.php.';
    }
    if (str_contains($low, 'unauthenticated')) {
        return 'Akun Heleket sedang tidak aktif (' . $teknis . '). Hubungi dukungan Heleket sebelum deposit kripto dipakai lagi.';
    }
    return 'Kredensial Heleket ditolak (' . $teknis . '). Periksa merchant UUID dan API key PAYMENT di php-api/heleket_config.php (key payout tidak berlaku untuk menerima pembayaran).';
}

/**
 * Satu pintu panggilan API Heleket. $payload di-encode SEKALI di sini supaya
 * body yang di-hash untuk `sign` identik dengan body yang dikirim.
 */
function hk_api($path, $payload = null, $cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    if (!hk_configured($cfg)) {
        throw new Exception('Deposit kripto belum aktif di server. ' . hk_diagnosa($cfg)['kesimpulan']);
    }
    if (!function_exists('curl_init')) throw new Exception('Ekstensi cURL server diperlukan.');
    $json = json_encode($payload === null ? new stdClass() : $payload);
    if (!is_string($json)) throw new Exception('Data invoice kripto gagal disusun. Coba lagi.');
    list($code, $r) = hk_http($cfg['base_url'] . $path, $json, [
        'Content-Type: application/json',
        'Accept: application/json',
        'merchant: ' . $cfg['merchant'],
        'sign: ' . hk_sign($json, $cfg),
    ], $cfg);

    if ($code === 401 || $code === 403) { error_log('heleket auth HTTP ' . $code . ' ' . $path); throw new HkRejected(hk_auth_message($code, $r)); }
    if ($code === 429) throw new Exception('Heleket sedang membatasi permintaan. Coba beberapa saat lagi.');
    if (!is_array($r)) {
        // Timeout / balasan bukan JSON = ambigu: JANGAN lepaskan reservasi atau
        // membuat invoice baru otomatis (invoice mungkin sudah terbentuk).
        throw new Exception('Heleket belum mengonfirmasi invoice (HTTP ' . $code . '). Gunakan tombol cek status; jangan membuat deposit baru.');
    }
    if ((int)($r['state'] ?? 1) !== 0) {
        $msg = hk_message($r);
        error_log('heleket ' . $path . ' HTTP ' . $code . ' state=' . (string)($r['state'] ?? '-') . ' ' . $msg);
        // 422/400/404 = penolakan tegas (invoice tidak terbentuk) → slot boleh dilepas.
        if (in_array($code, [400, 404, 422], true)) throw new HkRejected($msg);
        throw new Exception($msg);
    }
    if (!array_key_exists('result', $r)) {
        error_log('heleket ' . $path . ' membalas state=0 tanpa result');
        throw new Exception('Balasan Heleket tidak lengkap. Gunakan tombol cek status.');
    }
    if ($code >= 500) throw new Exception('Server Heleket sedang bermasalah (HTTP ' . $code . '). Coba cek status lagi.');
    return $r['result'];
}

/**
 * Operasi Heleket yang dipakai aplikasi:
 *   create_invoice → POST /v1/payment
 *   payment_info   → POST /v1/payment/info  (order_id / uuid)
 *   services       → POST /v1/payment/services (daftar koin+jaringan+batas)
 */
function hk_op($op, $payload = []) {
    if ($op === 'create_invoice') return hk_api('/v1/payment', $payload);
    if ($op === 'payment_info') return hk_api('/v1/payment/info', $payload);
    if ($op === 'services') return hk_api('/v1/payment/services', new stdClass());
    throw new Exception('Operasi Heleket tidak dikenal: ' . $op);
}

/** Konversi nominal Rupiah → nominal tagihan dalam mata uang `currency`. */
function hk_amount($nominal, $cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    $value = round(((int)$nominal) / $cfg['idr_rate'], (int)$cfg['decimals']);
    if ($value <= 0) {
        throw new Exception('Nominal terlalu kecil untuk ditagihkan dalam ' . $cfg['currency'] . '. Naikkan nominal deposit.');
    }
    return ['currency' => $cfg['currency'], 'value' => number_format($value, (int)$cfg['decimals'], '.', ''), 'rate' => (float)$cfg['idr_rate']];
}

/** Bandingkan nominal invoice Heleket dengan yang kita kirim (toleransi 0,5%). */
function hk_amount_ok($got, $expect) {
    $gotNum = (float)$got;
    $wantNum = (float)$expect['value'];
    if ($gotNum <= 0 || $wantNum <= 0) return false;
    return abs($gotNum - $wantNum) <= max(0.01, round($wantNum * 0.005, 2));
}

/** Petakan payment_status Heleket → status deposit aplikasi. */
function hk_map_status($hkStatus, $isFinal = false) {
    $s = strtolower(trim((string)$hkStatus));
    switch ($s) {
        case 'paid':
        case 'paid_over':
            return 'PAID';
        case 'refund_paid':
            return 'REFUND';
        case 'fail':
        case 'system_fail':
        case 'refund_fail':
            return 'FAILED';
        case 'cancel':
            return 'EXPIRED';
        case 'wrong_amount':
            // Kurang bayar: masih bisa menyusul selama invoice belum final.
            return $isFinal ? 'FAILED' : 'PENDING';
        case 'check':
            return 'UNPAID'; // belum ada transaksi di jaringan
        case 'process':
        case 'confirm_check':
        case 'wrong_amount_waiting':
        case 'refund_process':
        case 'locked': // dana ditahan pemeriksaan AML — belum boleh dikreditkan
            return 'PENDING';
        default:
            error_log('heleket: status tidak dikenal "' . $s . '" — diperlakukan sebagai menunggu pembayaran');
            return 'UNPAID';
    }
}

/** Status Heleket yang berarti "masih menunggu uang masuk". */
function hk_pending($hkStatus) {
    return in_array(hk_map_status($hkStatus), ['UNPAID', 'PENDING'], true);
}

/**
 * Topologi IP Heleket (jangan "dirapikan" jadi per-pengunjung):
 *  - SEMUA panggilan ke api.heleket.hk (create/info/services) keluar dari PHP
 *    ini, jadi IP yang dilihat Heleket adalah IP keluar server - satu IP yang
 *    sama untuk semua pengunjung. Itulah satu-satunya IP yang perlu masuk API
 *    allowlist merchant (lihat hk_server_ip).
 *  - Webhook masuk dari IP Heleket (31.133.220.8) lewat Worker, bukan dari
 *    browser pengunjung; IP itu yang diperiksa hk_webhook_ip_ok.
 *  - Browser pengunjung hanya memanggil API kita sendiri. Satu-satunya halaman
 *    Heleket yang boleh dibuka pengunjung adalah halaman bayar publik
 *    (pay_url) sebagai ALTERNATIF - alamat, QR, dan nominal persis sudah
 *    ditampilkan di kartu kita, dan halaman publik itu tidak memakai API key,
 *    signature, maupun allowlist, jadi IP pengunjung tidak pernah relevan.
 *  Karena itu body invoice di bawah TIDAK memuat IP pengunjung: tidak dipakai
 *  gateway, dan akan membuat allowlist mustahil dipelihara.
 */
function hk_invoice_body($merchantRef, $amount, $cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    $site = hk_site_url($cfg);
    $slug = $site . '/deposit/HELEKET?invoice=' . rawurlencode($merchantRef);
    // url_callback: lewat Worker bila dikonfigurasi (hosting sering menolak
    // request masuk dari luar), selain itu langsung ke file PHP.
    $callback = $cfg['webhook_url'] !== '' ? $cfg['webhook_url'] : $site . '/api/heleket_webhook.php';
    $body = [
        'amount' => (string)$amount['value'],
        'currency' => (string)$amount['currency'],
        'order_id' => (string)$merchantRef,
        'lifetime' => (int)$cfg['lifetime'],
        'subtract' => (int)$cfg['subtract'],
        'accuracy_payment_percent' => (float)$cfg['accuracy_payment_percent'],
        'is_payment_multiple' => (bool)$cfg['is_payment_multiple'],
        'url_return' => $slug,
        'url_success' => $slug . '&hk=done',
        'url_callback' => $callback,
    ];
    // to_currency + network membuat invoice langsung punya koin & alamat; bila
    // dikosongkan user memilih koin sendiri di halaman pembayaran Heleket.
    if ($cfg['to_currency'] !== '') $body['to_currency'] = $cfg['to_currency'];
    if ($cfg['network'] !== '') $body['network'] = $cfg['network'];
    if ($cfg['theme'] !== '') $body['theme'] = $cfg['theme'];
    return $body;
}

/**
 * Invoice Heleket → bentuk invoice_json yang dibaca di_view().
 * Kunci `heleket` menyimpan snapshot gateway (alamat, jaringan, nominal koin,
 * QR, txid) supaya halaman /deposit/HELEKET bisa menampilkan apa adanya.
 */
function hk_snapshot($invoice, $nominal, $bonus, $amount, $merchantRef, $cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    if (!is_array($invoice)) throw new Exception('Balasan Heleket tidak berisi invoice.');
    $uuid = (string)($invoice['uuid'] ?? '');
    $orderId = (string)($invoice['order_id'] ?? '');
    if ($uuid === '' || $orderId === '') throw new Exception('Invoice Heleket belum lengkap (uuid/order_id kosong). Gunakan tombol cek status.');
    if ($orderId !== (string)$merchantRef) {
        // order_id sudah pernah dipakai invoice lain: Heleket mengembalikan
        // invoice LAMA. Jangan sampai saldo user dikreditkan dari invoice asing.
        throw new Exception('Invoice Heleket yang dikembalikan bukan milik deposit ini. Hubungi admin dengan ID ' . $merchantRef . '.');
    }
    if (!hk_amount_ok($invoice['amount'] ?? 0, $amount)) {
        throw new Exception('Nominal invoice Heleket tidak sama dengan deposit tersimpan. Hubungi admin.');
    }
    $hkStatus = strtolower((string)($invoice['payment_status'] ?? ($invoice['status'] ?? '')));
    $isFinal = (bool)($invoice['is_final'] ?? false);
    $expired = (int)($invoice['expired_at'] ?? 0);
    if ($expired <= 0) $expired = time() + (int)$cfg['lifetime'];
    $payUrl = (string)($invoice['url'] ?? '');
    return [
        'reference' => $uuid,
        'payment_method' => 'HELEKET',
        'payment_name' => 'Heleket (Kripto)',
        'custom_id' => $orderId,
        'customer_name' => null,
        'customer_email' => null,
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
        'pay_url' => $payUrl !== '' ? $payUrl : null,
        'checkout_url' => $payUrl,
        'qr_string' => null,
        'status' => hk_map_status($hkStatus, $isFinal),
        'expired_time' => $expired,
        'order_items' => [],
        'heleket' => [
            'uuid' => $uuid,
            'order_id' => $orderId,
            'hk_status' => $hkStatus,
            'is_final' => $isFinal,
            // Tagihan dalam mata uang invoice (mis. USD) dan koin yang dibayar user.
            'currency' => strtoupper((string)($invoice['currency'] ?? $amount['currency'])),
            'amount_invoice' => (string)($invoice['amount'] ?? $amount['value']),
            'payer_currency' => strtoupper((string)($invoice['payer_currency'] ?? '')),
            'payer_amount' => isset($invoice['payer_amount']) ? (string)$invoice['payer_amount'] : '',
            'payer_rate' => isset($invoice['payer_amount_exchange_rate']) ? (string)$invoice['payer_amount_exchange_rate'] : '',
            'network' => (string)($invoice['network'] ?? ($cfg['network'] ?? '')),
            'address' => (string)($invoice['address'] ?? ''),
            'address_qr_code' => (string)($invoice['address_qr_code'] ?? ''),
            'pay_url' => $payUrl,
            'payment_amount' => isset($invoice['payment_amount']) ? (string)$invoice['payment_amount'] : '',
            'payment_amount_usd' => isset($invoice['payment_amount_usd']) ? (string)$invoice['payment_amount_usd'] : '',
            'merchant_amount' => isset($invoice['merchant_amount']) ? (string)$invoice['merchant_amount'] : '',
            'commission' => isset($invoice['commission']) ? (string)$invoice['commission'] : '',
            'txid' => (string)($invoice['txid'] ?? ''),
            'from' => (string)($invoice['from'] ?? ''),
            'expired_at' => (int)$expired,
            // Kurs server yang dipakai menagih (1 currency = rate Rupiah).
            'rate' => (float)$amount['rate'],
            'updated_time' => time(),
        ],
    ];
}

/** Identitas invoice & nominal harus cocok dengan baris tersimpan. */
function hk_validate($r, $snapshot) {
    $hk = is_array($snapshot['heleket'] ?? null) ? $snapshot['heleket'] : null;
    $uuid = (string)($hk['uuid'] ?? '');
    if (!$hk || $uuid === '' ||
        ($snapshot['custom_id'] ?? '') !== $r['merchant_ref'] ||
        (int)($snapshot['deposit_amount'] ?? 0) !== (int)$r['nominal'] ||
        !in_array($snapshot['status'] ?? '', ['UNPAID', 'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'REFUND'], true) ||
        (!empty($r['reference']) && $r['reference'] !== $uuid)) {
        throw new Exception('Data Heleket tidak cocok dengan invoice tersimpan. Hubungi admin.');
    }
}

/** Simpan snapshot + kredit saldo sekali saja (ledger deposits unik per merchant_ref). */
function hk_apply($conn, $ref, $snapshot) {
    $before = di_row($conn, $ref);
    if (!$before) throw new Exception('Invoice tidak ditemukan.');
    hk_validate($before, $snapshot);
    $conn->begin_transaction();
    try {
        // Urutan lock sama seperti deposit Tripay/PayPal: user dulu, lalu baris invoice.
        cp_q($conn, 'SELECT id FROM users WHERE id=? FOR UPDATE', 'i', (int)$before['user_id'])->close();
        $r = di_row($conn, $ref, null, true);
        hk_validate($r, $snapshot);
        $status = di_next_status($r['status'], $snapshot['status']);
        if (in_array($status, ['UNPAID', 'PENDING'], true) && di_due($snapshot)) $status = 'EXPIRED';
        if ($status === 'PAID') {
            $uid = (int)$r['user_id'];
            $credit = (int)$r['nominal'] + (int)$r['bonus'];
            $reference = (string)$snapshot['reference'];
            // Ledger unik (merchant_ref) → webhook ganda/cek status berulang tidak
            // pernah mengkreditkan saldo dua kali.
            $st = cp_q($conn, "INSERT IGNORE INTO deposits (merchant_ref,reference,user_id,amount,method,status,source,paid_at) VALUES (?,?,?,?,?,'paid','heleket',NOW())", 'ssids', $ref, $reference, $uid, $credit, 'HELEKET');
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

/**
 * Baca ulang invoice dari Heleket (POST /v1/payment/info) lalu simpan snapshot.
 * Dipakai tombol cek status, webhook, dan pembatalan — jadi isi webhook tidak
 * pernah dipercaya mentah-mentah.
 */
function hk_sync($conn, $r, $invoice = null) {
    $ref = (string)$r['merchant_ref'];
    if (!is_array($invoice)) $invoice = hk_op('payment_info', ['order_id' => $ref]);
    $snapshot = hk_snapshot($invoice, (int)$r['nominal'], (int)$r['bonus'], hk_amount((int)$r['nominal']), $ref);
    return hk_apply($conn, $ref, $snapshot);
}

/**
 * Baris invoice + snapshot Heleket untuk respon JSON.
 * Kunci `heleket` selalu dipasang dari invoice_json supaya klien tidak
 * bergantung pada versi di_view() mana pun yang terpasang di server.
 */
function hk_view($r) {
    $view = di_view($r);
    $data = json_decode((string)($r['invoice_json'] ?? ''), true);
    $snapshot = is_array($data) && is_array($data['heleket'] ?? null) ? $data['heleket'] : null;
    $view['heleket'] = $snapshot;
    $view['pay_url'] = $snapshot['pay_url'] ?? (is_array($data) ? ($data['pay_url'] ?? ($data['checkout_url'] ?? null)) : null);
    return $view;
}

/**
 * Lepaskan slot deposit kripto yang macet: status CREATING tanpa reference
 * berarti invoice tidak pernah tercatat di Heleket, jadi tidak mungkin ada yang
 * bisa membayarnya. Tanpa ini akun user terkunci dari deposit baru.
 */
function hk_release_stale($conn, $uid) {
    cp_q($conn, "UPDATE deposit_invoices SET status='FAILED',active_user_id=NULL
        WHERE method='HELEKET' AND status='CREATING' AND reference IS NULL AND user_id=?
          AND created_at < (NOW() - INTERVAL 900 SECOND)", 'i', (int)$uid)->close();
}

/**
 * Verifikasi signature webhook sesuai dokumen Heleket: `sign` dikeluarkan dari
 * data, lalu md5(base64_encode(json_encode(data, JSON_UNESCAPED_UNICODE)) . api_key).
 * Percobaan kedua tanpa escape slash disediakan karena dokumen menyebut
 * perbedaan encoding antar bahasa (PHP meng-escape "/", bahasa lain tidak).
 */
function hk_webhook_sign_ok($data, $cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    if ($cfg['api_key'] === '' || !is_array($data) || empty($data['sign'])) return false;
    $sign = (string)$data['sign'];
    unset($data['sign']);
    foreach ([JSON_UNESCAPED_UNICODE, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES] as $flags) {
        $json = json_encode($data, $flags);
        if (is_string($json) && hash_equals(md5(base64_encode($json) . $cfg['api_key']), $sign)) return true;
    }
    return false;
}

/**
 * Cek IP pengirim webhook (dokumen Heleket: 31.133.220.8). Worker meneruskan IP
 * asli lewat header X-Webhook-Source-IP; bila webhook ditembak langsung ke PHP,
 * REMOTE_ADDR yang dipakai. `webhook_ip` kosong = pemeriksaan IP dimatikan dan
 * hanya mengandalkan signature.
 */
function hk_webhook_ip_ok($cfg = null) {
    $cfg = $cfg ?: hk_cfg();
    $allow = trim((string)$cfg['webhook_ip']);
    if ($allow === '') return true;
    $ip = trim((string)($_SERVER['HTTP_X_WEBHOOK_SOURCE_IP'] ?? ''));
    if ($ip === '') $ip = trim((string)($_SERVER['REMOTE_ADDR'] ?? ''));
    foreach (explode(',', $allow) as $candidate) {
        if (trim($candidate) !== '' && hash_equals(trim($candidate), $ip)) return true;
    }
    return false;
}
