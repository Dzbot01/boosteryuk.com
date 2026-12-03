import { useAppUpdate } from '../UpdateProvider';

export default function AppUpdateModal() {
  const { updateAvailable, forced, versionName, notes, downloading, progress, error, openUpdate, openUpdateInBrowser, dismiss } = useAppUpdate();
  if (!updateAvailable) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
      <div role="dialog" aria-modal="true" aria-labelledby="app-update-title" aria-describedby="app-update-notes" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <h2 id="app-update-title" className="text-lg font-bold text-slate-900 dark:text-white">Update aplikasi tersedia</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Versi terbaru: {versionName}</p>
        <p id="app-update-notes" className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{notes}</p>
        {forced && <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">Update diperlukan untuk melanjutkan penggunaan aplikasi.</p>}
        {downloading && <div className="mt-4" role="status" aria-live="polite">
          <p className="mb-1 text-sm text-slate-600 dark:text-slate-300">Mengunduh update: {progress}%</p>
          <progress className="w-full accent-cyan-600" max="100" value={progress} aria-label="Progres unduhan update" />
        </div>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          {!forced && <button type="button" onClick={dismiss} disabled={downloading} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 disabled:opacity-50 dark:text-slate-300">Nanti</button>}
          {error && !downloading && <button type="button" onClick={() => void openUpdateInBrowser()} className="rounded-lg px-4 py-2 text-sm font-semibold text-cyan-700 dark:text-cyan-400">Buka di browser</button>}
          <button type="button" onClick={() => void openUpdate()} disabled={downloading} className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{downloading ? 'Mengunduh...' : error ? 'Coba lagi' : 'Download update'}</button>
        </div>
      </div>
    </div>
  );
}
