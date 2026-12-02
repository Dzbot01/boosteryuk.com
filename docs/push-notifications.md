# Push notification Android dan web melalui Cloudflare Worker

## Alur dan keamanan

Browser atau aplikasi mendaftarkan perangkat ke `/api/push.php` di server PHP. PHP tetap menyimpan token perangkat di MySQL dan memeriksa sesi serta role admin sebelum mengirim broadcast. PHP kemudian memanggil endpoint internal `https://app.boosteryuk.com/api/push-gateway` menggunakan kunci bersama. Worker memegang service account Firebase, menandatangani OAuth JWT dan mengirim ke Firebase Cloud Messaging HTTP v1. Service account **tidak** dikirim ke PHP, browser, atau aplikasi.

Endpoint gateway dapat diakses melalui internet tetapi menolak permintaan tanpa kunci bersama yang benar. Gunakan kunci acak 32 byte (64 karakter hex kecil), berbeda dari semua kunci lain. Jangan letakkan kunci bersama, service account JSON, OAuth token, atau FCM token di Git, frontend, log, atau chat. Lindungi juga backup database dan konfigurasi PHP, karena database menyimpan token FCM.

## Deployment

1. Pada Firebase/Google Cloud proyek **boosteryuk**, aktifkan Firebase Cloud Messaging API dan buat service account yang diizinkan mengirim pesan. Gunakan **service account key JSON**, bukan `android/app/google-services.json`: yang terakhir hanyalah konfigurasi klien dan tidak memiliki private key pengirim. Hindari membuat key tambahan jika sudah ada key yang aman.
2. Simpan dua **secret Worker** pada Worker `boosteryuk-com`, bukan sebagai plaintext variable atau di repository:
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: isi lengkap JSON service account untuk proyek `boosteryuk`.
   - `PUSH_GATEWAY_KEY`: kunci acak 64 karakter hex kecil; nilainya harus sama dengan konfigurasi PHP.

   Contoh di mesin tepercaya yang sudah memiliki akses Cloudflare/Wrangler (jangan kirim file atau output perintah ke orang lain):

   ```sh
   umask 077
   KEY_FILE="$(mktemp "${TMPDIR:-/tmp}/push-gateway.XXXXXX")"
   openssl rand -hex 32 > "$KEY_FILE"
   npx wrangler secret put PUSH_GATEWAY_KEY < "$KEY_FILE"
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON < /path/private/service-account.json
   # Setelah kunci yang sama tersimpan di PHP, hapus file sementara:
   # rm -f "$KEY_FILE"
   ```

   Salin kunci yang sama dengan aman ke konfigurasi PHP pada langkah 5; hapus file sementara setelahnya. Jangan menaruh file sementara di folder proyek, folder publik, atau backup tak terlindungi. Secret dapat juga diisi lewat Cloudflare Dashboard → Worker `boosteryuk-com` → Settings → Variables and Secrets, dengan tipe **Secret**. Jika pembuatan service-account key dinonaktifkan oleh kebijakan organisasi, administrator Google Cloud perlu membantu menyediakan kredensial yang diizinkan.
3. Build dan deploy Worker terbaru dari `worker/app-api-proxy.js` beserta `worker/firebase-gateway.js` (konfigurasi `wrangler.jsonc`). Pastikan domain `app.boosteryuk.com` menjalankan Worker tersebut dan route `/api/push-gateway` masuk ke Worker. Pasang secret pada environment yang sama dengan deployment. Jangan mengganti atau menghapus secret Worker lain.
4. Upload `php-api/push.php` terbaru ke `/api/push.php` di server PHP, di folder yang sama dengan `configdb.php` dan `child_panel_lib.php`. PHP perlu `mysqli`, `mbstring`, `curl` dan koneksi HTTPS keluar ke `app.boosteryuk.com`. Akun database perlu izin membuat tabel `push_devices` atau jalankan SQL di bawah secara manual.
5. Konfigurasikan **hanya kunci bersama**, bukan JSON Firebase, di PHP:
   - Pilihan utama: environment variable `PUSH_WORKER_KEY` berisi nilai yang sama dengan Worker secret `PUSH_GATEWAY_KEY`.
   - Atau salin `php-api/push_config.example.php` ke lokasi privat di luar web root, isi `worker_key`, dan atur environment variable `PUSH_CONFIG_FILE` ke path absolut file tersebut. Batasi izin file agar hanya proses PHP dapat membacanya.
   - Jika hosting tidak mendukung environment variable, ubah nilai fallback `$configPath` di `push.php` menjadi path absolut file konfigurasi privat. Sebagai alternatif terakhir, PHP mencari `push_config.php` di folder `/api`; jika digunakan, pastikan server selalu mengeksekusi PHP dan file tidak bisa diunduh sebagai source. Guard di contoh mengembalikan 404 saat dibuka langsung, tetapi tidak melindungi jika server salah dikonfigurasi untuk menyajikan source PHP. File `php-api/push_config.php` diabaikan Git; jangan commit konfigurasi riil meskipun disimpan di lokasi lain.
6. Deploy web terbaru dan distribusikan APK baru bila perangkat masih menggunakan versi lama. APK terbaru membutuhkan Android 7.0 (API 24) atau lebih baru. Jika APK disebarkan lewat MediaFire, unggah APK terbaru ke sana secara terpisah.
7. Login di browser dan Android, buka **Profil → Notifikasi**, dan berikan izin sistem bila diminta. Preferensi aktif secara bawaan tidak berarti izin sistem otomatis diberikan. Web membutuhkan HTTPS dan browser yang mendukung service worker/FCM. Token di sistem broadcast lama tidak dimigrasikan otomatis; perangkat harus mendaftar ulang.
8. Login sebagai admin, buka **Admin → Broadcast**, muat perangkat, dan kirim tes ke satu browser dan satu Android. Uji saat aplikasi foreground, background, dan tertutup. Gambar bisa dipilih dari perangkat (JPG/PNG/WebP maksimal 1 MB) atau memakai URL HTTPS publik. Unggahan disimpan dalam tabel `push_images`, dapat diakses publik melalui URL acak selama 31 hari, lalu dihapus saat unggahan berikutnya. Jangan gunakan gambar rahasia. Angka sukses berarti Firebase menerima permintaan, **bukan** bukti notifikasi tampil di perangkat.

Jika Worker atau kunci belum terpasang, broadcast gagal dengan pesan konfigurasi; PHP tidak lagi mencoba menggunakan `FIREBASE_SERVICE_ACCOUNT_FILE`. Gagal/timeout dapat terjadi setelah sebagian pesan diterima Firebase; periksa sebelum mengirim ulang agar tidak duplikat. PHP menghapus token hanya untuk jawaban FCM `UNREGISTERED`, dan hanya jika token tidak berubah saat pengiriman. Mencabut preferensi menghapus pendaftaran di server; saat logout penghapusan best-effort dan memerlukan jaringan. Child panel tidak menggunakan daftar broadcast root.

## Tabel opsional

```sql
CREATE TABLE IF NOT EXISTS push_devices (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  device_id CHAR(64) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  fcm_token VARCHAR(1024) NOT NULL,
  platform VARCHAR(16) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY device_id (device_id),
  UNIQUE KEY token_hash (token_hash),
  KEY user_id (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS push_images (
  image_id CHAR(32) NOT NULL PRIMARY KEY,
  mime VARCHAR(32) NOT NULL,
  image_data MEDIUMTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

Tabel gambar dibuat otomatis saat admin mengunggah gambar; jika akun database tidak memiliki izin `CREATE`, jalankan SQL di atas melalui pengelola database. Akses publik URL gambar melalui `app.boosteryuk.com` perlu diuji dari luar agar Firebase dapat mengambilnya. Penghapusan gambar kedaluwarsa dilakukan saat unggahan berikutnya.

## Validasi

`node scripts/test-worker-firebase.mjs` menguji autentikasi gateway, validasi payload, tanda tangan JWT, hasil parsial dan penanganan secret dengan Google/FCM tiruan. `node scripts/test-push-contract.mjs` memeriksa kontrak integrasi. Pengiriman nyata, permission, deployment Worker dan koneksi dari hosting PHP tetap perlu diuji pada infrastruktur produksi.

## Gambar dan splash Android

Aset yang disertakan di APK tetap dimuat secara lokal. Jika file gambar pada origin `boosteryuk.com` tidak ada dalam bundle, WebView mencoba mengambilnya melalui HTTPS dari host utama. Gambar publik slider, hero, dan child panel dari endpoint PHP dialihkan secara terbatas ke Worker `app.boosteryuk.com`; parameter lain tidak diteruskan. Gambar dari sumber lain tetap memerlukan koneksi dan harus diizinkan oleh sumbernya. Splash memakai `public/app-splash.html` dari lampiran, tanpa tombol putar ulang, hanya dalam aplikasi native.
