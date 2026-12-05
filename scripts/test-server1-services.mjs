// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-server1-services.mjs
// Test ini MENGUNCI jalur katalog layanan SERVER 1 pada versi ASLI milik pemilik:
//   frontend  --POST /api/services.php {"token","id":""}-->  php-api/services.php
//   services.php --POST $BASE_URL/services (api_id, api_key)--> Fayupedia
//   services.php membalas respons Fayupedia MENTAH (array layanan) tanpa diubah.
//
// Tujuannya supaya file itu tidak lagi hilang dari repo atau terganti versi bikinan
// (cache, envelope {ok,...}, probe, dsb.) yang mengubah alur API yang sudah jalan.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const Parser = require('php-parser');
const parser = new Parser({ parser: { php7: true } });

/* ---------- 1. services.php versi asli ada di repo & sintaksnya sah ---------- */
assert.ok(fs.existsSync('php-api/services.php'), 'php-api/services.php ada di repo');
const php = fs.readFileSync('php-api/services.php', 'utf8');
parser.parseCode(php, 'php-api/services.php');

/* ---------- 2. Logika asli dipertahankan apa adanya ---------- */
assert.match(php, /header\('Content-Type: application\/json'\);/, 'header JSON');
assert.match(php, /header\('Access-Control-Allow-Origin: \*'\);/, 'CORS terbuka');
assert.match(php, /header\('Access-Control-Allow-Methods: POST'\);/, 'metode POST');
assert.match(php, /header\('Access-Control-Allow-Headers: Content-Type, Accept'\);/, 'header yang diizinkan');
assert.match(php, /require_once __DIR__ \. '\/config\.php'; \/\/ \$API_ID, \$API_KEY, \$BASE_URL ada di sini/, 'kredensial dibaca dari config.php, tidak ditulis di file ini');
assert.match(php, /\$input = json_decode\(file_get_contents\('php:\/\/input'\), true\);/, 'input frontend dibaca dari body JSON');
assert.match(php, /\$id = \$input\['id'\] \?\? '';/, 'field id diterima walau tidak dipakai (sama seperti invokeProxy)');
assert.match(php, /'api_id'  => \$API_ID,   \/\/ dari config\.php/, 'api_id dari config.php');
assert.match(php, /'api_key' => \$API_KEY,  \/\/ dari config\.php/, 'api_key dari config.php');
assert.match(php, /\$FAYUPEDIA_URL = \$BASE_URL \. 'services'; \/\/ dari config\.php/, 'URL provider: $BASE_URL + services (tanpa slash tambahan)');
assert.match(php, /curl_setopt\(\$ch, CURLOPT_POST, 1\);/, 'POST ke provider');
assert.match(php, /curl_setopt\(\$ch, CURLOPT_POSTFIELDS, \$postfields\);/, 'body = api_id + api_key');
assert.match(php, /curl_setopt\(\$ch, CURLOPT_RETURNTRANSFER, true\);/, 'respons ditangkap, bukan dicetak');
assert.match(php, /curl_setopt\(\$ch, CURLOPT_TIMEOUT, 30\);/, 'timeout 30 detik (angka asli)');
assert.match(php, /curl_setopt\(\$ch, CURLOPT_SSL_VERIFYPEER, true\);/, 'verifikasi SSL aktif');
assert.match(php, /\$httpcode = curl_getinfo\(\$ch, CURLINFO_HTTP_CODE\);/, 'kode HTTP provider diperiksa');
assert.match(php, /'msg' => 'Gagal terhubung ke Server: ' \. \$error/, 'gagal cURL -> status:false + msg (kunci "msg", dibaca frontend)');
assert.match(php, /if \(\$httpcode !== 200\) \{\n    http_response_code\(\$httpcode\);/, 'HTTP selain 200 diteruskan apa adanya');
assert.match(php, /'msg' => 'Error HTTP ' \. \$httpcode,\n        'raw' => \$response/, 'pesan Error HTTP + raw untuk diagnosa');
assert.match(php, /\/\/ 6\. Forward response Fayupedia mentah-mentah\necho \$response;\nexit;/, 'respons provider diteruskan MENTAH (tidak dibungkus envelope apa pun)');

/* ---------- 3. Tambahan bikinan PR #136 harus SUDAH DICABUT ---------- */
for (const terlarang of [
  'services_list_cache.json', 'svc_out', 'svc_cache_read', 'ob_start', "$_GET['probe']",
  "'server'  => 1", 'BK_SVC_TTL', 'stale',
]) {
  assert.ok(!php.includes(terlarang), `services.php tidak lagi mengandung "${terlarang}" (logika cache/envelope bikinan sudah dicabut)`);
}
assert.ok(!php.includes('configdb.php'), 'katalog Server 1 tidak menyentuh MySQL (seperti aslinya)');

/* ---------- 4. Frontend kembali ke versi sebelum PR #136 ---------- */
const proxy = fs.readFileSync('src/supabase.ts', 'utf8');
assert.match(proxy, /services: `\$\{API_BASE_URL\}\/services\.php`,/, 'Server 1 -> /api/services.php');
assert.match(proxy, /if \(payload\.action === 'order'\) \{/, 'cabang order tidak berubah');
assert.match(proxy, /\} else \{\n      body\.id = payload\.id;\n    \}/, 'payload services kembali ke {token, id} saja');
// Routing endpoint per server (server 2/3/4 -> file providernya) memang memeriksa
// payload.action === 'services'; yang harus hilang adalah cabang PENGISIAN BODY.
assert.ok(!proxy.includes("} else if (payload.action === 'services') {"), 'cabang body khusus services dicabut (field "server" tidak dikirim lagi)');
for (const rute of ['naizop_services.php', 'medanpedia_services.php', 'smmgen_services.php']) {
  assert.match(proxy, new RegExp(rute.replace('.', '\\.')), `rute ${rute} tetap ada`);
}
assert.match(proxy, /Server balas HTML bukan JSON\. Cek \$\{endpoint\}/, 'pesan balasan bukan JSON tidak berubah');

const api = fs.readFileSync('src/services/servicesApi.ts', 'utf8');
assert.match(api, /const msg = \(edge\.data as \{ msg\?: string; message\?: string \}\)\?\.msg \|\| 'Daftar layanan tidak tersedia\.';/, 'pesan gagal dibaca dari kunci "msg" (sesuai balasan services.php asli)');
assert.match(api, /export async function fetchServices\(server: 1 \| 2 \| 3 \| 4 = 1\)/, 'Server 1 tetap default');
assert.match(api, /invokeProxy<unknown>\(\{ action: 'services', server: 3, id: '' \}\)\.catch\(\(\) => null\)/, 'gabungan layanan Server 3 (M3:) tidak berubah');

const overview = fs.readFileSync('src/pages/OverviewPage.tsx', 'utf8');
assert.match(overview, /if \(r\.ok\) setServices\(r\.services\);\n      setLoading\(false\);/, 'pemuatan layanan Overview kembali seperti semula');
assert.match(overview, /\n  \}, \[\]\);\n/, 'effect layanan Overview bergantung [] lagi');
assert.ok(!overview.includes('data-layanan-gagal'), 'UI pesan gagal bikinan dicabut dari Overview');
assert.ok(!overview.includes('data-muat-ulang-layanan'), 'tombol muat ulang bikinan dicabut dari Overview');
assert.match(overview, /Layanan belum tersedia\./, 'teks kosong asli dipertahankan');

/* ---------- 5. Perilaku jalur asli (bundle + fetch stub, tanpa jaringan) ---------- */
async function load(entry) {
  const { outputFiles } = await build({
    stdin: { contents: entry, resolveDir: process.cwd() },
    bundle: true, write: false, format: 'cjs', platform: 'node',
    define: { 'import.meta.env.VITE_API_URL': 'undefined' },
    plugins: [{ name: 'tenant', setup(b) {
      b.onResolve({ filter: /lib\/tenant$/ }, () => ({ path: 'tenant', namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const markupFactor=()=>1;' }));
    } }],
  });
  const mod = { exports: {} };
  const context = { module: mod, exports: mod.exports, fetch: globalThis.fetch, localStorage: { getItem: () => 'TOKEN-UJI' }, window: { location: { hostname: 'boosteryuk.com' } }, performance, Date, console, Event };
  vm.runInNewContext(outputFiles[0].text, context);
  return mod.exports;
}

// Bentuk balasan Fayupedia yang diteruskan services.php: ARRAY mentah.
const MENTAH = [
  { service: '101', name: 'Followers Instagram', category: 'Instagram', type: 'Default', rate: 1000, min: 50, max: 100000 },
  { service: '102', name: 'Likes TikTok', category: 'TikTok', type: 'Default', rate: 900, min: 10, max: 50000 },
];
const GM = { ok: true, services: [{ service: '55', name: 'Google Maps Review', category: 'Google Maps', type: 'Default', rate: 2000, min: 1, max: 100 }] };

const requests = [];
let jawab = { services: () => new Response(JSON.stringify(MENTAH)), gm: () => new Response(JSON.stringify(GM)) };
globalThis.fetch = async (url, opts) => {
  const body = opts?.body ? JSON.parse(opts.body) : null;
  requests.push({ url: String(url), body });
  const u = String(url);
  if (u.endsWith('v1pedia_services.php')) return new Response(JSON.stringify({ok:true,services:[{id: '17', name: 'Squad', category: 'Mobile Legend Squad Verified', type: 'Default', rate: 50000, min: 100, max: 200000}]}));
  if (u.endsWith('medanpedia_services.php')) return jawab.gm();
  if (u.endsWith('naizop_services.php')) return jawab.naizop();
  if (u.endsWith('smmgen_services.php')) return jawab.smmgen();
  if (u.endsWith('/services.php')) return jawab.services();
  throw new Error('unexpected ' + u);
};
jawab.naizop = () => new Response(JSON.stringify({ ok: true, services: [] }));
jawab.smmgen = () => new Response(JSON.stringify({ ok: true, services: [] }));

const m = await load("export { fetchServices, applyMarkup } from './src/services/servicesApi';export { invokeProxy } from './src/supabase';");

/* 5a. Jalur asli: array mentah Fayupedia dinormalisasi frontend */
let r = await m.fetchServices();
const req = requests.find((x) => x.url.endsWith('/services.php'));
assert.ok(req, 'frontend memanggil /api/services.php');
assert.equal(req.url, 'https://boosteryuk.com/api/services.php', 'URL lengkap Server 1');
assert.equal(JSON.stringify(req.body), JSON.stringify({ token: 'TOKEN-UJI', id: '' }), 'payload asli {token,id} - tanpa field tambahan');
assert.equal(r.ok, true, 'katalog Server 1 dimuat dari balasan mentah');
assert.equal(JSON.stringify(r.services.map((s) => s.id)), JSON.stringify(['101', '102', 'M3:55', 'V1:17']), 'layanan Server 1 + gabungan Server 3 dan V1' );
assert.equal(r.services[0].rate, 1000, 'tarif provider apa adanya');
assert.equal(m.applyMarkup(1000), 5425, 'markup web tetap dihitung di frontend');

/* 5b. services.php membalas {status:false,msg} (HTTP 200) -> msg sampai ke UI */
requests.length = 0;
jawab.services = () => new Response(JSON.stringify({ status: false, msg: 'Gagal terhubung ke Server: Connection timed out' }));
r = await m.fetchServices();
assert.equal(r.ok, false);
assert.equal(r.message, 'Gagal terhubung ke Server: Connection timed out', 'msg dari services.php diteruskan');

/* 5c. services.php membalas HTTP 500 + {status:false,msg} -> msg juga sampai */
jawab.services = () => new Response(JSON.stringify({ status: false, msg: 'Error HTTP 503' }), { status: 500 });
r = await m.fetchServices();
assert.equal(r.ok, false);
assert.equal(r.message, 'Error HTTP 503', 'msg pada jawaban non-2xx diteruskan');

/* 5d. Endpoint tidak ada (404 HTML dari hosting) -> terdeteksi sebagai bukan JSON */
jawab.services = () => new Response('<html>404 Not Found</html>', { status: 404, headers: { 'Content-Type': 'text/html' } });
r = await m.fetchServices();
assert.equal(r.ok, false);
assert.match(r.message, /Server balas HTML bukan JSON/, 'jawaban HTML terdeteksi');
assert.match(r.message, /services\.php/, 'pesan menyebut endpoint Server 1');

/* 5e. Rute server lain tidak berubah */
requests.length = 0;
await m.fetchServices(2);
assert.ok(requests.some((x) => x.url.endsWith('/naizop_services.php')), 'Server 2 -> naizop_services.php');
requests.length = 0;
await m.fetchServices(4);
assert.ok(requests.some((x) => x.url.endsWith('/smmgen_services.php')), 'Server 4 -> smmgen_services.php');

console.log('PASS jalur asli API layanan Server 1 dipulihkan: php-api/services.php = versi pemilik (config.php -> $BASE_URL/services, POST api_id/api_key, timeout 30, SSL verify, msg Gagal terhubung/Error HTTP, forward respons Fayupedia mentah) tanpa cache/envelope bikinan; frontend kembali mengirim {token,id} ke /api/services.php, meneruskan msg, rute Server 2/3/4 tidak berubah.');
process.exit(0);
