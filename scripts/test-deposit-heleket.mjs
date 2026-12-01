// Deposit kripto Heleket: kanal di halaman deposit, endpoint php-api/heleket.php,
// penerusan webhook Worker (app.boosteryuk.com/api/heleket-webhook) ke PHP, dan
// kartu invoice di /deposit/HELEKET.
//
// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-deposit-heleket.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const parser = new (require('php-parser'))({ parser: { php7: true } });
const read = (p) => readFileSync(p, 'utf8');

/* ---------- 0. Sintaks PHP valid (tidak ada binary php di sandbox) ---------- */
for (const f of ['heleket.php', 'heleket_lib.php', 'heleket_webhook.php', 'heleket_config.example.php']) {
  parser.parseCode(read('php-api/' + f), f);
}

/* ---------- 1. Worker: webhook Heleket ---------- */
const worker = read('worker/app-api-proxy.js');
assert.match(worker, /const HELEKET_WEBHOOK_PATH = "\/api\/heleket-webhook";/, 'rute webhook Heleket');
assert.match(worker, /const HELEKET_WEBHOOK_PHP = "\/api\/heleket_webhook\.php";/, 'webhook diteruskan ke PHP');
assert.match(worker, /if \(url\.pathname === HELEKET_WEBHOOK_PATH\) return handleHeleketWebhook\(request, ctx\);/, 'rute webhook terdaftar');
assert.ok(worker.indexOf('HELEKET_WEBHOOK_PATH) return handleHeleketWebhook') < worker.indexOf('return proxyApi(request, ctx)'), 'rute Heleket diperiksa sebelum proxy /api/*');
const mulai = worker.indexOf('async function handleHeleketWebhook(request, ctx) {');
assert.ok(mulai > 0, 'handler webhook Heleket ada');
const handler = worker.slice(mulai, worker.indexOf('export default {', mulai));
assert.match(handler, /const target = ORIGIN \+ HELEKET_WEBHOOK_PHP;/, 'tujuan penerusan = PHP di hosting');
assert.match(handler, /"X-Webhook-Source-IP": request\.headers\.get\("cf-connecting-ip"\) \|\| ""/, 'IP asal webhook ikut dikirim untuk whitelist');
assert.match(handler, /const result = await callOrigin\(fwd, target, buf, ctx\);/, 'body mentah diteruskan lewat callOrigin (cookie + 429 sama seperti webhook lain)');
assert.match(handler, /phpStatus = result\.res\.status >= 200 && result\.res\.status < 300 && php\.ok !== false \? 200 : 500;/, '200 hanya bila PHP menerima; selain itu 500 supaya Heleket retry');
assert.match(handler, /if \(request\.method\.toUpperCase\(\) !== "POST"\) return jsonOut\(\{ success: false, message: "Gunakan POST\." \}, 405\);/, 'hanya POST');
assert.match(handler, /if \(Date\.now\(\) < blockedUntil\) \{/, 'origin 429 = 503 + Retry-After');
assert.ok(!/HELEKET_API_KEY|api_key.*heleket/i.test(worker), 'kunci Heleket tidak pernah masuk Worker');
assert.ok(!worker.includes('https://api.heleket.hk'), 'Worker tidak memanggil API Heleket langsung (sign butuh MD5, tetap di PHP)');
assert.ok(!/fetch\(\s*["'`]https:\/\/api\.heleket/.test(worker), 'tidak ada fetch ke host Heleket');
assert.match(worker, /if \(url\.pathname === "\/api\/__source-ip"\) \{/, 'rute diagnostik IP keluar ada');
assert.match(worker, /ip: request\.headers\.get\("cf-connecting-ip"\) \|\| "",/, 'membalas IP publik pemanggil sendiri');
assert.match(worker, /IP ini milik pemanggil\./, 'ada catatan supaya IP browser tidak keliru didaftarkan ke allowlist');
assert.ok(worker.indexOf('"/api/__source-ip"') < worker.indexOf('return proxyApi(request, ctx)'), 'rute diagnostik diperiksa sebelum proxy /api/*');
assert.ok(worker.indexOf('"/api/__health"') < worker.indexOf('"/api/__source-ip"'), 'health tetap rute pertama');

/* ---------- 2. Fungsional Worker dengan stub fetch ---------- */
const cacheStore = { async match() { return undefined; }, async put() {}, async delete() { return false; } };
globalThis.caches = { default: cacheStore, open: async () => cacheStore };
let calls = [];
let originResponder = () => ({ status: 200, body: { ok: true } });
globalThis.fetch = async (url, init) => {
  const headers = new Headers((init && init.headers) || {});
  calls.push({
    url: String(url),
    method: (init && init.method) || 'GET',
    ip: headers.get('X-Webhook-Source-IP'),
    ct: headers.get('Content-Type'),
    body: init && init.body ? Buffer.from(init.body).toString('utf8') : undefined,
  });
  const r = originResponder(String(url));
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
};
const dir = mkdtempSync(path.join(tmpdir(), 'heleket-worker-'));
try {
  const { outputFiles } = await build({
    stdin: { contents: `export { default as worker } from './worker/app-api-proxy.js';`, resolveDir: process.cwd(), sourcefile: 'entry.js' },
    bundle: true, platform: 'node', format: 'cjs', write: false,
  });
  const file = path.join(dir, 'worker.cjs');
  writeFileSync(file, outputFiles[0].text);
  const { worker: mod } = require(file);
  const env = { ASSETS: { fetch: async () => new Response('statis', { status: 200 }) } };
  const ctx = { waitUntil: () => {} };
  const json = async (res) => ({ status: res.status, body: await res.json(), cache: res.headers.get('Cache-Control') });

  /* webhook: body mentah + IP asal diteruskan ke PHP */
  calls = [];
  const payload = JSON.stringify({ uuid: 'HK-1', order_id: 'BY-7-abc', payment_status: 'paid', sign: 'abc123' });
  let r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/heleket-webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '31.133.220.8' }, body: payload,
  }), env, ctx));
  assert.equal(r.status, 200);
  assert.equal(r.body.success, true);
  assert.equal(r.body.diterima, true);
  assert.equal(r.body.php.ok, true, 'balasan PHP diteruskan untuk log Heleket');
  assert.equal(r.cache, 'no-store', 'webhook tidak pernah di-cache');
  assert.equal(calls.length, 1, 'satu penerusan ke origin');
  assert.equal(calls[0].url, 'https://boosteryuk.com/api/heleket_webhook.php');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].body, payload, 'body webhook tidak diubah/ditandatangani ulang');
  assert.equal(calls[0].ip, '31.133.220.8', 'IP Heleket ikut dikirim');
  assert.equal(calls[0].ct, 'application/json', 'Content-Type JSON dipertahankan');

  /* PHP menolak (signature/saldo gagal) -> 500 supaya Heleket mencoba lagi */
  calls = [];
  originResponder = () => ({ status: 500, body: { ok: false, message: 'Signature tidak cocok.' } });
  r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/heleket-webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '1.2.3.4' }, body: payload,
  }), env, ctx));
  assert.equal(r.status, 500);
  assert.equal(r.body.success, false);
  assert.equal(r.body.php.message, 'Signature tidak cocok.', 'alasan PHP diteruskan untuk log');

  /* metode selain POST ditolak tanpa menyentuh origin */
  calls = [];
  r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/heleket-webhook', { method: 'GET' }), env, ctx));
  assert.equal(r.status, 405);
  assert.equal(r.body.success, false);
  assert.equal(calls.length, 0, 'GET tidak diteruskan');

  /* probe: cek rute terpasang tanpa meneruskan apa pun */
  calls = [];
  r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/heleket-webhook?probe=1'), env, ctx));
  assert.equal(r.status, 200);
  assert.equal(r.body.success, true);
  assert.equal(r.body.diteruskan_ke, 'https://boosteryuk.com/api/heleket_webhook.php', 'probe menyebutkan tujuan penerusan');
  assert.equal(calls.length, 0, 'probe tidak menyentuh origin');

  /* diagnostik IP keluar: dipakai PHP untuk tahu IP yang harus didaftarkan ke
     API allowlist merchant Heleket saat API membalas 403 "restricted" */
  calls = [];
  r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/__source-ip', {
    headers: { 'cf-connecting-ip': '203.0.113.7' },
  }), env, ctx));
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.ip, '203.0.113.7', 'IP publik pemanggil dikembalikan apa adanya');
  assert.match(r.body.catatan, /server_ip/, 'catatan mengarahkan ke server_ip dari action=ping');
  assert.equal(calls.length, 0, 'diagnostik IP tidak menyentuh origin');
  r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/__source-ip'), env, ctx));
  assert.equal(r.body.ip, '', 'tanpa header cf-connecting-ip hasilnya kosong, bukan karangan');

  /* rute lain tidak berubah: /api/__health dan webhook lama tetap hidup */
  r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/__health'), env, ctx));
  assert.equal(r.status, 200, 'health check Worker tetap jalan');
  calls = [];
  originResponder = () => ({ status: 200, body: { success: true } });
  r = await json(await mod.fetch(new Request('https://app.boosteryuk.com/api/paypal-webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"id":"PP-1"}',
  }), env, ctx));
  assert.equal(r.status, 200, 'webhook PayPal tidak tersenggol rute baru');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/api/paypal_webhook.php'), 'webhook PayPal tetap ke PHP-nya sendiri');
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/* ---------- 3. PHP: kontrak endpoint ---------- */
const lib = read('php-api/heleket_lib.php');
assert.match(lib, /return md5\(base64_encode\(\(string\)\$json\) \. \$cfg\['api_key'\]\);/, 'sign = md5(base64(body) + api key payment)');
assert.ok(lib.includes('function hk_api($path, $payload = null, $cfg = null) {'), 'satu pintu panggilan API Heleket');
assert.match(lib, /\$json = json_encode\(\$payload === null \? new stdClass\(\) : \$payload\);/, 'body di-encode SEKALI supaya yang di-hash = yang dikirim');
assert.match(lib, /'merchant: ' \. \$cfg\['merchant'\],\s*'sign: ' \. hk_sign\(\$json, \$cfg\),/, 'header merchant + sign');
assert.ok(lib.includes("if ($op === 'create_invoice') return hk_api('/v1/payment', $payload);"), 'create invoice = POST /v1/payment');
assert.ok(lib.includes("if ($op === 'payment_info') return hk_api('/v1/payment/info', $payload);"), 'baca invoice = POST /v1/payment/info');
assert.ok(lib.includes("if ($op === 'services') return hk_api('/v1/payment/services', new stdClass());"), 'daftar koin = POST /v1/payment/services');
assert.match(lib, /if \(in_array\(\$code, \[400, 404, 422\], true\)\) throw new HkRejected\(\$msg\);/, 'penolakan tegas dibedakan dari ambiguitas');
assert.ok(lib.includes('Timeout / balasan bukan JSON = ambigu'), 'timeout tidak melepas reservasi');
assert.match(lib, /class HkRejected extends Exception \{\}/, 'kelas penolakan gateway');
// 403 "You are restricted to access the site." = IP belum masuk API allowlist
// merchant (dokumen API Heleket) - bukan kredensial salah. Pesan harus menuntun
// admin ke tempat yang benar, bukan menyuruh mengganti merchant/API key.
const auth = lib.slice(lib.indexOf('function hk_auth_message('), lib.indexOf('function hk_api('));
assert.match(auth, /if \(\(int\)\$code === 403 && \(str_contains\(\$low, 'restricted'\)/, 'cabang 403 restricted dikenali');
assert.match(auth, /belum diizinkan memanggil API Heleket/, 'pesan 403 menyebut penyebab sebenarnya');
assert.match(auth, /API allowlist/, 'pesan 403 menyebut API allowlist di dashboard Heleket');
assert.match(auth, /\$ip = hk_server_ip\(null, true\);/, 'pesan 403 menyertakan IP keluar yang harus didaftarkan');
assert.match(auth, /Merchant UUID dan API key sudah terbaca benar\./, 'pesan 403 tidak menyuruh mengganti kredensial');
assert.ok(auth.indexOf('restricted') < auth.indexOf("if (str_contains($low, 'invalid sign'))"), 'cabang IP diperiksa sebelum cabang kredensial');
assert.match(auth, /str_contains\(\$low, 'invalid sign'\)/, 'signature salah dipetakan ke API key payment');
assert.match(auth, /str_contains\(\$low, 'api not active'\)/, 'merchant belum lolos moderasi punya pesan sendiri');
assert.match(auth, /str_contains\(\$low, 'empty sign key'\)/, 'API key belum diterbitkan punya pesan sendiri');
assert.match(auth, /str_contains\(\$low, 'merchant unknown'\)/, 'merchant tidak dikenali punya pesan sendiri');
assert.match(auth, /return 'Kredensial Heleket ditolak \(/, 'pesan 401 umum tetap ada sebagai cadangan');
assert.match(lib, /function hk_webhook_sign_ok\(\$data, \$cfg = null\) \{/, 'verifikasi signature webhook');
assert.ok(lib.includes("unset($data['sign'])") && lib.includes('hash_equals(md5(base64_encode($json)'), 'kunci sign dibuang lalu dibandingkan aman');
assert.match(lib, /foreach \(\[JSON_UNESCAPED_UNICODE, JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES\] as \$flags\)/, 'dua flag json_encode dicoba (jebakan escape slash)');
assert.match(lib, /function hk_webhook_ip_ok\(\$cfg = null\) \{/, 'whitelist IP webhook');
assert.match(lib, /function hk_server_ip\(\$cfg = null, \$fresh = false\) \{/, 'IP keluar server bisa diketahui admin');
assert.match(lib, /function hk_ip_public\(\$ip\) \{/, 'IP privat/loopback tidak dilaporkan sebagai IP keluar');
assert.match(lib, /function hk_worker_origin\(\$cfg = null\) \{/, 'origin Worker diturunkan dari webhook_url');
assert.match(lib, /\$worker \. '\/api\/__source-ip'/, 'IP keluar ditanyakan ke Worker kita sendiri, bukan layanan pihak ketiga');
assert.match(lib, /CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 8/, 'panggilan diagnostik IP pendek dan tidak menahan user lama');
assert.match(lib, /heleket_ip\.txt/, 'IP keluar di-cache supaya ping tetap cepat');
assert.match(lib, /if \(\$fresh && function_exists\('curl_init'\)\) \{/, 'panggilan keluar hanya di jalur error (fresh)');
assert.match(lib, /if \(!\$fresh && \$umurCache < 86400 && hk_ip_public\(\$cached\)\) return \$cached;/, 'ping memakai cache, jalur 403 selalu bertanya ulang supaya IP tidak basi');
assert.match(lib, /if \(\$ip === '' && hk_ip_public\(\$cached\)\) \$ip = \$cached;/, 'Worker tidak terjangkau: cache lama dipakai, bukan kosong');

assert.ok(lib.includes("_SERVER['HTTP_X_WEBHOOK_SOURCE_IP']") && lib.includes("_SERVER['REMOTE_ADDR']"), 'IP dari header Worker, cadangan REMOTE_ADDR');
assert.ok(lib.includes("source = 'heleket'") || lib.includes("'paid','heleket',NOW()"), 'ledger deposits memakai source heleket');
assert.ok(lib.includes('INSERT IGNORE INTO deposits'), 'ledger unik: webhook kembar tidak menambah saldo dua kali');
assert.match(lib, /\$new = \$st->affected_rows === 1;/, 'saldo hanya ditambah bila baris ledger baru');
assert.ok(lib.includes('function hk_sync($conn, $r, $invoice = null)'), 'status selalu dibaca ulang dari gateway');
assert.match(lib, /\$invoice = hk_op\('payment_info', \['order_id' => \$ref\]\);/, 'baca ulang memakai order_id = merchant_ref');
assert.match(lib, /case 'paid':\s*case 'paid_over':\s*return 'PAID';/, 'paid/paid_over = PAID');
assert.match(lib, /case 'locked': \/\/ dana ditahan pemeriksaan AML/, 'locked (AML) tidak dikreditkan');
assert.match(lib, /case 'refund_paid':\s*return 'REFUND';/, 'refund_paid = REFUND');
assert.match(lib, /return \$isFinal \? 'FAILED' : 'PENDING';/, 'wrong_amount: final = FAILED, belum final = PENDING');
assert.ok(lib.includes("if ($orderId !== (string)$merchantRef)"), 'invoice asing ditolak sebelum saldo dikreditkan');
assert.match(lib, /function hk_validate\(\$r, \$snapshot\) \{/, 'validasi identitas + nominal terhadap baris tersimpan');
assert.match(lib, /AND created_at < \(NOW\(\) - INTERVAL 900 SECOND\)/, 'slot CREATING tanpa reference dilepas setelah 15 menit');
assert.match(lib, /function hk_snapshot\(\$invoice, \$nominal, \$bonus, \$amount, \$merchantRef, \$cfg = null\)/, 'snapshot gateway disimpan di invoice_json');
// Alur IP: server -> Heleket untuk semua panggilan API (satu IP allowlist),
// Heleket -> Worker untuk webhook. IP pengunjung tidak pernah ikut.
assert.match(lib, /Topologi IP Heleket/, 'topologi IP terdokumentasi di kode');
const bodyInvoice = lib.slice(lib.indexOf('function hk_invoice_body('), lib.indexOf('function hk_snapshot('));
assert.ok(!/REMOTE_ADDR|X_FORWARDED_FOR|cf-connecting|HTTP_CLIENT_IP/i.test(bodyInvoice), 'body invoice tidak memuat IP pengunjung');
assert.ok(!/payer_ip|client_ip|user_ip/i.test(bodyInvoice), 'tidak ada field IP di body invoice');
for (const kunci of ['amount', 'currency', 'order_id', 'url_return', 'url_success', 'url_callback']) {
  assert.ok(bodyInvoice.includes(`'${kunci}' =>`), `body invoice memuat ${kunci}`);
}
assert.ok(lib.includes("'address_qr_code' =>") && lib.includes("'pay_url' => $payUrl"), 'QR alamat + link bayar ikut disimpan');

const ep = read('php-api/heleket.php');
assert.match(ep, /if \(\$action === 'ping'\) \{/, 'aksi ping tanpa token');
assert.match(ep, /'idr_rate' => \$cfg\['idr_rate'\],/, 'ping mengirim kurs server');
assert.match(ep, /'server_ip' => hk_server_ip\(\$cfg\),/, 'ping melaporkan IP keluar server (dari cache, tanpa panggilan keluar)');
assert.match(ep, /\$diagnosa = hk_diagnosa\(\$cfg\);/, 'ping menyiapkan diagnostik');
assert.match(ep, /'diagnosa' => \$diagnosa,/, 'ping mengirim diagnostik konfigurasi');
assert.match(ep, /'message' => hk_configured\(\$cfg\) \? '' : \$diagnosa\['kesimpulan'\],/, 'pesan ping = kesimpulan diagnostik');
assert.match(ep, /throw new Exception\('Deposit kripto belum aktif di server\. ' \. hk_diagnosa\(\$cfg\)\['kesimpulan'\]\);/, 'create menyebut penyebab pastinya di alert user');
assert.match(ep, /\$uid = \(int\)cp_user_id\(\$conn, \$in\['token'\] \?\? ''\);/, 'aksi selain ping butuh token login');
assert.match(ep, /if \(!\$uid\) hk_out\(\['ok' => false, 'message' => 'Silakan login ulang\.'\], 401\);/, 'tanpa token = 401');
assert.match(ep, /if \(!in_array\(\$action, \['detail', 'status', 'cancel'\], true\)\) throw new Exception\('Aksi tidak valid\.'\);/, 'aksi terdaftar saja');
assert.match(ep, /if \(\$_SERVER\['REQUEST_METHOD'\] !== 'POST'\) hk_out\(\['ok' => false, 'message' => 'Gunakan POST\.'\], 405\);/, 'hanya POST');
assert.match(ep, /\$nominal = filter_var\(\$in\['amount'\] \?\? null, FILTER_VALIDATE_INT\);/, 'nominal divalidasi server');
assert.match(ep, /'BY-' \. \$uid \. '-' \. bin2hex\(random_bytes\(12\)\)/, 'merchant_ref mengikuti pola deposit lain');
assert.match(ep, /\$bonus = intdiv\(\$nominal \* 3, 100\);/, 'bonus 3% sama seperti deposit lain');
assert.match(ep, /cp_q\(\$conn, 'INSERT INTO deposit_invoices \(merchant_ref,user_id,active_user_id,nominal,bonus,method\) VALUES \(\?,\?,\?,\?,\?,\?\)', 'siiiis', \$ref, \$uid, \$uid, \$nominal, \$bonus, 'HELEKET'\)/, 'reservasi invoice method HELEKET');
assert.ok(ep.indexOf('hk_release_stale($conn, $uid)') < ep.indexOf("if ($action === 'create')"), 'slot macet dilepas sebelum membuat invoice baru');
assert.ok(ep.indexOf('$conn->commit();') < ep.indexOf("hk_op('create_invoice'"), 'reservasi di-commit SEBELUM memanggil Heleket');
assert.match(ep, /\} catch \(HkRejected \$e\) \{/, 'penolakan tegas melepas slot');
assert.match(ep, /"UPDATE deposit_invoices SET status='FAILED',active_user_id=NULL WHERE merchant_ref=\? AND status='CREATING' AND reference IS NULL"/, 'slot hanya dilepas bila invoice belum tercatat');
assert.match(ep, /'invoice' => hk_view\(di_row\(\$conn, \$existing\['merchant_ref'\]\)\)\], 409\)/, 'deposit aktif lain dilaporkan apa adanya');
assert.match(ep, /if \(\$action === 'cancel' && time\(\) < \(int\)\$r\['created_epoch'\] \+ 600\)/, 'jendela batal 10 menit');
assert.match(ep, /\$r = hk_sync\(\$conn, \$r\);/, 'cancel/status membaca status live dulu (fail closed)');
assert.match(ep, /if \(strtoupper\(\(string\)\$r\['method'\]\) !== 'HELEKET'\)/, 'invoice non-kripto ditolak');
assert.match(ep, /hk_out\(\['ok' => true, 'invoice' => hk_view\(\$r\), 'heleket' => \$snapshot\['heleket'\], 'server_time' => time\(\)\]\);/, 'create mengembalikan invoice + snapshot');
assert.ok(!ep.includes('$_GET') && !ep.includes('$_REQUEST'), 'input hanya dari JSON POST');
assert.ok(!/'api_key'\s*=>/.test(ep), 'kunci API tidak pernah dikirim ke browser');

const hook = read('php-api/heleket_webhook.php');
assert.match(hook, /if \(\$_SERVER\['REQUEST_METHOD'\] !== 'POST'\) hw_out\(\['ok' => false, 'message' => 'Gunakan POST\.'\], 405\);/, 'hanya POST');
assert.match(hook, /hw_out\(\['ok' => false, 'message' => 'Webhook Heleket belum dikonfigurasi di server\.'\], 501\)/, 'belum dikonfigurasi = 501');
assert.match(hook, /if \(!hk_webhook_ip_ok\(\$cfg\)\) \{/, 'IP diperiksa');
assert.match(hook, /if \(!hk_webhook_sign_ok\(\$event, \$cfg\)\) \{/, 'signature diperiksa');
assert.ok(hook.indexOf('hk_webhook_ip_ok') < hook.indexOf('hk_webhook_sign_ok'), 'IP diperiksa sebelum signature');
assert.match(hook, /WHERE merchant_ref=\? AND method='HELEKET' LIMIT 1/, 'baris dicari lewat order_id = merchant_ref');
assert.match(hook, /WHERE reference=\? AND method='HELEKET' LIMIT 1/, 'cadangan lewat uuid invoice');
assert.match(hook, /hw_out\(\['ok' => true, 'ignored' => true\]\);/, 'invoice asing diabaikan, bukan error');
assert.match(hook, /\$updated = hk_sync\(\$conn, \$r\);/, 'isi webhook tidak dipercaya mentah: dibaca ulang dari gateway');
assert.match(hook, /heleket_raw\.txt/, 'payload webhook dilog untuk sengketa');
assert.match(hook, /hw_out\(\['ok' => true, 'merchant_ref' => \$r\['merchant_ref'\], 'status' => \$updated\['status'\]/, 'balasan sukses');
assert.match(hook, /hw_out\(\['ok' => false, 'message' => 'Webhook gagal diproses\.'\], 500\);/, 'gagal = 500 supaya Heleket retry');
assert.ok(!hook.includes('cp_user_id'), 'webhook tidak butuh token login');
assert.match(hook, /error_log\('heleket webhook: ' \. hk_diagnosa\(\$cfg\)\['kesimpulan'\]\);/, 'webhook mencatat alasan konfigurasi belum lengkap');
assert.ok(!hook.includes("hw_out(['ok' => true, 'paid'"), 'kredit saldo tidak dilakukan dari body webhook');

const cfg = read('php-api/heleket_config.example.php');
assert.match(cfg, /'merchant'\s+=> 'ISI_MERCHANT_UUID_HELEKET',/, 'contoh tidak memuat merchant asli');
assert.match(cfg, /'api_key'\s+=> 'ISI_API_KEY_PAYMENT_HELEKET',/, 'contoh tidak memuat api key asli');
assert.match(cfg, /'idr_rate'\s+=> 18375,/, 'kurs Rupiah mengikuti permintaan user');
assert.match(cfg, /'webhook_url' => 'https:\/\/app\.boosteryuk\.com\/api\/heleket-webhook',/, 'url_callback = Worker');
assert.match(cfg, /'webhook_ip'\s+=> '31\.133\.220\.8',/, 'IP whitelist webhook');
assert.match(cfg, /'base_url'\s+=> 'https:\/\/api\.heleket\.hk',/, 'base URL API Heleket');
assert.match(lib, /str_contains\(\$c\['merchant'\], 'ISI_MERCHANT'\) \|\| str_contains\(\$c\['api_key'\], 'ISI_API_KEY'\)/, 'config contoh yang belum diganti dianggap belum aktif');
// Pesan "belum diaktifkan" yang lama membuat admin menebak-nebak. Diagnostik ini
// menyebut penyebab pastinya tanpa pernah mengirim nilai rahasia.
assert.match(lib, /function hk_diagnosa\(\$cfg = null\) \{/, 'diagnostik konfigurasi tersedia');
const diagnosa = lib.slice(lib.indexOf('function hk_diagnosa('), lib.indexOf('/** Domain halaman deposit'));
for (const kunci of ['file_ada', 'file_mengembalikan_array', 'kunci_dalam_file', 'merchant_terisi', 'api_key_terisi', 'merchant_format_uuid', 'placeholder_merchant', 'placeholder_api_key', 'env_merchant', 'env_api_key', 'kesimpulan']) {
  assert.ok(diagnosa.includes(`'${kunci}' =>`), `diagnostik melaporkan ${kunci}`);
}
// Nilai rahasia hanya boleh dipakai sebagai pembanding (!== ''), tidak pernah
// dikembalikan apa adanya di respon ping.
assert.ok(!/=>\s*\$cfg\['api_key'\]\s*,/.test(diagnosa), 'nilai api_key tidak pernah ikut dikirim');
assert.ok(!/=>\s*\$cfg\['merchant'\]\s*,/.test(diagnosa), 'nilai merchant tidak pernah ikut dikirim');
assert.ok(!/=>\s*\$(keyFile|merchantFile|mentah)\s*,/.test(diagnosa), 'isi mentah file config tidak dikirim');
assert.match(diagnosa, /array_keys\(\$mentah\)/, 'hanya NAMA kunci file yang dilaporkan, supaya salah tulis kunci terlihat');
assert.match(diagnosa, /File php-api\/heleket_config\.php belum ada di server\./, 'kesimpulan bila file config belum diunggah');
assert.match(diagnosa, /tidak terbaca sebagai array PHP/, 'kesimpulan bila isi file bukan return array');
assert.match(diagnosa, /izin filenya bisa dibaca PHP/, 'kesimpulan menyebut kemungkinan izin file');
assert.match(diagnosa, /Masih ada teks contoh \(placeholder\)/, 'kesimpulan bila placeholder belum diganti');
assert.match(diagnosa, /bukan format UUID/, 'kesimpulan bila merchant bukan UUID');
assert.match(lib, /throw new Exception\('Deposit kripto belum aktif di server\. ' \. hk_diagnosa\(\$cfg\)\['kesimpulan'\]\);/, 'hk_api menyebut penyebab pastinya');
assert.match(lib, /'HELEKET_MERCHANT' => 'merchant', 'HELEKET_API_KEY' => 'api_key'/, 'semua kunci bisa dioverride env HELEKET_*');
assert.match(lib, /\$c\['lifetime'\] = min\(43200, max\(300, \(int\)\$c\['lifetime'\]\)\);/, 'lifetime di-clamp sesuai batas dokumen Heleket');
const gitignore = read('.gitignore');
assert.ok(gitignore.includes('php-api/heleket_config.php'), 'config asli tidak ikut ter-commit');
assert.ok(gitignore.includes('php-api/heleket_raw.txt'), 'log mentah webhook tidak ikut ter-commit');
assert.ok(gitignore.includes('php-api/heleket_ip.txt'), 'cache IP keluar tidak ikut ter-commit');
assert.match(cfg, /IP allowlist/, 'contoh config menjelaskan jebakan 403 IP allowlist');
assert.match(cfg, /curl -X POST https:\/\/app\.boosteryuk\.com\/api\/heleket\.php/, 'contoh config memberi cara ping yang benar');
assert.match(cfg, /dibalas HTML tantangan anti-bot/, 'contoh config menjelaskan kenapa curl ke host langsung membalas HTML');

/* ---------- 4. Frontend: kanal, halaman, kartu ---------- */
const kategori = read('src/data/depositKategori.ts');
assert.match(kategori, /export const HELEKET_CHANNEL: KanalDeposit = \{/, 'kanal kripto Heleket');
assert.match(kategori, /code: 'HELEKET',/, 'kode kanal HELEKET');
assert.match(kategori, /provider: 'heleket',/, 'provider heleket');
assert.match(kategori, /ikonLokal: 'heleket',/, 'ikon lokal (bukan ikon gateway Tripay)');
assert.match(kategori, /export const HELEKET_MINIMUM = 50000;/, 'minimum Rupiah');
assert.match(kategori, /export const HELEKET_MAKSIMUM = 10000000;/, 'maksimum Rupiah');
assert.match(kategori, /export const HELEKET_KURS_FALLBACK = 18375;/, 'kurs fallback 18375');
assert.match(kategori, /if \(!kanals\.some\(\(kanal\) => kanal\.code\.toUpperCase\(\) === 'HELEKET'\)\) kanals\.push\(HELEKET_CHANNEL\);/, 'kanal Heleket selalu ada di menu Crypto tanpa menduplikasi channel gateway');
assert.match(kategori, /\^HELEKET\$/, 'kode HELEKET selalu masuk kategori kripto');
assert.match(kategori, /^\s+HELEKET:$/m, 'deskripsi kanal kripto tersedia di DESKRIPSI_KODE');
assert.ok(kategori.includes('kripto'), 'deskripsi memakai kata yang dipahami user');
assert.match(kategori, /export type PenyediaDeposit = 'tripay' \| 'paypal' \| 'heleket';/, 'provider deposit bertambah heleket');
assert.match(kategori, /ikonLokal\?: 'paypal' \| 'heleket';/, 'ikon lokal kanal bertambah heleket');

const api = read('src/services/heleketApi.ts');
assert.match(api, /fetch\(`\$\{MAIN_API\}\/heleket\.php`/, 'endpoint heleket.php');
assert.match(api, /export async function heleketCall\(/, 'pemanggil endpoint');
assert.match(api, /localStorage\.getItem\('token'\)/, 'token login dikirim seperti deposit lain');
assert.match(api, /if \(!response\.ok \|\| !data\.ok\) throw new DepositError\(data\);/, 'error membawa invoice (409 deposit aktif)');
assert.match(api, /export async function heleketPing\(\): Promise<HeleketPing>/, 'ping konfigurasi + kurs');
assert.match(api, /export function formatKoin\(/, 'format jumlah koin');
assert.match(api, /export function snapshotHeleket\(/, 'snapshot dengan fallback invoice lama');
assert.match(api, /export function linkBayarHeleket\(/, 'link halaman pembayaran Heleket');
assert.match(api, /export const heleketMenunggu = /, 'penanda invoice masih menunggu');
assert.match(api, /locked: 'Ditahan pemeriksaan AML',/, 'status AML punya label manusiawi');
const depositApi = read('src/services/depositApi.ts');
assert.match(depositApi, /heleket\?: HeleketSnapshot \| null;/, 'kunci heleket pada DepositInvoice');
assert.match(depositApi, /import type \{ HeleketSnapshot \} from '\.\/heleketApi';/, 'tipe snapshot diimpor dari heleketApi');

const page = read('src/pages/DepositPage.tsx');
assert.match(page, /import \{ heleketCall, heleketPing \} from '\.\.\/services\/heleketApi';/, 'halaman deposit memakai heleketApi');
assert.match(page, /const isHeleket = terpilih\?\.provider === 'heleket';/, 'cabang kripto di kartu konfirmasi');
assert.match(page, /\? await heleketCall\('create', \{ amount \}\)/, 'create memakai nominal Rupiah saja');
assert.match(page, /heleketPing\(\)/, 'kurs + koin default dibaca dari server');
assert.match(page, /data-kurs-heleket=\{kursKripto\}/, 'kurs kripto ditampilkan');
assert.match(page, /const pakaiUsd = isPaypal \|\| isHeleket;/, 'kolom nominal dolar dipakai PayPal dan Heleket');
assert.match(page, /const kursAktif = isPaypal \? kurs : kursKripto;/, 'tiap metode memakai kurs servernya sendiri');
assert.match(page, /const amount = pakaiUsd \? Math\.round\(usd \* kursAktif\) : Number\(amountText\) \|\| 0;/, 'yang dikirim ke server tetap Rupiah bulat');
assert.match(page, /\(!pakaiUsd \|\| usdValid\)/, 'validasi format USD berlaku untuk kedua metode');
assert.match(page, /\{pakaiUsd \? 'Nominal deposit \(USD\)' : 'Nominal deposit'\}/, 'label kolom mengikuti mata uang');
assert.match(page, /data-mata-uang="USD"/, 'penanda input dolar tetap ada');
assert.match(page, /data-mata-uang="IDR"/, 'channel Rupiah tetap memakai input Rupiah');
assert.match(page, /data-nominal-cepat-usd=\{nilai\}/, 'chip nominal cepat dolar');
assert.match(page, /\{pakaiUsd \? formatUsd\(usd\) : formatRupiah\(amount\)\}/, 'ringkasan nominal mengikuti mata uang');
assert.ok(page.includes('Nominal diketik dalam USD seperti tagihan Heleket'), 'catatan kaki menjelaskan input USD untuk kripto');
assert.match(page, /HeleketBadge/, 'ikon lokal kanal kripto kini logo resmi Heleket');
assert.ok(page.includes('Jumlah koin, jaringan, dan alamat final dikirim Heleket'), 'catatan jumlah koin final di ringkasan');
assert.ok(page.includes('terpilih?.provider === \'paypal\''), 'cabang PayPal lama tetap ada');

const slug = read('src/pages/DepositMethodPage.tsx');
assert.match(slug, /import HeleketInvoiceCard from '\.\.\/components\/HeleketInvoiceCard';/, 'slug merender kartu Heleket');
assert.match(slug, /const penyediaOf = \(method: string \| null \| undefined\): PenyediaInvoice => \{/, 'pemilih endpoint per method');
assert.match(slug, /kode === 'HELEKET' \? 'heleket' : 'tripay'/, 'HELEKET ke heleket.php, sisanya deposit.php');
assert.match(slug, /penyedia === 'heleket' \? heleketCall\(action, body\) : depositCall\(action, body\)/, 'detail/status/cancel ke endpoint kripto');
assert.match(slug, /const isHeleket = penyediaAktif === 'heleket';/, 'cabang render kartu kripto');
assert.match(slug, /heleket=\{snapshotHeleket\(invoice\)\}/, 'kartu memakai resolver snapshot');
assert.match(slug, /search\.get\('pp'\) \|\| search\.get\('hk'\)/, 'kembali dari Heleket menyinkronkan status');
assert.match(slug, /: heleketCall\('detail', \{ merchant_ref: invoice\.merchant_ref \}\)/, 'snapshot diperkaya bila server belum mengirim kuncinya');
assert.match(slug, /PaypalOrderCard/, 'kartu PayPal lama tetap dirender');
assert.match(slug, /TripayInvoice/, 'kartu Tripay lama tetap dirender');

const ikon = read('src/components/IkonHeleket.tsx');
assert.match(ikon, /export const HELEKET_ICON_SRC = '\/images\/payment\/heleket\.png';/, 'logo Heleket disimpan di public/images/payment');
assert.match(ikon, /export function HeleketBadge\(/, 'badge chip putih berisi logo');
assert.match(ikon, /data-ikon-heleket="true"/, 'penanda ikon kripto dipertahankan');
assert.ok(existsSync('public/images/payment/heleket.png'), 'file logo ada di repo');
assert.ok(existsSync('public/images/deposit-ilustrasi.webp'), 'ilustrasi deposit ada di repo');
assert.match(page, /data-ikon-deposit="desktop"/, 'halaman deposit memuat ilustrasi versi desktop');
assert.match(page, /data-ikon-deposit="mobile"/, 'halaman deposit memuat ilustrasi versi mobile');
assert.match(page, /className="pointer-events-none absolute right-0 top-10 hidden w-56 select-none lg:block xl:w-72"/, 'versi desktop di sisi kanan atas, berjarak dari header, lebih besar, hanya tampil di lg+');
assert.match(page, /className="pointer-events-none mx-auto mt-6 w-44 select-none sm:w-52 lg:hidden"/, 'versi mobile hanya tampil di bawah lg');
const kartu = read('src/components/HeleketInvoiceCard.tsx');
assert.match(kartu, /import IkonHeleket, \{ HeleketBadge \} from '\.\/IkonHeleket';/, 'kartu invoice memakai logo Heleket');
assert.ok(!kartu.includes('Bitcoin'), 'kartu tidak lagi memakai glyph Bitcoin generik');
assert.match(kartu, /<HeleketBadge className="h-11 w-11 shrink-0" \/>/, 'ikon header kartu = logo Heleket');
assert.match(kartu, /Buka halaman pembayaran Heleket \(opsional\)/, 'halaman Heleket ditegaskan sebagai alternatif');
assert.match(page, /import IkonHeleket, \{ HeleketBadge \} from '\.\.\/components\/IkonHeleket';/, 'halaman deposit memakai logo Heleket');
assert.match(page, /return <HeleketBadge className=\{`\$\{ukuran\} shrink-0`\} \/>;/, 'ikon grid channel = logo Heleket mengikuti ukuran slot');
/* Desktop: ikon grid & ikon kartu konfirmasi DIPERBESAR (keluhan user: ikon kecil
   dan logo tidak terlihat pada card yang muncul saat grid Heleket diklik). */
assert.match(page, /<KanalIkon kanal=\{kanal\} ukuran="h-11 w-11 lg:h-16 lg:w-16" \/>/, 'ikon grid channel diperbesar di desktop (lg:h-16 lg:w-16)');
assert.match(page, /<KanalIkon kanal=\{terpilih\} ukuran="h-12 w-12 lg:h-20 lg:w-20" \/>/, 'ikon kartu konfirmasi (muncul saat grid diklik) diperbesar di desktop (lg:h-20) supaya logo Heleket jelas terlihat');
assert.match(page, /className="h-11 w-11 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800 lg:h-16 lg:w-16"/, 'skeleton grid mengikuti ukuran ikon desktop');
assert.match(page, /lg:gap-2\.5 lg:p-4/, 'tile grid lebih lega di desktop agar ikon besar tidak sesak');
assert.match(page, /<IkonHeleket className="h-3\.5 w-3\.5 rounded-\[4px\] bg-white p-\[2px\]" \/>/, 'badge konfirmasi memakai logo Heleket');
assert.match(page, /\{aktif\.method\.toUpperCase\(\) === 'HELEKET' \? <HeleketBadge className="h-10 w-10 shrink-0" \/> : null\}/, 'kartu deposit aktif ikut menampilkan logo Heleket');
const metode = read('src/pages/DepositMethodPage.tsx');
assert.match(metode, /import \{ HeleketBadge \} from '\.\.\/components\/IkonHeleket';/, 'halaman slug payment memakai logo Heleket');
assert.match(metode, /\{isHeleket \? <HeleketBadge className="h-8 w-8 shrink-0" \/> : <Wallet className="h-6 w-6" \/>\}/, 'judul halaman deposit kripto memakai logo Heleket');
assert.match(metode, /data-kartu-status-deposit="true"/, 'kartu status punya penanda untuk test');
assert.match(metode, /\{isHeleket \? <HeleketBadge className="h-10 w-10 shrink-0" \/> : null\}/, 'kartu status deposit kripto memakai logo Heleket');
assert.match(kartu, /<IkonHeleket className="h-4 w-4 rounded-\[4px\] bg-white p-\[1px\]" \/>/, 'tombol buka halaman pembayaran memakai logo Heleket');
assert.ok(!kartu.includes('ExternalLink'), 'ikon generik di tombol bayar diganti logo merek');
assert.match(kartu, /export default function HeleketInvoiceCard\(\{/, 'komponen kartu invoice');
assert.match(kartu, /data-invoice-heleket/, 'penanda status untuk test/otomasi');
assert.match(kartu, /data-alamat-heleket/, 'alamat kripto terbaca mesin');
assert.match(kartu, /data-bayar-heleket/, 'link bayar terbaca mesin');
assert.match(kartu, /data-cek-status="true"/, 'tombol cek status seperti kartu deposit lain');
assert.match(kartu, /data-tunggu-deposit/, 'waktu tunggu mengikuti pola kartu lain');
assert.match(kartu, /data-jumlah-koin/, 'jumlah koin final dari gateway');
assert.match(kartu, /qrImageUrl\(/, 'QR fallback dari link pembayaran');
assert.match(kartu, /formatKoin\(/, 'jumlah koin diformat');
assert.ok(kartu.includes('Jaringan'), 'jaringan kripto disebut');
assert.ok(!kartu.includes('QUICK_AMOUNTS') && !kartu.includes('deposit-amount'), 'kartu tidak memuat form nominal');


/* ---------- 5. Fungsional klien: kanal kripto, create, kartu, cek status ---------- */
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
localStorage.setItem('token', 'test-session');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
globalThis.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe(el) { this.cb([{ isIntersecting: true, target: el }], this); } disconnect() {} unobserve() {} };
globalThis.matchMedia = dom.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.requestAnimationFrame = () => 0;
globalThis.Element = dom.window.Element; globalThis.Node = dom.window.Node; globalThis.HTMLElement = dom.window.HTMLElement; globalThis.Image = dom.window.Image;

const dirJsdom = mkdtempSync(path.join(tmpdir(), 'heleket-jsdom-'));
let root;
try {
  const { outputFiles } = await build({
    stdin: { contents: `export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {MemoryRouter,Routes,Route,useLocation} from 'react-router-dom';export {default as Method} from './src/pages/DepositMethodPage';export {default as Channels} from './src/pages/DepositPage';export {default as Kartu} from './src/components/HeleketInvoiceCard';export {kategoriKanal,daftarKanal,findKanal,HELEKET_CHANNEL} from './src/data/depositKategori';export {snapshotHeleket,formatKoin,heleketLabel} from './src/services/heleketApi';`, resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' },
    loader: { '.mp3': 'dataurl', '.png': 'dataurl', '.webp': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl', '.css': 'empty' },
    plugins: [{ name: 'test-auth-only', setup(b) {
      b.onResolve({ filter: /context\/AuthContext$/ }, () => ({ path: 'auth', namespace: 'test-auth' }));
      b.onLoad({ filter: /.*/, namespace: 'test-auth' }, () => ({ contents: 'export const useAuth=()=>({user:{id:1},refresh:async()=>{}});' }));
    } }],
  });
  const file = path.join(dirJsdom, 'bundle.cjs');
  writeFileSync(file, outputFiles[0].text);
  const { createElement: h, act, createRoot, MemoryRouter, Routes, Route, useLocation, Method, Channels, kategoriKanal, daftarKanal, findKanal, HELEKET_CHANNEL, snapshotHeleket, formatKoin, heleketLabel } = require(file);

  const now = Math.floor(Date.now() / 1000);
  const fee = { flat: 0, percent: 0 };
  const ch = (group, code, name) => ({ group, code, name, type: 'direct', fee_merchant: fee, fee_customer: fee, total_fee: fee, minimum_amount: 1000, maximum_amount: 10000000, active: true });
  const channelList = [ch('Virtual Account', 'BCAVA', 'BCA Virtual Account'), ch('QRIS', 'QRIS', 'QRIS by ShopeePay'), ch('Crypto', 'USDT', 'USDT (Tether)')];
  let pendingChannel = [];
  let hkCalls = [];
  let invoice = null;
  /** Isi pesan gagal create (kosong = create berhasil) untuk menguji tampilan error. */
  let tolakCreate = '';

  const heleketSnapshot = (status, extra = {}) => ({
    uuid: 'HK-UUID-1', order_id: 'BY-1-hk', hk_status: status, is_final: status === 'paid',
    currency: 'USD', amount_invoice: '27.21', payer_currency: 'USDT', payer_amount: '27.480000',
    payer_rate: '1.0099', network: 'TRON', address: 'TN9RRaXkCFtTXRso2GdTZxSxxwufzxLQPP',
    address_qr_code: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
    pay_url: 'https://new-pay.heleket.hk/pay/HK-UUID-1?theme=dark',
    payment_amount: status === 'paid' ? '27.480000' : '', payment_amount_usd: '', merchant_amount: '',
    commission: '0.55', txid: status === 'paid' ? 'TX-ABC' : '', from: '',
    expired_at: now + 3600, rate: 18375, updated_time: now, ...extra,
  });

  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/channels')) return new Promise((resolve) => pendingChannel.push(resolve));
    const body = JSON.parse(options.body);
    if (url.endsWith('/heleket.php')) {
      hkCalls.push(body);
      if (body.action === 'ping') return new Response(JSON.stringify({ ok: true, active: true, currency: 'USD', to_currency: 'USDT', network: 'TRON', idr_rate: 18375, lifetime: 3600, min_amount: 50000, max_amount: 10000000, server_ip: '203.0.113.7' }));
      if (tolakCreate && body.action === 'create') return new Response(JSON.stringify({ ok: false, message: tolakCreate }), { status: 409 });
      if (body.action === 'create') {
        invoice = { merchant_ref: 'BY-1-hk', reference: 'HK-UUID-1', nominal: body.amount, bonus: Math.floor(body.amount * 3 / 100), credit: body.amount + Math.floor(body.amount * 3 / 100), method: 'HELEKET', status: 'UNPAID', created_time: now, cancel_after: now + 600, cancelled_at: null, paid_at: null, transaction: null, heleket: heleketSnapshot('check') };
      }
      if (body.action === 'status' && invoice) { invoice.status = 'PAID'; invoice.heleket = heleketSnapshot('paid'); invoice.paid_at = 'now'; }
      return new Response(JSON.stringify({ ok: true, invoice, heleket: invoice.heleket, server_time: now }));
    }
    assert.ok(url.endsWith('/deposit.php'), 'endpoint tak terduga: ' + url);
    return new Response(JSON.stringify({ ok: true, invoice: null, server_time: now }));
  };

  let location = '';
  function Probe() { const loc = useLocation(); location = loc.pathname + loc.search; return null; }
  const mount = async (entry) => {
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(h(MemoryRouter, { initialEntries: [entry] }, h(Probe), h(Routes, null,
      h(Route, { path: '/deposit', element: h(Channels) }), h(Route, { path: '/deposit/:method', element: h(Method) })))));
  };
  const unmount = async () => { await act(async () => root.unmount()); root = null; };
  const settleChannels = async () => { const batch = pendingChannel.splice(0, pendingChannel.length); await act(async () => batch.forEach((r) => r(new Response(JSON.stringify({ success: true, data: channelList }))))); };
  const settle = async (ms = 25) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
  const text = () => document.body.textContent;
  const buttons = () => [...document.querySelectorAll('button')];
  const klik = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise((r) => setTimeout(r, 15)); }); };
  const setInput = async (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(el, value); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 8)); });
  };

  /* ---------- 5.1 helper murni ---------- */
  assert.equal(formatKoin('27.480000'), '27.48');
  assert.equal(formatKoin('0.00012345'), '0.00012345');
  assert.equal(formatKoin(''), '');
  assert.equal(heleketLabel(heleketSnapshot('check'), 'UNPAID'), 'Menunggu pembayaran');
  assert.equal(heleketLabel(heleketSnapshot('locked'), 'PENDING'), 'Ditahan pemeriksaan AML');
  assert.equal(heleketLabel(heleketSnapshot('paid'), 'PAID'), 'Pembayaran diterima');
  assert.equal(kategoriKanal(HELEKET_CHANNEL), 'crypto');
  assert.equal(findKanal(daftarKanal(channelList), 'heleket').provider, 'heleket');
  assert.equal(snapshotHeleket({ merchant_ref: 'BY-1-x', reference: 'R1', status: 'UNPAID', transaction: { pay_url: 'https://pay/x' } }).pay_url, 'https://pay/x');

  /* ---------- 5.2 /deposit: kanal kripto + create ---------- */
  await mount('/deposit');
  await settleChannels();
  await settle();
  /* ilustrasi deposit: dua versi (desktop pojok kanan atas, mobile sebelum card channel) */
  const ikonDesktop = document.querySelector('[data-ikon-deposit="desktop"]');
  const ikonMobile = document.querySelector('[data-ikon-deposit="mobile"]');
  assert.ok(ikonDesktop && ikonMobile, 'ilustrasi deposit dirender dua versi');
  assert.equal(ikonDesktop.getAttribute('src'), '/images/deposit-ilustrasi.webp', 'illustrasi memakai berkas webp transparan');
  assert.match(ikonDesktop.className, /\blg:block\b/, 'versi desktop tampil mulai lg');
  assert.match(ikonDesktop.className, /\bhidden\b/, 'versi desktop tersembunyi di mobile');
  assert.match(ikonDesktop.className, /absolute right-0 top-10/, 'versi desktop di sisi kanan atas dengan jarak dari header (tidak menempel)');
  assert.match(ikonDesktop.className, /\bw-56\b/, 'versi desktop diperbesar (w-56, xl:w-72)');
  assert.match(ikonMobile.className, /\blg:hidden\b/, 'versi mobile hilang di desktop');
  const modalCard = document.querySelector('[data-modal-deposit="true"]');
  assert.ok(modalCard, 'card channel pembayaran ada');
  assert.ok(ikonMobile.compareDocumentPosition(modalCard) & 4, 'versi mobile berada SEBELUM card channel pembayaran');
  assert.equal(ikonDesktop.getAttribute('alt'), '', 'ilustrasi dekoratif tidak dibaca screen reader');
  /* channel Rupiah tetap memakai input Rupiah (penjaga regresi) */
  await klik(document.querySelector('[data-kategori-deposit="qr"]'));
  await klik([...document.querySelectorAll('[data-kanal-deposit]')].find((t) => t.getAttribute('data-kanal-deposit') === 'QRIS'));
  await settle(30);
  assert.equal(document.querySelector('#deposit-amount').getAttribute('data-mata-uang'), 'IDR', 'QRIS tetap mengetik Rupiah');

  const kripto = document.querySelector('[data-kategori-deposit="crypto"]');
  assert.ok(kripto, 'menu Crypto ada');
  await klik(kripto);
  const tiles = [...document.querySelectorAll('[data-kanal-deposit]')];
  assert.ok(tiles.some((t) => t.getAttribute('data-kanal-deposit') === 'HELEKET'), 'kanal Heleket tampil di menu Crypto');
  await klik(tiles.find((t) => t.getAttribute('data-kanal-deposit') === 'HELEKET'));
  await settle(40);
  const badgeKanal = document.querySelector('[data-kanal-deposit="HELEKET"] [data-ikon-heleket="true"]');
  assert.ok(badgeKanal, 'ikon kripto dirender di kartu channel');
  const imgKanal = badgeKanal.querySelector('img[src="/images/payment/heleket.png"]');
  assert.ok(imgKanal, 'logo Heleket (PNG) dipakai sebagai ikon channel');
  assert.equal(imgKanal.getAttribute('alt'), '', 'logo dekoratif tidak dibaca screen reader dua kali');
  /* kartu konfirmasi (muncul setelah channel Heleket diklik) wajib ikut
     menampilkan logo yang sama, bukan glyph generik */
  const kartuKonfirmasi = document.querySelector('[data-kartu-konfirmasi="HELEKET"]');
  assert.ok(kartuKonfirmasi, 'kartu konfirmasi channel Heleket dirender');
  const imgKonfirmasi = kartuKonfirmasi.querySelector('[data-ikon-heleket="true"] img[src="/images/payment/heleket.png"]');
  assert.ok(imgKonfirmasi, 'logo Heleket muncul di ikon kartu konfirmasi');
  const imgPill = kartuKonfirmasi.querySelector('img[data-ikon-heleket-gambar="true"]');
  assert.ok(imgPill, 'logo Heleket muncul di badge Kripto kartu konfirmasi');
  assert.match(text(), /Kurs server 1 USD = Rp 18\.375/, 'kurs server dari heleket.php ping');
  assert.match(text(), /setara Rp 50\.000 s\/d Rp 10\.000\.000/, 'batas channel dalam Rupiah');
  assert.match(text(), /dibayar dalam USDT jaringan TRON/, 'koin + jaringan default dari server');
  /* kolom nominal kini berformat DOLAR, sama seperti tagihan Heleket */
  const nominal = document.querySelector('#deposit-amount');
  assert.equal(nominal.getAttribute('data-mata-uang'), 'USD', 'kolom nominal Heleket memakai dolar');
  assert.equal(nominal.getAttribute('aria-label'), 'Nominal deposit dalam dolar AS');
  assert.match(text(), /Nominal deposit \(USD\)/, 'label kolom menyebut USD');
  assert.match(text(), /Min\. \$2\.72 · Maks\. \$544\.22/, 'batas channel ditampilkan dalam dolar');
  const chipUsd = [...document.querySelectorAll('[data-nominal-cepat-usd]')].map((b) => b.getAttribute('data-nominal-cepat-usd'));
  assert.deepEqual(chipUsd, ['5', '10', '20', '50', '100'], 'chip nominal cepat dalam dolar');
  await setInput(nominal, '27.21');
  await settle(20);
  assert.match(text(), /Setara Rupiah/, 'baris konversi ke Rupiah');
  assert.match(text(), /Rp 499\.984/, 'USD x kurs server = Rupiah bulat');
  assert.match(text(), /Perkiraan USDT/, 'baris perkiraan koin');
  assert.match(text(), /±27\.21/, 'perkiraan koin = nominal / kurs server');
  const konfirmasi = buttons().find((b) => b.textContent.trim() === 'Konfirmasi deposit');
  assert.equal(konfirmasi.disabled, false, 'konfirmasi aktif pada nominal valid');
  await klik(konfirmasi);
  await settle(40);
  assert.equal(hkCalls.filter((c) => c.action === 'create').length, 1, 'satu create ke heleket.php');
  assert.equal(hkCalls.find((c) => c.action === 'create').amount, 499984, 'create mengirim Rupiah bulat hasil konversi kurs server');
  assert.equal(hkCalls.find((c) => c.action === 'create').method, undefined, 'endpoint kripto tidak mengirim method Tripay');
  assert.equal(location, '/deposit/HELEKET?invoice=BY-1-hk', 'pindah ke slug HELEKET');

  /* ---------- 5.3 /deposit/HELEKET: kartu invoice ---------- */
  await settle(60);
  assert.ok(document.querySelector('[data-invoice-heleket="true"]'), 'kartu Heleket dirender di slug');
  assert.equal(document.querySelector('[data-status-heleket]').getAttribute('data-status-heleket'), 'check', 'status asli Heleket ikut ditampilkan');
  assert.match(document.querySelector('[data-alamat-heleket="true"]').textContent, /TN9RRaXkCFtTXRso2GdTZxSxxwufzxLQPP/, 'alamat kripto ditampilkan');
  assert.equal(document.querySelector('[data-bayar-heleket="true"]').getAttribute('href'), 'https://new-pay.heleket.hk/pay/HK-UUID-1?theme=dark', 'link halaman pembayaran Heleket');
  assert.equal(document.querySelector('[data-jumlah-koin="true"]').textContent.replace(/\s+/g, ' ').trim(), '27.48 USDT', 'jumlah koin diformat tanpa nol berlebih');
  assert.equal(document.querySelector('[data-jaringan-heleket="true"]').textContent.trim(), 'TRON', 'jaringan kripto ditampilkan');
  assert.match(text(), /Kirim tepat 27\.48 USDT/, 'peringatan nominal tepat');
  assert.match(text(), /kurs server 1 USD = Rp 18\.375/, 'kurs server yang dipakai menagih');
  assert.match(text(), /Rp 499\.984/, 'nominal deposit dalam Rupiah');
  assert.match(text(), /Rp 514\.983/, 'saldo masuk termasuk bonus 3%');
  assert.match(text(), /USD 27\.21/, 'mata uang + nominal tagihan');
  const qr = document.querySelector('[data-qr-heleket="true"]');
  assert.ok(qr, 'QR dirender');
  assert.ok(qr.getAttribute('src').startsWith('data:image/png;base64,'), 'QR memakai data URI dari Heleket, bukan layanan luar');
  assert.ok(document.querySelector('[data-tunggu-deposit="true"]'), 'batas waktu pembayaran tampil');
  assert.ok(document.querySelector('[data-cek-status="true"]'), 'tombol cek status ada');
  assert.ok(document.querySelector('[data-salin="Salin alamat"]'), 'tombol salin alamat ada');
  const imgKartu = document.querySelector('[data-invoice-heleket="true"] img[src="/images/payment/heleket.png"]');
  assert.ok(imgKartu, 'logo Heleket tampil di header kartu invoice');
  const LOGO = 'img[src="/images/payment/heleket.png"]';
  assert.ok(document.querySelector(`h1 [data-ikon-heleket="true"] ${LOGO}`), 'logo Heleket tampil di judul halaman payment');
  assert.ok(document.querySelector(`[data-kartu-status-deposit="true"] ${LOGO}`), 'logo Heleket tampil di kartu status deposit');
  assert.ok(document.querySelector(`[data-bayar-heleket="true"] ${LOGO}`), 'logo Heleket tampil di tombol buka halaman pembayaran');
  assert.ok(document.querySelectorAll(`[data-invoice-heleket="true"] ${LOGO}`).length >= 1, 'logo di kartu invoice tetap ada');
  assert.match(text(), /Buka halaman pembayaran Heleket \(opsional\)/, 'tombol halaman Heleket berlabel alternatif');
  assert.ok(!document.querySelector('#deposit-amount'), 'slug tidak memuat form nominal');
  assert.ok(!text().includes('Konfirmasi deposit'), 'pembuatan invoice hanya di /deposit');

  /* ---------- 5.4 cek status -> PAID ---------- */
  await klik(document.querySelector('[data-cek-status="true"]'));
  await settle(60);
  assert.ok(hkCalls.some((c) => c.action === 'status' && c.merchant_ref === 'BY-1-hk'), 'cek status memanggil heleket.php');
  assert.equal(document.querySelector('[data-status-heleket]').getAttribute('data-status-heleket'), 'paid', 'status diperbarui dari gateway');
  assert.match(text(), /Pembayaran diterima/, 'label status lunas');
  assert.match(text(), /TX-ABC/, 'hash transaksi ditampilkan setelah lunas');
  assert.match(text(), /Saldo sudah masuk ke akun kamu/, 'konfirmasi saldo masuk');
  assert.ok(!document.querySelector('[data-bayar-heleket="true"]'), 'link bayar disembunyikan setelah lunas');
  assert.ok(!document.querySelector('[data-alamat-kosong="true"]'), 'tidak ada pesan alamat kosong');

  /* ---------- 5.5 kembali dari gateway (?hk=done) ---------- */
  await unmount();
  hkCalls = [];
  invoice = { merchant_ref: 'BY-1-hk', reference: 'HK-UUID-1', nominal: 500000, bonus: 15000, credit: 515000, method: 'HELEKET', status: 'PENDING', created_time: now, cancel_after: now + 600, cancelled_at: null, paid_at: null, transaction: null, heleket: heleketSnapshot('process') };
  await mount('/deposit/HELEKET?invoice=BY-1-hk&hk=done');
  await settleChannels();
  await settle(80);
  assert.ok(hkCalls.some((c) => c.action === 'status'), 'kembali dari Heleket menyinkronkan status sekali');
  assert.ok(document.querySelector('[data-invoice-heleket]'), 'kartu tetap dirender');

  /* ---------- 5.6 create ditolak 403: pesan menuntun ke API allowlist ---------- */
  await unmount();
  hkCalls = [];
  tolakCreate = 'Deposit kripto belum bisa diproses: IP server 203.0.113.7 belum diizinkan memanggil API Heleket (HTTP 403: You are restricted to access the site.). Tambahkan IP itu ke daftar IP yang diizinkan (API allowlist) pada Settings merchant di dashboard Heleket, tunggu sebentar, lalu coba lagi. Merchant UUID dan API key sudah terbaca benar.';
  await mount('/deposit');
  await settleChannels();
  await settle();
  await klik(document.querySelector('[data-kategori-deposit="crypto"]'));
  await klik([...document.querySelectorAll('[data-kanal-deposit]')].find((t) => t.getAttribute('data-kanal-deposit') === 'HELEKET'));
  await settle(40);
  await setInput(document.querySelector('#deposit-amount'), '27.21');
  await settle(20);
  await klik(buttons().find((b) => b.textContent.trim() === 'Konfirmasi deposit'));
  await settle(40);
  const peringatan = document.querySelector('[role="alert"]');
  assert.ok(peringatan, 'pesan gagal ditampilkan di kartu konfirmasi');
  assert.match(peringatan.textContent, /203\.0\.113\.7/, 'IP yang harus didaftarkan ikut disebut');
  assert.match(peringatan.textContent, /API allowlist/, 'arahan ke API allowlist merchant Heleket');
  assert.match(peringatan.textContent, /You are restricted to access the site/, 'pesan asli Heleket tetap terlihat untuk dukungan teknis');
  assert.ok(!peringatan.textContent.includes('Periksa merchant UUID dan API key PAYMENT'), 'tidak lagi menyalahkan kredensial yang sudah benar');
  assert.equal(location, '/deposit', 'tidak pindah ke slug bila create ditolak');
  assert.equal(hkCalls.filter((c) => c.action === 'create').length, 1, 'create hanya dicoba sekali, tidak diulang otomatis');
  tolakCreate = '';

} finally {
  // `act` baru tersedia setelah bundle jadi; kegagalan build tidak boleh menutup error asli.
  try { if (root) await act(async () => root.unmount()); } catch { root = null; }
  dom.window.close();
  rmSync(dirJsdom, { recursive: true, force: true });
}

console.log('PASS deposit Heleket: kanal kripto, endpoint PHP, webhook Worker, kartu invoice, alur klien');
process.exit(0);
