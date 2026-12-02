// Contoh di komponen: const { updateAvailable, versionName, openUpdate, dismiss } = useAppUpdate();
// Jika updateAvailable, tampilkan versi dan panggil openUpdate() atau dismiss().
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import updateConfig from './updateConfig';

const initial = { updateAvailable: false, forced: false, versionName: '', versionCode: 0, notes: '', apkUrl: '', installedVersionName: '', installedVersionCode: 0, checking: false };
const UpdateContext = createContext({ ...initial, openUpdate: async () => {}, dismiss: () => {}, recheck: async () => {} });

function safeUrl(value) {
  try {
    const url = new URL(value);
    const metadata = new URL(updateConfig.VERSION_URL);
    return url.protocol === 'https:' && url.origin === metadata.origin && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function dismissed(code) {
  try { return localStorage.getItem(updateConfig.DISMISS_KEY) === String(code); } catch { return false; }
}

export function UpdateProvider({ children }) {
  const [state, setState] = useState(initial);
  const mounted = useRef(false);
  const sequence = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const recheck = useCallback(async () => {
    if (!updateConfig.FAKE_UPDATE && !Capacitor.isNativePlatform()) return;
    const current = ++sequence.current;
    const update = (fn) => { if (mounted.current && current === sequence.current) setState(fn); };
    update(previous => ({ ...previous, checking: true }));
    try {
      if (updateConfig.FAKE_UPDATE) {
        const code = 999999;
        update(previous => ({ ...previous, checking: false, updateAvailable: !dismissed(code), forced: false, versionName: '9.9.9', versionCode: code, notes: 'Contoh perbaikan dan peningkatan aplikasi.', apkUrl: 'https://boosteryuk.com/app/app-release.apk', installedVersionName: '1.0.0', installedVersionCode: 1 }));
        return;
      }
      const info = await App.getInfo();
      const installed = Number.parseInt(info.build, 10);
      if (!Number.isSafeInteger(installed) || installed < 0 || typeof info.version !== 'string') throw new Error('Versi terpasang tidak valid');
      const separator = updateConfig.VERSION_URL.includes('?') ? '&' : '?';
      const response = await fetch(`${updateConfig.VERSION_URL}${separator}t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Metadata tidak tersedia');
      const remote = await response.json();
      const code = remote?.versionCode;
      const minimum = remote?.minVersionCode ?? 0;
      const url = safeUrl(remote?.apkUrl);
      if (!Number.isSafeInteger(code) || code < 1 || !Number.isSafeInteger(minimum) || minimum < 0 || minimum > code || !url || typeof remote.versionName !== 'string' || !remote.versionName || remote.versionName.length > 100 || typeof remote.notes !== 'string' || remote.notes.length > 2000) throw new Error('Metadata tidak valid');
      const forced = code > installed && installed < minimum;
      update(() => ({ updateAvailable: code > installed && (forced || !dismissed(code)), forced, versionName: remote.versionName, versionCode: code, notes: remote.notes, apkUrl: url, installedVersionName: info.version, installedVersionCode: installed, checking: false }));
    } catch {
      update(previous => ({ ...previous, checking: false }));
    }
  }, []);

  const dismiss = useCallback(() => {
    const current = stateRef.current;
    if (current.forced || !current.updateAvailable) return;
    try { localStorage.setItem(updateConfig.DISMISS_KEY, String(current.versionCode)); } catch { /* penyimpanan tidak tersedia */ }
    setState(previous => ({ ...previous, updateAvailable: false }));
  }, []);

  const openUpdate = useCallback(async () => {
    try { const url = safeUrl(stateRef.current.apkUrl); if (url && Capacitor.isNativePlatform()) await Browser.open({ url }); } catch { /* diam saat browser tidak tersedia */ }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void recheck();
    let listener;
    let disposed = false;
    if (Capacitor.isNativePlatform() && !updateConfig.FAKE_UPDATE) {
      try {
        Promise.resolve(App.addListener('appStateChange', ({ isActive }) => { if (isActive) void recheck(); }))
          .then(handle => { if (disposed) void handle.remove().catch(() => {}); else listener = handle; })
          .catch(() => {});
      } catch { /* plugin tidak tersedia */ }
    }
    return () => {
      disposed = true;
      mounted.current = false;
      sequence.current++;
      try { if (listener) void listener.remove().catch(() => {}); } catch { /* abaikan */ }
    };
  }, [recheck]);

  return <UpdateContext.Provider value={{ ...state, openUpdate, dismiss, recheck }}>{children}</UpdateContext.Provider>;
}

export function useAppUpdate() { return useContext(UpdateContext); }
