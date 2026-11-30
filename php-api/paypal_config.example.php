<?php
/**
 * paypal_config.example.php — template konfigurasi deposit PayPal.
 *
 * SALIN file ini menjadi `paypal_config.php` di folder /api yang sama
 * (JANGAN commit file rahasia itu ke Git), lalu isi kredensial REST API
 * dari https://developer.paypal.com/dashboard/applications:
 *
 *   'client_id' => 'AQ...',          // Client ID
 *   'secret'    => 'EK...',          // Secret
 *
 * Kredensial SANDBOX tidak berlaku di LIVE dan sebaliknya — buat app
 * terpisah untuk tiap mode. Secret hanya dibaca PHP; browser tidak
 * pernah melihatnya (OAuth2 client-credentials berjalan di server).
 *
 * Semua nilai juga bisa diisi lewat environment variable (menimpa file):
 *   PAYPAL_MODE, PAYPAL_CLIENT_ID, PAYPAL_SECRET, PAYPAL_WEBHOOK_ID,
 *   PAYPAL_CURRENCY, PAYPAL_IDR_RATE, PAYPAL_SITE_URL,
 *   PAYPAL_WORKER_URL, PAYPAL_WORKER_KEY
 *
 * ---------------------------------------------------------------
 *  DUA CARA PAKAI (pilih salah satu)
 * ---------------------------------------------------------------
 *  A. LEWAT WORKER CLOUDFLARE (disarankan — pola sama seperti Tripay)
 *     Kredensial disimpan sebagai secret Worker, OAuth2 dijalankan dari edge
 *     Cloudflare, jadi hosting yang memblokir koneksi keluar ke PayPal (401 /
 *     timeout) tidak lagi menentukan. Isi di file ini HANYA `worker_key`:
 *
 *       wrangler secret put PAYPAL_CLIENT_ID
 *       wrangler secret put PAYPAL_SECRET
 *       wrangler secret put PAYPAL_MODE          # sandbox | live
 *       wrangler secret put PAYPAL_GATEWAY_KEY   # samakan dengan worker_key
 *       wrangler deploy
 *
 *     Endpoint Worker:
 *       internal (PHP) : https://app.boosteryuk.com/api/paypal/{create,order,capture,capture-status,verify-webhook,ping}
 *       webhook PayPal : https://app.boosteryuk.com/api/paypal-webhook  (didaftarkan
 *                        di dashboard PayPal; Worker meneruskan ke paypal_webhook.php)
 *
 *  B. LANGSUNG DARI PHP (tanpa Worker)
 *     Biarkan `worker_key` KOSONG lalu isi client_id + secret di bawah ini.
 *     Webhook didaftarkan langsung ke https://<domain>/api/paypal_webhook.php.
 * ---------------------------------------------------------------
 */
return [
    // sandbox → https://api-m.sandbox.paypal.com · live → https://api-m.paypal.com
    // Cara A (Worker): kosongkan client_id/secret, isi worker_key saja.
    // Cara B (langsung): isi client_id/secret, kosongkan worker_key.
    'mode'       => 'sandbox',
    'client_id'  => 'ISI_CLIENT_ID_PAYPAL',
    'secret'     => 'ISI_CLIENT_SECRET_PAYPAL',
    'worker_url' => 'https://app.boosteryuk.com/api/paypal',
    'worker_key' => '',
    // ID webhook PAYMENT.CAPTURE.COMPLETED (wajib untuk verifikasi signature).
    // Bila memakai Worker, daftarkan webhook ke .../api/paypal-webhook.
    'webhook_id' => '',
    // PayPal tidak menerima IDR: nominal Rupiah dikonversi ke mata uang ini.
    'currency'   => 'USD',
    // Kurs server: 1 USD = Rp 18.375 (kurs tengah BI / JISDOR terbaru 2026,
    // per 30 November 2026; bergerak di kisaran Rp 18.200 - Rp 18.400).
    // Angka inilah yang dipakai menghitung tagihan PayPal dan ditampilkan ke user,
    // jadi sesuaikan bila kurs berubah (atau override lewat env PAYPAL_IDR_RATE).
    'idr_rate'   => 18375,
    'brand_name' => 'boosteryuk.com',
    // Domain halaman /deposit/PAYPAL untuk return_url & cancel_url.
    // Kosong = memakai host permintaan (tidak disarankan di belakang proxy).
    'site_url'   => 'https://boosteryuk.com',
    // Detik waktu tunggu order sebelum ditandai kedaluwarsa di aplikasi.
    'order_ttl'  => 1800,
    'min_amount' => 50000,
    'max_amount' => 10000000,
    'timeout'    => 35,
];
