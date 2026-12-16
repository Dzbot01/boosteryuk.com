// NODE_PATH=/tmp/ba-tests/node_modules node scripts/test-brand-ambassador.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const Engine = require('php-parser');
const parser = new Engine({ parser: { extractDoc: true, php7: true }, ast: { withPositions: true } });
const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. Kontrak PHP & SQL ---------- */
const phpFiles = [
  'php-api/brand_ambassador_lib.php',
  'php-api/brand_ambassador.php',
  'php-api/admin_data.php',
  'php-api/admin_notifications_lib.php',
  'php-api/order_status_lib.php',
  'php-api/tokovoucher.php',
  'php-api/agent_lifecycle.php',
  'php-api/nexspace.php',
  'php-api/otp.php',
  'php-api/plan_upgrade.php',
  'php-api/event_game.php',
];
for (const f of phpFiles) {
  parser.parseCode(read(f), f);
}

const sql = read('php-api/brand_ambassador.sql');
assert.match(sql, /CREATE TABLE IF NOT EXISTS brand_ambassadors/);
assert.match(sql, /CREATE TABLE IF NOT EXISTS brand_ambassador_commissions/);
assert.match(sql, /CREATE TABLE IF NOT EXISTS brand_ambassador_withdrawals/);
assert.match(sql, /UNIQUE KEY uniq_amb_riwayat \(ambassador_user_id, riwayat_id\)/);

const lib = read('php-api/brand_ambassador_lib.php');
assert.match(lib, /define\('BA_COMMISSION_RATE', 0\.01\)/, 'komisi 1%');
assert.match(lib, /define\('BA_WD_MIN', 5000\)/, 'minimal withdraw 5k');
assert.match(lib, /child_panel_orders/, 'mengecualikan transaksi child_panel_orders');
assert.match(lib, /child_panel_id/, 'mengecualikan transaksi detail.child_panel_id');
assert.match(lib, /LOWER\(r\.status\) = 'selesai'/, 'hanya transaksi sukses (selesai)');
assert.match(lib, /SELECT id, role FROM users WHERE id = \? FOR UPDATE/, 'withdraw atomik dengan row lock');

const api = read('php-api/brand_ambassador.php');
assert.match(api, /HTTP_X_CHILD_PANEL/, 'menolak request child panel');
assert.match(api, /in_array\(\$status, \['proses', 'sukses'\], true\)/, 'status withdraw hanya proses/sukses');
assert.match(api, /'created_at'\s*=> \$r\['created_at'\]/);
assert.match(api, /'service_name'\s*=> \(string\)\$r\['service_name'\]/);
assert.match(api, /'price'\s*=> \(float\)\$r\['price'\]/);
assert.match(api, /'commission'\s*=> \(float\)\$r\['commission'\]/);

const adminData = read('php-api/admin_data.php');
assert.match(adminData, /in_array\(\$reqRole, \['user', 'admin', 'brand_ambassador'\], true\)/);
assert.match(adminData, /ba_ensure_ambassador\(\$conn, \$id\)/);
assert.match(adminData, /ba_credit_order_commission\(\$conn, \$ordRow\['order_id'\], \(int\)\$ordRow\['user_id'\]\)/);
assert.match(read('php-api/admin_notifications_lib.php'), /'\/admin\/brand-ambassador'/);

for (const hookFile of [
  'php-api/order_status_lib.php',
  'php-api/tokovoucher.php',
  'php-api/agent_lifecycle.php',
  'php-api/nexspace.php',
  'php-api/otp.php',
  'php-api/plan_upgrade.php',
  'php-api/event_game.php',
]) {
  assert.match(read(hookFile), /ba_credit_order_commission/, `${hookFile} memanggil hook komisi brand ambassador`);
}

/* ---------- 2. Perilaku UI (jsdom) ---------- */
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Event = dom.window.Event;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.KeyboardEvent = dom.window.KeyboardEvent;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
dom.window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.matchMedia = dom.window.matchMedia;
globalThis.localStorage.setItem('token', 'tok-test');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-ui-'));
let root = null;
try {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        export { default as SideMenu, getAdminMenuItems } from './src/components/SideMenu';
        export { default as BrandAmbassadorPage } from './src/pages/BrandAmbassadorPage';
        export { default as AdminBrandAmbassadorPage } from './src/pages/admin/AdminBrandAmbassadorPage';
        export { default as AdminUsersPage } from './src/pages/admin/AdminUsersPage';
        export { setChild } from './src/lib/apiBase';
        export { createElement as h, act } from 'react';
        export { createRoot } from 'react-dom/client';
        export { MemoryRouter } from 'react-router-dom';
      `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    jsx: 'automatic',
    loader: { '.css': 'empty', '.png': 'dataurl', '.mp3': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"development"', __MUSIC_URL__: '"/m.mp3"' },
    plugins: [{
      name: 'mocks',
      setup(b) {
        const mock = (filter, name) => b.onResolve({ filter }, () => ({ path: name, namespace: 'mock' }));
        mock(/AuthContext$/, 'auth');
        mock(/SiteSettingsContext$/, 'settings');
        mock(/AdminNotificationsContext$/, 'notif');
        mock(/UserAvatar$/, 'avatar');
        mock(/AdminDataDot$/, 'dot');
        mock(/components\/Seo$/, 'seo');
        mock(/services\/panelApi$/, 'panel');
        mock(/lib\/apiBase$/, 'apibase');
        b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({
          contents:
            a.path === 'auth' ? 'export const useAuth=()=>globalThis.__auth;'
            : a.path === 'settings' ? 'export const useSiteSettings=()=>({settings:{logoUrl:"/logo.png",brandName:"Boosteryuk",brandSuffix:".com"},tenant:null});'
            : a.path === 'notif' ? 'export const useAdminNotifications=()=>({unread:()=>false,markRead:()=>{}});'
            : a.path === 'avatar' ? 'export default function UserAvatar(){return null;}'
            : a.path === 'dot' ? 'export default function AdminDataDot(){return null;}'
            : a.path === 'seo' ? 'export default function Seo(){return null;}'
            : a.path === 'apibase' ? "export let IS_CHILD_PANEL=false;export const setChild=v=>{IS_CHILD_PANEL=v;};export const MAIN_API='https://boosteryuk.com/api';"
            : 'export const usePanelOwner=()=>false;',
          resolveDir: process.cwd(),
        }));
      },
    }],
  });
  const file = path.join(dir, 'bundle.cjs');
  fs.writeFileSync(file, outputFiles[0].text);
  const {
    SideMenu,
    getAdminMenuItems,
    BrandAmbassadorPage,
    AdminBrandAmbassadorPage,
    AdminUsersPage,
    setChild,
    h,
    act,
    createRoot,
    MemoryRouter,
  } = require(file);

  const host = document.createElement('div');
  document.body.appendChild(host);
  const click = async (el) => {
    await act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    });
  };
  const setInput = async (el, val) => {
    const proto = el.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    await act(async () => {
      setter.call(el, val);
      el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  };
  const flush = async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 15));
    });
  };

  /* 2a. SideMenu: Brand Ambassador tepat sebelum Profil & Pengaturan hanya untuk role brand_ambassador di root domain */
  setChild(false);
  globalThis.__auth = { user: { id: 1, name: 'Normal', email: 'n@x.id', role: 'user', balance: 0, token: 't' }, isAdmin: false, isBrandAmbassador: false, logout: () => {} };
  await act(async () => {
    root = createRoot(host);
    root.render(h(MemoryRouter, { initialEntries: ['/'] }, h(SideMenu, { isOpen: true, onClose: () => {} })));
  });
  const modal = () => [...host.querySelectorAll('[data-by-side-panel]')].find((el) => el.className.includes('lg:hidden'));
  assert.equal(modal().querySelector('[data-menu-brand-ambassador]'), null, 'user biasa tidak melihat menu Brand Ambassador');

  globalThis.__auth = { user: { id: 2, name: 'Amba', email: 'a@x.id', role: 'brand_ambassador', balance: 0, token: 't' }, isAdmin: false, isBrandAmbassador: true, logout: () => {} };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/'] }, h(SideMenu, { isOpen: true, onClose: () => {} })));
  });
  const baBtn = modal().querySelector('[data-menu-brand-ambassador]');
  assert.ok(baBtn, 'brand ambassador melihat menu Brand Ambassador di modal side menu');
  const nextSibling = baBtn.nextElementSibling;
  assert.ok(nextSibling && nextSibling.textContent.includes('Profil & Pengaturan'), 'menu Brand Ambassador tepat sebelum Profil & Pengaturan');

  setChild(true);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/'] }, h(SideMenu, { isOpen: true, onClose: () => {} })));
  });
  assert.equal(modal().querySelector('[data-menu-brand-ambassador]'), null, 'child panel tidak menampilkan menu Brand Ambassador');
  assert.ok(!getAdminMenuItems(true).some((x) => x.id === 'brand-ambassador'), 'admin child panel tidak menampilkan Brand Ambassador');
  assert.ok(getAdminMenuItems(false).some((x) => x.id === 'brand-ambassador'), 'admin root menampilkan Brand Ambassador');

  /* 2b. AdminUsersPage: tambah role Brand Ambassador */
  setChild(false);
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, body });
    if (body.action === 'users') {
      return new Response(JSON.stringify({
        ok: true,
        users: [{ id: 10, name: 'Budi', username: 'budi', email: 'budi@x.id', phone: '08123', has_phone: true, has_username: true, role: 'user', balance: 0, plus: false, has_plus: false, created_at: '2026-12-01 10:00:00', orders: 2, spend: 50000 }],
        total: 1, total_balance: 0, page: 1, per_page: 25,
      }));
    }
    if (body.action === 'user_update') {
      return new Response(JSON.stringify({
        ok: true,
        message: 'Data user tersimpan.',
        user: { id: 10, name: 'Budi', username: 'budi', email: 'budi@x.id', phone: '08123', has_phone: true, has_username: true, role: body.role, balance: 0, plus: false, has_plus: false, created_at: '2026-12-01 10:00:00', orders: 2, spend: 50000 },
      }));
    }
    return new Response(JSON.stringify({ ok: false }));
  };
  globalThis.__auth = { user: { id: 1, name: 'Admin', email: 'adm@x.id', role: 'admin', token: 't' }, isAdmin: true, isBrandAmbassador: false, logout: () => {} };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/admin/users'] }, h(AdminUsersPage)));
  });
  await flush();
  await click(host.querySelector('button[aria-label="Edit data budi@x.id"]'));
  const roleSelect = host.querySelector('select');
  assert.ok([...roleSelect.options].some((o) => o.value === 'brand_ambassador' && o.textContent === 'Brand Ambassador'), 'opsi role Brand Ambassador tersedia');
  await setInput(roleSelect, 'brand_ambassador');
  await click([...host.querySelectorAll('button')].find((b) => b.textContent.includes('Simpan data')));
  await flush();
  const updCall = calls.find((c) => c.body.action === 'user_update');
  assert.equal(updCall.body.role, 'brand_ambassador', 'mengirim role brand_ambassador ke admin_data.php');
  assert.ok(host.textContent.includes('Brand Ambassador'), 'badge Brand Ambassador tampil di tabel Data User');

  /* 2c. BrandAmbassadorPage: urutan modal pendapatan → tabel 4 kolom → klik buka form Withdraw Dana min 5k */
  const baState = {
    summary: { joined_at: '2026-12-10 08:00:00', total_earned: 15000, withdrawn_proses: 0, withdrawn_sukses: 0, proses_count: 0, available: 15000, total_transactions: 2, commission_rate: 1, min_withdraw: 5000 },
    transactions: [
      { id: 1, created_at: '2026-12-12 09:00:00', service_name: 'Instagram Followers', price: 1000000, commission: 10000 },
      { id: 2, created_at: '2026-12-13 11:00:00', service_name: 'TikTok Views', price: 500000, commission: 5000 },
    ],
    withdrawals: [],
  };
  const baCalls = [];
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    baCalls.push(body);
    if (body.action === 'me') {
      return new Response(JSON.stringify({ ok: true, ...baState, total: baState.transactions.length, page: 1, per_page: 25 }));
    }
    if (body.action === 'withdraw') {
      const wd = { id: 77, user_id: 10, method: body.method, method_label: 'DANA', account_number: body.account_number, account_name: body.account_name || '', amount: body.amount, status: 'proses', created_at: '2026-12-16 12:00:00', processed_at: null };
      baState.summary.withdrawn_proses += body.amount;
      baState.summary.available -= body.amount;
      baState.withdrawals = [wd, ...baState.withdrawals];
      return new Response(JSON.stringify({ ok: true, message: 'Permintaan withdraw berhasil diajukan.', withdrawal: wd, summary: baState.summary, withdrawals: baState.withdrawals }));
    }
    return new Response(JSON.stringify({ ok: false }));
  };
  globalThis.__auth = { user: { id: 10, name: 'Budi', email: 'budi@x.id', role: 'brand_ambassador', token: 't' }, isAdmin: false, isBrandAmbassador: true, logout: () => {} };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/brand-ambassador'] }, h(BrandAmbassadorPage)));
  });
  await flush();
  const incomeCard = host.querySelector('[data-ba-income-card]');
  const trxCard = host.querySelector('[data-ba-transactions-card]');
  assert.ok(incomeCard && trxCard, 'kartu pendapatan dan tabel transaksi tampil');
  assert.ok(incomeCard.compareDocumentPosition(trxCard) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'kartu Pendapatan Total berada sebelum modal tabel transaksi');
  const headers = [...trxCard.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  assert.deepEqual(headers, ['Tanggal Transaksi', 'Nama Layanan', 'Harga', 'Komisi (1%)'], 'tabel hanya menampilkan 4 kolom yang diminta');

  await click(incomeCard);
  const dialog = host.querySelector('[role="dialog"]');
  assert.ok(dialog, 'klik kartu Pendapatan Total membuka modal form Withdraw');
  assert.ok(dialog.textContent.includes('Total Pendapatan') && dialog.textContent.includes('Rp'), 'total pendapatan tampil di atas modal form');
  const methodSel = dialog.querySelector('select[aria-label="Alamat Pembayaran"]');
  assert.deepEqual([...methodSel.options].map((o) => o.textContent), ['Dana'], 'dropdown alamat pembayaran berisi Dana');
  const phoneInp = dialog.querySelector('input[placeholder="081234567890"]');
  const amtInp = dialog.querySelector('#ba-wd-amount');
  await setInput(phoneInp, '081234567890');
  await setInput(amtInp, '4000');
  await act(async () => {
    dialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  assert.ok(dialog.textContent.includes('Minimal withdraw'), 'nominal di bawah 5k ditolak');
  assert.ok(!baCalls.some((c) => c.action === 'withdraw'), 'request withdraw < 5k tidak dikirim ke server');

  await setInput(amtInp, '6000');
  await act(async () => {
    dialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  const wdCall = baCalls.find((c) => c.action === 'withdraw');
  assert.ok(wdCall, 'request withdraw 6k dikirim ke server');
  assert.equal(wdCall.method, 'dana');
  assert.equal(wdCall.amount, 6000);
  assert.equal(host.querySelector('[role="dialog"]'), null, 'modal menutup setelah withdraw sukses');
  assert.ok(incomeCard.textContent.includes('9.000'), 'saldo pendapatan total berkurang setelah withdraw');

  /* 2d. AdminBrandAmbassadorPage: tabel member di atas, request withdraw di bawah, ubah status proses <-> sukses */
  const adminCalls = [];
  const adminState = {
    ambassadors: [{ id: 10, name: 'Budi', username: 'budi', email: 'budi@x.id', joined_at: '2026-12-10 08:00:00', total_earned: 15000, withdrawn_proses: 6000, withdrawn_sukses: 0, available: 9000, total_transactions: 2 }],
    withdrawals: [{ id: 77, user_id: 10, user_name: 'Budi', username: 'budi', user_email: 'budi@x.id', method: 'dana', method_label: 'DANA', account_number: '081234567890', account_name: 'Budi', amount: 6000, status: 'proses', created_at: '2026-12-16 12:00:00', processed_at: null }],
    counts: { proses: 1, sukses: 0 },
    totals: { proses: 6000, sukses: 0 },
  };
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    adminCalls.push(body);
    if (body.action === 'admin_list') {
      return new Response(JSON.stringify({ ok: true, ...adminState }));
    }
    if (body.action === 'admin_withdraw_status') {
      adminState.withdrawals[0].status = body.status;
      adminState.counts = body.status === 'sukses' ? { proses: 0, sukses: 1 } : { proses: 1, sukses: 0 };
      adminState.totals = body.status === 'sukses' ? { proses: 0, sukses: 6000 } : { proses: 6000, sukses: 0 };
      return new Response(JSON.stringify({ ok: true, message: `Status withdraw diperbarui menjadi ${body.status === 'sukses' ? 'Sukses' : 'Proses'}.`, ...adminState }));
    }
    return new Response(JSON.stringify({ ok: false }));
  };
  globalThis.__auth = { user: { id: 1, name: 'Admin', email: 'adm@x.id', role: 'admin', token: 't' }, isAdmin: true, isBrandAmbassador: false, logout: () => {} };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/admin/brand-ambassador'] }, h(AdminBrandAmbassadorPage)));
  });
  await flush();
  const membersCard = host.querySelector('[data-admin-ba-members]');
  const wdCard = host.querySelector('[data-admin-ba-withdrawals]');
  assert.ok(membersCard && wdCard, 'kedua modal tabel tampil di admin panel');
  assert.ok(membersCard.compareDocumentPosition(wdCard) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'tabel request withdraw berada di bawah tabel user Brand Ambassador');
  const statusSel = wdCard.querySelector('select[aria-label="Ubah status withdraw #77"]');
  assert.deepEqual([...statusSel.options].map((o) => o.value), ['proses', 'sukses'], 'dropdown status admin hanya berisi proses & sukses');
  await setInput(statusSel, 'sukses');
  await flush();
  const statusCall = adminCalls.find((c) => c.action === 'admin_withdraw_status');
  assert.equal(statusCall.status, 'sukses');
  assert.ok(wdCard.textContent.includes('Sukses'), 'badge status berubah menjadi Sukses');
} finally {
  try { act(() => { root?.unmount(); }); } catch { /* sudah unmount */ }
  fs.rmSync(dir, { recursive: true, force: true });
  dom.window.close();
}

console.log('PASS Brand Ambassador: role & edit Data User, menu & halaman Admin Brand Ambassador (tabel member + tabel request withdraw ubah status proses/sukses), komisi 1% transaksi sukses root domain (child panel dikecualikan), menu SideMenu sebelum Profil & Pengaturan khusus role brand_ambassador, kartu Pendapatan Total klik buka modal Withdraw Dana minimal 5k, tabel user hanya 4 kolom.');
process.exit(0);
