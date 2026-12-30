import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Check,
  CircleAlert,
  ImageIcon,
  Loader2,
  MapPin,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import AdminShell, { adminCard } from './AdminShell';
import { invalidateBaBannerCache } from '../../components/BrandAmbassadorBanner';
import {
  BA_BANNER_SLOT_META,
  DEFAULT_BA_DASHBOARD_BANNER,
  DEFAULT_BA_UPGRADE_BANNER,
  brandAmbassadorApi,
  formatWaktuBa,
  resolveBaBannerUrl,
  rupiahBa,
  type BaAdminMember,
  type BaAdminWithdrawal,
  type BaBanner,
  type BaBannerSlot,
  type BaCounts,
  type BaWithdrawStatus,
} from '../../services/brandAmbassadorApi';

type Filter = 'all' | BaWithdrawStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'proses', label: 'Proses' },
  { id: 'sukses', label: 'Sukses' },
];

const STATUS_BADGE: Record<BaWithdrawStatus, { label: string; cls: string }> = {
  proses: {
    label: 'Proses',
    cls: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-900/25 dark:text-amber-300 dark:ring-amber-800/50',
  },
  sukses: {
    label: 'Sukses',
    cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-900/25 dark:text-emerald-300 dark:ring-emerald-800/50',
  },
};

const inputCls =
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-800 outline-none focus:border-emerald-500 dark:border-slate-600 dark:bg-slate-900 dark:text-white';

const MAX_BANNER_BYTES = 2 * 1024 * 1024;

function getSlotBanner(banners: BaBanner[], slot: BaBannerSlot): BaBanner {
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
}

function isDefaultBaBanner(banner: BaBanner) {
  return [DEFAULT_BA_DASHBOARD_BANNER.version, DEFAULT_BA_UPGRADE_BANNER.version].includes(banner.version);
}

function isBundledBaBannerImage(banner: BaBanner) {
  return (
    (banner.slot === 'dashboard_after_hero' && banner.image_url === DEFAULT_BA_DASHBOARD_BANNER.image_url) ||
    (banner.slot === 'upgrade_after_hero' && banner.image_url === DEFAULT_BA_UPGRADE_BANNER.image_url)
  );
}

/** Admin utama: data user role Brand Ambassador, tabel request withdraw, & peta posisi gambar BA. */
export default function AdminBrandAmbassadorPage() {
  const [members, setMembers] = useState<BaAdminMember[] | null>(null);
  const [withdrawals, setWithdrawals] = useState<BaAdminWithdrawal[] | null>(null);
  const [banners, setBanners] = useState<BaBanner[]>([]);
  const [counts, setCounts] = useState<BaCounts>({ proses: 0, sukses: 0 });
  const [totals, setTotals] = useState<BaCounts>({ proses: 0, sukses: 0 });
  const [filter, setFilter] = useState<Filter>('all');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingSlot, setEditingSlot] = useState<BaBannerSlot | null>(null);
  const [manualCommissionOpen, setManualCommissionOpen] = useState(false);
  const [manualCommissionBusy, setManualCommissionBusy] = useState(false);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);

  const load = useCallback(async (f: Filter = filter) => {
    setMembers(null);
    setWithdrawals(null);
    setErr('');
    const r = await brandAmbassadorApi.adminList(f);
    if (!r.ok) {
      setMembers([]);
      setWithdrawals([]);
      setErr(r.message || 'Gagal memuat data Brand Ambassador.');
      return;
    }
    setMembers(r.ambassadors || []);
    setWithdrawals(r.withdrawals || []);
    setBanners(r.banners || []);
    if (r.counts) setCounts(r.counts);
    if (r.totals) setTotals(r.totals);
  }, [filter]);

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.ok ? 3500 : 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const changeStatus = async (id: number, status: BaWithdrawStatus) => {
    setBusyId(id);
    setErr('');
    const r = await brandAmbassadorApi.adminSetWithdrawStatus(id, status, filter);
    setBusyId(null);
    if (!r.ok) {
      setToast({ ok: false, msg: r.message || 'Gagal memperbarui status withdraw.' });
      return;
    }
    if (r.ambassadors) setMembers(r.ambassadors);
    if (r.withdrawals) setWithdrawals(r.withdrawals);
    if (r.banners) setBanners(r.banners);
    if (r.counts) setCounts(r.counts);
    if (r.totals) setTotals(r.totals);
    setToast({ ok: true, msg: r.message || 'Status withdraw diperbarui.' });
  };

  const addManualCommission = async (data: {
    ambassador_user_id: number;
    service_name: string;
    commission: number;
    trx_created_at: string;
  }) => {
    setManualCommissionBusy(true);
    const r = await brandAmbassadorApi.adminAddCommission(data);
    setManualCommissionBusy(false);
    if (!r.ok) {
      setToast({ ok: false, msg: r.message || 'Gagal menambahkan komisi manual.' });
      return;
    }
    if (r.ambassadors) setMembers(r.ambassadors);
    setManualCommissionOpen(false);
    setToast({ ok: true, msg: r.message || 'Komisi manual berhasil ditambahkan.' });
  };

  const totalSaldoTersedia = (members || []).reduce((acc, m) => acc + (m.available || 0), 0);
  const slotAfterHero = getSlotBanner(banners, 'dashboard_after_hero');
  const slotBeforeReviews = getSlotBanner(banners, 'dashboard_before_reviews');
  const slotOverviewTop = getSlotBanner(banners, 'overview_top');
  const slotUpgradeAfterHero = getSlotBanner(banners, 'upgrade_after_hero');
  const installedBannerCount = [slotAfterHero, slotBeforeReviews, slotOverviewTop, slotUpgradeAfterHero].filter((b) => b.installed).length;

  return (
    <AdminShell
      wide
      title="Brand Ambassador"
      desc="Data user dengan role Brand Ambassador, tanggal bergabung, pendapatan komisi 30% (khusus transaksi sukses root domain), request withdraw, serta peta posisi gambar BA."
      loading={members === null || withdrawals === null}
      onRefresh={() => void load(filter)}
    >
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={`${adminCard} p-4`}>
          <p className="text-[11.5px] text-slate-400">Brand Ambassador</p>
          <p className="text-[20px] font-extrabold text-slate-900 dark:text-white">
            {members ? members.length.toLocaleString('id-ID') : '—'}
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11.5px] text-slate-400">Total Pendapatan Tersedia</p>
          <p className="text-[20px] font-extrabold text-emerald-600 dark:text-emerald-400">
            {members ? rupiahBa(totalSaldoTersedia) : '—'}
          </p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11.5px] text-slate-400">Withdraw Proses</p>
          <p className="text-[20px] font-extrabold text-amber-600 dark:text-amber-400">{counts.proses}</p>
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">{rupiahBa(totals.proses)}</p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="text-[11.5px] text-slate-400">Withdraw Sukses</p>
          <p className="text-[20px] font-extrabold text-slate-900 dark:text-white">{counts.sukses}</p>
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">{rupiahBa(totals.sukses)}</p>
        </div>
      </div>

      {err && (
        <p
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-[13px] font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <CircleAlert className="h-4 w-4 shrink-0" /> {err}
        </p>
      )}

      {/* Modal Tabel 1 (Atas): Data User Role Brand Ambassador */}
      <div className={`${adminCard} mt-5 overflow-hidden`} data-admin-ba-members="true">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-700/60">
          <div>
            <h2 className="flex items-center gap-2 font-display text-[17px] font-extrabold text-slate-900 dark:text-white">
              <Award className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              Data User Brand Ambassador
            </h2>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
              Untuk menambah atau mencabut role Brand Ambassador, ubah melalui menu Data User.
            </p>
          </div>
          <button
            type="button"
            disabled={!members?.length}
            onClick={() => setManualCommissionOpen(true)}
            data-admin-ba-add-commission="true"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-[12.5px] font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Tambah Komisi Manual
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-[12.5px]">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-[10.5px] uppercase tracking-wider text-slate-400 dark:border-slate-700 dark:bg-slate-800/40">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Tanggal Bergabung</th>
                <th className="px-4 py-3 text-right">Pendapatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {members === null && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              )}
              {members?.length === 0 && !err && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                    Belum ada user dengan role Brand Ambassador.
                  </td>
                </tr>
              )}
              {members?.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-700/20">
                  <td className="px-4 py-3 font-mono text-slate-400">#{m.id}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{m.name || '—'}</p>
                    <p className="text-[11px] text-slate-400">
                      {m.username ? `@${m.username} · ` : ''}
                      {m.email}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">
                    {formatWaktuBa(m.joined_at)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <p className="font-extrabold text-emerald-600 dark:text-emerald-400">{rupiahBa(m.available)}</p>
                    <p className="text-[11px] text-slate-400">
                      Total komisi {rupiahBa(m.total_earned)} · {m.total_transactions} trx
                      {(m.withdrawn_proses > 0 || m.withdrawn_sukses > 0) && (
                        <> · WD {rupiahBa(m.withdrawn_proses + m.withdrawn_sukses)}</>
                      )}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tabel 2 (Tengah): Request Withdraw Brand Ambassador */}
      <div className={`${adminCard} mt-6 overflow-hidden`} data-admin-ba-withdrawals="true">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-700/60">
          <div>
            <h2 className="font-display text-[17px] font-extrabold text-slate-900 dark:text-white">
              Request Withdraw
            </h2>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
              Daftar permintaan withdraw dari Brand Ambassador. Ubah status menjadi <b>Sukses</b> atau <b>Proses</b>.
            </p>
          </div>
          <div className="flex gap-1.5" role="tablist">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold ${
                  filter === f.id
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {f.label}
                {f.id !== 'all' && counts[f.id] > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[10.5px] ${
                      filter === f.id ? 'bg-white/25' : 'bg-slate-100 dark:bg-slate-700'
                    }`}
                  >
                    {counts[f.id]}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[12.5px]">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-[10.5px] uppercase tracking-wider text-slate-400 dark:border-slate-700 dark:bg-slate-800/40">
              <tr>
                <th className="px-4 py-3">ID / Tanggal</th>
                <th className="px-4 py-3">Brand Ambassador</th>
                <th className="px-4 py-3">Alamat Pembayaran</th>
                <th className="px-4 py-3 text-right">Nominal</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-center">Ubah Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {withdrawals === null && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              )}
              {withdrawals?.length === 0 && !err && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Belum ada request withdraw di filter ini.
                  </td>
                </tr>
              )}
              {withdrawals?.map((w) => {
                const badge = STATUS_BADGE[w.status] || STATUS_BADGE.proses;
                const isBusy = busyId === w.id;
                return (
                  <tr key={w.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-700/20">
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-mono text-[11.5px] text-slate-400">#{w.id}</p>
                      <p className="text-slate-600 dark:text-slate-300">{formatWaktuBa(w.created_at)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{w.user_name || '—'}</p>
                      <p className="text-[11px] text-slate-400">{w.user_email || '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">
                        {w.method_label} · {w.account_number}
                      </p>
                      {w.account_name && <p className="text-[11px] text-slate-400">a.n. {w.account_name}</p>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-extrabold text-slate-900 dark:text-white">
                      {rupiahBa(w.amount)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="inline-flex items-center gap-2">
                        <select
                          aria-label={`Ubah status withdraw #${w.id}`}
                          disabled={isBusy}
                          value={w.status}
                          onChange={(e) => void changeStatus(w.id, e.target.value as BaWithdrawStatus)}
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] font-semibold text-slate-800 outline-none focus:border-emerald-500 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        >
                          <option value="proses">Proses</option>
                          <option value="sukses">Sukses</option>
                        </select>
                        {isBusy && <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal 3 (Peta Posisi Gambar BA): Dashboard, Overview, dan Upgrade */}
      <div className={`${adminCard} mt-6 overflow-hidden`} data-admin-ba-map="true">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-700/60">
          <div>
            <h2 className="flex items-center gap-2 font-display text-[17px] font-extrabold text-slate-900 dark:text-white">
              <MapPin className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              Peta Posisi Gambar BA
            </h2>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
              Klik salah satu slot pada peta halaman Dashboard, Overview, atau Upgrade untuk memasang, mengganti, atau menghapus foto promote Brand Ambassador.
            </p>
          </div>
          <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200 dark:bg-violet-900/30 dark:text-violet-300 dark:ring-violet-700/50">
            {installedBannerCount} / 4 Slot Terpasang
          </span>
        </div>

        <div className="grid gap-5 p-5 lg:grid-cols-2 xl:grid-cols-3">
          {/* Peta Halaman Dashboard */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/40">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[13.5px] font-extrabold text-slate-900 dark:text-white">
                Halaman Dashboard (/)
              </h3>
              <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10.5px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Desktop &amp; Mobile
              </span>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-3 py-2.5 text-center text-[11.5px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400">
                Hero Section
              </div>

              <MapSlotButton
                banner={slotAfterHero}
                positionTag="Slot 1 · Sebelum Modal Top Service"
                onClick={() => setEditingSlot('dashboard_after_hero')}
              />

              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-3 py-2.5 text-center text-[11.5px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400">
                Top Service &amp; Video Dashboard
              </div>

              <MapSlotButton
                banner={slotBeforeReviews}
                positionTag="Slot 2 · Sebelum Modal Kata Mereka"
                onClick={() => setEditingSlot('dashboard_before_reviews')}
              />

              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-3 py-2.5 text-center text-[11.5px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400">
                Modal “Apa kata mereka.” (Ulasan)
              </div>
            </div>
          </div>

          {/* Peta Halaman Overview */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/40">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-[13.5px] font-extrabold text-slate-900 dark:text-white">
                Halaman Overview (/overview)
              </h3>
              <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10.5px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Mobile Ikuti Desktop
              </span>
            </div>

            <div className="space-y-2.5">
              <MapSlotButton
                banner={slotOverviewTop}
                positionTag="Slot 3 · Bagian Atas Sebelum Grid Data Statistik"
                onClick={() => setEditingSlot('overview_top')}
              />

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-slate-300 bg-white/80 p-2.5 dark:border-slate-700 dark:bg-slate-800/70">
                {['Sisa Saldo', 'Pesanan Bulan Ini', 'VPS Aktif', 'AI Agent Aktif'].map((lbl) => (
                  <div
                    key={lbl}
                    className="rounded-lg bg-slate-100 px-2 py-2 text-center text-[10.5px] font-semibold text-slate-500 dark:bg-slate-900/60 dark:text-slate-400"
                  >
                    {lbl}
                  </div>
                ))}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-3 py-3 text-center text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400">
                  Layanan Rekomendasi
                </div>
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-3 py-3 text-center text-[11px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400">
                  Berita / Informasi
                </div>
              </div>
              <p className="pt-1 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                Catatan tampilan mobile: banner di bagian atas Overview otomatis menyesuaikan lebar &amp; proporsi tampilan desktop agar tidak terpotong.
              </p>
            </div>
          </div>

          {/* Peta Halaman Upgrade */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/40">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-[13.5px] font-extrabold text-slate-900 dark:text-white">
                Halaman Upgrade (/plus)
              </h3>
              <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10.5px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Setelah Teks Hero
              </span>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 px-3 py-2.5 text-center text-[11.5px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400">
                Hero: Jadi reseller, dapatkan harga terbaik
              </div>

              <MapSlotButton
                banner={slotUpgradeAfterHero}
                positionTag="Slot 4 · Setelah Teks Hero"
                onClick={() => setEditingSlot('upgrade_after_hero')}
              />

              <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-slate-300 bg-white/80 p-2.5 dark:border-slate-700 dark:bg-slate-800/70">
                {['Paket Plus', 'Paket EXTRA'].map((label) => (
                  <div
                    key={label}
                    className="rounded-lg bg-slate-100 px-2 py-3 text-center text-[10.5px] font-semibold text-slate-500 dark:bg-slate-900/60 dark:text-slate-400"
                  >
                    {label}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {manualCommissionOpen && members && (
        <ManualCommissionModal
          members={members}
          busy={manualCommissionBusy}
          onClose={() => setManualCommissionOpen(false)}
          onSubmit={addManualCommission}
        />
      )}

      {editingSlot && (
        <BannerEditorModal
          slot={editingSlot}
          banner={getSlotBanner(banners, editingSlot)}
          members={members || []}
          onClose={() => setEditingSlot(null)}
          onSaved={(updatedList, msg) => {
            invalidateBaBannerCache();
            setBanners(updatedList);
            setEditingSlot(null);
            setToast({ ok: true, msg });
          }}
        />
      )}

      {toast && (
        <div
          role="alert"
          className="fixed inset-x-4 top-5 z-[90] mx-auto flex max-w-sm items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[13px] shadow-lg dark:border-slate-700 dark:bg-slate-800"
        >
          {toast.ok ? <Check className="h-4 w-4 shrink-0 text-emerald-600" /> : <CircleAlert className="h-4 w-4 shrink-0 text-rose-600" />}
          <span className="flex-1 text-slate-700 dark:text-slate-200">{toast.msg}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Tutup" className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </AdminShell>
  );
}

function MapSlotButton({
  banner,
  positionTag,
  onClick,
}: {
  banner: BaBanner;
  positionTag: string;
  onClick: () => void;
}) {
  const imgSrc = resolveBaBannerUrl(banner.image_url);
  const isDefault = isDefaultBaBanner(banner);
  const isBundledImage = isBundledBaBannerImage(banner);
  return (
    <button
      type="button"
      onClick={onClick}
      data-admin-ba-slot={banner.slot}
      className={`group flex w-full items-center gap-3 rounded-xl border-2 p-2.5 text-left transition-all hover:-translate-y-0.5 ${
        banner.installed && banner.active
          ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-600 dark:bg-emerald-950/30'
          : banner.installed
            ? 'border-amber-300 bg-amber-50/70 dark:border-amber-600 dark:bg-amber-950/30'
            : 'border-violet-300 border-dashed bg-violet-50/60 hover:border-violet-500 dark:border-violet-700 dark:bg-violet-950/25'
      }`}
    >
      {banner.installed && imgSrc ? (
        <img
          src={imgSrc}
          alt={banner.alt_text || banner.label}
          className={`h-14 w-24 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 ${
            isDefault || isBundledImage
              ? 'bg-slate-100/80 object-contain p-0.5 dark:bg-slate-800/80'
              : 'bg-white object-cover dark:bg-slate-800'
          }`}
        />
      ) : (
        <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg border border-violet-200 bg-white/80 text-violet-400 dark:border-violet-800 dark:bg-slate-900">
          <ImageIcon className="h-5 w-5" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300">
          {positionTag}
        </p>
        <p className="mt-0.5 truncate text-[12.5px] font-bold text-slate-800 dark:text-slate-100">
          {banner.installed
            ? banner.ambassador_name
              ? `Milik: ${banner.ambassador_name}`
              : 'Gambar promo terpasang'
            : 'Klik untuk pasang gambar BA'}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {isDefault
            ? 'Status: Aktif bawaan (klik untuk ganti)'
            : banner.installed && banner.active
              ? 'Status: Aktif tampil di situs'
              : banner.installed
                ? 'Status: Nonaktif (disembunyikan)'
                : 'Status: Belum dipasang'}
        </p>
      </div>
    </button>
  );
}

function BannerEditorModal({
  slot,
  banner,
  members,
  onClose,
  onSaved,
}: {
  slot: BaBannerSlot;
  banner: BaBanner;
  members: BaAdminMember[];
  onClose: () => void;
  onSaved: (banners: BaBanner[], msg: string) => void;
}) {
  const isDefault = isDefaultBaBanner(banner);
  const [ambId, setAmbId] = useState<string>(banner.ambassador_user_id ? String(banner.ambassador_user_id) : '');
  const [imageData, setImageData] = useState<string>('');
  const [imageUrlInput, setImageUrlInput] = useState<string>(
    banner.installed && !banner.is_data_url && !isDefault && !isBundledBaBannerImage(banner) ? banner.image_url : '',
  );
  const [linkUrl, setLinkUrl] = useState<string>(banner.link_url || '');
  const [altText, setAltText] = useState<string>(banner.alt_text || '');
  const [active, setActive] = useState<boolean>(banner.installed ? banner.active : true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setErr('Format gambar harus JPEG, PNG, atau WebP.');
      return;
    }
    if (file.size > MAX_BANNER_BYTES) {
      setErr('Ukuran gambar maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setErr('');
      setImageData(String(reader.result || ''));
      setImageUrlInput('');
    };
    reader.readAsDataURL(file);
  };

  const previewUrl =
    imageData ||
    imageUrlInput.trim() ||
    (banner.installed ? resolveBaBannerUrl(banner.image_url) : '');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (slot === 'overview_top' && !ambId) {
      setErr('Pilih pemilik Brand Ambassador agar gambar Overview tercatat dan tampil di halaman Brand Ambassador.');
      return;
    }
    setBusy(true);
    setErr('');
    const payloadImage = imageData || imageUrlInput.trim() || (isBundledBaBannerImage(banner) ? banner.image_url : '');
    const r = await brandAmbassadorApi.adminSaveBanner({
      slot,
      ambassador_user_id: ambId ? Number(ambId) : null,
      ...(payloadImage ? { image_data: payloadImage } : {}),
      link_url: linkUrl.trim(),
      alt_text: altText.trim(),
      active,
    });
    setBusy(false);
    if (!r.ok) {
      setErr(r.message || 'Gagal menyimpan posisi gambar BA.');
      return;
    }
    onSaved(r.banners || [], r.message || 'Posisi gambar BA berhasil disimpan.');
  };

  const remove = async () => {
    if (!banner.installed || busy) return;
    setBusy(true);
    setErr('');
    const r = await brandAmbassadorApi.adminDeleteBanner(slot);
    setBusy(false);
    if (!r.ok) {
      setErr(r.message || 'Gagal menghapus gambar BA.');
      return;
    }
    onSaved(r.banners || [], r.message || 'Gambar BA dihapus dari slot ini.');
  };

  const lbl = 'mb-1 block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400';

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-900/55 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Atur gambar ${banner.label}`}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-violet-600 dark:text-violet-400">
              Peta Posisi Gambar BA
            </p>
            <h2 className="text-[18px] font-extrabold text-slate-900 dark:text-white">
              {banner.label}
            </h2>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">{banner.description}</p>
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

        <form onSubmit={(e) => void save(e)} className="mt-4 space-y-3.5">
          {previewUrl ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
              <img
                src={previewUrl}
                alt="Preview gambar BA"
                className={`block max-h-48 w-full ${slot === 'upgrade_after_hero' ? 'bg-slate-100 object-contain dark:bg-slate-800' : 'object-cover'}`}
              />
            </div>
          ) : (
            <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[12px] text-slate-400 dark:border-slate-700 dark:bg-slate-800/50">
              Belum ada preview gambar
            </div>
          )}

          <label className="block">
            <span className={lbl}>Pemilik Brand Ambassador</span>
            <select
              className={inputCls}
              value={ambId}
              onChange={(e) => setAmbId(e.target.value)}
            >
              <option value="">— Tanpa tautan ke user BA tertentu —</option>
              {members.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  #{m.id} · {m.name || m.username || m.email}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-slate-400">
              {slot === 'overview_top'
                ? 'Wajib dipilih untuk slot Overview: gambar akan tercatat pada peta letak gambar dan tampil di halaman Brand Ambassador milik user ini.'
                : 'Jika dipilih, foto promote ini tampil di halaman Brand Ambassador milik user tsb dan ikut terhapus permanen bila ia Resign BA.'}
            </span>
          </label>

          <div>
            <span className={lbl}>Unggah Foto Promote (JPEG / PNG / WebP, maks 2 MB)</span>
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3.5 text-[12.5px] font-bold text-violet-700 transition hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
              <Upload className="h-4 w-4" />
              Pilih File Gambar
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPickFile} />
            </label>
          </div>

          <label className="block">
            <span className={lbl}>Atau Gunakan URL Gambar (https://...)</span>
            <input
              className={inputCls}
              value={imageUrlInput}
              onChange={(e) => {
                setImageUrlInput(e.target.value);
                if (e.target.value.trim()) setImageData('');
              }}
              placeholder="https://contoh.com/promo-ba.jpg"
            />
          </label>

          <label className="block">
            <span className={lbl}>Tautan Klik Banner (opsional)</span>
            <input
              className={inputCls}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://boosteryuk.com/..."
            />
          </label>

          <label className="block">
            <span className={lbl}>Teks Alt / Keterangan (opsional)</span>
            <input
              className={inputCls}
              value={altText}
              maxLength={160}
              onChange={(e) => setAltText(e.target.value)}
              placeholder="Promo Brand Ambassador"
            />
          </label>

          <label className="flex items-center gap-2 text-[13px] font-semibold text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Aktif (tampilkan gambar di halaman publik)
          </label>

          {err && (
            <p role="alert" className="flex items-center gap-1.5 text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">
              <CircleAlert className="h-4 w-4 shrink-0" /> {err}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {banner.installed && !isDefault && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-[13px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="h-4 w-4" />
                Hapus
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-[13px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {busy ? 'Menyimpan…' : 'Simpan Posisi Gambar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function localDateTimeInputValue() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

function ManualCommissionModal({
  members,
  busy,
  onClose,
  onSubmit,
}: {
  members: BaAdminMember[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (data: { ambassador_user_id: number; service_name: string; commission: number; trx_created_at: string }) => Promise<void>;
}) {
  const [ambassadorId, setAmbassadorId] = useState(members[0] ? String(members[0].id) : '');
  const [serviceName, setServiceName] = useState('');
  const [commissionInput, setCommissionInput] = useState('');
  const [transactionDate, setTransactionDate] = useState(localDateTimeInputValue);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = Number(commissionInput);
    if (!ambassadorId) return setError('Pilih Brand Ambassador terlebih dahulu.');
    if (!serviceName.trim()) return setError('Nama layanan wajib diisi.');
    if (!Number.isFinite(amount) || amount <= 0) return setError('Komisi harus lebih besar dari Rp0.');
    if (!transactionDate) return setError('Tanggal pemesanan wajib diisi.');
    setError('');
    void onSubmit({
      ambassador_user_id: Number(ambassadorId),
      service_name: serviceName.trim(),
      commission: amount,
      trx_created_at: transactionDate,
    });
  };

  const previewDate = transactionDate ? formatWaktuBa(transactionDate.replace('T', ' ')) : '—';
  const previewCommission = Number(commissionInput);
  const selectedMember = members.find((member) => String(member.id) === ambassadorId);

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={() => !busy && onClose()}
      data-admin-ba-manual-commission-modal="true"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-ba-manual-commission-title"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-t-[26px] bg-white p-5 shadow-2xl dark:bg-slate-900 sm:max-h-[90vh] sm:rounded-[26px] sm:p-6"
      >
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-400">
              Brand Ambassador · Admin
            </p>
            <h2 id="admin-ba-manual-commission-title" className="mt-1 text-[18px] font-extrabold text-slate-900 dark:text-white">
              Tambah Komisi Manual
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
              Catatan ini langsung masuk ke saldo komisi dan tabel Brand Ambassador terpilih.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Tutup" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </header>

        <form onSubmit={submit} className="mt-5 space-y-3.5">
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">Brand Ambassador</span>
            <select className={inputCls} value={ambassadorId} onChange={(event) => setAmbassadorId(event.target.value)} required>
              <option value="">— Pilih Brand Ambassador —</option>
              {members.map((member) => (
                <option key={member.id} value={String(member.id)}>
                  #{member.id} · {member.name || member.username || member.email}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">Tanggal Pemesanan</span>
            <input
              className={inputCls}
              type="datetime-local"
              value={transactionDate}
              onChange={(event) => setTransactionDate(event.target.value)}
              required
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">Nama Layanan</span>
            <input
              className={inputCls}
              type="text"
              value={serviceName}
              maxLength={255}
              onChange={(event) => setServiceName(event.target.value)}
              placeholder="Contoh: Instagram Followers Indonesia"
              required
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">Komisi (Rp)</span>
            <input
              className={inputCls}
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              max="999999999999.99"
              value={commissionInput}
              onChange={(event) => setCommissionInput(event.target.value)}
              placeholder="Contoh: 5000"
              required
            />
          </label>

          {selectedMember && (
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Preview · data yang tampil ke ambassador</p>
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[11.5px]">
                <span className="text-slate-500 dark:text-slate-400">Tanggal Pemesanan</span><span className="text-right font-semibold text-slate-700 dark:text-slate-200">{previewDate}</span>
                <span className="text-slate-500 dark:text-slate-400">Nama Layanan</span><span className="max-w-[200px] truncate text-right font-semibold text-slate-700 dark:text-slate-200">{serviceName || '—'}</span>
                <span className="text-slate-500 dark:text-slate-400">Komisi</span><span className="text-right font-extrabold text-emerald-700 dark:text-emerald-300">{previewCommission > 0 ? rupiahBa(previewCommission) : '—'}</span>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="flex items-center gap-1.5 text-[12px] font-semibold text-rose-600 dark:text-rose-400">
              <CircleAlert className="h-4 w-4 shrink-0" /> {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} disabled={busy} className="h-10 rounded-xl border border-slate-200 px-4 text-[12.5px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
              Batal
            </button>
            <button type="submit" disabled={busy || !members.length} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-[12.5px] font-bold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {busy ? 'Menyimpan…' : 'Tambah Komisi'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
