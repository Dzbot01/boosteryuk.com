import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles, Wrench, Tag, CheckCircle2 } from 'lucide-react';

interface ReleaseNote {
  hash: string;
  short: string;
  title: string;
  date: string;
  kind: 'Update Patch' | 'Versi' | 'Fix Bug';
}
interface ReleaseNotes {
  version: string;
  buildHash: string;
  generatedAt: string;
  items: ReleaseNote[];
}

const SEEN_KEY = 'boosteryuk_release_notes_seen';
const CACHE_KEY = 'boosteryuk_release_notes_cache';
const CACHE_TTL = 10 * 60 * 1000; // 10 menit, agar tidak kena rate-limit GitHub API
const REPO_API = 'https://api.github.com/repos/Dzbot01/boosteryuk.com/commits?per_page=40';
const KIND_META = {
  'Update Patch': { icon: Sparkles, cls: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300' },
  'Versi': { icon: Tag, cls: 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' },
  'Fix Bug': { icon: Wrench, cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
} as const;

function classify(subject: string): ReleaseNote['kind'] {
  const s = subject.toLowerCase();
  if (/\b(fix|hotfix|bug|error|perbaiki|perbakki|perbaikan|memperbaiki|solve|patch\s*bug)\b/.test(s)) return 'Fix Bug';
  if (/\b(versi|version|release|rilis|bump|v\d+\.\d+)\b/.test(s)) return 'Versi';
  return 'Update Patch';
}

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
  } catch {
    return '';
  }
}

function versionLabel(notes: ReleaseNotes | null) {
  if (notes?.version && notes.version !== '0.0.0') return `v${notes.version}`;
  const d = notes?.items?.[0]?.date || notes?.generatedAt;
  if (d && !Number.isNaN(Date.parse(d))) {
    const t = new Date(d);
    return `v${t.getUTCFullYear()}.${String(t.getUTCMonth() + 1).padStart(2, '0')}.${String(t.getUTCDate()).padStart(2, '0')}`;
  }
  return 'terbaru';
}

async function loadNotes(): Promise<ReleaseNotes> {
  // 1) GitHub API publik: mirrors SETIAP commit terbaru di repo, langsung terlihat semua user.
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached?.at && Date.now() - cached.at < CACHE_TTL && Array.isArray(cached.notes?.items)) {
      return cached.notes as ReleaseNotes;
    }
  } catch {}

  try {
    const res = await fetch(REPO_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows)) {
        const items = rows.map((row: any) => {
          const lines = String(row?.commit?.message || '').split('\n').map((l: string) => l.trim())
            .filter((l: string) => l && !/^Co-authored-by:/i.test(l));
          const title = /^Merge pull request/i.test(lines[0] || '') ? (lines[1] || lines[0] || '') : (lines[0] || '');
          const hash = String(row?.sha || '');
          return {
            hash, short: hash.slice(0, 7), title,
            date: String(row?.commit?.author?.date || row?.commit?.committer?.date || ''),
            kind: classify(title),
          };
        }).filter((it: ReleaseNote) => it.hash && it.title);
        if (items.length) {
          const notes: ReleaseNotes = {
            version: '0.0.0', buildHash: items[0].short, generatedAt: new Date().toISOString(), items,
          };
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
      if (j && Array.isArray(j.items)) return j as ReleaseNotes;
    }
  } catch {}
  return { version: '0.0.0', buildHash: '', generatedAt: '', items: [] };
}

/**
 * Tombol menu Playground diganti ikon message.svg.
 * Klik → kartu floating vertikal ke bawah tepat di bawah ikon berisi
 * Update Patch / Versi / Fix Bug dari nama-nama commit terbaru di repo.
 * Animasi SVG HANYA berjalan bila ada pesan update baru yang belum dilihat user;
 * bila belum ada pesan, animasi mati.
 */
export default function ReleaseNotesButton({ onDark = false }: { onDark?: boolean }) {
  const [notes, setNotes] = useState<ReleaseNotes | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [seenHash, setSeenHash] = useState<string | null>(() => {
    try { return localStorage.getItem(SEEN_KEY); } catch { return null; }
  });
  const [newCount, setNewCount] = useState(0);
  const btnRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    loadNotes().then((j) => { if (alive) setNotes(j); });
    return () => { alive = false; };
  }, []);

  const items = notes?.items ?? [];
  const latestHash = items[0]?.hash || '';
  const hasNew = Boolean(latestHash && seenHash !== latestHash);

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
      const prev = seenHash;
      const idx = prev ? items.findIndex((it) => it.hash === prev) : -1;
      setNewCount(idx === -1 ? items.length : idx);
      if (latestHash) {
        setSeenHash(latestHash);
        try { localStorage.setItem(SEEN_KEY, latestHash); } catch {}
      }
      place();
    }
    setOpen((v) => !v);
  };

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
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="min-w-0">
              <p className="font-display text-[15px] font-extrabold text-slate-900 dark:text-white">Info Update</p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {versionLabel(notes)}
                {notes?.buildHash ? ` · build ${notes.buildHash}` : ''}
              </p>
            </div>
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
                <article key={it.hash} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${KIND_META[it.kind].cls}`}>
                      <Icon className="h-2.5 w-2.5" /> {it.kind}
                    </span>
                    {i < newCount && (
                      <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-extrabold text-rose-600 dark:bg-rose-900/30 dark:text-rose-300">BARU</span>
                    )}
                    <span className="ml-auto font-mono text-[10px] text-slate-400">{it.short}</span>
                  </div>
                  <p className="mt-1.5 text-[12px] font-semibold leading-snug text-slate-800 dark:text-slate-100">{it.title}</p>
                  <p className="mt-1 text-[10px] text-slate-400">{formatDate(it.date)}</p>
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
