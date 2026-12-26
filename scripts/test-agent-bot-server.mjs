// Uji penghubung bot/server.js ↔ bot hsin.js (isolasi config.json per user, pairing, resend).
// Jalankan: node scripts/test-agent-bot-server.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Pastikan closure $arr() di agent_order.php menangkap $str (bila tidak, PHP 8 melempar
// "Value of type null is not callable" saat array_map memanggil $str).
const orderPhp = fs.readFileSync('php-api/agent_order.php', 'utf8');
assert.match(orderPhp, /\$arr\s*=\s*function\s*\([^)]*\)\s*use\s*\([^)]*\$str[^)]*\)/, 'closure $arr menangkap $str');
assert.match(orderPhp, /\$str\s*=\s*function\s*\([^)]*\)\s*use\s*\([^)]*\$cut[^)]*\)/, 'closure $str menangkap $cut');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-bot-connector-'));
const botDir = path.join(tmp, 'hsin-master');
fs.mkdirSync(path.join(botDir, 'utils'), { recursive: true });
fs.writeFileSync(path.join(botDir, 'package.json'), JSON.stringify({ type: 'module' }));
fs.writeFileSync(path.join(botDir, 'utils', 'myfunction.js'), 'export const getConfig = () => JSON.parse(require("node:fs").readFileSync("./config.json","utf8"));');
// Fake hsin.js: meniru prompt readline + logger.pairingCode/connected dari bot asli.
fs.writeFileSync(path.join(botDir, 'hsin.js'), `
import readline from 'node:readline/promises';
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
  console.log('\\x1b[90m┌─────────────────────────────────┐\\x1b[0m');
  console.log('│  ❖ WHATSAPP PAIRING CODE         │');
  console.log('│  Target : +' + phone + '            │');
  console.log('│  Code   : 1234 - 5678            │');
  console.log('└─────────────────────────────────┘');
} else { console.log('bad method'); process.exit(1); }
console.log('\\x1b[32m│  [+]  STATUS : CONNECTED        \\x1b[0m');
console.log('│  ID     : 6288976577719@s.whatsapp.net │');
setInterval(() => {}, 60000);
`);
const serverPath = path.join(tmp, 'server.cjs'); // salin tanpa package.json ESM induk → CJS
fs.copyFileSync('bot/server.js', serverPath);

const port = 18787;
const token = 'secret-test-token';
const srv = spawn(process.execPath, [serverPath], {
  env: { ...process.env, AGENT_PORT: String(port), AGENT_TOKEN: token, BOT_DIR: botDir, AGENT_SESSIONS_DIR: path.join(tmp, 'sessions'), AGENT_PAIR_TIMEOUT_MIN: '0.5' },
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

  // Tiap user punya config.json sendiri + symlink ke source bot + database terisolasi.
  const c1 = JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD1', 'config.json'), 'utf8'));
  const c2 = JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD2', 'config.json'), 'utf8'));
  assert.equal(c1.botName, 'Bot Satu');
  assert.equal(c1.kyyzz.apikey, 'KEY_ONE');
  assert.equal(c2.botName, 'Bot Dua');
  assert.equal(c2.kyyzz.apikey, 'KEY_TWO');
  assert.ok(fs.lstatSync(path.join(tmp, 'sessions', 'ORD1', 'hsin.js')).isSymbolicLink());
  assert.ok(fs.existsSync(path.join(tmp, 'sessions', 'ORD1', 'database', 'session')));

  // Parser kode pairing & status linked, tanpa membocorkan apikey.
  await new Promise((r) => setTimeout(r, 900));
  const [, st1] = await api('GET', '/session/ORD1');
  assert.equal(st1.status, 'linked');
  assert.equal(st1.code, '1234 - 5678');
  assert.equal(st1.botJid, '6288976577719@s.whatsapp.net');
  assert.ok(!JSON.stringify(st1).includes('KEY_ONE'), 'apikey tidak bocor ke status');
  assert.ok(st1.log.some((l) => l.includes('Kode pairing: 1234 - 5678')));

  // Perbarui config.json sesi tanpa mengubah sesi lain.
  const [uCode, uRes] = await api('POST', '/session/ORD1/config', { config: makeConfig('Bot Satu Baru', 'KEY_ONE_V2') });
  assert.equal(uCode, 200);
  assert.equal(uRes.ok, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD1', 'config.json'), 'utf8')).kyyzz.apikey, 'KEY_ONE_V2');
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'sessions', 'ORD2', 'config.json'), 'utf8')).kyyzz.apikey, 'KEY_TWO');

  // Metode QR: connector menjawab '2', tidak meminta nomor, dan menangkap matriks QR.
  const [s3, r3] = await api('POST', '/session', { orderId: 'ORD3', email: 'e@f.com', pairingMethod: 'qr', config: makeConfig('Bot QR', 'KEY_QR') });
  assert.equal(s3, 200);
  assert.equal(r3.pairingMethod, 'qr');
  await new Promise((r) => setTimeout(r, 900));
  const [, st3] = await api('GET', '/session/ORD3');
  assert.equal(st3.status, 'linked');
  assert.equal(st3.code, null, 'QR tidak menghasilkan kode pairing');
  assert.ok(st3.qr && st3.qr.includes('████▀▀▀▀'), 'matriks QR terbaca untuk ditampilkan ke website');
  assert.ok(!JSON.stringify(st3).includes('KEY_QR'));

  console.log('PASS bot/server.js: sesi & config.json terisolasi per user, symlink source bot, prompt pairing code & QR dijawab otomatis, kode pairing/QR & status linked terbaca, apikey aman, update config per sesi.');
} finally {
  srv.kill('SIGKILL');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
