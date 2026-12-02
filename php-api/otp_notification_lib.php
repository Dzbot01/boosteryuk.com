<?php
/** Penyimpanan notifikasi OTP, terpisah dari preferensi broadcast. */
function otp_notification_schema($conn) {
    $queries = [
        "CREATE TABLE IF NOT EXISTS otp_notification_devices (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            device_id CHAR(64) NOT NULL, user_id INT NOT NULL, tenant_id INT NOT NULL DEFAULT 0,
            token_hash CHAR(64) NOT NULL, fcm_token VARCHAR(1024) NOT NULL, platform VARCHAR(16) NOT NULL,
            enabled_at DATETIME(6) NOT NULL, updated_at DATETIME NOT NULL,
            UNIQUE KEY uniq_device (device_id), UNIQUE KEY uniq_token (token_hash),
            KEY recipient (user_id, tenant_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS otp_notification_events (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, order_id VARCHAR(40) NOT NULL,
            user_id INT NOT NULL, tenant_id INT NOT NULL DEFAULT 0, occurred_at DATETIME(6) NOT NULL,
            UNIQUE KEY uniq_order (order_id), KEY event_time (occurred_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS otp_notification_deliveries (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, event_id INT UNSIGNED NOT NULL,
            device_id INT UNSIGNED NOT NULL, status VARCHAR(12) NOT NULL DEFAULT 'pending',
            lease CHAR(32) NULL, lease_until DATETIME NULL, attempts INT NOT NULL DEFAULT 0,
            UNIQUE KEY uniq_recipient (event_id, device_id), KEY pending (status, lease_until, id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
        "CREATE TABLE IF NOT EXISTS otp_notification_checks (
            order_id VARCHAR(40) NOT NULL PRIMARY KEY, checked_at DATETIME NOT NULL, KEY checked (checked_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    ];
    foreach ($queries as $sql) if (!$conn->query($sql)) throw new Exception('Tabel notifikasi OTP belum tersedia.');
}

/** Masukkan event hanya bersama transisi sukses yang baru, dalam transaksi caller. */
function otp_notification_event($conn, $o) {
    cp_q($conn, 'INSERT IGNORE INTO otp_notification_events (order_id,user_id,tenant_id,occurred_at) VALUES (?,?,?,NOW(6))', 'sii', $o['order_id'], (int)$o['user_id'], (int)($o['child_panel_id'] ?? 0))->close();
}
