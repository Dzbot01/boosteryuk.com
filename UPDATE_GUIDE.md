# Update aplikasi Android dan notifikasi

## File yang dibuat atau diubah

- `src/updateConfig.js`: alamat metadata, penyimpanan dismiss, dan mode uji.
- `src/UpdateProvider.jsx`, `src/UpdateProvider.d.ts`: context, pemeriksaan versi, lifecycle, dan tipe.
- `src/components/AppUpdateModal.jsx`, `src/components/AppUpdateModal.d.ts`: modal update.
- `src/main.tsx`: memasang provider dan modal sekali pada root.
- `src/firebase.ts`, `src/components/NotificationSettings.tsx`, `src/pages/ProfilPage.tsx`: pilihan notifikasi aplikasi, prompt profil, dan pendaftaran token.
- `android/app/build.gradle`: versionCode/versionName dari environment tanpa mengubah package atau konfigurasi signing.
- `android/app/src/main/java/com/boosteryuk/app/MainActivity.java`: meneruskan `/app/version.json` same-origin ke HTTP native agar tidak jatuh ke aset APK lokal.
- `package.json`, `package-lock.json`, `android/capacitor.settings.gradle`, `android/app/capacitor.build.gradle`: plugin Capacitor App dan Browser serta hasil `npx cap sync android`.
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

APK berukuran lebih dari batas satu aset statis Cloudflare pada proyek ini, sehingga kedua file rilis disimpan di R2 dan **bukan** dimasukkan ke folder `public/` atau Git. Data rilis harus dipublikasikan secara manual oleh pemilik yang memiliki akses dashboard.

## Nilai yang bisa diganti

- `src/updateConfig.js`: `VERSION_URL`, `DISMISS_KEY` dan `FAKE_UPDATE`.
- `.github/workflows/android-apk.yml`: `apkUrl`, `notes`, dan `minVersionCode` pada langkah metadata. `apkUrl` harus HTTPS dan satu origin dengan `VERSION_URL`; ubah keduanya bersama jika memakai domain lain. Jika path/domain berubah, sesuaikan route Worker dan konfigurasi R2 di `wrangler.jsonc` juga.
- `versionCode` dan `versionName` dihasilkan otomatis dari nomor run workflow (`1.0.<run_number>`). Ini terpisah dari angka versi statis yang saat ini ditampilkan pada halaman profil.
- `minVersionCode: 1` berarti pemasangan lama dengan kode 1 tidak dipaksa. Menaikkan nilainya membuat update wajib untuk versi di bawah nilai tersebut; uji dengan hati-hati.

## Menerbitkan versi baru

1. Setelah perubahan di-merge, buka GitHub Actions → **android-apk**. Jalankan **Run workflow** pada `main`, atau gunakan run `main` yang sudah selesai sukses untuk commit yang ingin dirilis. Jangan publikasikan artifact PR/preview atau run lama.
2. Unduh artifact **boosteryuk-release** dari run sukses. Di dalamnya ada `app-release.apk` yang sudah ditandatangani dan `version.json` untuk APK yang sama. Workflow memeriksa signer release sama dengan signer debug serta menguji pemasangan di atas APK lama pada emulator Android 14.
3. Pada dashboard Cloudflare → R2 → bucket `boosteryuk-app-releases`, unggah **`app-release.apk` terlebih dahulu**, lalu `version.json`, pada root bucket; ganti objek yang lama. Jangan unggah metadata sebelum APK agar metadata baru tidak menunjuk ke APK lama. Jangan unggah versi dengan `versionCode` lebih rendah dari yang telah dipublikasikan.
4. Periksa dari browser bahwa `https://boosteryuk.com/app/version.json` mengembalikan JSON dengan versi yang benar (bukan HTML), dan `https://boosteryuk.com/app/app-release.apk` benar-benar mengunduh APK. Baru kemudian uji pada perangkat fisik.
5. APK pertama yang memuat fitur ini harus dipasang manual sekali. Sesudahnya aplikasi memeriksa ketika dibuka dan kembali aktif. Unduh APK baru melalui modal, kemudian izinkan pemasangan dari sumber tersebut jika diminta Android dan konfirmasi pemasangan. Aplikasi tidak memasang APK secara diam-diam.

Pemasangan menimpa tanpa uninstall memerlukan **package name dan sertifikat penandatangan yang sama**, serta `versionCode` yang tidak lebih rendah. Workflow memakai keystore dan alias yang sudah ada, tanpa mengubah `applicationId`; bila APK yang sudah terpasang ternyata ditandatangani dengan kunci lain, Android akan menolak pemasangan. Jangan uninstall sebelum mencadangkan data dan memastikan penyebabnya. Jangan pernah membagikan file keystore, password, service account JSON, atau token.

## Uji tampilan

Set `FAKE_UPDATE: true` pada `src/updateConfig.js`, lalu jalankan web atau build aplikasi untuk menampilkan modal dengan versi contoh `9.9.9` tanpa meminta jaringan. Tutup modal memakai **Nanti**; bila ingin melihat lagi, hapus `update_dismissed_code` dari localStorage. Kembalikan `FAKE_UPDATE` ke `false` sebelum rilis. Pada mode normal, website biasa tidak menjalankan cek update APK.

## Notifikasi aplikasi

Pada Android, pengguna baru memiliki preferensi notifikasi mati dan melihat pilihan **Aktifkan notifikasi** atau **Lewati** saat pertama membuka profil. Izin sistem hanya diminta setelah tindakan pengguna. Pilihan aktif/mati yang sudah tersimpan tetap dihormati; pilihan website tidak diubah. Jika izin sistem ditolak, izinkan melalui pengaturan Android lalu coba lagi. Pendaftaran dan penerimaan FCM tetap memerlukan tes pada perangkat nyata; modal dan izin sistem bukan bukti pesan diterima.

Perubahan ini tidak memerlukan unggah file PHP, perubahan secret Firebase, atau perubahan konfigurasi Tripay.
