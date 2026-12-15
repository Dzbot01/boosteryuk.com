// API belum diaktifkan di produksi; jangan sambungkan halaman sebelum ledger siap.
import { MAIN_API } from '../lib/apiBase';

export type AmbassadorTransaction = { date: string; service_name: string; price: string; commission: string };
export type AmbassadorDashboard = { income: string; available: string; reserved: string; paid: string; transactions: AmbassadorTransaction[]; has_more: boolean };
export type AmbassadorMember = { id: number; name: string; email: string; joined_at: string; income: string };
export type AmbassadorWithdraw = { id: number; user_id: number; name: string; email: string; account_number: string; amount: string; status: 'proses' | 'sukses'; can_complete: boolean; created_at: string; completed_at: string | null };
export type AmbassadorAdminDashboard = { members: AmbassadorMember[]; members_has_more: boolean; withdrawals: AmbassadorWithdraw[]; withdrawals_has_more: boolean };
export type Result<T> = ({ ok: true; message?: string } & T) | { ok: false; message: string; definitive: boolean };

async function call<T>(action: string, body: Record<string, unknown> = {}): Promise<Result<T>> {
  try {
    const token = localStorage.getItem('token') || '';
    const response = await fetch(`${MAIN_API}/brand_ambassador.php`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ ...body, action, token }),
    });
    const result = await response.json().catch(() => null);
    if (response.ok && result?.ok === true) return result as Result<T>;
    return { ok: false, message: typeof result?.message === 'string' ? result.message : 'Permintaan belum dapat diproses.', definitive: !!result && [400, 401, 403].includes(response.status) };
  } catch {
    return { ok: false, message: 'Koneksi terputus. Silakan coba lagi.', definitive: false };
  }
}

export const brandAmbassadorApi = {
  dashboard: (page: number) => call<AmbassadorDashboard>('dashboard', { page }),
  withdraw: async (account_number: string, amount: string, request_key: string): Promise<Result<{ id: number }>> => {
    const result = await call<{ id: number }>('withdraw', { account_number, amount, request_key });
    if (result.ok && (!Number.isSafeInteger(result.id) || result.id < 1)) return { ok: false, definitive: false, message: 'Hasil withdraw belum dapat dipastikan.' };
    return result;
  },
  adminDashboard: (member_page: number, withdraw_page: number) => call<AmbassadorAdminDashboard>('admin_dashboard', { member_page, withdraw_page }),
  adminComplete: (id: number) => call<{ changed: boolean }>('admin_complete', { id }),
};

/** Format desimal server tanpa mengubah nilai menjadi floating point. */
export function baRupiah(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(value);
  if (!match) return '—';
  const fraction = (match[3] || '').replace(/0+$/, '');
  return `${match[1] ? '-' : ''}Rp${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${fraction ? `,${fraction}` : ''}`;
}

export function baDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
