// Uji publikasi tanpa kredensial atau koneksi R2 nyata.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { publishRelease } from './publish-app-release.mjs';

const metadata = code => ({ versionCode: code, versionName: `1.0.${code}`, minVersionCode: 1, apkUrl: 'https://boosteryuk.com/app/app-release.apk', notes: 'Perbaikan' });
const encoded = data => JSON.stringify(data);
function scenario({ code = 67, current = metadata(50), candidate = metadata(code), publicBefore = current, publicAfter = candidate, failAt = '', apkSize = 42 } = {}) {
  const calls = []; let fetchCount = 0;
  return {
    calls,
    args: {
      versionCode: code, tempDir: '/test', log: () => {},
      stat: () => ({ size: apkSize }),
      read: file => encoded(file === 'version.json' ? candidate : current),
      run: (bin, argv) => {
        assert.equal(bin, 'wrangler'); calls.push(argv);
        if (argv[2] === failAt || argv[3] === failAt) throw new Error('Gangguan R2');
      },
      fetcher: async () => {
        const data = fetchCount++ === 0 ? publicBefore : publicAfter;
        if (data === null) throw new Error('Offline');
        return { ok: true, text: async () => encoded(data) };
      },
    },
  };
}
let s = scenario(); assert.equal(await publishRelease(s.args), 'published');
assert.deepEqual(s.calls.map(c => [c[2], c[3]]), [
  ['get', 'boosteryuk-app-releases/version.json'],
  ['put', 'boosteryuk-app-releases/app-release.apk'],
  ['put', 'boosteryuk-app-releases/version.json'],
]);
assert(s.calls.every(c => c.includes('--remote')));
for (const current of [metadata(67), metadata(70)]) {
  s = scenario({ current }); assert.equal(await publishRelease(s.args), 'skipped'); assert.equal(s.calls.length, 1);
}
s = scenario({ publicBefore: metadata(49) }); await assert.rejects(() => publishRelease(s.args), /berbeda/); assert.equal(s.calls.length, 1);
s = scenario({ publicBefore: null }); await assert.rejects(() => publishRelease(s.args), /Offline/); assert.equal(s.calls.length, 1);
s = scenario({ candidate: metadata(66) }); await assert.rejects(() => publishRelease(s.args), /nomor build/); assert.equal(s.calls.length, 0);
s = scenario({ current: { ...metadata(50), versionCode: '50' } }); await assert.rejects(() => publishRelease(s.args), /tidak valid/); assert.equal(s.calls.length, 1);
s = scenario({ apkSize: 0 }); await assert.rejects(() => publishRelease(s.args), /kosong/); assert.equal(s.calls.length, 0);
s = scenario({ failAt: 'get' }); await assert.rejects(() => publishRelease(s.args), /Gangguan R2/); assert.equal(s.calls.length, 1);
s = scenario({ failAt: 'put' }); await assert.rejects(() => publishRelease(s.args), /Gangguan R2/); assert.equal(s.calls.length, 2);
// Gagal pada unggahan metadata setelah APK berhasil.
s = scenario(); { const base = s.args.run; s.args.run = (bin, args) => { if (args[2] === 'put' && args[3].endsWith('/version.json')) { s.calls.push(args); throw new Error('Gangguan metadata'); } return base(bin, args); }; }
await assert.rejects(() => publishRelease(s.args), /Gangguan metadata/); assert.equal(s.calls.length, 3);
s = scenario({ publicAfter: metadata(50) }); await assert.rejects(() => publishRelease(s.args), /belum cocok/); assert.equal(s.calls.length, 3);
const workflow = fs.readFileSync('.github/workflows/android-apk.yml', 'utf8');
const job = workflow.slice(workflow.indexOf('\n  publish-release:'));
assert.match(job, /needs: apk/); assert.match(job, /github\.ref == 'refs\/heads\/main'/);
assert.match(job, /github\.event_name == 'push'/); assert.match(job, /github\.event_name == 'workflow_dispatch'/);
assert.match(job, /cancel-in-progress: false/); assert.match(job, /actions\/download-artifact@v4/);
assert.match(job, /name: boosteryuk-release/); assert.match(job, /secrets\.CLOUDFLARE_R2_API_TOKEN/);
console.log('PASS: publikasi main, urutan R2, rollback versi, gagal tertutup, dan verifikasi metadata publik.');
