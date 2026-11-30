<?php
/**
 * services.php — katalog layanan SERVER 1 (provider Fayupedia) untuk frontend.
 *
 * JALUR
 *   Browser  --POST /api/services.php {"token":"...","server":1,"id":""}-->  file ini
 *   file ini --POST $BASE_URL/services (api_id, api_key)-->  provider        [kredensial hanya di server]
 *   balas    {ok:true, server:1, count:N, cached:false, stale:false, services:[...]}
 *
 * MENGAPA FILE INI ADA DI REPO
 *   Sebelumnya services.php hanya hidup di hosting, padahal Server 2/3/4 punya file
 *   katalognya sendiri di repo (naizop_services.php, medanpedia_services.php,
 *   smmgen_services.php). Sekali folder /api diganti atau diunggah ulang dari repo,
 *   katalog Server 1 hilang: halaman Buat Pesanan dan Overview tidak bisa memuat
 *   layanan Server 1 (frontend menolak jawaban HTML/404 dengan pesan
 *   "Server balas HTML bukan JSON"). File ini menutup lubang itu.
 *
 * BUTUH
 *   config.php di folder yang sama, berisi $API_ID, $API_KEY, $BASE_URL
 *   (kontrak yang sama dengan order.php dan order_price.php). Tidak butuh MySQL.
 *
 * CACHE
 *   services_list_cache.json (10 menit) di folder ini. JANGAN pakai
 *   services_cache.json — file itu milik order_price.php dan isinya peta id → tarif.
 *   Bila provider gagal/timeout tetapi cache lama masih ada, cache lama tetap dikirim
 *   (ditandai stale:true) supaya UI tidak kosong.
 *
 * UJI CEPAT (dari browser)
 *   /api/services.php?probe=1    → status konfigurasi + umur cache, tanpa daftar layanan
 *   /api/services.php?refresh=1  → paksa ambil ulang dari provider (lewati cache)
 *   /api/services.php?id=1234    → hanya layanan dengan id itu
 *
 * CATATAN
 *   Tarif dikirim apa adanya (per 1000) seperti sebelumnya; markup web/Plus/panel
 *   dihitung frontend (servicesApi.ts) dan — untuk order — dihitung ulang di server
 *   oleh order_price.php, jadi harga yang dibayar tidak bergantung pada file ini.
 */

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') { http_response_code(204); exit; }

// Peringatan PHP tidak boleh ikut tercetak: frontend menolak jawaban yang bukan JSON.
ini_set('display_errors', '0');
error_reporting(0);

if (!defined('BK_SVC_TTL'))   define('BK_SVC_TTL', 600);              // detik cache
if (!defined('BK_SVC_CACHE')) define('BK_SVC_CACHE', 'services_list_cache.json');

if (!function_exists('array_is_list')) {
    function array_is_list(array $a) { return $a === [] || array_keys($a) === range(0, count($a) - 1); }
}

/** Balas JSON lalu selesai (satu-satunya jalan keluar endpoint ini). */
function svc_out($payload, $http = 200) {
    http_response_code($http);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Ambil array layanan dari bentuk balasan apa pun (sama dengan extractList di servicesApi.ts). */
function svc_extract_list($data) {
    if (!is_array($data)) return null;
    if (array_is_list($data)) return $data;
    if (($data['status'] ?? null) === false) return null;
    if (($data['ok'] ?? null) === false) return null;
    foreach (['services', 'data', 'result', 'list'] as $k) {
        if (isset($data[$k]) && is_array($data[$k]) && array_is_list($data[$k])) return $data[$k];
    }
    // Sebagian panel membalas peta ber-kunci: {"1234":{"name":...}, ...}
    $vals = array_values(array_filter($data, fn($v) => is_array($v) && isset($v['name'])));
    return $vals ?: null;
}

function svc_cache_path() { return __DIR__ . '/' . BK_SVC_CACHE; }

/** Baca cache: ['services'=>[...], 'age'=>detik, 'fresh'=>bool] atau null. */
function svc_cache_read() {
    $f = svc_cache_path();
    if (!is_file($f)) return null;
    $data = json_decode((string)@file_get_contents($f), true);
    if (!is_array($data) || !isset($data['services']) || !is_array($data['services']) || !$data['services']) return null;
    $age = time() - (int)@filemtime($f);
    return ['services' => array_values($data['services']), 'age' => max(0, $age), 'fresh' => $age < BK_SVC_TTL];
}

function svc_cache_write(array $services) {
    @file_put_contents(
        svc_cache_path(),
        json_encode(['saved_at' => time(), 'services' => $services], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        LOCK_EX
    );
}

/** Panggil provider; balas [daftar|null, pesan_error|null]. */
function svc_fetch_provider($baseUrl, $apiId, $apiKey) {
    $url = rtrim((string)$baseUrl, '/') . '/services';
    if (!function_exists('curl_init')) return [null, 'ekstensi cURL PHP tidak aktif di hosting'];
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => http_build_query(['api_id' => (int)$apiId, 'api_key' => (string)$apiKey]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT        => 25,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $res  = curl_exec($ch);
    $err  = (string)curl_error($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($res === false || $res === '' || $res === null) {
        return [null, $err !== '' ? 'provider tidak menjawab (' . $err . ')' : 'provider tidak menjawab (HTTP ' . $code . ')'];
    }
    $decoded = json_decode((string)$res, true);
    if (!is_array($decoded)) {
        return [null, 'balasan provider bukan JSON (HTTP ' . $code . ')'];
    }
    $list = svc_extract_list($decoded);
    if (!$list) {
        // Provider mengirim {status:false}/kunci salah: jangan dibalas kosong tanpa sebab.
        $msg = (string)($decoded['message'] ?? $decoded['msg'] ?? $decoded['error'] ?? '');
        return [null, 'daftar layanan kosong dari provider' . ($msg !== '' ? ': ' . $msg : ' (HTTP ' . $code . ')')];
    }
    return [array_values(array_filter($list, 'is_array')), null];
}

/* ---------------------------------------------------------------------------------------------
   Permintaan dari browser
   --------------------------------------------------------------------------------------------- */
$rawBody = (string)file_get_contents('php://input');
$body    = json_decode($rawBody, true);
if (!is_array($body)) $body = $_POST;              // dukung juga form-encoded / GET biasa

$server = (int)($body['server'] ?? $_GET['server'] ?? 1);
if ($server !== 1) {
    svc_out([
        'ok'      => false,
        'server'  => $server,
        'message' => 'Endpoint ini hanya melayani katalog Server 1. Server 2 pakai naizop_services.php, Server 3 medanpedia_services.php, Server 4 smmgen_services.php.',
    ], 400);
}

// Frontend lama mengirim {"id":""} saat meminta katalog: id kosong = minta semua.
$idFilter = trim((string)($body['id'] ?? $_GET['id'] ?? ''));

/* ----- konfigurasi provider (config.php milik hosting, tidak di-commit) ----- */
$cfgFile = __DIR__ . '/config.php';
if (!is_file($cfgFile)) {
    svc_out([
        'ok'      => false,
        'message' => 'config.php tidak ada di folder /api, jadi katalog Server 1 tidak bisa diambil. Upload config.php yang berisi $API_ID, $API_KEY, dan $BASE_URL (satu folder dengan file ini).',
    ], 503);
}
// Output apa pun dari config.php (BOM/spasi sebelum <?php) akan merusak balasan JSON
// dan membuat frontend melaporkan "Server balas HTML bukan JSON" — dibuang di sini.
ob_start();
require $cfgFile;
ob_end_clean();

$apiId  = isset($API_ID)  ? (int)$API_ID    : (isset($api_id)  ? (int)$api_id  : 0);
$apiKey = isset($API_KEY) ? (string)$API_KEY : (isset($api_key) ? (string)$api_key : '');
$base   = isset($BASE_URL) ? (string)$BASE_URL : (isset($base_url) ? (string)$base_url : '');
if (isset($baseUrl) && $base === '') $base = (string)$baseUrl;

if ($apiId <= 0 || $apiKey === '' || $base === '') {
    svc_out([
        'ok'      => false,
        'message' => 'Konfigurasi Server 1 belum lengkap: config.php harus mengisi $API_ID, $API_KEY, dan $BASE_URL.',
    ], 503);
}

/* ----- probe: cek jalur tanpa mengirim daftar layanan ----- */
if (isset($_GET['probe'])) {
    $c = svc_cache_read();
    svc_out([
        'ok'     => true,
        'probe'  => true,
        'server' => 1,
        'config' => [
            'endpoint'  => rtrim($base, '/') . '/services',
            'api_id'    => $apiId,
            'api_key'   => $apiKey !== '' ? 'terisi (' . strlen($apiKey) . ' karakter)' : 'kosong',
        ],
        'cache'  => [
            'file'          => BK_SVC_CACHE,
            'exists'        => $c !== null,
            'age_seconds'   => $c['age'] ?? null,
            'fresh'         => (bool)($c['fresh'] ?? false),
            'services'      => $c ? count($c['services']) : 0,
            'writable'      => is_writable(__DIR__),
        ],
        'ttl_seconds' => BK_SVC_TTL,
    ]);
}

/** Kirim daftar layanan (dipakai jalur cache maupun jalur provider). */
function svc_finish(array $services, $cached, $stale, $idFilter, $note = '') {
    $out = $services;
    if ($idFilter !== '') {
        $out = array_values(array_filter($services, function ($s) use ($idFilter) {
            if (!is_array($s)) return false;
            $id = (string)($s['service'] ?? $s['id'] ?? $s['service_id'] ?? '');
            return $id === $idFilter;
        }));
    }
    svc_out([
        'ok'      => true,
        'server'  => 1,
        'count'   => count($out),
        'cached'  => (bool)$cached,
        'stale'   => (bool)$stale,
        // 'note' = sebab provider tidak dipakai (hanya terisi saat fallback cache basi),
        // untuk diagnosa; frontend tidak memerlukannya.
        'note'    => $note !== '' ? (string)$note : null,
        'services' => $out,
    ]);
}

$cache = svc_cache_read();

// 1) Cache segar dipakai langsung (provider tidak ditembak tiap permintaan).
if ($cache && $cache['fresh'] && !isset($_GET['refresh'])) {
    svc_finish($cache['services'], true, false, $idFilter);
}

// 2) Ambil dari provider.
list($list, $err) = svc_fetch_provider($base, $apiId, $apiKey);
if ($list) {
    svc_cache_write($list);
    svc_finish($list, false, false, $idFilter);
}

// 3) Provider gagal: cache basi tetap lebih berguna daripada UI kosong.
if ($cache) {
    svc_finish($cache['services'], true, true, $idFilter, $err ?: 'provider tidak menjawab');
}

// 4) Tidak ada apa pun yang bisa dikirim.
svc_out([
    'ok'      => false,
    'server'  => 1,
    'message' => 'Layanan Server 1 sedang tidak bisa dimuat: ' . $err . '. Silakan coba lagi beberapa saat.',
], 503);
