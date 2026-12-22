/**
 * Klien hadiah check-in harian (widget GIF pojok kanan bawah).
 *
 * Backend utama: php-api/gift_checkin.php di /api (hosting PHP production).
 * Fallback bila endpoint PHP belum terpasang: Edge Function Supabase `gift-checkin`
 * yang memakai skema & aturan yang sama persis pada database Supabase.
 */
import { MAIN_API } from '../lib/apiBase';

export type GiftRewardType = 'zonk' | 'balance' | 'trial';

export interface GiftCheckinReward {
  type: GiftRewardType;
  /** Nominal saldo yang masuk (5 untuk reward balance, 0 untuk lainnya). */
  amount: number;
  /** ISO UTC waktu habisnya PLUS TRIAL 24 jam, bila reward berupa trial. */
  trial_until?: string | null;
  /** Trial dikonversi menjadi saldo Rp 5 karena user sudah memiliki PLUS. */
  converted?: boolean;
  message?: string;
}

export interface GiftCheckinState {
  today: string;
  next_day_at: number;
  claimed_today: boolean;
  first_checkin_done: boolean;
  reward: GiftCheckinReward | null;
  balance: number | null;
  plus_active: boolean;
  plus_permanent: boolean;
  plus_trial_active: boolean;
  plus_trial_until: string | null;
}

export interface GiftCheckinResponse {
  ok: boolean;
  /** True bila klaim ini adalah pengambilan ulang receipt hari yang sama (sudah check-in). */
  already_claimed?: boolean;
  state?: GiftCheckinState;
  reward?: GiftCheckinReward | null;
  message?: string;
}

const SUPABASE_ENDPOINT = 'https://dzvsjcjvnpasrwuuopeg.supabase.co/functions/v1/gift-checkin';

function token(): string {
  try {
    return localStorage.getItem('token') || '';
  } catch {
    return '';
  }
}

async function postJson(url: string, action: 'get' | 'claim', authToken: string): Promise<GiftCheckinResponse | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, token: authToken }),
    });
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') return null; // 404/HTML/bukan JSON → endpoint belum ada
    return data as GiftCheckinResponse;
  } catch {
    return null;
  }
}

export async function giftCheckinCall(action: 'get' | 'claim'): Promise<GiftCheckinResponse> {
  const authToken = token();
  if (!authToken) {
    return { ok: false, message: 'Silakan login terlebih dahulu untuk check-in.' };
  }

  const primary = await postJson(`${MAIN_API}/gift_checkin.php`, action, authToken);
  if (primary) return primary;

  const fallback = await postJson(SUPABASE_ENDPOINT, action, authToken);
  if (fallback) return fallback;

  return { ok: false, message: 'Layanan check-in belum tersedia. Coba lagi beberapa saat.' };
}
