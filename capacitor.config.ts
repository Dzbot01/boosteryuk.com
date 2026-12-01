import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Shell native Android Boosteryuk.
 *
 * `server.hostname` diset ke domain utama sehingga WebView berjalan dengan
 * origin https://boosteryuk.com sambil melayani aset dari bundle lokal di
 * dalam APK (offline). Efeknya fetch('/api/...') di src/lib/apiBase.ts tetap
 * same-origin persis seperti web utama - TANPA mengubah satu baris pun logika
 * frontend/worker/PHP: cookie sesi, jalur API, dan signature tetap sama.
 * `androidScheme: 'https'` memakai skema aman agar cookie/storage berperilaku
 * seperti web produksi.
 */
const config: CapacitorConfig = {
  appId: 'com.boosteryuk.app',
  appName: 'Boosteryuk',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    hostname: 'boosteryuk.com',
    /* Layar konsent Google boleh dimuat di dalam WebView agar rantai OAuth
       kembali ke origin aplikasi (bukan dilempar ke browser luar yang
       sessionStorage-nya terpisah - proof PKCE login ada di sessionStorage). */
    allowNavigation: ['accounts.google.com', 'www.google.com'],
  },
  /* fetch/XHR dijalankan lewat HTTP native (CookieManager perangkat), sehingga
     /api/google_auth.php benar-benar mencapai server - bukan tertelan aset
     bundle offline - lengkap dengan body POST dan cookie same-origin. */
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
