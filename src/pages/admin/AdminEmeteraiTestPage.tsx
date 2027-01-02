import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Download, FileText, Info, LoaderCircle, RefreshCw, ShieldAlert, Stamp, Upload,
} from 'lucide-react';
import AdminShell, { adminCard, adminInput } from './AdminShell';
import {
  downloadBase64Pdf, emeteraiAdminApi, type EmeteraiInfo, type EmeteraiJob, type EmeteraiPing,
} from '../../services/emeteraiAdminApi';

const DEFAULT_TYPE = 'Surat Pernyataan';
const CORNERS = [
  { value: 'bottom_right', label: 'Bawah kanan (bottom_right)' },
  { value: 'bottom_left', label: 'Bawah kiri (bottom_left)' },
  { value: 'top_right', label: 'Atas kanan (top_right)' },
  { value: 'top_left', label: 'Atas kiri (top_left)' },
];

/** Halaman khusus admin untuk menguji API e-Meterai Resmi.ID dalam MODE TES (dk_test_). */
export default function AdminEmeteraiTestPage() {
  const [ping, setPing] = useState<EmeteraiPing | null>(null);
  const [info, setInfo] = useState<EmeteraiInfo | null>(null);
  const [types, setTypes] = useState<string[]>([DEFAULT_TYPE]);
  const [documentType, setDocumentType] = useState(DEFAULT_TYPE);
  const [documentNumber, setDocumentNumber] = useState(`RK-TEST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`);
  const [corner, setCorner] = useState('bottom_right');
  const [page, setPage] = useState(1);
  const [pdfBase64, setPdfBase64] = useState('');
  const [pdfName, setPdfName] = useState('');
  const [job, setJob] = useState<EmeteraiJob | null>(null);
  const [resultPdf, setResultPdf] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadConfig = useCallback(async () => {
    setBusy('config'); setError('');
    const [p, i, t] = await Promise.all([
      emeteraiAdminApi.ping(), emeteraiAdminApi.info(), emeteraiAdminApi.documentTypes(),
    ]);
    if (!p.ok) setError(p.message || 'Worker e-Meterai belum dapat dihubungi.');
    else setPing(p);
    if (i.ok) setInfo(i);
    if (t.ok) {
      const list = Array.isArray(t.data) ? t.data : (t.data?.document_types || t.data?.types || []);
      const clean = list.filter((x): x is string => typeof x === 'string' && x.trim() !== '');
      if (clean.length) {
        setTypes(clean);
        if (!clean.includes(documentType)) setDocumentType(clean[0]);
      }
    }
    setBusy('');
  }, [documentType]);

  useEffect(() => { void loadConfig(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const makeSample = async () => {
    setBusy('sample'); setError(''); setNotice('');
    const res = await emeteraiAdminApi.samplePdf();
    if (res.ok && res.pdf_base64) {
      setPdfBase64(res.pdf_base64);
      setPdfName('dokumen-contoh-rekber.pdf');
      if (res.document_number) setDocumentNumber(res.document_number);
      if (res.document_type) setDocumentType(res.document_type);
      setNotice('PDF contoh siap diuji. Klik “Bubuhkan e-Meterai Uji”.');
    } else setError(res.message || 'Gagal membuat PDF contoh.');
    setBusy('');
  };

  const onUpload = async (file?: File) => {
    if (!file) return;
    setError(''); setNotice('');
    if (file.type && file.type !== 'application/pdf') { setError('Pilih berkas PDF.'); return; }
    if (file.size > 25 * 1024 * 1024) { setError('PDF maksimal 25 MB.'); return; }
    const buf = await file.arrayBuffer();
    let bin = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
    setPdfBase64(btoa(bin));
    setPdfName(file.name);
    setNotice(`PDF “${file.name}” siap diuji.`);
  };

  const runStamp = async () => {
    if (!pdfBase64) { setError('Buat PDF contoh atau unggah PDF terlebih dahulu.'); return; }
    setBusy('stamp'); setError(''); setNotice(''); setJob(null); setResultPdf('');
    const res = await emeteraiAdminApi.stamp({ pdf_base64: pdfBase64, document_number: documentNumber, document_type: documentType, corner, page });
    if (!res.ok) { setError(res.message || 'Gagal membubuhkan e-Meterai uji.'); setBusy(''); return; }
    let current = res.job || null;
    let stampedPdf = res.pdf_base64 || '';
    let attempts = 0;
    let failed = false;
    while (res.pending && current && (current.status === 'queued' || current.status === 'processing') && attempts < 12) {
      attempts++;
      setNotice(`Menunggu Resmi.ID memproses meterai… (${attempts}/12)`);
      await new Promise((r) => setTimeout(r, 5000));
      const st = await emeteraiAdminApi.status(current.id);
      if (!st.ok || !st.job) { failed = true; setError(st.message || 'Gagal mengecek status job.'); break; }
      current = st.job;
      if (current.status === 'stamped') {
        const f = await emeteraiAdminApi.file(current.id);
        if (f.ok && f.pdf_base64) stampedPdf = f.pdf_base64;
        else { failed = true; setError(f.message || 'Gagal mengunduh PDF bermeterai.'); }
        break;
      }
      if (current.status === 'failed') { failed = true; setError(current.error?.message || 'Pembubuhan meterai gagal.'); break; }
    }
    setJob(current);
    if (stampedPdf) setResultPdf(stampedPdf);
    if (current?.status === 'stamped' && stampedPdf) setNotice('Berhasil! e-Meterai simulasi (mode test) sudah dibubuhkan.');
    else if (current?.status === 'stamped') setNotice('Meterai terbit, namun PDF belum terunduh. Klik “Unduh PDF bermeterai”.');
    else if (!failed) setNotice('Job masih diproses. Klik “Cek status” beberapa saat lagi.');
    setBusy('');
  };

  const checkStatus = async () => {
    if (!job) return;
    setBusy('status'); setError('');
    const st = await emeteraiAdminApi.status(job.id);
    if (st.ok && st.job) {
      setJob(st.job);
      if (st.job.status === 'stamped' && !resultPdf) {
        const f = await emeteraiAdminApi.file(st.job.id);
        if (f.ok && f.pdf_base64) setResultPdf(f.pdf_base64);
      }
    } else setError(st.message || 'Gagal mengecek status.');
    setBusy('');
  };

  const infoData = info?.data;
  return (
    <AdminShell
      title="Test e-Meterai (Mode Tes)"
      desc="Uji integrasi API e-Meterai Resmi.ID dari halaman admin saja. Kunci test (dk_test_) disimpan di Worker secret, gratis, dan menghasilkan meterai simulasi yang tidak sah secara hukum."
      loading={busy === 'config'}
      onRefresh={() => void loadConfig()}
    >
      <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200" data-emeterai-test-banner="true">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span><b>MODE TES SAJA.</b> Nomor seri berawalan <code>SIM-</code> dan bertanda simulasi. Mode live (<code>dk_live_</code>, Rp10.500/meterai) dipakai otomatis saat admin membuat dokumen resmi Rekber, tidak bisa dipicu dari halaman ini.</span>
      </div>

      {error && <p role="alert" className="mt-4 flex items-start gap-2 text-[13px] font-semibold text-rose-600"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}</p>}
      {notice && <p className="mt-4 flex items-start gap-2 text-[13px] font-semibold text-emerald-600"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {notice}</p>}

      <div className={`${adminCard} mt-5 p-4`} data-emeterai-config="true">
        <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-slate-800 dark:text-white"><Info className="h-4 w-4 text-cyan-600" /> Konfigurasi Worker & Saldo Mode Tes</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-[12.5px]">
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/60">Worker aktif: <b>{ping ? 'Ya' : '—'}</b></div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/60">Kunci live (dk_live_): <b>{ping?.live_key_set ? 'Terpasang' : 'Belum'}</b></div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/60">Kunci test (dk_test_): <b>{ping?.test_key_set ? 'Terpasang' : 'Belum'}</b></div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/60">Kunci gateway admin test: <b>{ping?.test_gateway_key_set ? 'Terpasang' : 'Belum'}</b></div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/60">Webhook secret: <b>{ping?.webhook_secret_set ? 'Terpasang' : 'Belum'}</b></div>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/60">Harga / meterai (live): <b>{infoData?.price_idr ? `Rp${Number(infoData.price_idr).toLocaleString('id-ID')}` : '—'}</b></div>
        </div>
        <p className="mt-3 text-[11.5px] text-slate-500 dark:text-slate-400">
          Base URL: <code>{ping?.base_url || 'https://docs.resmi.id/api/ext/v1'}</code> · Semua kunci Resmi.ID hanya disimpan di Worker secret (<code>wrangler secret put</code>), tidak pernah di browser atau PHP.
        </p>
      </div>

      <div className={`${adminCard} mt-5 p-4`} data-emeterai-test-form="true">
        <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-slate-800 dark:text-white"><Stamp className="h-4 w-4 text-cyan-600" /> Bubuhkan e-Meterai Uji</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300">
            Jenis dokumen (document_type, persis Peruri)
            <select value={documentType} onChange={(e) => setDocumentType(e.target.value)} className={`${adminInput} mt-1`}>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300">
            Nomor dokumen (Idempotency-Key)
            <input value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} maxLength={100} className={`${adminInput} mt-1`} />
          </label>
          <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300">
            Posisi meterai (corner)
            <select value={corner} onChange={(e) => setCorner(e.target.value)} className={`${adminInput} mt-1`}>
              {CORNERS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          <label className="block text-[12px] font-semibold text-slate-600 dark:text-slate-300">
            Halaman (page)
            <input type="number" min={1} value={page} onChange={(e) => setPage(Math.max(1, Number(e.target.value) || 1))} className={`${adminInput} mt-1`} />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void makeSample()} disabled={!!busy} data-emeterai-sample="true"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-[12.5px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
            <FileText className="h-4 w-4" /> Buat PDF contoh
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-[12.5px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
            <Upload className="h-4 w-4" /> Unggah PDF
            <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0])} />
          </label>
          <button type="button" onClick={() => void runStamp()} disabled={!!busy || !pdfBase64} data-emeterai-stamp="true"
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-700 px-4 py-2 text-[12.5px] font-extrabold text-white hover:bg-cyan-600 disabled:opacity-60">
            {busy === 'stamp' ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Stamp className="h-4 w-4" />}
            Bubuhkan e-Meterai Uji
          </button>
          {pdfName && <span className="text-[12px] text-slate-500 dark:text-slate-400">PDF: <b>{pdfName}</b></span>}
        </div>

        {job && (
          <div className="mt-4 rounded-xl border border-slate-200 p-3 text-[12.5px] dark:border-slate-700" data-emeterai-job="true">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p>Job ID: <code>{job.id}</code> · Mode: <b>{job.mode}</b> · Status: <b>{job.status}</b></p>
                {job.serial_number && <p className="mt-1">Nomor seri: <b className="text-cyan-700 dark:text-cyan-300">{job.serial_number}</b></p>}
                {job.error?.message && <p className="mt-1 text-rose-600">{job.error.code}: {job.error.message}</p>}
              </div>
              <div className="flex gap-2">
                {(job.status === 'queued' || job.status === 'processing') && (
                  <button type="button" onClick={() => void checkStatus()} disabled={!!busy}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-[12px] font-bold dark:border-slate-600">
                    <RefreshCw className={`h-3.5 w-3.5 ${busy === 'status' ? 'animate-spin' : ''}`} /> Cek status
                  </button>
                )}
                {resultPdf && (
                  <button type="button" onClick={() => downloadBase64Pdf(resultPdf, `uji-bermeterai-${documentNumber}.pdf`)} data-emeterai-download="true"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white hover:bg-emerald-500">
                    <Download className="h-3.5 w-3.5" /> Unduh PDF bermeterai
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className={`${adminCard} mt-5 p-4 text-[12px] text-slate-600 dark:text-slate-300`}>
        <h2 className="mb-2 text-[14px] font-bold text-slate-800 dark:text-white">Setup secret di Cloudflare Worker</h2>
        <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 text-[11.5px] leading-relaxed text-slate-100">{`wrangler secret put RESMI_API_KEY_LIVE       # dk_live_...
wrangler secret put RESMI_API_KEY_TEST       # dk_test_...
wrangler secret put RESMI_GATEWAY_KEY        # = worker_key
wrangler secret put RESMI_TEST_GATEWAY_KEY   # = test_worker_key (khusus admin)
wrangler secret put RESMI_WEBHOOK_SECRET     # rahasia X-Resmi-Signature
wrangler deploy

# Webhook Resmi.ID: https://app.boosteryuk.com/api/emeterai-webhook
# document_type diambil dari GET /emeterai/document-types`}</pre>
      </div>
    </AdminShell>
  );
}
