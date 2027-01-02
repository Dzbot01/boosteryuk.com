<?php
/**
 * emeterai_config.example.php — template koneksi PHP → Worker e-Meterai Resmi.ID.
 *
 * SALIN menjadi `emeterai_config.php` di folder /api yang sama
 * (JANGAN commit file rahasia itu ke Git), lalu isi worker_key.
 * Kunci API Resmi.ID (dk_live_... / dk_test_...) TIDAK diisi di sini:
 * semua kunci disimpan sebagai Worker Secret melalui `wrangler secret put`.
 *
 *   wrangler secret put RESMI_API_KEY_LIVE       # dk_live_... (Rp10.500/meterai)
 *   wrangler secret put RESMI_API_KEY_TEST       # dk_test_... (gratis, hanya admin panel)
 *   wrangler secret put RESMI_GATEWAY_KEY        # samakan dengan worker_key
 *   wrangler secret put RESMI_TEST_GATEWAY_KEY   # samakan dengan test_worker_key (admin saja)
 *   wrangler secret put RESMI_WEBHOOK_SECRET     # rahasia X-Resmi-Signature
 *   wrangler deploy
 *
 * Webhook Resmi.ID didaftarkan ke:
 *   https://app.boosteryuk.com/api/emeterai-webhook
 * (Worker memverifikasi HMAC-SHA256 dari body mentah lalu meneruskan ke
 *  /api/emeterai_webhook.php untuk dicatat secara idempoten.)
 *
 * Semua nilai juga bisa diisi lewat environment variable (menimpa file):
 *   RESMI_WORKER_URL, RESMI_WORKER_KEY, RESMI_TEST_WORKER_KEY, RESMI_DOCUMENT_TYPE
 *
 * document_type HARUS persis salah satu nama dari GET /emeterai/document-types
 * (daftar resmi Peruri). Ambil sekali lalu simpan di sini.
 */
return [
    'worker_url'       => 'https://app.boosteryuk.com/api/emeterai',
    'worker_key'       => '',              // = RESMI_GATEWAY_KEY (mode live)
    'test_worker_key'  => '',              // = RESMI_TEST_GATEWAY_KEY (hanya admin test)
    'document_type'    => 'Surat Pernyataan',
    'corner'           => 'bottom_right',
    'page'             => 1,
    'timeout'          => 55,
];
