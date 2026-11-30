// Test-only dependency: npm install --prefix /tmp/server3-tests jsdom
// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-deposit-ui.mjs
// Halaman slug /deposit/:method hanya menampilkan respon payment gateway
// (Tripay: QRIS/kode bayar/link; PayPal: order + link approve). Pembuatan
// transaksi diuji di scripts/test-deposit-navigation.mjs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window;globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;localStorage.setItem('token', 'test-session');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null };port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
let refreshed = 0;
globalThis.__depositAuth = { user: { id: 1, name: 'Test' }, refresh: async () => { refreshed++; } };
const dir = mkdtempSync(path.join(tmpdir(), 'deposit-ui-'));
try {
  const { outputFiles } = await build({
    stdin: { contents: `export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {MemoryRouter,Routes,Route} from 'react-router-dom';export {default as Page} from './src/pages/DepositMethodPage';export {default as History} from './src/pages/DepositHistoryPage';`, resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [{ name: 'deposit-test-hooks', setup(build) {
      build.onResolve({ filter: /context\/AuthContext$/ }, () => ({ path: 'auth', namespace: 'test-hooks' }));
      build.onResolve({ filter: /hooks\/useTripayChannels$/ }, () => ({ path: 'channels', namespace: 'test-hooks' }));
      build.onLoad({ filter: /.*/, namespace: 'test-hooks' }, args => ({ contents: args.path === 'auth' ? 'export const useAuth=()=>globalThis.__depositAuth;' : 'export const useTripayChannels=()=>({channels:[{code:"QRIS",name:"QRIS",group:"QRIS",minimum_amount:1000,maximum_amount:10000000},{code:"PAYPAL",name:"PayPal",group:"E-Wallet",minimum_amount:50000,maximum_amount:10000000}]});', loader: 'js' }));
    } }],
  });
  const file = path.join(dir, 'bundle.cjs');writeFileSync(file, outputFiles[0].text);
  const { createElement: h, act, createRoot, MemoryRouter, Routes, Route, Page, History } = require(file);
  let root;
  const now = Math.floor(Date.now() / 1000);
  const make = (age = 0) => ({ merchant_ref: 'BY-1-test', reference: 'T12345', nominal: 10000, bonus: 300, credit: 10300, method: 'QRIS', status: 'UNPAID', created_time: now-age, cancel_after: now-age+600, cancelled_at: null, paid_at: null, paypal: null,
    transaction: { reference: 'T12345', merchant_ref: 'BY-1-test', payment_method: 'QRIS', payment_name: 'QRIS', amount: 10100, fee_customer: 100, fee_merchant: 0, total_fee: 100, amount_received: 10000, total_due: 10100, deposit_amount: 10000, saldo_masuk: 10300, status: 'UNPAID', expired_time: now+86400, qr_url: 'https://example.test/invoice.png', instructions: [], created_time: now-age } });
  const makePaypal = (status = 'UNPAID', ppStatus = 'CREATED', age = 0) => ({ merchant_ref: 'BY-1-pp', reference: 'PP-ORDER-1', nominal: 100000, bonus: 3000, credit: 103000, method: 'PAYPAL', status, created_time: now-age, cancel_after: now-age+600, cancelled_at: null, paid_at: null,
    transaction: { reference: 'PP-ORDER-1', merchant_ref: 'BY-1-pp', payment_method: 'PAYPAL', payment_name: 'PayPal', amount: 100000, fee_customer: 0, fee_merchant: 0, total_fee: 0, amount_received: 100000, total_due: 100000, deposit_amount: 100000, saldo_masuk: 103000, status, expired_time: now-age+1800, qr_url: null, qr_string: null, pay_code: null, pay_url: 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1', checkout_url: 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1', instructions: [], created_time: now-age },
    paypal: { order_id: 'PP-ORDER-1', pp_status: ppStatus, intent: 'CAPTURE', currency_code: 'USD', value: '6.25', rate: 16000, approve_url: status === 'PAID' ? null : 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1', capture_id: status === 'PAID' ? 'CAP-1' : null, capture_status: status === 'PAID' ? 'COMPLETED' : null, payer_email: null, debug_id: null, updated_time: now-age } });
  let stored = make();let live = 'UNPAID';let livePp = 'CREATED';let requests = [];let paypalRequests = [];let createCalls = [];
  const installFetch = () => { globalThis.fetch = async (url, options) => {
    const paypal = url.endsWith('/paypal.php');
    assert.ok(paypal || url.endsWith('/deposit.php'), `endpoint tak dikenal: ${url}`);
    const body = JSON.parse(options.body);requests.push(body);assert.equal(body.token, 'test-session');
    if (paypal) { paypalRequests.push(body);assert.equal(body.action === 'create', false, 'slug tidak pernah membuat order PayPal'); }
    if (body.action === 'create') { createCalls.push(body);assert.equal(body.user_id, undefined);assert.equal(body.bonus, undefined);assert.equal(body.merchant_ref, undefined); }
    if (body.action === 'status' && stored) {
      stored.status = live;
      if (stored.transaction) stored.transaction.status = live;
      if (stored.paypal) { stored.paypal.pp_status = livePp;stored.paypal.capture_id = live === 'PAID' ? 'CAP-1' : null;stored.paypal.approve_url = live === 'PAID' ? null : stored.paypal.approve_url; }
    }
    if (body.action === 'cancel' && stored) { stored.status = 'CANCELLED';if (stored.transaction) stored.transaction.status = 'CANCELLED';if (stored.paypal) stored.paypal.pp_status = 'VOIDED'; }
    return new Response(JSON.stringify({ ok: true, invoice: stored, server_time: now }));
  }; };
  installFetch();
  const mount = async (url = '/deposit/QRIS') => {
    root = createRoot(document.getElementById('root'));
    await act(async () => { root.render(h(MemoryRouter, { initialEntries: [url] }, h(Routes, null,
      h(Route, { path: '/deposit', element: h('div', null, 'HALAMAN_DEPOSIT') }),
      h(Route, { path: '/deposit/:method', element: h(Page) }))));await new Promise(r => setTimeout(r, 20)); });
  };
  const unmount = async () => { await act(async () => root.unmount()); };
  const buttons = () => [...document.querySelectorAll('button')];
  const text = () => document.body.textContent;
  const click = async (el) => { await act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));await new Promise(r => setTimeout(r, 20)); }); };

  /* 1. Invoice aktif dipulihkan: QRIS + detail deposit + waktu tunggu + cek status. */
  await mount();
  assert.ok(document.querySelector('img[alt="QR pembayaran"]'), 'restores QR from authenticated active invoice');
  const tunggu = document.querySelector('[data-tunggu-deposit="true"]');
  assert.ok(tunggu && tunggu.textContent.includes('Waktu tunggu'), 'QR/QRIS menampilkan waktu tunggu');
  assert.match(tunggu.textContent, /\d{2}:\d{2}/, 'waktu tunggu berupa hitungan mundur');
  assert.ok(document.querySelector('[data-cek-status="true"]'), 'tombol cek status tersedia di halaman slug');
  assert.ok(text().includes('10.300') && text().includes('10.100'), 'credit includes bonus but bill does not');
  assert.equal(buttons().find(b => b.textContent.startsWith('Batalkan deposit')).disabled, true, 'ten-minute cooldown survives refresh');
  assert.ok(!text().includes('Konfirmasi deposit'), 'cannot create another while pending');

  /* 2. Cek status → PAID: QR disembunyikan, saldo diperbarui. */
  live = 'PAID';
  await click(buttons().find(b => b.textContent === 'Cek status'));
  assert.equal(refreshed, 1);assert.ok(text().includes('Sukses'));assert.equal(document.querySelector('img[alt="QR pembayaran"]'), null, 'hide paid QR');
  assert.equal(createCalls.length, 0, 'halaman slug tidak pernah membuat transaksi');
  await unmount();

  /* 3. Pembatalan setelah 10 menit + detail batal bertahan setelah remount. */
  stored = make(601);live = 'UNPAID';requests = [];window.confirm = () => true;
  await mount('/deposit/QRIS?invoice=BY-1-test');
  const cancel = buttons().find(b => b.textContent === 'Batalkan deposit');assert.equal(cancel.disabled, false);
  await click(cancel);
  assert.ok(requests.some(r => r.action === 'cancel'));assert.ok(text().includes('Deposit dibatalkan di aplikasi'));
  assert.equal(document.querySelector('img[alt="QR pembayaran"]'), null, 'cancelled QR must not remain payable');
  await unmount();await mount('/deposit/QRIS?invoice=BY-1-test');
  assert.ok(text().includes('Deposit dibatalkan di aplikasi'), 'cancelled detail persists after remount');await unmount();

  /* 4. Lewat batas bayar → server menandai kedaluwarsa. */
  stored=make();stored.transaction.expired_time=now-1;live='EXPIRED';requests=[];
  await mount('/deposit/QRIS?invoice=BY-1-test');
  assert.ok(requests.some(r=>r.action==='status'),'deadline immediately asks server to persist expiry');
  assert.ok(document.body.textContent.includes('Kedaluwarsa'));assert.equal(document.querySelector('img[alt="QR pembayaran"]'),null);await unmount();

  /* 5. Riwayat deposit tetap membaca endpoint list. */
  globalThis.fetch=async(url,options)=>{assert.equal(JSON.parse(options.body).action,'list');return new Response(JSON.stringify({ok:true,rows:[stored],has_more:false}));};
  root=createRoot(document.getElementById('root'));await act(async()=>root.render(h(MemoryRouter,null,h(History))));
  assert.ok(document.querySelector('table').textContent.includes('Kedaluwarsa'));assert.ok(document.querySelector('.max-w-3xl.px-4'),'history uses padded order-history sized container');await unmount();installFetch();

  /* 6. Tanpa invoice: tidak ada form nominal, diarahkan kembali ke /deposit. */
  stored = null;requests = [];createCalls = [];
  await mount();
  assert.equal(document.querySelector('#deposit-amount'), null, 'input nominal dipindah ke halaman /deposit');
  assert.ok(!text().includes('Konfirmasi deposit'), 'halaman slug tidak membuat invoice');
  assert.match(text(), /Belum ada tagihan untuk metode ini/, 'slug hanya menampilkan respon gateway');
  await click(buttons().find(b => b.textContent.includes('Pilih nominal di halaman Deposit')));
  assert.ok(text().includes('HALAMAN_DEPOSIT'), 'tanpa invoice user dikembalikan ke /deposit');
  assert.equal(createCalls.length, 0);
  await unmount();

  /* 7. PayPal: respon Orders v2 (link approve, status uppercase, cek status). */
  stored = makePaypal();live = 'UNPAID';livePp = 'CREATED';requests = [];paypalRequests = [];refreshed = 0;
  await mount('/deposit/PAYPAL?order=BY-1-pp');
  assert.ok(document.querySelector('[data-invoice-paypal="true"]'), 'slug PayPal menampilkan respon gateway');
  assert.equal(document.querySelector('img[alt="QR pembayaran"]'), null, 'PayPal tidak merender QR Tripay');
  const bayar = document.querySelector('[data-bayar-paypal="true"]');
  assert.equal(bayar.getAttribute('href'), 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1', 'link pembayaran dari order PayPal');
  assert.equal(bayar.getAttribute('target'), '_blank');
  assert.match(bayar.textContent, /USD 6\.25/, 'tagihan dalam mata uang PayPal');
  assert.ok(document.querySelector('[data-status-paypal="CREATED"]'), 'status PayPal uppercase ditampilkan');
  assert.ok(document.querySelector('[data-ikon-paypal="true"] svg path'), 'ikon merek PayPal pada invoice');
  assert.ok(text().includes('Rp 100.000') && text().includes('Rp 3.000') && text().includes('Rp 103.000'), 'rincian nominal + bonus + saldo');
  assert.ok(document.querySelector('[data-tunggu-deposit="true"]').textContent.includes('Waktu tunggu'), 'waktu tunggu PayPal');
  assert.equal(document.querySelector('#deposit-amount'), null, 'slug PayPal tanpa input nominal');
  assert.equal(requests.filter(r => r.action === 'create').length, 0);
  live = 'PAID';livePp = 'COMPLETED';
  await click(document.querySelector('[data-invoice-paypal="true"] [data-cek-status="true"]'));
  assert.ok(paypalRequests.some(r => r.action === 'status' && r.merchant_ref === 'BY-1-pp'), 'cek status PayPal lewat paypal.php');
  assert.equal(refreshed, 1, 'saldo diperbarui setelah COMPLETED');
  assert.ok(text().includes('COMPLETED'), 'status capture ditampilkan');
  assert.equal(document.querySelector('[data-bayar-paypal="true"]'), null, 'link bayar hilang setelah lunas');
  assert.ok(text().includes('Pembayaran selesai'));
  await unmount();

  /* 8. Invoice PayPal yang dibatalkan tidak menampilkan link bayar. */
  stored = makePaypal('CANCELLED', 'VOIDED', 601);live = 'CANCELLED';requests = [];paypalRequests = [];
  await mount('/deposit/PAYPAL?invoice=BY-1-pp');
  assert.equal(document.querySelector('[data-bayar-paypal="true"]'), null, 'order batal tidak bisa dibayar lagi');
  assert.match(text(), /Invoice tidak aktif/, 'peringatan order tidak aktif');
  assert.equal(paypalRequests.filter(r => r.action === 'create').length, 0);
  await unmount();

  /* 9. Kembali dari PayPal: return_url menyinkronkan capture, cancel_url memberi catatan. */
  stored = makePaypal();live = 'UNPAID';livePp = 'APPROVED';requests = [];paypalRequests = [];
  await mount('/deposit/PAYPAL?order=BY-1-pp&pp=done');
  await act(async () => { await new Promise(r => setTimeout(r, 30)); });
  assert.ok(paypalRequests.some(r => r.action === 'status'), 'return_url PayPal memicu sinkronisasi capture otomatis');
  assert.equal(paypalRequests.filter(r => r.action === 'create').length, 0, 'sinkronisasi tidak membuat order baru');
  await unmount();
  stored = makePaypal();live = 'UNPAID';requests = [];paypalRequests = [];
  await mount('/deposit/PAYPAL?order=BY-1-pp&pp=cancel');
  assert.ok(document.querySelector('[data-batal-paypal="true"]'), 'cancel_url menampilkan catatan pembatalan');
  assert.ok(document.querySelector('[data-bayar-paypal="true"]'), 'link bayar tetap tersedia setelah batal di PayPal');
  await unmount();

  /* 10. Regresi "Link pembayaran belum dikirim gateway": server lama mengirim
     invoice tanpa kunci `paypal` (di_view lama) tetapi invoice_json tetap
     tergabung ke transaction. Link bayar harus tetap tampil. */
  const lengkap = makePaypal();
  stored = { ...lengkap, paypal: undefined, transaction: { ...lengkap.transaction, paypal: lengkap.paypal } };
  live = 'UNPAID';livePp = 'CREATED';requests = [];paypalRequests = [];
  await mount('/deposit/PAYPAL?order=BY-1-pp');
  await act(async () => { await new Promise(r => setTimeout(r, 30)); });
  assert.ok(paypalRequests.some(r => r.action === 'detail'), 'slug PayPal membaca detail dari paypal.php');
  const bayarLama = document.querySelector('[data-bayar-paypal="true"]');
  assert.ok(bayarLama, 'link bayar tetap tampil walau kunci paypal tidak dikirim server');
  assert.equal(bayarLama.getAttribute('href'), 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1');
  assert.equal(document.querySelector('[data-link-paypal-kosong="true"]'), null, 'pesan error link kosong tidak muncul');
  assert.match(bayarLama.textContent, /USD 6\.25/, 'rincian mata uang tetap terbaca dari transaction.paypal');
  await unmount();

  /* 11. Hanya pay_url yang tersedia: snapshot minimal tetap memberi tombol bayar. */
  const polos = makePaypal();
  stored = { ...polos, paypal: null, transaction: { ...polos.transaction, paypal: undefined } };
  live = 'UNPAID';requests = [];paypalRequests = [];
  await mount('/deposit/PAYPAL?order=BY-1-pp');
  await act(async () => { await new Promise(r => setTimeout(r, 30)); });
  const bayarPolos = document.querySelector('[data-bayar-paypal="true"]');
  assert.ok(bayarPolos, 'link dibangun dari transaction.pay_url');
  assert.equal(bayarPolos.getAttribute('href'), 'https://www.sandbox.paypal.com/checkoutnow?token=PP-ORDER-1');
  assert.ok(text().includes('Waktu tunggu'), 'waktu tunggu tetap tampil');
  assert.ok(document.querySelector('[data-cek-status="true"]'), 'cek status tetap tersedia');
  await unmount();

  /* 12. Invoice PayPal tanpa snapshot sama sekali: pesan actionable, bukan jalan buntu. */
  stored = { merchant_ref: 'BY-1-pp', reference: null, nominal: 100000, bonus: 3000, credit: 103000, method: 'PAYPAL', status: 'CREATING', created_time: now, cancel_after: now + 600, cancelled_at: null, paid_at: null, transaction: null, paypal: null };
  live = 'UNPAID';requests = [];paypalRequests = [];
  await mount('/deposit/PAYPAL?order=BY-1-pp');
  const kosong = document.querySelector('[data-link-paypal-kosong="true"]');
  assert.ok(kosong, 'tanpa order id muncul penjelasan');
  assert.match(kosong.textContent, /belum tercatat di server/, 'pesan menjelaskan order belum tercatat');
  assert.match(kosong.textContent, /batalkan deposit setelah 10 menit/, 'pesan memberi jalan keluar');
  await unmount();

  console.log('PASS: slug QR/QRIS (QR + detail + waktu tunggu + cek status), status PAID menyembunyikan QR, cooldown & pembatalan, kedaluwarsa otomatis, riwayat, slug tanpa form nominal, PayPal Orders v2 (link approve, status uppercase, capture COMPLETED, order batal), return_url/cancel_url PayPal, regresi link bayar dari transaction.paypal/pay_url, pesan actionable tanpa snapshot.');
} finally { dom.window.close();rmSync(dir, { recursive: true, force: true }); }
