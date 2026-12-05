import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {build} from 'esbuild';
const require=createRequire(import.meta.url);const {JSDOM}=require('jsdom');
const dom=new JSDOM('<div id="root"></div>',{url:'https://boosteryuk.com/buat-pesanan?service=1'});
globalThis.DOMParser=dom.window.DOMParser;globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.MessageChannel=class{port1={onmessage:null};port2={postMessage:()=>setImmediate(()=>this.port1.onmessage?.())};};
const dir=mkdtempSync(path.join(tmpdir(),'confirm-order-'));let root;
try{
const {outputFiles}=await build({stdin:{contents:"export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {MemoryRouter} from 'react-router-dom';export {default as Card} from './src/components/BuatPesananCard';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',define:{__MUSIC_URL__:JSON.stringify('/boosteryuk-official-music.mp3')},plugins:[{name:'mocks',setup(b){
 b.onResolve({filter:/(AuthContext|OrderHistoryContext|servicesApi|checkoutApi|AiAssistantCard|ElectricBorder|LinkPreview|TransactionButton)$/},a=>({path:a.path.split('/').pop(),namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},a=>({resolveDir:process.cwd(),contents:({
 AuthContext:'export const useAuth=()=>({user:{balance:10000},topUp:()=>{}});',
 OrderHistoryContext:'export const useOrderHistory=()=>({addOrder:()=>{}});',
 servicesApi:"export const fetchServices=async()=>({ok:true,services:[{id:'1',name:'Test service',category:'Test',rate:1000,min:1,max:10000,description:'Read this first'}]});export const applyMarkup=r=>r;export const formatRate=r=>String(r);export const isCustomCommentService=()=>false;",
 checkoutApi:"export const placeOrder=async()=>{globalThis.orders++;return {ok:true,orderId:'TEST'};};",
 AiAssistantCard:'export default ()=>null;',ElectricBorder:"import {createElement} from 'react';export default p=>createElement('div',null,p.children);",LinkPreview:'export default ()=>null;',
 TransactionButton:"import {createElement} from 'react';export default p=>createElement('button',p,p.children);"
 })[a.path]}));
}}]});
writeFileSync(path.join(dir,'test.cjs'),outputFiles[0].text);const {createElement:h,act,createRoot,MemoryRouter,Card}=require(path.join(dir,'test.cjs'));
globalThis.orders=0;root=createRoot(document.getElementById('root'));await act(async()=>root.render(h(MemoryRouter,{initialEntries:['/buat-pesanan?service=1']},h(Card))));
// Panduan mobile memakai animasi hanya saat tertutup; panduan desktop tetap berisi teks yang sama.
const mobileGuide=document.querySelector('[data-panduan-mobile="true"]');
const desktopGuide=document.querySelector('[data-panduan-samping="true"]');
const toggle=mobileGuide.querySelector('button[aria-controls="panduan-pemesanan-isi"]');
assert.equal(toggle.getAttribute('aria-expanded'),'false');
const mobileCard=mobileGuide.querySelector('section[aria-label="Panduan Pemesanan"]');
assert.equal(mobileCard.querySelector('img[src="/guides/ayo-membaca-transparan.webp"]'),null,'animasi tidak berada di dalam card mobile');
const tabletImage=mobileGuide.querySelector(':scope > img[src="/guides/ayo-membaca-transparan.webp"]');
assert.ok(tabletImage && tabletImage.className.includes('hidden') && tabletImage.className.includes('sm:block'),'tablet mempertahankan animasi di luar card');
assert.ok(!mobileGuide.textContent.includes('Ketuk tombol di pojok kanan'));
const desktopImage=desktopGuide.querySelector('img[src="/guides/ayo-membaca-transparan.webp"]');
assert.equal(desktopImage,null,'animasi di atas panel desktop dihapus');
assert.ok(desktopGuide.querySelector('[data-panduan-vertikal="true"]'));
await act(async()=>toggle.click());
assert.equal(toggle.getAttribute('aria-expanded'),'true');
assert.equal(mobileCard.querySelector('img[src="/guides/ayo-membaca-transparan.webp"]'),null);
const expected = [
  ['Sebelum melakukan pemesanan Instagram Followers, pastikan fitur "Laporkan untuk Ditinjau" pada akun Instagram target sudah dinonaktifkan. Cara menonaktifkan fitur tersebut dapat kamu baca di sini', 'Kami tidak bertanggung jawab apabila pesanan gagal karena fitur "Laporkan untuk Ditinjau" tidak dinonaktifkan pada akun Instagram target', 'Silakan hubungi admin pada halaman Contact Support untuk menyampaikan komplain terkait pesanan'],
  ['Pastikan Anda menginput data yang benar sesuai dengan format pada kolom deskripsi, karena kami tidak dapat membatalkan pesanan.', 'Jangan menggunakan lebih dari satu layanan sekaligus untuk data/target yang sama. Harap tunggu status Success pada pesanan sebelumnya sebelum melakukan pemesanan pada data/target yang sama. Hal ini tidak akan membantu mempercepat pesanan Anda karena kedua pesanan dapat berstatus Success, tetapi target hanya akan tercapai dari salah satu pesanan dan tidak ada pengembalian dana.', 'Setelah pesanan berhasil, apabila data/target yang diinput tidak ditemukan (diubah atau menjadi privat), pesanan akan otomatis menjadi Success dan tidak ada pengembalian dana.', 'Jika status pesanan Error, saldo Anda akan otomatis dikembalikan.', 'Jumlah Maksimal Pesanan menunjukkan kapasitas layanan tersebut untuk satu target, bukan kapasitas dalam satu kali pemesanan. Apabila Anda telah menggunakan seluruh kapasitas Maksimal Pesanan layanan tersebut, Anda tidak dapat menggunakan layanan itu kembali dan harus menggunakan layanan lainnya. Oleh karena itu, kami menyediakan berbagai layanan dengan kapasitas Maksimal Pesanan yang lebih besar.', 'Dengan melakukan pemesanan, Anda dianggap telah memahami dan menyetujui Syarat & Ketentuan.'],
  ['Jika Anda mendapatkan pesan gagal saat melakukan pemesanan, silakan informasikan layanan tersebut pada Admin.'],
];
for (const guide of [mobileCard, desktopGuide]) {
  assert.deepEqual([...guide.querySelectorAll('h3')].map(x=>x.textContent), ['Wajib Dibaca!', 'Rules Pemesanan:', 'Penting!']);
  assert.deepEqual([...guide.querySelectorAll('ul')].map(ul=>[...ul.children].map(li=>li.textContent.trim())), expected);
  assert.equal(guide.querySelectorAll('svg').length,0,'panduan tanpa ikon');
  const wajib=guide.querySelector('section[aria-label="Wajib Dibaca"]');
  assert.ok(wajib.querySelector('img[src="/guides/instagram-flag-for-review.png"]'));
  const link=wajib.querySelector('a');
  assert.equal(link.href,'https://v1pedia.com/blog/cara-mematikan-fitur-laporkan-untuk-ditinjau-pada-akun-instagram');
  assert.equal(link.textContent,'di sini');
  assert.ok(guide.querySelector('strong em').textContent.includes('Syarat & Ketentuan.'));
}
await act(async()=>toggle.click());
assert.equal(mobileCard.querySelector('img[src="/guides/ayo-membaca-transparan.webp"]'),null);
const boxes=()=>[...document.querySelectorAll('input[type="checkbox"]')];
assert.equal(boxes().length,2);assert.ok(document.body.textContent.includes('Sudah membaca deskripsi layanan'));assert.ok(document.body.textContent.includes('Target yang di masukan sudah benar.'));assert.ok(!document.body.textContent.includes('Tampilkan layanan favorit saja'));
const button=()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Pesan');
async function input(el,value){await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new window.Event('input',{bubbles:true}));});}
await input(document.querySelector('input[placeholder="https://instagram.com/username"]'),'target1');await input(document.querySelector('input[type="number"]'),'100');assert.equal(button().disabled,true);
await act(async()=>boxes()[0].click());assert.equal(button().disabled,true);
await act(async()=>boxes()[1].click());assert.equal(button().disabled,false);
await input(document.querySelector('input[placeholder="https://instagram.com/username"]'),'target2');assert.equal(boxes()[1].checked,false);assert.equal(button().disabled,true);
await act(async()=>boxes()[1].click());await act(async()=>button().click());assert.equal(globalThis.orders,1);assert.ok(boxes().every(b=>!b.checked));assert.equal(button().disabled,true);
const src=readFileSync('src/components/BuatPesananCard.tsx','utf8');assert.match(src,/if \(ordering[^\n]*!descriptionRead \|\| !targetConfirmed[^\n]*\) return/);
console.log('PASS: two confirmations gate checkout, target edits invalidate confirmation, successful order resets confirmations; old favorite checkbox removed.');
}finally{if(root)await require(path.join(dir,'test.cjs')).act(async()=>root.unmount());dom.window.close();rmSync(dir,{recursive:true,force:true});}
