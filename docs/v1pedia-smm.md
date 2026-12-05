# Integrasi katalog tambahan Server 1

## Konfigurasi dan deploy

1. Unggah `v1pedia_lib.php`, `v1pedia_services.php`, `v1pedia_status.php`, `v1pedia_refill.php`, `order.php`, `order_price.php`, `order_status_lib.php`, dan `admin_data.php` ke folder `/api` hosting, bersama frontend yang sudah dibangun. Unggah seluruh file pada rilis yang sama sebelum membuka layanan ke pelanggan.
2. Salin `php-api/v1pedia_config.example.php` menjadi `/api/v1pedia_config.php`, isi API ID, API key, dan secret key **di hosting**. Jangan commit atau memasukkannya ke browser. Bila penyedia memakai daftar IP, daftarkan IP keluar hosting PHP, bukan IP pengunjung.
3. Tabel `users` dan `riwayat_pesanan` harus menggunakan InnoDB agar debit dan riwayat pending dapat dicatat atomik; order V1 ditolak sebelum debit jika syarat ini tidak terpenuhi. MySQL memerlukan izin `CREATE TABLE` untuk tabel `v1pedia_refill_requests` (InnoDB), atau tabel tersebut harus dibuat terlebih dahulu dengan skema pada `v1pedia_refill.php`. Tanpa penyimpanan ini refill ditolak sebelum memanggil provider. Pastikan server dapat POST form-encoded melalui HTTPS ke v1pedia.com.
4. Verifikasi lewat akun uji: kategori, harga, pesanan nominal kecil, status, refill dan status refill. Pantau log server tanpa merekam token/kredensial. Belum ada verifikasi API dan MySQL produksi dalam sandbox.

## Perilaku

- Katalog digabung ke Server 1 hanya bila nama kategori tepat `Mobile Legend Squad Verified` (abaikan kapitalisasi dan spasi di tepi). Layanan `Default` saja yang disertakan: dokumentasi order belum mencakup parameter tipe lain. Layanan lain tetap diabaikan agar pesanan tidak terkirim tanpa data yang dibutuhkan.
- Harga `price` dinormalisasi sesuai jumlah unit `rate` menjadi harga per 1.000, lalu markup yang sama dengan Server 1 diterapkan. Sebelum memotong saldo, server mengambil ulang katalog, memeriksa kategori, ID, batas jumlah dan harga. Kegagalan verifikasi menolak order, tidak menggunakan harga browser.
- ID layanan `V1:<id>` dan ID pesanan `V1-<id>` mencegah bentrok dengan penyedia lain. Status dan refill diarahkan berdasarkan awalan ini; status riwayat otomatis juga memakai provider yang benar. Pengaturan tutup Server 1 tetap berlaku.
- Untuk order, penolakan, timeout, HTTP error, atau respons yang tidak dikenali diperlakukan sebagai hasil **tidak pasti**, karena kontrak respons gagal yang menjamin tidak ada pesanan belum diberikan: tidak dikirim ulang atau dikembalikan otomatis. Pesanan diberi ID `V1-PENDING-...` agar admin merekonsiliasi dengan penyedia sebelum bertindak. Di Data Pesanan admin dapat mengganti ID tersebut dengan ID provider yang sudah diverifikasi; saldo dan status tidak otomatis diubah. Jika tidak ada pesanan, admin perlu mengembalikan saldo secara manual setelah memeriksa.
- Status refill membutuhkan ID refill, bukan ID order. Server memetakan keduanya, membatasi akses ke pemilik atau admin, dan menyimpan slot sebelum mengirim agar permintaan paralel/ambigu tidak mengirim ulang. Status terminal yang telah dicek memungkinkan refill berikutnya. Slot tanpa ID akibat hasil tidak pasti perlu diperiksa admin sebelum ditangani manual; jangan menghapus slot tanpa memastikan di provider.
- URL/parameter, bentuk sukses, dan harga berasal dari dokumentasi pengguna. Pengiriman body form-encoded mengikuti pola integrasi yang ada, tetapi belum diuji langsung ke provider. Pastikan kontrak respons gagal dan perilaku order di provider sebelum mengaktifkan layanan berbayar.

## Log diagnosis katalog (tanpa error tambahan di UI)

Unggah `v1pedia_catalogue_log.php` terbaru ke `/api` (file lainnya harus sudah memakai versi log dari PR #184). Muat ulang halaman utama atau halaman layanan yang memuat katalog Server 1 agar endpoint katalog dipanggil. Endpoint V1 baru dipanggil bila pemuatan katalog Server 1 utama berhasil; halaman admin Data Server tidak memanggil katalog V1. File `v1pedia_catalogue_debug.php` dibuat otomatis di folder `/api` yang sama, bukan di folder `v1pedia-private-logs`. Baca melalui File Manager, jangan ubah isinya. PHP perlu izin membuat dan menulis file di `/api`; jika tidak, log tidak dapat dibuat dan error hanya dicatat ke PHP error log. Log lama di luar document root tidak diubah.

File diawali guard PHP yang mengembalikan 404 saat dieksekusi lewat web. Guard hanya bekerja jika server mengeksekusi `.php` sebagai PHP; bila server atau alias menyajikan source mentah, datanya bisa dibaca publik. Karena itu file hanya boleh menyimpan label dan angka dari daftar aman, bukan rahasia atau respons mentah. Konfirmasikan konfigurasi hosting dan batasi akses folder bila memungkinkan. Jangan menghapus baris pertama guard.

Satu baris JSON mencatat waktu UTC, tahap, kode HTTP/cURL, bentuk respons dan jumlah baris yang lolos/gagal filter. Nama kategori, respons mentah, pesan mentah provider, API ID, key, secret, token, dan input pelanggan tidak dicatat. `kategori_tepat` menghitung nama kategori yang sekarang difilter (`Mobile Legend Squad Verified`); `kategori_legends` menghitung variasi dengan `Legends`, dan `kategori_mirip` adalah indikator kasar. Nama filter **tidak diubah** oleh diagnostik. Bila `tahap=selesai` tetapi `diterima=0`, hitungan filter membantu membedakan kategori, tipe, atau data numerik yang tidak cocok. HTTP 0 bersama `curl_errno` mengarah ke kegagalan koneksi; status HTTP atau bentuk respons lain perlu diperiksa sesuai catatan. Log dipotong otomatis saat mencapai 256 KiB. Setelah diperiksa, file dapat dihapus melalui File Manager; jangan menempatkan salinan tanpa guard di folder publik.

### HTTP 403 dan respons bukan JSON

Log ini berarti server menerima respons HTTP penolakan; itu bukan bukti penyebab spesifik atau bahwa kredensial sudah benar. Versi diagnostik terbaru juga mencatat label tetap dari header dan isi jika ada: `server_cloudflare`, `cf_ray`, `cf_mitigated`, `cf_challenge_body`, `content_type` dan `body_format`. Nilai asli header, ID ray, cookie dan isi respons tidak disimpan. Indikator Cloudflare tidak sendirian membuktikan aturan yang menolak; bila ada `cf_mitigated=challenge` atau tanda challenge, minta pihak V1Pedia memeriksa perlindungan API dan apakah IP keluar hosting harus diizinkan. Jika tidak ada indikator, penyebab masih bisa berasal dari server/proksi atau konfigurasi lain. Jangan menonaktifkan validasi TLS, mengubah kredensial secara coba-coba atau mengulangi order/refill untuk mengatasi 403. Tes hanya pemuatan katalog.


### Uji satu kali format body katalog

Diagnostik ini tidak memperbaiki 403 secara otomatis dan tidak mengganti format request produksi. Upload `v1pedia_catalogue_log.php` dan file sementara `v1pedia_probe.php`, kemudian upload `v1pedia_probe_once.php` ke `/api` sebagai pemicu. File pemicu harus persis seperti di repo. Buka `/api/v1pedia_probe.php` sekali; halaman kosong (HTTP 204) berarti proses tes selesai, bukan berarti katalog berhasil. Script menghapus file pemicu sebelum mengirim dua POST katalog saja: satu form dan satu JSON. Tanpa pemicu, request berikutnya tidak menjalankan tes. Siapa pun yang mengunjungi endpoint ketika pemicu terpasang dapat memulai satu tes, tetapi tidak dapat memilih tujuan/body; upload hanya saat siap dan hapus `v1pedia_probe.php` dan sisa pemicu setelahnya.

Periksa dua baris log `v1pedia_catalogue_debug.php` dengan `percobaan_format=form` dan `percobaan_format=json`. Hanya HTTP/cURL, bentuk respons dan jumlah lolos filter dicatat; kredensial, pesan mentah dan data layanan tidak dicatat. Hasil bergantung pada ketersediaan jaringan dan perlindungan saat itu; bila JSON berhasil dan form gagal, format produksi order/status/refill tetap belum terverifikasi dan tidak boleh otomatis diganti. Jika keduanya 403, format saja tidak menjelaskan penyebab. PHP memerlukan izin menghapus pemicu dan menulis log di `/api`. Jangan unggah template atau menimpa file kredensial hosting.

### Pencatatan Nama Squad dan halaman admin

Form layanan V1Pedia meminta Nama Squad melalui dropdown dengan lima pilihan: RRQ (RRQ Academy), #1 (Nevermind), ig (Imperial Glory), ONIC (Onic Esports), dan TLID (EAM LIQUID). Pilihan lengkap itu
hanya dikirim dari browser ke `order.php` dan disimpan di `detail` pada
`riwayat_pesanan`; permintaan order ke V1Pedia tetap hanya berisi service,
target, dan quantity (selain kredensial server). Pencatatan dilakukan bersama
reservasi saldo dan riwayat sebelum provider dihubungi. Jika kolom `detail` atau
`target` tidak tersedia, atau transaksi InnoDB tidak tersedia, order ditolak
sebelum debit. Order lama tidak memiliki Nama Squad dan tidak muncul di halaman
admin khusus. Kebijakan retensi riwayat yang sudah ada tetap berlaku.

Deploy frontend dan `php-api/order.php` serta `php-api/admin_data.php` sebagai
satu pembaruan. Selama pergantian, tutup sementara order Server 1 di Admin →
Server Panel, lalu buka kembali setelah frontend dan kedua PHP terpasang. File
PHP baru dengan frontend lama akan menolak order V1 tanpa nama squad; file PHP
lama dengan frontend baru belum mencatat nama squad. Jangan mengganti file
konfigurasi atau kredensial. Pastikan `users` dan `riwayat_pesanan` InnoDB serta
kolom `detail` bertipe TEXT dan `target` tersedia; `riwayat_ensure_columns`
mencoba menambah kolom yang belum ada bila hak database memungkinkan. Uji dulu
di lingkungan aman: pengisian dan pencatatan, hak akses admin, serta kegagalan
penyimpanan sebelum order produksi. Pengiriman dan respons provider tidak bisa
dipastikan tanpa uji terkontrol di hosting.
