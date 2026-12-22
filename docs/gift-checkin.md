# Widget Hadiah Check-in (GIF Pojok Kanan Bawah)

## Perilaku UI
- Widget & modal GIF hadiah tampil di **semua halaman** (dipasang di `Layout.tsx`) **hanya untuk user yang sudah login**; untuk pengunjung belum login widget tidak dirender sama sekali. Pojok kanan bawah, tanpa animasi mengambang naik-turun; dilengkapi label **Check-in**.
- **Default**: separuh objek GIF bersembunyi di tepi kanan layar. **Tidak ada tombol/lencana “SKIP” hijau** setelah check-in.
- **Klik pertama pada GIF** → GIF muncul penuh dengan petunjuk “Klik untuk klaim”.
- **Klik kedua pada GIF** → muncul **modal card floating** yang menampilkan hasil check-in: **ZONK**, **SALDO RP 5**, atau **PLUS TRIAL 24 JAM**.
- **Menutup**: klik di bagian mana saja di luar GIF (mode penuh) atau di luar kartu (saat kartu hadiah terbuka), tombol Selesai, atau Escape → modal tertutup dan GIF **otomatis kembali ke posisi default separuh tersembunyi di sisi layar**.
- **Sudah check-in hari ini**: bila user mengklik GIF lagi untuk check-in ulang pada hari yang sama, kartu menampilkan informasi **“Kamu Sudah Check-in Hari Ini”** beserta ringkasan hadiah hari ini dan waktu check-in berikutnya (WIB), tanpa mengambil hadiah baru. Penanda `already_claimed` dikirim server (PHP & RPC Supabase).
- Belum login → widget & modal tidak ditampilkan; tidak ada hadiah yang dikeluarkan sebelum login.
- Saldo / status Plus di header langsung disegarkan setelah klaim.

## Aturan hadiah (dihitung SERVER, tidak dipercaya dari browser)
| Kondisi | Hadiah |
|---|---|
| **Check-in pertama kali** (semua user) | **PLUS TRIAL 24 Jam** (pasti) |
| Setelahnya · 50% | **Saldo Rp 5**, langsung menambah `users.balance` |
| Setelahnya · 5% | **PLUS TRIAL 24 Jam** |
| Setelahnya · 45% | **ZONK** |
| User **sudah memiliki PLUS** (permanen / EXTRA / trial aktif) dan mendapat slot trial | **Dikonversi menjadi Saldo Rp 5** |

- Satu klaim per akun per **tanggal WIB (Asia/Jakarta)**. `gift_checkin_receipts` dengan PK `(user_id, checkin_date)` + `SELECT ... FOR UPDATE` menjamin idempotensi: klik ulang, refresh, atau dua tab tidak memberi hadiah kedua.
- **PLUS TRIAL 24 Jam** memakai tabel `user_plus_trials` yang sama dengan Daily Streak. `plus_trial_lib.php` → `order_price.php` dan `plan_upgrade.php` mengenali trial ini, sehingga user mendapat **akses & harga termurah yang sama seperti PLUS PERMANENT** selama 24 jam. Tidak mengubah `users.plus_active` permanen dan tidak perlu cron untuk kedaluwarsa.
- Saldo Rp 5 di-`UPDATE users SET balance = balance + 5` dalam transaksi yang sama dengan pencatatan receipt.

## Deployment backend

### Opsi A — Hosting PHP (utama)
1. Backup database, lalu jalankan `php-api/gift_checkin.sql` (atau `CREATE TABLE IF NOT EXISTS` di endpoint akan membuatnya otomatis).
2. Upload ke `/api`:
   - **baru** `gift_checkin.php`
   - **pastikan ada** `configdb.php`, `child_panel_lib.php`, `plus_trial_lib.php`
3. Build & upload `dist/` (`npm ci && npm run build`).

### Opsi B — Supabase (fallback otomatis bila `/api/gift_checkin.php` belum terpasang)
- Migration: `gift_checkin_receipts`, `user_plus_trials`, dan RPC atomik `gift_checkin_action(token, action)`.
- Edge Function: `gift-checkin` (`verify_jwt = false`), memanggil RPC memakai `SUPABASE_SERVICE_ROLE_KEY`.
- Frontend memanggil PHP lebih dulu; bila endpoint PHP belum ada (404/HTML/network), otomatis mencoba Edge Function Supabase dengan aturan & token sesi yang sama.

## Berkas terkait
- `src/assets/gift-checkin.gif` — animasi dari lampiran user (dioptimasi 400×225, transparansi dipertahankan).
- `src/components/GiftCheckinWidget.tsx` — widget + kartu hadiah floating.
- `src/services/giftCheckinApi.ts` — klien API + fallback.
- `php-api/gift_checkin.php`, `php-api/gift_checkin.sql` — backend PHP/MySQL.
- `scripts/test-gift-checkin.mjs` — uji sumber & logika undian.
