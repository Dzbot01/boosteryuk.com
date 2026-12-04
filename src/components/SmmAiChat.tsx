import { useEffect, useMemo, useRef, useState } from 'react';
import { formatRate, type ServiceItem } from '../services/servicesApi';
import { streamSmmAi, type AiMessage } from '../services/smmAi';
import { CustomSelect } from './CustomSelect';

type Props = { services: ServiceItem[]; loading: boolean; plusActive?: boolean; server: number; open: boolean; onSelect: (service: ServiceItem) => void; onClose: () => void; onStatusChange?: (state: { open: boolean; fallback: boolean }) => void };
type ChatEntry = { role: 'user' | 'assistant'; content: string };
const categoryKey = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
// Samarkan nama penyedia pada teks asisten dan error; data percakapan tetap utuh.
const displayAssistantText = (v: string) => v.replace(/OPENROUTER_API_KEY/gi, 'kunci API AI').replace(/openrouter(?:\.ai)?/gi, 'layanan AI');
const strip = (v: string) => v.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const selectClass = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-[12px] text-slate-800 focus:outline-cyan-600 dark:border-slate-600 dark:bg-slate-800 dark:text-white';
const buttonClass = 'rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 disabled:opacity-50';

function catalogLine(s: ServiceItem, plusActive?: boolean) {
  return `Kategori: ${strip(s.category).slice(0, 120)}; Layanan: ${strip(s.name).slice(0, 200)}; Harga per 1000: ${formatRate(s.rate, plusActive)}; Min: ${s.min ?? 'tidak diketahui'}; Maks: ${s.max ?? 'tidak diketahui'}; Refill: ${s.refill ? 'ya' : 'tidak'}; Deskripsi: ${strip(s.description).slice(0, 500) || 'tidak tersedia'}`;
}
function relevant(services: ServiceItem[], history: AiMessage[]) {
  const words = history.filter((m) => m.role === 'user').map((m) => m.content.toLowerCase()).join(' ').match(/[\p{L}\p{N}]{3,}/gu) || [];
  const stop = new Set(['yang', 'untuk', 'dengan', 'layanan', 'cari', 'ingin', 'saya', 'kamu', 'berapa', 'bisa', 'mau', 'dan', 'ada', 'dari']);
  const terms = [...new Set(words.filter((w) => !stop.has(w)))];
  return services.map((s, i) => ({ s, i, score: terms.reduce((n, w) => n + (`${s.category} ${s.name}`.toLowerCase().includes(w) ? 1 : 0), 0) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, 18).map((x) => x.s);
}

export default function SmmAiChat({ services, loading, plusActive, server, open, onSelect, onClose, onStatusChange }: Props) {
  const [fallback, setFallback] = useState(false);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<AiMessage[]>([]);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState(false);
  const [categories, setCategories] = useState(['', '']);
  const [ids, setIds] = useState(['', '']);
  const [recommendation, setRecommendation] = useState<ServiceItem | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  const categoriesList = useMemo(() => Array.from(new Map(services.filter((s) => s.category.trim()).map((s) => [categoryKey(s.category), s.category.trim()])).entries()).sort((a, b) => a[1].localeCompare(b[1])), [services]);
  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => { onStatusChange?.({ open, fallback }); }, [open, fallback, onStatusChange]);
  useEffect(() => { abortRef.current?.abort(); setBusy(false); setFallback(false); setHistory([]); setEntries([]); setCompare(false); setCategories(['', '']); setIds(['', '']); setRecommendation(null); }, [server]);
  useEffect(() => { if (open && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [entries, open]);
  const choice = (index: number) => services.find((s) => s.id === ids[index] && categoryKey(s.category) === categories[index]);
  const choices = [choice(0), choice(1)];
  const request = async (question: string, items?: ServiceItem[]) => {
    if (busy || abortRef.current || !question.trim()) return;
    // Pertahankan pasangan percakapan terbaru dalam batas ukuran request Worker.
    const recent: AiMessage[] = [];
    for (let i = history.length - 2; i >= 0 && recent.length < 18; i -= 2) {
      const pair = history.slice(i, i + 2);
      if (new TextEncoder().encode(JSON.stringify([...pair, ...recent])).length > 200 * 1024) break;
      recent.unshift(...pair);
    }
    const next: AiMessage[] = [...recent, { role: 'user', content: question.trim().slice(0, 2000) }];
    const data = items || relevant(services, next);
    const context = data.length ? data.map((s, i) => `${items ? `Pilihan ${i + 1}: ` : ''}${catalogLine(s, plusActive)}`).join('\n') : 'Tidak ada layanan yang cocok dalam katalog server ini. Minta pengguna menyebutkan platform atau jenis layanan.';
    setEntries((v) => [...v, { role: 'user', content: question }, { role: 'assistant', content: '' }]);
    setRecommendation(null); setFallback(false); setBusy(true);
    const controller = new AbortController(); abortRef.current = controller;
    try {
      const answer = await streamSmmAi(next, context.slice(0, 18000), (text) => {
        setEntries((v) => [...v.slice(0, -1), { role: 'assistant', content: text.replace(/\s*PILIHAN\s*:\s*[12]?\s*$/i, '') }]);
      }, controller.signal);
      if (controller.signal.aborted) return;
      const match = items && !answer.incomplete && /(?:^|\n)\s*PILIHAN\s*:\s*([12])\s*$/i.exec(answer.content);
      const clean = answer.content.replace(/\s*PILIHAN\s*:\s*[12]\s*$/i, '').trim();
      setEntries((v) => [...v.slice(0, -1), { role: 'assistant', content: `${clean || 'Belum ada penjelasan yang tersedia.'}${answer.incomplete ? '\n\nJawaban terpotong karena batas panjang atau token. Coba lagi untuk mendapatkan hasil lengkap.' : ''}` }]);
      // Jawaban yang terpotong tidak dipakai sebagai konteks atau pilihan pemesanan.
      if (!answer.incomplete) setHistory([...next, answer].slice(-20));
      if (items && match) setRecommendation(items[Number(match[1]) - 1]);
      else if (items && !answer.incomplete) setEntries((v) => [...v, { role: 'assistant', content: 'Aku belum bisa memastikan pilihan. Coba bandingkan lagi, ya.' }]);
    } catch (error) {
      if (controller.signal.aborted) return;
      // Pesan pendamping lama tetap berjalan; chat memberi bantuan sederhana tanpa mengarang analisis.
      setFallback(true);
      const isRateLimit = error instanceof Error && /(?:HTTP|kode) 429\b/.test(error.message);
      const fallbackMessage = isRateLimit ? 'AI sedang ramai. Coba lagi beberapa saat, ya.' : data.length && !items
        ? `AI sedang bermasalah. Aku menemukan ${data.length} layanan terkait di server ini. Pilih kategori dan layanan di formulir, atau coba lagi nanti.`
        : 'AI sedang bermasalah. Kamu tetap bisa memilih kategori dan layanan di formulir, lalu coba lagi nanti.';
      const detail = (error instanceof Error ? error.message : 'Terjadi kesalahan yang tidak diketahui.').replace(/\bprovider\b/gi, 'layanan AI');
      setEntries((v) => [...v.slice(0, -1), { role: 'assistant', content: `${fallbackMessage}\n\nDetail: ${detail}` }]);
    } finally { if (abortRef.current === controller) { abortRef.current = null; setBusy(false); } }
  };
  return <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-700">
    <>
      <div className="flex items-center justify-between gap-2"><p className="text-[13px] font-bold text-slate-800 dark:text-slate-100">Kamu lagi cari layanan apa?</p><button type="button" onClick={onClose} className="text-xs text-slate-500 underline">Tutup</button></div>
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Percakapan dan data layanan dikirim melalui server Boosteryuk. Jangan bagikan kata sandi atau data rahasia. Perbandingan memakai server yang dipilih di bawah.</p>
      <div ref={logRef} className="mt-3 max-h-72 space-y-2 overflow-y-auto" aria-live="polite" aria-label="Percakapan AI">
        {entries.map((m, i) => <div key={i} className={`whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-[13px] leading-relaxed ${m.role === 'user' ? 'ml-6 bg-cyan-50 text-slate-800 dark:bg-cyan-950 dark:text-slate-100' : 'mr-6 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>{m.role === 'assistant' ? displayAssistantText(m.content || 'Sedang menjawab…') : m.content}</div>)}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const q = input.trim(); if (!q) return; setInput(''); void request(q); }}>
        <label className="sr-only" htmlFor="smm-ai-input">Pesan untuk AI</label><input ref={inputRef} id="smm-ai-input" className={selectClass} value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} placeholder="Contoh: TikTok" disabled={busy} /><button className={buttonClass} disabled={busy || !input.trim()} type="submit">Kirim</button>
      </form>
      {!busy && <div className="mt-3"><button type="button" className="text-xs font-bold text-cyan-700 underline dark:text-cyan-400" onClick={() => { setCompare((v) => !v); setRecommendation(null); }}>Bandingkan layanan</button></div>}
      {compare && <div className="mt-3 space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <p className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Layanan apa yang ingin kamu bandingkan?</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{[0, 1].map((i) => <div className="space-y-2" key={i}>
          <div className="text-xs text-slate-600 dark:text-slate-300"><span className="mb-1 block">Kategori {i + 1}</span><CustomSelect id={`smm-ai-kategori-${i}`} ariaLabel={`Kategori ${i + 1}`} value={categories[i]} options={categoriesList.map(([value, label]) => ({ value, label }))} disabled={loading || busy} placeholder="Pilih kategori" searchable searchPlaceholder="Cari kategori..." showBrand server2Icons={server === 2} onChange={(value) => { setCategories((v) => v.map((x, n) => n === i ? value : x)); setIds((v) => v.map((x, n) => n === i ? '' : x)); setRecommendation(null); }} /></div>
          <div className="text-xs text-slate-600 dark:text-slate-300"><span className="mb-1 block">Layanan {i + 1}</span><CustomSelect id={`smm-ai-layanan-${i}`} ariaLabel={`Layanan ${i + 1}`} value={ids[i]} options={services.filter((s) => categoryKey(s.category) === categories[i]).map((s) => ({ value: s.id, label: s.name }))} disabled={!categories[i] || loading || busy} placeholder="Pilih layanan" searchable searchPlaceholder="Cari layanan..." wrapText showBrand={server === 2 || server === 4} server2Icons={server === 2} onChange={(value) => { setIds((v) => v.map((x, n) => n === i ? value : x)); setRecommendation(null); }} /></div>
        </div>)}</div>
        <button type="button" className={buttonClass} disabled={busy || !choices[0] || !choices[1] || choices[0].id === choices[1].id} onClick={() => { if (choices[0] && choices[1]) void request('Bandingkan kedua layanan ini sesuai kebutuhan dari percakapan dan pilih yang paling sesuai.', [choices[0], choices[1]]); }}>Bandingkan</button>
        {recommendation && <div className="rounded-lg bg-cyan-50 p-3 text-[13px] text-slate-800 dark:bg-cyan-950 dark:text-slate-100"><p className="font-semibold">{recommendation.category} · {recommendation.name}</p><p className="mt-2">Apakah ingin melanjutkan pemesanan untuk hasil perbandingan ini?</p><button type="button" className={`${buttonClass} mt-2`} disabled={loading || !services.some((s) => s.id === recommendation.id && categoryKey(s.category) === categoryKey(recommendation.category))} onClick={() => onSelect(recommendation)}>Pesan</button></div>}
      </div>}
    </>
  </div>;
}
