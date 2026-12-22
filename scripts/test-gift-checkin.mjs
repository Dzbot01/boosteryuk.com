import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';

const read = (p) => fs.readFileSync(p, 'utf8');
const php = read('php-api/gift_checkin.php');
const phpSql = read('php-api/gift_checkin.sql');
const widget = read('src/components/GiftCheckinWidget.tsx');
const client = read('src/services/giftCheckinApi.ts');
const layout = read('src/components/Layout.tsx');
const supaSql = read('supabase/migrations/20261222110000_gift_checkin_rewards.sql');

// Aset GIF hadiah
assert.ok(fs.existsSync('src/assets/gift-checkin.gif'), 'asset GIF ada');
assert.ok(fs.statSync('src/assets/gift-checkin.gif').size < 1_000_000, 'GIF dioptimasi < 1MB');

// Dipasang di semua halaman lewat Layout
assert.match(layout, /import GiftCheckinWidget from '.\/GiftCheckinWidget'/);
assert.match(layout, /<GiftCheckinWidget \/>/);

// UI: default separuh tersembunyi (tanpa bobbing & tanpa tombol SKIP hijau),
// klik di mana saja saat mode penuh/kartu terbuka kembali ke default.
assert.match(widget, /import giftCheckinGif from '..\/assets\/gift-checkin.gif'/);
assert.match(widget, /translate-x-1\/2/, 'default separuh GIF tersembunyi di tepi kanan');
assert.doesNotMatch(widget, /gift-checkin-bob|hover:-translate-y-1|>\s*SKIP\s*</, 'tanpa animasi mengambang & tanpa tombol skip hijau');
assert.match(widget, /<Gift className="h-3 w-3" \/> Check-in/, 'label Check-in');
assert.match(widget, /if \(!user\) return null;/, 'widget hanya tersedia untuk user sudah login');
assert.doesNotMatch(widget, /AuthModal|Masuk untuk klaim/, 'tidak ada alur login dari widget');
assert.match(widget, /stage === 'full' && \(\s*<div className="fixed inset-0 z-\[59\]" onClick=\{\(\) => setStage\('peek'\)\}/, 'klik di mana saja pada mode penuh menutup ke default');
assert.match(widget, /fixed inset-0 z-\[64\][\s\S]*closeCard\(\)/, 'klik di mana saja pada kartu hadiah menutup ke default');
assert.ok(!read('src/index.css').includes('gift-checkin-bob'), 'keyframe mengambang dihapus');
assert.match(widget, /if \(stage === 'peek'\) \{\s*setStage\('full'\)/, 'klik pertama memunculkan animasi penuh');
assert.match(widget, /if \(stage === 'full'\) \{\s*setStage\('card'\)/, 'klik kedua memunculkan kartu floating');
assert.match(widget, /PLUS TRIAL 24 JAM/);
assert.match(widget, /SALDO RP/);
assert.match(widget, /ZONK!/);
assert.match(widget, /giftCheckinCall\('claim'\)/);
assert.match(widget, /giftCheckinCall\('get'\)/);
assert.match(widget, /void refresh\(\)/, 'saldo/plan di header disegarkan setelah klaim');
assert.match(widget, /if \(state\?\.claimed_today\)[\s\S]*setAlreadyToday\(true\)/, 'klik ulang saat sudah check-in langsung tampilkan info');
assert.match(widget, /alreadyToday \? \([\s\S]*Kamu Sudah Check-in Hari Ini/, 'kartu informasi sudah check-in hari ini');
assert.match(widget, /setAlreadyToday\(Boolean\(res\.already_claimed\)\)/, 'server menandai klaim ulang hari yang sama');
assert.match(client, /already_claimed\?: boolean/, 'tipe respons client mendukung penanda klaim ulang');
assert.match(client, /SUPABASE_ENDPOINT/, 'fallback ke edge function bila PHP belum terpasang');

// Kontrak backend PHP: autentikasi, lock, WIB, idempotensi & aturan undian
assert.match(php, /cp_user_id\(\$conn, \$in\['token'\]/);
assert.match(php, /SELECT balance FROM users WHERE id = \? FOR UPDATE/);
assert.match(php, /Asia\/Jakarta/);
assert.match(php, /PRIMARY KEY \(user_id, checkin_date\)|gift_checkin_receipts/);
assert.match(php, /\$firstCheckin[\s\S]*\$type = 'trial'/, 'check-in pertama selalu PLUS TRIAL 24 Jam');
assert.match(php, /\$roll = random_int\(1, 100\)/);
assert.match(php, /\$roll <= 5 \? 'trial' : \(\$roll <= 55 \? 'balance' : 'zonk'\)/, '5% trial, 50% Rp5, 45% zonk');
assert.match(php, /\$type === 'trial' && \$hasPlus[\s\S]*\$type = 'balance';[\s\S]*\$converted = 1/, 'user sudah PLUS → konversi ke saldo Rp 5');
assert.match(php, /\$amount = \$type === 'balance' \? 5 : 0/);
assert.match(php, /UPDATE users SET balance = balance \+ \?/);
assert.match(php, /INSERT INTO user_plus_trials/, 'tabel entitlement PLUS TRIAL');
assert.match(php, /\$base \+ 86400/, 'masa aktif tepat 24 jam');
assert.match(php, /require_once __DIR__ \. '\/plus_trial_lib.php'/, 'harga reseller trial memakai plus_trial_lib');
assert.match(php, /begin_transaction/);
assert.match(php, /rollback/);
assert.match(php, /commit/);
assert.match(php, /'already_claimed' => \$alreadyClaimed/, 'server menandai receipt hari yang sama');
assert.match(phpSql, /PRIMARY KEY \(user_id, checkin_date\)/);
assert.match(phpSql, /CREATE TABLE IF NOT EXISTS user_plus_trials/);

// Kontrak DB Supabase (RPC atomik dengan aturan yang sama)
assert.ok(supaSql.length > 1000, 'migrasi Supabase ada');
assert.match(supaSql, /CREATE TABLE IF NOT EXISTS public.gift_checkin_receipts/);
assert.match(supaSql, /CREATE TABLE IF NOT EXISTS public.user_plus_trials/);
assert.match(supaSql, /FROM public\.sessions/);
assert.match(supaSql, /FOR UPDATE/);
assert.match(supaSql, /v_first[\s\S]*v_type := 'trial'/);
assert.match(supaSql, /v_roll <= 5 THEN 'trial' WHEN v_roll <= 55 THEN 'balance' ELSE 'zonk'/);
assert.match(supaSql, /v_type = 'trial' AND v_has_plus[\s\S]*v_type := 'balance'/);
assert.match(supaSql, /UPDATE public\.users SET balance = balance \+ v_amount/);
assert.match(supaSql, /interval '24 hours'/);
assert.match(supaSql, /'already_claimed', v_already_claimed/, 'RPC menandai receipt hari yang sama');

async function module(p) {
  const { outputFiles } = await build({ entryPoints: [p], bundle: true, format: 'esm', write: false });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
}
globalThis.window = { location: { hostname: 'boosteryuk.com', origin: 'https://boosteryuk.com' } };
const store = new Map([['token', 'session-token-123']]);
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k) };

let calls = [];
globalThis.fetch = async (url, options) => {
  calls.push({ url, body: JSON.parse(options.body) });
  return new Response(JSON.stringify({ ok: true, reward: { type: 'trial', amount: 0 }, state: { claimed_today: true } }));
};
const { giftCheckinCall } = await module('src/services/giftCheckinApi.ts');
const res = await giftCheckinCall('claim');
assert.equal(res.ok, true);
assert.equal(calls.length, 1, 'PHP dipanggil lebih dulu, tanpa retry otomatis');
assert.equal(calls[0].url, 'https://boosteryuk.com/api/gift_checkin.php');
assert.deepEqual(calls[0].body, { action: 'claim', token: 'session-token-123' });

// Fallback bila endpoint PHP belum terpasang (HTML/404)
calls = [];
globalThis.fetch = async (url) => {
  calls.push(url);
  if (url.includes('/api/gift_checkin.php')) return new Response('<html>404</html>');
  return new Response(JSON.stringify({ ok: true, reward: { type: 'balance', amount: 5 } }));
};
const fallback = await giftCheckinCall('get');
assert.equal(fallback.reward.amount, 5);
assert.equal(calls.length, 2, 'fallback hanya sekali ke Supabase');

// Tanpa token: tidak ada request
calls = [];
store.delete('token');
const guest = await giftCheckinCall('claim');
assert.equal(guest.ok, false);
assert.equal(calls.length, 0);

console.log('PASS: asset/GIF,.widget 3 tahap,-layout semua halaman, aturan undian & konversi PLUS, lock/idempotensi WIB, saldo/entitlement PHP + Supabase, klien & fallback.');
