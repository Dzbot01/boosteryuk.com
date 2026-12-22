import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2, ChevronRight, CircleAlert, Clock, Crown, Gift,
  Loader2, RotateCcw, Sparkles, Wallet, X,
} from 'lucide-react';
import giftCheckinGif from '../assets/gift-checkin.gif';
import { useAuth } from '../context/AuthContext';
import {
  giftCheckinCall,
  type GiftCheckinReward,
  type GiftCheckinState,
} from '../services/giftCheckinApi';
import AuthModal from './AuthModal';

type Stage = 'peek' | 'full' | 'card';

const rupiah = (n: number | null | undefined) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n || 0);

const waktuTrial = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : new Intl.DateTimeFormat('id-ID', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
        timeZone: 'Asia/Jakarta',
      }).format(d) + ' WIB';
};

/**
 * Widget hadiah check-in harian:
 * - Default (peek): separuh GIF bersembunyi di tepi kanan layar, tanpa animasi mengambang.
 * - Klik 1: GIF penuh; klik di mana saja di luar GIF menutupnya kembali ke default.
 * - Klik 2: kartu hadiah floating; setelah hadiah/selesai check-in, klik di mana saja
 *   (atau tombol selesai/Escape) langsung menutup modal & balik ke default tersembunyi.
 */
export default function GiftCheckinWidget() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>('peek');
  const [state, setState] = useState<GiftCheckinState | null>(null);
  const [reward, setReward] = useState<GiftCheckinReward | null>(null);
  const [alreadyToday, setAlreadyToday] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  // Muat status check-in saat akun masuk / berganti akun.
  useEffect(() => {
    if (!user) {
      setState(null);
      setReward(null);
      return;
    }
    let alive = true;
    void giftCheckinCall('get').then((res) => {
      if (alive && res.ok && res.state) setState(res.state);
    });
    return () => { alive = false; };
  }, [user?.id]);

  const closeCard = () => {
    setStage('peek');
    setError('');
  };

  // Escape menutup kartu / mode penuh dan kembali ke posisi default tersembunyi.
  useEffect(() => {
    if (stage === 'peek') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) closeCard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, busy]);

  /** Klik 1: munculkan penuh animasi. Klik 2: buka kartu hadiah + klaim ke server. */
  const onGifClick = () => {
    if (stage === 'peek') {
      setStage('full');
      return;
    }
    if (stage === 'full') {
      setStage('card');
      setError('');
      setReward(null);
      setAlreadyToday(false);
      if (!user) return;
      // Status lokal sudah menyatakan check-in hari ini → langsung tampilkan info, tanpa klaim ulang.
      if (state?.claimed_today) {
        setAlreadyToday(true);
        return;
      }
      void claim();
    }
  };

  const claim = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    const res = await giftCheckinCall('claim');
    setBusy(false);
    if (!res.ok) {
      setError(res.message || 'Gagal mengambil hadiah. Coba lagi ya.');
      return;
    }
    if (res.state) setState(res.state);
    setReward(res.reward ?? null);
    setAlreadyToday(Boolean(res.already_claimed));
    if (res.reward && res.reward.type !== 'zonk' && !res.already_claimed) void refresh();
  };

  return (
    <>
      {/* Mode penuh: klik di bagian mana saja di luar GIF menutup kembali ke default */}
      {stage === 'full' && (
        <div className="fixed inset-0 z-[59]" onClick={() => setStage('peek')} aria-hidden="true" />
      )}

      {/* Kartu hadiah floating (muncul setelah animasi penuh diklik) */}
      {stage === 'card' && (
        <>
          <div className="fixed inset-0 z-[64] bg-slate-950/10" onClick={() => !busy && closeCard()} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gift-checkin-title"
            className="gift-checkin-card-in fixed bottom-[190px] right-3 z-[65] max-h-[calc(100vh-210px)] w-[min(calc(100vw-1.5rem),356px)] overflow-y-auto rounded-3xl border border-amber-200/80 bg-white shadow-[0_24px_70px_-18px_rgba(15,23,42,0.45)] dark:border-amber-500/25 dark:bg-slate-900 sm:bottom-[230px] sm:right-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-100 to-orange-100 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-amber-700 dark:from-amber-500/15 dark:to-orange-500/15 dark:text-amber-300">
                <Gift className="h-3.5 w-3.5" /> CHECK-IN HARIAN
              </span>
              <button
                type="button"
                onClick={closeCard}
                disabled={busy}
                aria-label="Tutup kartu hadiah"
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5">
              {!user ? (
                /* Belum login: tampilkan pilihan hadiah + ajakan masuk */
                <div className="text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-orange-400 text-white shadow-lg shadow-amber-500/25">
                    <Gift className="h-7 w-7" />
                  </div>
                  <h2 id="gift-checkin-title" className="mt-3 font-display text-[18px] font-extrabold text-slate-900 dark:text-white">
                    Klaim Hadiah Check-in
                  </h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Masuk dulu untuk membuka hadiah harianmu. Check-in pertama dijamin dapat PLUS TRIAL 24 Jam!
                  </p>
                  <div className="mt-3.5 flex flex-wrap justify-center gap-1.5">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">ZONK</span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">SALDO RP 5</span>
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">PLUS TRIAL 24 JAM</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setAuthOpen(true); closeCard(); }}
                    className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 text-[13px] font-extrabold text-white shadow-md shadow-cyan-500/25 transition hover:brightness-105"
                  >
                    Masuk untuk klaim <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : busy ? (
                <div className="py-8 text-center">
                  <Loader2 className="mx-auto h-9 w-9 animate-spin text-amber-500" />
                  <p className="mt-3 text-[13px] font-bold text-slate-700 dark:text-slate-200">Membuka hadiah…</p>
                </div>
              ) : error ? (
                <div className="text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-500 dark:bg-rose-500/15">
                    <CircleAlert className="h-6 w-6" />
                  </div>
                  <h2 id="gift-checkin-title" className="mt-3 text-[15px] font-extrabold text-slate-900 dark:text-white">Belum bisa membuka hadiah</h2>
                  <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">{error}</p>
                  <button
                    type="button"
                    onClick={() => void claim()}
                    className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-[13px] font-bold text-white dark:bg-white dark:text-slate-900"
                  >
                    <RotateCcw className="h-4 w-4" /> Coba lagi
                  </button>
                </div>
              ) : alreadyToday ? (
                /* Sudah check-in hari ini: tampilkan informasi, bukan hadiah baru */
                <div className="text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-lg shadow-emerald-500/25">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <span className="mt-3 inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10.5px] font-extrabold tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    SUDAH CHECK-IN
                  </span>
                  <h2 id="gift-checkin-title" className="mt-1.5 font-display text-[20px] font-extrabold leading-tight text-slate-900 dark:text-white">
                    Kamu Sudah Check-in Hari Ini
                  </h2>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    Hadiah hari ini sudah kamu ambil. Check-in lagi tersedia besok, ya!
                  </p>
                  {reward && (
                    <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      Hadiah hari ini:{' '}
                      <b>
                        {reward.type === 'trial'
                          ? 'PLUS TRIAL 24 JAM'
                          : reward.type === 'balance'
                            ? `SALDO RP ${reward.amount || 5}`
                            : 'ZONK'}
                      </b>
                      {reward.trial_until ? ` · aktif sampai ${waktuTrial(reward.trial_until)}` : ''}
                    </div>
                  )}
                  {state?.next_day_at && (
                    <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5 shrink-0" /> Bisa check-in lagi {waktuTrial(new Date(state.next_day_at * 1000).toISOString())}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={closeCard}
                    className="mt-4 h-10 w-full rounded-xl bg-slate-900 text-[13px] font-extrabold text-white dark:bg-white dark:text-slate-900"
                  >
                    Selesai
                  </button>
                </div>
              ) : reward?.type === 'trial' ? (
                <div className="text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 via-orange-400 to-amber-500 text-white shadow-lg shadow-amber-500/30">
                    <Crown className="h-8 w-8" />
                  </div>
                  <span className="mt-3 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10.5px] font-extrabold tracking-wider text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    SELAMAT!
                  </span>
                  <h2 id="gift-checkin-title" className="mt-1.5 font-display text-[22px] font-extrabold leading-tight text-transparent bg-gradient-to-r from-amber-500 to-orange-500 bg-clip-text">
                    PLUS TRIAL 24 JAM
                  </h2>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    Kamu dapat <b>akses & harga termurah seperti PLUS PERMANENT</b> selama 24 jam!
                  </p>
                  {reward.trial_until && (
                    <div className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[11.5px] font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                      <Clock className="h-3.5 w-3.5 shrink-0" /> Aktif sampai {waktuTrial(reward.trial_until)}
                    </div>
                  )}
                  <div className="mt-4 flex gap-2">
                    <button type="button" onClick={closeCard} className="h-10 flex-1 rounded-xl border border-slate-200 text-[12.5px] font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">
                      Selesai
                    </button>
                    <button
                      type="button"
                      onClick={() => { closeCard(); navigate('/plus'); }}
                      className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-[12.5px] font-extrabold text-white"
                    >
                      Lihat Plus <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : reward?.type === 'balance' ? (
                <div className="text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-white shadow-lg shadow-emerald-500/30">
                    <Wallet className="h-8 w-8" />
                  </div>
                  <span className="mt-3 inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10.5px] font-extrabold tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    SALDO MASUK
                  </span>
                  <h2 id="gift-checkin-title" className="mt-1.5 font-display text-[24px] font-extrabold leading-tight text-emerald-600 dark:text-emerald-400">
                    SALDO RP {reward.amount || 5}
                  </h2>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {reward.converted
                      ? 'Kamu sudah memiliki PLUS, sehingga hadiah PLUS TRIAL dikonversi menjadi Saldo Rp 5.'
                      : 'Saldo Rp 5 langsung ditambahkan ke akun kamu.'}
                  </p>
                  <div className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[11.5px] font-bold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Saldo sekarang: {rupiah(state?.balance ?? user?.balance)}
                  </div>
                  <button
                    type="button"
                    onClick={closeCard}
                    className="mt-4 h-10 w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-[13px] font-extrabold text-white shadow-md shadow-emerald-500/20"
                  >
                    Selesai
                  </button>
                </div>
              ) : (
                /* ZONK */
                <div className="text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-200 to-slate-300 text-slate-600 dark:from-slate-700 dark:to-slate-800 dark:text-slate-300">
                    <Sparkles className="h-8 w-8" />
                  </div>
                  <span className="mt-3 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-extrabold tracking-wider text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    BELUM BERUNTUNG
                  </span>
                  <h2 id="gift-checkin-title" className="mt-1.5 font-display text-[24px] font-extrabold text-slate-800 dark:text-slate-100">
                    ZONK!
                  </h2>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    Belum dapat hadiah hari ini. Jangan menyerah, check-in lagi besok ya!
                  </p>
                  <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                    Peluang setelah check-in pertama: <b>Rp 5 · 50%</b> · <b>Plus Trial · 5%</b> · <b>Zonk · 45%</b>
                  </div>
                  <button
                    type="button"
                    onClick={closeCard}
                    className="mt-4 h-10 w-full rounded-xl bg-slate-900 text-[13px] font-extrabold text-white dark:bg-white dark:text-slate-900"
                  >
                    Coba lagi besok
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Tombol GIF: default separuh tersembunyi di tepi kanan, tanpa animasi mengambang naik-turun */}
      <button
        type="button"
        onClick={onGifClick}
        aria-label={stage === 'peek' ? 'Buka animasi hadiah check-in' : stage === 'full' ? 'Klaim hadiah check-in' : 'Tutup hadiah check-in'}
        title={stage === 'peek' ? 'Klik untuk melanjutkan check-in' : stage === 'full' ? 'Klik lagi untuk klaim hadiah' : 'Check-in harian'}
        className={`fixed bottom-[82px] z-[60] block rounded-2xl border-0 bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 sm:bottom-[92px] ${stage === 'peek' ? 'right-0 translate-x-1/2' : 'right-2 translate-x-0 sm:right-4'}`}
        style={{ transition: 'transform 0.35s ease-out' }}
      >
        <span className="relative block">
          <span className="absolute -top-1 left-1 z-10 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow-md shadow-orange-500/30">
            <Gift className="h-3 w-3" /> Check-in
          </span>
          {stage === 'full' && (
            <span className="absolute bottom-0 left-1 z-10 rounded-full bg-slate-900/85 px-2 py-0.5 text-[9.5px] font-bold text-white shadow">
              Klik untuk klaim
            </span>
          )}
          <img
            src={giftCheckinGif}
            alt="Animasi hadiah check-in"
            draggable={false}
            className="pointer-events-none block h-auto w-[168px] select-none drop-shadow-[0_12px_22px_rgba(15,23,42,0.22)] sm:w-[220px]"
          />
        </span>
      </button>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} initialMode="login" />
    </>
  );
}
