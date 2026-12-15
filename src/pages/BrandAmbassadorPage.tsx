import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { baDate, baRupiah, brandAmbassadorApi, type AmbassadorDashboard } from '../services/brandAmbassadorApi';

type Pending = { key: string; account: string; amount: string };
const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900';
const input = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900';
const storageKey = (id: number) => `ba-withdraw-pending-${id}`;

// Hanya perlu menyimpan kunci dan data permintaan, tidak pernah token sesi.
function readPending(id: number): Pending | null {
  const raw = localStorage.getItem(storageKey(id));
  if (!raw) return null;
  const p: unknown = JSON.parse(raw);
  if (!p || typeof p !== 'object') throw new Error('Permintaan sebelumnya tidak dapat dibaca.');
  const v = p as Record<string, unknown>;
  if (typeof v.key !== 'string' || !/^[a-f0-9]{32}$/.test(v.key) || typeof v.account !== 'string' || typeof v.amount !== 'string' || !/^[1-9]\d{0,12}$/.test(v.amount)) throw new Error('Permintaan sebelumnya tidak dapat dibaca.');
  return { key: v.key, account: v.account, amount: v.amount };
}
function newKey(): string {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Browser ini tidak mendukung permintaan aman.');
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/** Halaman belum didaftarkan ke route sampai integrasi backend selesai. */
export default function BrandAmbassadorPage() {
  const { user, refresh } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AmbassadorDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [storageError, setStorageError] = useState('');
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const result = await brandAmbassadorApi.dashboard(page);
    if (result.ok) setData(result);
    else { setData(null); setError(result.message); }
    setLoading(false);
  }, [page]);
  useEffect(() => { if (user?.role === 'brand_ambassador') void load(); }, [load, user?.role]);
  useEffect(() => {
    if (!user?.id) return;
    try {
      const p = readPending(user.id);
      setPending(p); setStorageError('');
      if (p) { setAccount(p.account); setAmount(p.amount); }
    } catch { setStorageError('Permintaan sebelumnya tidak dapat dibaca. Hubungi Contact Support sebelum mengajukan lagi.'); }
  }, [user?.id]);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !inFlight.current) setOpen(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user || !data || inFlight.current || storageError) return;
    setError(''); setNotice('');
    if (!/^[1-9]\d{0,12}$/.test(amount) || BigInt(amount) < 5000n) { setError('Minimal withdraw Rp5.000 dalam rupiah utuh.'); return; }
    if (!pending && (!/^\d+$/.test(data.available) || BigInt(amount) > BigInt(data.available))) { setError('Nominal melebihi saldo yang bisa dicairkan.'); return; }
    const cleanAccount = account.replace(/[ .-]/g, '').replace(/^(?:\+62|62)/, '0');
    if (!/^[+0-9 .-]{1,32}$/.test(account) || !/^08\d{8,12}$/.test(cleanAccount)) { setError('Masukkan nomor DANA yang valid.'); return; }
    let request = pending;
    try {
      if (!request) {
        request = { key: newKey(), account, amount };
        // Menyimpan sebelum request mencegah retry membuat transaksi berbeda.
        localStorage.setItem(storageKey(user.id), JSON.stringify(request));
        setPending(request);
      }
    } catch {
      setStorageError('Browser tidak dapat menyimpan permintaan dengan aman. Coba browser lain atau hubungi Contact Support.');
      return;
    }
    inFlight.current = true; setSending(true);
    const result = await brandAmbassadorApi.withdraw(request.account, request.amount, request.key);
    inFlight.current = false; setSending(false);
    // Termasuk 401/403: hasil sebelumnya mungkin sudah tersimpan sebelum sesi habis.
    // Hanya jawaban sukses yang boleh menghapus kunci retry.
    if (!result.ok) { setError(result.message + ' Coba lagi dengan data yang sama untuk memeriksa hasilnya. Jika masih gagal, hubungi Contact Support.'); return; }
    try { localStorage.removeItem(storageKey(user.id)); setPending(null); }
    catch { setStorageError('Permintaan tersimpan, tetapi status lokal belum dapat dibersihkan. Hubungi Contact Support.'); }
    setNotice('Permintaan withdraw dikirim dan sedang diproses.');
    setOpen(false); setAccount(''); setAmount('');
    await load();
  }

  if (!user || user.role !== 'brand_ambassador') return <div className="mx-auto max-w-3xl px-4 py-10"><p>Halaman ini hanya untuk Brand Ambassador aktif.</p><button type="button" onClick={() => void refresh()} className="mt-3 text-sm font-semibold text-cyan-700 underline">Muat ulang akun</button></div>;
  return <div className="mx-auto w-full max-w-4xl space-y-5 px-4 pb-32 pt-10 sm:px-6">
    <header><h1 className="text-2xl font-bold">Brand Ambassador</h1><p className="mt-1 text-sm text-slate-500">Pendapatan komisi dan transaksi layanan di domain utama.</p></header>
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    {error && !open && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    {storageError && <p role="alert" className="text-sm text-rose-600">{storageError}</p>}
    <button type="button" disabled={!data} onClick={() => { setError(''); setOpen(true); }} className={`${card} block w-full p-5 text-left disabled:opacity-60`}>
      <span className="block text-sm text-slate-500">Pendapatan total</span>
      <span className="mt-1 block text-2xl font-bold">{data ? baRupiah(data.income) : '—'}</span>
      <span className="mt-2 block text-sm text-cyan-700">Bisa dicairkan: {data ? baRupiah(data.available) : '—'} · Klik untuk withdraw</span>
    </button>
    <section aria-labelledby="ba-transaksi-title" className={card}>
      <h2 id="ba-transaksi-title" className="px-4 pt-4 font-bold">Transaksi user</h2>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm">
        <thead className="text-slate-500"><tr>{['Tanggal transaksi', 'Nama layanan', 'Harga', 'Komisi'].map(h => <th key={h} className="whitespace-nowrap px-4 py-3">{h}</th>)}</tr></thead>
        <tbody>{data?.transactions.map((row, i) => <tr key={`${page}-${i}`} className="border-t border-slate-100 dark:border-slate-800"><td className="whitespace-nowrap px-4 py-3">{baDate(row.date)}</td><td className="px-4 py-3">{row.service_name}</td><td className="whitespace-nowrap px-4 py-3">{baRupiah(row.price)}</td><td className="whitespace-nowrap px-4 py-3">{baRupiah(row.commission)}</td></tr>)}
          {!data?.transactions.length && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">{loading ? 'Memuat transaksi…' : error ? 'Transaksi belum dapat dimuat.' : 'Belum ada komisi tercatat.'}</td></tr>}
        </tbody></table></div>
      <div className="flex items-center justify-between gap-2 p-4 text-sm"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)} className="disabled:opacity-40">Sebelumnya</button><span>Halaman {page}</span><button type="button" disabled={!data?.has_more || loading} onClick={() => setPage(p => p + 1)} className="disabled:opacity-40">Berikutnya</button></div>
    </section>
    {open && <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="ba-withdraw-title" className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl dark:bg-slate-900 sm:rounded-2xl">
        <div className="flex items-center justify-between"><h2 id="ba-withdraw-title" className="text-lg font-bold">Withdraw</h2><button ref={closeButton} type="button" disabled={sending} onClick={() => setOpen(false)} aria-label="Tutup withdraw" className="rounded-lg p-2"><X className="h-5 w-5" /></button></div>
        <p className="mt-3 text-sm text-slate-500">Pendapatan total: <strong>{data ? baRupiah(data.income) : '—'}</strong><br />Bisa dicairkan: <strong>{data ? baRupiah(data.available) : '—'}</strong></p>
        {pending && <p className="mt-3 text-sm text-amber-700">Hasil permintaan sebelumnya belum dipastikan. Coba lagi dengan data yang sama.</p>}
        {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
        <form onSubmit={e => void submit(e)} className="mt-4 space-y-4">
          <label className="block text-sm font-semibold">Alamat pembayaran<select className={`${input} mt-1`} value="dana" disabled><option value="dana">DANA</option></select></label>
          <label className="block text-sm font-semibold">Nomor DANA<input className={`${input} mt-1`} type="tel" inputMode="tel" autoComplete="tel" value={account} onChange={e => setAccount(e.target.value)} disabled={!!pending || sending} required /></label>
          <label className="block text-sm font-semibold">Nominal (minimal Rp5.000)<input className={`${input} mt-1`} type="text" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} disabled={!!pending || sending} required /></label>
          <button type="submit" disabled={sending || !!storageError} className="h-11 w-full rounded-lg bg-cyan-600 font-bold text-white disabled:opacity-50">{sending ? 'Mengirim…' : pending ? 'Coba lagi' : 'Withdraw'}</button>
        </form>
      </section>
    </div>}
  </div>;
}
