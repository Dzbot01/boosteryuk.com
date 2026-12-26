/**
 * bot/server.js — Penghubung WEBSITE (PHP proxy) ↔ BOT "Hsin Asistent" di VPS bot.
 *
 * Beda dengan vps-nexspace/server.js (VPS lama, menjalankan index.js):
 * file ini berjalan di VPS yang berisi bot/hsin-master, dan untuk SETIAP order
 * membuat folder sesi terisolasi berisi config.json MILIK USER itu sendiri.
 *
 *   Website ──> php-api/agent_order.php / agent.php ──> Cloudflare Tunnel
 *           ──> http://127.0.0.1:8787 (file ini) ──> node hsin.js (per order)
 *
 * Folder per order:  <SESSIONS_DIR>/<orderId>/
 *   ├── config.json            ← konfigurasi hasil form order user (persis config.json bot)
 *   ├── hsin.js, handler.js, package.json, plugins/, utils/, media/, node_modules/  (symlink)
 *   ├── database/session/      ← SQLite creds & pesan, TERISOLASI per user
 *   └── state.json             ← status terakhir (dipakai bila server.js restart)
 *
 * Karena hsin.js & utils/myfunction.js membaca './config.json' dan utils/store.js
 * membaca './database/session/session.db' relatif terhadap process.cwd(), bot
 * otomatis memakai config dan sesi WhatsApp milik order tersebut.
 *
 * Jalankan di VPS bot:
 *   AGENT_TOKEN=<rahasia sama dengan php-api/agent_config.php> node /opt/hsin/server.js
 *   (atau: pm2 start /opt/hsin/server.js --name agent-connector)
 *
 * Endpoint (semua butuh x-agent-token, kecuali /health):
 *   POST /session              { orderId, email, config, pairingMethod?: 'code'|'qr', paket? }
 *                                                        → buat sesi + config.json + spawn bot
 *                                                          'code' (bawaan): ownerNumbers[0] menerima pairing code
 *                                                          'qr': bot pilih menu [2] & QR ditangkap untuk ditampilkan
 *   POST /session/:id/resend   → hapus creds lama, spawn ulang, kode pairing baru (10 menit baru)
 *   GET  /session/:id/config   → config.json milik user (apikey disamarkan __KEEP__)
 *   POST /session/:id/config   { config } → perbarui config.json sesi yang sudah ada
 *                                 (__KEEP__ pada kyyzz.apikey = pertahankan kunci lama)
 *   POST /session/:id/stop     → hentikan proses bot, kredensial & config tetap tersimpan
 *   POST /session/:id/restart  → jalankan ulang bot dari config.json & kredensial tersimpan
 *   GET  /session/:id          → { status, hasCode, code, phone, botJid, remainingSec, log }
 *   DELETE /session/:id        → hentikan bot & hapus folder sesi
 *   GET  /health               → { ok:true } (tanpa token)
 *
 * Webhook opsional (AGENT_WEBHOOK_URL, mis. https://boosteryuk.com/api/agent_webhook.php):
 *   saat 'linked' → hosting tandai order 'selesai' tanpa perlu user membuka halaman;
 *   saat 'expired' → hosting refund saldo & tandai order 'batal' otomatis.
 *
 * File ini sengaja ditulis agar bisa dijalankan baik sebagai CommonJS maupun ESM
 * (tergantung package.json induk di VPS), tanpa perlu mengubah source bot.
 */
const IS_CJS = typeof require === 'function';

async function main() {
  const http = IS_CJS ? require('node:http') : (await import('node:http')).default;
  const https = IS_CJS ? require('node:https') : (await import('node:https')).default;
  const fs = IS_CJS ? require('node:fs') : (await import('node:fs')).default;
  const path = IS_CJS ? require('node:path') : (await import('node:path')).default;
  const { spawn } = IS_CJS ? require('node:child_process') : await import('node:child_process');

  const PORT = Number(process.env.AGENT_PORT || 8787);
  const BOT_DIR = path.resolve(process.env.BOT_DIR || path.join(__dirname, 'hsin-master'));
  const SESSIONS_DIR = path.resolve(process.env.AGENT_SESSIONS_DIR || path.join(__dirname, 'sessions'));
  const PAIR_TIMEOUT_MS = Math.max(0.05, Number(process.env.AGENT_PAIR_TIMEOUT_MIN || 10)) * 60 * 1000;
  const WEBHOOK_URL = String(process.env.AGENT_WEBHOOK_URL || '').trim();
  const MAX_LOG = 60;

  let TOKEN = process.env.AGENT_TOKEN || '';
  if (!TOKEN && fs.existsSync(path.join(__dirname, 'server-config.json'))) {
    try { TOKEN = String(JSON.parse(fs.readFileSync(path.join(__dirname, 'server-config.json'), 'utf8')).token || ''); } catch {}
  }

  fs.mkdirSync(SESSIONS_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(path.join(BOT_DIR, 'hsin.js'))) {
    console.error(`❌ Bot tidak ditemukan di ${BOT_DIR}/hsin.js — set env BOT_DIR ke folder hsin-master.`);
    process.exit(1);
  }

  /** @type {Map<string, any>} */
  const sessions = new Map();

  const onlyDigits = (s) => String(s || '').replace(/\D/g, '');
  const stripAnsi = (s) => String(s || '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\x1b[\]]/g, '');
  const safeId = (s) => {
    const id = String(s || '').replace(/[^a-zA-Z0-9_-]/g, '');
    return id.length > 0 && id.length <= 64 ? id : '';
  };
  const sessionDir = (orderId) => path.join(SESSIONS_DIR, safeId(orderId));
  const normalizePhone = (s) => {
    let n = onlyDigits(s);
    if (n.startsWith('0')) n = '62' + n.slice(1);
    else if (n.startsWith('8')) n = '62' + n;
    return n;
  };

  function pushLog(rec, line) {
    const clean = stripAnsi(line).replace(/^[\s│┌└├─➜]+/, '').trim();
    if (!clean) return;
    rec.log.push(clean.slice(0, 300));
    if (rec.log.length > MAX_LOG) rec.log.shift();
  }

  function saveState(orderId, rec) {
    try {
      const dir = sessionDir(orderId);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({
        status: rec.status,
        phone: rec.phone,
        code: rec.code || null,
        botJid: rec.botJid || null,
        expiresAt: rec.expiresAt,
        updatedAt: Date.now(),
        info: rec.info,
      }), { mode: 0o600 });
    } catch (e) { console.error(`[${orderId}] gagal simpan state:`, e.message); }
  }

  function readState(orderId) {
    try { return JSON.parse(fs.readFileSync(path.join(sessionDir(orderId), 'state.json'), 'utf8')); } catch { return null; }
  }

  /** Beri tahu hosting (agent_webhook.php) saat linked / expired agar status & refund langsung diproses. */
  function notifyHosting(orderId, event) {
    if (!WEBHOOK_URL || !TOKEN || !safeId(orderId)) return;
    let u;
    try { u = new URL(WEBHOOK_URL); } catch { return; }
    const transport = u.protocol === 'https:' ? https : http;
    const payload = JSON.stringify({ event, orderId });
    try {
      const req = transport.request(u, {
        method: 'POST',
        timeout: 8000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'x-agent-token': TOKEN,
        },
      }, (res) => {
        let body = '';
        res.on('data', (c) => { body += c; if (body.length > 1000) res.destroy(); });
        res.on('end', () => {
          if (res.statusCode !== 200) console.warn(`[${orderId}] webhook ${event} HTTP ${res.statusCode}: ${body}`);
          else console.log(`[${orderId}] webhook ${event} terkirim ke hosting`);
        });
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', (e) => console.warn(`[${orderId}] webhook ${event} gagal: ${e.message}`));
      req.end(payload);
    } catch (e) { console.warn(`[${orderId}] webhook ${event} gagal: ${e.message}`); }
  }

  /** Validasi & normalisasi config.json hasil form order → [config|null, alasan] */
  function normalizeConfig(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [null, 'config bukan objek'];
    const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const arr = (v, max = 40) => Array.isArray(v)
      ? v.slice(0, max).map((x) => str(x)).filter(Boolean)
      : [];
    const nums = arr(raw.ownerNumbers, 20).map((n) => onlyDigits(n)).filter((n) => n.length >= 9);
    const botName = str(raw.botName, 80);
    const ownerName = str(raw.ownerName, 80);
    const botVersion = str(raw.botVersion, 30);
    const channelID = str(raw.channelID, 120);
    const prefix = raw.prefix && typeof raw.prefix === 'object' ? raw.prefix : {};
    const kyyzz = raw.kyyzz && typeof raw.kyyzz === 'object' ? raw.kyyzz : {};
    const sticker = raw.stickerData && typeof raw.stickerData === 'object' ? raw.stickerData : {};
    const messages = raw.messages && typeof raw.messages === 'object' ? raw.messages : {};
    const perm = messages.permission && typeof messages.permission === 'object' ? messages.permission : {};
    const single = str(prefix.single, 10);
    const apikey = str(kyyzz.apikey, 300);
    const missing = [
      !botName && 'botName',
      !ownerName && 'ownerName',
      !botVersion && 'botVersion',
      !channelID && 'channelID',
      !nums.length && 'ownerNumbers (minimal 9 digit)',
      !single && 'prefix.single',
      !apikey && 'kyyzz.apikey',
    ].filter(Boolean);
    if (missing.length) return [null, 'Field config wajib kosong/tidak valid: ' + missing.join(', ')];
    const result = {
      botName,
      ownerName,
      botVersion,
      ownerNumbers: nums,
      stickerData: { packname: str(sticker.packname, 80), author: str(sticker.author, 80) },
      channelID,
      prefix: { multi: !!prefix.multi, single, list: arr(prefix.list, 20) },
      kyyzz: { apikey, base: str(kyyzz.base, 200) || 'https://api.kyzzz.xyz' },
      messages: {
        wait: arr(messages.wait, 40),
        permission: {
          owner: String(perm.owner ?? ''),
          group: String(perm.group ?? ''),
          private: String(perm.private ?? ''),
          admin: String(perm.admin ?? ''),
          botAdmin: String(perm.botAdmin ?? ''),
          registered: String(perm.registered ?? ''),
        },
      },
    };
    return [result, null];
  }

  /** Siapkan folder sesi: symlink source bot (baca saja) + config.json & database milik user. */
  function prepareSession(orderId, config) {
    const dir = sessionDir(orderId);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const entry of fs.readdirSync(BOT_DIR)) {
      if (entry === 'config.json' || entry === 'database' || entry === 'sessions' || entry === 'state.json') continue;
      const src = path.join(BOT_DIR, entry);
      const dst = path.join(dir, entry);
      if (fs.existsSync(dst)) continue;
      try {
        const st = fs.lstatSync(src);
        fs.symlinkSync(src, dst, st.isDirectory() ? 'dir' : 'file');
      } catch (e) { console.warn(`[${orderId}] lewati symlink ${entry}: ${e.message}`); }
    }
    fs.mkdirSync(path.join(dir, 'database', 'session'), { recursive: true, mode: 0o700 });
    // Tulis config.json per user secara atomik. Bot membaca file ini via process.cwd().
    const tmp = path.join(dir, `config.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, path.join(dir, 'config.json'));
  }

  function purgeCredentials(orderId) {
    try { fs.rmSync(path.join(sessionDir(orderId), 'database', 'session'), { recursive: true, force: true }); } catch {}
    try { fs.mkdirSync(path.join(sessionDir(orderId), 'database', 'session'), { recursive: true, mode: 0o700 }); } catch {}
  }

  function setStatus(orderId, rec, status) {
    rec.status = status;
    saveState(orderId, rec);
  }

  function expire(orderId, rec) {
    if (rec.status === 'linked' || rec.status === 'expired') return;
    clearTimeout(rec.timer);
    setStatus(orderId, rec, 'expired');
    pushLog(rec, `Waktu tautan ${Math.round(PAIR_TIMEOUT_MS / 60000)} menit habis. Bot dihentikan, kode pairing tidak berlaku lagi.`);
    stopProc(rec);
    purgeCredentials(orderId);
    sessions.delete(orderId);
    notifyHosting(orderId, 'expired'); // hosting refund saldo & status order → 'batal'
    console.log(`[${orderId}] waktu tautan habis → expired`);
  }

  function stopProc(rec) {
    if (!rec || !rec.proc || rec.proc.killed) return;
    try { rec.proc.kill('SIGTERM'); } catch {}
  }

  function stopBot(orderId) {
    const rec = sessions.get(orderId);
    if (rec) clearTimeout(rec.timer);
    stopProc(rec);
    sessions.delete(orderId);
  }

  function isLinkedOnDisk(orderId) {
    return fs.existsSync(path.join(sessionDir(orderId), 'database', 'session', 'session.db'));
  }

  function startBot(orderId, info) {
    const dir = sessionDir(orderId);
    prepareSession(orderId, info.config);
    const phone = normalizePhone(info.phone || info.config.ownerNumbers[0]);
    const expiresAt = Date.now() + PAIR_TIMEOUT_MS;
    const proc = spawn(process.execPath, ['hsin.js'], {
      cwd: dir,
      env: { ...process.env, AGENT_MODE: '1', ORDER_ID: orderId },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const rec = {
      proc, status: 'starting', code: null, qr: null, phone, botJid: null,
      info: { ...info, phone, pairingMethod: info.pairingMethod === 'qr' ? 'qr' : 'code' },
      log: [], startedAt: Date.now(), expiresAt, timer: null,
      methodSent: false, phoneSent: false, capturingQr: false, qrLines: [], buf: '',
    };
    sessions.set(orderId, rec);
    saveState(orderId, rec);
    pushLog(rec, `Menyiapkan agen "${info.config.botName}" untuk ${phone}…`);

    if (isLinkedOnDisk(orderId)) {
      rec.expiresAt = 0;
      setStatus(orderId, rec, 'linked');
      pushLog(rec, 'Sesi WhatsApp ditemukan. Memulihkan agen yang sudah tertaut…');
    } else {
      rec.timer = setTimeout(() => expire(orderId, rec), PAIR_TIMEOUT_MS);
    }

    const onData = (chunk) => {
      rec.buf += chunk.toString();
      // hsin.js memakai readline.question() (prompt TANPA newline) → deteksi langsung dari buffer.
      if (!rec.methodSent && rec.buf.includes('Select method [1/2]')) {
        rec.methodSent = true;
        const isQr = rec.info.pairingMethod === 'qr';
        try { proc.stdin.write((isQr ? '2' : '1') + '\n'); } catch {}
        pushLog(rec, isQr ? 'Memilih autentikasi: QR Code.' : `Memilih autentikasi: Pairing Code untuk ${phone}.`);
      }
      if (!rec.phoneSent && rec.info.pairingMethod !== 'qr' && rec.buf.includes('Enter phone number:')) {
        rec.phoneSent = true;
        try { proc.stdin.write(phone + '\n'); } catch {}
        pushLog(rec, `Nomor WhatsApp penerima kode pairing: ${phone}`);
      }

      let idx;
      while ((idx = rec.buf.indexOf('\n')) >= 0) {
        const rawLine = rec.buf.slice(0, idx);
        rec.buf = rec.buf.slice(idx + 1);
        const line = stripAnsi(rawLine).trim();
        if (!line) continue;

        // logger.info('Scan visual QR matrix below:') → tangkap matriks QR dari stdout bot.
        if (line.includes('Scan visual QR matrix below:')) {
          rec.capturingQr = true;
          rec.qrLines = [];
          pushLog(rec, 'QR code siap discan dari halaman website.');
          continue;
        }
        if (rec.capturingQr) {
          const clean = stripAnsi(rawLine).replace(/\s+$/, '');
          if (/^[█▀▄ ]+$/.test(clean) && clean.trim() !== '') {
            if (rec.qrLines.length < 80) {
              rec.qrLines.push(clean);
              rec.qr = rec.qrLines.join('\n');
            }
            continue;
          }
          if (rec.qrLines.length) rec.capturingQr = false;
        }

        // logger.pairingCode() mencetak baris "Code   : 1234 - 5678" di dalam kotak.
        const codeMatch = line.match(/^│\s*Code\s*:\s*([0-9][0-9\s-]*)/);
        if (codeMatch) {
          const formatted = codeMatch[1].trim();
          rec.code = formatted;
          setStatus(orderId, rec, 'pairing');
          pushLog(rec, `Kode pairing: ${formatted}`);
          pushLog(rec, 'Kode dikirim ke email pemilik order.');
          continue;
        }
        if (line.includes('STATUS : CONNECTED')) {
          clearTimeout(rec.timer);
          setStatus(orderId, rec, 'linked');
          pushLog(rec, 'WhatsApp berhasil tertaut! Agen aktif.');
          notifyHosting(orderId, 'linked'); // hosting tandai order → 'selesai' tanpa polling
          continue;
        }
        const jidMatch = line.match(/^│\s*ID\s*:\s*(\S+@\S+)/);
        if (jidMatch) { rec.botJid = jidMatch[1]; saveState(orderId, rec); continue; }
        if (line.includes('Session revoked or logged out')) {
          if (rec.status !== 'expired') setStatus(orderId, rec, 'closed');
          pushLog(rec, 'Sesi dicabut / logout dari perangkat.');
          continue;
        }
        if (line.includes('Failed to generate pairing code')) {
          pushLog(rec, 'Gagal membuat kode pairing. Coba kirim ulang kode.');
          continue;
        }
        if (line.includes('CRITICAL EXCEPTION')) pushLog(rec, 'Bot mengalami exception — cek log proses bot di VPS.');
        else if (/Initiating cryptographic handshake|Negotiating pairing code|Initial registration handshake|Connection dropped|Re-establishing/.test(line)) {
          pushLog(rec, line.replace(/^[\[\]~>]\s*/, ''));
        }
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', (c) => { const s = stripAnsi(c.toString()).trim(); if (s) pushLog(rec, s.slice(0, 300)); });

    proc.on('exit', (codeExit) => {
      clearTimeout(rec.timer);
      if (rec.status !== 'linked' && rec.status !== 'expired' && rec.status !== 'stopped') setStatus(orderId, rec, 'closed');
      pushLog(rec, `Proses bot berhenti (exit ${codeExit}).`);
      console.log(`[${orderId}] proses bot keluar (code ${codeExit}), status=${rec.status}`);
    });
    return rec;
  }

  function view(orderId, rec) {
    const remaining = rec.status === 'linked' || rec.status === 'expired'
      ? 0 : Math.max(0, Math.round((rec.expiresAt - Date.now()) / 1000));
    // Jangan pernah mengembalikan info/config (berisi kyyzz.apikey) ke response.
    return {
      ok: true, orderId, status: rec.status,
      botRunning: ['starting', 'pairing', 'linked'].includes(rec.status),
      hasCode: !!rec.code, code: rec.code || null, qr: rec.qr || null,
      pairingMethod: rec.info?.pairingMethod || 'code',
      phone: rec.phone, botJid: rec.botJid || null,
      expiresAt: rec.expiresAt, remainingSec: remaining, log: rec.log || [],
    };
  }

  function send(res, status, obj) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let b = '';
      req.on('data', (c) => { b += c; if (b.length > 2 * 1024 * 1024) req.destroy(); });
      req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve({}); } });
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);

    if (url.pathname === '/health') return send(res, 200, { ok: true, up: true, pairTimeoutMin: PAIR_TIMEOUT_MS / 60000 });
    if (TOKEN && req.headers['x-agent-token'] !== TOKEN) return send(res, 401, { ok: false, message: 'Token tidak valid' });

    // POST /session
    if (req.method === 'POST' && parts.length === 1 && parts[0] === 'session') {
      const body = await readBody(req);
      const [config, cfgErr] = normalizeConfig(body.config);
      const orderId = safeId(body.orderId);
      if (!orderId) return send(res, 400, { ok: false, message: 'orderId tidak valid' });
      if (!config) {
        console.warn(`[${orderId || '?'}] POST /session ditolak: ${cfgErr}`);
        return send(res, 400, { ok: false, message: 'config.json bot tidak valid: ' + cfgErr });
      }
      console.log(`[${orderId}] POST /session diterima · bot=${config.botName} · method=${body.pairingMethod === 'qr' ? 'qr' : 'code'}`);
      if (sessions.has(orderId)) stopBot(orderId);
      const rec = startBot(orderId, {
        phone: normalizePhone(body.phone || config.ownerNumbers[0]),
        email: String(body.email || '').trim(),
        config,
        pairingMethod: body.pairingMethod === 'qr' ? 'qr' : 'code',
        paket: String(body.paket || ''),
      });
      return send(res, 200, view(orderId, rec));
    }

    // POST /session/:id/resend
    if (req.method === 'POST' && parts.length === 3 && parts[0] === 'session' && parts[2] === 'resend') {
      const orderId = safeId(parts[1]);
      const prev = sessions.get(orderId) || readState(orderId);
      if (!prev || !prev.info) return send(res, 404, { ok: false, message: 'Sesi tidak ditemukan' });
      if (prev.status === 'linked') return send(res, 409, { ok: false, message: 'WhatsApp sudah tertaut.' });
      if (prev.status === 'expired') return send(res, 410, { ok: false, status: 'expired', message: 'Waktu tautan sudah habis. Silakan pesan ulang.' });
      if (prev.status === 'stopped') return send(res, 409, { ok: false, message: 'Bot dihentikan. Klik Restart Bot untuk menyalakan kembali.' });
      stopBot(orderId);
      purgeCredentials(orderId); // pairing benar-benar baru
      const rec = startBot(orderId, prev.info);
      return send(res, 200, view(orderId, rec));
    }

    // GET /session/:id/config — kembalikan config.json milik user (apikey disamarkan)
    if (req.method === 'GET' && parts.length === 3 && parts[0] === 'session' && parts[2] === 'config') {
      const orderId = safeId(parts[1]);
      const rec = sessions.get(orderId) || readState(orderId);
      if (!rec || !rec.info?.config) return send(res, 404, { ok: false, message: 'Sesi tidak ditemukan' });
      const publicConfig = JSON.parse(JSON.stringify(rec.info.config));
      const hasApiKey = !!(publicConfig.kyyzz && publicConfig.kyyzz.apikey);
      if (publicConfig.kyyzz) publicConfig.kyyzz.apikey = '__KEEP__';
      return send(res, 200, { ok: true, orderId, config: publicConfig, hasApiKey, status: rec.status || 'stopped' });
    }

    // POST /session/:id/config — perbarui config.json milik user tanpa mengganti sesi WA
    if (req.method === 'POST' && parts.length === 3 && parts[0] === 'session' && parts[2] === 'config') {
      const orderId = safeId(parts[1]);
      const body = await readBody(req);
      const prev = sessions.get(orderId) || readState(orderId);
      if (!orderId || !prev || !prev.info) return send(res, 404, { ok: false, message: 'Sesi tidak ditemukan' });
      const incoming = body.config && typeof body.config === 'object' ? body.config : {};
      // __KEEP__ = user tidak mengubah kunci API; ambil dari config sesi yang tersimpan di VPS.
      if (incoming.kyyzz && incoming.kyyzz.apikey === '__KEEP__') {
        incoming.kyyzz = { ...incoming.kyyzz, apikey: String(prev.info.config?.kyyzz?.apikey || '') };
      }
      const [config, cfgErr] = normalizeConfig(incoming);
      if (!config) return send(res, 400, { ok: false, message: 'config.json bot tidak valid: ' + cfgErr });
      prepareSession(orderId, config);
      const rec = sessions.get(orderId);
      if (rec) {
        rec.info.config = config;
        saveState(orderId, rec);
      } else {
        const st = readState(orderId) || {};
        saveState(orderId, { ...st, status: st.status || 'stopped', phone: st.phone, code: st.code, botJid: st.botJid, expiresAt: st.expiresAt, info: { ...prev.info, config } });
      }
      return send(res, 200, { ok: true, message: 'config.json diperbarui. Restart bot untuk menerapkan perubahan.' });
    }

    // POST /session/:id/stop — hentikan bot tapi simpan kredensial & config.json
    if (req.method === 'POST' && parts.length === 3 && parts[0] === 'session' && parts[2] === 'stop') {
      const orderId = safeId(parts[1]);
      const prev = sessions.get(orderId) || readState(orderId);
      if (!orderId || !prev || !prev.info) return send(res, 404, { ok: false, message: 'Sesi tidak ditemukan' });
      if (prev.status === 'expired') return send(res, 410, { ok: false, status: 'expired', message: 'Waktu tautan sudah habis. Silakan pesan ulang.' });
      const rec = sessions.get(orderId);
      if (rec) {
        clearTimeout(rec.timer);
        stopProc(rec);
        setStatus(orderId, rec, 'stopped');
        pushLog(rec, 'Bot dihentikan oleh pemilik. Kredensial WhatsApp & config.json tetap tersimpan.');
        sessions.delete(orderId);
      } else {
        saveState(orderId, { ...prev, status: 'stopped', expiresAt: 0, updatedAt: Date.now() });
      }
      return send(res, 200, { ok: true, orderId, status: 'stopped', botRunning: false, message: 'Bot berhasil dihentikan.' });
    }

    // POST /session/:id/restart — jalankan ulang dari config.json & creds tersimpan
    if (req.method === 'POST' && parts.length === 3 && parts[0] === 'session' && parts[2] === 'restart') {
      const orderId = safeId(parts[1]);
      const prev = sessions.get(orderId) || readState(orderId);
      if (!orderId || !prev || !prev.info?.config) return send(res, 404, { ok: false, message: 'Sesi tidak ditemukan' });
      if (prev.status === 'expired') return send(res, 410, { ok: false, status: 'expired', message: 'Waktu tautan sudah habis. Silakan pesan ulang.' });
      stopBot(orderId);
      // Baca ulang config.json terbaru dariDisk bila ada, agar edit terakhir selalu dipakai.
      let cfg = prev.info.config;
      try { cfg = JSON.parse(fs.readFileSync(path.join(sessionDir(orderId), 'config.json'), 'utf8')); } catch {}
      const rec = startBot(orderId, { ...prev.info, config: cfg });
      return send(res, 200, view(orderId, rec));
    }

    // GET /session/:id
    if (req.method === 'GET' && parts.length === 2 && parts[0] === 'session') {
      const orderId = safeId(parts[1]);
      const rec = sessions.get(orderId);
      if (rec) return send(res, 200, view(orderId, rec));
      const st = readState(orderId);
      if (st) {
        let status = st.status;
        if (status === 'linked' && !isLinkedOnDisk(orderId)) status = 'closed';
        else if (status !== 'linked' && status !== 'expired' && status !== 'stopped' && Date.now() > (st.expiresAt || 0)) status = 'expired';
        return send(res, 200, {
          ok: true, orderId, status,
          botRunning: ['starting', 'pairing', 'linked'].includes(status),
          hasCode: !!st.code, code: st.code || null,
          qr: null, pairingMethod: st.info?.pairingMethod || 'code',
          phone: st.phone, botJid: st.botJid || null, expiresAt: st.expiresAt,
          remainingSec: 0, log: [], fromDisk: true,
        });
      }
      return send(res, 404, { ok: false, message: 'Sesi tidak ditemukan' });
    }

    // DELETE /session/:id
    if (req.method === 'DELETE' && parts.length === 2 && parts[0] === 'session') {
      const orderId = safeId(parts[1]);
      stopBot(orderId);
      try { fs.rmSync(sessionDir(orderId), { recursive: true, force: true }); } catch {}
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { ok: false, message: 'Not found' });
    } catch (e) {
      console.error(`[${req.method} ${req.url}] error:`, e);
      if (!res.headersSent) send(res, 500, { ok: false, message: 'Connector error: ' + (e?.message || String(e)) });
    }
  });

  function restoreLinkedAgents() {
    let n = 0;
    for (const id of fs.readdirSync(SESSIONS_DIR)) {
      if (!safeId(id)) continue;
      const st = readState(id);
      if (!st || !st.info || st.status !== 'linked' || !isLinkedOnDisk(id)) continue;
      startBot(id, st.info);
      n++;
    }
    if (n) console.log(`♻️  ${n} agen tertaut dijalankan ulang.`);
  }

  server.listen(PORT, '127.0.0.1', () => {
    restoreLinkedAgents();
    console.log(`🟢 Agent↔Bot connector di http://127.0.0.1:${PORT} · bot ${BOT_DIR} · sesi ${SESSIONS_DIR}`);
    if (!TOKEN || TOKEN === 'GANTI_TOKEN_RAHASIA') console.warn('⚠️  AGENT_TOKEN belum diset! Set env AGENT_TOKEN atau bot/server-config.json.');
  });
}

main().catch((e) => { console.error('Fatal:', e); process.exit(1); });
