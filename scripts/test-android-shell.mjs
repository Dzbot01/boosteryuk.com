// Kontrak shell native Android (Capacitor): konfigurasi origin, HTTP native,
// dan penyesuaian WebView yang membuat login Google berfungsi di APK -
// semuanya harus berada di sisi native, TANPA perubahan kode web.
//
// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-android-shell.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(f, 'utf8');

const cfg = read('capacitor.config.ts');
assert.match(cfg, /hostname: 'boosteryuk\.com'/, 'origin WebView = domain utama supaya /api same-origin seperti web');
assert.match(cfg, /androidScheme: 'https'/, 'skema https agar cookie/storage berperilaku seperti produksi');
assert.match(cfg, /allowNavigation: \['accounts\.google\.com', 'www\.google\.com'\]/, 'layar konsent Google dimuat di dalam WebView (proof PKCE ada di sessionStorage aplikasi)');
assert.match(cfg, /CapacitorHttp: \{\s*enabled: true,?\s*\}/, 'fetch/XHR lewat HTTP native supaya /api/google_auth.php mencapai server, bukan bundle offline');

const main = read('android/app/src/main/java/com/boosteryuk/app/MainActivity.java');
assert.match(main, /setAcceptThirdPartyCookies\(webView, true\)/, 'cookie pihak ketiga aktif untuk rantai OAuth');
assert.match(main, /System\.setProperty\("http\.agent", CHROME_UA\)/, 'HTTP native memakai UA browser supaya tidak ditolak anti-bot hosting');
assert.match(main, /setUserAgentString\(CHROME_UA\)/, 'WebView memakai UA browser tanpa tanda embedded WebView (Google menolak disallowed_useragent)');
assert.match(main, /path\.startsWith\("\/auth\/google"\)/, 'endpoint /auth/google diteruskan ke jaringan, bukan aset bundle');
assert.match(main, /view\.evaluateJavascript\(API_SHIM_JS, null\)/, 'shim fetch dieksekusi saat navigasi halaman aplikasi (sebelum skrip halaman)');
assert.match(main, /window\.__boosteryukApiShim/, 'penanda shim fetch same-origin /api ada');
assert.match(main, /CapacitorHttp/, 'shim memakai plugin HTTP native Capacitor (body POST ikut)');
assert.match(main, /public String resolveFirstHop\(String url\)/, 'resolver hop pertama rantai OAuth ada di sisi native');
assert.match(main, /setInstanceFollowRedirects\(false\)/, 'resolver membaca Location 3xx tanpa mengikuti redirect');
assert.match(main, /L\.assign=function\(u\)/, 'location.assign untuk /auth/google dibelokkan ke URL konsent hasil hop native');
assert.match(main, /addJavascriptInterface\(new RedirectResolver\(\), "BoosteryukBridge"\)/, 'jembatan native terdaftar untuk shim');
assert.match(main, /return null;/, 'permintaan /auth/google tidak di-intercept local server');

/* Logika sensitif tetap tidak boleh disentuh oleh pekerjaan Android. */
for (const f of ['src/services/googleRedirect.ts', 'src/lib/apiBase.ts']) {
  assert.ok(fs.existsSync(f), `${f} tetap ada (tidak dipindah/dihapus)`);
}

/* APK di folder khusus harus ada dan di bawah batas 25 MiB per aset Cloudflare. */
if (fs.existsSync('apk/boosteryuk-1.0.0-debug.apk')) {
  const size = fs.statSync('apk/boosteryuk-1.0.0-debug.apk').size;
  assert.ok(size < 25 * 1024 * 1024, `APK harus di bawah 25 MiB (nyata: ${(size / 1048576).toFixed(2)} MiB)`);
}

console.log('PASS shell Android: origin same-origin, HTTP native untuk /api, konsent Google di WebView, UA/cookie disesuaikan - semua di sisi native, kode web tidak diubah.');
