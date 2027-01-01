import { useEffect, useState } from 'react';
import { ShoppingCart, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  WA_REACTION_PROMO_CATEGORY,
  WA_REACTION_PROMO_ID,
} from '../data/waReactionPromo';

/**
 * Toast notifikasi promo di halaman SMM (/layanan), muncul di kiri bawah layar.
 * Tidak menutupi bottom navbar (tengah bawah), tooltip musik, card voice Guri,
 * maupun ikon SVG check-in (kanan bawah).
 * Bisa ditutup dengan tombol X; animasi smooth muncul dari bawah.
 * Tombol keranjang hijau membuka kategori & layanan promo sekaligus.
 */
export default function WaReactionPromoToast() {
  const [visible, setVisible] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const t = window.setTimeout(() => setVisible(true), 450);
    return () => window.clearTimeout(t);
  }, []);

  if (!visible) return null;

  const openPromo = () => {
    navigate(`/layanan?platform=whatsapp&kategori=${encodeURIComponent(WA_REACTION_PROMO_CATEGORY)}&service=${encodeURIComponent(WA_REACTION_PROMO_ID)}`);
    setVisible(false);
  };

  return (
    <div
      data-wa-reaction-promo-toast="true"
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed bottom-20 left-3 z-30 w-[min(19rem,calc(100vw-1.5rem))] animate-wa-promo-up rounded-2xl border border-cyan-200 bg-white/95 p-3.5 shadow-[0_18px_44px_-24px_rgba(15,23,42,0.55)] backdrop-blur dark:border-cyan-800/60 dark:bg-slate-900/95 lg:bottom-5 lg:left-5"
    >
      <div className="flex items-start gap-2.5">
        {/* Ikon WhatsApp resmi dari public/brands/whatsapp.svg */}
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#25D366]" aria-hidden="true">
          <img src="/brands/whatsapp.svg" alt="" className="h-5 w-5 object-contain" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-extrabold leading-snug text-slate-900 dark:text-white">
            Layanan Whatsapp channel post reaction [Promo] Rp. 5000
          </p>
          <p className="mt-0.5 text-[11.5px] font-semibold text-cyan-700 dark:text-cyan-400">
            :Limited.
          </p>
        </div>
        <button
          type="button"
          data-wa-reaction-promo-cart="true"
          onClick={openPromo}
          aria-label={`Pesan ${WA_REACTION_PROMO_CATEGORY}`}
          title="Buka kategori & layanan promo"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-500 text-white transition-colors hover:bg-emerald-600 active:scale-95"
        >
          <ShoppingCart className="h-3.5 w-3.5" strokeWidth={2.4} />
        </button>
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
