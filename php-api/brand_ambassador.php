<?php
/**
 * API Brand Ambassador — BELUM AKTIF.
 * Jangan mengaktifkan sebelum seluruh jalur asal/status transaksi diintegrasikan,
 * schema dimigrasi, serta pengujian MySQL dan deployment selesai.
 */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function ba_api_out($result, $status = 200) {
    http_response_code($status);
    echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') ba_api_out(['ok'=>false,'message'=>'Gunakan POST.'],405);

// Fail closed: tidak mengandalkan env, cookie, atau input klien untuk aktivasi.
const BA_RELEASE_READY = false;
if (!BA_RELEASE_READY) ba_api_out(['ok'=>false,'message'=>'Layanan Brand Ambassador belum tersedia.'],503);

error_reporting(0);
require __DIR__ . '/configdb.php';
require_once __DIR__ . '/brand_ambassador_actions.php';
if (isset($conn) && $conn instanceof mysqli) $conn->set_charset('utf8mb4');
try {
    if (cp_request_host() !== null || !empty($_SERVER['HTTP_X_CHILD_PANEL'])) {
        ba_api_out(['ok'=>false,'message'=>'Halaman ini hanya untuk domain utama.'],403);
    }
    $raw = file_get_contents('php://input', false, null, 0, 16385);
    if ($raw === false || strlen($raw) > 16384) ba_api_out(['ok'=>false,'message'=>'Permintaan terlalu besar.'],413);
    $data = json_decode($raw, true);
    if (!is_array($data) || !isset($data['token']) || !is_string($data['token'])) {
        ba_api_out(['ok'=>false,'message'=>'Sesi tidak valid. Silakan masuk kembali.'],401);
    }
    $uid = cp_user_id($conn, $data['token']);
    if (!$uid) ba_api_out(['ok'=>false,'message'=>'Sesi tidak valid. Silakan masuk kembali.'],401);
    ba_assert_schema_ready($conn);
    ba_api_out(ba_dispatch($conn, (int)$uid, $data['action'] ?? '', $data));
} catch (InvalidArgumentException $e) {
    ba_api_out(['ok'=>false,'message'=>$e->getMessage()],400);
} catch (DomainException $e) {
    ba_api_out(['ok'=>false,'message'=>$e->getMessage()],403);
} catch (Throwable $e) {
    error_log('brand_ambassador: permintaan gagal diproses');
    ba_api_out(['ok'=>false,'message'=>'Layanan belum dapat memproses permintaan. Silakan coba lagi.'],503);
}
