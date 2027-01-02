/**
 * Pemetaan ID menu yang ditutup admin (hiddenSideMenuIds) → rute halaman yang ikut diblokir.
 *
 * `hiddenSideMenuIds` disimpan global di site_settings.php sehingga berlaku otomatis untuk
 * SEMUA child panel. Side Menu memakai daftar ini untuk menyembunyikan item, dan
 * HiddenMenuGuard memakai pemetaan ini untuk menolak akses halaman lewat URL langsung
 * di child panel. ID induk grup menutup seluruh rute anaknya.
 */
/** Rute yang diblokir untuk setiap ID dari SIDE_MENU_SETTINGS_ITEMS (SideMenu.tsx). */
export const HIDDEN_MENU_ROUTES: Record<string, readonly string[]> = {
  'user:home': ['/'],
  'user:overview': ['/overview'],
  // Induk grup "Buat Pesanan" menutup semua rute anaknya.
  'user:buat-pesanan': [
    '/layanan', '/otp-service', '/topup', '/ppob', '/sewa-agen-ai', '/jasa-rekber', '/rekber/room', '/rekber/undang', '/riwayat-pesanan', '/cek-status',
  ],
  'user:buat-pesanan:layanan': ['/layanan'],
  'user:buat-pesanan:nokos': ['/otp-service'],
  'user:buat-pesanan:topup': ['/topup'],
  'user:buat-pesanan:ppob': ['/ppob'],
  'user:buat-pesanan:sewa-agen': ['/sewa-agen-ai'],
  'user:buat-pesanan:rekber': ['/jasa-rekber', '/rekber/room', '/rekber/undang'],
  'user:buat-pesanan:riwayat': ['/riwayat-pesanan'],
  'user:buat-pesanan:cek-status': ['/cek-status'],
  'user:grup-deposit': ['/deposit', '/riwayat-deposit'],
  'user:grup-deposit:deposit': ['/deposit'],
  'user:grup-deposit:riwayat-deposit': ['/riwayat-deposit'],
  'user:event': ['/event'],
  'user:artikel': ['/artikel'],
  'user:papan-penilaian': ['/papan-penilaian'],
  'user:about': ['/about'],
  'user:terms': ['/terms'],
  'user:privacy': ['/privacy'],
  'user:support': ['/support', '/hubungi'],
  'user:plus': ['/plus', '/upgrade/extra'],
  'user:brand-ambassador': ['/brand-ambassador'],
  'user:profil': ['/profil'],
  // Menu Admin Panel Toko (child panel) memakai namespace admin: yang sama.
  'admin:nokos': ['/otp-service'],
  'admin:topup': ['/topup'],
  'admin:cek-status': ['/cek-status'],
  'admin:event': ['/event'],
  'admin:ppob': ['/ppob'],
  'admin:events': ['/admin/events'],
  'admin:orders': ['/admin/orders'],
  'admin:rekber': ['/admin/rekber'],
  'admin:emeterai-test': ['/admin/emeterai-test'],
  'admin:squad-verified-ml': ['/admin/squad-verified-ml'],
  'admin:reaction-promo-order': ['/admin/reaction-promo-order'],
  'admin:users': ['/admin/users'],
  'admin:deposits': ['/admin/deposit'],
  'admin:childpanel': ['/admin/child-panel'],
  'admin:withdraw': ['/admin/withdraw'],
  'admin:brand-ambassador': ['/admin/brand-ambassador'],
  'admin:profit': ['/admin/profit'],
  'admin:website': ['/admin/website'],
  'admin:ppob-news': ['/admin/ppob-news'],
  'admin:broadcast': ['/admin/broadcast'],
  'admin:nexspace': ['/admin/nexspace'],
  'admin:server': ['/admin/server'],
};

/** Cocok persis untuk '/' atau prefix segmen rute lainnya (mis. /topup/free-fire). */
function routeMatches(pathname: string, base: string): boolean {
  const p = pathname.split('?')[0].replace(/\/+$/, '') || '/';
  const b = base.replace(/\/+$/, '') || '/';
  return b === '/' ? p === '/' : p === b || p.startsWith(`${b}/`);
}

/** TRUE bila rute ini ditutup oleh salah satu ID menu pada hiddenSideMenuIds. */
export function isHiddenRoute(pathname: string, hiddenIds: readonly string[] = []): boolean {
  const hidden = new Set(hiddenIds);
  if (hidden.size === 0) return false;
  for (const id of hidden) {
    const routes = HIDDEN_MENU_ROUTES[id];
    if (!routes) continue;
    if (routes.some((base) => routeMatches(pathname, base))) return true;
  }
  return false;
}
