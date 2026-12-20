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
export type BaBannerSlot = 'dashboard_after_hero' | 'dashboard_before_reviews' | 'overview_top' | 'upgrade_after_hero';

export interface BaBanner {
  slot: BaBannerSlot;
  page: string;
  label: string;
  description: string;
  installed: boolean;
  active: boolean;
  ambassador_user_id: number | null;
  ambassador_name: string;
  ambassador_username: string | null;
  image_url: string;
  is_data_url: boolean;
  link_url: string;
  alt_text: string;
  version: string;
  updated_at: string | null;
}

export interface BaResignEligibility {
  eligible: boolean;
  min_months: number;
  joined_at: string | null;
  eligible_at: string | null;
  days_remaining: number | null;
}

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

/** Ubah path relatif `brand_ambassador.php?banner_img=...` dari server menjadi URL penuh siap pakai di `<img src>`. */
export function resolveBaBannerUrl(url: string | null | undefined): string {
  const s = (url || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) || s.startsWith('data:image/')) return s;
  if (s.startsWith('/')) return s;
  return `${MAIN_API}/${s.replace(/^\.?\//, '')}`;
}

export const BA_BANNER_SLOT_META: Record<
  BaBannerSlot,
  { page: string; label: string; shortLabel: string; description: string }
> = {
  dashboard_after_hero: {
    page: 'Dashboard',
    label: 'Dashboard — Sebelum Modal Top Service',
    shortLabel: 'Sebelum Top Service',
    description: 'Tampil setelah hero section dan tepat sebelum modal Top Service pada halaman Dashboard.',
  },
  dashboard_before_reviews: {
    page: 'Dashboard',
    label: 'Dashboard — Sebelum Modal Kata Mereka',
    shortLabel: 'Sebelum Kata Mereka',
    description: 'Tampil tepat sebelum bagian ulasan "Apa kata mereka." pada halaman Dashboard.',
  },
  overview_top: {
    page: 'Overview',
    label: 'Overview — Atas Sebelum Grid Statistik',
    shortLabel: 'Atas Sebelum Grid Statistik',
    description:
      'Tampil di bagian atas halaman Overview sebelum grid card data statistik (di mobile menyesuaikan tampilan desktop).',
  },
  upgrade_after_hero: {
    page: 'Upgrade',
    label: 'Upgrade — Setelah Teks Hero',
    shortLabel: 'Setelah Teks Hero',
    description:
      'Tampil tepat setelah teks hero “Jadi reseller, dapatkan harga terbaik” pada halaman Upgrade (/plus).',
  },
};

/** Gambar BA bawaan tanpa background pada Dashboard sebelum modal Top Service. */
export const DEFAULT_BA_DASHBOARD_BANNER: BaBanner = {
  slot: 'dashboard_after_hero',
  page: 'Dashboard',
  label: BA_BANNER_SLOT_META.dashboard_after_hero.label,
  description: BA_BANNER_SLOT_META.dashboard_after_hero.description,
  installed: true,
  active: true,
  ambassador_user_id: null,
  ambassador_name: 'Adela Juliyanti',
  ambassador_username: null,
  image_url: '/images/ba-adela-juliyanti.png',
  is_data_url: false,
  link_url: '',
  alt_text: 'Brand Ambassador Boosteryuk — Adela Juliyanti',
  version: 'default-adela-1',
  updated_at: null,
};

/** Gambar promo Upgrade bawaan yang juga tercatat pada peta penempatan Brand Ambassador. */
export const DEFAULT_BA_UPGRADE_BANNER: BaBanner = {
  slot: 'upgrade_after_hero',
  page: 'Upgrade',
  label: BA_BANNER_SLOT_META.upgrade_after_hero.label,
  description: BA_BANNER_SLOT_META.upgrade_after_hero.description,
  installed: true,
  active: true,
  ambassador_user_id: null,
  ambassador_name: '',
  ambassador_username: null,
  image_url: '/images/upgrade-brand-ambassador.png',
  is_data_url: false,
  link_url: '',
  alt_text: 'Promosi website SMM Panel Boosteryuk untuk reseller',
  version: 'default-upgrade-brand-ambassador-1',
  updated_at: null,
};

export const BA_BANNER_SLOT_ORDER: BaBannerSlot[] = [
  'dashboard_after_hero',
  'dashboard_before_reviews',
  'overview_top',
  'upgrade_after_hero',
];

export const brandAmbassadorApi = {
  status: () =>
    call<{
      is_brand_ambassador?: boolean;
      joined_at?: string | null;
    }>('status'),
  me: (page = 1) =>
    call<{
      summary?: BaSummary;
      resign?: BaResignEligibility;
      banners?: BaBanner[];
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
  resign: () =>
    call<{
      result?: {
        role: string;
        deleted_commissions: number;
        deleted_withdrawals: number;
        deleted_banners: number;
      };
    }>('resign'),
  publicBanners: async (): Promise<BaBanner[]> => {
    try {
      const r = await fetch(`${API}?banners=1`, { cache: 'no-store' });
      const data = (await r.json().catch(() => null)) as { ok?: boolean; banners?: BaBanner[] } | null;
      return data?.ok && Array.isArray(data.banners) ? data.banners : [];
    } catch {
      return [];
    }
  },
  adminList: (status: 'all' | BaWithdrawStatus = 'all') =>
    call<{
      ambassadors?: BaAdminMember[];
      withdrawals?: BaAdminWithdrawal[];
      counts?: BaCounts;
      totals?: BaCounts;
      banners?: BaBanner[];
    }>('admin_list', { status }),
  adminSetWithdrawStatus: (id: number, status: BaWithdrawStatus, filter: 'all' | BaWithdrawStatus = 'all') =>
    call<{
      withdrawal?: BaAdminWithdrawal | null;
      ambassadors?: BaAdminMember[];
      withdrawals?: BaAdminWithdrawal[];
      counts?: BaCounts;
      totals?: BaCounts;
      banners?: BaBanner[];
    }>('admin_withdraw_status', { id, status, filter }),
  adminAddCommission: (d: {
    ambassador_user_id: number;
    service_name: string;
    commission: number;
    trx_created_at: string;
  }) =>
    call<{
      commission?: BaTransaction;
      ambassadors?: BaAdminMember[];
    }>('admin_manual_commission', d),
  adminSaveBanner: (d: {
    slot: BaBannerSlot;
    ambassador_user_id: number | null;
    image_data?: string;
    link_url?: string;
    alt_text?: string;
    active?: boolean;
  }) =>
    call<{
      banner?: BaBanner | null;
      banners?: BaBanner[];
    }>('admin_banner_save', d),
  adminDeleteBanner: (slot: BaBannerSlot) =>
    call<{
      banners?: BaBanner[];
    }>('admin_banner_delete', { slot }),
};

export const BA_WD_MIN = 5000;
export const BA_RESIGN_MIN_MONTHS = 3;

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
