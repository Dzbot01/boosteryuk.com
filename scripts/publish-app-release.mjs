// Publikasi dilakukan hanya oleh job main setelah build dan uji APK berhasil.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const bucket = 'boosteryuk-app-releases';
const url = 'https://boosteryuk.com/app/version.json';
const apkUrl = 'https://boosteryuk.com/app/app-release.apk';

function parseMetadata(text, label) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`Metadata ${label} bukan JSON yang valid.`); }
  if (!data || !Number.isSafeInteger(data.versionCode) || data.versionCode < 1 ||
      typeof data.versionName !== 'string' || !data.versionName ||
      !Number.isSafeInteger(data.minVersionCode) || data.minVersionCode < 0 || data.minVersionCode > data.versionCode ||
      data.apkUrl !== apkUrl || typeof data.notes !== 'string') {
    throw new Error(`Metadata ${label} tidak valid.`);
  }
  return data;
}

export async function publishRelease({ run = execFileSync, fetcher = fetch, read = readFileSync, stat = statSync, versionCode, tempDir, log = console.log } = {}) {
  if (!Number.isSafeInteger(versionCode) || versionCode < 1 || !tempDir) throw new Error('Nomor build atau direktori sementara tidak valid.');
  if (stat('app-release.apk').size <= 0) throw new Error('APK rilis kosong.');
  const candidate = parseMetadata(read('version.json', 'utf8'), 'build');
  if (candidate.versionCode !== versionCode || candidate.versionName !== `1.0.${versionCode}`) throw new Error('Metadata tidak cocok dengan nomor build.');

  const currentPath = `${tempDir}/app-release-current-version.json`;
  // Jika bucket tidak dapat dibaca, berhenti: jangan tebak apakah boleh menimpa.
  run('wrangler', ['r2', 'object', 'get', `${bucket}/version.json`, '--remote', '--file', currentPath], { stdio: 'inherit' });
  const current = parseMetadata(read(currentPath, 'utf8'), 'bucket');
  const publicMetadata = async () => {
    const response = await fetcher(`${url}?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Metadata publik tidak dapat dibaca.');
    return parseMetadata(await response.text(), 'publik');
  };
  const live = await publicMetadata();
  if (live.versionCode !== current.versionCode || live.versionName !== current.versionName || live.apkUrl !== current.apkUrl) {
    throw new Error('Metadata bucket berbeda dari endpoint publik; publikasi dihentikan.');
  }
  if (candidate.versionCode <= current.versionCode) {
    log(`Rilis ${candidate.versionCode} tidak lebih baru daripada ${current.versionCode}; tidak menimpa bucket.`);
    return 'skipped';
  }

  // Metadata terakhir agar tidak menjanjikan APK baru sebelum unggahan selesai.
  run('wrangler', ['r2', 'object', 'put', `${bucket}/app-release.apk`, '--remote', '--file', 'app-release.apk', '--content-type', 'application/vnd.android.package-archive'], { stdio: 'inherit' });
  run('wrangler', ['r2', 'object', 'put', `${bucket}/version.json`, '--remote', '--file', 'version.json', '--content-type', 'application/json; charset=utf-8'], { stdio: 'inherit' });
  const published = await publicMetadata();
  if (published.versionCode !== candidate.versionCode || published.versionName !== candidate.versionName || published.apkUrl !== candidate.apkUrl) {
    throw new Error('Metadata publik belum cocok setelah unggah. Periksa bucket dan rute Worker.');
  }
  log(`Rilis ${candidate.versionName} dipublikasikan ke R2.`);
  return 'published';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  publishRelease({ versionCode: Number(process.env.VERSION_CODE), tempDir: process.env.RUNNER_TEMP })
    .catch(error => { console.error(`Publikasi aplikasi gagal: ${error.message}`); process.exitCode = 1; });
}
