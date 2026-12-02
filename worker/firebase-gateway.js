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
  // Worker dengan compatibility date proyek mendukung manual, bukan error.
  // Redirect tidak diikuti; pemanggil memperlakukan respons 3xx sebagai gagal.
  try { return await fetch(url, { ...init, signal: controller.signal, redirect: 'manual' }); }
  finally { clearTimeout(timer); }
}
class FirebaseAuthError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}

// Hanya kode tetap yang dikembalikan; exception, kredensial dan respons mentah
// Google tidak boleh bocor lewat UI, log, atau JSON ke browser.
function authFailure(error) {
  const messages = {
    PRIVATE_KEY: 'Format private key tidak dapat dibaca Worker. Periksa file JSON service account asli.',
    SIGNATURE: 'Worker tidak dapat membuat tanda tangan autentikasi.',
    OAUTH_TIMEOUT: 'Koneksi Worker ke Google OAuth melewati batas waktu.',
    OAUTH_NETWORK: 'Worker tidak dapat terhubung ke Google OAuth.',
    INVALID_GRANT: 'Google menolak kredensial. Periksa status service account, key, dan kecocokan file JSON.',
    INVALID_CLIENT: 'Google menolak identitas service account. Periksa status akun dan file JSON.',
    INVALID_SCOPE: 'Google menolak cakupan akses Firebase yang diminta.',
    UNAUTHORIZED_CLIENT: 'Google menolak otorisasi service account; periksa status dan kebijakan akun.',
    INVALID_REQUEST: 'Google menolak format permintaan autentikasi Worker.',
    OAUTH_REJECTED: 'Google menolak permintaan autentikasi. Periksa status service account dan kebijakan Google Cloud.',
    OAUTH_RESPONSE: 'Google tidak mengembalikan token autentikasi yang dapat digunakan.',
    AUTH_UNKNOWN: 'Tahap autentikasi tidak dapat dipastikan.',
  };
  const code = error instanceof FirebaseAuthError && Object.prototype.hasOwnProperty.call(messages, error.code) ? error.code : 'AUTH_UNKNOWN';
  const status = error instanceof FirebaseAuthError && Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 0;
  return { ok: false, message: `Autentikasi Firebase gagal: ${messages[code]} Firebase belum menerima broadcast.`, auth_stage: code, ...(status ? { oauth_http_status: status } : {}) };
}

async function accessToken(account) {
  let key;
  try {
    const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
    const keyBytes = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
    key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch { throw new FirebaseAuthError('PRIVATE_KEY'); }
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(encoder.encode(JSON.stringify({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })));
  const unsigned = `${header}.${claims}`;
  let signature;
  try { signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned)); }
  catch { throw new FirebaseAuthError('SIGNATURE'); }
  const form = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(new Uint8Array(signature))}` });
  let res;
  try { res = await fetchTimed('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() }); }
  catch (error) { throw new FirebaseAuthError(error?.name === 'AbortError' || error?.name === 'TimeoutError' ? 'OAUTH_TIMEOUT' : 'OAUTH_NETWORK'); }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const codes = { invalid_grant: 'INVALID_GRANT', invalid_client: 'INVALID_CLIENT', invalid_scope: 'INVALID_SCOPE', unauthorized_client: 'UNAUTHORIZED_CLIENT', invalid_request: 'INVALID_REQUEST' };
    const code = typeof json?.error === 'string' && Object.prototype.hasOwnProperty.call(codes, json.error) ? codes[json.error] : 'OAUTH_REJECTED';
    throw new FirebaseAuthError(code, res.status);
  }
  if (typeof json?.access_token !== 'string' || !json.access_token) throw new FirebaseAuthError('OAUTH_RESPONSE');
  return json.access_token;
}
async function sendOne(device, payload, token, withReason = false) {
  const notification = { title: payload.title, body: payload.body };
  if (payload.image) notification.image = payload.image;
  try {
    const res = await fetchTimed(`https://fcm.googleapis.com/v1/projects/${PROJECT}/messages:send`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: { token: device.token, notification } }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && typeof data?.name === 'string' && data.name) return { id: device.id, status: 'sent' };
    const details = Array.isArray(data?.error?.details) ? data.error.details : [];
    const invalid = res.status === 404 && details.some(d => d?.errorCode === 'UNREGISTERED');
    const reason = invalid ? 'UNREGISTERED' : details.some(d => d?.errorCode === 'SENDER_ID_MISMATCH') ? 'SENDER_ID_MISMATCH' : res.status === 403 ? 'FCM_403' : res.status === 400 ? 'FCM_400' : res.status === 429 ? 'FCM_429' : res.status >= 500 ? 'FCM_5XX' : 'FCM_OTHER';
    return { id: device.id, status: invalid ? 'invalid' : 'failed', ...(withReason ? { reason } : {}) };
  } catch { return withReason ? { id: device.id, status: 'unknown', reason: 'FCM_NETWORK' } : { id: device.id, status: 'failed' }; }
}

function serviceAccount(env) {
  let account;
  try { account = JSON.parse(String(env.FIREBASE_SERVICE_ACCOUNT_JSON || '')); } catch { return null; }
  if (!account || account.type !== 'service_account' || account.project_id !== PROJECT || typeof account.client_email !== 'string' || !account.client_email || typeof account.private_key !== 'string' || !account.private_key) return null;
  return account;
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
  const account = serviceAccount(env);
  if (!account) return reply({ ok: false, message: 'Service account Firebase belum dikonfigurasi.' }, 503);
  let token;
  try { token = await accessToken(account); } catch (error) { return reply(authFailure(error), 502); }
  const results = await Promise.all(payload.devices.map(device => sendOne(device, payload, token)));
  return reply({ ok: true, results });
}

// Browser hanya mengirim sesi admin dan ID perangkat; token FCM dan shared key
// tetap berada di komunikasi Worker ke PHP, tidak pernah dikirim ke browser.
export async function handleFirebaseBroadcast(request, env, callPhp) {
  const origin = request.headers.get('Origin') || '';
  const allowed = new Set(['https://boosteryuk.com', 'https://www.boosteryuk.com', 'https://app.boosteryuk.com']);
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'Origin' };
  if (origin && allowed.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (origin && !allowed.has(origin)) return out({ ok: false, message: 'Asal permintaan tidak diizinkan.' }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' } });
  if (request.method !== 'POST') return out({ ok: false, message: 'Gunakan POST.' }, 405);
  const key = String(env.PUSH_GATEWAY_KEY || '').trim();
  if (!/^[a-f0-9]{64}$/.test(key)) return out({ ok: false, message: 'Kunci gateway push di Worker belum valid.' }, 503);
  let payload;
  try { payload = await readLimited(request); } catch { return out({ ok: false, message: 'Data broadcast tidak valid.' }, 400); }
  if (!payload || typeof payload.token !== 'string' || !payload.token.trim() || payload.token.length > 2048 ||
      !Array.isArray(payload.ids) || payload.ids.length < 1 || payload.ids.length > 5 ||
      payload.ids.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(payload.ids).size !== payload.ids.length ||
      !validPayload({ ...payload, devices: [{ id: 1, token: 'x'.repeat(20) }] })) {
    return out({ ok: false, message: 'Judul, pesan, gambar, sesi, atau perangkat tidak valid.' }, 400);
  }
  let prepared;
  try { prepared = await callPhp({ action: 'worker_prepare', token: payload.token, ids: payload.ids }, key); }
  catch { return out({ ok: false, message: 'Worker tidak dapat menghubungi server PHP untuk memeriksa admin dan perangkat. Firebase belum dihubungi.' }, 502); }
  if (prepared.status !== 200 || !prepared.body || prepared.body.ok !== true || !Array.isArray(prepared.body.devices)) {
    if (prepared.status === 401) return out({ ok: false, message: 'Sesi admin tidak valid. Silakan login ulang.' }, 401);
    if (prepared.status === 403) return out({ ok: false, message: 'Akses ditolak. Periksa role admin dan kesesuaian kunci Worker dengan PHP.' }, 403);
    if (prepared.status === 503) return out({ ok: false, message: 'Server PHP belum siap atau kunci gateway belum valid.' }, 503);
    return out({ ok: false, message: 'Server PHP tidak memberikan data perangkat yang valid. Firebase belum dihubungi.' }, 502);
  }
  const devices = prepared.body.devices;
  const ids = new Set(payload.ids), seen = new Set();
  if (devices.length > payload.ids.length) return out({ ok: false, message: 'Data perangkat dari server PHP tidak valid. Firebase belum dihubungi.' }, 502);
  for (const d of devices) {
    if (!d || !Number.isSafeInteger(d.id) || !ids.has(d.id) || seen.has(d.id) || typeof d.token !== 'string' || d.token.length < 20 || d.token.length > 1024 || !/^[a-f0-9]{64}$/.test(d.hash || '')) {
      return out({ ok: false, message: 'Data perangkat dari server PHP tidak valid. Firebase belum dihubungi.' }, 502);
    }
    seen.add(d.id);
  }
  if (!devices.length) return out({ ok: true, sent: 0, failed: payload.ids.length, unknown: 0, requested: payload.ids.length, reasons: { DEVICE_MISSING: payload.ids.length } });
  const account = serviceAccount(env);
  if (!account) return out({ ok: false, message: 'Service account Firebase di Worker belum valid.' }, 503);
  let token;
  try { token = await accessToken(account); } catch (error) { return out(authFailure(error), 502); }
  const results = await Promise.all(devices.map(device => sendOne(device, payload, token, true)));
  const sent = results.filter(r => r.status === 'sent').length;
  const reasons = {};
  const missing = payload.ids.length - devices.length;
  if (missing) reasons.DEVICE_MISSING = missing;
  for (const result of results) if (result.reason) reasons[result.reason] = (reasons[result.reason] || 0) + 1;
  const invalid = results.filter(r => r.status === 'invalid').map(r => ({ id: r.id, hash: devices.find(d => d.id === r.id).hash }));
  let warning = '';
  if (invalid.length) {
    try {
      const cleaned = await callPhp({ action: 'worker_cleanup', token: payload.token, invalid }, key);
      if (cleaned.status !== 200 || cleaned.body?.ok !== true) warning = 'Token yang tidak terdaftar belum dapat dibersihkan; muat ulang perangkat.';
    } catch { warning = 'Token yang tidak terdaftar belum dapat dibersihkan; muat ulang perangkat.'; }
  }
  const unknown = results.filter(r => r.status === 'unknown').length;
  return out({ ok: true, sent, failed: payload.ids.length - sent - unknown, unknown, requested: payload.ids.length, reasons, ...(warning ? { warning } : {}) });
}
