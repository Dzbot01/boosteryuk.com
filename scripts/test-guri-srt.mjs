// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-guri-srt.mjs
// Suara AI Guri diganti audio + transkrip ElevenLabs yang diunggah ke folder public:
// audio lama di src/assets dihapus, subtitle dibaca dari file .srt (bukan teks
// yang diketik ulang di kode), dan .srt yang gagal diambil jatuh ke salinan cadangan.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. File: audio baru ada, audio lama terhapus ---------- */
assert.ok(fs.existsSync('public/guri-sapaan.mp3'), 'audio ElevenLabs baru ada di folder public');
assert.ok(fs.statSync('public/guri-sapaan.mp3').size > 100_000, 'ukuran audio wajar (>100KB)');
assert.ok(fs.existsSync('public/guri-sapaan.srt'), 'transkrip .srt baru ada di folder public');
const srtAsli = read('public/guri-sapaan.srt');
assert.ok(srtAsli.includes('-->'), 'isi .srt berupa cue berwaktu');
assert.ok(!/[\s'"]/.test('guri-sapaan.mp3'), 'nama file aman dipakai sebagai URL (tanpa spasi)');
for (const lama of ['src/assets/boosty-welcome.mp3', 'src/assets/boosty-reseller.mp3', 'src/assets/login-welcome.mp3']) {
  assert.ok(!fs.existsSync(lama), `audio lama dihapus: ${lama}`);
}

const data = read('src/data/boostyVoices.ts');
assert.ok(!data.includes("from '../assets/"), 'data suara tidak lagi meng-impor aset audio dari src/assets');
assert.match(data, /src: '\/guri-sapaan\.mp3'/, 'audio menunjuk file di folder public');
assert.match(data, /srt: '\/guri-sapaan\.srt'/, 'transkrip menunjuk file .srt di folder public');
assert.match(data, /export async function muatCue\(/, 'transkrip diambil saat runtime dari file .srt');
assert.match(data, /fetch\(voice\.srt/, 'muatCue mengambil file .srt');
assert.match(data, /gabungCuePendek\(parseSrt\(await res\.text\(\)\)\)/, 'isi .srt di-parse jadi cue subtitle');
assert.match(read('public/.htaccess'), /AddType text\/plain \.srt/, '.srt disajikan sebagai teks oleh Apache');

const svc = read('src/services/boostyVoice.ts');
assert.match(svc, /import \{ BOOSTY_SEQUENCE, getGuriSapaan, muatCue/, 'controller memilih suara sesuai platform dan memakai transkrip dari .srt');
assert.match(svc, /void muatCue\(voice\)\.then\(/, 'subtitle diisi dari file .srt saat pemutaran');
assert.ok(!/BOOSTY_RESELLER/.test(svc) && !/BOOSTY_RESELLER/.test(data), 'urutan dua audio (reseller lama) dihapus');

/* ---------- 2. Perilaku: parser .srt + controller suara ---------- */
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.sessionStorage = dom.window.sessionStorage;

const audios = [];
globalThis.Audio = class {
  constructor() { this.src = ''; this.muted = false; this.volume = 1; this.currentTime = 0; this.plays = 0; audios.push(this); }
  play() { this.plays += 1; return Promise.resolve(); }
  pause() {}
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guri-srt-'));
try {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { parseSrt, gabungCuePendek, waktuSrt, bersihTeksSrt } from './src/lib/srt';export { GURI_SAPAAN, BOOSTY_SEQUENCE, muatCue, resetCacheCue } from './src/data/boostyVoices';export { boostyVoice } from './src/services/boostyVoice';`,
      resolveDir: process.cwd(),
    },
    bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    loader: { '.css': 'empty', '.png': 'dataurl', '.mp3': 'dataurl', '.webp': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"development"', __MUSIC_URL__: '"/m.mp3"' },
  });
  const file = path.join(dir, 'bundle.cjs');
  fs.writeFileSync(file, outputFiles[0].text);
  const { parseSrt, gabungCuePendek, waktuSrt, bersihTeksSrt, GURI_SAPAAN, BOOSTY_SEQUENCE, muatCue, resetCacheCue, boostyVoice } = require(file);

  /* --- 2a. Waktu & teks SRT --- */
  assert.equal(waktuSrt('00:00:00,160'), 0.16);
  assert.equal(waktuSrt('00:01:02,340'), 62.34);
  assert.equal(waktuSrt('00:00:01.500'), 1.5, 'pemisah titik juga diterima');
  assert.ok(Number.isNaN(waktuSrt('bukan-waktu')), 'waktu tidak sah → NaN');
  assert.equal(bersihTeksSrt(['Halo,  Kak!', '{\\an8}Selamat   datang']), 'Halo, Kak! Selamat datang', 'tag subtitle & spasi berlebih dibuang');

  /* --- 2b. File .srt asli terbaca penuh --- */
  const mentah = parseSrt(srtAsli);
  assert.equal(mentah.length, 7, 'tujuh cue di file .srt ElevenLabs');
  assert.equal(mentah[0].start, 0.16);
  assert.equal(mentah[0].end, 4.08);
  assert.equal(mentah[0].text, 'Halo, Kak! Selamat datang di website boosteryuk.com. Lagi', 'baris teks digabung jadi satu kalimat');
  const rapi = gabungCuePendek(mentah);
  assert.equal(rapi.length, 6, 'cue 0,18 detik digabung ke kalimat sebelumnya');
  assert.equal(rapi[5].text, 'Kalau butuh bantuan, hubungi aku via WhatsApp atau email ya.');
  assert.equal(rapi[5].end, 23.5, 'akhir cue terakhir mengikuti audio');
  assert.deepEqual(rapi.map((c) => c.start), [0.16, 4.1, 7.7, 13.22, 16.74, 20.3], 'urutan waktu cue');

  /* --- 2c. Toleran bentuk file: BOM, CRLF, tanpa nomor urut --- */
  const aneh = '\uFEFF1\r\n00:00:01,000 --> 00:00:03,000\r\nBaris satu\r\nbaris dua\r\n\r\n00:00:04,000 --> 00:00:05,500\r\nTanpa nomor urut\r\n\r\ncatatan tanpa waktu\r\n';
  const hasilAneh = parseSrt(aneh);
  assert.equal(hasilAneh.length, 2, 'blok tanpa baris waktu dilewati');
  assert.equal(hasilAneh[0].text, 'Baris satu baris dua');
  assert.equal(hasilAneh[1].start, 4);

  /* --- 2d. muatCue memakai file .srt, bukan salinan di kode --- */
  const SRT_UJI = '1\n00:00:00,500 --> 00:00:02,000\nTEKS DARI FILE SRT\n\n2\n00:00:02,000 --> 00:00:04,000\nKALIMAT KEDUA\n';
  const dipanggil = [];
  globalThis.fetch = async (url) => { dipanggil.push(url); return { ok: true, status: 200, text: async () => SRT_UJI }; };
  resetCacheCue();
  const cueSrt = await muatCue(GURI_SAPAAN);
  assert.deepEqual(dipanggil, ['/guri-sapaan.srt'], 'file .srt diambil dari folder public');
  assert.deepEqual(cueSrt, [
    { start: 0.5, end: 2, text: 'TEKS DARI FILE SRT' },
    { start: 2, end: 4, text: 'KALIMAT KEDUA' },
  ], 'teks subtitle berasal dari file .srt');
  assert.deepEqual(await muatCue(GURI_SAPAAN), cueSrt, 'hasil di-cache');
  assert.equal(dipanggil.length, 1, 'file .srt tidak diambil ulang');

  /* --- 2e. .srt gagal diambil → salinan cadangan, audio tetap jalan --- */
  globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => '' });
  resetCacheCue();
  const cueCadangan = await muatCue(GURI_SAPAAN);
  assert.deepEqual(cueCadangan, GURI_SAPAAN.cues, 'cadangan dipakai bila .srt 404');
  assert.equal(cueCadangan[0].text, 'Halo, Kak! Selamat datang di website boosteryuk.com. Lagi', 'salinan cadangan sama dengan transkrip asli');
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  resetCacheCue();
  assert.deepEqual(await muatCue(GURI_SAPAAN), GURI_SAPAAN.cues, 'cadangan dipakai bila jaringan gagal');

  /* --- 2f. Controller: subtitle mengikuti transkrip file .srt --- */
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => SRT_UJI });
  resetCacheCue();
  boostyVoice.start('full');
  const a = audios[audios.length - 1];
  assert.equal(a.src.endsWith('/guri-sapaan.mp3'), true, `audio yang diputar file baru: ${a.src}`);
  assert.equal(BOOSTY_SEQUENCE.length, 1, 'satu audio saja (reseller lama dihapus)');
  await new Promise(setImmediate);
  assert.equal(boostyVoice.getState().subtitle, 'TEKS DARI FILE SRT', 'subtitle diganti isi file .srt sesudah diambil');
  a.currentTime = 2.5; a.ontimeupdate();
  assert.equal(boostyVoice.getState().subtitle, 'KALIMAT KEDUA', 'subtitle berpindah sesuai waktu .srt');
  a.currentTime = 10; a.ontimeupdate();
  assert.equal(boostyVoice.getState().subtitle, 'KALIMAT KEDUA', 'di luar cue terakhir subtitle tidak dikosongkan');
  a.onended();
  assert.equal(boostyVoice.isActive(), false, 'selesai diputar → tidak aktif');
  assert.deepEqual(boostyVoice.getState(), { voice: null, subtitle: '', blocked: false }, 'subtitle dibersihkan');

  /* --- 2g. .srt asli yang disajikan server menghasilkan cue yang sama --- */
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => srtAsli });
  resetCacheCue();
  boostyVoice.start('welcome');
  await new Promise(setImmediate);
  assert.equal(boostyVoice.getState().subtitle, 'Halo, Kak! Selamat datang di website boosteryuk.com. Lagi', 'sapaan memakai transkrip asli');
  const b = audios[audios.length - 1];
  b.currentTime = 8; b.ontimeupdate();
  assert.equal(boostyVoice.getState().subtitle, 'game favorit, AI agent, atau layanan PPOB? Ada! Bergabung', 'cue ke-3 sesuai waktu audio');
  b.currentTime = 21; b.ontimeupdate();
  assert.equal(boostyVoice.getState().subtitle, 'Kalau butuh bantuan, hubungi aku via WhatsApp atau email ya.', 'cue terakhir sudah digabung');
  boostyVoice.stop();
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
  dom.window.close();
}

console.log('PASS suara AI Guri: audio lama dihapus, diganti /guri-sapaan.mp3 (ElevenLabs) di folder public; teks subtitle dibaca dari /guri-sapaan.srt saat runtime (cue pendek digabung, toleran BOM/CRLF/tanpa nomor), cadangan dipakai bila .srt gagal diambil; mode full/welcome memutar satu audio yang sama.');
process.exit(0); // layanan esbuild menahan event loop bila proses dibiarkan hidup.
