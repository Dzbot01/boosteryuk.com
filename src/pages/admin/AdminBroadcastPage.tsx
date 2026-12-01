import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Send } from 'lucide-react';
import { MAIN_API } from '../../lib/apiBase';

type Device = { id: number; platform: 'web' | 'android'; updated_at: string };
async function request(action: string, data: Record<string, unknown> = {}) {
  const res = await fetch(`${MAIN_API}/push.php`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: localStorage.getItem('token') || '', action, ...data }) });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result?.ok) throw new Error(result?.message || 'Layanan broadcast tidak tersedia.');
  return result;
}
export default function AdminBroadcastPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [image, setImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const load = async () => {
    setLoading(true); setStatus('');
    try { const r = await request('list'); setDevices(r.devices); setSelected(r.devices.map((d: Device) => d.id)); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Gagal memuat perangkat.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const send = async () => {
    if (!title.trim() || !body.trim() || !selected.length) return;
    if (image && !/^https:\/\//i.test(image)) { setStatus('URL gambar harus menggunakan HTTPS.'); return; }
    setSending(true); setStatus('');
    let sent = 0, failed = 0, processed = 0;
    try {
      // Batches avoid long requests; never silently claim delivery for unprocessed devices.
      for (let i = 0; i < selected.length; i += 5) {
        const ids = selected.slice(i, i + 5);
        const r = await request('send', { title: title.trim(), body: body.trim(), image: image.trim(), ids });
        sent += r.sent; failed += r.failed + (ids.length - r.requested); processed += ids.length;
      }
      setStatus(`Diterima Firebase: ${sent}. Gagal: ${failed}. Penerimaan oleh Firebase bukan jaminan pesan tampil di perangkat.`);
    } catch (error) { setStatus(`${error instanceof Error ? error.message : 'Gagal mengirim.'} Diterima Firebase: ${sent}; gagal: ${failed}; belum diproses: ${selected.length - processed}.`); }
    finally { setSending(false); }
  };
  const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900';
  return <main className="mx-auto max-w-3xl px-4 py-8">
    <Link to="/admin" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500"><ArrowLeft className="h-4 w-4" /> Admin Panel</Link>
    <h1 className="mt-5 text-2xl font-extrabold">Broadcast Push</h1>
    <p className="mt-1 text-sm text-slate-500">Kirim notifikasi ke perangkat Android dan browser yang telah mendaftar.</p>
    <div className="mt-5 space-y-4 rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-900">
      <label className="block text-sm font-bold">Judul<input className={field} value={title} maxLength={100} onChange={e => setTitle(e.target.value)} /></label>
      <label className="block text-sm font-bold">Pesan<textarea className={field} value={body} maxLength={500} rows={4} onChange={e => setBody(e.target.value)} /></label>
      <label className="block text-sm font-bold">URL gambar HTTPS (opsional)<input className={field} value={image} onChange={e => setImage(e.target.value)} placeholder="https://..." /></label>
      <p className="text-xs text-slate-500">Gunakan URL gambar publik yang dapat diakses Firebase dan perangkat penerima.</p>
    </div>
    <section className="mt-5 rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Perangkat ({devices.length})</h2><button type="button" onClick={() => void load()} disabled={loading || sending} className="inline-flex items-center gap-1 text-sm text-blue-600"><RefreshCw className="h-4 w-4" /> Muat ulang</button></div>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={devices.length > 0 && selected.length === devices.length} onChange={e => setSelected(e.target.checked ? devices.map(d => d.id) : [])} /> Pilih semua ({selected.length})</label>
      <ul className="mt-2 max-h-72 overflow-auto divide-y divide-slate-100 dark:divide-slate-700">{devices.map(d => <li key={d.id}><label className="flex items-center gap-3 py-3 text-sm"><input type="checkbox" checked={selected.includes(d.id)} onChange={e => setSelected(s => e.target.checked ? [...s, d.id] : s.filter(id => id !== d.id))} /> <span>Perangkat #{d.id} · {d.platform === 'android' ? 'Android' : 'Web'}<span className="block text-xs text-slate-500">Terakhir terdaftar: {d.updated_at}</span></span></label></li>)}</ul>
      {!loading && devices.length === 0 && <p className="mt-4 text-sm text-slate-500">Belum ada perangkat terdaftar.</p>}
      <button type="button" onClick={() => void send()} disabled={sending || !selected.length || !title.trim() || !body.trim()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 p-3 font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" />{sending ? 'Mengirim…' : `Kirim ke ${selected.length} perangkat`}</button>
      {status && <p role="status" className="mt-4 text-sm text-slate-600 dark:text-slate-300">{status}</p>}
    </section>
  </main>;
}
