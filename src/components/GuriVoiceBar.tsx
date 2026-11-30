import { useSyncExternalStore } from 'react';
import { Volume2, VolumeX, RotateCcw, X } from 'lucide-react';
import { boostyVoice } from '../services/boostyVoice';
import { useSiteSettings } from '../context/SiteSettingsContext';
import aiAgent from '../assets/ai-agent.png';

/**
 * =============================================================
 *  Bar suara Guri Booster (GLOBAL — tampil di semua halaman)
 * -------------------------------------------------------------
 *  BUG yang diperbaiki: subtitle & indikator "Sedang berbicara…"
 *  sebelumnya HANYA dirender di dalam AiAssistantCard, dan kartu
 *  itu cuma ada di /layanan serta /sewa-agen-ai. Padahal alur
 *  sapaan berjalan tepat sesudah login, ketika user mendarat di
 *  /overview (redirect Google) — audio berjalan/diblokir tanpa
 *  satu pun UI, jadi "audio tidak muncul sesuai alur fungsinya".
 *
 *  Bar ini mengikuti controller suara yang sama (singleton
 *  boostyVoice) sehingga:
 *   • sedang berbicara  → subtitle sinkron cue .srt + animasi bar,
 *   • autoplay diblokir   → label izin browser + tombol "Putar"
 *                           (gesture user ⇒ browser mengizinkan),
 *   • user bisa mematikan suara atau menghentikan sapaan.
 *
 *  Bar otomatis SEMBUNYI bila AiAssistantCard sedang ter-mount
 *  (halaman Buat Pesanan / Sewa Agen AI) supaya UI tidak kembar.
 * ============================================================= */
export default function GuriVoiceBar() {
  const voiceState = useSyncExternalStore(boostyVoice.subscribe, boostyVoice.getState);
  const hosts = useSyncExternalStore(boostyVoice.subscribeHosts, boostyVoice.getInlineHosts);
  const { voiceMode } = useSiteSettings();

  /* TIDAK ada stop() di cleanup: replay effect StrictMode / unmount saat pindah
     halaman tidak boleh membatalkan sapaan yang sudah berjalan. Logout dan
     tombol X di bar ini yang menghentikan suara. */

  if (hosts > 0) return null;
  if (!voiceState.voice) return null;

  const blocked = voiceState.blocked;

  return (
    <div
      data-guri-voice-bar="true"
      data-guri-voice-blocked={blocked ? 'true' : 'false'}
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-3 z-40 w-[min(22rem,calc(100vw-1.5rem))] animate-slide-up rounded-2xl border border-cyan-100 bg-white/95 p-3 shadow-[0_18px_44px_-24px_rgba(15,23,42,0.55)] backdrop-blur dark:border-slate-700/60 dark:bg-slate-900/95 lg:bottom-5 lg:right-5"
    >
      <div className="flex items-start gap-2.5">
        <img
          src={aiAgent}
          alt=""
          aria-hidden
          className="h-9 w-9 shrink-0 select-none object-contain"
          draggable={false}
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wide text-cyan-600 dark:text-cyan-400">
            {blocked ? (
              <VolumeX className="h-3 w-3" strokeWidth={2.6} />
            ) : (
              <span className="flex items-end gap-[2px]" aria-hidden>
                {[0, 1, 2, 3].map((d) => (
                  <span
                    key={d}
                    className="w-[2.5px] animate-pulse rounded-full bg-cyan-500"
                    style={{ height: `${6 + (d % 2 ? 5 : 9)}px`, animationDelay: `${d * 120}ms` }}
                  />
                ))}
              </span>
            )}
            {blocked ? 'Suara menunggu izin browser' : 'Guri sedang berbicara…'}
          </p>
          <p className="mt-1 line-clamp-3 text-[12px] font-medium leading-relaxed text-slate-700 dark:text-slate-200">
            {voiceState.subtitle || '\u00a0'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {blocked ? (
            <button
              type="button"
              onClick={() => boostyVoice.replay(voiceMode)}
              data-guri-voice-play="true"
              aria-label="Putar suara Guri"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-600 text-white transition-colors hover:bg-cyan-500"
            >
              <Volume2 className="h-4 w-4" strokeWidth={2.4} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => boostyVoice.replay(voiceMode)}
              data-guri-voice-replay="true"
              aria-label="Putar ulang suara Guri"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2.4} />
            </button>
          )}
          <button
            type="button"
            onClick={() => boostyVoice.stop()}
            data-guri-voice-stop="true"
            aria-label="Hentikan suara Guri"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:bg-slate-800 dark:text-slate-400"
          >
            <X className="h-4 w-4" strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  );
}
