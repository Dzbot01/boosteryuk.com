import { MAIN_API } from '../lib/apiBase';
import { DepositError, type DepositInvoice } from './depositApi';

/**
 * =============================================================
 *  paypalApi — klien deposit PayPal (Orders v2)
 * -------------------------------------------------------------
 *  Browser TIDAK pernah memegang client_id/secret PayPal. Semua
 *  panggilan OAuth2 (POST /v1/oauth2/token, grant_type
 *  client_credentials) dan Orders v2 dilakukan php-api/paypal.php
 *  di server; endpoint itu memakai amplop respon yang sama dengan
 *  deposit.php sehingga invoice PayPal tersimpan di tabel
 *  deposit_invoices (method = PAYPAL) dan ikut tampil di riwayat.
 *
 *  Aksi yang tersedia:
 *   • create  → buat order (intent CAPTURE) + reservasi invoice
 *   • detail  → baca invoice tersimpan (tanpa memanggil PayPal)
 *   • status  → GET order / capture bila sudah APPROVED
 *   • cancel  → batalkan lokal setelah jendela 10 menit
 *
 *  Status PayPal selalu uppercase: CREATED, SAVED, APPROVED,
 *  VOIDED, COMPLETED, PAYER_ACTION_REQUIRED (order) dan PENDING,
 *  COMPLETED, DECLINED, VOIDED (capture).
 * ============================================================= */

export type PaypalOrderStatus =
  | 'CREATED'
  | 'SAVED'
  | 'APPROVED'
  | 'VOIDED'
  | 'COMPLETED'
  | 'PAYER_ACTION_REQUIRED';

export type PaypalCaptureStatus = 'COMPLETED' | 'PENDING' | 'DECLINED' | 'VOIDED';

/** Snapshot Orders v2 yang disimpan server pada invoice deposit. */
export interface PaypalSnapshot {
  order_id: string | null;
  /** Status order versi PayPal (uppercase). */
  pp_status: string;
  intent: string;
  currency_code: string;
  /** Nominal dalam mata uang PayPal, string desimal (mis. "3.13"). */
  value: string;
  /** Kurs server: 1 currency_code = rate Rupiah. */
  rate: number;
  approve_url: string | null;
  capture_id: string | null;
  capture_status: string | null;
  payer_email: string | null;
  payer_id?: string | null;
  /** Biaya sisi merchant dari seller_receivable_breakdown.paypal_fee. */
  paypal_fee?: string | null;
  /** debug_id dari respon error PayPal — dipakai admin saat melapor. */
  debug_id: string | null;
  updated_time: number;
}

export interface PaypalResponse {
  ok: boolean;
  message?: string;
  invoice?: DepositInvoice | null;
  server_time?: number;
  paypal?: PaypalSnapshot | null;
}

/** Status PayPal yang masih menunggu tindakan user. */
export const paypalMenunggu = (snapshot: PaypalSnapshot | null | undefined): boolean =>
  !!snapshot && ['CREATED', 'SAVED', 'APPROVED', 'PAYER_ACTION_REQUIRED', 'PENDING'].includes(snapshot.pp_status);

/** Label status untuk tampilan (tetap memakai kata asli PayPal agar mudah dicocokkan). */
export function paypalLabel(snapshot: PaypalSnapshot | null | undefined, statusInvoice: string): string {
  if (statusInvoice === 'PAID') return 'Pembayaran selesai';
  if (statusInvoice === 'CANCELLED') return 'Dibatalkan';
  if (statusInvoice === 'EXPIRED') return 'Kedaluwarsa';
  if (statusInvoice === 'FAILED') return 'Gagal';
  const pp = snapshot?.pp_status || '';
  if (pp === 'COMPLETED') return 'Pembayaran selesai';
  if (pp === 'APPROVED') return 'Menunggu capture';
  if (pp === 'PAYER_ACTION_REQUIRED') return 'Perlu tindakan di PayPal';
  if (pp === 'VOIDED') return 'Order tidak aktif';
  return 'Menunggu pembayaran di PayPal';
}

export async function paypalCall(
  action: 'create' | 'detail' | 'status' | 'cancel',
  body: Record<string, unknown> = {},
): Promise<PaypalResponse> {
  let token = '';
  try {
    token = localStorage.getItem('token') || '';
  } catch {
    /* token dibaca server; tanpa token permintaan ditolak 401 */
  }
  const response = await fetch(`${MAIN_API}/paypal.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ ...body, action, token }),
  });
  const data = (await response.json().catch(() => null)) as PaypalResponse | null;
  if (!data) throw new Error('API PayPal tidak merespons JSON. Coba lagi atau hubungi admin.');
  if (!response.ok || !data.ok) throw new DepositError(data);
  return data;
}

/**
 * Info konfigurasi PayPal dari server (action `ping` — tanpa token).
 * Dipakai halaman deposit agar input nominal bisa berformat DOLAR (USD)
 * khusus metode PayPal: kurs yang dipakai adalah kurs SERVER, sehingga
 * angka yang dikirim tetap Rupiah dan tagihan final tidak bergeser.
 */
export interface PaypalPing {
  ok: boolean;
  /** PayPal sudah dikonfigurasi (client_id/secret atau worker aktif). */
  active?: boolean;
  mode?: 'sandbox' | 'live' | string;
  currency?: string;
  /** Kurs server: 1 USD = idr_rate Rupiah. */
  idr_rate?: number;
  min_amount?: number;
  max_amount?: number;
  message?: string;
}

export async function paypalPing(): Promise<PaypalPing> {
  const response = await fetch(`${MAIN_API}/paypal.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ action: 'ping' }),
  });
  const data = (await response.json().catch(() => null)) as PaypalPing | null;
  if (!data || !data.ok) throw new Error('Info kurs PayPal belum tersedia.');
  return data;
}

/** Transaction yang juga membawa snapshot PayPal (di_view versi lama). */
type TransactionPaypal = (NonNullable<DepositInvoice['transaction']> & { paypal?: PaypalSnapshot | null }) | null;

/**
 * Snapshot PayPal sebuah invoice, dari mana pun server mengirimnya:
 *  1. kunci `paypal` (pp_view / di_view versi baru),
 *  2. `transaction.paypal` (di_view lama menggabung seluruh invoice_json),
 *  3. disusun dari `reference` + `transaction.pay_url` bila keduanya kosong.
 *
 * Tanpa fallback ini halaman /deposit/PAYPAL menampilkan "Link pembayaran belum
 * dikirim gateway" padahal order-nya sudah dibuat — gejala yang muncul bila
 * file server belum semuanya diperbarui.
 */
export function snapshotPaypal(invoice: DepositInvoice | null): PaypalSnapshot | null {
  if (!invoice) return null;
  const transaction = invoice.transaction as TransactionPaypal;
  const link = transaction?.pay_url || transaction?.checkout_url || '';
  const dasar = invoice.paypal ?? transaction?.paypal ?? null;
  if (dasar) return dasar.approve_url || !link ? dasar : { ...dasar, approve_url: link };
  if (!link && !invoice.reference) return null;
  return {
    order_id: invoice.reference || null,
    pp_status: invoice.status === 'PAID' ? 'COMPLETED' : 'CREATED',
    intent: 'CAPTURE',
    currency_code: '',
    value: '',
    rate: 0,
    approve_url: link || null,
    capture_id: null,
    capture_status: null,
    payer_email: null,
    debug_id: null,
    updated_time: 0,
  };
}

/** Link pembayaran PayPal (payer-action / approve) dari invoice mana pun. */
export function linkBayarPaypal(invoice: DepositInvoice | null): string {
  return snapshotPaypal(invoice)?.approve_url || '';
}
