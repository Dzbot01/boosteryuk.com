//node scripts/test-emeterai.mjs
// Gateway e-Meterai Resmi.ID di Worker + endpoint uji khusus admin + integrasi Rekber.
// Kunci API (dk_live_/dk_test_) hanya di Worker secret; mode test hanya lewat
// RESMI_TEST_GATEWAY_KEY yang dipegang endpoint admin.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const read = (f) => readFileSync(f, 'utf8');
const gatewaySrc = read('worker/emeterai-gateway.js');
const proxySrc = read('worker/app-api-proxy.js');
const phpLib = read('php-api/emeterai_lib.php');
const phpAdmin = read('php-api/emeterai.php');
const phpWebhook = read('php-api/emeterai_webhook.php');
const phpConfig = read('php-api/emeterai_config.example.php');
const rekberPhp = read('php-api/rekber.php');
const rekberLib = read('php-api/rekber_lib.php');
const page = read('src/pages/admin/AdminEmeteraiTestPage.tsx');
const api = read('src/services/emeteraiAdminApi.ts');

/* ---------- 1. Kontrak kode & keamanan ---------- */
assert.ok(gatewaySrc.includes('https://docs.resmi.id/api/ext/v1'), 'base URL Resmi.ID');
assert.match(gatewaySrc, /export const EMETERAI_PATH = "\/api\/emeterai"/, 'rute gateway internal');
assert.match(gatewaySrc, /export const EMETERAI_WEBHOOK_PATH = "\/api\/emeterai-webhook"/, 'rute webhook publik');
assert.match(gatewaySrc, /export const EMETERAI_KEY_HEADER = "X-Emeterai-Gateway-Key"/, 'kunci gateway bersama PHP');
assert.match(proxySrc, /if \(url\.pathname === EMETERAI_WEBHOOK_PATH\) return handleEmeteraiWebhook/, 'webhook terdaftar di Worker');
assert.match(proxySrc, /if \(url\.pathname === EMETERAI_PATH \|\| url\.pathname\.startsWith\(EMETERAI_PATH \+ "\/"\)\)/, 'gateway terdaftar sebelum proxy /api/*');
assert.ok(proxySrc.indexOf('EMETERAI_WEBHOOK_PATH) return handleEmeteraiWebhook') < proxySrc.indexOf('return proxyApi(request, ctx)'), 'webhook didahulukan sebelum proxy');
for (const secret of ['RESMI_API_KEY_LIVE', 'RESMI_API_KEY_TEST', 'RESMI_GATEWAY_KEY', 'RESMI_TEST_GATEWAY_KEY', 'RESMI_WEBHOOK_SECRET']) {
  assert.ok(gatewaySrc.includes(secret), `secret Worker ${secret}`);
  assert.ok(phpConfig.includes(secret), `dokumentasi secret ${secret}`);
  assert.ok(!/dk_(live|test)_[A-Za-z0-9]{8,}/.test(gatewaySrc + phpLib + phpAdmin + phpConfig), `tidak ada kunci API hardcoded (${secret})`);
}
assert.match(gatewaySrc, /apiKey\.startsWith\("dk_test_"\)/, 'mode test wajib kunci dk_test_');
assert.match(gatewaySrc, /apiKey\.startsWith\("dk_live_"\)/, 'mode live wajib kunci dk_live_');
assert.match(gatewaySrc, /env\.RESMI_TEST_GATEWAY_KEY && presented === String\(env\.RESMI_TEST_GATEWAY_KEY\)/, 'mode test hanya lewat kunci gateway admin');
assert.match(gatewaySrc, /"Idempotency-Key": idem/, 'Idempotency-Key diteruskan ke POST /emeterai');
assert.match(gatewaySrc, /MAX_PDF_BYTES = 25 \* 1024 \* 1024/, 'batas PDF 25 MB');
assert.match(gatewaySrc, /head\.startsWith\("%PDF-"\)/, 'validasi magic PDF');
assert.match(gatewaySrc, /X-Resmi-Signature/, 'header signature webhook');
assert.match(gatewaySrc, /HMAC/, 'verifikasi HMAC-SHA256');
assert.match(gatewaySrc, /Math\.abs\(Date\.now\(\) \/ 1000 - t\) > 300/, 'tolak stempel waktu > 5 menit');
assert.match(gatewaySrc, /request\.arrayBuffer\(\)/, 'HMAC dihitung dari body mentah');
assert.match(phpAdmin, /cp_require_admin/, 'endpoint uji memverifikasi role admin dari DB');
assert.ok(phpAdmin.indexOf("require_once __DIR__ . '/emeterai_lib.php'") < phpAdmin.indexOf("$_SERVER['REQUEST_METHOD'] !== 'POST'"),
  'emeterai_lib.php dimuat sebelum pengecekan method (em_json_out sudah ada saat GET/OPTIONS)');
assert.ok(phpAdmin.indexOf("require_once __DIR__ . '/rekber_pdf_lib.php'") > phpAdmin.indexOf("case 'sample_pdf':"),
  'rekber_pdf_lib.php dimuat malas hanya saat sample_pdf (tidak memblokir ping/info/stamp)');
assert.match(phpAdmin, /'mode' => 'test'/, 'endpoint uji memaksa mode test');
assert.match(phpAdmin, /strtolower\(\(string\)\$in\['mode'\]\) !== 'test'/, 'mode live ditolak di halaman uji');
assert.match(phpAdmin, /em_assert_test_job/, 'job yang tampil admin dipastikan mode test');
assert.match(phpWebhook, /hash_equals\(\$expected, \$provided\)/, 'webhook PHP memverifikasi kunci Worker');
assert.match(phpWebhook, /ON DUPLICATE KEY UPDATE/, 'webhook idempoten berdasarkan job_id');
assert.match(phpWebhook, /Event mode TEST tidak boleh mengubah data room produksi/, 'event test tidak mengubah room live');
assert.match(rekberPhp, /em_stamp_pdf\(\$pdf, 'RK-' \. \$room\['id'\]/, 'dokumen resmi Rekber dibubuhi e-Meterai live');
assert.match(rekberPhp, /'idempotency_key' => 'RK-DOC-' \. \$room\['id'\]/, 'idempotensi per room (tidak ditagih dua kali)');
assert.match(rekberLib, /emeterai_serial_number/, 'nomor seri tersimpan di room');
assert.match(page, /MODE TES SAJA/, 'label mode tes di halaman admin');
assert.match(api, /mode: 'test'/, 'klien admin mengirim mode test');
assert.match(read('src/App.tsx'), /admin\/emeterai-test.*AdminEmeteraiTestPage/, 'rute adminOnly terpasang');
assert.match(read('src/components/SideMenu.tsx'), /admin:emeterai-test/, 'menu admin terdaftar');
assert.match(read('src/lib/hiddenMenu.ts'), /'admin:emeterai-test': \['\/admin\/emeterai-test'\]/, 'pemetaan hidden menu');

/* ---------- 2. Fungsional Worker dengan stub fetch ---------- */
let calls = [];
let originStatus = 200;
let originBody = { ok: true };
let stampSequence = ['queued', 'processing', 'stamped'];
let resmiResponder = null;
const STAMPED_PDF = '%PDF-1.4\nstamped by resmi.id\n%%EOF\n';

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  let body = init.body;
  if (body instanceof FormData) {
    const entries = [];
    for (const [k, v] of body.entries()) {
      entries.push({ key: k, value: typeof v === 'string' ? v : { name: v.name, size: v.size, type: v.type, head: new TextDecoder().decode(new Uint8Array(await v.arrayBuffer()).slice(0, 5)) } });
    }
    body = entries;
  } else if (body && typeof body !== 'string') {
    body = typeof body === 'object' && 'arrayBuffer' in body ? Buffer.from(await body.arrayBuffer()) : body;
  }
  calls.push({ url: u, method, headers, body });
  if (u.startsWith('https://docs.resmi.id/api/ext/v1')) {
    if (resmiResponder) return resmiResponder(u, method, headers, body);
    if (u.endsWith('/emeterai/info')) return new Response(JSON.stringify({ data: { mode: 'test', price_idr: 0, scopes: ['emeterai'] } }), { status: 200 });
    if (u.endsWith('/emeterai/document-types')) return new Response(JSON.stringify({ data: { document_types: ['Surat Pernyataan', 'Dokumen Transaksi'] } }), { status: 200 });
    if (u.endsWith('/emeterai') && method === 'POST') {
      return new Response(JSON.stringify({ data: { id: 'JOB-1', status: 'queued', mode: headers.get('Authorization')?.includes('dk_test_') ? 'test' : 'live', serial_number: null } }), { status: 202 });
    }
    if (/\/emeterai\/[^/]+$/.test(u) && method === 'GET') {
      const status = stampSequence.shift() || 'stamped';
      return new Response(JSON.stringify({ data: { id: 'JOB-1', status, mode: 'test', serial_number: status === 'stamped' ? 'SIM-0001' : null } }), { status: 200 });
    }
    if (u.endsWith('/emeterai/JOB-1/file')) return new Response(STAMPED_PDF, { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    return new Response(JSON.stringify({ error: { code: 'not_found', message: 'tidak ada' } }), { status: 404 });
  }
  return new Response(JSON.stringify(originBody), { status: originStatus, headers: { 'Content-Type': 'application/json' } });
};

const dir = mkdtempSync(path.join(tmpdir(), 'worker-emeterai-'));
try {
  const { outputFiles } = await build({
    stdin: { contents: `export { default as worker } from './worker/app-api-proxy.js';`, resolveDir: process.cwd(), sourcefile: 'entry.js' },
    bundle: true, platform: 'node', format: 'cjs', write: false,
  });
  const file = path.join(dir, 'worker.cjs');
  writeFileSync(file, outputFiles[0].text);
  const { worker } = createRequire(import.meta.url)(file);
  const env = {
    ASSETS: { fetch: async () => new Response('statis', { status: 200 }) },
    RESMI_API_KEY_LIVE: 'dk_live_1234567890abcdef',
    RESMI_API_KEY_TEST: 'dk_test_1234567890abcdef',
    RESMI_GATEWAY_KEY: 'LIVE-GATEWAY-KEY',
    RESMI_TEST_GATEWAY_KEY: 'ADMIN-TEST-KEY',
    RESMI_WEBHOOK_SECRET: 'WEBHOOK-SECRET',
  };
  const ctx = { waitUntil: () => {} };
  const json = async (res) => ({ status: res.status, body: await res.json() });
  const post = async (p, payload, key = 'LIVE-GATEWAY-KEY', extra = {}) => json(await worker.fetch(new Request('https://app.boosteryuk.com' + p, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Emeterai-Gateway-Key': key } : {}), ...extra },
    body: JSON.stringify(payload || {}),
  }), env, ctx));

  /* --- ping: tidak membocorkan kunci API --- */
  calls = [];
  const ping = await post('/api/emeterai/ping', {}, '');
  assert.equal(ping.status, 200);
  assert.equal(ping.body.success, true);
  assert.equal(ping.body.live_key_set, true);
  assert.equal(ping.body.test_key_set, true);
  assert.ok(!JSON.stringify(ping.body).includes('dk_live_'), 'ping tidak membocorkan kunci live');
  assert.ok(!JSON.stringify(ping.body).includes('dk_test_'), 'ping tidak membocorkan kunci test');

  /* --- otorisasi & pemisahan mode --- */
  assert.equal((await post('/api/emeterai/info', {}, '')).status, 403, 'tanpa kunci gateway ditolak');
  assert.equal((await post('/api/emeterai/info', {}, 'SALAH')).status, 403, 'kunci salah ditolak');
  calls = [];
  const liveInfo = await post('/api/emeterai/info');
  assert.equal(liveInfo.body.mode, 'live');
  assert.ok(calls.some((c) => c.headers.get('Authorization') === 'Bearer dk_live_1234567890abcdef'), 'live memakai kunci dk_live_');
  calls = [];
  const testInfo = await post('/api/emeterai/info', {}, 'ADMIN-TEST-KEY', { 'X-Emeterai-Test': '1' });
  assert.equal(testInfo.body.mode, 'test', 'kunci gateway admin menentukan mode test');
  assert.ok(calls.some((c) => c.headers.get('Authorization') === 'Bearer dk_test_1234567890abcdef'), 'test memakai kunci dk_test_');
  calls = [];
  const spoof = await post('/api/emeterai/info', { mode: 'test' }, 'LIVE-GATEWAY-KEY', { 'X-Emeterai-Test': '1' });
  assert.equal(spoof.body.mode, 'live', 'kunci live tidak bisa memalsukan mode test lewat header/body');
  assert.equal((await post('/api/emeterai/info', {}, 'ADMIN-TEST-KEY', {}, {})).body.mode, 'test');

  /* --- unconfigured key → 503 --- */
  const badEnv = { ...env, RESMI_API_KEY_LIVE: '' };
  const unconf = await json(await worker.fetch(new Request('https://app.boosteryuk.com/api/emeterai/info', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Emeterai-Gateway-Key': 'LIVE-GATEWAY-KEY' }, body: '{}',
  }), badEnv, ctx));
  assert.equal(unconf.status, 503);
  assert.equal(unconf.body.code, 'WORKER_UNCONFIGURED');

  /* --- document-types & info --- */
  const types = await post('/api/emeterai/document-types');
  assert.equal(types.body.success, true);
  assert.ok(types.body.data.document_types.includes('Surat Pernyataan'));

  /* --- submit multipart --- */
  const makeSubmit = async (fileText, fields, key = 'LIVE-GATEWAY-KEY', idem = 'RK-DOC-1') => {
    const form = new FormData();
    if (fileText) form.append('file', new Blob([fileText], { type: 'application/pdf' }), 'dokumen.pdf');
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    return json(await worker.fetch(new Request('https://app.boosteryuk.com/api/emeterai/submit', {
      method: 'POST', headers: { 'X-Emeterai-Gateway-Key': key, 'Idempotency-Key': idem }, body: form,
    }), env, ctx));
  };
  assert.equal((await makeSubmit('bukan-pdf', { document_type: 'Surat Pernyataan' })).body.code, 'invalid_pdf');
  assert.equal((await makeSubmit('%PDF-1.4\n', {})).body.code, 'invalid_document_type');
  assert.equal((await makeSubmit('%PDF-1.4\n', { document_type: 'Surat Pernyataan', corner: 'salah' })).body.code, 'invalid_position');
  calls = [];
  const okSubmit = await makeSubmit('%PDF-1.4\nhello', {
    document_type: 'Surat Pernyataan', document_number: 'RK-1', corner: 'bottom_right', external_ref: 'RK1',
  }, 'LIVE-GATEWAY-KEY', 'RK-DOC-1');
  assert.equal(okSubmit.status, 200);
  assert.equal(okSubmit.body.http, 202, 'status upstream 202 Accepted');
  assert.equal(okSubmit.body.data.id, 'JOB-1');
  const upstream = calls.find((c) => c.url.endsWith('/api/ext/v1/emeterai') && c.method === 'POST');
  assert.ok(upstream, 'POST /emeterai dipanggil');
  assert.equal(upstream.headers.get('Idempotency-Key'), 'RK-DOC-1', 'Idempotency-Key diteruskan');
  assert.equal(upstream.headers.get('Authorization'), 'Bearer dk_live_1234567890abcdef');
  assert.ok(Array.isArray(upstream.body) && upstream.body.some((f) => f.key === 'file' && f.value.head === '%PDF-'), 'file PDF ikut terkirim');
  assert.ok(upstream.body.some((f) => f.key === 'document_type' && f.value === 'Surat Pernyataan'));

  /* --- status & file --- */
  calls = [];
  const st = await post('/api/emeterai/status', { id: 'JOB-1' }, 'ADMIN-TEST-KEY');
  assert.equal(st.body.data.status, 'queued');
  assert.equal(calls.find((c) => c.url.includes('/emeterai/JOB-1')).headers.get('Authorization'), 'Bearer dk_test_1234567890abcdef');
  const pdfFile = await post('/api/emeterai/file', { id: 'JOB-1' }, 'ADMIN-TEST-KEY');
  assert.equal(pdfFile.body.success, true);
  assert.equal(Buffer.from(pdfFile.body.pdf_base64, 'base64').toString('utf8'), STAMPED_PDF);

  /* --- stamp: polling直到 stamped lalu unduh PDF --- */
  stampSequence = ['queued', 'processing', 'stamped'];
  calls = [];
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => originalSetTimeout(fn, 0); // percepat polling di test
  try {
    const stamped = await post('/api/emeterai/stamp', {
      pdf_base64: Buffer.from('%PDF-1.4\nlocal').toString('base64'),
      document_type: 'Surat Pernyataan', document_number: 'RK-2', idempotency_key: 'RK-DOC-2',
    }, 'LIVE-GATEWAY-KEY');
    assert.equal(stamped.status, 200);
    assert.equal(stamped.body.job.status, 'stamped');
    assert.equal(stamped.body.job.serial_number, 'SIM-0001');
    assert.equal(Buffer.from(stamped.body.pdf_base64, 'base64').toString('utf8'), STAMPED_PDF);
    assert.equal(calls.filter((c) => /\/emeterai\/JOB-1$/.test(c.url)).length, 3, 'polling queued → processing → stamped');
  } finally { globalThis.setTimeout = originalSetTimeout; }

  /* --- pemetaan kode galat Resmi.ID --- */
  resmiResponder = () => new Response(JSON.stringify({ error: { code: 'insufficient_balance', message: 'Saldo kurang' } }), { status: 402 });
  const bal = await post('/api/emeterai/info');
  assert.equal(bal.status, 402);
  assert.equal(bal.body.code, 'insufficient_balance');
  assert.match(bal.body.message, /Saldo kurang/);
  resmiResponder = () => new Response(JSON.stringify({ error: { code: 'test_limit', message: 'Batas harian tercapai' } }), { status: 429 });
  assert.equal((await post('/api/emeterai/info', {}, 'ADMIN-TEST-KEY')).status, 429);
  resmiResponder = null;

  /* --- webhook HMAC dari body mentah --- */
  const rawBody = JSON.stringify({ event: 'emeterai.stamped', data: { id: 'JOB-1', status: 'stamped', mode: 'live', serial_number: 'SERI-1', external_ref: 'RK1' }, created_at: new Date().toISOString() });
  const t = String(Math.floor(Date.now() / 1000));
  const hmacHex = async (secret, text) => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))).map((b) => b.toString(16).padStart(2, '0')).join('');
  };
  const wh = (body, header) => worker.fetch(new Request('https://app.boosteryuk.com/api/emeterai-webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Resmi-Signature': header }, body,
  }), env, ctx);
  const goodSig = `t=${t},v1=${await hmacHex(env.RESMI_WEBHOOK_SECRET, t + '.' + rawBody)}`;
  calls = [];
  assert.equal((await json(await wh(rawBody, goodSig))).status, 200);
  const forwarded = calls.find((c) => c.url.endsWith('/api/emeterai_webhook.php'));
  assert.ok(forwarded, 'event sah diteruskan ke PHP');
  assert.equal(forwarded.headers.get('X-Emeterai-Gateway-Key'), env.RESMI_GATEWAY_KEY);
  assert.equal((await json(await wh(rawBody.replace('SERI-1', 'SERI-TAMpered'), goodSig))).status, 400, 'body diubah → tanda tangan ditolak');
  assert.equal((await json(await wh(rawBody, `t=${Number(t) - 600},v1=${await hmacHex(env.RESMI_WEBHOOK_SECRET, (Number(t) - 600) + '.' + rawBody)}`))).status, 400, 'stempel > 5 menit ditolak');
  assert.equal((await json(await wh(rawBody, `t=${t},v1=${'0'.repeat(64)}`))).status, 400);
  originStatus = 500; originBody = { ok: false };
  assert.equal((await json(await wh(rawBody, goodSig))).status, 500, 'PHP gagal → 5xx agar Resmi.ID mengulang');
  originStatus = 200; originBody = { ok: true };
  const whProbe = await json(await worker.fetch(new Request('https://app.boosteryuk.com/api/emeterai-webhook?probe=1'), env, ctx));
  assert.equal(whProbe.body.success, true);

  console.log('PASS: e-Meterai Worker (mode secret, idempotensi, polling, webhook HMAC) + admin test + Rekber live.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
