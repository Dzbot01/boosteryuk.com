# Shell native Android - Boosteryuk

Proyek Android native (Kotlin + WebView sistem via Capacitor 6) yang membungkus
HASIL BUILD web (`dist/`) sebagai aset offline di dalam APK. Bukan "web yang
dibungkus app" dalam arti menunjuk ke server jauh: seluruh UI dijalankan dari
aset lokal di perangkat, dengan origin WebView diset ke `boosteryuk.com`
(lihat `capacitor.config.ts`) sehingga `src/lib/apiBase.ts` tetap memakai
`/api` same-origin persis seperti web utama - cookie sesi, jalur pembayaran
(Tripay/PayPal/Heleket), signature, dan seluruh logika sensitif di SKILL.md
tidak diubah satu baris pun. UI juga tidak diubah: yang dirender adalah bundle
`dist/` yang sama dengan yang dipakai situs.

## Isi folder

- `app/` - modul aplikasi Android (MainActivity Kotlin, manifest, resource).
- `app/src/main/res/mipmap-*`, `drawable*/splash.png` - ikon launcher & splash
  memakai logo asli situs (`public/branding/root-logo-zigzag.png`).
- `app/src/main/assets/public/` - ISI OTOMATIS dari `npx cap sync android`
  (di-gitignore; dibangun ulang oleh workflow atau perintah di bawah).

## Build APK (butuh JDK 17 + Android SDK 34)

    npm ci && npm run build
    npx cap sync android
    cd android && ./gradlew assembleDebug
    # APK: android/app/build/outputs/apk/debug/app-debug.apk

Workflow `.github/workflows/android-apk.yml` melakukan langkah yang sama di
runner dan mengunggah APK sebagai artefak; salinan APK rilis disimpan di
folder `apk/` di root repo.

## Login Google di APK

Alur login Google web (`src/services/googleRedirect.ts`) punya tiga titik yang
pecah di dalam WebView bila shell tidak disesuaikan; semuanya dibereskan di
sisi native (kontraknya dikunci `scripts/test-android-shell.mjs`):

1. `fetch('/api/google_auth.php')` tertelan aset bundle offline. Ternyata patch
   fetch CapacitorHttp MENGECUALIKAN request same-origin (server URL) dari
   routing native, jadi `plugins.CapacitorHttp.enabled` saja tidak cukup:
   `MainActivity` memasang shim document-start (`WebViewCompat
   .addDocumentStartJavaScript`) yang membelokkan fetch same-origin `/api/*`
   ke `CapacitorHttp.request` (HTTP native sungguhan, body POST ikut, auth
   tetap lewat header token dari localStorage seperti di web).
2. Navigasi `location.assign('https://boosteryuk.com/auth/google?...')`
   (endpoint server, bukan rute SPA) dilayani bundle -> `MainActivity`
   meneruskan path `/auth/google*` ke jaringan lewat
   `shouldInterceptRequest` yang mengembalikan null.
3. Navigasi same-origin `/auth/google` (hop pertama OAuth) tidak lagi
   mengandalkan passthrough `shouldInterceptRequest`: shim mencegat
   `location.assign/replace/href`, resolver native (`BoosteryukBridge
   .resolveFirstHop`, tanpa mengikuti redirect) membaca `Location` 302 dari
   PHP, lalu WebView dinavigasikan langsung ke URL konsent Google (lintas
   origin, sesuai `allowNavigation`).
4. Layar konsent `accounts.google.com` di WebView ditolak Google
   (disallowed_useragent) dan cookie pihak ketiga mati -> `MainActivity`
   membuang token `"; wv"` dari User-Agent dan mengaktifkan cookie pihak
   ketiga; `server.allowNavigation` menjaga rantai OAuth tetap di dalam
   WebView supaya proof PKCE di sessionStorage tidak hilang (bila dilempar ke
   browser luar, finish login gagal "tab asal sudah ditutup").

## Batasan jujur (v1)

- Halaman gateway pembayaran (PayPal/Heleket) dibuka di browser eksternal
  perangkat (bukan di dalam WebView), karena domain pihak ketiga tidak boleh
  di-intercept; setelah selesai, sinkronisasi invoice terjadi saat aplikasi
  memuat ulang halaman deposit (invoice tersimpan di akun/server).
- APK ini build DEBUG (signatur debug). Untuk rilis Play Store perlu signer
  sendiri di luar repo ini (secret tidak boleh masuk Git - aturan SKILL.md).
