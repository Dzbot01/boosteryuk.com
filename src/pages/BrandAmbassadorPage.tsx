import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  ImageIcon,
  Loader2,
  MapPin,
  RefreshCw,
  Send,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import Seo from '../components/Seo';
import TransactionButton from '../components/TransactionButton';
import { invalidateBaBannerCache } from '../components/BrandAmbassadorBanner';
import { useAuth } from '../context/AuthContext';
import { IS_CHILD_PANEL } from '../lib/apiBase';
import {
  BA_BANNER_SLOT_META,
  BA_BANNER_SLOT_ORDER,
  BA_RESIGN_MIN_MONTHS,
  BA_WD_MIN,
  DEFAULT_BA_DASHBOARD_BANNER,
  DEFAULT_BA_UPGRADE_BANNER,
  brandAmbassadorApi,
  formatWaktuBa,
  resolveBaBannerUrl,
  rupiahBa,
  type BaBanner,
  type BaResignEligibility,
  type BaSummary,
  type BaTransaction,
  type BaWithdrawal,
} from '../services/brandAmbassadorApi';

const STATUS_BADGE = {
  proses: {
    label: 'Proses',
    cls: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/25 dark:text-amber-300 dark:ring-amber-800/50',
  },
  sukses: {
    label: 'Sukses',
    cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-900/25 dark:text-emerald-300 dark:ring-emerald-800/50',
  },
} as const;

const cardCls =
  'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700/60 dark:bg-slate-800/80';
const inputCls =
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-800 outline-none focus:border-emerald-500 dark:border-slate-600 dark:bg-slate-900 dark:text-white';

const safeHref = (raw: string | null | undefined) => {
  const s = (raw || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
};

export default function BrandAmbassadorPage() {
  const navigate = useNavigate();
  const { user, isBrandAmbassador, loading: authLoading, refresh } = useAuth();
  const [summary, setSummary] = useState<BaSummary | null>(null);
  const [resignInfo, setResignInfo] = useState<BaResignEligibility | null>(null);
  const [banners, setBanners] = useState<BaBanner[]>([]);
  const [transactions, setTransactions] = useState<BaTransaction[] | null>(null);
  const [withdrawals, setWithdrawals] = useState<BaWithdrawal[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [perPage, setPerPage] = useState(25);
  const [err, setErr] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [resignModalOpen, setResignModalOpen] = useState(false);
  const [resignBusy, setResignBusy] = useState(false);
  const [resignErr, setResignErr] = useState('');
  const [toast, setToast] = useState('');

  const allowed =
    !IS_CHILD_PANEL &&
    (isBrandAmbassador ||
      Boolean(user?.is_brand_ambassador) ||
      String(user?.role || '').toLowerCase() === 'brand_ambassador');

  const load = useCallback(async () => {
    if (!allowed) return;
    setTransactions(null);
    setErr('');
    const r = await brandAmbassadorApi.me(page);
    if (!r.ok) {
      setTransactions([]);
      setErr(r.message || 'Gagal memuat data Brand Ambassador.');
      return;
    }
    setSummary(r.summary || null);
    setResignInfo(r.resign || null);
    setBanners(r.banners || []);
    setTransactions(r.transactions || []);
    setWithdrawals(r.withdrawals || []);
    setTotal(r.total || 0);
    setPerPage(r.per_page || 25);
  }, [allowed, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (!authLoading && (!user || !allowed)) {
    return <Navigate to="/" replace />;
  }

  const available = summary?.available ?? 0;
  const minWithdraw = summary?.min_withdraw ?? BA_WD_MIN;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const resignEligible = Boolean(resignInfo?.eligible);
  const minMonths = resignInfo?.min_months ?? BA_RESIGN_MIN_MONTHS;
  const iconBtn =
    'flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-30 dark:border-slate-600 dark:text-slate-300';

  const normalizedBanners = BA_BANNER_SLOT_ORDER.map((slot) => {
    const found = banners.find((b) => b.slot === slot);
    if (found?.installed) return found;
    if (slot === 'dashboard_after_hero') return DEFAULT_BA_DASHBOARD_BANNER;
    if (slot === 'upgrade_after_hero') return DEFAULT_BA_UPGRADE_BANNER;
    const meta = BA_BANNER_SLOT_META[slot];
    return (
      found || {
        slot,
        page: meta.page,
        label: meta.label,
        description: meta.description,
        installed: false,
        active: false,
        ambassador_user_id: null,
        ambassador_name: '',
        ambassador_username: null,
        image_url: '',
        is_data_url: false,
        link_url: '',
        alt_text: '',
        version: '',
        updated_at: null,
      }
    );
  });
  const installedCount = normalizedBanners.filter((b) => b.installed).length;

  const confirmResign = async () => {
    if (!resignEligible || resignBusy) return;
    setResignBusy(true);
    setResignErr('');
    const r = await brandAmbassadorApi.resign();
    setResignBusy(false);
    if (!r.ok) {
      setResignErr(r.message || 'Gagal memproses Resign BA.');
      return;
    }
    invalidateBaBannerCache();
    await refresh();
    navigate('/profil', { replace: true });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 pt-10 sm:px-6">
      <Seo title="Brand Ambassador" noindex />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:ring-emerald-700/50">
            <Award className="h-3.5 w-3.5" /> Brand Ambassador
          </span>
          <h1 className="mt-2 font-display text-[28px] font-extrabold tracking-tight text-slate-900 dark:text-white">
            Brand Ambassador
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          aria-label="Muat ulang"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <RefreshCw className={`h-4 w-4 ${transactions === null ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {err && (
        <p
          role="alert"
          className="mt-5 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-[13px] font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <CircleAlert className="h-4 w-4 shrink-0" /> {err}
        </p>
      )}

      {/* Overview Pendapatan Komisi Total + Card Withdraw */}
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          data-ba-income-card="true"
          className="group relative block w-full overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 p-6 text-left text-white shadow-[0_20px_50px_-24px_rgba(5,150,105,0.65)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_24px_56px_-22px_rgba(5,150,105,0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 sm:p-7"
        >
          <div className="bg-dots absolute inset-0 opacity-15" />
          <div className="relative">
            <p className="inline-flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.16em] text-emerald-100">
              <Wallet className="h-4 w-4" /> Pendapatan Komisi Total
            </p>
            {summary === null && transactions === null ? (
              <div className="mt-2 h-10 w-48 animate-pulse rounded-xl bg-white/25" />
            ) : (
              <p className="mt-2 font-display text-[32px] font-extrabold leading-none tracking-tight sm:text-[38px]">
                {rupiahBa(available)}
              </p>
            )}
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-emerald-50/90">
              <span>
                Total komisi: <b>{rupiahBa(summary?.total_earned ?? 0)}</b>
              </span>
              <span>
                Proses WD: <b>{rupiahBa(summary?.withdrawn_proses ?? 0)}</b>
              </span>
              <span>
                Sukses WD: <b>{rupiahBa(summary?.withdrawn_sukses ?? 0)}</b>
              </span>
            </p>
            {summary?.joined_at && (
              <p className="mt-2 text-[11.5px] text-emerald-100/85">
                Bergabung sebagai BA: <b>{formatWaktuBa(summary.joined_at)}</b>
              </p>
            )}
          </div>
        </button>

        {/* Card Withdraw */}
        <div
          data-ba-withdraw-card="true"
          className={`${cardCls} flex flex-col justify-between p-5 sm:p-6`}
        >
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
              <Send className="h-3.5 w-3.5" /> Card Withdraw
            </p>
            <h2 className="mt-1.5 font-display text-[18px] font-extrabold tracking-tight text-slate-900 dark:text-white">
              Tarik Saldo Komisi
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              Cairkan saldo pendapatan komisi ke akun <b>DANA</b> (minimal{' '}
              <b>{rupiahBa(minWithdraw)}</b>). Saldo siap ditarik:{' '}
              <b className="text-emerald-600 dark:text-emerald-400">{rupiahBa(available)}</b>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            data-ba-withdraw-btn="true"
            className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-[13.5px] font-bold text-white shadow-sm shadow-emerald-600/20 transition-colors hover:bg-emerald-700"
          >
            Withdraw Saldo Komisi
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Modal Tabel Data Pesanan User (HANYA 3 kolom: Tanggal Pemesanan, Nama Layanan, Komisi) */}
      <div className={`${cardCls} mt-6 overflow-hidden`} data-ba-transactions-card="true">
        <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-700/60">
          <h2 className="font-display text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-white">
            Data Pesanan User
          </h2>
          <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
            Menampilkan tanggal pemesanan, nama layanan yang dipesan, dan komisi dari transaksi sukses di domain utama.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-[12.5px]">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-[10.5px] uppercase tracking-wider text-slate-400 dark:border-slate-700 dark:bg-slate-800/40">
              <tr>
                <th className="px-4 py-3">Tanggal Pemesanan</th>
                <th className="px-4 py-3">Nama Layanan</th>
                <th className="px-4 py-3 text-right">Komisi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {transactions === null && (
                <tr>
                  <td colSpan={3} className="px-4 py-10 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              )}
              {transactions?.length === 0 && !err && (
                <tr>
                  <td colSpan={3} className="px-4 py-10 text-center text-slate-400">
                    Belum ada pesanan sukses yang tercatat sejak kamu bergabung sebagai Brand Ambassador.
                  </td>
                </tr>
              )}
              {transactions?.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-700/20">
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                    {formatWaktuBa(t.created_at)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-100">
                    {t.service_name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                    +{rupiahBa(t.commission)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {total > perPage && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[12.5px] text-slate-500 dark:border-slate-700/60 dark:text-slate-400">
            <span>
              Halaman {page} dari {pages} ({total.toLocaleString('id-ID')} pesanan)
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                className={iconBtn}
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={iconBtn}
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Data Letak Gambar BA Dipasang */}
      <div className={`${cardCls} mt-6 overflow-hidden`} data-ba-placements-card="true">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-700/60">
          <div>
            <h2 className="flex items-center gap-2 font-display text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-white">
              <MapPin className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              Data Letak Gambar BA Dipasang
            </h2>
            <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
              Menampilkan posisi halaman tempat foto promote Brand Ambassador kamu dipasang oleh admin.
            </p>
          </div>
          <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200 dark:bg-violet-900/30 dark:text-violet-300 dark:ring-violet-700/50">
            {installedCount} / {normalizedBanners.length} Terpasang
          </span>
        </div>

        <div className="grid gap-3 p-5 md:grid-cols-2 lg:grid-cols-4">
          {normalizedBanners.map((b) => {
            const imgSrc = resolveBaBannerUrl(b.image_url);
            const href = safeHref(b.link_url);
            return (
              <div
                key={b.slot}
                data-ba-placement-slot={b.slot}
                className={`flex flex-col overflow-hidden rounded-xl border ${
                  b.installed
                    ? 'border-emerald-200 bg-emerald-50/30 dark:border-emerald-800/60 dark:bg-emerald-950/20'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-700/60 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3.5 py-2.5 dark:border-slate-700/60">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {b.page}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                      b.installed && b.active
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                        : b.installed
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300'
                          : 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {b.installed && b.active ? 'Aktif' : b.installed ? 'Nonaktif' : 'Belum dipasang'}
                  </span>
                </div>

                {b.installed && imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={b.alt_text || b.label}
                    className={`h-36 w-full ${
                      b.slot === 'upgrade_after_hero' ||
                      (b.slot === 'dashboard_after_hero' && b.image_url === '/images/ba-adela-juliyanti.png')
                        ? 'bg-slate-100 object-contain p-2 dark:bg-slate-800'
                        : 'bg-slate-100 object-cover dark:bg-slate-800'
                    }`}
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-32 items-center justify-center bg-slate-100/80 text-slate-300 dark:bg-slate-800/50 dark:text-slate-600">
                    <ImageIcon className="h-8 w-8" />
                  </div>
                )}

                <div className="flex-1 p-3.5">
                  <p className="text-[12.5px] font-bold text-slate-800 dark:text-slate-100">
                    {b.label}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {b.description}
                  </p>
                  {b.installed && href && (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-semibold text-violet-600 hover:underline dark:text-violet-400"
                    >
                      Tautan promo <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Riwayat Withdraw user (muncul jika sudah pernah mengajukan withdraw) */}
      {withdrawals.length > 0 && (
        <div className={`${cardCls} mt-6 overflow-hidden`}>
          <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-700/60">
            <h2 className="font-display text-[16px] font-extrabold tracking-tight text-slate-900 dark:text-white">
              Riwayat Withdraw
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-[12.5px]">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[10.5px] uppercase tracking-wider text-slate-400 dark:border-slate-700 dark:bg-slate-800/40">
                <tr>
                  <th className="px-4 py-2.5">Tanggal</th>
                  <th className="px-4 py-2.5">Pembayaran</th>
                  <th className="px-4 py-2.5 text-right">Nominal</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {withdrawals.map((w) => {
                  const badge = STATUS_BADGE[w.status] || STATUS_BADGE.proses;
                  return (
                    <tr key={w.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                        {formatWaktuBa(w.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          {w.method_label} · {w.account_number}
                        </p>
                        {w.account_name && <p className="text-[11px] text-slate-400">a.n. {w.account_name}</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-slate-900 dark:text-white">
                        {rupiahBa(w.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bagian Aksi Button: Resign BA */}
      <div
        data-ba-resign-card="true"
        className="mt-6 rounded-2xl border border-rose-200 bg-rose-50/70 p-5 shadow-sm dark:border-rose-800/60 dark:bg-rose-950/25"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-rose-700 dark:text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" /> Zona Risiko · Resign Brand Ambassador
            </p>
            <h2 className="mt-1 font-display text-[17px] font-extrabold text-rose-900 dark:text-rose-200">
              Resign BA
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-rose-800 dark:text-rose-200/90">
              Tindakan ini akan <b>mencabut status kamu dari Brand Ambassador menjadi user biasa</b>, dan{' '}
              <b>semua pendapatan komisi serta foto promote akan dihapus permanen</b>. Pastikan kamu sudah menarik saldo sebelum mengundurkan diri.
            </p>
            <p className="mt-2 text-[12px] font-semibold text-rose-700 dark:text-rose-300">
              {resignEligible
                ? `Masa bergabung kamu sudah mencapai minimal ${minMonths} bulan. Tombol Resign BA sudah dapat digunakan.`
                : resignInfo?.eligible_at
                  ? `Tombol Resign BA baru bisa diklik setelah minimal ${minMonths} bulan menjadi BA (aktif mulai ${formatWaktuBa(resignInfo.eligible_at)}${
                      resignInfo.days_remaining ? ` · ${resignInfo.days_remaining} hari lagi` : ''
                    }).`
                  : `Tombol Resign BA baru bisa diklik setelah minimal ${minMonths} bulan menjadi Brand Ambassador.`}
            </p>
          </div>
          <button
            type="button"
            disabled={!resignEligible}
            onClick={() => {
              setResignErr('');
              setResignModalOpen(true);
            }}
            data-ba-resign-btn="true"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-[13.5px] font-bold text-white shadow-sm transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
          >
            <AlertTriangle className="h-4 w-4" />
            Resign BA
          </button>
        </div>
      </div>

      {modalOpen && (
        <WithdrawModal
          available={available}
          minWithdraw={minWithdraw}
          onClose={() => setModalOpen(false)}
          onSuccess={(newSummary, newWithdrawals, message) => {
            if (newSummary) setSummary(newSummary);
            if (newWithdrawals) setWithdrawals(newWithdrawals);
            setModalOpen(false);
            setToast(message);
          }}
        />
      )}

      {resignModalOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => !resignBusy && setResignModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Resign Brand Ambassador"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h2 className="text-[18px] font-extrabold text-slate-900 dark:text-white">
                  Konfirmasi Resign BA
                </h2>
              </div>
              <button
                type="button"
                disabled={resignBusy}
                onClick={() => setResignModalOpen(false)}
                aria-label="Tutup"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-[12.5px] leading-relaxed text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/35 dark:text-rose-200">
              <p className="font-bold">Perhatian! Tindakan ini permanen dan tidak bisa dibatalkan:</p>
              <ul className="mt-2 list-disc space-y-1 pl-4">
                <li>Status akun kamu akan dicabut dari <b>Brand Ambassador</b> menjadi <b>user biasa</b>.</li>
                <li>Seluruh data <b>pendapatan komisi</b> dan riwayat withdraw BA akan <b>dihapus permanen</b>.</li>
                <li>Seluruh <b>foto promote</b> kamu yang dipasang di situs akan <b>dihapus permanen</b>.</li>
              </ul>
            </div>

            {resignErr && (
              <p role="alert" className="mt-3 flex items-center gap-1.5 text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">
                <CircleAlert className="h-4 w-4 shrink-0" /> {resignErr}
              </p>
            )}

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                disabled={resignBusy}
                onClick={() => setResignModalOpen(false)}
                className="h-11 flex-1 rounded-xl border border-slate-200 text-[13px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resignBusy}
                onClick={() => void confirmResign()}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 text-[13px] font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {resignBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Ya, Resign Permanen
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="alert"
          className="fixed inset-x-4 top-5 z-[90] mx-auto flex max-w-md items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[13px] shadow-lg dark:border-slate-700 dark:bg-slate-800"
        >
          <Check className="h-4 w-4 shrink-0 text-emerald-600" />
          <span className="flex-1 text-slate-700 dark:text-slate-200">{toast}</span>
          <button type="button" onClick={() => setToast('')} aria-label="Tutup" className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function WithdrawModal({
  available,
  minWithdraw,
  onClose,
  onSuccess,
}: {
  available: number;
  minWithdraw: number;
  onClose: () => void;
  onSuccess: (summary: BaSummary | undefined, withdrawals: BaWithdrawal[] | undefined, message: string) => void;
}) {
  const [method, setMethod] = useState<'dana'>('dana');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const amt = Math.floor(Number(amount) || 0);
  const maxAvail = Math.floor(available);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = accountNumber.replace(/[\s.-]/g, '');
    if (!/^(\+?62|0)8\d{8,12}$/.test(cleaned)) {
      return setErr('Nomor DANA harus nomor HP aktif (contoh 081234567890).');
    }
    if (amt < minWithdraw) {
      return setErr(`Minimal withdraw ${rupiahBa(minWithdraw)}.`);
    }
    if (amt > available) {
      return setErr(`Nominal melebihi total pendapatan tersedia (${rupiahBa(available)}).`);
    }
    setBusy(true);
    setErr('');
    const r = await brandAmbassadorApi.withdraw({
      method,
      account_number: cleaned,
      account_name: accountName.trim(),
      amount: amt,
    });
    setBusy(false);
    if (!r.ok) {
      return setErr(r.message || 'Gagal mengajukan withdraw.');
    }
    onSuccess(r.summary, r.withdrawals, r.message || 'Permintaan withdraw berhasil dikirim.');
  };

  const lbl = 'mb-1 block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Form Withdraw Brand Ambassador"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
              Brand Ambassador
            </p>
            <h2 className="text-[19px] font-extrabold text-slate-900 dark:text-white">
              Form Withdraw
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Data total pendapatan di atas modal form */}
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/50 dark:bg-emerald-950/30">
          <p className="text-[11.5px] font-semibold text-emerald-800 dark:text-emerald-300">
            Total Pendapatan
          </p>
          <p className="mt-0.5 font-display text-[24px] font-extrabold text-emerald-700 dark:text-emerald-300">
            {rupiahBa(available)}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
            Minimal withdraw {rupiahBa(minWithdraw)} (5k)
          </p>
        </div>

        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <label className="block">
            <span className={lbl}>Alamat Pembayaran</span>
            <select
              className={inputCls}
              value={method}
              onChange={(e) => setMethod(e.target.value as 'dana')}
              aria-label="Alamat Pembayaran"
            >
              <option value="dana">Dana</option>
            </select>
          </label>

          <label className="block">
            <span className={lbl}>Nomor DANA</span>
            <input
              className={inputCls}
              inputMode="numeric"
              value={accountNumber}
              maxLength={20}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="081234567890"
              required
            />
          </label>

          <label className="block">
            <span className={lbl}>Nama Pemilik DANA (opsional)</span>
            <input
              className={inputCls}
              value={accountName}
              maxLength={80}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="Sesuai nama akun Dana"
            />
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
              <label htmlFor="ba-wd-amount">Nominal (Rp)</label>
              <button
                type="button"
                disabled={maxAvail < minWithdraw}
                onClick={() => setAmount(String(maxAvail))}
                className="text-emerald-700 hover:underline disabled:opacity-40 dark:text-emerald-400"
              >
                Tarik semua ({rupiahBa(maxAvail)})
              </button>
            </div>
            <input
              id="ba-wd-amount"
              className={inputCls}
              type="number"
              inputMode="numeric"
              min={minWithdraw}
              step={1000}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Minimal ${rupiahBa(minWithdraw)}`}
              required
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[5000, 10000, 25000, 50000].map((v) => (
                <button
                  key={v}
                  type="button"
                  disabled={v > maxAvail}
                  onClick={() => setAmount(String(v))}
                  className="rounded-full border border-slate-200 px-2.5 py-1 text-[11.5px] font-semibold text-slate-600 hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                >
                  {rupiahBa(v)}
                </button>
              ))}
            </div>
          </div>

          {err && (
            <p role="alert" className="flex items-center gap-1.5 text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">
              <CircleAlert className="h-4 w-4 shrink-0" /> {err}
            </p>
          )}

          <TransactionButton
            type="submit"
            disabled={busy}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-bold text-white shadow-lg shadow-cyan-600/20 transition-all hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Memproses…
              </>
            ) : (
              <>
                <Send className="h-4 w-4" strokeWidth={2.4} />
                Withdraw
              </>
            )}
          </TransactionButton>
        </form>
      </div>
    </div>
  );
}
