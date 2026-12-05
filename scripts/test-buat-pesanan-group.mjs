// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-buat-pesanan-group.mjs
// Grup menu "Buat Pesanan" di side menu: satu induk yang memuat SMM, Nomor/OTP,
// TopUp Game, PPOB, dan AI Agent sebagai anak menu. Klik induk = buka/tutup anak;
// anak aktif membuat grup terbuka otomatis; rail desktop (ikon saja) membuka panel
// penuh lalu menampilkan anak. Menu lama tidak lagi tampil terpisah di root.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. Statis: data grup & pemetaan rute ---------- */
const menu = read('src/components/SideMenu.tsx');
assert.match(menu, /export const ORDER_GROUP: SideMenuItem = \{/, 'induk grup diekspor bertipe SideMenuItem');
assert.match(menu, /id: 'buat-pesanan' as PageId,\n  icon: ShoppingCart,\n  label: 'Pemesanan',\n  desc: 'SMM, Nomor\/OTP, TopUp Game, PPOB & AI Agent',\n  children: ORDER_GROUP_CHILDREN,/, 'induk "Buat Pesanan" + keterangan isinya');
assert.match(menu, /'buat-pesanan': '\/layanan',/, 'klik/rute grup mengarah ke halaman Buat Pesanan');
assert.match(menu, /const ORDER_GROUP_IDS = ORDER_GROUP_CHILDREN\.map\(\(item\) => item\.id\);/, 'daftar id anak grup diturunkan dari ORDER_GROUP_CHILDREN');
for (const anak of [
  "{ id: 'layanan', icon: ShoppingCart, label: 'SMM', desc: 'Katalog & order layanan sosial media' }",
  "{ id: 'nokos', icon: Smartphone, label: 'Nomor/OTP', desc: 'Nomor OTP WhatsApp, Telegram, dll' }",
  "{ id: 'topup', icon: Gamepad2, label: 'TopUp Game', desc: 'Top up game & produk digital' }",
  "{ id: 'ppob', icon: Zap, label: 'PPOB', desc: 'Pulsa, paket data, e-money & bayar tagihan' }",
  "{ id: 'sewa-agen', icon: Bot, label: 'AI Agent', desc: 'Agen AI WhatsApp, Telegram, dll' }",
]) assert.ok(menu.includes(anak), `anak grup terdaftar: ${anak.slice(0, 40)}…`);
assert.match(menu, /data-menu-induk=\{item\.id\}/, 'penanda tombol induk');
assert.match(menu, /aria-controls=\{`menu-anak-\$\{item\.id\}-\$\{panelId\}`\}/, 'induk mengumumkan daftar anaknya');
assert.match(menu, /data-anak-buat-pesanan=/, 'penanda daftar anak');
assert.match(menu, /data-anak-menu=\{child\.id\}/, 'tiap anak punya penanda id');
assert.match(menu, /const open = expanded \? !!qMenu \|\| \(groupOpen \?\? childActive\) : false;/, 'grup terbuka otomatis bila ada anak yang aktif atau sedang mencari');
assert.match(menu, /if \(!expanded\) \{ onOpen\?\.\(\); setGroupOpen\(true\); return; \}/, 'rail desktop: klik induk membuka panel penuh + menampilkan anak');
/* Anak grup difilter dari daftar root supaya tidak dobel. */
assert.match(menu, /\.\.\.baseMenu\.slice\(2\)\.filter\(\(item\) => !ORDER_GROUP_IDS\.includes\(item\.id\)\),/, 'anak grup tidak tampil lagi sebagai menu root terpisah');

/* ---------- 2. Perilaku: render SideMenu di jsdom ---------- */
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = dom.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
dom.window.matchMedia = (q) => ({ matches: q.includes('min-width: 1024px'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.matchMedia = dom.window.matchMedia;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buat-pesanan-'));
let root = null;
try {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { default as SideMenu } from './src/components/SideMenu';export { createElement as h, act, useState } from 'react';export { createRoot } from 'react-dom/client';export { MemoryRouter, useLocation } from 'react-router-dom';`,
      resolveDir: process.cwd(),
    },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    loader: { '.css': 'empty', '.png': 'dataurl', '.mp3': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"development"', __MUSIC_URL__: '"/m.mp3"' },
    plugins: [{
      name: 'mocks',
      setup(b) {
        const mock = (filter, name) => b.onResolve({ filter }, () => ({ path: name, namespace: 'mock' }));
        mock(/AuthContext$/, 'auth');
        mock(/MusicContext$/, 'music');
        mock(/SiteSettingsContext$/, 'settings');
        mock(/AdminNotificationsContext$/, 'notif');
        mock(/UserAvatar$/, 'avatar');
        mock(/AdminDataDot$/, 'dot');
        mock(/components\/Seo$/, 'seo');
        mock(/services\/panelApi$/, 'panel');
        b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ contents:
          a.path === 'auth' ? 'export const useAuth=()=>globalThis.__auth;'
          : a.path === 'music' ? 'export const useMusic=()=>({playing:false,toggle:()=>{},showTooltip:false});'
          : a.path === 'settings' ? 'export const useSiteSettings=()=>({settings:{logoUrl:"/logo.png",brandName:"Boosteryuk",brandSuffix:""},tenant:null});'
          : a.path === 'notif' ? 'export const useAdminNotifications=()=>({items:[],unread:0,refresh:()=>{},markRead:()=>{}});'
          : a.path === 'avatar' ? 'export default function UserAvatar(){return null;}'
          : a.path === 'dot' ? 'export default function AdminDataDot(){return null;}'
          : a.path === 'seo' ? 'export default function Seo(){return null;}'
          : 'export const usePanelOwner=()=>false;',
          resolveDir: process.cwd() }));
      },
    }],
  });
  const file = path.join(dir, 'bundle.cjs');
  fs.writeFileSync(file, outputFiles[0].text);
  const { SideMenu, h, act, useState, createRoot, MemoryRouter, useLocation } = require(file);

  const host = document.createElement('div');
  document.body.appendChild(host);

  /* Harness: panel desktop bisa melebar lewat onOpen (seperti perilaku nyata). */
  const Harness = ({ initialOpen }) => {
    const [open, setOpen] = useState(initialOpen);
    const loc = useLocation();
    return h('div', null,
      h('div', { 'data-loc': 'true' }, loc.pathname),
      h(SideMenu, {
        isOpen: open,
        onClose: () => { globalThis.__closeCount += 1; setOpen(false); },
        onOpen: () => setOpen(true),
      }),
    );
  };

  const renderAt = async (pathAwal, { user = true, initialOpen = true } = {}) => {
    globalThis.__auth = { user: user ? { id: 7, token: 't', role: 'user' } : null, isAdmin: false, logout: () => {} };
    globalThis.__closeCount = 0;
    act(() => { root = createRoot(host); root.render(h(MemoryRouter, { initialEntries: [pathAwal] }, h(Harness, { initialOpen }))); });
    await act(async () => {});
  };
  const panel = () => [...host.querySelectorAll('[data-by-side-panel]')]
    .find((el) => el.className.includes('lg:flex'));           // panel DESKTOP (bukan overlay mobile)
  const induk = () => panel().querySelector('[data-menu-induk="buat-pesanan"]');
  const anakList = () => panel().querySelector('[data-anak-buat-pesanan]');
  const anak = () => [...panel().querySelectorAll('[data-anak-buat-pesanan] [data-anak-menu]')].map((b) => b.getAttribute('data-anak-menu'));
  const labelRoot = () => [...panel().querySelectorAll('ul.space-y-1 > li > button')]
    .map((b) => b.getAttribute('aria-label'));
  const loc = () => host.querySelector('[data-loc]').textContent;
  const klik = (el) => act(() => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });

  /* --- 2a. User login di beranda: induk tampil, anak tersembunyi --- */
  await renderAt('/');
  assert.ok(induk(), 'induk "Buat Pesanan" ada di side menu');
  assert.equal(induk().getAttribute('aria-label'), 'Pemesanan');
  assert.equal(induk().getAttribute('aria-expanded'), 'false', 'anak tertutup sebelum induk diklik');
  assert.equal(anakList(), null, 'daftar anak belum dirender');
  assert.equal(induk().textContent.includes('SMM, Nomor/OTP, TopUp Game, PPOB & AI Agent'), true, 'keterangan induk menyebut isi grup');
  /* Menu lama tidak lagi tampil terpisah di root. */
  const akar = labelRoot();
  assert.ok(akar.includes('Pemesanan'), 'induk ada di urutan root');
  assert.deepEqual(akar.filter((l) => l === 'Pemesanan'), ['Pemesanan'], 'hanya SATU entri "Buat Pesanan" di root (induk grup, bukan menu layanan lama)');
  for (const lama of ['Order Nomor', 'Topup Game', 'PPOB', 'Sewa Agen AI']) {
    assert.ok(!akar.includes(lama), `menu lama "${lama}" tidak tampil terpisah di root (sudah jadi anak grup)`);
  }
  assert.equal(akar.indexOf('Pemesanan'), 2, 'grup berada di urutan ke-3 (Dashboard → Overview → Buat Pesanan)');

  /* --- 2b. Klik induk → anak muncul berurutan --- */
  klik(induk());
  assert.equal(induk().getAttribute('aria-expanded'), 'true', 'induk terbuka sesudah diklik');
  assert.ok(anakList(), 'daftar anak dirender di bawah induk');
  assert.equal(anakList().getAttribute('id'), 'menu-anak-buat-pesanan-desktop');
  assert.deepEqual(anak(), ['layanan', 'nokos', 'topup', 'ppob', 'sewa-agen', 'riwayat', 'cek-status'], 'urutan anak grup');
  assert.deepEqual(
    [...panel().querySelectorAll('[data-anak-buat-pesanan] [data-anak-menu]')].map((b) => b.getAttribute('aria-label')),
    ['SMM', 'Nomor/OTP', 'TopUp Game', 'PPOB', 'AI Agent', 'Riwayat Pemesanan', 'Cek Status Pesanan'], 'label anak terbaca',
  );

  const deposit = panel().querySelector('[data-menu-induk="grup-deposit"]');
  assert.ok(deposit, 'grup deposit tersedia untuk akun');
  klik(deposit);
  assert.equal(deposit.getAttribute('aria-expanded'), 'true');
  assert.deepEqual([...panel().querySelectorAll('[data-anak-deposit] [data-anak-menu]')].map(el => el.getAttribute('aria-label')), ['Deposit Baru', 'Riwayat Deposit']);
  klik(panel().querySelector('[data-anak-menu="riwayat-deposit"]'));
  assert.equal(loc(), '/riwayat-deposit');
  act(() => { root.unmount(); });
  await renderAt('/');
  klik(induk());

  /* --- 2c. Klik anak → pindah halaman + panel menutup --- */
  klik(panel().querySelector('[data-anak-menu="topup"]'));
  assert.equal(loc(), '/topup', 'anak TopUp Game membuka /topup');
  assert.ok(globalThis.__closeCount >= 1, 'panel menutup sesudah navigasi');

  /* --- 2d. Grup terbuka otomatis bila salah satu anak aktif --- */
  act(() => { root.unmount(); });
  await renderAt('/layanan');
  assert.equal(induk().getAttribute('aria-expanded'), 'true', 'di /layanan grup terbuka otomatis (anak aktif)');
  assert.ok(anakList(), 'anak langsung terlihat tanpa klik');
  klik(induk());
  assert.equal(induk().getAttribute('aria-expanded'), 'false', 'grup aktif tetap bisa ditutup');
  klik(induk());
  assert.equal(panel().querySelector('[data-anak-menu="layanan"]').getAttribute('aria-current'), 'page', 'anak aktif ditandai aria-current');
  assert.ok(!panel().querySelectorAll('[data-anak-menu="nokos"]')[0].getAttribute('aria-current'), 'anak lain tidak ditandai aktif');

  act(() => { root.unmount(); });
  await renderAt('/ppob/pulsa-reguler');
  assert.equal(induk().getAttribute('aria-expanded'), 'true', 'rute anak PPOB yang lebih dalam juga membuka grup');
  assert.equal(panel().querySelector('[data-anak-menu="ppob"]').getAttribute('aria-current'), 'page', 'anak PPOB ditandai aktif');

  /* --- 2e. Pengunjung (belum login): hanya anak yang tidak butuh akun --- */
  act(() => { root.unmount(); });
  await renderAt('/', { user: false });
  assert.ok(induk(), 'pengunjung tetap melihat grup Buat Pesanan (berisi TopUp Game)');
  klik(induk());
  assert.deepEqual(anak(), ['topup', 'cek-status'], 'pengunjung tetap melihat menu publik');
  for (const butuhLogin of ['layanan', 'nokos', 'ppob', 'sewa-agen']) {
    assert.equal(panel().querySelector(`[data-anak-menu="${butuhLogin}"]`), null, `anak ${butuhLogin} tersembunyi untuk pengunjung`);
  }

  /* --- 2f. Rail desktop (ikon saja): klik induk membuka panel penuh + anak --- */
  act(() => { root.unmount(); });
  await renderAt('/', { initialOpen: false });
  assert.equal(panel().className.includes('w-16'), true, 'mode rail: panel 64px ikon saja');
  assert.equal(anakList(), null, 'rail tidak merender anak (ruang sempit)');
  klik(induk());
  assert.equal(panel().className.includes('w-[272px]'), true, 'klik ikon di rail melebarkan panel');
  assert.ok(anakList(), 'anak menu langsung tampil sesudah panel melebar');
  assert.deepEqual(anak(), ['layanan', 'nokos', 'topup', 'ppob', 'sewa-agen', 'riwayat', 'cek-status'], 'isi anak di rail sama dengan panel penuh');
} finally {
  try { act(() => { root?.unmount(); }); } catch { /* sudah unmount */ }
  fs.rmSync(dir, { recursive: true, force: true });
  dom.window.close();
}

console.log('PASS grup Buat Pesanan: satu induk memuat SMM, Nomor/OTP, TopUp Game, PPOB & AI Agent; klik induk membuka/tutup anak, anak aktif membuka grup otomatis, navigasi anak menutup panel, pengunjung hanya melihat TopUp Game, rail desktop melebar lalu menampilkan anak.');
process.exit(0); // layanan esbuild menahan event loop bila proses dibiarkan hidup.
