// node scripts/test-otp-server2.mjs
// Kontrak dropdown Pilih Server (Server 1 default, Server 2 = SMSCODE API v2) & saldo admin-only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Engine } = require('/tmp/test-deps/node_modules/php-parser');
const read = (p) => fs.readFileSync(p, 'utf8');
const parser = new Engine({ parser: { php7: true }, ast: { withPositions: true } });

const lib = read('php-api/otp_smscode_lib.php');
const otp = read('php-api/otp.php');
const ad = read('php-api/admin_data.php');
const cfg = read('php-api/otp_config.php');
const api = read('src/services/otpOrderApi.ts');
const ui = read('src/pages/OrderOtpPage.tsx');
const adminApi = read('src/services/adminDataApi.ts');
const adminUi = read('src/pages/admin/AdminProfitPage.tsx');

for (const [name, src] of Object.entries({ lib, otp, ad, cfg })) parser.parseCode(src, name);

// --- klien SMSCODE v2 ---
assert.match(lib, /https:\/\/api\.smscode\.gg\/v2/, 'base URL v2');
assert.match(lib, /Authorization: Bearer /, 'autentikasi Bearer token');
assert.match(lib, /Idempotency-Key: /, 'Idempotency-Key pada create');
assert.match(lib, /'\/catalog\/countries'/, 'katalog negara dari API');
assert.match(lib, /'\/catalog\/services'/, 'katalog platform dari API');
assert.match(lib, /'\/catalog\/products\?'/, 'katalog produk dari API');
assert.match(lib, /'\/balance'/, 'saldo akun');
assert.match(otp, /'\/orders\/create'/, 'create order');
assert.match(otp, /\/orders\/' \. rawurlencode/, 'get order by id');
assert.match(otp, /'\/orders\/cancel'/, 'cancel order');
assert.match(otp, /'\/orders\/finish'/, 'finish order');
assert.match(lib, /canonical_amount/, 'biaya IDR ledger (canonical_amount) dipakai');
assert.match(lib, /empty\(\$j\['success'\]\)/, 'format success/error v2 divalidasi');
assert.match(lib, /function smscode_balance\(\)/, 'fungsi saldo tersedia untuk admin');
assert.doesNotMatch(otp, /smscode_balance\s*\(/, 'saldo provider TIDAK dipanggil dari endpoint user otp.php');
assert.doesNotMatch(otp, /\$action === 'balance'/, 'tidak ada aksi saldo provider di otp.php');

// --- otp.php: routing Server 1 / Server 2 ---
assert.match(otp, /define\('OTP_S2_LIB', is_file\(__DIR__ \. '\/otp_smscode_lib\.php'\)\)/, 'klien v2 dimuat opsional agar Server 1 tetap jalan saat deploy bertahap');
assert.match(otp, /function otp_s2_check\(\)/, 'pengecekan library Server 2 sebelum memanggil API');
assert.match(otp, /\$action === 'health'/, 'endpoint health untuk verifikasi deploy');
assert.match(otp, /set_exception_handler\(/, 'error tak tertangani dibalas JSON, bukan HTTP 500 mentah');
assert.match(otp, /function otp_server_input\(\$v\) \{ return \(string\)\$v === '2' \|\| \$v === 2 \? 2 : 1; \}/, 'default Server 1');
assert.match(otp, /function otp_server_of\(\$o\)/, 'server dibaca per order saat sync/cancel/finish');
assert.match(otp, /server\s+TINYINT\(1\) NOT NULL DEFAULT 1/, 'kolom server di skema otp_orders');
assert.match(otp, /ALTER TABLE otp_orders ADD COLUMN server TINYINT\(1\) NOT NULL DEFAULT 1/, 'migrasi order lama ke Server 1');
assert.match(otp, /'server' => otp_server_of\(\$o\)/, 'server ikut dikirim ke UI riwayat/aktif');
assert.match(otp, /const OTP_S2_CANCEL_COOLDOWN = 300;/, 'cooldown batal Server 2 = 5 menit');
assert.match(otp, /TIMESTAMPDIFF\(SECOND, created_at, NOW\(\)\) AS age_s/, 'umur order dihitung server untuk cooldown');
assert.match(otp, /'s2_cancel_left_s' =>/, 'sisa cooldown dikirim ke UI');
assert.match(otp, /\$umur < OTP_S2_CANCEL_COOLDOWN[\s\S]*?S2_CANCEL_COOLDOWN/, 'server menolak batal Server 2 sebelum 5 menit');
assert.match(lib, /'CANCEL_TOO_EARLY' => '[^']*5 menit/, 'pesan CANCEL_TOO_EARLY sesuai cooldown 5 menit');
assert.match(otp, /\$server = otp_server_input\(\$_GET\['server'\] \?\? 1\)/, 'GET katalog menerima server');
assert.match(otp, /\$server = otp_server_input\(\$in\['server'\] \?\? 1\)/, 'POST buy menerima server');
assert.match(otp, /if \(\$server === 2\)[\s\S]*?smscode_services\(\)/, 'services Server 2 dari katalog v2');
assert.match(otp, /if \(\$server === 2\)[\s\S]*?smscode_countries\(\)/, 'countries Server 2 dari katalog v2');
assert.match(otp, /otp_tiers\(\$svc, \$cty, \$server\)/, 'harga mengikuti server');
assert.match(otp, /function otp_s2_tiers\(/, 'tier Server 2 memetakan product_id');
assert.match(otp, /'product_id' => \(int\)\$tier\['product_id'\]/, 'create memakai product_id persis');
assert.match(otp, /smscode_call\('POST', '\/orders\/create', \[[\s\S]*?\], \$orderId\)/, 'Idempotency-Key = orderId');
assert.match(otp, /if \(otp_server_of\(\$o\) === 2\) smscode_call\('POST', '\/orders\/finish'/, 'finish memakai /orders/finish');
assert.match(otp, /smscode_call\('GET', '\/orders\/' \. rawurlencode/, 'sync memakai GET /orders/{id}');
assert.match(otp, /CANCELED[\s\S]*?otp_refund[\s\S]*?EXPIRED[\s\S]*?otp_refund/, 'status final memicu refund');
assert.match(otp, /'CANCELED'/, 'cancel terverifikasi sebelum refund');
assert.match(otp, /\$action === 'cancel'[\s\S]*?smscode_call\('POST', '\/orders\/cancel'/ , 'cancel Server 2 memanggil /orders/cancel');
assert.match(otp, /INSERT INTO otp_orders \([^)]*server, max_usd/, 'order menyimpan server');

// --- admin-only saldo ---
assert.match(ad, /cp_require_admin\(\$conn, \$in\['token'\]/, 'seluruh aksi admin_data.php butuh role admin');
assert.match(ad, /\$action === 'otp_server2_balance'/, 'aksi saldo OTP Server 2 tersedia');
assert.match(ad, /smscode_balance\(\)/, 'saldo dibaca langsung dari API v2 di server');
assert.match(ad, /HTTP_X_CHILD_PANEL.*Hanya domain utama/, 'hanya domain utama');

// --- frontend ---
assert.match(api, /services: \(server = 1\)/, 'API services menerima server');
assert.match(api, /countries: \(server = 1\)/, 'API countries menerima server');
assert.match(api, /prices: \(service: string, country: string, server = 1\)/, 'API prices menerima server');
assert.match(api, /buy: \(service: string, country: string, harga: number, server = 1\)/, 'API buy menerima server');
assert.match(ui, /useState\('1'\)/, 'default dropdown Server 1');
assert.match(ui, /<FormSection label="Pilih Server">[\s\S]*?<CustomSelect[\s\S]*?id="otp-server"[\s\S]*?\[\{ value: '1', label: 'Server 1' \}, \{ value: '2', label: 'Server 2', badge: 'New' \}\]/,
  'dropdown Pilih Server berisi Server 1 & Server 2 berlabel New');
assert.match(read('src/components/CustomSelect.tsx'), /badge\?: string/, 'CustomSelect mendukung badge label');
assert.match(ui, /const S2_CANCEL_COOLDOWN_S = 300;/, 'konstanta cooldown UI 5 menit');
assert.match(ui, /const s2CancelLeft = \(o: OtpOrder\) => \{[\s\S]*?o\.server !== 2[\s\S]*?s2_cancel_left_s/, 'cooldown hanya untuk Server 2');
assert.match(ui, /disabled=\{busy === o\.order_id \|\| cd > 0\}/, 'tombol batal dinonaktifkan selama cooldown');
assert.match(ui, /Batal \{mmss\(cd\)\}/, 'tombol batal menampilkan hitung mundur');
assert.match(ui, /const changeServer = \(v: string\) => \{[\s\S]*?setService\(''\)[\s\S]*?setCountry\(''\)[\s\S]*?setTiers\(null\)/,
  'ganti server mereset layanan/negara/harga');
assert.match(ui, /otpApi\.services\(srv\), otpApi\.countries\(srv\)/, 'katalog dimuat sesuai server');
assert.match(ui, /otpApi\.prices\(service, country, Number\(server\)\)/, 'harga dimuat sesuai server');
assert.match(ui, /otpApi\.buy\(service, country, tier\.harga, Number\(server\)\)/, 'order dikirim dengan server');
assert.doesNotMatch(ui, /otpServer2Balance|smscode|api\.smscode\.gg/, 'halaman order user tidak memuat saldo provider');
assert.match(adminApi, /otpServer2Balance: \(\) => call/, 'adminDataApi menyediakan saldo OTP Server 2');
assert.match(adminUi, /adminDataApi\.otpServer2Balance\(\)/, 'My Profit memuat saldo OTP Server 2');
assert.match(adminUi, /label="Saldo OTP Server 2"/, 'kartu saldo OTP Server 2 hanya di admin');

console.log('PASS: dropdown Pilih Server (default Server 1), integrasi SMSCODE v2 di Server 2, dan saldo provider hanya di admin.');
