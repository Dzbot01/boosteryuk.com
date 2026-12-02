// R2 tiruan: hanya file rilis publik yang boleh dilayani.
import assert from 'node:assert/strict';
import worker from '../worker/app-api-proxy.js';
const objects = { 'version.json': '{"versionCode":2}', 'app-release.apk': 'APK-test' };
const seen = [];
const env = {
  APP_RELEASES: {
    async get(key) { seen.push(['get', key]); return key in objects ? { size: objects[key].length, body: objects[key] } : null; },
    async head(key) { seen.push(['head', key]); return key in objects ? { size: objects[key].length } : null; },
  },
  ASSETS: { fetch: async () => new Response('aset lainnya') },
};
const run = (path, method = 'GET', e = env) => worker.fetch(new Request('https://boosteryuk.com' + path, { method }), e, {});
let res = await run('/app/version.json?t=123'); assert.equal(res.status, 200); assert.equal(await res.text(), objects['version.json']); assert.match(res.headers.get('Content-Type'), /application\/json/); assert.equal(res.headers.get('Cache-Control'), 'no-store');
res = await run('/app/app-release.apk'); assert.equal(await res.text(), 'APK-test'); assert.match(res.headers.get('Content-Type'), /application\/vnd.android.package-archive/); assert.match(res.headers.get('Content-Disposition'), /attachment/);
res = await run('/app/app-release.apk', 'HEAD'); assert.equal(res.status, 200); assert.equal(await res.text(), ''); assert.deepEqual(seen.at(-1), ['head', 'app-release.apk']);
res = await run('/app/version.json', 'POST'); assert.equal(res.status, 405); assert.equal(res.headers.get('Allow'), 'GET, HEAD');
const before = seen.length; res = await run('/app/private.json'); assert.equal(await res.text(), 'aset lainnya'); assert.equal(seen.length, before);
res = await run('/app/version.json', 'GET', { ...env, APP_RELEASES: undefined }); assert.equal(res.status, 503);
res = await run('/app/version.json', 'GET', { ...env, APP_RELEASES: { get: async () => null } }); assert.equal(res.status, 404);
res = await run('/app/version.json', 'GET', { ...env, APP_RELEASES: { get: async () => { throw new Error('rahasia'); } } }); assert.equal(res.status, 503); assert.doesNotMatch(await res.text(), /rahasia/);
console.log('PASS: dua file rilis, HTTP method, HEAD, no-store, R2 hilang dan tanpa akses file lain.');
