// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-layanan-desktop.mjs
// Halaman Buat Pesanan (/layanan) khusus DESKTOP:
//  • semua modal/card rata KIRI (tidak di tengah layar),
//  • card VERTIKAL di sisi kanan layar berisi teks panduan pemesanan yang
//    DIPINDAH dari card horizontal di atas form (bukan diduplikasi),
//  • mobile/tablet tetap seperti semula (panduan collapsible di atas form).
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(f, 'utf8');
const page = read('src/pages/LayananPage.tsx');
const card = read('src/components/BuatPesananCard.tsx');

/* ---------- 1. Kontainer halaman rata kiri di desktop ---------- */
assert.match(page, /data-halaman-buat-pesanan="rata-kiri"/, 'penanda halaman buat pesanan');
assert.match(page, /lg:mx-0 lg:max-w-\[1680px\]/, 'desktop: kontainer menempel kiri (bukan mx-auto di tengah layar)');
assert.match(page, /className="mx-auto max-w-6xl px-4 pb-32 pt-8 sm:px-6 lg:mx-0/, 'mobile tetap seperti semula, desktop rata kiri');
assert.match(page, /<header className="mx-auto mb-6 max-w-2xl text-center lg:mx-0 lg:max-w-3xl lg:text-left">/, 'judul halaman ikut rata kiri di desktop');

/* ---------- 2. Layout dua kolom: modal kiri + panel panduan kanan ---------- */
assert.match(card, /data-buat-pesanan-layout="kiri-kanan"/, 'penanda layout dua kolom');
assert.match(card, /xl:grid xl:grid-cols-\[minmax\(0,1fr\)_336px\] xl:items-start xl:gap-5/, 'kolom kanan 336px untuk card vertikal panduan');
assert.match(card, /className="min-w-0 xl:col-start-1 xl:row-start-1"/, 'semua modal pesanan di kolom kiri');
assert.match(card, /data-panduan-samping="true"/, 'kolom kanan = panel panduan');
assert.match(card, /xl:col-start-2 xl:row-start-1 xl:sticky xl:top-20/, 'panel panduan menempel (sticky) di sisi kanan saat scroll');

/* ---------- 3. Card vertikal kanan memuat teks panduan (dipindah, bukan duplikat) ---------- */
assert.match(card, /export function OrderGuidePanel\(\) \{/, 'komponen card vertikal panduan ada');
assert.match(card, /data-panduan-vertikal="true"/, 'penanda card vertikal panduan');
assert.match(card, /xl:flex xl:max-h-\[calc\(100vh-7rem\)\] xl:flex-col/, 'card vertikal setinggi layar & isinya bisa digulir');
assert.match(card, /<OrderGuideContent narrow \/>/, 'card vertikal memuat isi panduan yang sama');
assert.match(card, /className="min-h-0 flex-1 overflow-y-auto px-4 py-4"/, 'isi panel dapat digulir sendiri (header tetap terlihat)');

/* Card lama (horizontal, collapsible) hanya untuk mobile/tablet. */
assert.match(card, /data-panduan-mobile="true"/, 'card panduan mobile punya penanda');
assert.match(card, /dark:bg-slate-900 sm:px-5 xl:hidden"/, 'card panduan lama disembunyikan di desktop (teks tidak dobel)');

/* ---------- 4. Teks panduan SATU sumber (dipindah, tidak disalin) ---------- */
assert.match(card, /function OrderGuideContent\(\{ narrow = false \}: \{ narrow\?: boolean \}\) \{/, 'isi panduan diekstrak jadi satu komponen');
const hitung = (teks) => card.split(teks).length - 1;
for (const teks of [
  'Pilih server yang tersedia sesuai kebutuhan anda dengan beragam pilihan layanan dan harga.',
  'Wajib memasukkan target yang benar. Jika target tidak valid',
  'Panduan khusus Followers Instagram',
  'Nonaktifkan opsi Tandai untuk Ditinjau.',
  'kategori spam.',
]) {
  assert.equal(hitung(teks), 1, `teks panduan "${teks.slice(0, 34)}…" hanya ada satu kali (dipindah, bukan diduplikasi)`);
}
/* Catatan wajib jadi 1 kolom di panel sempit, tetap 2 kolom di card mobile. */
assert.match(card, /className=\{narrow \? 'grid gap-2\.5' : 'grid gap-2\.5 sm:grid-cols-2'\}/, 'grid catatan wajib menyesuaikan lebar panel');

/* ---------- 5. Urutan card di kolom kiri tidak berubah ---------- */
const iGuri = card.indexOf('<AiAssistantCard');
const iGuide = card.indexOf('<OrderGuideCard />');
const iForm = card.indexOf('id="buat-pesanan-server"');
const iAside = card.indexOf('data-panduan-samping="true"');
assert.ok(iGuri > -1 && iGuide > iGuri && iForm > iGuide, 'urutan mobile: Guri Booster → Panduan → form');
assert.ok(iAside > iForm, 'panel kanan dirender setelah kolom kiri (desktop)');

console.log('PASS /layanan desktop: konten rata kiri, card vertikal panduan pemesanan sticky di sisi kanan layar (teks dipindah dari card atas form, satu sumber), mobile tidak berubah.');
