import { useEffect, useState } from 'react';
import SnowDark from './SnowDark';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { otpNotificationPermission, otpNotificationStatus, setOtpNotifications } from '../firebase';

export default function OtpNotificationCard() {
  const { user } = useAuth();
  const { settings } = useSiteSettings();
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [permission, setPermission] = useState('unknown');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const readPermission = () => { void otpNotificationPermission().then(value => { if (alive) setPermission(value); }).catch(() => undefined); };
    readPermission();
    window.addEventListener('focus', readPermission);
    return () => { alive = false; window.removeEventListener('focus', readPermission); };
  }, []);

  useEffect(() => {
    let alive = true;
    setEnabled(false); setReady(false); setError('');
    if (user) {
      void otpNotificationStatus().then(value => {
        if (alive) { setEnabled(value); setReady(true); }
      }).catch(err => {
        if (alive) setError(err instanceof Error ? err.message : 'Pengaturan notifikasi belum dapat dimuat.');
      });
    }
    return () => { alive = false; };
  }, [user?.id, user?.token]);

  const change = async () => {
    setLoading(true); setError('');
    try {
      await setOtpNotifications(!enabled);
      setEnabled(!enabled);
      setPermission(await otpNotificationPermission().catch(() => 'unknown'));
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Pengaturan notifikasi gagal disimpan.'); }
    finally { setLoading(false); }
  };
  return (
    <SnowDark block depth={10} className="mb-5 w-full">
      <section className="w-full rounded-[18px] border p-4 sm:px-6" style={{ borderColor: 'var(--by-line)', background: 'var(--by-surface)' }}>
        <div className="flex items-center gap-3">
          <img src={settings.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-contain" />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-bold" style={{ color: 'var(--by-ink)' }}>Dapatkan Notifikasi saat menerima kode OTP</p>
            {!user && <p className="mt-1 text-xs" style={{ color: 'var(--by-ink-2)' }}>Login untuk mengaktifkan notifikasi.</p>}
          </div>
          <button type="button" role="switch" aria-label="Notifikasi kode OTP" aria-checked={enabled} disabled={!user || !ready || loading} onClick={() => void change()} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${enabled ? 'bg-cyan-600' : 'bg-slate-300 dark:bg-slate-600'} disabled:opacity-50`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${enabled ? 'left-6' : 'left-1'}`} />
          </button>
        </div>
        {enabled && permission !== 'unknown' && permission !== 'granted' && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Izin notifikasi belum aktif. Periksa pengaturan browser atau perangkat.</p>}
        {error && <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-300">{error} {!ready && 'Muat ulang halaman untuk mencoba lagi.'}</p>}
      </section>
    </SnowDark>
  );
}
