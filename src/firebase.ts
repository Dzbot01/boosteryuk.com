import { initializeApp } from 'firebase/app';
import { deleteToken, getMessaging, getToken, isSupported, onMessage, type Messaging } from 'firebase/messaging';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { MAIN_API } from './lib/apiBase';

const firebaseConfig = {
  apiKey: 'AIzaSyCOtYdDIPwwOObdVaxs1wRijJOswk0UExQ',
  authDomain: 'boosteryuk.firebaseapp.com', projectId: 'boosteryuk',
  storageBucket: 'boosteryuk.firebasestorage.app', messagingSenderId: '201460734565',
  appId: '1:201460734565:web:30e6d635e60be82dc8448c',
};
const VAPID_KEY = 'BJGVzDVRs_0o-japL9BEfNPImnElWo5HBPgYcGsxoZgyGZL5n5VMzlqaIANPWhS3bBi0Nl3YKAKy7z27RXJBaYg';
const PREF = 'by_push_enabled';
const DEVICE = 'by_push_device';
export const PUSH_CHANGE = 'by:push-change';
let messagingPromise: Promise<Messaging | null> | null = null;
let nativeSetup: Promise<void> | null = null;
let nativeWaiters: Array<(token: string) => void> = [];
let operationQueue: Promise<unknown> = Promise.resolve();
let refreshPromise: Promise<void> | null = null;
let otpRefreshPromise: Promise<void> | null = null;
let otpEnabling = false;
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const next = operationQueue.then(operation, operation);
  operationQueue = next.catch(() => undefined);
  return next;
}

export function pushEnabled() {
  const saved = localStorage.getItem(PREF);
  // Aplikasi baru default mati; pilihan yang sudah tersimpan tetap dihormati.
  return Capacitor.getPlatform() === 'android' ? saved === '1' : saved !== '0';
}
function setPreference(enabled: boolean) { localStorage.setItem(PREF, enabled ? '1' : '0'); window.dispatchEvent(new Event(PUSH_CHANGE)); }
function deviceId() {
  let id = localStorage.getItem(DEVICE);
  if (!id || !/^[a-f0-9]{64}$/.test(id)) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    id = Array.from(bytes, v => v.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE, id);
  }
  return id;
}
async function api(action: string, data: Record<string, unknown> = {}) {
  const token = localStorage.getItem('token');
  if (!token) throw new Error('Silakan login untuk mengatur notifikasi.');
  const res = await fetch(`${MAIN_API}/push.php`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action, ...data }) });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result?.ok) throw new Error(result?.message || 'Gagal menghubungi layanan notifikasi.');
  return result;
}
async function registerToken(fcmToken: string) {
  const session = localStorage.getItem('token');
  if (!session) throw new Error('Silakan login untuk mengatur notifikasi.');
  await enqueue(async () => {
    if (localStorage.getItem('token') !== session) return;
    await api('register', { device_id: deviceId(), fcm_token: fcmToken, platform: Capacitor.isNativePlatform() ? 'android' : 'web' });
  });
}
async function messaging() {
  if (!messagingPromise) messagingPromise = (async () => {
    if (!(await isSupported())) return null;
    const m = getMessaging(initializeApp(firebaseConfig));
    onMessage(m, async (payload) => {
      const reg = await navigator.serviceWorker.ready;
      const options: NotificationOptions & { image?: string } = { body: payload.notification?.body || '', icon: '/favicon.png', badge: '/favicon.png', image: payload.notification?.image };
      await reg.showNotification(payload.notification?.title || 'Boosteryuk', options);
    });
    return m;
  })();
  return messagingPromise;
}
async function setupNative() {
  if (!nativeSetup) nativeSetup = (async () => {
    // Channels do not exist below Android 8; push registration still works there.
    await PushNotifications.createChannel({ id: 'boosteryuk_updates', name: 'Notifikasi Boosteryuk', importance: 4, visibility: 1 }).catch(() => undefined);
    await PushNotifications.addListener('registration', ({ value }) => {
      const hadWaiters = nativeWaiters.length > 0;
      nativeWaiters.splice(0).forEach(resolve => resolve(value));
      if (!hadWaiters && localStorage.getItem('token')) {
        if (pushEnabled()) void registerToken(value).catch(console.error);
        // Token Android dapat berganti ketika hanya notifikasi OTP yang aktif.
        // Aksi refresh server hanya memperbarui pendaftaran yang sudah aktif;
        // tidak mengaktifkan notifikasi untuk akun/perangkat lain.
        const session = localStorage.getItem('token');
        const id = localStorage.getItem(DEVICE);
        if (session && id && /^[a-f0-9]{64}$/.test(id)) {
          void enqueue(async () => {
            if (localStorage.getItem('token') !== session) return;
            await otpApi('refresh', { fcm_token: value, platform: 'android' }, session);
          }).catch(() => console.warn('Pembaruan token notifikasi OTP gagal.'));
        }
      }
    });
    await PushNotifications.addListener('registrationError', () => nativeWaiters.splice(0).forEach(resolve => resolve('')));
  })();
  try { await nativeSetup; } catch (err) { nativeSetup = null; throw err; }
}
async function getNativeToken() {
  await setupNative();
  const wait = new Promise<string>(resolve => {
    const timer = window.setTimeout(() => { nativeWaiters = nativeWaiters.filter(fn => fn !== done); resolve(''); }, 15000);
    const done = (value: string) => { window.clearTimeout(timer); resolve(value); };
    nativeWaiters.push(done);
  });
  await PushNotifications.register();
  return await wait;
}

/** Ask OS/browser permission only in response to the user's explicit action. */
export async function mintaIzinNotif(): Promise<string | null> {
  try {
    let fcmToken = '';
    if (Capacitor.getPlatform() === 'android') {
      const permission = await PushNotifications.requestPermissions();
      if (permission.receive !== 'granted') throw new Error('Izin notifikasi belum diberikan di pengaturan perangkat.');
      fcmToken = await getNativeToken();
    } else {
      const m = await messaging();
      if (!m || typeof Notification === 'undefined') throw new Error('Notifikasi tidak didukung di browser ini.');
      if (await Notification.requestPermission() !== 'granted') throw new Error('Izin notifikasi belum diberikan di pengaturan browser.');
      const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      fcmToken = await getToken(m, { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
    }
    if (!fcmToken) throw new Error('Token notifikasi belum tersedia. Coba lagi.');
    await registerToken(fcmToken);
    setPreference(true);
    return fcmToken;
  } catch (err) {
    alert(err instanceof Error ? err.message : 'Notifikasi belum dapat diaktifkan.');
    return null;
  }
}
export async function matikanNotif() {
  // Jangan hapus token sistem bila notifikasi OTP masih menggunakannya.
  setPreference(false);
  try { await enqueue(() => api('remove', { device_id: deviceId() })); }
  catch (err) { setPreference(true); throw err; }
  try {
    await enqueue(async () => {
      let otpActive = true; // Bila status tidak diketahui, pertahankan token dengan aman.
      try { otpActive = await otpNotificationStatus(); } catch { /* coba lagi saat online */ }
      if (otpActive || otpEnabling) return;
      if (Capacitor.getPlatform() === 'android') await PushNotifications.unregister();
      else { const m = await messaging(); if (m) await deleteToken(m); }
    });
  } catch (err) { console.warn('Token lokal belum dapat dihapus:', err); }
}
/** Refresh registration on login / app resume only when permission is already granted. */
export function refreshPushRegistration(): Promise<void> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = refreshPushRegistrationOnce().finally(() => { refreshPromise = null; });
  return refreshPromise;
}
async function refreshPushRegistrationOnce() {
  if (!localStorage.getItem('token')) return;
  if (!pushEnabled()) {
    // Hapus pendaftaran lama yang dibuat oleh default aktif sebelumnya, tanpa
    // menyentuh pilihan eksplisit atau membuat identitas perangkat baru.
    if (Capacitor.getPlatform() === 'android' && localStorage.getItem(PREF) === null) {
      const id = localStorage.getItem(DEVICE);
      const session = localStorage.getItem('token');
      if (id && /^[a-f0-9]{64}$/.test(id)) {
        try { await enqueue(async () => {
          if (localStorage.getItem(PREF) === null && localStorage.getItem('token') === session) await api('remove', { device_id: id });
        }); } catch { /* coba kembali saat aplikasi aktif */ }
      }
    }
    return;
  }
  try {
    if (Capacitor.getPlatform() === 'android') {
      if ((await PushNotifications.checkPermissions()).receive !== 'granted') return;
      const token = await getNativeToken(); if (token && pushEnabled()) await registerToken(token);
    } else {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const m = await messaging(); if (!m) return;
      const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      const token = await getToken(m, { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
      if (token && pushEnabled()) await registerToken(token);
    }
  } catch (err) { console.warn('Registrasi notifikasi gagal:', err); }
}

/** Preferensi OTP bersifat terpisah per akun, perangkat, dan panel. */
async function otpApi(action: string, data: Record<string, unknown> = {}, session = localStorage.getItem('token')) {
  if (!session) throw new Error('Silakan login untuk mengatur notifikasi OTP.');
  const res = await fetch(`${MAIN_API}/otp_notifications.php`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: session, action, device_id: deviceId(), ...data }) });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result?.ok) throw new Error(result?.message || 'Gagal menghubungi layanan notifikasi OTP.');
  return result;
}
export async function otpNotificationStatus(): Promise<boolean> {
  return (await otpApi('status')).enabled === true;
}
export async function otpNotificationPermission(): Promise<string> {
  if (Capacitor.getPlatform() === 'android') return (await PushNotifications.checkPermissions()).receive;
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}
async function otpFcmToken(requestPermission: boolean): Promise<string> {
  if (Capacitor.getPlatform() === 'android') {
    const p = requestPermission ? await PushNotifications.requestPermissions() : await PushNotifications.checkPermissions();
    if (p.receive !== 'granted') throw new Error('Izinkan notifikasi di pengaturan perangkat terlebih dahulu.');
    return await getNativeToken();
  }
  if (typeof Notification === 'undefined') throw new Error('Browser ini tidak mendukung notifikasi.');
  const permission = requestPermission ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') throw new Error('Izinkan notifikasi di pengaturan browser terlebih dahulu.');
  const m = await messaging();
  if (!m) throw new Error('Browser ini tidak mendukung notifikasi.');
  const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  return await getToken(m, { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
}
export async function setOtpNotifications(enabled: boolean): Promise<void> {
  const session = localStorage.getItem('token');
  if (!session) throw new Error('Silakan login untuk mengatur notifikasi OTP.');
  if (!enabled) {
    await enqueue(async () => {
      if (localStorage.getItem('token') !== session) throw new Error('Sesi berubah. Silakan coba lagi.');
      await otpApi('disable', {}, session);
    });
    return;
  }
  otpEnabling = true;
  try {
    const fcmToken = await otpFcmToken(true);
    if (!fcmToken) throw new Error('Token notifikasi belum tersedia. Coba lagi.');
    await enqueue(async () => {
      if (localStorage.getItem('token') !== session) throw new Error('Sesi berubah. Silakan coba lagi.');
      await otpApi('enable', { fcm_token: fcmToken, platform: Capacitor.getPlatform() === 'android' ? 'android' : 'web' }, session);
    });
  } finally { otpEnabling = false; }
}
/** Perbarui token saja bila perangkat ini memang telah diaktifkan pada akun dan panel sekarang. */
export function refreshOtpNotifications(): Promise<void> {
  if (otpRefreshPromise) return otpRefreshPromise;
  const session = localStorage.getItem('token');
  otpRefreshPromise = (async () => {
    if (!session || !(await otpNotificationStatus())) return;
    const fcmToken = await otpFcmToken(false);
    if (!fcmToken) return;
    await enqueue(async () => {
      if (localStorage.getItem('token') !== session) return;
      await otpApi('refresh', { fcm_token: fcmToken, platform: Capacitor.getPlatform() === 'android' ? 'android' : 'web' }, session);
    });
  })().catch(err => { console.warn('Pembaruan notifikasi OTP gagal:', err); }).finally(() => { otpRefreshPromise = null; });
  return otpRefreshPromise;
}
export function unregisterOtpOnLogout(sessionToken: string) {
  const id = localStorage.getItem(DEVICE);
  if (!id || !/^[a-f0-9]{64}$/.test(id)) return;
  void enqueue(() => fetch(`${MAIN_API}/otp_notifications.php`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: sessionToken, action: 'disable', device_id: id }) })).catch(console.warn);
}

/** Best-effort removal when signing out; leave the device preference unchanged. */
export function unregisterOnLogout(sessionToken: string) {
  const id = localStorage.getItem(DEVICE);
  if (!id || !/^[a-f0-9]{64}$/.test(id)) return;
  void enqueue(() => fetch(`${MAIN_API}/push.php`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: sessionToken, action: 'remove', device_id: id }) })).catch(console.warn);
}
