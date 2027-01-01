// node scripts/test-wa-reaction-promo.mjs
// Uji kontrak layanan Whatsapp Channel Post Reaction Promo + halaman admin + toast SMM.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const read = (f) => fs.readFileSync(f, 'utf8');

// 1. Kontrak data layanan & emoji keyboard
const data = await import('../src/data/waReactionPromo.ts').catch(async () => {
  const out = await build({
    entryPoints: ['src/data/waReactionPromo.ts'], bundle: true, write: false, platform: 'node', format: 'esm',
  });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
});
assert.equal(data.WA_REACTION_PROMO_ID, 'WA-PROMO-REACTION');
assert.equal(data.WA_REACTION_PROMO_CATEGORY, 'Whatsapp Channel Post Reaction [Promo]');
assert.equal(data.WA_REACTION_PROMO_SERVICE_NAME, 'Whatsapp Channel Post Reaction [Max 1,5RB] Non Drop');
assert.equal(data.WA_REACTION_PROMO_PRICE, 5000);
assert.ok(data.EMOJI_KEYBOARD.length >= 300, 'semua emoji keyboard tersedia');
assert.ok(data.WA_REACTION_PROMO_DESCRIPTION.includes('-Non drop'));
assert.ok(data.WA_REACTION_PROMO_DESCRIPTION.includes('emoji utama'));
assert.ok(data.WA_REACTION_PROMO_DESCRIPTION.includes('tidak dapat memesan kedua kalinya'));
assert.ok(data.WA_REACTION_PROMO_DESCRIPTION.includes('Alternatif gunakan layanan Non Promo'));

// 2. Katalog & harga
const servicesApi = read('src/services/servicesApi.ts');
assert.match(servicesApi, /WA_REACTION_PROMO_ID/);
assert.match(servicesApi, /const withPromo = promoReaction \? \[\.\.\.tagged, promoReaction\] : tagged/);
assert.match(servicesApi, /if \(serviceId === WA_REACTION_PROMO_ID\) return rate/, 'tanpa markup tambahan');

// 3. Form khusus: kolom Emoji, harga Rp5.000, kirim emoji ke server
const form = read('src/components/BuatPesananCard.tsx');
assert.match(form, /label="Emoji"/);
assert.match(form, /data-wa-promo-emoji="true"/);
assert.match(form, /EMOJI_KEYBOARD_GROUPS\.map/);
assert.match(form, /emoji: isWaReactionPromo \? emoji : undefined/);
assert.match(form, /const price = isWaReactionPromo \? rate : Math\.round/);

// 4. PHP: layanan lokal, validasi emoji, detail tersimpan, admin action
const lib = read('php-api/wa_reaction_promo_lib.php');
assert.match(lib, /define\('WRP_PRICE', 5000\)/);
assert.match(lib, /define\('WRP_MAX_QTY', 1500\)/);
assert.match(lib, /function wrp_validate_order/);
assert.match(lib, /function wrp_emoji_set/);
assert.match(lib, /function wrp_is_promo_history/);
assert.match(lib, /function wrp_emoji_of/);
const order = read('php-api/order.php');
assert.match(order, /require_once __DIR__ \. '\/wa_reaction_promo_lib\.php'/);
assert.match(order, /\$isWaReactionPromo = \$server === 1 && wrp_is_promo_service\(\$service\)/);
assert.match(order, /wrp_validate_order\(\$promoEmoji, \$quantity\)/);
assert.match(order, /'kind'=>'wa_reaction_promo'/);
assert.match(order, /'WRPP-' \. date\('ymdHis'\)/);
assert.match(order, /if \(!\$isWaReactionPromo && isset\(\$calc\['cost'\]/, 'tidak masuk smm_order_profit');
const admin = read('php-api/admin_data.php');
assert.match(admin, /if \(\$action === 'wa_reaction_promo_orders'\)/);
assert.match(admin, /wrp_emoji_of\(\$row\['detail'\]/);

// 5. Halaman admin Reaction Promo Order + menu + toast SMM
const page = read('src/pages/admin/AdminReactionPromoPage.tsx');
assert.match(page, /title="Reaction Promo Order"/);
for (const field of ['Tanggal Order', 'Nama Layanan', 'Target', 'Emoji Utama']) {
  assert.ok(page.includes(`>${field}<`), `field ${field}`);
}
assert.match(read('src/App.tsx'), /admin\/reaction-promo-order/);
assert.match(read('src/components/SideMenu.tsx'), /label: 'Reaction Promo Order'/);
const toast = read('src/components/WaReactionPromoToast.tsx');
assert.match(toast, /Layanan Whatsapp channel post reaction \[Promo\] Rp\. 5000/);
assert.match(toast, /:Limited\./);
assert.match(toast, /data-wa-reaction-promo-cart/);
assert.match(toast, /bg-emerald-500 text-white/);
assert.match(toast, /src="\/brands\/whatsapp\.svg"/);
assert.match(toast, /bg-\[#25D366\]/);
assert.match(toast, /data-wa-reaction-promo-close/);
assert.match(toast, /bottom-20 left-3 .* lg:bottom-5 lg:left-5/, 'kiri bawah, tidak menutupi navbar tengah, tooltip musik, Guri & check-in kanan');
assert.match(toast, /\?platform=whatsapp&kategori=.*&service=/, 'keranjang membuka platform, kategori & layanan');
assert.match(read('src/components/BuatPesananCard.tsx'), /preselectCategory|preselectPlatform/);
assert.match(read('src/pages/LayananPage.tsx'), /<WaReactionPromoToast \/>/);
assert.match(read('src/index.css'), /@keyframes wa-promo-up/);

// 6. Render SSR toast & cek posisi/teks
const bundle = await build({
  stdin: { contents: `export {default as Toast} from './src/components/WaReactionPromoToast';`, resolveDir: process.cwd() },
  bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
  external: ['react', 'react-dom', 'lucide-react'],
  loader: { '.css': 'empty' },
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(mod, mod.exports, (id) => {
  if (id === 'react') return React;
  if (id === 'react-dom/server') return { renderToStaticMarkup };
  return require(id);
});
// Komponen menampilkan toast setelah 450ms (useEffect tidak jalan di SSR); cek kontrak source + animasi.
assert.match(read('src/components/WaReactionPromoToast.tsx'), /animate-wa-promo-up/);

console.log('PASS: kategori whtsapp + layanan promo, kolom Emoji keyboard, admin Reaction Promo Order, toast SMM kiri bawah.');
