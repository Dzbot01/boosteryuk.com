import Server2ServiceBadge from './Server2ServiceBadge';
import TransactionButton from './TransactionButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  AtSign,
  Globe,
  LoaderCircle,
  Search,
  ShoppingCart,
  Tag,
  Target,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrderHistory } from '../context/OrderHistoryContext';
import AiAssistantCard from './AiAssistantCard';
import ElectricBorder from './ElectricBorder/ElectricBorder';
import LinkPreview from './LinkPreview';
import { applyMarkup, formatRate, fetchServices, isCustomCommentService, type ServiceItem } from '../services/servicesApi';
import { placeOrder } from '../services/checkoutApi';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { brandForCategory, brandIconUrl } from '../constants';


/** Small round brand badge shown in front of a dropdown result. */
function BrandBadge({ name }: { name: string }) {
  const brand = useMemo(() => brandForCategory(name), [name]);
  const [failed, setFailed] = useState(false);

  const initials = name.trim().slice(0, 2).toUpperCase();

  // Tanpa merek resmi yang cocok: badge netral berisi inisial nama kategori
  // agar setiap baris kategori tetap memiliki ikon yang merujuk namanya.
  if (!brand) {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-500/90 ring-1 ring-black/5 dark:bg-slate-600" aria-hidden>
        <span className="font-display text-[8px] font-extrabold text-white">{initials}</span>
      </span>
    );
  }
  const full = Boolean(brand.fullColor);

  return (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden ${full ? '' : 'rounded-full ring-1 ring-black/5'}`}
      style={full ? undefined : { background: `#${brand.color}` }}
      aria-hidden
    >
      {failed ? (
        <span className="font-display text-[8px] font-extrabold text-white">{initials}</span>
      ) : (
        <img
          src={brandIconUrl(brand, 'ffffff')}
          alt=""
          className={full ? 'h-4 w-4 object-contain' : 'h-3 w-3 object-contain'}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}


/** Langkah utama pemesanan yang ditampilkan berurutan di kartu panduan. */
const ORDER_STEPS: { title: string; body: string }[] = [
  {
    title: 'Pilih Server',
    body: 'Pilih server yang tersedia sesuai kebutuhan anda dengan beragam pilihan layanan dan harga.',
  },
  {
    title: 'Pilih Kategori',
    body: 'Pilih kategori yang relevan dengan kebutuhan anda.',
  },
  {
    title: 'Pilih Layanan',
    body: 'Pilih layanan dari kategori layanan yang anda pilih, lalu lanjut ke target wajib mode public.',
  },
];

/** Langkah pengaturan Instagram agar followers tidak nyangkut di tinjauan/spam. */
const IG_REVIEW_STEPS: string[] = [
  'Buka Pengaturan dan Privasi.',
  'Pilih Ikuti dan Undang Teman.',
  'Nonaktifkan opsi Tandai untuk Ditinjau.',
  'Jika baru Nonaktifkan opsi Tandai untuk Ditinjau, kamu bisa test pesan sedikit dulu.',
];

/** Kartu panduan pemesanan: bisa dibuka-tutup (default tertutup), berisi langkah, catatan wajib, dan panduan khusus followers Instagram. */
const ORDER_GUIDE_NOTES: { icon: typeof Globe; title: string; body: string }[] = [
  {
    icon: Globe,
    title: 'Target wajib mode Public',
    body: 'Atur profil/akun target ke mode Publik (bukan Privat) sebelum memesan agar proses pengiriman bisa berjalan.',
  },
  {
    icon: Target,
    title: 'Target harus benar & valid',
    body: 'Wajib memasukkan target yang benar. Jika target tidak valid, pesanan akan tercatat sukses tanpa satu pun pesanan terkirim ke target tersebut.',
  },
  {
    icon: AtSign,
    title: 'Khusus Followers Instagram',
    body: 'Nonaktifkan fitur "Tandai untuk Ditinjau" pada pengaturan "Ikuti dan Undang Teman" agar followers dapat masuk.',
  },
  {
    icon: Ban,
    title: 'Jangan mengubah nama target',
    body: 'Dilarang mengubah nama target (username/URL) selama proses pesanan berlangsung.',
  },
];

function OrderGuideCard() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-4 xl:hidden" data-panduan-mobile="true">
      <section
        className="w-full rounded-[18px] border border-cyan-100 bg-white px-4 py-4 shadow-[0_14px_36px_-18px_rgba(23,32,51,.22)] dark:border-slate-700 dark:bg-slate-900 sm:px-5"
        aria-label="Panduan Pemesanan"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="h-[18px] w-[18px]" style={{ color: COLOR.primary }} strokeWidth={2} />
          <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: COLOR.dark }}>
            Panduan Pemesanan
          </h2>
          {/* Tombol buka/tutup di pojok kanan; panduan default tertutup. */}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="panduan-pemesanan-isi"
            aria-label={open ? 'Tutup panduan pemesanan' : 'Buka panduan pemesanan'}
            className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 hover:bg-slate-100 dark:hover:bg-slate-800"
            style={{ borderColor: COLOR.border, color: COLOR.primary }}
          >
            <ChevronDown
              className="h-4 w-4 transition-transform duration-200"
              style={{ transform: open ? 'rotate(180deg)' : 'none' }}
              strokeWidth={2.4}
            />
          </button>
        </div>
        {!open && (
          <img
            src="/guides/ayo-membaca-transparan.webp"
            alt="Ayo Membaca! Panduan Pemesanan"
            width="398"
            height="482"
            className="mx-auto -mb-4 mt-2 block w-[150px] max-w-full sm:hidden"
          />
        )}
        {open && (
          <div id="panduan-pemesanan-isi" className="mt-3">
            <OrderGuideContent />
          </div>
        )}
      </section>
      {!open && (
        <img
          src="/guides/ayo-membaca-transparan.webp"
          alt="Ayo Membaca! Panduan Pemesanan"
          width="398"
          height="482"
          className="mx-auto mt-2 hidden w-[150px] max-w-full sm:block"
        />
      )}
    </div>
  );
}

/**
 * Card VERTIKAL di sisi kanan layar (KHUSUS DESKTOP) yang memuat teks panduan
 * pemesanan. Konten teks panduan yang tadinya berada di card horizontal atas
 * form DIPINDAH ke sini — selalu terbuka dan memenuhi SELURUH kolom kanan:
 * dari sejajar card AI (baris 1) sampai dasar card form (baris 2), lewat
 * aside yang merentang dua baris + inset-0 di dalam card ini. Kolom kanan
 * dibuat LEBAR (460px) sehingga card form di kiri otomatis menyempit dan
 * panduan punya ruang yang layak. Header tetap terlihat, isinya digulir di
 * dalam card bila lebih panjang.
 */
export function OrderGuidePanel() {
  return (
    <section
      aria-label="Panduan Pemesanan"
      data-panduan-vertikal="true"
      className="hidden overflow-hidden rounded-[18px] border border-cyan-100 bg-white shadow-[0_14px_36px_-18px_rgba(23,32,51,.22)] dark:border-slate-700 dark:bg-slate-900 xl:absolute xl:inset-0 xl:flex xl:flex-col"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-4 py-3.5 dark:border-slate-700/60">
        <BookOpen className="h-[18px] w-[18px]" style={{ color: COLOR.primary }} strokeWidth={2} />
        <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: COLOR.dark }}>
          Panduan Pemesanan
        </h2>
        <span
          className="ml-auto rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide"
          style={{ background: 'var(--by-active)', color: COLOR.primary }}
        >
          Wajib baca
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <OrderGuideContent narrow />
      </div>
    </section>
  );
}

/**
 * Isi teks panduan pemesanan (langkah, catatan wajib, panduan khusus followers
 * Instagram). Dipakai bersama oleh card collapsible (mobile) dan card vertikal
 * kanan (desktop) supaya teksnya SATU sumber — tidak diduplikasi.
 * `narrow` = tampil di kolom sempit (card vertikal desktop) → catatan wajib 1 kolom.
 */
function OrderGuideContent({ narrow = false }: { narrow?: boolean }) {
  return (
        <div className="space-y-4">
          {/* 1) Langkah berurutan: server -> kategori -> layanan */}
          <ol className="space-y-2">
            {ORDER_STEPS.map((step, i) => (
              <li key={step.title} className="flex items-start gap-3">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-extrabold text-white"
                  style={{ background: COLOR.primary }}
                  aria-hidden
                >
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold leading-tight" style={{ color: COLOR.dark }}>
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed" style={{ color: COLOR.secondary }}>
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          {/* 2) Catatan wajib (grid landscape) */}
          <div className={narrow ? 'grid gap-2.5' : 'grid gap-2.5 sm:grid-cols-2'}>
            {ORDER_GUIDE_NOTES.map((note) => (
              <article
                key={note.title}
                className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-700/60 dark:bg-slate-800/60"
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ background: COLOR.primary }}
                  aria-hidden
                >
                  <note.icon className="h-4 w-4" strokeWidth={2.2} />
                </span>
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold leading-tight" style={{ color: COLOR.dark }}>
                    {note.title}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed" style={{ color: COLOR.secondary }}>
                    {note.body}
                  </p>
                </div>
              </article>
            ))}
          </div>

          {/* 3) Panduan khusus followers Instagram + gambar contoh */}
          <article className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-800/60">
            <div className="flex items-center gap-2">
              <AtSign className="h-4 w-4" style={{ color: COLOR.primary }} strokeWidth={2.2} />
              <h3 className="text-[12.5px] font-bold" style={{ color: COLOR.dark }}>
                Panduan khusus Followers Instagram
              </h3>
            </div>
            <img
              src="/guides/instagram-flag-for-review.png"
              alt="Contoh pengaturan Instagram: Settings and privacy, lalu Follow and invite friends, kemudian nonaktifkan sakelar Flag for review (Tandai untuk Ditinjau)."
              loading="lazy"
              className="mx-auto mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 sm:w-[380px] sm:max-w-full"
            />
            <p className="mt-3 text-[11.5px] leading-relaxed" style={{ color: COLOR.secondary }}>
              Jika Anda tidak melihat pengikut baru, kemungkinan besar karena mereka perlu disetujui secara manual. Untuk
              mengatasinya, ikuti langkah-langkah berikut untuk akun yang mau diisi followernya!:
            </p>
            <ol className="mt-2 space-y-1.5">
              {IG_REVIEW_STEPS.map((step, i) => (
                <li key={step} className="flex items-start gap-2 text-[11.5px] leading-relaxed" style={{ color: COLOR.secondary }}>
                  <span className="font-extrabold" style={{ color: COLOR.primary }} aria-hidden>
                    {i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-2 text-[11.5px] leading-relaxed" style={{ color: COLOR.secondary }}>
              Ini akan memungkinkan pengikut baru diterima secara otomatis tanpa perlu persetujuan manual. Harap lakukan
              agar tidak terjadi mis order, followers tidak masuk tetapi sebenarnya pesanan berhasil masuk namun masuk ke
              kategori spam.
            </p>
          </article>
        </div>
  );
}

// DARK-FIX: nilai hex diganti token CSS var(--by-*) (lihat index.css) agar card/teks
// mengikuti tema terang & gelap (sebelumnya inline hex -> teks gelap tak terlihat saat dark).
const COLOR = {
  primary: 'var(--by-primary)',
  dark: 'var(--by-ink)',
  secondary: 'var(--by-ink-2)',
  border: 'var(--by-line)',
  surface: 'var(--by-surface)',
  muted: 'var(--by-muted)',
};

interface Option { value: string; label: string; iconHint?: string }

/**
 * Pilihan server di form order. `value` = nomor server INTERNAL (yang dikirim ke order.php),
 * `label` = nama yang dilihat user. Server yang ditutup admin (site_settings.closedServers,
 * diatur di Admin → Server Panel) disaring keluar dari daftar ini.
 */
const SERVER_CHOICES: Option[] = [
  { value: '1', label: 'Server 1 — Ringkas & Stabil' },
  { value: '2', label: 'Server 2 — Baru · Layanan Lebih Lengkap' },
  { value: '4', label: 'Server 3 — Lengkap & Murah' },
];

/** Kunci pembanding kategori: huruf kecil + spasi tunggal (pengelompokan stabil). */
function normCategory(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Ubah HTML deskripsi jadi teks polos TANPA menghilangkan baris baru. */
function stripHtml(value: string): string {
  if (!value) return '';
  const html = value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

interface ParsedDesc {
  deskripsi: string[];
  catatan: string[];
  waktu: string | null;
}

const BULLET_RE = /^\s*(?:[•·▪●◦➤►\-*]|\d+[.)])\s+/;

/** Pecah teks berisi bullet (•, -, *, 1.) menjadi butir-butir terpisah. */
function splitBullets(text: string): string[] {
  return text
    .replace(/\s*[•·▪●◦➤►]\s*/g, '\n• ') // bullet inline -> baris baru
    .split('\n')
    .map((l) => l.replace(BULLET_RE, '').trim())
    .filter(Boolean);
}

/** Pisahkan Deskripsi dan Catatan (format: "Catatan :" lalu daftar bullet). */
function parseDescription(value: string): ParsedDesc {
  let text = stripHtml(value);
  if (!text) return { deskripsi: [], catatan: [], waktu: null };

  let waktu: string | null = null;
  const waktuMatch = text.match(/(?:^|\n|\s)(?:Waktu\s*Rata[-\s]*Rata|Average\s*Time)\s*:\s*([^\n]*)/i);
  if (waktuMatch && waktuMatch.index !== undefined) {
    waktu = waktuMatch[1].trim() || null;
    text = (text.slice(0, waktuMatch.index) + text.slice(waktuMatch.index + waktuMatch[0].length)).trim();
  }

  let descPart = text;
  let notePart = '';
  const noteMatch = text.match(/(?:^|\n|\s)(?:Catatan|Notes?|Keterangan)\s*:/i);
  if (noteMatch && noteMatch.index !== undefined) {
    descPart = text.slice(0, noteMatch.index);
    notePart = text.slice(noteMatch.index + noteMatch[0].length);
  } else {
    // Tanpa label "Catatan": anggap butir bullet sebagai catatan.
    const firstBullet = text.search(/(?:^|\n)\s*[•·▪●◦➤►]|\s[•·▪●◦➤►]\s/);
    if (firstBullet > 0) {
      descPart = text.slice(0, firstBullet);
      notePart = text.slice(firstBullet);
    }
  }

  descPart = descPart.replace(/^\s*Deskripsi\s*:\s*/i, '').trim();
  const deskripsi = descPart
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const catatan = notePart ? splitBullets(notePart) : [];

  return { deskripsi, catatan, waktu };
}

/** Estimasi waktu rata-rata yang DINAMIS per layanan (stabil per service, < 1 jam).
 *  Pakai nilai dari deskripsi bila ada; jika tidak, hitung dari id/nama layanan. */
function avgTimeLabel(service: ServiceItem | null, parsedWaktu?: string | null): string {
  if (parsedWaktu && parsedWaktu.trim()) return parsedWaktu.trim();
  const key = service ? (service.id || service.name || '') : '';
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const minutes = 3 + (h % 56); // 3..58 menit (selalu < 1 jam)
  const seconds = (h >> 5) % 60; // 0..59 detik
  return `${minutes} menit ${seconds} detik`;
}

/**
 * Card detail layanan terpilih: nama + harga, Deskripsi, Catatan, dan Waktu
 * Rata-Rata. SATU komponen dipakai di dua posisi supaya isinya tidak pernah
 * dobel dan selalu sama:
 *  - posisi 'mobile'  → di bawah kolom "Layanan" (sebelum kolom Target), hanya
 *    di layar < lg, supaya info layanan terbaca sebelum user mengisi target;
 *  - posisi 'desktop' → kolom kanan form (lg ke atas), sticky seperti sebelumnya.
 * `id` DOM hanya dipasang pada posisi desktop agar tidak ada id kembar.
 */
function ServiceDetailCard({
  posisi,
  service,
  description,
  plusActive,
}: {
  posisi: 'mobile' | 'desktop';
  service: ServiceItem;
  description: ParsedDesc | null;
  plusActive?: boolean;
}) {
  return (
    <div
      id={posisi === 'desktop' ? 'buat-pesanan-deskripsi' : undefined}
      data-detail-layanan={posisi}
      className="w-full rounded-xl border p-3.5 text-[12.5px] leading-relaxed"
      style={{ borderColor: COLOR.border, background: COLOR.surface, color: COLOR.secondary }}
    >
      <p className="font-bold text-[13.5px] text-slate-900 dark:text-white leading-snug">
        {service.name}
      </p>

      <p className="mt-2 text-[12.5px] font-bold text-slate-800 dark:text-slate-200">
        Harga: {formatRate(service.rate, plusActive)}/K
      </p>

      <div className="my-3 border-t border-slate-200 dark:border-slate-700/60" />

      <p className="font-bold text-[12.5px] text-slate-900 dark:text-white">Deskripsi :</p>
      {description && description.deskripsi.length > 0 ? (
        <div className="mt-1 space-y-1 text-slate-600 dark:text-slate-300">
          {description.deskripsi.map((line, idx) => (
            <p key={idx}>{line}</p>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-slate-500 dark:text-slate-400">-</p>
      )}

      {description && description.catatan.length > 0 && (
        <div className="mt-4 text-slate-600 dark:text-slate-300">
          <p className="text-[12.5px] text-slate-700 dark:text-slate-200">Catatan :</p>
          <ul className="mt-0.5 space-y-0.5">
            {description.catatan.map((item, index) => (
              <li key={index} className="flex items-start gap-1.5 leading-relaxed">
                <span className="shrink-0">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="my-3 border-t border-slate-200 dark:border-slate-700/60" />

      <p className="font-bold text-[12.5px] text-slate-900 dark:text-white">Waktu Rata-Rata:</p>
      <p className="mt-0.5 text-slate-600 dark:text-slate-300">{avgTimeLabel(service, description?.waktu)}</p>
    </div>
  );
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
  }).format(value);
}

export function CustomSelect({
  id,
  value,
  options,
  onChange,
  placeholder = 'Pilih...',
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Cari...',
  showBrand = false,
  server2Icons = false,
  widePanel = false,
  wrapText = false,
}: {
  id: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Render a round social-media brand badge before each option label. */
  showBrand?: boolean;
  server2Icons?: boolean;
  /** Let the panel grow wider than the trigger so long labels fit on one line. */
  widePanel?: boolean;
  /** Wrap text onto lines below rather than truncating or scrolling horizontally. */
  wrapText?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((option) => option.label.toLowerCase().includes(q)) : options;
  }, [options, query]);


  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex ${wrapText && selected ? 'min-h-[44px] py-2' : 'h-11'} w-full items-center justify-between gap-2 rounded-xl border bg-white pl-3.5 pr-3 text-left text-[13.5px] outline-none transition-colors focus-visible:ring-4 focus-visible:ring-cyan-500/10 dark:bg-slate-800 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        style={{ borderColor: COLOR.border }}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {showBrand && selected && (server2Icons ? <Server2ServiceBadge name={selected.iconHint || selected.label} /> : <BrandBadge name={selected.label} />)}
          <span
            className={`min-w-0 flex-1 ${wrapText && selected ? 'whitespace-normal break-words text-[13px] leading-snug' : 'truncate'}`}
            style={{ color: selected ? COLOR.dark : 'var(--by-placeholder)' }}
          >
            {selected?.label || placeholder}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} style={{ color: COLOR.secondary }} strokeWidth={2.2} />
      </button>

      {open && (
        <div
          className={`absolute left-0 top-full z-40 mt-1 overflow-hidden rounded-xl border bg-white shadow-[0_8px_24px_-8px_rgba(23,32,51,0.18)] dark:border-slate-700 dark:bg-slate-900 ${
            widePanel ? 'w-max min-w-full max-w-[min(560px,88vw)]' : 'right-0 w-full'
          }`}
          style={{ borderColor: COLOR.border }}
          role="listbox"
        >
          {searchable && (
            <div className="border-b p-2 dark:border-slate-700" style={{ borderColor: COLOR.border }}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" style={{ color: COLOR.secondary }} />
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchPlaceholder}
                  className="h-9 w-full rounded-lg border bg-white pl-8 pr-3 text-[13px] outline-none focus:border-cyan-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  style={{ borderColor: COLOR.border }}
                />
              </div>
            </div>
          )}
          <div
            className={`max-h-[320px] overflow-y-auto overscroll-contain ${
              widePanel ? 'overflow-x-auto' : 'overflow-x-hidden'
            }`}
          >
            {visible.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[12.5px]" style={{ color: 'var(--by-placeholder)' }}>Tidak ada hasil</p>
            ) : visible.map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(option.value); setOpen(false); setQuery(''); }}
                  className={`flex w-full ${wrapText ? 'min-h-[44px] py-2.5 sm:py-3 items-start' : 'h-11 items-center'} gap-2.5 border-b px-3.5 text-left last:border-b-0 hover:bg-cyan-50 dark:border-slate-700 dark:hover:bg-slate-800 transition-colors ${
                    widePanel ? 'w-max min-w-full whitespace-nowrap' : ''
                  }`}
                  style={{ borderColor: COLOR.border, background: active ? 'var(--by-active)' : undefined }}
                >
                  {showBrand && (server2Icons ? <Server2ServiceBadge name={option.iconHint || option.label} /> : <BrandBadge name={option.label} />)}
                  <span
                    className={`min-w-0 flex-1 dark:text-slate-200 ${
                      wrapText
                        ? 'whitespace-normal break-words text-[13px] leading-snug'
                        : widePanel
                          ? 'whitespace-nowrap text-[13.5px]'
                          : 'truncate text-[13.5px]'
                    }`}
                    style={{ color: active ? COLOR.primary : COLOR.dark }}
                    title={option.label}
                  >
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface SuccessInfo {
  name: string;
  target: string;
  quantity: number;
  at: Date;
}

export default function BuatPesananCard() {
  const { user, topUp } = useAuth();
  const { addOrder } = useOrderHistory();
  const [searchParams] = useSearchParams();
  const preselectId = searchParams.get('service') || '';
  const [server, setServer] = useState<1 | 2 | 4>(() => (searchParams.get('server') === '2' ? 2 : searchParams.get('server') === '4' ? 4 : 1));
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [descriptionRead, setDescriptionRead] = useState(false);
  const [targetConfirmed, setTargetConfirmed] = useState(false);
  const [target, setTarget] = useState('');
  const [quantity, setQuantity] = useState('');
  const [comments, setComments] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [orderNotice, setOrderNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [successInfo, setSuccessInfo] = useState<SuccessInfo | null>(null);
  const { settings } = useSiteSettings();
  const [aiOpen, setAiOpen] = useState(false);
  const aiTriggerRef = useRef<HTMLButtonElement>(null);
  const closeAi = () => { setAiOpen(false); aiTriggerRef.current?.focus(); };
  /** Server yang order-nya ditutup admin — tidak bisa dipilih & layanannya tidak ditampilkan. */
  const closedServers = useMemo(
    () => new Set((settings.closedServers || []).map((v) => String(v))),
    [settings.closedServers],
  );
  const serverOptions = useMemo(
    () => SERVER_CHOICES.filter((o) => !closedServers.has(o.value)),
    [closedServers],
  );

  // Server yang baru saja ditutup admin: pindahkan user ke server lain yang masih terbuka.
  useEffect(() => {
    if (!closedServers.has(String(server))) return;
    const next = SERVER_CHOICES.find((o) => !closedServers.has(o.value));
    if (!next) return;
    setLoading(true);setServices([]);setCategory('');setServiceId('');setTarget('');setQuantity('');setComments('');setDescriptionRead(false);setTargetConfirmed(false);setSuccessInfo(null);
    setOrderNotice({ ok: false, message: 'Server yang dipilih sedang ditutup sementara oleh admin. Pesanan dialihkan ke server lain yang masih terbuka.' });
    setServer(next.value === '2' ? 2 : next.value === '4' ? 4 : 1);
  }, [closedServers, server]);

  useEffect(() => {
    let alive = true;
    setLoading(true);setServices([]);setCategory('');setServiceId('');setOrderNotice(null);
    fetchServices(server).then((result) => {
      if (!alive) return;
      if (result.ok) {
        setServices(result.services);
        // Pilih otomatis layanan dari ?service=ID (mis. dari tombol keranjang di Overview)
        const pre = preselectId ? result.services.find((x) => (x.id === preselectId || x.name === preselectId) && !closedServers.has(String(x.source))) : undefined;
        if (pre) {
          setCategory(normCategory(pre.category));
          setServiceId(pre.id);
        }
      }
      if (!result.ok) setOrderNotice({ ok: false, message: result.message });
      setLoading(false);
    });
    return () => { alive = false; };
  }, [server]);

  /**
   * Layanan yang boleh dipesan: buang layanan milik server yang ditutup admin
   * (mis. layanan Google Maps Review yang digabung ke daftar Server 1).
   */
  const openServices = useMemo(
    () => services.filter((s) => !closedServers.has(String(s.source))),
    [services, closedServers],
  );

  // Kunci kategori dinormalisasi (huruf kecil + spasi tunggal) supaya varian
  // "Audiomack"/"Audiomack " /"AUDIOMACK" tetap SATU kelompok, tidak terpisah.
  const categoryOptions = useMemo<Option[]>(() => {
    const seen = new Map<string, string>();
    for (const item of openServices) {
      const raw = item.category.trim();
      if (!raw) continue;
      const key = normCategory(raw);
      if (!seen.has(key)) seen.set(key, raw);
    }
    return Array.from(seen.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [openServices]);
  const filteredServices = useMemo(() => category ? openServices.filter((s) => normCategory(s.category) === category) : openServices, [openServices, category]);
  const serviceOptions = useMemo<Option[]>(() => filteredServices.map((s) => ({ value: s.id, label: s.name, iconHint: `${s.name} ${s.category}` })), [filteredServices]);
  const selected = useMemo(() => openServices.find((s) => s.id === serviceId) || null, [openServices, serviceId]);
  useEffect(() => { setDescriptionRead(false);setTargetConfirmed(false); }, [serviceId, category]);
  useEffect(() => { setTargetConfirmed(false); }, [target]);
  const description = selected ? parseDescription(selected.description) : null;
  const isCustomComment = (server === 1 || server === 4) && isCustomCommentService(selected);

  // For custom-comment services the unit is counted per comment line (enter).
  const commentLines = useMemo(
    () => comments.split('\n').map((line) => line.trim()).filter(Boolean),
    [comments],
  );
  const manualQty = Number(quantity) || 0;
  const qty = isCustomComment ? commentLines.length : manualQty;

  const rate = selected ? applyMarkup(selected.rate, user?.plusActive) || 0 : 0;
  const price = Math.round((qty / 1000) * rate);

const handleOrder = async () => {
    if (ordering || loading || !user || !selected || !target.trim() || qty <= 0 || !descriptionRead || !targetConfirmed) return;

    if (user.balance < price) {
      setOrderNotice({ ok: false, message: 'Saldo Anda tidak mencukupi untuk melakukan pemesanan ini.' });
      return;
    }

    const captured = { name: selected.name, target: target.trim(), qty };
    setOrdering(true);
    setOrderNotice(null);
    setSuccessInfo(null);

   const result = await placeOrder({
  server: selected.source ?? server,
  serviceId: selected.source === 3 ? selected.id.replace(/^M3:/, '') : selected.id, // prefix M3: dilepas untuk Medanpedia
  serviceName: selected.name, // <- ini juga
  link: target,
  quantity: qty,
  comments: isCustomComment ? commentLines.join('\n') : undefined,
  price: price
})
    setOrdering(false);

    // order.php membalas ok:true juga saat provider sedang kosong (order masuk antrian manual).
    // ok:false = order TIDAK dibuat (mis. saldo user kurang) → saldo tidak dipotong.
    const orderIdFinal = result.orderId || '';
    const orderStatus = 'pending';

    if (result.ok && orderIdFinal) {
      const now = new Date();
      const chargedPrice = result.price ?? price;
      topUp(-chargedPrice);
      setSuccessInfo({
  name: captured.name,
  target: captured.target,
  quantity: captured.qty, // <-- TAMBAH INI
  at: now
});

      addOrder({
        serviceName: captured.name,
        orderId: orderIdFinal,
        quantity: captured.qty,
        price: chargedPrice,
        createdAt: now.getTime(),
        status: orderStatus,
      });

     // Riwayat pesanan & pendapatan child panel dicatat oleh order.php di server
     // (dulu dikirim lagi dari browser → riwayat dobel & harga bisa dipalsukan).

      const successMessage = orderIdFinal.startsWith('S2-PENDING-') || orderIdFinal.startsWith('S3-PENDING-') ? result.message : `Pesanan berhasil dibuat. ID #${orderIdFinal}`;
      setOrderNotice({ ok: true, message: successMessage });

      setDescriptionRead(false);setTargetConfirmed(false);
      setTarget('');
      setQuantity('');
      setComments('');
    } else {
      setOrderNotice({ ok: false, message: result.message });
    }
  };
    const firstName = user?.username?.split(' ')[0] || user?.email?.split('@')[0] || 'Bos';

  return (
  /* Mobile memakai panduan lipat; desktop menempatkan panduan di kanan form. */
  <div
    className="xl:grid xl:grid-cols-[minmax(0,1fr)_460px] xl:gap-5"
    data-buat-pesanan-layout="kiri-kanan"
  >
    <div className="min-w-0 xl:col-start-1 xl:row-start-1"><OrderGuideCard /></div>

    <ElectricBorder active={aiOpen} color="#7df9ff" speed={1} chaos={0.5} spread={0.6} strands={3} thickness={1.5} borderRadius={18} className={`w-full min-w-0 xl:col-start-1 xl:row-start-2 ${aiOpen ? 'electric-border--active' : ''}`}>
      <div hidden={!aiOpen} id="smm-ai-floating" role="dialog" aria-label="Pesan dengan AI" onKeyDown={(event) => { if (event.key === 'Escape') closeAi(); }} className="absolute inset-x-3 top-12 z-20 max-h-[min(75vh,620px)] overflow-y-auto rounded-[18px] shadow-2xl sm:left-auto sm:right-4 sm:w-[min(440px,calc(100%-2rem))]">
        <AiAssistantCard
          userName={firstName} visible={aiOpen}
          smmChat={{
            services: openServices, loading, plusActive: user?.plusActive, server, open: aiOpen,
            onClose: closeAi,
            onSelect: (item) => {
              if (ordering || loading) return;
              const actual = openServices.find((s) => s.id === item.id && normCategory(s.category) === normCategory(item.category));
              if (!actual) return;
              setCategory(normCategory(actual.category)); setServiceId(actual.id);
              setTarget(''); setQuantity(''); setComments(''); setDescriptionRead(false); setTargetConfirmed(false); setSuccessInfo(null); setOrderNotice(null);
              closeAi();
              document.querySelector('[data-kartu-form="buat-pesanan"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            },
          }}
          category={category} serviceName={selected?.name ?? null} servicePriceText={selected ? formatRupiah(rate) : undefined}
          hasTarget={target.trim().length > 0} qty={qty} priceText={formatRupiah(price)} ordering={ordering} orderNotice={orderNotice}
        />
      </div>
      <div
        data-kartu-form="buat-pesanan"
        className="w-full min-w-0 rounded-[18px] px-4 py-5 sm:px-6 lg:px-7"
        style={{ background: COLOR.surface, boxShadow: '0 22px 48px -22px rgba(23,32,51,.32), 0 6px 16px -10px rgba(23,32,51,.14)' }}
      >
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-[18px] w-[18px]" style={{ color: COLOR.primary }} strokeWidth={2} />
          <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: COLOR.dark }}>
            Buat Pesanan
          </h2>
        </div>
        <div className="flex items-center gap-2">
        <button ref={aiTriggerRef} type="button" onClick={() => setAiOpen((open) => !open)} aria-expanded={aiOpen} aria-controls="smm-ai-floating" className="rounded-lg px-2 py-2 text-[11.5px] font-semibold text-cyan-700 hover:bg-cyan-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 dark:text-cyan-300 dark:hover:bg-slate-800">Pesan dengan AI</button>
        <button
          type="button"
          onClick={() => document.getElementById('buat-pesanan-kategori')?.click()}
          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-90 active:opacity-80"
          style={{ background: COLOR.primary }}
        >
          <Tag className="h-3 w-3" strokeWidth={2.2} />
          Kategori
        </button>
        </div>
      </div>

      <div className="my-3.5 h-px w-full" style={{ background: COLOR.border }} />

{/* Success alert — pinned to the very top of the card */}

{successInfo && (
  <div
    role="status"
    className="mb-4 flex items-start gap-3 rounded-2xl border-emerald-300 bg-gradient-to-br from-emerald-50 to-emerald-100/70 p-4 shadow-sm dark:border-emerald-700/50 dark:from-emerald-900/25 dark:to-emerald-900/15"
  >
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-md shadow-emerald-500/30">
      <CheckCircle2 className="h-5 w-5" strokeWidth={2.4} />
    </span>

    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-2">
        <p className="font-display text-[14px] font-extrabold text-emerald-800 dark:text-emerald-300">
          Pesanan sukses dibuat!
        </p>
        <button
          onClick={() => {
            const textToCopy = `Pesanan sukses dibuat!\nLayanan: ${successInfo.name}\nTarget: ${successInfo.target}\nJumlah: ${successInfo.quantity}\nTanggal: ${new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(successInfo.at)}`;
            navigator.clipboard.writeText(textToCopy);
          }}
          className="shrink-0 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 transition-all hover:bg-emerald-500/20 active:scale-95 dark:bg-emerald-400/10 dark:text-emerald-300"
        >
          Copy
        </button>
      </div>

      <dl className="mt-1.5 space-y-0.5 text-[12px] leading-relaxed text-emerald-800/90 dark:text-emerald-300/90">
        <div className="flex gap-1.5">
          <dt className="shrink-0 font-semibold">Layanan:</dt>
          <dd className="min-w-0 font-medium break-words">{successInfo.name}</dd> {/* <-- FIX: hapus truncate, ganti break-words */}
        </div>
        <div className="flex gap-1.5">
          <dt className="shrink-0 font-semibold">Target:</dt>
          <dd className="min-w-0 font-medium font-mono text-[11.5px] break-words">{successInfo.target}</dd> {/* <-- FIX: hapus truncate */}
        </div>
        <div className="flex gap-1.5"> {/* <-- TAMBAH INI */}
          <dt className="shrink-0 font-semibold">Jumlah:</dt>
          <dd className="font-medium">{successInfo.quantity.toLocaleString('id-ID')}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="shrink-0 font-semibold">Tanggal:</dt>
          <dd className="font-medium">
            {new Intl.DateTimeFormat('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            }).format(successInfo.at)}
          </dd>
        </div>
      </dl>
    </div>
  </div>
)}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start lg:gap-8">
        {/* ============ KIRI: input pesanan ============ */}
        <div className="space-y-5">
        <FormSection label="Server">
          <CustomSelect id="buat-pesanan-server" wrapText value={String(server)} options={serverOptions} disabled={ordering || !serverOptions.length} placeholder={serverOptions.length ? 'Pilih...' : 'Semua server sedang ditutup'} onChange={(value) => {
            if (value === String(server)) return;
            setLoading(true);setServices([]);setCategory('');setServiceId('');setTarget('');setQuantity('');setComments('');setDescriptionRead(false);setTargetConfirmed(false);setSuccessInfo(null);setServer(value === '2' ? 2 : value === '4' ? 4 : 1);
          }} />
        </FormSection>
         {/* 1. Kategori */}
        <FormSection label="Kategori">
          <CustomSelect
            id="buat-pesanan-kategori"
            value={category}
            options={categoryOptions}
            disabled={loading}
            searchable
            searchPlaceholder="Cari kategori..."
            showBrand
            server2Icons={server === 2}
            widePanel
            onChange={(value) => {
              setCategory(value);
              setServiceId('');
            }}
          />
        </FormSection>

        {/* 2. Layanan */}
        <FormSection label="Layanan">
          <CustomSelect
            showBrand={server === 2 || server === 4}
            server2Icons={server === 2}
            id="buat-pesanan-layanan"
            value={serviceId}
            options={serviceOptions}
            disabled={!category || loading}
            wrapText
            searchable
            searchPlaceholder="Cari layanan..."
            onChange={setServiceId}
          />
        </FormSection>

        {/* 3. Detail layanan (MOBILE/tablet) — dipindah ke bawah kolom Layanan
            supaya terbaca SEBELUM mengisi target. Di desktop card ini tetap di
            kolom kanan, jadi slot ini disembunyikan (lg:hidden). */}
        {selected ? (
          <div className="lg:hidden">
            <ServiceDetailCard posisi="mobile" service={selected} description={description} plusActive={user?.plusActive} />
          </div>
        ) : null}

        {/* 4. Target */}
        <FormSection label="Target (URL atau Username)">
          <input
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            placeholder="https://instagram.com/username"
            className="h-11 w-full rounded-xl border bg-white px-3.5 text-[13.5px] outline-none transition-colors focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
            style={{ borderColor: COLOR.border }}
          />
          {/* Pratinjau tautan target (otomatis hilang bila bukan URL / tidak ada pratinjau) */}
          <LinkPreview target={target} />
        </FormSection>

        {/* Custom Comments field */}
        {isCustomComment && (
          <FormSection label="Komentar (1 baris = 1 komentar)">
            <textarea
              value={comments}
              onChange={(event) => setComments(event.target.value)}
              placeholder={'Tulis komentar di sini…\nSatu komentar per baris (tekan Enter)'}
              rows={5}
              className="w-full resize-y rounded-xl border bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed outline-none transition-colors focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              style={{ borderColor: COLOR.border }}
            />
            <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
              Jumlah komentar:{' '}
              <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                {commentLines.length}
              </span>
            </p>
          </FormSection>
        )}

        {/* 5. Jumlah Order */}
        <FormSection label="Jumlah Order">
          {isCustomComment ? (
            <div
              className="flex h-11 w-full items-center rounded-xl border bg-slate-50 px-3.5 font-mono text-[13.5px] text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
              style={{ borderColor: COLOR.border }}
            >
              {commentLines.length} <span className="ml-1 text-slate-400 dark:text-slate-400">(otomatis dari baris komentar)</span>
            </div>
          ) : (
            <>
              <input
                type="number"
                min={selected?.min || undefined}
                max={selected?.max || undefined}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="1000"
                className="h-11 w-full rounded-xl border bg-white px-3.5 font-mono text-[13.5px] outline-none transition-colors focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                style={{ borderColor: COLOR.border }}
              />
              {selected && (
                <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                  Min {selected.min?.toLocaleString('id-ID') || '—'} · Max{' '}
                  {selected.max?.toLocaleString('id-ID') || '—'}
                </p>
              )}
            </>
          )}
        </FormSection>

        {/* 6. Harga */}
        <FormSection label="Harga">
          <div
            className="rounded-xl border-2 p-3.5"
            style={{ borderColor: COLOR.primary, background: 'var(--by-active)' }}
          >
            <p className="font-display text-[22px] font-extrabold" style={{ color: COLOR.primary }}>
              {formatRupiah(price)}
            </p>
            <p className="mt-0.5 text-[10.5px]" style={{ color: COLOR.secondary }}>
              Harga dihitung otomatis berdasarkan jumlah order
            </p>
            {user?.plusActive ? (
              <p className="mt-1.5 flex items-center gap-1 text-[10.5px] font-bold" style={{ color: COLOR.primary }}>
                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
                Harga Boosteryuk Plus
              </p>
            ) : (
              <p className="mt-1 text-[10.5px] font-medium" style={{ color: COLOR.primary }}>
                Upgrade ke Boosteryuk Plus untuk harga lebih murah!
              </p>
            )}
          </div>
        </FormSection>

        {/* Checkbox */}
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={descriptionRead}
            onChange={(event) => setDescriptionRead(event.target.checked)}
            className="h-[15px] w-[15px] shrink-0 rounded"
            style={{ accentColor: COLOR.primary }}
          />
          <span className="text-[12.5px]" style={{ color: COLOR.secondary }}>
            Sudah membaca deskripsi layanan
          </span>
        </label>

        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={targetConfirmed} onChange={(event) => setTargetConfirmed(event.target.checked)} className="h-[15px] w-[15px] shrink-0 rounded" style={{ accentColor: COLOR.primary }} />
          <span className="text-[12.5px]" style={{ color: COLOR.secondary }}>Target yang di masukan sudah benar.</span>
        </label>

        {/* Pesan Button */}
        <TransactionButton
          onClick={handleOrder}
          disabled={loading || !user || !selected || !target.trim() || qty <= 0 || !descriptionRead || !targetConfirmed || ordering}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14px] font-bold text-white shadow-lg shadow-cyan-600/20 transition-all hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"

        >
          {ordering ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Memproses…
            </>
          ) : (
            <>
              <ShoppingCart className="h-4 w-4" strokeWidth={2.4} />
              Pesan
            </>
          )}
        </TransactionButton>

        {orderNotice && (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-start gap-2 rounded-xl border px-3 py-3 text-[12px] leading-relaxed ${
              orderNotice.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800/60'
                : 'border-rose-200 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800/60'
            }`}
          >
            {orderNotice.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.4} />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.4} />
            )}
            <span className="font-semibold">{orderNotice.message}</span>
          </div>
        )}
        </div>

        {/* ============ KANAN: detail layanan (sticky, khusus DESKTOP) ============
            Di mobile card ini sudah dipindah ke bawah kolom "Layanan", jadi kolom
            kanan disembunyikan di bawah lg dan tidak ada isi yang dobel. */}
        <div className="hidden lg:sticky lg:top-24 lg:block">
          {selected ? (
            <ServiceDetailCard posisi="desktop" service={selected} description={description} plusActive={user?.plusActive} />
          ) : (
            <div
              className="flex min-h-[90px] w-full items-center justify-center rounded-xl border p-3.5 text-[12.5px]"
              style={{ borderColor: COLOR.border, color: 'var(--by-placeholder)', background: COLOR.muted }}
            >
              {loading ? 'Memuat layanan…' : 'Pilih layanan untuk melihat deskripsi'}
            </div>
          )}
        </div>
      </div>
    </div>

    </ElectricBorder>

    {/* Panduan desktop mengisi kolom kanan di samping form. */}
    <aside
      className="min-w-0 xl:relative xl:col-start-2 xl:row-start-1 xl:row-span-2"
      data-panduan-samping="true"
      aria-label="Panel panduan pemesanan desktop"
    >
      <img
        src="/guides/ayo-membaca-transparan.webp"
        alt="Ayo Membaca! Panduan Pemesanan"
        width="398"
        height="482"
        className="pointer-events-none hidden xl:absolute xl:bottom-full xl:left-1/2 xl:block xl:w-[200px] xl:-translate-x-1/2"
      />
      <OrderGuidePanel />
    </aside>
  </div>
  );
}

export function FormSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-[12px] font-medium" style={{ color: COLOR.secondary }}>
        {label}
      </label>
      {children}
    </div>
  );
}
