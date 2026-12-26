// Uji penghubung bot/server.js ↔ bot hsin.js:
// isolasi config.json per user, pairing code/QR, webhook linked/expired,
// edit config.json, stop & restart bot, apikey tetap aman.
// Jalankan: node scripts/test-agent-bot-server.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Pastikan closure $arr() di agent_order.php menangkap $str (bila tidak, PHP 8 melempar
// "Value of type null is not callable" saat array_map memanggil $str).
const orderPhp = fs.readFileSync('php-api/agent_order.php', 'utf8');
assert.match(orderPhp, /\$arr\s*=\s*function\s*\([^)]*\)\s*use\s*\([^)]*\$str[^)]*\)/, 'closure $arr menangkap $str');
assert.match(orderPhp, /\$str\s*=\s*function\s*\([^)]*\)\s*use\s*\([^)]*\$cut[^)]*\)/, 'closure $str menangkap $cut');
const webhookPhp = fs.readFileSync('php-api/agent_webhook.php', 'utf8');
assert.match(webhookPhp, /agent_mark_linked|agent_refund_expired/, 'webhook memanggil lifecycle linked/expired');
assert.match(webhookPhp, /hash_equals/, 'webhook memverifikasi x-agent-token');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-bot-connector-'));
const botDir = path.join(tmp, 'hsin-master');
fs.mkdirSync(path.join(botDir, 'utils'), { recursive: true });
fs.writeFileSync(path.join(botDir, 'package.json'), JSON.stringify({ type: 'module' }));
fs.writeFileSync(path.join(botDir, 'utils', 'myfunction.js'), 'export const getConfig = () => JSON.parse(require("node:fs").readFileSync("./config.json","utf8"));');
// Fake hsin.js: ORD4 sengaja tidak menghasilkan kode pairing / tidak tertaut (uji expiry).
fs.writeFileSync(path.join(botDir, 'hsin.js'), `
import readline from 'node:readline/promises';
if (process.env.ORDER_ID === 'ORD4') {
  console.log('Menunggu autentikasi WhatsApp...');
  setInterval(() => {}, 60000);
} else {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const method = (await rl.question('❯ Select method [1/2]: ')).trim();
  const phone = method === '1' ? (await rl.question('❯ Enter phone number: ')).trim() : '';
  rl.close();
  if (method === '2') {
    console.log('Scan visual QR matrix below:');
    console.log('');
    console.log('████▀▀▀▀ ██▀▀██ ████');
    console.log('▀▀▀▀████ ▀▀██▀▀ ▀▀▀▀');
    console.log('Open WhatsApp ❯ Linked Devices ❯ Link a Device');
  } else if (method === '1') {
    console.log('\\\\x1b[90m┌─────────────────────────────────┐\\\\x1b[0m');
    console.log('│  ❖ WHATSAPP PAIRING CODE         │');
    console.log('│  Target : +' + phone + '            │');
    console.log('│  Code   : 1234 - 5678            │');
    console.log('└─────────────────────────────────┘');
  } else { console.log('bad method'); process.exit(1); }
  console.log('\\\\x1b[32m│  [+]  STATUS : CONNECTED        \\\\x1b[0m');
  console.log('│  ID     : 6288976577719@s.whatsapp.net │');
  (await import('node:fs')).writeFileSync('./database/session/session.db', 'fake-creds');
  setInterval(() => {}, 60000);
}
`);
const serverPath = path.join(tmp, 'server.cjs'); // salin tanpa package.json ESM induk → CJS
fs.copyFileSync('bot/server.js', serverPath);

const port = 18787;
const token = 'secret-test-token';
const webhooks = [];
const webhookSrv = http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => { b += c; });
  req.on('end', () => {
    if (req.headers['x-agent-token'] !== token) { res.writeHead(401); res.end('{}'); return; }
    try { webhooks.push(JSON.parse(b)); } catch {}
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
  });
});
await new Promise((r) => webhookSrv.listen(0, '127.0.0.1', r));
const webhookUrl = `http://127.0.0.1:${webhookSrv.address().port}/api/agent_webhook.php`;

const srv = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env, AGENT_PORT: String(port), AGENT_TOKEN: token, BOT_DIR: botDir,
    AGENT_SESSIONS_DIR: path.join(tmp, 'sessions'), AGENT_PAIR_TIMEOUT_MIN: '0.1',
    AGENT_WEBHOOK_URL: webhookUrl,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvLog = '';
srv.stdout.on('data', (d) => (srvLog += d));
srv.stderr.on('data', (d) => (srvLog += d));

const api = async (method, p, body) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, {
    method,
    headers: { 'x-agent-token': token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return [r.status, await r.json()];
};

const makeConfig = (botName, apikey) => ({
  botName, ownerName: 'Boosteryuk', botVersion: '1.0.0', ownerNumbers: ['6288976577719'],
  stickerData: { packname: 'Ai Asistent', author: 'Boosteryuk' },
  channelID: '120363429995207955@newsletter',
  prefix: { multi: true, single: '.', list: ['!', '.'] },
  kyyzz: { apikey, base: 'https://api.kyzzz.xyz' },
  messages: { wait: ['wait'], permission: { owner: 'o', group: 'g', private: 'p', admin: 'a', botAdmin: 'b', registered: 'r' } },
});

const waitFor = async (fn, timeoutMs = 10000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
};

try {
  await new Promise((r) => setTimeout(r, 400));
  const [hCode, health] = await fetch(`http://127.0.0.1:${port}/health`).then(async (r) => [r.status, await r.json()]);
  assert.equal(hCode, 200);
  assert.equal(health.ok, true);

  const unauth = await fetch(`http://127.0.0.1:${port}/session/ORD1`);
  assert.equal(unauth.status, 401, 'token wajib');

  const [badCode, badRes] = await api('POST', '/session', { orderId: 'BAD', email: 'a@b.com', config: { botName: 'x' } });
  assert.equal(badCode, 400, 'config tidak valid ditolak');
  assert.match(badRes.message, /ownerNumbers|kyyzz\.apikey/, 'alasan field wajib jelas');

  const [s1, r1] = await api('POST', '/session', { orderId: 'ORD1', email: 'a@b.com', config: makeConfig('Bot Satu', 'KEY_ONE') });
  assert.equal(s1, 200, srvLog);
  assert.equal(r1.ok, true);
  const [s2, r2] = await api('POST', '/session', { orderId: 'ORD2', email: 'c@d.com', config: makeConfig('Bot Dua', 'KEY_TWO') });
  assert.equal(s2, 200);
  assert.equal(r2.ok, true);

  // Tiap user punya config.json sendiri + symlink source bot + database terisolasi.
  const c1 = JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD1', 'config.json'), 'utf8'));
  const c2 = JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD2', 'config.json'), 'utf8'));
  assert.equal(c1.botName, 'Bot Satu');
  assert.equal(c1.kyyzz.apikey, 'KEY_ONE');
  assert.equal(c2.botName, 'Bot Dua');
  assert.equal(c2.kyyzz.apikey, 'KEY_TWO');
  assert.ok(fs.lstatSync(path.join(tmp, 'sessions', 'ORD1', 'hsin.js')).isSymbolicLink());
  assert.ok(fs.existsSync(path.join(tmp, 'sessions', 'ORD1', 'database', 'session')));

  // Parser kode pairing & status linked + webhook 'linked' langsung ke hosting.
  await waitFor(async () => (await api('GET', '/session/ORD1'))[1].status === 'linked');
  const [, st1] = await api('GET', '/session/ORD1');
  assert.equal(st1.status, 'linked');
  assert.equal(st1.code, '1234 - 5678');
  assert.equal(st1.botJid, '6288976577719@s.whatsapp.net');
  assert.ok(!JSON.stringify(st1).includes('KEY_ONE'), 'apikey tidak bocor ke status');
  assert.ok(st1.log.some((l) => l.includes('Kode pairing: 1234 - 5678')));
  assert.ok(webhooks.some((w) => w.event === 'linked' && w.orderId === 'ORD1'), 'webhook linked terkirim');

  // GET config: apikey disamarkan, data lain lengkap untuk prefill form edit.
  const [gc, gRes] = await api('GET', '/session/ORD1/config');
  assert.equal(gc, 200);
  assert.equal(gRes.config.botName, 'Bot Satu');
  assert.equal(gRes.config.kyyzz.apikey, '__KEEP__');
  assert.equal(gRes.hasApiKey, true);
  assert.ok(!JSON.stringify(gRes).includes('KEY_ONE'), 'apikey tidak bocor ke GET config');

  // Perbarui config.json sesi tanpa mengubah sesi lain.
  const [uCode, uRes] = await api('POST', '/session/ORD1/config', { config: makeConfig('Bot Satu Baru', 'KEY_ONE_V2') });
  assert.equal(uCode, 200);
  assert.equal(uRes.ok, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD1', 'config.json'), 'utf8')).kyyzz.apikey, 'KEY_ONE_V2');
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD2', 'config.json'), 'utf8')).kyyzz.apikey, 'KEY_TWO');

  // Edit config dengan __KEEP__ → kunci lama tetap utuh.
  const [kCode] = await api('POST', '/session/ORD1/config', { config: makeConfig('Bot Satu Keep', '__KEEP__') });
  assert.equal(kCode, 200);
  const cfgKeep = JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD1', 'config.json'), 'utf8'));
  assert.equal(cfgKeep.botName, 'Bot Satu Keep');
  assert.equal(cfgKeep.kyyzz.apikey, 'KEY_ONE_V2', '__KEEP__ mempertahankan apikey di VPS');

  // Stop → bot mati tapi folder sesi, config & kredensial tetap ada.
  const [stopCode, stopRes] = await api('POST', '/session/ORD1/stop');
  assert.equal(stopCode, 200);
  assert.equal(stopRes.status, 'stopped');
  assert.equal(stopRes.botRunning, false);
  assert.ok(fs.existsSync(path.join(tmp, 'sessions', 'ORD1', 'config.json')));
  assert.ok(fs.existsSync(path.join(tmp, 'sessions', 'ORD1', 'database', 'session', 'session.db')));
  const [, stStopped] = await api('GET', '/session/ORD1');
  assert.equal(stStopped.status, 'stopped', 'status stopped bertahan setelah dibaca dari disk');

  // Restart → memakai config terbaru & kredensial tertaut, langsung 'linked' tanpa pairing ulang.
  const [rstCode, rstRes] = await api('POST', '/session/ORD1/restart');
  assert.equal(rstCode, 200);
  assert.equal(rstRes.status, 'linked');
  assert.equal(rstRes.code, null, 'tidak perlu kode pairing baru');
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD1', 'config.json'), 'utf8')).botName, 'Bot Satu Keep');

  // Metode QR: connector menjawab '2', tidak meminta nomor, dan menangkap matriks QR.
  const [s3, r3] = await api('POST', '/session', { orderId: 'ORD3', email: 'e@f.com', pairingMethod: 'qr', config: makeConfig('Bot QR', 'KEY_QR') });
  assert.equal(s3, 200);
  assert.equal(r3.pairingMethod, 'qr');
  await waitFor(async () => (await api('GET', '/session/ORD3'))[1].status === 'linked');
  const [, st3] = await api('GET', '/session/ORD3');
  assert.equal(st3.status, 'linked');
  assert.equal(st3.code, null, 'QR tidak menghasilkan kode pairing');
  assert.ok(st3.qr && st3.qr.includes('████▀▀▀▀'), 'matriks QR terbaca untuk ditampilkan ke website');
  assert.ok(!JSON.stringify(st3).includes('KEY_QR'));

  // Expired tanpa kode pairing / WA belum tertaut → status expired + webhook 'expired' untuk refund.
  const [s4] = await api('POST', '/session', { orderId: 'ORD4', email: 'x@y.com', config: makeConfig('Bot Nyangkut', 'KEY_4') });
  assert.equal(s4, 200);
  const expired = await waitFor(() => webhooks.some((w) => w.event === 'expired' && w.orderId === 'ORD4'), 10000);
  assert.ok(expired, 'webhook expired terkirim agar hosting refund & batal');
  const [, st4] = await api('GET', '/session/ORD4');
  assert.equal(st4.status, 'expired');
  assert.equal(st4.code, null, 'tidak pernah mendapat kode pairing');
  assert.equal(st4.remainingSec, 0);
  const [rsCode] = await api('POST', '/session/ORD4/restart');
  assert.equal(rsCode, 410, 'sesi expired tidak boleh di-restart');

  console.log('PASS bot/server.js: isolasi config.json, pairing code & QR, webhook linked/expired, edit config (apikey aman), stop & restart, auto-expiry tanpa kode pairing.');
} finally {
  srv.kill('SIGKILL');
  webhookSrv.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
