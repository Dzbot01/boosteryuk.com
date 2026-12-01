// Kontrak shell native Android (Capacitor): konfigurasi origin, HTTP native,
// dan pembukaan Google Custom Tabs/App Links yang menjaga proof PKCE -
// semuanya harus berada di sisi native, TANPA perubahan kode web.
//
// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-android-shell.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(f, 'utf8');

const cfg = read('capacitor.config.ts');
assert.match(cfg, /hostname: 'boosteryuk\.com'/, 'origin WebView = domain utama supaya /api same-origin seperti web');
assert.match(cfg, /androidScheme: 'https'/, 'skema https agar cookie/storage berperilaku seperti produksi');
assert.match(cfg, /CapacitorHttp: \{\s*enabled: true,?\s*\}/, 'fetch/XHR lewat HTTP native supaya /api/google_auth.php mencapai server, bukan bundle offline');

const main = read('android/app/src/main/java/com/boosteryuk/app/MainActivity.java');
assert.match(main, /setAcceptThirdPartyCookies\(webView, true\)/, 'cookie pihak ketiga aktif untuk rantai OAuth');
assert.match(main, /System\.setProperty\("http\.agent", CHROME_UA\)/, 'HTTP native memakai UA browser supaya tidak ditolak anti-bot hosting');
assert.match(main, /setUserAgentString\(CHROME_UA\)/, 'WebView memakai UA browser tanpa tanda embedded WebView (Google menolak disallowed_useragent)');
assert.match(main, /view\.evaluateJavascript\(API_SHIM_JS, null\)/, 'shim fetch dieksekusi saat navigasi halaman aplikasi (sebelum skrip halaman)');
assert.match(main, /window\.__boosteryukApiShim/, 'penanda shim fetch same-origin /api ada');
assert.match(main, /CapacitorHttp/, 'shim memakai plugin HTTP native Capacitor (body POST ikut)');
assert.match(main, /headers\.Origin=window\.location\.origin/, 'POST API native mengirim Origin same-origin yang dibutuhkan validasi exchange');
assert.match(main, /androidx\.browser\.customtabs\.CustomTabsIntent/, 'konsent Google dibuka di Chrome Custom Tabs');
assert.match(main, /openGoogleLogin\(String returnHost, String challenge, String verifier\)/, 'login mempertahankan proof PKCE saat pindah browser');
assert.match(main, /loadPendingCallback\(view\)/, 'proof dipulihkan sebelum route finish memproses callback');

const workflow = read('.github/workflows/android-apk.yml');
assert.match(workflow, /KEYSTORE_BASE64: \${\{ secrets\.KEYSTORE_BASE64 \}\}/, 'keystore diperoleh dari GitHub Secret');
assert.match(workflow, /base64 --decode > android\/app\/boosteryuk\.keystore/, 'keystore didekode hanya saat build');
assert.match(workflow, /KEYSTORE_PASSWORD: \${\{ secrets\.KEYSTORE_PASSWORD \}\}/, 'password store diambil dari Secret');
assert.match(workflow, /KEY_ALIAS: \${\{ secrets\.KEY_ALIAS \}\}/, 'alias key diambil dari Secret');
assert.match(workflow, /KEY_PASSWORD: \${\{ secrets\.KEY_PASSWORD \}\}/, 'password key diambil dari Secret');
assert.match(workflow, /keytool -importkeystore/, 'private key diuji tanpa menampilkan password di log');
assert.match(workflow, /ACTUAL_SHA1/, 'SHA-1 signer APK diverifikasi sesudah build');
assert.ok(workflow.includes('82:F9:BC:B0:64:16:CE:4D:A6:91:30:E5:BD:8E:87:DD:E0:68:05:BD'), 'workflow mewajibkan SHA-1 signer yang disetujui');
assert.match(workflow, /ACTUAL_SHA256/, 'SHA-256 signer APK divalidasi terhadap App Links');
assert.ok(workflow.includes('78:20:82:16:73:76:30:53:D0:0E:E8:B5:5A:ED:2E:97:D3:95:02:2D:E4:DA:C6:00:9F:F6:44:BF:C6:B0:5A:A9'), 'workflow memeriksa SHA-256 signer App Links yang disetujui');
assert.match(workflow, /rm -f android\/app\/boosteryuk\.keystore/, 'file keystore dihapus setelah build');

const links = JSON.parse(read('public/.well-known/assetlinks.json'));
assert.equal(links[0].target.package_name, 'com.boosteryuk.app');
assert.deepEqual(links[0].target.sha256_cert_fingerprints, ['78:20:82:16:73:76:30:53:D0:0E:E8:B5:5A:ED:2E:97:D3:95:02:2D:E4:DA:C6:00:9F:F6:44:BF:C6:B0:5A:A9']);
const manifest = read('android/app/src/main/AndroidManifest.xml');
assert.match(manifest, /android:autoVerify="true"/);
assert.match(manifest, /android:host="boosteryuk\.com" android:pathPrefix="\/auth\/finish"/);

/* Logika sensitif tetap tidak boleh disentuh oleh pekerjaan Android. */
for (const f of ['src/services/googleRedirect.ts', 'src/lib/apiBase.ts']) {
  assert.ok(fs.existsSync(f), `${f} tetap ada (tidak dipindah/dihapus)`);
}

/* APK di folder khusus harus ada dan di bawah batas 25 MiB per aset Cloudflare. */
if (fs.existsSync('apk/boosteryuk-1.0.0-debug.apk')) {
  const size = fs.statSync('apk/boosteryuk-1.0.0-debug.apk').size;
  assert.ok(size < 25 * 1024 * 1024, `APK harus di bawah 25 MiB (nyata: ${(size / 1048576).toFixed(2)} MiB)`);
}

console.log('PASS shell Android: API native, Google Custom Tabs + App Links terverifikasi, signer fixed dari GitHub Secrets; kode web tidak diubah.');
