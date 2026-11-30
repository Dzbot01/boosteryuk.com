/**
 * Penanda sesi "baru selesai login".
 *
 * SATU kunci ini dipakai SEMUA jalur login — username/password, Google
 * credential, dan Google redirect (`/auth/finish`) — dan dikonsumsi sekali oleh
 * GuriVoiceSession untuk memutarkan sapaan suara Guri Booster.
 *
 * Modul ini sengaja tidak mengimpor apa pun (apalagi aset audio) supaya aman
 * diimpor dari `services/googleRedirect.ts` yang ikut di-bundle test tanpa
 * loader media. Sebelumnya kunci hanya diset oleh AuthContext.login /
 * loginWithGoogle, padahal login produksi berjalan lewat
 * `finishGoogleLogin()` yang menulis token sendiri — akibatnya sapaan suara
 * tidak pernah berbunyi (audio "tidak muncul sesuai alur fungsinya").
 */
export const JUST_LOGIN_KEY = 'by-just-logged-in';

/** Suara hanya boleh mulai sesaat setelah login (mis. selesai alur redirect Google). */
export const JUST_LOGIN_WINDOW_MS = 2 * 60 * 1000;

/** Set penanda login baru. Aman dipanggil di dalam try/catch (mode privat). */
export function markJustLoggedIn(): void {
  try {
    sessionStorage.setItem(JUST_LOGIN_KEY, String(Date.now()));
  } catch {
    /* sessionStorage tidak tersedia (mode privat) — sapaan dilewati */
  }
}

/**
 * Ambil & hapus penanda "baru selesai login". Mengembalikan false pada
 * refresh/pemulihan sesi/kunjungan berikutnya sehingga audio tidak play ulang.
 */
export function consumeJustLoggedIn(): boolean {
  try {
    const raw = sessionStorage.getItem(JUST_LOGIN_KEY);
    if (!raw) return false;
    sessionStorage.removeItem(JUST_LOGIN_KEY);
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < JUST_LOGIN_WINDOW_MS;
  } catch {
    return false;
  }
}
