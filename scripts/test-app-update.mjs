// Simulasi React dan plugin native; tidak menghubungi server rilis produksi.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-update-'));
let root, act, snapshot, calls, stateListener, removed = 0, fake = false, native = false, data, error = false;
const run = async () => await act(async () => { await Promise.resolve(); await new Promise(resolve => setTimeout(resolve, 10)); });
try {
  globalThis.updateMocks = {
    isNative: () => native, info: async () => ({ build: '1', version: '1.0.0' }),
    listen: async (name, listener) => { assert.equal(name, 'appStateChange'); stateListener = listener; return { remove: async () => { removed++; } }; },
    open: async ({ url }) => calls.push(['open', url]), fake: () => fake,
  };
  globalThis.fetch = async (url, options) => { calls.push(['fetch', url, options]); if (error) throw new Error('offline'); return Response.json(data); };
  const { outputFiles } = await build({ stdin: { contents: "export {UpdateProvider,useAppUpdate} from './src/UpdateProvider'; export {default as Modal} from './src/components/AppUpdateModal'; export {createElement,act} from 'react'; export {createRoot} from 'react-dom/client';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', plugins: [{ name: 'mocks', setup(b) {
    b.onResolve({ filter: /^@capacitor\/(core|app|browser)$/ }, args => ({ path: args.path, namespace: 'mock' }));
    b.onLoad({ filter: /^@capacitor\//, namespace: 'mock' }, args => ({ contents: args.path.endsWith('/core') ? 'export const Capacitor={isNativePlatform:()=>globalThis.updateMocks.isNative()};' : args.path.endsWith('/app') ? 'export const App={getInfo:()=>globalThis.updateMocks.info(),addListener:(...a)=>globalThis.updateMocks.listen(...a)};' : 'export const Browser={open:(...a)=>globalThis.updateMocks.open(...a)};' }));
    b.onResolve({ filter: /^\.\/updateConfig$/ }, () => ({ path: 'config', namespace: 'mock' }));
    b.onLoad({ filter: /^config$/, namespace: 'mock' }, () => ({ contents: "export default {VERSION_URL:'https://boosteryuk.com/app/version.json',DISMISS_KEY:'update_dismissed_code',get FAKE_UPDATE(){return globalThis.updateMocks.fake()}};" }));
  } }] });
  const filename = path.join(dir, 'test.cjs'); fs.writeFileSync(filename, outputFiles[0].text);
  const m = require(filename); act = m.act;
  const Reader = () => { snapshot = m.useAppUpdate(); return null; };
  const mount = async () => { root = m.createRoot(document.getElementById('root')); await act(async () => root.render(m.createElement(m.UpdateProvider, null, m.createElement(Reader), m.createElement(m.Modal)))); await run(); };
  const unmount = async () => { await act(async () => root.unmount()); root = null; };
  data = { versionCode: 2, versionName: '1.0.2', minVersionCode: 1, apkUrl: 'https://boosteryuk.com/app/app-release.apk', notes: 'Pesan tes' }; calls = [];
  await mount(); assert.equal(snapshot.updateAvailable, false); assert.equal(calls.length, 0); assert.equal(snapshot.installedVersionCode, 0); await unmount();
  native = true; await mount(); assert.equal(snapshot.updateAvailable, true); assert.equal(snapshot.versionCode, 2); assert.equal(snapshot.installedVersionCode, 1); assert.equal(snapshot.installedVersionName, '1.0.0');
  assert.match(calls[0][1], /^https:\/\/boosteryuk\.com\/app\/version\.json\?t=\d+$/); assert.equal(calls[0][2].cache, 'no-store'); assert.match(document.body.textContent, /Update aplikasi tersedia/);
  await act(async () => snapshot.openUpdate()); assert.deepEqual(calls.at(-1), ['open', data.apkUrl]);
  await act(async () => snapshot.dismiss()); assert.equal(snapshot.updateAvailable, false); assert.equal(localStorage.getItem('update_dismissed_code'), '2');
  await act(async () => snapshot.recheck()); assert.equal(snapshot.updateAvailable, false);
  data = { ...data, versionCode: 3, versionName: '1.0.3' }; await act(async () => stateListener({ isActive: true })); assert.equal(snapshot.updateAvailable, true);
  data = { ...data, minVersionCode: 2 }; localStorage.setItem('update_dismissed_code', '3'); await act(async () => snapshot.recheck()); assert.equal(snapshot.forced, true); assert.equal(snapshot.updateAvailable, true);
  await act(async () => snapshot.dismiss()); assert.equal(snapshot.updateAvailable, true); assert.equal([...document.querySelectorAll('button')].some(b => b.textContent === 'Nanti'), false);
  error = true; await act(async () => snapshot.recheck()); assert.equal(snapshot.checking, false); assert.equal(snapshot.updateAvailable, true); error = false;
  data = { ...data, apkUrl: 'https://evil.example/app.apk' }; await act(async () => snapshot.recheck()); assert.equal(snapshot.updateAvailable, true); assert.equal(snapshot.apkUrl, 'https://boosteryuk.com/app/app-release.apk');
  data = { ...data, apkUrl: 'https://boosteryuk.com/app/app-release.apk', versionCode: 1, minVersionCode: 1 }; await act(async () => snapshot.recheck()); assert.equal(snapshot.updateAvailable, false);
  await unmount(); assert.equal(removed, 1);
  native = false; fake = true; calls = []; await mount(); assert.equal(snapshot.updateAvailable, true); assert.equal(snapshot.versionName, '9.9.9'); assert.equal(calls.length, 0); await unmount();
  console.log('PASS: update browser, native, resume, dismiss, wajib, kegagalan diam, URL aman, listener dan mode uji.');
} finally { if (root) await act(async () => root.unmount()); dom.window.close(); fs.rmSync(dir, { recursive: true, force: true }); }
