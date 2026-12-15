<?php
/**
 * Handler internal Brand Ambassador. BELUM DIAKTIFKAN.
 * Caller HARUS memverifikasi token sesi dan membatasi akses domain sebelum
 * memberikan $uid, serta hanya mengekspos endpoint setelah integrasi ledger,
 * migrasi, dan pengujian MySQL lengkap. Tidak menerima identitas dari body.
 */
require_once __DIR__ . '/brand_ambassador_lib.php';

function ba_rows($conn, $sql, $types = '', ...$args) {
    $st = cp_q($conn, $sql, $types, ...$args);
    try { return $st->get_result()->fetch_all(MYSQLI_ASSOC); }
    finally { $st->close(); }
}

function ba_page_offset($value) {
    if (is_int($value)) $value = (string)$value;
    if (!is_string($value) || !preg_match('/^[1-9][0-9]{0,4}$/D', $value)) throw new InvalidArgumentException('Halaman tidak valid.');
    return ((int)$value - 1) * 25;
}

/** @return array daftar pribadi: hanya empat kolom dan tidak ada identitas user. */
function ba_my_dashboard($conn, $uid, $page) {
    $offset = ba_page_offset($page);
    return ba_transaction($conn, function () use ($conn, $uid, $offset) {
        if (ba_user_role($conn, $uid) !== 'brand_ambassador' || ba_open_membership($conn, $uid) === null) {
            throw new DomainException('Halaman ini hanya untuk ambassador aktif.');
        }
        $balance = ba_balance_locked($conn, $uid);
        $rows = ba_rows($conn, "SELECT o.ordered_at, o.service_name, o.price, SUM(l.amount) AS commission
            FROM ba_commission_ledger l JOIN ba_orders o ON o.id=l.ba_order_id
            WHERE l.user_id=? GROUP BY o.id,o.ordered_at,o.service_name,o.price
            HAVING SUM(l.amount)>0 ORDER BY o.ordered_at DESC,o.id DESC LIMIT 26 OFFSET $offset", 'i', $uid);
        $hasMore = count($rows) > 25;
        if ($hasMore) array_pop($rows);
        $transactions = [];
        foreach ($rows as $r) {
            // Daftar yang dikirim hanya tanggal, layanan, harga, komisi.
            $price = (string)$r['price'];
            ba_commission_units($price);
            $transactions[] = ['date'=>(string)$r['ordered_at'], 'service_name'=>(string)$r['service_name'],
                'price'=>$price, 'commission'=>ba_units_decimal(ba_decimal_units((string)$r['commission']))];
        }
        return ['ok'=>true, 'income'=>ba_units_decimal($balance['earned_units']),
            'available'=>(string)$balance['available_rupiah'], 'reserved'=>ba_units_decimal($balance['reserved_units']),
            'paid'=>ba_units_decimal($balance['paid_units']), 'transactions'=>$transactions, 'has_more'=>$hasMore];
    });
}

/** Data admin hanya boleh diminta oleh token admin utama yang diverifikasi DB. */
function ba_admin_dashboard($conn, $uid, $memberPage, $withdrawPage) {
    $mo = ba_page_offset($memberPage); $wo = ba_page_offset($withdrawPage);
    return ba_transaction($conn, function () use ($conn, $uid, $mo, $wo) {
        ba_require_admin_role($conn, $uid);
        $members = ba_rows($conn, "SELECT u.id, u.name, u.email, m.joined_at,
                COALESCE((SELECT SUM(l.amount) FROM ba_commission_ledger l WHERE l.user_id=u.id),0) AS income
            FROM users u JOIN ba_memberships m ON m.user_id=u.id AND m.ended_at IS NULL
            WHERE u.role='brand_ambassador' ORDER BY m.joined_at DESC,m.id DESC LIMIT 26 OFFSET $mo");
        $moreMembers = count($members) > 25;
        if ($moreMembers) array_pop($members);
        foreach ($members as &$m) {
            $m = ['id'=>(int)$m['id'], 'name'=>(string)$m['name'], 'email'=>(string)$m['email'],
                'joined_at'=>(string)$m['joined_at'], 'income'=>ba_units_decimal(ba_decimal_units((string)$m['income']))];
        }
        unset($m);
        $withdrawals = ba_rows($conn, "SELECT w.id,w.user_id,u.name,u.email,w.account_number,w.amount,w.status,w.created_at,w.completed_at,u.role,
                (SELECT COUNT(*) FROM ba_memberships m WHERE m.user_id=w.user_id AND m.ended_at IS NULL) AS active_periods,
                COALESCE((SELECT SUM(l.amount) FROM ba_commission_ledger l WHERE l.user_id=w.user_id),0) AS earned,
                COALESCE((SELECT SUM(w2.amount) FROM ba_withdrawals w2 WHERE w2.user_id=w.user_id AND w2.status IN ('proses','sukses')),0) AS committed,
                (SELECT COUNT(*) FROM ba_withdrawals w3 WHERE w3.user_id=w.user_id AND w3.status NOT IN ('proses','sukses')) AS invalid_count
            FROM ba_withdrawals w JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 26 OFFSET $wo");
        $moreWithdrawals = count($withdrawals) > 25;
        if ($moreWithdrawals) array_pop($withdrawals);
        foreach ($withdrawals as &$w) {
            if (!in_array($w['status'], ['proses','sukses'], true)) throw new RuntimeException('Status withdraw tidak valid.');
            $earned = ba_decimal_units((string)$w['earned']);
            $committed = ba_decimal_units((string)$w['committed']);
            $canComplete = $w['status'] === 'proses' && $w['role'] === 'brand_ambassador' && (int)$w['active_periods'] === 1 &&
                (int)$w['invalid_count'] === 0 && ba_balance_units($earned, $committed, 0) >= 0;
            $w = ['id'=>(int)$w['id'], 'user_id'=>(int)$w['user_id'], 'name'=>(string)$w['name'],
                'email'=>(string)$w['email'], 'account_number'=>(string)$w['account_number'], 'amount'=>(string)$w['amount'],
                'status'=>(string)$w['status'], 'can_complete'=>$canComplete, 'created_at'=>(string)$w['created_at'],
                'completed_at'=>$w['completed_at'] === null ? null : (string)$w['completed_at']];
        }
        unset($w);
        return ['ok'=>true, 'members'=>$members, 'members_has_more'=>$moreMembers,
            'withdrawals'=>$withdrawals, 'withdrawals_has_more'=>$moreWithdrawals];
    });
}

/** ID berasal dari sesi server, tidak pernah dari JSON klien. */
function ba_dispatch($conn, $uid, $action, $data) {
    if (!is_int($uid) || $uid < 1 || !is_string($action) || !is_array($data)) throw new InvalidArgumentException('Permintaan tidak valid.');
    if ($action === 'dashboard') return ba_my_dashboard($conn, $uid, $data['page'] ?? 1);
    if ($action === 'withdraw') {
        $id = ba_request_withdraw($conn, $uid, $data['account_number'] ?? null, $data['amount'] ?? null, $data['request_key'] ?? null);
        return ['ok'=>true, 'id'=>$id, 'message'=>'Permintaan withdraw tersimpan dan sedang diproses.'];
    }
    if ($action === 'admin_dashboard') return ba_admin_dashboard($conn, $uid, $data['member_page'] ?? 1, $data['withdraw_page'] ?? 1);
    if ($action === 'admin_complete') {
        $id = $data['id'] ?? null;
        if (!is_int($id) || $id < 1) throw new InvalidArgumentException('ID withdraw tidak valid.');
        $changed = ba_complete_withdraw($conn, $uid, $id);
        return ['ok'=>true, 'changed'=>$changed, 'message'=>$changed ? 'Withdraw ditandai sukses.' : 'Withdraw sudah ditandai sukses.'];
    }
    throw new InvalidArgumentException('Tindakan tidak dikenal.');
}
