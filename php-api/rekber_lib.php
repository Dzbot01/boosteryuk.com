<?php
/**
 * rekber_lib.php — basis data & logika Jasa Rekber (Rekening Bersama).
 *
 * Tabel dibuat otomatis saat endpoint pertama kali dipanggil:
 *   rekber_rooms     : satu baris per sesi room transaksi
 *   rekber_members   : peserta room (pembuat, penjual/pembeli yang diundang, admin Rekber)
 *   rekber_messages  : percakapan room + pesan sistem (undangan, ready, pembayaran)
 *
 * Catatan keamanan:
 *   - Semua aksi diautentikasi lewat token sesi (cp_user_id).
 *   - Link payment dibuat HANYA oleh admin yang sudah bergabung, dengan
 *     merchant_ref ketat RK-<uid>-<24 hex> dan diverifikasi live ke gateway.
 *   - Email Ready memakai fungsi Resend bersama cp_send_email() di child_panel_lib.php.
 */

const RK_METERAI_FEE   = 15000;
const RK_READY_EMAIL   = 'boosteryukid@gmail.com';
const RK_INVITE_HOURS  = 24;
const RK_ROOM_TTL_DAYS = 30;

function rk_ensure_column($conn, $table, $col, $ddl) {
    // MariaDB menolak placeholder '?' pada "SHOW COLUMNS ... LIKE ?" saat native prepare,
    // jadi cek kolom lewat INFORMATION_SCHEMA (parameterized & kompatibel MySQL/MariaDB).
    $st = cp_q($conn,
        'SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=? LIMIT 1',
        'ss', $table, $col);
    $exists = (bool)$st->get_result()->fetch_assoc();
    $st->close();
    if (!$exists) {
        // Beberapa request paralel (mis. Promise.all di halaman uji e-Meterai) bisa
        // sama-sama melihat kolom belum ada; abaikan bila request lain menang lebih dulu.
        try {
            $ok = @$conn->query("ALTER TABLE `$table` ADD COLUMN $ddl");
            if (!$ok && stripos((string)$conn->error, 'Duplicate column name') === false) {
                throw new Exception('Gagal menambah kolom ' . $table . '.' . $col . ': ' . $conn->error);
            }
        } catch (Throwable $e) {
            if (stripos($e->getMessage(), 'Duplicate column name') === false) throw $e;
        }
    }
}

function rk_schema($conn) {
    static $done = false;
    if ($done) return;
    $done = true;
    $conn->query("CREATE TABLE IF NOT EXISTS rekber_rooms (
        id VARCHAR(32) NOT NULL PRIMARY KEY,
        creator_user_id INT NOT NULL,
        creator_role VARCHAR(20) NOT NULL DEFAULT 'pembeli',
        seller_name VARCHAR(120) NOT NULL,
        buyer_name VARCHAR(120) NOT NULL,
        item_name VARCHAR(255) NOT NULL,
        item_price INT NOT NULL,
        with_meterai TINYINT(1) NOT NULL DEFAULT 0,
        service_fee INT NOT NULL,
        meterai_fee INT NOT NULL DEFAULT 0,
        total_fee INT NOT NULL,
        status VARCHAR(24) NOT NULL DEFAULT 'menunggu',
        invite_token VARCHAR(64) NOT NULL UNIQUE,
        invite_expires_at DATETIME NULL,
        ready_at DATETIME NULL,
        ready_notified_at DATETIME NULL,
        admin_user_id INT NULL,
        payment_merchant_ref VARCHAR(80) NULL UNIQUE,
        payment_reference VARCHAR(80) NULL,
        payment_amount INT NULL,
        payment_method VARCHAR(40) NULL,
        payment_status VARCHAR(20) NOT NULL DEFAULT 'belum',
        payment_checkout_url TEXT NULL,
        payment_qr_url TEXT NULL,
        payment_qr_string TEXT NULL,
        payment_pay_code VARCHAR(120) NULL,
        payment_json TEXT NULL,
        last_payment_sync INT NOT NULL DEFAULT 0,
        buyer_decision VARCHAR(16) NOT NULL DEFAULT '',
        document_created_at DATETIME NULL,
        emeterai_job_id VARCHAR(80) NULL,
        emeterai_status VARCHAR(24) NULL,
        emeterai_serial_number VARCHAR(100) NULL,
        emeterai_mode VARCHAR(10) NULL,
        paid_at DATETIME NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_rk_creator (creator_user_id),
        KEY idx_rk_status (status),
        KEY idx_rk_paid (payment_merchant_ref)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS rekber_members (
        room_id VARCHAR(32) NOT NULL,
        user_id INT NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'penjual',
        joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (room_id, user_id),
        KEY idx_rkm_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    $conn->query("CREATE TABLE IF NOT EXISTS rekber_messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        room_id VARCHAR(32) NOT NULL,
        user_id INT NULL,
        sender_name VARCHAR(120) NOT NULL DEFAULT 'Sistem',
        kind VARCHAR(20) NOT NULL DEFAULT 'user',
        body TEXT NOT NULL,
        meta_json TEXT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_rkmsg_room (room_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    // Migrasi kolom baru untuk room yang sudah dibuat sebelum pembaruan peran pembuat.
    rk_ensure_column($conn, 'rekber_rooms', 'creator_role', "creator_role VARCHAR(20) NOT NULL DEFAULT 'pembeli' AFTER creator_user_id");
    rk_ensure_column($conn, 'rekber_rooms', 'buyer_decision', "buyer_decision VARCHAR(16) NOT NULL DEFAULT '' AFTER last_payment_sync");
    rk_ensure_column($conn, 'rekber_rooms', 'document_created_at', "document_created_at DATETIME NULL AFTER buyer_decision");
    rk_ensure_column($conn, 'rekber_rooms', 'emeterai_job_id', "emeterai_job_id VARCHAR(80) NULL AFTER document_created_at");
    rk_ensure_column($conn, 'rekber_rooms', 'emeterai_status', "emeterai_status VARCHAR(24) NULL AFTER emeterai_job_id");
    rk_ensure_column($conn, 'rekber_rooms', 'emeterai_serial_number', "emeterai_serial_number VARCHAR(100) NULL AFTER emeterai_status");
    rk_ensure_column($conn, 'rekber_rooms', 'emeterai_mode', "emeterai_mode VARCHAR(10) NULL AFTER emeterai_serial_number");
}

/** Total pembayaran = harga barang + biaya jasa (fee admin) + e-Meterai bila ada. */
function rk_total_amount($room) {
    return (int)$room['item_price'] + (int)$room['service_fee'] + (int)$room['meterai_fee'];
}

/** Peran undangan selalu kebalikan dari peran pembuat room. */
function rk_invite_role($room) {
    return strtolower((string)($room['creator_role'] ?? 'pembeli')) === 'penjual' ? 'pembeli' : 'penjual';
}

/** Biaya jasa dari harga barang: 10rb→3rb, 50rb+→5rb, 1jt+→15rb. */
function rk_service_fee($price) {
    $price = (int)$price;
    if ($price >= 1000000) return 15000;
    if ($price >= 50000) return 5000;
    return 3000;
}

/** Harga barang di atas Rp1jt WAJIB memakai e-Meterai Peruri. */
function rk_meterai_required($price) {
    return (int)$price >= 1000000;
}

function rk_rupiah($n) {
    return 'Rp' . number_format((int)$n, 0, ',', '.');
}

function rk_row($conn, $id, $lock = false) {
    $st = cp_q($conn, 'SELECT * FROM rekber_rooms WHERE id=?' . ($lock ? ' FOR UPDATE' : ''), 's', $id);
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    return $r;
}

function rk_row_by_invite($conn, $token) {
    $st = cp_q($conn, 'SELECT * FROM rekber_rooms WHERE invite_token=?', 's', $token);
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    return $r;
}

function rk_messages($conn, $roomId, $afterId = 0, $limit = 200) {
    $st = cp_q($conn, 'SELECT id,user_id,sender_name,kind,body,meta_json,created_at FROM rekber_messages WHERE room_id=? AND id>? ORDER BY id ASC LIMIT ' . max(1, min(500, (int)$limit)), 'si', $roomId, (int)$afterId);
    $rows = [];
    $result = $st->get_result();
    while ($r = $result->fetch_assoc()) {
        $meta = json_decode((string)($r['meta_json'] ?? ''), true);
        $rows[] = [
            'id' => (int)$r['id'],
            'user_id' => $r['user_id'] === null ? null : (int)$r['user_id'],
            'sender_name' => $r['sender_name'],
            'kind' => $r['kind'],
            'body' => $r['body'],
            'meta' => is_array($meta) ? $meta : null,
            'created_at' => $r['created_at'],
        ];
    }
    $st->close();
    return $rows;
}

function rk_add_message($conn, $roomId, $userId, $senderName, $kind, $body, $meta = null) {
    $json = $meta === null ? null : json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    cp_q($conn, 'INSERT INTO rekber_messages (room_id,user_id,sender_name,kind,body,meta_json) VALUES (?,?,?,?,?,?)',
        'sissss', $roomId, $userId, mb_substr((string)$senderName, 0, 120), $kind, mb_substr((string)$body, 0, 4000), $json)->close();
    cp_q($conn, 'UPDATE rekber_rooms SET updated_at=NOW() WHERE id=?', 's', $roomId)->close();
}

function rk_members($conn, $roomId) {
    $st = cp_q($conn, 'SELECT m.user_id,m.role,m.joined_at,u.name,u.email FROM rekber_members m LEFT JOIN users u ON u.id=m.user_id WHERE m.room_id=? ORDER BY m.joined_at ASC, m.user_id ASC', 's', $roomId);
    $rows = [];
    $result = $st->get_result();
    while ($r = $result->fetch_assoc()) {
        $rows[] = [
            'user_id' => (int)$r['user_id'],
            'role' => $r['role'],
            'name' => $r['name'] ?: 'User #' . $r['user_id'],
            'joined_at' => $r['joined_at'],
        ];
    }
    $st->close();
    return $rows;
}

function rk_is_admin_user($conn, $uid) {
    $st = cp_q($conn, 'SELECT role FROM users WHERE id=? LIMIT 1', 'i', (int)$uid);
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    return strtolower((string)($r['role'] ?? '')) === 'admin';
}

function rk_user_name($conn, $uid) {
    $st = cp_q($conn, 'SELECT name,email FROM users WHERE id=? LIMIT 1', 'i', (int)$uid);
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    return $r ?: ['name' => '', 'email' => ''];
}

/** Ringkasan room untuk frontend; seluruh keputusan tombol dihitung di server. */
function rk_view($conn, $room, $viewerId, $afterId = 0) {
    $members = rk_members($conn, $room['id']);
    $nonAdmin = 0;
    $adminMember = null;
    $viewerRole = null;
    foreach ($members as $m) {
        if ($m['role'] === 'admin') $adminMember = $m;
        else $nonAdmin++;
        if ((int)$m['user_id'] === (int)$viewerId) $viewerRole = $m['role'];
    }
    $roles = array_column($members, 'role');
    $hasParties = in_array('penjual', $roles, true) && in_array('pembeli', $roles, true);
    $hasAdmin = $adminMember !== null;
    $allJoined = $hasParties && $hasAdmin;
    $inviteRole = rk_invite_role($room);
    $isCreator = (int)$viewerId === (int)$room['creator_user_id'];
    $isAdminUser = rk_is_admin_user($conn, $viewerId);
    $readyPending = $room['ready_at'] !== null && $room['admin_user_id'] === null && $room['payment_status'] !== 'paid';
    $inviteValid = strtotime((string)$room['invite_expires_at']) > time();
    $buyerDecision = strtolower((string)($room['buyer_decision'] ?? ''));
    $paid = $room['payment_status'] === 'paid';
    $canBuyerDecision = $paid && $buyerDecision === '' && $viewerRole === 'pembeli';
    $documentReady = $room['document_created_at'] !== null;
    $canCreateDocument = $paid && $buyerDecision === 'done' && $isAdminUser && $hasAdmin;

    return [
        'id' => $room['id'],
        'creator_user_id' => (int)$room['creator_user_id'],
        'creator_role' => strtolower((string)($room['creator_role'] ?? 'pembeli')),
        'invite_role' => $inviteRole,
        'invite_label' => 'Undang ' . ($inviteRole === 'penjual' ? 'Penjual' : 'Pembeli'),
        'seller_name' => $room['seller_name'],
        'buyer_name' => $room['buyer_name'],
        'item_name' => $room['item_name'],
        'item_price' => (int)$room['item_price'],
        'with_meterai' => (bool)$room['with_meterai'],
        'service_fee' => (int)$room['service_fee'],
        'meterai_fee' => (int)$room['meterai_fee'],
        'total_fee' => (int)$room['total_fee'],
        'total_amount' => rk_total_amount($room),
        'status' => $room['status'],
        'invite_token' => $room['invite_token'],
        'invite_path' => '/rekber/undang/' . rawurlencode($room['invite_token']) . '?peran=' . $inviteRole,
        'invite_expires_at' => $room['invite_expires_at'],
        'invite_valid' => $inviteValid,
        'ready_at' => $room['ready_at'],
        'ready_pending' => $readyPending,
        'admin_user_id' => $room['admin_user_id'] === null ? null : (int)$room['admin_user_id'],
        'payment_merchant_ref' => $room['payment_merchant_ref'],
        'payment_reference' => $room['payment_reference'],
        'payment_amount' => $room['payment_amount'] === null ? null : (int)$room['payment_amount'],
        'payment_method' => $room['payment_method'],
        'payment_status' => $room['payment_status'],
        'payment_checkout_url' => $room['payment_checkout_url'],
        'payment_qr_url' => $room['payment_qr_url'],
        'payment_qr_string' => $room['payment_qr_string'],
        'payment_pay_code' => $room['payment_pay_code'],
        'buyer_decision' => $buyerDecision,
        'can_buyer_decision' => $canBuyerDecision,
        'can_create_document' => $canCreateDocument,
        'document_created_at' => $room['document_created_at'],
        'document_ready' => $documentReady,
        'emeterai_job_id' => $room['emeterai_job_id'] ?? null,
        'emeterai_status' => $room['emeterai_status'] ?? null,
        'emeterai_serial_number' => $room['emeterai_serial_number'] ?? null,
        'emeterai_mode' => $room['emeterai_mode'] ?? null,
        'paid_at' => $room['paid_at'],
        'created_at' => $room['created_at'],
        'members' => $members,
        'member_count' => count($members),
        'all_joined' => $allJoined,
        'viewer_role' => $viewerRole,
        'is_creator' => $isCreator,
        'is_admin_user' => $isAdminUser,
        'can_ready' => $isCreator && $room['ready_at'] === null,
        'can_payment' => $isAdminUser && $hasAdmin && $allJoined && $room['payment_status'] !== 'paid',
        'messages' => rk_messages($conn, $room['id'], $afterId),
        'server_time' => time(),
    ];
}

/** Kirim email ke admin Rekber memakai fungsi email Resend yang sudah ada. */
function rk_send_ready_email($conn, $room) {
    $u = rk_user_name($conn, (int)$room['creator_user_id']);
    $h = function ($v) { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); };
    $total = rk_rupiah(rk_total_amount($room));
    $meterai = $room['with_meterai'] ? 'Ya (e-Meterai Peruri + Rp15.000)' : 'Tidak';
    $roomUrl = 'https://boosteryuk.com/rekber/room/' . rawurlencode($room['id']);
    $adminUrl = 'https://boosteryuk.com/admin/rekber';
    $subject = '[Jasa Rekber] Pesanan penjual & pembeli sudah READY — ' . $room['id'];
    $html = '<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#0f172a">'
        . '<h2 style="color:#e11d48">Admin Rekber — Segera Bergabung</h2>'
        . '<p>Pesanan jasa rekber <b>' . $h($room['id']) . '</b> dari <b>' . $h($u['name'] ?: ('User #' . $room['creator_user_id'])) . '</b> '
        . 'sudah <b>READY</b> untuk transaksi. Penjual dan pembeli menunggu admin Rekber bergabung ke room.</p>'
        . '<table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;border:1px solid #e2e8f0">'
        . '<tr><td style="background:#f8fafc"><b>Nama Penjual</b></td><td>' . $h($room['seller_name']) . '</td></tr>'
        . '<tr><td style="background:#f8fafc"><b>Nama Pembeli</b></td><td>' . $h($room['buyer_name']) . '</td></tr>'
        . '<tr><td style="background:#f8fafc"><b>Item / Barang</b></td><td>' . $h($room['item_name']) . '</td></tr>'
        . '<tr><td style="background:#f8fafc"><b>Harga Item</b></td><td>' . $h(rk_rupiah($room['item_price'])) . '</td></tr>'
        . '<tr><td style="background:#f8fafc"><b>Biaya Jasa</b></td><td>' . $h(rk_rupiah($room['service_fee'])) . '</td></tr>'
        . '<tr><td style="background:#f8fafc"><b>e-Meterai Peruri</b></td><td>' . $h($meterai) . '</td></tr>'
        . '<tr><td style="background:#f8fafc"><b>Total Pembayaran (Harga Barang + Biaya Jasa)</b></td><td><b>' . $h($total) . '</b></td></tr>'
        . '</table>'
        . '<p style="margin-top:16px"><a href="' . $h($adminUrl) . '" style="display:inline-block;padding:10px 16px;background:#e11d48;color:#fff;text-decoration:none;border-radius:8px">Buka Admin Jasa Rekber</a> '
        . '<a href="' . $h($roomUrl) . '" style="display:inline-block;padding:10px 16px;background:#0f172a;color:#fff;text-decoration:none;border-radius:8px">Buka Room Chat</a></p>'
        . '<p style="font-size:12px;color:#64748b">Dikirim otomatis oleh sistem Boosteryuk.</p></div>';
    return cp_send_email(RK_READY_EMAIL, $subject, $html);
}

/** Tandai pembayaran sukses + kirim pesan otomatis ke room chat (idempoten). */
function rk_mark_paid($conn, $roomId, $reference, $amount, $merchantRef = null) {
    $conn->begin_transaction();
    try {
        $room = rk_row($conn, $roomId, true);
        if (!$room) throw new Exception('Room Rekber tidak ditemukan.');
        if ($merchantRef !== null && $room['payment_merchant_ref'] !== $merchantRef) {
            throw new Exception('Merchant ref pembayaran tidak cocok dengan room.');
        }
        if ($room['payment_status'] === 'paid') { $conn->commit(); return false; }
        cp_q($conn, "UPDATE rekber_rooms SET payment_status='paid', status='dibayar', paid_at=NOW(), updated_at=NOW(), payment_reference=COALESCE(?,payment_reference) WHERE id=?",
            'ss', $reference, $roomId)->close();
        rk_add_message($conn, $roomId, null, 'Sistem', 'payment',
            'Pembayaran sukses! Total pembayaran ' . rk_rupiah($amount) . ' (harga barang + biaya jasa) telah diterima. Transaksi Rekber dapat dilanjutkan.',
            ['type' => 'payment_success', 'amount' => (int)$amount, 'reference' => $reference]);
        rk_add_message($conn, $roomId, null, 'Sistem', 'system',
            'Silakan lanjutkan untuk penjual memberikan Barang/Item yang dijual kepada pembeli, kembali ke halaman ini jika semua sudah di setujui oleh pembeli. Uang dapat dikembalikan jika Barang/Item tidak sesuai biaya fee berlaku. Jika Barang/Item telah di setujui pembeli, Uang akan di teruskan ke rekening penjual. Jika anda menambahkan surat & dokumen resmi bermatrai maka akan di berikan setelah transaksi selesai.',
            ['type' => 'payment_success_notice']);
        $conn->commit();
        return true;
    } catch (Throwable $e) {
        $conn->rollback();
        throw $e;
    }
}

/** Verifikasi live status payment untuk room yang punya invoice. */
function rk_sync_payment($conn, $room) {
    if (empty($room['payment_merchant_ref']) || empty($room['payment_reference'])) return false;
    if ($room['payment_status'] === 'paid') return true;
    cp_q($conn, 'UPDATE rekber_rooms SET last_payment_sync=? WHERE id=?', 'ii', time(), $room['id'])->close();
    $live = di_gateway('/status?reference=' . rawurlencode($room['payment_reference']));
    if (!is_array($live)) throw new Exception('Gateway belum mengonfirmasi status pembayaran.');
    if (($live['merchant_ref'] ?? '') !== $room['payment_merchant_ref'] ||
        ($live['reference'] ?? '') !== $room['payment_reference']) {
        throw new Exception('Data pembayaran gateway tidak cocok dengan room ini.');
    }
    $net = (int)($live['amount'] ?? 0) - (int)($live['fee_customer'] ?? 0);
    $amount = (int)$room['payment_amount'];
    if ((string)($live['status'] ?? '') === 'PAID' && abs($net - $amount) <= 1) {
        return rk_mark_paid($conn, $room['id'], $room['payment_reference'], $amount);
    }
    return false;
}

/** Bubarkan room beserta seluruh riwayat chat dan pesertanya (khusus admin Rekber). */
function rk_bubarkan($conn, $roomId) {
    $conn->begin_transaction();
    try {
        $room = rk_row($conn, $roomId, true);
        if (!$room) throw new Exception('Room tidak ditemukan.');
        cp_q($conn, 'DELETE FROM rekber_messages WHERE room_id=?', 's', $roomId)->close();
        cp_q($conn, 'DELETE FROM rekber_members WHERE room_id=?', 's', $roomId)->close();
        cp_q($conn, 'DELETE FROM rekber_rooms WHERE id=?', 's', $roomId)->close();
        $conn->commit();
        return true;
    } catch (Throwable $e) {
        $conn->rollback();
        throw $e;
    }
}
