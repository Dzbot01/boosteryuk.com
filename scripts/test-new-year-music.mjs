// node scripts/test-new-year-music.mjs
// Lagu musik modal & pemutar = public/Semangat Tahun Baru.mp3; file default awal tetap ada.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(f, 'utf8');
const newYear = 'public/Semangat Tahun Baru.mp3';
const original = 'src/assets/music.mp3';
assert.ok(fs.existsSync(newYear), 'file mp3 Semangat Tahun Baru ada di public');
assert.ok(fs.statSync(newYear).size > 1_000_000, 'ukuran mp3 tahun baru wajar');
assert.ok(fs.existsSync(original), 'file musik default awal TIDAK dihapus');

const vite = read('vite.config.ts');
assert.match(vite, /public\/Semangat Tahun Baru\.mp3/, 'sumber lagu aktif menunjuk file unggahan user');
assert.match(vite, /existsSync\(newYearSrc\) \? newYearSrc : originalSrc/, 'fallback ke musik default bila file baru tidak ada');
assert.match(vite, /define: \{ __MUSIC_URL__: JSON\.stringify\(url\) \}/);
assert.match(vite, /const fileName = `music\.\$\{unique\}\.mp3`/, 'nama file unik anti-cache');
assert.match(read('src/context/MusicContext.tsx'), /const MUSIC_SRC = __MUSIC_URL__/, 'pemutar memakai __MUSIC_URL__');
assert.match(read('src/context/SiteSettingsContext.tsx'), /musicUrl: __MUSIC_URL__/, 'sumber di modal musik memakai __MUSIC_URL__');

const emitted = fs.readdirSync('dist').filter((f) => /^music\.[a-z0-9]+\.mp3$/.test(f));
assert.equal(emitted.length, 1, 'build meng-emit satu file musik unik');
assert.equal(fs.statSync(`dist/${emitted[0]}`).size, fs.statSync(newYear).size, 'file musik hasil build = Semangat Tahun Baru');
console.log('PASS: lagu modal musik diganti Semangat Tahun Baru; file musik default awal tetap tersimpan.');
