import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url), { JSDOM } = require('jsdom');
const parser = new (require('php-parser'))({ parser: { php7: true } });
for (const f of ['php-api/order.php','php-api/admin_data.php']) parser.parseCode(readFileSync(f, 'utf8'), f);
const php = readFileSync('php-api/order.php','utf8'), admin = readFileSync('php-api/admin_data.php','utf8');
assert.ok(php.indexOf('Nama squad wajib tersimpan') < php.indexOf('UPDATE users SET balance = balance -'));
assert.ok(php.indexOf('status, target, detail') < php.indexOf('$conn->commit()'));
assert.ok(php.indexOf('$conn->commit()') < php.indexOf("v1_call('order'"));
assert.match(php, /v1_call\('order', \['service' => \(int\)substr\(\$service, 3\), 'target' => \$link, 'quantity' => \$quantity\]\)/);
assert.match(php, /\$conn->rollback\(\)/); assert.match(php, /Saldo tidak dipotong/);
assert.ok(admin.indexOf('cp_require_admin(') < admin.indexOf("$action === 'squad_verified_orders'"));
assert.match(admin, /HTTP_X_CHILD_PANEL/); assert.match(admin, /v1_squad_verified/); assert.match(admin, /ORDER BY r.id DESC LIMIT/);
const dom = new JSDOM('<div id="root"></div>', {url:'https://boosteryuk.com/layanan'});
globalThis.window=dom.window; globalThis.document=dom.window.document; globalThis.DOMParser=dom.window.DOMParser; globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.MessageChannel=class{port1={onmessage:null};port2={postMessage:()=>setImmediate(()=>this.port1.onmessage?.())};};
const dir=mkdtempSync(path.join(tmpdir(),'squad-ui-')); let root, act;
try {
  const {outputFiles}=await build({stdin:{contents:"export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {MemoryRouter} from 'react-router-dom';export {default as Card} from './src/components/BuatPesananCard';export {matchesSmmPlatform} from './src/components/SmmPlatformFilter';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',define:{__MUSIC_URL__:JSON.stringify('/music.mp3')},plugins:[{name:'mock',setup(b){
    b.onResolve({filter:/(SiteSettingsContext|AuthContext|OrderHistoryContext|servicesApi|checkoutApi|AiAssistantCard|ElectricBorder|LinkPreview|TransactionButton)$/}, a=>({path:a.path.split('/').pop(),namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},a=>({resolveDir:process.cwd(),contents:({
      SiteSettingsContext:'export const useSiteSettings=()=>({settings:{closedServers:globalThis.closedTestServers || []}});',
      AuthContext:'export const useAuth=()=>({user:{balance:10000},topUp:()=>{}});', OrderHistoryContext:'export const useOrderHistory=()=>({addOrder:()=>{}});',
      servicesApi:"export const fetchServices=async(server)=>{globalThis.fetchedServer=server;return ({ok:true,services:[{id:'V1:17',name:'Squad A',category:'Mobile Legend Squad Verified',source:1,rate:1000,min:1,max:1000},{id:'2',name:'Likes',category:'Instagram',source:1,rate:1000,min:1,max:1000},{id:'3',name:'Map Review',category:'Google Maps Review',source:1,rate:1000,min:1,max:1000}]});};export const applyMarkup=r=>r;export const formatRate=r=>String(r);export const isCustomCommentService=()=>false;",
      checkoutApi:'export const placeOrder=async(v)=>{globalThis.lastOrder=v;return {ok:true,orderId:"V1-17"};};', AiAssistantCard:'export default ()=>null;',
      ElectricBorder:"import {createElement} from 'react';export default p=>createElement('div',null,p.children);",LinkPreview:'export default ()=>null;',TransactionButton:"import {createElement} from 'react';export default p=>createElement('button',p,p.children);"
    })[a.path]}));
  }}]});
  writeFileSync(path.join(dir,'test.cjs'),outputFiles[0].text);const mod=require(path.join(dir,'test.cjs'));act=mod.act;
  for(const [text,platform] of [['Mobile Legend Squad Verified','mobile-legends'],['Mobile Legends Squad','mobile-legends'],['TikTok Likes','tiktok'],['Roblox','roblox'],['Instagram','instagram'],['WhatsApp','whatsapp'],['Facebook','facebook'],['YouTube','youtube'],['Google Maps Review','googlemaps'],['Telegram','telegram']]) assert.equal(mod.matchesSmmPlatform(text,platform),true,text);
  assert.equal(mod.matchesSmmPlatform('Instagram','tiktok'),false);assert.equal(mod.matchesSmmPlatform('Google Play','googlemaps'),false);assert.equal(mod.matchesSmmPlatform('YouTube Music','youtube'),true);assert.equal(mod.matchesSmmPlatform('lainnya','all'),true);
  root=mod.createRoot(document.getElementById('root'));await act(async()=>root.render(mod.createElement(mod.MemoryRouter,{initialEntries:['/layanan?server=2&service=V1:17']},mod.createElement(mod.Card))));
  const grid=document.querySelector('[aria-label="Filter kategori berdasarkan platform"]');assert.equal(grid.querySelectorAll('button').length,18);assert.equal(grid.querySelector('button').getAttribute('aria-pressed'),'true');
  assert.equal(globalThis.fetchedServer, 1, 'parameter server lain diabaikan');
  const squad = document.querySelector('select[aria-label="Nama Squad"]');
  assert.ok(squad);
  const choices = ['RRQ (RRQ Academy)', '#1 (Nevermind)', 'ig (Imperial Glory)', 'ONIC (Onic Esports)', 'TLID (EAM LIQUID)'];
  assert.deepEqual([...squad.options].slice(1).map(o => o.value), choices);
  assert.equal(squad.value, '', 'belum ada pilihan awal');
  const button=()=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Pesan');
  const input=async(el,value)=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new window.Event('input',{bubbles:true}));});
  await input(document.querySelector('input[placeholder="https://instagram.com/username"]'),'target');await input(document.querySelector('input[type=number]'),'10');
  for (const box of document.querySelectorAll('input[type=checkbox]')) await act(async()=>box.click());
  assert.equal(button().disabled,true,'nama squad wajib');await act(async()=>{ squad.value=choices[1]; squad.dispatchEvent(new window.Event('change',{bubbles:true})); });assert.equal(button().disabled,false);
  await act(async()=>button().click());assert.equal(globalThis.lastOrder.squadName,'#1 (Nevermind)');assert.equal(globalThis.lastOrder.serviceId,'V1:17');
  const instagram=[...grid.querySelectorAll('button')].find(x=>x.textContent==='Instagram');await act(async()=>instagram.click());assert.equal(instagram.getAttribute('aria-pressed'),'true');assert.equal(document.querySelector('select[aria-label="Nama Squad"]'),null);
  assert.match(document.querySelector('#buat-pesanan-kategori').textContent, /Instagram/, 'kategori pertama dipilih otomatis');
  await act(async()=>document.querySelector('#buat-pesanan-kategori').click());const opts=[...document.querySelectorAll('[role=option]')].map(x=>x.textContent);assert.deepEqual(opts,['Instagram']);
  await act(async()=>grid.querySelector('button').click());assert.equal(grid.querySelector('button').getAttribute('aria-pressed'),'true');
  await act(async()=>root.unmount());
  globalThis.closedTestServers = ['1']; globalThis.fetchedServer = undefined;
  root=mod.createRoot(document.getElementById('root'));
  await act(async()=>root.render(mod.createElement(mod.MemoryRouter,{initialEntries:['/layanan?server=4&service=V1:17']},mod.createElement(mod.Card))));
  assert.equal(globalThis.fetchedServer, 1);
  assert.ok(document.body.textContent.includes('Pemesanan Server 1 sedang ditutup'));
  assert.equal(document.querySelector('select[aria-label="Nama Squad"]'), null);
  assert.equal(button().disabled, true);
  console.log('PASS filter platform, formulir squad, pengiriman ke PHP, dan kontrak penyimpanan/admin.');
} finally { if(root) await act(async()=>root.unmount());dom.window.close();rmSync(dir,{recursive:true,force:true}); }
