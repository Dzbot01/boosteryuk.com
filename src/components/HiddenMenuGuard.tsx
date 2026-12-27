import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { EyeOff, ArrowLeft } from 'lucide-react';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { IS_CHILD_PANEL } from '../lib/apiBase';
import { isHiddenRoute } from '../lib/hiddenMenu';
import Seo from './Seo';

/**
 * Saat admin utama menutup sebuah menu (Pengaturan Website → Tutup menu & halaman),
 * menu yang sama otomatis tersembunyi di seluruh Child Panel DAN halamannya tidak
 * dapat dibuka lewat tautan langsung. Pengaturan tersimpan global di site_settings.
 */
export default function HiddenMenuGuard({ children }: { children: ReactNode }) {
  const { settings } = useSiteSettings();
  const location = useLocation();
  const pathname = location?.pathname || '/';
  const hidden = Array.isArray(settings.hiddenSideMenuIds) ? settings.hiddenSideMenuIds : [];

  if (IS_CHILD_PANEL && isHiddenRoute(pathname, hidden)) {
    return (
      <div data-hidden-menu-blocked="true" className="min-h-[70vh] px-4 py-16">
        <Seo noindex />
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <EyeOff className="h-7 w-7" />
          </div>
          <h1 className="font-display mt-4 text-[18px] font-extrabold text-slate-900 dark:text-white">
            Menu ini sedang ditutup
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
            Halaman ini dinonaktifkan melalui pengaturan menu admin utama dan tidak dapat diakses di panel ini.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-[12.5px] font-bold text-white transition hover:bg-cyan-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
