// Controller suara "Guri Booster" (singleton pub/sub).
// Dimulai setelah sesi login siap, termasuk redirect Google. Bila autoplay
// diblokir, interaksi biasa berikutnya melanjutkan audio yang sama.
// Audio & teks ucapan berasal dari file ElevenLabs di folder public
// (/guri-sapaan.mp3 + /guri-sapaan.srt) — lihat data/boostyVoices.ts.
import { BOOSTY_SEQUENCE, GURI_SAPAAN, muatCue, type BoostyVoice, type VoiceCue } from '../data/boostyVoices';

/** full = sapaan + info reseller, welcome = sapaan saja, off = tanpa suara (diatur per child panel). */
export type BoostyVoiceMode = 'full' | 'welcome' | 'off';

/* Penanda "baru selesai login" dipindah ke lib/justLoggedIn (tanpa dependensi
   aset) dan diekspor ulang di sini agar pemanggil lama tetap jalan. */
export { JUST_LOGIN_KEY, JUST_LOGIN_WINDOW_MS, markJustLoggedIn, consumeJustLoggedIn } from '../lib/justLoggedIn';

export interface BoostyVoiceState {
  voice: BoostyVoice | null;
  subtitle: string;
  blocked: boolean;
}

let state: BoostyVoiceState = { voice: null, subtitle: '', blocked: false };
/**
 * SATU elemen audio dipakai ulang untuk seluruh urutan suara. Elemen yang sudah
 * "di-unlock" lewat gesture (prime) boleh diputar ulang/ganti src tanpa gesture baru —
 * penting untuk Safari/iOS yang memblokir new Audio() di luar gesture.
 */
let el: HTMLAudioElement | null = null;
let sequence: BoostyVoice[] = BOOSTY_SEQUENCE;
/** Cue subtitle yang sedang dipakai — diisi dari file .srt (lihat muatCue). */
let cues: VoiceCue[] = [];
let playing = false;
let primeToken = 0;
let playbackVersion = 0;
let retryPending = false;
let gestureCleanup: (() => void) | null = null;
let retryStartedAt = 0;
/** Retry gesture hanya berlaku sesaat setelah login; lewat itu dibatalkan. */
const RETRY_WINDOW_MS = 60_000;
const subs = new Set<() => void>();
/**
 * Kartu AI (AiAssistantCard) sudah menampilkan subtitle sendiri. Komponen itu
 * mendaftar sebagai "host inline" selama ter-mount sehingga bar suara global di
 * Layout tidak menampilkan UI kembar di halaman /layanan dan /sewa-agen-ai.
 */
let inlineHosts = 0;
const hostSubs = new Set<() => void>();

function emitHosts() {
  hostSubs.forEach((fn) => fn());
}

const GESTURE_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'click'];

function emit() {
  subs.forEach((fn) => fn());
}

function set(patch: Partial<BoostyVoiceState>) {
  state = { ...state, ...patch };
  emit();
}

function getEl(): HTMLAudioElement {
  if (!el) {
    el = new Audio();
    el.preload = 'auto';
  }
  return el;
}

function removeGestureRetry() {
  if (gestureCleanup) {
    gestureCleanup();
    gestureCleanup = null;
  }
}

function clearAudio() {
  playbackVersion++;retryPending = false;cues = [];
  removeGestureRetry();
  playing = false;
  if (el) {
    el.pause();
    el.onended = null;
    el.ontimeupdate = null;
  }
}

/** Jika autoplay diblokir browser, coba putar lagi pada gesture user berikutnya. */
function resumeAudio() {
  if (!playing || !el || retryPending) return;
  if (Date.now() - retryStartedAt > RETRY_WINDOW_MS) {
    // Lewat jendela login: klik SEMBARANGAN tidak boleh lagi membunyikan audio,
    // jadi listener gesture dilepas. Status blocked TETAP dipertahankan supaya
    // bar suara global masih menampilkan tombol "Putar" — gesture eksplisit dari
    // tombol itu selalu diizinkan browser, jadi sapaan tidak hilang percuma.
    removeGestureRetry();
    set({ blocked: true });
    return;
  }
  const version = playbackVersion;
  retryPending = true;
  el.play().then(() => {
    if (version !== playbackVersion) return;
    set({ blocked: false });removeGestureRetry();
  }).catch(() => { /* tunggu interaksi biasa berikutnya */ }).finally(() => {
    if (version === playbackVersion) retryPending = false;
  });
}
function retryOnGesture() {
  removeGestureRetry();
  retryStartedAt = Date.now();
  GESTURE_EVENTS.forEach((ev) => window.addEventListener(ev, resumeAudio, { passive: true }));
  gestureCleanup = () => GESTURE_EVENTS.forEach((ev) => window.removeEventListener(ev, resumeAudio));
}

/** Cue yang berlaku pada waktu putar tertentu. */
function cuePada(detik: number): VoiceCue | undefined {
  return cues.find((c) => detik >= c.start && detik < c.end);
}

function playAt(index: number) {
  clearAudio();
  const voice = sequence[index];
  if (!voice) {
    cues = [];
    set({ voice: null, subtitle: '' });
    return;
  }
  /* Pakai salinan cadangan lebih dulu agar subtitle langsung muncul, lalu
     diganti transkrip asli begitu file .srt selesai diambil. */
  cues = voice.cues;
  set({ voice, subtitle: cues[0]?.text ?? '', blocked: false });
  const a = getEl();
  playing = true;
  a.muted = false;
  a.volume = 1;
  if (!a.src.endsWith(voice.src)) a.src = voice.src;
  a.currentTime = 0;
  a.ontimeupdate = () => {
    const cue = cuePada(a.currentTime);
    if (cue) set({ subtitle: cue.text });
  };
  a.onended = () => {
    if (index + 1 < sequence.length) playAt(index + 1);
    else {
      playing = false;
      cues = [];
      set({ voice: null, subtitle: '' });
    }
  };
  const version = playbackVersion;
  // Transkrip ucapan dibaca dari file .srt ElevenLabs (bukan hardcode).
  void muatCue(voice).then((loaded) => {
    if (version !== playbackVersion) return;
    cues = loaded;
    const cue = cuePada(a.currentTime);
    set({ subtitle: cue?.text ?? loaded[0]?.text ?? '' });
  });
  a.play().then(() => { if (version === playbackVersion) set({ blocked: false }); }).catch(() => {
    if (version !== playbackVersion) return;
    set({ blocked: true });
    retryOnGesture();
  });
}

export const boostyVoice = {
  subscribe(fn: () => void) {
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  },
  getState(): BoostyVoiceState {
    return state;
  },
  /**
   * Panggil SINKRON di dalam handler klik/submit login (sebelum await) untuk
   * "membuka kunci" audio: putar senyap sesaat lalu jeda. Setelah login sukses,
   * start() bisa memutar suara walau request login memakan waktu lama.
   */
  prime() {
    const first = GURI_SAPAAN;
    if (!first || playing) return;
    const a = getEl();
    const token = ++primeToken;
    a.muted = true;
    if (!a.src.endsWith(first.src)) a.src = first.src;
    a.play()
      .then(() => {
        // jangan ganggu bila start() sudah memutar suara sungguhan
        if (token === primeToken && !playing) {
          a.pause();
          a.currentTime = 0;
        }
      })
      .catch(() => { /* diblokir: start() akan memakai retryOnGesture */ });
  },
  /** Mulai urutan dari awal (sapaan -> info reseller), sesuai mode suara. */
  start(mode: BoostyVoiceMode = 'full') {
    primeToken++;
    if (mode === 'off') {
      clearAudio();
      if (el) el.muted = false;
      set({ voice: null, subtitle: '', blocked: false });
      return;
    }
    /* Satu audio untuk semua mode: sapaan baru sudah memuat info reseller. */
    sequence = BOOSTY_SEQUENCE;
    playAt(0);
  },
  /** Hentikan & kosongkan subtitle. */
  stop() {
    primeToken++;
    clearAudio();
    if (el) el.muted = false;
    set({ voice: null, subtitle: '', blocked: false });
  },
  isActive() {
    return state.voice !== null;
  },
  /** Kartu AI inline sedang ter-mount (bar global harus sembunyi). */
  subscribeHosts(fn: () => void) {
    hostSubs.add(fn);
    return () => {
      hostSubs.delete(fn);
    };
  },
  getInlineHosts(): number {
    return inlineHosts;
  },
  /** Dipanggil AiAssistantCard saat mount; mengembalikan fungsi pelepas. */
  attachInlineHost() {
    inlineHosts += 1;
    emitHosts();
    return () => {
      inlineHosts = Math.max(0, inlineHosts - 1);
      emitHosts();
    };
  },
  /**
   * Putar ulang sapaan dari awal (tombol "Putar ulang" pada bar suara global).
   * Dipanggil dari gesture user sehingga autoplay yang tadinya diblokir pasti
   * diizinkan browser.
   */
  replay(mode: BoostyVoiceMode = 'full') {
    this.start(mode);
  },
};
