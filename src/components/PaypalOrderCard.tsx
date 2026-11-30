import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Clock3,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { formatRupiah } from '../constants';
import IkonPaypal, { PAYPAL_BRAND } from './IkonPaypal';
import { paypalLabel, paypalMenunggu, type PaypalSnapshot } from '../services/paypalApi';

/**
 * =============================================================
 *  PaypalOrderCard — respon payment gateway PayPal (Orders v2)
 * -------------------------------------------------------------
 *  Halaman slug /deposit/PAYPAL hanya menampilkan hasil gateway:
 *  status order uppercase dari PayPal, link pembayaran (rel
 *  "approve"), rincian deposit dalam Rupiah + tagihan dalam mata
 *  uang PayPal, waktu tunggu, dan tombol cek status.
 *  Tidak ada input nominal di sini — nominal diisi di /deposit.
 * ============================================================= */

const STATUS_STYLE: Record<string, { wrap: string; dot: string }> = {
  UNPAID: { wrap: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/40', dot: 'bg-amber-500' },
  PENDING: { wrap: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/40', dot: 'bg-sky-500' },
  PAID: { wrap: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/40', dot: 'bg-emerald-500' },
  CANCELLED: { wrap: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500' },
  FAILED: { wrap: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/40', dot: 'bg-rose-500' },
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

function Baris({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="text-[12px] text-slate-500 dark:text-slate-400">{label}</span>
      <span className={`font-mono text-[12.5px] font-bold tabular-nums ${accent ? 'text-cyan-600' : 'text-slate-900 dark:text-white'}`}>{value}</span>
    </div>
  );
}

const LANGKAH_PAYPAL = [
  'Klik tombol Selesaikan pembayaran di PayPal — halaman resmi PayPal terbuka di tab baru.',
  'Login ke akun PayPal kamu, periksa nominal, lalu pilih Pay Now.',
  'Kembali ke halaman ini dan tekan Cek status. Saldo masuk otomatis setelah status COMPLETED.',
];

export default function PaypalOrderCard({
  merchantRef,
  status,
  nominal,
  bonus,
  credit,
  deadline,
  paypal,
  refreshing,
  onRefresh,
  polling,
}: {
  merchantRef: string;
  status: string;
  nominal: number;
  bonus: number;
  credit: number;
  deadline: number;
  paypal: PaypalSnapshot | null;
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
  const tunggu = paypalMenunggu(paypal) && !selesai && !terminal;
  const waktu = deadline ? sisaWaktu(deadline) : { text: '—', done: false };
  const approveUrl = paypal?.approve_url || '';
  const kurs = paypal?.rate || 0;
  const tagihan = paypal && paypal.value ? `${paypal.currency_code} ${paypal.value}` : '—';

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_-34px_rgba(15,23,42,0.55)] dark:border-slate-700 dark:bg-slate-900" data-invoice-paypal="true">
      {/* ---------- HEADER ---------- */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ background: `linear-gradient(135deg, ${PAYPAL_BRAND.navy} 0%, ${PAYPAL_BRAND.blue} 130%)` }}
            data-ikon-paypal="true"
          >
            <IkonPaypal className="h-6 w-6 text-white" />
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-400">
              <BadgeCheck className="h-3.5 w-3.5 text-cyan-500" strokeWidth={2.6} />
              Respon payment gateway · PayPal
            </p>
            <p className="mt-1 break-all font-mono text-[15px] font-black tracking-tight text-slate-900 dark:text-white">{merchantRef}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-200">PayPal</span>
              <span className="text-slate-300">·</span>
              <span className="font-mono">{paypal?.order_id || 'menunggu order id'}</span>
              {paypal?.pp_status ? (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono uppercase" data-status-paypal={paypal.pp_status}>{paypal.pp_status}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ring-1 ${gaya.wrap}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${gaya.dot} ${selesai || terminal ? '' : 'animate-pulse-dot'}`} />
            {paypalLabel(paypal, status)}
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
              {waktu.done ? 'Waktu pembayaran habis' : 'Waktu tunggu · bayar sebelum'}
            </span>
            {!waktu.done ? <span className="ml-auto font-mono text-[17px] font-black tabular-nums tracking-tight text-slate-900 dark:text-white">{waktu.text}</span> : null}
          </div>
        </div>
      ) : null}

      {/* ---------- ISI ---------- */}
      <div className="grid gap-5 px-5 py-5 lg:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
        <div>
          {selesai ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center text-[12.5px] font-semibold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40">
              Pembayaran PayPal terverifikasi. Saldo sudah dikreditkan ke akun kamu.
            </div>
          ) : terminal ? (
            <div className="rounded-xl border p-5 text-center text-[12.5px] text-slate-500 dark:border-slate-700">
              Invoice tidak aktif. Jangan menyelesaikan order PayPal yang lama.
            </div>
          ) : approveUrl ? (
            <a
              href={approveUrl}
              target="_blank"
              rel="noreferrer noopener"
              data-bayar-paypal="true"
              className="flex h-12 w-full flex-col items-center justify-center gap-1 rounded-xl text-[13px] font-black text-white shadow-lg transition-all hover:opacity-95 active:scale-[0.99]"
              style={{ background: `linear-gradient(135deg, ${PAYPAL_BRAND.navy} 0%, ${PAYPAL_BRAND.blue} 130%)` }}
            >
              <span className="flex items-center gap-2">
                <IkonPaypal className="h-4 w-4" />
                Selesaikan pembayaran di PayPal
              </span>
              <span className="flex items-center gap-1 text-[10px] font-bold opacity-90">
                <ExternalLink className="h-3 w-3" strokeWidth={2.6} />
                {tagihan}
              </span>
            </a>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center dark:border-slate-600 dark:bg-slate-800/60" data-link-paypal-kosong="true">
              <p className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                {paypal?.order_id
                  ? `PayPal belum mengirim link pembayaran untuk order ${paypal.order_id}. Tekan Cek status untuk membaca ulang order; bila tetap kosong, hubungi admin dengan ID invoice di atas.`
                  : 'Order PayPal belum tercatat di server. Tekan Cek status; bila tetap kosong, batalkan deposit setelah 10 menit lalu buat deposit baru, atau hubungi admin dengan ID invoice di atas.'}
              </p>
            </div>
          )}

          <ol className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
            {LANGKAH_PAYPAL.map((langkah, index) => (
              <li key={index} className="flex gap-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                <span className="mt-0.5 flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-md bg-slate-900 px-1 text-[9.5px] font-black text-white">{index + 1}</span>
                <span>{langkah}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="min-w-0">
          <div className="rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 px-4 py-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-cyan-300">Tagihan PayPal</p>
            <p className="mt-1 font-mono text-[28px] font-black leading-none tabular-nums text-white">{tagihan}</p>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Setara {formatRupiah(nominal)}
              {kurs ? ` · kurs 1 ${paypal?.currency_code || 'USD'} = ${formatRupiah(kurs)}` : ' · kurs dihitung server'}
            </p>
          </div>

          <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 px-4 py-1 dark:divide-slate-800 dark:border-slate-700">
            <Baris label="Nominal deposit" value={formatRupiah(nominal)} />
            <Baris label="Bonus deposit 3%" value={`+${formatRupiah(bonus)}`} />
            <Baris label="Saldo masuk" value={formatRupiah(credit)} accent />
            <Baris label="Mata uang PayPal" value={paypal?.currency_code || '—'} />
            <Baris label="Intent" value={paypal?.intent || 'CAPTURE'} />
            {paypal?.capture_id ? <Baris label="Capture ID" value={paypal.capture_id} /> : null}
            {paypal?.payer_email ? <Baris label="Akun PayPal" value={paypal.payer_email} /> : null}
          </div>

          {selesai ? (
            <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-[11.5px] font-bold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/40">
              <ShieldCheck className="h-4 w-4" strokeWidth={2.4} />
              Status COMPLETED dari PayPal — saldo telah dikreditkan.
            </p>
          ) : null}

          <p className="mt-2.5 flex items-center gap-1.5 text-[10.5px] font-medium text-slate-400 dark:text-slate-400">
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

          {paypal?.debug_id ? (
            <p className="mt-2 text-[10.5px] text-slate-400 dark:text-slate-400">
              Laporan gateway terakhir · debug_id <span className="font-mono">{paypal.debug_id}</span>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
