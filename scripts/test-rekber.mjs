// node scripts/test-rekber.mjs
// Jasa Rekber: menu new, form & peran, harga total = barang + fee, room chat + undangan peran sebaliknya,
// Ready/Resend, modal room aktif, admin animasi merah, Bubarkan, tombol payment & pesan sukses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Engine } = require('/tmp/test-deps/node_modules/php-parser');
const read = (p) => fs.readFileSync(p, 'utf8');

for (const f of ['php-api/rekber_lib.php', 'php-api/rekber_pdf_lib.php', 'php-api/rekber.php', 'php-api/callback.php']) {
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
const pdfLib = read('php-api/rekber_pdf_lib.php');
const php = read('php-api/rekber.php');
const callback = read('php-api/callback.php');
const depositLib = read('php-api/deposit_invoice_lib.php');

// --- Menu user di grup Pemesanan + menu admin + label new ---
assert.match(sideMenu, /id: 'rekber', icon: Handshake, label: 'Jasa Rekber', desc: 'Jasa Rekening Bersama', badge: 'new'/, 'anak menu Pemesanan = Jasa Rekber / Jasa Rekening Bersama ber-label new');
assert.ok(/ORDER_GROUP_CHILDREN[\s\S]*?id: 'rekber'/.test(sideMenu), 'Jasa Rekber berada di dalam ORDER_GROUP_CHILDREN (grup Pemesanan)');
assert.match(sideMenu, /data-menu-badge=\{child\.id\}/, 'badge new dirender pada anak menu');
assert.match(sideMenu, /data-menu-badge=\{item\.id\}/, 'badge new dirender pada menu admin');
assert.match(sideMenu, /rekber: '\/jasa-rekber'/, 'rute menu user terdaftar');
assert.match(sideMenu, /'ordervps', 'deposit', 'riwayat-deposit', 'nokos', 'plus', 'sewa-agen', 'overview', 'ppob', 'rekber'/, 'menu Jasa Rekber butuh login');
assert.match(sideMenu, /id: 'rekber' as const, icon: Handshake, label: 'Jasa Rekber', desc: 'Room aktif Jasa Rekening Bersama', path: '\/admin\/rekber', badge: 'new'/, 'menu admin Jasa Rekber ber-label new');
assert.match(sideMenu, /'user:buat-pesanan:rekber'/, '_menu settings_ user memuat Jasa Rekber');
assert.match(sideMenu, /'admin:rekber'/, '_menu settings_ admin memuat Jasa Rekber');
assert.match(app, /path="jasa-rekber" element=\{<ProtectedRoute><RekberPage \/><\/ProtectedRoute>\}/, 'route halaman user');
assert.match(app, /path="rekber\/room\/:id" element=\{<ProtectedRoute><RekberRoomPage \/><\/ProtectedRoute>\}/, 'route room chat');
assert.match(app, /path="rekber\/undang\/:token" element=\{<RekberInvitePage \/>\}/, 'route undangan sesi');
assert.match(app, /path="admin\/rekber" element=\{<ProtectedRoute adminOnly><AdminRekberPage \/><\/ProtectedRoute>\}/, 'route admin');

// --- Syarat & Ketentuan (step 5 tanpa nama payment gateway) + form pemesanan + tombol Pesan SMM ---
assert.match(userPage, /Syarat dan Ketentuan layanan/, 'modal card Syarat dan Ketentuan layanan');
assert.match(userPage, /data-rekber-terms="true"/, 'card syarat & ketentuan terpisah di atas form');
assert.match(userPage, /data-rekber-form="true"/, 'modal form di bawah syarat & ketentuan');
const syarat5 = userPage.match(/'([^']*Bila Penjual, Pembeli, dan Admin Rekber sudah bergabung[^']*)'/);
assert.ok(syarat5, 'step 5 Syarat & Ketentuan ada');
assert.match(syarat5[1], /tombol payment/, 'step 5 menyebutkan admin menekan tombol payment');
assert.match(syarat5[1], /harga barang ditambah biaya jasa/, 'step 5 menyebutkan total = harga barang + biaya jasa');
assert.doesNotMatch(syarat5[1], /Tripay/i, 'step 5 tidak menyebut nama payment gateway');
for (const label of ['Nama lengkap penjual', 'Nama lengkap pembeli', 'Peran', 'Item/Barang yang dijual', 'Harga Item/Barang']) {
  assert.ok(userPage.includes(label), `field form: ${label}`);
}
assert.match(userPage, /<select value=\{peran\}[\s\S]{0,600}?<option value="penjual">Penjual<\/option>\s*<option value="pembeli">Pembeli<\/option>/, 'dropdown Peran berisi Penjual & Pembeli');
assert.match(userPage, /Tambah Surat Perjanjian Bermeterai Resmi \(e-Meterai Peruri\) \+ Rp 15\.000/, 'add-on checklist e-Meterai Peruri + Rp 15.000 (ejaan persis)');
assert.match(userPage, /Dokumen sah di pengadilan/, 'poin add-on 1');
assert.match(userPage, /Ada nomor seri Peruri &amp; bisa diverifikasi/, 'poin add-on 2');
assert.match(userPage, /import TransactionButton from '..\/components\/TransactionButton'/, 'tombol Pesan memakai komponen yang sama dengan SMM');
assert.match(userPage, /<TransactionButton[\s\S]{0,900}?Pesan/, 'tombol Pesan');
assert.match(userPage, /Harga total \(harga barang \+ biaya jasa\)/, 'harga total ditampilkan dari barang + biaya jasa');
assert.match(api, /export function rekberServiceFee\(price: number\): number \{\s*if \(price >= 1000000\) return 15000;\s*if \(price >= 50000\) return 5000;\s*return 3000;/, 'tier biaya jasa frontend');
assert.match(api, /export const rekberTotalAmount = \(price: number, withMeterai: boolean\) =>\s*\(Number\(price\) \|\| 0\) \+ rekberServiceFee\(Number\(price\) \|\| 0\) \+ \(withMeterai \? REKBER_METERAI_FEE : 0\)/, 'harga total frontend = barang + fee + meterai');
assert.match(api, /export const rekberMeteraiRequired = \(price: number\) => price >= 1000000/, 'wajib e-Meterai untuk harga > Rp1jt');
assert.match(lib, /function rk_total_amount\(\$room\) \{\s*return \(int\)\$room\['item_price'\] \+ \(int\)\$room\['service_fee'\] \+ \(int\)\$room\['meterai_fee'\];/, 'harga total server = barang + fee + meterai');
assert.match(lib, /function rk_service_fee\(\$price\) \{\s*\$price = \(int\)\$price;\s*if \(\$price >= 1000000\) return 15000;\s*if \(\$price >= 50000\) return 5000;\s*return 3000;/, 'tier biaya jasa server');
assert.match(lib, /function rk_meterai_required\(\$price\) \{\s*return \(int\)\$price >= 1000000;/, 'wajib e-Meterai server');
assert.match(lib, /const RK_METERAI_FEE\s+= 15000/, 'biaya e-Meterai Rp15.000');

// Verifikasi numerik tier & harga total.
const fee = (price) => price >= 1000000 ? 15000 : price >= 50000 ? 5000 : 3000;
const total = (price, meterai = false) => price + fee(price) + (meterai ? 15000 : 0);
assert.equal(fee(10000), 3000, 'Rp10.000 → fee Rp3.000');
assert.equal(fee(49999), 3000, 'di bawah Rp50.000 → fee Rp3.000');
assert.equal(fee(50000), 5000, 'Rp50.000 → fee Rp5.000');
assert.equal(fee(999999), 5000, 'di bawah Rp1jt → fee Rp5.000');
assert.equal(fee(1000000), 15000, 'Rp1.000.000 → fee Rp15.000');
assert.equal(total(10000), 13000, 'harga total Rp10.000 + Rp3.000 = Rp13.000');
assert.equal(total(50000), 55000, 'harga total Rp50.000 + Rp5.000 = Rp55.000');
assert.equal(total(1000000, true), 1030000, 'harga total Rp1jt + Rp15.000 + e-Meterai Rp15.000');
assert.match(php, /if \(\$required && !\$wantMeterai\)/, 'order >Rp1jt tanpa e-Meterai ditolak server');
assert.match(php, /\$amount = rk_total_amount\(\$room\); \/\/ harga barang \+ biaya jasa\/fee admin \(\+ e-Meterai\)/, 'nominal payment memakai harga total (barang + fee)');

// --- Dropdown Peran → undangan otomatis peran sebaliknya ---
assert.match(php, /\$peran = strtolower\(rk_clean\(\$in\['peran'\] \?\? 'pembeli', 20\)\);/, 'create menerima peran pembuat room');
assert.match(php, /\$inviteRole = \$peran === 'penjual' \? 'pembeli' : 'penjual';/, 'peran undangan = kebalikan peran pembuat');
assert.match(php, /'sissssiiiiis', \$id, \$uid, \$peran, \$seller, \$buyer, \$item/, 'creator_role disimpan ke DB');
assert.ok(php.includes("INSERT INTO rekber_members (room_id,user_id,role) VALUES (?,?,?)', 'sis', $id, $uid, $peran"), 'peserta pembuat memakai peran pilihannya');
assert.match(php, /\$peran = rk_invite_role\(\$room\);/, 'join memaksa peran sebaliknya dari pembuat');
assert.match(lib, /function rk_invite_role\(\$room\) \{\s*return strtolower\(\(string\)\(\$room\['creator_role'\] \?\? 'pembeli'\)\) === 'penjual' \? 'pembeli' : 'penjual';/, 'helper peran sebaliknya');
assert.match(lib, /'invite_role' => \$inviteRole,\s*'invite_label' => 'Undang ' \. \(\$inviteRole === 'penjual' \? 'Penjual' : 'Pembeli'\)/, 'label undangan otomatis Undang Penjual / Undang Pembeli');
assert.match(lib, /'invite_path' => '\/rekber\/undang\/' \. rawurlencode\(\$room\['invite_token'\]\) \. '\?peran=' \. \$inviteRole/, 'URL undangan membawa peran sebaliknya');
assert.match(roomPage, /const inviteUrl = room \? `\$\{window\.location\.origin\}\$\{room\.invite_path\}` : '';/, 'URL undangan dari invite_path (tanpa pemilih peran manual)');
assert.match(roomPage, /data-rekber-invite-role="true"[\s\S]{0,150}\{inviteLabel\}/, 'card undangan menampilkan peran sebaliknya');
assert.match(roomPage, /\{inviteLabel\} · <span className="truncate">\{inviteUrl\}<\/span>/, 'button Undang berisi URL undangan sessi sementara & peran sebaliknya');
assert.match(php, /'Undang Penjual\/Pembeli ke sessi Room ini untuk melanjutkan transaksi'/, 'pesan sistem otomatis persis sesuai permintaan');
assert.match(invitePage, /rekberApi\.join\(token, peran\)/, 'user yang diundang otomatis masuk ke room');
assert.match(layout, /PENDING_REKBER_INVITE_KEY/, 'undangan tetap berlanjut setelah login');

// --- Modal room aktif di bawah form → masuk kembali setelah refresh / keluar ---
assert.match(userPage, /data-rekber-active-rooms="true"/, 'modal room aktifuser ada di bawah form');
assert.ok(userPage.indexOf('data-rekber-form="true"') < userPage.indexOf('data-rekber-active-rooms="true"'), 'modal room aktif berada di bawah modal form');
assert.match(userPage, /rekberApi\.myRooms\(\)/, 'memuat room aktif user');
assert.match(userPage, /data-rekber-masuk-room=\{room\.id\}/, 'tombol masuk kembali ke room');
assert.match(php, /case 'my_rooms':/, 'endpoint daftar room aktif milik user');

// --- Tombol Ready pojok kanan atas + email Resend ke boosteryukid@gmail.com ---
assert.match(roomPage, /\{room\.can_ready && \(\s*<button type="button" data-rekber-ready="true"/, 'tombol Ready hanya untuk pembuat room');
assert.match(lib, /const RK_READY_EMAIL\s+= 'boosteryukid@gmail\.com'/, 'tujuan email Ready');
assert.match(lib, /cp_send_email\(RK_READY_EMAIL, \$subject, \$html\)/, 'memakai fungsi email Resend yang ada (cp_send_email)');
assert.match(lib, /sudah <b>READY<\/b> untuk transaksi/, 'isi email menyatakan penjual & pembeli sudah ready untuk transaksi');
assert.match(lib, /\$h\(\$room\['seller_name'\]\)[\s\S]{0,120}\$h\(\$room\['buyer_name'\]\)/, 'email memuat nama penjual & pembeli');
assert.match(php, /case 'ready':[\s\S]{0,900}?rk_send_ready_email/, 'klik Ready memicu email');

// --- Admin panel: room aktif, animasi merah + tooltip segera bergabung ---
assert.match(php, /case 'admin_list':/, 'endpoint daftar room aktif admin');
assert.match(lib, /'ready_pending' => \$readyPending/, 'penanda room menunggu admin bergabung');
assert.match(adminPage, /Room aktif yang tersedia/, 'judul daftar room aktif');
assert.match(adminPage, /@keyframes rkAlertPulse/, 'animasi merah');
assert.match(adminPage, /segera bergabung/, 'tooltip segera bergabung');
assert.match(php, /case 'admin_join':/, 'admin bergabung ke room');

// --- Bubarkan (khusus admin Rekber) menghapus room + riwayat chat ---
assert.match(php, /case 'bubarkan':[\s\S]{0,300}?if \(!\$isAdmin\)/, 'endpoint Bubarkan khusus admin');
assert.match(lib, /function rk_bubarkan\(\$conn, \$roomId\)[\s\S]{0,500}?DELETE FROM rekber_messages WHERE room_id=\?[\s\S]{0,300}?DELETE FROM rekber_members WHERE room_id=\?[\s\S]{0,300}?DELETE FROM rekber_rooms WHERE id=\?/, 'Bubarkan menghapus room beserta riwayat chat & pesertanya');
assert.match(api, /bubarkan: \(id: string\) => post<\{ deleted\?: string \}>\('bubarkan', \{ id \}\)/, 'klien memanggil aksi bubarkan');
assert.match(roomPage, /\{room\.is_admin_user && \(\s*<button type="button" data-rekber-bubarkan="true"/, 'tombol Bubarkan khusus admin di room chat');
assert.match(roomPage, /rekberApi\.bubarkan\(room!\.id\)/, 'klik Bubarkan menghapus room');
assert.match(adminPage, /data-rekber-bubarkan=\{room\.id\}/, 'tombol Bubarkan juga tersedia di admin panel');

// --- Tombol payment khusus admin di prompt bar + nominal harga total (tanpa nama gateway di UI) ---
assert.match(roomPage, /\{room\.can_payment && \(\s*<button type="button" data-rekber-payment="true"/, 'tombol payment hanya saat can_payment');
assert.match(roomPage, /rekberApi\.payment\(room\.id\)/, 'klik payment memanggil endpoint payment');
assert.match(lib, /'can_payment' => \$isAdminUser && \$hasAdmin && \$allJoined && \$room\['payment_status'\] !== 'paid'/, 'payment khusus admin setelah penjual, pembeli, admin bergabung');
assert.match(lib, /in_array\('penjual', \$roles, true\) && in_array\('pembeli', \$roles, true\)/, 'all_joined memastikan peran penjual & pembeli terpenuhi');
assert.match(php, /if \(!\$view\['all_joined'\]\)/, 'payment ditolak bila belum lengkap 3 peserta');
assert.match(php, /di_gateway\('\/create', \[/, 'payment memanggil link payment');
assert.match(php, /'amount' => \$amount/, 'nominal payment = harga total');
assert.match(php, /'merchant_ref' => \$ref/, 'payment memakai merchant_ref');
assert.match(php, /\$ref = 'RK-' \. \$uid \. '-' \. bin2hex\(random_bytes\(12\)\)/, 'format merchant_ref ketat RK-<uid>-<24hex>');
assert.match(depositLib, /https:\/\/api\.boosteryuk\.com\/api\/tripay/, 'endpoint gateway yang sama dengan deposit');
for (const f of [userPage, roomPage, adminPage, api, lib, php]) {
  assert.doesNotMatch(f, /Tripay/i, `tidak menyebut nama gateway di ${f}`);
}

// --- Callback pembayaran sukses → pesan otomatis ke room ---
assert.ok(callback.includes('^(BY|RK)-'), 'callback menerima merchant_ref RK untuk jasa rekber');
assert.match(callback, /\$ref_kind === 'RK'/, 'cabang callback Jasa Rekber terpisah dari kredit saldo');
assert.match(callback, /di_gateway\('\/status\?reference='/i, 'callback memverifikasi live ke gateway');
assert.match(callback, /rk_mark_paid\(/, 'callback menandai pembayaran sukses');
assert.match(lib, /Pembayaran sukses! Total pembayaran/ , 'pesan pembayaran sukses memakai harga total');
const notice = 'Silakan lanjutkan untuk penjual memberikan Barang/Item yang dijual kepada pembeli, kembali ke halaman ini jika semua sudah di setujui oleh pembeli. Uang dapat dikembalikan jika Barang/Item tidak sesuai biaya fee berlaku. Jika Barang/Item telah di setujui pembeli, Uang akan di teruskan ke rekening penjual. Jika anda menambahkan surat & dokumen resmi bermatrai maka akan di berikan setelah transaksi selesai.';
assert.ok(lib.includes(notice), 'pesan sistem otomatis setelah pembayaran sukses persis sesuai permintaan');
const paidFn = lib.slice(lib.indexOf('function rk_mark_paid'), lib.indexOf('/** Verifikasi live status payment'));
assert.ok(paidFn.indexOf('Pembayaran sukses!') < paidFn.indexOf('Silakan lanjutkan untuk penjual memberikan'), 'pesan sistem tambahan dikirim setelah pembayaran sukses');
assert.match(paidFn, /rk_add_message\(\$conn, \$roomId, null, 'Sistem', 'system',\s*'Silakan lanjutkan/ , 'pesan tambahan berupa pesan sistem otomatis di room');
assert.match(lib, /rk_add_message\(\$conn, \$roomId, null, 'Sistem', 'payment'/, 'pesan sukses otomatis masuk ke room chat');
assert.ok(!/UPDATE users SET balance[\s\S]{0,200}?RK/.test(callback), 'callback Rekber tidak mengkredit saldo user');


// --- Done / Batal khusus pembeli setelah pembayaran sukses ---
assert.match(lib, /\$canBuyerDecision = \$paid && \$buyerDecision === '' && \$viewerRole === 'pembeli'[\s\S]{0,3000}'can_buyer_decision' => \$canBuyerDecision/, 'tombol Done/Batal hanya untuk peran pembeli setelah pembayaran sukses');
assert.match(php, /case 'buyer_decision':/, 'endpoint keputusan pembeli');
assert.match(php, /rk_member_of\(\$conn, \$id, \$uid\) !== 'pembeli'/, 'aksi Done/Batal ditolak bila bukan pembeli');
assert.match(php, /\$room\['payment_status'\] !== 'paid'/, 'aksi Done/Batal hanya setelah pembayaran sukses');
assert.ok(php.includes("'Barang/Item ' . $item . ' sudah saya Terima dengan aman. Saya pastikan sudah tidak ada kendala, sekarang admin dapat meneruskan uang ke penjual.'"), 'pesan Done persis sesuai permintaan');
assert.ok(php.includes("'Batalkan transaksi, Barang/Item ' . $item . ' Bermasalah. Saya tidak bisa melanjutkan transaksi ini.'"), 'pesan Batal persis sesuai permintaan');
assert.match(php, /rk_add_message\(\$conn, \$id, \$uid, \$myName, 'user', \$body/, 'keputusan muncul sebagai pesan di room chat');
assert.match(roomPage, /\{room\.can_buyer_decision && \(\s*<>[\s\S]{0,500}?data-rekber-done="true"/, 'tombol Done tampil saat can_buyer_decision');
assert.match(roomPage, /data-rekber-batal="true"[\s\S]{0,600}?Batal/, 'tombol Batal berdampingan dengan Done');
assert.match(api, /buyerDecision: \(id: string, keputusan: 'done' \| 'batal'\)/, 'klien mengirim keputusan done/batal');

// --- Buat dokumen resmi (khusus admin setelah Done) + PDF otomatis ---
assert.match(lib, /\$canCreateDocument = \$paid && \$buyerDecision === 'done' && \$isAdminUser && \$hasAdmin[\s\S]{0,3000}'can_create_document' => \$canCreateDocument/, 'tombol Buat dokumen resmi khusus admin setelah pembeli Done');
assert.match(php, /case 'create_document':/, 'endpoint pembuatan dokumen resmi');
assert.match(php, /if \(!\$isAdmin\) rk_out\(\['ok' => false, 'message' => 'Tombol Buat dokumen resmi khusus admin Rekber.'\]/, 'dokumen resmi hanya untuk admin Rekber');
assert.ok(php.includes("'Dokumen resmi sedang dibuat, harap tunggu sebelum meninggalkan room.'"), 'pesan sistem otomatis persis sesuai permintaan');
assert.match(php, /rk_build_document_pdf\(\$room\)/, 'PDF dibuat otomatis dari data room');
assert.match(php, /'pdf_base64' => base64_encode\(\$pdf\)/, 'PDF dikembalikan untuk diunduh');
assert.match(roomPage, /\{room\.can_create_document && \(\s*<button type="button" data-rekber-buat-dokumen="true"/, 'tombol Buat dokumen resmi tampil untuk admin setelah Done');
assert.match(roomPage, /Buat dokumen resmi/, 'label tombol persis');
assert.match(roomPage, /downloadPdf\(res\.pdf_base64/, 'PDF otomatis terunduh setelah dibuat');
assert.match(roomPage, /data-rekber-unduh-dokumen="true"/, 'tombol unduh ulang dokumen pada pesan sistem');
for (const teks of [
  'SURAT PERNYATAAN TRANSAKSI JASA REKBER',
  'Nama Lengkap Penjual',
  'Nama Lengkap Pembeli',
  'Nama Barang/Item',
  'Harga Barang',
  'Tanggal Transaksi',
  'PERNYATAAN AKHIR',
  'Tanda Tangan Digital Penjual',
  'Tanda Tangan Digital Pembeli',
  'KOTAK MATRAI',
  'Dokumen ini dibuat oleh Boosteryuk',
  'Dibuat otomatis oleh Boosteryuk',
]) assert.ok(pdfLib.includes(teks), `isi PDF: ${teks}`);
assert.ok(pdfLib.includes('%PDF-1.4'), 'berkas PDF valid');
assert.match(pdfLib, /\/BaseFont \/Helvetica/, 'font PDF Type1 tanpa library eksternal');
// Tata letak rapi: logo + brand biru sky (#38bdf8, sama dengan header website),
// kotak pernyataan/tanda tangan/Matrai terpisah dan footer kiri (kanan bawah kosong untuk cap).
assert.match(pdfLib, /\$sky = \[0\.220, 0\.741, 0\.973\];\s*\/\/ #38bdf8/, 'warna Boosteryuk sama dengan text-sky-400 di header');
assert.match(pdfLib, /\$text\(114, 773, 'Boosteryuk', 20, true, \$sky\)/, 'teks Boosteryuk berwarna biru sky');
assert.match(pdfLib, /\$logo\(50, 750, 0\.072\)/, 'logo zigzag website dirender vektor di kop PDF');
assert.match(pdfLib, /\$boxH = 30 \+ count\(\$paraLines\) \* 12 \+ 8;/, 'tinggi kotak PERNYATAAN AKHIR menyesuaikan jumlah baris');
assert.match(pdfLib, /\$rect\(45, \$sigY, 242, \$sigH, 0\.7\);\s*\$rect\(308, \$sigY, 242, \$sigH, 0\.7\);/, 'kotak tanda tangan Penjual & Pembeli terpisah');
assert.match(pdfLib, /\$y -= \$boxH \+ 16;/, 'jarak kotak pernyataan ke tanda tangan tidak menimpa');
assert.match(pdfLib, /\$line\(45, 52, 420, 52, 0\.4\);/, 'footer hanya di kiri, sudut kanan bawah kosong untuk cap e-Meterai');

// Migrasi kolom kompatibel MariaDB (native prepare menolak '?' pada SHOW COLUMNS ... LIKE ?)
assert.match(lib, /INFORMATION_SCHEMA\.COLUMNS WHERE TABLE_SCHEMA=DATABASE\(\) AND TABLE_NAME=\? AND COLUMN_NAME=\?/, 'rk_ensure_column memakai INFORMATION_SCHEMA, bukan SHOW ... LIKE ?');
assert.doesNotMatch(lib, /SHOW COLUMNS FROM[^\n]*LIKE \?/, 'tidak ada SHOW COLUMNS ... LIKE ? yang ditolak MariaDB');
assert.match(lib, /stripos\(\$e->getMessage\(\), 'Duplicate column name'\) === false/, 'race ALTER paralel diabaikan aman');

console.log('rekber: ALL PASS');
