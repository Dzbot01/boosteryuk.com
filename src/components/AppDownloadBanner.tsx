import { Smartphone, X } from 'lucide-react';

/** Informasi unduhan aplikasi untuk pengunjung website. */
export default function AppDownloadBanner({ onClose, overlay = false }: { onClose: () => void; overlay?: boolean }) {
  return (
    <div className={overlay ? 'relative z-30' : 'relative z-20 px-3 pt-2 sm:px-6'}>
      <div className="mx-auto flex max-w-6xl items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[13px] leading-relaxed text-sky-950 shadow-sm dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100">
        <Smartphone aria-hidden="true" className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" />
        <p className="min-w-0 flex-1">
          Dapatkan pengalaman penggunaan lebih baik dengan versi aplikasi, download{' '}
          <a
            href="https://boosteryuk.com/app/app-release.apk"
            className="font-bold text-sky-700 underline underline-offset-2 hover:text-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:text-sky-300 dark:hover:text-sky-100"
          >
            disini
          </a>.
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup informasi unduhan aplikasi"
          className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sky-700 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:text-sky-300 dark:hover:bg-sky-900"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
