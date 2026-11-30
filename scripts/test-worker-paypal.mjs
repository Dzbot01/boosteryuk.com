// Worker PayPal gateway (worker/app-api-proxy.js): OAuth2 client credentials di edge,
// Orders v2 (create/get/capture/capture-status), verifikasi webhook, dan penerusan
// webhook PayPal ke PHP — pola sama seperti proxy Tripay dan webhook TokoVoucher.
//
// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-worker-paypal.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const src = readFileSync('worker/app-api-proxy.js', 'utf8');

/* ---------- 1. Kontrak kode ---------- */
assert.match(src, /const PAYPAL_GATEWAY_PATH = "\/api\/paypal";/, 'rute gateway internal');
assert.match(src, /const PAYPAL_WEBHOOK_PATH = "\/api\/paypal-webhook";/, 'rute webhook publik');
assert.match(src, /const PAYPAL_WEBHOOK_PHP = "\/api\/paypal_webhook\.php";/, 'webhook diteruskan ke PHP');
assert.match(src, /const PAYPAL_KEY_HEADER = "X-Paypal-Gateway-Key";/, 'kunci gateway bersama PHP');
assert.match(src, /if \(url\.pathname === PAYPAL_WEBHOOK_PATH\) return handlePaypalWebhook\(request, env, ctx\);/, 'rute webhook terdaftar');
assert.match(src, /if \(url\.pathname === PAYPAL_GATEWAY_PATH \|\| url\.pathname\.startsWith\(PAYPAL_GATEWAY_PATH \+ "\/"\)\) \{/, 'rute gateway terdaftar');
assert.ok(src.indexOf('PAYPAL_WEBHOOK_PATH) return handlePaypalWebhook') < src.indexOf('return proxyApi(request, ctx)'), 'rute PayPal diperiksa sebelum proxy /api/*');
assert.match(src, /grant_type=client_credentials/, 'body OAuth2 client_credentials');
assert.match(src, /"Basic " \+ btoa\(env\.PAYPAL_CLIENT_ID \+ ":" \+ env\.PAYPAL_SECRET\)/, 'Basic auth dari secret Worker');
assert.match(src, /https:\/\/api-m\.paypal\.com/, 'base URL live');
assert.match(src, /https:\/\/api-m\.sandbox\.paypal\.com/, 'base URL sandbox');
assert.match(src, /let paypalToken = \{ value: "", expiresAt: 0, mode: "" \};/, 'token di-cache di isolate');
assert.match(src, /headers\["Prefer"\] = "return=representation";/, 'Prefer return=representation');
assert.match(src, /headers\["PayPal-Request-Id"\] = String\(opts\.requestId \|\| crypto\.randomUUID\(\)\);/, 'PayPal-Request-Id idempotensi');
assert.match(src, /if \(res\.status === 401 && !force\) \{/, 'token kedaluwarsa disegarkan sekali');
assert.ok(src.includes('"/v2/checkout/orders/" + encodeURIComponent(payload.order_id) + "/capture"'), 'capture tanpa payer_id');
assert.ok(src.includes('"/v2/payments/captures/" + encodeURIComponent(payload.capture_id)'), 'GET capture');
assert.ok(src.includes('"/v1/notifications/verify-webhook-signature"'), 'verifikasi signature webhook');
assert.match(src, /PAYPAL_CLIENT_ID \/ PAYPAL_SECRET belum diisi di Worker/, 'pesan jelas bila secret Worker kosong');
assert.match(src, /kredensial sandbox tidak berlaku di live/, 'pesan 401 menjelaskan salah mode kredensial');
assert.ok(!/PAYPAL_SECRET\s*[:=]\s*["'][A-Za-z0-9]/.test(src), 'tidak ada secret hardcoded di Worker');

/* ---------- 2. Fungsional dengan stub fetch + caches ---------- */
const store = new Map();
const cacheStore = {
  async match(url) { const e = store.get(String(url)); return e ? new Response(e.buf, { status: e.status, headers: e.headers }) : undefined; },
  async put(url, res) { store.set(String(url), { status: res.status, headers: [...res.headers.entries()], buf: Buffer.from(await res.arrayBuffer()) }); },
  async delete(url) { return store.delete(String(url)); },
};
globalThis.caches = { default: cacheStore, open: async () => cacheStore };

const BASE = 'https://api-m.sandbox.paypal.com';
let calls = [];
let tokenHttp = 200;
let tokenBody = { access_token: 'TOKEN-1', token_type: 'Bearer', expires_in: 32400 };
let apiResponder = () => ({ status: 200, body: { id: 'PP-ORDER-1', status: 'CREATED', links: [{ rel: 'payer-action', href: 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1' }] } });
let originResponder = () => ({ status: 200, body: { ok: true, status: 'UNPAID' } });

globalThis.fetch = async (url, init) => {
  const u = String(url);
  const method = (init && init.method) || 'GET';
  const headers = new Headers((init && init.headers) || {});
  const body = init && typeof init.body === 'string' ? init.body : init && init.body ? Buffer.from(init.body).toString('utf8') : undefined;
  if (u.includes('api-m.')) {
    calls.push({ url: u, method, headers, body });
    if (u.endsWith('/v1/oauth2/token')) return new Response(JSON.stringify(tokenBody), { status: tokenHttp, headers: { 'Content-Type': 'application/json' } });
    const r = apiResponder(u, method, headers, body);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }
  calls.push({ url: u, method, headers, body, origin: true });
  const r = originResponder(u, method, headers, body);
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
};

const dir = mkdtempSync(path.join(tmpdir(), 'worker-paypal-'));
try {
  const { outputFiles } = await build({
    stdin: { contents: `export { default as worker } from './worker/app-api-proxy.js';`, resolveDir: process.cwd(), sourcefile: 'entry.js' },
    bundle: true, platform: 'node', format: 'cjs', write: false,
  });
  const file = path.join(dir, 'worker.cjs');
  writeFileSync(file, outputFiles[0].text);
  const { worker } = require(file);
  const env = { ASSETS: { fetch: async () => new Response('statis', { status: 200 }) }, PAYPAL_CLIENT_ID: 'CID', PAYPAL_SECRET: 'SECRET', PAYPAL_MODE: 'sandbox', PAYPAL_GATEWAY_KEY: 'KEY-123' };
  const ctx = { waitUntil: () => {} };
  const post = (pathName, payload, key = 'KEY-123') => worker.fetch(new Request('https://app.boosteryuk.com' + pathName, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Paypal-Gateway-Key': key } : {}) }, body: JSON.stringify(payload || {}),
  }), env, ctx);
  const json = async (res) => ({ status: res.status, body: await res.json() });
  const reset = () => { calls = []; };
  const tokenCalls = () => calls.filter((c) => c.url === BASE + '/v1/oauth2/token');

  const orderBody = { intent: 'CAPTURE', purchase_units: [{ custom_id: 'BY-1-x', amount: { currency_code: 'USD', value: '6.25' } }], payment_source: { paypal: { experience_context: { user_action: 'PAY_NOW' } } } };

  /* --- ping: konfigurasi terbaca, secret tidak dibocorkan --- */
  reset();
  let r = await json(await worker.fetch(new Request('https://app.boosteryuk.com/api/paypal/ping'), env, ctx));
  assert.equal(r.status, 200);
  assert.equal(r.body.success, true);
  assert.equal(r.body.configured, true);
  assert.equal(r.body.mode, 'sandbox');
  assert.equal(r.body.base_url, BASE);
  assert.ok(!JSON.stringify(r.body).includes('SECRET'), 'secret tidak pernah dibocorkan ke pemanggil');
  assert.equal(tokenCalls().length, 0, 'ping tidak mengambil token');

  /* --- tanpa kunci gateway → 403 --- */
  reset();
  r = await json(await post('/api/paypal/create', { order: {} }, ''));
  assert.equal(r.status, 403);
  assert.equal(r.body.success, false);
  assert.equal(tokenCalls().length, 0, 'tanpa kunci tidak ada panggilan ke PayPal');

  /* --- OAuth2 401 → pesan bisa ditindaklanjuti --- */
  reset();
  tokenHttp = 401;
  tokenBody = { error: 'invalid_client', error_description: 'Client Authentication failed' };
  r = await json(await post('/api/paypal/create', { order: orderBody }));
  assert.equal(r.body.success, false);
  assert.equal(r.status, 401);
  assert.equal(r.body.name, 'INVALID_CLIENT');
  assert.match(r.body.message, /invalid_client/, 'nama error PayPal diteruskan');
  assert.match(r.body.message, /Client Authentication failed/, 'error_description diteruskan');
  assert.match(r.body.message, /sandbox|live/, 'pesan menyinggung mode kredensial');
  assert.equal(calls.filter((c) => c.url === BASE + '/v2/checkout/orders').length, 0, 'order tidak dibuat bila OAuth2 ditolak');
  tokenHttp = 200; tokenBody = { access_token: 'TOKEN-1', expires_in: 32400 };

  /* --- create order: OAuth2 + Orders v2 dengan header wajib --- */
  reset();
  r = await json(await post('/api/paypal/create', { order: orderBody }));
  assert.equal(r.body.success, true, JSON.stringify(r.body));
  assert.equal(r.body.data.id, 'PP-ORDER-1');
  const token = tokenCalls()[0];
  assert.equal(token.method, 'POST');
  assert.equal(token.headers.get('authorization'), 'Basic ' + Buffer.from('CID:SECRET').toString('base64'), 'Basic auth client_id:secret');
  assert.equal(token.body, 'grant_type=client_credentials');
  assert.match(token.headers.get('content-type'), /x-www-form-urlencoded/);
  const create = calls.find((c) => c.url === BASE + '/v2/checkout/orders');
  assert.equal(create.method, 'POST');
  assert.equal(create.headers.get('authorization'), 'Bearer TOKEN-1');
  assert.equal(create.headers.get('prefer'), 'return=representation');
  assert.ok(create.headers.get('paypal-request-id'), 'PayPal-Request-Id dikirim');
  assert.deepEqual(JSON.parse(create.body), orderBody, 'body create diteruskan apa adanya');

  /* --- token di-cache: create kedua tanpa OAuth2 ulang --- */
  reset();
  r = await json(await post('/api/paypal/order', { order_id: 'PP-ORDER-1' }));
  assert.equal(r.body.success, true);
  assert.equal(tokenCalls().length, 0, 'token masih hidup tidak diambil ulang');
  const get = calls.find((c) => c.url === BASE + '/v2/checkout/orders/PP-ORDER-1');
  assert.equal(get.method, 'GET');
  assert.equal(get.headers.get('prefer'), null, 'GET tidak memakai Prefer');

  /* --- 401 pada API → token disegarkan sekali lalu diulang --- */
  reset();
  let pertama = true;
  apiResponder = (u, method) => {
    if (u === BASE + '/v2/checkout/orders/PP-ORDER-1' && pertama) { pertama = false; return { status: 401, body: { name: 'INVALID_TOKEN', message: 'token expired', debug_id: 'dbg-1' } }; }
    return { status: 200, body: { id: 'PP-ORDER-1', status: 'APPROVED', links: [] } };
  };
  r = await json(await post('/api/paypal/order', { order_id: 'PP-ORDER-1' }));
  assert.equal(r.body.success, true, 'retry setelah refresh token berhasil');
  assert.equal(r.body.data.status, 'APPROVED');
  assert.equal(tokenCalls().length, 1, 'token disegarkan tepat sekali');
  assert.equal(calls.filter((c) => c.url === BASE + '/v2/checkout/orders/PP-ORDER-1').length, 2, 'permintaan diulang dengan request id baru');

  /* --- capture / capture-status / verify-webhook mapping --- */
  reset();
  apiResponder = (u, method) => ({ status: method === 'POST' ? 201 : 200, body: { id: u.includes('captures') ? 'CAP-1' : 'PP-ORDER-1', status: 'COMPLETED', verification_status: 'SUCCESS' } });
  r = await json(await post('/api/paypal/capture', { order_id: 'PP-ORDER-1' }));
  assert.equal(r.body.success, true);
  const cap = calls.find((c) => c.url === BASE + '/v2/checkout/orders/PP-ORDER-1/capture');
  assert.equal(cap.method, 'POST');
  assert.equal(cap.body, '{}', 'capture tanpa payer_id');
  r = await json(await post('/api/paypal/capture-status', { capture_id: 'CAP-1' }));
  assert.equal(r.body.success, true);
  assert.ok(calls.some((c) => c.url === BASE + '/v2/payments/captures/CAP-1'));
  r = await json(await post('/api/paypal/verify-webhook', { transmission_id: 'T1', webhook_id: 'WH1', webhook_event: { id: 'E1' } }));
  assert.equal(r.body.success, true);
  const verify = calls.find((c) => c.url === BASE + '/v1/notifications/verify-webhook-signature');
  assert.equal(verify.method, 'POST');
  assert.deepEqual(JSON.parse(verify.body).webhook_id, 'WH1');

  /* --- error 4xx PayPal diteruskan dengan debug_id --- */
  reset();
  apiResponder = () => ({ status: 422, body: { name: 'UNPROCESSABLE_ENTITY', message: 'Nilai tidak valid', debug_id: 'dbg-42', details: [{ issue: 'DECIMAL_PRECISION' }] } });
  r = await json(await post('/api/paypal/create', { order: orderBody }));
  assert.equal(r.body.success, false);
  assert.equal(r.status, 422);
  assert.equal(r.body.name, 'UNPROCESSABLE_ENTITY');
  assert.equal(r.body.debug_id, 'dbg-42');
  assert.equal(r.body.details[0].issue, 'DECIMAL_PRECISION');

  /* --- secret Worker kosong → 503 dengan pesan jelas --- */
  reset();
  apiResponder = () => ({ status: 200, body: {} });
  r = await json(await post('/api/paypal/create', { order: orderBody }, 'KEY-123'));
  assert.equal(r.body.success, true);
  const envKosong = { ...env, PAYPAL_CLIENT_ID: '', PAYPAL_SECRET: '' };
  const postKosong = worker.fetch(new Request('https://app.boosteryuk.com/api/paypal/create', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Paypal-Gateway-Key': 'KEY-123' }, body: JSON.stringify({ order: orderBody }),
  }), envKosong, ctx);
  r = await json(await postKosong);
  assert.equal(r.status, 503);
  assert.equal(r.body.name, 'WORKER_UNCONFIGURED');
  assert.match(r.body.message, /wrangler secret put/);
  assert.equal(calls.filter((c) => c.url.includes('api-m.')).length, 1, 'tanpa kredensial tidak menembak PayPal');

  /* --- webhook PayPal diteruskan ke PHP lengkap dengan header transmisi --- */
  reset();
  let diteruskan = null;
  originResponder = (u, method, headers, body) => { diteruskan = { u, method, headers, body }; return { status: 200, body: { ok: true, status: 'PAID' } }; };
  const event = { id: 'WH-EVENT-1', event_type: 'PAYMENT.CAPTURE.COMPLETED', resource: { id: 'CAP-1', custom_id: 'BY-1-x' } };
  let res = await worker.fetch(new Request('https://app.boosteryuk.com/api/paypal-webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'paypal-transmission-id': 'TR-1', 'paypal-transmission-time': '2026-11-29T10:00:00Z',
      'paypal-cert-url': 'https://api.paypal.com/v1/notifications/certs/CERT-1',
      'paypal-auth-algo': 'SHA256withRSA', 'paypal-transmission-sig': 'SIG-1',
    },
    body: JSON.stringify(event),
  }), env, ctx);
  r = { status: res.status, body: await res.json() };
  assert.equal(r.status, 200, 'PHP sukses → 200 supaya PayPal tidak mengulang');
  assert.equal(r.body.success, true);
  assert.equal(diteruskan.u, 'https://boosteryuk.com/api/paypal_webhook.php');
  assert.equal(diteruskan.method, 'POST');
  assert.equal(diteruskan.headers.get('paypal-transmission-id'), 'TR-1');
  assert.equal(diteruskan.headers.get('paypal-transmission-sig'), 'SIG-1');
  assert.equal(diteruskan.headers.get('paypal-cert-url'), 'https://api.paypal.com/v1/notifications/certs/CERT-1');
  assert.deepEqual(JSON.parse(diteruskan.body), event, 'body event diteruskan apa adanya untuk verifikasi signature');

  /* --- PHP gagal → 5xx supaya PayPal mengirim ulang --- */
  reset();
  originResponder = () => ({ status: 500, body: { ok: false, message: 'signature tidak valid' } });
  res = await worker.fetch(new Request('https://app.boosteryuk.com/api/paypal-webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'paypal-transmission-id': 'TR-2' }, body: JSON.stringify(event) }), env, ctx);
  r = { status: res.status, body: await res.json() };
  assert.equal(r.status, 500, 'kegagalan PHP dibalas 5xx agar webhook diulang');
  assert.equal(r.body.success, false);

  /* --- probe webhook: informasi rute tanpa meneruskan apa pun --- */
  reset();
  r = await json(await worker.fetch(new Request('https://app.boosteryuk.com/api/paypal-webhook?probe=1'), env, ctx));
  assert.equal(r.body.success, true);
  assert.equal(r.body.diteruskan_ke, 'https://boosteryuk.com/api/paypal_webhook.php');
  assert.ok(r.body.header_diteruskan.includes('paypal-transmission-sig'));
  assert.equal(calls.length, 0, 'probe tidak menembak origin/PayPal');

  /* --- operasi tak dikenal → 404 --- */
  r = await json(await post('/api/paypal/refund', {}));
  assert.equal(r.status, 404);

  /* --- mode live memakai base URL live --- */
  reset();
  const envLive = { ...env, PAYPAL_MODE: 'live' };
  apiResponder = () => ({ status: 200, body: { id: 'PP-LIVE', status: 'CREATED', links: [] } });
  await json(await worker.fetch(new Request('https://app.boosteryuk.com/api/paypal/order', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Paypal-Gateway-Key': 'KEY-123' }, body: JSON.stringify({ order_id: 'PP-LIVE' }) }), envLive, ctx));
  assert.ok(calls.some((c) => c.url === 'https://api-m.paypal.com/v1/oauth2/token'), 'mode live mengambil token dari api-m.paypal.com');
  assert.ok(calls.some((c) => c.url === 'https://api-m.paypal.com/v2/checkout/orders/PP-LIVE'), 'order live dibaca dari api-m.paypal.com');

  console.log('PASS: Worker PayPal — ping tanpa bocor secret, kunci gateway 403, OAuth2 client credentials + cache token, refresh sekali saat 401, pesan 401 actionable, create/order/capture/capture-status/verify-webhook, debug_id 4xx, 503 tanpa secret, webhook diteruskan ke PHP (200/5xx), probe, 404, mode live.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
