import { useEffect, useRef } from 'react';
import { Check, Globe, Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useLang, type Lang } from '../i18n';

/**
 * =============================================================
 *  SettingsMenu — menu bar kecil VERTIKAL khusus DESKTOP
 * -------------------------------------------------------------
 *  Permintaan pemilik: di tampilan desktop, ikon Pengaturan pada
 *  header TIDAK lagi membuka modal besar. Klik ikon itu menjatuhkan
 *  menu bar kecil vertikal dari bawah header, tepat di bawah ikon
 *  pengaturan, yang berisi:
 *    • Bahasa  → Indonesia / English
 *    • Tema    → Gelap / Terang
 *
 *  Ini pengaturan tampilan situs — BUKAN pengaturan akun/profil user
 *  (halaman /profil dan /pengaturan-akun tidak berubah). Di mobile
 *  (< lg) BottomNavbar tetap memakai SettingsModal seperti sebelumnya.
 * ============================================================= */

const LANGS: { code: Lang; label: string; hint: string }[] = [
  { code: 'id', label: 'Indonesia', hint: 'ID' },
  { code: 'en', label: 'English', hint: 'EN' },
];

const THEMES = [
  { id: 'light' as const, label: 'Terang', Icon: Sun },
  { id: 'dark' as const, label: 'Gelap', Icon: Moon },
];

interface SettingsMenuProps {
  open: boolean;
  onClose: () => void;
}

export default function SettingsMenu({ open, onClose }: SettingsMenuProps) {
  const { theme, setTheme } = useTheme();
  const { lang, setLang } = useLang();
  const ref = useRef<HTMLDivElement | null>(null);

  // Klik di luar menu atau tombol Esc menutup menu.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (ref.current?.contains(target)) return;
      // Klik pada ikon pengaturan sendiri ditangani tombolnya (toggle).
      if (target instanceof Element && target.closest('[data-settings-toggle]')) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const row = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-semibold transition-colors duration-150 ${
      active
        ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
    }`;

  return (
    <div
      ref={ref}
      data-settings-menu="true"
      role="menu"
      aria-label="Pengaturan tampilan"
      className="absolute right-0 top-full z-50 mt-2 w-[224px] origin-top-right animate-fade-in rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_22px_50px_-24px_rgba(15,23,42,0.55)] dark:border-slate-700/60 dark:bg-slate-900 dark:shadow-black/50"
    >
      <p className="px-2.5 pb-1 pt-1.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
        Pengaturan
      </p>

      {/* ---- Bahasa ---- */}
      <p
        data-settings-grup="bahasa"
        className="flex items-center gap-1.5 px-2.5 pb-1 pt-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400"
      >
        <Globe className="h-3.5 w-3.5" strokeWidth={2.2} />
        Bahasa
      </p>
      <div className="flex flex-col">
        {LANGS.map((item) => (
          <button
            key={item.code}
            type="button"
            role="menuitemradio"
            aria-checked={lang === item.code}
            data-bahasa={item.code}
            onClick={() => setLang(item.code)}
            className={row(lang === item.code)}
          >
            <span className="flex h-6 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 font-display text-[10px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {item.hint}
            </span>
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {lang === item.code && <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} />}
          </button>
        ))}
      </div>

      <div className="my-1.5 h-px bg-slate-100 dark:bg-slate-800" />

      {/* ---- Tema ---- */}
      <p
        data-settings-grup="tema"
        className="flex items-center gap-1.5 px-2.5 pb-1 pt-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400"
      >
        {theme === 'dark' ? <Moon className="h-3.5 w-3.5" strokeWidth={2.2} /> : <Sun className="h-3.5 w-3.5" strokeWidth={2.2} />}
        Tema
      </p>
      <div className="flex flex-col">
        {THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitemradio"
            aria-checked={theme === item.id}
            data-tema={item.id}
            onClick={() => setTheme(item.id)}
            className={row(theme === item.id)}
          >
            <item.Icon className="h-4 w-4 shrink-0" strokeWidth={2.2} />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {theme === item.id && <Check className="h-4 w-4 shrink-0" strokeWidth={2.6} />}
          </button>
        ))}
      </div>
    </div>
  );
}
