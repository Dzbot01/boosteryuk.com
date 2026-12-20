// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-sidemenu-search.mjs
// Kolom pencarian di modal/panel side menu: menyaring menu root maupun anak grup
// "Buat Pesanan", grup ikut terbuka saat anak cocok, ada state hasil kosong,
// tombol hapus, dan kata kunci dibersihkan saat panel ditutup / pindah halaman.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. Statis ---------- */
const menu = read('src/components/SideMenu.tsx');
assert.match(menu, /const showPanelOwnerMenu = isPanelOwner;/, 'menu Admin Panel Toko tampil untuk owner terverifikasi tanpa dibatasi role admin atau setting hide global');
assert.doesNotMatch(menu, /hiddenMenuIdSet\.has\('user:panel-admin'\)/, 'ID hide global lama tidak menyembunyikan Admin Panel Toko');
assert.doesNotMatch(menu, /\{ id: 'user:panel-admin'/, 'Admin Panel Toko bukan item yang bisa ditutup lewat setting global');
assert.match(menu, /data-cari-menu="true"/, 'penanda blok kolom pencarian');
assert.match(menu, /data-input-cari-menu="true"/, 'penanda input pencarian');
assert.match(menu, /aria-label="Cari menu"/, 'label aksesibilitas input');
assert.match(menu, /placeholder="Cari menu…"/, 'placeholder kolom pencarian');
assert.match(menu, /data-hapus-cari-menu="true"/, 'tombol hapus kata kunci');
assert.match(menu, /data-cari-menu-kosong="true"/, 'state tidak ada hasil');
assert.match(menu, /const \[cariMenu, setCariMenu\] = useState\(''\);/, 'state kata kunci');
assert.match(menu, /\{expanded && \(\n\s+<div className="shrink-0 px-3 pt-2" data-cari-menu="true">/, 'kolom pencarian hanya di panel penuh (bukan rail ikon)');
assert.match(menu, /useEffect\(\(\) => \{ if \(!isOpen\) setCariMenu\(''\); \}, \[isOpen\]\);/, 'kata kunci dibersihkan saat panel ditutup');
assert.match(menu, /useEffect\(\(\) => \{ setCariMenu\(''\); \}, \[pathname\]\);/, 'kata kunci dibersihkan saat pindah halaman');
assert.match(menu, /\{menuTampil\.map\(\(item\) => \{/, 'menu user dirender dari hasil saring');
assert.match(menu, /\{adminTampil\.map\(\(item\) => \{/, 'menu admin ikut disaring');
assert.match(menu, /const open = expanded \? !!qMenu \|\| \(groupOpen \?\? childActive\) : false;/, 'grup Buat Pesanan terbuka otomatis saat mencari');
const settingsPage = read('src/pages/admin/AdminWebsitePage.tsx');
const panelAdminPage = read('src/pages/PanelAdminPage.tsx');
assert.match(panelAdminPage, /aria-label="Pengaturan Website"/, 'halaman Admin Panel Toko tetap menyediakan akses ke pengaturan tema child panel');
assert.match(panelAdminPage, /ownerPanelApi\.mine\(\)/, 'pengaturan tema dimuat lewat API panel milik owner');
assert.match(panelAdminPage, /<PanelEditor/, 'editor tema/brand child panel tetap dipasang pada halaman owner');
assert.match(settingsPage, /Tutup menu &amp; halaman/, 'card/modal pengaturan menu tampil');
assert.match(read('src/context/SiteSettingsContext.tsx'), /hiddenSideMenuIds/, 'visibilitas menu masuk ke shared website settings');
assert.match(read('php-api/site_settings.php'), /array_key_exists\('hiddenSideMenuIds', \$patch\)/, 'hiddenSideMenuIds tersimpan lewat API website settings');
assert.match(settingsPage, /placeholder="Cari menu atau halaman…"/, 'modal memiliki pencarian menu');
assert.match(settingsPage, /role="switch"/, 'visibilitas menu menggunakan sakelar swipe on/off');
assert.match(settingsPage, /'Semua', 'Pemesanan', 'Lainnya'/, 'filter mencakup Pemesanan dan Lainnya');

/* ---------- 2. Perilaku (jsdom) ---------- */
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://toko.boosteryuk.com' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
dom.window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.matchMedia = dom.window.matchMedia;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidemenu-search-'));
let root = null;
try {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { default as SideMenu, getUserMenuItems, getAdminMenuItems, SIDE_MENU_SETTINGS_ITEMS } from './src/components/SideMenu';export { createElement as h, act, useState } from 'react';export { createRoot } from 'react-dom/client';export { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';`,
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
          : a.path === 'settings' ? 'export const useSiteSettings=()=>({settings:{logoUrl:"/logo.png",brandName:"Boosteryuk",brandSuffix:"",hiddenSideMenuIds:globalThis.__hiddenMenuIds||[]},tenant:null});'
          : a.path === 'notif' ? 'export const useAdminNotifications=()=>({items:[],unread:0,refresh:()=>{},markRead:()=>{}});'
          : a.path === 'avatar' ? 'export default function UserAvatar(){return null;}'
          : a.path === 'dot' ? 'export default function AdminDataDot(){return null;}'
          : a.path === 'seo' ? 'export default function Seo(){return null;}'
          : 'export const usePanelOwner=()=>globalThis.__panelOwner===true;',
          resolveDir: process.cwd() }));
      },
    }],
  });
  const file = path.join(dir, 'bundle.cjs');
  fs.writeFileSync(file, outputFiles[0].text);
  const { SideMenu, getUserMenuItems, getAdminMenuItems, SIDE_MENU_SETTINGS_ITEMS, h, act, useState, createRoot, MemoryRouter, useLocation, useNavigate } = require(file);

  /* Konfigurasi visibilitas tersimpan memakai ID unik untuk menu user/admin dan anak grup. */
  const defaultUserMenus = getUserMenuItems(true, false, false);
  const settingIds = new Set(SIDE_MENU_SETTINGS_ITEMS.map((item) => item.id));
  assert.ok(!settingIds.has('user:panel-admin'), 'pengaturan menu global tidak menutup akses inti Admin Panel Toko');
  for (const item of defaultUserMenus) {
    assert.ok(settingIds.has(`user:${item.id}`), `katalog visibilitas mencakup menu user ${item.id}`);
    for (const child of item.children || []) assert.ok(settingIds.has(`user:${item.id}:${child.id}`), `katalog visibilitas mencakup anak menu ${child.id}`);
  }
  for (const item of getAdminMenuItems(false)) assert.ok(settingIds.has(`admin:${item.id}`), `katalog visibilitas mencakup menu admin ${item.id}`);
  const orderGroup = defaultUserMenus.find((item) => item.id === 'buat-pesanan');
  assert.ok(orderGroup?.children?.some((item) => item.id === 'ppob'), 'PPOB tampil di grup Pemesanan secara default');
  const hiddenUserMenus = getUserMenuItems(true, false, false, ['user:overview', 'user:buat-pesanan:ppob']);
  assert.ok(!hiddenUserMenus.some((item) => item.id === 'overview'), 'menu user dapat disembunyikan');
  assert.ok(!hiddenUserMenus.find((item) => item.id === 'buat-pesanan')?.children?.some((item) => item.id === 'ppob'), 'anak Pemesanan dapat disembunyikan sendiri');
  assert.ok(getUserMenuItems(true, false, false, ['user:buat-pesanan']).every((item) => item.id !== 'buat-pesanan'), 'grup Pemesanan dapat disembunyikan seluruhnya');
  assert.ok(!getAdminMenuItems(false, ['admin:profit']).some((item) => item.id === 'profit'), 'menu admin dapat disembunyikan secara terpisah');
  assert.ok(SIDE_MENU_SETTINGS_ITEMS.some((item) => item.category === 'Pemesanan') && SIDE_MENU_SETTINGS_ITEMS.some((item) => item.category === 'Lainnya'), 'katalog pengaturan menyediakan filter Pemesanan dan Lainnya');

  const host = document.createElement('div');
  document.body.appendChild(host);

  const Harness = ({ initialOpen = true } = {}) => {
    const [open, setOpen] = useState(initialOpen);
    const loc = useLocation();
    const nav = useNavigate();
    globalThis.__nav = nav;
    return h('div', null,
      h('div', { 'data-loc': 'true' }, loc.pathname),
      h(SideMenu, { isOpen: open, onClose: () => setOpen(false), onOpen: () => setOpen(true) }),
      h('button', { 'data-buka-panel': 'true', onClick: () => setOpen(true) }, 'buka'),
    );
  };

  const renderAt = async (pathAwal, { user = true, admin = false, initialOpen = true, hiddenMenuIds = [], panelOwner = false } = {}) => {
    globalThis.__hiddenMenuIds = hiddenMenuIds;
    globalThis.__panelOwner = panelOwner;
    globalThis.__auth = admin
      ? { user: { id: 1, role: 'admin', token: 't' }, isAdmin: true, logout: () => {} }
      : { user: user ? { id: 7, token: 't', role: 'user', name: 'Uji', email: 'uji@x.id', balance: 0 } : null, isAdmin: false, logout: () => {} };
    act(() => { root = createRoot(host); root.render(h(MemoryRouter, { initialEntries: [pathAwal] }, h(Harness, { initialOpen }))); });
    await act(async () => {});
  };

  /* Panel mobile (modal side menu) = aside berkelas lg:hidden. */
  const modal = () => [...host.querySelectorAll('[data-by-side-panel]')].find((el) => el.className.includes('lg:hidden'));
  const rail = () => [...host.querySelectorAll('[data-by-side-panel]')].find((el) => el.className.includes('lg:flex'));
  const input = () => modal().querySelector('[data-input-cari-menu]');
  const labelRoot = () => [...modal().querySelectorAll('ul.space-y-1 > li > button')].map((b) => b.getAttribute('aria-label'));
  const anak = () => [...modal().querySelectorAll('[data-anak-menu]')].map((b) => b.getAttribute('aria-label'));
  const kosong = () => modal().querySelector('[data-cari-menu-kosong]');

  /* Input terkontrol React: isi nilai lewat setter native agar onChange terpanggil. */
  const ketik = async (teks) => {
    const el = input();
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    act(() => { setter.call(el, teks); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    await act(async () => {});
  };
  const klik = async (el) => { act(() => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); await act(async () => {}); };

  /* --- 2a. Kolom pencarian ada di modal side menu (panel penuh) --- */
  await renderAt('/');
  assert.ok(modal().querySelector('[data-cari-menu]'), 'kolom pencarian tampil di modal side menu');
  assert.ok(input(), 'input pencarian ada');
  assert.equal(input().getAttribute('placeholder'), 'Cari menu…');
  assert.ok(modal().querySelector('[data-hapus-cari-menu]') === null, 'tombol hapus belum tampil saat kata kunci kosong');
  const semua = labelRoot();
  assert.ok(semua.length > 5, 'semua menu tampil sebelum mencari');

  /* Rail desktop (panel tertutup = ikon saja): kolom pencarian tidak dirender. */
  act(() => { root.unmount(); });
  await renderAt('/', { initialOpen: false });
  assert.ok(rail().querySelector('[data-menu-induk="buat-pesanan"]'), 'rail tetap menampilkan ikon menu');
  assert.ok(rail().querySelector('[data-input-cari-menu]') === null, 'rail ikon desktop tidak menampilkan kolom pencarian');
  act(() => { root.unmount(); });
  await renderAt('/');

  /* --- 2b. Cari "deposit" → hanya menu yang cocok --- */
  await ketik('deposit');
  assert.deepEqual(labelRoot(), ['Deposit'], 'kata kunci "deposit" menyaring menu');
  assert.ok(kosong() === null, 'ada hasil → tanpa state kosong');
  assert.ok(modal().querySelector('[data-hapus-cari-menu]'), 'tombol hapus tampil saat ada kata kunci');

  /* --- 2c. Cari anak grup: "topup" → induk Buat Pesanan tampil dengan anaknya saja, grup terbuka --- */
  await ketik('topup');
  assert.deepEqual(labelRoot(), ['Pemesanan'], 'induk grup tampil karena anaknya cocok');
  assert.deepEqual(anak(), ['TopUp Game'], 'hanya anak yang cocok ditampilkan');
  assert.equal(modal().querySelector('[data-menu-induk="buat-pesanan"]').getAttribute('aria-expanded'), 'true', 'grup terbuka otomatis saat mencari');

  /* --- 2d. Pencarian tidak peka huruf besar/kecil & cocok di keterangan --- */
  await ketik('PPOB');
  assert.deepEqual(anak(), ['PPOB'], 'kata kunci huruf besar tetap cocok');
  await ketik('saldo');                       // keterangan menu Deposit = "Isi ulang saldo"
  assert.deepEqual(labelRoot(), ['Deposit'], 'pencarian juga mencocokkan keterangan menu');

  /* --- 2e. Tidak ada hasil → state kosong + tombol hapus pencarian --- */
  await ketik('zzz-tidak-ada');
  assert.deepEqual(labelRoot(), [], 'tidak ada menu yang ditampilkan');
  assert.ok(kosong(), 'state "tidak ada menu" tampil');
  assert.ok(kosong().textContent.includes('zzz-tidak-ada'), 'state kosong menyebut kata kuncinya');
  await klik(kosong().querySelector('button'));
  assert.equal(input().value, '', 'tombol di state kosong menghapus kata kunci');
  assert.ok(labelRoot().length > 5, 'semua menu tampil lagi');
  assert.ok(kosong() === null, 'state kosong hilang');

  /* --- 2f. Tombol X menghapus kata kunci --- */
  await ketik('artikel');
  assert.deepEqual(labelRoot(), ['Artikel']);
  await klik(modal().querySelector('[data-hapus-cari-menu]'));
  assert.equal(input().value, '', 'tombol X mengosongkan kolom');
  assert.ok(labelRoot().includes('Deposit'), 'daftar menu kembali penuh');

  /* --- 2g. Klik hasil pencarian → pindah halaman + kata kunci dibersihkan --- */
  await ketik('riwayat pemesanan');
  assert.deepEqual(labelRoot(), ['Pemesanan'], 'kata kunci dua kata cocok di label');
  await klik(modal().querySelector('[data-anak-menu="riwayat"]'));
  assert.equal(host.querySelector('[data-loc]').textContent, '/riwayat-pesanan', 'menu hasil pencarian membuka halamannya');
  assert.equal(input().value, '', 'pindah halaman mengosongkan kolom pencarian');

  /* --- 2h. Panel ditutup → kata kunci dibersihkan --- */
  // Sesudah navigasi di 2g panel menutup sendiri; buka lagi dulu.
  await klik(host.querySelector('[data-buka-panel]'));
  assert.ok(modal().className.includes('translate-x-0'), 'panel terbuka lagi');
  await ketik('event');
  assert.deepEqual(labelRoot(), ['Event']);
  await klik(host.querySelector('[data-by-scrim]'));   // ketuk latar = panel menutup
  assert.ok(!modal().className.includes('translate-x-0'), 'panel menutup sesudah latar diketuk');
  await klik(host.querySelector('[data-buka-panel]'));
  assert.equal(input().value, '', 'kata kunci tidak tersisa sesudah panel ditutup');
  assert.ok(labelRoot().length > 5, 'daftar menu penuh kembali saat panel dibuka lagi');

  /* --- 2i. Pengaturan admin menyembunyikan menu user dan anak Pemesanan --- */
  act(() => { root.unmount(); });
  await renderAt('/', { hiddenMenuIds: ['user:overview', 'user:buat-pesanan:ppob', 'user:profil'] });
  assert.ok(!labelRoot().includes('Overview'), 'menu Overview yang dimatikan tidak tampil');
  assert.ok(!modal().querySelector('[aria-label="Profil & Pengaturan"]'), 'menu profil yang dimatikan tidak tampil di footer');
  await klik(modal().querySelector('[data-menu-induk="buat-pesanan"]'));
  assert.ok(!anak().includes('PPOB'), 'anak menu Pemesanan yang dimatikan tidak tampil');
  assert.ok(anak().includes('SMM'), 'anak Pemesanan lain tetap tampil');

  /* --- 2j. Akses Admin Panel Toko tetap tampil meski setting lama menyimpannya sebagai hidden --- */
  act(() => { root.unmount(); });
  await renderAt('/', { panelOwner: true, hiddenMenuIds: ['user:panel-admin'] });
  const panelAdminButton = modal().querySelector('[aria-label="Admin Panel Toko"]');
  assert.ok(panelAdminButton, 'pemilik Child Panel tetap melihat menu Admin Panel Toko walau ID lama masih hidden');
  await klik(panelAdminButton);
  assert.equal(host.querySelector('[data-loc]').textContent, '/panel-admin', 'menu Admin Panel Toko membuka dashboard pemilik panel');

  /* --- 2j2. Owner yang juga memakai role admin tetap mendapat menu & pengaturan toko --- */
  act(() => { root.unmount(); });
  await renderAt('/admin', { admin: true, panelOwner: true, hiddenMenuIds: ['user:panel-admin'] });
  const adminOwnerButton = modal().querySelector('[aria-label="Admin Panel Toko"]');
  assert.ok(adminOwnerButton, 'owner ber-role admin tetap melihat Admin Panel Toko');
  await klik(adminOwnerButton);
  assert.equal(host.querySelector('[data-loc]').textContent, '/panel-admin', 'owner ber-role admin dapat membuka halaman yang memuat pengaturan tema');

  /* --- 2k. Admin: menu admin ikut tersaring --- */
  act(() => { root.unmount(); });
  await renderAt('/admin', { admin: true });
  const sebelum = labelRoot();
  assert.ok(sebelum.length > 5, 'menu admin tampil penuh sebelum mencari');
  await ketik('profit');
  const hasil = labelRoot();
  assert.ok(hasil.length > 0 && hasil.length < sebelum.length, 'menu admin tersaring kata kunci');
  assert.ok(modal().querySelector('[data-cari-menu-kosong]') === null, 'ada hasil admin → tanpa state kosong');
  assert.deepEqual(hasil, ['My Profit'], 'kata kunci "profit" menyaring ke menu My Profit');
  await ketik('qqq');
  assert.ok(kosong(), 'admin juga melihat state tidak ada hasil');
  act(() => { root.unmount(); });
  await renderAt('/admin', { admin: true, hiddenMenuIds: ['admin:profit'] });
  assert.ok(!labelRoot().includes('My Profit'), 'menu admin yang dimatikan tidak tampil');
} finally {
  try { act(() => { root?.unmount(); }); } catch { /* sudah unmount */ }
  fs.rmSync(dir, { recursive: true, force: true });
  dom.window.close();
}

console.log('PASS side menu: pengaturan on/off menyaring menu user/admin dan anak Pemesanan, modal Website Settings mendukung pencarian/filter Pemesanan & Lainnya, serta pencarian navigasi tetap berjalan.');
process.exit(0); // layanan esbuild menahan event loop bila proses dibiarkan hidup.
