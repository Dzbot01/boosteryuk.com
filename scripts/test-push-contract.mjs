// Lightweight integration contract checks; live FCM and Android device tests are still required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';

const read = (path) => readFileSync(path, 'utf8');
// Public key Web Push harus berupa titik P-256 lengkap, bukan hanya string base64.
const firebase = read('src/firebase.ts');
const vapid = firebase.match(/const VAPID_KEY = '([A-Za-z0-9_-]+)'/);
assert(vapid, 'Public VAPID key tidak ditemukan');
const publicKey = Buffer.from(vapid[1], 'base64url');
assert.equal(publicKey.toString('base64url'), vapid[1], 'Public VAPID key harus base64url kanonis');
assert.equal(publicKey.length, 65, 'Public VAPID key harus 65 byte');
assert.equal(publicKey[0], 4, 'Public VAPID key harus dalam format uncompressed');
await webcrypto.subtle.importKey('raw', publicKey, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
assert.equal((firebase.match(/getToken\(m, \{ vapidKey: VAPID_KEY/g) || []).length, 3, 'Aktivasi, refresh web, dan notifikasi OTP menggunakan public key yang sama');
const google = JSON.parse(read('android/app/google-services.json'));
assert.equal(google.project_info.project_id, 'boosteryuk');
assert(google.client.some((c) => c.client_info.android_client_info.package_name === 'com.boosteryuk.app'));
const gradle = read('android/app/build.gradle');
assert.match(gradle, /firebase-messaging/);
assert.match(gradle, /firebase-bom/);
assert.match(read('android/app/src/main/AndroidManifest.xml'), /android.permission.POST_NOTIFICATIONS/);
const api = read('php-api/push.php');
for (const action of ['register', 'remove', 'list', 'send']) assert(api.includes(`'${action}'`));
assert.match(api, /cp_require_admin/);
assert.match(api, /PUSH_WORKER_KEY/);
assert.match(api, /https:\/\/app\.boosteryuk\.com\/api\/push-gateway/);
assert.doesNotMatch(api, /FIREBASE_SERVICE_ACCOUNT_FILE|private_key|oauth2\.googleapis\.com/);
assert.match(read('worker/firebase-gateway.js'), /FIREBASE_SERVICE_ACCOUNT_JSON/);
for (const path of ['src/firebase.ts', 'src/pages/admin/AdminBroadcastPage.tsx']) assert.match(read(path), /\/push\.php/);
assert.doesNotMatch(read('src/pages/admin/AdminBroadcastPage.tsx'), /cekidku\.my\.id/);
const splash = read('public/app-splash.html');
assert.doesNotMatch(splash, /<button\b/i);
assert.match(splash, /logo-selesai/);
assert.match(read('src/components/AppSplash.tsx'), /Capacitor\.isNativePlatform/);
console.log('Push and splash integration contracts OK');
