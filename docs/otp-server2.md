# Order Nomor OTP — Pilih Server (Server 1 & Server 2)

Form order OTP memiliki dropdown **Pilih Server** dengan dua opsi: **Server 1** (default, penyedia nomor lama) dan **Server 2 `New`** (SMSCODE API v2, USD). Ganti server mereset pilihan layanan, negara, dan harga agar katalog selalu berasal dari server yang dipilih.

Pembatalan order **Server 2** memiliki **cooldown 5 menit** sejak pembelian: tombol `Batalkan` nonaktif dan menampilkan hitung mundur, serta dicek ulang di server (`age_s < 300` → 409 `S2_CANCEL_COOLDOWN`, tanpa memanggil provider dan tanpa refund). Server 1 tidak terkena cooldown ini.

## Konfigurasi Server 2 (SMSCODE API v2)

1. Buat token di **Account Settings** dashboard SMSCODE (`https://api.smscode.gg/v2`, auth `Authorization: Bearer <token>`).
2. Di hosting `/api/otp_config.php`, isi **hanya di server**:
   ```php
   'server2_api_token' => 'TOKEN_ASLI_DARI_DASHBOARD',
   'server2_base_url'  => 'https://api.smscode.gg/v2',
   'server2_timeout'   => 15,
   ```
   Atau set environment variable `SMSCODE_API_TOKEN` (bisa juga `OTP_SERVER2_TOKEN`). **Jangan** commit token ke Git dan **jangan** kirim token ke browser.
3. Upload `php-api/otp_smscode_lib.php` ke `/api/` **sebelum** `php-api/otp.php`, lalu upload `php-api/admin_data.php` dan ulang `dist/`.
4. Tabel `otp_orders` otomatis mendapat kolom `server TINYINT(1) NOT NULL DEFAULT 1`; order lama tetap Server 1.

## Alur Server 2

- **Katalog**: `GET /catalog/countries`, `GET /catalog/services`, `GET /catalog/products?country_id=...&platform_id=...` — `country_id` dan `platform_id` selalu diambil dari katalog API, tidak di-hardcode. ID `product.id` (tier-slot) dipakai untuk order persis; `catalog_product_id` tidak dipakai.
- **Harga jual**: memakai `price.canonical_amount` (nilai IDR asli di ledger penyedia) lalu rumus markup yang sama dengan Server 1 (markup persen/minimum + pembulatan ke atas + markup child panel). Tidak bergantung pada kurs USD/IDR saat katalog dibaca; bila kurs tidak tersedia (`503 FX_RATE_UNAVAILABLE`), order lama tetap jalan.
- **Beli nomor**: `POST /orders/create` dengan `{"product_id": <int>, "quantity": 1}` dan header `Idempotency-Key: <order_id Boosteryuk>` (aman diulang saat timeout tanpa membuat order ganda). `phone_number` disimpan tanpa tanda `+`, `order.id` disimpan sebagai `activation_id`.
- **Cek kode / timeout**: polling `GET /orders/{id}` → `otp_code` pada status `OTP_RECEIVED`/`COMPLETED` menyelesaikan order & memicu notifikasi OTP yang sudah ada; `CANCELED`/`EXPIRED` atau lewat batas waktu 15 menit → saldo dikembalikan. `otp_code` yang masih `null` tidak dianggap kode.
- **Selesai / batal**: `POST /orders/finish` saat kode diterima; `POST /orders/cancel` saat pembeli membatalkan. Refund saldo user HANYA terjadi bila Server 2 mengonfirmasi `CANCELED` (`CANCEL_TOO_EARLY` → 409 tanpa refund).
- **Webhook SMSCODE tidak wajib** untuk alur ini (polling halaman & cron notifikasi yang sudah ada tetap dipakai). Bila ingin mengaktifkan webhook di dashboard, verifikasi `X-Webhook-Signature: sha256={HMAC-SHA256(body, webhook_secret)}` di endpoint terpisah sebelum mengubah alur.

## Saldo akun khusus admin

Saldo Server 2 (`GET /balance`, menampilkan USD, `canonical_amount` IDR, dan `meta.fx`) **hanya** tersedia lewat `POST /api/admin_data.php {action:'otp_server2_balance'}` setelah `cp_require_admin()` dan hanya domain utama, lalu ditampilkan sebagai kartu **Saldo OTP Server 2** di halaman **My Profit** admin. Tidak ada endpoint saldo provider di `otp.php` dan tidak ada penampilan saldo provider di halaman order OTP user.

## Diagnosa deploy

Buka `https://boosteryuk.com/api/otp.php?action=health` (tanpa login, hanya informasi status, tanpa secret):
- `lib_server2: false` → `otp_smscode_lib.php` belum ada di `/api`; Server 1 tetap berjalan, Server 2 akan memberi pesan "Server 2 belum terpasang".
- `server2: false` → library sudah ada, tetapi `server2_api_token` / `SMSCODE_API_TOKEN` belum diisi.
- Jika halaman OTP masih menampilkan `Server membalas HTTP 500` dan kartu notifikasi gagal menghubungi layanan, cek `otp_log.txt` di `/api` untuk baris `FATAL:` (misalnya `otp_smscode_lib.php` belum ter-upload saat `otp.php` sudah diperbarui).

## Uji

`NODE_PATH=<folder-dependensi-test> node scripts/test-otp-server2.mjs` memeriksa parser PHP, kontrak klien v2, routing server, migrasi kolom, admin-only saldo, dan UI dropdown. Workflow `Uji notifikasi OTP` menjalankan integrasi PHP/MySQL dengan provider tiruan untuk memastikan jalur Server 1 & cron notifikasi tidak berubah.
