// Halaman Overview harus menampilkan daftar layanan dari API SERVER 1 — dan bila API
// itu gagal (mis. /api/services.php belum terupload di hosting), Overview menampilkan
// sebabnya + tombol "Muat ulang", bukan diam-diam "Layanan belum tersedia."
//
// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-overview-server1.mjs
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
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Image = dom.window.Image;
localStorage.setItem('token', 'TOKEN-UJI');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
globalThis.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false });
globalThis.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe(el) { this.cb([{ isIntersecting: true, target: el }], this); } disconnect() {} unobserve() {} };
globalThis.requestAnimationFrame = () => 0;

const KATALOG = {
  ok: true, server: 1, count: 3, cached: false, stale: false,
  services: [
    { service: '101', name: 'Followers Instagram Real', category: 'Instagram', type: 'Default', rate: 1000, min: 50, max: 100000 },
    { service: '102', name: 'Likes TikTok', category: 'TikTok', type: 'Default', rate: 900, min: 10, max: 50000 },
    { service: '103', name: 'WhatsApp Group Members', category: 'WhatsApp', type: 'Default', rate: 1200, min: 10, max: 20000 },
  ],
};
const PESAN_GAGAL = 'Layanan Server 1 sedang tidak bisa dimuat: provider tidak menjawab (HTTP 0). Silakan coba lagi beberapa saat.';

const dir = mkdtempSync(path.join(tmpdir(), 'overview-s1-'));
let root;
try {
  const { outputFiles } = await build({
    stdin: { contents: `export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {MemoryRouter} from 'react-router-dom';export {default as Overview} from './src/pages/OverviewPage';`, resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    loader: { '.css': 'empty', '.png': 'dataurl', '.mp3': 'dataurl', '.webp': 'dataurl', '.jpg': 'dataurl', '.svg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [{ name: 'test-mocks', setup(b) {
      b.onResolve({ filter: /context\/AuthContext$/ }, () => ({ path: 'auth', namespace: 'mock' }));
      b.onResolve({ filter: /context\/SiteSettingsContext$/ }, () => ({ path: 'settings', namespace: 'mock' }));
      b.onResolve({ filter: /components\/Seo$/ }, () => ({ path: 'seo', namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => ({
        resolveDir: process.cwd(),
        contents: args.path === 'seo'
          ? 'export default function Seo(){return null;}'
          : args.path === 'settings'
            ? 'export const useSiteSettings=()=>({settings:{overviewTitle:"",overviewSubtitle:"",overviewMessage:"",infoItems:[],closedServers:[]}});'
            : 'export const useAuth=()=>({user:{id:7,token:"TOKEN-UJI",balance:50000},refresh:async()=>{}});',
      }));
    } }],
  });
  const file = path.join(dir, 'bundle.cjs');
  writeFileSync(file, outputFiles[0].text);
  const { createElement: h, act, createRoot, MemoryRouter, Overview } = require(file);

  /* ---- stub jaringan: stats + riwayat kosong, katalog Server 1 bisa diatur ---- */
  const panggilan = [];
  let mode = 'gagal';
  globalThis.fetch = async (url, options) => {
    panggilan.push(String(url));
    const u = String(url);
    if (u.includes('order_stats.php')) return new Response(JSON.stringify({ ok: true, stats: { bulanIni: 0, vps: 0, agen: 0 } }));
    if (u.includes('riwayat_pesanan.php')) return new Response(JSON.stringify({ ok: true, rows: [] }));
    if (u.includes('medanpedia_services.php')) return new Response(JSON.stringify({ ok: true, services: [] }));
    if (u.endsWith('/services.php')) {
      assert.equal(options.method, 'POST', 'katalog Server 1 diminta lewat POST');
      assert.equal(JSON.parse(options.body).server, 1, 'payload menyebut server 1');
      if (mode === 'gagal') return new Response(JSON.stringify({ ok: false, server: 1, message: PESAN_GAGAL }), { status: 503 });
      return new Response(JSON.stringify(KATALOG));
    }
    return new Response('{}');
  };

  const wadah = document.getElementById('root');
  await act(async () => { root = createRoot(wadah); root.render(h(MemoryRouter, null, h(Overview))); });

  /* ---- 1. Server 1 gagal -> sebabnya tampil di Overview ---- */
  assert.ok(panggilan.some((u) => u.endsWith('/services.php')), 'Overview memanggil /api/services.php');
  const gagal = document.querySelector('[data-layanan-gagal]');
  assert.ok(gagal !== null, 'penanda pesan gagal ada');
  assert.ok(gagal.textContent.includes('Layanan Server 1 sedang tidak bisa dimuat'), 'pesan dari services.php tampil apa adanya');
  assert.ok(!document.body.textContent.includes('Layanan belum tersedia.'), 'pesan umum "Layanan belum tersedia." tidak menutupi sebab kegagalan');
  assert.equal(document.querySelectorAll('#root li button[aria-label^="Pesan "]').length, 0, 'tidak ada baris layanan saat gagal');

  /* ---- 2. Tombol "Muat ulang" memanggil ulang API ---- */
  const tombol = document.querySelector('[data-muat-ulang-layanan]');
  assert.ok(tombol !== null, 'tombol muat ulang ada');
  assert.equal(tombol.textContent.trim(), 'Muat ulang');
  const sebelum = panggilan.filter((u) => u.endsWith('/services.php')).length;
  mode = 'ok';
  await act(async () => { tombol.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.equal(panggilan.filter((u) => u.endsWith('/services.php')).length, sebelum + 1, 'klik tombol benar-benar memanggil ulang API Server 1');

  /* ---- 3. Setelah berhasil -> daftar layanan Server 1 tampil, pesan gagal hilang ---- */
  assert.equal(document.querySelector('[data-layanan-gagal]'), null, 'pesan gagal hilang setelah berhasil');
  assert.equal(document.querySelector('[data-muat-ulang-layanan]'), null, 'tombol muat ulang hilang setelah berhasil');
  const nama = [...document.querySelectorAll('#root li button[aria-label^="Pesan "]')].map((b) => b.getAttribute('aria-label'));
  assert.equal(JSON.stringify(nama), JSON.stringify(['Pesan WhatsApp Group Members', 'Pesan Likes TikTok', 'Pesan Followers Instagram Real']), 'rekomendasi terisi dari katalog Server 1 (urut PLATFORMS: WhatsApp, TikTok, Instagram)');

  await act(async () => { root.unmount(); });
  console.log('PASS Overview + API Server 1: memanggil /api/services.php (POST, server 1), kegagalan ditampilkan apa adanya + tombol Muat ulang memanggil ulang API, dan setelah berhasil daftar rekomendasi terisi.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(0);
