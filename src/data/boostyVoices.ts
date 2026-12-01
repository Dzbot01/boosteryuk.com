/**
 * Suara AI "Guri" (ElevenLabs voice "Kak Ceria") + transkrip ucapannya.
 * -------------------------------------------------------------
 * Web tetap memakai sapaan dari folder public, sedangkan aplikasi native
 * menggunakan pasangan MP3 dan SRT ElevenLabs yang diunggah 1 Desember 2026.
 *
 *   public/guri-sapaan.mp3  → audio sapaan website (30 Nov 2026)
 *   public/guri-sapaan.srt  → transkrip website, sumber teks subtitle
 *
 * File lama yang dihapus: src/assets/boosty-welcome.mp3,
 * src/assets/boosty-reseller.mp3, dan src/assets/login-welcome.mp3 (tak terpakai).
 * Sapaan baru sudah memuat info reseller/child panel, jadi tidak ada lagi urutan
 * dua audio — mode suara 'full' dan 'welcome' memutar file yang sama.
 *
 * Teks subtitle TIDAK diketik ulang di sini: dibaca dari file .srt saat runtime
 * (lihat muatCue). Daftar `cues` di bawah hanyalah salinan dari file .srt yang
 * sama, dipakai sebagai cadangan bila server gagal menyajikan .srt.
 */
import { Capacitor } from '@capacitor/core';
import { gabungCuePendek, parseSrt, type SrtCue } from '../lib/srt';

/** Satu baris ucapan: rentang waktu (detik) + teksnya. */
export type VoiceCue = SrtCue;

export interface BoostyVoice {
  id: string;
  /** URL audio di folder public. */
  src: string;
  /** URL transkrip .srt di folder public (sumber teks subtitle). */
  srt: string;
  /** Kalimat ringkas untuk header saat suara ini diputar. */
  label: string;
  /** Salinan cue dari file .srt — cadangan bila .srt tidak bisa diambil. */
  cues: VoiceCue[];
}

export const GURI_SAPAAN: BoostyVoice = {
  id: 'welcome',
  src: '/guri-sapaan.mp3',
  srt: '/guri-sapaan.srt',
  label: 'Sapaan Guri',
  // Disalin dari public/guri-sapaan.srt (cue 0,18 detik "ya." digabung ke kalimat
  // sebelumnya agar subtitle tidak berkedip). Nilai ini hanya cadangan.
  cues: [
    { start: 0.16, end: 4.08, text: 'Halo, Kak! Selamat datang di website boosteryuk.com. Lagi' },
    { start: 4.1, end: 7.7, text: 'cari apa hari ini? Layanan sosial media marketing, top up' },
    { start: 7.7, end: 13.22, text: 'game favorit, AI agent, atau layanan PPOB? Ada! Bergabung' },
    { start: 13.22, end: 16.36, text: 'dengan reseller dan dapatkan child panel versimu sendiri.' },
    { start: 16.74, end: 20.3, text: 'Semua sudah termasuk dengan layanan top up game dan PPOB.' },
    { start: 20.3, end: 23.5, text: 'Kalau butuh bantuan, hubungi aku via WhatsApp atau email ya.' },
  ],
};

/** Sapaan aplikasi dari unggahan ElevenLabs 1 Desember 2026; web tidak berubah. */
export const GURI_SAPAAN_APLIKASI: BoostyVoice = {
  id: 'welcome-app',
  // Nama file asli mengandung spasi: encode URI agar cocok dengan URL audio WebView.
  src: encodeURI('/ElevenLabs_2026-12-01T08_51_29_Kak Ceria - Cute Kids Storyteller_pvc_s50_sim75_v4.mp3'),
  srt: '/ElevenLabs_2026-12-01T08_51_29_Kak_Ceria_-_Cute_Kids_Storyteller_pvc_s50_sim75_v4_ind.srt',
  label: 'Sapaan Guri',
  // Cadangan sama persis dengan cue dalam file SRT aplikasi bila fetch gagal.
  cues: [
    { start: 0.16, end: 3.46, text: 'Halo, Kak! Selamat datang di aplikasi Booster Yuk!' },
    { start: 3.46, end: 5.96, text: 'Lagi cari apa hari ini? Layanan sosial media' },
    { start: 5.96, end: 9.24, text: 'marketing, top up game favorit, AI agent, atau' },
    { start: 9.24, end: 12.78, text: 'layanan PPOB? Ada! Bergabung dengan reseller' },
    { start: 12.78, end: 16.04, text: 'dan dapatkan child panel versimu sendiri. Semua' },
    { start: 16.04, end: 18.24, text: 'sudah termasuk dengan layanan top up game dan' },
    { start: 18.24, end: 21.36, text: 'PPOB. Kalau butuh bantuan, hubungi aku via WhatsApp' },
    { start: 21.38, end: 22.16, text: 'atau email, ya.' },
  ],
};

/** Pilih pada saat diputar, termasuk prime/replay; browser tetap memakai versi web. */
export function getGuriSapaan(): BoostyVoice {
  return Capacitor.isNativePlatform() ? GURI_SAPAAN_APLIKASI : GURI_SAPAAN;
}

/** Alias nama lama (masih dipakai controller suara & dokumentasi). */
export const BOOSTY_WELCOME = GURI_SAPAAN;

/** Urutan putar: satu audio saja untuk mode 'full' maupun 'welcome'. */
export const BOOSTY_SEQUENCE: BoostyVoice[] = [GURI_SAPAAN];

const cacheCue = new Map<string, VoiceCue[]>();

/**
 * Ambil transkrip suara dari file .srt-nya (sekali per URL, lalu di-cache).
 * Cue yang sangat pendek digabung ke kalimat sebelumnya supaya subtitle enak
 * dibaca. Bila .srt gagal diambil (404/blokir server/offline), dipakai salinan
 * cadangan di `voice.cues` sehingga subtitle tidak pernah hilang.
 */
export async function muatCue(voice: BoostyVoice): Promise<VoiceCue[]> {
  const cached = cacheCue.get(voice.srt);
  if (cached) return cached;
  let cues: VoiceCue[] = voice.cues;
  try {
    if (typeof fetch === 'function') {
      const res = await fetch(voice.srt, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hasil = gabungCuePendek(parseSrt(await res.text()));
      if (hasil.length > 0) cues = hasil;
    }
  } catch {
    /* pakai cadangan: audio tetap berbunyi, subtitle tetap jalan */
  }
  cacheCue.set(voice.srt, cues);
  return cues;
}

/** Buang cache transkrip (dipakai test / bila file .srt diperbarui). */
export function resetCacheCue() {
  cacheCue.clear();
}
