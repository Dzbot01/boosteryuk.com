import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

/**
 * Toast notifikasi promo di halaman SMM (/layanan), muncul di kiri bawah layar.
 * Tidak menutupi bottom navbar (tengah bawah) maupun card voice Guri (kanan bawah).
 * Bisa ditutup dengan tombol X; animasi smooth muncul dari bawah.
 */
export default function WaReactionPromoToast() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setVisible(true), 450);
    return () => window.clearTimeout(t);
  }, []);

  if (!visible) return null;

  return (
    <div
      data-wa-reaction-promo-toast="true"
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed bottom-20 left-3 z-30 w-[min(19rem,calc(100vw-1.5rem))] animate-wa-promo-up rounded-2xl border border-cyan-200 bg-white/95 p-3.5 shadow-[0_18px_44px_-24px_rgba(15,23,42,0.55)] backdrop-blur dark:border-cyan-800/60 dark:bg-slate-900/95 lg:bottom-5 lg:left-5"
    >
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400" aria-hidden="true">
          <Sparkles className="h-4 w-4" strokeWidth={2.3} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-extrabold leading-snug text-slate-900 dark:text-white">
            Layanan Whatsapp channel post reaction [Promo] Rp. 5000
          </p>
          <p className="mt-0.5 text-[11.5px] font-semibold text-cyan-700 dark:text-cyan-400">
            Layanan Limited.
          </p>
        </div>
        <button
          type="button"
          data-wa-reaction-promo-close="true"
          aria-label="Tutup notifikasi promo"
          onClick={() => setVisible(false)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
