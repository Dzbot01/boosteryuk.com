import assert from 'node:assert/strict';
import worker from '../worker/app-api-proxy.js';

const image = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
const id = 'a'.repeat(32);
const calls = [];
globalThis.fetch = async (url, init) => {
  calls.push({ url, method: init.method, body: init.body });
  if (init.method === 'POST') return Response.json({ ok: true, image_url: `https://app.boosteryuk.com/api/push.php?image=${id}` });
  return new Response(image, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
};
const ctx = { waitUntil() {} };
const env = { ASSETS: { fetch: async () => { throw new Error('Endpoint API tidak boleh jatuh ke SPA'); } } };
const postBody = JSON.stringify({ action: 'upload_image', token: 'admin-test', image_data: 'data:image/png;base64,dGVzdA==' });
let res = await worker.fetch(new Request('https://app.boosteryuk.com/api/push.php', { method: 'POST', headers: { 'content-type': 'application/json' }, body: postBody }), env, ctx);
assert.equal(res.status, 200);
assert.equal((await res.json()).image_url, `https://app.boosteryuk.com/api/push.php?image=${id}`);
assert.equal(calls[0].url, 'https://boosteryuk.com/api/push.php');
assert.equal(new TextDecoder().decode(calls[0].body), postBody);
res = await worker.fetch(new Request(`https://app.boosteryuk.com/api/push.php?image=${id}`), env, ctx);
assert.equal(res.status, 200); assert.equal(res.headers.get('content-type'), 'image/png');
assert.deepEqual(new Uint8Array(await res.arrayBuffer()), image);
assert.equal(calls[1].url, `https://boosteryuk.com/api/push.php?image=${id}`);
console.log('PASS: unggahan dan gambar biner melewati proxy Worker tanpa menjadi SPA.');
