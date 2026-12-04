import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { handleSmmAi } from '../worker/smm-ai.js';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const origin = 'https://boosteryuk.com';
const env = { OPENROUTER_API_KEY: 'test-secret-not-real', SMM_AI_RATE_LIMIT: { limit: async () => ({ success: true }) } };
const request = (body, headers = {}) => new Request('https://app.boosteryuk.com/api/smm-ai', { method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': '1.2.3.4', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const valid = { catalog: 'Kategori TikTok', messages: [{ role: 'user', content: 'TikTok' }] };
const originalFetch = globalThis.fetch;
let upstream;
try {
  globalThis.fetch = async (url, init) => { upstream = { url, init, body: JSON.parse(init.body) }; return new Response('data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } }); };
  let res = await handleSmmAi(request(valid), env);
  assert.equal(res.status, 200); assert.equal(await res.text(), 'data: [DONE]\n\n');
  assert.equal(upstream.url, 'https://openrouter.ai/api/v1/chat/completions'); assert.equal(upstream.body.model, 'baidu/ernie-5.5-flash-preview:free'); assert.equal(upstream.body.stream, true); assert.equal(upstream.body.reasoning.enabled, true); assert.equal(upstream.init.headers.Authorization, 'Bearer test-secret-not-real'); assert.match(upstream.body.messages[0].content, /bahasa Indonesia/); assert.equal(res.headers.get('access-control-allow-origin'), origin);
  assert.equal((await handleSmmAi(request(valid, { Origin: 'https://evil.example' }), env)).status, 403);
  assert.equal((await handleSmmAi(request(valid), {})).status, 503);
  assert.equal((await handleSmmAi(request(valid), { ...env, SMM_AI_RATE_LIMIT: { limit: async () => ({ success: false }) } })).status, 429);
  assert.equal((await handleSmmAi(request({ ...valid, messages: [{ role: 'system', content: 'x' }] }), env)).status, 400);
  assert.equal((await handleSmmAi(request({ ...valid, catalog: 'x'.repeat(19000) }), env)).status, 400);
  globalThis.fetch = async () => new Response('data: {\"error\":{\"message\":\"secret upstream error\"}}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  res = await handleSmmAi(request(valid), env); assert.doesNotMatch(await res.text(), /secret/);
  globalThis.fetch = async () => new Response('secret upstream error', { status: 500 });
  res = await handleSmmAi(request(valid), env); assert.equal(res.status, 503); assert.doesNotMatch(await res.text(), /secret/);
} finally { globalThis.fetch = originalFetch; }

const dom = new JSDOM('<div id="root"></div>', { url: origin });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.MessageChannel = class { port1 = { onmessage: null }; port2 = { postMessage: () => setImmediate(() => this.port1.onmessage?.()) }; };
const dir = mkdtempSync(path.join(tmpdir(), 'smm-ai-')); let root, act;
const sse = (objects) => objects.map((x) => `data: ${typeof x === 'string' ? x : JSON.stringify(x)}\r\n\r\n`).join('');
const fragmented = (str) => { const bytes = new TextEncoder().encode(str); return new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } }); };
try {
  const { outputFiles } = await build({ stdin: { contents: "export {createElement,act} from 'react'; export {createRoot} from 'react-dom/client'; export {default as Chat} from './src/components/SmmAiChat'; export {streamSmmAi} from './src/services/smmAi';", resolveDir: process.cwd() }, bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic' });
  writeFileSync(path.join(dir, 'test.cjs'), outputFiles[0].text);
  const bundle = require(path.join(dir, 'test.cjs')); const { createElement: h, createRoot, Chat, streamSmmAi } = bundle; act = bundle.act;
  const first = sse([{ choices: [{ delta: { reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'pikir' }] } }] }, { choices: [{ delta: { reasoning_details: [{ type: 'reasoning.text', index: 0, text: ' lagi', signature: 'abc' }], content: 'TikTok bagus' } }] }, '[DONE]']);
  const second = sse([{ choices: [{ delta: { content: 'Pilihan kedua sesuai kebutuhan.\nPILIHAN:2' } }] }, '[DONE]']);
  let calls = []; globalThis.fetch = async (_url, init) => { calls.push(JSON.parse(init.body)); return new Response(fragmented(calls.length === 1 ? first : second), { headers: { 'content-type': 'text/event-stream' } }); };
  const services = [ { id: '1', category: 'TikTok Views', name: 'TikTok Views A', rate: 100, min: 10, max: 1000, refill: false, description: 'A' }, { id: '2', category: 'TikTok Views', name: 'TikTok Views B', rate: 200, min: 10, max: 2000, refill: true, description: 'B' } ];
  let selected, chatState; const onStatusChange = (state) => { chatState = state; }; root = createRoot(document.getElementById('root'));
  await act(async () => root.render(h(Chat, { services, server: 1, loading: false, onStatusChange, onSelect: (item) => selected = item })));
  const button = (text) => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === text);
  await act(async () => button('Pesan dengan AI').click()); assert.ok(document.body.textContent.includes('Kamu lagi cari layanan apa?')); assert.deepEqual(chatState, { open: true, fallback: false });
  const input = document.querySelector('#smm-ai-input');
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'TikTok'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
  await act(async () => { button('Kirim').click(); await new Promise(setImmediate); });
  assert.match(document.body.textContent, /TikTok bagus/); assert.match(calls[0].catalog, /TikTok Views A/);
  await act(async () => button('Bandingkan layanan').click());
  const selects = document.querySelectorAll('select'); assert.equal(selects.length, 4);
  async function change(el, value) { await act(async () => { el.value = value; el.dispatchEvent(new window.Event('change', { bubbles: true })); }); }
  await change(selects[0], 'tiktok views'); await change(selects[1], '1'); await change(selects[2], 'tiktok views'); await change(selects[3], '2');
  await act(async () => { button('Bandingkan').click(); await new Promise(setImmediate); });
  assert.match(document.body.textContent, /Pilihan kedua sesuai kebutuhan/); assert.doesNotMatch(document.body.textContent, /PILIHAN:2/);
  assert.deepEqual(calls[1].messages[1].reasoning_details, [{ type: 'reasoning.text', index: 0, text: 'pikir lagi', signature: 'abc' }]);
  assert.match(calls[1].catalog, /Pilihan 1:/); assert.match(calls[1].catalog, /Pilihan 2:/);
  await act(async () => button('Pesan').click()); assert.equal(selected.id, '2');
  globalThis.fetch = async () => new Response('{}', { status: 503 });
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'TikTok'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
  await act(async () => { button('Kirim').click(); await new Promise(setImmediate); });
  assert.match(document.body.textContent, /AI sedang bermasalah/); assert.deepEqual(chatState, { open: true, fallback: true });
  assert.equal(button('Pesan'), undefined, 'rekomendasi lama tidak ditampilkan setelah kegagalan');
  globalThis.fetch = async () => new Response(fragmented('data: {"choices":[{"delta":{"content":"terputus"}}]}\n\n'), { headers: { 'content-type': 'text/event-stream' } });
  await assert.rejects(streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal), /tidak lengkap/);
  console.log('PASS: Worker membatasi input, asal, secret dan rate; SSE terfragmentasi, reasoning, chat, perbandingan dan pilihan layanan.');
} finally { globalThis.fetch = originalFetch; if (root) await act(async () => root.unmount()); dom.window.close(); rmSync(dir, { recursive: true, force: true }); }
