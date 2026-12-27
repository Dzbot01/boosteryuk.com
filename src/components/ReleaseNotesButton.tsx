import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles, Wrench, Tag, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface ReleaseNote {
  id: string;
  pr: number;
  kind: 'Update Patch' | 'Versi' | 'Fix Bug';
  message: string;
  date: string; // YYYY-MM-DD (tanggal rilis; hanya bulan, tanggal, tahun yang ditampilkan)
}
interface ReleaseNotes {
  generatedAt: string;
  items: ReleaseNote[];
}

const LIMIT = 10;
const SEEN_KEY = 'boosteryuk_release_notes_v4_seen';
const CACHE_KEY = 'boosteryuk_release_notes_v4_cache';
const LEGACY_KEYS = [
  'boosteryuk_release_notes_seen', 'boosteryuk_release_notes_cache',
  'boosteryuk_release_notes_v2_seen', 'boosteryuk_release_notes_v2_cache',
  'boosteryuk_release_notes_v3_seen', 'boosteryuk_release_notes_v3_cache',
];
const CACHE_TTL = 10 * 60 * 1000; // 10 menit, agar tidak kena rate-limit GitHub API
const REPO_API = `https://api.github.com/repos/Dzbot01/boosteryuk.com/pulls?state=closed&per_page=${LIMIT}&sort=updated&direction=desc`;
const KIND_META = {
  'Update Patch': { icon: Sparkles, cls: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300' },
  'Versi': { icon: Tag, cls: 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' },
  'Fix Bug': { icon: Wrench, cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
} as const;

const FEATURE_RULES: [RegExp, string][] = [
  [/ai\s*agent|agent\s*ai|\bbot\b|vps|tunnel|\b50[02]\b/i, 'Order AI Agent'],
  [/check-?in|hadiah|gif|zonk/i, 'Widget Check-in'],
  [/login|otp|auth|akun|profil|sessions?/i, 'Login & Akun'],
  [/deposit|invoice|pembayaran|saldo|top\s*up/i, 'Deposit & Pembayaran'],
  [/ppob|pulsa|paket data|listrik|token pln/i, 'Layanan PPOB'],
  [/playground|message\.svg|modal\s*info|info\s*update/i, 'Info Update'],
  [/notifikasi|notification/i, 'Notifikasi'],
  [/santa|overview|beranda|home|slider|banner/i, 'Tampilan Beranda'],
  [/apk|android|build|runner/i, 'Aplikasi Android'],
  [/website|tampilan|ui|css|header|menu|sidebar/i, 'Tampilan Website'],
  [/ai\s*smm|token\s*respons|pembatasan\s*ai/i, 'Layanan AI SMM'],
  [/topup\s*game|\bgame\b/i, 'Topup Game'],
  [/komisi|commission|brand\s*ambassador|\bba\b|referral/i, 'Komisi & Brand Ambassador'],
  [/v1pedia|pedia/i, 'Layanan V1Pedia'],
];

function classify(subject = ''): ReleaseNote['kind'] {
  const s = subject.trim().toLowerCase();
  if (/^(fix|hotfix|perbaiki|perbakki|perbaikan|memperbaiki|solve)\b/.test(s)) return 'Fix Bug';
  if (/^(versi|version|release|rilis|bump)\b/.test(s)) return 'Versi';
  return 'Update Patch';
}

function featureOf(title = '') {
  const clean = title
    .replace(/dzbot01|boosteryuk\.com|arena\/[a-z0-9-]+|pull request|#\d+/gi, ' ')
    .replace(/[`*_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [re, label] of FEATURE_RULES) {
    if (re.test(clean)) return label;
  }
  const stripped = clean
    .replace(/^(fix|hotfix|perbaiki|perbaikan|memperbaiki|perjelas|tambah|hapus|update)\s+/i, '')
    .replace(/[:\-–—].*$/, '')
    .trim();
  const label = (stripped || 'Fitur Aplikasi').slice(0, 48).trim();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatReleaseDate(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  try {
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
  } catch { return ''; }
}

async function loadNotes(): Promise<ReleaseNotes> {
  // Hapus cache/penanda versi lama agar daftar lama diganti format terbaru.
  try { LEGACY_KEYS.forEach((k) => localStorage.removeItem(k)); } catch {}

  // 1) GitHub API publik: maksimal 50 PR ter-merge terbaru.
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached?.at && Date.now() - cached.at < CACHE_TTL && Array.isArray(cached.notes?.items)) {
      return { ...cached.notes, items: cached.notes.items.slice(0, LIMIT) } as ReleaseNotes;
    }
  } catch {}

  try {
    const res = await fetch(REPO_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows)) {
        const items = rows
          .filter((r: any) => r?.merged_at && r?.number)
          .sort((a: any, b: any) => String(b.merged_at).localeCompare(String(a.merged_at)))
          .slice(0, LIMIT)
          .map((r: any) => {
            const pr = Number(r.number);
            const title = String(r.title || '');
            const kind = classify(title);
            return {
              id: `pr-${pr}`, pr, kind,
              message: kind === 'Fix Bug' ? `Fix Bug #${pr} · ${featureOf(title)}` : `${kind} #${pr}`,
              date: String(r.merged_at).slice(0, 10),
            };
          });
        if (items.length) {
          const notes: ReleaseNotes = { generatedAt: new Date().toISOString(), items };
          try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), notes })); } catch {}
          return notes;
        }
      }
    }
  } catch {}

  // 2) Fallback statis hasil generate saat build (public/release-notes.json).
  try {
    const res = await fetch(`/release-notes.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json();
      if (j && Array.isArray(j.items)) {
        return { generatedAt: j.generatedAt || '', items: j.items.slice(0, LIMIT) };
      }
    }
  } catch {}
  return { generatedAt: '', items: [] };
}

/**
 * Tombol menu Playground diganti ikon message.svg.
 * Klik → kartu floating vertikal ke bawah tepat di bawah ikon, maksimal 10 pesan
 * "Update Patch #222" / "Versi #..." / "Fix Bug #219 · <fitur>" dengan tanggal rilis
 * (bulan, tanggal, tahun), tanpa detail repo/branch/commit mentah.
 * Animasi SVG HANYA berjalan bila ada pesan baru yang belum dilihat user.
 * Ikon & modal hanya tampil untuk user yang sudah login.
 */
export default function ReleaseNotesButton({ onDark = false }: { onDark?: boolean }) {
  const { user, loading } = useAuth();
  const signedIn = !loading && Boolean(user);
  const [notes, setNotes] = useState<ReleaseNotes | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [seenId, setSeenId] = useState<string | null>(() => {
    try {
      LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
      return localStorage.getItem(SEEN_KEY);
    } catch { return null; }
  });
  const [newCount, setNewCount] = useState(0);
  const btnRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!signedIn) { setOpen(false); return; }
    let alive = true;
    loadNotes().then((j) => { if (alive) setNotes(j); });
    return () => { alive = false; };
  }, [signedIn]);

  const items = notes?.items ?? [];
  const latestId = items[0]?.id || '';
  // Tidak ada pesan / sudah dibaca → animasi dimatikan. Ada pesan baru → animasi jalan.
  const hasNew = Boolean(latestId && seenId !== latestId);

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(340, window.innerWidth - 24);
    const left = Math.max(12, Math.min(r.right - width, window.innerWidth - width - 12));
    setPos({ top: Math.min(r.bottom + 10, window.innerHeight - 140), left, width });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (boxRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onMove = () => place();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const toggle = () => {
    if (!open) {
      const prev = seenId;
      const idx = prev ? items.findIndex((it) => it.id === prev) : -1;
      setNewCount(idx === -1 ? items.length : idx);
      if (latestId) {
        setSeenId(latestId);
        try { localStorage.setItem(SEEN_KEY, latestId); } catch {}
      }
      place();
    }
    setOpen((v) => !v);
  };

  // Ikon & modal info update HANYA tampil untuk user yang sudah login.
  // Saat sesi masih dimuat (loading) atau logout, tombol disembunyikan tanpa kedip.
  if (!signedIn) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        aria-label="Info Update Patch, Versi & Fix Bug"
        aria-expanded={open}
        className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform active:scale-95 ${
          onDark ? 'bg-white/15 hover:bg-white/25' : 'bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/10 dark:hover:bg-white/20'
        }`}
      >
        <img
          src="/message.svg"
          alt="Info Update"
          draggable={false}
          className={`h-8 w-8 select-none object-contain ${hasNew ? 'message-svg-animate' : ''}`}
        />
        {hasNew && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />}
      </button>

      {open && pos && createPortal(
        <div
          ref={boxRef}
          role="dialog"
          aria-label="Informasi Update Patch, Versi dan Fix Bug"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
          className="release-card-in fixed z-[9999] max-h-[calc(100vh-8rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="font-display text-[15px] font-extrabold text-slate-900 dark:text-white">Info Update</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup info update"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Ringkasan kategori: Update Patch, Versi, Fix Bug */}
          <div className="flex flex-wrap gap-1.5 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
            {(['Update Patch', 'Versi', 'Fix Bug'] as const).map((kind) => {
              const Icon = KIND_META[kind].icon;
              const n = items.filter((it) => it.kind === kind).length;
              return (
                <span key={kind} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${KIND_META[kind].cls}`}>
                  <Icon className="h-3 w-3" /> {kind} · {n}
                </span>
              );
            })}
          </div>

          <div className="max-h-[calc(100vh-16rem)] space-y-2 overflow-y-auto px-4 py-3">
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 py-6 text-center text-slate-400">
                <CheckCircle2 className="h-6 w-6" />
                <p className="text-[12px] font-semibold">Belum ada pesan update</p>
              </div>
            ) : items.map((it, i) => {
              const Icon = KIND_META[it.kind].icon;
              return (
                <article key={it.id} className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${KIND_META[it.kind].cls}`}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-bold leading-snug text-slate-800 dark:text-slate-100">{it.message}</p>
                    {it.date && <p className="mt-0.5 text-[10.5px] font-medium text-slate-400">{formatReleaseDate(it.date)}</p>}
                  </div>
                  {i < newCount && (
                    <span className="mt-0.5 rounded-full bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-extrabold text-rose-600 dark:bg-rose-900/30 dark:text-rose-300">BARU</span>
                  )}
                </article>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
