# Push notification Android dan web

## Deployment

1. Deploy `php-api/push.php` ke `/api/push.php` pada server utama. Endpoint memakai `configdb.php`, `child_panel_lib.php`, dan database sesi yang sama dengan endpoint lain. Akun database perlu izin membuat tabel `push_devices` (atau buat tabel terlebih dahulu dengan SQL di bawah). PHP membutuhkan ekstensi mysqli, mbstring, OpenSSL dan cURL, serta koneksi HTTPS keluar ke `oauth2.googleapis.com` dan `fcm.googleapis.com`.
2. Buat **service account** Firebase/Google Cloud yang memiliki izin mengirim Firebase Cloud Messaging. Simpan file kunci JSON-nya di luar web root, dengan izin baca hanya untuk pengguna PHP. Atur environment variable `FIREBASE_SERVICE_ACCOUNT_FILE` ke path absolut file itu. Restart/reload PHP bila diperlukan. **Jangan commit kunci ini atau kirim ke frontend.** `android/app/google-services.json` hanya konfigurasi klien Android dan tidak bisa dipakai sebagai kredensial untuk mengirim pesan.
3. Deploy build web dan build APK baru (`npm ci && npm run build && npx cap sync android`, lalu `cd android && ./gradlew assembleDebug`). Aplikasi memerlukan Android 7.0 (API 24) atau lebih baru karena Firebase SDK yang digunakan. `google-services.json` yang disertakan berasal dari lampiran, untuk package `com.boosteryuk.app`. APK lama di `apk/` tidak berubah sampai APK baru dibangun dan didistribusikan.
4. Login di web atau aplikasi, buka Profil → Notifikasi dan izinkan notifikasi bila diminta. Preferensi perangkat default aktif, tetapi izin sistem **tidak** dapat diberikan otomatis. Di browser gunakan HTTPS dan browser yang mendukung service worker/FCM. Android 13+ perlu izin sistem. Token lama pada layanan broadcast pihak ketiga tidak otomatis dipindahkan; perangkat harus mendaftar ulang.
5. Di Admin → Broadcast, muat perangkat dan kirim uji ke satu browser dan satu Android; uji ketika aplikasi foreground, background dan tertutup. Angka sukses berarti FCM menerima permintaan, bukan bukti perangkat menampilkan pesan. URL gambar opsional harus HTTPS publik. Token tidak ditampilkan kepada admin; pengiriman diperiksa oleh backend menggunakan sesi dan role admin database.

Jika konfigurasi sender belum ada, endpoint mengembalikan kesalahan 503, bukan sukses palsu. Halaman broadcast mengirim dalam batch kecil agar tidak membebani batas waktu PHP. Gagal dan perangkat yang belum diproses dilaporkan terpisah. Mencabut preferensi pada perangkat menghapus pendaftaran dari server; ketika logout penghapusan dilakukan secara best-effort sehingga koneksi jaringan tetap diperlukan. Child panel tidak menggunakan daftar broadcast root.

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
```

## Gambar dan splash Android

Aset yang disertakan di APK tetap dimuat secara lokal. Jika file gambar pada origin `boosteryuk.com` tidak ada dalam bundle, WebView mencoba mengambilnya melalui HTTPS dari host utama; gambar dari sumber lain tetap memerlukan koneksi dan harus diizinkan oleh sumbernya. Splash memakai `public/app-splash.html` dari lampiran, tanpa tombol putar ulang, hanya dalam aplikasi native.
