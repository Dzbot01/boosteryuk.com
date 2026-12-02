// Uji jalur baru, otorisasi, CORS, dan kebocoran data tanpa Firebase/PHP produksi.
import assert from 'node:assert/strict';
import { generateKeyPairSync, createCipheriv } from 'node:crypto';
import worker from '../worker/app-api-proxy.js';
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const key = 'a'.repeat(64);
const account = { type: 'service_account', project_id: 'boosteryuk', client_email: 'test@boosteryuk.iam.gserviceaccount.com', private_key: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };
const env = { PUSH_GATEWAY_KEY: key, FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(account), ASSETS: { fetch: async () => new Response('assets') } };
const ctx = { waitUntil() {} };
const devices = [{ id: 1, token: 'token-one-' + 'x'.repeat(30), hash: 'b'.repeat(64) }, { id: 2, token: 'token-two-' + 'y'.repeat(30), hash: 'c'.repeat(64) }];
const reqBody = { token: 'sesi-admin-rahasia', title: 'Tes', body: 'Pesan', image: '', ids: [1, 2, 3] };
const req = (body = reqBody, origin = 'https://boosteryuk.com', method = 'POST') => new Request('https://app.boosteryuk.com/api/push-broadcast', { method, headers: { ...(origin ? { Origin: origin } : {}), 'Content-Type': 'application/json' }, ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) });
let calls = [], phpMode = 'ok', oauthStatus = 200, cleanupMode = 'ok', fcmMode = 'ok';
const aesKey = Buffer.alloc(16, 1), iv = Buffer.alloc(16, 2), plain = Buffer.alloc(16, 3);
const cipher = createCipheriv('aes-128-cbc', aesKey, iv); cipher.setAutoPadding(false);
const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]).toString('hex');
const challenge = `<html><script src="/aes.js"></script><script>var a=toNumbers("${aesKey.toString('hex')}"),b=toNumbers("${iv.toString('hex')}"),c=toNumbers("${encrypted}");</script></html>`;
globalThis.fetch = async (url, init) => {
  calls.push({ url, init });
  if (url === 'https://boosteryuk.com/api/push.php') {
    assert.equal(init.headers.get('X-Push-Gateway-Key'), key);
    if (phpMode === 'challenge' && !(init.headers.get('cookie') || '').includes('__test=' + plain.toString('hex'))) return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/html' } });
    const data = JSON.parse(new TextDecoder().decode(init.body));
    assert.equal(data.token, reqBody.token);
    if (data.action === 'worker_prepare') {
      assert.deepEqual(data.ids, [1, 2, 3]);
      if (phpMode === 'unauthorized') return Response.json({ ok: false, message: 'Bukan admin' }, { status: 403 });
      if (phpMode === 'login') return Response.json({ ok: false }, { status: 401 });
      if (phpMode === 'html') return new Response('<h1>502</h1>', { status: 502, headers: { 'Content-Type': 'text/html' } });
      if (phpMode === 'duplicate') return Response.json({ ok: true, devices: [devices[0], devices[0]] });
      if (phpMode === 'none') return Response.json({ ok: true, devices: [] });
      return Response.json({ ok: true, devices });
    }
    assert.equal(data.action, 'worker_cleanup');
    assert.deepEqual(data.invalid, [{ id: 2, hash: devices[1].hash }]);
    return Response.json({ ok: cleanupMode === 'ok' }, { status: cleanupMode === 'ok' ? 200 : 503 });
  }
  if (url === 'https://oauth2.googleapis.com/token') {
    assert.equal(init.redirect, 'manual', 'OAuth tidak mengikuti redirect dan kompatibel dengan Worker');
    if (oauthStatus === 302) return new Response(null, { status: 302, headers: { Location: 'https://evil.example/steal' } });
    return Response.json(oauthStatus === 200 ? { access_token: 'oauth-secret' } : { error: 'denied-secret' }, { status: oauthStatus });
  }
  assert.equal(url, 'https://fcm.googleapis.com/v1/projects/boosteryuk/messages:send');
  assert.equal(init.redirect, 'manual', 'FCM tidak mengikuti redirect dan kompatibel dengan Worker');
  if (fcmMode === 'redirect') return new Response(null, { status: 302, headers: { Location: 'https://evil.example/steal' } });
  assert.equal(init.headers.Authorization, 'Bearer oauth-secret');
  const message = JSON.parse(init.body).message;
  if (fcmMode === 'network' && message.token === devices[0].token) throw new Error('network');
  if (message.token === devices[0].token) return Response.json({ name: 'projects/boosteryuk/messages/1' });
  assert.equal(message.token, devices[1].token);
  return Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 });
};
const run = (r, e = env) => worker.fetch(r, e, ctx);
let r = await run(req(reqBody, 'https://boosteryuk.com', 'OPTIONS'));
assert.equal(r.status, 204); assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://boosteryuk.com'); assert.equal(calls.length, 0);
r = await run(req(reqBody, 'https://evil.example')); assert.equal(r.status, 403); assert.equal(r.headers.get('Access-Control-Allow-Origin'), null); assert.equal(calls.length, 0);
r = await run(req({ ...reqBody, ids: [1, 1] })); assert.equal(r.status, 400); assert.equal(calls.length, 0);
r = await run(req({ ...reqBody, image: 'http://example.com/img' })); assert.equal(r.status, 400); assert.equal(calls.length, 0);
r = await run(req('x'.repeat(17000))); assert.equal(r.status, 400); assert.equal(calls.length, 0);
r = await run(req(), { ...env, PUSH_GATEWAY_KEY: '' }); assert.equal(r.status, 503); assert.equal(calls.length, 0);
phpMode = 'unauthorized'; r = await run(req()); assert.equal(r.status, 403); assert.equal(calls.length, 1, 'tidak mengirim Firebase jika bukan admin');
calls = []; phpMode = 'login'; r = await run(req()); assert.equal(r.status, 401); assert.equal(calls.length, 1);
calls = []; phpMode = 'html'; r = await run(req()); assert.equal(r.status, 502); assert.equal(calls.length, 1);
calls = []; phpMode = 'duplicate'; r = await run(req()); assert.equal(r.status, 502); assert.equal(calls.length, 1);
calls = []; phpMode = 'none'; r = await run(req()); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true, sent: 0, failed: 3, unknown: 0, requested: 3, reasons: { DEVICE_MISSING: 3 } }); assert.equal(calls.length, 1);
calls = []; phpMode = 'ok'; oauthStatus = 403; r = await run(req()); assert.equal(r.status, 502); assert.equal(calls.length, 2, 'tidak mengirim FCM ketika OAuth gagal');
assert.doesNotMatch(JSON.stringify(await r.json()), /denied-secret|oauth-secret/);
calls = []; oauthStatus = 302; r = await run(req()); assert.equal(r.status, 502); assert.equal((await r.json()).auth_stage, 'OAUTH_REJECTED');
assert.equal(calls.length, 2, 'redirect OAuth tidak diikuti dan FCM tidak dipanggil');
calls = []; oauthStatus = 200; fcmMode = 'redirect'; r = await run(req());
let redirectResult = await r.json(); assert.equal(r.status, 200); assert.equal(redirectResult.sent, 0); assert.equal(redirectResult.failed, 3);
assert.equal(calls.length, 4, 'redirect FCM tidak diikuti dan tidak membersihkan perangkat');
calls = []; fcmMode = 'ok'; r = await run(req()); assert.equal(r.status, 200);
let result = await r.json();
assert.deepEqual(result, { ok: true, sent: 1, failed: 2, unknown: 0, requested: 3, reasons: { DEVICE_MISSING: 1, UNREGISTERED: 1 } });
assert.equal(calls.length, 5, 'satu prepare, OAuth, dua FCM, satu cleanup');
for (const secret of [key, reqBody.token, devices[0].token, devices[1].token, devices[0].hash, devices[1].hash, account.private_key, 'oauth-secret']) assert(!JSON.stringify(result).includes(secret));
calls = []; cleanupMode = 'failed'; r = await run(req()); result = await r.json();
assert.equal(r.status, 200); assert.equal(result.sent, 1); assert.match(result.warning, /belum dapat dibersihkan/);
calls = []; cleanupMode = 'ok'; fcmMode = 'network'; r = await run(req()); result = await r.json();
assert.equal(result.sent, 0); assert.equal(result.failed, 2); assert.equal(result.unknown, 1); assert.equal(result.reasons.FCM_NETWORK, 1);
calls = []; fcmMode = 'ok'; phpMode = 'challenge'; r = await run(req()); result = await r.json();
assert.equal(r.status, 200); assert.equal(result.sent, 1);
assert.equal(calls.filter(c => c.url === 'https://boosteryuk.com/api/push.php').length, 3, 'challenge diulang aman sebelum prepare, cleanup tetap berhasil');
console.log('PASS: CORS, sesi admin, kunci internal, Worker ke PHP, OAuth/FCM, hasil parsial, cleanup aman, tanpa kebocoran token.');
