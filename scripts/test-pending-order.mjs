// node scripts/test-pending-order.mjs
// Fungsi BARU status pesanan slug PENDING (proses / batal + refund nominal harga order).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(f, 'utf8');
const lib = read('php-api/pending_order_lib.php');
const ep = read('php-api/pending_order.php');
const admin = read('php-api/admin_data.php');
const api = read('src/services/adminDataApi.ts');
const ui = read('src/pages/admin/AdminOrdersPage.tsx');

// Endpoint & library terpisah: TIDAK mengubah action order_status lama.
assert.match(ep, /pending_order_lib\.php/);
assert.match(ep, /cp_require_admin\(/);
assert.match(ep, /pm_order_action\(/);
assert.match(admin, /saldo user tidak berubah/, 'action order_status lama tetap tidak mengubah saldo');
assert.doesNotMatch(admin, /pending_order_lib|pm_order_action/, 'admin_data.php tidak disentuh');

// Hanya pesanan berslug PENDING & hanya target proses/batal.
assert.match(lib, /function pm_is_pending_slug/);
assert.match(lib, /stripos\(\(string\)\$id, 'PENDING-'\)/);
assert.match(lib, /function pm_normalize_status/);
assert.match(lib, /'batal', 'cenceled', 'cancelled', 'canceled', 'cancel', 'refund'/);
assert.match(lib, /Fungsi ini hanya untuk pesanan dengan ID slug PENDING/);

// Transaksi, kunci baris, idempoten refund tepat sebesar price.
assert.match(lib, /begin_transaction\(\)/);
assert.match(lib, /FROM riwayat_pesanan WHERE id = \? FOR UPDATE/);
assert.match(lib, /CREATE TABLE IF NOT EXISTS `pending_order_refunds`/);
assert.match(lib, /UNIQUE KEY `uniq_pending_refund_row`/);
assert.match(lib, /INSERT IGNORE INTO pending_order_refunds/);
assert.match(lib, /\$amount = round\(\(float\)\$row\['price'\], 2\)/, 'refund = nominal harga saat memesan');
assert.match(lib, /UPDATE users SET balance = balance \+ \? WHERE id = \?/);
assert.match(lib, /UPDATE riwayat_pesanan SET status = \? WHERE id = \?/);
assert.match(lib, /rollback\(\)/);

// Frontend: tombol khusus PENDING, modal pilihan, endpoint baru, aksi lama tetap ada.
assert.match(api, /PENDING_API = `\$\{MAIN_API\}\/pending_order\.php`/);
assert.match(api, /pendingOrderStatus: \(id: number, status: 'proses' \| 'batal'\)/);
assert.match(ui, /const pendingSlug = \(o: AdminOrder\) => o\.order_id\.includes\('PENDING-'\)/);
assert.match(ui, /adminDataApi\.pendingOrderStatus\(o\.id, s\)/);
assert.match(ui, /Batalkan &amp; Refund/);
assert.match(ui, /Tandai Diproses/);
assert.match(ui, /adminDataApi\.setOrderStatus\(o\.id, s\)/, 'aksi status lama tetap utuh');

console.log('PASS: fungsi baru status PENDING (proses / batal + refund nominal) tanpa mengubah fungsi lama.');
