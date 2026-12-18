// Uji penutupan banner, navigasi, tautan promo Upgrade, dan posisi banner di hero beranda.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const layoutSrc = fs.readFileSync('src/components/Layout.tsx', 'utf8');
const overviewSrc = fs.readFileSync('src/pages/OverviewPage.tsx', 'utf8');
const appDownloadSrc = fs.readFileSync('src/components/AppDownloadBanner.tsx', 'utf8');
const overviewImage = fs.readFileSync('public/images/overview-mulai-bisnis.png');
assert.ok(
  layoutSrc.includes("pathname !== '/' && !isOverview && showAppDownloadBanner"),
  'banner download tidak mengambil ruang layout Overview',
);
const promoImageIdx = overviewSrc.indexOf('src="/images/overview-mulai-bisnis.png"');
const promoLinkIdx = overviewSrc.lastIndexOf('<Link', promoImageIdx);
const promoLinkEndIdx = overviewSrc.indexOf('</Link>', promoImageIdx);
const statsGridIdx = overviewSrc.indexOf('Sisa Saldo Anda');
assert.ok(
  promoImageIdx > 0 && promoImageIdx < statsGridIdx,
  'gambar promo Overview berada sebelum grid card statistik',
);
assert.ok(
  promoLinkIdx > 0 &&
    overviewSrc.slice(promoLinkIdx, promoImageIdx).includes('to="/plus"') &&
    promoLinkEndIdx > promoImageIdx,
  'gambar promo dapat diklik menuju halaman Upgrade (/plus)',
);
const overlayIdx = overviewSrc.indexOf('className="absolute inset-x-0 top-0 z-30"');
assert.ok(
  overlayIdx > promoLinkEndIdx &&
    overlayIdx < statsGridIdx &&
    overviewSrc.includes('<AppDownloadBanner onClose={downloadBanner.closeAppDownloadBanner} overlay />'),
  'banner unduhan menimpa gambar tanpa membuat baris baru atau menangkap klik upgrade',
);
assert.match(appDownloadSrc, /overlay \? 'relative z-30'/, 'mode overlay pada banner memiliki lapisan di atas gambar');
assert.equal(overviewImage.readUInt32BE(16), 1500, 'lebar gambar promo sesuai file sumber');
assert.equal(overviewImage.readUInt32BE(20), 500, 'tinggi gambar promo sesuai file sumber');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.sessionStorage = dom.window.sessionStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
window.scrollTo = () => {};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'download-banner-'));
let root;
try {
  globalThis.nativeBannerTest = false;
  const { outputFiles } = await build({
    stdin: { contents: `
      export { createElement, act } from 'react';
      export { createRoot } from 'react-dom/client';
      export { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
      export { default as Layout } from './src/components/Layout';
      export { default as HomePage } from './src/pages/HomePage';
    `, resolveDir: process.cwd() },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
    define: { 'import.meta.env.VITE_SITE_URL': 'undefined' },
    loader: { '.css': 'empty' },
    plugins: [{ name: 'mock-komponen-lain', setup(b) {
      b.onResolve({ filter: /^@capacitor\/core$/ }, () => ({ path: 'capacitor', namespace: 'mock' }));
      b.onResolve({ filter: /(?:components\/|\.\/)(?:Header|PpobHeader|GuriVoiceSession|GuriVoiceBar|SideMenu|BottomNavbar|AuthLoadingModal|Footer|HeaderOrnament|SessionGuard|NexSpaceBanner|OrderReviewBanner|Seo|Reveal|AuthModal|GoogleMapsReviewColumns|ReviewsSection)$/ }, args => ({ path: args.path.split('/').pop(), namespace: 'mock' }));
      b.onResolve({ filter: /context\/(?:AuthContext|SiteSettingsContext|AdminNotificationsContext)$/ }, args => ({ path: args.path.split('/').pop(), namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, args => {
        let contents = 'export default () => null;';
        if (args.path === 'capacitor') contents = 'export const Capacitor = { isNativePlatform: () => globalThis.nativeBannerTest };';
        if (args.path === 'AuthContext') contents = 'export const useAuth = () => ({ user: globalThis.bannerUser, loading: globalThis.bannerLoading || false });';
        if (args.path === 'SiteSettingsContext') contents = "export const useSiteSettings = () => ({ settings: { logoUrl: '/logo.png' }, heroImageSrc: '', dashboardVideo: null });";
        if (args.path === 'AdminNotificationsContext') contents = 'export const AdminNotificationsProvider = ({children}) => children;';
        if (args.path === 'Reveal') contents = 'export default ({children}) => children;';
        if (args.path === 'GoogleMapsReviewColumns') contents = "export const OPEN_LOGIN_EVENT = 'test-login'; export const PENDING_ORDER_PATH_KEY = 'test-order'; export default () => null;";
        return { contents, loader: 'jsx' };
      });
    } }],
  });
  const filename = path.join(dir, 'test.cjs');
  fs.writeFileSync(filename, outputFiles[0].text);
  const { createElement: h, act, createRoot, MemoryRouter, Routes, Route, Link, Layout, HomePage } = require(filename);
  const mount = async (native) => {
    globalThis.nativeBannerTest = native;
    root = createRoot(document.getElementById('root'));
    await act(async () => root.render(h(MemoryRouter, { initialEntries: ['/'] },
      h(Routes, null, h(Route, { element: h(Layout) },
        h(Route, { index: true, element: h(HomePage) }),
        h(Route, { path: 'lain', element: h(Link, { to: '/' }, 'Beranda') }),
      )), h(Link, { to: '/lain' }, 'Halaman lain'))));
  };
  const findBanner = () => document.querySelector('button[aria-label="Tutup informasi unduhan aplikasi"]');
  const click = async (el) => { assert.ok(el); await act(async () => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))); };
  globalThis.bannerUser = null;
  await mount(false);
  assert.equal(findBanner(), null, 'pengunjung tidak melihat banner');
  await click([...document.querySelectorAll('a')].find(a => a.textContent === 'Halaman lain'));
  assert.equal(findBanner(), null, 'pengunjung tidak melihat banner di halaman lain');
  await act(async () => root.unmount());
  globalThis.bannerUser = { id: 7 };
  globalThis.bannerLoading = true;
  await mount(false);
  assert.equal(findBanner(), null, 'banner menunggu status login');
  await act(async () => root.unmount());
  globalThis.bannerLoading = false;
  await mount(false);
  const close = findBanner();
  assert.ok(close, 'banner website memiliki tombol silang berlabel');
  const hero = document.querySelector('section');
  assert.ok(hero.contains(close), 'banner beranda di atas latar hero, bukan layer putih terpisah');
  assert.equal(document.querySelectorAll('a[href="https://boosteryuk.com/app/app-release.apk"]').length, 1, 'tautan unduh mengarah ke APK resmi');
  assert.equal(document.querySelectorAll('a[href*="mediafire.com"]').length, 0, 'banner tidak lagi memakai MediaFire');
  await click([...document.querySelectorAll('a')].find(a => a.textContent === 'Halaman lain'));
  assert.ok(findBanner(), 'banner tampil di halaman lain');
  await click(findBanner());
  assert.equal(findBanner(), null, 'silang menutup banner');
  await click([...document.querySelectorAll('a')].find(a => a.textContent === 'Beranda'));
  assert.equal(findBanner(), null, 'banner tetap tertutup saat pindah halaman');
  assert.ok(!document.querySelector('.home-hero-container').className.includes('!pt-6'), 'ruang banner hilang saat ditutup');
  await act(async () => root.unmount());
  await mount(false);
  assert.ok(findBanner(), 'banner kembali tampil pada sesi halaman baru');
  await click(findBanner());
  assert.equal(findBanner(), null, 'silang di beranda juga menutup banner');
  assert.ok(!document.querySelector('.home-hero-container').className.includes('!pt-6'), 'hero kembali ke jarak semula saat banner beranda ditutup');
  await act(async () => root.unmount());
  await mount(true);
  assert.equal(findBanner(), null, 'banner tidak ditampilkan di aplikasi native');
  await act(async () => root.unmount()); root = null;
  console.log('PASS banner unduhan: silang, navigasi, latar hero, dan platform native');
} finally {
  if (root) root.unmount();
  fs.rmSync(dir, { recursive: true, force: true });
  dom.window.close();
}
