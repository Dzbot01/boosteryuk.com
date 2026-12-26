// Generate public/release-notes.json dari riwayat commit git repo ini.
// Dijalankan otomatis saat `npm run build` (prebuild), sehingga setiap push ke repo
// langsung membuat pesan "Update Patch / Versi / Fix Bug" baru yang dilihat semua user.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIMIT = Number(process.env.RELEASE_NOTES_LIMIT || 40);

let raw = '';
try {
  raw = execFileSync('git', ['log', '--no-merges', '-n', String(LIMIT), '--pretty=format:%H%x1f%h%x1f%s%x1f%cI'], {
    cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  });
} catch {
  // Saat build dari source tarball tanpa .git, biarkan daftar kosong (tidak menggagalkan build).
}

const classify = (subject) => {
  const s = subject.toLowerCase();
  if (/\b(fix|hotfix|bug|error|perbaiki|perbakki|perbaikan|memperbaiki|solve|patch\s*bug)\b/.test(s)) return 'Fix Bug';
  if (/\b(versi|version|release|rilis|bump|v\d+\.\d+)\b/.test(s)) return 'Versi';
  return 'Update Patch';
};

const items = raw.split('\n').filter(Boolean).map((line) => {
  const [hash, short, title, date] = line.split('\x1f');
  return { hash, short, title, date, kind: classify(title || '') };
}).filter((it) => it.hash && it.title);

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const out = {
  version: pkg.version || '1.0.0',
  buildHash: items[0]?.short || '',
  generatedAt: new Date().toISOString(),
  items,
};
writeFileSync(join(ROOT, 'public', 'release-notes.json'), JSON.stringify(out, null, 2));
console.log('release-notes.json ditulis:', items.length, 'commit · versi', out.version);
