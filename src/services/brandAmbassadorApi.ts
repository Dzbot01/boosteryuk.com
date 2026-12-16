// API Brand Ambassador (php-api/brand_ambassador.php): khusus root domain.
import { MAIN_API } from '../lib/apiBase';

const API = `${MAIN_API}/brand_ambassador.php`;
const token = () => {
  try {
    return localStorage.getItem('token') || '';
  } catch {
    return '';
  }
};

type Res<T> = T & { ok: boolean; message?: string };

async function call<T>(action: string, body: Record<string, unknown> = {}): Promise<Res<T>> {
  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ token: token(), action, ...body }),
    });
    return ((await r.json().catch(() => null)) || { ok: false, message: `Server membalas HTTP ${r.status}.` }) as Res<T>;
  } catch {
    return { ok: false, message: 'Gagal menghubungi server.' } as Res<T>;
  }
}

export type BaWithdrawStatus = 'proses' | 'sukses';

export interface BaSummary {
  joined_at: string | null;
  total_earned: number;
  withdrawn_proses: number;
  withdrawn_sukses: number;
  proses_count: number;
  available: number;
  total_transactions: number;
  commission_rate: number;
  min_withdraw: number;
}

export interface BaTransaction {
  id: number;
  created_at: string | null;
  service_name: string;
  price: number;
  commission: number;
}

export interface BaWithdrawal {
  id: number;
  user_id: number;
  method: string;
  method_label: string;
  account_number: string;
  account_name: string;
  amount: number;
  status: BaWithdrawStatus;
  created_at: string | null;
  processed_at: string | null;
}

export interface BaAdminMember {
  id: number;
  name: string;
  username: string | null;
  email: string;
  joined_at: string | null;
  total_earned: number;
  withdrawn_proses: number;
  withdrawn_sukses: number;
  available: number;
  total_transactions: number;
}

export interface BaAdminWithdrawal extends BaWithdrawal {
  user_name: string | null;
  username: string | null;
  user_email: string | null;
}

export interface BaCounts {
  proses: number;
  sukses: number;
}

export const brandAmbassadorApi = {
  me: (page = 1) =>
    call<{
      summary?: BaSummary;
      transactions?: BaTransaction[];
      withdrawals?: BaWithdrawal[];
      total?: number;
      page?: number;
      per_page?: number;
    }>('me', { page }),
  withdraw: (d: { method: 'dana'; account_number: string; account_name?: string; amount: number }) =>
    call<{
      withdrawal?: BaWithdrawal;
      summary?: BaSummary;
      withdrawals?: BaWithdrawal[];
    }>('withdraw', d),
  adminList: (status: 'all' | BaWithdrawStatus = 'all') =>
    call<{
      ambassadors?: BaAdminMember[];
      withdrawals?: BaAdminWithdrawal[];
      counts?: BaCounts;
      totals?: BaCounts;
    }>('admin_list', { status }),
  adminSetWithdrawStatus: (id: number, status: BaWithdrawStatus, filter: 'all' | BaWithdrawStatus = 'all') =>
    call<{
      withdrawal?: BaAdminWithdrawal | null;
      ambassadors?: BaAdminMember[];
      withdrawals?: BaAdminWithdrawal[];
      counts?: BaCounts;
      totals?: BaCounts;
    }>('admin_withdraw_status', { id, status, filter }),
};

export const BA_WD_MIN = 5000;

export const rupiahBa = (n: number | null | undefined) => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  const hasDecimal = Math.abs(v - Math.round(v)) >= 0.005;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: hasDecimal ? 2 : 0,
    maximumFractionDigits: hasDecimal ? 2 : 0,
  }).format(v);
};

export const formatWaktuBa = (s: string | null | undefined) => {
  if (!s) return '—';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return s;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
};
