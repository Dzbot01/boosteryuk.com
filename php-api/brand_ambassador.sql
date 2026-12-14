-- Fondasi skema Brand Ambassador. BELUM TERHUBUNG: jangan jalankan di produksi
-- sebelum integrasi, migrasi role, rekonsiliasi dan pengujian transaksi selesai.
-- Tidak memakai foreign key ke riwayat_pesanan: riwayat lama dibersihkan otomatis.
-- Kunci bersama wajib diambil FOR UPDATE pada setiap perubahan keanggotaan,
-- status komisi, dan reservasi withdraw agar urutan operasi dapat ditentukan.
CREATE TABLE IF NOT EXISTS ba_mutex (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO ba_mutex (id) VALUES (1);

-- Periode terpisah saat role dicabut dan diberikan lagi; pendapatan lama disimpan.
CREATE TABLE IF NOT EXISTS ba_memberships (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    joined_at DATETIME(6) NOT NULL,
    ended_at DATETIME(6) NULL,
    KEY idx_ba_member_user (user_id, id),
    KEY idx_ba_member_period (joined_at, ended_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Snapshot pesanan yang asal dan jenisnya telah diverifikasi saat pembuatan.
-- Baris lama tanpa asal yang pasti tidak boleh dianggap sebagai root domain.
CREATE TABLE IF NOT EXISTS ba_orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    history_id BIGINT UNSIGNED NOT NULL,
    order_type VARCHAR(16) NOT NULL,
    is_root TINYINT(1) NOT NULL,
    ordered_at DATETIME(6) NOT NULL,
    service_name VARCHAR(255) NOT NULL,
    price DECIMAL(15,2) NOT NULL,
    status VARCHAR(16) NOT NULL,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY uq_ba_history (history_id),
    KEY idx_ba_order_status (status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Satu entri per ambassador dan perubahan status; amount dapat negatif untuk
-- membalikkan komisi. Penambahan dan pembalikan harus dilakukan atomik bersama
-- perubahan status pesanan, bukan dipicu berdasarkan permintaan browser.
CREATE TABLE IF NOT EXISTS ba_commission_ledger (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    ba_order_id BIGINT UNSIGNED NOT NULL,
    membership_id BIGINT UNSIGNED NOT NULL,
    user_id INT NOT NULL,
    revision BIGINT UNSIGNED NOT NULL,
    amount DECIMAL(18,4) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    UNIQUE KEY uq_ba_order_member_revision (ba_order_id, membership_id, revision),
    KEY idx_ba_ledger_user (user_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Transfer DANA dilakukan manual. Permintaan proses dan sukses sama-sama
-- mengurangi saldo tersedia; penanda sukses bukan bukti transfer otomatis.
CREATE TABLE IF NOT EXISTS ba_withdrawals (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    account_number VARCHAR(20) NOT NULL,
    request_key CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    amount DECIMAL(15,0) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'proses',
    created_at DATETIME(6) NOT NULL,
    completed_at DATETIME(6) NULL,
    completed_by INT NULL,
    UNIQUE KEY uq_ba_withdraw_request (user_id, request_key),
    KEY idx_ba_withdraw_user (user_id, id),
    KEY idx_ba_withdraw_status (status, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
