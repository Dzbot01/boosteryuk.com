// Generate public/release-notes.json dari PR yang sudah di-merge di repo ini.
// Dijalankan otomatis saat `npm run build` (prebuild) sebagai fallback saat GitHub API
// tidak reachable dari browser. Hanya menyimpan label profesional ("Update Patch #222"),
// tanpa repo/branch/hash/body commit.
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIMIT = Number(process.env.RELEASE_NOTES_LIMIT || 40);
const API = `https://api.github.com/repos/Dzbot01/boosteryuk.com/pulls?state=closed&per_page=${LIMIT}&sort=updated&direction=desc`;

const classify = (subject = '') => {
  const s = subject.toLowerCase();
  if (/\b(fix|hotfix|bug|error|perbaiki|perbakki|perbaikan|memperbaiki|solve)\b/.test(s)) return 'Fix Bug';
  if (/\b(versi|version|release|rilis|bump|v\d+\.\d+)\b/.test(s)) return 'Versi';
  return 'Update Patch';
};

const toItem = (pr, title) => {
  const kind = classify(title);
  return { id: `pr-${pr}`, pr, kind, message: `${kind} #${pr}` };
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
      .map((r) => toItem(r.number, r.title || ''));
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

// 2) Fallback offline / rate-limit: baca body commit merge dari git log.
if (items.length === 0) {
  try {
    const raw = execFileSync('git', ['log', '--all', '-n', '200', '--pretty=format:%B%x1e'], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
    const seen = new Set();
    for (const block of raw.split('\x1e')) {
      const m = block.match(/Merge pull request #(\d+) from [^\n]*\n+\s*([^\n]+)/);
      if (m && !seen.has(Number(m[1]))) {
        seen.add(Number(m[1]));
        items.push(toItem(Number(m[1]), m[2]));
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
console.log('release-notes.json ditulis:', items.length, 'pesan update');
