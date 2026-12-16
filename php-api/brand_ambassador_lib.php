<?php
/**
 * Fondasi role dan pencairan Brand Ambassador. BELUM TERHUBUNG ke endpoint.
 * Caller wajib memverifikasi token sesi dan membatasi akses root domain sebelum
 * memakai ID user yang diberikan ke fungsi di bawah. Seluruh tabel dan users
 * wajib InnoDB; cek migrasi sebelum deploy. Tidak menerima nominal dari browser
 * sebagai saldo dan tidak memulai transfer DANA otomatis.
 *
 * Kode ini belum siap produksi: status pesanan/ledger belum diintegrasikan dan
 * pengujian transaksi MySQL bersamaan belum dijalankan.
 */
require_once __DIR__ . '/brand_ambassador_money.php';
require_once __DIR__ . '/child_panel_lib.php'; // cp_q

/** Pastikan kolom role menyimpan semua nilai tanpa pemotongan atau perubahan ENUM. */
function ba_role_type_supported($type) {
    if (!is_string($type)) return false;
    if (preg_match('/^(?:var)?char\((\d+)\)$/iD', $type, $m)) return (int)$m[1] >= strlen('brand_ambassador');
    if (!preg_match('/^enum\((.*)\)$/iD', $type, $m)) return false;
    preg_match_all("/'((?:[^'\\\\]|\\\\.)*)'/", $m[1], $matches);
    $values = array_map('stripcslashes', $matches[1]);
    return count(array_intersect(['user', 'admin', 'brand_ambassador'], $values)) === 3;
}

/** Fail closed bila tabel transaksi belum ada/ bukan InnoDB atau role terlalu pendek. */
function ba_assert_schema_ready($conn) {
    $required = ['users','riwayat_pesanan','ba_mutex','ba_memberships','ba_orders','ba_commission_ledger','ba_withdrawals'];
    $st = cp_q($conn, "SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('users','riwayat_pesanan','ba_mutex','ba_memberships','ba_orders','ba_commission_ledger','ba_withdrawals')");
    try { $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC); }
    finally { $st->close(); }
    $seen = [];
    foreach ($rows as $r) {
        $name = strtolower((string)($r['TABLE_NAME'] ?? ''));
        if (in_array($name, $required, true) && strtolower((string)($r['ENGINE'] ?? '')) === 'innodb') $seen[$name] = true;
    }
    foreach ($required as $name) if (empty($seen[$name])) throw new RuntimeException('Skema transaksi ambassador belum siap.');
    $col = ba_row($conn, "SHOW COLUMNS FROM users LIKE 'role'");
    if (!$col || !ba_role_type_supported((string)($col['Type'] ?? ''))) throw new RuntimeException('Kolom role belum mendukung ambassador.');
}

/** @return array|null */
function ba_row($conn, $sql, $types = '', ...$args) {
    $st = cp_q($conn, $sql, $types, ...$args);
    try { return $st->get_result()->fetch_assoc() ?: null; }
    finally { $st->close(); }
}

/** Panggil hanya di dalam transaksi, sebelum mengunci data role/order/withdraw. */
function ba_lock_ledger($conn) {
    $lock = ba_row($conn, 'SELECT id FROM ba_mutex WHERE id=1 FOR UPDATE');
    if (!$lock) throw new RuntimeException('Kunci ledger belum tersedia.');
}

/** Jangan panggil dari transaksi lain; semua jalur memakai urutan lock yang sama. */
function ba_transaction($conn, callable $work) {
    if (!$conn->begin_transaction()) throw new RuntimeException('Transaksi tidak tersedia.');
    try {
        ba_lock_ledger($conn);
        $result = $work();
        if (!$conn->commit()) throw new RuntimeException('Gagal menyimpan transaksi.');
        return $result;
    } catch (Throwable $e) {
        try { $conn->rollback(); } catch (Throwable $ignored) { }
        throw $e;
    }
}

function ba_user_role($conn, $id) {
    $row = ba_row($conn, 'SELECT role FROM users WHERE id=? FOR UPDATE', 'i', $id);
    if (!$row) throw new DomainException('User tidak ditemukan.');
    return (string)$row['role'];
}

function ba_require_admin_role($conn, $adminId) {
    if (ba_user_role($conn, $adminId) !== 'admin') throw new DomainException('Hanya admin yang dapat melakukan tindakan ini.');
}

function ba_open_membership($conn, $uid) {
    $st = cp_q($conn, 'SELECT id FROM ba_memberships WHERE user_id=? AND ended_at IS NULL ORDER BY id FOR UPDATE', 'i', $uid);
    try { $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC); }
    finally { $st->close(); }
    if (count($rows) > 1) throw new RuntimeException('Periode ambassador tidak konsisten.');
    return $rows ? (int)$rows[0]['id'] : null;
}

/** Harus di dalam ba_transaction; dapat digabung dengan perubahan data user. */
function ba_change_role_locked($conn, $adminId, $userId, $newRole) {
    if (!is_int($adminId) || $adminId < 1 || !is_int($userId) || $userId < 1 ||
        !in_array($newRole, ['user', 'admin', 'brand_ambassador'], true)) {
        throw new InvalidArgumentException('Role atau user tidak valid.');
    }
    ba_require_admin_role($conn, $adminId);
    $oldRole = ba_user_role($conn, $userId);
    if ($adminId === $userId && $newRole !== 'admin') throw new DomainException('Tidak bisa mencabut role admin dari akun sendiri.');
    $open = ba_open_membership($conn, $userId);
    if (($oldRole === 'brand_ambassador') !== ($open !== null)) {
        throw new RuntimeException('Periode ambassador tidak sesuai dengan role.');
    }
    if ($oldRole === $newRole) return false;
    $st = cp_q($conn, 'UPDATE users SET role=? WHERE id=?', 'si', $newRole, $userId);
    $st->close();
    // ENUM/VARCHAR yang terlalu pendek dapat menyimpan nilai berbeda tanpa error.
    if (ba_user_role($conn, $userId) !== $newRole) throw new RuntimeException('Kolom role belum mendukung Brand Ambassador.');
    if ($oldRole === 'brand_ambassador') {
        $st = cp_q($conn, 'UPDATE ba_memberships SET ended_at=NOW(6) WHERE id=? AND ended_at IS NULL', 'i', $open);
        $n = $st->affected_rows; $st->close();
        if ($n !== 1) throw new RuntimeException('Gagal menutup periode ambassador.');
    }
    if ($newRole === 'brand_ambassador') {
        $st = cp_q($conn, 'INSERT INTO ba_memberships (user_id, joined_at) VALUES (?, NOW(6))', 'i', $userId);
        $st->close();
    }
    return true;
}

/** Ubah role saja, atomik dengan periode ambassador. Admin dan target harus ID sesi DB. */
function ba_change_role($conn, $adminId, $userId, $newRole) {
    return ba_transaction($conn, function () use ($conn, $adminId, $userId, $newRole) {
        return ba_change_role_locked($conn, $adminId, $userId, $newRole);
    });
}

/** Nomor DANA adalah nomor HP Indonesia; jangan menerima karakter lain. */
function ba_dana_number($number) {
    if (!is_string($number) || !preg_match('/^[+0-9 .-]{1,32}$/D', $number)) throw new InvalidArgumentException('Nomor DANA tidak valid.');
    $number = preg_replace('/[ .-]/', '', $number);
    if (preg_match('/^(?:\+62|62)/', $number)) $number = '0' . preg_replace('/^(?:\+62|62)/', '', $number);
    if (!preg_match('/^08[0-9]{8,12}$/D', $number)) throw new InvalidArgumentException('Masukkan nomor DANA yang valid.');
    return $number;
}

/** Harus dipanggil dalam transaksi setelah mutex dan role/membership dikunci. */
function ba_balance_locked($conn, $uid) {
    $e = ba_row($conn, 'SELECT COALESCE(SUM(amount),0) AS earned FROM ba_commission_ledger WHERE user_id=?', 'i', $uid);
    $w = ba_row($conn, "SELECT COALESCE(SUM(CASE WHEN status='sukses' THEN amount ELSE 0 END),0) AS paid, COALESCE(SUM(CASE WHEN status='proses' THEN amount ELSE 0 END),0) AS reserved, COALESCE(SUM(CASE WHEN status NOT IN ('proses','sukses') THEN 1 ELSE 0 END),0) AS invalid FROM ba_withdrawals WHERE user_id=?", 'i', $uid);
    if (!$e || !$w || (int)$w['invalid'] !== 0) throw new RuntimeException('Data saldo tidak konsisten.');
    $earned = ba_decimal_units((string)$e['earned']);
    $paid = ba_decimal_units((string)$w['paid']);
    $reserved = ba_decimal_units((string)$w['reserved']);
    return ['earned_units' => $earned, 'paid_units' => $paid, 'reserved_units' => $reserved,
        'available_rupiah' => ba_available_rupiah($earned, $paid, $reserved)];
}

/** Reservasi saldo atomik; kunci request stabil untuk retry permintaan yang sama. */
function ba_request_withdraw($conn, $uid, $number, $amount, $requestKey) {
    if (!is_int($uid) || $uid < 1) throw new InvalidArgumentException('User tidak valid.');
    if (!is_string($requestKey) || !preg_match('/^[a-f0-9]{32}$/D', $requestKey)) throw new InvalidArgumentException('Kunci permintaan tidak valid.');
    $number = ba_dana_number($number);
    $units = ba_withdraw_units($amount);
    return ba_transaction($conn, function () use ($conn, $uid, $number, $amount, $units, $requestKey) {
        if (ba_user_role($conn, $uid) !== 'brand_ambassador' || ba_open_membership($conn, $uid) === null) {
            throw new DomainException('Pencairan hanya untuk ambassador aktif.');
        }
        $previous = ba_row($conn, 'SELECT id, account_number, amount FROM ba_withdrawals WHERE user_id=? AND request_key=? FOR UPDATE', 'is', $uid, $requestKey);
        if ($previous) {
            if ((string)$previous['account_number'] !== $number || (string)$previous['amount'] !== $amount) throw new DomainException('Kunci permintaan sudah digunakan untuk data lain.');
            return (int)$previous['id'];
        }
        $pending = ba_row($conn, "SELECT id FROM ba_withdrawals WHERE user_id=? AND status='proses' LIMIT 1 FOR UPDATE", 'i', $uid);
        if ($pending) throw new DomainException('Masih ada withdraw yang sedang diproses.');
        $balance = ba_balance_locked($conn, $uid);
        if ($units > $balance['available_rupiah'] * 10000) throw new DomainException('Saldo yang tersedia tidak cukup.');
        $st = cp_q($conn, "INSERT INTO ba_withdrawals (user_id, account_number, request_key, amount, status, created_at) VALUES (?,?,?,?,'proses',NOW(6))", 'isss', $uid, $number, $requestKey, $amount);
        $st->close();
        $id = (int)$conn->insert_id;
        if ($id < 1) throw new RuntimeException('Permintaan withdraw gagal disimpan.');
        return $id;
    });
}

/** Tandai transfer manual selesai; status sukses tidak dapat dibalik ke proses. */
function ba_complete_withdraw($conn, $adminId, $withdrawId) {
    if (!is_int($adminId) || $adminId < 1 || !is_int($withdrawId) || $withdrawId < 1) throw new InvalidArgumentException('Data tidak valid.');
    return ba_transaction($conn, function () use ($conn, $adminId, $withdrawId) {
        ba_require_admin_role($conn, $adminId);
        $row = ba_row($conn, 'SELECT id, user_id, status FROM ba_withdrawals WHERE id=? FOR UPDATE', 'i', $withdrawId);
        if (!$row) throw new DomainException('Permintaan withdraw tidak ditemukan.');
        if ($row['status'] === 'sukses') return false;
        if ($row['status'] !== 'proses') throw new RuntimeException('Status withdraw tidak valid.');
        $uid = (int)$row['user_id'];
        if (ba_user_role($conn, $uid) !== 'brand_ambassador' || ba_open_membership($conn, $uid) === null) {
            throw new DomainException('Pencairan ditahan sampai role ambassador aktif kembali.');
        }
        $balance = ba_balance_locked($conn, $uid);
        if (ba_balance_units($balance['earned_units'], $balance['paid_units'], $balance['reserved_units']) < 0) {
            throw new DomainException('Saldo berubah dan tidak lagi mencukupi pencairan yang diproses.');
        }
        $st = cp_q($conn, "UPDATE ba_withdrawals SET status='sukses', completed_at=NOW(6), completed_by=? WHERE id=? AND status='proses'", 'ii', $adminId, $withdrawId);
        $changed = $st->affected_rows; $st->close();
        if ($changed !== 1) throw new RuntimeException('Status withdraw gagal diperbarui.');
        return true;
    });
}

/**
 * Tandai asal dan jenis transaksi berdasarkan konteks server tepercaya.
 * Harus dipanggil DALAM transaksi yang telah mengunci ba_mutex SEBELUM menulis
 * riwayat. Jangan mengirim isRoot/type dari browser. Riwayat tanpa penanda tidak
 * dianggap root. Tidak boleh berjalan setelah riwayat yang dimaksud dihapus.
 */
function ba_register_order_locked($conn, $historyId, $type, $isRoot) {
    if (!is_int($historyId) || $historyId < 1 || !is_bool($isRoot) ||
        !in_array($type, ['smm', 'otp', 'topup', 'ppob', 'agent_ai'], true)) {
        throw new InvalidArgumentException('Data asal pesanan tidak valid.');
    }
    $existing = ba_row($conn, 'SELECT id, order_type, is_root FROM ba_orders WHERE history_id=? FOR UPDATE', 'i', $historyId);
    if ($existing) {
        if ($existing['order_type'] !== $type || (int)$existing['is_root'] !== (int)$isRoot) {
            throw new RuntimeException('Asal pesanan tidak konsisten.');
        }
        return ba_sync_order_locked($conn, $historyId);
    }
    // Harga, nama, tanggal dan status berasal dari DB, bukan dari request.
    $history = ba_row($conn, 'SELECT id, status FROM riwayat_pesanan WHERE id=? FOR UPDATE', 'i', $historyId);
    if (!$history) throw new RuntimeException('Riwayat pesanan tidak ditemukan.');
    $st = cp_q($conn, "INSERT INTO ba_orders (history_id, order_type, is_root, ordered_at, service_name, price, status) SELECT id, ?, ?, created_at, service_name, price, 'pending' FROM riwayat_pesanan WHERE id=?", 'sii', $type, (int)$isRoot, $historyId);
    $changed = $st->affected_rows; $st->close();
    if ($changed !== 1) throw new RuntimeException('Asal pesanan gagal disimpan.');
    return ba_sync_order_locked($conn, $historyId);
}

/**
 * Sinkron dari status riwayat DI DALAM transaksi yang sama dengan perubahan
 * status dan setelah ba_lock_ledger(). Panggilan berulang tidak menambah ledger.
 * Perlu dihubungkan ke seluruh sumber status sebelum fitur boleh diaktifkan.
 */
function ba_sync_order_locked($conn, $historyId) {
    if (!is_int($historyId) || $historyId < 1) throw new InvalidArgumentException('Riwayat tidak valid.');
    $order = ba_row($conn, 'SELECT id, order_type, is_root, price, status, revision FROM ba_orders WHERE history_id=? FOR UPDATE', 'i', $historyId);
    if (!$order) return false; // Riwayat lama tanpa asal pasti tidak dikreditkan.
    $history = ba_row($conn, 'SELECT id, status FROM riwayat_pesanan WHERE id=? FOR UPDATE', 'i', $historyId);
    if (!$history) throw new RuntimeException('Riwayat pesanan tidak ditemukan.');
    $old = (string)$order['status']; $next = (string)$history['status'];
    $valid = ['pending', 'proses', 'selesai', 'batal'];
    if (!in_array($old, $valid, true) || !in_array($next, $valid, true)) throw new RuntimeException('Status pesanan tidak dikenal.');
    if ($old === $next) return false;
    $revisionText = (string)$order['revision'];
    if (!preg_match('/^(0|[1-9][0-9]{0,14})$/D', $revisionText)) throw new RuntimeException('Revisi ledger tidak valid.');
    $revision = (int)$revisionText + 1;
    $orderId = (int)$order['id'];
    if ($orderId < 1) throw new RuntimeException('ID ledger tidak valid.');
    if ((int)$order['is_root'] === 1 && $old !== 'selesai' && $next === 'selesai') {
        $amount = ba_units_decimal(ba_commission_units((string)$order['price']));
        $st = cp_q($conn, "INSERT INTO ba_commission_ledger (ba_order_id,membership_id,user_id,revision,amount,created_at) SELECT ?,m.id,m.user_id,?,?,NOW(6) FROM ba_memberships m JOIN users u ON u.id=m.user_id WHERE m.ended_at IS NULL AND u.role='brand_ambassador'", 'iis', $orderId, $revision, $amount);
        $st->close();
    } elseif ((int)$order['is_root'] === 1 && $old === 'selesai' && $next !== 'selesai') {
        // Balikkan hasil bersih per periode, termasuk ambassador yang sudah dicabut.
        $st = cp_q($conn, 'SELECT membership_id, user_id, SUM(amount) AS amount FROM ba_commission_ledger WHERE ba_order_id=? GROUP BY membership_id, user_id', 'i', $orderId);
        try { $totals = $st->get_result()->fetch_all(MYSQLI_ASSOC); }
        finally { $st->close(); }
        foreach ($totals as $row) {
            $units = ba_decimal_units((string)$row['amount']);
            if ($units < 0) throw new RuntimeException('Ledger komisi tidak konsisten.');
            if ($units === 0) continue;
            $st = cp_q($conn, 'INSERT INTO ba_commission_ledger (ba_order_id,membership_id,user_id,revision,amount,created_at) VALUES (?,?,?,?,?,NOW(6))', 'iiiis', $orderId, (int)$row['membership_id'], (int)$row['user_id'], $revision, ba_units_decimal(-$units));
            $st->close();
        }
    }
    $st = cp_q($conn, 'UPDATE ba_orders SET status=?, revision=? WHERE id=? AND revision=?', 'siii', $next, $revision, $orderId, (int)$order['revision']);
    $changed = $st->affected_rows; $st->close();
    if ($changed !== 1) throw new RuntimeException('Status ledger gagal disimpan.');
    return true;
}
