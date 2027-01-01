// node scripts/test-wa-promo-order-button.mjs
// Uji runtime: button Pesan aktif setelah field promo terisi & placeholder target mengikuti kategori.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com/layanan' });
globalThis.DOMParser = dom.window.DOMParser;
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
const dir = mkdtempSync(path.join(tmpdir(), 'wa-promo-order-'));
let root, act;
try {
  const { outputFiles } = await build({
    stdin: { contents: "export {createElement,act} from 'react'; export {createRoot} from 'react-dom/client'; export {MemoryRouter} from 'react-router-dom'; export {default as Card} from './src/components/BuatPesananCard'; export {targetPlaceholderFor} from './src/lib/targetPlaceholder';", resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    define: { __MUSIC_URL__: JSON.stringify('/music.mp3') },
    plugins: [{ name: 'mocks', setup(b) {
      b.onResolve({ filter: /(AuthContext|OrderHistoryContext|SiteSettingsContext|servicesApi|checkoutApi|AiAssistantCard|ElectricBorder|LinkPreview|TransactionButton|SnowDark)$/ }, (a) => ({ path: a.path.split('/').pop(), namespace: 'mock' }));
      b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ resolveDir: process.cwd(), contents: ({
        AuthContext: 'export const useAuth=()=>({user:{balance:100000,plusActive:false},topUp:()=>{}});',
        OrderHistoryContext: 'export const useOrderHistory=()=>({addOrder:()=>{}});',
        SiteSettingsContext: 'export const useSiteSettings=()=>({settings:{closedServers:[]}});',
        servicesApi: "export const fetchServices=async()=>({ok:true,services:[{id:'WA-PROMO-REACTION',name:'Whatsapp Channel Post Reaction [Max 1,5RB] Non Drop',category:'Whatsapp Channel Post Reaction [Promo]',source:1,rate:5000,min:1500,max:1500,description:'-Non drop\\nPilih 1 emoji\\nNote: tidak dapat memesan kedua kalinya'}, {id:'TIKTOK-1',name:'TikTok Views',category:'TikTok View',source:1,rate:1000,min:100,max:10000,description:'Deskripsi'}]});export const applyMarkup=r=>r;export const formatRate=r=>String(r);export const isCustomCommentService=()=>false;",
        checkoutApi: 'export const placeOrder=async(req)=>{globalThis.lastOrder=req;return {ok:true,orderId:"WRPP-TEST",price:req.price};};',
        AiAssistantCard: 'export default function Ai(){return null;}',
        ElectricBorder: "import {createElement} from 'react';export default p=>createElement('div',null,p.children);",
        LinkPreview: 'export default ()=>null;',
        SnowDark: "import {createElement} from 'react';export default p=>createElement('div',null,p.children);",
        TransactionButton: "import {createElement} from 'react';export default p=>createElement('button',{...p,type:'button'},p.children);",
      })[a.path] }));
    } }],
  });
  writeFileSync(path.join(dir, 'test.cjs'), outputFiles[0].text);
  const b = require(path.join(dir, 'test.cjs'));
  act = b.act;
  globalThis.lastOrder = null;
  const url = '/layanan?platform=whatsapp&kategori=' + encodeURIComponent('Whatsapp Channel Post Reaction [Promo]') + '&service=WA-PROMO-REACTION';
  root = b.createRoot(document.getElementById('root'));
  await act(async () => root.render(b.createElement(b.MemoryRouter, { initialEntries: [url] }, b.createElement(b.Card))));

  const pesan = () => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Pesan');
  const targetInput = document.querySelector('input[placeholder*="whatsapp.com/channel"]');
  assert.ok(targetInput, 'placeholder mengikuti kategori WhatsApp promo');
  assert.equal(pesan().disabled, true, 'belum aktif sebelum field diisi');

  const setInput = async (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(el, value); el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
  };
  const click = async (el) => { await act(async () => el.click()); };

  await setInput(targetInput, 'https://whatsapp.com/channel/0029Test/update');
  const emojiButton = document.querySelector('[data-wa-promo-emoji="true"]');
  assert.ok(emojiButton, 'kolom Emoji tampil');
  await click(emojiButton);
  await click(document.querySelector('[aria-label="Pilih emoji 🔥"]'));
  const boxes = [...document.querySelectorAll('input[type="checkbox"]')];
  assert.equal(boxes.length, 2);
  await click(boxes[0]);
  await click(boxes[1]);
  assert.equal(pesan().disabled, false, 'button Pesan aktif tanpa mengisi kolom jumlah (promo memakai qty 1500 otomatis)');
  await click(pesan());
  assert.equal(globalThis.lastOrder.quantity, 1500);
  assert.equal(globalThis.lastOrder.emoji, '🔥');
  assert.equal(globalThis.lastOrder.price, 5000);
  assert.equal(globalThis.lastOrder.serviceId, 'WA-PROMO-REACTION');

  // Placeholder mengikuti kategori lain yang dipilih
  assert.equal(b.targetPlaceholderFor('TikTok View', 'all'), 'https://www.tiktok.com/@username/video/...');
  assert.equal(b.targetPlaceholderFor('Instagram Followers', 'all'), 'https://instagram.com/username');
  assert.equal(b.targetPlaceholderFor('Telegram Channel Members', 'all'), 'https://t.me/namachannel/...');
  assert.equal(b.targetPlaceholderFor('', 'youtube'), 'https://www.youtube.com/watch?v=...');
  assert.equal(b.targetPlaceholderFor('Whatsapp Channel Post Reaction [Promo]', 'whatsapp', 'WA-PROMO-REACTION'), 'https://whatsapp.com/channel/...');
  console.log('PASS: button Pesan promo aktif setelah field terisi (qty 1500 otomatis); placeholder target mengikuti kategori.');
} finally { if (root) await act(async () => root.unmount()); dom.window.close(); rmSync(dir, { recursive: true, force: true }); }
