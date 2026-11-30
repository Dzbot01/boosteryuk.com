// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-settings-menu-desktop.mjs
// DESKTOP: ikon Pengaturan di header TIDAK membuka modal besar — klik menjatuhkan
// menu bar kecil vertikal berisi Bahasa (Indonesia/English) + Tema (Terang/Gelap).
// MOBILE: bottom navbar tetap membuka SettingsModal seperti sebelumnya.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. Statis: komponen menu bar ada & hanya dipakai di header ---------- */
assert.ok(fs.existsSync('src/components/SettingsMenu.tsx'), 'komponen menu bar desktop ada');
const sm = read('src/components/SettingsMenu.tsx');
assert.match(sm, /data-settings-menu="true"/, 'penanda menu bar');
assert.match(sm, /role="menu"/, 'semantik menu');
assert.match(sm, /w-\[224px\]/, 'menu bar kecil vertikal (lebar 224px)');
assert.match(sm, /absolute right-0 top-full/, 'menu jatuh tepat di bawah ikon pengaturan');
assert.match(sm, /data-settings-grup="bahasa"/, 'grup Bahasa');
assert.match(sm, /data-settings-grup="tema"/, 'grup Tema');
assert.match(sm, /\{ code: 'id', label: 'Indonesia', hint: 'ID' \}/, 'pilihan Indonesia');
assert.match(sm, /\{ code: 'en', label: 'English', hint: 'EN' \}/, 'pilihan English');
assert.match(sm, /data-bahasa=\{item\.code\}\n            onClick=\{\(\) => setLang\(item\.code\)\}/, 'klik bahasa memanggil setLang');
assert.match(sm, /data-tema=\{item\.id\}\n            onClick=\{\(\) => setTheme\(item\.id\)\}/, 'klik tema memanggil setTheme');
assert.match(sm, /event\.key === 'Escape'/, 'Esc menutup menu');
assert.match(sm, /target\.closest\('\[data-settings-toggle\]'\)/, 'klik ikon pengaturan sendiri ditangani toggle-nya');
assert.match(sm, /if \(!open\) return null;/, 'menu hanya dirender saat terbuka');
assert.ok(!sm.includes('navigate(') && !sm.includes('to="/profil"') && !sm.includes('to="/pengaturan-akun"'), 'menu ini bukan pengaturan akun user (tidak membuka halaman profil)');

const nav = read('src/components/BottomNavbar.tsx');
assert.match(nav, /import SettingsMenu from '\.\/SettingsMenu';/, 'BottomNavbar memakai menu bar');
assert.match(nav, /\{key === 'settings' && inHeader && \(\n\s+<SettingsMenu open=\{showSettingsMenu\} onClose=\{\(\) => setShowSettingsMenu\(false\)\} \/>\n\s+\)\}/, 'menu bar hanya untuk penempatan header (desktop)');
assert.match(nav, /if \(inHeader\) \{ setShowSettingsMenu\(\(v\) => !v\); return; \}/, 'header: klik Pengaturan = toggle menu bar, bukan modal');
assert.match(nav, /<SettingsModal isOpen=\{showSettings\} onClose=\{\(\) => setShowSettings\(false\)\} \/>/, 'mobile tetap memakai SettingsModal');
assert.match(nav, /data-navigation-controls=\{placement\} className=\{inHeader \? 'hidden lg:block'/, 'kontrol header hanya tampil di desktop');
assert.match(nav, /useEffect\(\(\) => \{ setShowSettingsMenu\(false\); setShowSettings\(false\); setShowFAQ\(false\); \}, \[pathname\]\);/, 'pindah halaman menutup menu bar');

/* ---------- 2. Perilaku: render BottomNavbar di jsdom ---------- */
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
// Bundle berjalan di Node: sediakan global DOM yang dipakai komponen (instanceof Element/Node).
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.matchMedia = dom.window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-menu-'));
let root = null;
try {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { default as BottomNavbar } from './src/components/BottomNavbar';export { createElement as h, act } from 'react';export { createRoot } from 'react-dom/client';export { MemoryRouter } from 'react-router-dom';`,
      resolveDir: process.cwd(),
    },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    loader: { '.css': 'empty', '.png': 'dataurl', '.mp3': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"development"', __MUSIC_URL__: '"/m.mp3"' },
    plugins: [{
      name: 'mocks',
      setup(b) {
        const mock = (filter, name) => b.onResolve({ filter }, () => ({ path: name, namespace: 'mock' }));
        /* Filter memakai nama file (bukan folder) karena BottomNavbar mengimpor
           saudara sekandungnya dengan path relatif './SettingsModal' dsb. */
        mock(/AuthContext$/, 'auth');
        mock(/MusicContext$/, 'music');
        mock(/SiteSettingsContext$/, 'settings');
        mock(/UserAvatar$/, 'avatar');
        mock(/FAQModal$/, 'faq');
        mock(/SettingsModal$/, 'modal');
        mock(/ThemeContext$/, 'theme');
        mock(/i18n$/, 'lang');
        b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ contents:
          a.path === 'auth' ? 'export const useAuth=()=>({user:null,isAdmin:false,login:async()=>{}});'
          : a.path === 'music' ? 'export const useMusic=()=>({playing:false,toggle:()=>{},showTooltip:false});'
          : a.path === 'settings' ? 'export const useSiteSettings=()=>({tenant:null,settings:{}});'
          : a.path === 'avatar' ? 'export default function UserAvatar(){return null;}'
          : a.path === 'faq' ? 'export default function FAQModal(){return null;}'
          : a.path === 'modal' ? 'export default function SettingsModal({isOpen}){return isOpen?createElement("div",{"data-settings-modal":"true"}):null;}import {createElement} from "react";'
          : a.path === 'theme' ? 'export const useTheme=()=>globalThis.__theme;'
          : 'export const useLang=()=>globalThis.__lang;export const translateText=(t)=>null;',
          resolveDir: process.cwd() }));
      },
    }],
  });
  const file = path.join(dir, 'bundle.cjs');
  fs.writeFileSync(file, outputFiles[0].text);
  const { BottomNavbar, h, act, createRoot, MemoryRouter } = require(file);

  const log = [];
  globalThis.__theme = { theme: 'light', setTheme: (t) => log.push(['tema', t]) };
  globalThis.__lang = { lang: 'id', setLang: (l) => log.push(['bahasa', l]) };

  const host = document.createElement('div');
  document.body.appendChild(host);
  const renderNav = async (placement) => {
    act(() => { root = createRoot(host); root.render(h(MemoryRouter, null, h(BottomNavbar, { placement }))); });
    await act(async () => {});
  };
  const menu = () => host.querySelector('[data-settings-menu]');
  // SettingsModal dirender lewat createPortal ke document.body (bukan di dalam host).
  const modal = () => document.body.querySelector('[data-settings-modal]');
  const toggle = () => host.querySelector('[data-settings-toggle="true"]');

  /* --- 2a. DESKTOP (placement header): klik ikon → menu bar Bahasa + Tema --- */
  await renderNav('header');
  assert.ok(toggle(), 'ikon Pengaturan ada di header');
  assert.equal(toggle().getAttribute('aria-haspopup'), 'menu', 'ikon mengumumkan menu bar');
  assert.equal(toggle().getAttribute('aria-expanded'), 'false', 'menu tertutup sebelum diklik');
  assert.equal(menu(), null, 'belum diklik → tidak ada menu bar');
  assert.equal(modal(), null, 'header TIDAK membuka modal besar');

  act(() => { toggle().dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.equal(toggle().getAttribute('aria-expanded'), 'true', 'menu terbuka sesudah klik');
  assert.ok(menu(), 'menu bar vertikal muncul');
  assert.equal(menu().getAttribute('role'), 'menu');
  assert.equal(modal(), null, 'menu bar bukan modal');
  assert.equal(host.querySelectorAll('[data-settings-grup]').length, 2, 'dua grup: Bahasa & Tema');
  assert.ok(host.querySelector('[data-settings-grup="bahasa"]'), 'judul grup Bahasa');
  assert.ok(host.querySelector('[data-settings-grup="tema"]'), 'judul grup Tema');
  assert.deepEqual(
    [...host.querySelectorAll('[data-bahasa]')].map((b) => `${b.getAttribute('data-bahasa')}=${b.getAttribute('aria-checked')}`),
    ['id=true', 'en=false'], 'pilihan bahasa menandai yang aktif',
  );
  assert.deepEqual(
    [...host.querySelectorAll('[data-tema]')].map((b) => `${b.getAttribute('data-tema')}=${b.getAttribute('aria-checked')}`),
    ['light=true', 'dark=false'], 'pilihan tema menandai yang aktif',
  );
  assert.equal([...host.querySelectorAll('[data-bahasa]')].map((b) => b.textContent).join(' | '), 'IDIndonesia | ENEnglish', 'label bahasa terbaca');
  assert.equal([...host.querySelectorAll('[data-tema]')].map((b) => b.textContent).join(' | '), 'Terang | Gelap', 'label tema terbaca');

  /* --- 2b. Klik pilihan langsung diterapkan (tanpa tombol Simpan) --- */
  act(() => { host.querySelector('[data-bahasa="en"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  act(() => { host.querySelector('[data-tema="dark"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.deepEqual(log, [['bahasa', 'en'], ['tema', 'dark']], 'klik pilihan langsung memanggil setLang/setTheme');

  /* --- 2c. Esc menutup menu --- */
  act(() => { window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(menu(), null, 'Esc menutup menu bar');
  assert.equal(toggle().getAttribute('aria-expanded'), 'false', 'aria-expanded ikut tertutup');

  /* --- 2d. Klik di luar menutup menu --- */
  act(() => { toggle().dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.ok(menu(), 'menu dibuka lagi');
  act(() => { document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })); });
  assert.equal(menu(), null, 'klik di luar menu menutupnya');

  /* --- 2e. MOBILE (placement bottom): tetap SettingsModal, tanpa menu bar --- */
  act(() => { root.unmount(); });
  await renderNav('bottom');
  assert.ok(toggle(), 'ikon Pengaturan ada di bottom navbar');
  assert.equal(toggle().getAttribute('aria-haspopup'), null, 'mobile tidak mengumumkan menu bar');
  act(() => { toggle().dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.ok(modal(), 'mobile membuka SettingsModal seperti sebelumnya');
  assert.equal(menu(), null, 'mobile TIDAK menjatuhkan menu bar desktop');
} finally {
  try { act(() => { root?.unmount(); }); } catch { /* sudah unmount */ }
  fs.rmSync(dir, { recursive: true, force: true });
  dom.window.close();
}

console.log('PASS menu pengaturan desktop: ikon Pengaturan di header menjatuhkan menu bar vertikal kecil (Bahasa Indonesia/English + Tema Terang/Gelap) yang langsung diterapkan, ditutup oleh Esc/klik luar/pindah halaman; bottom navbar mobile tetap memakai SettingsModal.');
process.exit(0); // layanan esbuild menahan event loop bila proses dibiarkan hidup.
