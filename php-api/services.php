<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *'); 
header('Access-Control-Allow-Methods: POST');
header('Access-Control-Allow-Headers: Content-Type, Accept');

// 1. Load config
require_once __DIR__ . '/config.php'; // $API_ID, $API_KEY, $BASE_URL ada di sini

// 2. Baca input dari frontend
$input = json_decode(file_get_contents('php://input'), true);
// id ga dipake buat services, tapi kita terima biar sama kayak invokeProxy
$id = $input['id'] ?? '';

// 3. Siapin data buat dikirim
$postfields = http_build_query([
    'api_id'  => $API_ID,   // dari config.php
    'api_key' => $API_KEY,  // dari config.php
]);

$FAYUPEDIA_URL = $BASE_URL . 'services'; // dari config.php

// 4. CURL ke Fayupedia
$ch = curl_init();
curl_setopt($ch, CURLOPT_URL, $FAYUPEDIA_URL);
curl_setopt($ch, CURLOPT_POST, 1);
curl_setopt($ch, CURLOPT_POSTFIELDS, $postfields);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_TIMEOUT, 30);
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);

$response = curl_exec($ch);
$httpcode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$error = curl_error($ch);
curl_close($ch);

// 5. Handle error
if ($error) {
    http_response_code(500);
    echo json_encode([
        'status' => false,
        'msg' => 'Gagal terhubung ke Server: ' . $error
    ]);
    exit;
}

if ($httpcode !== 200) {
    http_response_code($httpcode);
    echo json_encode([
        'status' => false,
        'msg' => 'Error HTTP ' . $httpcode,
        'raw' => $response
    ]);
    exit;
}

// 6. Forward response Fayupedia mentah-mentah
echo $response;
exit;
