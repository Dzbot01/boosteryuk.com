import { MAIN_API } from '../lib/apiBase';
import type { AgentBotConfig } from '../data/agentBotConfig';
// Klien Agen Sewa AI. Memanggil PHP proxy (agent.php) yang meneruskan ke VPS
// lewat Cloudflare tunnel. Token disimpan server-side (tidak di browser).
const API_BASE = MAIN_API;

/** expired = 10 menit tanpa tautan → bot dihentikan & saldo dikembalikan di database. */
export type AgentStatus = 'starting' | 'pairing' | 'linked' | 'closed' | 'expired' | 'stopped';

function authToken(): string {
  try {
    return localStorage.getItem('token') || '';
  } catch {
    return '';
  }
}

export interface AgentOrderResult {
  ok: boolean;
  message?: string;
  orderId?: string;
  status?: AgentStatus;
  code?: string | null;
  qr?: string | null;
  new_balance?: number;
  serviceName?: string;
  price?: number;
  dueDate?: string;
  refunded?: boolean;
}

/**
 * Pesan Agen AI: saldo dipotong DI DATABASE (agent_order.php), riwayat tersimpan,
 * lalu server meminta VPS membuat agen dengan konfigurasi bot (config.json).
 * Harga dihitung server dari paket x durasi. Jika VPS gagal, saldo dikembalikan.
 */
export async function orderAgent(body: {
  tier: string;
  months: number;
  config: AgentBotConfig;
  pairingMethod?: 'code' | 'qr';
}): Promise<AgentOrderResult> {
  try {
    const r = await fetch(`${API_BASE}/agent_order.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, token: authToken() }),
    });
    const j = await r.json().catch(() => null);
    return j || { ok: false, message: `Server membalas HTTP ${r.status}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Gagal menghubungi server.' };
  }
}

async function post(action: string, body: unknown): Promise<any> {
  try {
    const r = await fetch(`${API_BASE}/agent.php?action=${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return await r.json();
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Gagal menghubungi server agen.' };
  }
}

/** Minta kode pairing baru (restart sesi bot di VPS). */
export function resendAgentCode(orderId: string) {
  return post('resend', { orderId, token: authToken() });
}

/** Cek status sesi (starting | pairing | linked | closed | expired) dari bot/server.js. */
export async function getAgentStatus(orderId: string): Promise<{ ok: boolean; status?: AgentStatus; hasCode?: boolean; code?: string | null; qr?: string | null; botJid?: string | null; phone?: string; log?: string[]; message?: string; remainingSec?: number; refunded?: boolean; refund_amount?: number; new_balance?: number }> {
  try {
    const r = await fetch(`${API_BASE}/agent.php?action=status&id=${encodeURIComponent(orderId)}&token=${encodeURIComponent(authToken())}`);
    return await r.json();
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Gagal cek status.' };
  }
}

/** Satu Agen AI milik user (dari my_agents.php / tabel riwayat_pesanan). */
export interface MyAgent {
  order_id: string;
  nama_layanan: string;
  paket: string | null;
  status: string;
  state: 'aktif' | 'menunggu' | 'kedaluwarsa';
  harga: number;
  durasi_bulan: number;
  dibeli: number;
  jatuh_tempo: number | null;
  sisa_hari: number | null;
  nomor_bot: string | null;
  platform: string;
  /** Detik tersisa untuk menautkan WhatsApp (hanya state 'menunggu'). */
  sisa_tunggu?: number | null;
  /** Konfigurasi bot dari form order (config.json). */
  botName?: string | null;
  ownerName?: string | null;
  botVersion?: string | null;
  ownerNumbers?: string[];
  channelID?: string | null;
  prefixSingle?: string | null;
  prefixMulti?: boolean | null;
  prefixList?: string[];
  stickerData?: { packname: string; author: string } | null;
  /** Status proses bot di VPS: linked | stopped | starting | pairing | closed. */
  bot_status?: string | null;
  bot_running?: boolean;
  has_api_key?: boolean;
}

/** Ambil config.json milik agen (apikey disamarkan __KEEP__ untuk keamanan). */
export async function getAgentConfig(orderId: string): Promise<{
  ok: boolean; config?: AgentBotConfig; hasApiKey?: boolean; status?: string; botRunning?: boolean; message?: string;
}> {
  try {
    const r = await fetch(`${API_BASE}/agent.php?action=config&id=${encodeURIComponent(orderId)}&token=${encodeURIComponent(authToken())}`, { cache: 'no-store' });
    return await r.json();
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Gagal memuat config.json.' };
  }
}

/** Simpan perubahan config.json ke VPS (apikey kosong/__KEEP__ mempertahankan kunci lama). */
export function saveAgentConfig(orderId: string, config: AgentBotConfig) {
  return post('config', { orderId, config, token: authToken() });
}

/** Hentikan proses bot tanpa menghapus kredensial WhatsApp & config.json. */
export function stopAgentBot(orderId: string) {
  return post('stop', { orderId, token: authToken() });
}

/** Jalankan ulang bot dari config.json & kredensial yang tersimpan. */
export function restartAgentBot(orderId: string) {
  return post('restart', { orderId, token: authToken() });
}

/** Daftar Agen AI user yang login. Juga memicu email pengingat jatuh tempo di server. */
export async function getMyAgents(): Promise<{ ok: boolean; agents: MyAgent[]; message?: string }> {
  try {
    const r = await fetch(`${API_BASE}/my_agents.php?token=${encodeURIComponent(authToken())}&t=${Date.now()}`, { cache: 'no-store' });
    const j = await r.json();
    if (j?.ok && Array.isArray(j.agents)) return { ok: true, agents: j.agents as MyAgent[] };
    return { ok: false, agents: [], message: j?.message || `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, agents: [], message: e instanceof Error ? e.message : 'Gagal memuat data agen.' };
  }
}
