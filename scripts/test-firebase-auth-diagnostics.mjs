// Diagnostik autentikasi Firebase hanya memakai nilai/kode yang aman.
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { handleFirebaseBroadcast, handleFirebaseGateway } from '../worker/firebase-gateway.js';
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = { type: 'service_account', project_id: 'boosteryuk', client_email: 'private@example.test', private_key: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };
const env = { PUSH_GATEWAY_KEY: 'a'.repeat(64), FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(account) };
const device = { id: 1, token: 'secret-fcm-' + 'x'.repeat(30), hash: 'b'.repeat(64) };
const payload = { token: 'secret-user-session', title: 'Tes', body: 'Pesan', image: '', ids: [1] };
const req = () => new Request('https://app.boosteryuk.com/api/push-broadcast', { method: 'POST', headers: { Origin: 'https://boosteryuk.com', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
const legacyReq = () => new Request('https://app.boosteryuk.com/api/push-gateway', { method: 'POST', headers: { 'X-Push-Gateway-Key': env.PUSH_GATEWAY_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: payload.title, body: payload.body, image: '', devices: [{ id: device.id, token: device.token }] }) });
const callPhp = async () => ({ status: 200, body: { ok: true, devices: [device] } });
let mode = '', calls = [];
globalThis.fetch = async (url, init) => {
  calls.push(url);
  assert.equal(url, 'https://oauth2.googleapis.com/token', 'tidak boleh mengirim FCM ketika autentikasi gagal');
  const jwt = new URLSearchParams(init.body).get('assertion').split('.');
  assert.equal(verify('RSA-SHA256', Buffer.from(`${jwt[0]}.${jwt[1]}`), pair.publicKey, Buffer.from(jwt[2], 'base64url')), true);
  if (mode === 'network') throw new Error('pesan-rahasia');
  if (mode === 'timeout') throw new DOMException('pesan-rahasia', 'AbortError');
  if (mode === 'invalid-grant') return Response.json({ error: 'invalid_grant', error_description: 'private-key-rahasia' }, { status: 400 });
  if (mode === 'invalid-client') return Response.json({ error: 'invalid_client' }, { status: 401 });
  if (mode === 'invalid-scope') return Response.json({ error: 'invalid_scope' }, { status: 400 });
  if (mode === 'unauthorized') return Response.json({ error: 'unauthorized_client' }, { status: 400 });
  if (mode === 'invalid-request') return Response.json({ error: 'invalid_request' }, { status: 400 });
  if (mode === 'other') return Response.json({ error: 'private-key-rahasia', error_description: 'private-key-rahasia' }, { status: 403 });
  if (mode === 'invalid-json') return new Response('private-key-rahasia', { status: 200 });
  throw new Error('mode tidak dikenal');
};
async function test(expected, expectedStatus = undefined, customEnv = env) {
  calls = [];
  const res = await handleFirebaseBroadcast(req(), customEnv, callPhp);
  assert.equal(res.status, 502); assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://boosteryuk.com');
  const data = await res.json(); assert.equal(data.auth_stage, expected); assert.equal(data.oauth_http_status, expectedStatus);
  assert.match(data.message, /Firebase belum menerima broadcast/);
  for (const secret of [account.private_key, account.client_email, env.PUSH_GATEWAY_KEY, device.token, payload.token, 'pesan-rahasia', 'private-key-rahasia']) assert(!JSON.stringify(data).includes(secret));
  return data;
}
await test('PRIVATE_KEY', undefined, { ...env, FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ ...account, private_key: 'bad-secret' }) });
assert.equal(calls.length, 0, 'private key tidak valid tidak menghubungi Google');
const cryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
const realCrypto = globalThis.crypto;
try {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { subtle: { importKey: realCrypto.subtle.importKey.bind(realCrypto.subtle), sign: async () => { throw new Error('pesan-rahasia'); } } } });
  await test('SIGNATURE'); assert.equal(calls.length, 0, 'gagal tanda tangan tidak menghubungi Google');
} finally { Object.defineProperty(globalThis, 'crypto', cryptoDescriptor); }
for (const [input, code, status] of [['network', 'OAUTH_NETWORK'], ['timeout', 'OAUTH_TIMEOUT'], ['invalid-grant', 'INVALID_GRANT', 400], ['invalid-client', 'INVALID_CLIENT', 401], ['invalid-scope', 'INVALID_SCOPE', 400], ['unauthorized', 'UNAUTHORIZED_CLIENT', 400], ['invalid-request', 'INVALID_REQUEST', 400], ['other', 'OAUTH_REJECTED', 403], ['invalid-json', 'OAUTH_RESPONSE']]) {
  mode = input; await test(code, status); assert.equal(calls.length, 1);
}
mode = 'invalid-grant'; calls = [];
const oldResponse = await handleFirebaseGateway(legacyReq(), env);
assert.equal(oldResponse.status, 502); assert.equal((await oldResponse.json()).auth_stage, 'INVALID_GRANT');
console.log('PASS: tahap key, jaringan, timeout, kode OAuth dan respons tidak valid tanpa membocorkan rahasia.');
