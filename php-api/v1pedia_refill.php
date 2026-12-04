<?php
/** Refill butuh ID refill yang berbeda dari ID pesanan. Simpan pemetaan di server. */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
error_reporting(0);
require_once __DIR__ . '/configdb.php';
require_once __DIR__ . '/v1pedia_lib.php';
function v1_refill_error($status, $msg) { http_response_code($status); echo json_encode(['status'=>false, 'msg'=>$msg]); exit; }
$in = json_decode(file_get_contents('php://input'), true);
$action = (string)($in['action'] ?? ''); $order = trim((string)($in['id'] ?? '')); $token = trim((string)($in['token'] ?? ''));
if (!in_array($action, ['refill', 'refill_status'], true) || !preg_match('/^V1-([1-9][0-9]{0,17})$/', $order, $m)) v1_refill_error(400, 'ID pesanan tidak valid.');
if ($token === '') v1_refill_error(401, 'Masuk untuk mengelola refill pesanan.');
try {
    if (function_exists('getUserIdByToken')) $uid = (int)getUserIdByToken($token);
    else {
        $st = $conn->prepare('SELECT user_id FROM sessions WHERE token = ? LIMIT 1');
        $st->bind_param('s', $token); $st->execute(); $uid = (int)($st->get_result()->fetch_assoc()['user_id'] ?? 0); $st->close();
    }
    if (!$uid) v1_refill_error(401, 'Sesi tidak valid. Silakan masuk kembali.');
    $st = $conn->prepare('SELECT user_id FROM riwayat_pesanan WHERE order_id = ? LIMIT 1');
    $st->bind_param('s', $order); $st->execute(); $owned = $st->get_result()->fetch_assoc(); $st->close();
    if (!$owned) v1_refill_error(403, 'Pesanan tidak ditemukan di akun ini.');
    $owner = (int)$owned['user_id'];
    if ($owner !== $uid) {
        $st = $conn->prepare('SELECT role FROM users WHERE id = ? LIMIT 1');
        $st->bind_param('i', $uid); $st->execute(); $role = $st->get_result()->fetch_assoc()['role'] ?? ''; $st->close();
        if (strtolower((string)$role) !== 'admin') v1_refill_error(403, 'Pesanan tidak ditemukan di akun ini.');
    }
    $uid = $owner; // Pemetaan tetap melekat ke pemilik, meskipun diajukan admin.
    // Satu permintaan aktif per pesanan. Slot disimpan SEBELUM kirim ke provider.
    if (!$conn->query("CREATE TABLE IF NOT EXISTS v1pedia_refill_requests (order_id VARCHAR(64) PRIMARY KEY, user_id INT NOT NULL, refill_id VARCHAR(32) NULL, state VARCHAR(16) NOT NULL, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4")) throw new RuntimeException('Penyimpanan refill tidak tersedia.');
    if ($action === 'refill') {
        $st = $conn->prepare("INSERT IGNORE INTO v1pedia_refill_requests (order_id, user_id, state) VALUES (?, ?, 'sending')");
        $st->bind_param('si', $order, $uid); if (!$st->execute()) throw new RuntimeException('Penyimpanan refill gagal.'); $reserved = $st->affected_rows === 1; $st->close();
        if (!$reserved) {
            $st = $conn->prepare("UPDATE v1pedia_refill_requests SET state='sending', refill_id=NULL WHERE order_id=? AND user_id=? AND state='finished'");
            $st->bind_param('si', $order, $uid); if (!$st->execute()) throw new RuntimeException('Penyimpanan refill gagal.'); $reserved = $st->affected_rows === 1; $st->close();
        }
        if ($reserved) {
            try {
                $data = v1_call('refill', ['id'=>(int)$m[1]]);
                $refill = (string)($data['refill_id'] ?? '');
                if (!preg_match('/^[1-9][0-9]{0,17}$/', $refill) || (string)($data['order_id'] ?? '') !== $m[1]) throw new RuntimeException('Respons tidak dikenali.');
                $st = $conn->prepare("UPDATE v1pedia_refill_requests SET state='active', refill_id=? WHERE order_id=? AND user_id=? AND state='sending'");
                $st->bind_param('ssi', $refill, $order, $uid); if (!$st->execute() || $st->affected_rows !== 1) throw new RuntimeException('Penyimpanan refill gagal.'); $st->close();
                echo json_encode(['status'=>true,'msg'=>'Permintaan refill berhasil dibuat.','refill'=>$refill]); exit;
            } catch (Throwable $e) {
                // Tidak mengirim ulang ketika hasil atau penyimpanan respons tidak pasti.
                v1_refill_error(503, 'Hasil refill belum pasti. Hubungi admin dan jangan kirim ulang.');
            }
        }
    }
    $st = $conn->prepare('SELECT refill_id, state FROM v1pedia_refill_requests WHERE order_id=? AND user_id=? LIMIT 1');
    $st->bind_param('si', $order, $uid); $st->execute(); $row = $st->get_result()->fetch_assoc(); $st->close();
    if (!$row) v1_refill_error(404, 'Belum ada permintaan refill untuk pesanan ini.');
    if (empty($row['refill_id'])) v1_refill_error(409, 'Hasil refill belum pasti. Hubungi admin dan jangan kirim ulang.');
    if ($action === 'refill') { echo json_encode(['status'=>true,'msg'=>'Permintaan refill sudah ada. Periksa statusnya.','refill'=>$row['refill_id']]); exit; }
    $data = v1_call('status_refill', ['id'=>(int)$row['refill_id']]);
    if ((string)($data['refill_id'] ?? '') !== (string)$row['refill_id'] || (string)($data['order_id'] ?? '') !== $m[1] || !is_string($data['status'] ?? null) || trim($data['status']) === '') throw new RuntimeException('Status tidak valid.');
    $status = strtolower(trim($data['status']));
    if (in_array($status, ['completed','complete','rejected','failed','canceled','cancelled'], true)) {
        $st = $conn->prepare("UPDATE v1pedia_refill_requests SET state='finished' WHERE order_id=? AND user_id=? AND refill_id=? AND state='active'");
        $refill = (string)$row['refill_id']; $st->bind_param('sis', $order, $uid, $refill); $st->execute(); $st->close();
    }
    echo json_encode(['status'=>true,'msg'=>'Status refill ditemukan.','refill_id'=>$row['refill_id'],'refill_status'=>$status]);
} catch (Throwable $e) { v1_refill_error(503, 'Refill belum dapat diproses. Coba lagi atau hubungi admin.'); }
