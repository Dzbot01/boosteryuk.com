import { useCallback, useEffect, useState } from 'react';
import { Award, Check, CircleAlert, Loader2, X } from 'lucide-react';
import AdminShell, { adminCard } from './AdminShell';
import {
  brandAmbassadorApi,
  formatWaktuBa,
  rupiahBa,
  type BaAdminMember,
  type BaAdminWithdrawal,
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

/** Admin utama: data user role Brand Ambassador + tabel request withdraw di bawahnya. */
export default function AdminBrandAmbassadorPage() {
  const [members, setMembers] = useState<BaAdminMember[] | null>(null);
  const [withdrawals, setWithdrawals] = useState<BaAdminWithdrawal[] | null>(null);
  const [counts, setCounts] = useState<BaCounts>({ proses: 0, sukses: 0 });
  const [totals, setTotals] = useState<BaCounts>({ proses: 0, sukses: 0 });
  const [filter, setFilter] = useState<Filter>('all');
  const [busyId, setBusyId] = useState<number | null>(null);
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
    if (r.counts) setCounts(r.counts);
    if (r.totals) setTotals(r.totals);
    setToast({ ok: true, msg: r.message || 'Status withdraw diperbarui.' });
  };

  const totalSaldoTersedia = (members || []).reduce((acc, m) => acc + (m.available || 0), 0);

  return (
    <AdminShell
      wide
      title="Brand Ambassador"
      desc="Data user dengan role Brand Ambassador, tanggal bergabung, pendapatan komisi 1% (khusus transaksi sukses root domain), serta tabel request withdraw di bawahnya."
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

      {/* Modal Tabel 2 (Bawah): Request Withdraw Brand Ambassador */}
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
