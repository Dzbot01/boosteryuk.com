// node scripts/test-snow-dark.mjs
// SnowCap (efek salju) dipasang pada 11 target & hanya aktif pada tema gelap.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. Komponen SnowCap sesuai dependensi user ---------- */
const cap = read('src/components/SnowCap.tsx');
for (const token of [
  "'use client'", 'export interface SnowCapProps', 'interface Piece', 'interface Flake',
  'const STEP = 2', 'const SIDE = 48', 'const RISE = 64', 'const FALL = 130',
  'const smooth =', 'const hash =', 'const fade =', 'const noise =',
  'getContext(\'2d\')', 'new Path2D()', 'ResizeObserver', 'IntersectionObserver',
  'prefers-reduced-motion', 'pointerenter', 'pointerleave', 'onClear',
  'export default SnowCap',
]) assert.ok(cap.includes(token), `SnowCap memuat ${token}`);

/* ---------- 2. SnowDark = dark-only ---------- */
const wrapper = read('src/components/SnowDark.tsx');
assert.match(wrapper, /useTheme\(\)/);
assert.ok(wrapper.includes('if (!enabled || !isDark) return <>{children}</>;'));

/* ---------- 3. 11 target terpasang ---------- */
const overview = read('src/pages/OverviewPage.tsx');
assert.match(overview, /<SnowDark key=\{s\.label\} block depth=\{9\} className="w-full">/, '1. grid card statistik overview');
assert.match(overview, /<SnowDark block depth=\{10\} className="w-full lg:col-start-1 lg:row-start-2">/, '3. card layanan rekomendasi overview');
assert.match(read('src/components/BottomNavbar.tsx'), /<SnowDark enabled=\{!inHeader\} block depth=\{9\} radius=\{999\} className="w-auto">/, '2. bottom navbar');
assert.match(read('src/components/SideMenu.tsx'), /<SnowDark block depth=\{8\} className="w-full">/, '4. card data user di side menu');

const buat = read('src/components/BuatPesananCard.tsx');
assert.match(buat, /<SnowDark block depth=\{8\} className="w-full">/, '5a. card panduan pemesanan mobile');
assert.match(buat, /<SnowDark block depth=\{9\} className="w-full">/, '5b. card panduan pemesanan desktop');
assert.match(buat, /<SnowDark block depth=\{11\} className="w-full">/, '6. card buat pesanan SMM');

assert.match(read('src/components/OtpNotificationCard.tsx'), /<SnowDark block depth=\{10\} className="mb-5 w-full">/, '7. card dapatkan notifikasi OTP');
const otp = read('src/pages/OrderOtpPage.tsx');
assert.match(otp, /<SnowDark depth=\{6\} radius=\{999\} trigger="none">/, '8. button buka penjelasan shadowban');
assert.match(otp, /<SnowDark block depth=\{11\} className="w-full">/, '9. card buat pesanan nomor OTP');

const deposit = read('src/pages/DepositPage.tsx');
assert.match(deposit, /<SnowDark block depth=\{12\} className="mt-5 w-full">/, '10. modal card channel pembayaran');
assert.match(deposit, /<SnowDark key=\{kanal\.code\} block depth=\{6\} className="w-full">/, '11. grid card channel pembayaran');

/* ---------- 4. Perilaku runtime: light vs dark ---------- */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snow-dark-'));
const themeStub = path.join(dir, 'theme-stub.js');
fs.writeFileSync(themeStub, `export let state = { isDark: false };
export function __setTheme(v) { state = { isDark: v }; }
export function useTheme() { return state; }
`);
const out = path.join(process.cwd(), '.tmp-snow-dark.mjs');
await build({
  entryPoints: ['src/components/SnowDark.tsx'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  outfile: out,
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  plugins: [
    { name: 'stub-theme', setup(b) { b.onResolve({ filter: /context\/ThemeContext$/ }, () => ({ path: themeStub, external: true })); } },
    { name: 'stub-cap', setup(b) {
      b.onResolve({ filter: /^\.\/SnowCap$/ }, () => ({ path: path.join(dir, 'cap-stub.js'), external: true }));
    } },
  ],
  logLevel: 'silent',
});
globalThis.__React = React;
fs.writeFileSync(path.join(dir, 'cap-stub.js'), `export default function SnowCap({ children }) {
  return globalThis.__React.createElement('div', { 'data-snow-active': 'true' }, children);
}
`);
const theme = await import(pathToFileURL(themeStub).href);
const { default: SnowDark } = await import(pathToFileURL(out).href);
const child = React.createElement('b', null, 'Kartu');

theme.__setTheme(false);
const light = renderToStaticMarkup(React.createElement(SnowDark, null, child));
assert.equal(light, '<b>Kartu</b>', 'tema terang: tanpa pembungkus salju');
theme.__setTheme(true);
const dark = renderToStaticMarkup(React.createElement(SnowDark, null, child));
assert.match(dark, /data-snow-active="true"/, 'tema gelap: salju aktif');
const disabled = renderToStaticMarkup(React.createElement(SnowDark, { enabled: false }, child));
assert.equal(disabled, '<b>Kartu</b>', 'enabled=false: salju dimatikan');

fs.rmSync(out, { force: true });
fs.rmSync(dir, { recursive: true, force: true });
console.log('PASS: SnowCap pada 11 target, aktif hanya pada tema gelap.');
