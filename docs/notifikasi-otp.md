# Notifikasi kode OTP

Switch di halaman Order Nomor berlaku untuk akun, perangkat, dan panel yang sedang dibuka; default mati. Pendaftaran OTP terpisah dari broadcast umum. Browser atau Android tetap harus memberikan izin sistem. Saat kode benar-benar diterima, event dibuat bersama transisi order selesai dalam transaksi yang sama. Worker terjadwal memeriksa order `menunggu` yang memiliki perangkat aktif, tanpa membatalkan order atau melakukan refund. Ia juga memproses event yang dibuat polling halaman, sehingga kode yang ditemukan saat halaman terbuka tetap masuk antrean. Notifikasi hanya menyatakan kode telah diterima, tanpa nomor, kode atau isi SMS.

Worker `boosteryuk-com` memanggil `otp_notifications.php` lewat proxy dan pengaman 429 yang sudah ada. PHP memvalidasi kunci gateway bersama sebelum mengembalikan token FCM kepada Worker; tidak ada token pada respons pengaturan browser. Event dan penerima memiliki kunci unik, serta lease tiga menit untuk pemulihan bila Worker terputus. Firebase mengirim pesan per perangkat. Hanya token yang benar-benar `UNREGISTERED` dihapus, dengan pemeriksaan hash supaya token yang sudah diganti tidak ikut terhapus. Jika Firebase menerima pesan tetapi respons atau ack hilang, retry dapat menghasilkan duplikat; konfirmasi Firebase bukan bukti notifikasi terlihat. Mematikan switch mencegah pengambilan antrean berikutnya, tetapi tidak dapat menarik pesan yang sudah dalam perjalanan. Logout menghapus pendaftaran secara best-effort dan memerlukan jaringan.

## Pemasangan

1. **Sebelum deploy UI/Worker**, unggah ketiga file berikut ke folder `/api` pada hosting PHP, bersama `configdb.php` dan `child_panel_lib.php` yang sudah ada:
   - **Pertama** `php-api/otp_notification_lib.php` → `/api/otp_notification_lib.php`
   - **Kedua** `php-api/otp_smscode_lib.php` → `/api/otp_smscode_lib.php` (klien Server 2)
   - **Ketiga** `php-api/otp.php` → `/api/otp.php`
   - **Keempat** `php-api/otp_notifications.php` → `/api/otp_notifications.php`

   Urutan ini penting: `otp.php` baru memerlukan kedua file library. Jangan menimpa `configdb.php`, `otp_config.php`, `push_config.php`, kredensial, atau file database. Server memerlukan ekstensi `mysqli`, `mbstring`, `curl`, akses provider OTP keluar, serta izin database `CREATE`, `SELECT`, `INSERT`, `UPDATE`, dan `DELETE`. Tabel `otp_notification_devices`, `otp_notification_events`, `otp_notification_deliveries`, dan `otp_notification_checks` dibuat otomatis. Jika pembuatan tabel gagal, order tetap berusaha diselesaikan tetapi event notifikasi dapat hilang.
2. Worker menggunakan secret yang **sudah dipakai broadcast**: `PUSH_GATEWAY_KEY` dan `FIREBASE_SERVICE_ACCOUNT_JSON`; PHP menggunakan `PUSH_WORKER_KEY` atau `worker_key` dari `push_config.php` yang sama dengan `PUSH_GATEWAY_KEY`. Lihat `docs/push-notifications.md`. Jangan mengganti secret yang sudah valid dan jangan mengirim kredensial ke chat. Worker dan PHP harus memakai kunci yang sama.
3. Build dan deploy Worker `boosteryuk-com` dengan `wrangler.jsonc` terbaru; konfirmasi di Cloudflare bahwa Cron Trigger `* * * * *` terpasang pada Worker dan environment yang benar. Build UI Cloudflare setelah merge. Secret Worker tetap dipertahankan. Jika deployment otomatis hanya membangun aset statis dan tidak men-deploy Worker/trigger, deploy Worker secara terpisah.
4. Untuk child panel yang mem-proxy aset dari hosting PHP, pastikan file `public/firebase-messaging-sw.js` hasil repo tersedia sebagai `/firebase-messaging-sw.js` pada host asal yang diproxy, dan URL `https://<panel>.boosteryuk.com/firebase-messaging-sw.js` merespons JavaScript (bukan HTML challenge atau SPA fallback). Service worker harus berada pada origin child panel dan dilayani lewat HTTPS. Bila hosting child panel memakai origin berbeda, letakkan file ini pada origin tersebut tanpa mengubah konfigurasi tenant yang ada.
5. Android membutuhkan APK baru yang memuat UI ini; build dan distribusikan melalui alur rilis aplikasi yang sudah ada. Di Android, switch memakai izin sistem dan token FCM native, bukan service worker browser. Pengaturan OTP tetap terpisah dari switch broadcast di profil; jika token berganti saat aplikasi aktif, perangkat terdaftar diperbarui tanpa menyalakan switch. Saat aplikasi kembali aktif, token diperiksa ulang jika OTP sebelumnya diaktifkan. Web memerlukan browser yang mendukung FCM dan izin notifikasi; iOS/iPadOS memerlukan web app yang dipasang ke layar utama dan versi sistem yang mendukung web push.

## Uji setelah deploy

1. Login dengan dua akun dan aktifkan switch pada perangkat pertama. Pastikan default perangkat lain off. Aktifkan juga pada satu child panel dan pastikan logo serta statusnya sesuai panel tersebut. Uji izin ditolak dan mematikan switch.
2. Buat nomor OTP root dan child, aktifkan switch sebelum kode masuk, lalu tutup halaman/aplikasi; minta kode dan tunggu. Verifikasi hanya perangkat untuk akun dan panel yang tepat menerima notifikasi, tanpa kode pada layar terkunci. Ulangi dengan halaman terbuka.
3. Matikan switch sebelum kode masuk dan pastikan perangkat tersebut tidak menerima pesan. Uji pembatalan dan timeout sesuai alur lama, serta pastikan saldo dan riwayat benar. Uji pula logout saat ada jaringan.
4. Periksa event cron dan secret di Cloudflare bila tidak ada notifikasi; periksa izin browser/perangkat dan URL service worker child. Lingkungan hosting dapat membatasi request 429; selama blokir Worker menahan request dan mencoba lagi pada jadwal berikutnya.

Cron berjalan sekitar satu menit dan memproses maksimal 12 pemeriksaan order serta 20 notifikasi per putaran, dalam empat batch, untuk membatasi beban hosting. Dengan antrean padat, gangguan provider/hosting/FCM, atau pembatasan 429, notifikasi bisa tertunda atau kode terlewat setelah masa tunggu order berakhir. Event dipertahankan maksimal satu hari. Android yang di-force-stop, perangkat offline, kebijakan baterai, atau browser/sistem operasi tertentu dapat menunda atau mencegah pengiriman. Tidak ada jaminan notifikasi instan maupun berhasil sampai ke perangkat.

## Uji pengembangan

- `NODE_PATH=<folder-dependensi-test> node scripts/test-otp-notifications.mjs`: card, kontrak, Worker dan Firebase tiruan (memerlukan `jsdom` dan `php-parser`).
- `NODE_PATH=<folder-dependensi-test> node scripts/test-otp-native-push.mjs`: card Android, izin, registrasi token native dan perubahan token dengan plugin/server tiruan (memerlukan `jsdom`).
- Workflow `Uji notifikasi OTP`: menjalankan PHP nyata dengan MySQL dan provider OTP tiruan. Uji ini tidak menggantikan pengujian pada hosting, domain child, Firebase, browser, dan Android produksi.
