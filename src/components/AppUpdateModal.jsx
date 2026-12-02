import { useAppUpdate } from '../UpdateProvider';

export default function AppUpdateModal() {
  const { updateAvailable, forced, versionName, notes, openUpdate, dismiss } = useAppUpdate();
  if (!updateAvailable) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
      <div role="dialog" aria-modal="true" aria-labelledby="app-update-title" aria-describedby="app-update-notes" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
        <h2 id="app-update-title" className="text-lg font-bold text-slate-900 dark:text-white">Update aplikasi tersedia</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Versi terbaru: {versionName}</p>
        <p id="app-update-notes" className="mt-2 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{notes}</p>
        {forced && <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">Update diperlukan untuk melanjutkan penggunaan aplikasi.</p>}
        <div className="mt-5 flex justify-end gap-3">
          {!forced && <button type="button" onClick={dismiss} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300">Nanti</button>}
          <button type="button" onClick={() => void openUpdate()} className="rounded-lg bg-cyan-600 px-4 py-2 text-sm font-bold text-white">Download update</button>
        </div>
      </div>
    </div>
  );
}
