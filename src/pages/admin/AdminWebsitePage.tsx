import AiKnowledgeSettings from '../../components/admin/AiKnowledgeSettings';
import RootSliderSettings from '../../components/admin/RootSliderSettings';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Image as ImageIcon,
  Type,
  AlignLeft,
  Music,
  Megaphone,
  Upload,
  RotateCcw,
  Save,
  Trash2,
  Plus,
  Check,
  Eye,
  X,
  Sparkles,
  Wrench,
  Rocket,
  ShieldCheck,
  LayoutGrid,
  Clock3,
  Palette,
  Loader2,
  CircleAlert,
  Search,
  EyeOff,
} from 'lucide-react';
import Reveal from '../../components/Reveal';
import ThemeSettingsModal from '../../components/admin/ThemeSettingsModal';
import { findOrnamentSet } from '../../data/headerOrnaments';
import { useSiteSettings, type InfoItem } from '../../context/SiteSettingsContext';
import { SIDE_MENU_SETTINGS_ITEMS, type SideMenuSettingCategory } from '../../components/SideMenu';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Waktu upload berita otomatis dari new Date(), mis. "12 November 2026 14:05". */
function nowStamp(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())} ${BULAN[d.getMonth()]} ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function AdminWebsitePage() {
  const navigate = useNavigate();
  const {
    settings,
    updateSettings,
    setInfoItems,
    setMusicFile,
    setLogoFile,
    resetMusic,
    resetLogo,
    setFaviconFile,
    resetFavicon,
    sync,
  } = useSiteSettings();

  const [brandName, setBrandName] = useState(settings.brandName);
  const [brandSuffix, setBrandSuffix] = useState(settings.brandSuffix);
  const [footerText, setFooterText] = useState(settings.footerText);
  const [ovTitle, setOvTitle] = useState(settings.overviewTitle);
  const [ovSubtitle, setOvSubtitle] = useState(settings.overviewSubtitle);
  const [ovMessage, setOvMessage] = useState(settings.overviewMessage);
  const [infoItems, setLocalInfo] = useState<InfoItem[]>(settings.infoItems);
  const [saved, setSaved] = useState(false);
  const [musicName, setMusicName] = useState('');
  const [menuVisibilityOpen, setMenuVisibilityOpen] = useState(false);
  // Hapus ID lama yang pernah mengizinkan pengaturan root menyembunyikan akses Admin Panel Toko.
  const hiddenSideMenuIds = Array.isArray(settings.hiddenSideMenuIds)
    ? settings.hiddenSideMenuIds.filter((id) => id !== 'user:panel-admin')
    : [];
  const hiddenMenuCount = SIDE_MENU_SETTINGS_ITEMS.filter((item) => hiddenSideMenuIds.includes(item.id)).length;

  const setSideMenuVisibility = (id: string, visible: boolean) => {
    const next = new Set(hiddenSideMenuIds);
    if (visible) next.delete(id);
    else next.add(id);
    updateSettings({ hiddenSideMenuIds: Array.from(next) });
  };

  const logoInput = useRef<HTMLInputElement>(null);
  const faviconInput = useRef<HTMLInputElement>(null);
  const musicInput = useRef<HTMLInputElement>(null);
  const infoImageInput = useRef<HTMLInputElement>(null);
  const [uploadTargetId, setUploadTargetId] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  // Simpan Informasi: loading sampai server (site_settings.php) membalas, lalu alert.
  const [infoSaving, setInfoSaving] = useState(false);
  const [infoAlert, setInfoAlert] = useState<{ ok: boolean; msg: string } | null>(null);
  const infoStart = useRef(0);

  useEffect(() => {
    if (!infoSaving || (sync.status !== 'saved' && sync.status !== 'error')) return;
    // tampilkan spinner minimal 600ms agar terlihat
    const wait = Math.max(0, 600 - (Date.now() - infoStart.current));
    const t = window.setTimeout(() => {
      setInfoSaving(false);
      setInfoAlert(
        sync.status === 'saved'
          ? { ok: true, msg: 'Informasi berhasil disimpan dan sudah tampil untuk semua user.' }
          : { ok: false, msg: sync.message || 'Gagal menyimpan informasi.' },
      );
    }, wait);
    return () => window.clearTimeout(t);
  }, [sync, infoSaving]);

  useEffect(() => {
    if (!infoAlert) return;
    const t = window.setTimeout(() => setInfoAlert(null), infoAlert.ok ? 3000 : 6000);
    return () => window.clearTimeout(t);
  }, [infoAlert]);

  const flash = () => {
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  const saveBrand = () => {
    updateSettings({
      brandName: brandName.trim() || 'Booster',
      brandSuffix: brandSuffix.trim() || 'yuk',
      footerText: footerText.trim() || settings.footerText,
      overviewTitle: ovTitle.trim() || settings.overviewTitle,
      overviewSubtitle: ovSubtitle.trim() || settings.overviewSubtitle,
      overviewMessage: ovMessage.trim() || settings.overviewMessage,
    });
    flash();
  };

  const saveInfo = () => {
    if (infoSaving) return;
    infoStart.current = Date.now();
    setInfoAlert(null);
    setInfoSaving(true);
    // Berita lama yang masih "Baru saja"/kosong diberi stempel waktu sekarang.
    const stamped = infoItems.map((it) =>
      !it.time || it.time.trim().toLowerCase() === 'baru saja' ? { ...it, time: nowStamp() } : it,
    );
    setLocalInfo(stamped);
    setInfoItems(stamped);
  };

  const addInfo = () => {
    setLocalInfo((items) => [
      {
        id: Date.now(),
        tag: 'Update',
        title: 'Judul baru',
        desc: 'Isi deskripsi informasi di sini.',
        time: nowStamp(), // otomatis: waktu upload berita
      },
      ...items,
    ]);
  };

  const updateInfo = (id: number, patch: Partial<InfoItem>) => {
    setLocalInfo((items) => items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeInfo = (id: number) => {
    setLocalInfo((items) => items.filter((it) => it.id !== id));
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 pt-8 sm:px-6">
      <Reveal>
        <button
          onClick={() => navigate('/admin')}
          className="mb-6 inline-flex items-center gap-2 rounded-xl px-3 py-2 text-[13.5px] font-semibold text-slate-500 transition-all hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2.4} />
          Admin Panel
        </button>
      </Reveal>

      <Reveal delay={30}>
        <h1 className="font-display text-[28px] font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[32px]">
          Pengaturan Website
        </h1>
        <p className="mt-1.5 text-[13.5px] text-slate-500 dark:text-slate-400">
          Atur identitas brand, musik, dan papan informasi user.
        </p>
      </Reveal>

      {saved && (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12.5px] font-bold text-emerald-700 dark:border-emerald-800/40 dark:bg-emerald-900/20 dark:text-emerald-400">
          <Check className="h-4 w-4" strokeWidth={2.6} />
          Perubahan disimpan
        </div>
      )}

      {sync.status !== 'idle' && (
        <div
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-[12.5px] font-semibold ${
            sync.status === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/40 dark:bg-rose-900/20 dark:text-rose-400'
              : sync.status === 'saving'
                ? 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                : 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800/40 dark:bg-cyan-900/20 dark:text-cyan-400'
          }`}
        >
          {sync.message}
        </div>
      )}

      <RootSliderSettings />
      <AiKnowledgeSettings />

      {/* Logo */}
      <Reveal delay={45}>
        <Card title="Tema Website" icon={Palette}>
          <p className="text-[13px] text-slate-500 dark:text-slate-400">
            Ganti gambar hero dashboard, warna aksen brand, warna kartu header, warna tombol aktif side menu, dan
            aksesoris menggantung di bawah header (mis. ketupat &amp; lentera saat Ramadhan).
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {[settings.brandAccent, settings.headerTint, settings.menuActive].map((c, i) => (
              <span
                key={i}
                title={c || 'bawaan'}
                className="h-6 w-6 rounded-full ring-1 ring-slate-200 dark:ring-slate-700"
                style={{ backgroundColor: c || ['#0891b2', '#ffffff', '#0891b2'][i] }}
              />
            ))}
            <span className="text-[12px] text-slate-500 dark:text-slate-400">
              Aksesoris: {findOrnamentSet(settings.headerOrnament)?.name || 'tidak ada'}
              {settings.heroImageUrl ? ' · hero kustom' : ''}
            </span>
          </div>
          <button
            onClick={() => setThemeOpen(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm transition-all hover:bg-cyan-700 active:scale-95"
          >
            <Palette className="h-3.5 w-3.5" strokeWidth={2.4} />
            Atur Tema
          </button>
        </Card>
      </Reveal>
      <ThemeSettingsModal open={themeOpen} onClose={() => setThemeOpen(false)} />
      <SideMenuVisibilityModal
        open={menuVisibilityOpen}
        items={SIDE_MENU_SETTINGS_ITEMS}
        hiddenIds={hiddenSideMenuIds}
        sync={sync}
        onClose={() => setMenuVisibilityOpen(false)}
        onToggle={setSideMenuVisibility}
      />

      <Reveal delay={48}>
        <Card title="Tutup menu & halaman" icon={EyeOff}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                Pilih menu yang ingin ditutup. Menu yang ditutup otomatis hilang dari Side Menu dan halamannya diblokir di seluruh Child Panel. Akses inti Admin Panel Toko untuk pemilik panel tetap tersedia.
              </p>
              <p className="mt-2 text-[12px] font-bold text-slate-700 dark:text-slate-200">
                {hiddenMenuCount} menu ditutup · {SIDE_MENU_SETTINGS_ITEMS.length - hiddenMenuCount} menu tampil
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMenuVisibilityOpen(true)}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-cyan-600 px-4 text-[12.5px] font-bold text-white shadow-sm transition hover:bg-cyan-700 active:scale-95"
            >
              <Eye className="h-4 w-4" />
              Kelola Menu
            </button>
          </div>
        </Card>
      </Reveal>

      <Reveal delay={60}>
        <Card title="Logo Header" icon={ImageIcon}>
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
              <img src={settings.logoUrl} alt="Logo" className="h-12 w-12 object-contain" />
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => logoInput.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm transition-all hover:bg-cyan-700 active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={2.4} />
                Upload Logo
              </button>
              <button
                onClick={() => {
                  resetLogo();
                  flash();
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[12.5px] font-bold text-slate-600 transition-all hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.4} />
                Default
              </button>
            </div>
            <input
              ref={logoInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setLogoFile(f);
                  flash();
                }
              }}
            />
          </div>
        </Card>
      </Reveal>

      {/* Favicon */}
      <Reveal delay={75}>
        <Card title="Favicon (ikon tab browser)" icon={ImageIcon}>
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 bg-[conic-gradient(#e5e7eb_25%,#fff_0_50%,#e5e7eb_0_75%,#fff_0)] bg-[length:12px_12px] dark:border-slate-700">
              <img src={settings.faviconUrl} alt="Favicon" className="h-11 w-11 object-contain" />
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => faviconInput.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm transition-all hover:bg-cyan-700 active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={2.4} />
                Upload Favicon
              </button>
              <button
                onClick={() => {
                  resetFavicon();
                  flash();
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[12.5px] font-bold text-slate-600 transition-all hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.4} />
                Default
              </button>
            </div>
            <p className="w-full text-[11.5px] text-slate-400">PNG persegi berlatar transparan, mis. 192×192, maks 300 KB.</p>
            <input
              ref={faviconInput}
              type="file"
              accept="image/png,image/svg+xml,image/x-icon,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setFaviconFile(f);
                  flash();
                }
              }}
            />
          </div>
        </Card>
      </Reveal>

      {/* Brand + Footer */}
      <Reveal delay={90}>
        <Card title="Nama Brand & Footer" icon={Type}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                Nama brand (warna)
              </span>
              <input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="admin-input"
                placeholder="Booster"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                Suffix (hitam)
              </span>
              <input
                value={brandSuffix}
                onChange={(e) => setBrandSuffix(e.target.value)}
                className="admin-input"
                placeholder="yuk"
              />
            </label>
          </div>
          <label className="mt-4 block">
            <span className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
              <AlignLeft className="h-3 w-3" />
              Teks Footer
            </span>
            <input
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              className="admin-input"
              placeholder="© 2025 Boosteryuk · …"
            />
          </label>
          <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">Preview</p>
            <p className="mt-1 font-display text-[18px] font-extrabold">
              <span className="text-cyan-600">{brandName || 'Booster'}</span>
              <span className="text-slate-900 dark:text-white">{brandSuffix || 'yuk'}</span>
            </p>
            <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">{footerText}</p>
          </div>

          {/* ===== Kartu Informasi halaman Overview ===== */}
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Kartu Informasi (Halaman Overview)</p>
            <label className="block">
              <span className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Judul</span>
              <input value={ovTitle} onChange={(e) => setOvTitle(e.target.value)} className="admin-input" placeholder="Selamat datang di Boosteryuk" />
            </label>
            <label className="mt-3 block">
              <span className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Sub Judul</span>
              <input value={ovSubtitle} onChange={(e) => setOvSubtitle(e.target.value)} className="admin-input" placeholder="Panel SMM, VPS, dan Agen AI dalam satu tempat" />
            </label>
            <label className="mt-3 block">
              <span className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Isi Pesan</span>
              <textarea value={ovMessage} onChange={(e) => setOvMessage(e.target.value)} rows={4} className="admin-input" placeholder="Informasi website untuk user…" />
            </label>
          </div>
          <button
            onClick={saveBrand}
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 text-[13.5px] font-bold text-white shadow-md shadow-cyan-600/20 transition-all hover:bg-cyan-700 active:scale-[0.99]"
          >
            <Save className="h-4 w-4" strokeWidth={2.3} />
            Simpan Brand
          </button>
        </Card>
      </Reveal>

      {/* Musik */}
      <Reveal delay={120}>
        <Card title="Musik Latar" icon={Music}>
          <p className="text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
            Upload file MP3 baru untuk mengganti musik default. Tombol play di bottom navbar akan
            memakai file yang Anda pilih.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              onClick={() => musicInput.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm transition-all hover:bg-cyan-700 active:scale-95"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={2.4} />
              Upload Musik
            </button>
            <button
              onClick={() => {
                resetMusic();
                setMusicName('');
                flash();
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[12.5px] font-bold text-slate-600 transition-all hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.4} />
              Gunakan Default
            </button>
            <input
              ref={musicInput}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setMusicFile(f);
                  setMusicName(f.name);
                  flash();
                }
              }}
            />
          </div>
          {musicName && (
            <p className="mt-3 text-[12px] font-semibold text-cyan-700 dark:text-cyan-400">
              Aktif: {musicName}
            </p>
          )}
          <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-400">
            Sumber saat ini:{' '}
            <span className="font-mono">
              {settings.musicUrl.startsWith('blob:') ? 'File custom (session)' : settings.musicUrl}
            </span>
          </p>
        </Card>
      </Reveal>

      {/* Papan Informasi */}
      <Reveal delay={150}>
        <Card title="Berita (Halaman Overview)" icon={Megaphone}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              Semua konten modal informasi floating pada POV user dapat diedit di sini, termasuk
              gambar.
            </p>
            <button
              onClick={() => setShowPreview(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2 text-[12px] font-bold text-cyan-700 transition-all hover:bg-cyan-100 active:scale-95 dark:border-cyan-800/40 dark:bg-cyan-900/25 dark:text-cyan-400 dark:hover:bg-cyan-900/40"
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={2.3} />
              Preview Modal
            </button>
          </div>

          <div className="space-y-3">
            {infoItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/40"
              >
                <div className="grid gap-2 sm:grid-cols-[100px_1fr]">
                  <input
                    value={item.tag}
                    onChange={(e) => updateInfo(item.id, { tag: e.target.value })}
                    className="admin-input !pl-3 text-[12px] font-bold"
                    placeholder="Tag"
                  />
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-[42px] flex-1 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[12px] text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                      title="Waktu upload diisi otomatis"
                    >
                      <Clock3 className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                      {item.time && item.time.toLowerCase() !== 'baru saja' ? item.time : 'Otomatis saat disimpan'}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateInfo(item.id, { time: nowStamp() })}
                      className="h-[42px] shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-[11.5px] font-bold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      title="Ganti ke waktu sekarang"
                    >
                      Sekarang
                    </button>
                  </div>
                </div>
                <input
                  value={item.title}
                  onChange={(e) => updateInfo(item.id, { title: e.target.value })}
                  className="admin-input mt-2 !pl-3 font-semibold"
                  placeholder="Judul"
                />
                <textarea
                  value={item.desc}
                  onChange={(e) => updateInfo(item.id, { desc: e.target.value })}
                  rows={2}
                  className="admin-input mt-2 !h-auto !py-2.5 !pl-3"
                  placeholder="Deskripsi"
                />

                {/* Gambar (opsional) */}
                <div className="mt-2 flex items-center gap-2">
                  {item.image && (
                    <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                      <img src={item.image} alt="" className="h-full w-full object-cover" />
                      <button
                        onClick={() => updateInfo(item.id, { image: undefined })}
                        aria-label="Hapus gambar"
                        className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded bg-slate-900/70 text-white"
                      >
                        <X className="h-3 w-3" strokeWidth={3} />
                      </button>
                    </span>
                  )}
                  <button
                    onClick={() => {
                      setUploadTargetId(item.id);
                      infoImageInput.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11.5px] font-bold text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={2.2} />
                    {item.image ? 'Ganti Gambar' : 'Tambah Gambar'}
                  </button>
                </div>

                <button
                  onClick={() => removeInfo(item.id)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-bold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={addInfo}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[12.5px] font-bold text-slate-700 transition-all hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
              Tambah Info
            </button>
            <button
              onClick={saveInfo}
              disabled={infoSaving}
              aria-busy={infoSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-[12.5px] font-bold text-white shadow-sm transition-all hover:bg-cyan-700 active:scale-95 disabled:cursor-wait disabled:opacity-80 disabled:active:scale-100"
            >
              {infoSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.6} />
              ) : (
                <Save className="h-3.5 w-3.5" strokeWidth={2.4} />
              )}
              {infoSaving ? 'Menyimpan…' : 'Simpan Informasi'}
            </button>
          </div>

          <input
            ref={infoImageInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && uploadTargetId !== null) {
                const url = URL.createObjectURL(f);
                updateInfo(uploadTargetId, { image: url });
              }
            }}
          />
        </Card>
      </Reveal>

      {/* Preview modal — visual of the user-facing floating info modal */}
      {infoAlert && (
        <div
          role="alert"
          className="fixed inset-x-4 top-5 z-[80] mx-auto flex max-w-sm items-start gap-2.5 rounded-xl border bg-white px-4 py-3 text-[13px] shadow-lg dark:bg-slate-800 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 border-slate-200 dark:border-slate-700"
        >
          {infoAlert.ok ? (
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={2.8} />
          ) : (
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" strokeWidth={2.4} />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-bold text-slate-900 dark:text-white">{infoAlert.ok ? 'Berhasil disimpan' : 'Gagal menyimpan'}</p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">{infoAlert.msg}</p>
          </div>
          <button onClick={() => setInfoAlert(null)} aria-label="Tutup" className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {showPreview && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setShowPreview(false)} />
          <div className="relative flex max-h-[85vh] w-full max-w-[420px] flex-col overflow-hidden rounded-[28px] bg-white shadow-2xl shadow-black/40 dark:bg-slate-900">
            <div className="flex shrink-0 items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-700/60">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 shadow-md">
                <img src={settings.logoUrl} alt="" className="h-6 w-6 object-contain" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[16px] font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Informasi &amp; Pengumuman
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-400">{infoItems.length} pembaruan</p>
              </div>
              <button
                onClick={() => setShowPreview(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
              >
                <X className="h-4 w-4" strokeWidth={2.4} />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {infoItems.map((item) => (
                <InfoPreviewCard key={item.id} item={item} />
              ))}
            </div>
          </div>
        </div>
      )}

      <style>{`
        .admin-input {
          height: 42px;
          width: 100%;
          border-radius: 12px;
          border: 1px solid #e2e8f0;
          background: #fff;
          padding: 0 12px;
          font-size: 13.5px;
          color: #0f172a;
          outline: none;
          transition: all .2s;
        }
        .admin-input:focus {
          border-color: #06b6d4;
          box-shadow: 0 0 0 4px rgba(6,182,212,.12);
        }
        .dark .admin-input {
          border-color: #334155;
          background: rgba(51,65,85,.45);
          color: #f1f5f9;
        }
      `}</style>
    </div>
  );
}

type SideMenuFilter = 'Semua' | SideMenuSettingCategory;

function SideMenuVisibilityModal({
  open,
  items,
  hiddenIds,
  sync,
  onClose,
  onToggle,
}: {
  open: boolean;
  items: typeof SIDE_MENU_SETTINGS_ITEMS;
  hiddenIds: string[];
  sync: { status: 'idle' | 'saving' | 'saved' | 'error'; message: string };
  onClose: () => void;
  onToggle: (id: string, visible: boolean) => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SideMenuFilter>('Semua');

  useEffect(() => {
    if (!open) {
      setSearch('');
      setFilter('Semua');
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  const hidden = new Set(hiddenIds);
  const query = search.trim().toLowerCase();
  const filters: SideMenuFilter[] = ['Semua', 'Pemesanan', 'Lainnya'];
  const shown = items.filter((item) =>
    (filter === 'Semua' || item.category === filter) &&
    (!query || `${item.label} ${item.description}`.toLowerCase().includes(query)),
  );
  const visibleCount = items.length - items.filter((item) => hidden.has(item.id)).length;
  const statusText = sync.status === 'saving'
    ? 'Menyimpan perubahan…'
    : sync.status === 'error'
      ? (sync.message || 'Gagal menyimpan pengaturan menu.')
      : 'Perubahan tersimpan otomatis untuk semua pengunjung & seluruh Child Panel.';

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      data-tutup-menu-modal="true"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="side-menu-visibility-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[26px] border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:max-h-[86vh] sm:rounded-[26px]"
      >
        <header className="flex items-start gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-700/70 sm:px-6">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300">
            <EyeOff className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="side-menu-visibility-title" className="font-display text-[17px] font-extrabold text-slate-900 dark:text-white">
              Tutup menu &amp; halaman
            </h2>
            <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
              Geser sakelar ke OFF untuk menutup menu &amp; halamannya. Di Child Panel, menu yang sama otomatis disembunyikan dan halamannya tidak dapat dibuka lewat tautan langsung.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-3 border-b border-slate-100 px-5 py-4 dark:border-slate-700/70 sm:px-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari menu atau halaman…"
              aria-label="Cari menu atau halaman"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-[13px] text-slate-800 outline-none transition focus:border-cyan-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-cyan-600"
            />
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter kategori menu">
            {filters.map((value) => {
              const count = value === 'Semua' ? items.length : items.filter((item) => item.category === value).length;
              const active = filter === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(value)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-bold transition ${active ? 'bg-cyan-600 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}
                >
                  {value}
                  <span className={`rounded-full px-1.5 text-[10px] ${active ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-700'}`}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3 sm:px-6">
          <div className="mb-2 flex items-center justify-between gap-3 text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
            <span>{shown.length} menu ditemukan</span>
            <span>{visibleCount} dari {items.length} tampil</span>
          </div>
          {shown.length ? (
            <ul className="space-y-2">
              {shown.map((item) => {
                const isVisible = !hidden.has(item.id);
                return (
                  <li key={item.id} data-side-menu-setting-id={item.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[13px] font-bold text-slate-800 dark:text-slate-100">{item.label}</p>
                        <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${item.category === 'Pemesanan' ? 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300'}`}>
                          {item.category}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">{item.description}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`hidden text-[10.5px] font-bold sm:inline ${isVisible ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                        {isVisible ? 'Tampil' : 'Ditutup'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isVisible}
                        aria-label={`${item.label}: ${isVisible ? 'tampil' : 'ditutup'}`}
                        onClick={() => onToggle(item.id, !isVisible)}
                        className={`relative inline-flex h-7 w-[50px] shrink-0 items-center rounded-full p-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 ${isVisible ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                      >
                        <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${isVisible ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-[12.5px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Tidak ada menu yang cocok dengan pencarian ini.
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3 text-[11.5px] dark:border-slate-700/70 sm:px-6">
          <p className={sync.status === 'error' ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}>
            {statusText}
          </p>
          <button type="button" onClick={onClose} className="h-9 rounded-lg bg-slate-100 px-4 text-[12px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
            Selesai
          </button>
        </footer>
      </section>
    </div>
  );
}

const PREVIEW_ICONS: Record<string, typeof Sparkles> = {
  Fitur: Sparkles,
  Update: Megaphone,
  Layanan: Rocket,
  Maintenance: Wrench,
  Keamanan: ShieldCheck,
  Garansi: ShieldCheck,
};

function InfoPreviewCard({ item }: { item: InfoItem }) {
  const Icon = PREVIEW_ICONS[item.tag] || LayoutGrid;

  if (item.image) {
    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-slate-800/40">
        <img src={item.image} alt={item.title} className="h-32 w-full object-cover" />
        <div className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[13px] font-bold text-slate-900 dark:text-white">{item.title}</p>
            <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-900/25 dark:text-emerald-400 dark:ring-emerald-800/50">
              {item.tag}
            </span>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">{item.desc}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-slate-800/40">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 dark:bg-cyan-900/25 dark:text-cyan-400">
        <Icon className="h-[17px] w-[17px]" strokeWidth={2} />
      </span>
      <div className="min-w-0 flex-1 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] font-bold text-slate-900 dark:text-white">{item.title}</p>
          <span className="rounded-md bg-cyan-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-cyan-700 ring-1 ring-cyan-200 dark:bg-cyan-900/25 dark:text-cyan-400 dark:ring-cyan-800/50">
            {item.tag}
          </span>
        </div>
        <p className="mt-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">{item.desc}</p>
        <p className="mt-1 flex items-center gap-1 text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
          <Clock3 className="h-3 w-3" strokeWidth={2.2} />
          {item.time}
        </p>
      </div>
    </div>
  );
}

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-5 overflow-hidden rounded-[28px] border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-slate-800/80">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-700/50">
        <Icon className="h-4 w-4 text-cyan-600 dark:text-cyan-400" strokeWidth={2.2} />
        <h2 className="font-display text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h2>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}
