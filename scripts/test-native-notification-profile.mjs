// Uji pilihan pertama dan izin native dengan plugin/Firebase tiruan.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage; globalThis.Event = dom.window.Event;
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
let permission = 'prompt', listener, failRegister = false, requests = [], alerts = [], platform = 'android';
globalThis.alert = message => alerts.push(message);
globalThis.notifMocks = {
  platform: () => platform,
  check: async () => ({ receive: permission }),
  ask: async () => { permission = 'granted'; return { receive: permission }; },
  listen: async (name, cb) => { if (name === 'registration') listener = cb; },
  register: async () => listener({ value: 'x'.repeat(60) }),
};
globalThis.fetch = async (url, init) => {
  requests.push(JSON.parse(init.body));
  if (failRegister && requests.at(-1).action === 'register') return Response.json({ ok: false, message: 'Registrasi gagal' }, { status: 503 });
  return Response.json({ ok: true });
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-notif-'));
let root, act;
try {
  const { outputFiles } = await build({ stdin: { contents: "export {default as Page} from './src/pages/ProfilPage';export {pushEnabled,refreshPushRegistration} from './src/firebase';export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', plugins: [{ name: 'mocks', setup(b) {
    b.onResolve({ filter: /^(firebase\/app|firebase\/messaging|@capacitor\/core|@capacitor\/push-notifications|react-router-dom)$/ }, args => ({ path: args.path, namespace: 'mock' }));
    b.onResolve({ filter: /\/(AvatarPicker|OwnedTitles|TikTokAnalytics|Seo|UserAvatar|PengaturanAkunPage|AuthContext|OrderHistoryContext|apiBase|constants)$/ }, args => ({ path: args.path.split('/').at(-1), namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, args => {
      const a = args.path;
      let contents = "import {createElement} from 'react';export default ({children})=>createElement('div',null,children);";
      if (a === '@capacitor/core') contents = "export const Capacitor={getPlatform:()=>globalThis.notifMocks.platform(),isNativePlatform:()=>globalThis.notifMocks.platform()==='android'};";
      if (a === '@capacitor/push-notifications') contents = "export const PushNotifications={checkPermissions:()=>globalThis.notifMocks.check(),requestPermissions:()=>globalThis.notifMocks.ask(),addListener:(...a)=>globalThis.notifMocks.listen(...a),register:()=>globalThis.notifMocks.register(),unregister:async()=>{},createChannel:async()=>{}};";
      if (a === 'firebase/app') contents = 'export const initializeApp=()=>({});';
      if (a === 'firebase/messaging') contents = 'export const deleteToken=async()=>{},getMessaging=()=>({}),getToken=async()=>"token",isSupported=async()=>true,onMessage=()=>{};';
      if (a === 'react-router-dom') contents = "import {createElement} from 'react';export const Link=({children})=>createElement('a',null,children);export const useLocation=()=>({hash:''});";
      if (a === 'AuthContext') contents = 'export const useAuth=()=>({user:{id:12,name:"Tester",username:"test",balance:0},logout:()=>{}});';
      if (a === 'OrderHistoryContext') contents = 'export const useOrderHistory=()=>({orders:[]});';
      if (a === 'apiBase') contents = "export const MAIN_API='https://boosteryuk.com/api';export const IS_CHILD_PANEL=false;";
      if (a === 'constants') contents = 'export const formatRupiah=x=>String(x);';
      return { contents, resolveDir: process.cwd() };
    });
  } }] });
  const filename = path.join(dir, 'test.cjs'); fs.writeFileSync(filename, outputFiles[0].text);
  const m = require(filename); act = m.act;
  localStorage.setItem('token', 'test-session');
  assert.equal(m.pushEnabled(), false, 'Android default off');
  const mount = async () => { root = m.createRoot(document.getElementById('root')); await act(async () => root.render(m.createElement(m.Page))); };
  const unmount = async () => { await act(async () => root.unmount()); root = null; };
  const button = text => [...document.querySelectorAll('button')].find(x => x.textContent.trim() === text);
  await mount(); assert(button('Aktifkan notifikasi')); assert(button('Lewati')); assert.equal(document.querySelector('[role=switch]').getAttribute('aria-checked'), 'false');
  failRegister = true; await act(async () => button('Aktifkan notifikasi').click()); assert.equal(m.pushEnabled(), false); assert(button('Aktifkan notifikasi'), 'tombol tetap ada jika registrasi gagal walau izin sistem granted'); assert(alerts.includes('Registrasi gagal'));
  failRegister = false; await act(async () => button('Aktifkan notifikasi').click()); assert.equal(m.pushEnabled(), true); assert.equal(localStorage.getItem('by_push_prompt_12'), '1'); assert.equal(document.querySelector('[role=dialog]'), null);
  assert(requests.some(r => r.action === 'register')); await unmount(); await mount(); assert.equal(document.querySelector('[role=dialog]'), null); await unmount();
  localStorage.removeItem('by_push_enabled'); localStorage.removeItem('by_push_prompt_12'); permission = 'prompt'; await mount(); await act(async () => button('Lewati').click()); assert.equal(m.pushEnabled(), false); await unmount(); await mount(); assert.equal(document.querySelector('[role=dialog]'), null); await unmount();
  localStorage.removeItem('by_push_enabled'); localStorage.setItem('by_push_device', 'a'.repeat(64)); requests = []; await m.refreshPushRegistration(); assert(requests.some(r => r.action === 'remove'), 'registrasi default lama dibersihkan');
  localStorage.setItem('by_push_enabled', '1'); requests = []; await m.refreshPushRegistration(); assert(!requests.some(r => r.action === 'remove'), 'pilihan aktif yang tersimpan dihormati');
  platform = 'web'; localStorage.removeItem('by_push_enabled'); assert.equal(m.pushEnabled(), true, 'default website tidak berubah');
  console.log('PASS: default off native, pilihan pertama/lewati, izin gagal/ulang, registrasi lama dan preferensi tersimpan.');
} finally { if (root) await act(async () => root.unmount()); dom.window.close(); fs.rmSync(dir, { recursive: true, force: true }); }
