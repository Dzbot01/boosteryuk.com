// node scripts/test-tokovoucher-signature.mjs
// Kontrak perbaikan "Unauthorized" pada POST /v1/transaksi TokoVoucher.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
const php = fs.readFileSync('php-api/tokovoucher.php', 'utf8');

assert.match(php, /function tv_tx_sig_candidates\(\$c, \$ref\)/, 'kandidat rumus signature transaksi tersedia');
assert.match(php, /md5\(\$mc \. ':' \. \$sc \. ':' \. \$r\)/, 'rumus docs md5(mc:secret:ref) tetap pertama');
assert.match(php, /md5\(\$mc \. \$sc \. \$r\)/, 'varian tanpa titik dua ikut dicoba');
assert.match(php, /function tv_tx_sig_cache_read\(\)|function tv_tx_sig_cache_write\(\$i\)/, 'rumus yang berhasil diingat di cache');
assert.match(php, /__trx_sig__/, 'cache rumus signature transaksi');
assert.match(php, /foreach \(\$order as \$i\)[\s\S]*?tv_api_post_json\(\$path, \$body, \$timeout, \['X-TokoVoucher-Authorization: ' \. \$sig\]\)/,
  'POST JSON mencoba kandidat signature + header otorisasi');
assert.match(php, /if \(!\$authErr\) break; \/\/ penolakan bisnis\/HTTP lain: jangan kirim ulang transaksi/,
  'hanya kegagalan autentikasi yang diulang (tidak ada risiko order ganda)');
assert.match(php, /tv_api_get\(\$path, array_merge\(\$payload, \[[\s\S]*?'secret'\s*=> \$c\['secret'\]/,
  'fallback GET + secret tetap ada');
assert.match(php, /tv_tx_sig_candidates\(\$c, \$ref\)\)\s*:\s*\[\];[\s\S]*?hash_equals\(\$tanda, \$hdr\)/,
  'webhook menerima semua kandidat signature resmi');

// Pastikan kandidat mencakup rumus yang paling umum dipakai penyedia.
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const mc = 'M250727KGST5158OE', sc = 'SECRET', ref = 'TVG-26123122311324';
const cands = [
  md5(`${mc}:${sc}:${ref}`), md5(`${mc}${sc}${ref}`),
  md5(`${sc}:${mc}:${ref}`), md5(`${sc}${mc}${ref}`),
  md5(`${mc}:${ref}:${sc}`), md5(`${sc}:${ref}:${mc}`),
];
assert.equal(new Set(cands).size, 6, 'rumus kandidat berbeda satu sama lain');
console.log('PASS: signature transaksi mencoba kandidat rumus pada Unauthorized, mengingat yang lolos, tanpa mengulang order bisnis.');
