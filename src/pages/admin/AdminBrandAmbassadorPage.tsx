import { useCallback, useEffect, useState } from 'react';
import AdminShell, { adminCard } from './AdminShell';
import { baDate, baRupiah, brandAmbassadorApi, type AmbassadorAdminDashboard } from '../../services/brandAmbassadorApi';

/** Belum didaftarkan ke route admin sampai API dan ledger siap produksi. */
export default function AdminBrandAmbassadorPage() {
  const [memberPage, setMemberPage] = useState(1);
  const [withdrawPage, setWithdrawPage] = useState(1);
  const [data, setData] = useState<AmbassadorAdminDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    const result = await brandAmbassadorApi.adminDashboard(memberPage, withdrawPage);
    if (result.ok) setData(result); else { setData(null); setError(result.message); }
    setLoading(false);
  }, [memberPage, withdrawPage]);
  useEffect(() => { void load(); }, [load]);
  async function complete(id: number, account: string, amount: string) {
    if (busyId !== null || !window.confirm(`Tandai withdraw ${baRupiah(amount)} ke DANA ${account} sebagai sukses? Pastikan transfer manual sudah dilakukan. Status sukses tidak dapat dikembalikan ke proses.`)) return;
    setBusyId(id); setError(''); setNotice('');
    const result = await brandAmbassadorApi.adminComplete(id);
    setBusyId(null);
    if (!result.ok) { setError(result.message); return; }
    setNotice(result.message || 'Status withdraw diperbarui.');
    await load();
  }
  return <AdminShell wide title="Brand Ambassador" desc="Data ambassador, pendapatan, dan permintaan withdraw DANA." loading={loading} onRefresh={() => void load()}>
    {error && <p role="alert" className="mt-4 text-sm text-rose-600">{error}</p>}
    {notice && <p role="status" className="mt-4 text-sm text-emerald-700">{notice}</p>}
    <section aria-labelledby="ba-admin-members" className={`${adminCard} mt-5`}>
      <h2 id="ba-admin-members" className="px-4 pt-4 font-bold">Data Brand Ambassador</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm">
        <thead className="text-slate-500"><tr>{['User', 'Tanggal bergabung', 'Pendapatan'].map(h => <th key={h} className="whitespace-nowrap px-4 py-3">{h}</th>)}</tr></thead>
        <tbody>{data?.members.map(m => <tr key={m.id} className="border-t border-slate-100 dark:border-slate-700"><td className="px-4 py-3"><span className="block font-semibold">{m.name || `#${m.id}`}</span><span className="text-xs text-slate-500">{m.email}</span></td><td className="whitespace-nowrap px-4 py-3">{baDate(m.joined_at)}</td><td className="whitespace-nowrap px-4 py-3">{baRupiah(m.income)}</td></tr>)}
          {!data?.members.length && <tr><td colSpan={3} className="px-4 py-8 text-center text-slate-500">{loading ? 'Memuat data…' : error ? 'Data belum dapat dimuat.' : 'Belum ada ambassador aktif.'}</td></tr>}
        </tbody></table></div>
      <div className="flex items-center justify-between gap-2 p-4 text-sm"><button type="button" disabled={memberPage <= 1 || loading} onClick={() => setMemberPage(p => p - 1)} className="disabled:opacity-40">Sebelumnya</button><span>Halaman {memberPage}</span><button type="button" disabled={!data?.members_has_more || loading} onClick={() => setMemberPage(p => p + 1)} className="disabled:opacity-40">Berikutnya</button></div>
    </section>
    <section aria-labelledby="ba-admin-withdraw" className={`${adminCard} mt-5`}>
      <h2 id="ba-admin-withdraw" className="px-4 pt-4 font-bold">Request Withdraw</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm">
        <thead className="text-slate-500"><tr>{['Tanggal', 'User', 'DANA', 'Nominal', 'Status', 'Aksi'].map(h => <th key={h} className="whitespace-nowrap px-4 py-3">{h}</th>)}</tr></thead>
        <tbody>{data?.withdrawals.map(w => <tr key={w.id} className="border-t border-slate-100 dark:border-slate-700"><td className="whitespace-nowrap px-4 py-3">{baDate(w.created_at)}</td><td className="px-4 py-3"><span className="block font-semibold">{w.name || `#${w.user_id}`}</span><span className="text-xs text-slate-500">{w.email}</span></td><td className="whitespace-nowrap px-4 py-3">{w.account_number}</td><td className="whitespace-nowrap px-4 py-3">{baRupiah(w.amount)}</td><td className="px-4 py-3">{w.status === 'sukses' ? 'Sukses' : 'Proses'}</td><td className="px-4 py-3">{w.status === 'proses' && w.can_complete ? <button type="button" disabled={busyId !== null} onClick={() => void complete(w.id, w.account_number, w.amount)} className="font-semibold text-cyan-700 disabled:opacity-40">Tandai sukses</button> : w.status === 'proses' ? 'Ditahan' : '—'}</td></tr>)}
          {!data?.withdrawals.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{loading ? 'Memuat withdraw…' : error ? 'Withdraw belum dapat dimuat.' : 'Belum ada request withdraw.'}</td></tr>}
        </tbody></table></div>
      <div className="flex items-center justify-between gap-2 p-4 text-sm"><button type="button" disabled={withdrawPage <= 1 || loading} onClick={() => setWithdrawPage(p => p - 1)} className="disabled:opacity-40">Sebelumnya</button><span>Halaman {withdrawPage}</span><button type="button" disabled={!data?.withdrawals_has_more || loading} onClick={() => setWithdrawPage(p => p + 1)} className="disabled:opacity-40">Berikutnya</button></div>
    </section>
  </AdminShell>;
}
