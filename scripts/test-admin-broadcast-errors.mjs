// Uji diagnostik UI broadcast tanpa mengirim notifikasi sungguhan.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.DOMParser = dom.window.DOMParser; globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
localStorage.setItem('token', 'admin-session-secret');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'broadcast-errors-'));
let root, act;
try {
  const { outputFiles } = await build({ stdin: { contents: "export {default as Page} from './src/pages/admin/AdminBroadcastPage';export {createElement,act} from 'react';export {createRoot} from 'react-dom/client';", resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', plugins: [{ name: 'mocks', setup(b) {
    b.onResolve({ filter: /(^react-router-dom$|lib\/apiBase$)/ }, args => ({ path: args.path, namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ resolveDir: process.cwd(), contents: args.path === 'react-router-dom' ? "import {createElement} from 'react';export const Link=({to,children,...props})=>createElement('a',{href:to,...props},children);" : "export const MAIN_API='https://boosteryuk.com/api';" }));
  } }] });
  const filename = path.join(dir, 'test.cjs'); fs.writeFileSync(filename, outputFiles[0].text);
  const m = require(filename); act = m.act;
  let responses = []; const sends = [];
  globalThis.fetch = async (url, options) => {
    const data = JSON.parse(options.body);
    assert.equal(url, data.action === 'send' ? 'https://app.boosteryuk.com/api/push-broadcast' : 'https://boosteryuk.com/api/push.php');
    if (data.action === 'list') return Response.json({ ok: true, devices: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, platform: 'android', updated_at: '2026-12-01' })) });
    if (data.action === 'send') { sends.push(data); const next = responses.shift(); if (next instanceof Error) throw next; assert(next, 'respons tiruan tidak tersedia'); return next; }
    throw new Error('Aksi tidak diharapkan');
  };
  root = m.createRoot(document.getElementById('root'));
  await act(async () => root.render(m.createElement(m.Page)));
  const setField = async (element, value) => {
    const proto = element.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
    await act(async () => element.dispatchEvent(new dom.window.Event('input', { bubbles: true })));
  };
  await setField(document.querySelector('input[maxlength="100"]'), 'Judul uji');
  await setField(document.querySelector('textarea'), 'Pesan uji');
  const send = async () => { await act(async () => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Kirim ke')).click()); };
  const status = () => document.querySelector('[role=status]').textContent;
  const alert = () => document.querySelector('[role=alert]')?.textContent || '';
  const response = () => document.querySelector('[role=alert] pre')?.textContent || '';
  responses = [Response.json({ ok: true, sent: 4, failed: 1, requested: 5 }), new Response('<!doctype html><html><head><title>Bad gateway Error code 502</title><script>window.injected=true</script></head><body><h1>Bad gateway Error code 502</h1><p>Host Error</p><p>Cloudflare Ray ID: a636e6ff3889fde5</p><p>2026-12-02 02:29:09 UTC</p><p>IP 2a06:98c0:3600::103</p><p>token=admin-session-secret</p></body></html>', { status: 502, headers: { 'Content-Type': 'text/html' } })];
  await send();
  assert.equal(sends.length, 2); assert.deepEqual(sends[1].ids, [6, 7, 8, 9, 10]);
  assert.match(status(), /Diterima Firebase: 4; gagal: 1; hasil belum diketahui: 5; belum dicoba: 2/);
  assert.match(status(), /sebelum mengirim ulang/); assert.match(alert(), /HTTP 502/);
  assert.match(response(), /Bad gateway Error code 502/); assert.match(response(), /Host Error/);
  assert.match(response(), /a636e6ff3889fde5/); assert.match(response(), /02:29:09/);
  assert.doesNotMatch(response(), /admin-session-secret|window.injected|<script|2a06:98c0:3600::103/);
  assert.equal(dom.window.injected, undefined);
  responses = [Response.json({ ok: false, message: 'Kunci gateway push tidak cocok.', token: 'private-token', details: { private_key: 'private-value' } }, { status: 503 })];
  await send(); assert.match(alert(), /HTTP 503/); assert.match(response(), /Kunci gateway push tidak cocok/);
  assert.doesNotMatch(response(), /private-token|private-value/);
  responses = [Response.json({ ok: false, auth_stage: 'INVALID_GRANT', oauth_http_status: 400, message: 'Google menolak kredensial. Firebase belum menerima broadcast.' }, { status: 502 })];
  await send(); assert.match(alert(), /Autentikasi Worker ke Google gagal/); assert.match(response(), /INVALID_GRANT/); assert.match(response(), /Google menolak kredensial/);
  responses = [new Error('Failed to fetch')]; await send();
  assert.match(alert(), /Tidak dapat menghubungi server/); assert.match(status(), /hasil belum diketahui: 5; belum dicoba: 7/);
  responses = [new Response('', { status: 502 })]; await send(); assert.match(response(), /Respons kosong/);
  responses = [new Response('<h1>Terjadi masalah</h1>', { status: 200, headers: { 'Content-Type': 'text/html' } })]; await send();
  assert.match(alert(), /HTTP 200/); assert.match(response(), /Terjadi masalah/);
  responses = [Response.json({ ok: true, sent: 0, failed: 5, requested: 5 }), Response.json({ ok: true, sent: 5, failed: 0, requested: 5 }), Response.json({ ok: true, sent: 2, failed: 0, requested: 2 })];
  await send(); assert.match(alert(), /HTTP 200/); assert.match(status(), /Diterima Firebase: 7\. Gagal: 5/);
  assert.match(alert(), /belum memberikan alasan/); assert.match(response(), /"failed": 5/);
  responses = [Response.json({ ok: true, sent: 0, failed: 5, requested: 5, reasons: { FCM_403: 5 } }), Response.json({ ok: true, sent: 5, failed: 0, requested: 5 }), Response.json({ ok: true, sent: 2, failed: 0, requested: 2 })];
  await send(); assert.match(alert(), /Firebase menolak akses/);
  responses = [Response.json({ ok: true, sent: 4, failed: 0, unknown: 1, requested: 5, reasons: { FCM_NETWORK: 1 } }), Response.json({ ok: true, sent: 5, failed: 0, requested: 5 }), Response.json({ ok: true, sent: 2, failed: 0, requested: 2 })];
  await send(); assert.match(status(), /Hasil belum diketahui: 1/); assert.match(alert(), /mungkin sudah diterima/);
  console.log('PASS: respons 502 HTML, JSON, jaringan, respons kosong, 200 tidak valid dan hasil parsial.');
} finally { if (root) await act(async () => root.unmount()); dom.window.close(); fs.rmSync(dir, { recursive: true, force: true }); }
