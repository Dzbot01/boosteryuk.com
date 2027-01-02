// e-Meterai mode TEST — endpoint khusus admin (php-api/emeterai.php).
// Kunci API Resmi.ID disimpan di Worker secret; browser hanya memanggil PHP admin.
import { MAIN_API } from '../lib/apiBase';

const API = `${MAIN_API}/emeterai.php`;
const token = () => {
  try { return localStorage.getItem('token') || ''; } catch { return ''; }
};

type Res<T> = T & { ok: boolean; message?: string; code?: string };

async function post<T>(action: string, body: Record<string, unknown> = {}): Promise<Res<T>> {
  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token(), action, mode: 'test', ...body }),
    });
    return ((await r.json().catch(() => null)) || { ok: false, message: `Server membalas HTTP ${r.status}.` }) as Res<T>;
  } catch {
    return { ok: false, message: 'Gagal menghubungi server.' } as Res<T>;
  }
}

export interface EmeteraiJob {
  id: string;
  status: 'queued' | 'processing' | 'stamped' | 'failed' | string;
  mode: 'test' | 'live' | string;
  document_type?: string;
  document_number?: string;
  serial_number?: string | null;
  price_idr?: number | null;
  charged?: boolean | null;
  refunded?: boolean | null;
  external_ref?: string | null;
  error?: { code?: string; message?: string } | null;
  created_at?: string;
  completed_at?: string | null;
}

export interface EmeteraiPing {
  worker?: boolean;
  base_url?: string;
  live_key_set?: boolean;
  test_key_set?: boolean;
  gateway_key_set?: boolean;
  test_gateway_key_set?: boolean;
  webhook_secret_set?: boolean;
}

export interface EmeteraiInfo {
  mode?: 'test' | string;
  data?: {
    mode?: string;
    price_idr?: number;
    balance_idr?: number;
    scopes?: string[];
    [key: string]: unknown;
  };
}

export interface EmeteraiDocumentTypes {
  data?: { document_types?: string[]; types?: string[] } | string[];
}

export const emeteraiAdminApi = {
  ping: () => post<EmeteraiPing>('ping'),
  info: () => post<EmeteraiInfo>('info'),
  documentTypes: () => post<EmeteraiDocumentTypes>('document_types'),
  samplePdf: () => post<{ pdf_base64?: string; document_number?: string; document_type?: string }>('sample_pdf'),
  stamp: (body: { pdf_base64: string; document_number: string; document_type: string; corner: string; page: number }) =>
    post<{ job?: EmeteraiJob; pending?: boolean; pdf_base64?: string; filename?: string }>('stamp', body),
  submit: (body: { pdf_base64: string; document_number: string; document_type: string; corner: string; page: number }) =>
    post<{ job?: EmeteraiJob; replay?: boolean }>('submit', body),
  status: (id: string) => post<{ job?: EmeteraiJob }>('status', { id }),
  file: (id: string) => post<{ pdf_base64?: string; filename?: string; size_bytes?: number }>('file', { id }),
};

export function downloadBase64Pdf(base64: string, filename: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
