// Pengujian UI, kontrak privasi, dan cron dengan PHP/Firebase tiruan.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { build } from 'esbuild';
import { runOtpNotifications } from '../worker/app-api-proxy.js';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const parser = new (require('php-parser'))({ parser: { php7: true } });
const read = p => fs.readFileSync(p, 'utf8');
for (const file of ['php-api/otp.php', 'php-api/otp_notification_lib.php', 'php-api/otp_notifications.php']) parser.parseCode(read(file), file);
const otp = read('php-api/otp.php'), api = read('php-api/otp_notifications.php'), lib = read('php-api/otp_notification_lib.php');
assert.match(otp, /begin_transaction\(\)[\s\S]*otp_notification_event\(\$conn, \$o\)[\s\S]*commit\(\)/);
assert.match(otp, /WHERE id = \? AND status = 'menunggu'/);
assert.match(api, /hash_equals\(\$key, \$supplied\)/);
assert.match(api, /d\.user_id=o\.user_id AND d\.tenant_id=COALESCE\(o\.child_panel_id,0\)/);
assert.match(api, /d\.enabled_at <= e\.occurred_at/);
assert.match(api, /GET_LOCK\('boosteryuk_otp_notification_tick'/);
assert.match(api, /if \(\$code !== ''\) otp_complete/);
assert.doesNotMatch(api, /otp_refund\s*\(/);
assert.match(lib, /UNIQUE KEY uniq_order \(order_id\)/);
assert.match(lib, /UNIQUE KEY uniq_recipient \(event_id, device_id\)/);
assert.match(read('wrangler.jsonc'), /"crons":\s*\["\* \* \* \* \*"\]/);

// Worker menjalankan OAuth dan FCM tiruan, bukan endpoint produksi.
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const key = 'a'.repeat(64), lease = 'b'.repeat(32), hash = 'c'.repeat(64), fcm = 'device-token-' + 'x'.repeat(40);
const account = { type: 'service_account', project_id: 'boosteryuk', client_email: 'test@boosteryuk.iam.gserviceaccount.com', private_key: pair.privateKey.export({type:'pkcs8',format:'pem'}).toString() };
const env = { PUSH_GATEWAY_KEY:key, FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify(account) };
const ctx = { waitUntil() {} };
const realFetch = globalThis.fetch;
let calls = [], mode = 'sent';
globalThis.fetch = async (url, init) => {
  calls.push({ url, init });
  if (url === 'https://boosteryuk.com/api/otp_notifications.php') {
    assert.equal(init.headers.get('X-Push-Gateway-Key'), key);
    const body = JSON.parse(new TextDecoder().decode(init.body));
    if (body.action === 'worker_tick') {
      if (mode === 'unauthorized') return Response.json({ok:false}, {status:403});
      if (mode === 'empty') return Response.json({ok:true,lease:'',devices:[]});
      return Response.json({ok:true,lease,devices:[{id:42,token:fcm,hash}],more:false});
    }
    assert.equal(body.action, 'worker_ack'); assert.equal(body.lease, lease);
    assert.deepEqual(body.results, [{id:42,hash,status:mode === 'invalid' ? 'invalid' : mode === 'failed' ? 'failed' : 'sent'}]);
    return Response.json({ok:true});
  }
  if (url === 'https://oauth2.googleapis.com/token') return mode === 'oauth-failed' ? Response.json({error:'failure'}, {status:403}) : Response.json({access_token:'access-secret'});
  assert.equal(url, 'https://fcm.googleapis.com/v1/projects/boosteryuk/messages:send');
  const message = JSON.parse(init.body).message;
  assert.equal(message.token, fcm);
  assert.match(message.notification.title, /OTP/);
  assert.doesNotMatch(JSON.stringify(message.notification), /123456|device-token|access-secret/);
  return mode === 'invalid' ? Response.json({error:{details:[{errorCode:'UNREGISTERED'}]}}, {status:404}) : mode === 'failed' ? Response.json({error:{}}, {status:503}) : Response.json({name:'projects/boosteryuk/messages/1'});
};
try {
  await runOtpNotifications(env, ctx); assert.equal(calls.length, 4);
  calls = []; mode='invalid'; await runOtpNotifications(env, ctx); assert.equal(calls.length, 4);
  calls = []; mode='failed'; await runOtpNotifications(env, ctx); assert.equal(calls.length, 4);
  calls = []; mode='oauth-failed'; await runOtpNotifications(env, ctx); assert.equal(calls.length, 2, 'Jika OAuth gagal, lease akan kedaluwarsa dan Firebase tidak dihubungi');
  calls = []; mode='empty'; await runOtpNotifications(env, ctx); assert.equal(calls.length, 1);
  calls = []; await runOtpNotifications({...env,PUSH_GATEWAY_KEY:''}, ctx); assert.equal(calls.length, 0);
  calls = []; mode='unauthorized'; await runOtpNotifications(env, ctx); assert.equal(calls.length, 1);
} finally { globalThis.fetch = realFetch; }

// UI memperlihatkan status server dan tidak berubah jika izin/simpan gagal.
const dom = new JSDOM('<div id="root"></div>', { url:'https://tokoku.boosteryuk.com' });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const dir = mkdtempSync(path.join(tmpdir(), 'otp-push-ui-'));
let root;
try {
  const { outputFiles } = await build({
    stdin: { contents: `export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {default as Card} from './src/components/OtpNotificationCard';`, resolveDir: process.cwd() },
    bundle:true, platform:'node', format:'cjs', write:false, jsx:'automatic', define:{'process.env.NODE_ENV':'"development"'},
    plugins:[{name:'mocks',setup(b){
      b.onResolve({filter:/context\/AuthContext$/},()=>({path:'auth',namespace:'mock'}));
      b.onResolve({filter:/context\/SiteSettingsContext$/},()=>({path:'site',namespace:'mock'}));
      b.onResolve({filter:/\.\.\/firebase$/},()=>({path:'firebase',namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'},({path:p})=>({contents:p==='auth'?'export const useAuth=()=>globalThis.__otpAuth;':p==='site'?'export const useSiteSettings=()=>({settings:{logoUrl:"/logo.png"}});':'export const otpNotificationStatus=()=>globalThis.__otpStatus();export const otpNotificationPermission=async()=>globalThis.__otpPermission;export const setOtpNotifications=(v)=>globalThis.__otpSet(v);'}));
    }}],
  });
  const file = path.join(dir,'test.cjs'); writeFileSync(file, outputFiles[0].text);
  const {createElement:h, act, createRoot, Card} = require(file);
  globalThis.__otpAuth={user:{id:1,token:'session'}};
  globalThis.__otpPermission='granted';
  let enabled=false, fail=false;
  globalThis.__otpStatus=async()=>enabled;
  globalThis.__otpSet=async v=>{ if(fail) throw Error('Izin belum diberikan.'); enabled=v; };
  root=createRoot(document.getElementById('root'));
  await act(async()=>root.render(h(Card)));
  const button=()=>document.querySelector('[role="switch"]');
  assert.equal(button().getAttribute('aria-checked'),'false'); assert.equal(button().disabled,false);
  assert.match(document.body.textContent,/Dapatkan Notifikasi saat menerima kode OTP/);
  await act(async()=>button().click()); assert.equal(button().getAttribute('aria-checked'),'true');
  globalThis.__otpPermission='denied'; await act(async()=>window.dispatchEvent(new window.Event('focus'))); assert.match(document.body.textContent,/Izin notifikasi belum aktif/);
  globalThis.__otpPermission='granted'; await act(async()=>window.dispatchEvent(new window.Event('focus')));
  fail=true; await act(async()=>button().click()); assert.equal(button().getAttribute('aria-checked'),'true'); assert.match(document.body.textContent,/Izin belum diberikan/);
  fail=false; await act(async()=>button().click()); assert.equal(button().getAttribute('aria-checked'),'false');
  await act(async()=>root.unmount()); root=null;
  globalThis.__otpAuth={user:null}; root=createRoot(document.getElementById('root')); await act(async()=>root.render(h(Card)));
  assert.equal(button().disabled,true); assert.match(document.body.textContent,/Login untuk mengaktifkan/);
  await act(async()=>root.unmount()); root=null;
} finally { if(root) root.unmount(); dom.window.close(); rmSync(dir,{recursive:true,force:true}); }
console.log('PASS: card OTP, error/izin, kontrak tenant, cron Worker, FCM dan privasi.');
process.exit(0);
