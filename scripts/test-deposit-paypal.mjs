// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-deposit-paypal.mjs
// Kontrak integrasi PayPal (Orders v2 + OAuth2 client credentials + webhook)
// di sisi server dan klien. PHP tidak bisa dijalankan di sandbox, jadi file
// server diverifikasi statis (sintaks + isi kontrak) dan klien diuji fungsional.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const parser = new (require('php-parser'))({ parser: { php7: true } });
const read = (p) => fs.readFileSync(p, 'utf8');

/* ---------- 1. Sintaks PHP valid ---------- */
for (const f of ['paypal.php', 'paypal_lib.php', 'paypal_webhook.php', 'paypal_config.example.php', 'deposit.php', 'deposit_invoice_lib.php']) {
  parser.parseCode(read('php-api/' + f), f);
}

const lib = read('php-api/paypal_lib.php');
const api = read('php-api/paypal.php');
const hook = read('php-api/paypal_webhook.php');
const contoh = read('php-api/paypal_config.example.php');
const deposit = read('php-api/deposit.php');
const invoiceLib = read('php-api/deposit_invoice_lib.php');

/* ---------- 2. OAuth2 client credentials ---------- */
assert.match(lib, /\/v1\/oauth2\/token/, 'endpoint token OAuth2');
assert.match(lib, /'grant_type=client_credentials'/, 'body form client_credentials');
assert.match(lib, /'Authorization: Basic ' \. base64_encode\(\$cfg\['client_id'\] \. ':' \. \$cfg\['secret'\]\)/, 'Basic auth client_id:secret');
assert.match(lib, /expires_in/, 'expires_in dipakai menghitung kedaluwarsa token');
assert.match(lib, /paypal_tokens/, 'token di-cache di database, bukan di browser');
assert.match(lib, /if \(\$code === 401 && \$attempt === 0\) continue;/, 'token kedaluwarsa diambil ulang sekali');
assert.match(lib, /pp_token\(\$conn, \$attempt > 0\)/, 'retry memakai force refresh');

/* ---------- 3. Base URL sandbox & live ---------- */
assert.match(lib, /'https:\/\/api-m\.paypal\.com' : 'https:\/\/api-m\.sandbox\.paypal\.com'/, 'base URL sesuai mode');
assert.match(contoh, /'mode'\s+=> 'sandbox'/, 'default mode sandbox');
assert.match(contoh, /ISI_CLIENT_ID_PAYPAL/, 'template tidak memuat rahasia asli');
assert.match(read('.gitignore'), /php-api\/paypal_config\.php/, 'paypal_config.php di-ignore');
assert.match(read('.gitignore'), /php-api\/paypal_raw\.txt/, 'log mentah webhook di-ignore');

/* ---------- 4. Header permintaan API ---------- */
assert.match(lib, /'Authorization: Bearer ' \. \$token/, 'Bearer access token');
assert.match(lib, /'Content-Type: application\/json', 'Accept: application\/json'/, 'header JSON');
assert.match(lib, /'PayPal-Request-Id: ' \. pp_uuid\(\)/, 'idempotency key pada operasi tulis');
assert.match(lib, /'Prefer: return=representation'/, 'Prefer return=representation');
assert.match(lib, /if \(strtoupper\(\$method\) !== 'GET'\) \{/, 'header tulis hanya untuk non-GET');

/* ---------- 5. Orders v2: create ---------- */
assert.match(lib, /'intent' => 'CAPTURE'/, 'intent CAPTURE (bukan sale)');
assert.match(lib, /'purchase_units' => \[\[/, 'purchase_units (bukan transactions)');
assert.match(lib, /'reference_id' => 'default'/, 'reference_id default untuk PATCH path selector');
assert.match(lib, /'custom_id' => \$merchantRef/, 'custom_id = merchant_ref');
assert.match(lib, /'invoice_id' => \$merchantRef/, 'invoice_id = merchant_ref');
assert.match(lib, /'currency_code' => \$amount\['currency_code'\]/, 'Money object currency_code');
assert.match(lib, /'value' => \$amount\['value'\]/, 'Money object value');
assert.match(lib, /'breakdown' => \['item_total' =>/, 'amount.breakdown.item_total');
assert.match(lib, /'payment_source' => \['paypal' => \[/, 'payment_source.paypal (bukan redirect_urls)');
assert.match(lib, /'experience_context' => \[/, 'experience_context (bukan application_context)');
for (const kunci of ['return_url', 'cancel_url', 'brand_name', 'user_action', 'shipping_preference']) {
  assert.ok(lib.includes(`'${kunci}' =>`), `experience_context memuat ${kunci}`);
}
assert.match(lib, /'user_action' => 'PAY_NOW'/, 'user_action PAY_NOW');
assert.match(api, /pp_op\(\$conn, 'create_order', pp_order_body\(/, 'create order lewat satu pintu pp_op');
assert.match(lib, /pp_api\(\$conn, '\/v2\/checkout\/orders', 'POST', \$payload\)/, 'jalur langsung: POST /v2/checkout/orders');
assert.match(api, /pp_ensure_link\(\$conn, pp_op\(\$conn, 'create_order'/, 'link bayar diamankan langsung setelah create');

/* ---------- 6. Capture & query ---------- */
assert.match(lib, /'\/v2\/checkout\/orders\/' \. rawurlencode\(\(string\)\(\$payload\['order_id'\] \?\? ''\)\) \. '\/capture', 'POST', null\)/, 'POST capture tanpa payer_id');
assert.match(lib, /'\/v2\/payments\/captures\/' \. rawurlencode\(\(string\)\(\$payload\['capture_id'\] \?\? ''\)\)/, 'GET /v2/payments/captures/{id}');
assert.match(lib, /pp_op\(\$conn, 'capture_order', \['order_id' => \$orderId\]\)/, 'order APPROVED di-capture lewat pp_op');
assert.match(lib, /pp_op\(\$conn, 'get_capture', \['capture_id' =>/, 'capture dibaca ulang lewat pp_op');
assert.match(lib, /pp_op\(\$conn, 'get_order', \['order_id' => \$orderId\]\)/, 'order dibaca lewat pp_op');
assert.match(lib, /seller_receivable_breakdown'\]\['paypal_fee'\]/, 'biaya dibaca dari seller_receivable_breakdown.paypal_fee');
assert.match(lib, /\$pp\['pp_status'\] === 'APPROVED' && empty\(\$pp\['capture_id'\]\)/, 'order APPROVED di-capture otomatis');

/* ---------- 7. Status uppercase & pemetaan ---------- */
for (const status of ['CREATED', 'SAVED', 'APPROVED', 'VOIDED', 'COMPLETED', 'PAYER_ACTION_REQUIRED']) {
  assert.ok(lib.includes(status), `status order ${status} dikenali`);
}
assert.match(lib, /if \(\$captureStatus === 'COMPLETED' \|\| \$ppStatus === 'COMPLETED'\) return 'PAID';/, 'COMPLETED → PAID');
assert.match(lib, /if \(\$captureStatus === 'DECLINED'\) return 'FAILED';/, 'DECLINED → FAILED');
assert.match(lib, /if \(\$ppStatus === 'APPROVED' \|\| \$captureStatus === 'PENDING'\) return 'PENDING';/, 'APPROVED/PENDING → PENDING');
assert.match(lib, /return 'UNPAID'; \/\/ CREATED, SAVED, PAYER_ACTION_REQUIRED/, 'sisanya menunggu pembayaran');
assert.match(lib, /strtoupper\(\(string\)\(\$order\['status'\] \?\? 'CREATED'\)\)/, 'status order dinormalisasi uppercase');
assert.match(lib, /di_next_status\(\$r\['status'\], \$snapshot\['status'\]\)/, 'status terminal tidak dibangkitkan lagi');

/* ---------- 8. Mata uang: PayPal tidak menerima IDR ---------- */
assert.match(lib, /\/ \$cfg\['idr_rate'\]/, 'nominal Rupiah dikonversi dengan kurs server');
assert.match(contoh, /'currency'\s+=> 'USD'/, 'mata uang default USD');
assert.match(contoh, /'idr_rate'\s+=> 18375/, 'kurs IDR dikonfigurasi admin mengikuti kurs terbaru 2026');
// Kurs 2026: default server (paypal_lib.php) & fallback UI harus sama-sama Rp 18.375/USD
// (kurs tengah BI/JISDOR per 30 Nov 2026) — bukan lagi Rp 16.000 yang sudah usang.
assert.match(lib, /'idr_rate' => 18375, 'brand_name'/, 'default kurs pp_cfg = 18.375 (2026)');
assert.match(lib, /: 18375\.0;/, 'fallback kurs pp_cfg = 18.375');
assert.ok(!lib.includes('16000'), 'tidak ada sisa kurs lama 16.000 di paypal_lib.php');
const kat = read('src/data/depositKategori.ts');
assert.match(kat, /PAYPAL_KURS_FALLBACK = 18375/, 'kurs fallback UI = 18.375');
assert.ok(!kat.includes('= 16000'), 'tidak ada sisa kurs lama di depositKategori.ts');
// Halaman deposit membaca kurs dari server (action=ping) sebelum memakai fallback.
const depo = read('src/pages/DepositPage.tsx');
assert.match(depo, /paypalPing\(\)/, 'halaman deposit meminta kurs server');
assert.match(depo, /PAYPAL_KURS_FALLBACK/, 'fallback kurs dipakai sebelum ping kembali');
// Kolom nominal dolar kini dipakai PayPal dan Heleket; kursnya tetap milik metode.
assert.match(depo, /const pakaiUsd = isPaypal \|\| isHeleket;/, 'metode berdolar: PayPal + Heleket');
assert.match(depo, /const kursAktif = isPaypal \? kurs : kursKripto;/, 'kurs PayPal tetap dari paypal.php');
assert.match(depo, /const amount = pakaiUsd \? Math\.round\(usd \* kursAktif\)/, 'USD dikonversi ke Rupiah dengan kurs server');
assert.match(lib, /function pp_amount_ok\(\$amount, \$expect\)/, 'nominal order divalidasi terhadap invoice');
assert.match(lib, /Nominal order PayPal tidak sama dengan invoice tersimpan/, 'penolakan bila nominal berbeda');
assert.match(lib, /in_array\(\$cfg\['currency'\], \['JPY', 'KRW', 'TWD', 'HUF'\], true\) \? 0 : 2/, 'desimal mengikuti mata uang');

/* ---------- 9. Error handling + debug_id ---------- */
assert.match(lib, /error_log\('paypal ' \. \$method \. ' ' \. \$path \. ' HTTP ' \. \$code \. ' ' \. \$name \. ' debug_id=' \. \$debug\)/, 'debug_id dicatat di log server');
assert.match(lib, /class PpRejected extends Exception/, 'penolakan 4xx dibedakan dari kegagalan ambigu');
assert.match(lib, /in_array\(\$code, \[400, 403, 404, 409, 415, 422\], true\)/, 'kode 4xx → PpRejected');
assert.match(lib, /RATE_LIMIT_REACHED/, '429 ditangani');
assert.match(lib, /Gunakan tombol cek status; jangan membuat order baru\./, 'timeout/5xx tidak memicu create ulang');
assert.match(api, /catch \(PpRejected \$e\) \{/, 'endpoint melepas slot hanya untuk penolakan tegas');
assert.match(api, /status='FAILED',active_user_id=NULL WHERE merchant_ref=\? AND status='CREATING' AND reference IS NULL/, 'slot dilepas hanya bila order belum tercatat');

/* ---------- 10. Keamanan saldo & satu deposit aktif ---------- */
assert.match(api, /SELECT merchant_ref FROM deposit_invoices WHERE active_user_id=\?/, 'cek deposit aktif sebelum reservasi');
assert.match(api, /INSERT INTO deposit_invoices \(merchant_ref,user_id,active_user_id,nominal,bonus,method\) VALUES/, 'reservasi sebelum memanggil PayPal');
assert.ok(api.indexOf('INSERT INTO deposit_invoices') < api.indexOf("'create_order'"), 'reservasi terjadi sebelum panggilan PayPal');
assert.match(lib, /INSERT IGNORE INTO deposits \(merchant_ref,reference,user_id,amount,method,status,source,paid_at\) VALUES \(\?,\?,\?,\?,\?,'paid','paypal',NOW\(\)\)/, 'ledger unik source=paypal');
assert.match(lib, /if \(\$new\) \{/, 'saldo ditambah hanya saat ledger baru');
assert.match(lib, /UPDATE users SET balance=balance\+/, 'kredit saldo user');
assert.match(lib, /SELECT id FROM users WHERE id=\? FOR UPDATE/, 'lock user sebelum mutasi');
assert.match(lib, /di_due\(\$snapshot\)/, 'kedaluwarsa memakai expired_time snapshot server');
assert.match(api, /Deposit baru dapat dibatalkan setelah 10 menit\./, 'jendela 10 menit dipertahankan');
assert.match(api, /\$r = pp_sync\(\$conn, \$r\);/, 'fail closed: status live dibaca sebelum batal');

/* ---------- 11. Webhook ---------- */
assert.match(hook, /pp_op\(\$conn, 'verify_webhook'/, 'signature webhook diverifikasi lewat pp_op');
assert.match(lib, /'\/v1\/notifications\/verify-webhook-signature', 'POST'/, 'jalur langsung verifikasi signature');
assert.match(hook, /'webhook_id' => \$cfg\['webhook_id'\]/, 'webhook_id dari konfigurasi');
assert.match(hook, /'webhook_event' => \$event/, 'body event dikirim apa adanya');
for (const header of ['HTTP_PAYPAL_TRANSMISSION_ID', 'HTTP_PAYPAL_TRANSMISSION_TIME', 'HTTP_PAYPAL_CERT_URL', 'HTTP_PAYPAL_AUTH_ALGO', 'HTTP_PAYPAL_TRANSMISSION_SIG']) {
  assert.ok(hook.includes(header), `header transmisi ${header} dibaca`);
}
assert.match(hook, /'PAYMENT\.CAPTURE\.COMPLETED'/, 'event capture completed ditangani');
assert.match(hook, /verification_status/, 'hasil verifikasi diperiksa');
assert.match(hook, /pp_sync\(\$conn, \$r\)/, 'isi event tidak dipercaya: order dibaca ulang dari PayPal');
assert.match(hook, /method='PAYPAL'/, 'hanya baris PayPal yang diproses');
assert.match(hook, /pw_out\(\['ok' => false, 'message' => 'Webhook gagal diproses\.'\], 500\)/, 'kegagalan dibalas 500 agar PayPal mengulang');
assert.match(hook, /supplementary_data'\]\['related_ids'\]\['order_id'/, 'order induk dicari dari supplementary_data.related_ids.order_id');

/* ---------- 11b. Snapshot selalu terkirim ke klien (regresi link bayar kosong) ---------- */
assert.match(lib, /function pp_view\(\$r\) \{/, 'pp_view tersedia');
assert.match(lib, /\$view\['paypal'\] = \$snapshot;/, 'pp_view memasang snapshot sendiri, tidak bergantung versi di_view');
assert.match(lib, /\$view\['approve_url'\] = \$snapshot\['approve_url'\]/, 'link bayar juga dikirim di level atas');
assert.match(api, /'invoice' => pp_view\(\$r\)/, 'paypal.php mengirim pp_view');
assert.ok(!/'invoice' => di_view\(\$r\)/.test(api), 'paypal.php tidak lagi bergantung pada di_view lama');
assert.match(lib, /tidak mengirim link payer-action\/approve/, 'order tanpa link dicatat di log server');
assert.match(lib, /function pp_ensure_link\(\$conn, \$order\)/, 'link bayar dibaca ulang bila respon create tidak mengirimnya');
assert.match(lib, /pp_link\(\$order, 'payer-action'\) !== '' \|\| pp_link\(\$order, 'approve'\) !== ''/, 'baca ulang hanya bila link benar-benar kosong');
assert.match(lib, /\$order = pp_ensure_link\(\$conn, \$order\);/, 'sinkronisasi status juga mengamankan link bayar');
assert.match(lib, /function pp_release_stale\(\$conn, \$uid\)/, 'slot CREATING macet bisa dilepas');
assert.match(lib, /method='PAYPAL' AND status='CREATING' AND reference IS NULL/, 'pelepasan hanya untuk baris PayPal tanpa order');
assert.match(lib, /INTERVAL 900 SECOND/, 'pelepasan setelah 15 menit');
assert.match(api, /pp_release_stale\(\$conn, \$uid\);/, 'endpoint melepas slot macet sebelum create');

/* ---------- 11c. Jalur Worker Cloudflare (pola sama seperti Tripay) ---------- */
assert.match(lib, /function pp_use_worker\(\$cfg = null\)/, 'mode worker bisa dideteksi');
assert.match(lib, /return \$cfg\['worker_url'\] !== '' && \$cfg\['worker_key'\] !== '';/, 'worker aktif hanya bila url + key terisi');
assert.match(lib, /'worker_url' => 'https:\/\/app\.boosteryuk\.com\/api\/paypal'/, 'default worker_url = Worker yang sudah dipakai Tripay/UI');
assert.match(lib, /'X-Paypal-Gateway-Key: ' \. \$cfg\['worker_key'\]/, 'PHP mengirim kunci gateway ke Worker');
assert.match(lib, /function pp_worker\(\$op, \$payload = \[\], \$cfg = null\)/, 'pemanggil worker tersedia');
assert.match(lib, /function pp_op\(\$conn, \$op, \$payload = \[\]\)/, 'satu pintu operasi PayPal (worker atau langsung)');
assert.match(lib, /if \(pp_use_worker\(\)\) \{/, 'pp_op memilih worker lebih dulu');
for (const op of ["'create' => ", "'order'", "'capture'", "'capture-status'", "'verify-webhook'"]) {
  assert.ok(lib.includes(op.replace(' => ', '')), `operasi worker ${op} dipetakan`);
}
assert.match(lib, /if \(\$op === 'create_order'\) return pp_worker\('create', \['order' => \$payload\]\);/, 'create_order → worker create');
assert.match(lib, /if \(\$op === 'get_capture'\) return pp_worker\('capture-status',/, 'get_capture → worker capture-status');
assert.match(lib, /Worker PayPal tidak merespons JSON/, 'worker tidak dikenal → pesan jelas');
assert.match(lib, /error_log\('paypal worker ' \. \$op/, 'kegagalan worker dicatat');
assert.match(lib, /Kunci gateway Worker tidak cocok/, '403 dari worker dijelaskan');
assert.match(lib, /\$name === 'WORKER_UNCONFIGURED' \|\| \$http === 503/, 'secret worker kosong dilaporkan ke user');
assert.match(lib, /function pp_oauth_message\(\$code, \$name, \$desc, \$mode\)/, 'pesan 401 OAuth2 terpusat');
assert.match(lib, /berasal dari app mode ' \. strtoupper\(\(string\)\$mode\)/, 'pesan 401 menyebut mode kredensial');
assert.match(lib, /aktifkan Worker: isi worker_key di paypal_config\.php/, 'pesan 401 menawarkan jalur worker');
assert.match(lib, /\$r\['error_description'\] \?\? \(\$r\['message'\] \?\? ''\)/, 'error_description PayPal ikut dilaporkan');
assert.match(lib, /return pp_use_worker\(\$cfg\) \|\| \(\$cfg\['client_id'\] !== '' && \$cfg\['secret'\] !== ''\);/, 'worker dianggap terkonfigurasi walau PHP tidak memegang secret');
assert.match(contoh, /wrangler secret put PAYPAL_CLIENT_ID/, 'template menjelaskan cara mengisi secret Worker');
assert.match(contoh, /PAYPAL_GATEWAY_KEY/, 'template menyebut kunci gateway');
assert.match(contoh, /\/api\/paypal-webhook/, 'template menyebut URL webhook lewat Worker');
assert.match(contoh, /'worker_key' => ''/, 'worker_key kosong = jalur langsung');

/* ---------- 12. Jalur deposit yang sudah ada tidak rusak ---------- */
assert.match(deposit, /if\(\$method==='PAYPAL'\)throw new Exception\('Metode PayPal diproses endpoint terpisah/, 'deposit.php menolak method PAYPAL');
assert.match(deposit, /require_once __DIR__\.'\/paypal_lib\.php';\$r=pp_sync\(\$conn,\$r\);/, 'baris PAYPAL disinkronkan lewat PayPal');
assert.match(invoiceLib, /'paypal'=>is_array\(\$data\['paypal'\]\?\?null\)\?\$data\['paypal'\]:null,/, 'di_view mengirim snapshot PayPal');

/* ---------- 13. Kontrak klien (fungsional) ---------- */
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com/deposit' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
localStorage.setItem('token', 'token-user');
const dir = mkdtempSync(path.join(tmpdir(), 'deposit-paypal-'));
try {
  const { outputFiles } = await build({
    stdin: { contents: `export {paypalCall,paypalLabel,paypalMenunggu,snapshotPaypal,linkBayarPaypal} from './src/services/paypalApi';export {DepositError} from './src/services/depositApi';export {kategoriKanal,daftarKanal,deskripsiKanal,PAYPAL_CHANNEL,PAYPAL_MINIMUM} from './src/data/depositKategori';`, resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' },
  });
  const file = path.join(dir, 'bundle.cjs');
  writeFileSync(file, outputFiles[0].text);
  const { paypalCall, paypalLabel, paypalMenunggu, snapshotPaypal, linkBayarPaypal, DepositError, kategoriKanal, daftarKanal, deskripsiKanal, PAYPAL_CHANNEL, PAYPAL_MINIMUM } = require(file);

  const fee = { flat: 0, percent: 0 };
  const paypal = daftarKanal([{ group: 'E-Wallet', code: 'DANA', name: 'DANA', type: 'direct', fee_merchant: fee, fee_customer: fee, total_fee: fee, active: true }]).find((k) => k.code === 'PAYPAL');
  assert.equal(kategoriKanal(paypal), 'ewallet', 'PayPal masuk menu E-Wallet');
  assert.equal(paypal.provider, 'paypal', 'PayPal tidak dikirim ke gateway Tripay');
  assert.equal(paypal.ikonLokal, 'paypal', 'PayPal memakai ikon merek');
  assert.equal(PAYPAL_CHANNEL.code, paypal.code);
  assert.ok(PAYPAL_MINIMUM >= 50000, 'minimum PayPal melindungi konversi kurs');
  assert.match(deskripsiKanal(paypal), /PayPal/, 'deskripsi channel PayPal');

  const panggilan = [];
  globalThis.fetch = async (url, options) => {
    panggilan.push({ url, body: JSON.parse(options.body) });
    if (url.endsWith('/paypal.php') && JSON.parse(options.body).action === 'gagal') {
      return new Response(JSON.stringify({ ok: false, message: 'PayPal menolak order ini (DECIMAL_PRECISION).' }), { status: 400 });
    }
    return new Response(JSON.stringify({ ok: true, invoice: { merchant_ref: 'BY-9-x', method: 'PAYPAL', status: 'UNPAID' }, server_time: 1 }));
  };
  const hasil = await paypalCall('create', { amount: 100000 });
  assert.equal(panggilan[0].url.endsWith('/paypal.php'), true, 'klien memanggil endpoint PayPal server');
  assert.equal(panggilan[0].body.action, 'create');
  assert.equal(panggilan[0].body.amount, 100000);
  assert.equal(panggilan[0].body.token, 'token-user', 'token login dikirim, secret tidak pernah');
  assert.equal(hasil.invoice.merchant_ref, 'BY-9-x');
  assert.ok(!JSON.stringify(panggilan[0].body).includes('api-m.paypal.com'), 'browser tidak memanggil PayPal langsung');

  const gagal = await paypalCall('gagal', {}).catch((e) => e);
  assert.ok(gagal instanceof DepositError, 'error server dipetakan ke DepositError');
  assert.match(gagal.message, /DECIMAL_PRECISION/, 'pesan error PayPal diteruskan ke user');

  const snapshot = { pp_status: 'CREATED' };
  assert.equal(paypalMenunggu(snapshot), true);
  assert.equal(paypalMenunggu({ pp_status: 'COMPLETED' }), false);
  assert.equal(paypalLabel({ pp_status: 'APPROVED' }, 'PENDING'), 'Menunggu capture');
  assert.equal(paypalLabel({ pp_status: 'COMPLETED' }, 'PAID'), 'Pembayaran selesai');
  assert.equal(paypalLabel({ pp_status: 'VOIDED' }, 'EXPIRED'), 'Kedaluwarsa');

  /* Resolver snapshot: tiga tingkat fallback agar link bayar tidak pernah hilang. */
  const snap = { order_id: 'PP-1', pp_status: 'CREATED', intent: 'CAPTURE', currency_code: 'USD', value: '6.25', rate: 16000, approve_url: 'https://www.sandbox.paypal.com/checkoutnow?token=PP-1', capture_id: null, capture_status: null, payer_email: null, debug_id: null, updated_time: 1 };
  const tx = { reference: 'PP-1', merchant_ref: 'BY-1-pp', payment_method: 'PAYPAL', payment_name: 'PayPal', amount: 100000, fee_customer: 0, fee_merchant: 0, total_fee: 0, amount_received: 100000, total_due: 100000, deposit_amount: 100000, saldo_masuk: 103000, status: 'UNPAID', expired_time: 4000000000, qr_string: null, pay_code: null, pay_url: 'https://www.sandbox.paypal.com/checkoutnow?token=PP-1', checkout_url: '', instructions: [], created_time: 1 };
  const base = { merchant_ref: 'BY-1-pp', reference: 'PP-1', nominal: 100000, bonus: 3000, credit: 103000, method: 'PAYPAL', status: 'UNPAID', created_time: 1, cancel_after: 601, cancelled_at: null, paid_at: null };
  assert.equal(snapshotPaypal({ ...base, paypal: snap, transaction: tx }).approve_url, snap.approve_url, 'level 1: kunci paypal');
  assert.equal(snapshotPaypal({ ...base, transaction: { ...tx, paypal: snap } }).value, '6.25', 'level 2: transaction.paypal (di_view lama)');
  const minimal = snapshotPaypal({ ...base, transaction: tx });
  assert.equal(minimal.approve_url, tx.pay_url, 'level 3: dibangun dari transaction.pay_url');
  assert.equal(minimal.order_id, 'PP-1', 'order id diambil dari reference invoice');
  assert.equal(minimal.pp_status, 'CREATED', 'status minimal mengikuti status invoice');
  assert.equal(linkBayarPaypal({ ...base, paypal: null, transaction: null }), '', 'tanpa data apa pun tidak mengarang link');
  assert.equal(snapshotPaypal(null), null);
  assert.equal(snapshotPaypal({ ...base, paypal: { ...snap, approve_url: null }, transaction: tx }).approve_url, tx.pay_url, 'approve_url kosong ditutup dari pay_url');

  /* Ikon PayPal = path monogram resmi (simple-icons, CC0). */
  const ikon = read('src/components/IkonPaypal.tsx');
  assert.match(ikon, /M15\.607 4\.653H8\.941L6\.645 19\.251H1\.82L4\.862 0h7\.995/, 'path monogram PayPal');
  assert.match(ikon, /data-ikon-paypal="true"/, 'penanda ikon PayPal untuk uji UI');
  assert.match(ikon, /#003087/, 'warna merek PayPal');

  /* Halaman deposit memakai endpoint PayPal + parameter order. */
  const page = read('src/pages/DepositPage.tsx');
  assert.match(page, /paypalCall\('create', \{ amount \}\)/, 'konfirmasi PayPal memanggil paypal.php');
  assert.match(page, /terpilih\.provider === 'paypal' \? 'order' : 'invoice'/, 'slug PayPal memakai ?order=');
  assert.ok(!page.includes('Tersedia ·'), 'label jumlah channel dihapus dari halaman deposit');
  const slug = read('src/pages/DepositMethodPage.tsx');
  assert.match(slug, /PaypalOrderCard/, 'slug merender kartu PayPal');
  assert.match(slug, /search\.get\('invoice'\) \|\| search\.get\('order'\)/, 'slug menerima ?invoice= dan ?order=');
  assert.ok(!slug.includes('QUICK_AMOUNTS') && !slug.includes('deposit-amount'), 'slug tidak lagi memuat form nominal');
  assert.match(slug, /panggil\('detail', \{ merchant_ref: selectedRef \}, slugPenyedia\)/, 'slug PayPal membaca detail dari paypal.php');
  assert.match(slug, /depositCall\('detail', \{ merchant_ref: selectedRef \}\)/, 'deposit.php tetap jadi cadangan');
  assert.match(slug, /snapshotPaypal\(invoice\)/, 'kartu memakai resolver snapshot');
  assert.match(slug, /paypalCall\('detail', \{ merchant_ref: invoice\.merchant_ref \}\)/, 'snapshot diperkaya bila server belum mengirim kunci paypal');
} finally {
  dom.window.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log('PASS: kontrak PayPal — OAuth2 client credentials, base URL sandbox/live, header (Bearer, Request-Id, Prefer), Orders v2 CAPTURE + experience_context, capture & GET captures, status uppercase, konversi kurs non-IDR, debug_id + PpRejected, ledger idempoten, webhook terverifikasi, deposit.php tetap aman, klien memanggil paypal.php dengan token user.');
