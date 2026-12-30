// NODE_PATH=/tmp/ba-tests/node_modules node scripts/test-brand-ambassador.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const Engine = require('php-parser');
const parser = new Engine({ parser: { extractDoc: true, php7: true }, ast: { withPositions: true } });
const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. Kontrak PHP & SQL ---------- */
const phpFiles = [
  'php-api/child_panel_lib.php',
  'php-api/brand_ambassador_lib.php',
  'php-api/brand_ambassador.php',
  'php-api/site_settings.php',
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
assert.match(sql, /active\s+TINYINT\(1\)\s+NOT NULL\s+DEFAULT 1/, 'brand_ambassadors memiliki kolom active');
assert.match(sql, /CREATE TABLE IF NOT EXISTS brand_ambassador_commissions/);
assert.match(sql, /CREATE TABLE IF NOT EXISTS brand_ambassador_withdrawals/);
assert.match(sql, /CREATE TABLE IF NOT EXISTS brand_ambassador_banners/);
assert.match(sql, /UNIQUE KEY uniq_amb_riwayat \(ambassador_user_id, riwayat_id\)/);

const lib = read('php-api/brand_ambassador_lib.php');
assert.match(lib, /define\('BA_COMMISSION_RATE', 0\.30\)/, 'komisi 30%');
assert.match(lib, /function ba_order_markup\(/, 'komisi dihitung dari markup, bukan total harga layanan');
assert.match(lib, /SELECT markup FROM smm_order_profit/, 'markup SMM diambil dari smm_order_profit');
assert.equal((lib.match(/ba_calc_commission\(\$markup\)/g) || []).length, 3, 'definisi + komisi otomatis & sinkron memakai markup');
assert.match(lib, /'commission_rate'\s*=> \(int\)round\(BA_COMMISSION_RATE \* 100\)/);
assert.doesNotMatch(read('src/pages/admin/AdminUsersPage.tsx'), /komisi 1%/);
assert.doesNotMatch(read('src/pages/admin/AdminHomePage.tsx'), /komisi 1%/);
assert.doesNotMatch(read('src/pages/admin/AdminBrandAmbassadorPage.tsx'), /komisi 1%/);
assert.match(lib, /define\('BA_WD_MIN', 5000\)/, 'minimal withdraw 5k');
assert.match(lib, /define\('BA_RESIGN_MIN_MONTHS', 3\)/, 'minimal 3 bulan resign BA');
assert.match(lib, /ALTER TABLE brand_ambassadors ADD COLUMN active/, 'migrasi otomatis kolom active');
assert.match(lib, /function ba_set_ambassador_active/, 'helper aktif/nonaktifkan status BA');
assert.match(lib, /function ba_is_ambassador/, 'helper cek status BA dari tabel brand_ambassadors');
assert.match(lib, /function ba_ambassador_ids_map/, 'helper peta BA aktif 1 query');
assert.match(lib, /function ba_queue_commission_notification/, 'helper notifikasi komisi tersedia');
assert.match(lib, /FILTER_VALIDATE_EMAIL/, 'email notifikasi dikirim hanya ke alamat terdaftar yang valid');
assert.match(lib, /Komisi baru berhasil dicatat/, 'email notifikasi komisi berbahasa Indonesia dan profesional');
assert.equal((lib.match(/ba_queue_commission_notification\(/g) || []).length, 4, 'notifikasi terhubung ke komisi otomatis, sinkronisasi, dan manual');
assert.equal((lib.match(/if \(\$stIns->affected_rows > 0\) \{[\s\S]{0,250}?ba_queue_commission_notification\(/g) || []).length, 2, 'komisi otomatis hanya mengirim email setelah insert baru (idempoten)');
assert.match(lib, /\$conn->commit\(\);\s*\/\/ Kirim hanya setelah commit berhasil[\s\S]{0,150}?ba_queue_commission_notification\(/, 'komisi manual mengirim email hanya setelah commit');
assert.match(lib, /SELECT id, name, email FROM users WHERE id = \? FOR UPDATE/, 'penerima komisi manual memakai profil BA terdaftar');
assert.match(lib, /if \(!\$user \|\| !ba_is_ambassador\(\$conn, \$ambId\)\)/, 'komisi manual hanya untuk akun BA aktif/valid');
assert.match(lib, /dashboard_after_hero/, 'slot setelah hero section');
assert.match(lib, /dashboard_before_reviews/, 'slot sebelum modal kata mereka');
assert.match(lib, /overview_top/, 'slot atas overview sebelum grid statistik');
assert.match(lib, /upgrade_after_hero/, 'slot gambar Upgrade setelah teks hero');
assert.match(lib, /upgrade-brand-ambassador\.png/, 'slot Upgrade menggunakan aset gambar brand ambassador bawaan');
assert.match(lib, /child_panel_orders/, 'mengecualikan transaksi child_panel_orders');
assert.match(lib, /child_panel_id/, 'mengecualikan transaksi detail.child_panel_id');
assert.match(lib, /LOWER\(r\.status\) = 'selesai'/, 'hanya transaksi sukses (selesai)');
assert.match(lib, /SELECT id, role FROM users WHERE id = \? FOR UPDATE/, 'withdraw atomik dengan row lock');
assert.match(lib, /DELETE FROM brand_ambassador_commissions WHERE ambassador_user_id = \?/, 'resign hapus permanen komisi');
assert.match(lib, /DELETE FROM brand_ambassador_banners WHERE ambassador_user_id = \?/, 'resign hapus permanen foto promote');
assert.match(lib, /UPDATE users SET role = 'user' WHERE id = \?/, 'resign cabut role ke user biasa');

const api = read('php-api/brand_ambassador.php');
assert.match(api, /HTTP_X_CHILD_PANEL/, 'menolak request child panel');
assert.match(api, /\$action === 'status'/, 'endpoint status BA untuk AuthContext');
assert.match(api, /ba_is_ambassador\(\$conn, \(int\)\$uid\)/, 'guard memakai ba_is_ambassador');
assert.match(api, /in_array\(\$status, \['proses', 'sukses'\], true\)/, 'status withdraw hanya proses/sukses');
assert.match(api, /\$_GET\['banners'\]/, 'GET publik daftar banner aktif');
assert.match(api, /\$_GET\['banner_img'\]/, 'GET publik file gambar banner');
assert.match(api, /\$action === 'resign'/, 'action resign BA');
assert.match(api, /\$action === 'admin_banner_save'/, 'action admin simpan banner');
assert.match(api, /\$action === 'admin_banner_delete'/, 'action admin hapus banner');
assert.match(api, /\$action === 'admin_manual_commission'/, 'action admin menambahkan komisi manual');
assert.match(api, /cp_require_admin\(\$conn, \$token,/, 'endpoint komisi manual tetap memerlukan autentikasi admin');
assert.ok(api.indexOf("if ($action === 'admin_list'") < api.indexOf('if (!$isBa)'), 'aksi admin diproses sebelum guard halaman ambassador untuk user biasa');
const childPanelLib = read('php-api/child_panel_lib.php');
assert.match(childPanelLib, /\$uid = cp_user_id\(\$conn, \$token\);/, 'admin memakai resolver sesi bersama termasuk fallback sessions');
assert.match(childPanelLib, /strtolower\(\(string\)\(\$u\['role'\] \?\? ''\)\) !== 'admin'/, 'role admin tetap diverifikasi langsung di database');
assert.match(lib, /function ba_admin_add_manual_commission/, 'helper komisi manual tersedia');
assert.match(lib, /\$slot === 'overview_top' && \$ambId === null/, 'banner Overview wajib dihubungkan ke akun BA di server');
assert.match(lib, /\$manualRiwayatId = \$minId < 0 \? \$minId - 1 : -1/, 'catatan manual memakai riwayat_id negatif unik');
assert.match(lib, /service_name, price, commission, trx_created_at\)/, 'catatan manual disimpan memakai skema komisi yang sama');
assert.match(api, /'created_at'\s*=> \$r\['created_at'\]/);
assert.match(api, /'service_name'\s*=> \(string\)\$r\['service_name'\]/);
assert.match(api, /'commission'\s*=> \(float\)\$r\['commission'\]/);
assert.doesNotMatch(api, /'price'\s*=> \(float\)\$r\['price'\]/, 'me tidak lagi mengembalikan kolom price');

assert.ok(fs.existsSync('public/images/ba-adela-juliyanti.png'), 'gambar BA tanpa background tersimpan di public/images/ba-adela-juliyanti.png');
assert.ok(fs.existsSync('public/images/upgrade-brand-ambassador.png'), 'gambar promo Upgrade Brand Ambassador tersimpan di public/images');
const plusSrc = read('src/pages/PlusPage.tsx');
const upgradeTitleIdx = plusSrc.indexOf('Jadi reseller, dapatkan harga terbaik');
const upgradeBannerIdx = plusSrc.indexOf('slot="upgrade_after_hero"');
const upgradeDescriptionIdx = plusSrc.indexOf('Pilih <b className="text-foreground">Plus</b>');
assert.ok(upgradeBannerIdx > upgradeTitleIdx && upgradeBannerIdx < upgradeDescriptionIdx, 'banner upgrade_after_hero berada tepat setelah teks hero dan sebelum deskripsi');
assert.match(plusSrc, /defaultBanner=\{DEFAULT_BA_UPGRADE_BANNER\}/, 'halaman Upgrade memakai gambar BA baru sebagai default');
const homeSrc = read('src/pages/HomePage.tsx');
const heroEndIdx = homeSrc.indexOf('</section>');
const afterHeroIdx = homeSrc.indexOf('slot="dashboard_after_hero"');
const topServiceIdx = homeSrc.indexOf('aria-labelledby="top-service-title"');
const beforeReviewsIdx = homeSrc.indexOf('slot="dashboard_before_reviews"');
const reviewsIdx = homeSrc.indexOf('<ReviewsSection />');
assert.ok(heroEndIdx > 0 && afterHeroIdx > heroEndIdx && afterHeroIdx < topServiceIdx, 'banner dashboard_after_hero berada setelah hero section dan sebelum modal Top Service');
assert.match(homeSrc, /defaultBanner=\{DEFAULT_BA_DASHBOARD_BANNER\}/, 'Dashboard memakai gambar BA Adela Juliyanti sebagai default');
assert.match(homeSrc, /frameless/, 'gambar BA tanpa background tampil tanpa kotak/background');
assert.ok(beforeReviewsIdx > afterHeroIdx && beforeReviewsIdx < reviewsIdx, 'banner dashboard_before_reviews berada sebelum ReviewsSection');

const overviewSrc = read('src/pages/OverviewPage.tsx');
const overviewBannerIdx = overviewSrc.indexOf('slot="overview_top"');
const statsGridIdx = overviewSrc.indexOf('Sisa Saldo Anda');
assert.ok(overviewBannerIdx > 0 && overviewBannerIdx < statsGridIdx, 'banner overview_top berada sebelum grid card data statistik');
const adminBaPage = read('src/pages/admin/AdminBrandAmbassadorPage.tsx');
assert.match(adminBaPage, /slot === 'overview_top' && !ambId/, 'banner Overview harus ditautkan ke pemilik Brand Ambassador');
assert.match(adminBaPage, /Pemilik Brand Ambassador/, 'modal Overview mengaitkan gambar dengan akun BA');
const ambassadorPage = read('src/pages/BrandAmbassadorPage.tsx');
assert.match(ambassadorPage, /data-ba-placements-card/, 'halaman BA menampilkan peta penempatan gambar');
assert.match(ambassadorPage, /slot === 'upgrade_after_hero'\) return DEFAULT_BA_UPGRADE_BANNER/, 'gambar Upgrade bawaan tercatat di halaman BA');
assert.match(ambassadorPage, /normalizedBanners\.map/, 'halaman BA merender tata letak gambar per slot');
assert.match(adminBaPage, /Tambah Komisi Manual/, 'admin dapat membuka formulir komisi manual');
assert.match(adminBaPage, /Nama Layanan/, 'form komisi manual meminta Nama Layanan');
assert.match(adminBaPage, /Tanggal Pemesanan/, 'form komisi manual meminta tanggal pemesanan');
assert.match(adminBaPage, /Komisi \(Rp\)/, 'form komisi manual meminta nilai komisi');

const adminData = read('php-api/admin_data.php');
assert.match(adminData, /\$reqRole === 'brand_ambassador'/, 'admin_data mendukung pilihan role brand_ambassador');
assert.match(adminData, /\$args\[\] = 'user'/, 'kolom users.role tetap disimpan sebagai user');
assert.match(adminData, /ba_set_ambassador_active\(\$conn, \$id, \$setBaActive\)/, 'status BA disimpan di tabel brand_ambassadors');
assert.match(adminData, /ba_ambassador_ids_map\(\$conn\)/, 'daftar user memuat peta BA aktif 1 query');
assert.match(adminData, /ba_credit_order_commission\(\$conn, \$ordRow\['order_id'\], \(int\)\$ordRow\['user_id'\]\)/);
assert.match(read('php-api/admin_notifications_lib.php'), /'\/admin\/brand-ambassador'/);

const authSrc = read('src/context/AuthContext.tsx');
assert.match(authSrc, /fetchBrandAmbassadorStatus/, 'AuthContext memuat status Brand Ambassador terpisah dari users.role');
assert.match(authSrc, /is_brand_ambassador/, 'User menyimpan flag is_brand_ambassador');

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
        export { default as PengaturanAkunPage } from './src/pages/PengaturanAkunPage';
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
        mock(/AvatarPicker$/, 'avatarpicker');
        mock(/Lanyard$/, 'lanyard');
        mock(/Reveal$/, 'reveal');
        mock(/AdminDataDot$/, 'dot');
        mock(/components\/Seo$/, 'seo');
        mock(/services\/panelApi$/, 'panel');
        mock(/services\/otp$/, 'otp');
        mock(/lib\/apiBase$/, 'apibase');
        mock(/lib\/tenant$/, 'apibase');
        b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({
          contents:
            a.path === 'auth' ? 'export const useAuth=()=>globalThis.__auth;'
            : a.path === 'settings' ? 'export const useSiteSettings=()=>({settings:{logoUrl:"/logo.png",brandName:"Boosteryuk",brandSuffix:".com"},tenant:null});'
            : a.path === 'notif' ? 'export const useAdminNotifications=()=>({unread:()=>false,markRead:()=>{}});'
            : a.path === 'avatar' ? 'export default function UserAvatar(){return null;}'
            : a.path === 'avatarpicker' ? 'export default function AvatarPicker(){return null;}'
            : a.path === 'lanyard' ? 'export default function Lanyard(){return null;}'
            : a.path === 'reveal' ? 'export default function Reveal({children}){return children;}'
            : a.path === 'dot' ? 'export default function AdminDataDot(){return null;}'
            : a.path === 'seo' ? 'export default function Seo(){return null;}'
            : a.path === 'otp' ? 'export const sendOtpEmail=async()=>({ok:true});export const genOtp=()=>"123456";export const otpVerifRateCheck=()=>({allowed:true});export const otpVerifRateRecord=()=>({blockedUntil:0});export const otpVerifRateStatus=()=>({blockedUntil:0});export const fmtCooldown=()=>"";'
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
    PengaturanAkunPage,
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

  /* 2a. SideMenu: Brand Ambassador tepat sebelum Profil & Pengaturan untuk user dengan fitur tambahan BA (meski role = 'user') & sudah dipindahkan keluar dari Pengaturan Akun */
  setChild(false);
  globalThis.__auth = { user: { id: 1, name: 'Normal', username: 'normal', email: 'n@x.id', role: 'user', is_brand_ambassador: false, balance: 0, token: 't' }, isAdmin: false, isBrandAmbassador: false, logout: () => {}, updateUser: async () => ({ ok: true }), refresh: async () => {} };
  await act(async () => {
    root = createRoot(host);
    root.render(h(MemoryRouter, { initialEntries: ['/'] }, h(SideMenu, { isOpen: true, onClose: () => {} })));
  });
  const modal = () => [...host.querySelectorAll('[data-by-side-panel]')].find((el) => el.className.includes('lg:hidden'));
  assert.equal(modal().querySelector('[data-menu-brand-ambassador]'), null, 'user biasa tidak melihat menu Brand Ambassador');

  globalThis.__auth = { user: { id: 2, name: 'Amba', username: 'amba', email: 'a@x.id', role: 'user', is_brand_ambassador: true, balance: 0, token: 't' }, isAdmin: false, isBrandAmbassador: true, logout: () => {}, updateUser: async () => ({ ok: true }), refresh: async () => {} };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/'] }, h(SideMenu, { isOpen: true, onClose: () => {} })));
  });
  const baBtn = modal().querySelector('[data-menu-brand-ambassador]');
  assert.ok(baBtn, 'user dengan fitur tambahan BA melihat menu Brand Ambassador di modal side menu');
  assert.ok(baBtn.nextElementSibling && baBtn.nextElementSibling.textContent.includes('Profil & Pengaturan'), 'menu Brand Ambassador tepat sebelum Profil & Pengaturan');

  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/profil'] }, h(PengaturanAkunPage, { embedded: true })));
  });
  assert.ok(!host.textContent.includes('Brand Ambassador'), 'menu Brand Ambassador sudah dipindahkan keluar dari Pengaturan Akun ke Side Menu');

  setChild(true);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/'] }, h(SideMenu, { isOpen: true, onClose: () => {} })));
  });
  assert.equal(modal().querySelector('[data-menu-brand-ambassador]'), null, 'child panel tidak menampilkan menu Brand Ambassador');
  assert.ok(!getAdminMenuItems(true).some((x) => x.id === 'brand-ambassador'), 'admin child panel tidak menampilkan Brand Ambassador');
  assert.ok(getAdminMenuItems(false).some((x) => x.id === 'brand-ambassador'), 'admin root menampilkan Brand Ambassador');

  /* 2b. AdminUsersPage: atur role ke Brand Ambassador -> tetap status User dengan fitur tambahan BA (tidak balik ke User biasa) */
  setChild(false);
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, body });
    if (body.action === 'users') {
      return new Response(JSON.stringify({
        ok: true,
        users: [{ id: 10, name: 'Budi', username: 'budi', email: 'budi@x.id', phone: '08123', has_phone: true, has_username: true, role: 'user', brand_ambassador: false, balance: 0, plus: false, has_plus: false, created_at: '2026-12-01 10:00:00', orders: 2, spend: 50000 }],
        total: 1, total_balance: 0, page: 1, per_page: 25,
      }));
    }
    if (body.action === 'user_update') {
      return new Response(JSON.stringify({
        ok: true,
        message: 'Data user tersimpan (status User dengan fitur tambahan Brand Ambassador).',
        user: { id: 10, name: 'Budi', username: 'budi', email: 'budi@x.id', phone: '08123', has_phone: true, has_username: true, role: 'user', brand_ambassador: Boolean(body.brand_ambassador), balance: 0, plus: false, has_plus: false, created_at: '2026-12-01 10:00:00', orders: 2, spend: 50000 },
      }));
    }
    return new Response(JSON.stringify({ ok: false }));
  };
  globalThis.__auth = { user: { id: 1, name: 'Admin', email: 'adm@x.id', role: 'admin', token: 't' }, isAdmin: true, isBrandAmbassador: false, logout: () => {}, refresh: async () => {} };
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
  assert.equal(updCall.body.role, 'brand_ambassador');
  assert.equal(updCall.body.brand_ambassador, true);
  assert.ok(host.textContent.includes('User') && host.textContent.includes('Brand Ambassador'), 'badge User + Brand Ambassador tampil bersama');
  // Buka ulang modal edit: pilihan harus tetap Brand Ambassador (tidak otomatis balik ke User).
  await click(host.querySelector('button[aria-label="Edit data budi@x.id"]'));
  assert.equal(host.querySelector('select').value, 'brand_ambassador', 'saat modal dibuka ulang tetap Brand Ambassador');
  await click(host.querySelector('button[aria-label="Tutup"]'));

  /* 2c. BrandAmbassadorPage: overview + card withdraw + tabel 3 kolom + letak gambar BA + resign BA (<3 bln disabled, >=3 bln enabled) */
  const baState = {
    summary: { joined_at: '2026-12-10 08:00:00', total_earned: 15000, withdrawn_proses: 0, withdrawn_sukses: 0, proses_count: 0, available: 15000, total_transactions: 2, commission_rate: 1, min_withdraw: 5000 },
    resign: { eligible: false, min_months: 3, joined_at: '2026-12-10 08:00:00', eligible_at: '2027-03-10 08:00:00', days_remaining: 84 },
    banners: [{
      slot: 'overview_top', page: 'Overview', label: 'Overview — Atas Sebelum Grid Statistik', description: 'Gambar promo Overview', installed: true, active: true,
      ambassador_user_id: 10, ambassador_name: 'Budi', ambassador_username: 'budi', image_url: '/images/overview-ba.png', is_data_url: false,
      link_url: '', alt_text: 'Promo BA di Overview', version: 'overview-ba-1', updated_at: '2026-12-16 09:00:00',
    }, {
      slot: 'upgrade_after_hero', page: 'Upgrade', label: 'Upgrade — Setelah Teks Hero', description: 'Gambar promo Upgrade', installed: true, active: true,
      ambassador_user_id: 10, ambassador_name: 'Budi', ambassador_username: 'budi', image_url: '/images/upgrade-brand-ambassador.png', is_data_url: false,
      link_url: '', alt_text: 'Promosi website SMM Panel Boosteryuk untuk reseller', version: 'upgrade-ba-1', updated_at: '2026-12-16 09:00:00',
    }],
    transactions: [
      { id: 1, created_at: '2026-12-12 09:00:00', service_name: 'Instagram Followers', commission: 10000 },
      { id: 2, created_at: '2026-12-13 11:00:00', service_name: 'TikTok Views', commission: 5000 },
    ],
    withdrawals: [],
  };
  let refreshed = 0;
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
    if (body.action === 'resign') {
      return new Response(JSON.stringify({ ok: true, message: 'Resign berhasil.', result: { role: 'user', deleted_commissions: 2, deleted_withdrawals: 1, deleted_banners: 1 } }));
    }
    return new Response(JSON.stringify({ ok: false }));
  };
  globalThis.__auth = {
    user: { id: 10, name: 'Budi', email: 'budi@x.id', role: 'brand_ambassador', token: 't' },
    isAdmin: false,
    isBrandAmbassador: true,
    logout: () => {},
    refresh: async () => { refreshed += 1; },
  };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/brand-ambassador'] }, h(BrandAmbassadorPage)));
  });
  await flush();

  const incomeCard = host.querySelector('[data-ba-income-card]');
  const wdBox = host.querySelector('[data-ba-withdraw-card]');
  const trxCard = host.querySelector('[data-ba-transactions-card]');
  const placementsCard = host.querySelector('[data-ba-placements-card]');
  const resignBtn = host.querySelector('[data-ba-resign-btn]');

  assert.ok(incomeCard && wdBox && trxCard && placementsCard && resignBtn, 'semua modal utama halaman BA tampil');
  assert.ok(!host.textContent.includes('%'), 'halaman Brand Ambassador tidak menyebutkan persentase komisi');
  const headers = [...trxCard.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  assert.deepEqual(headers, ['Tanggal Pemesanan', 'Nama Layanan', 'Komisi'], 'tabel data pesanan user hanya 3 kolom');
  assert.ok(placementsCard.textContent.includes('3 / 4 Terpasang'), 'status letak gambar BA menghitung Dashboard, Overview, Upgrade, dan gambar default');
  assert.ok(placementsCard.textContent.includes('Sebelum Modal Top Service'), 'label posisi Sebelum Modal Top Service tampil di halaman BA user');
  assert.ok(placementsCard.querySelector('img[src="/images/ba-adela-juliyanti.png"]'), 'preview gambar BA tanpa background tampil di data posisi gambar BA user');
  assert.ok(placementsCard.querySelector('[data-ba-placement-slot="overview_top"] img[src="/images/overview-ba.png"]'), 'gambar Overview yang ditautkan tampil pada peta letak gambar BA user');
  assert.ok(placementsCard.querySelector('[data-ba-placement-slot="upgrade_after_hero"] img[src="/images/upgrade-brand-ambassador.png"]'), 'gambar Upgrade yang ditautkan tampil pada peta letak gambar BA user');
  assert.equal(resignBtn.disabled, true, 'tombol Resign BA nonaktif sebelum 3 bulan');
  assert.ok(host.querySelector('[data-ba-resign-card]').textContent.includes('dihapus permanen'), 'peringatan hapus permanen tampil');

  // Withdraw via tombol Card Withdraw
  await click(host.querySelector('[data-ba-withdraw-btn]'));
  const dialog = host.querySelector('[role="dialog"]');
  assert.ok(dialog, 'klik tombol Card Withdraw membuka modal form Withdraw');
  assert.ok(dialog.querySelector('button.transaction-button'), 'form Withdraw memakai TransactionButton (tombol SMM)');
  await setInput(dialog.querySelector('input[placeholder="081234567890"]'), '081234567890');
  await setInput(dialog.querySelector('#ba-wd-amount'), '4000');
  await act(async () => {
    dialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  assert.ok(dialog.textContent.includes('Minimal withdraw'), 'nominal di bawah 5k ditolak');

  await setInput(dialog.querySelector('#ba-wd-amount'), '6000');
  await act(async () => {
    dialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  assert.equal(baCalls.find((c) => c.action === 'withdraw').amount, 6000);
  assert.ok(incomeCard.textContent.includes('9.000'), 'saldo tersedia berkurang setelah withdraw');

  // Resign BA >= 3 bulan: tombol aktif & konfirmasi memanggil action 'resign'
  baState.resign = { eligible: true, min_months: 3, joined_at: '2026-08-01 08:00:00', eligible_at: '2026-11-01 08:00:00', days_remaining: 0 };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/brand-ambassador'] }, h(BrandAmbassadorPage, { key: 'eligible' })));
  });
  await flush();
  const resignBtn2 = host.querySelector('[data-ba-resign-btn]');
  assert.equal(resignBtn2.disabled, false, 'tombol Resign BA aktif setelah >= 3 bulan');
  await click(resignBtn2);
  const resignDialog = host.querySelector('[role="dialog"]');
  assert.ok(resignDialog && resignDialog.textContent.includes('pendapatan komisi') && resignDialog.textContent.includes('foto promote'), 'modal konfirmasi resign menampilkan peringatan lengkap');
  await click([...resignDialog.querySelectorAll('button')].find((b) => b.textContent.includes('Ya, Resign Permanen')));
  await flush();
  assert.ok(baCalls.some((c) => c.action === 'resign'), 'konfirmasi mengirim action resign ke server');
  assert.equal(refreshed, 1, 'memanggil refresh() AuthContext setelah resign');

  /* 2d. AdminBrandAmbassadorPage: admin utama (bukan BA) tetap bisa mengelola komisi, withdraw, dan peta gambar */
  const adminCalls = [];
  const adminState = {
    ambassadors: [{ id: 10, name: 'Budi', username: 'budi', email: 'budi@x.id', joined_at: '2026-12-10 08:00:00', total_earned: 15000, withdrawn_proses: 6000, withdrawn_sukses: 0, available: 9000, total_transactions: 2 }],
    withdrawals: [{ id: 77, user_id: 10, user_name: 'Budi', username: 'budi', user_email: 'budi@x.id', method: 'dana', method_label: 'DANA', account_number: '081234567890', account_name: 'Budi', amount: 6000, status: 'proses', created_at: '2026-12-16 12:00:00', processed_at: null }],
    banners: [
      { slot: 'dashboard_after_hero', page: 'Dashboard', label: 'Dashboard — Setelah Hero Section', description: 'Setelah hero', installed: false, active: false, ambassador_user_id: null, ambassador_name: '', ambassador_username: null, image_url: '', is_data_url: false, link_url: '', alt_text: '', version: '', updated_at: null },
      { slot: 'dashboard_before_reviews', page: 'Dashboard', label: 'Dashboard — Sebelum Modal Kata Mereka', description: 'Sebelum ulasan', installed: false, active: false, ambassador_user_id: null, ambassador_name: '', ambassador_username: null, image_url: '', is_data_url: false, link_url: '', alt_text: '', version: '', updated_at: null },
      { slot: 'overview_top', page: 'Overview', label: 'Overview — Atas Sebelum Grid Statistik', description: 'Atas overview', installed: false, active: false, ambassador_user_id: null, ambassador_name: '', ambassador_username: null, image_url: '', is_data_url: false, link_url: '', alt_text: '', version: '', updated_at: null },
      { slot: 'upgrade_after_hero', page: 'Upgrade', label: 'Upgrade — Setelah Teks Hero', description: 'Setelah hero Upgrade', installed: false, active: false, ambassador_user_id: null, ambassador_name: '', ambassador_username: null, image_url: '', is_data_url: false, link_url: '', alt_text: '', version: '', updated_at: null },
    ],
    counts: { proses: 1, sukses: 0 },
    totals: { proses: 6000, sukses: 0 },
  };
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    adminCalls.push(body);
    if (body.action === 'admin_list') {
      return new Response(JSON.stringify({ ok: true, ...adminState }));
    }
    if (body.action === 'admin_manual_commission') {
      const amount = Number(body.commission);
      adminState.ambassadors[0].total_earned += amount;
      adminState.ambassadors[0].available += amount;
      adminState.ambassadors[0].total_transactions += 1;
      return new Response(JSON.stringify({
        ok: true,
        message: 'Komisi manual berhasil ditambahkan.',
        commission: { id: 99, created_at: body.trx_created_at, service_name: body.service_name, commission: amount },
        ambassadors: adminState.ambassadors,
      }));
    }
    if (body.action === 'admin_withdraw_status') {
      adminState.withdrawals[0].status = body.status;
      adminState.counts = body.status === 'sukses' ? { proses: 0, sukses: 1 } : { proses: 1, sukses: 0 };
      adminState.totals = body.status === 'sukses' ? { proses: 0, sukses: 6000 } : { proses: 6000, sukses: 0 };
      return new Response(JSON.stringify({ ok: true, message: 'Status diperbarui.', ...adminState }));
    }
    if (body.action === 'admin_banner_save') {
      const target = adminState.banners.find((b) => b.slot === body.slot);
      Object.assign(target, { installed: true, active: true, ambassador_user_id: body.ambassador_user_id, ambassador_name: 'Budi', image_url: body.image_data });
      return new Response(JSON.stringify({ ok: true, message: 'Banner tersimpan.', banner: target, banners: adminState.banners }));
    }
    return new Response(JSON.stringify({ ok: false }));
  };
  globalThis.__auth = { user: { id: 1, name: 'Admin', email: 'adm@x.id', role: 'admin', token: 't' }, isAdmin: true, isBrandAmbassador: false, logout: () => {}, refresh: async () => {} };
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/admin/brand-ambassador'] }, h(AdminBrandAmbassadorPage)));
  });
  await flush();

  const membersCard = host.querySelector('[data-admin-ba-members]');
  const wdCard = host.querySelector('[data-admin-ba-withdrawals]');
  const mapCard = host.querySelector('[data-admin-ba-map]');
  assert.ok(membersCard && wdCard && mapCard, 'tabel member, request withdraw, & peta posisi gambar BA tampil');
  assert.ok(mapCard.querySelector('[data-admin-ba-slot="dashboard_after_hero"]'));
  assert.ok(mapCard.querySelector('[data-admin-ba-slot="dashboard_before_reviews"]'));
  assert.ok(mapCard.querySelector('[data-admin-ba-slot="overview_top"]'));
  assert.ok(mapCard.querySelector('[data-admin-ba-slot="upgrade_after_hero"]'));
  assert.ok(host.querySelector('[data-admin-ba-add-commission]'), 'admin yang bukan BA tetap dapat membuka aksi tambah komisi manual');

  /* Komisi manual memakai tanggal, nama layanan, dan nominal yang sama dengan tabel user BA. */
  await click(host.querySelector('[data-admin-ba-add-commission]'));
  const manualDialog = host.querySelector('[data-admin-ba-manual-commission-modal]');
  assert.ok(manualDialog && manualDialog.textContent.includes('Tanggal Pemesanan') && manualDialog.textContent.includes('Nama Layanan') && manualDialog.textContent.includes('Komisi (Rp)'), 'modal komisi manual menampilkan semua kolom tabel BA');
  await setInput(manualDialog.querySelector('input[placeholder="Contoh: Instagram Followers Indonesia"]'), 'Manual Instagram Followers');
  await setInput(manualDialog.querySelector('input[placeholder="Contoh: 5000"]'), '2750');
  await act(async () => {
    manualDialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  const manualCall = adminCalls.find((call) => call.action === 'admin_manual_commission');
  assert.ok(manualCall, 'form mengirim action admin komisi manual');
  assert.equal(manualCall.ambassador_user_id, 10);
  assert.equal(manualCall.service_name, 'Manual Instagram Followers');
  assert.equal(manualCall.commission, 2750);
  assert.match(manualCall.trx_created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.ok(membersCard.textContent.includes('17.750'), 'total pendapatan ambassador diperbarui setelah komisi manual');
  assert.equal(host.querySelector('[data-admin-ba-manual-commission-modal]'), null, 'modal tertutup setelah komisi manual tersimpan');

  await click(mapCard.querySelector('[data-admin-ba-slot="dashboard_after_hero"]'));
  const mapModal = host.querySelector('[role="dialog"]');
  assert.ok(mapModal, 'klik slot di peta membuka modal editor gambar BA');
  await setInput(mapModal.querySelector('select'), '10');
  await setInput(mapModal.querySelector('input[placeholder="https://contoh.com/promo-ba.jpg"]'), 'https://boosteryuk.com/promo.jpg');
  await act(async () => {
    mapModal.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  const saveCall = adminCalls.find((c) => c.action === 'admin_banner_save');
  assert.ok(saveCall, 'menyimpan banner lewat action admin_banner_save');
  assert.equal(saveCall.slot, 'dashboard_after_hero');
  assert.equal(saveCall.ambassador_user_id, 10);
  assert.ok(mapCard.textContent.includes('2 / 4 Slot Terpasang'), 'counter slot peta posisi terupdate (Dashboard dan Upgrade bawaan)');

  await click(mapCard.querySelector('[data-admin-ba-slot="overview_top"]'));
  const overviewModal = host.querySelector('[role="dialog"]');
  assert.ok(overviewModal.textContent.includes('Wajib dipilih untuk slot Overview'), 'slot Overview menjelaskan tautan BA yang diperlukan');
  await act(async () => {
    overviewModal.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  assert.ok(overviewModal.textContent.includes('Pilih pemilik Brand Ambassador'), 'gambar Overview tidak disimpan tanpa pemilik BA');
  await setInput(overviewModal.querySelector('select'), '10');
  await setInput(overviewModal.querySelector('input[placeholder="https://contoh.com/promo-ba.jpg"]'), 'https://boosteryuk.com/overview-ba.jpg');
  await act(async () => {
    overviewModal.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  const overviewSaveCall = adminCalls.find((call) => call.action === 'admin_banner_save' && call.slot === 'overview_top');
  assert.ok(overviewSaveCall, 'slot gambar Overview disimpan melalui peta BA');
  assert.equal(overviewSaveCall.ambassador_user_id, 10, 'gambar Overview dihubungkan dengan akun BA terpilih');
  assert.ok(mapCard.textContent.includes('3 / 4 Slot Terpasang'), 'peta posisi BA menampilkan banner Overview yang sudah tersimpan');

  await click(mapCard.querySelector('[data-admin-ba-slot="upgrade_after_hero"]'));
  const upgradeModal = host.querySelector('[role="dialog"]');
  await setInput(upgradeModal.querySelector('select'), '10');
  await act(async () => {
    upgradeModal.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  });
  await flush();
  const upgradeSaveCall = adminCalls.find((call) => call.action === 'admin_banner_save' && call.slot === 'upgrade_after_hero');
  assert.ok(upgradeSaveCall, 'slot Upgrade disimpan melalui peta BA');
  assert.equal(upgradeSaveCall.ambassador_user_id, 10, 'gambar Upgrade dapat ditautkan dengan akun BA');
  assert.equal(upgradeSaveCall.image_data, '/images/upgrade-brand-ambassador.png', 'aset Upgrade bawaan disimpan tanpa unggah ulang file');
  assert.ok(mapCard.textContent.includes('3 / 4 Slot Terpasang'), 'peta posisi BA menghitung slot Upgrade');
} finally {
  try { act(() => { root?.unmount(); }); } catch { /* sudah unmount */ }
  fs.rmSync(dir, { recursive: true, force: true });
  dom.window.close();
}

console.log('PASS Brand Ambassador: admin dapat menambah komisi untuk BA tervalidasi; email komisi idempoten; peta, withdraw, dan resign.');
process.exit(0);
