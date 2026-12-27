// node scripts/test-hidden-menu-sync.mjs
// Menutup menu di Admin Website → menu yang sama hilang & halamannya diblokir di SEMUA child panel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const read = (f) => fs.readFileSync(f, 'utf8');

/* ---------- 1. Kontrak sumber ---------- */
const settingsCtx = read('src/context/SiteSettingsContext.tsx');
assert.match(settingsCtx, /'hiddenSideMenuIds'/, 'hiddenSideMenuIds termasuk SHARED_KEYS global');
assert.match(settingsCtx, /\.\.\.settings/, 'child panel mewarisi pengaturan global');
const effectiveBlock = settingsCtx.slice(settingsCtx.indexOf('const effective ='), settingsCtx.indexOf('const [sync, setSync]'));
assert.doesNotMatch(effectiveBlock, /hiddenSideMenuIds/, 'child panel tidak menimpa hiddenSideMenuIds global');
assert.match(read('php-api/site_settings.php'), /array_key_exists\('hiddenSideMenuIds', \$patch\)/, 'server menyimpan hiddenSideMenuIds');
assert.match(read('php-api/site_settings.php'), /if \(\$_SERVER\['REQUEST_METHOD'\] === 'GET'\)/, 'GET publik menyebarkan pengaturan ke semua child panel');
assert.match(read('src/components/SideMenu.tsx'), /getUserMenuItems\(user !== null, isAdmin, IS_CHILD_PANEL, hiddenMenuIds\)/, 'side menu child panel memakai hiddenMenuIds');
assert.match(read('src/App.tsx'), /<HiddenMenuGuard>/, 'guard pemblokiran rute terpasang');
assert.match(read('src/components/HiddenMenuGuard.tsx'), /IS_CHILD_PANEL && isHiddenRoute\(pathname, hidden\)/, 'blokir hanya berlaku di child panel');
assert.doesNotMatch(read('src/pages/admin/AdminWebsitePage.tsx'), /Rute halaman tetap dapat dibuka/, 'copy lama sudah diganti');

/* ---------- 2. Perilaku pemetaan & guard ---------- */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-menu-'));
const out = path.join(dir, 'hiddenMenu.mjs');
await build({
  entryPoints: ['src/lib/hiddenMenu.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: out,
  logLevel: 'silent',
});
const { HIDDEN_MENU_ROUTES, isHiddenRoute } = await import(pathToFileURL(out).href);

// Semua item yang bisa ditutup di modal admin punya pemetaan rute.
const menuSrc = read('src/components/SideMenu.tsx');
const items = [...menuSrc.matchAll(/\{ id: '((?:user|admin):[a-z0-9-]+(?::[a-z0-9-]+)?)', label: /g)].map((m) => m[1]);
assert.ok(items.length >= 40, 'daftar item menu terbaca');
for (const id of items) assert.ok(HIDDEN_MENU_ROUTES[id]?.length > 0, `rute terpetakan untuk ${id}`);

// Saat tidak ada menu ditutup → semua rute boleh.
for (const p of ['/', '/topup', '/topup/free-fire', '/deposit', '/admin/orders', '/s/INV-1'])
  assert.equal(isHiddenRoute(p, []), false, `terbuka: ${p}`);

// Menutup satu menu → menu itu & sub-rutenya diblokir, menu lain tetap.
assert.equal(isHiddenRoute('/topup', ['user:buat-pesanan:topup']), true);
assert.equal(isHiddenRoute('/topup/free-fire', ['user:buat-pesanan:topup']), true);
assert.equal(isHiddenRoute('/layanan', ['user:buat-pesanan:topup']), false);
assert.equal(isHiddenRoute('/', ['user:home']), true);
assert.equal(isHiddenRoute('/topup', ['user:home']), false, 'user:home hanya menutup /');
assert.equal(isHiddenRoute('/riwayat-deposit', ['user:grup-deposit']), true);
assert.equal(isHiddenRoute('/deposit/qris', ['user:grup-deposit:deposit']), true);
assert.equal(isHiddenRoute('/riwayat-deposit', ['user:grup-deposit:deposit']), false);
assert.equal(isHiddenRoute('/sewa-agen-ai', ['user:buat-pesanan']), true, 'induk grup menutup anak');
assert.equal(isHiddenRoute('/riwayat-pesanan', ['user:buat-pesanan']), true);
assert.equal(isHiddenRoute('/admin/orders', ['admin:orders']), true);
assert.equal(isHiddenRoute('/otp-service', ['admin:nokos']), true);
assert.equal(isHiddenRoute('/s/INV-1', ['user:buat-pesanan', 'user:home']), false, 'struk tidak ikut terblokir');

fs.rmSync(dir, { recursive: true, force: true });
console.log('PASS: penutupan menu admin utama otomatis menyembunyikan & memblokir halaman yang sama di seluruh child panel.');
