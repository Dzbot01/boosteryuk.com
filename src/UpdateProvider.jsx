// Contoh: const { updateAvailable, downloading, progress, error, openUpdate, openUpdateInBrowser } = useAppUpdate();
// Panggil openUpdate() untuk mengunduh; jika gagal, coba lagi atau gunakan openUpdateInBrowser().
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import updateConfig from './updateConfig';

const initial = { updateAvailable: false, forced: false, versionName: '', versionCode: 0, notes: '', apkUrl: '', installedVersionName: '', installedVersionCode: 0, checking: false };
const UpdateContext = createContext({ ...initial, downloading: false, progress: 0, error: null, openUpdate: async () => {}, openUpdateInBrowser: async () => {}, dismiss: () => {}, recheck: async () => {} });
const apkFile = { path: 'update.apk', directory: Directory.Cache };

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
  const [transfer, setTransfer] = useState({ downloading: false, progress: 0, error: null });
  const transferInFlight = useRef(false);
  const transferListener = useRef(null);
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
    if (current.forced || !current.updateAvailable || transferInFlight.current) return;
    try { localStorage.setItem(updateConfig.DISMISS_KEY, String(current.versionCode)); } catch { /* penyimpanan tidak tersedia */ }
    setState(previous => ({ ...previous, updateAvailable: false }));
  }, []);

  const openUpdateInBrowser = useCallback(async () => {
    try {
      const url = safeUrl(stateRef.current.apkUrl);
      if (!url || !Capacitor.isNativePlatform()) throw new Error('URL tidak tersedia');
      await Browser.open({ url });
    } catch {
      if (mounted.current) setTransfer(previous => ({ ...previous, error: 'Browser tidak dapat dibuka. Silakan coba lagi.' }));
    }
  }, []);

  const openUpdate = useCallback(async () => {
    if (transferInFlight.current) return;
    transferInFlight.current = true;
    if (mounted.current) setTransfer({ downloading: true, progress: 0, error: null });
    let listener;
    try {
      const url = safeUrl(stateRef.current.apkUrl);
      if (!url || Capacitor.getPlatform() !== 'android') throw new Error('Unduhan Android tidak tersedia');
      try {
        await Filesystem.deleteFile(apkFile);
      } catch (error) {
        // Filesystem Android 6 memakai pesan ini untuk file yang belum ada.
        if (error?.message !== 'File does not exist') throw error;
      }
      listener = await Filesystem.addListener('progress', event => {
        if (!mounted.current || event.url !== url || !Number.isFinite(event.bytes) || !Number.isFinite(event.contentLength) || event.contentLength <= 0) return;
        const progress = Math.max(0, Math.min(100, Math.floor(event.bytes / event.contentLength * 100)));
        setTransfer(previous => ({ ...previous, progress }));
      });
      transferListener.current = listener;
      if (!mounted.current) return;
      await Filesystem.downloadFile({ ...apkFile, url, progress: true, disableRedirects: true });
      if (!mounted.current) return;
      const { uri } = await Filesystem.getUri(apkFile);
      if (!uri) throw new Error('File tidak tersedia');
      if (!mounted.current) return;
      if (mounted.current) setTransfer(previous => ({ ...previous, progress: 100 }));
      await FileOpener.open({ filePath: uri, contentType: 'application/vnd.android.package-archive' });
    } catch {
      if (mounted.current) setTransfer(previous => ({ ...previous, error: 'Update belum dapat diunduh atau dibuka. Coba lagi atau buka di browser.' }));
    } finally {
      if (listener && transferListener.current === listener) {
        transferListener.current = null;
        try { await listener.remove(); } catch { /* listener tidak boleh menghalangi percobaan ulang */ }
      }
      transferInFlight.current = false;
      if (mounted.current) setTransfer(previous => ({ ...previous, downloading: false }));
    }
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
      const activeTransferListener = transferListener.current;
      transferListener.current = null;
      try { if (activeTransferListener) void activeTransferListener.remove().catch(() => {}); } catch { /* abaikan */ }
      try { if (listener) void listener.remove().catch(() => {}); } catch { /* abaikan */ }
    };
  }, [recheck]);

  return <UpdateContext.Provider value={{ ...state, ...transfer, openUpdate, openUpdateInBrowser, dismiss, recheck }}>{children}</UpdateContext.Provider>;
}

export function useAppUpdate() { return useContext(UpdateContext); }
