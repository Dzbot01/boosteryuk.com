// Validasi pilihan audio/transkrip web dan aplikasi tanpa perangkat Android.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const audioName = 'ElevenLabs_2026-12-01T08_51_29_Kak Ceria - Cute Kids Storyteller_pvc_s50_sim75_v4.mp3';
const srtName = 'ElevenLabs_2026-12-01T08_51_29_Kak_Ceria_-_Cute_Kids_Storyteller_pvc_s50_sim75_v4_ind.srt';
assert.ok(statSync(`public/${audioName}`).size > 100_000);
const appSrt = readFileSync(`public/${srtName}`, 'utf8');
const webSrt = readFileSync('public/guri-sapaan.srt', 'utf8');
const temp = mkdtempSync(path.join(tmpdir(), 'guri-app-'));
const require = createRequire(import.meta.url);
const instances = [];
globalThis.window = { addEventListener() {}, removeEventListener() {} };
globalThis.Audio = class {
  constructor() { this.src = ''; this.currentTime = 0; this.muted = false; this.volume = 1; instances.push(this); }
  play() { return Promise.resolve(); }
  pause() {}
};
try {
  const { outputFiles } = await build({
    stdin: { contents: "export { GURI_SAPAAN, GURI_SAPAAN_APLIKASI, getGuriSapaan, muatCue, resetCacheCue } from './src/data/boostyVoices'; export { boostyVoice } from './src/services/boostyVoice';", resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', write: false,
  });
  const file = path.join(temp, 'voice.cjs'); writeFileSync(file, outputFiles[0].text);
  const { GURI_SAPAAN, GURI_SAPAAN_APLIKASI, getGuriSapaan, muatCue, resetCacheCue, boostyVoice } = require(file);
  const requests = [];
  globalThis.fetch = async url => {
    requests.push(url);
    return { ok: true, text: async () => url === GURI_SAPAAN_APLIKASI.srt ? appSrt : webSrt };
  };
  assert.equal(getGuriSapaan(), GURI_SAPAAN, 'browser memakai suara web');
  boostyVoice.prime();
  assert.equal(instances[0].src, '/guri-sapaan.mp3', 'prime browser memakai audio web');
  boostyVoice.start(); await new Promise(setImmediate);
  assert.equal(boostyVoice.getState().subtitle, GURI_SAPAAN.cues[0].text);
  assert.equal(requests.at(-1), '/guri-sapaan.srt');
  boostyVoice.stop();

  globalThis.androidBridge = {}; // cara Capacitor mendeteksi Android native
  assert.equal(getGuriSapaan(), GURI_SAPAAN_APLIKASI, 'hanya aplikasi memilih suara baru');
  boostyVoice.prime();
  assert.equal(instances[0].src, `/${encodeURIComponent(audioName)}`, 'prime memuat MP3 aplikasi dengan URL aman');
  boostyVoice.start('welcome'); await new Promise(setImmediate);
  assert.equal(requests.at(-1), `/${srtName}`, 'aplikasi mengambil SRT yang dipasangkan');
  assert.equal(boostyVoice.getState().subtitle, 'Halo, Kak! Selamat datang di aplikasi Booster Yuk!');
  instances[0].currentTime = 19; instances[0].ontimeupdate();
  assert.equal(boostyVoice.getState().subtitle, 'PPOB. Kalau butuh bantuan, hubungi aku via WhatsApp');
  boostyVoice.replay('full'); await new Promise(setImmediate);
  assert.equal(instances[0].src, `/${encodeURIComponent(audioName)}`, 'replay tetap memakai audio aplikasi');
  boostyVoice.start('off'); assert.equal(boostyVoice.isActive(), false, 'mode off tetap senyap');

  resetCacheCue(); globalThis.fetch = async () => { throw new Error('offline'); };
  assert.deepEqual(await muatCue(GURI_SAPAAN_APLIKASI), GURI_SAPAAN_APLIKASI.cues, 'fallback tidak memakai teks website');
  resetCacheCue(); globalThis.fetch = async () => ({ ok: true, text: async () => appSrt });
  assert.deepEqual(await muatCue(GURI_SAPAAN_APLIKASI), GURI_SAPAAN_APLIKASI.cues, 'fallback sama dengan cue SRT aplikasi');
  delete globalThis.androidBridge;
  assert.equal(getGuriSapaan(), GURI_SAPAAN, 'browser tetap memakai versi web');
  console.log('PASS: pilihan suara web/aplikasi, prime, replay, cue SRT dan fallback.');
} finally { rmSync(temp, { recursive: true, force: true }); }
