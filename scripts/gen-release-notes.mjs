// Generate public/release-notes.json dari maksimal 50 PR terakhir yang di-merge di repo ini.
// Dijalankan otomatis saat `npm run build` (prebuild) sebagai fallback saat GitHub API
// tidak reachable dari browser. Label profesional tanpa nama repo/branch/hash commit:
//   - Update Patch #222
//   - Versi #...
//   - Fix Bug #219 · Order AI Agent   (dengan nama fitur yang diperbaiki)
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIMIT = Number(process.env.RELEASE_NOTES_LIMIT || 50);
const API = `https://api.github.com/repos/Dzbot01/boosteryuk.com/pulls?state=closed&per_page=${LIMIT}&sort=updated&direction=desc`;

const classify = (subject = '') => {
  const s = subject.toLowerCase();
  if (/\b(fix|hotfix|bug|error|perbaiki|perbakki|perbaikan|memperbaiki|solve)\b/.test(s)) return 'Fix Bug';
  if (/\b(versi|version|release|rilis|bump|v\d+\.\d+)\b/.test(s)) return 'Versi';
  return 'Update Patch';
};

const FEATURE_RULES = [
  [/ai\s*agent|agent\s*ai|\bbot\b|vps|tunnel|\b50[02]\b/i, 'Order AI Agent'],
  [/check-?in|hadiah|gif|zonk/i, 'Widget Check-in'],
  [/login|otp|auth|akun|profil|sessions?/i, 'Login & Akun'],
  [/deposit|invoice|pembayaran|saldo|top\s*up/i, 'Deposit & Pembayaran'],
  [/ppob|pulsa|paket data|listrik|token pln/i, 'Layanan PPOB'],
  [/playground|message\.svg|modal\s*info|info\s*update/i, 'Info Update'],
  [/notifikasi|notification/i, 'Notifikasi'],
  [/santa|overview|beranda|home|slider|banner/i, 'Tampilan Beranda'],
  [/apk|android|build|runner/i, 'Aplikasi Android'],
  [/website|tampilan|ui|css|header|menu|sidebar/i, 'Tampilan Website'],
  [/ai\s*smm|token\s*respons|pembatasan\s*ai/i, 'Layanan AI SMM'],
  [/topup\s*game|\bgame\b/i, 'Topup Game'],
  [/komisi|commission|brand\s*ambassador|\bba\b|referral/i, 'Komisi & Brand Ambassador'],
  [/v1pedia|pedia/i, 'Layanan V1Pedia'],
];

function featureOf(title = '') {
  const clean = title
    .replace(/dzbot01|boosteryuk\.com|arena\/[a-z0-9-]+|pull request|#\d+/gi, ' ')
    .replace(/[`*_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [re, label] of FEATURE_RULES) {
    if (re.test(clean)) return label;
  }
  const stripped = clean
    .replace(/^(fix|hotfix|perbaiki|perbaikan|memperbaiki|perjelas|tambah|hapus|update)\s+/i, '')
    .replace(/[:\-–—].*$/, '')
    .trim();
  const label = (stripped || 'Fitur Aplikasi').slice(0, 48).trim();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const toItem = (pr, title, mergedAt) => {
  const kind = classify(title);
  const date = String(mergedAt || '').slice(0, 10);
  const message = kind === 'Fix Bug' ? `Fix Bug #${pr} · ${featureOf(title)}` : `${kind} #${pr}`;
  return { id: `pr-${pr}`, pr, kind, message, date };
};

let items = [];

// 1) GitHub API via gh / curl / fetch (urutan fallback untuk TLS & rate-limit berbeda).
const parseRows = (text) => {
  try {
    const rows = JSON.parse(text);
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((r) => r?.merged_at && r?.number)
      .sort((a, b) => String(b.merged_at).localeCompare(String(a.merged_at)))
      .slice(0, LIMIT)
      .map((r) => toItem(r.number, r.title || '', r.merged_at));
  } catch { return []; }
};

const path = 'repos/Dzbot01/boosteryuk.com/pulls?state=closed&per_page=' + LIMIT + '&sort=updated&direction=desc';
for (const cmd of [
  () => spawnSync('gh', ['api', path], { cwd: ROOT, encoding: 'utf8', timeout: 15000 }),
  () => spawnSync('curl', ['-fsSL', '-H', 'Accept: application/vnd.github+json', API], { cwd: ROOT, encoding: 'utf8', timeout: 15000 }),
]) {
  try {
    const r = cmd();
    if (r.status === 0 && r.stdout) {
      items = parseRows(r.stdout);
      if (items.length) break;
    }
  } catch {}
}
if (items.length === 0) {
  try {
    const res = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
    if (res.ok) items = parseRows(await res.text());
  } catch {}
}

// 2) Fallback offline / rate-limit: baca body commit merge + tanggal dari git log.
if (items.length === 0) {
  try {
    const raw = execFileSync('git', ['log', '--all', '-n', '200', '--pretty=format:%cI%x1f%B%x1e'], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
    const seen = new Set();
    for (const block of raw.split('\x1e')) {
      const [date, body = ''] = block.split('\x1f');
      const m = body.match(/Merge pull request #(\d+) from [^\n]*\n+\s*([^\n]+)/);
      if (m && !seen.has(Number(m[1]))) {
        seen.add(Number(m[1]));
        items.push(toItem(Number(m[1]), m[2], date));
      }
      if (items.length >= LIMIT) break;
    }
  } catch {}
}

const out = {
  generatedAt: new Date().toISOString(),
  items,
};
writeFileSync(join(ROOT, 'public', 'release-notes.json'), JSON.stringify(out, null, 2));
console.log('release-notes.json ditulis:', items.length, 'pesan update (maks', LIMIT + ')');
