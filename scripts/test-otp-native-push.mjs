// Uji card OTP Android memakai kode Firebase asli dengan plugin dan server tiruan.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com/otp-service' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.localStorage = dom.window.localStorage; globalThis.Event = dom.window.Event;
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
let permission = 'prompt', requested = 0, registerCount = 0, enabled = false, failEnable = false;
let fcm = 'native-token-' + 'x'.repeat(40), listeners = {}, calls = [];
globalThis.__nativeOtp = {
  check: async () => ({ receive: permission }),
  ask: async () => { requested++; return { receive: permission }; },
  listen: async (name, cb) => { listeners[name] = cb; },
  register: async () => { registerCount++; listeners.registration({ value: fcm }); },
};
globalThis.__nativeOtpUser = { user: { id: 7, token: 'session-a' } };
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body); calls.push({ url, body });
  if (url.endsWith('/otp_notifications.php')) {
    if (body.action === 'status') return Response.json({ ok: true, enabled });
    if (body.action === 'enable' && failEnable) return Response.json({ ok: false, message: 'Server belum siap.' }, { status: 503 });
    if (body.action === 'enable') enabled = true;
    if (body.action === 'disable') enabled = false;
    return Response.json({ ok: true });
  }
  if (url.endsWith('/push.php')) return Response.json({ ok: true });
  throw new Error('Endpoint tidak diharapkan');
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'otp-native-'));
let root, act;
try {
  const { outputFiles } = await build({
    stdin: { contents: "export {default as Card} from './src/components/OtpNotificationCard';export {refreshOtpNotifications} from './src/firebase';export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';", resolveDir: process.cwd() },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [{ name: 'tiruan-native', setup(b) {
      b.onResolve({filter:/^(firebase\/app|firebase\/messaging|@capacitor\/core|@capacitor\/push-notifications)$/}, a=>({path:a.path,namespace:'mock'}));
      b.onResolve({filter:/context\/(AuthContext|SiteSettingsContext)$/}, a=>({path:a.path.split('/').at(-1),namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'}, ({path:p})=>({contents:
        p==='@capacitor/core'?"export const Capacitor={getPlatform:()=> 'android',isNativePlatform:()=>true};":
        p==='@capacitor/push-notifications'?"export const PushNotifications={checkPermissions:()=>globalThis.__nativeOtp.check(),requestPermissions:()=>globalThis.__nativeOtp.ask(),addListener:(...a)=>globalThis.__nativeOtp.listen(...a),register:()=>globalThis.__nativeOtp.register(),createChannel:async()=>{},unregister:async()=>{}};":
        p==='firebase/app'?'export const initializeApp=()=>({});':
        p==='firebase/messaging'?"export const isSupported=async()=>{throw Error('Android tidak boleh memakai web push')};export const deleteToken=async()=>{},getMessaging=()=>({}),getToken=async()=>'',onMessage=()=>{};":
        p==='AuthContext'?'export const useAuth=()=>globalThis.__nativeOtpUser;':
        'export const useSiteSettings=()=>({settings:{logoUrl:"/logo.png"}});', resolveDir:process.cwd()}));
    }}],
  });
  const file=path.join(dir,'test.cjs');fs.writeFileSync(file,outputFiles[0].text);
  const m=require(file); act=m.act; localStorage.setItem('token','session-a');
  root=m.createRoot(document.getElementById('root')); await act(async()=>root.render(m.createElement(m.Card)));
  const button=()=>document.querySelector('[role=switch]');
  assert.equal(button().getAttribute('aria-checked'),'false'); assert.equal(button().disabled,false);
  assert.equal(requested,0,'izin tidak diminta sebelum pengguna menekan switch');
  permission='denied'; await act(async()=>button().click());
  assert.equal(button().getAttribute('aria-checked'),'false'); assert.match(document.body.textContent,/Izinkan notifikasi/);
  assert.equal(registerCount,0); assert(!calls.some(c=>c.body.action==='enable'));
  permission='granted'; failEnable=true; await act(async()=>button().click());
  assert.equal(button().getAttribute('aria-checked'),'false'); assert.match(document.body.textContent,/Server belum siap/);
  failEnable=false; calls=[]; await act(async()=>button().click());
  assert.equal(button().getAttribute('aria-checked'),'true');
  const registration=calls.find(c=>c.body.action==='enable'); assert(registration);
  assert.equal(registration.url,'https://boosteryuk.com/api/otp_notifications.php');
  assert.equal(registration.body.platform,'android'); assert.equal(registration.body.fcm_token,fcm);
  assert.match(registration.body.device_id,/^[a-f0-9]{64}$/); assert.equal(localStorage.getItem('by_push_enabled'),null,'OTP tidak mengaktifkan broadcast');
  calls=[]; fcm='rotated-token-'+ 'y'.repeat(40); listeners.registration({value:fcm});
  await new Promise(resolve=>setTimeout(resolve,20));
  assert(calls.some(c=>c.body.action==='refresh' && c.body.platform==='android' && c.body.fcm_token===fcm),'rotasi token ketika hanya OTP aktif diperbarui');
  assert(!calls.some(c=>c.url.endsWith('/push.php')),'preferensi broadcast tetap off');
  calls=[]; await act(async()=>button().click()); assert.equal(button().getAttribute('aria-checked'),'false');
  assert(calls.some(c=>c.body.action==='disable')); assert(!calls.some(c=>c.url.endsWith('/push.php')),'mematikan OTP tidak menghapus broadcast');
  calls=[]; await m.refreshOtpNotifications(); assert(calls.some(c=>c.body.action==='status')); assert(!calls.some(c=>c.body.action==='refresh'),'resume tidak mengaktifkan OTP yang mati');
  calls=[]; listeners.registration({value:'new-token-'+ 'z'.repeat(40)}); await new Promise(resolve=>setTimeout(resolve,20));
  assert(!enabled && !calls.some(c=>c.body.action==='enable'),'rotasi token tidak menghidupkan OTP yang sudah mati');
  console.log('PASS: switch OTP Android, izin, FCM native, token berganti, server gagal, dan preferensi terpisah.');
} finally { if(root) await act(async()=>root.unmount()); dom.window.close();fs.rmSync(dir,{recursive:true,force:true}); }
process.exit(0);
