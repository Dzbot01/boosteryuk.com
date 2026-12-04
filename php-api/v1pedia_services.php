<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
require_once __DIR__ . '/v1pedia_lib.php';
try { echo json_encode(['ok' => true, 'services' => v1_catalogue()]); }
catch (Throwable $e) { http_response_code(503); echo json_encode(['ok' => false, 'message' => 'Katalog tambahan belum tersedia.']); }
