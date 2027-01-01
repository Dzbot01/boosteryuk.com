<?php
/**
 * otp_smscode_lib.php — klien API SMSCODE v2 (USD) untuk "Server 2" pada Order Nomor OTP.
 *
 * Base URL: https://api.smscode.gg/v2
 * Auth    : Authorization: Bearer <SMSCODE_API_TOKEN> (hanya di server; JANGAN ke browser)
 * Response: {"success":true,"data":...} / {"success":false,"error":{"code","message"}}
 * Nilai uang berbentuk {amount, currency, canonical_amount, canonical_currency};
 * canonical_amount = nilai IDR asli di ledger penyedia (dipakai untuk harga jual & rekonsiliasi).
 *
 * Token dibaca dari otp_config.php ['server2_api_token'] atau environment
 * SMSCODE_API_TOKEN / OTP_SERVER2_TOKEN. Jangan commit token asli ke Git.
 * Fungsi saldo (smscode_balance) HANYA dipanggil admin_data.php setelah cp_require_admin(),
 * tidak pernah dari endpoint publik otp.php.
 */

class SmscodeErr extends RuntimeException {
    public string $code;
    public function __construct(string $code, string $message = '') {
        parent::__construct($message !== '' ? $message : $code);
        $this->code = strtoupper($code);
    }
}

function smscode_cfg(): array {
    static $c = null;
    if ($c !== null) return $c;
    $f = __DIR__ . '/otp_config.php';
    $cfg = is_file($f) ? (include $f) : [];
    if (!is_array($cfg)) $cfg = [];
    $token = trim((string)($cfg['server2_api_token'] ?? ''));
    foreach (['SMSCODE_API_TOKEN', 'OTP_SERVER2_TOKEN'] as $env) {
        $v = getenv($env);
        if (is_string($v) && trim($v) !== '') $token = trim($v);
    }
    $base = trim((string)($cfg['server2_base_url'] ?? 'https://api.smscode.gg/v2'));
    $envBase = getenv('SMSCODE_BASE_URL'); // untuk pengujian lokal
    if (is_string($envBase) && trim($envBase) !== '') $base = trim($envBase);
    $timeout = (int)($cfg['server2_timeout'] ?? 15);
    if (defined('OTP_BACKGROUND_REQUEST') && OTP_BACKGROUND_REQUEST) $timeout = min(4, $timeout);
    $c = ['token' => $token, 'base' => rtrim($base, '/'), 'timeout' => max(1, $timeout)];
    return $c;
}

/** Panggil endpoint v2. $path sudah termasuk query string. Mengembalikan JSON lengkap. */
function smscode_call(string $method, string $path, ?array $body = null, string $idem = ''): array {
    $cfg = smscode_cfg();
    if ($cfg['token'] === '') throw new SmscodeErr('NO_KEY', 'Token Server 2 belum diisi di server.');
    $ch = curl_init($cfg['base'] . $path);
    $headers = ['Authorization: Bearer ' . $cfg['token'], 'Accept: application/json'];
    if ($body !== null) $headers[] = 'Content-Type: application/json';
    if ($idem !== '') $headers[] = 'Idempotency-Key: ' . preg_replace('/[^A-Za-z0-9_-]/', '', $idem);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => strtoupper($method),
        CURLOPT_CONNECTTIMEOUT => min(8, $cfg['timeout']),
        CURLOPT_TIMEOUT => $cfg['timeout'],
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_USERAGENT => 'Boosteryuk-OTP/2.0',
    ]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $raw = curl_exec($ch);
    $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($raw === false || $http <= 0) throw new SmscodeErr('NETWORK', 'Server 2 tidak merespons.');
    $j = json_decode((string)$raw, true);
    if (!is_array($j)) throw new SmscodeErr('BAD_JSON', 'Balasan Server 2 tidak dikenal.');
    if ($http >= 400 || empty($j['success'])) {
        $code = strtoupper((string)($j['error']['code'] ?? ('HTTP_' . $http)));
        $msg = (string)($j['error']['message'] ?? '');
        throw new SmscodeErr($code, $msg);
    }
    return $j;
}

/** Cache file lokal untuk katalog (menghindari rate limit tanpa menghardcode ID). */
function smscode_cache(string $key, int $ttl, callable $fn) {
    $f = __DIR__ . '/otp_cache_s2_' . preg_replace('/[^a-z0-9_]/i', '_', $key) . '.json';
    if (is_file($f) && time() - filemtime($f) < $ttl) {
        $v = json_decode((string)@file_get_contents($f), true);
        if (is_array($v)) return $v;
    }
    $v = $fn();
    @file_put_contents($f, json_encode($v, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $v;
}

/** Daftar negara dari /catalog/countries — ID diambil dari API, tidak di-hardcode. */
function smscode_countries(): array {
    return smscode_cache('countries', 3600, function () {
        $j = smscode_call('GET', '/catalog/countries');
        $out = [];
        foreach ((array)($j['data'] ?? []) as $c) {
            if (!is_array($c) || (array_key_exists('active', $c) && !$c['active'])) continue;
            if (!isset($c['id'], $c['name'])) continue;
            $out[] = ['id' => (string)$c['id'], 'name' => (string)$c['name']];
        }
        usort($out, fn($a, $b) => strcasecmp($a['name'], $b['name']));
        return $out;
    });
}

/** Daftar platform/layanan dari /catalog/services — ID diambil dari API, tidak di-hardcode. */
function smscode_services(): array {
    return smscode_cache('services', 3600, function () {
        $j = smscode_call('GET', '/catalog/services');
        $out = [];
        foreach ((array)($j['data'] ?? []) as $s) {
            if (!is_array($s) || (array_key_exists('active', $s) && !$s['active'])) continue;
            if (empty($s['code'])) continue;
            $out[] = ['id' => (int)($s['id'] ?? 0), 'code' => (string)$s['code'], 'name' => (string)($s['name'] ?? $s['code'])];
        }
        usort($out, fn($a, $b) => strcasecmp($a['name'], $b['name']));
        return $out;
    });
}

/** Produk aktif & tersedia untuk country_id + platform_id (keduanya dari katalog). */
function smscode_products(int $countryId, int $platformId): array {
    return smscode_cache('products_' . $countryId . '_' . $platformId, 20, function () use ($countryId, $platformId) {
        $q = http_build_query(['country_id' => $countryId, 'platform_id' => $platformId, 'sort' => 'price_asc', 'limit' => 1000, 'page' => 1]);
        $j = smscode_call('GET', '/catalog/products?' . $q);
        return array_values(array_filter((array)($j['data'] ?? []), 'is_array'));
    });
}

/** Saldo akun Server 2 — HANYA untuk admin (dipanggil dari admin_data.php). */
function smscode_balance(): array {
    $j = smscode_call('GET', '/balance');
    $b = $j['data']['balance'] ?? null;
    if (!is_array($b) || !isset($b['amount']) || !is_numeric($b['amount'])) {
        throw new SmscodeErr('BAD_JSON', 'Saldo Server 2 tidak dapat diverifikasi.');
    }
    $usd = (float)$b['amount'];
    if (!is_finite($usd) || $usd < 0) throw new SmscodeErr('BAD_JSON', 'Saldo Server 2 tidak dapat diverifikasi.');
    $idr = isset($b['canonical_amount']) && is_numeric($b['canonical_amount']) && ($b['canonical_currency'] ?? 'IDR') === 'IDR'
        ? (float)$b['canonical_amount'] : null;
    $fx = $j['meta']['fx'] ?? null;
    if ($idr === null && is_array($fx) && isset($fx['rate']) && (float)$fx['rate'] > 0) $idr = $usd * (float)$fx['rate'];
    return ['balance' => $usd, 'currency' => (string)($b['currency'] ?? 'USD'), 'idr' => $idr, 'fx' => is_array($fx) ? $fx : null];
}

/** Pesan ramah pengguna tanpa menyebut nama provider/token (detail asli di log server). */
function smscode_friendly(string $code): string {
    $map = [
        'NO_KEY' => 'Layanan OTP Server 2 belum diaktifkan admin.',
        'NO_NUMBERS' => 'Stok nomor Server 2 sedang habis. Coba harga atau negara lain.',
        'NO_OFFER_AVAILABLE' => 'Stok nomor Server 2 sedang habis. Coba harga atau negara lain.',
        'PROVIDER_ERROR' => 'Stok nomor Server 2 sedang habis. Coba harga atau negara lain.',
        'INSUFFICIENT_BALANCE' => 'Layanan OTP sedang gangguan. Coba lagi nanti.',
        'UNAUTHORIZED' => 'Layanan OTP Server 2 belum diaktifkan admin.',
        'FORBIDDEN' => 'Layanan OTP Server 2 belum diaktifkan admin.',
        'CANCEL_TOO_EARLY' => 'Nomor baru bisa dibatalkan 2 menit setelah dibeli. Coba lagi sebentar.',
        'FX_RATE_UNAVAILABLE' => 'Layanan OTP sedang gangguan. Coba lagi nanti.',
        'RATE_LIMIT_EXCEEDED' => 'Layanan OTP sedang sibuk. Coba lagi sebentar.',
        'NETWORK' => 'Server OTP tidak merespons. Coba lagi sebentar.',
    ];
    return $map[strtoupper($code)] ?? 'Layanan OTP sedang sibuk. Coba lagi sebentar.';
}
