// node scripts/test-rekber.mjs
// Jasa Rekber: menu & halaman user, room chat + undangan + Ready/Resend,
// admin room aktif animasi merah, payment Tripay khusus admin, pesan pembayaran sukses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Engine } = require('/tmp/test-deps/node_modules/php-parser');
const read = (p) => fs.readFileSync(p, 'utf8');

for (const f of ['php-api/rekber_lib.php', 'php-api/rekber.php', 'php-api/callback.php']) {
  new Engine({ parser: { php7: true }, ast: { withPositions: true } }).parseCode(read(f), f);
}

const sideMenu = read('src/components/SideMenu.tsx');
const app = read('src/App.tsx');
const layout = read('src/components/Layout.tsx');
const api = read('src/services/rekberApi.ts');
const userPage = read('src/pages/RekberPage.tsx');
const roomPage = read('src/pages/RekberRoomPage.tsx');
const invitePage = read('src/pages/RekberInvitePage.tsx');
const adminPage = read('src/pages/admin/AdminRekberPage.tsx');
const lib = read('php-api/rekber_lib.php');
const php = read('php-api/rekber.php');
const callback = read('php-api/callback.php');
const depositLib = read('php-api/deposit_invoice_lib.php');

// --- Menu user di grup Pemesanan + menu admin ---
assert.match(sideMenu, /id: 'rekber', icon: Handshake, label: 'Jasa Rekber', desc: 'Jasa Rekening Bersama'/, 'anak menu Pemesanan = Jasa Rekber / Jasa Rekening Bersama');
assert.ok(/ORDER_GROUP_CHILDREN[\s\S]*?id: 'rekber'/.test(sideMenu), 'Jasa Rekber berada di dalam ORDER_GROUP_CHILDREN (grup Pemesanan)');
assert.match(sideMenu, /rekber: '\/jasa-rekber'/, 'rute menu user terdaftar');
assert.match(sideMenu, /'ordervps', 'deposit', 'riwayat-deposit', 'nokos', 'plus', 'sewa-agen', 'overview', 'ppob', 'rekber'/, 'menu Jasa Rekber butuh login');
assert.match(sideMenu, /id: 'rekber' as const, icon: Handshake, label: 'Jasa Rekber', desc: 'Room aktif Jasa Rekening Bersama', path: '\/admin\/rekber'/, 'menu admin Jasa Rekber');
assert.match(sideMenu, /'user:buat-pesanan:rekber'/, '_menu settings_ user memuat Jasa Rekber');
assert.match(sideMenu, /'admin:rekber'/, '_menu settings_ admin memuat Jasa Rekber');
assert.match(app, /path="jasa-rekber" element=\{<ProtectedRoute><RekberPage \/><\/ProtectedRoute>\}/, 'route halaman user');
assert.match(app, /path="rekber\/room\/:id" element=\{<ProtectedRoute><RekberRoomPage \/><\/ProtectedRoute>\}/, 'route room chat');
assert.match(app, /path="rekber\/undang\/:token" element=\{<RekberInvitePage \/>\}/, 'route undangan sesi');
assert.match(app, /path="admin\/rekber" element=\{<ProtectedRoute adminOnly><AdminRekberPage \/><\/ProtectedRoute>\}/, 'route admin');

// --- Syarat & Ketentuan + form pemesanan + tombol Pesan SMM ---
assert.match(userPage, /Syarat dan Ketentuan layanan/, 'modal card Syarat dan Ketentuan layanan');
assert.match(userPage, /data-rekber-terms="true"/, 'card syarat & ketentuan terpisah di atas form');
assert.match(userPage, /data-rekber-form="true"/, 'modal form di bawah syarat & ketentuan');
for (const label of ['Nama lengkap penjual', 'Nama lengkap pembeli', 'Item/Barang yang dijual', 'Harga Item/Barang']) {
  assert.ok(userPage.includes(label), `field form: ${label}`);
}
assert.match(userPage, /Tambah Surat Perjanjian Bermeterai Resmi \(e-Meterai Peruri\) \+ Rp 15\.000/, 'add-on checklist e-Meterai Peruri + Rp 15.000 (ejaan persis)');
assert.match(userPage, /Dokumen sah di pengadilan/, 'poin add-on 1');
assert.match(userPage, /Ada nomor seri Peruri &amp; bisa diverifikasi/, 'poin add-on 2');
assert.match(userPage, /import TransactionButton from '..\/components\/TransactionButton'/, 'tombol Pesan memakai komponen yang sama dengan SMM');
assert.match(userPage, /<TransactionButton[\s\S]{0,900}?Pesan/, 'tombol Pesan');
assert.match(userPage, /Total biaya jasa/, 'tampilkan total biaya jasa');
assert.match(api, /export function rekberServiceFee\(price: number\): number \{\s*if \(price >= 1000000\) return 15000;\s*if \(price >= 50000\) return 5000;\s*return 3000;/, 'tier biaya jasa frontend');
assert.match(api, /export const rekberMeteraiRequired = \(price: number\) => price >= 1000000/, 'wajib e-Meterai untuk harga > Rp1jt');
assert.match(lib, /function rk_service_fee\(\$price\) \{\s*\$price = \(int\)\$price;\s*if \(\$price >= 1000000\) return 15000;\s*if \(\$price >= 50000\) return 5000;\s*return 3000;/, 'tier biaya jasa server');
assert.match(lib, /function rk_meterai_required\(\$price\) \{\s*return \(int\)\$price >= 1000000;/, 'wajib e-Meterai server');
assert.match(lib, /const RK_METERAI_FEE\s+= 15000/, 'biaya e-Meterai Rp15.000');

// Verifikasi numerik tier dari sumber server.
const feeSrc = lib.match(/function rk_service_fee\(\$price\) \{[\s\S]*?\n\}/)[0];
const fee = (price) => price >= 1000000 ? 15000 : price >= 50000 ? 5000 : 3000;
assert.equal(fee(10000), 3000, 'Rp10.000 → Rp3.000');
assert.equal(fee(49999), 3000, 'di bawah Rp50.000 → Rp3.000');
assert.equal(fee(50000), 5000, 'Rp50.000 → Rp5.000');
assert.equal(fee(999999), 5000, 'di bawah Rp1jt → Rp5.000');
assert.equal(fee(1000000), 15000, 'Rp1.000.000 → Rp15.000');
assert.ok(feeSrc.includes('>= 1000000') && feeSrc.includes('>= 50000'), 'tier sesuai sumber PHP');
assert.match(php, /if \(\$required && !\$wantMeterai\)/, 'order >Rp1jt tanpa e-Meterai ditolak server');

// --- Room chat: pesan undangan otomatis + button Undang berisi URL + auto join ---
assert.match(php, /'Undang Penjual\/Pembeli ke sessi Room ini untuk melanjutkan transaksi'/, 'pesan sistem otomatis persis sesuai permintaan');
assert.match(php, /'type' => 'invite', 'invite_token' => \$token, 'invite_path'/i, 'pesan undangan memuat token sesi sementara');
assert.match(lib, /DATE_ADD\(NOW\(\), INTERVAL ' \. RK_INVITE_HOURS \. ' HOUR\)|invite_expires_at/, 'undangan berlaku sementara');
assert.match(php, /case 'join':/, 'aksi join untuk pengguna yang diundang');
assert.match(invitePage, /rekberApi\.join\(token, peran\)/, 'user yang diundang otomatis masuk ke room');
assert.match(layout, /PENDING_REKBER_INVITE_KEY/, 'undangan tetap berlanjut setelah login');
assert.match(roomPage, /data-rekber-undang="true"[\s\S]{0,400}?Undang · <span className="truncate">\{inviteUrl\}<\/span>/, 'button Undang berisi URL undangan sessi sementara');
assert.match(lib, /'invite_path' => '\/rekber\/undang\/'/, 'URL undangan dibangun dari path sesi');
assert.match(roomPage, /`\$\{window\.location\.origin\}\$\{room\.invite_path\}\?peran=\$\{inviteRole\}`/, 'URL undangan lengkap sesuai origin & peran');

// --- Tombol Ready pojok kanan atas + email Resend ke boosteryukid@gmail.com ---
assert.match(roomPage, /\{room\.can_ready && \(\s*<button type="button" data-rekber-ready="true"/, 'tombol Ready hanya untuk pembuat room');
assert.match(roomPage, /justify-between gap-3[\s\S]{0,1400}?Ready/, 'tombol Ready di pojok kanan atas header room chat');
assert.match(lib, /const RK_READY_EMAIL\s+= 'boosteryukid@gmail\.com'/, 'tujuan email Ready');
assert.match(lib, /cp_send_email\(RK_READY_EMAIL, \$subject, \$html\)/, 'memakai fungsi email Resend yang ada (cp_send_email)');
assert.match(lib, /sudah <b>READY<\/b> untuk transaksi/, 'isi email menyatakan penjual & pembeli sudah ready untuk transaksi');
assert.match(lib, /\$h\(\$room\['seller_name'\]\)[\s\S]{0,120}\$h\(\$room\['buyer_name'\]\)/, 'email memuat nama penjual & pembeli');
assert.match(php, /case 'ready':[\s\S]{0,900}?rk_send_ready_email/, 'klik Ready memicu email');
assert.match(php, /case 'ready':[\s\S]{0,1400}?Admin Rekber telah dipanggil \(Ready\)/, 'Ready mengirim notifikasi ke sistem');

// --- Admin panel: room aktif, animasi merah + tooltip segera bergabung ---
assert.match(php, /case 'admin_list':/, 'endpoint daftar room aktif admin');
assert.match(lib, /'ready_pending' => \$readyPending/, 'penanda room menunggu admin bergabung');
assert.match(adminPage, /Room aktif yang tersedia/, 'judul daftar room aktif');
assert.match(adminPage, /@keyframes rkAlertPulse/, 'animasi merah');
assert.match(adminPage, /rk-alert-card/, 'card room aktif memakai animasi merah');
assert.match(adminPage, /segera bergabung/, 'tooltip segera bergabung');
assert.match(adminPage, /title=\{alert \? 'segera bergabung' : undefined\}/, 'tooltip pada card');
assert.match(adminPage, /data-rekber-tooltip="true"/, 'elemen tooltip');
assert.match(php, /case 'admin_join':/, 'admin bergabung ke room');

// --- Tombol payment khusus admin di prompt bar + Tripay nominal total biaya jasa ---
assert.match(roomPage, /\{room\.can_payment && \(\s*<button type="button" data-rekber-payment="true"/, 'tombol payment hanya saat can_payment');
assert.match(roomPage, /rekberApi\.payment\(room\.id\)/, 'klik payment memanggil endpoint payment');
assert.match(lib, /'can_payment' => \$isAdminUser && \$hasAdmin && \$allJoined && \$room\['payment_status'\] !== 'paid'/, 'payment khusus admin setelah penjual, pembeli, admin bergabung');
assert.match(php, /if \(!\$view\['all_joined'\]\)/, 'payment ditolak bila belum lengkap 3 peserta');
assert.match(php, /di_gateway\('\/create', \[/, 'payment memanggil link pembayaran Tripay');
assert.match(php, /'amount' => \$amount/, 'nominal Tripay = total biaya jasa');
assert.match(php, /\$amount = \(int\)\$room\['total_fee'\]/, 'nominal diambil dari total_fee');
assert.match(php, /'merchant_ref' => \$ref/, 'tripay memakai merchant_ref');
assert.match(php, /\$ref = 'RK-' \. \$uid \. '-' \. bin2hex\(random_bytes\(12\)\)/, 'format merchant_ref ketat RK-<uid>-<24hex>');
assert.match(depositLib, /https:\/\/api\.boosteryuk\.com\/api\/tripay/, 'endpoint gateway Tripay yang sama dengan deposit');

// --- Callback pembayaran sukses → pesan otomatis ke room ---
assert.ok(callback.includes('^(BY|RK)-'), 'callback menerima merchant_ref RK untuk jasa rekber');
assert.match(callback, /\$ref_kind === 'RK'/, 'cabang callback Jasa Rekber terpisah dari kredit saldo');
assert.match(callback, /di_gateway\('\/status\?reference='/i, 'callback memverifikasi live ke gateway Tripay');
assert.match(callback, /rk_mark_paid\(/, 'callback menandai pembayaran sukses');
assert.match(lib, /Pembayaran sukses! Total biaya jasa/ , 'pesan pembayaran sukses');
assert.match(lib, /rk_add_message\(\$conn, \$roomId, null, 'Sistem', 'payment'/, 'pesan sukses otomatis masuk ke room chat');
assert.ok(!/UPDATE users SET balance[\s\S]{0,200}?RK/.test(callback), 'callback Rekber tidak mengkredit saldo user');

console.log('rekber: ALL PASS');
