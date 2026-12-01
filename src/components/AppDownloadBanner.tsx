import { Smartphone } from 'lucide-react';

/** Informasi unduhan aplikasi untuk pengunjung website. */
export default function AppDownloadBanner() {
  return (
    <div className="relative z-20 px-3 pt-2 sm:px-6">
      <div className="mx-auto flex max-w-6xl items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[13px] leading-relaxed text-sky-950 shadow-sm dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100">
        <Smartphone aria-hidden="true" className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" />
        <p>
          Dapatkan pengalaman penggunaan lebih baik dengan versi aplikasi, download{' '}
          <a
            href="https://www.mediafire.com/file/ip35mqgwaqbblk8/Boosteryuk.apk/file"
            className="font-bold text-sky-700 underline underline-offset-2 hover:text-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:text-sky-300 dark:hover:text-sky-100"
          >
            disini
          </a>.
        </p>
      </div>
    </div>
  );
}
