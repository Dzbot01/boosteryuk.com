# Shell native Android - Boosteryuk

Proyek Android native (Kotlin + WebView sistem via Capacitor 6) yang membungkus
HASIL BUILD web (`dist/`) sebagai aset offline di dalam APK. Bukan "web yang
dibungkus app" dalam arti menunjuk ke server jauh: seluruh UI dijalankan dari
aset lokal di perangkat, dengan origin WebView diset ke `boosteryuk.com`
(lihat `capacitor.config.ts`) sehingga `src/lib/apiBase.ts` tetap memakai
`/api` same-origin persis seperti web utama - cookie sesi, jalur pembayaran
(Tripay/PayPal/Heleket), signature, dan seluruh logika sensitif di SKILL.md
tidak diubah satu baris pun. UI berasal dari kode yang sama dengan situs,
dengan target JavaScript khusus Android agar kompatibel dengan WebView lama.

## Isi folder

- `app/` - modul aplikasi Android (MainActivity Kotlin, manifest, resource).
- `app/src/main/res/mipmap-*`, `drawable*/splash.png` - ikon launcher & splash
  memakai logo asli situs (`public/branding/root-logo-zigzag.png`).
- `app/src/main/assets/public/` - ISI OTOMATIS dari `npx cap sync android`
  (di-gitignore; dibangun ulang oleh workflow atau perintah di bawah).

## Build APK (butuh JDK 17 + Android SDK 34)

    npm ci && npm run build -- --target chrome69
    npx cap sync android
    cd android && ./gradlew assembleDebug
    # APK: android/app/build/outputs/apk/debug/app-debug.apk

Workflow `.github/workflows/android-apk.yml` melakukan langkah yang sama di
runner, menguji pembukaan Activity dan UI lokal pada emulator Android 7 dan 14,
lalu mengunggah APK sebagai artefak. APK tidak disimpan ke folder `apk/` bila
uji startup gagal. Android minimum adalah versi 7.0 (API 24).

Uji emulator memastikan bridge dan UI lokal terbuka, tetapi tidak menggantikan
uji di perangkat fisik. Jika aplikasi masih force close, ambil logcat saat
membuka aplikasi dan periksa baris `FATAL EXCEPTION` dan `Caused by`, beserta
versi Android dan versi Android System WebView di perangkat.

## Login Google di APK

Alur login di APK dibuka lewat Chrome Custom Tabs (bukan embedded WebView),
agar halaman konsent Google dirender oleh browser dan cookie OAuth berlaku.
Setelah callback PHP mengarah ke `/auth/finish`, Android App Links membuka APK;
proof PKCE sementara dipulihkan dari penyimpanan privat native ke sessionStorage
WebView sebelum route finish berjalan. POST API dari HTTP native juga mengirim
header `Origin` same-origin yang diwajibkan PHP untuk menukar grant login.
Domain diverifikasi memakai
`public/.well-known/assetlinks.json` dan intent filter `autoVerify`.

Build GitHub Actions memakai empat Secrets `KEYSTORE_BASE64`,
`KEYSTORE_PASSWORD`, `KEY_ALIAS`, dan `KEY_PASSWORD`. Workflow mendekode
keystore hanya saat build, menandatangani APK debug dengan alias tetap,
memeriksa SHA-1 signer terhadap nilai yang disetujui dan SHA-256 signer
terhadap fingerprint di `assetlinks.json`, lalu
menghapus file keystore. File keystore tidak disimpan di repo. Untuk build
lokal, jika keystore sementara tidak tersedia, Android memakai debug signer
lokal; APK lokal itu tidak cocok untuk App Links produksi.

## Batasan jujur (v1)

- Halaman gateway pembayaran (PayPal/Heleket) dibuka di browser eksternal
  perangkat (bukan di dalam WebView), karena domain pihak ketiga tidak boleh
  di-intercept; setelah selesai, sinkronisasi invoice terjadi saat aplikasi
  memuat ulang halaman deposit (invoice tersimpan di akun/server).
- APK ini build DEBUG (signatur debug). Untuk rilis Play Store perlu signer
  sendiri di luar repo ini (secret tidak boleh masuk Git - aturan SKILL.md).
