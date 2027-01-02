// Jasa Rekber — php-api/rekber.php
import { MAIN_API } from '../lib/apiBase';

const API = `${MAIN_API}/rekber.php`;
const token = () => {
  try { return localStorage.getItem('token') || ''; } catch { return ''; }
};

type Res<T> = T & { ok: boolean; message?: string };

async function post<T>(action: string, body: Record<string, unknown> = {}): Promise<Res<T>> {
  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token(), action, ...body }),
    });
    return ((await r.json().catch(() => null)) || { ok: false, message: `Server membalas HTTP ${r.status}.` }) as Res<T>;
  } catch {
    return { ok: false, message: 'Gagal menghubungi server.' } as Res<T>;
  }
}

export interface RekberMessage {
  id: number;
  user_id: number | null;
  sender_name: string;
  kind: 'user' | 'system' | 'payment';
  body: string;
  meta: {
    type?: string;
    invite_token?: string;
    invite_path?: string;
    invite_role?: string;
    invite_label?: string;
    checkout_url?: string;
    reference?: string;
    merchant_ref?: string;
    amount?: number;
    decision?: 'done' | 'batal';
  } | null;
  created_at: string;
}

export interface RekberMember {
  user_id: number;
  role: 'creator' | 'penjual' | 'pembeli' | 'admin';
  name: string;
  joined_at: string;
}

export interface RekberRoom {
  id: string;
  creator_user_id: number;
  creator_role: 'penjual' | 'pembeli';
  invite_role: 'penjual' | 'pembeli';
  invite_label: string;
  seller_name: string;
  buyer_name: string;
  item_name: string;
  item_price: number;
  with_meterai: boolean;
  service_fee: number;
  meterai_fee: number;
  total_fee: number;
  /** Harga total = harga barang + biaya jasa/fee admin (+ e-Meterai). */
  total_amount: number;
  status: string;
  invite_token: string;
  invite_path: string;
  invite_expires_at: string | null;
  invite_valid: boolean;
  ready_at: string | null;
  ready_pending: boolean;
  admin_user_id: number | null;
  payment_merchant_ref: string | null;
  payment_reference: string | null;
  payment_amount: number | null;
  payment_method: string | null;
  payment_status: 'belum' | 'unpaid' | 'paid';
  payment_checkout_url: string | null;
  payment_qr_url: string | null;
  payment_qr_string: string | null;
  payment_pay_code: string | null;
  paid_at: string | null;
  created_at: string;
  members: RekberMember[];
  member_count: number;
  all_joined: boolean;
  viewer_role: string | null;
  is_creator: boolean;
  is_admin_user: boolean;
  can_ready: boolean;
  can_payment: boolean;
  buyer_decision: '' | 'done' | 'batal';
  can_buyer_decision: boolean;
  can_create_document: boolean;
  document_ready: boolean;
  document_created_at: string | null;
  messages: RekberMessage[];
  server_time?: number;
  segera_bergabung?: boolean;
  tooltip?: string | null;
}

export const rekberApi = {
  create: (data: { seller_name: string; buyer_name: string; item_name: string; item_price: number; with_meterai: boolean; peran: 'penjual' | 'pembeli' }) =>
    post<{ room?: RekberRoom }>('create', data),
  room: (id: string, after_id = 0) => post<{ room?: RekberRoom }>('room', { id, after_id }),
  join: (invite_token: string, peran: 'penjual' | 'pembeli' = 'pembeli') =>
    post<{ room?: RekberRoom }>('join', { invite_token, peran }),
  send: (id: string, body: string) => post<{ room?: RekberRoom }>('send', { id, body }),
  ready: (id: string) => post<{ room?: RekberRoom; email_sent?: boolean }>('ready', { id }),
  adminList: () => post<{ rooms?: RekberRoom[] }>('admin_list'),
  adminJoin: (id: string) => post<{ room?: RekberRoom }>('admin_join', { id }),
  myRooms: () => post<{ rooms?: RekberRoom[] }>('my_rooms'),
  bubarkan: (id: string) => post<{ deleted?: string }>('bubarkan', { id }),
  payment: (id: string) => post<{ room?: RekberRoom }>('payment', { id }),
  paymentStatus: (id: string) => post<{ room?: RekberRoom }>('payment_status', { id }),
  buyerDecision: (id: string, keputusan: 'done' | 'batal') =>
    post<{ room?: RekberRoom }>('buyer_decision', { id, keputusan }),
  createDocument: (id: string) =>
    post<{ room?: RekberRoom; filename?: string; pdf_base64?: string; emeterai_status?: string | null; emeterai_serial_number?: string | null; emeterai_error?: string }>('create_document', { id }),
};

export const REKBER_METERAI_FEE = 15000;

/** Biaya jasa dari harga barang: Rp10.000 → Rp3.000; Rp50.000+ → Rp5.000; Rp1.000.000+ → Rp15.000. */
export function rekberServiceFee(price: number): number {
  if (price >= 1000000) return 15000;
  if (price >= 50000) return 5000;
  return 3000;
}

export const rekberMeteraiRequired = (price: number) => price >= 1000000;

export const rupiah = (n: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n) || 0);

/** Harga total yang dibayar = harga barang + biaya jasa/fee admin (+ e-Meterai bila ada). */
export const rekberTotalAmount = (price: number, withMeterai: boolean) =>
  (Number(price) || 0) + rekberServiceFee(Number(price) || 0) + (withMeterai ? REKBER_METERAI_FEE : 0);
