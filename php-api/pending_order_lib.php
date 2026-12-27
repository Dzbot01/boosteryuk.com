<?php
/**
 * pending_order_lib.php — fungsi BARU untuk pesanan khusus ber-ID slug PENDING.
 *
 * order.php membuat ID placeholder `PENDING-<unix>-<uid>-<rand>` (atau
 * `V1-PENDING-…`, `S2-PENDING-…`, `S3-PENDING-…`, `S4-PENDING-…`) saat pengiriman
 * ke provider tidak pasti. ID ini sengaja dilewati oleh osx_sync_order(), sehingga
 * statusnya perlu dapat ditentukan manual admin:
 *   - 'proses' → pesanan dilanjutkan/diproses, saldo tidak diubah;
 *   - 'batal'  → status menjadi batal DAN saldo user di-refund tepat sebesar
 *                `riwayat_pesanan.price` (nominal yang dipakai saat memesan).
 *
 * Fungsi ini TIDAK memodifikasi action `order_status` di admin_data.php maupun
 * alur sinkronisasi yang sudah ada. Refund dicatat di tabel khusus
 * `pending_order_refunds` (UNIQUE order_row_id) agar idempoten & tidak bisa
 * mencatat dua kali walau tombol diklik berulang / ada request bersamaan.
 */
if (!function_exists('pm_is_pending_slug')) {

    function pm_is_pending_slug($id) {
        return stripos((string)$id, 'PENDING-') !== false;
    }

    /** Terima 'proses'/'process' atau 'batal'/'cenceled'/'cancelled'/'cancel'. */
    function pm_normalize_status($raw) {
        $s = strtolower(trim((string)$raw));
        if ($s === 'proses' || $s === 'process') return 'proses';
        if (in_array($s, ['batal', 'cenceled', 'cancelled', 'canceled', 'cancel', 'refund'], true)) return 'batal';
        return null;
    }

    function pm_refund_schema($conn) {
        $conn->query("CREATE TABLE IF NOT EXISTS `pending_order_refunds` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `order_row_id` INT NOT NULL,
            `order_id` VARCHAR(191) NOT NULL,
            `user_id` INT NOT NULL,
            `amount` DECIMAL(16,2) NOT NULL,
            `admin_id` INT NULL,
            `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_pending_refund_row` (`order_row_id`),
            KEY `idx_pending_refund_user` (`user_id`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }

    /**
     * Ubah status satu pesanan berslug PENDING; refund otomatis bila menjadi 'batal'.
     * @return array{ok:bool, message:string, status?:string, changed?:bool, refunded?:float}
     */
    function pm_order_action($conn, $rowId, $rawStatus, $adminId = 0) {
        $rowId = (int)$rowId;
        $status = pm_normalize_status($rawStatus);
        if ($rowId <= 0) return ['ok' => false, 'message' => 'ID baris pesanan tidak valid.'];
        if ($status === null) return ['ok' => false, 'message' => 'Status hanya boleh Diproses atau Batal.'];

        pm_refund_schema($conn);
        $conn->begin_transaction();
        try {
            $st = $conn->prepare("SELECT id, order_id, user_id, price, status, service_name FROM riwayat_pesanan WHERE id = ? FOR UPDATE");
            $st->bind_param('i', $rowId);
            $st->execute();
            $row = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$row) { $conn->rollback(); return ['ok' => false, 'message' => 'Pesanan tidak ditemukan.']; }

            $orderId = (string)$row['order_id'];
            $service = (string)$row['service_name'];
            if (!pm_is_pending_slug($orderId)) {
                $conn->rollback();
                return ['ok' => false, 'message' => 'Fungsi ini hanya untuk pesanan dengan ID slug PENDING.'];
            }
            if (strpos($orderId, 'EVG') === 0 || strpos($service, 'Event Merchant:') === 0) {
                $conn->rollback();
                return ['ok' => false, 'message' => 'Transaksi Event(final) tidak dapat diubah.'];
            }

            $current = strtolower((string)$row['status']);
            if ($current === $status) {
                $conn->rollback();
                return ['ok' => true, 'changed' => false, 'status' => $status, 'refunded' => 0,
                    'message' => 'Status sudah ' . ($status === 'batal' ? 'Batal' : 'Diproses') . '; saldo tidak diubah.'];
            }
            if (!in_array($current, ['pending', 'proses'], true)) {
                $conn->rollback();
                return ['ok' => false, 'message' => 'Pesanan sudah berstatus final (' . $current . ').'];
            }

            $refunded = 0.0;
            $uid = (int)$row['user_id'];
            if ($status === 'batal') {
                // Nominal refund = harga yang dipakai saat memesan layanan ini (bukan harga saat ini).
                $amount = round((float)$row['price'], 2);
                if ($amount > 0 && $uid > 0) {
                    $ledger = $conn->prepare("INSERT IGNORE INTO pending_order_refunds (order_row_id, order_id, user_id, amount, admin_id) VALUES (?,?,?,?,?)");
                    $aid = (int)$adminId;
                    $ledger->bind_param('isidi', $rowId, $orderId, $uid, $amount, $aid);
                    $ledger->execute();
                    $first = $ledger->affected_rows === 1;
                    $ledger->close();
                    if (!$first) {
                        $conn->rollback();
                        return ['ok' => false, 'message' => 'Refund untuk pesanan ini sudah pernah dicatat.'];
                    }
                    $up = $conn->prepare("UPDATE users SET balance = balance + ? WHERE id = ?");
                    $up->bind_param('di', $amount, $uid);
                    $up->execute();
                    $ok = $up->affected_rows === 1;
                    $up->close();
                    if (!$ok) { $conn->rollback(); return ['ok' => false, 'message' => 'User pemesan tidak ditemukan; refund dibatalkan.']; }
                    $refunded = $amount;
                }
            }

            $up = $conn->prepare("UPDATE riwayat_pesanan SET status = ? WHERE id = ?");
            $up->bind_param('si', $status, $rowId);
            $up->execute();
            $up->close();
            $conn->commit();

            return [
                'ok' => true,
                'changed' => true,
                'status' => $status,
                'refunded' => $refunded,
                'message' => $status === 'batal'
                    ? 'Pesanan PENDING dibatalkan; saldo di-refund sebesar ' . number_format($refunded, 0, ',', '.') . '.'
                    : 'Pesanan PENDING diubah menjadi Diproses.',
            ];
        } catch (Throwable $e) {
            try { $conn->rollback(); } catch (Throwable $e2) { /* abaikan */ }
            return ['ok' => false, 'message' => 'Gagal mengubah status PENDING: ' . $e->getMessage()];
        }
    }
}
