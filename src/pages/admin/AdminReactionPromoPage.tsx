import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import AdminShell, { adminCard } from './AdminShell';
import { adminDataApi, type WaReactionPromoOrder } from '../../services/adminDataApi';

/** Pesanan Whatsapp Channel Post Reaction Promo yang otomatis masuk ke admin panel. */
export default function AdminReactionPromoPage() {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<WaReactionPromoOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [perPage, setPerPage] = useState(25);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const result = await adminDataApi.waReactionPromoOrders(page);
    if (result.ok) {
      setRows(result.orders || []);
      setTotal(result.total || 0);
      setPerPage(result.per_page || 25);
    } else {
      setRows([]);
      setError(result.message || 'Gagal memuat pesanan.');
    }
    setLoading(false);
  }, [page]);

  useEffect(() => { void load(); }, [load]);
  const pages = Math.max(1, Math.ceil(total / perPage));

  return (
    <AdminShell
      wide
      title="Reaction Promo Order"
      desc="Modal tabel pesanan Whatsapp Channel Post Reaction Promo yang masuk otomatis saat order sukses."
      loading={loading}
      onRefresh={() => void load()}
    >
      {error && <p role="alert" className="mt-5 text-sm text-rose-600">{error}</p>}
      <div className={`${adminCard} mt-5 overflow-x-auto`} data-reaction-promo-table="true">
        <table className="w-full text-left text-[12.5px]">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400">
            <tr>
              <th className="whitespace-nowrap px-4 py-3">Tanggal Order</th>
              <th className="px-4 py-3">Nama Layanan</th>
              <th className="px-4 py-3">Target</th>
              <th className="whitespace-nowrap px-4 py-3">Emoji Utama</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-slate-100 align-top last:border-0 dark:border-slate-700">
                <td className="whitespace-nowrap px-4 py-3">
                  {row.created_at ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.created_at)) : '—'}
                </td>
                <td className="min-w-[220px] break-words px-4 py-3 font-semibold">{row.service_name || '—'}</td>
                <td className="min-w-[220px] break-words px-4 py-3 font-mono text-[11.5px]">{row.target || '—'}</td>
                <td className="whitespace-nowrap px-4 py-3 text-center text-[20px]" data-emoji-utama="true">{row.emoji || '—'}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  {loading ? 'Memuat pesanan…' : error ? 'Pesanan belum dapat dimuat.' : 'Belum ada pesanan Reaction Promo tercatat.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center justify-between text-[12.5px] text-slate-500">
        <span>Halaman {page} dari {pages} · {total} pesanan</span>
        <div className="flex gap-2">
          <button type="button" aria-label="Halaman sebelumnya" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" aria-label="Halaman berikutnya" disabled={page >= pages || loading} onClick={() => setPage(page + 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
    </AdminShell>
  );
}
