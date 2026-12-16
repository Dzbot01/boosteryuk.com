// Uji UI terhadap API tiruan; belum membuktikan integrasi backend/produksi.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { webcrypto } from 'node:crypto';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url:'https://boosteryuk.com/brand-ambassador' });
globalThis.window=dom.window; globalThis.document=dom.window.document; globalThis.localStorage=dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
globalThis.MessageChannel=class { port1={onmessage:null}; port2={postMessage:()=>setImmediate(()=>this.port1.onmessage?.())}; };
localStorage.setItem('token','test-token');
globalThis.mockUser={ id:42, role:'brand_ambassador' };
globalThis.requests=[]; let withdrawAttempts=0;
globalThis.fetch=async (_url, request) => {
  const body=JSON.parse(request.body); globalThis.requests.push(body);
  let response;
  if (body.action==='dashboard') response={ok:true,income:'6000.0100',available:'6000',reserved:'0.0000',paid:'0.0000',transactions:[{date:'2026-12-01 10:00:00',service_name:'Layanan SMM',price:'1000.01',commission:'10.0001'}],has_more:false};
  else if (body.action==='withdraw') { withdrawAttempts++; if (withdrawAttempts===1) throw new Error('Koneksi terputus'); if (withdrawAttempts===2) return {ok:false,status:401,json:async()=>({ok:false,message:'Sesi berakhir.'})}; if (withdrawAttempts===3) response={ok:true}; else response={ok:true,id:91}; }
  else if (body.action==='admin_dashboard') response={ok:true,members:[{id:42,name:'Nama <img>',email:'user@example.test',joined_at:'2026-12-01 10:00:00',income:'6000.0100'}],members_has_more:false,withdrawals:[{id:91,user_id:42,name:'Nama',email:'user@example.test',account_number:'081234567890',amount:'5000',status:'proses',can_complete:true,created_at:'2026-12-01 10:00:00',completed_at:null}],withdrawals_has_more:false};
  else if (body.action==='admin_complete') response={ok:true,changed:true,message:'Withdraw ditandai sukses.'};
  else throw new Error('Aksi tidak dikenal');
  return {ok:true,status:200,json:async()=>response};
};
const dir=mkdtempSync(path.join(tmpdir(),'ba-ui-')); let root, act;
try {
  const {outputFiles}=await build({stdin:{contents:"export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {default as UserPage} from './src/pages/BrandAmbassadorPage';export {default as AdminPage} from './src/pages/admin/AdminBrandAmbassadorPage';export {baRupiah} from './src/services/brandAmbassadorApi';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',plugins:[{name:'mock',setup(b){
    b.onResolve({filter:/(AuthContext|AdminShell|apiBase)$/}, a=>({path:a.path.split('/').pop(),namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},a=>({resolveDir:process.cwd(),contents:({
      AuthContext:'export const useAuth=()=>({user:globalThis.mockUser,refresh:async()=>{}});',
      AdminShell:"import {createElement} from 'react';export const adminCard='card';export default p=>createElement('main',null,p.children);",
      apiBase:"export const MAIN_API='https://boosteryuk.com/api';",
    })[a.path]}));
  }}]});
  writeFileSync(path.join(dir,'test.cjs'),outputFiles[0].text); const m=require(path.join(dir,'test.cjs')); act=m.act;
  assert.equal(m.baRupiah('1234567.8900'),'Rp1.234.567,89');
  assert.equal(m.baRupiah('-0.0001'),'-Rp0,0001');
  assert.equal(m.baRupiah('1e9'),'—');
  root=m.createRoot(document.getElementById('root'));
  await act(async()=>root.render(m.createElement(m.UserPage)));
  assert.match(document.body.textContent,/Pendapatan total/); assert.match(document.body.textContent,/Rp6\.000,01/);
  assert.match(document.body.textContent,/Layanan SMM/); assert.match(document.body.textContent,/Rp10,0001/);
  assert.deepEqual([...document.querySelectorAll('th')].map(el=>el.textContent),['Tanggal transaksi','Nama layanan','Harga','Komisi']);
  await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Pendapatan total')).click());
  assert.ok(document.querySelector('[role="dialog"]')); assert.match(document.body.textContent,/minimal Rp5\.000/i);
  const input=async(el,value)=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new window.Event('input',{bubbles:true}));});
  await input(document.querySelector('input[type="tel"]'),'081234567890');
  await input(document.querySelector('input[inputmode="numeric"]'),'5000');
  const submit=()=>act(async()=>document.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})));
  await submit();
  assert.match(document.body.textContent,/Coba lagi dengan data yang sama/);
  const saved=JSON.parse(localStorage.getItem('ba-withdraw-pending-42'));
  assert.match(saved.key,/^[a-f0-9]{32}$/); assert.equal(document.querySelector('input[type="tel"]').disabled,true);
  await submit();
  assert.equal(JSON.parse(localStorage.getItem('ba-withdraw-pending-42')).key,saved.key,'sesi habis tidak menghapus kunci retry');
  await submit();
  assert.equal(JSON.parse(localStorage.getItem('ba-withdraw-pending-42')).key,saved.key,'respons sukses tanpa ID tidak menghapus kunci');
  await submit();
  const calls=globalThis.requests.filter(r=>r.action==='withdraw');
  assert.equal(calls.length,4); assert.ok(calls.every(c=>c.request_key===saved.key)); assert.equal(localStorage.getItem('ba-withdraw-pending-42'),null);
  assert.equal(document.querySelector('[role="dialog"]'),null); assert.match(document.body.textContent,/sedang diproses/);
  await act(async()=>root.render(m.createElement(m.AdminPage)));
  assert.match(document.body.textContent,/Data Brand Ambassador/); assert.match(document.body.textContent,/Request Withdraw/); assert.match(document.body.textContent,/Nama <img>/); assert.equal(document.querySelector('img'),null);
  window.confirm=()=>true; await act(async()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Tandai sukses').click());
  assert.equal(globalThis.requests.filter(r=>r.action==='admin_complete')[0].id,91);
  globalThis.mockUser={id:43,role:'user'};
  const before=globalThis.requests.length;
  await act(async()=>root.render(m.createElement(m.UserPage)));
  assert.match(document.body.textContent,/hanya untuk Brand Ambassador aktif/);
  assert.equal(globalThis.requests.length,before,'non-ambassador tidak memanggil dashboard');
  const api=readFileSync('php-api/brand_ambassador.php','utf8');
  assert.match(api,/const BA_RELEASE_READY = false/); assert.ok(api.indexOf('if (!BA_RELEASE_READY)') < api.indexOf("require __DIR__ . '/configdb.php'"));
  assert.match(readFileSync('src/lib/brandAmbassadorFeature.ts','utf8'),/BRAND_AMBASSADOR_READY: boolean = false/);
  assert.match(readFileSync('src/App.tsx','utf8'),/BRAND_AMBASSADOR_READY && !IS_CHILD_PANEL/);
  const adminSource=readFileSync('php-api/admin_data.php','utf8');
  assert.match(adminSource,/const AD_BA_ROLE_READY = false/);
  assert.match(adminSource,/Pengaturan role ambassador belum tersedia/);
  assert.ok(adminSource.indexOf('ba_transaction($conn, function') < adminSource.indexOf('ba_change_role_locked($conn'),'perubahan role dan profil satu transaksi');
  const menu=readFileSync('src/components/SideMenu.tsx','utf8');
  assert.ok(menu.indexOf("navigate('/brand-ambassador')") < menu.indexOf("navigate('/profil'); onClose(); }",menu.indexOf("navigate('/brand-ambassador')")),'menu ambassador sebelum profil');
  console.log('PASS UI ambassador/admin tiruan, retry idempoten, format dan pengaman nonaktif.');
} finally { if(root) await act(async()=>root.unmount()); dom.window.close(); rmSync(dir,{recursive:true,force:true}); }
