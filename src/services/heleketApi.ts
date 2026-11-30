import { MAIN_API } from '../lib/apiBase';
import { DepositError, type DepositInvoice } from './depositApi';

/**
 * =============================================================
 *  heleketApi — klien deposit kripto (Heleket)
 * -------------------------------------------------------------
 *  Browser TIDAK pernah memegang merchant UUID / API key Heleket.
 *  Signature md5(base64_encode(body) . api_key) dan semua panggilan
 *  ke api.heleket.hk dilakukan php-api/heleket.php di server;
 *  endpoint itu memakai amplop respon yang sama dengan deposit.php
 *  dan paypal.php sehingga invoice kripto tersimpan di tabel
 *  deposit_invoices (method = HELEKET) dan ikut tampil di riwayat.
 *
 *  Aksi yang tersedia:
 *   • ping    → konfigurasi + kurs server (tanpa token)
 *   • create  → buat invoice kripto + reservasi deposit
 *   • detail  → baca invoice tersimpan (tanpa memanggil Heleket)
 *   • status  → baca ulang invoice dari Heleket, saldo masuk bila paid
 *   • cancel  → batalkan lokal setelah jendela 10 menit
 *
 *  Status Heleket selalu lowercase: check, process, confirm_check,
 *  wrong_amount, wrong_amount_waiting, paid, paid_over, fail, cancel,
 *  system_fail, refund_process, refund_fail, refund_paid, locked.
 *  Webhook masuk lewat Worker (/api/heleket-webhook) dan hanya
 *  dipakai sebagai pemicu — angka yang dipercaya tetap hasil baca
 *  ulang invoice dari Heleket di server.
 * ============================================================= */

/** Snapshot invoice Heleket yang disimpan server pada invoice deposit. */
export interface HeleketSnapshot {
  /** uuid invoice di Heleket (disimpan sebagai `reference` deposit). */
  uuid: string;
  /** order_id = merchant_ref deposit kita. */
  order_id: string;
  /** payment_status asli dari Heleket (lowercase). */
  hk_status: string;
  /** Invoice sudah final: tidak bisa dibayar lagi (lunas atau kedaluwarsa). */
  is_final: boolean;
  /** Mata uang tagihan (mis. USD). */
  currency: string;
  /** Nominal tagihan dalam `currency`. */
  amount_invoice: string;
  /** Koin yang dibayar user (mis. USDT); kosong bila user memilih sendiri. */
  payer_currency: string;
  /** Jumlah koin yang HARUS dikirim (sudah termasuk potongan/diskon). */
  payer_amount: string;
  /** Kurs koin saat invoice dibuat. */
  payer_rate: string;
  /** Jaringan blockchain (mis. TRON, BSC, ETH, BTC). */
  network: string;
  /** Alamat tujuan pengiriman koin. */
  address: string;
  /** QR alamat berupa data URI (bisa kosong). */
  address_qr_code: string;
  /** Halaman pembayaran Heleket (memilih koin, melihat QR + nominal). */
  pay_url: string;
  /** Nominal yang benar-benar masuk (bila sudah dibayar). */
  payment_amount: string;
  payment_amount_usd: string;
  /** Nominal yang diterima merchant setelah komisi Heleket. */
  merchant_amount: string;
  commission: string;
  /** Hash transaksi di blockchain (kosong bila belum/pembayaran p2p). */
  txid: string;
  /** Alamat pengirim. */
  from: string;
  /** Batas akhir pembayaran (unix detik). */
  expired_at: number;
  /** Kurs server: 1 `currency` = rate Rupiah. */
  rate: number;
  updated_time: number;
}

export interface HeleketResponse {
  ok: boolean;
  message?: string;
  invoice?: DepositInvoice | null;
  server_time?: number;
  heleket?: HeleketSnapshot | null;
}

/** Label status Heleket untuk tampilan — kata yang dipahami user, bukan kode mentah. */
const LABEL_STATUS: Record<string, string> = {
  check: 'Menunggu pembayaran',
  process: 'Transaksi sedang diproses',
  confirm_check: 'Menunggu konfirmasi jaringan',
  wrong_amount: 'Nominal yang masuk belum pas',
  wrong_amount_waiting: 'Nominal kurang — masih bisa ditambah',
  paid: 'Pembayaran diterima',
  paid_over: 'Pembayaran diterima',
  fail: 'Pembayaran gagal',
  system_fail: 'Pembayaran gagal di sisi gateway',
  cancel: 'Invoice kedaluwarsa',
  refund_process: 'Pengembalian dana diproses',
  refund_fail: 'Pengembalian dana gagal',
  refund_paid: 'Dana dikembalikan',
  locked: 'Ditahan pemeriksaan AML',
};

/** Status yang berarti uang masih mungkin masuk (belum final). */
const STATUS_MENUNGGU = ['check', 'process', 'confirm_check', 'wrong_amount', 'wrong_amount_waiting', 'locked'];

/** Invoice masih menunggu kiriman kripto. */
export const heleketMenunggu = (snapshot: HeleketSnapshot | null | undefined): boolean =>
  !!snapshot && !snapshot.is_final && STATUS_MENUNGGU.includes(String(snapshot.hk_status).toLowerCase());

/** Label gabungan: status deposit aplikasi menang, lalu status Heleket. */
export function heleketLabel(snapshot: HeleketSnapshot | null | undefined, statusInvoice: string): string {
  if (statusInvoice === 'PAID') return 'Pembayaran diterima';
  if (statusInvoice === 'CANCELLED') return 'Dibatalkan';
  if (statusInvoice === 'EXPIRED') return 'Kedaluwarsa';
  if (statusInvoice === 'FAILED') return 'Gagal';
  if (statusInvoice === 'REFUND') return 'Dana dikembalikan';
  const hk = String(snapshot?.hk_status || '').toLowerCase();
  return LABEL_STATUS[hk] || 'Menunggu pembayaran';
}

/**
 * Angka koin yang enak dibaca: desimal berlebih dibuang tanpa menghilangkan
 * presisi yang benar-benar berarti (mis. "254.92000000" → "254.92").
 */
export function formatKoin(nilai: string | number | null | undefined, maksimum = 8): string {
  const angka = Number(nilai);
  if (!Number.isFinite(angka) || angka <= 0) return '';
  const presisi = Math.min(maksimum, Math.max(2, angka < 1 ? 8 : 6));
  return angka
    .toFixed(presisi)
    .replace(/0+$/, '')
    .replace(/\.$/, '');
}

export async function heleketCall(
  action: 'create' | 'detail' | 'status' | 'cancel',
  body: Record<string, unknown> = {},
): Promise<HeleketResponse> {
  let token = '';
  try {
    token = localStorage.getItem('token') || '';
  } catch {
    /* token dibaca server; tanpa token permintaan ditolak 401 */
  }
  const response = await fetch(`${MAIN_API}/heleket.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ ...body, action, token }),
  });
  const data = (await response.json().catch(() => null)) as HeleketResponse | null;
  if (!data) throw new Error('API deposit kripto tidak merespons JSON. Coba lagi atau hubungi admin.');
  if (!response.ok || !data.ok) throw new DepositError(data);
  return data;
}

/**
 * Info konfigurasi Heleket dari server (action `ping` — tanpa token).
 * Dipakai halaman deposit untuk menampilkan kurs server, koin/jaringan default,
 * dan batas nominal sebelum user mengetik angka.
 */
export interface HeleketPing {
  ok: boolean;
  active?: boolean;
  currency?: string;
  to_currency?: string;
  network?: string;
  /** Kurs server: 1 `currency` = idr_rate Rupiah. */
  idr_rate?: number;
  lifetime?: number;
  min_amount?: number;
  max_amount?: number;
  /**
   * IP keluar server (diagnostik). Heleket membatasi API per IP: bila create
   * invoice dibalas 403 "You are restricted to access the site.", IP inilah
   * yang perlu didaftarkan ke API allowlist merchant di dashboard Heleket.
   */
  server_ip?: string;
  message?: string;
}

export async function heleketPing(): Promise<HeleketPing> {
  const response = await fetch(`${MAIN_API}/heleket.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ action: 'ping' }),
  });
  const data = (await response.json().catch(() => null)) as HeleketPing | null;
  if (!data || !data.ok) throw new Error('Info deposit kripto belum tersedia.');
  return data;
}

/** Transaction yang juga membawa snapshot Heleket (di_view versi lama). */
type TransactionHeleket = (NonNullable<DepositInvoice['transaction']> & { heleket?: HeleketSnapshot | null }) | null;

/**
 * Snapshot Heleket sebuah invoice, dari mana pun server mengirimnya:
 *  1. kunci `heleket` (hk_view / di_view versi baru),
 *  2. `transaction.heleket` (di_view lama menggabung seluruh invoice_json),
 *  3. disusun dari `reference` + `transaction.pay_url` bila keduanya kosong.
 *
 * Fallback terakhir menjaga halaman /deposit/HELEKET tetap menampilkan sesuatu
 * yang berguna walau file server belum semuanya diperbarui.
 */
export function snapshotHeleket(invoice: DepositInvoice | null): HeleketSnapshot | null {
  if (!invoice) return null;
  const transaction = invoice.transaction as TransactionHeleket;
  const link = transaction?.pay_url || transaction?.checkout_url || '';
  const dasar = invoice.heleket ?? transaction?.heleket ?? null;
  if (dasar) return dasar.pay_url || !link ? dasar : { ...dasar, pay_url: link };
  if (!link && !invoice.reference) return null;
  return {
    uuid: invoice.reference || '',
    order_id: invoice.merchant_ref,
    hk_status: invoice.status === 'PAID' ? 'paid' : 'check',
    is_final: invoice.status === 'PAID' || ['CANCELLED', 'EXPIRED', 'FAILED', 'REFUND'].includes(invoice.status),
    currency: '',
    amount_invoice: '',
    payer_currency: '',
    payer_amount: '',
    payer_rate: '',
    network: '',
    address: '',
    address_qr_code: '',
    pay_url: link,
    payment_amount: '',
    payment_amount_usd: '',
    merchant_amount: '',
    commission: '',
    txid: '',
    from: '',
    expired_at: transaction?.expired_time || 0,
    rate: 0,
    updated_time: 0,
  };
}

/** Link halaman pembayaran Heleket dari invoice mana pun. */
export function linkBayarHeleket(invoice: DepositInvoice | null): string {
  return snapshotHeleket(invoice)?.pay_url || '';
}
