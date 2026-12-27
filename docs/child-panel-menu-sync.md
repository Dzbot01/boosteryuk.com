# Sinkronisasi tutup menu Admin Utama → Child Panel

## Perilaku
- Di **Admin Utama → Pengaturan Website → Tutup menu & halaman**, setiap sakelar OFF menyimpan ID menu ke `hiddenSideMenuIds` pada baris `site` tabel `site_settings` (`php-api/site_settings.php`).
- Karena `GET /api/site_settings.php` bersifat publik dan dibaca semua host, perubahan itu **otomatis berlaku untuk seluruh Child Panel** tanpa pengaturan per panel.
- Di Child Panel, `SideMenu` menyembunyikan item yang ada di `hiddenSideMenuIds`, dan `HiddenMenuGuard` (`src/components/HiddenMenuGuard.tsx` + `src/lib/hiddenMenu.ts`) **memblokir halaman** yang sesuai bila dibuka lewat tautan langsung — termasuk sub-rute (mis. `/topup/free-fire`) dan seluruh anak bila induk grup ditutup.
- Menu inti **Admin Panel Toko** (`/panel-admin` untuk pemilik panel) sengaja dikecualikan agar pemilik tetap bisa mengelola panelnya.
- Halaman struk (`/s/:slug`, `/struk/:slug`) tidak ikut terblokir.

## Deploy
Tidak ada perubahan PHP / migrasi SQL. Build ulang dan upload `dist/` ke hosting (root & child panel memakai bundle yang sama). Perubahan `hiddenSideMenuIds` tersebar lewat `site_settings.php`; jika Worker menyimpan cache GET 45 detik, tunggu maksimal 45 detik atau purge cache Cloudflare.

## Uji
`node scripts/test-hidden-menu-sync.mjs` — memeriksa pemetaan seluruh ID menu, pemblokiran rute & sub-rute, serta kontrak berbagi pengaturan global.
