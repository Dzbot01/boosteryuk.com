// Pastikan GIF panduan tetap utuh, memutar semua frame, dan berulang tanpa batas.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const gif = readFileSync('public/guides/ayo-membaca-loop.gif');
assert.equal(gif.subarray(0, 6).toString('ascii'), 'GIF89a');
assert.equal(createHash('sha256').update(gif).digest('hex'), 'dfed2a877cf58e058810a87011c577ece7b739ac8027765547a772d6af8e5ace', 'GIF sama persis dengan file yang dikirim');
assert.equal(gif.readUInt16LE(6), 663);
assert.equal(gif.readUInt16LE(8), 804);

let pos = 13;
if (gif[10] & 0x80) pos += 3 * (1 << ((gif[10] & 7) + 1));
let frameCount = 0;
let delay = 0;
let totalDelay = 0;
let loopCount;
let trailer = false;
function blocks() {
  const parts = [];
  while (true) {
    assert.ok(pos < gif.length, 'blok GIF tidak terpotong');
    const size = gif[pos++];
    if (!size) return parts;
    assert.ok(pos + size <= gif.length, 'data GIF tidak terpotong');
    parts.push(gif.subarray(pos, pos + size));
    pos += size;
  }
}
while (pos < gif.length) {
  const marker = gif[pos++];
  if (marker === 0x3b) { trailer = true; break; }
  if (marker === 0x21) {
    const label = gif[pos++];
    const parts = blocks();
    if (label === 0xf9) {
      assert.equal(parts[0]?.length, 4, 'kontrol waktu frame valid');
      delay = parts[0].readUInt16LE(1);
    }
    if (label === 0xff && parts[0]?.toString('ascii') === 'NETSCAPE2.0') {
      assert.equal(parts[1]?.[0], 1);
      loopCount = parts[1].readUInt16LE(1);
    }
  } else if (marker === 0x2c) {
    assert.ok(pos + 9 <= gif.length, 'descriptor frame utuh');
    const packed = gif[pos + 8];
    pos += 9;
    if (packed & 0x80) pos += 3 * (1 << ((packed & 7) + 1));
    assert.ok(pos < gif.length, 'data frame tersedia');
    pos++; // ukuran kode LZW
    assert.ok(blocks().length > 0, 'frame berisi gambar');
    frameCount++;
    totalDelay += delay;
    delay = 0;
  } else {
    assert.fail(`Penanda GIF tidak dikenal: ${marker.toString(16)}`);
  }
}
assert.ok(trailer, 'GIF mencapai akhir file');
assert.equal(pos, gif.length, 'tidak ada data yang terpotong atau tertinggal');
assert.equal(frameCount, 240, 'semua frame animasi ada');
assert.equal(totalDelay, 800, 'durasi satu putaran delapan detik');
assert.equal(loopCount, 0, 'animasi diulang tanpa batas');
console.log('PASS GIF panduan asli: 240 frame, durasi 8 detik, looping tanpa batas.');
