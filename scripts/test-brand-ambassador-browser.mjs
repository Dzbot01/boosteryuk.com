// Uji layout dua halaman dengan API tiruan; bukan bukti fitur sudah aktif.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { build } from 'esbuild';
const require=createRequire(import.meta.url), { chromium }=require('playwright'), executable=require('@sparticuz/chromium').default;
const cssPath=readdirSync('dist/assets').find(x=>/^index-.*\.css$/.test(x));
assert.ok(cssPath,'jalankan npm run build sebelum uji browser');
const css=readFileSync(`dist/assets/${cssPath}`,'utf8');
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
import React from 'react'; import {createRoot} from 'react-dom/client';
import UserPage from './src/pages/BrandAmbassadorPage'; import AdminPage from './src/pages/admin/AdminBrandAmbassadorPage';
globalThis.fetch=async (_url, req)=>{const action=JSON.parse(req.body).action;let data;
if(action==='dashboard') data={ok:true,income:'6000.0000',available:'6000',reserved:'0.0000',paid:'0.0000',transactions:[{date:'2026-12-01 10:00:00',service_name:'Paket data dan pulsa',price:'10000.00',commission:'100.0000'}],has_more:false};
else if(action==='admin_dashboard') data={ok:true,members:[{id:1,name:'Ambassador',email:'a@example.test',joined_at:'2026-12-01 10:00:00',income:'6000.0000'}],members_has_more:false,withdrawals:[{id:1,user_id:1,name:'Ambassador',email:'a@example.test',account_number:'081234567890',amount:'5000',status:'proses',can_complete:true,created_at:'2026-12-01 10:00:00',completed_at:null}],withdrawals_has_more:false};
else data={ok:true,id:1};return {ok:true,status:200,json:async()=>data};};
createRoot(document.getElementById('root')).render(React.createElement(globalThis.__admin ? AdminPage : UserPage));`},bundle:true,platform:'browser',format:'iife',write:false,jsx:'automatic',plugins:[{name:'mock',setup(b){
 b.onResolve({filter:/(AuthContext|AdminShell|apiBase)$/},a=>({path:a.path.split('/').pop(),namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},a=>({resolveDir:process.cwd(),contents:({AuthContext:"export const useAuth=()=>({user:{id:42,role:'brand_ambassador'},refresh:async()=>{}});",AdminShell:"import {createElement} from 'react';export const adminCard='rounded-xl border';export default p=>createElement('main',{className:'mx-auto max-w-6xl px-4'},p.children);",apiBase:"export const MAIN_API='/api';"})[a.path]}));
}}]});
let browser;
try {
 browser=await chromium.launch({headless:true,executablePath:await executable.executablePath(),args:executable.args});
 for(const width of [320,375,768,1280]) for(const admin of [false,true]) {
  const p=await browser.newPage({viewport:{width,height:800}});
  await p.route('**/*',r=>r.fulfill({status:200,contentType:'text/html',body:`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="root"></div></body></html>`}));
  await p.goto('https://boosteryuk.com/');
  await p.evaluate(v=>{globalThis.__admin=v;},admin);
  await p.addScriptTag({content:outputFiles[0].text});
  await p.getByText(admin?'Request Withdraw':'Transaksi user',{exact:true}).waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`halaman ${admin?'admin':'user'} tidak meluap pada ${width}`);
  for(const wrap of await p.locator('section .overflow-x-auto').all()) assert.ok(await wrap.evaluate(el=>el.scrollWidth>=el.clientWidth));
  if(!admin) {
   await p.getByRole('button',{name:/Pendapatan total/}).click();
   const dialog=p.getByRole('dialog'); await dialog.waitFor();
   const box=await dialog.boundingBox(); assert.ok(box.x>=0&&box.x+box.width<=width+1,`dialog muat ${width}`);
   assert.equal(await p.getByText('Nomor DANA',{exact:true}).count(),1);
   assert.equal(await p.getByRole('button',{name:'Withdraw',exact:true}).count(),1);
  }
  await p.close();
 }
 console.log('PASS layout halaman ambassador dan admin di mobile hingga desktop dengan API tiruan.');
} finally { if(browser) await browser.close(); }
