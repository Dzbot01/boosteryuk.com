import { CustomSelect } from './CustomSelect';
import SmmPlatformFilter, { matchesSmmPlatform, type SmmPlatform } from './SmmPlatformFilter';
export { CustomSelect } from './CustomSelect';
import TransactionButton from './TransactionButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardList,
  LoaderCircle,
  ShoppingCart,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrderHistory } from '../context/OrderHistoryContext';
import AiAssistantCard from './AiAssistantCard';
import ElectricBorder from './ElectricBorder/ElectricBorder';
import LinkPreview from './LinkPreview';
import { applyMarkup, formatRate, fetchServices, isCustomCommentService, type ServiceItem } from '../services/servicesApi';
import { EMOJI_KEYBOARD_GROUPS, WA_REACTION_PROMO_MAX_QTY, isWaReactionPromoService } from '../data/waReactionPromo';
import { targetPlaceholderFor } from '../lib/targetPlaceholder';
import { placeOrder } from '../services/checkoutApi';
import { useSiteSettings } from '../context/SiteSettingsContext';
import SnowDark from './SnowDark';


/** Pilihan Nama Squad yang dicatat bersama pesanan. */
const SQUAD_OPTIONS = ['RRQ (RRQ Academy)', '#1 (Nevermind)', 'ig (Imperial Glory)', 'ONIC (Onic Esports)', 'TLID (EAM LIQUID)'];
const PLATFORM_IDS: SmmPlatform[] = ['all', 'mobile-legends', 'roblox', 'tiktok', 'instagram', 'whatsapp', 'facebook', 'youtube', 'googlemaps', 'telegram', 'linkedin', 'shopee', 'snackvideo', 'spotify', 'threads', 'x', 'tokopedia', 'twitch'];

function OrderGuideCard() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-4 xl:hidden" data-panduan-mobile="true">
      <SnowDark block depth={8} className="w-full">
        <section
          className="w-full rounded-[18px] border border-cyan-100 bg-white px-4 py-4 shadow-[0_14px_36px_-18px_rgba(23,32,51,.22)] dark:border-slate-700 dark:bg-slate-900 sm:px-5"
          aria-label="Panduan Pemesanan"
        >
          <div className="flex items-center gap-2">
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
              className="ml-auto flex h-8 shrink-0 items-center justify-center rounded-full border px-3 text-[11px] font-semibold transition-colors duration-150 hover:bg-slate-100 dark:hover:bg-slate-800"
              style={{ borderColor: COLOR.border, color: COLOR.primary }}
            >
              {open ? 'Tutup' : 'Buka'}
            </button>
          </div>
          {open && (
            <div id="panduan-pemesanan-isi" className="mt-3">
              <OrderGuideContent />
            </div>
          )}
        </section>
      </SnowDark>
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
    <SnowDark block depth={9} className="w-full">
      <section
        aria-label="Panduan Pemesanan"
        data-panduan-vertikal="true"
        className="hidden overflow-hidden rounded-[18px] border border-cyan-100 bg-white shadow-[0_14px_36px_-18px_rgba(23,32,51,.22)] dark:border-slate-700 dark:bg-slate-900 xl:absolute xl:inset-0 xl:flex xl:flex-col"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-4 py-3.5 dark:border-slate-700/60">
          <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: COLOR.dark }}>
            Panduan Pemesanan
          </h2>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <OrderGuideContent />
        </div>
      </section>
    </SnowDark>
  );
}

/** Isi panduan dipakai bersama di mobile dan desktop. */
function OrderGuideContent() {
  return (
    <div className="space-y-5 text-[12px] leading-relaxed" style={{ color: COLOR.secondary }}>
      <section aria-label="Wajib Dibaca">
        <h3 className="mb-2 text-[13px] font-bold" style={{ color: COLOR.dark }}>Wajib Dibaca!</h3>
        <ul className="list-disc space-y-2 pl-4">
          <li>Sebelum melakukan pemesanan Instagram Followers, pastikan fitur "Laporkan untuk Ditinjau" pada akun Instagram target sudah dinonaktifkan. Cara menonaktifkan fitur tersebut dapat kamu lihat pada gambar di bawah ini.
            <img src="/guides/instagram-flag-for-review.png" alt="Contoh pengaturan Instagram untuk menonaktifkan fitur Laporkan untuk Ditinjau" loading="lazy" className="mx-auto mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 sm:w-[380px] sm:max-w-full" />
          </li>
          <li>Kami tidak bertanggung jawab apabila pesanan gagal karena fitur "Laporkan untuk Ditinjau" tidak dinonaktifkan pada akun Instagram target</li>
          <li>Silakan hubungi admin pada halaman Contact Support untuk menyampaikan komplain terkait pesanan</li>
        </ul>
      </section>
      <section aria-label="Rules Pemesanan">
        <h3 className="mb-2 text-[13px] font-bold" style={{ color: COLOR.dark }}>Rules Pemesanan:</h3>
        <ul className="list-disc space-y-2 pl-4">
          <li>Pastikan Anda menginput data yang benar sesuai dengan format pada kolom <strong>deskripsi</strong>, karena kami tidak dapat <strong>membatalkan pesanan</strong>.</li>
          <li><strong>Jangan</strong> menggunakan <strong>lebih dari satu layanan sekaligus</strong> untuk data/target yang sama. Harap tunggu status <em>Success</em> pada pesanan sebelumnya sebelum melakukan pemesanan pada data/target yang sama. Hal ini <strong>tidak akan membantu mempercepat pesanan Anda</strong> karena kedua pesanan dapat berstatus <em>Success</em>, tetapi target hanya akan tercapai dari salah satu pesanan dan <strong>tidak ada pengembalian dana</strong>.</li>
          <li>Setelah pesanan berhasil, apabila data/target yang diinput tidak ditemukan (diubah atau menjadi privat), pesanan akan otomatis menjadi <em>Success</em> dan <strong>tidak ada pengembalian dana</strong>.</li>
          <li>Jika status pesanan <em>Error</em>, saldo Anda akan otomatis dikembalikan.</li>
          <li>Jumlah <strong>Maksimal Pesanan</strong> menunjukkan kapasitas layanan tersebut untuk satu target, bukan kapasitas dalam satu kali pemesanan. Apabila Anda telah menggunakan seluruh kapasitas <strong>Maksimal Pesanan</strong> layanan tersebut, Anda tidak dapat menggunakan layanan itu kembali dan harus menggunakan layanan lainnya. Oleh karena itu, kami menyediakan berbagai layanan dengan kapasitas <strong>Maksimal Pesanan</strong> yang lebih besar.</li>
          <li>Dengan melakukan pemesanan, Anda dianggap telah memahami dan menyetujui <strong><em>Syarat &amp; Ketentuan.</em></strong></li>
        </ul>
      </section>
      <section aria-label="Penting">
        <h3 className="mb-2 text-[13px] font-bold" style={{ color: COLOR.dark }}>Penting!</h3>
        <ul className="list-disc space-y-2 pl-4">
          <li>Jika Anda mendapatkan pesan gagal saat melakukan pemesanan, silakan informasikan layanan tersebut pada Admin.</li>
        </ul>
      </section>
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
  const preselectCategory = searchParams.get('kategori') || '';
  const preselectPlatform = searchParams.get('platform') || '';
  const server = 1;
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [platform, setPlatform] = useState<SmmPlatform>('all');
  const [serviceId, setServiceId] = useState('');
  const [descriptionRead, setDescriptionRead] = useState(false);
  const [targetConfirmed, setTargetConfirmed] = useState(false);
  const [target, setTarget] = useState('');
  const [quantity, setQuantity] = useState('');
  const [comments, setComments] = useState('');
  const [squadName, setSquadName] = useState('');
  const [emoji, setEmoji] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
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
          const platformParam = preselectPlatform as SmmPlatform;
          const matchingPlatform = PLATFORM_IDS.includes(platformParam) && matchesSmmPlatform(pre.category, platformParam);
          setPlatform(matchingPlatform ? platformParam : 'all');
          setCategory(normCategory(pre.category));
          setServiceId(pre.id);
        } else if (preselectCategory) {
          const cat = result.services.find((x) => normCategory(x.category) === normCategory(preselectCategory));
          if (cat) {
            const platformParam = preselectPlatform as SmmPlatform;
            setPlatform(PLATFORM_IDS.includes(platformParam) && matchesSmmPlatform(cat.category, platformParam) ? platformParam : 'all');
            setCategory(normCategory(cat.category));
          }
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
    () => closedServers.has('1') ? [] : services.filter((s) => !closedServers.has(String(s.source))),
    [services, closedServers],
  );

  // Kunci kategori dinormalisasi (huruf kecil + spasi tunggal) supaya varian
  // "Audiomack"/"Audiomack " /"AUDIOMACK" tetap SATU kelompok, tidak terpisah.
  const categoriesForPlatform = (value: SmmPlatform): Option[] => {
    const seen = new Map<string, string>();
    for (const item of openServices) {
      if (!matchesSmmPlatform(item.category, value)) continue;
      const raw = item.category.trim();
      if (!raw) continue;
      const key = normCategory(raw);
      if (!seen.has(key)) seen.set(key, raw);
    }
    return Array.from(seen.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  };
  const categoryOptions = categoriesForPlatform(platform);
  const filteredServices = useMemo(() => category ? openServices.filter((s) => normCategory(s.category) === category) : [], [openServices, category]);
  const serviceOptions = useMemo<Option[]>(() => filteredServices.map((s) => ({ value: s.id, label: s.name, iconHint: `${s.name} ${s.category}` })), [filteredServices]);
  const selected = useMemo(() => openServices.find((s) => s.id === serviceId) || null, [openServices, serviceId]);
  useEffect(() => { setDescriptionRead(false);setTargetConfirmed(false); }, [serviceId, category]);
  useEffect(() => { setTargetConfirmed(false); }, [target]);
  const description = selected ? parseDescription(selected.description) : null;
  const isCustomComment = isCustomCommentService(selected);
  const isSquadOrder = selected?.id.startsWith('V1:') === true && normCategory(selected.category) === 'mobile legend squad verified';
  const isWaReactionPromo = isWaReactionPromoService(selected?.id) || isWaReactionPromoService(selected?.name);
  useEffect(() => { setSquadName(''); setEmoji(''); setShowEmojiPicker(false); }, [serviceId]);

  // For custom-comment services the unit is counted per comment line (enter).
  const commentLines = useMemo(
    () => comments.split('\n').map((line) => line.trim()).filter(Boolean),
    [comments],
  );
  const manualQty = Number(quantity) || 0;
  // Layanan promo tidak memakai input jumlah (tetap Max 1,5RB = 1500), sehingga
  // tombol Pesan tidak boleh menunggu field quantity yang memang tidak ada.
  const qty = isWaReactionPromo ? WA_REACTION_PROMO_MAX_QTY : isCustomComment ? commentLines.length : manualQty;

  const rate = selected ? applyMarkup(selected.rate, user?.plusActive, selected.id) || 0 : 0;
  // Promo reaction: harga paket Rp5.000 tetap (bukan per 1.000), non-SMM normal per 1.000.
  const price = isWaReactionPromo ? rate : Math.round((qty / 1000) * rate);

const handleOrder = async () => {
    if (ordering || loading || closedServers.has('1') || !user || !selected || !target.trim() || qty <= 0 || !descriptionRead || !targetConfirmed || (isSquadOrder && !squadName.trim()) || (isWaReactionPromo && !emoji)) return;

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
  squadName: isSquadOrder ? squadName.trim() : undefined,
  emoji: isWaReactionPromo ? emoji : undefined,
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

      const successMessage = orderIdFinal.startsWith('S2-PENDING-') || orderIdFinal.startsWith('S3-PENDING-') || orderIdFinal.startsWith('V1-PENDING-') ? result.message : `Pesanan berhasil dibuat. ID #${orderIdFinal}`;
      setOrderNotice({ ok: true, message: successMessage });

      setDescriptionRead(false);setTargetConfirmed(false);
      setTarget('');
      setQuantity('');
      setSquadName('');
      setEmoji('');
      setShowEmojiPicker(false);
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
              setPlatform('all'); setCategory(normCategory(actual.category)); setServiceId(actual.id);
              setTarget(''); setQuantity(''); setComments(''); setEmoji(''); setShowEmojiPicker(false); setDescriptionRead(false); setTargetConfirmed(false); setSuccessInfo(null); setOrderNotice(null);
              closeAi();
              document.querySelector('[data-kartu-form="buat-pesanan"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            },
          }}
          category={category} serviceName={selected?.name ?? null} servicePriceText={selected ? formatRupiah(rate) : undefined}
          hasTarget={target.trim().length > 0} qty={qty} priceText={formatRupiah(price)} ordering={ordering} orderNotice={orderNotice}
        />
      </div>
      <SnowDark block depth={11} className="w-full">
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
        <button ref={aiTriggerRef} type="button" onClick={() => setAiOpen((open) => !open)} aria-expanded={aiOpen} aria-controls="smm-ai-floating" className="rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600" style={{ background: COLOR.primary }}>Pesan dengan AI</button>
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

      <SmmPlatformFilter value={platform} disabled={loading || ordering} onChange={(value) => {
        const first = categoriesForPlatform(value)[0];
        setPlatform(value); setCategory(first?.value ?? ''); setServiceId(''); setDescriptionRead(false); setTargetConfirmed(false);
      }} />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start lg:gap-8">
        {/* ============ KIRI: input pesanan ============ */}
        <div className="space-y-5">
        {closedServers.has('1') && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">Pemesanan Server 1 sedang ditutup sementara oleh admin.</p>}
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
            server2Icons={false}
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
            showBrand={false}
            server2Icons={false}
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

        {isSquadOrder && (
          <FormSection label="Nama Squad">
            <select aria-label="Nama Squad" value={squadName} onChange={(event) => setSquadName(event.target.value)} disabled={ordering} required className="h-11 w-full rounded-xl border bg-white px-3.5 text-[13.5px] outline-none focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-600 dark:bg-slate-800 dark:text-white" style={{ borderColor: COLOR.border }}>
              <option value="">Pilih nama squad...</option>
              {SQUAD_OPTIONS.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Nama squad dicatat untuk admin dan tidak dikirim ke penyedia.</p>
          </FormSection>
        )}

        {isWaReactionPromo && (
          <FormSection label="Emoji">
            <button
              type="button"
              data-wa-promo-emoji="true"
              aria-expanded={showEmojiPicker}
              onClick={() => setShowEmojiPicker((v) => !v)}
              className="flex h-11 w-full items-center gap-2 rounded-xl border bg-white px-3.5 text-left text-[13.5px] outline-none transition-colors focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              style={{ borderColor: COLOR.border }}
            >
              <span className="text-[20px]" aria-hidden="true">{emoji || '😀'}</span>
              <span className={emoji ? 'font-medium' : 'text-slate-400 dark:text-slate-400'}>
                {emoji
                  ? `Emoji utama: ${emoji} (jumlah terbanyak, diikuti emoji random lainnya)`
                  : 'Pilih 1 emoji utama'}
              </span>
            </button>
            {showEmojiPicker && (
              <div
                data-wa-promo-emoji-picker="true"
                className="mt-2 max-h-60 overflow-y-auto rounded-xl border bg-white p-3 shadow-lg dark:border-slate-600 dark:bg-slate-800"
                style={{ borderColor: COLOR.border }}
              >
                {EMOJI_KEYBOARD_GROUPS.map((group) => (
                  <div key={group.label} className="mb-2 last:mb-0">
                    <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">{group.label}</p>
                    <div className="grid grid-cols-9 gap-1 sm:grid-cols-12">
                      {group.emojis.map((item, idx) => (
                        <button
                          key={`${group.label}-${idx}-${item}`}
                          type="button"
                          aria-label={`Pilih emoji ${item}`}
                          aria-pressed={emoji === item}
                          onClick={() => { setEmoji(item); setShowEmojiPicker(false); }}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg text-[18px] transition-colors hover:bg-cyan-50 dark:hover:bg-slate-700 ${emoji === item ? 'bg-cyan-100 ring-2 ring-cyan-400 dark:bg-cyan-900/50' : ''}`}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
              Emoji utama mendapat jumlah terbanyak, disertai emoji random lainnya.
            </p>
          </FormSection>
        )}

        {/* 4. Target */}
        <FormSection label="Target (URL atau Username)">
          <input
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            placeholder={targetPlaceholderFor(
              selected?.category || categoryOptions.find((o) => o.value === category)?.label,
              platform,
              selected?.id,
            )}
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
          {isWaReactionPromo ? (
            <div
              className="flex h-11 w-full items-center rounded-xl border bg-slate-50 px-3.5 font-mono text-[13.5px] text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
              style={{ borderColor: COLOR.border }}
            >
              1.500 <span className="ml-1 text-slate-400 dark:text-slate-400">(Max 1,5RB · tetap Rp5.000)</span>
            </div>
          ) : isCustomComment ? (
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
              {isWaReactionPromo ? 'Harga paket promo tetap' : 'Harga dihitung otomatis berdasarkan jumlah order'}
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
          disabled={loading || closedServers.has('1') || !user || !selected || !target.trim() || qty <= 0 || !descriptionRead || !targetConfirmed || (isSquadOrder && !squadName.trim()) || (isWaReactionPromo && !emoji) || ordering}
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
      </SnowDark>

    </ElectricBorder>

    {/* Panduan desktop mengisi kolom kanan di samping form. */}
    <aside
      className="min-w-0 xl:relative xl:col-start-2 xl:row-start-1 xl:row-span-2"
      data-panduan-samping="true"
      aria-label="Panel panduan pemesanan desktop"
    >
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
