-- Hadiah check-in harian (widget GIF pojok kanan bawah).
-- Backup database dahulu sebelum menjalankan migrasi.
-- user_plus_trials sudah dibuat oleh daily_streak.sql bila Daily Streak pernah dipasang;
-- CREATE TABLE IF NOT EXISTS di bawah menjaga kompatibilitas instalasi baru.
CREATE TABLE IF NOT EXISTS gift_checkin_receipts (
  user_id       INT NOT NULL,
  checkin_date  DATE NOT NULL,
  reward_type   VARCHAR(16) NOT NULL COMMENT 'zonk | balance | trial',
  reward_amount INT NOT NULL DEFAULT 0,
  trial_until   DATETIME NULL COMMENT 'UTC, untuk reward trial',
  converted     TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'trial dikonversi ke saldo karena sudah PLUS',
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, checkin_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_plus_trials (
  user_id    INT NOT NULL PRIMARY KEY,
  started_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
