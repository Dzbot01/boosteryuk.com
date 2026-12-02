import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ImagePlus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { MAIN_API } from '../../lib/apiBase';

type Device = { id: number; platform: 'web' | 'android'; updated_at: string };
type SendErrorDetail = { heading: string; explanation: string; response: string };
const BROADCAST_API = 'https://app.boosteryuk.com/api/push-broadcast';
const SEND_REASONS: Record<string, string> = {
  DEVICE_MISSING: 'Perangkat tidak ditemukan; muat ulang daftar sebelum memilih kembali.',
  UNREGISTERED: 'Token perangkat tidak lagi terdaftar di Firebase; aktifkan ulang notifikasi pada perangkat.',
  SENDER_ID_MISMATCH: 'Token perangkat tidak cocok dengan proyek Firebase pengirim.',
  FCM_403: 'Firebase menolak akses; periksa izin service account dan status API Cloud Messaging.',
  FCM_400: 'Firebase menolak data pesan atau token perangkat; periksa gambar dan pendaftaran perangkat.',
  FCM_429: 'Firebase membatasi pengiriman sementara.',
  FCM_5XX: 'Firebase sementara tidak tersedia.',
  FCM_NETWORK: 'Koneksi ke Firebase gagal atau terputus; pesan mungkin sudah diterima. Periksa perangkat sebelum mengirim ulang.',
  FCM_OTHER: 'Firebase menolak atau tidak mengonfirmasi pengiriman.',
};

// Respons bisa berupa halaman error proxy, bukan JSON dari PHP. Jangan render HTML
// atau tampilkan token, kunci, alamat IP, URL, dan path server yang dikenali.
function safeResponse(raw: string, contentType: string): string {
  if (!raw.trim()) return 'Respons kosong.';
  if (contentType && !/json|text|html|xml/i.test(contentType)) return 'Isi respons bukan teks dan tidak ditampilkan.';
  let text = raw;
  try {
    const json = JSON.parse(raw);
    text = JSON.stringify(json, (key, value) => /token|secret|password|credential|authorization|cookie|private.?key|api.?key|worker.?key|fcm/i.test(key) ? '[disembunyikan]' : value, 2);
  } catch {
    if (/<(?:!doctype|html|head|body|div|h1|p)\b/i.test(raw)) {
      const stripped = raw.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|svg|form|iframe|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, '\n');
      // Elemen textarea hanya mengurai entity sebagai teks, tanpa memuat aset HTML.
      const decoder = document.createElement('textarea');
      decoder.innerHTML = stripped;
      text = decoder.value;
    }
  }
  const session = localStorage.getItem('token');
  if (session && session.length >= 4) text = text.split(session).join('[disembunyikan]');
  text = text
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/gi, '[kunci disembunyikan]')
    .replace(/\b(Bearer\s+)[^\s"',;]+/gi, '$1[disembunyikan]')
    .replace(/\b(token|secret|password|authorization|cookie|api[_-]?key|worker[_-]?key|private[_-]?key)\b\s*[:=]\s*["']?[^\s"',;&}]+/gi, '$1: [disembunyikan]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[URL disembunyikan]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP disembunyikan]')
    .replace(/\b(?:[0-9a-f]{1,4}:){3,}[0-9a-f:]+\b|::[0-9a-f:]+/gi, '[IP disembunyikan]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email disembunyikan]')
    .replace(/\b[A-Za-z0-9_+\/-]{40,}={0,2}\b/g, '[data disembunyikan]')
    .replace(/(?:\/home\/|\/var\/|\/srv\/|[A-Za-z]:\\)[^\s"'<>]+/g, '[path disembunyikan]')
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').trim();
  return text.length > 2000 ? `${text.slice(0, 2000)}\n… (respons dipotong)` : text || 'Respons tidak memiliki teks yang dapat ditampilkan.';
}

class SendError extends Error {
  constructor(public detail: SendErrorDetail) { super(detail.heading); }
}

async function request(action: string, data: Record<string, unknown> = {}) {
  let res: Response;
  try {
    res = await fetch(action === 'send' ? BROADCAST_API : `${MAIN_API}/push.php`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: localStorage.getItem('token') || '', action, ...data }) });
  } catch (error) {
    if (action !== 'send') throw error;
    throw new SendError({ heading: 'Tidak dapat menghubungi server broadcast.', explanation: 'Periksa koneksi dan akses ke server. Browser tidak menerima respons HTTP; penyebab pastinya belum diketahui.', response: 'Tidak ada respons server.' });
  }
  if (action !== 'send') {
    const result = await res.json().catch(() => null);
    if (!res.ok || !result?.ok) throw new Error(result?.message || 'Layanan broadcast tidak tersedia.');
    return result;
  }
  let raw: string;
  try { raw = await res.text(); }
  catch { throw new SendError({ heading: `Respons HTTP ${res.status} tidak dapat dibaca.`, explanation: 'Koneksi mungkin terputus saat membaca respons; hasil pengiriman belum diketahui.', response: 'Isi respons tidak tersedia.' }); }
  let result;
  try { result = JSON.parse(raw); } catch { result = null; }
  const unknown = result?.unknown ?? 0;
  const validCounts = result && Number.isSafeInteger(result.sent) && result.sent >= 0 && Number.isSafeInteger(result.failed) && result.failed >= 0 && Number.isSafeInteger(unknown) && unknown >= 0 && Number.isSafeInteger(result.requested) && result.requested >= 0 && result.requested <= (Array.isArray(data.ids) ? data.ids.length : 0) && result.sent + result.failed + unknown === result.requested;
  if (!res.ok || !result?.ok || !validCounts) {
    let explanation = 'Server tidak memberikan hasil pengiriman yang dapat dipastikan. Periksa respons dan log server.';
    if (res.status === 502 || res.status === 504) explanation = typeof result?.auth_stage === 'string' && /^[A-Z_]{3,32}$/.test(result.auth_stage) ? 'Autentikasi Worker ke Google gagal. Lihat kode tahap dan penjelasan pada respons di bawah; jangan membagikan key atau token.' : 'Gateway atau server tidak memberikan respons yang diharapkan. Periksa hosting, proxy, dan log PHP; kode ini saja tidak memastikan sumber kegagalan.';
    else if (res.status === 503) explanation = 'Layanan sementara tidak tersedia atau konfigurasinya bermasalah. Periksa respons dan konfigurasi server serta Worker.';
    else if (res.status === 401 || res.status === 403) explanation = 'Akses ditolak atau sesi tidak berlaku. Periksa pesan server, sesi admin, dan konfigurasi yang terkait.';
    else if (res.status >= 500) explanation = 'Server mengalami kesalahan. Periksa respons dan log hosting/PHP pada waktu kejadian.';
    else if (res.status >= 400) explanation = 'Server menolak permintaan. Periksa respons dan data yang dikirim.';
    throw new SendError({ heading: `Broadcast gagal (HTTP ${res.status}).`, explanation, response: safeResponse(raw, res.headers.get('content-type') || '') });
  }
  return { ...result, responseSnippet: safeResponse(raw, res.headers.get('content-type') || '') };
}
export default function AdminBroadcastPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [image, setImage] = useState('');
  const [uploading, setUploading] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [sendError, setSendError] = useState<SendErrorDetail | null>(null);
  const load = async () => {
    setLoading(true); setStatus(''); setSendError(null);
    try { const r = await request('list'); setDevices(r.devices); setSelected(r.devices.map((d: Device) => d.id)); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Gagal memuat perangkat.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const uploadImage = async (file: File | undefined) => {
    if (!file || uploading || sending) return;
    setStatus(''); setSendError(null); setImage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 1000000) {
      setStatus('Pilih JPG, PNG, atau WebP maksimal 1 MB.'); return;
    }
    setUploading(true);
    try {
      const imageData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
        reader.readAsDataURL(file);
      });
      const result = await request('upload_image', { image_data: imageData });
      if (typeof result.image_url !== 'string' || !/^https:\/\//i.test(result.image_url)) throw new Error('Server tidak mengembalikan URL gambar yang valid.');
      setImage(result.image_url);
      setStatus('Gambar siap disertakan dalam notifikasi.');
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Gagal mengunggah gambar.'); }
    finally { setUploading(false); }
  };
  const send = async () => {
    if (uploading || sending || !title.trim() || !body.trim() || !selected.length) return;
    setSendError(null);
    if (image && !/^https:\/\//i.test(image)) { setStatus('URL gambar harus menggunakan HTTPS.'); return; }
    setSending(true); setStatus('');
    let sent = 0, failed = 0, unknown = 0, processed = 0, currentBatch = 0, failedResponse = '';
    const reasons = new Set<string>();
    let warning = '';
    try {
      // Hitung kelompok yang responsnya tidak diketahui terpisah dari yang belum dicoba.
      for (let i = 0; i < selected.length; i += 5) {
        const ids = selected.slice(i, i + 5); currentBatch = ids.length;
        const r = await request('send', { title: title.trim(), body: body.trim(), image: image.trim(), ids });
        if (!failedResponse && (r.failed > 0 || (r.unknown ?? 0) > 0 || r.requested < ids.length)) failedResponse = r.responseSnippet;
        if (r.reasons && typeof r.reasons === 'object') Object.keys(r.reasons).forEach(key => { if (SEND_REASONS[key]) reasons.add(SEND_REASONS[key]); });
        if (r.warning) warning = 'Beberapa token yang tidak valid belum dapat dibersihkan di server.';
        sent += r.sent; failed += r.failed + (ids.length - r.requested); unknown += r.unknown ?? 0; processed += ids.length; currentBatch = 0;
      }
      setStatus(`Diterima Firebase: ${sent}. Gagal: ${failed}.${unknown ? ` Hasil belum diketahui: ${unknown}; periksa perangkat sebelum mengirim ulang.` : ''} Penerimaan oleh Firebase bukan jaminan pesan tampil di perangkat.${warning ? ` ${warning}` : ''}`);
      if (failed || unknown) setSendError({ heading: 'Sebagian atau seluruh pengiriman gagal atau belum diketahui (HTTP 200).', explanation: reasons.size ? [...reasons].join(' ') : 'Server belum memberikan alasan per perangkat. Periksa pendaftaran perangkat dan konfigurasi Firebase.', response: failedResponse });
    } catch (error) {
      setStatus(`Diterima Firebase: ${sent}; gagal: ${failed}; hasil belum diketahui: ${unknown + currentBatch}; belum dicoba: ${selected.length - processed - currentBatch}. Periksa perangkat sebelum mengirim ulang karena pesan mungkin sudah diterima Firebase.`);
      setSendError(error instanceof SendError ? error.detail : { heading: 'Gagal mengirim broadcast.', explanation: 'Terjadi kesalahan yang tidak dapat dipastikan.', response: 'Respons server tidak tersedia.' });
    } finally { setSending(false); }
  };
  const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900';
  return <main className="mx-auto max-w-3xl px-4 py-8">
    <Link to="/admin" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500"><ArrowLeft className="h-4 w-4" /> Admin Panel</Link>
    <h1 className="mt-5 text-2xl font-extrabold">Broadcast Push</h1>
    <p className="mt-1 text-sm text-slate-500">Kirim notifikasi ke perangkat Android dan browser yang telah mendaftar.</p>
    <div className="mt-5 space-y-4 rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-900">
      <label className="block text-sm font-bold">Judul<input className={field} value={title} maxLength={100} onChange={e => setTitle(e.target.value)} /></label>
      <label className="block text-sm font-bold">Pesan<textarea className={field} value={body} maxLength={500} rows={4} onChange={e => setBody(e.target.value)} /></label>
      <div>
        <p className="text-sm font-bold">Gambar notifikasi (opsional)</p>
        {/^https:\/\//i.test(image) && <img src={image} alt="Pratinjau gambar notifikasi" className="mt-2 max-h-48 w-full rounded-xl bg-slate-100 object-contain dark:bg-slate-800" />}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={uploading || sending} onClick={() => imageInput.current?.click()} className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><ImagePlus className="h-4 w-4" />{uploading ? 'Mengunggah…' : 'Pilih gambar'}</button>
          {image && <button type="button" disabled={uploading || sending} onClick={() => setImage('')} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-600 disabled:opacity-50"><Trash2 className="h-4 w-4" />Hapus</button>}
        </div>
        <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Pilih gambar notifikasi" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void uploadImage(file); }} />
        <label className="mt-3 block text-xs font-semibold">Atau gunakan URL gambar HTTPS<input className={field} value={image} disabled={uploading || sending} onChange={e => setImage(e.target.value)} placeholder="https://..." /></label>
        <p className="mt-2 text-xs text-slate-500">JPG, PNG, atau WebP maksimal 1 MB. Gambar unggahan tersedia selama 31 hari. URL harus dapat diakses Firebase dan penerima.</p>
      </div>
    </div>
    <section className="mt-5 rounded-2xl bg-white p-5 shadow-sm dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Perangkat ({devices.length})</h2><button type="button" onClick={() => void load()} disabled={loading || sending} className="inline-flex items-center gap-1 text-sm text-blue-600"><RefreshCw className="h-4 w-4" /> Muat ulang</button></div>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={devices.length > 0 && selected.length === devices.length} onChange={e => setSelected(e.target.checked ? devices.map(d => d.id) : [])} /> Pilih semua ({selected.length})</label>
      <ul className="mt-2 max-h-72 overflow-auto divide-y divide-slate-100 dark:divide-slate-700">{devices.map(d => <li key={d.id}><label className="flex items-center gap-3 py-3 text-sm"><input type="checkbox" checked={selected.includes(d.id)} onChange={e => setSelected(s => e.target.checked ? [...s, d.id] : s.filter(id => id !== d.id))} /> <span>Perangkat #{d.id} · {d.platform === 'android' ? 'Android' : 'Web'}<span className="block text-xs text-slate-500">Terakhir terdaftar: {d.updated_at}</span></span></label></li>)}</ul>
      {!loading && devices.length === 0 && <p className="mt-4 text-sm text-slate-500">Belum ada perangkat terdaftar.</p>}
      <button type="button" onClick={() => void send()} disabled={sending || uploading || !selected.length || !title.trim() || !body.trim()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 p-3 font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" />{sending ? 'Mengirim…' : `Kirim ke ${selected.length} perangkat`}</button>
      {status && <p role="status" className="mt-4 text-sm text-slate-600 dark:text-slate-300">{status}</p>}
      {sendError && <div role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-slate-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-slate-200">
        <p className="font-bold">{sendError.heading}</p>
        <p className="mt-1">{sendError.explanation}</p>
        <p className="mt-3 text-xs font-bold">Cuplikan respons server</p>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Teks asli dapat dipotong dan sebagian data sensitif disamarkan. HTML tidak dijalankan. Periksa kembali sebelum membagikan cuplikan.</p>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-xs dark:bg-slate-900">{sendError.response}</pre>
      </div>}
    </section>
  </main>;
}
