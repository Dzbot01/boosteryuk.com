<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
require_once __DIR__ . '/v1pedia_lib.php';
$in = json_decode(file_get_contents('php://input'), true);
$ids = array_values(array_filter(array_map('trim', explode(',', (string)($in['id'] ?? ''))), 'strlen'));
if (!$ids || count($ids) !== 1) { http_response_code(400); echo json_encode(['status'=>false, 'msg'=>'ID tidak valid.']); exit; }
$out = [];
foreach ($ids as $id) {
    if (preg_match('/^V1-PENDING-[a-f0-9]{16}$/', $id)) { $out[$id] = ['order_status'=>'pending','msg'=>'Menunggu pemeriksaan pengiriman oleh admin.']; continue; }
    if (!preg_match('/^V1-([1-9][0-9]{0,17})$/', $id, $m)) { http_response_code(400); echo json_encode(['status'=>false,'msg'=>'Format ID tidak valid.']); exit; }
    try {
        $row = v1_call('status', ['id' => (int)$m[1]]);
        if ((string)($row['id'] ?? '') !== $m[1] || !is_string($row['status'] ?? null) || trim($row['status']) === '') throw new RuntimeException('Status tidak valid.');
        $out[$id] = ['order_status'=>strtolower($row['status']), 'start_count'=>$row['start_count'] ?? null, 'remains'=>$row['remains'] ?? null, 'msg'=>'Status pesanan.'];
    } catch (Throwable $e) { $out[$id] = ['msg'=>'Status belum dapat dimuat.']; }
}
echo json_encode(['status'=>true, 'orders'=>(object)$out]);
