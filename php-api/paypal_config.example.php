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
 *   PAYPAL_CURRENCY, PAYPAL_IDR_RATE, PAYPAL_SITE_URL
 */
return [
    // sandbox → https://api-m.sandbox.paypal.com · live → https://api-m.paypal.com
    'mode'       => 'sandbox',
    'client_id'  => 'ISI_CLIENT_ID_PAYPAL',
    'secret'     => 'ISI_CLIENT_SECRET_PAYPAL',
    // ID webhook PAYMENT.CAPTURE.COMPLETED (wajib untuk verifikasi signature).
    'webhook_id' => '',
    // PayPal tidak menerima IDR: nominal Rupiah dikonversi ke mata uang ini.
    'currency'   => 'USD',
    // Kurs server: 1 USD = Rp 16.000. Angka ini yang dipakai menghitung tagihan.
    'idr_rate'   => 16000,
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
