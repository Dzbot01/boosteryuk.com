# Update aplikasi Android dan notifikasi

## File yang dibuat atau diubah

- `src/updateConfig.js`: alamat metadata, penyimpanan dismiss, dan mode uji.
- `src/UpdateProvider.jsx`, `src/UpdateProvider.d.ts`: context, pemeriksaan versi, unduhan APK ke cache Android, pembukaan installer, lifecycle, dan tipe.
- `src/components/AppUpdateModal.jsx`, `src/components/AppUpdateModal.d.ts`: modal update, progres, coba lagi, dan cadangan browser.
- `src/main.tsx`: memasang provider dan modal sekali pada root.
- `src/firebase.ts`, `src/components/NotificationSettings.tsx`, `src/pages/ProfilPage.tsx`: pilihan notifikasi aplikasi, prompt profil, dan pendaftaran token.
- `android/app/build.gradle`: versionCode/versionName dari environment tanpa mengubah package atau konfigurasi signing.
- `android/app/src/main/java/com/boosteryuk/app/MainActivity.java`: meneruskan `/app/version.json` same-origin ke HTTP native agar tidak jatuh ke aset APK lokal.
- `package.json`, `package-lock.json`, `android/capacitor.settings.gradle`, `android/app/capacitor.build.gradle`: plugin Capacitor App, Browser, Filesystem dan File Opener serta hasil `npx cap sync android`.
- `android/app/src/main/AndroidManifest.xml`: izin meminta pemasangan APK. File Opener membawa provider terpisah dengan akses baca sementara ke cache; provider bawaan aplikasi tetap dipertahankan.
- `.github/workflows/android-apk.yml`: build debug dan release, signing release dengan keystore yang sama, metadata dan artifact, verifikasi signer dan uji pemasangan di atas APK lama.
- `worker/app-api-proxy.js`, `wrangler.jsonc`: pembacaan dua objek rilis dari bucket R2; rute API lain tetap ada.
- `scripts/test-app-update.mjs`, `scripts/test-native-notification-profile.mjs`, `scripts/test-app-release-worker.mjs`, `scripts/test-worker-preview-config.mjs`: tes fitur baru dan konfigurasi Worker.
- `UPDATE_GUIDE.md`: panduan ini.
- `apk/boosteryuk-1.0.0-debug.apk`: masih diperbarui otomatis oleh workflow lama di branch build.

## Persiapan Cloudflare (sekali sebelum deploy Worker)

1. Di Cloudflare Dashboard pada akun yang sama dengan Worker `boosteryuk-com`, aktifkan **R2 Object Storage** jika belum aktif. Cloudflare mungkin meminta aktivasi layanan atau informasi penagihan; periksa biaya dan kuota Cloudflare terlebih dahulu.
2. Buat bucket **`boosteryuk-app-releases`**. Namanya harus sama dengan `bucket_name` di `wrangler.jsonc`. Binding `APP_RELEASES` dideklarasikan di konfigurasi tersebut; jangan hapus secret atau binding lain.
3. Setelah bucket ada, deploy Worker dari branch/main melalui Cloudflare Workers Builds. Bucket harus tersedia sebelum build/deploy karena binding merujuk ke bucket itu. Pastikan Worker tersebut melayani domain `boosteryuk.com` dan dua path `/app/version.json` dan `/app/app-release.apk`; jika route domain berbeda, sesuaikan route di dashboard. Tanpa route yang benar, host lain bisa mengembalikan halaman HTML, bukan file rilis.
4. Bucket tidak perlu dibuat publik: hanya dua nama objek di atas yang disajikan oleh Worker dengan GET/HEAD. Endpoint tidak menerima unggahan atau menampilkan daftar isi bucket. Belum ada objek berarti 404; binding belum siap berarti 503.

APK berukuran lebih dari batas satu aset statis Cloudflare pada proyek ini, sehingga kedua file rilis disimpan di R2 dan **bukan** dimasukkan ke folder `public/` atau Git. Setelah setup secret GitHub Actions di bawah, build `main` yang lulus otomatis menerbitkan kedua file tersebut.

## Nilai yang bisa diganti

- `src/updateConfig.js`: `VERSION_URL`, `DISMISS_KEY` dan `FAKE_UPDATE`.
- `.github/workflows/android-apk.yml`: `apkUrl`, `notes`, dan `minVersionCode` pada langkah metadata. `apkUrl` harus HTTPS dan satu origin dengan `VERSION_URL`; ubah keduanya bersama jika memakai domain lain. Jika path/domain berubah, sesuaikan route Worker dan konfigurasi R2 di `wrangler.jsonc` juga.
- `versionCode` dan `versionName` dihasilkan otomatis dari nomor run workflow (`1.0.<run_number>`). Ini terpisah dari angka versi statis yang saat ini ditampilkan pada halaman profil.
- `minVersionCode: 1` berarti pemasangan lama dengan kode 1 tidak dipaksa. Menaikkan nilainya membuat update wajib untuk versi di bawah nilai tersebut; uji dengan hati-hati.

## Setup publikasi otomatis (sekali)

1. Di Cloudflare, buat API token untuk akun yang memiliki bucket, dengan izin **Account → Workers R2 Storage → Edit**. Batasi ke akun yang benar dan gunakan token khusus untuk proses ini. Wrangler memerlukan token Cloudflare API yang dapat membaca dan menulis objek melalui API manajemen, bukan hanya S3 access key. Token ini dapat mengelola R2 pada akun tersebut; jaga dan rotasi sesuai kebijakan akun.
2. Di GitHub repository → **Settings → Secrets and variables → Actions → New repository secret**, simpan token sebagai **`CLOUDFLARE_R2_API_TOKEN`** dan ID akun Cloudflare sebagai **`CLOUDFLARE_ACCOUNT_ID`**. Jangan kirim token melalui chat atau commit ke repo. Secret harus tersedia sebelum merge yang memicu build main.
3. Pastikan bucket sudah memiliki `version.json` yang valid dan identik versinya dengan endpoint publik; jika bucket belum disiapkan, isi pasangan awal secara manual seperti prosedur sebelumnya. Pembacaan yang gagal atau bucket yang tidak sesuai membuat publikasi berhenti, bukan menimpa versi secara membabi buta.

## Menerbitkan versi baru

1. Setelah perubahan yang memicu workflow di-merge ke `main`, GitHub Actions **android-apk** membangun dan menguji APK. Workflow juga dapat dijalankan manual pada `main`. Build branch/PR tidak pernah menerbitkan ke R2.
2. Setelah job `apk` sukses, job **Publikasikan rilis Android ke R2** mengunduh artifact `boosteryuk-release` dari run yang sama. Job membandingkan metadata bucket dengan endpoint publik, menolak versi lebih lama atau sama, lalu mengunggah `app-release.apk` terlebih dahulu dan `version.json` sesudahnya. Job publikasi diserialkan; jangan lakukan unggahan manual bersamaan.
3. Periksa kedua job di halaman Actions: build sukses saja belum berarti publikasi berhasil. Jika secret, akses R2, endpoint, atau unggahan bermasalah, job publikasi gagal; selesaikan penyebabnya dan **re-run failed jobs**. Artifact tetap tersedia. Setelah APK terunggah tetapi metadata gagal, metadata lama tetap aktif sementara APK pada URL yang sama sudah baru; jalankan ulang job untuk menyelesaikan pasangan. Karena URL APK tetap sama, dua unggahan tersebut bukan transaksi atomik.
4. Periksa bahwa `https://boosteryuk.com/app/version.json` mengembalikan versi yang benar dan `https://boosteryuk.com/app/app-release.apk` benar-benar mengunduh APK. Uji banner, unduh dan pemasangan pada perangkat fisik.
5. APK lama sebelum perubahan ini masih membuka browser untuk update pertama. Setelah APK yang memuat perubahan ini terpasang, aplikasi mengunduh update berikutnya ke cache dan membuka layar installer Android. Jika Android meminta izin memasang aplikasi dari sumber ini, izinkan untuk Boosteryuk di pengaturan sistem lalu kembali dan coba lagi; konfirmasi pemasangan tetap dilakukan pengguna. Aplikasi tidak memasang APK secara diam-diam. Bila unduhan atau pembukaan installer gagal, gunakan **Coba lagi** atau **Buka di browser**.

Pemasangan menimpa tanpa uninstall memerlukan **package name dan sertifikat penandatangan yang sama**, serta `versionCode` yang tidak lebih rendah. Workflow memakai keystore dan alias yang sudah ada, tanpa mengubah `applicationId`; bila APK yang sudah terpasang ternyata ditandatangani dengan kunci lain, Android akan menolak pemasangan. Jangan uninstall sebelum mencadangkan data dan memastikan penyebabnya. Jangan pernah membagikan file keystore, password, service account JSON, atau token.

## State unduhan update

`useAppUpdate()` menyediakan `downloading` (sedang mengunduh/membuka installer), `progress` (0–100; tetap 0 jika ukuran tidak diketahui sampai selesai), dan `error` (pesan atau `null`). `openUpdate()` memulai unduhan ulang dan membuka installer; `openUpdateInBrowser()` menyediakan cadangan. Tombol modal menampilkan progres, mencoba ulang saat gagal dan menawarkan browser. Unduhan dibatasi ke Android dan URL HTTPS satu origin yang sudah divalidasi; redirect dinonaktifkan. File lama di cache dihapus sebelum unduhan, listener dilepas setelah selesai atau saat provider dilepas.

Pemeriksaan pada perangkat diperlukan: update 1.0.69 terlebih dahulu memakai cara lama, lalu coba update dari versi yang sudah membawa plugin ini. Uji dengan izin sumber tidak dikenal belum diberikan dan sudah diberikan, jaringan terputus, ruang penyimpanan kurang, serta browser cadangan. Periksa pula bahwa installer menampilkan aplikasi yang benar dan pemasangan menimpa tanpa uninstall.

## Uji tampilan

Set `FAKE_UPDATE: true` pada `src/updateConfig.js`, lalu jalankan web atau build aplikasi untuk menampilkan modal dengan versi contoh `9.9.9` tanpa meminta jaringan. Tutup modal memakai **Nanti**; bila ingin melihat lagi, hapus `update_dismissed_code` dari localStorage. Kembalikan `FAKE_UPDATE` ke `false` sebelum rilis. Pada mode normal, website biasa tidak menjalankan cek update APK.

## Notifikasi aplikasi

Pada Android, pengguna baru memiliki preferensi notifikasi mati dan melihat pilihan **Aktifkan notifikasi** atau **Lewati** saat pertama membuka profil. Izin sistem hanya diminta setelah tindakan pengguna. Pilihan aktif/mati yang sudah tersimpan tetap dihormati; pilihan website tidak diubah. Jika izin sistem ditolak, izinkan melalui pengaturan Android lalu coba lagi. Pendaftaran dan penerimaan FCM tetap memerlukan tes pada perangkat nyata; modal dan izin sistem bukan bukti pesan diterima.

Perubahan ini tidak memerlukan unggah file PHP, perubahan secret Firebase, atau perubahan konfigurasi Tripay.
