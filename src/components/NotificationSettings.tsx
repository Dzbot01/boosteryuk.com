import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { matikanNotif, mintaIzinNotif, PUSH_CHANGE, pushEnabled } from '../firebase';

export default function NotificationSettings({ onActivated }: { onActivated?: () => void }) {
  const [enabled, setEnabled] = useState(pushEnabled);
  const [permission, setPermission] = useState('unknown');
  const [busy, setBusy] = useState(false);
  const readPermission = async () => {
    if (Capacitor.getPlatform() === 'android') setPermission((await PushNotifications.checkPermissions()).receive);
    else setPermission(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  };
  useEffect(() => {
    void readPermission();
    const update = () => { setEnabled(pushEnabled()); void readPermission(); };
    window.addEventListener(PUSH_CHANGE, update);
    window.addEventListener('focus', update);
    return () => { window.removeEventListener(PUSH_CHANGE, update); window.removeEventListener('focus', update); };
  }, []);
  const change = async (next: boolean) => {
    setBusy(true);
    try {
      if (next) {
        const registered = await mintaIzinNotif();
        if (registered) onActivated?.();
      } else await matikanNotif();
      setEnabled(pushEnabled());
      await readPermission();
    } catch (error) { alert(error instanceof Error ? error.message : 'Pengaturan notifikasi gagal disimpan.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <div className="flex items-center gap-3">
        <div className="flex-1"><p className="text-sm font-bold">Push notification</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{Capacitor.getPlatform() === 'android' ? 'Aktifkan notifikasi untuk menerima informasi terbaru. Izin sistem tetap diperlukan.' : 'Preferensi aktif secara bawaan. Izin sistem tetap diperlukan untuk menerima pesan.'}</p></div>
        <button type="button" role="switch" aria-label="Push notification" aria-checked={enabled} disabled={busy} onClick={() => void change(!enabled)} className={`relative h-7 w-12 shrink-0 rounded-full ${enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'} disabled:opacity-50`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${enabled ? 'left-6' : 'left-1'}`} />
        </button>
      </div>
      {enabled && permission !== 'granted' && <p className="text-xs text-amber-700 dark:text-amber-300">Izin notifikasi belum aktif. {permission === 'denied' ? 'Izinkan melalui pengaturan perangkat atau browser.' : 'Ketuk tombol berikut untuk memberi izin.'}</p>}
      {((enabled && permission !== 'granted') || (!enabled && Capacitor.getPlatform() === 'android')) && permission !== 'unsupported' && <button type="button" disabled={busy} onClick={() => void change(true)} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{enabled ? 'Izinkan notifikasi' : 'Aktifkan notifikasi'}</button>}
      {permission === 'unsupported' && <p className="text-xs text-amber-700 dark:text-amber-300">Browser ini tidak mendukung notifikasi push.</p>}
    </div>
  );
}
