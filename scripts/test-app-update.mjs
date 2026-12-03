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
let progressListener, removedProgress = 0, deleteError = 'File does not exist', failDownload = false, failOpen = false, waitingDownload = null;
const run = async () => await act(async () => { await Promise.resolve(); await new Promise(resolve => setTimeout(resolve, 10)); });
try {
  globalThis.updateMocks = {
    isNative: () => native, info: async () => ({ build: '1', version: '1.0.0' }),
    listen: async (name, listener) => { assert.equal(name, 'appStateChange'); stateListener = listener; return { remove: async () => { removed++; } }; },
    open: async ({ url }) => calls.push(['browser', url]), fake: () => fake,
    deleteFile: async opts => { calls.push(['delete', opts]); if (deleteError) throw new Error(deleteError); },
    progress: async (name, listener) => { assert.equal(name, 'progress'); progressListener = listener; calls.push(['listen']); return { remove: async () => { removedProgress++; calls.push(['remove']); } }; },
    download: async opts => { calls.push(['download', opts]); if (failDownload) throw new Error('offline'); if (waitingDownload) await waitingDownload; },
    uri: async opts => { calls.push(['uri', opts]); return { uri: 'file:///data/cache/update.apk' }; },
    fileOpen: async opts => { calls.push(['fileOpen', opts]); if (failOpen) throw new Error('installer gagal'); },
  };
  globalThis.fetch = async (url, options) => { calls.push(['fetch', url, options]); if (error) throw new Error('offline'); return Response.json(data); };
  const { outputFiles } = await build({ stdin: { contents: "export {UpdateProvider,useAppUpdate} from './src/UpdateProvider'; export {default as Modal} from './src/components/AppUpdateModal'; export {createElement,act} from 'react'; export {createRoot} from 'react-dom/client';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', plugins: [{ name: 'mocks', setup(b) {
    b.onResolve({ filter: /^@capacitor\/(core|app|browser|filesystem)$|^@capacitor-community\/file-opener$/ }, args => ({ path: args.path, namespace: 'mock' }));
    b.onLoad({ filter: /^@capacitor/, namespace: 'mock' }, args => ({ contents: args.path.endsWith('/core') ? "export const Capacitor={isNativePlatform:()=>globalThis.updateMocks.isNative(),getPlatform:()=>globalThis.updateMocks.isNative()?'android':'web'};" : args.path.endsWith('/app') ? 'export const App={getInfo:()=>globalThis.updateMocks.info(),addListener:(...a)=>globalThis.updateMocks.listen(...a)};' : args.path.endsWith('/browser') ? 'export const Browser={open:(...a)=>globalThis.updateMocks.open(...a)};' : args.path.endsWith('/filesystem') ? "export const Directory={Cache:'CACHE'};export const Filesystem={deleteFile:(...a)=>globalThis.updateMocks.deleteFile(...a),addListener:(...a)=>globalThis.updateMocks.progress(...a),downloadFile:(...a)=>globalThis.updateMocks.download(...a),getUri:(...a)=>globalThis.updateMocks.uri(...a)};" : 'export const FileOpener={open:(...a)=>globalThis.updateMocks.fileOpen(...a)};' }));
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
  let finishDownload; waitingDownload = new Promise(resolve => { finishDownload = resolve; });
  let downloadPromise;
  await act(async () => { downloadPromise = snapshot.openUpdate(); await new Promise(resolve => setTimeout(resolve, 10)); });
  assert.equal(snapshot.downloading, true); assert.equal(snapshot.progress, 0); assert.equal(snapshot.error, null);
  assert.deepEqual(calls.slice(1).map(c => c[0]), ['delete', 'listen', 'download']);
  assert.deepEqual(calls.at(-1)[1], { path: 'update.apk', directory: 'CACHE', url: data.apkUrl, progress: true, disableRedirects: true });
  await act(async () => { progressListener({ url: 'https://other.test/file', bytes: 9, contentLength: 10 }); }); assert.equal(snapshot.progress, 0);
  await act(async () => { progressListener({ url: data.apkUrl, bytes: 9, contentLength: 0 }); }); assert.equal(snapshot.progress, 0);
  await act(async () => { progressListener({ url: data.apkUrl, bytes: 50, contentLength: 100 }); }); assert.equal(snapshot.progress, 50); assert.match(document.body.textContent, /50%/);
  await act(async () => { progressListener({ url: data.apkUrl, bytes: 150, contentLength: 100 }); }); assert.equal(snapshot.progress, 100);
  await act(async () => { void snapshot.openUpdate(); snapshot.dismiss(); }); assert.equal(calls.filter(c => c[0] === 'download').length, 1); assert.equal(snapshot.updateAvailable, true);
  await act(async () => snapshot.recheck()); assert.equal(snapshot.downloading, true, 'pemeriksaan versi tidak menghapus status unduhan');
  await act(async () => { finishDownload(); await downloadPromise; }); waitingDownload = null;
  assert.equal(snapshot.downloading, false); assert.equal(snapshot.progress, 100); assert.equal(snapshot.error, null); assert.equal(removedProgress, 1);
  assert.deepEqual(calls.find(c => c[0] === 'fileOpen'), ['fileOpen', { filePath: 'file:///data/cache/update.apk', contentType: 'application/vnd.android.package-archive' }]);
  failDownload = true; await act(async () => snapshot.openUpdate()); assert.equal(snapshot.downloading, false); assert.match(snapshot.error, /Coba lagi/); assert.equal(removedProgress, 2);
  assert.match(document.body.textContent, /Buka di browser/); await act(async () => snapshot.openUpdateInBrowser()); assert.deepEqual(calls.at(-1), ['browser', data.apkUrl]);
  failDownload = false; failOpen = true; deleteError = null; await act(async () => snapshot.openUpdate()); assert.match(snapshot.error, /Coba lagi/); assert.equal(removedProgress, 3);
  failOpen = false; await act(async () => snapshot.openUpdate()); assert.equal(snapshot.error, null); assert.equal(snapshot.downloading, false); assert.equal(removedProgress, 4);
  deleteError = 'Unable to delete file'; const before = calls.filter(c => c[0] === 'download').length; await act(async () => snapshot.openUpdate()); assert.match(snapshot.error, /Coba lagi/); assert.equal(calls.filter(c => c[0] === 'download').length, before); deleteError = null;
  const listenProgress = globalThis.updateMocks.progress; globalThis.updateMocks.progress = async () => { throw new Error('listener gagal'); };
  await act(async () => snapshot.openUpdate()); assert.equal(snapshot.downloading, false); assert.match(snapshot.error, /Coba lagi/); assert.equal(calls.filter(c => c[0] === 'download').length, before);
  globalThis.updateMocks.progress = listenProgress;
  await act(async () => snapshot.dismiss()); assert.equal(snapshot.updateAvailable, false); assert.equal(localStorage.getItem('update_dismissed_code'), '2');
  await act(async () => snapshot.recheck()); assert.equal(snapshot.updateAvailable, false);
  data = { ...data, versionCode: 3, versionName: '1.0.3' }; await act(async () => stateListener({ isActive: true })); assert.equal(snapshot.updateAvailable, true);
  data = { ...data, minVersionCode: 2 }; localStorage.setItem('update_dismissed_code', '3'); await act(async () => snapshot.recheck()); assert.equal(snapshot.forced, true); assert.equal(snapshot.updateAvailable, true);
  await act(async () => snapshot.dismiss()); assert.equal(snapshot.updateAvailable, true); assert.equal([...document.querySelectorAll('button')].some(b => b.textContent === 'Nanti'), false);
  error = true; await act(async () => snapshot.recheck()); assert.equal(snapshot.checking, false); assert.equal(snapshot.updateAvailable, true); error = false;
  data = { ...data, apkUrl: 'https://evil.example/app.apk' }; await act(async () => snapshot.recheck()); assert.equal(snapshot.updateAvailable, true); assert.equal(snapshot.apkUrl, 'https://boosteryuk.com/app/app-release.apk');
  data = { ...data, apkUrl: 'https://boosteryuk.com/app/app-release.apk', versionCode: 1, minVersionCode: 1 }; await act(async () => snapshot.recheck()); assert.equal(snapshot.updateAvailable, false);
  await unmount(); assert.equal(removed, 1);
  localStorage.removeItem('update_dismissed_code'); data = { ...data, versionCode: 4, versionName: '1.0.4' }; calls = [];
  await mount(); waitingDownload = new Promise(resolve => { finishDownload = resolve; });
  await act(async () => { downloadPromise = snapshot.openUpdate(); await new Promise(resolve => setTimeout(resolve, 10)); });
  const beforeRemove = removedProgress; await unmount(); assert.equal(removedProgress, beforeRemove + 1, 'listener dilepas saat unmount');
  await act(async () => { finishDownload(); await downloadPromise; }); waitingDownload = null;
  assert(!calls.some(c => c[0] === 'fileOpen'), 'installer tidak dibuka setelah komponen dilepas');
  native = false; fake = true; calls = []; await mount(); assert.equal(snapshot.updateAvailable, true); assert.equal(snapshot.versionName, '9.9.9'); assert.equal(calls.length, 0); await unmount();
  console.log('PASS: update browser, native, resume, dismiss, wajib, kegagalan diam, URL aman, listener dan mode uji.');
} finally { if (root) await act(async () => root.unmount()); dom.window.close(); fs.rmSync(dir, { recursive: true, force: true }); }
