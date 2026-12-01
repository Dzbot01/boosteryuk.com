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
  },
};

export default config;
