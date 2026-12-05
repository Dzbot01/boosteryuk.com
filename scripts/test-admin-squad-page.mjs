import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {build} from 'esbuild';
const require=createRequire(import.meta.url),{JSDOM}=require('jsdom');
const dom=new JSDOM('<div id="root"></div>',{url:'https://boosteryuk.com/admin/squad-verified-ml'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.MessageChannel=class{port1={onmessage:null};port2={postMessage:()=>setImmediate(()=>this.port1.onmessage?.())};};
const dir=mkdtempSync(path.join(tmpdir(),'admin-squad-'));let root,act;
try {
 const {outputFiles}=await build({stdin:{contents:"export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';export {default as Page} from './src/pages/admin/AdminSquadOrdersPage';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',plugins:[{name:'mock',setup(b){
  b.onResolve({filter:/(AdminShell|adminDataApi)$/},a=>({path:a.path.split('/').pop(),namespace:'mock'}));
  b.onLoad({filter:/.*/,namespace:'mock'},a=>({resolveDir:process.cwd(),contents:({AdminShell:"import {createElement} from 'react';export const adminCard='card';export default p=>createElement('main',null,p.children);",adminDataApi:`export const rupiah=n=>'Rp '+n; export const adminDataApi={squadVerifiedOrders:async(page)=>({ok:true,total:26,per_page:25,orders:[{id:page,order_id:'V1-'+page,user_id:1,service_name:'Layanan ML',quantity:100,price:15000,status:'pending',created_at:1700000000000,user_name:'Nama',username:'user1',squad_name:'<img src=x>',target:'target123'}]})};`})[a.path]}));
 }}]});
 writeFileSync(path.join(dir,'test.cjs'),outputFiles[0].text);const m=require(path.join(dir,'test.cjs'));act=m.act;root=m.createRoot(document.getElementById('root'));
 await act(async()=>root.render(m.createElement(m.Page)));assert.match(document.body.textContent,/user1/);assert.match(document.body.textContent,/Layanan ML/);assert.match(document.body.textContent,/<img src=x>/);assert.equal(document.querySelector('img'),null);assert.match(document.body.textContent,/target123/);assert.match(document.body.textContent,/Halaman 1 dari 2/);
 await act(async()=>document.querySelector('[aria-label="Halaman berikutnya"]').click());assert.match(document.body.textContent,/V1-2/);assert.match(document.body.textContent,/Halaman 2 dari 2/);
 const app=readFileSync('src/App.tsx','utf8');assert.match(app,/path="admin\/squad-verified-ml" element=\{<ProtectedRoute adminOnly>/);
 console.log('PASS halaman admin squad: data, tanggal, paginasi, proteksi rute dan teks aman.');
}finally{if(root)await act(async()=>root.unmount());dom.window.close();rmSync(dir,{recursive:true,force:true});}
