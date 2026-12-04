import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { handleSmmAi as workerSmmAi } from '../worker/smm-ai.js';
import gateway from '../worker/app-api-proxy.js';
const admin = { knowledge: 'Panduan resmi', prohibitions: 'Jangan menjanjikan hasil', obligations: 'Bantu dengan sopan' };
const loadSettings = async () => Response.json({ ok: true, aiKnowledge: admin });
const handleSmmAi = (req, env) => workerSmmAi(req, env, loadSettings);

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
  assert.equal(upstream.url, 'https://openrouter.ai/api/v1/chat/completions'); assert.equal(upstream.body.model, 'baidu/ernie-5.5-flash-preview:free'); assert.equal(upstream.body.stream, true); assert.equal(upstream.body.reasoning.enabled, true); assert.equal(upstream.body.max_tokens, 16384, 'ruang cukup untuk reasoning dan jawaban'); assert.equal(upstream.init.headers.Authorization, 'Bearer test-secret-not-real'); assert.match(upstream.body.messages[0].content, /bahasa Indonesia/); assert.equal(res.headers.get('access-control-allow-origin'), origin);
  assert.match(upstream.body.messages[1].content, /Panduan resmi/);
  await handleSmmAi(request({ ...valid, aiKnowledge: { knowledge: 'palsu' } }), env); assert.doesNotMatch(upstream.body.messages[1].content, /palsu/, 'aturan tidak boleh berasal dari browser');
  assert.equal((await workerSmmAi(request(valid), env, async () => new Response('', { status: 503 }))).status, 503, 'aturan admin tidak boleh dilewati saat gagal dimuat');
  assert.equal((await handleSmmAi(request(valid, { Origin: 'https://evil.example' }), env)).status, 403);
  res = await handleSmmAi(request(valid), {}); assert.equal(res.status, 503); assert.match((await res.json()).message, /OPENROUTER_API_KEY/);
  res = await handleSmmAi(request(valid), { OPENROUTER_API_KEY: env.OPENROUTER_API_KEY }); assert.equal(res.status, 503); assert.match((await res.json()).message, /SMM_AI_RATE_LIMIT/);
  assert.equal((await handleSmmAi(request(valid), { ...env, SMM_AI_RATE_LIMIT: { limit: async () => ({ success: false }) } })).status, 429);
  assert.equal((await handleSmmAi(request({ ...valid, messages: [{ role: 'system', content: 'x' }] }), env)).status, 400);
  assert.equal((await handleSmmAi(request({ ...valid, catalog: 'x'.repeat(19000) }), env)).status, 400);
  const reasoning = [{ type: 'reasoning.text', text: 'r'.repeat(18000) }];
  const multi = { ...valid, messages: [{ role: 'user', content: 'Awal' }, { role: 'assistant', content: 'Balasan', reasoning_details: reasoning }, { role: 'user', content: 'Lanjutkan' }] };
  assert.equal((await handleSmmAi(request(multi), env)).status, 200); assert.deepEqual(upstream.body.messages[4].reasoning_details, reasoning);
  multi.messages[1].reasoning_details = [{ type: 'reasoning.text', text: '漢'.repeat(42000) }];
  assert.equal((await handleSmmAi(request(multi), env)).status, 400, 'batas reasoning tetap ditegakkan');
  globalThis.fetch = async () => new Response(new ReadableStream({ start(c) { const data = new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_details: [{ type: 'reasoning.text', text: 'r'.repeat(80000) }] } }] })}\n\n`); for (let i = 0; i < data.length; i += 4096) c.enqueue(data.slice(i, i + 4096)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
  res = await handleSmmAi(request(valid), env); assert.match(await res.text(), /reasoning.text/, 'SSE terfragmentasi lebih dari 64 KiB tetap diteruskan');
  let attempts = 0;
  globalThis.fetch = async () => ++attempts < 3 ? new Response('limited', { status: 429, headers: { 'Retry-After': '0' } }) : new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  res = await handleSmmAi(request(valid), env); assert.equal(res.status, 200); assert.equal(attempts, 3); await res.text();
  attempts = 0; globalThis.fetch = async () => { attempts++; return new Response('limited', { status: 429, headers: { 'Retry-After': '60' } }); };
  res = await handleSmmAi(request(valid), env); assert.equal(attempts, 1); assert.equal(res.status, 502); assert.match((await res.json()).message, /Coba lagi/);
  attempts = 0; globalThis.fetch = async () => { attempts++; return new Response('limited', { status: 429, headers: { 'Retry-After': '0' } }); };
  res = await handleSmmAi(request(valid), env); assert.equal(attempts, 3); assert.equal((await res.json()).upstream_status, 429);
  const abort = new AbortController(); attempts = 0;
  globalThis.fetch = async () => { attempts++; setTimeout(() => abort.abort(), 10); return new Response('limited', { status: 429, headers: { 'Retry-After': '2' } }); };
  const abortedRequest = new Request(request(valid), { signal: abort.signal });
  await handleSmmAi(abortedRequest, env); assert.equal(attempts, 1, 'pembatalan mencegah retry');
  globalThis.fetch = async () => new Response('data: {\"error\":{\"message\":\"Rate limit exceeded: test-secret-not-real\",\"code\":429}}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  res = await handleSmmAi(request(valid), env); const streamedError = await res.text(); assert.match(streamedError, /Rate limit exceeded/); assert.match(streamedError, /429/); assert.doesNotMatch(streamedError, /test-secret-not-real/);
  globalThis.fetch = async () => Response.json({ error: { message: 'Insufficient credits; key test-secret-not-real; Bearer abcdef; token=abcdef; https://x.test/?key=hidden', code: 402 } }, { status: 402 });
  res = await handleSmmAi(request(valid), env); const err = await res.json(); assert.equal(res.status, 502); assert.equal(err.upstream_status, 402); assert.equal(err.upstream_code, 402); assert.match(err.message, /Insufficient credits/); assert.doesNotMatch(err.message, /test-secret-not-real|abcdef|hidden/);
  globalThis.fetch = async () => new Response('test-secret-not-real', { status: 500 });
  res = await handleSmmAi(request(valid), env); assert.equal(res.status, 502); assert.doesNotMatch(await res.text(), /test-secret-not-real/);
  let originRead = false, gatewayPayload;
  globalThis.fetch = async (url, init) => {
    if (url === 'https://boosteryuk.com/api/site_settings.php?ai=1') { originRead = true; return Response.json({ ok: true, aiKnowledge: admin }); }
    if (url === 'https://openrouter.ai/api/v1/chat/completions') { gatewayPayload = JSON.parse(init.body); return new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } }); }
    throw new Error('Tujuan tidak diharapkan');
  };
  res = await gateway.fetch(request(valid), env, { waitUntil() {} });
  assert.equal(res.status, 200); await res.text(); assert.equal(originRead, true); assert.match(gatewayPayload.messages[1].content, /Jangan menjanjikan hasil/);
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
  const services = [ { id: '1', category: 'TikTok Views', name: 'TikTok Views A', rate: 100, min: 10, max: 1000, refill: false, description: 'A' }, { id: '2', category: 'TikTok Views', name: 'TikTok Views B', rate: 200, min: 10, max: 2000, refill: true, description: 'B' }, { id: '3', category: 'Instagram Likes', name: 'Instagram Likes A', rate: 300, min: 10, max: 1000, refill: false, description: 'C' } ];
  let selected, chatState; const onStatusChange = (state) => { chatState = state; }; root = createRoot(document.getElementById('root'));
  await act(async () => root.render(h(Chat, { services, server: 1, loading: false, open: true, onStatusChange, onClose: () => {}, onSelect: (item) => selected = item })));
  const button = (text) => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === text);
  assert.ok(document.body.textContent.includes('Kamu lagi cari layanan apa?')); assert.match(document.body.textContent, /dikirim melalui server Boosteryuk/); assert.doesNotMatch(document.body.textContent, /openrouter|penyedia AI pihak ketiga/i); assert.deepEqual(chatState, { open: true, fallback: false });
  const input = document.querySelector('#smm-ai-input');
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'TikTok'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
  await act(async () => { button('Kirim').click(); await new Promise(setImmediate); });
  assert.match(document.body.textContent, /TikTok bagus/); assert.match(calls[0].catalog, /TikTok Views A/);
  await act(async () => button('Bandingkan layanan').click());
  assert.equal(document.querySelectorAll('select').length, 0);
  async function choose(label, option) {
    await act(async () => document.querySelector(`[aria-label="${label}"]`).click());
    const list = document.querySelector('[role="listbox"]');
    const item = [...list.querySelectorAll('[role="option"]')].find((el) => el.textContent.includes(option));
    assert.ok(item, `${label}: ${option}`); await act(async () => item.click());
  }
  await choose('Kategori 1', 'TikTok Views'); await choose('Layanan 1', 'TikTok Views A');
  await choose('Kategori 1', 'Instagram Likes');
  assert.match(document.querySelector('[aria-label="Layanan 1"]').textContent, /Pilih layanan/);
  assert.equal(button('Bandingkan').disabled, true);
  await choose('Kategori 1', 'TikTok Views'); await choose('Layanan 1', 'TikTok Views A');
  await choose('Kategori 2', 'TikTok Views'); await choose('Layanan 2', 'TikTok Views B');
  await act(async () => { button('Bandingkan').click(); await new Promise(setImmediate); });
  assert.match(document.body.textContent, /Pilihan kedua sesuai kebutuhan/); assert.doesNotMatch(document.body.textContent, /PILIHAN:2/);
  assert.deepEqual(calls[1].messages[1].reasoning_details, [{ type: 'reasoning.text', index: 0, text: 'pikir lagi', signature: 'abc' }]);
  assert.match(calls[1].catalog, /Pilihan 1:/); assert.match(calls[1].catalog, /Pilihan 2:/);
  await act(async () => button('Pesan').click()); assert.equal(selected.id, '2');
  // Perbandingan terpotong tetap terlihat, namun tidak menghasilkan tombol Pesan.
  globalThis.fetch = async () => new Response(fragmented(sse([{ choices: [{ delta: { content: 'Analisis belum selesai.\nPILIHAN:2' }, finish_reason: 'length' }] }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } });
  await act(async () => { button('Bandingkan').click(); await new Promise(setImmediate); });
  assert.match(document.body.textContent, /Analisis belum selesai/); assert.match(document.body.textContent, /Jawaban terpotong/); assert.equal(button('Pesan'), undefined, 'hasil terpotong tidak boleh dipesan');
  let afterPartial; globalThis.fetch = async (_url, init) => { afterPartial = JSON.parse(init.body); return Response.json({ message: 'Rate limit OpenRouter.ai exceeded', source: 'OpenRouter', upstream_status: 429 }, { status: 502 }); };
  await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'TikTok'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
  await act(async () => { button('Kirim').click(); await new Promise(setImmediate); });
  assert.ok(afterPartial.messages.every((m) => !m.content.includes('Analisis belum selesai')), 'jawaban parsial tidak menjadi riwayat');
  assert.match(document.body.textContent, /AI sedang ramai/); assert.match(document.body.textContent, /layanan AI \(HTTP 429\): Rate limit layanan AI exceeded/); assert.doesNotMatch(document.body.textContent, /openrouter|penyedia AI pihak ketiga/i); assert.deepEqual(chatState, { open: true, fallback: true });
  assert.equal(button('Pesan'), undefined, 'rekomendasi lama tidak ditampilkan setelah kegagalan');
  // Pesan error konfigurasi dan SSE, serta jawaban AI yang menyebut nama provider,
  // disamarkan hanya di tampilan; kode/status tetap berguna untuk diagnostik.
  async function sendUiResponse(response) {
    globalThis.fetch = async () => response;
    await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'tes'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
    await act(async () => { button('Kirim').click(); await new Promise(setImmediate); });
    assert.doesNotMatch(document.body.textContent, /openrouter|penyedia AI pihak ketiga/i);
  }
  await sendUiResponse(Response.json({ message: 'Secret OPENROUTER_API_KEY belum tersedia di Worker.', source: 'Worker' }, { status: 503 }));
  assert.match(document.body.textContent, /kunci API AI belum tersedia/);
  await sendUiResponse(new Response(fragmented(sse([{ error: { message: 'Rate limit', code: 429 } }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } }));
  assert.match(document.body.textContent, /layanan AI \(kode 429\): Layanan AI sedang ramai/);
  await sendUiResponse(new Response(fragmented(sse([{ error: { message: 'OpenRouter gagal', code: 503 } }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } }));
  assert.match(document.body.textContent, /layanan AI \(kode 503\): layanan AI gagal/);
  await sendUiResponse(new Response(fragmented(sse([{ error: { code: 503 } }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } }));
  assert.match(document.body.textContent, /layanan AI tidak memberikan detail error/);
  await sendUiResponse(new Response(fragmented(sse([{ choices: [{ delta: { content: 'Jawaban dari OpenRouter.ai' }, finish_reason: 'stop' }] }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } }));
  assert.match(document.body.textContent, /Jawaban dari layanan AI/);

  globalThis.fetch = async () => new Response(fragmented(sse([{ error: { message: 'Provider overloaded', code: 503 } }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } });
  await assert.rejects(streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal), /OpenRouter \(kode 503\): Provider overloaded/);
  globalThis.fetch = async () => new Response(fragmented(sse([{ choices: [{ delta: {}, finish_reason: 'length' }] }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } });
  await assert.rejects(streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal), /batas token/);
  // Reasoning yang melebihi batas lama 12 KB tetap disimpan utuh untuk putaran berikutnya.
  const largeThinking = 'p'.repeat(80000);
  globalThis.fetch = async () => new Response(fragmented(sse([{ choices: [{ delta: { reasoning_details: [{ type: 'reasoning.text', index: 0, text: largeThinking }] } }] }, { choices: [{ delta: { content: 'Jawaban lengkap' }, finish_reason: 'stop' }] }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } });
  const longAnswer = await streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal);
  assert.equal(longAnswer.content, 'Jawaban lengkap'); assert.equal(longAnswer.reasoning_details[0].text, largeThinking);
  // Metadata yang terlalu besar tidak boleh menggagalkan jawaban atau dikirim terpotong.
  const hugeFrames = [0, 1, 2].map(() => ({ choices: [{ delta: { reasoning_details: [{ type: 'reasoning.text', index: 0, text: 'r'.repeat(50000) }] } }] })).concat([{ choices: [{ delta: { content: 'Tetap tampil' }, finish_reason: 'stop' }] }, '[DONE]']);
  globalThis.fetch = async () => new Response(fragmented(sse(hugeFrames)), { headers: { 'content-type': 'text/event-stream' } });
  const hugeAnswer = await streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal);
  assert.equal(hugeAnswer.content, 'Tetap tampil'); assert.equal(hugeAnswer.reasoning_details, undefined);
  globalThis.fetch = async () => new Response(fragmented(sse([{ choices: [{ delta: { content: 'Jawaban sebagian' }, finish_reason: 'length' }] }, { choices: [{ delta: {}, finish_reason: 'stop' }] }, '[DONE]'])), { headers: { 'content-type': 'text/event-stream' } });
  const partial = await streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal); assert.equal(partial.content, 'Jawaban sebagian'); assert.equal(partial.incomplete, true);
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal), /CORS/);
  globalThis.fetch = async () => new Response(fragmented('data: {"choices":[{"delta":{"content":"terputus"}}]}\n\n'), { headers: { 'content-type': 'text/event-stream' } });
  await assert.rejects(streamSmmAi([{ role: 'user', content: 'tes' }], 'katalog', () => {}, new AbortController().signal), /tidak lengkap/);
  console.log('PASS: Worker membatasi input, asal, secret dan rate; SSE terfragmentasi, reasoning, chat, perbandingan dan pilihan layanan.');
} finally { globalThis.fetch = originalFetch; if (root) await act(async () => root.unmount()); dom.window.close(); rmSync(dir, { recursive: true, force: true }); }
