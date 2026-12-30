<?php
// Sebagian hook komisi berjalan dari endpoint yang belum memuat helper email child panel.
// Muat helper bersama agar notifikasi BA konsisten tersedia di semua jalur komisi.
if (!function_exists('cp_send_email') || !function_exists('cp_after_response')) {
    require_once __DIR__ . '/child_panel_lib.php';
}

/**
 * brand_ambassador_lib.php — skema, komisi 30% dari markup transaksi sukses root domain, dan withdraw Brand Ambassador.
 *
 * Aturan bisnis:
 *  - Role user: 'brand_ambassador' (diubah oleh admin lewat halaman Data User).
 *  - Komisi: 30% dari markup setiap transaksi sukses ('selesai') user di ROOT DOMAIN
 *    (markup SMM = base_price − cost dari smm_order_profit; non-SMM = penghasilan root).
 *  - Transaksi child panel (tercatat di child_panel_orders atau detail JSON memiliki child_panel_id) TIDAK dihitung.
 *  - Komisi disimpan secara idempoten di brand_ambassador_commissions (UNIQUE ambassador_user_id, riwayat_id)
 *    untuk transaksi sejak tanggal bergabung (joined_at) sebagai Brand Ambassador (atau saat transisi status ke 'selesai').
 *  - Pendapatan tersedia = total komisi - (withdraw berstatus 'proses' + withdraw berstatus 'sukses').
 *  - Minimal withdraw: Rp5.000 (5k), metode pembayaran: DANA.
 *  - Status withdraw yang bisa diubah admin: 'proses' dan 'sukses'.
 */

if (!defined('BA_COMMISSION_RATE')) define('BA_COMMISSION_RATE', 0.30);
if (!defined('BA_WD_MIN')) define('BA_WD_MIN', 5000);
if (!defined('BA_ROLE')) define('BA_ROLE', 'brand_ambassador');
if (!defined('BA_RESIGN_MIN_MONTHS')) define('BA_RESIGN_MIN_MONTHS', 3);
if (!defined('BA_METHODS')) define('BA_METHODS', ['dana' => 'DANA']);
if (!defined('BA_BANNER_SLOTS')) define('BA_BANNER_SLOTS', [
    'dashboard_after_hero' => [
        'page' => 'Dashboard',
        'label' => 'Dashboard — Sebelum Modal Top Service',
        'desc' => 'Tampil setelah hero section dan tepat sebelum modal Top Service pada halaman Dashboard.',
    ],
    'dashboard_before_reviews' => [
        'page' => 'Dashboard',
        'label' => 'Dashboard — Sebelum Modal Kata Mereka',
        'desc' => 'Tampil tepat sebelum bagian ulasan "Apa kata mereka." pada halaman Dashboard.',
    ],
    'overview_top' => [
        'page' => 'Overview',
        'label' => 'Overview — Atas Sebelum Grid Statistik',
        'desc' => 'Tampil di bagian atas halaman Overview sebelum grid card data statistik (di mobile menyesuaikan tampilan desktop).',
    ],
    'upgrade_after_hero' => [
        'page' => 'Upgrade',
        'label' => 'Upgrade — Setelah Teks Hero',
        'desc' => 'Tampil tepat setelah teks hero "Jadi reseller, dapatkan harga terbaik" pada halaman Upgrade (/plus).',
    ],
]);

if (!function_exists('ba_q')) {
    function ba_q($conn, $sql, $types = '', ...$params) {
        $st = $conn->prepare($sql);
        if (!$st) throw new Exception('Query gagal: ' . $conn->error);
        if ($types !== '') $st->bind_param($types, ...$params);
        if (!$st->execute()) throw new Exception('Query gagal dieksekusi.');
        return $st;
    }
}

if (!function_exists('ba_str')) {
    function ba_str($v, $max) {
        return mb_substr(trim(strip_tags((string)$v)), 0, $max);
    }
}

/** Jadwalkan email konfirmasi untuk satu komisi yang benar-benar baru dicatat. */
if (!function_exists('ba_queue_commission_notification')) {
    function ba_queue_commission_notification($email, $name, $service, $commission, $trxTime) {
        $to = trim((string)$email);
        $amount = round((float)$commission, 2);
        if (!filter_var($to, FILTER_VALIDATE_EMAIL) || !is_finite($amount) || $amount <= 0) return false;

        $name = trim((string)$name) !== '' ? trim((string)$name) : 'Brand Ambassador';
        $service = trim((string)$service) !== '' ? trim((string)$service) : 'Komisi Brand Ambassador';
        $decimals = abs($amount - round($amount)) < 0.005 ? 0 : 2;
        $amountLabel = 'Rp' . number_format($amount, $decimals, ',', '.');
        try {
            $dateLabel = (new DateTimeImmutable((string)$trxTime))->format('d/m/Y H:i');
        } catch (Throwable $e) {
            $dateLabel = (string)$trxTime;
        }

        $h = static function ($value) { return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); };
        $rootDomain = defined('CP_ROOT_DOMAIN') ? CP_ROOT_DOMAIN : 'boosteryuk.com';
        $dashboardUrl = 'https://' . $rootDomain . '/brand-ambassador';
        $safeName = $h($name);
        $safeService = $h($service);
        $safeDate = $h($dateLabel);
        $html = '<div style="max-width:600px;margin:0 auto;padding:24px;font-family:Arial,sans-serif;color:#0f172a;line-height:1.6">'
            . '<p style="margin:0 0 8px;color:#059669;font-size:12px;font-weight:bold;letter-spacing:1.2px">BOOSTERYUK · BRAND AMBASSADOR</p>'
            . '<h1 style="margin:0 0 16px;font-size:22px">Komisi baru berhasil dicatat</h1>'
            . '<p style="margin:0 0 18px;color:#475569">Halo <b>' . $safeName . '</b>, komisi baru telah ditambahkan ke pendapatan Brand Ambassador Anda.</p>'
            . '<table role="presentation" style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:10px">'
            . '<tr><td style="padding:12px;color:#64748b;border-bottom:1px solid #e2e8f0">Nama layanan</td><td style="padding:12px;text-align:right;font-weight:600;border-bottom:1px solid #e2e8f0">' . $safeService . '</td></tr>'
            . '<tr><td style="padding:12px;color:#64748b;border-bottom:1px solid #e2e8f0">Tanggal transaksi</td><td style="padding:12px;text-align:right;border-bottom:1px solid #e2e8f0">' . $safeDate . '</td></tr>'
            . '<tr><td style="padding:12px;color:#64748b">Komisi masuk</td><td style="padding:12px;text-align:right;color:#059669;font-size:18px;font-weight:bold">' . $amountLabel . '</td></tr>'
            . '</table>'
            . '<p style="margin:18px 0;color:#475569">Silakan buka dashboard untuk melihat ringkasan saldo dan riwayat komisi Anda.</p>'
            . '<p style="margin:22px 0"><a href="' . $dashboardUrl . '" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#059669;color:#fff;text-decoration:none;font-weight:bold">Buka Dashboard Brand Ambassador</a></p>'
            . '<p style="margin:20px 0 0;color:#94a3b8;font-size:12px">Email ini dikirim otomatis oleh Boosteryuk. Mohon tidak membalas email ini.</p>'
            . '</div>';
        $subject = 'Komisi baru ' . $amountLabel . ' — Boosteryuk';
        $send = static function () use ($to, $subject, $html) {
            try { return cp_send_email($to, $subject, $html); } catch (Throwable $e) { return false; }
        };

        // Kirim setelah respons API selesai agar webhook/pencatatan komisi tidak ikut tertahan.
        try {
            if (function_exists('cp_after_response')) cp_after_response($send);
            else $send();
        } catch (Throwable $e) {
            $send();
        }
        return true;
    }
}

if (!function_exists('ba_has_table')) {
    function ba_has_table($conn, $table) {
        static $cache = [];
        if (array_key_exists($table, $cache)) return $cache[$table];
        try {
            $safe = preg_replace('/[^a-zA-Z0-9_]/', '', (string)$table);
            $r = $conn->query("SHOW TABLES LIKE '$safe'");
            return $cache[$table] = ($r && $r->num_rows > 0);
        } catch (Throwable $e) {
            return $cache[$table] = false;
        }
    }
}

if (!function_exists('ba_table_cols')) {
    function ba_table_cols($conn, $table) {
        static $cache = [];
        if (isset($cache[$table])) return $cache[$table];
        $out = [];
        try {
            $safe = preg_replace('/[^a-zA-Z0-9_]/', '', (string)$table);
            $r = $conn->query("SHOW COLUMNS FROM `$safe`");
            while ($r && ($c = $r->fetch_assoc())) $out[strtolower($c['Field'])] = strtolower($c['Type']);
        } catch (Throwable $e) { /* tabel belum ada */ }
        return $cache[$table] = $out;
    }
}

if (!function_exists('ba_ensure_schema')) {
    function ba_ensure_schema($conn) {
        static $done = false;
        if ($done) return;
        $done = true;
        $conn->query("CREATE TABLE IF NOT EXISTS brand_ambassadors (
            user_id    INT NOT NULL PRIMARY KEY,
            active     TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = aktif sebagai BA (status akun tetap user)',
            joined_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        // Migrasi otomatis bila tabel lama belum punya kolom `active`.
        try {
            $cols = ba_table_cols($conn, 'brand_ambassadors');
            if ($cols && !isset($cols['active'])) {
                $conn->query("ALTER TABLE brand_ambassadors ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1 AFTER user_id");
            }
        } catch (Throwable $e) {
            /* abaikan bila sudah ada atau user DB tidak punya hak ALTER */
        }
        $conn->query("CREATE TABLE IF NOT EXISTS brand_ambassador_commissions (
            id                 INT AUTO_INCREMENT PRIMARY KEY,
            ambassador_user_id INT NOT NULL,
            riwayat_id         INT NOT NULL,
            order_id           VARCHAR(64) NOT NULL,
            buyer_user_id      INT NOT NULL,
            service_name       VARCHAR(255) NOT NULL,
            price              DECIMAL(15,2) NOT NULL,
            commission         DECIMAL(15,2) NOT NULL,
            trx_created_at     DATETIME NULL,
            created_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_amb_riwayat (ambassador_user_id, riwayat_id),
            KEY idx_amb_time (ambassador_user_id, trx_created_at),
            KEY idx_order (order_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $conn->query("CREATE TABLE IF NOT EXISTS brand_ambassador_withdrawals (
            id             INT AUTO_INCREMENT PRIMARY KEY,
            user_id        INT NOT NULL,
            method         VARCHAR(20) NOT NULL DEFAULT 'dana',
            account_number VARCHAR(40) NOT NULL DEFAULT '',
            account_name   VARCHAR(80) NOT NULL DEFAULT '',
            amount         DECIMAL(15,2) NOT NULL,
            status         VARCHAR(12) NOT NULL DEFAULT 'proses' COMMENT 'proses | sukses',
            created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            processed_at   DATETIME NULL,
            processed_by   INT NULL,
            KEY idx_user_status (user_id, status),
            KEY idx_status_time (status, created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $conn->query("CREATE TABLE IF NOT EXISTS brand_ambassador_banners (
            slot               VARCHAR(40) NOT NULL PRIMARY KEY,
            ambassador_user_id INT NULL,
            image_data         LONGTEXT NULL COMMENT 'data URL gambar (JPEG/PNG/WebP), URL https, atau path aset bawaan',
            link_url           VARCHAR(500) NULL,
            alt_text           VARCHAR(160) NULL,
            version            VARCHAR(32) NOT NULL DEFAULT '',
            active             TINYINT(1) NOT NULL DEFAULT 1,
            updated_by         INT NULL,
            updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_amb (ambassador_user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
    }
}

/** Catat & aktifkan status brand ambassador (tanpa mengubah kolom users.role). */
if (!function_exists('ba_ensure_ambassador')) {
    function ba_ensure_ambassador($conn, $userId) {
        try {
            ba_ensure_schema($conn);
            $uid = (int)$userId;
            if ($uid <= 0) return;
            ba_q($conn, "INSERT INTO brand_ambassadors (user_id, active, joined_at) VALUES (?, 1, NOW())
                         ON DUPLICATE KEY UPDATE joined_at = IF(active = 1, joined_at, NOW()), active = 1", 'i', $uid)->close();
        } catch (Throwable $e) {
            /* abaikan */
        }
    }
}

/** Aktifkan atau nonaktifkan fitur tambahan Brand Ambassador untuk seorang user (status akun tetap user). */
if (!function_exists('ba_set_ambassador_active')) {
    function ba_set_ambassador_active($conn, $userId, $active) {
        ba_ensure_schema($conn);
        $uid = (int)$userId;
        if ($uid <= 0) return;
        if ($active) {
            ba_q($conn, "INSERT INTO brand_ambassadors (user_id, active, joined_at) VALUES (?, 1, NOW())
                         ON DUPLICATE KEY UPDATE joined_at = IF(active = 1, joined_at, NOW()), active = 1", 'i', $uid)->close();
        } else {
            ba_q($conn, "UPDATE brand_ambassadors SET active = 0 WHERE user_id = ?", 'i', $uid)->close();
        }
    }
}

/** Peta [user_id => true] untuk seluruh user dengan fitur tambahan Brand Ambassador aktif (1 query). */
if (!function_exists('ba_ambassador_ids_map')) {
    function ba_ambassador_ids_map($conn) {
        $map = [];
        try {
            ba_ensure_schema($conn);
            $res = $conn->query("SELECT user_id FROM brand_ambassadors WHERE active = 1");
            while ($res && ($r = $res->fetch_assoc())) {
                $map[(int)$r['user_id']] = true;
            }
            // Kompatibilitas mundur bagi baris lama yang terlanjur punya users.role = 'brand_ambassador'.
            $res2 = $conn->query("SELECT u.id FROM users u
                                  LEFT JOIN brand_ambassadors ba ON ba.user_id = u.id
                                  WHERE LOWER(COALESCE(u.role, '')) = 'brand_ambassador'
                                    AND (ba.user_id IS NULL OR ba.active = 1)");
            while ($res2 && ($r = $res2->fetch_assoc())) {
                $map[(int)$r['id']] = true;
            }
        } catch (Throwable $e) {
            /* abaikan */
        }
        return $map;
    }
}

/** Cek apakah seorang user memiliki fitur tambahan Brand Ambassador aktif (tanpa wajib users.role = 'brand_ambassador'). */
if (!function_exists('ba_is_ambassador')) {
    function ba_is_ambassador($conn, $userId) {
        ba_ensure_schema($conn);
        $uid = (int)$userId;
        if ($uid <= 0) return false;
        $st = ba_q($conn, "SELECT active, joined_at FROM brand_ambassadors WHERE user_id = ? LIMIT 1", 'i', $uid);
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if ($row !== null) {
            return (int)($row['active'] ?? 0) === 1;
        }
        // Fallback kompatibilitas mundur bagi user lama yang users.role-nya masih 'brand_ambassador'.
        $st = ba_q($conn, "SELECT role FROM users WHERE id = ? LIMIT 1", 'i', $uid);
        $u = $st->get_result()->fetch_assoc();
        $st->close();
        if ($u && strtolower((string)($u['role'] ?? '')) === BA_ROLE) {
            ba_ensure_ambassador($conn, $uid);
            return true;
        }
        return false;
    }
}

/**
 * Daftar brand ambassador aktif beserta joined_at (mengambil dari tabel brand_ambassadors.active = 1
 * serta kompatibel mundur bila masih ada user lama ber-role 'brand_ambassador').
 */
if (!function_exists('ba_active_ambassadors')) {
    function ba_active_ambassadors($conn, $onlyAmbId = null) {
        ba_ensure_schema($conn);
        $params = [];
        $types = '';
        $extra = '';
        if ($onlyAmbId !== null && (int)$onlyAmbId > 0) {
            $extra = ' AND u.id = ?';
            $types = 'i';
            $params[] = (int)$onlyAmbId;
        }
        $st = ba_q($conn, "SELECT u.id, u.name, u.email, ba.joined_at
                           FROM users u
                           LEFT JOIN brand_ambassadors ba ON ba.user_id = u.id
                           WHERE (ba.active = 1 OR (ba.user_id IS NULL AND LOWER(COALESCE(u.role, '')) = 'brand_ambassador'))$extra", $types, ...$params);
        $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC);
        $st->close();
        $out = [];
        foreach ($rows as $row) {
            $id = (int)$row['id'];
            $joined = $row['joined_at'];
            if (!$joined) {
                ba_q($conn, "INSERT INTO brand_ambassadors (user_id, active, joined_at) VALUES (?, 1, NOW())
                             ON DUPLICATE KEY UPDATE active = 1", 'i', $id)->close();
                $st2 = ba_q($conn, "SELECT joined_at FROM brand_ambassadors WHERE user_id = ? LIMIT 1", 'i', $id);
                $j = $st2->get_result()->fetch_assoc();
                $st2->close();
                $joined = $j['joined_at'] ?? date('Y-m-d H:i:s');
            }
            $out[] = [
                'id' => $id,
                'joined_at' => (string)$joined,
                'name' => (string)($row['name'] ?? ''),
                'email' => (string)($row['email'] ?? ''),
            ];
        }
        return $out;
    }
}

/**
 * Kondisi SQL NOT EXISTS untuk mengecualikan pesanan child_panel_orders secara aman dari beda collation.
 * Alias tabel riwayat_pesanan wajib `r`.
 */
if (!function_exists('ba_not_child_panel_sql')) {
    function ba_not_child_panel_sql($conn) {
        static $sql = null;
        if ($sql !== null) return $sql;
        if (!ba_has_table($conn, 'child_panel_orders')) return $sql = '1=1';
        $cands = ['cpo.order_id = r.order_id'];
        try {
            $r = $conn->query("SELECT CHARACTER_SET_NAME cs, COLLATION_NAME co FROM information_schema.COLUMNS
                               WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'child_panel_orders' AND COLUMN_NAME = 'order_id' LIMIT 1");
            $c = $r ? $r->fetch_assoc() : null;
            if ($c && preg_match('/^[a-z0-9_]+$/i', (string)$c['cs']) && preg_match('/^[a-z0-9_]+$/i', (string)$c['co'])) {
                $cands[] = "cpo.order_id = CONVERT(r.order_id USING {$c['cs']}) COLLATE {$c['co']}";
            }
        } catch (Throwable $e) { /* abaikan */ }
        foreach ($cands as $cond) {
            $try = "NOT EXISTS (SELECT 1 FROM child_panel_orders cpo WHERE $cond AND cpo.user_id = r.user_id)";
            try {
                $conn->query("SELECT r.id FROM riwayat_pesanan r WHERE $try LIMIT 1");
                return $sql = $try;
            } catch (Throwable $e) { /* coba kandidat collation berikutnya */ }
        }
        return $sql = '1=1';
    }
}

/** Cek apakah detail JSON menandai pesanan milik child panel. */
if (!function_exists('ba_is_child_panel_detail')) {
    function ba_is_child_panel_detail($detail) {
        if (!is_string($detail) || $detail === '') return false;
        $d = json_decode($detail, true);
        if (!is_array($d)) return false;
        return !empty($d['child_panel_id']) && (int)$d['child_panel_id'] > 0;
    }
}

/** Cek apakah satu transaksi riwayat_pesanan termasuk child panel. */
if (!function_exists('ba_is_child_panel_order')) {
    function ba_is_child_panel_order($conn, $orderId, $buyerUserId, $detail = null) {
        if (ba_is_child_panel_detail($detail)) return true;
        if (!ba_has_table($conn, 'child_panel_orders')) return false;
        try {
            $st = ba_q($conn, "SELECT 1 FROM child_panel_orders WHERE order_id = ? AND user_id = ? LIMIT 1", 'si', (string)$orderId, (int)$buyerUserId);
            $hit = (bool)$st->get_result()->fetch_assoc();
            $st->close();
            return $hit;
        } catch (Throwable $e) {
            // fallback jika beda collation
            try {
                $res = $conn->query("SELECT order_id, user_id FROM child_panel_orders WHERE user_id = " . (int)$buyerUserId . " ORDER BY id DESC LIMIT 200");
                while ($res && ($row = $res->fetch_assoc())) {
                    if ((string)$row['order_id'] === (string)$orderId) return true;
                }
            } catch (Throwable $e2) { /* abaikan */ }
            return false;
        }
    }
}

/** Hitung nilai komisi 30% dari markup transaksi. */
if (!function_exists('ba_calc_commission')) {
    function ba_calc_commission($markup) {
        $p = (float)$markup;
        if (!is_finite($p) || $p <= 0) return 0.0;
        return round($p * BA_COMMISSION_RATE, 2);
    }
}

/**
 * Ambil markup (penghasilan root) dari satu baris riwayat sukses sebagai dasar komisi BA.
 * SMM memakai smm_order_profit.markup (base_price − cost); bila belum tercatat memakai
 * estimasi yang sama dengan My Profit (Rp4.425 / 1.000, maksimal harga bayar).
 * Non-SMM memakai detail.harga_dasar bila ada, selain itu harga penuh (tidak ada biaya provider).
 */
if (!function_exists('ba_order_markup')) {
    function ba_order_markup($conn, $row) {
        $price = (float)($row['price'] ?? 0);
        if (!is_finite($price) || $price <= 0) return 0.0;
        $orderId = (string)($row['order_id'] ?? '');
        $userId = (int)($row['user_id'] ?? 0);
        if ($orderId !== '' && $userId > 0 && ba_has_table($conn, 'smm_order_profit')) {
            $st = ba_q($conn, "SELECT markup FROM smm_order_profit WHERE order_id = ? AND user_id = ? LIMIT 1", 'si', $orderId, $userId);
            $p = $st->get_result()->fetch_assoc();
            $st->close();
            if ($p && isset($p['markup'])) return max(0.0, min($price, round((float)$p['markup'], 2)));
        }
        $qty = (int)($row['quantity'] ?? 0);
        if ($qty > 0) return max(0.0, min($price, round(($qty / 1000) * 4425, 2)));
        $detail = $row['detail'] ?? null;
        if (is_string($detail) && $detail !== '') {
            $dj = json_decode($detail, true);
            if (is_array($dj) && isset($dj['harga_dasar']) && is_numeric($dj['harga_dasar']) && (float)$dj['harga_dasar'] > 0) {
                return max(0.0, min($price, round((float)$dj['harga_dasar'], 2)));
            }
        }
        return round($price, 2);
    }
}

/**
 * Kreditkan komisi 30% dari markup ke semua Brand Ambassador aktif saat satu transaksi sukses ('selesai').
 * Aman dipanggil dari order_status_lib, tokovoucher, agent_lifecycle, nexspace, otp, plan_upgrade,
 * event_game, dan admin_data.php: dibungkus try/catch agar tidak pernah mengganggu transaksi utama.
 */
if (!function_exists('ba_credit_order_commission')) {
    function ba_credit_order_commission($conn, $orderId, $buyerUserId = null) {
        try {
            if (!$conn || !($conn instanceof mysqli) || trim((string)$orderId) === '') return 0;
            $ambs = ba_active_ambassadors($conn);
            if (!$ambs) return 0;
            if (!ba_has_table($conn, 'riwayat_pesanan')) return 0;
            $rc = ba_table_cols($conn, 'riwayat_pesanan');
            $detailSel = isset($rc['detail']) ? 'r.detail' : 'NULL';
            $sql = "SELECT r.id, r.order_id, r.user_id, r.service_name, r.price, r.quantity, r.status, r.created_at, $detailSel AS detail
                    FROM riwayat_pesanan r
                    WHERE r.order_id = ? AND LOWER(r.status) = 'selesai'" . ($buyerUserId !== null ? ' AND r.user_id = ?' : '') . "
                    ORDER BY r.id DESC LIMIT 5";
            $st = $buyerUserId !== null
                ? ba_q($conn, $sql, 'si', (string)$orderId, (int)$buyerUserId)
                : ba_q($conn, $sql, 's', (string)$orderId);
            $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC);
            $st->close();
            $inserted = 0;
            foreach ($rows as $row) {
                $price = (float)($row['price'] ?? 0);
                if ($price <= 0) continue;
                if (ba_is_child_panel_order($conn, $row['order_id'], (int)$row['user_id'], $row['detail'] ?? null)) continue;
                $markup = ba_order_markup($conn, $row);
                if ($markup <= 0) continue;
                $commission = ba_calc_commission($markup);
                if ($commission <= 0) continue;
                $svc = mb_substr((string)($row['service_name'] ?? ''), 0, 255);
                $trxTime = !empty($row['created_at']) ? (string)$row['created_at'] : date('Y-m-d H:i:s');
                foreach ($ambs as $amb) {
                    $stIns = ba_q($conn, "INSERT IGNORE INTO brand_ambassador_commissions
                        (ambassador_user_id, riwayat_id, order_id, buyer_user_id, service_name, price, commission, trx_created_at)
                        VALUES (?,?,?,?,?,?,?,?)",
                        'iisissds',
                        $amb['id'],
                        (int)$row['id'],
                        (string)$row['order_id'],
                        (int)$row['user_id'],
                        $svc,
                        round($price, 2),
                        $commission,
                        $trxTime
                    );
                    if ($stIns->affected_rows > 0) {
                        $inserted++;
                        ba_queue_commission_notification($amb['email'] ?? '', $amb['name'] ?? '', $svc, $commission, $trxTime);
                    }
                    $stIns->close();
                }
            }
            return $inserted;
        } catch (Throwable $e) {
            return 0;
        }
    }
}

/**
 * Sinkronisasi idempoten transaksi sukses root domain sejak tanggal bergabung (joined_at)
 * setiap Brand Ambassador aktif. Dipanggil saat halaman Brand Ambassador (user/admin) dibuka
 * agar tidak ada komisi yang tertinggal walau status diupdate di luar hook.
 */
if (!function_exists('ba_sync_commissions')) {
    function ba_sync_commissions($conn, $onlyAmbId = null) {
        try {
            $ambs = ba_active_ambassadors($conn, $onlyAmbId);
            if (!$ambs || !ba_has_table($conn, 'riwayat_pesanan')) return 0;
            $earliest = null;
            foreach ($ambs as $amb) {
                $ts = strtotime($amb['joined_at']);
                if ($ts !== false && ($earliest === null || $ts < $earliest)) $earliest = $ts;
            }
            if ($earliest === null) return 0;
            $earliestSql = date('Y-m-d H:i:s', $earliest);
            $rc = ba_table_cols($conn, 'riwayat_pesanan');
            $detailSel = isset($rc['detail']) ? 'r.detail' : 'NULL';
            $notChild = ba_not_child_panel_sql($conn);
            $st = ba_q($conn, "SELECT r.id, r.order_id, r.user_id, r.service_name, r.price, r.quantity, r.created_at, $detailSel AS detail
                               FROM riwayat_pesanan r
                               WHERE LOWER(r.status) = 'selesai' AND r.price > 0 AND r.created_at >= ? AND $notChild
                               ORDER BY r.id ASC LIMIT 5000", 's', $earliestSql);
            $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC);
            $st->close();
            $inserted = 0;
            foreach ($rows as $row) {
                if (ba_is_child_panel_detail($row['detail'] ?? null)) continue;
                $price = (float)$row['price'];
                $markup = ba_order_markup($conn, $row);
                if ($markup <= 0) continue;
                $commission = ba_calc_commission($markup);
                if ($commission <= 0) continue;
                $trxTime = (string)$row['created_at'];
                $trxTs = strtotime($trxTime);
                $svc = mb_substr((string)($row['service_name'] ?? ''), 0, 255);
                foreach ($ambs as $amb) {
                    $joinTs = strtotime($amb['joined_at']);
                    if ($trxTs !== false && $joinTs !== false && $trxTs < $joinTs) continue;
                    $stIns = ba_q($conn, "INSERT IGNORE INTO brand_ambassador_commissions
                        (ambassador_user_id, riwayat_id, order_id, buyer_user_id, service_name, price, commission, trx_created_at)
                        VALUES (?,?,?,?,?,?,?,?)",
                        'iisissds',
                        $amb['id'],
                        (int)$row['id'],
                        (string)$row['order_id'],
                        (int)$row['user_id'],
                        $svc,
                        round($price, 2),
                        $commission,
                        $trxTime
                    );
                    if ($stIns->affected_rows > 0) {
                        $inserted++;
                        // INSERT IGNORE + affected_rows menjadikan sinkronisasi ulang bebas email duplikat.
                        ba_queue_commission_notification($amb['email'] ?? '', $amb['name'] ?? '', $svc, $commission, $trxTime);
                    }
                    $stIns->close();
                }
            }
            return $inserted;
        } catch (Throwable $e) {
            return 0;
        }
    }
}

/** Ringkasan pendapatan & withdraw satu Brand Ambassador. */
if (!function_exists('ba_balance')) {
    function ba_balance($conn, $ambUserId) {
        ba_ensure_schema($conn);
        $uid = (int)$ambUserId;
        $st = ba_q($conn, "SELECT joined_at FROM brand_ambassadors WHERE user_id = ? LIMIT 1", 'i', $uid);
        $jRow = $st->get_result()->fetch_assoc();
        $st->close();

        $st = ba_q($conn, "SELECT COUNT(*) n, COALESCE(SUM(commission), 0) total
                           FROM brand_ambassador_commissions
                           WHERE ambassador_user_id = ?", 'i', $uid);
        $cRow = $st->get_result()->fetch_assoc();
        $st->close();

        $st = ba_q($conn, "SELECT
                COALESCE(SUM(CASE WHEN status = 'proses' THEN amount END), 0) proses,
                COALESCE(SUM(CASE WHEN status = 'sukses' THEN amount END), 0) sukses,
                COALESCE(SUM(status = 'proses'), 0) proses_count
            FROM brand_ambassador_withdrawals
            WHERE user_id = ?", 'i', $uid);
        $wRow = $st->get_result()->fetch_assoc();
        $st->close();

        $earned = round((float)($cRow['total'] ?? 0), 2);
        $proses = round((float)($wRow['proses'] ?? 0), 2);
        $sukses = round((float)($wRow['sukses'] ?? 0), 2);
        $available = round(max(0.0, $earned - $proses - $sukses), 2);
        return [
            'joined_at'          => $jRow['joined_at'] ?? null,
            'total_earned'       => $earned,
            'withdrawn_proses'   => $proses,
            'withdrawn_sukses'   => $sukses,
            'proses_count'       => (int)($wRow['proses_count'] ?? 0),
            'available'          => $available,
            'total_transactions' => (int)($cRow['n'] ?? 0),
            'commission_rate'    => (int)round(BA_COMMISSION_RATE * 100),
            'min_withdraw'       => BA_WD_MIN,
        ];
    }
}

/** Normalisasi baris withdraw untuk respons API. */
if (!function_exists('ba_withdraw_row_public')) {
    function ba_withdraw_row_public($r) {
        $m = strtolower((string)($r['method'] ?? 'dana'));
        $out = [
            'id'             => (int)$r['id'],
            'user_id'        => (int)$r['user_id'],
            'method'         => $m,
            'method_label'   => BA_METHODS[$m] ?? strtoupper($m),
            'account_number' => (string)($r['account_number'] ?? ''),
            'account_name'   => (string)($r['account_name'] ?? ''),
            'amount'         => (float)($r['amount'] ?? 0),
            'status'         => (string)($r['status'] ?? 'proses'),
            'created_at'     => $r['created_at'] ?? null,
            'processed_at'   => $r['processed_at'] ?? null,
        ];
        if (array_key_exists('user_name', $r)) $out['user_name'] = $r['user_name'];
        if (array_key_exists('username', $r)) $out['username'] = $r['username'];
        if (array_key_exists('user_email', $r)) $out['user_email'] = $r['user_email'];
        return $out;
    }
}

/** Ajukan request withdraw baru (transaksi atomik dengan lock baris user). */
if (!function_exists('ba_withdraw_request')) {
    function ba_withdraw_request($conn, $uid, $in) {
        ba_ensure_schema($conn);
        $method = strtolower(trim((string)($in['method'] ?? 'dana')));
        if (!isset(BA_METHODS[$method])) return [false, 'Alamat pembayaran tidak valid. Pilih Dana.', 400];
        $number = preg_replace('/[\s.-]+/', '', (string)($in['account_number'] ?? ''));
        if (preg_match('/^(\+?62)/', $number)) $number = '0' . preg_replace('/^\+?62/', '', $number);
        if (!preg_match('/^08\d{8,12}$/', $number)) return [false, 'Nomor DANA harus nomor HP aktif, contoh 081234567890.', 400];
        $accName = ba_str($in['account_name'] ?? '', 80);
        $amount = floor((float)($in['amount'] ?? 0));
        if ($amount < BA_WD_MIN) return [false, 'Minimal withdraw Rp' . number_format(BA_WD_MIN, 0, ',', '.') . '.', 400];

        $conn->begin_transaction();
        try {
            $st = ba_q($conn, "SELECT id, role FROM users WHERE id = ? FOR UPDATE", 'i', (int)$uid);
            $u = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$u || !ba_is_ambassador($conn, (int)$uid)) {
                $conn->rollback();
                return [false, 'Hanya Brand Ambassador yang dapat mengajukan withdraw.', 403];
            }
            $bal = ba_balance($conn, (int)$uid);
            if ($amount > $bal['available']) {
                $conn->rollback();
                return [false, 'Total pendapatan yang dapat ditarik tidak mencukupi (Rp' . number_format($bal['available'], 0, ',', '.') . ').', 400];
            }
            ba_q($conn, "INSERT INTO brand_ambassador_withdrawals (user_id, method, account_number, account_name, amount, status)
                         VALUES (?, ?, ?, ?, ?, 'proses')", 'isssd', (int)$uid, $method, $number, $accName, $amount)->close();
            $id = (int)$conn->insert_id;
            $conn->commit();
        } catch (Throwable $e) {
            try { $conn->rollback(); } catch (Throwable $e2) { /* abaikan */ }
            return [false, 'Gagal menyimpan permintaan withdraw.', 500];
        }
        $st = ba_q($conn, "SELECT * FROM brand_ambassador_withdrawals WHERE id = ? LIMIT 1", 'i', $id);
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        return [true, $row ? ba_withdraw_row_public($row) : null, 200];
    }
}

/** Ambil daftar member Brand Ambassador untuk admin panel. */
if (!function_exists('ba_admin_members')) {
    function ba_admin_members($conn) {
        ba_ensure_schema($conn);
        $uc = ba_table_cols($conn, 'users');
        $un = isset($uc['username']) ? 'u.username' : 'NULL';
        $st = ba_q($conn, "SELECT u.id, u.name, $un AS username, u.email, ba.joined_at
                           FROM users u
                           LEFT JOIN brand_ambassadors ba ON ba.user_id = u.id
                           WHERE (ba.active = 1 OR (ba.user_id IS NULL AND LOWER(COALESCE(u.role, '')) = 'brand_ambassador'))
                           ORDER BY ba.joined_at DESC, u.id DESC");
        $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC);
        $st->close();
        $out = [];
        foreach ($rows as $r) {
            $uid = (int)$r['id'];
            $bal = ba_balance($conn, $uid);
            $out[] = [
                'id'                 => $uid,
                'name'               => (string)($r['name'] ?? ''),
                'username'           => $r['username'] ?? null,
                'email'              => (string)($r['email'] ?? ''),
                'joined_at'          => $bal['joined_at'] ?? $r['joined_at'] ?? null,
                'total_earned'       => $bal['total_earned'],
                'withdrawn_proses'   => $bal['withdrawn_proses'],
                'withdrawn_sukses'   => $bal['withdrawn_sukses'],
                'available'          => $bal['available'],
                'total_transactions' => $bal['total_transactions'],
            ];
        }
        return $out;
    }
}

/** Buat satu catatan komisi manual untuk Brand Ambassador (tanpa riwayat pesanan). */
if (!function_exists('ba_admin_add_manual_commission')) {
    function ba_admin_add_manual_commission($conn, $adminId, $in) {
        ba_ensure_schema($conn);
        $ambId = (int)($in['ambassador_user_id'] ?? 0);
        if ($ambId <= 0) return [false, 'Pilih Brand Ambassador yang valid.', 400];

        $service = ba_str($in['service_name'] ?? '', 255);
        if ($service === '') return [false, 'Nama layanan wajib diisi.', 400];

        $rawCommission = $in['commission'] ?? null;
        if (!is_numeric($rawCommission)) return [false, 'Nominal komisi tidak valid.', 400];
        $commission = round((float)$rawCommission, 2);
        if (!is_finite($commission) || $commission <= 0 || $commission > 999999999999.99) {
            return [false, 'Komisi harus lebih besar dari Rp0 dan masih dalam batas yang diizinkan.', 400];
        }

        $rawTime = trim((string)($in['trx_created_at'] ?? ''));
        if ($rawTime === '') {
            $trxTime = date('Y-m-d H:i:s');
        } else {
            $rawTime = str_replace('T', ' ', $rawTime);
            if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/', $rawTime)) $rawTime .= ':00';
            if (!preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $rawTime)) {
                return [false, 'Tanggal komisi tidak valid.', 400];
            }
            $dt = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $rawTime);
            $dateErrors = DateTimeImmutable::getLastErrors();
            if (!$dt || ($dateErrors !== false && ($dateErrors['warning_count'] > 0 || $dateErrors['error_count'] > 0))) {
                return [false, 'Tanggal komisi tidak valid.', 400];
            }
            $trxTime = $dt->format('Y-m-d H:i:s');
        }

        $conn->begin_transaction();
        try {
            // Lock user BA agar dua pencatatan manual bersamaan tidak memakai riwayat_id negatif yang sama.
            $st = ba_q($conn, "SELECT id, name, email FROM users WHERE id = ? FOR UPDATE", 'i', $ambId);
            $user = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$user || !ba_is_ambassador($conn, $ambId)) {
                $conn->rollback();
                return [false, 'Brand Ambassador tidak ditemukan atau sudah tidak aktif.', 404];
            }

            $st = ba_q($conn, "SELECT COALESCE(MIN(riwayat_id), 0) AS min_id FROM brand_ambassador_commissions WHERE ambassador_user_id = ?", 'i', $ambId);
            $minRow = $st->get_result()->fetch_assoc();
            $st->close();
            $minId = (int)($minRow['min_id'] ?? 0);
            if ($minId <= -2147483647) {
                $conn->rollback();
                return [false, 'Nomor catatan komisi manual sudah mencapai batas.', 409];
            }
            // riwayat_id negatif dicadangkan untuk baris manual; transaksi riwayat asli memakai ID positif.
            $manualRiwayatId = $minId < 0 ? $minId - 1 : -1;
            $orderId = 'MANUAL-BA-' . $ambId . '-BY-' . (int)$adminId . '-' . bin2hex(random_bytes(8));
            ba_q($conn, "INSERT INTO brand_ambassador_commissions
                (ambassador_user_id, riwayat_id, order_id, buyer_user_id, service_name, price, commission, trx_created_at)
                VALUES (?, ?, ?, 0, ?, 0, ?, ?)",
                'iissds',
                $ambId,
                $manualRiwayatId,
                $orderId,
                $service,
                $commission,
                $trxTime
            )->close();
            $id = (int)$conn->insert_id;
            $conn->commit();
            // Kirim hanya setelah commit berhasil agar transaksi yang rollback tidak mengirim notifikasi.
            ba_queue_commission_notification($user['email'] ?? '', $user['name'] ?? '', $service, $commission, $trxTime);
            return [true, [
                'id' => $id,
                'created_at' => $trxTime,
                'service_name' => $service,
                'commission' => $commission,
            ], 200];
        } catch (Throwable $e) {
            try { $conn->rollback(); } catch (Throwable $e2) { /* abaikan */ }
            return [false, 'Gagal menyimpan komisi manual.', 500];
        }
    }
}

/** Ambil daftar request withdraw Brand Ambassador untuk admin panel. */
if (!function_exists('ba_admin_withdrawals')) {
    function ba_admin_withdrawals($conn, $status = 'all') {
        ba_ensure_schema($conn);
        $uc = ba_table_cols($conn, 'users');
        $un = isset($uc['username']) ? 'u.username' : 'NULL';
        $where = in_array($status, ['proses', 'sukses'], true) ? "WHERE w.status = ?" : '';
        $sql = "SELECT w.*, u.name AS user_name, $un AS username, u.email AS user_email
                FROM brand_ambassador_withdrawals w
                LEFT JOIN users u ON u.id = w.user_id
                $where
                ORDER BY (w.status = 'proses') DESC, w.id DESC LIMIT 500";
        $st = $where !== '' ? ba_q($conn, $sql, 's', $status) : ba_q($conn, $sql);
        $rows = array_map('ba_withdraw_row_public', $st->get_result()->fetch_all(MYSQLI_ASSOC));
        $st->close();

        $counts = ['proses' => 0, 'sukses' => 0];
        $totals = ['proses' => 0.0, 'sukses' => 0.0];
        $res = $conn->query("SELECT status, COUNT(*) n, COALESCE(SUM(amount), 0) s FROM brand_ambassador_withdrawals GROUP BY status");
        while ($res && ($c = $res->fetch_assoc())) {
            $k = (string)$c['status'];
            if (isset($counts[$k])) {
                $counts[$k] = (int)$c['n'];
                $totals[$k] = (float)$c['s'];
            }
        }
        return ['withdrawals' => $rows, 'counts' => $counts, 'totals' => $totals];
    }
}

/** Hitung kelayakan tombol Resign BA (minimal BA_RESIGN_MIN_MONTHS bulan sejak bergabung). */
if (!function_exists('ba_resign_eligibility')) {
    function ba_resign_eligibility($joinedAt) {
        $minMonths = (int)BA_RESIGN_MIN_MONTHS;
        if (!$joinedAt) {
            return [
                'eligible'       => false,
                'min_months'     => $minMonths,
                'joined_at'      => null,
                'eligible_at'    => null,
                'days_remaining' => null,
            ];
        }
        try {
            $joinDt = new DateTimeImmutable((string)$joinedAt);
            $eligibleDt = $joinDt->modify('+' . $minMonths . ' months');
            $now = new DateTimeImmutable('now');
            $eligible = $now >= $eligibleDt;
            $days = $eligible ? 0 : max(1, (int)ceil(($eligibleDt->getTimestamp() - $now->getTimestamp()) / 86400));
            return [
                'eligible'       => $eligible,
                'min_months'     => $minMonths,
                'joined_at'      => $joinDt->format('Y-m-d H:i:s'),
                'eligible_at'    => $eligibleDt->format('Y-m-d H:i:s'),
                'days_remaining' => $days,
            ];
        } catch (Throwable $e) {
            return [
                'eligible'       => false,
                'min_months'     => $minMonths,
                'joined_at'      => (string)$joinedAt,
                'eligible_at'    => null,
                'days_remaining' => null,
            ];
        }
    }
}

/** Sanitasi URL eksternal untuk tautan atau gambar banner BA. */
if (!function_exists('ba_clean_https_url')) {
    function ba_clean_https_url($url) {
        $u = trim((string)$url);
        if ($u === '') return '';
        if (strlen($u) > 500) return null;
        if (!preg_match('#^https?://[^\s<>"]+$#i', $u)) return null;
        return $u;
    }
}

/** Validasi data gambar banner BA: data URL JPEG/PNG/WebP maks ~2 MB, URL https/http, atau path aset bawaan yang diizinkan. */
if (!function_exists('ba_clean_banner_image')) {
    function ba_clean_banner_image($raw) {
        $s = trim((string)$raw);
        if ($s === '') return '';
        if (stripos($s, 'data:image/') === 0) {
            if (!preg_match('#^data:image/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$#i', $s, $m)) {
                return null;
            }
            $mime = strtolower($m[1]) === 'jpg' ? 'jpeg' : strtolower($m[1]);
            $b64 = preg_replace('/\s+/', '', $m[2]);
            $bin = base64_decode($b64, true);
            if ($bin === false || strlen($bin) === 0 || strlen($bin) > 2 * 1024 * 1024) {
                return null;
            }
            return 'data:image/' . $mime . ';base64,' . base64_encode($bin);
        }
        $bundledImages = [
            '/images/ba-adela-juliyanti.png',
            '/images/upgrade-brand-ambassador.png',
        ];
        if (in_array($s, $bundledImages, true)) return $s;
        return ba_clean_https_url($s);
    }
}

/** URL publik ringan untuk gambar banner BA. */
if (!function_exists('ba_banner_public_url')) {
    function ba_banner_public_url($slot, $imageData, $version) {
        $img = trim((string)$imageData);
        if ($img === '') return '';
        if (stripos($img, 'data:image/') === 0) {
            return 'brand_ambassador.php?banner_img=' . rawurlencode((string)$slot) . '&v=' . rawurlencode((string)$version);
        }
        return $img;
    }
}

/** Daftar slot peta posisi gambar BA (admin, user BA sendiri, atau publik aktif). */
if (!function_exists('ba_list_banners')) {
    function ba_list_banners($conn, $opts = []) {
        ba_ensure_schema($conn);
        $onlyAmbId = isset($opts['only_amb_id']) && $opts['only_amb_id'] !== null ? (int)$opts['only_amb_id'] : null;
        $onlyActive = !empty($opts['only_active']);

        $uc = ba_table_cols($conn, 'users');
        $un = isset($uc['username']) ? 'u.username' : 'NULL';
        $sql = "SELECT b.slot, b.ambassador_user_id, b.image_data, b.link_url, b.alt_text,
                       b.version, b.active, b.updated_at,
                       u.name AS ambassador_name, $un AS ambassador_username
                FROM brand_ambassador_banners b
                LEFT JOIN users u ON u.id = b.ambassador_user_id";
        $st = ba_q($conn, $sql);
        $bySlot = [];
        $res = $st->get_result();
        while ($res && ($r = $res->fetch_assoc())) {
            $bySlot[(string)$r['slot']] = $r;
        }
        $st->close();

        $out = [];
        foreach (BA_BANNER_SLOTS as $slot => $meta) {
            $row = $bySlot[$slot] ?? null;
            $hasRow = $row !== null && trim((string)($row['image_data'] ?? '')) !== '';
            $ambId = $row && $row['ambassador_user_id'] !== null ? (int)$row['ambassador_user_id'] : null;
            $isOwned = $onlyAmbId === null || ($hasRow && $ambId === $onlyAmbId);
            $active = $row ? ((int)($row['active'] ?? 0) === 1) : false;

            if ($onlyActive) {
                if (!$hasRow || !$active) continue;
            }

            if ($hasRow && $isOwned) {
                $ver = (string)($row['version'] ?? '');
                if ($ver === '') $ver = substr(md5((string)$row['image_data']), 0, 12);
                $out[] = [
                    'slot'                => $slot,
                    'page'                => $meta['page'],
                    'label'               => $meta['label'],
                    'description'         => $meta['desc'],
                    'installed'           => true,
                    'active'              => $active,
                    'ambassador_user_id'  => $ambId,
                    'ambassador_name'     => (string)($row['ambassador_name'] ?? ''),
                    'ambassador_username' => $row['ambassador_username'] ?? null,
                    'image_url'           => ba_banner_public_url($slot, $row['image_data'], $ver),
                    'is_data_url'         => stripos((string)$row['image_data'], 'data:image/') === 0,
                    'link_url'            => (string)($row['link_url'] ?? ''),
                    'alt_text'            => (string)($row['alt_text'] ?? ''),
                    'version'             => $ver,
                    'updated_at'          => $row['updated_at'] ?? null,
                ];
            } else {
                $out[] = [
                    'slot'                => $slot,
                    'page'                => $meta['page'],
                    'label'               => $meta['label'],
                    'description'         => $meta['desc'],
                    'installed'           => false,
                    'active'              => false,
                    'ambassador_user_id'  => null,
                    'ambassador_name'     => '',
                    'ambassador_username' => null,
                    'image_url'           => '',
                    'is_data_url'         => false,
                    'link_url'            => '',
                    'alt_text'            => '',
                    'version'             => '',
                    'updated_at'          => null,
                ];
            }
        }
        return $out;
    }
}

/** Simpan/perbarui posisi gambar promo BA oleh admin. */
if (!function_exists('ba_save_banner')) {
    function ba_save_banner($conn, $adminId, $in) {
        ba_ensure_schema($conn);
        $slot = trim((string)($in['slot'] ?? ''));
        if (!isset(BA_BANNER_SLOTS[$slot])) {
            return [false, 'Slot posisi gambar tidak valid.', 400];
        }
        $ambId = isset($in['ambassador_user_id']) && (int)$in['ambassador_user_id'] > 0
            ? (int)$in['ambassador_user_id'] : null;
        if ($slot === 'overview_top' && $ambId === null) {
            return [false, 'Pilih pemilik Brand Ambassador agar gambar Overview tampil juga di halaman Brand Ambassador.', 400];
        }
        if ($ambId !== null) {
            $st = ba_q($conn, "SELECT id, role FROM users WHERE id = ? LIMIT 1", 'i', $ambId);
            $u = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$u || !ba_is_ambassador($conn, $ambId)) {
                return [false, 'User Brand Ambassador tidak ditemukan atau tidak aktif.', 400];
            }
        }

        $linkUrl = ba_clean_https_url($in['link_url'] ?? '');
        if ($linkUrl === null) return [false, 'Tautan klik harus diawali https:// atau http:// (maks 500 karakter).', 400];

        $altText = trim((string)($in['alt_text'] ?? ''));
        if (function_exists('mb_substr')) $altText = mb_substr($altText, 0, 160);
        else $altText = substr($altText, 0, 160);

        $active = !isset($in['active']) || !empty($in['active']) ? 1 : 0;

        $existing = null;
        $st = ba_q($conn, "SELECT image_data, version FROM brand_ambassador_banners WHERE slot = ? LIMIT 1", 's', $slot);
        $existing = $st->get_result()->fetch_assoc();
        $st->close();

        $rawImg = array_key_exists('image_data', $in) ? (string)$in['image_data'] : '';
        if (trim($rawImg) !== '') {
            $cleanImg = ba_clean_banner_image($rawImg);
            if ($cleanImg === null) {
                return [false, 'Gambar tidak valid. Gunakan JPEG/PNG/WebP maks 2 MB atau URL https://.', 400];
            }
            $version = substr(md5($cleanImg), 0, 12);
        } elseif ($existing && trim((string)($existing['image_data'] ?? '')) !== '') {
            $cleanImg = (string)$existing['image_data'];
            $version = (string)($existing['version'] ?? substr(md5($cleanImg), 0, 12));
        } else {
            return [false, 'Unggah foto promote atau masukkan URL gambar terlebih dahulu.', 400];
        }

        $aid = (int)$adminId;
        $ambBind = $ambId ?? 0;
        $st = ba_q($conn, "INSERT INTO brand_ambassador_banners
                (slot, ambassador_user_id, image_data, link_url, alt_text, version, active, updated_by)
                VALUES (?, NULLIF(?, 0), ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    ambassador_user_id = VALUES(ambassador_user_id),
                    image_data = VALUES(image_data),
                    link_url = VALUES(link_url),
                    alt_text = VALUES(alt_text),
                    version = VALUES(version),
                    active = VALUES(active),
                    updated_by = VALUES(updated_by)",
            'sissssii', $slot, $ambBind, $cleanImg, $linkUrl, $altText, $version, $active, $aid);
        $st->close();

        $all = ba_list_banners($conn);
        foreach ($all as $item) {
            if ($item['slot'] === $slot) return [true, $item, 200];
        }
        return [true, null, 200];
    }
}

/** Hapus gambar promo BA dari slot tertentu. */
if (!function_exists('ba_delete_banner')) {
    function ba_delete_banner($conn, $slot) {
        ba_ensure_schema($conn);
        $slot = trim((string)$slot);
        if (!isset(BA_BANNER_SLOTS[$slot])) return [false, 'Slot posisi gambar tidak valid.', 400];
        $st = ba_q($conn, "DELETE FROM brand_ambassador_banners WHERE slot = ?", 's', $slot);
        $st->close();
        return [true, ['slot' => $slot], 200];
    }
}

/** Resign Brand Ambassador: wajib >= 3 bulan, hapus permanen komisi, withdraw, foto promote, dan cabut role ke user biasa. */
if (!function_exists('ba_resign')) {
    function ba_resign($conn, $uid) {
        ba_ensure_schema($conn);
        $uid = (int)$uid;
        if ($uid <= 0) return [false, 'User tidak valid.', 400];

        $conn->begin_transaction();
        try {
            $st = ba_q($conn, "SELECT id, role FROM users WHERE id = ? LIMIT 1 FOR UPDATE", 'i', $uid);
            $u = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$u || !ba_is_ambassador($conn, $uid)) {
                $conn->rollback();
                return [false, 'Akun ini bukan Brand Ambassador.', 403];
            }

            $st = ba_q($conn, "SELECT joined_at FROM brand_ambassadors WHERE user_id = ? LIMIT 1 FOR UPDATE", 'i', $uid);
            $jRow = $st->get_result()->fetch_assoc();
            $st->close();
            $elig = ba_resign_eligibility($jRow['joined_at'] ?? null);
            if (!$elig['eligible']) {
                $conn->rollback();
                $days = $elig['days_remaining'];
                $msg = 'Tombol Resign BA baru bisa digunakan setelah minimal 3 bulan menjadi Brand Ambassador.';
                if ($days !== null && $days > 0) {
                    $msg .= ' Sisa waktu: ' . $days . ' hari lagi.';
                }
                return [false, $msg, 403];
            }

            $st = ba_q($conn, "DELETE FROM brand_ambassador_commissions WHERE ambassador_user_id = ?", 'i', $uid);
            $deletedCommissions = $st->affected_rows;
            $st->close();

            $st = ba_q($conn, "DELETE FROM brand_ambassador_withdrawals WHERE user_id = ?", 'i', $uid);
            $deletedWithdrawals = $st->affected_rows;
            $st->close();

            $st = ba_q($conn, "DELETE FROM brand_ambassador_banners WHERE ambassador_user_id = ?", 'i', $uid);
            $deletedBanners = $st->affected_rows;
            $st->close();

            $st = ba_q($conn, "DELETE FROM brand_ambassadors WHERE user_id = ?", 'i', $uid);
            $st->close();

            if (strtolower((string)($u['role'] ?? '')) === BA_ROLE) {
                $st = ba_q($conn, "UPDATE users SET role = 'user' WHERE id = ?", 'i', $uid);
                $st->close();
            }

            $conn->commit();
            return [true, [
                'role'                => strtolower((string)($u['role'] ?? 'user')) === 'admin' ? 'admin' : 'user',
                'is_brand_ambassador' => false,
                'deleted_commissions' => max(0, (int)$deletedCommissions),
                'deleted_withdrawals' => max(0, (int)$deletedWithdrawals),
                'deleted_banners'     => max(0, (int)$deletedBanners),
            ], 200];
        } catch (Throwable $e) {
            $conn->rollback();
            return [false, 'Gagal memproses Resign BA. Coba lagi.', 500];
        }
    }
}
