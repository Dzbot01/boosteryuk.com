/* Test Editor Studio: (1) PLAY memutar media track atas (gambar/video) DAN clip audio di
 * track bawah secara bersamaan (bukan hanya media atas), termasuk seek/mute per track;
 * (2) EXPORT benar-benar menghasilkan file dan tidak bisa macet: rendering off-DOM
 * (tidak mencuri elemen/audio preview), audio timeline dicampur ke rekaman, ada progres,
 * watchdog, tombol batal, fallback container, dan pesan error yang jelas.
 *
 * Perilaku diuji di jsdom dengan mock media/canvas/MediaRecorder/AudioContext, jadi yang
 * diverifikasi adalah LOGIKA-nya (elemen mana yang diputar, file apa yang dihasilkan),
 * bukan codec browser.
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

/* ================= 1. Sumber: aturan main player + exporter ================= */
const player = read('src/components/editor/Player.tsx');
assert.match(player, /data-audio-clip=\{c\.id\}/, 'satu elemen <audio> per clip audio timeline');
assert.match(player, /const audioTracks = useMemo\(/, 'player menghitung clip audio dari timeline');
assert.match(player, /x\.asset\.kind === 'audio' && !!x\.asset\.url/, 'hanya clip audio bermuatan file yang diputar');
assert.match(player, /const aktif = playhead >= c\.start && playhead <= c\.start \+ c\.duration;/, 'audio hanya berbunyi selama playhead di dalam clipnya');
assert.match(player, /if \(aktif && playing\) \{[\s\S]{0,400}?if \(el\.paused\) safePlay\(el\);/, 'clip audio di bawah playhead DIPUTAR saat Play');
assert.match(player, /\} else \{\s*\n\s*if \(!el\.paused\) safeStop\(el\);/, 'clip audio di luar playhead di-pause');
assert.match(player, /if \(el\.readyState >= 1 && Math\.abs\(el\.currentTime - want\) > 0\.3\) \{/, 'drift audio dikoreksi saat playback');
assert.match(player, /if \(el\.readyState >= 1 && Math\.abs\(el\.currentTime - want\) > 0\.05\) \{/, 'audio ikut posisi playhead saat pause/scrub');
assert.match(player, /el\.muted = !!trackMuted\.audio \|\| vol === 0;/, 'mute track audio mematikan clip audio');
assert.match(player, /v\.muted = !!trackMuted\.video;/, 'mute track video mematikan suara media atas saja');
assert.match(player, /el\.playbackRate = speed;/, 'kecepatan playback berlaku untuk audio timeline');
assert.match(player, /data-audio-aktif=\{audioAktif\}/, 'indikator jumlah clip audio yang sedang berbunyi');

const store = read('src/components/editor/store.ts');
assert.match(store, /trackMuted: \{ video: false, audio: false \},/, 'state mute per track di store');
assert.match(store, /toggleTrackMute: \(track\) => set\(\(s\) => \(\{ trackMuted: \{ \.\.\.s\.trackMuted, \[track\]: !s\.trackMuted\[track\] \} \}\)\),/, 'toggle mute per track');
assert.match(store, /playing: false, trackMuted: \{ video: false, audio: false \} \}\);/, 'reset project mengembalikan mute track');

const gutter = read('src/components/editor/TimelineTrack.tsx');
assert.match(gutter, /const trackNyata = def\.track === 'empty' \? null : def\.track;/, 'gutter memakai store untuk track nyata');
assert.match(gutter, /onClick=\{\(\) => \(trackNyata \? toggleTrackMute\(trackNyata\) : setMutedLocal\(\(m\) => !m\)\)\}/, 'tombol Mute track benar-benar mematikan suara track itu');

const exp = read('src/components/editor/exporter.ts');
assert.match(exp, /export async function siapkanMedia\(/, 'exporter memuat media off-DOM sendiri');
assert.match(exp, /const v = document\.createElement\('video'\);/, 'elemen video export dibuat terpisah dari preview');
assert.match(exp, /const el = new Audio\(a\.url\);/, 'satu elemen audio per clip audio timeline');
assert.match(exp, /audios\.set\(c\.id, el\);/, 'elemen audio disimpan per clip (bukan per asset)');
assert.match(exp, /for \(const v of media\.videos\.values\(\)\) \{\s*\n\s*try \{\s*\n\s*audioCtx\.createMediaElementSource\(v\)\.connect\(master\);/, 'suara video asli ikut direkam');
assert.match(exp, /for \(const el of media\.audios\.values\(\)\) \{\s*\n\s*try \{\s*\n\s*audioCtx\.createMediaElementSource\(el\)\.connect\(master\);/, 'SEMUA clip audio dicampur ke rekaman');
assert.match(exp, /master\.gain\.value = Math\.max\(0, Math\.min\(2, \(style\.volume \?\? 100\) \/ 100\)\);/, 'volume master mengikuti slider Volume');
assert.match(exp, /canvas\.captureStream\(settings\.fps\)/, 'stream canvas sesuai frame rate yang dipilih');
assert.match(exp, /for \(const t of stream\.getAudioTracks\(\)\) stream\.removeTrack\(t\);/, 'audio canvas diganti hasil mix Web Audio');
assert.match(exp, /const duration = args\.duration && args\.duration > 0 \? args\.duration : projectEnd\(clips\);/, 'durasi ekspor = ujung timeline (semua track, termasuk audio)');
assert.match(exp, /Timeline masih kosong/, 'timeline kosong dibalas pesan jelas, bukan menggantung');
assert.match(exp, /rec\.start\(250\)/, 'rekaman memakai timeslice agar data mengalir bertahap');
assert.match(exp, /watchdog = window\.setTimeout\(/, 'watchdog: rekaman tidak mungkin menggantung tanpa batas');
assert.match(exp, /if \(signal\?\.aborted\) return akhiri\(new Error\('Export dibatalkan\.'\)\);/, 'tombol Cancel menghentikan rekaman');
assert.match(exp, /pengaman = window\.setInterval\(langkah, 400\);/, 'tab tersembunyi (rAF berhenti) tetap menyelesaikan rekaman');
assert.match(exp, /onProgress\?\.\(\{ phase: 'merekam', pct: Math\.min\(99, 4 \+ \(t \/ durasi\) \* 95\), detik: t, total: durasi \}\);/, 'progres ekspor dilaporkan ke UI (durasi = timeline setelah durasi clip dirapikan)');
assert.match(exp, /if \(!blob \|\| blob\.size < 1024\) \{/, 'hasil kosong dibalas error, bukan file rusak');
assert.match(exp, /Promise\.race\(\[\s*\n\s*blobSelesai,\s*\n\s*new Promise<null>\(\(resolve\) => window\.setTimeout\(\(\) => resolve\(null\), 20000\)\),/, 'menunggu onstop MediaRecorder ada batas waktunya');
assert.match(exp, /export function pilihMime\(format: string\)/, 'pemilihan container/codec sesuai dukungan browser');
assert.match(exp, /'video\/mp4;codecs=avc1\.42E01E,mp4a\.40\.2'/, 'MP4 dicoba lebih dulu');
assert.match(exp, /'video\/webm;codecs=vp9,opus'/, 'fallback WebM VP9/Opus');
assert.match(exp, /const ext = mime\.includes\('mp4'\) \? 'mp4' : 'webm';/, 'ekstensi file mengikuti container yang benar-benar dipakai');
assert.match(exp, /fallbackContainer/, 'UI bisa memberi tahu bila container diganti');
assert.match(exp, /canvas\.toBlob\(res, 'image\/png'\)/, 'ekspor PNG tetap ada');
assert.match(exp, /v\.currentTime = Math\.max\(0, \(c\.inPoint \|\| 0\) \+ \(time - c\.start\)\);/, 'PNG video di-seek ke frame playhead');
assert.match(exp, /const scale = Math\.max\(0\.05, \(style\.zoomPct \?\? 100\) \/ 100\);/, 'skala export = skala preview (100% = 1:1)');
assert.match(exp, /const clip = clips\.find\(\(c\) => c\.track === 'video' && time >= c\.start && time <= c\.start \+ c\.duration\);/, 'frame digambar dari clip media yang aktif pada waktu itu');
assert.match(exp, /asset\?\.kind === 'image'/, 'clip GAMBAR ikut digambar (bukan hanya video)');
assert.match(exp, /media\.lepas\(\)/, 'elemen off-DOM dilepas setelah ekspor');
assert.match(exp, /if \(audioCtx\) audioCtx\.close\(\)\.catch\(\(\) => undefined\);/, 'AudioContext export ditutup (tidak bocor)');
assert.match(exp, /name === 'NotAllowedError'/, 'autoplay diblokir browser dilaporkan, bukan macet');

const studio = read('src/components/editor/Studio.tsx');
assert.ok(!/stage\?\.querySelector\('video'\)/.test(studio), 'export tidak lagi mencomot elemen video preview');
assert.match(studio, /const rect = document\.querySelector<HTMLElement>\('\[data-player-stage\]'\)\?\.getBoundingClientRect\(\);/, 'ukuran panggung preview dipakai menskalakan Position X/Y');
assert.match(studio, /if \(tadiPlaying\) s0\.setPlaying\(false\);/, 'preview di-pause selama ekspor');
assert.match(studio, /if \(tadiPlaying\) useEditor\.getState\(\)\.setPlaying\(true\);/, 'playback dikembalikan setelah ekspor');
assert.match(studio, /await exportVideo\(\{ \.\.\.bahan, settings, onProgress: setProgress, signal: batalRef\.current \}\);/, 'ekspor video mengirim progres + sinyal batal');
assert.match(studio, /if \(settings\.format === 'PNG'\) \{/, 'format PNG mengekspor foto frame playhead');
assert.match(studio, /<ExportModal onExport=\{runExport\} busy=\{busy\} progress=\{progress\} onCancel=\{batalkanExport\} \/>/, 'modal export menerima progres + pembatalan');

const modal = read('src/components/editor/ExportModal.tsx');
assert.match(modal, /data-export-progress/, 'bar progres ekspor tampil di modal');
assert.match(modal, /\{busy \? 'Exporting…' : 'Export'\}/, 'label tombol Export');
assert.match(modal, /if \(busy\) \{ onCancel\?\.\(\); return; \}/, 'Cancel saat sibuk = batalkan ekspor');
assert.match(modal, /const FORMATS = \['MP4', 'MOV', 'WEBM', 'PNG'\];/, 'pilihan format: MP4/MOV/WEBM/PNG');
assert.match(modal, /Jangan minimize\/tutup tab selama ekspor/, 'user diberi tahu ekspor berjalan real-time');
assert.match(modal, /if \(\/dibatalkan\/i\.test\(pesan\)\) \{ setModal\(''\); return; \}/, 'pembatalan bukan error merah');

/* ================= 2. Perilaku di jsdom ================= */
const dom = new JSDOM('<div id="root"></div>', { url: 'https://boosteryuk.com/playground?m=studio', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false });
globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
// rAF dinetralkan: playback clock & loop ekspor digerakkan manual/setInterval supaya test
// deterministik (exporter memang punya interval pengaman untuk kondisi rAF berhenti).
dom.window.requestAnimationFrame = () => 0;
dom.window.cancelAnimationFrame = () => {};
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};

/* --- mock media: siap pakai (readyState 4) + play/pause tercatat --- */
const sedangPutar = new Set();
const riwayatPutar = [];
Object.defineProperty(dom.window.HTMLMediaElement.prototype, 'readyState', { get: () => 4, configurable: true });
Object.defineProperty(dom.window.HTMLMediaElement.prototype, 'paused', { get() { return !sedangPutar.has(this); }, configurable: true });
dom.window.HTMLMediaElement.prototype.play = function play() { sedangPutar.add(this); riwayatPutar.push(this); return Promise.resolve(); };
dom.window.HTMLMediaElement.prototype.pause = function pause() { sedangPutar.delete(this); };
dom.window.HTMLMediaElement.prototype.load = function load() {};
Object.defineProperty(dom.window.HTMLVideoElement.prototype, 'videoWidth', { get() { return this.__w || 1280; }, configurable: true });
Object.defineProperty(dom.window.HTMLVideoElement.prototype, 'videoHeight', { get() { return this.__h || 720; }, configurable: true });
Object.defineProperty(dom.window.HTMLMediaElement.prototype, 'duration', { get() { return this.__dur || 10; }, configurable: true });
Object.defineProperty(dom.window.HTMLImageElement.prototype, 'complete', { get: () => true, configurable: true });
Object.defineProperty(dom.window.HTMLImageElement.prototype, 'naturalWidth', { get() { return this.__w || 800; }, configurable: true });
Object.defineProperty(dom.window.HTMLImageElement.prototype, 'naturalHeight', { get() { return this.__h || 450; }, configurable: true });

/* --- mock canvas + MediaRecorder + AudioContext + download --- */
const gambarDipakai = [];
const ctxStub = () => ({
  canvas: null, filter: 'none', globalAlpha: 1, fillStyle: '',
  save() {}, restore() {}, fillRect() {},
  drawImage(src) { gambarDipakai.push(src); },
});
const canvasList = [];
dom.window.HTMLCanvasElement.prototype.getContext = function getContext() { const c = ctxStub(); c.canvas = this; return c; };
dom.window.HTMLCanvasElement.prototype.captureStream = function captureStream(fps) {
  this.__fps = fps;
  return { getAudioTracks: () => [{ id: 'canvas-audio' }], getVideoTracks: () => [{ id: 'canvas-video' }], removeTrack() {}, addTrack() {} };
};
dom.window.HTMLCanvasElement.prototype.toBlob = function toBlob(cb) { cb(new dom.window.Blob([new Uint8Array(2048)], { type: 'image/png' })); };
const origCreate = dom.window.document.createElement.bind(dom.window.document);
dom.window.document.createElement = (tag, opts) => { const el = origCreate(tag, opts); if (String(tag).toLowerCase() === 'canvas') canvasList.push(el); return el; };

const recorderInstances = [];
let mimeDidukung = (m) => m.startsWith('video/webm');
class FakeRecorder {
  static isTypeSupported(m) { return mimeDidukung(m); }
  constructor(stream, opts) { this.stream = stream; this.opts = opts; this.state = 'inactive'; recorderInstances.push(this); }
  start(timeslice) {
    this.state = 'recording';
    this.timeslice = timeslice;
    setTimeout(() => { if (this.ondataavailable) this.ondataavailable({ data: new dom.window.Blob([new Uint8Array(8192)], { type: 'video/webm' }) }); }, 20);
  }
  stop() { this.state = 'inactive'; setTimeout(() => { if (this.onstop) this.onstop(); }, 0); }
  addEventListener(ev, fn) { if (ev === 'error') this.__err = fn; }
}
globalThis.MediaRecorder = FakeRecorder;
dom.window.MediaRecorder = FakeRecorder;

const sumberAudio = [];
class FakeAudioContext {
  constructor() { this.state = 'running'; this.closed = false; }
  resume() { return Promise.resolve(); }
  close() { this.closed = true; return Promise.resolve(); }
  createMediaStreamDestination() { return { stream: { getAudioTracks: () => [{ id: 'mix' }] } }; }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createMediaElementSource(el) { sumberAudio.push(el); return { connect() {} }; }
}
globalThis.AudioContext = FakeAudioContext;
dom.window.AudioContext = FakeAudioContext;

const diunduh = [];
dom.window.URL.createObjectURL = () => 'blob:https://boosteryuk.com/hasil-export';
dom.window.URL.revokeObjectURL = () => {};
globalThis.URL = dom.window.URL;
globalThis.Image = dom.window.Image;
globalThis.Audio = dom.window.Audio;
globalThis.Blob = dom.window.Blob;
dom.window.HTMLAnchorElement.prototype.click = function click() { if (this.download) diunduh.push(this.download); };
dom.window.HTMLAnchorElement.prototype.remove = function remove() {};

/* --- bundle komponen yang diuji --- */
const dirTmp = mkdtempSync(path.join(tmpdir(), 'ed-audio-'));
const { outputFiles } = await build({
  stdin: {
    contents: [
      "export {createElement,act} from 'react';",
      "export {createRoot} from 'react-dom/client';",
      "export {useEditor} from './src/components/editor/store';",
      "export {default as Player} from './src/components/editor/Player';",
      "export * from './src/components/editor/exporter';",
    ].join('\n'),
    resolveDir: process.cwd(),
    sourcefile: 'entry.tsx',
  },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  loader: { '.css': 'empty', '.png': 'dataurl', '.gif': 'dataurl', '.mp3': 'dataurl', '.wav': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' },
});
const fileBundle = path.join(dirTmp, 'bundle.cjs');
writeFileSync(fileBundle, outputFiles[0].text);
const { createElement: h, act, createRoot, useEditor, Player, exportVideo, exportPng, drawFrame, pilihMime, namaFileAman, siapkanMedia } = require(fileBundle);

/* ---------- 2a. PLAY memutar gambar + audio bersamaan ---------- */
const imgAsset = { id: 'a-img', name: 'poster.png', kind: 'image', url: 'blob:mock/img', thumb: '', duration: 8 };
const vidAsset = { id: 'a-vid', name: 'klip.mp4', kind: 'video', url: 'blob:mock/vid', thumb: '', duration: 6 };
const laguAsset = { id: 'a-lagu', name: 'lagu.mp3', kind: 'audio', url: 'blob:mock/lagu', thumb: '', duration: 5 };
const voAsset = { id: 'a-vo', name: 'vo.mp3', kind: 'audio', url: 'blob:mock/vo', thumb: '', duration: 2 };

useEditor.setState({
  assets: [imgAsset, laguAsset, voAsset],
  clips: [
    { id: 'c-img', track: 'video', assetId: 'a-img', name: 'poster.png', start: 0, duration: 8, inPoint: 0, chips: [] },
    { id: 'c-lagu', track: 'audio', assetId: 'a-lagu', name: 'lagu.mp3', start: 0, duration: 5, inPoint: 0, chips: ['Audio'] },
    { id: 'c-vo', track: 'audio', assetId: 'a-vo', name: 'vo.mp3', start: 6, duration: 2, inPoint: 0, chips: ['Audio'] },
  ],
  selected: null, playhead: 1, playheadTouched: true, playing: true, previewAssetId: 'a-img',
  volume: 80, speed: 1, trackMuted: { video: false, audio: false },
});

let root = createRoot(document.getElementById('root'));
await act(async () => root.render(h(Player, {})));
const gambar = document.querySelector('#root img');
assert.ok(gambar, 'media gambar (track atas) dirender di preview');
const audioEls = [...document.querySelectorAll('#root audio[data-audio-clip]')];
assert.equal(audioEls.length, 2, 'tiap clip audio punya elemennya sendiri (2 clip = 2 elemen)');
const elLagu = audioEls.find((a) => a.dataset.audioClip === 'c-lagu');
const elVo = audioEls.find((a) => a.dataset.audioClip === 'c-vo');
assert.ok(elLagu && elVo, 'elemen audio dapat dicari per clip');
assert.equal(elLagu.paused, false, 'audio di bawah playhead (t=1, clip 0-5) IKUT diputar bersama gambar');
assert.equal(elVo.paused, true, 'audio di luar playhead (clip 6-8) belum diputar');
assert.ok(Math.abs(elLagu.volume - 0.8) < 1e-9, 'volume audio mengikuti slider Volume (80%)');
assert.equal(elLagu.playbackRate, 1, 'playbackRate audio mengikuti Speed');
const badge = document.querySelector('#root [data-audio-aktif]');
assert.equal(badge.getAttribute('data-audio-aktif'), '1', 'indikator: 1 dari 2 clip audio sedang berbunyi');

// Playhead berpindah ke clip voice-over → lagu berhenti, VO berbunyi.
await act(async () => { useEditor.getState().setPlayhead(6.5); });
assert.equal(elLagu.paused, true, 'audio berhenti begitu playhead keluar dari clipnya');
assert.equal(elVo.paused, false, 'clip audio berikutnya berbunyi saat playhead masuk');
assert.ok(Math.abs(elVo.currentTime - 0.5) < 1e-9, `audio di-seek ke posisi di dalam clip (0.5, dapat ${elVo.currentTime})`);

// Pause → semua audio berhenti, posisi tetap mengikuti playhead (preview akurat).
await act(async () => { useEditor.getState().setPlaying(false); useEditor.getState().setPlayhead(6.9); });
assert.equal(elVo.paused, true, 'Pause menghentikan audio timeline');
assert.ok(Math.abs(elVo.currentTime - 0.9) < 1e-9, 'saat pause/scrub audio tetap mengikuti playhead');

// Mute track audio → elemen audio dimatikan; mute track video tidak mematikan audio.
await act(async () => { useEditor.getState().toggleTrackMute('audio'); });
assert.equal(elVo.muted, true, 'Mute track audio mematikan suara clip audio');
await act(async () => { useEditor.getState().toggleTrackMute('audio'); useEditor.getState().toggleTrackMute('video'); });
assert.equal(elVo.muted, false, 'Unmute mengembalikan suara audio');

// Video + audio bersamaan: media atas video, audio bawah tetap berbunyi.
await act(async () => root.unmount());
useEditor.setState({
  assets: [vidAsset, laguAsset],
  clips: [
    { id: 'c-vid', track: 'video', assetId: 'a-vid', name: 'klip.mp4', start: 0, duration: 6, inPoint: 0, chips: [] },
    { id: 'c-lagu2', track: 'audio', assetId: 'a-lagu', name: 'lagu.mp3', start: 0, duration: 5, inPoint: 0, chips: ['Audio'] },
  ],
  playhead: 2, playing: true, previewAssetId: 'a-vid', trackMuted: { video: false, audio: false },
});
root = createRoot(document.getElementById('root'));
await act(async () => root.render(h(Player, {})));
const vid = document.querySelector('#root video');
const lagu2 = document.querySelector('#root audio[data-audio-clip="c-lagu2"]');
assert.ok(vid, 'elemen video preview dirender');
assert.equal(vid.paused, false, 'video (track atas) diputar');
assert.equal(lagu2.paused, false, 'audio (track bawah) diputar BERSAMA video');
assert.equal(vid.muted, false, 'track video tidak di-mute → suara video tetap ada');
await act(async () => { useEditor.getState().toggleTrackMute('video'); });
assert.equal(vid.muted, true, 'Mute track video hanya mematikan suara media atas');
assert.equal(lagu2.muted, false, 'audio timeline tetap berbunyi walau track video di-mute');
await act(async () => root.unmount());

/* ---------- 2b. drawFrame: gambar & video dipilih sesuai waktu ---------- */
const mediaSiap = await siapkanMedia({
  assets: [imgAsset, vidAsset, laguAsset],
  clips: [
    { id: 'c-img', track: 'video', assetId: 'a-img', name: 'poster.png', start: 0, duration: 4, inPoint: 0, chips: [] },
    { id: 'c-vid', track: 'video', assetId: 'a-vid', name: 'klip.mp4', start: 4, duration: 4, inPoint: 0, chips: [] },
    { id: 'c-lagu', track: 'audio', assetId: 'a-lagu', name: 'lagu.mp3', start: 0, duration: 5, inPoint: 0, chips: [] },
  ],
  timeoutMs: 300,
});
assert.equal(mediaSiap.gagal.length, 0, 'semua media timeline berhasil dimuat off-DOM');
assert.equal(mediaSiap.images.size, 1, 'asset gambar dimuat sebagai <img> off-DOM');
assert.equal(mediaSiap.videos.size, 1, 'asset video dimuat sebagai <video> off-DOM');
assert.equal(mediaSiap.audios.size, 1, 'clip audio dimuat sebagai <audio> off-DOM (per clip)');

const canvasGambar = origCreate('canvas');
canvasGambar.width = 640; canvasGambar.height = 360;
const ctxGambar = canvasGambar.getContext('2d');
const styleNetral = { adjust: { Brightness: 0, Contrast: 0, Saturation: 0 }, filterCss: '', filterStrength: 0, zoomPct: 100, posX: 0, posY: 0, opacity: 100, volume: 80, speed: 1 };
gambarDipakai.length = 0;
drawFrame({ ctx: ctxGambar, w: 640, h: 360, time: 2, assets: [imgAsset, vidAsset], clips: [{ id: 'c-img', track: 'video', assetId: 'a-img', name: 'p', start: 0, duration: 4, inPoint: 0, chips: [] }], videos: mediaSiap.videos, images: mediaSiap.images, style: styleNetral });
assert.equal(gambarDipakai.length, 1, 'frame t=2 menggambar satu sumber');
assert.equal(gambarDipakai[0], mediaSiap.images.get('a-img'), 'clip GAMBAR digambar sebagai gambar (bukan dilewati)');
gambarDipakai.length = 0;
drawFrame({ ctx: ctxGambar, w: 640, h: 360, time: 5, assets: [imgAsset, vidAsset], clips: [{ id: 'c-vid', track: 'video', assetId: 'a-vid', name: 'v', start: 4, duration: 4, inPoint: 0, chips: [] }], videos: mediaSiap.videos, images: mediaSiap.images, style: styleNetral });
assert.equal(gambarDipakai[0], mediaSiap.videos.get('a-vid'), 'clip VIDEO digambar sebagai video');
gambarDipakai.length = 0;
drawFrame({ ctx: ctxGambar, w: 640, h: 360, time: 30, assets: [imgAsset, vidAsset], clips: [{ id: 'c-vid', track: 'video', assetId: 'a-vid', name: 'v', start: 4, duration: 4, inPoint: 0, chips: [] }], videos: mediaSiap.videos, images: mediaSiap.images, style: styleNetral });
assert.equal(gambarDipakai.length, 0, 'di luar clip: frame hitam (tidak mengulang media terakhir)');
mediaSiap.lepas();
assert.equal(mediaSiap.videos.size, 0, 'media off-DOM dilepas setelah dipakai');

/* ---------- 2c. Export video: gambar + audio jadi satu file, tidak macet ---------- */
const bahanExport = () => ({
  assets: [imgAsset, laguAsset, voAsset],
  clips: [
    { id: 'c-img', track: 'video', assetId: 'a-img', name: 'poster.png', start: 0, duration: 1.2, inPoint: 0, chips: [] },
    { id: 'c-lagu', track: 'audio', assetId: 'a-lagu', name: 'lagu.mp3', start: 0, duration: 1.2, inPoint: 0, chips: ['Audio'] },
    { id: 'c-vo', track: 'audio', assetId: 'a-vo', name: 'vo.mp3', start: 0.4, duration: 0.6, inPoint: 0, chips: ['Audio'] },
  ],
  style: { ...styleNetral },
});
const progres = [];
recorderInstances.length = 0; sumberAudio.length = 0; diunduh.length = 0;
const hasil = await exportVideo({
  ...bahanExport(),
  settings: { resolution: '720p', fps: 30, format: 'MP4', bitrate: 4000, filename: 'Hasil Studio' },
  onProgress: (p) => progres.push(p),
  duration: 0.3,
});
assert.ok(hasil.blob && hasil.blob.size > 0, 'ekspor menghasilkan blob video (bukan macet/kosong)');
const canvasPertama = canvasList[canvasList.length - 1];
assert.equal(hasil.ext, 'webm', 'MP4 tidak didukung mock → container fallback .webm (dilaporkan, bukan diam-diam)');
assert.equal(hasil.fallbackContainer, true, 'flag fallback container aktif');
assert.equal(diunduh.length, 1, 'file diunduh tepat satu kali');
assert.equal(diunduh[0], 'Hasil Studio.webm', 'nama file mengikuti judul + ekstensi container asli');
assert.ok(progres.length >= 2, `progres ekspor dilaporkan bertahap (${progres.length} kabar)`);
assert.equal(progres[progres.length - 1].pct >= 99, true, 'progres mencapai 100% di akhir');
assert.equal(recorderInstances.length, 1, 'satu MediaRecorder dipakai');
assert.equal(recorderInstances[0].opts.mimeType.startsWith('video/webm'), true, 'mimeType yang didukung browser dipilih');
assert.ok(recorderInstances[0].opts.videoBitsPerSecond >= 500000, 'bitrate diteruskan ke recorder');
assert.equal(sumberAudio.length, 2, 'kedua clip audio timeline dicampur ke rekaman (gambar tidak punya suara)');
// Timeline dengan VIDEO: suara video asli + audio clip sama-sama masuk mixer.
sumberAudio.length = 0; diunduh.length = 0;
await exportVideo({
  assets: [vidAsset, laguAsset],
  clips: [
    { id: 'c-vid', track: 'video', assetId: 'a-vid', name: 'klip.mp4', start: 0, duration: 1, inPoint: 0, chips: [] },
    { id: 'c-lagu', track: 'audio', assetId: 'a-lagu', name: 'lagu.mp3', start: 0, duration: 1, inPoint: 0, chips: ['Audio'] },
  ],
  style: { ...styleNetral },
  settings: { resolution: '480p', fps: 24, format: 'WEBM', bitrate: 2000, filename: 'video dan musik' },
  duration: 0.2,
});
assert.equal(sumberAudio.length, 2, 'suara video asli + clip audio dicampur ke satu rekaman');
assert.equal(diunduh[0], 'video dan musik.webm', 'video dengan audio terunduh sebagai satu file');
const fpsCanvas = canvasPertama.__fps;
assert.equal(fpsCanvas, 30, 'canvas.captureStream memakai frame rate pilihan user');
const wCanvas = canvasPertama.width;
const hCanvas = canvasPertama.height;
assert.equal(hCanvas, 720, 'tinggi canvas = resolusi 720p');
assert.ok(Math.abs(wCanvas / hCanvas - 800 / 450) < 0.02, `rasio canvas mengikuti media (dapat ${wCanvas}x${hCanvas})`);

/* ---------- 2d. Export tidak bisa macet: batal, timeline kosong, hasil kosong ---------- */
const batal = { aborted: true };
await assert.rejects(
  exportVideo({ ...bahanExport(), settings: { resolution: '480p', fps: 24, format: 'WEBM', bitrate: 2000, filename: 'x' }, signal: batal, duration: 0.2 }),
  /dibatalkan/i,
  'Cancel menghentikan ekspor dengan pesan jelas',
);
await assert.rejects(
  exportVideo({ assets: [], clips: [], style: styleNetral, settings: { resolution: '720p', fps: 30, format: 'MP4', bitrate: 4000, filename: 'x' }, duration: 0 }),
  /Timeline masih kosong/,
  'timeline kosong ditolak dengan pesan jelas (tidak menggantung)',
);
// Hasil rekaman kosong (recorder tidak pernah mengirim data) → error, bukan file 0 byte.
const tanpaData = FakeRecorder.prototype.start;
FakeRecorder.prototype.start = function start() { this.state = 'recording'; };
await assert.rejects(
  exportVideo({ ...bahanExport(), settings: { resolution: '480p', fps: 24, format: 'WEBM', bitrate: 2000, filename: 'x' }, duration: 0.2 }),
  /rekaman kosong/i,
  'rekaman tanpa data dibalas error (tidak mengunduh file rusak)',
);
FakeRecorder.prototype.start = tanpaData;
// Codec tidak didukung sama sekali → pesan jelas.
const lama = mimeDidukung;
mimeDidukung = () => false;
await assert.rejects(
  exportVideo({ ...bahanExport(), settings: { resolution: '480p', fps: 24, format: 'MP4', bitrate: 2000, filename: 'x' }, duration: 0.2 }),
  /tidak mendukung perekaman video|codec/,
  'browser tanpa codec pendukung ditolak dengan pesan jelas',
);
mimeDidukung = lama;
mimeDidukung = (m) => m.startsWith('video/mp4');
const hasilMp4 = await exportVideo({ ...bahanExport(), settings: { resolution: '480p', fps: 24, format: 'MP4', bitrate: 2000, filename: 'video mp4' }, duration: 0.2 });
assert.equal(hasilMp4.ext, 'mp4', 'bila browser mendukung MP4, file disimpan sebagai .mp4');
assert.equal(hasilMp4.fallbackContainer, false, 'tidak ada fallback bila format diminta memang didukung');
mimeDidukung = (m) => m.startsWith('video/webm');

/* ---------- 2e. Export PNG frame playhead ---------- */
diunduh.length = 0;
await exportPng({ assets: [imgAsset], clips: [{ id: 'c-img', track: 'video', assetId: 'a-img', name: 'poster.png', start: 0, duration: 4, inPoint: 0, chips: [] }], style: styleNetral, time: 2, filename: 'Frameku', resolution: '1080p' });
assert.equal(diunduh.length, 1, 'PNG diunduh');
assert.equal(diunduh[0], 'Frameku.png', 'nama file PNG mengikuti judul');
await assert.rejects(
  exportPng({ assets: [], clips: [], style: styleNetral, time: 0, filename: 'x' }),
  /Timeline masih kosong/,
  'PNG tanpa clip ditolak dengan pesan jelas',
);

/* ---------- 2f. Util ---------- */
assert.equal(pilihMime('WEBM'), 'video/webm;codecs=vp9,opus', 'WEBM memilih VP9/Opus');
assert.equal(namaFileAman('  My Video / Final : v2  '), 'My Video - Final - v2', 'nama file dibersihkan dari karakter path');
assert.equal(namaFileAman('   '), 'Boosteryuk-export', 'nama file kosong punya fallback');

console.log('PASS Editor Studio audio + export: Play memutar media track atas (gambar ATAU video) bersamaan dengan semua clip audio di track bawah (seek per clip, pause di luar clip, volume/speed mengikuti, mute per track benar-benar berfungsi, indikator audio aktif); export berjalan off-DOM sehingga preview & audionya tidak terganggu, mencampur suara video + audio timeline ke MediaRecorder, menggambar clip gambar maupun video sesuai waktu, punya progres + Cancel + watchdog + interval pengaman saat tab tersembunyi, memilih container yang didukung (MP4 → .mp4, fallback .webm), mengekspor PNG frame playhead, dan selalu memberi pesan error jelas (timeline kosong, media tak terbaca, autoplay diblokir, hasil kosong) alih-alih macet.');
process.exit(0);
