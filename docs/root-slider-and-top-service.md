# Root slider editor, Server 1 label, Top Service

## Root admin → Pengaturan Website → Image Slider

Tiga slide bawaan tetap ada dan dapat diganti atau direset. Admin dapat menambahkan sampai tiga gambar lagi, sehingga maksimal enam slide; gambar tambahan juga dapat diganti atau dihapus. Format JPG/PNG/WebP maksimal 2 MB dan 8192px per sisi. Penyimpanan dilakukan segera dan setiap perubahan memberi status berhasil atau gagal. Slot yang kosong dipakai kembali tanpa menggeser gambar lainnya.

`useSlides()` dipakai bersama oleh Buat Pesanan, Sewa Agen AI, dan VPS, sehingga gambar tambahan tampil di ketiganya. Child panel tanpa slider sendiri mewarisi slider root, termasuk gambar tambahan; slider kustom child panel tetap diutamakan. Pengaturan dan gambar publik root dibaca melalui endpoint yang sama pada host child panel. Hanya slider desktop halaman Buat Pesanan yang mengikuti rasio asli masing-masing gambar tanpa pemotongan; ukuran mobile dan tablet tetap seperti sebelumnya.

Gambar disimpan dalam baris `asset_slide_0..5` di `site_settings`, bukan di JSON utama atau localStorage. Pengaturan publik mengembalikan referensi berversi; gambar publik diakses melalui `site_settings.php?asset=slide&index=N&v=HASH`. Penyimpanan tetap memerlukan sesi admin dan menolak child panel. Validasi tipe, ukuran, isi dan dimensi tetap berjalan di PHP. Reset menghapus baris gambar kustom, lalu slot bawaan kembali ke gambar awal; hapus pada slot tambahan menghilangkan slide tersebut. Tidak ada migrasi tabel.

## Frontend

- Server 1 option/selected label: **Server 1 — Ringkas & Murah**. Server 2 label unchanged; routing/default/prices unchanged.
- Dashboard: user-supplied PNG displayed under **Top Service**, before the video. Uses full-width responsive image with max-width 56rem inside page container, `h-auto` / `object-contain`, no crop. Original file included as `public/images/top-service-google-maps.png`. The artwork is an illustration, not live place ratings.
- Hero/map/fade and video behavior unchanged. Before-edit HomePage backup: `backups/before-dashboard-top-service/HomePage.tsx`.

## Upload

Upload **`php-api/site_settings.php` terbaru** ke `/api/site_settings.php` terlebih dahulu, lalu build (`npm ci && npm run build`) dan upload `dist/` termasuk `images/top-service-google-maps.png`. Tidak perlu file PHP baru, migrasi SQL, API key, atau perubahan configdb.php. Tabel `site_settings` dibuat oleh endpoint jika belum ada. File PHP tidak otomatis terpasang dari repo. Aplikasi Android memerlukan build baru agar slot 4–6 dapat dimuat lewat proxy aset.

## Tests

`scripts/test-root-slider-settings.mjs` memeriksa sintaks PHP, validasi, tambah/hapus hingga enam slide, reset, isolasi panel, dan penggunaan bersama. `scripts/test-layanan-slider-six.mjs` menguji rasio gambar asli, rotasi enam slide, dan responsivitas di Chromium.

PHP/MySQL produksi dan aplikasi di perangkat nyata belum diverifikasi. Uji simpan, hapus, dan reset dengan akun admin, lalu buka halaman pemakai slider pada browser lain setelah upload.
