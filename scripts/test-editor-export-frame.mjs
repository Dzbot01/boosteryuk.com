/* Test Editor Studio: EKSPOR BENAR-BENAR BERISI MEDIA, BUKAN VIDEO HITAM/KOSONG.
 *
 * Test lama (test-editor-audio-export.mjs) memakai mock media yang "selalu siap"
 * (readyState 4, play() langsung berhasil) sehingga cacat berikut tidak terlihat:
 *   1. canvas selalu dihitamkan lebih dulu, lalu media digambar "bila siap" → tiap
 *      kali elemen video sedang seek/buffering, frame yang terekam adalah HITAM;
 *   2. play() dipanggil ulang tiap frame → saling membatalkan (AbortError) → video
 *      tidak pernah maju → koreksi drift men-seek tanpa henti → hitam semua;
 *   3. AudioContext dibuat SETELAH await (gestur user sudah lewat) → suspended →
 *      elemen video yang dirutekan ke graph ikut macet → hitam;
 *   4. rekaman dimulai sebelum frame pertama tergambar → awal file hitam;
 *   5. durasi clip placeholder 0.1 detik (metadata belum terbaca) ikut diekspor →
 *      file super pendek ("kosong") atau hitam sepanjang audio yang lebih panjang.
 *
 * Di sini media dimock sebagai mesin keadaan nyata (loading → ready, seek → seeked,
 * play() berupa janji yang selesai kemudian, currentTime hanya
 * maju saat diputar) dan canvas dimock dengan log
 * operasi per frame, jadi bisa dibuktikan: tidak ada frame hitam selama media ada,
 * dan ekspor menolak menyerahkan file yang tidak berisi gambar sama sekali.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const { JSDOM } = require('jsdom');

const read = (p) => fs.readFileSync(p, 'utf8');

/* ===================== 1. Kontrak sumber exporter ===================== */
const exp = read('src/components/editor/exporter.ts');
assert.match(exp, /export type HasilFrame =/, 'drawFrame melaporkan hasil frame (media/kosong/tunggu)');
assert.match(exp, /if \(v\.seeking \|\| v\.readyState < 2 \|\| !\(v\.videoWidth > 0\)\) return 'tunggu';/, 'video yang sedang seek/buffering tidak dihitamkan');
assert.match(exp, /if \(!im\.complete \|\| !\(im\.naturalWidth > 0\)\) return 'tunggu';/, 'gambar yang belum termuat tidak dihitamkan');
assert.match(exp, /if \(filter\) \{/, 'ctx.filter hanya dipasang bila memang ada yang diubah');
assert.match(exp, /export function perbaikiClip\(/, 'durasi clip placeholder diperbaiki dari media asli');
assert.match(exp, /const clipSiap = perbaikiClip\(clips, assets, media\);/, 'ekspor memakai clip yang durasinya sudah dirapikan');
assert.match(exp, /if \(!v\.seeking && Math\.abs\(v\.currentTime - want\) > 0\.35\) \{/, 'seek tidak ditumpuk selama elemen masih mencari posisi');
assert.match(exp, /if \(janjiPlay\.has\(el\) \|\| !el\.paused\) return;/, 'play() tidak dipanggil berulang-ulang tiap frame');
assert.ok(exp.indexOf('audioCtx = new AudioCtor();') < exp.indexOf('await siapkanMedia('), 'AudioContext dibuat sebelum media dimuat (masih dalam gestur user)');
assert.match(exp, /await Promise\.race\(\[audioCtx\.resume\(\), tidur\(3000\)\]\)/, 'resume AudioContext ada batas waktunya (tidak menggantung)');
assert.match(exp, /await tungguSiap\(v, 8000, signal\);/, 'video ditunggu sampai punya frame sebelum rekaman dimulai');
assert.match(exp, /let hasilAwal = gambarFrame\(0\);/, 'frame pertama digambar sebelum recorder dinyalakan');
assert.match(exp, /if \(adaClipMedia && frameMedia === 0\) \{/, 'file tanpa satu pun frame media ditolak (tidak diserahkan sebagai video hitam)');
assert.match(exp, /const tanpaAudio = punyaAudio && !audioCtx;/, 'ekspor tanpa audio dilaporkan, bukan diam-diam');
assert.match(exp, /v\.muted = true;/, 'media dibisukan bila audio tidak bisa direkam (pemutaran bisu selalu diizinkan)');

const store = read('src/components/editor/store.ts');
assert.match(store, /pending: !\(asset\.duration > 0\),/, 'clip dari Add to timeline ditandai pending bila durasi media belum diketahui');

/* ===================== 2. Mock browser (media + canvas + recorder) ===================== */
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com/playground?m=studio', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
// rAF asli jsdom (pretendToBeVisual) dipakai supaya loop ekspor berjalan seperti di browser.
globalThis.requestAnimationFrame = (cb) => dom.window.requestAnimationFrame(cb);
globalThis.cancelAnimationFrame = (id) => dom.window.cancelAnimationFrame(id);

/** Setelan mock: bisa diubah per skenario. */
const setelan = {
  loadMs: 12, // src → loadeddata (readyState 2)
  seekMs: 25, // currentTime → seeked
  playMs: 8, // play() → janji selesai
  tolakPlay: 0, // berapa kali play() pertama ditolak (NotAllowedError)
  gambarSiap: true, // <img> langsung complete
  durasiMedia: 6, // durasi (detik) yang dilaporkan elemen media mock
  gagalMuat: false, // pemuatan media berakhir dengan event error
  audioState: 'running', // state AudioContext
  resumeGantung: false, // resume() tidak pernah selesai
  sumberAudioDibuat: 0,
};
const keadaan = new WeakMap();
const riwayat = { play: [], mute: [] };
function st(el) {
  let s = keadaan.get(el);
  if (!s) {
    s = { ready: 0, seeking: false, paused: true, t: 0, dur: setelan.durasiMedia, w: 1280, h: 720, tick: null, last: 0, tolak: 0 };
    keadaan.set(el, s);
  }
  return s;
}
function mulaiMuat(el) {
  const s = st(el);
  window.setTimeout(() => {
    if (setelan.gagalMuat) {
      el.dispatchEvent(new dom.window.Event('error'));
      return;
    }
    s.ready = 2;
    el.dispatchEvent(new dom.window.Event('loadeddata'));
    el.dispatchEvent(new dom.window.Event('loadedmetadata'));
  }, setelan.loadMs);
}
function tick(el) {
  const s = st(el);
  if (s.tick) return;
  s.last = Date.now();
  s.tick = window.setInterval(() => {
    const now = Date.now();
    const dt = (now - s.last) / 1000;
    s.last = now;
    if (!s.paused && !s.seeking) s.t = Math.min(s.dur, s.t + dt * (el.playbackRate || 1));
  }, 10);
}
const P = dom.window.HTMLMediaElement.prototype;
Object.defineProperty(P, 'src', {
  get() { return this.getAttribute('src') || ''; },
  set(v) { this.setAttribute('src', String(v)); mulaiMuat(this); },
  configurable: true,
});
Object.defineProperty(P, 'readyState', { get() { return st(this).ready; }, configurable: true });
Object.defineProperty(P, 'seeking', { get() { return st(this).seeking; }, configurable: true });
Object.defineProperty(P, 'paused', { get() { return st(this).paused; }, configurable: true });
Object.defineProperty(P, 'duration', { get() { return st(this).dur; }, configurable: true });
Object.defineProperty(P, 'currentTime', {
  get() { return st(this).t; },
  set(v) {
    const s = st(this);
    s.t = Math.max(0, Number(v) || 0);
    s.seeking = true;
    window.setTimeout(() => {
      s.seeking = false;
      s.ready = Math.max(s.ready, 2);
      this.dispatchEvent(new dom.window.Event('seeked'));
    }, setelan.seekMs);
  },
  configurable: true,
});
P.load = function load() { mulaiMuat(this); };
P.pause = function pause() { st(this).paused = true; };
P.play = function play() {
  const s = st(this);
  riwayat.play.push(this);
  tick(this);
  if (s.tolak < setelan.tolakPlay) {
    s.tolak += 1;
    const err = new Error('play() failed');
    err.name = 'NotAllowedError';
    return Promise.reject(err);
  }
  return new Promise((resolve) => window.setTimeout(() => { s.paused = false; s.ready = Math.max(s.ready, 4); resolve(); }, setelan.playMs));
};
Object.defineProperty(dom.window.HTMLVideoElement.prototype, 'videoWidth', { get() { return st(this).ready >= 2 ? st(this).w : 0; }, configurable: true });
Object.defineProperty(dom.window.HTMLVideoElement.prototype, 'videoHeight', { get() { return st(this).ready >= 2 ? st(this).h : 0; }, configurable: true });
// <img>: event load tetap dikirim walau setelan membuat gambarnya "belum siap",
// supaya pemuatan off-DOM berhasil dan cacatnya terlihat di tahap menggambar.
Object.defineProperty(dom.window.HTMLImageElement.prototype, 'src', {
  get() { return this.getAttribute('src') || ''; },
  set(v) {
    this.setAttribute('src', String(v));
    window.setTimeout(() => this.dispatchEvent(new dom.window.Event('load')), setelan.loadMs);
  },
  configurable: true,
});
Object.defineProperty(dom.window.HTMLImageElement.prototype, 'complete', { get() { return setelan.gambarSiap; }, configurable: true });
Object.defineProperty(dom.window.HTMLImageElement.prototype, 'naturalWidth', { get() { return setelan.gambarSiap ? 800 : 0; }, configurable: true });
Object.defineProperty(dom.window.HTMLImageElement.prototype, 'naturalHeight', { get() { return setelan.gambarSiap ? 450 : 0; }, configurable: true });

/* --- canvas: log operasi per frame (save..restore = satu frame) --- */
const logFrame = [];
let frameAktif = null;
function buatCtx() {
  const o = {
    canvas: null,
    globalAlpha: 1,
    fillStyle: '',
    save() { frameAktif = { fill: 0, draw: 0, filter: null, sumber: null }; },
    restore() { if (frameAktif) { logFrame.push(frameAktif); frameAktif = null; } },
    fillRect() { if (frameAktif) frameAktif.fill += 1; },
    drawImage(src) { if (frameAktif) { frameAktif.draw += 1; frameAktif.sumber = src; } },
  };
  let f = 'none';
  Object.defineProperty(o, 'filter', {
    get: () => f,
    set: (v) => { f = v; if (frameAktif) frameAktif.filter = v; },
  });
  return o;
}
const canvasList = [];
dom.window.HTMLCanvasElement.prototype.getContext = function getContext() { const c = buatCtx(); c.canvas = this; return c; };
dom.window.HTMLCanvasElement.prototype.captureStream = function captureStream(fps) {
  this.__fps = fps;
  return { getAudioTracks: () => [{ id: 'canvas-audio' }], getVideoTracks: () => [{ id: 'canvas-video', requestFrame() {} }], removeTrack() {}, addTrack() {} };
};
dom.window.HTMLCanvasElement.prototype.toBlob = function toBlob(cb) { cb(new dom.window.Blob([new Uint8Array(4096)], { type: 'image/png' })); };
const origCreate = dom.window.document.createElement.bind(dom.window.document);
dom.window.document.createElement = (tag, opts) => { const el = origCreate(tag, opts); if (String(tag).toLowerCase() === 'canvas') canvasList.push(el); return el; };

/* --- MediaRecorder: menandai kapan rekaman mulai di log frame --- */
const recorderInstances = [];
let mimeDidukung = (m) => m.startsWith('video/webm');
class FakeRecorder {
  static isTypeSupported(m) { return mimeDidukung(m); }
  constructor(stream, opts) { this.stream = stream; this.opts = opts; this.state = 'inactive'; recorderInstances.push(this); }
  start(timeslice) {
    this.state = 'recording';
    this.timeslice = timeslice;
    logFrame.push({ penanda: 'rec.start' });
    window.setTimeout(() => { if (this.ondataavailable) this.ondataavailable({ data: new dom.window.Blob([new Uint8Array(16384)], { type: 'video/webm' }) }); }, 15);
  }
  stop() { this.state = 'inactive'; window.setTimeout(() => { if (this.onstop) this.onstop(); }, 0); }
  addEventListener(ev, fn) { if (ev === 'error') this.__err = fn; }
}
globalThis.MediaRecorder = FakeRecorder;
dom.window.MediaRecorder = FakeRecorder;

/* --- AudioContext: bisa dibuat "suspended" dan resume() yang menggantung --- */
class FakeAudioContext {
  constructor() { this.state = setelan.audioState; this.closed = false; }
  resume() {
    if (setelan.resumeGantung) return new Promise(() => {});
    this.state = 'running';
    return Promise.resolve();
  }
  close() { this.closed = true; this.state = 'closed'; return Promise.resolve(); }
  createMediaStreamDestination() { return { stream: { getAudioTracks: () => [{ id: 'mix' }] } }; }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createMediaElementSource(el) { setelan.sumberAudioDibuat += 1; return { connect() {}, el }; }
}
globalThis.AudioContext = FakeAudioContext;
dom.window.AudioContext = FakeAudioContext;

const diunduh = [];
dom.window.URL.createObjectURL = () => 'blob:https://boosteryuk.com/hasil';
dom.window.URL.revokeObjectURL = () => {};
globalThis.URL = dom.window.URL;
globalThis.Image = dom.window.Image;
// jsdom memasang src lewat slot internal, jadi `new Audio(url)` dibuat ulang lewat
// createElement('audio') agar mock pemuatan media (loadeddata) ikut berjalan.
dom.window.Audio = function AudioMock(src) {
  const el = dom.window.document.createElement('audio');
  if (src) el.src = String(src);
  return el;
};
globalThis.Audio = dom.window.Audio;
globalThis.Blob = dom.window.Blob;
dom.window.HTMLAnchorElement.prototype.click = function click() { if (this.download) diunduh.push(this.download); };
dom.window.HTMLAnchorElement.prototype.remove = function remove() {};

/* ===================== 3. Bundle exporter ===================== */
const dirTmp = mkdtempSync(path.join(tmpdir(), 'ed-frame-'));
const { outputFiles } = await build({
  stdin: {
    contents: "export * from './src/components/editor/exporter';\n",
    resolveDir: process.cwd(),
    sourcefile: 'entry.ts',
  },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  loader: { '.css': 'empty', '.png': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"development"' },
});
const fileBundle = path.join(dirTmp, 'bundle.cjs');
writeFileSync(fileBundle, outputFiles[0].text);
const { drawFrame, perbaikiClip, cssToCanvas, siapkanMedia, exportVideo, exportPng } = require(fileBundle);

const gayaNetral = { adjust: { Brightness: 0, Contrast: 0, Saturation: 0 }, filterCss: '', filterStrength: 0, zoomPct: 100, posX: 0, posY: 0, opacity: 100, volume: 80, speed: 1 };
const vidAsset = { id: 'a-vid', name: 'klip.mp4', kind: 'video', url: 'blob:mock/vid', thumb: '', duration: 6 };
const imgAsset = { id: 'a-img', name: 'poster.png', kind: 'image', url: 'blob:mock/img', thumb: '', duration: 8 };
const laguAsset = { id: 'a-lagu', name: 'lagu.mp3', kind: 'audio', url: 'blob:mock/lagu', thumb: '', duration: 4 };
const clipVid = (over = {}) => ({ id: 'c-vid', track: 'video', assetId: 'a-vid', name: 'klip.mp4', start: 0, duration: 6, inPoint: 0, chips: [], ...over });
const clipImg = (over = {}) => ({ id: 'c-img', track: 'video', assetId: 'a-img', name: 'poster.png', start: 0, duration: 8, inPoint: 0, chips: [], ...over });

/* ---------- 3a. drawFrame: tidak pernah menghitamkan canvas saat media belum siap ---------- */
const media = await siapkanMedia({ assets: [vidAsset, imgAsset], clips: [clipVid(), clipImg()], timeoutMs: 2000 });
const video = media.videos.get('a-vid');
assert.ok(video, 'video off-DOM dibuat');
const kanvas = origCreate('canvas');
kanvas.width = 640; kanvas.height = 360;
const ctx = kanvas.getContext('2d');
const gambar = (time, clips = [clipVid()], assets = [vidAsset, imgAsset]) => {
  logFrame.length = 0;
  const hasil = drawFrame({ ctx, w: 640, h: 360, time, assets, clips, videos: media.videos, images: media.images, style: gayaNetral });
  return { hasil, frame: logFrame[0] || null };
};

let r = gambar(1);
assert.equal(r.hasil, 'media', 'video siap → frame digambar');
assert.equal(r.frame.draw, 1, 'satu drawImage untuk media video');
assert.equal(r.frame.sumber, video, 'yang digambar adalah elemen video off-DOM milik clip');
assert.equal(r.frame.filter, null, 'filter netral TIDAK dipasang ke canvas (menghindari frame hitam di sebagian GPU)');

// sedang seek → canvas dibiarkan (tidak ada fillRect sama sekali)
video.currentTime = 3;
assert.equal(video.seeking, true, 'mock: elemen sedang seek setelah currentTime diubah');
r = gambar(1);
assert.equal(r.hasil, 'tunggu', 'video yang sedang seek dilaporkan belum siap');
assert.equal(r.frame, null, 'canvas TIDAK disentuh → frame terakhir tetap tertahan (bukan hitam)');

// readyState turun (buffering) → sama: tidak dihitamkan
await new Promise((res) => window.setTimeout(res, setelan.seekMs + 10));
const siapSebelum = Object.getOwnPropertyDescriptor(dom.window.HTMLMediaElement.prototype, 'readyState');
Object.defineProperty(dom.window.HTMLMediaElement.prototype, 'readyState', { get() { return 1; }, configurable: true });
r = gambar(1);
assert.equal(r.hasil, 'tunggu', 'video yang sedang buffering dilaporkan belum siap');
assert.equal(r.frame, null, 'canvas tetap tidak dihitamkan saat buffering');
Object.defineProperty(dom.window.HTMLMediaElement.prototype, 'readyState', siapSebelum.get ? { get: siapSebelum.get, configurable: true } : siapSebelum);

// di luar clip → hitam memang benar (jeda antar clip), dan tetap digambar eksplisit
r = gambar(30);
assert.equal(r.hasil, 'kosong', 'di luar clip = jeda');
assert.equal(r.frame.fill, 1, 'jeda antar clip mengisi hitam');
assert.equal(r.frame.draw, 0, 'jeda antar clip tidak menggambar media');

// gambar (image) yang belum termuat → tunggu, bukan hitam
setelan.gambarSiap = false;
r = gambar(1, [clipImg()], [imgAsset]);
assert.equal(r.hasil, 'tunggu', 'gambar yang belum termuat dilaporkan belum siap');
assert.equal(r.frame, null, 'canvas tidak dihitamkan saat gambar belum termuat');
setelan.gambarSiap = true;
r = gambar(1, [clipImg()], [imgAsset]);
assert.equal(r.hasil, 'media', 'clip gambar digambar');
assert.equal(r.frame.sumber, media.images.get('a-img'), 'sumbernya elemen <img> off-DOM');

// filter hanya dipasang bila user mengubah sesuatu
r = gambar(1);
assert.equal(cssToCanvas(gayaNetral.adjust, '', 0), '', 'pengaturan netral → string filter kosong');
const gayaTerang = { ...gayaNetral, adjust: { ...gayaNetral.adjust, Brightness: 20 } };
logFrame.length = 0;
drawFrame({ ctx, w: 640, h: 360, time: 1, assets: [vidAsset], clips: [clipVid()], videos: media.videos, images: media.images, style: gayaTerang });
assert.equal(logFrame[0].filter, 'brightness(1.2)', 'brightness user benar-benar dipasang ke canvas');
media.lepas();

/* ---------- 3b. perbaikiClip: durasi placeholder diganti durasi media asli ---------- */
const mediaDur = await siapkanMedia({ assets: [vidAsset, laguAsset], clips: [clipVid({ duration: 0.1, pending: true })], timeoutMs: 2000 });
const rapi = perbaikiClip(
  [
    clipVid({ id: 'c-1', duration: 0.1, pending: true }),
    clipVid({ id: 'c-2', start: 6, duration: 2.5, inPoint: 1 }),
    { id: 'c-3', track: 'audio', assetId: 'a-lagu', name: 'lagu.mp3', start: 0, duration: 0.1, inPoint: 0, chips: [], pending: true },
  ],
  [vidAsset, laguAsset],
  mediaDur,
);
assert.equal(rapi[0].duration, 6, 'clip video pending 0.1 detik → durasi asli media (6 detik)');
assert.equal(rapi[0].pending, false, 'tanda placeholder dibersihkan');
assert.equal(rapi[1].duration, 2.5, 'clip yang sudah di-trim user TIDAK diubah');
assert.equal(rapi[2].duration, 4, 'clip audio placeholder → durasi asli audio');
mediaDur.lepas();

/* ---------- 3c. exportVideo: tidak ada frame hitam, rekaman mulai setelah frame tergambar ---------- */
async function jalankanExport(bahan, over = {}) {
  logFrame.length = 0;
  diunduh.length = 0;
  recorderInstances.length = 0;
  riwayat.play.length = 0;
  setelan.sumberAudioDibuat = 0;
  const hasil = await exportVideo({
    assets: [vidAsset, laguAsset],
    clips: [clipVid(), { id: 'c-lagu', track: 'audio', assetId: 'a-lagu', name: 'lagu.mp3', start: 0, duration: 4, inPoint: 0, chips: [] }],
    style: { ...gayaNetral },
    settings: { resolution: '480p', fps: 30, format: 'WEBM', bitrate: 2000, filename: 'hasil edit' },
    ...bahan,
    ...over,
  });
  const mulai = logFrame.findIndex((f) => f.penanda === 'rec.start');
  const frameRekaman = logFrame.slice(mulai + 1).filter((f) => !f.penanda);
  return {
    hasil,
    mulai,
    frameSebelumRekam: logFrame.slice(0, mulai),
    frameRekaman,
    hitam: frameRekaman.filter((f) => f.fill > 0 && f.draw === 0),
    berisi: frameRekaman.filter((f) => f.draw > 0),
  };
}

const a = await jalankanExport({ duration: 0.5 });
assert.ok(a.hasil.blob && a.hasil.blob.size > 0, 'ekspor menghasilkan file');
assert.equal(diunduh[0], 'hasil edit.webm', 'file diunduh dengan nama + ekstensi yang benar');
assert.ok(a.mulai >= 0, 'recorder dinyalakan');
assert.ok(a.frameSebelumRekam.some((f) => f.draw > 0), 'frame pertama SUDAH berisi media sebelum recorder dinyalakan (awal file tidak hitam)');
assert.equal(a.hitam.length, 0, `tidak ada frame hitam selama merekam (dapat ${a.hitam.length} frame hitam dari ${a.frameRekaman.length} frame)`);
assert.ok(a.berisi.length > 0, `ada frame berisi media selama merekam (${a.berisi.length} frame)`);
assert.ok(a.hasil.frameMedia > 0, 'exporter menghitung frame yang benar-benar berisi media');
assert.equal(a.hasil.tanpaAudio, false, 'audio ikut direkam bila AudioContext berjalan');
assert.ok(setelan.sumberAudioDibuat >= 2, 'suara video asli + clip audio dirutekan ke rekaman');

/* ---------- 3d. Video lambat siap (buffering lama) → tetap tidak hitam ---------- */
setelan.loadMs = 120;
setelan.seekMs = 90;
const b = await jalankanExport({ duration: 0.6 });
setelan.loadMs = 12;
setelan.seekMs = 25;
assert.equal(b.hitam.length, 0, `media yang lambat siap tidak menghasilkan frame hitam (${b.hitam.length} hitam)`);
assert.ok(b.hasil.frameMedia > 0, 'media yang lambat siap tetap tergambar begitu decoder siap');
assert.ok(b.hasil.frameTunggu >= 0, 'frame yang ditahan dihitung (bukan disembunyikan)');

/* ---------- 3e. play() ditolak browser → dicoba lagi dalam keadaan bisu ---------- */
setelan.tolakPlay = 1;
const c = await jalankanExport({ duration: 0.4 });
setelan.tolakPlay = 0;
assert.equal(c.hitam.length, 0, 'autoplay yang ditolak tidak membuat hasil jadi hitam (dicoba ulang secara bisu)');
assert.ok(c.berisi.length > 0, 'media tetap tergambar setelah play() bisu diizinkan');

/* ---------- 3f. AudioContext ditahan browser → video tetap jadi, tanpa suara ---------- */
setelan.audioState = 'suspended';
setelan.resumeGantung = true;
const mulaiF = Date.now();
const d = await jalankanExport({ duration: 0.4 });
const lamaF = Date.now() - mulaiF;
setelan.audioState = 'running';
setelan.resumeGantung = false;
assert.equal(d.hasil.tanpaAudio, true, 'ekspor tanpa audio ditandai (bukan diam-diam)');
assert.equal(setelan.sumberAudioDibuat, 0, 'tidak ada elemen yang dirutekan ke AudioContext yang tertahan');
assert.equal(d.hitam.length, 0, 'AudioContext tertahan tidak boleh membuat video hitam');
assert.ok(d.berisi.length > 0, 'video tetap berisi media walau audio ditahan browser');
assert.ok(lamaF < 20000, `resume yang menggantung tidak menahan ekspor (selesai dalam ${lamaF} ms)`);

/* ---------- 3g. Durasi clip placeholder → panjang rekaman mengikuti media asli ---------- */
setelan.durasiMedia = 1.2;
const e = await jalankanExport({
  assets: [vidAsset],
  clips: [clipVid({ duration: 0.1, pending: true })],
  duration: 0,
  settings: { resolution: '480p', fps: 30, format: 'WEBM', bitrate: 2000, filename: 'durasi asli' },
});
setelan.durasiMedia = 6;
assert.ok(e.hasil.duration >= 1.1, `durasi ekspor = durasi media asli, bukan 0.1 detik (dapat ${e.hasil.duration})`);
assert.equal(diunduh[0], 'durasi asli.webm', 'file tetap terunduh');
assert.equal(e.hitam.length, 0, 'rekaman sepanjang durasi asli tidak berisi frame hitam');

/* ---------- 3h. Media tidak pernah siap → ekspor DITOLAK, bukan menyerahkan video hitam ---------- */
setelan.gagalMuat = true;
let pesanGagal = '';
try {
  await jalankanExport({ duration: 0.3 });
} catch (err) {
  pesanGagal = err.message;
}
setelan.gagalMuat = false;
assert.match(pesanGagal, /Media tidak dapat dibaca/, 'media yang gagal dimuat dibalas pesan jelas (bukan file hitam)');
assert.equal(diunduh.length, 0, 'tidak ada file yang diunduh bila media tidak terbaca');
assert.equal(recorderInstances.length, 0, 'recorder tidak dinyalakan untuk media yang gagal dimuat');

/* ---------- 3i. exportPng menunggu frame siap, dan menolak bila tetap tidak siap ---------- */
setelan.loadMs = 12;
diunduh.length = 0;
await exportPng({ assets: [imgAsset], clips: [clipImg({ duration: 8 })], style: gayaNetral, time: 2, filename: 'Frame Studio', resolution: '720p' });
assert.equal(diunduh[0], 'Frame Studio.png', 'PNG frame playhead terunduh');

diunduh.length = 0;
setelan.gambarSiap = false;
let pesanPng = '';
try {
  await exportPng({ assets: [imgAsset], clips: [clipImg()], style: gayaNetral, time: 2, filename: 'x' });
} catch (err) {
  pesanPng = err.message;
}
setelan.gambarSiap = true;
assert.match(pesanPng, /belum siap digambar/, 'PNG menolak menyimpan frame yang medianya belum siap (bukan foto hitam)');
assert.equal(diunduh.length, 0, 'tidak ada PNG hitam yang diunduh');

// Playhead di luar durasi placeholder → durasi diperbaiki dulu, jadi PNG tetap berisi media.
diunduh.length = 0;
logFrame.length = 0;
await exportPng({ assets: [vidAsset], clips: [clipVid({ duration: 0.1, pending: true })], style: gayaNetral, time: 3, filename: 'frame video' });
assert.equal(diunduh[0], 'frame video.png', 'PNG video terunduh');
assert.ok(logFrame.some((f) => f.draw > 0), 'PNG berisi gambar media walau durasi clip masih placeholder');

console.log('PASS Editor Studio export frame: drawFrame tidak pernah menghitamkan canvas saat media sedang seek/buffering (frame terakhir ditahan), ctx.filter hanya dipasang bila ada yang diubah, durasi clip placeholder diperbaiki dari media asli sehingga ekspor tidak lagi 0.1 detik/hitam, frame pertama sudah berisi media sebelum MediaRecorder dinyalakan, play() tidak dipanggil berulang dan autoplay yang ditolak dicoba ulang secara bisu, AudioContext dibuat selama gestur user (bila tetap tertahan, ekspor lanjut tanpa suara alih-alih video hitam), file tanpa satu frame media pun ditolak dengan pesan jelas, dan PNG menunggu frame siap.');
process.exit(0);
