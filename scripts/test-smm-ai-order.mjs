import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url); const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com/layanan' });
globalThis.DOMParser = dom.window.DOMParser; globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
const dir = mkdtempSync(path.join(tmpdir(), 'smm-ai-order-')); let root, act;
try {
  const { outputFiles } = await build({ stdin: { contents: "export {createElement,act} from 'react'; export {createRoot} from 'react-dom/client'; export {MemoryRouter} from 'react-router-dom'; export {default as Card} from './src/components/BuatPesananCard';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic', define: { __MUSIC_URL__: JSON.stringify('/music.mp3') }, plugins: [{ name: 'mocks', setup(b) {
    b.onResolve({ filter: /(AuthContext|OrderHistoryContext|servicesApi|checkoutApi|AiAssistantCard|ElectricBorder|LinkPreview|TransactionButton)$/ }, (a) => ({ path: a.path.split('/').pop(), namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ resolveDir: process.cwd(), contents: ({
      AuthContext: 'export const useAuth=()=>({user:{balance:10000},topUp:()=>{}});',
      OrderHistoryContext: 'export const useOrderHistory=()=>({addOrder:()=>{}});',
      servicesApi: "export const fetchServices=async()=>({ok:true,services:[{id:'1',name:'TikTok A',category:'TikTok',source:1,rate:100,min:1,max:1000,description:'Desc'},{id:'2',name:'TikTok B',category:'TikTok',source:1,rate:200,min:1,max:1000,description:'Desc'}]});export const applyMarkup=r=>r;export const formatRate=r=>String(r);export const isCustomCommentService=()=>false;",
      checkoutApi: 'export const placeOrder=async()=>{globalThis.orders++;return {ok:true,orderId:"TEST"};};',
      AiAssistantCard: 'export default function Ai(p){globalThis.aiProps=p.smmChat;return null;}', ElectricBorder: "import {createElement} from 'react';export default p=>createElement('div',{'data-electric-active':String(p.active)},p.children);", LinkPreview: 'export default ()=>null;',
      TransactionButton: "import {createElement} from 'react';export default p=>createElement('button',p,p.children);",
    })[a.path] }));
  } }] });
  writeFileSync(path.join(dir, 'test.cjs'), outputFiles[0].text); const b = require(path.join(dir, 'test.cjs')); act = b.act;
  globalThis.orders = 0; root = b.createRoot(document.getElementById('root'));
  await act(async () => root.render(b.createElement(b.MemoryRouter, { initialEntries: ['/layanan'] }, b.createElement(b.Card))));
  const aiButton = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Pesan dengan AI');
  assert.equal(document.querySelector('[data-electric-active]').dataset.electricActive, 'false');
  await act(async () => aiButton.click());
  assert.ok(document.querySelector('[role=dialog][aria-label="Pesan dengan AI"]'));
  assert.equal(document.querySelector('[data-electric-active]').dataset.electricActive, 'true');
  assert.equal(aiProps.services.length, 2);
  await act(async () => aiProps.onSelect(aiProps.services[1]));
  assert.match(document.querySelector('#buat-pesanan-kategori').textContent, /TikTok/);
  assert.match(document.querySelector('#buat-pesanan-layanan').textContent, /TikTok B/);
  assert.equal(globalThis.orders, 0, 'memilih layanan tidak membuat pesanan');
  assert.equal(document.querySelector('[data-electric-active]').dataset.electricActive, 'false');
  assert.equal(document.querySelector('[role=dialog][aria-label="Pesan dengan AI"]').hidden, true);
  const boxes = [...document.querySelectorAll('input[type="checkbox"]')]; assert.ok(boxes.every((x) => !x.checked));
  await act(async () => aiProps.onSelect({ ...aiProps.services[0], id: 'tidak-tersedia' }));
  assert.match(document.querySelector('#buat-pesanan-layanan').textContent, /TikTok B/, 'ID asing ditolak');
  console.log('PASS: hasil AI terpilih di formulir, layanan asing ditolak, tidak membuat order dan konfirmasi tetap wajib.');
} finally { if (root) await act(async () => root.unmount()); dom.window.close(); rmSync(dir, { recursive: true, force: true }); }
