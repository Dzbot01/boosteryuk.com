// node scripts/test-ppob-product-lookup.mjs
// Kontrak perbaikan "Kode produk tidak ditemukan di katalog penyedia" pada order PPOB.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(f, 'utf8');

const php = read('php-api/tokovoucher.php');
assert.match(php, /function tv_kode_key\(\$kode\)/, 'normalisasi kode produk (huruf besar, tanpa spasi/tanda)');
assert.match(php, /function tv_invalidate_catalog_cache\(\)/, 'pembersihan cache katalog 6 jam');
assert.match(php, /unset\(\$j\['__full_v2__'\], \$j\['__all_v4__'\], \$j\['__layanan_v2__'\]\)/, 'hapus ketiga potongan cache saat refresh');
assert.match(php, /function tv_cari_produk_katalog\(\$k\)/, 'pencarian katalog terpisah');
assert.equal((php.match(/tv_kode_key\(/g) || []).length, 5, 'definisi + semua jalur pencarian memakai normalisasi kode');
assert.match(php, /function tv_find_produk\(\$kode\)[\s\S]*?static \$sudahRefresh = false;[\s\S]*?tv_invalidate_catalog_cache\(\);[\s\S]*?tv_cari_produk_katalog\(\$k\)/,
  'order yang tidak ketemu memaksa SATU refresh katalog penyedia sebelum menolak');
assert.match(php, /\$produk = trim\(preg_replace\('\/\[\\x00-\\x1F\\x7F\]\/', '', \(string\)\(\$in\['kode_produk'\] \?\? ''\)\)\);/,
  'kode produk asli tidak dipotong karakter spasi/tanda baca');
assert.match(php, /'produk'    => \(string\)\$itemProduk\['kode'\],/, 'kode persis dari katalog yang dikirim ke penyedia');
assert.match(php, /if \(\$items\) \{\s*\$cache\['__layanan_v2__'\]/, 'katalog layanan kosong tidak di-cache 6 jam');
assert.match(php, /file_put_contents\(\$cacheFile, json_encode\(\$cache, JSON_UNESCAPED_UNICODE\), LOCK_EX\)/, 'tulis cache terkunci (anti race)');
assert.match(php, /'Kode produk tidak ditemukan di katalog penyedia\. Muat ulang halaman lalu pilih ulang produknya\.'/);

const ui = read('src/pages/PpobLayananOrderPage.tsx');
assert.match(ui, /tvTransaksi\(\{ player_id: tujuan\.trim\(\), kode_produk: terpilih\.kode \}\)/, 'UI mengirim kode asli dari katalog');
assert.match(ui, /hasil\.nada === 'gagal' \? 'Nominal \(tidak dibayar\)' : 'Dibayar'/, 'pesanan gagal tidak bertuliskan "Dibayar"');

console.log('PASS: lookup kode produk PPOB normalisasi + auto-refresh cache 6 jam + kode asli ke penyedia.');
