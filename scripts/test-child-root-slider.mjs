// NODE_PATH=/tmp/otp-test-deps/node_modules node scripts/test-child-root-slider.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url); const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://toko.boosteryuk.com/layanan' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
const oldFetch = globalThis.fetch; const dir = mkdtempSync(path.join(tmpdir(), 'child-slider-')); let root, act;
try {
  const bundle = await build({ stdin: { contents: `export {createElement,act} from 'react'; export {createRoot} from 'react-dom/client'; export {SiteSettingsProvider,useSiteSettings} from './src/context/SiteSettingsContext'; export {useSlides} from './src/lib/useSlides';`, resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', define: { __MUSIC_URL__: '"/music.mp3"' }, plugins: [{ name: 'panel', setup(b) {
    b.onResolve({ filter: /lib\/(apiBase|tenant)$/ }, args => ({ path: args.path.split('/').pop(), namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: args.path === 'apiBase' ? 'export const IS_CHILD_PANEL=true;export const MAIN_API="https://toko.boosteryuk.com/api";' : 'export const loadTenant=async()=>globalThis.testTenant;export const tenantAssetUrl=(t,ref)=>!ref?"":ref.startsWith("cpasset:")?"https://toko.boosteryuk.com/api/child_panel.php?asset="+t.id+"-"+ref.split(":")[1]+"&v="+ref.split(":")[2]:ref.startsWith("https://")?ref:"";' }));
  } }] });
  writeFileSync(path.join(dir, 'bundle.cjs'), bundle.outputFiles[0].text);
  const b = require(path.join(dir, 'bundle.cjs')); act = b.act;
  let result, requests = [];
  const Consumer = () => { result = { slides: b.useSlides(), settings: b.useSiteSettings() }; return null; };
  const mount = async (tenant, refs, cached) => {
    globalThis.testTenant = tenant; localStorage.clear(); if (cached) localStorage.setItem("boosteryuk-site-settings", JSON.stringify({ rootSlideImages: cached })); requests = [];
    globalThis.fetch = async (url) => { requests.push(String(url)); return { json: async () => ({ ok: true, settings: { rootSlideImages: refs } }) }; };
    root = b.createRoot(document.getElementById('root'));
    await act(async () => { root.render(b.createElement(b.SiteSettingsProvider, null, b.createElement(Consumer))); await new Promise(setImmediate); });
  };
  const close = async () => { await act(async () => root.unmount()); root = null; };
  const refs = ['asset:slide:0:aaa', '', 'asset:slide:2:bbb', '', 'asset:slide:4:ccc', 'asset:slide:5:ddd'];
  await mount({ id: 77, config: { slides: [] } }, refs);
  assert.equal(result.slides.length, 5); assert.match(result.slides[0].url, /toko\.boosteryuk\.com\/api\/site_settings\.php\?asset=slide&index=0&v=aaa/); assert.match(result.slides[3].url, /index=4&v=ccc/); assert.match(requests[0], /toko\.boosteryuk\.com\/api\/site_settings\.php/);
  assert.equal((await result.settings.saveRootSlide(3, null)).ok, false, 'panel tidak boleh mengubah slider root');
  await close(); await mount({ id: 77, config: { slides: [{ image: 'cpasset:slide0:123', title: 'Panel', subtitle: '' }] } }, refs);
  assert.equal(result.slides.length, 1); assert.equal(result.slides[0].title, 'Panel'); assert.match(result.slides[0].url, /child_panel\.php\?asset=77-slide0/);
  await close(); await mount({ id: 77, config: { slides: [{ image: 'tidak-valid', title: 'rusak', subtitle: '' }] } }, refs);
  assert.equal(result.slides.length, 5, 'slider panel tidak valid tidak menghilangkan fallback root');
  await close(); await mount({ id: 77, config: { slides: [] } }, ['asset:slide:0:fff', '', '']);
  assert.equal(result.slides.length, 3); assert.match(result.slides[0].url, /v=fff/, 'kunjungan baru mengambil versi root terbaru');
  await close(); await mount({ id: 77, config: { slides: [] } }, [], refs);
  assert.equal(result.slides.length, 3, 'respons kosong menggantikan cache lama dan kembali ke tiga gambar bawaan');
  console.log('PASS: child mewarisi perubahan root hingga enam, slider panel override, ref invalid dan root kosong fallback aman.');
} finally { if (root) await act(async () => root.unmount()); globalThis.fetch = oldFetch; dom.window.close(); rmSync(dir, { recursive: true, force: true }); }
