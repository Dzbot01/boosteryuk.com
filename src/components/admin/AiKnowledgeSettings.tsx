import { useEffect, useState } from 'react';
import { MAIN_API } from '../../lib/apiBase';

type Knowledge = { knowledge: string; prohibitions: string; obligations: string };
const empty: Knowledge = { knowledge: '', prohibitions: '', obligations: '' };
const fields: { key: keyof Knowledge; label: string; placeholder: string }[] = [
  { key: 'knowledge', label: 'Pengetahuan AI', placeholder: 'Informasi dan panduan untuk membantu pengguna' },
  { key: 'prohibitions', label: 'Larangan AI', placeholder: 'Hal yang tidak boleh dilakukan atau dijanjikan AI' },
  { key: 'obligations', label: 'Kewajiban AI', placeholder: 'Hal yang harus dilakukan AI saat membantu pengguna' },
];

export default function AiKnowledgeSettings() {
  const [value, setValue] = useState<Knowledge>(empty);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true); setReady(false); setNotice('');
    fetch(`${MAIN_API}/site_settings.php?ai=1`, { cache: 'no-store' })
      .then(async (r) => { const data = await r.json(); if (!r.ok || !data.ok || !data.aiKnowledge || !fields.every(({ key }) => typeof data.aiKnowledge[key] === 'string')) throw new Error(); return data.aiKnowledge as Knowledge; })
      .then((data) => { if (alive) { setValue(data); setReady(true); } })
      .catch(() => { if (alive) setNotice('Pengaturan AI belum dapat dimuat. Pastikan site_settings.php terbaru sudah terpasang.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [revision]);
  const save = async () => {
    setLoading(true); setNotice('');
    try {
      const r = await fetch(`${MAIN_API}/site_settings.php`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: localStorage.getItem('token') || '', settings: { aiKnowledge: value } }) });
      const data = await r.json();
      if (!r.ok || !data.ok || !data.settings?.aiKnowledge || !fields.every(({ key }) => data.settings.aiKnowledge[key] === value[key].trim())) throw new Error(data.message || 'Pengaturan AI tidak tersimpan. Pastikan API terbaru terpasang.');
      setValue(data.settings.aiKnowledge);
      setNotice('Pengaturan AI tersimpan. Perubahan dapat memerlukan waktu hingga 45 detik untuk aktif.');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Tidak dapat menyimpan pengaturan AI.'); }
    finally { setLoading(false); }
  };
  return <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-700 dark:bg-slate-900" aria-labelledby="ai-knowledge-title">
    <h2 id="ai-knowledge-title" className="text-[15px] font-bold text-slate-900 dark:text-white">Pengetahuan dan aturan AI layanan</h2>
    <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">Berlaku untuk AI pemesanan SMM. Isi bersifat publik dan dikirim ke OpenRouter; jangan masukkan kata sandi, kunci API, atau data pribadi. Aturan keamanan dasar dan data katalog tetap diutamakan.</p>
    <div className="mt-4 space-y-3">{fields.map(({ key, label, placeholder }) => <label key={key} className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300">{label}
      <textarea value={value[key]} disabled={!ready || loading} maxLength={4000} onChange={(e) => setValue((v) => ({ ...v, [key]: e.target.value }))} placeholder={placeholder} rows={4} className="mt-1 block w-full rounded-xl border border-slate-200 bg-white p-3 text-[13px] font-normal text-slate-800 outline-none focus:border-cyan-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
    </label>)}</div>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" disabled={!ready || loading} onClick={() => void save()} className="rounded-xl bg-cyan-600 px-4 py-2.5 text-[12.5px] font-bold text-white hover:bg-cyan-700 disabled:opacity-50">{loading ? 'Memuat…' : 'Simpan pengaturan AI'}</button>
      {!ready && !loading && <button type="button" onClick={() => setRevision((n) => n + 1)} className="text-xs font-semibold text-cyan-700 underline dark:text-cyan-400">Coba lagi</button>}
      {notice && <p role="status" className="text-[12px] text-slate-600 dark:text-slate-300">{notice}</p>}
    </div>
  </section>;
}
