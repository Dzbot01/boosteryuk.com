<?php
/**
 * heleket_config.example.php — template konfigurasi deposit kripto Heleket.
 *
 * SALIN file ini menjadi `heleket_config.php` di folder /api yang sama
 * (JANGAN commit file rahasia itu ke Git), lalu isi dari dashboard Heleket
 * (tab Business -> Merchants -> Settings):
 *
 *   'merchant' => 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',  // Merchant UUID
 *   'api_key'  => 'API KEY PAYMENT (bukan payout)',
 *
 * Heleket memakai DUA key berbeda: key payment untuk menerima uang dan key
 * payout untuk mengirim uang. Deposit di aplikasi ini HANYA memakai key
 * payment. Key tidak pernah dikirim ke browser: signature
 * md5(base64_encode(body) . api_key) dihitung di PHP.
 *
 * Semua nilai juga bisa diisi lewat environment variable (menimpa file):
 *   HELEKET_MERCHANT, HELEKET_API_KEY, HELEKET_CURRENCY, HELEKET_TO_CURRENCY,
 *   HELEKET_NETWORK, HELEKET_IDR_RATE, HELEKET_LIFETIME, HELEKET_SUBTRACT,
 *   HELEKET_SITE_URL, HELEKET_MIN_AMOUNT, HELEKET_MAX_AMOUNT,
 *   HELEKET_TIMEOUT, HELEKET_WEBHOOK_IP
 *
 * ---------------------------------------------------------------
 *  WEBHOOK (lewat Worker Cloudflare — pola sama seperti Tripay/PayPal)
 * ---------------------------------------------------------------
 *  Hosting PHP sering menolak request masuk dari luar, jadi webhook Heleket
 *  diterima Worker lalu diteruskan ke PHP:
 *
 *    url_callback yang didaftarkan/dikirim ke Heleket:
 *      https://app.boosteryuk.com/api/heleket-webhook
 *    Worker meneruskan body apa adanya ke:
 *      https://boosteryuk.com/api/heleket_webhook.php
 *
 *  Verifikasi signature TETAP di PHP (heleket_webhook.php) memakai api_key di
 *  atas, jadi Worker tidak perlu memegang rahasia apa pun dan tidak perlu
 *  di-deploy ulang saat key diganti.
 *
 *  Bila aplikasi dibuka dari child panel (<sub>.boosteryuk.com) atau dari
 *  https://app.boosteryuk.com, url_callback tetap satu: webhook masuk ke
 *  server pusat dan saldo dikreditkan ke akun pemilik invoice.
 *
 *  Catatan: Worker TIDAK dipakai untuk memanggil api.heleket.hk karena header
 *  `sign` butuh MD5, sedangkan WebCrypto di Cloudflare Workers hanya
 *  menyediakan SHA. PHP memanggil Heleket langsung (md5() bawaan).
 *
 *  MEMERIKSA KONFIGURASI (tanpa membuka halaman deposit):
 *    curl -X POST https://app.boosteryuk.com/api/heleket.php \
 *      -H 'Content-Type: application/json' -d '{"action":"ping"}'
 *  Pakai host Worker (app.boosteryuk.com) - curl ke https://boosteryuk.com/api/...
 *  dibalas HTML tantangan anti-bot dari hosting, bukan JSON.
 *  Respon ping memuat: active, server_ip (untuk API allowlist Heleket), dan
 *  diagnosa (file config ada/tidak, kuncinya terbaca/tidak, masih placeholder
 *  atau bukan) plus `message` berisi kesimpulan siap baca. Nilai merchant dan
 *  api_key tidak pernah dikirim ke pemanggil.
 * ---------------------------------------------------------------
 */
return [
    // Kredensial merchant (dashboard Heleket -> Business -> Merchants -> Settings).
    // API key di bawah adalah key PAYMENT; key payout tidak bisa dipakai menerima
    // pembayaran. Merchant juga harus sudah lolos moderasi Heleket.
    //
    // PENTING - IP allowlist: Heleket hanya menerima panggilan API dari IP yang
    // didaftarkan di Settings merchant. Bila API membalas
    // 403 "You are restricted to access the site.", artinya IP keluar hosting
    // belum terdaftar - bukan kredensial yang salah. IP keluar bisa dilihat dari
    // respon action=ping (kunci server_ip) atau dari
    // https://app.boosteryuk.com/api/__source-ip bila dibuka dari server.
    'merchant'   => 'ISI_MERCHANT_UUID_HELEKET',
    'api_key'    => 'ISI_API_KEY_PAYMENT_HELEKET',

    // Endpoint API Heleket (tidak perlu diganti kecuali Heleket mengubah domain).
    'base_url'   => 'https://api.heleket.hk',

    // Mata uang tagihan. Heleket menerima fiat di sini lalu menukarnya ke koin
    // yang dibayar user (to_currency). Nominal Rupiah dikonversi ke mata uang
    // ini dengan idr_rate di bawah.
    'currency'   => 'USD',
    // Koin yang dibayar user. Kosongkan ('') bila ingin user memilih koin sendiri
    // di halaman pembayaran Heleket.
    'to_currency' => 'USDT',
    // Jaringan untuk koin di atas (mis. TRON, BSC, ETH, BTC). Bila to_currency
    // diisi, network sebaiknya diisi juga supaya alamat langsung terbentuk dan
    // user tidak salah jaringan. Kosongkan bila to_currency kosong.
    'network'    => 'TRON',

    // Kurs server: 1 USD = Rp 18.375 (kurs tengah BI/JISDOR 2026, sama dengan
    // yang dipakai deposit PayPal di proyek ini). Angka inilah yang menentukan
    // tagihan kripto dan tampilan ke user, jadi sesuaikan bila kurs berubah.
    'idr_rate'   => 18375,

    // Umur invoice dalam detik (Heleket: min 300, max 43200).
    'lifetime'   => 3600,
    // Persen komisi Heleket yang dibebankan ke pembeli (0 = merchant yang
    // menanggung; 100 = pembeli menanggung seluruhnya).
    'subtract'   => 0,
    // Toleransi kekurangan bayar dalam persen (Heleket: 0-5). 0 = harus persis.
    'accuracy_payment_percent' => 0,
    // Boleh membayar sisanya bila kurang (true) atau invoice langsung final
    // setelah pembayaran pertama (false).
    'is_payment_multiple' => true,
    // Tema halaman pembayaran Heleket: 'dark' | 'light'.
    'theme'      => 'dark',

    // Domain halaman deposit (untuk url_return / url_success / url_callback).
    'site_url'   => 'https://boosteryuk.com',
    // URL Worker yang menerima webhook Heleket (dikirim sebagai url_callback).
    'webhook_url' => 'https://app.boosteryuk.com/api/heleket-webhook',
    // IP pengirim webhook Heleket (dokumen: 31.133.220.8). Kosongkan ('') untuk
    // mematikan pemeriksaan IP dan mengandalkan signature saja.
    'webhook_ip' => '31.133.220.8',

    // Batas nominal deposit dalam Rupiah.
    'min_amount' => 50000,
    'max_amount' => 10000000,
    'timeout'    => 35,
];
