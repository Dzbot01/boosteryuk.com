-- Brand Ambassador Boosteryuk (opsional — brand_ambassador_lib.php membuat tabel ini otomatis).
-- Hanya berlaku pada transaksi root domain (transaksi child panel tidak dihitung).

CREATE TABLE IF NOT EXISTS brand_ambassadors (
  user_id    INT NOT NULL PRIMARY KEY,
  active     TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 = aktif sebagai BA (status akun tetap user)',
  joined_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS brand_ambassador_commissions (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS brand_ambassador_withdrawals (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS brand_ambassador_banners (
  slot               VARCHAR(40) NOT NULL PRIMARY KEY,
  ambassador_user_id INT NULL,
  image_data         LONGTEXT NULL COMMENT 'data URL gambar (JPEG/PNG/WebP) atau URL https',
  link_url           VARCHAR(500) NULL,
  alt_text           VARCHAR(160) NULL,
  version            VARCHAR(32) NOT NULL DEFAULT '',
  active             TINYINT(1) NOT NULL DEFAULT 1,
  updated_by         INT NULL,
  updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_amb (ambassador_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
