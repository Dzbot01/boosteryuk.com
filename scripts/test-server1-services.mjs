// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-server1-services.mjs
// Jalur API katalog layanan SERVER 1: frontend -> POST /api/services.php -> provider.
// Endpoint itu dulu hanya ada di hosting (tidak di repo), jadi sekali folder /api
// diganti, Server 1 tidak bisa memuat layanan dan Overview ikut kosong.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const Parser = require('php-parser');
const parser = new Parser({ parser: { php7: true } });

/* ---------- 1. Endpoint Server 1 ada di repo & sintaksnya sah ---------- */
assert.ok(fs.existsSync('php-api/services.php'), 'php-api/services.php ada di repo (bisa diupload ulang)');
const php = fs.readFileSync('php-api/services.php', 'utf8');
parser.parseCode(php, 'php-api/services.php');

/* ---------- 2. Kontrak endpoint ---------- */
assert.match(php, /header\('Access-Control-Allow-Origin: \*'\);/, 'CORS terbuka seperti endpoint katalog lain');
assert.match(php, /header\('Content-Type: application\/json; charset=utf-8'\);/, 'selalu membalas JSON');
assert.match(php, /header\('Cache-Control: no-store'\);/, 'katalog tidak di-cache browser');
assert.match(php, /=== 'OPTIONS'\) \{ http_response_code\(204\); exit; \}/, 'preflight OPTIONS dijawab 204');
assert.match(php, /ini_set\('display_errors', '0'\);/, 'peringatan PHP tidak boleh merusak body JSON');
assert.match(php, /error_reporting\(0\);/, 'sama: error tidak tercetak ke body');

/* Kredensial provider dibaca dari config.php milik hosting (kontrak order.php/order_price.php). */
assert.match(php, /\$cfgFile = __DIR__ \. '\/config\.php';/, 'config.php dibaca dari folder yang sama');
assert.match(php, /config\.php tidak ada di folder \/api/, 'tanpa config.php -> pesan actionable, bukan 500');
assert.match(php, /ob_start\(\);\nrequire \$cfgFile;\nob_end_clean\(\);/, 'BOM/spasi dari config.php dibuang supaya balasan tetap JSON murni');
assert.match(php, /\$apiId  = isset\(\$API_ID\)/, 'memakai $API_ID dari config.php');
assert.match(php, /\$apiKey = isset\(\$API_KEY\)/, 'memakai $API_KEY dari config.php');
assert.match(php, /\$base   = isset\(\$BASE_URL\)/, 'memakai $BASE_URL dari config.php');
assert.match(php, /Konfigurasi Server 1 belum lengkap/, 'konfigurasi setengah jadi ditolak dengan pesan jelas');
assert.ok(!php.includes('configdb.php'), 'katalog tidak butuh MySQL (sekali jalan walau DB mati)');

/* Panggilan ke provider harus sama dengan yang dipakai order_price.php. */
assert.match(php, /rtrim\(\(string\)\$baseUrl, '\/'\) \. '\/services'/, 'jalur provider: $BASE_URL/services');
assert.match(php, /http_build_query\(\['api_id' => \(int\)\$apiId, 'api_key' => \(string\)\$apiKey\]\)/, 'kredensial dikirim POST ke provider, tidak pernah ke browser');
assert.match(php, /CURLOPT_TIMEOUT        => 25/, 'ada batas waktu supaya UI tidak menggantung');
assert.match(php, /if \(!function_exists\('curl_init'\)\) return \[null, 'ekstensi cURL PHP tidak aktif di hosting'\];/, 'cURL hilang dilaporkan, bukan fatal');

/* Cache: file sendiri, jangan menimpa peta tarif milik order_price.php. */
assert.match(php, /define\('BK_SVC_CACHE', 'services_list_cache\.json'\)/, 'nama file cache katalog');
assert.match(php, /define\('BK_SVC_TTL', 600\)/, 'cache 10 menit seperti order_price.php');
assert.ok(!php.includes("define('BK_SVC_CACHE', 'services_cache.json')"), 'tidak menimpa services_cache.json (peta id->tarif milik order_price.php)');
assert.match(php, /if \(\$cache && \$cache\['fresh'\] && !isset\(\$_GET\['refresh'\]\)\)/, 'cache segar dipakai, ?refresh=1 memaksa ambil ulang');
assert.match(php, /svc_finish\(\$cache\['services'\], true, true, \$idFilter, \$err \?: 'provider tidak menjawab'\);/, 'provider gagal -> cache basi tetap dikirim (stale) + sebabnya di "note"');
assert.match(php, /'note'    => \$note !== '' \? \(string\)\$note : null,/, 'kolom note untuk diagnosa fallback cache');
assert.match(php, /LOCK_EX/, 'tulis cache atomik');

/* Bentuk balasan & kegagalan. */
assert.match(php, /'ok'      => true,\n        'server'  => 1,\n        'count'   => count\(\$out\),/, 'balasan sukses: ok, server, count');
assert.match(php, /'cached'  => \(bool\)\$cached,\n        'stale'   => \(bool\)\$stale,/, 'penanda cached/stale untuk diagnosa');
assert.match(php, /'services' => \$out,/, 'daftar layanan di kunci "services" (dipahami extractList frontend)');
assert.match(php, /Layanan Server 1 sedang tidak bisa dimuat: /, 'pesan gagal menyebut Server 1');
assert.match(php, /\], 503\);/, 'kegagalan memakai HTTP 503 agar frontend menampilkan message');
assert.match(php, /if \(\$server !== 1\) \{/, 'server selain 1 ditolak: tiap server punya endpointnya sendiri');
assert.match(php, /naizop_services\.php, Server 3 medanpedia_services\.php, Server 4 smmgen_services\.php/, 'pesan penolakan menunjuk endpoint yang benar');

/* Diagnostik & saringan. */
assert.match(php, /if \(isset\(\$_GET\['probe'\]\)\)/, '?probe=1 untuk memeriksa jalur tanpa memuat katalog');
assert.match(php, /\$idFilter = trim\(\(string\)\(\$body\['id'\] \?\? \$_GET\['id'\] \?\? ''\)\);/, 'id kosong = minta semua (frontend lama mengirim id:"")');
// Key provider hanya boleh dipakai untuk: baca config, validasi, POST ke provider, dan
// laporan panjang di probe. Tidak boleh muncul mentah-mentah di balasan JSON.
const barisKey = php.split('\n').filter((l) => l.includes('$apiKey') && !l.trim().startsWith('*'));
assert.equal(barisKey.length, 6, 'jumlah baris yang menyentuh $apiKey: ' + barisKey.length);
assert.ok(barisKey.every((l) => /function svc_fetch_provider|http_build_query|isset\(\$API_KEY\)|=== ''|strlen\(\$apiKey\)|svc_fetch_provider\(\$base/.test(l)), 'tiap pemakaian $apiKey sah: ' + JSON.stringify(barisKey));
assert.ok(!php.includes("'api_key' => $apiKey") && !php.includes("'api_key'   => $apiKey,"), 'isi key tidak pernah dikirim ke browser');
assert.match(php, /'api_key' => \(string\)\$apiKey/, 'key hanya dikirim ke provider (server-side)');
assert.match(php, /strlen\(\$apiKey\)/, 'probe melaporkan panjang key, bukan isi key');
assert.match(php, /'api_key'   => \$apiKey !== '' \? 'terisi \(' \. strlen\(\$apiKey\) \. ' karakter\)' : 'kosong',/, 'probe hanya melaporkan panjang key');

/* ---------- 3. Kontrak frontend ---------- */
const proxy = fs.readFileSync('src/supabase.ts', 'utf8');
assert.match(proxy, /services: `\$\{API_BASE_URL\}\/services\.php`,/, 'Server 1 memanggil /api/services.php');
assert.match(proxy, /\} else if \(payload\.action === 'services'\) \{\n\s+\/\/ Katalog layanan: endpoint harus tahu server mana yang diminta\.\n\s+\/\/ Server 1 -> services\.php, Server 2\/3\/4 -> endpoint providernya sendiri\.\n\s+body\.server = payload\.server \?\? 1;\n\s+body\.id = payload\.id \?\? '';/, 'action services ikut mengirim nomor server');

const api = fs.readFileSync('src/services/servicesApi.ts', 'utf8');
assert.match(api, /export async function fetchServices\(server: 1 \| 2 \| 3 \| 4 = 1\)/, 'Server 1 adalah default');
assert.match(api, /const gm = await invokeProxy<unknown>\(\{ action: 'services', server: 3, id: '' \}\)\.catch\(\(\) => null\);/, 'Server 3 (GM Review) digabung ke daftar Server 1, gagal tidak menjatuhkan Server 1');

const overview = fs.readFileSync('src/pages/OverviewPage.tsx', 'utf8');
assert.match(overview, /setServicesError\(r\.message \|\| 'Gagal memuat layanan Server 1\.'\);/, 'Overview menyimpan pesan gagal dari API');
assert.match(overview, /data-layanan-gagal="true"/, 'Overview menampilkan sebab kegagalan, tidak diam-diam kosong');
assert.match(overview, /data-muat-ulang-layanan="true"/, 'ada tombol muat ulang daftar layanan');
assert.match(overview, /\}, \[servicesTick\]\);/, 'tombol muat ulang benar-benar memanggil ulang API');

/* ---------- 4. Perilaku jalur (bundle + fetch stub, tanpa jaringan) ---------- */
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

const KATALOG = {
  ok: true, server: 1, count: 2, cached: false, stale: false,
  services: [
    { service: '101', name: 'Followers Instagram', category: 'Instagram', type: 'Default', rate: 1000, min: 50, max: 100000, refill: true, cancel: false, description: 'Real' },
    { service: '202', name: 'Likes TikTok', category: 'TikTok', type: 'Default', rate: 900, min: 10, max: 50000, refill: false, cancel: false, description: '' },
  ],
};
const GM = { ok: true, services: [{ service: '55', name: 'Google Maps Review', category: 'Google Maps', type: 'Default', rate: 2000, min: 1, max: 100 }] };

const requests = [];
let jawaban = { services: () => new Response(JSON.stringify(KATALOG)), gm: () => new Response(JSON.stringify(GM)) };
globalThis.fetch = async (url, opts) => {
  const body = opts?.body ? JSON.parse(opts.body) : null;
  requests.push({ url, body });
  if (url.endsWith('medanpedia_services.php')) return jawaban.gm();
  if (url.endsWith('naizop_services.php')) return jawaban.naizop();
  if (url.endsWith('smmgen_services.php')) return jawaban.smmgen();
  if (url.endsWith('/services.php')) return jawaban.services();
  throw new Error('unexpected ' + url);
};
jawaban.naizop = () => new Response(JSON.stringify({ ok: true, services: [] }));
jawaban.smmgen = () => new Response(JSON.stringify({ ok: true, services: [] }));

const m = await load("export { fetchServices, applyMarkup } from './src/services/servicesApi';export { invokeProxy } from './src/supabase';");

/* 4a. Jalur normal: Server 1 + gabungan Server 3 */
let r = await m.fetchServices();
const reqServer1 = requests.find((x) => x.url.endsWith('/services.php'));
assert.ok(reqServer1, 'frontend memanggil /api/services.php');
assert.equal(reqServer1.url, 'https://boosteryuk.com/api/services.php', 'jalur lengkap Server 1');
assert.equal(reqServer1.body.server, 1, 'nomor server ikut dikirim');
assert.equal(reqServer1.body.token, 'TOKEN-UJI', 'token login ikut dikirim');
assert.equal(reqServer1.body.id, '', 'id kosong = minta seluruh katalog');
assert.equal(r.ok, true, 'katalog Server 1 dimuat');
assert.equal(JSON.stringify(r.services.map((s) => s.id)), JSON.stringify(['101', '202', 'M3:55']), 'layanan Server 1 + GM Review ber-prefix M3:');
assert.equal(JSON.stringify(r.services.map((s) => s.source)), JSON.stringify([1, 1, 3]), 'tiap layanan menandai server asalnya');
assert.equal(r.services[0].rate, 1000, 'tarif provider apa adanya (markup dihitung frontend)');
assert.equal(m.applyMarkup(1000), 5425, 'markup web tetap jalan di atas tarif Server 1');

/* 4b. Server 1 gagal -> pesan provider diteruskan, UI bisa menampilkannya */
requests.length = 0;
jawaban.services = () => new Response(JSON.stringify({ ok: false, server: 1, message: 'Layanan Server 1 sedang tidak bisa dimuat: provider tidak menjawab (HTTP 0). Silakan coba lagi beberapa saat.' }), { status: 503 });
r = await m.fetchServices();
assert.equal(r.ok, false, 'gagal dimuat');
assert.equal(r.services.length, 0, 'tidak ada layanan setengah jadi');
assert.match(r.message, /Layanan Server 1 sedang tidak bisa dimuat/, 'pesan dari services.php diteruskan ke UI');
assert.ok(!requests.some((x) => x.url.endsWith('medanpedia_services.php')), 'Server 3 tidak dipanggil bila Server 1 gagal');

/* 4c. Endpoint hilang (404 HTML) -> pesan menunjuk file yang harus diupload */
jawaban.services = () => new Response('<html><body>404 Not Found</body></html>', { status: 404, headers: { 'Content-Type': 'text/html' } });
r = await m.fetchServices();
assert.equal(r.ok, false);
assert.match(r.message, /Server balas HTML bukan JSON/, 'jawaban HTML terdeteksi');
assert.match(r.message, /services\.php/, 'pesan menyebut endpoint Server 1');

/* 4d. config.php belum lengkap -> 503 + pesan actionable */
jawaban.services = () => new Response(JSON.stringify({ ok: false, message: 'config.php tidak ada di folder /api, jadi katalog Server 1 tidak bisa diambil. Upload config.php yang berisi $API_ID, $API_KEY, dan $BASE_URL (satu folder dengan file ini).' }), { status: 503 });
r = await m.fetchServices();
assert.equal(r.ok, false);
assert.match(r.message, /config\.php/, 'pesan menyebut config.php');

/* 4d2. HTTP 200 tetapi {ok:false,message} -> pesan tetap diteruskan ke UI */
jawaban.services = () => new Response(JSON.stringify({ ok: false, server: 1, message: 'Konfigurasi Server 1 belum lengkap: config.php harus mengisi $API_ID, $API_KEY, dan $BASE_URL.' }));
r = await m.fetchServices();
assert.equal(r.ok, false);
assert.match(r.message, /Konfigurasi Server 1 belum lengkap/, 'pesan gagal HTTP 200 tidak tertelan');
assert.ok(!r.message.includes('Daftar layanan tidak tersedia'), 'bukan pesan umum');

/* 4e. Cache basi tetap melayani daftar (stale) */
jawaban.services = () => new Response(JSON.stringify({ ...KATALOG, cached: true, stale: true }));
r = await m.fetchServices();
assert.equal(r.ok, true, 'cache basi tetap membuat UI terisi');
assert.equal(r.services.length, 3);

/* 4f. Server lain tidak berubah jalurnya */
requests.length = 0;
await m.fetchServices(2);
assert.ok(requests.some((x) => x.url.endsWith('/naizop_services.php')), 'Server 2 tetap ke naizop_services.php');
requests.length = 0;
await m.fetchServices(4);
assert.ok(requests.some((x) => x.url.endsWith('/smmgen_services.php')), 'Server 4 tetap ke smmgen_services.php');

console.log('PASS API layanan Server 1: php-api/services.php ada di repo (sintaks sah) dengan jalur config.php -> $BASE_URL/services, cache 10 menit di file sendiri + fallback stale, probe/refresh/filter id, penolakan server selain 1, pesan gagal actionable tanpa bocor API key; frontend mengirim server:1 ke /api/services.php, meneruskan pesan gagal, dan Overview menampilkannya + tombol muat ulang.');
process.exit(0);
