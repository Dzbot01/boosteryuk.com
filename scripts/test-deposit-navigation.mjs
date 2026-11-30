// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-deposit-navigation.mjs
// Alur baru halaman /deposit: menu kategori -> channel (ikon + nama) -> kartu
// deskripsi + nominal + Konfirmasi -> pindah ke /deposit/<channel> yang hanya
// menampilkan respon gateway. Termasuk PayPal (E-Wallet, ikon merek, paypal.php).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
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
const dir = mkdtempSync(path.join(tmpdir(), 'deposit-navigation-'));
let root;
try {
  const { outputFiles } = await build({
    stdin: { contents: `export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {MemoryRouter,Routes,Route,useLocation} from 'react-router-dom';export {default as Channels} from './src/pages/DepositPage';export {default as Method} from './src/pages/DepositMethodPage';export {kategoriKanal,daftarKanal,kelompokKategori,findKanal,PAYPAL_CHANNEL} from './src/data/depositKategori';`, resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [{ name: 'test-auth-only', setup(build) {
      build.onResolve({ filter: /context\/AuthContext$/ }, () => ({ path: 'auth', namespace: 'test-auth' }));
      build.onLoad({ filter: /.*/, namespace: 'test-auth' }, () => ({ contents: 'export const useAuth=()=>({user:{id:1},refresh:async()=>{}});' }));
    } }],
  });
  const file = path.join(dir, 'bundle.cjs');
  writeFileSync(file, outputFiles[0].text);
  const { createElement: h, act, createRoot, MemoryRouter, Routes, Route, useLocation, Channels, Method, kategoriKanal, daftarKanal, kelompokKategori, findKanal, PAYPAL_CHANNEL } = require(file);

  /* ---------- pemetaan kategori (unit) ---------- */
  const fee = { flat: 0, percent: 0 };
  const ch = (group, code, name, extra = {}) => ({ group, code, name, type: 'direct', fee_merchant: fee, fee_customer: fee, total_fee: fee, minimum_amount: 1000, maximum_amount: 10000000, active: true, ...extra });
  const sampel = [
    ch('Virtual Account', 'BCAVA', 'BCA Virtual Account'),
    ch('Virtual Account', 'MANDIRIVA', 'Mandiri Virtual Account'),
    ch('E-Wallet', 'QRIS', 'QRIS by ShopeePay'),
    ch('E-Wallet', 'DANA', 'DANA'),
    ch('Credit Card', 'VISA', 'Visa / Mastercard'),
    ch('Crypto', 'USDT', 'USDT (Tether)'),
    ch('Convenience Store', 'ALFAMART', 'Alfamart'),
  ];
  const harapan = { BCAVA: 'bank', MANDIRIVA: 'bank', QRIS: 'qr', DANA: 'ewallet', VISA: 'kartu', USDT: 'crypto', ALFAMART: 'lainnya', PAYPAL: 'ewallet', HELEKET: 'crypto' };
  for (const kanal of daftarKanal(sampel)) assert.equal(kategoriKanal(kanal), harapan[kanal.code], `kategori ${kanal.code}`);
  const kelompok = kelompokKategori(daftarKanal(sampel));
  assert.deepEqual(kelompok.map((g) => g.kategori.label), ['Bank Indonesia', 'QR', 'E-Wallet', 'Kartu', 'Crypto', 'Lainnya'], 'lima menu tetap + Lainnya bila ada isinya');
  assert.equal(kelompok.find((g) => g.kategori.id === 'ewallet').kanals.filter((k) => k.code === 'PAYPAL').length, 1, 'PayPal selalu ada di E-Wallet');
  assert.equal(findKanal(daftarKanal(sampel), 'paypal').provider, 'paypal');
  assert.equal(PAYPAL_CHANNEL.ikonLokal, 'paypal');
  assert.deepEqual(kelompokKategori(daftarKanal(sampel.slice(0, 3))).map((g) => g.kategori.id), ['bank', 'qr', 'ewallet', 'kartu', 'crypto'], 'Lainnya tidak dirender bila kosong');

  /* ---------- fixture gateway ---------- */
  const now = Math.floor(Date.now() / 1000);
  const channelList = [
    ch('Virtual Account', 'BCAVA', 'BCA Virtual Account', { minimum_amount: 10000, icon_url: 'https://example.test/bca.png' }),
    ch('Virtual Account', 'BNIVA', 'BNI Virtual Account', { minimum_amount: 10000 }),
    ch('QRIS', 'QRIS', 'QRIS by ShopeePay', { minimum_amount: 1000 }),
    ch('E-Wallet', 'DANA', 'DANA', { minimum_amount: 10000 }),
    ch('Credit Card', 'VISA', 'Visa / Mastercard', { minimum_amount: 10000 }),
    ch('Crypto', 'USDT', 'USDT (Tether)', { minimum_amount: 100000 }),
    ch('Convenience Store', 'ALFAMART', 'Alfamart', { minimum_amount: 10000 }),
  ];
  let pendingChannel = [];
  let createCalls = [];
  let paypalCalls = [];
  let invoice = null;
  let activeInvoice = null;
  let requests = [];
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/channels')) return new Promise((resolve) => pendingChannel.push(resolve));
    const body = JSON.parse(options.body);
    requests.push({ url, body });
    if (body.action !== 'ping') assert.equal(body.token, 'test-session', 'semua panggilan deposit membawa token login');
    if (url.endsWith('/paypal.php')) {
      paypalCalls.push(body);
      // action=ping tidak butuh token: mengembalikan kurs SERVER terbaru (2026).
      if (body.action === 'ping') {
        return new Response(JSON.stringify({ ok: true, active: true, mode: 'sandbox', currency: 'USD', idr_rate: 18375, min_amount: 50000, max_amount: 10000000 }));
      }
      if (body.action === 'create') {
        assert.equal(body.method, undefined, 'endpoint PayPal tidak mengirim method Tripay');
        invoice = { merchant_ref: 'BY-1-pp', reference: 'PP-ORDER-1', nominal: body.amount, bonus: Math.floor(body.amount * 3 / 100), credit: body.amount + Math.floor(body.amount * 3 / 100), method: 'PAYPAL', status: 'UNPAID', created_time: now, cancel_after: now + 600, cancelled_at: null, paid_at: null, transaction: null,
          paypal: { order_id: 'PP-ORDER-1', pp_status: 'CREATED', intent: 'CAPTURE', currency_code: 'USD', value: '6.25', rate: 18375, approve_url: 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1', capture_id: null, capture_status: null, payer_email: null, debug_id: null, updated_time: now } };
      }
      return new Response(JSON.stringify({ ok: true, invoice, server_time: now }));
    }
    assert.ok(url.endsWith('/deposit.php'));
    if (body.action === 'active') return new Response(JSON.stringify({ ok: true, invoice: activeInvoice, server_time: now }));
    if (body.action === 'create') {
      createCalls.push(body);
      invoice = { merchant_ref: 'BY-1-nav', reference: 'T123', nominal: body.amount, bonus: Math.floor(body.amount * 3 / 100), credit: body.amount + Math.floor(body.amount * 3 / 100), method: body.method, status: 'UNPAID', created_time: now, cancel_after: now + 600, cancelled_at: null, paid_at: null,
        transaction: { reference: 'T123', merchant_ref: 'BY-1-nav', payment_method: body.method, payment_name: body.method, amount: body.amount, fee_customer: 0, fee_merchant: 0, total_fee: 0, amount_received: body.amount, total_due: body.amount, deposit_amount: body.amount, saldo_masuk: body.credit, status: 'UNPAID', expired_time: now + 86400, qr_url: 'https://example.test/qris.png', qr_string: null, pay_code: null, pay_url: 'https://tripay.co.id/checkout/T123', checkout_url: 'https://tripay.co.id/checkout/T123', instructions: [], created_time: now } };
    }
    if (body.action === 'status' && invoice) { invoice.status = 'UNPAID'; }
    return new Response(JSON.stringify({ ok: true, invoice, server_time: now }));
  };

  let location = '';
  function Probe() { const loc = useLocation(); location = loc.pathname + loc.search; return null; }
  const mount = async (entry) => {
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(h(MemoryRouter, { initialEntries: [entry] }, h(Probe), h(Routes, null,
      h(Route, { path: '/deposit', element: h(Channels) }), h(Route, { path: '/deposit/:method', element: h(Method) })))));
  };
  const unmount = async () => { await act(async () => root.unmount()); root = null; };
  const settleChannels = async (fail = false) => {
    // Semua permintaan channel yang menunggu diselesaikan: halaman slug yang
    // di-unmount bisa meninggalkan resolver yatim di antrean.
    assert.ok(pendingChannel.length > 0, 'channel request started');
    const batch = pendingChannel.splice(0, pendingChannel.length);
    await act(async () => batch.forEach((resolve) => resolve(new Response(JSON.stringify(fail ? { success: false } : { success: true, data: channelList })))));
  };
  const settle = async (ms = 25) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
  const text = () => document.body.textContent;
  const buttons = () => [...document.querySelectorAll('button')];
  const klik = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise((r) => setTimeout(r, 10)); }); };
  const tab = (id) => document.querySelector(`[data-kategori-deposit="${id}"]`);
  const tiles = () => [...document.querySelectorAll('[data-kanal-deposit]')];
  const setInput = async (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(el, value); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 5)); });
  };

  /* ---------- 1. /deposit: menu kategori, ikon + nama, kartu konfirmasi ---------- */
  await mount('/deposit');
  await settleChannels();
  await settle();
  assert.ok(!text().includes('Tersedia ·'), 'label "Tersedia · N channel" dihapus');
  assert.ok(!text().includes('Bayar Manual'), 'card QRIS Bayar Manual dihapus dari halaman deposit');
  assert.equal(document.querySelector('img[alt="Bayar Manual QRIS"]'), null, 'ikon QRIS Bayar Manual tidak dirender');
  assert.ok(!buttons().some((b) => b.textContent.includes('WhatsApp Admin')), 'tidak ada lagi tombol ke /deposit/manual');
  assert.ok(document.querySelector('[data-modal-deposit="true"]'), 'modal card metode pembayaran tetap ada');
  assert.deepEqual([...document.querySelectorAll('[data-kategori-deposit]')].map((b) => b.getAttribute('data-kategori-deposit')),
    ['bank', 'qr', 'ewallet', 'kartu', 'crypto', 'lainnya'], 'lima menu kategori + Lainnya');
  for (const label of ['Bank Indonesia', 'QR', 'E-Wallet', 'Kartu', 'Crypto']) assert.ok(text().includes(label), `menu ${label}`);
  assert.equal(tab('bank').getAttribute('aria-selected'), 'true', 'menu pertama aktif secara default');
  assert.deepEqual(tiles().map((t) => t.getAttribute('data-kanal-deposit')), ['BCAVA', 'BNIVA'], 'daftar channel mengikuti menu yang dipilih');
  assert.equal(tiles()[0].textContent.trim(), 'BCA Virtual Account', 'kartu channel hanya ikon + nama');
  assert.ok(!tiles()[0].textContent.includes('Biaya') && !tiles()[0].textContent.includes('Min'), 'tanpa biaya/minimum pada grid channel');
  assert.ok(tiles()[0].querySelector('img[alt="BCA Virtual Account"]'), 'ikon channel gateway tetap dipakai');

  await klik(tab('qr'));
  assert.deepEqual(tiles().map((t) => t.getAttribute('data-kanal-deposit')), ['QRIS']);
  await klik(tiles()[0]);
  const kartu = document.querySelector('[data-kartu-konfirmasi="QRIS"]');
  assert.ok(kartu, 'klik channel memunculkan kartu konfirmasi');
  assert.match(kartu.textContent, /scan QRIS/, 'kartu berisi deskripsi channel');
  assert.ok(kartu.querySelector('#deposit-amount'), 'kartu berisi input nominal');
  assert.match(kartu.textContent, /Min\. Rp 1\.000/, 'batas nominal ditampilkan di kartu, bukan di grid');
  const konfirmasi = buttons().find((b) => b.textContent.trim() === 'Konfirmasi deposit');
  assert.ok(konfirmasi, 'tombol Konfirmasi deposit');
  assert.equal(konfirmasi.disabled, true, 'konfirmasi terkunci sebelum nominal valid');

  await klik(buttons().find((b) => b.textContent.trim() === 'Rp 5.000'));
  assert.equal(buttons().find((b) => b.textContent.trim() === 'Konfirmasi deposit').disabled, false);
  assert.match(text(), /Saldo masuk/, 'ringkasan bonus 3% tampil sebelum konfirmasi');
  await klik(buttons().find((b) => b.textContent.trim() === 'Konfirmasi deposit'));
  await settle();
  assert.equal(createCalls.length, 1, 'satu create nominal-saja ke deposit.php');
  assert.equal(createCalls[0].method, 'QRIS');
  assert.equal(createCalls[0].amount, 5000);
  assert.equal(location, '/deposit/QRIS?invoice=BY-1-nav', 'konfirmasi mengarah ke halaman slug channel');
  assert.ok(document.querySelector('img[alt="QR pembayaran"]'), 'slug QR/QRIS menampilkan QRIS dari gateway');
  assert.equal(document.querySelector('#deposit-amount'), null, 'slug tidak lagi memuat form nominal');
  assert.ok(!text().includes('Konfirmasi deposit'), 'pembuatan invoice hanya di /deposit');
  const tunggu = document.querySelector('[data-tunggu-deposit="true"]');
  assert.ok(tunggu && tunggu.textContent.includes('Waktu tunggu'), 'slug QR menampilkan waktu tunggu');
  assert.ok(document.querySelector('[data-cek-status="true"]'), 'slug menampilkan tombol cek status');
  assert.ok(text().includes('Bayar sebelum') || text().includes('Waktu tunggu'), 'detail waktu pembayaran terlihat');
  await unmount();

  /* ---------- 2. PayPal di menu E-Wallet: ikon merek + endpoint sendiri ---------- */
  invoice = null; createCalls = []; paypalCalls = []; requests = [];
  await mount('/deposit');
  await settleChannels();
  await settle();
  await klik(tab('ewallet'));
  const kodeEwallet = tiles().map((t) => t.getAttribute('data-kanal-deposit'));
  assert.ok(kodeEwallet.includes('PAYPAL') && kodeEwallet.includes('DANA'), `E-Wallet memuat PayPal: ${kodeEwallet}`);
  const tilePaypal = document.querySelector('[data-kanal-deposit="PAYPAL"]');
  assert.ok(tilePaypal.querySelector('[data-ikon-paypal="true"] svg path'), 'PayPal memakai ikon merek (bukan fallback kode)');
  assert.equal(tilePaypal.textContent.trim(), 'PayPal', 'kartu channel PayPal hanya ikon + nama');
  await klik(tilePaypal);
  const kartuPaypal = document.querySelector('[data-kartu-konfirmasi="PAYPAL"]');
  assert.ok(kartuPaypal, 'kartu konfirmasi PayPal');
  assert.match(kartuPaypal.textContent, /PayPal/, 'deskripsi menyebut PayPal');
  // KHUSUS PAYPAL: kolom nominal berformat DOLAR (USD) + kurs server 2026.
  const inputPaypal = kartuPaypal.querySelector('#deposit-amount');
  assert.equal(inputPaypal.getAttribute('data-mata-uang'), 'USD', 'input nominal PayPal berformat dolar');
  assert.equal(inputPaypal.getAttribute('inputMode'), 'decimal', 'keyboard desimal untuk input USD');
  assert.equal(inputPaypal.getAttribute('placeholder'), '2.72', 'placeholder = minimum channel dalam USD');
  assert.match(kartuPaypal.textContent, /Nominal deposit \(USD\)/, 'label menyebut USD');
  assert.match(kartuPaypal.textContent, /Min\. \$2\.72/, 'batas minimum PayPal ditampilkan dalam USD');
  assert.match(kartuPaypal.textContent, /Maks\. \$544\.22/, 'batas maksimum PayPal ditampilkan dalam USD');
  assert.ok(kartuPaypal.querySelector('[data-kurs-paypal="18375"]'), 'kurs server 2026 (18.375) dikirim paypal.php?action=ping');
  assert.match(kartuPaypal.textContent, /Kurs server 1 USD = Rp 18\.375/, 'kurs terbaru 2026 ditampilkan');
  assert.ok(paypalCalls.some((b) => b.action === 'ping'), 'halaman membaca kurs dari paypal.php?action=ping');
  const chipsUsd = [...kartuPaypal.querySelectorAll('[data-nominal-cepat-usd]')].map((b) => b.textContent.trim());
  assert.deepEqual(chipsUsd, ['$5.00', '$10.00', '$20.00', '$50.00', '$100.00'], 'nominal cepat PayPal dalam USD (bukan Rupiah)');
  assert.ok(!kartuPaypal.textContent.includes('Rp 5.000'), 'tidak ada nominal cepat Rupiah di kartu PayPal');
  // Input USD: huruf ditolak, hanya satu titik, maksimal 2 desimal.
  await setInput(inputPaypal, '10abc');
  assert.equal(inputPaypal.value, '10', 'huruf pada input USD dibuang');
  await setInput(inputPaypal, '10.5.7');
  assert.equal(inputPaypal.value, '10.57', 'hanya satu titik desimal diterima');
  await setInput(inputPaypal, '10.999');
  assert.equal(inputPaypal.value, '10.99', 'desimal dibatasi 2 digit');
  await setInput(inputPaypal, '10');
  assert.match(kartuPaypal.textContent, /Setara Rupiah/, 'rincian menampilkan konversi Rupiah');
  assert.ok(kartuPaypal.textContent.includes('Rp 183.750'), 'USD 10 = Rp 183.750 pada kurs 18.375');
  await klik(buttons().find((b) => b.textContent.trim() === 'Konfirmasi deposit'));
  await settle();
  assert.equal(paypalCalls.filter((b) => b.action === 'create').length, 1, 'satu panggilan create ke paypal.php');
  const buatPaypal = paypalCalls.find((b) => b.action === 'create');
  assert.equal(buatPaypal.amount, 183750, 'yang dikirim ke server tetap Rupiah bulat hasil konversi kurs');
  assert.equal(buatPaypal.method, undefined, 'endpoint PayPal tidak mengirim method Tripay');
  assert.ok(paypalCalls.some((b) => b.action === 'detail'), 'slug PayPal membaca invoice dari paypal.php, bukan deposit.php');
  assert.equal(createCalls.length, 0, 'PayPal tidak memakai endpoint Tripay');
  assert.equal(location, '/deposit/PAYPAL?order=BY-1-pp', 'konfirmasi PayPal mengarah ke slug /deposit/PAYPAL');
  assert.ok(document.querySelector('[data-invoice-paypal="true"]'), 'slug menampilkan respon gateway PayPal');
  const bayar = document.querySelector('[data-bayar-paypal="true"]');
  assert.equal(bayar.getAttribute('href'), 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1', 'link pembayaran dari order');
  assert.match(bayar.textContent, /USD 6\.25/, 'tagihan dalam mata uang PayPal');
  assert.ok(document.querySelector('[data-status-paypal="CREATED"]'), 'status uppercase PayPal ditampilkan');
  assert.ok(text().includes('Rp 183.750') && text().includes('Rp 5.512'), 'rincian deposit Rupiah + bonus 3%');
  assert.ok(document.querySelector('[data-cek-status="true"]'), 'tombol cek status pada invoice PayPal');
  assert.equal(document.querySelector('#deposit-amount'), null, 'slug PayPal tanpa input nominal');
  await unmount();

  /* ---------- 3. Deposit aktif memblokir create baru ---------- */
  invoice = null; createCalls = []; paypalCalls = [];
  activeInvoice = { merchant_ref: 'BY-1-aktif', reference: 'T999', nominal: 20000, bonus: 600, credit: 20600, method: 'QRIS', status: 'UNPAID', created_time: now, cancel_after: now + 600, cancelled_at: null, paid_at: null, transaction: null, paypal: null };
  await mount('/deposit');
  await settleChannels();
  await settle();
  assert.ok(document.querySelector('[data-deposit-aktif="true"]'), 'deposit aktif ditampilkan');
  assert.match(text(), /Masih ada deposit menunggu pembayaran/);
  await klik(tab('qr'));
  await klik(tiles()[0]);
  assert.equal(document.querySelector('[data-kartu-konfirmasi="QRIS"]') !== null, true);
  const tombolAktif = buttons().find((b) => b.textContent.includes('Selesaikan deposit aktif dulu'));
  assert.ok(tombolAktif && tombolAktif.disabled, 'konfirmasi dikunci selama ada deposit aktif');
  assert.equal(createCalls.length, 0, 'tidak ada create saat deposit aktif');
  await klik(buttons().find((b) => b.textContent.includes('Lanjutkan pembayaran')));
  await settle();
  assert.equal(location, '/deposit/QRIS?invoice=BY-1-aktif', 'lanjutkan pembayaran membuka invoice aktif');
  await unmount();

  /* ---------- 4. Metode tidak dikenal tetap diarahkan ke /deposit ---------- */
  activeInvoice = null; invoice = null;
  await mount('/deposit/INVALID');
  assert.equal(location, '/deposit/INVALID', 'tidak memantul selama daftar channel dimuat');
  assert.match(text(), /Memuat metode pembayaran/);
  await settleChannels();
  await settle();
  assert.equal(location, '/deposit', 'metode tak dikenal diarahkan ke /deposit setelah pencarian selesai');
  assert.equal(createCalls.length, 0, 'navigasi tidak pernah membuat transaksi');
  await unmount();

  /* ---------- 5. Daftar channel gagal -> fallback tetap punya lima menu ---------- */
  await mount('/deposit');
  await settleChannels(true);
  await settle();
  assert.match(text(), /Daftar bawaan/);
  assert.deepEqual([...document.querySelectorAll('[data-kategori-deposit]')].map((b) => b.getAttribute('data-kategori-deposit')),
    ['bank', 'qr', 'ewallet', 'kartu', 'crypto', 'lainnya'], 'fallback tetap mengelompokkan channel ke menu kategori');
  await klik(tab('qr'));
  assert.deepEqual(tiles().map((t) => t.getAttribute('data-kanal-deposit')), ['QRIS'], 'QRIS fallback masuk menu QR');
  await unmount();

  console.log('PASS: kategori deposit (unit), menu 5 kategori + Lainnya, channel ikon+nama, kartu deskripsi+nominal+konfirmasi, navigasi slug, PayPal ikon merek + paypal.php, deposit aktif memblokir create, metode tak dikenal, fallback.');
} finally {
  if (root) { const { act } = require(path.join(dir, 'bundle.cjs')); await act(async () => root.unmount()); }
  dom.window.close();
  rmSync(dir, { recursive: true, force: true });
}
