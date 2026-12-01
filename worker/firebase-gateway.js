// Server-to-server FCM gateway. Firebase credentials exist only as Worker secrets.
const PROJECT = 'boosteryuk';
const MAX_BODY = 16384;
const encoder = new TextEncoder();

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
function b64url(bytes) {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function sameKey(supplied, expected) {
  if (!/^[a-f0-9]{64}$/.test(supplied) || !/^[a-f0-9]{64}$/.test(expected)) return false;
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', encoder.encode(supplied)), crypto.subtle.digest('SHA-256', encoder.encode(expected))]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
async function readLimited(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY || !request.body) throw new Error('invalid body');
  const reader = request.body.getReader();
  let length = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_BODY) { await reader.cancel(); throw new Error('body too large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let pos = 0;
  for (const chunk of chunks) { bytes.set(chunk, pos); pos += chunk.length; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
function validPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  if (typeof payload.title !== 'string' || !payload.title.trim() || Array.from(payload.title).length > 100) return false;
  if (typeof payload.body !== 'string' || !payload.body.trim() || Array.from(payload.body).length > 500) return false;
  if (typeof payload.image !== 'string' || payload.image.length > 2048) return false;
  if (payload.image) {
    try { const url = new URL(payload.image); if (url.protocol !== 'https:' || url.username || url.password) return false; } catch { return false; }
  }
  if (!Array.isArray(payload.devices) || payload.devices.length < 1 || payload.devices.length > 5) return false;
  const ids = new Set();
  for (const d of payload.devices) {
    if (!d || !Number.isSafeInteger(d.id) || d.id <= 0 || ids.has(d.id) || typeof d.token !== 'string' || d.token.length < 20 || d.token.length > 1024) return false;
    ids.add(d.id);
  }
  return true;
}
async function fetchTimed(url, init) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try { return await fetch(url, { ...init, signal: controller.signal, redirect: 'error' }); }
  finally { clearTimeout(timer); }
}
async function accessToken(account) {
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const keyBytes = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(encoder.encode(JSON.stringify({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })));
  const unsigned = `${header}.${claims}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned));
  const form = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(new Uint8Array(signature))}` });
  const res = await fetchTimed('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  const json = await res.json().catch(() => null);
  if (!res.ok || typeof json?.access_token !== 'string' || !json.access_token) throw new Error('oauth failed');
  return json.access_token;
}
async function sendOne(device, payload, token) {
  const notification = { title: payload.title, body: payload.body };
  if (payload.image) notification.image = payload.image;
  try {
    const res = await fetchTimed(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: { token: device.token, notification } }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && typeof data?.name === 'string' && data.name) return { id: device.id, status: 'sent' };
    const invalid = res.status === 404 && Array.isArray(data?.error?.details) && data.error.details.some(d => d?.errorCode === 'UNREGISTERED');
    return { id: device.id, status: invalid ? 'invalid' : 'failed' };
  } catch { return { id: device.id, status: 'failed' }; }
}

export async function handleFirebaseGateway(request, env) {
  if (request.method !== 'POST') return reply({ ok: false, message: 'Gunakan POST.' }, 405);
  // CLI secret input can end with a newline; key material is strictly hex.
  const expected = String(env.PUSH_GATEWAY_KEY || '').trim();
  if (!/^[a-f0-9]{64}$/.test(expected)) return reply({ ok: false, message: 'Gateway push belum dikonfigurasi.' }, 503);
  if (!(await sameKey(request.headers.get('X-Push-Gateway-Key') || '', expected))) return reply({ ok: false, message: 'Akses ditolak.' }, 403);
  let payload;
  try { payload = await readLimited(request); } catch { return reply({ ok: false, message: 'Data gateway tidak valid.' }, 400); }
  if (!validPayload(payload)) return reply({ ok: false, message: 'Data gateway tidak valid.' }, 400);
  let account;
  try { account = JSON.parse(String(env.FIREBASE_SERVICE_ACCOUNT_JSON || '')); } catch { account = null; }
  if (!account || account.type !== 'service_account' || account.project_id !== PROJECT || typeof account.client_email !== 'string' || !account.client_email || typeof account.private_key !== 'string' || !account.private_key) {
    return reply({ ok: false, message: 'Service account Firebase belum dikonfigurasi.' }, 503);
  }
  let token;
  try { token = await accessToken(account); } catch { return reply({ ok: false, message: 'Autentikasi Firebase gagal.' }, 502); }
  const results = await Promise.all(payload.devices.map(device => sendOne(device, payload, token)));
  return reply({ ok: true, results });
}
