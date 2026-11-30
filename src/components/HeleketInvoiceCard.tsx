import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Bitcoin,
  Check,
  Clock3,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { formatRupiah } from '../constants';
import { qrImageUrl } from '../services/tripay';
import { formatKoin, heleketLabel, heleketMenunggu, type HeleketSnapshot } from '../services/heleketApi';

/**
 * =============================================================
 *  HeleketInvoiceCard — respon gateway kripto Heleket
 * -------------------------------------------------------------
 *  Halaman /deposit/HELEKET hanya menampilkan hasil gateway:
 *  jumlah koin yang HARUS dikirim (angka persis dari invoice),
 *  jaringan, alamat + QR, batas waktu, link halaman pembayaran
 *  Heleket, dan tombol cek status. Nominal Rupiah dipilih di
 *  /deposit; angka kripto di sini berasal dari server, bukan
 *  dihitung browser.
 *
 *  Yang paling sering membuat deposit kripto gagal adalah salah
 *  jaringan dan nominal yang tidak persis, jadi dua hal itu
 *  ditampilkan paling besar dan diulang di langkah pembayaran.
 * ============================================================= */

const STATUS_STYLE: Record<string, { wrap: string; dot: string }> = {
  UNPAID: { wrap: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40', dot: 'bg-amber-500' },
  PENDING: { wrap: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40', dot: 'bg-sky-500' },
  PAID: { wrap: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40', dot: 'bg-emerald-500' },
  CANCELLED: { wrap: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500' },
  FAILED: { wrap: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40', dot: 'bg-rose-500' },
  REFUND: { wrap: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950/40', dot: 'bg-violet-500' },
  EXPIRED: {
    wrap: 'bg-slate-100 text-slate-600 ring-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:ring-slate-700',
    dot: 'bg-slate-400',
  },
};

/** Sisa waktu tunggu dari unix timestamp (detik). */
function sisaWaktu(deadline: number): { text: string; done: boolean } {
  const diff = deadline * 1000 - Date.now();
  if (diff <= 0) return { text: '00:00:00', done: true };
  const total = Math.floor(diff / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { text: `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`, done: false };
}

/** Tombol salin — dipakai untuk alamat, jumlah koin, dan hash transaksi. */
function SalinButton({ value, label, block = false }: { value: string; label: string; block?: boolean }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      /* clipboard ditolak browser — user bisa menyalin manual */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={copy}
      data-salin={label}
      className={`inline-flex items-center gap-1.5 rounded-lg font-bold transition-all active:scale-95 ${
        block ? 'h-9 w-full justify-center text-[12px]' : 'px-2.5 py-1 text-[11px]'
      } ${copied ? 'bg-emerald-500 text-white' : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'}`}
    >
      {copied ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <Copy className="h-3.5 w-3.5" strokeWidth={2.4} />}
      {copied ? 'Tersalin' : label}
    </button>
  );
}

/** Satu baris ringkasan: label kiri, nilai kanan (angka tabular). */
function Baris({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="text-[12px] text-slate-500 dark:text-slate-400">{label}</span>
      <span className={`font-mono text-[12.5px] font-bold tabular-nums ${accent ? 'text-cyan-600' : 'text-slate-900 dark:text-white'}`}>{value}</span>
    </div>
  );
}

export default function HeleketInvoiceCard({
  merchantRef,
  status,
  nominal,
  bonus,
  credit,
  deadline,
  heleket,
  refreshing,
  onRefresh,
  polling,
}: {
  merchantRef: string;
  status: string;
  nominal: number;
  bonus: number;
  credit: number;
  /** Batas akhir pembayaran (unix detik) dari invoice Heleket. */
  deadline: number;
  heleket: HeleketSnapshot | null;
  refreshing: boolean;
  onRefresh: () => void;
  polling: boolean;
}) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const gaya = STATUS_STYLE[status] ?? STATUS_STYLE.UNPAID;
  const selesai = status === 'PAID';
  const terminal = ['CANCELLED', 'FAILED', 'EXPIRED', 'REFUND'].includes(status);
  const tunggu = heleketMenunggu(heleket) && !selesai && !terminal;
  const waktu = deadline ? sisaWaktu(deadline) : { text: '—', done: false };

  const koin = String(heleket?.payer_currency || heleket?.currency || '').toUpperCase();
  const jumlahKoin = formatKoin(heleket?.payer_amount || heleket?.amount_invoice);
  const jaringan = String(heleket?.network || '').toUpperCase();
  const alamat = String(heleket?.address || '');
  const payUrl = String(heleket?.pay_url || '');
  const kurs = Number(heleket?.rate) || 0;
  const hkStatus = String(heleket?.hk_status || '').toLowerCase();
  const kurangBayar = hkStatus === 'wrong_amount' || hkStatus === 'wrong_amount_waiting';
  const ditahanAml = hkStatus === 'locked';
  // QR alamat dari Heleket (data URI); bila belum ada alamat, QR halaman pembayaran.
  const qr = heleket?.address_qr_code || (payUrl ? qrImageUrl(payUrl) : '');
  const qrTeks = alamat ? `Scan untuk mengisi alamat ${koin || 'kripto'} di wallet kamu` : 'Scan untuk membuka halaman pembayaran di HP';

  const langkah = [
    `Buka aplikasi wallet atau exchange kamu, pilih kirim ${koin || 'kripto'}.`,
    alamat
      ? `Salin alamat di bawah atau scan QR-nya. Pastikan jaringannya ${jaringan || 'sesuai invoice'} — salah jaringan membuat koin tidak bisa dipulihkan.`
      : 'Buka halaman pembayaran Heleket, pilih koin dan jaringan yang kamu pakai, lalu ikuti nominal yang muncul di sana.',
    jumlahKoin
      ? `Kirim tepat ${jumlahKoin} ${koin}. Nominal kurang atau lebih membuat pembayaran tertahan.`
      : 'Kirim sesuai nominal yang muncul di halaman pembayaran. Nominal kurang atau lebih membuat pembayaran tertahan.',
  ];

  return (
    <div
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_-34px_rgba(15,23,42,0.55)] dark:border-slate-700 dark:bg-slate-900"
      data-invoice-heleket="true"
    >
      {/* ---------- HEADER ---------- */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500"
            data-ikon-heleket="true"
          >
            <Bitcoin className="h-6 w-6 text-white" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
              <BadgeCheck className="h-3.5 w-3.5 text-cyan-500" strokeWidth={2.6} />
              Respon payment gateway · Heleket
            </p>
            <p className="mt-1 break-all font-mono text-[15px] font-black tracking-tight text-slate-900 dark:text-white">{merchantRef}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">{koin ? `${koin}${jaringan ? ` · ${jaringan}` : ''}` : 'Kripto'}</span>
              <span className="text-slate-300">·</span>
              <span className="font-mono">{heleket?.uuid || 'menunggu uuid invoice'}</span>
              {heleket?.hk_status ? (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono lowercase" data-status-heleket={heleket.hk_status}>
                    {heleket.hk_status}
                  </span>
                </>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ring-1 ${gaya.wrap}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${gaya.dot} ${selesai || terminal ? '' : 'animate-pulse-dot'}`} />
            {heleketLabel(heleket, status)}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            data-cek-status="true"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10.5px] font-bold text-slate-500 transition-colors hover:border-cyan-300 hover:text-cyan-600 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={2.6} />
            {refreshing ? 'Menyinkronkan' : 'Cek status'}
          </button>
        </div>
      </div>

      {/* ---------- WAKTU TUNGGU ---------- */}
      {tunggu ? (
        <div className="px-5 pt-4">
          <div
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 ring-1 ${
              waktu.done ? 'bg-rose-50 ring-rose-200 dark:bg-rose-950/40' : 'bg-slate-50 ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700'
            }`}
            data-tunggu-deposit="true"
          >
            <Clock3 className={`h-4 w-4 shrink-0 ${waktu.done ? 'text-rose-500' : 'text-cyan-500'}`} strokeWidth={2.4} />
            <span className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">
              {waktu.done ? 'Waktu pembayaran habis' : 'Kirim sebelum'}
            </span>
            {!waktu.done ? (
              <span className="ml-auto font-mono text-[17px] font-black tabular-nums tracking-tight text-slate-900 dark:text-white">{waktu.text}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ---------- PERINGATAN KHUSUS ---------- */}
      {tunggu && kurangBayar ? (
        <p
          className="mx-5 mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
          data-kurang-bayar="true"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.4} />
          Jumlah yang masuk kurang dari tagihan. Kirim sisanya ke alamat yang sama sebelum waktu habis supaya invoice dianggap lunas.
        </p>
      ) : null}
      {tunggu && ditahanAml ? (
        <p
          className="mx-5 mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
          data-tahan-aml="true"
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.4} />
          Dana kamu sedang melewati pemeriksaan asal dana (AML) di sisi Heleket. Saldo masuk otomatis begitu pemeriksaan selesai.
        </p>
      ) : null}

      {/* ---------- ISI ---------- */}
      <div className="grid gap-5 px-5 py-5 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
        <div>
          {selesai ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center text-[12.5px] font-semibold leading-relaxed text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40">
              Transaksi kripto terkonfirmasi di jaringan. Saldo sudah masuk ke akun kamu.
            </div>
          ) : terminal ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-[12.5px] leading-relaxed text-slate-500 dark:border-slate-700 dark:bg-slate-800/60">
              Invoice ini tidak aktif lagi. Jangan mengirim kripto ke alamat di invoice lama.
            </div>
          ) : qr || alamat ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              {qr ? (
                <div className="mx-auto w-fit rounded-lg bg-slate-50 p-2 ring-1 ring-slate-100 dark:bg-slate-800/60 dark:ring-slate-800">
                  <img src={qr} alt={`QR ${alamat ? 'alamat' : 'halaman pembayaran'} deposit kripto`} className="h-40 w-40 rounded-md object-contain" data-qr-heleket="true" />
                </div>
              ) : null}
              <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                <QrCode className="h-3.5 w-3.5 text-cyan-500" strokeWidth={2.4} />
                {qrTeks}
              </p>

              {alamat ? (
                <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-400">
                    Alamat {koin || 'kripto'} {jaringan ? `· ${jaringan}` : ''}
                  </p>
                  <p className="mt-1.5 break-all font-mono text-[12px] font-bold leading-relaxed text-slate-900 dark:text-white" data-alamat-heleket="true">
                    {alamat}
                  </p>
                  <div className="mt-2">
                    <SalinButton value={alamat} label="Salin alamat" block />
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center dark:border-slate-600 dark:bg-slate-800/60" data-alamat-kosong="true">
              <p className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                {payUrl
                  ? 'Alamat belum terbentuk di invoice ini. Buka halaman pembayaran Heleket untuk memilih koin dan mendapatkan alamatnya.'
                  : 'Invoice Heleket belum mengirim alamat pembayaran. Tekan Cek status untuk membaca ulang invoice; bila tetap kosong, hubungi admin dengan ID invoice di atas.'}
              </p>
            </div>
          )}

          {payUrl && !selesai && !terminal ? (
            <a
              href={payUrl}
              target="_blank"
              rel="noreferrer noopener"
              data-bayar-heleket="true"
              className="mt-3 flex h-12 w-full flex-col items-center justify-center gap-1 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-[13px] font-black text-white shadow-lg transition-all hover:opacity-95 active:scale-[0.99]"
            >
              <span className="flex items-center gap-2">
                <ExternalLink className="h-4 w-4" strokeWidth={2.6} />
                Buka halaman pembayaran Heleket
              </span>
              {jumlahKoin ? (
                <span className="font-mono text-[10.5px] font-bold opacity-90">
                  {jumlahKoin} {koin}
                  {jaringan ? ` · ${jaringan}` : ''}
                </span>
              ) : null}
            </a>
          ) : null}

          <ol className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
            {langkah.map((teks, index) => (
              <li key={index} className="flex gap-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                <span className="mt-0.5 flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-md bg-slate-900 px-1 text-[9.5px] font-black text-white dark:bg-slate-100 dark:text-slate-900">
                  {index + 1}
                </span>
                <span>{teks}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="min-w-0">
          {/* Jumlah koin yang harus dikirim — angka paling penting di halaman ini. */}
          <div className="rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 px-4 py-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">Kirim tepat</p>
            <p className="mt-1 break-all font-mono text-[26px] font-black leading-none tabular-nums text-white" data-jumlah-koin="true">
              {jumlahKoin ? `${jumlahKoin} ${koin}` : '—'}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Setara {formatRupiah(nominal)}
              {kurs ? ` · kurs server 1 ${heleket?.currency || 'USD'} = ${formatRupiah(kurs)}` : ' · kurs dihitung server'}
            </p>
            {jumlahKoin && !selesai && !terminal ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <SalinButton value={jumlahKoin} label="Salin jumlah" />
                {jaringan ? (
                  <span className="rounded-md bg-white/10 px-2 py-1 font-mono text-[10.5px] font-bold uppercase tracking-wide text-amber-200" data-jaringan-heleket="true">
                    {jaringan}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 px-4 py-1 dark:divide-slate-800 dark:border-slate-700">
            <Baris label="Nominal deposit" value={formatRupiah(nominal)} />
            <Baris label="Bonus deposit 3%" value={`+${formatRupiah(bonus)}`} />
            <Baris label="Saldo masuk" value={formatRupiah(credit)} accent />
            <Baris label="Mata uang tagihan" value={heleket?.currency ? `${heleket.currency} ${heleket.amount_invoice || ''}`.trim() : '—'} />
            {jaringan ? <Baris label="Jaringan" value={jaringan} /> : null}
            {heleket?.payer_rate ? <Baris label={`Kurs 1 ${koin || 'koin'}`} value={heleket.payer_rate} /> : null}
            {heleket?.payment_amount && selesai ? <Baris label="Diterima gateway" value={`${formatKoin(heleket.payment_amount)} ${heleket.payer_currency || koin}`} /> : null}
            {heleket?.txid ? <Baris label="Hash transaksi" value={heleket.txid} /> : null}
          </div>

          {heleket?.txid ? (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span className="min-w-0 truncate font-mono text-[10.5px] text-slate-500 dark:text-slate-400">txid · {heleket.txid}</span>
              <SalinButton value={heleket.txid} label="Salin" />
            </div>
          ) : null}

          {selesai ? (
            <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-[11.5px] font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40">
              <ShieldCheck className="h-4 w-4" strokeWidth={2.4} />
              Status {heleket?.hk_status === 'paid_over' ? 'paid_over' : 'paid'} dari Heleket — saldo telah dikreditkan.
            </p>
          ) : null}

          <p className="mt-2.5 flex items-center gap-1.5 text-[10.5px] font-medium text-slate-400">
            {polling ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Status diperbarui otomatis tiap 15 detik
              </>
            ) : (
              <>
                <XCircle className="h-3 w-3" />
                Pembaruan otomatis dihentikan
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
