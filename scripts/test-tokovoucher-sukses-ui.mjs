// node scripts/test-tokovoucher-sukses-ui.mjs
// Respon sukses ringkas (tanpa log provider / saldo penyedia) + SN Server Name sebelum '/'.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Engine } = require('/tmp/test-deps/node_modules/php-parser');
const read = (p) => fs.readFileSync(p, 'utf8');
new Engine({ parser: { php7: true }, ast: { withPositions: true } }).parseCode(read('php-api/tokovoucher.php'), 'tokovoucher.php');

const php = read('php-api/tokovoucher.php');
const detail = read('src/pages/TopupGameDetailPage.tsx');
const ppob = read('src/pages/PpobLayananOrderPage.tsx');
const riwayat = read('src/pages/RiwayatPage.tsx');

// --- server: SN (Server Name) sebelum '/' ---
assert.match(php, /function tv_sn_server_name\(\$sn\)/, 'helper SN Server Name tersedia');
assert.match(php, /\$pos = strpos\(\$s, '\/'\);[\s\S]{0,120}substr\(\$s, 0, \$pos\)/, 'kode unik setelah garis miring / dibuang');
assert.match(php, /UPDATE riwayat_pesanan SET status='selesai', catatan=\?/, 'SN Server Name ditulis ke catatan riwayat saat selesai');
assert.match(php, /'SN: ' \. \$snName/, 'catatan riwayat berawalan SN:');
assert.match(php, /function tv_sync_pesanan\(\$conn, \$ref, \$status, \$sn = ''\)/, 'sinkronisasi menerima SN');
assert.match(php, /tv_selesaikan_pesanan\(\$conn, \$ref, tv_sn_server_name\(\$sn\)\)/, 'SN dibersihkan sebelum disimpan');
const syncCalls = php.split('\n').filter((l) => l.includes('tv_sync_pesanan($conn, $ref,') && !l.includes('function tv_sync_pesanan'));
assert.equal(syncCalls.length, 5, 'webhook, cek_status, pending_sync, cek status, dan transaksi memanggil sinkronisasi');
assert.ok(syncCalls.every((l) => l.includes("['sn']")), 'semua pemanggil meneruskan SN untuk disimpan di Riwayat Pesanan');

// --- server: pesan sukses & pending tidak membocorkan log/saldo provider ---
assert.match(php, /\$st === 'sukses' \? 'Pesanan berhasil\.'/, 'balasan sukses = Pesanan berhasil.');
assert.match(php, /'message'\s*=> 'Pesanan berstatus PENDING\. Saldo tidak dikembalikan/, 'pesan PENDING ringkas (tanpa log mentah penyedia, alasan ditampilkan sekali di UI)');
assert.match(php, /return 'status menunggu dari penyedia';/, 'alasan pending tidak menempelkan log provider');
assert.match(php, /return 'penyedia belum memastikan transaksi';/, 'alasan gangguan penyedia tidak menempelkan log provider');
assert.match(php, /if \(\$e !== ''\) return 'jaringan penyedia bermasalah';/, 'error jaringan tidak menempelkan detail curl');

// --- frontend: kartu sukses ringkas di top up game ---
assert.match(detail, /const snServerName = \(sn\?: string\) =>/, 'UI punya helper SN Server Name');
assert.match(detail, /const sukses = !!result\.ok && !pending;/, 'status sukses langsung menjadi kartu sukses (bukan detail pending)');
assert.match(detail, /data-sukses-card/, 'kartu sukses dipisah dari kartu pending');
assert.match(detail, /Pesanan berhasil/, 'kartu sukses menampilkan konfirmasi singkat');
assert.match(detail, /SN \(Server Name\):/, 'SN Server Name tampil di kartu sukses');
assert.ok(!/data-sukses-card[\s\S]{0,900}?Respons asli penyedia/.test(detail), 'kartu sukses tidak menampilkan respons asli provider');
assert.ok(!/data-sukses-card[\s\S]{0,900}?Sisa saldo/.test(detail), 'kartu sukses tidak menampilkan saldo provider');
assert.ok(!/data-sukses-card[\s\S]{0,900}?result\.metode/.test(detail), 'kartu sukses tidak menampilkan log metode');
assert.ok(!/data-sukses-card[\s\S]{0,900}?result\.trxId/.test(detail), 'kartu sukses tidak menampilkan TRXID');
assert.match(detail, /\{pending && result\.refId \? \(/, 'tombol Cek status hanya untuk PENDING');
assert.match(detail, /sn: r\.sn \? snServerName\(r\.sn\) : undefined/, 'SN dari transaksi langsung dipotong sebelum /');

// --- frontend: PPOB & Riwayat Pesanan ---
assert.match(ppob, /hasil\.nada !== 'sukses' && hasil\.trx/, 'ID transaksi disembunyikan pada sukses PPOB');
assert.match(ppob, /hasil\.nada !== 'sukses' && typeof hasil\.saldo === 'number'/, 'Sisa saldo disembunyikan pada sukses PPOB');
assert.match(ppob, /\{hasil\.nada !== 'sukses' && \(/, 'Cek status disembunyikan pada sukses PPOB');
assert.match(ppob, /SN \(Server Name\)/, 'label SN (Server Name) di PPOB');
assert.match(riwayat, /data-sn-riwayat/, 'SN ditampilkan di Riwayat Pesanan');
assert.match(riwayat, /o\.status === 'selesai' && \(o\.type === 'topup' \|\| o\.type === 'ppob'\) && \/\^SN:\/i\.test\(o\.catatan \|\| ''\)/,
  'SN khusus pesanan sukses topup/PPOB di Riwayat Pesanan');

// Uji perilaku pemotongan SN pada kedua helper JS.
const fnSrc = detail.match(/const snServerName = \(sn\?: string\) => \{[\s\S]*?\n\};/)[0].replace('const snServerName = (sn?: string)', 'const snServerName = (sn)');
const snServerName = new Function(`${fnSrc}\nreturn snServerName;`)();
assert.equal(snServerName('MLBB5/8A29F1C3'), 'MLBB5');
assert.equal(snServerName('Server Name / 12345'), 'Server Name');
assert.equal(snServerName('SN: MLBB5/XYZ'), 'MLBB5');
assert.equal(snServerName('MLBB5'), 'MLBB5');
assert.equal(snServerName(''), '');

console.log('PASS: kartu sukses ringkas tanpa log/saldo provider + SN Server Name (sebelum /) tampil di order dan Riwayat Pesanan.');
