import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
const { outputFiles } = await build({
  stdin: { contents: "export {CustomSelect} from './src/components/CustomSelect'; export {brandForCategory,brandIconUrl} from './src/constants'; export {createElement,act} from 'react'; export {createRoot} from 'react-dom/client';", resolveDir: process.cwd() },
  bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
});
const context = { process, performance, queueMicrotask, module: { exports: {} }, exports: {}, console, window: dom.window,
  document: dom.window.document, navigator: dom.window.navigator, setTimeout, clearTimeout, IS_REACT_ACT_ENVIRONMENT: true,
  MessageChannel: class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; } };
vm.runInNewContext(outputFiles[0].text, context);
const { CustomSelect, brandForCategory, brandIconUrl, createElement: h, act, createRoot } = context.module.exports;
for (const name of ['Mobile Legend Squad Verified', 'Mobile Legends Squad Verified', 'mobile legend squad verified']) {
  const brand = brandForCategory(name);
  assert.equal(brand?.slug, 'mobile-legends', name);
  assert.equal(brandIconUrl(brand), '/brands/mobile-legends.png');
}
assert.equal(brandForCategory('Instagram Followers')?.slug, 'instagram');
assert.equal(brandForCategory('Telegram Channel')?.slug, 'telegram');
const image = fs.readFileSync('public/brands/mobile-legends.png');
assert.equal(image.readUInt32BE(16), 320); assert.ok(image.readUInt32BE(20) < 320, 'logo disesuaikan tanpa distorsi');
const root = createRoot(dom.window.document.getElementById('root'));
try {
  for (const server2Icons of [false, true]) {
    const props = { id: 'kategori', value: 'ml', options: [{ value: 'ml', label: 'Mobile Legend Squad Verified' }, { value: 'ig', label: 'Instagram Followers' }], showBrand: true, server2Icons, onChange() {} };
    await act(async () => root.render(h(CustomSelect, props)));
    const selected = dom.window.document.querySelector('#kategori img');
    assert.ok(selected?.src.endsWith('/brands/mobile-legends.png'), 'logo pada kategori terpilih');
    assert.match(selected.className, /w-8/); assert.match(selected.className, /object-contain/);
    await act(async () => dom.window.document.querySelector('#kategori').click());
    const row = dom.window.document.querySelector('[role="option"] img');
    assert.ok(row?.src.endsWith('/brands/mobile-legends.png'), 'logo pada daftar pilihan');
    assert.match(row.className, /w-8/);
    await act(async () => dom.window.document.querySelector('#kategori').click());
  }
} finally { await act(async () => root.unmount()); dom.window.close(); }
console.log('PASS ikon kategori Mobile Legend: aset lokal, proporsi, pilihan Server 1 dan Server 2.');
