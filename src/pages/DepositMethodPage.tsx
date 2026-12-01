import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Clock3, LoaderCircle, QrCode, Receipt, Wallet } from 'lucide-react';
import HeleketInvoiceCard from '../components/HeleketInvoiceCard';
import { HeleketBadge } from '../components/IkonHeleket';
import PaypalOrderCard from '../components/PaypalOrderCard';
import TripayInvoice from '../components/TripayInvoice';
import { useAuth } from '../context/AuthContext';
import { formatRupiah } from '../constants';
import { daftarKanal, findKanal, kategoriKanal } from '../data/depositKategori';
import { useTripayChannels } from '../hooks/useTripayChannels';
import { depositCall, depositLabel, depositPending, type DepositInvoice } from '../services/depositApi';
import { paypalCall, snapshotPaypal } from '../services/paypalApi';
import { heleketCall, snapshotHeleket } from '../services/heleketApi';

/**
 * =============================================================
 *  /deposit/:method — halaman slug pembayaran
 * -------------------------------------------------------------
 *  Halaman ini TIDAK lagi membuat transaksi: pemilihan channel dan
 *  input nominal sudah dipindah ke /deposit. Yang ditampilkan di
 *  sini hanya link pembayaran / respon payment gateway:
 *   • Tripay  → TripayInvoice (QRIS + detail deposit + waktu tunggu
 *               + tombol cek status, atau kode bayar / link bayar)
 *   • PayPal  → PaypalOrderCard (order Orders v2 + link approve)
 *   • Heleket → HeleketInvoiceCard (invoice kripto: jumlah koin,
 *               jaringan, alamat + QR, halaman pembayaran Heleket)
 *  Invoice dipulihkan dari ?invoice= / ?order= atau deposit aktif.
 * ============================================================= */

/** Endpoint deposit mana yang memproses sebuah method. */
type PenyediaInvoice = 'tripay' | 'paypal' | 'heleket';
const penyediaOf = (method: string | null | undefined): PenyediaInvoice => {
  const kode = String(method || '').toUpperCase();
  return kode === 'PAYPAL' ? 'paypal' : kode === 'HELEKET' ? 'heleket' : 'tripay';
};

/** mm:ss dari sisa detik — dipakai pada baris waktu tunggu QR. */
function jamMenit(detik: number): string {
  const total = Math.max(0, detik);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export default function DepositMethodPage() {
  const { method } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const selectedRef = search.get('invoice') || search.get('order') || '';
  const { user, refresh } = useAuth();
  const { channels, loading: channelsLoading } = useTripayChannels();
  const kanal = useMemo(() => findKanal(daftarKanal(channels), method), [channels, method]);
  const [invoice, setInvoice] = useState<DepositInvoice | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [clockOffset, setClockOffset] = useState(0);
  const pending = depositPending(invoice);
  const expiryChecked = useRef('');
  const autoSync = useRef('');
  const enriched = useRef('');

  const apply = useCallback((data: { invoice?: DepositInvoice | null; server_time?: number }) => {
    setInvoice(data.invoice || null);
    if (data.server_time) setClockOffset(data.server_time * 1000 - Date.now());
    return data.invoice || null;
  }, []);

  /** PayPal & Heleket diproses endpoint sendiri (snapshot gateway ikut
   *  terkirim); sisanya lewat deposit.php (Tripay). */
  const panggil = useCallback(
    (action: 'detail' | 'status' | 'cancel', body: Record<string, unknown>, penyedia: PenyediaInvoice = 'tripay') =>
      penyedia === 'paypal' ? paypalCall(action, body) : penyedia === 'heleket' ? heleketCall(action, body) : depositCall(action, body),
    [],
  );

  useEffect(() => {
    let alive = true;
    setInitializing(true);
    setReady(false);
    setInvoice(null);
    setError('');
    // Invoice PayPal/Heleket dibaca dari endpointnya sendiri supaya snapshot
    // gateway (link bayar, alamat kripto, kurs, status) pasti ikut terkirim;
    // deposit.php jadi cadangan bila endpoint itu belum terpasang di server.
    const slugPenyedia = penyediaOf(method);
    const muat = selectedRef
      ? panggil('detail', { merchant_ref: selectedRef }, slugPenyedia).catch((e) =>
          slugPenyedia === 'tripay' ? Promise.reject(e) : depositCall('detail', { merchant_ref: selectedRef }),
        )
      : depositCall('active');
    muat
      .then((data) => {
        if (!alive) return;
        const found = apply(data);
        setReady(true);
        // Deposit aktif milik metode lain diarahkan ke slug miliknya sendiri.
        if (!selectedRef && found && found.method.toUpperCase() !== (method || '').toUpperCase()) {
          const kunci = found.method.toUpperCase() === 'PAYPAL' ? 'order' : 'invoice';
          navigate(`/deposit/${encodeURIComponent(found.method)}?${kunci}=${encodeURIComponent(found.merchant_ref)}`, { replace: true });
        }
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'Gagal memuat invoice.');
      })
      .finally(() => {
        if (alive) setInitializing(false);
      });
    return () => {
      alive = false;
    };
  }, [apply, navigate, method, panggil, selectedRef, user?.id]);

  useEffect(() => {
    if (invoice && !selectedRef) setSearch({ invoice: invoice.merchant_ref }, { replace: true });
  }, [invoice, selectedRef, setSearch]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const penyediaAktif = penyediaOf(invoice?.method || kanal?.code);
  const isPaypal = penyediaAktif === 'paypal';
  const isHeleket = penyediaAktif === 'heleket';

  const run = useCallback(
    async (action: 'status' | 'cancel') => {
      if (!invoice || busy) return;
      setBusy(true);
      setError('');
      const penyedia = penyediaOf(invoice.method);
      try {
        const data = await panggil(action, { merchant_ref: invoice.merchant_ref }, penyedia);
        apply(data);
        if (data.invoice?.status === 'PAID') await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Gagal mengecek pembayaran.');
        // The server may have persisted EXPIRED even when the live Worker is unreachable.
        if (action === 'status')
          try {
            const stored = await panggil('detail', { merchant_ref: invoice.merchant_ref }, penyedia);
            apply(stored);
            if (stored.invoice?.status === 'PAID') await refresh();
          } catch {
            /* retain last invoice and original error */
          }
      } finally {
        setBusy(false);
      }
    },
    [apply, busy, invoice, panggil, refresh],
  );

  useEffect(() => {
    if (!pending || !invoice?.reference || busy) return;
    const timer = window.setTimeout(() => void run('status'), 15000);
    return () => clearTimeout(timer);
  }, [pending, invoice, busy, run]);

  /* Server lama bisa mengirim invoice tanpa kunci `paypal`/`heleket`: ambil dari
     endpoint gateway-nya supaya alamat kripto / link bayar tetap tampil. */
  useEffect(() => {
    const penyedia = penyediaOf(invoice?.method);
    if (!invoice || penyedia === 'tripay' || busy || enriched.current === invoice.merchant_ref) return;
    if (penyedia === 'paypal' && invoice.paypal) return;
    if (penyedia === 'heleket' && invoice.heleket) return;
    enriched.current = invoice.merchant_ref;
    const ambil = penyedia === 'paypal' ? paypalCall('detail', { merchant_ref: invoice.merchant_ref }) : heleketCall('detail', { merchant_ref: invoice.merchant_ref });
    ambil
      .then((data) => {
        if (data.invoice?.paypal || data.invoice?.heleket) setInvoice(data.invoice);
      })
      .catch(() => {
        /* snapshot tetap dibangun dari transaction.pay_url oleh snapshotPaypal/snapshotHeleket */
      });
  }, [invoice, busy]);

  /* Kembali dari gateway (PayPal ?pp=done / Heleket ?hk=done) → sinkronkan sekali. */
  const kembaliDariGateway = search.get('pp') || search.get('hk') || '';
  useEffect(() => {
    if (kembaliDariGateway !== 'done' || !invoice || busy || autoSync.current === invoice.merchant_ref) return;
    autoSync.current = invoice.merchant_ref;
    void run('status');
  }, [kembaliDariGateway, invoice, busy, run]);

  useEffect(() => {
    const deadline = invoice?.transaction?.expired_time;
    if (!pending || busy || !invoice?.reference || !deadline || now + clockOffset < deadline * 1000 || expiryChecked.current === invoice.merchant_ref) return;
    expiryChecked.current = invoice.merchant_ref;
    void run('status');
  }, [pending, busy, invoice, now, clockOffset, run]);

  // This page mounts a fresh channel hook after navigation. An empty list while
  // its Worker request is in flight does not mean the selected method is invalid.
  if (!kanal && !selectedRef && channelsLoading)
    return (
      <p role="status" className="flex items-center gap-2 p-5">
        <LoaderCircle className="animate-spin" /> Memuat metode pembayaran…
      </p>
    );
  if (!kanal && !selectedRef && ready) return <Navigate to="/deposit" replace />;

  const seconds = invoice ? Math.max(0, Math.ceil((invoice.cancel_after * 1000 - now - clockOffset) / 1000)) : 0;
  const deadline = invoice?.transaction?.expired_time ?? 0;
  const sisaDetik = deadline ? Math.max(0, Math.ceil((deadline * 1000 - now - clockOffset) / 1000)) : 0;
  const pakaiQr = !!invoice?.transaction && (!!invoice.transaction.qr_url || !!invoice.transaction.qr_string);
  const kategoriQr = kanal ? kategoriKanal(kanal) === 'qr' : false;

  return (
    <div className="page-align-left mx-auto max-w-3xl space-y-5 px-4 pb-32 pt-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-white">
            {/* Ikon mengikuti metodenya: logo resmi Heleket untuk deposit kripto. */}
            {isHeleket ? <HeleketBadge className="h-8 w-8 shrink-0" /> : <Wallet className="h-6 w-6" />} Deposit{' '}
            {kanal?.name || invoice?.method || ''}
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Halaman ini hanya menampilkan respon payment gateway. Nominal dipilih di halaman Deposit.
          </p>
        </div>
        <Link to="/riwayat-deposit" className="inline-flex items-center gap-2 rounded-xl border border-cyan-300 px-4 py-2 text-sm font-bold text-cyan-600">
          <Receipt size={16} /> Riwayat Deposit
        </Link>
      </header>

      {initializing && (
        <p role="status" className="flex gap-2 text-sm text-slate-500 dark:text-slate-400">
          <LoaderCircle className="animate-spin" /> Memulihkan invoice…
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </div>
      )}

      {!initializing && invoice && (
        <>
          <div
            className="rounded-xl border border-cyan-300 bg-cyan-50/50 p-4 text-sm dark:border-cyan-800/60 dark:bg-cyan-950/30"
            data-kartu-status-deposit="true"
          >
            <div className="flex items-start gap-3">
              {isHeleket ? <HeleketBadge className="h-10 w-10 shrink-0" /> : null}
              <div className="min-w-0 flex-1">
                <strong className="text-slate-900 dark:text-white">{depositLabel(invoice.status)}</strong>
                <p className="mt-1 break-all font-mono text-[12.5px] text-slate-600 dark:text-slate-300">ID: {invoice.merchant_ref}</p>
                <p className="mt-1 text-[12.5px] text-slate-600 dark:text-slate-300">
                  Nominal {formatRupiah(invoice.nominal || 0)} + bonus {formatRupiah(invoice.bonus || 0)} = saldo {formatRupiah(invoice.credit)}
                </p>
                {invoice.status === 'CANCELLED' && (
                  <p className="mt-2 text-[12.5px] text-slate-600 dark:text-slate-300">
                    Deposit dibatalkan di aplikasi. Jangan bayar QR/kode lama. Jika pembayaran terlanjur berhasil, saldo tetap diproses setelah
                    verifikasi gateway.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Kembali dari PayPal dengan cancel_url. */}
          {kembaliDariGateway === 'cancel' && pending ? (
            <p
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
              data-batal-paypal="true"
            >
              Pembayaran dibatalkan di PayPal. Order belum dibayar — buka lagi link pembayaran di bawah, atau batalkan deposit setelah 10 menit.
            </p>
          ) : null}

          {/* Waktu tunggu — wajib terlihat untuk pembayaran QR/QRIS. */}
          {pending && (pakaiQr || kategoriQr || isPaypal) ? (
            <div
              className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[12px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              data-tunggu-deposit="true"
            >
              {pakaiQr || kategoriQr ? <QrCode className="h-4 w-4 text-cyan-500" strokeWidth={2.4} /> : <Clock3 className="h-4 w-4 text-cyan-500" strokeWidth={2.4} />}
              <span>Waktu tunggu</span>
              <span className="font-mono text-[15px] font-black tabular-nums text-slate-900 dark:text-white">{jamMenit(sisaDetik)}</span>
              <span className="text-slate-400">·</span>
              <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                Status diperiksa otomatis tiap 15 detik setelah pembayaran dikirim.
              </span>
            </div>
          ) : null}

          {isHeleket ? (
            <HeleketInvoiceCard
              merchantRef={invoice.merchant_ref}
              status={invoice.status}
              nominal={invoice.nominal || 0}
              bonus={invoice.bonus || 0}
              credit={invoice.credit}
              deadline={deadline}
              heleket={snapshotHeleket(invoice)}
              refreshing={busy}
              onRefresh={() => void run('status')}
              polling={pending}
            />
          ) : isPaypal ? (
            <PaypalOrderCard
              merchantRef={invoice.merchant_ref}
              status={invoice.status}
              nominal={invoice.nominal || 0}
              bonus={invoice.bonus || 0}
              credit={invoice.credit}
              deadline={deadline}
              paypal={snapshotPaypal(invoice)}
              refreshing={busy}
              onRefresh={() => void run('status')}
              polling={pending}
            />
          ) : invoice.transaction ? (
            <TripayInvoice transaction={invoice.transaction} refreshing={busy} onRefresh={() => void run('status')} polling={pending} />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
              <p className="text-slate-600 dark:text-slate-300">
                Gateway belum mengembalikan invoice. Reservasi tetap disimpan untuk mencegah pembayaran ganda. Muat ulang atau hubungi admin
                dengan ID di atas bila tidak kunjung muncul.
              </p>
              <button
                disabled={busy || !ready}
                onClick={() => void run('status')}
                data-cek-status="true"
                className="mt-3 rounded-lg border border-slate-300 px-4 py-2 font-bold text-slate-700 disabled:opacity-40 dark:border-slate-600 dark:text-slate-200"
              >
                Cek status
              </button>
            </div>
          )}

          {/* Aksi status/batal di level halaman (selain tombol di dalam kartu). */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void run('status')}
              disabled={busy || !invoice.reference}
              data-cek-status="true"
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-300 px-4 py-3 text-sm font-bold text-cyan-600 transition-colors hover:bg-cyan-50 disabled:opacity-40 dark:border-cyan-800/60 dark:hover:bg-cyan-950/40"
            >
              <LoaderCircle className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} strokeWidth={2.4} />
              Cek status pembayaran
            </button>
            {pending && (
              <button
                onClick={() => {
                  if (window.confirm('Batalkan deposit? Jangan membayar QR atau kode lama setelah dibatalkan.')) void run('cancel');
                }}
                disabled={busy || seconds > 0 || !invoice.reference}
                className="rounded-xl border border-rose-300 px-4 py-3 text-sm font-bold text-rose-500 disabled:opacity-40"
              >
                {seconds > 0 ? `Batalkan deposit (${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')})` : 'Batalkan deposit'}
              </button>
            )}
          </div>

          {!pending && (
            <Link to="/deposit" className="block rounded-xl bg-cyan-600 p-3 text-center font-bold text-white">
              Buat deposit baru
            </Link>
          )}
        </>
      )}

      {/* Tanpa invoice: tidak ada form nominal di halaman slug. */}
      {!initializing && !invoice && ready && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">Belum ada tagihan untuk metode ini</p>
          <p className="text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
            Pilih channel dan isi nominal di halaman Deposit. Setelah konfirmasi, halaman ini menampilkan link pembayaran atau QR dari
            gateway lengkap dengan waktu tunggu dan tombol cek status.
          </p>
          <button onClick={() => navigate('/deposit')} className="w-full rounded-xl bg-cyan-600 p-3 font-bold text-white">
            Pilih nominal di halaman Deposit
          </button>
        </section>
      )}
    </div>
  );
}
