// NODE_PATH=/tmp/server3-tests/node_modules node scripts/test-layanan-desktop.mjs
// Halaman Buat Pesanan (/layanan) khusus DESKTOP:
//  • semua modal/card rata KIRI (tidak di tengah layar),
//  • card VERTIKAL di sisi kanan layar berisi teks panduan pemesanan yang
//    DIPINDAH dari card horizontal di atas form (bukan diduplikasi), kini LEBAR
//    (kolom 460px) dan MERENTANG baris 1-2 (sejajar card AI sampai dasar form),
//  • lebar card form Buat Pesanan otomatis berkurang karena kolom kanan melebar,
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

/* ---------- 2. Layout dua kolom: form kiri (menyempit) + card panduan kanan LEBAR ---------- */
assert.match(card, /data-buat-pesanan-layout="kiri-kanan"/, 'penanda layout dua kolom');
assert.match(card, /xl:grid xl:grid-cols-\[minmax\(0,1fr\)_460px\] xl:gap-5/, 'kolom kanan DILEBARKAN jadi 460px untuk card panduan');
assert.ok(!/xl:grid-cols-\[minmax\(0,1fr\)_336px\]/.test(card), 'lebar kolom kanan lama (336px) tidak dipakai lagi');
assert.ok(!/xl:items-start/.test(card), 'grid memakai align default (stretch) supaya tinggi kedua card sama');
assert.match(card, /className="min-w-0 xl:col-start-1 xl:row-start-1"/, 'asisten AI + panduan mobile di baris 1 kolom kiri');
assert.match(card, /data-kartu-form="buat-pesanan"/, 'penanda card form Buat Pesanan');
assert.match(card, /className="w-full min-w-0 rounded-\[18px\] px-4 py-5 sm:px-6 lg:px-7 xl:col-start-1 xl:row-start-2"/, 'card form di baris 2 kolom kiri');
assert.match(card, /data-panduan-samping="true"/, 'kolom kanan = panel panduan');
assert.match(card, /className="min-w-0 xl:relative xl:col-start-2 xl:row-start-1 xl:row-span-2"/, 'panel panduan MERENTANG baris 1-2 kolom kanan (sejajar card AI sampai dasar form)');
assert.ok(!/xl:sticky xl:top-20/.test(card), 'panel tidak lagi sticky/dibatasi viewport: tingginya mengikuti card form');

/* ---------- 3. Card vertikal kanan memuat teks panduan (dipindah, bukan duplikat) ---------- */
assert.match(card, /export function OrderGuidePanel\(\) \{/, 'komponen card vertikal panduan ada');
assert.match(card, /data-panduan-vertikal="true"/, 'penanda card vertikal panduan');
assert.match(card, /xl:absolute xl:inset-0 xl:flex xl:flex-col/, 'card vertikal mengisi penuh aside sehingga tingginya = baris AI + baris form (kolom kanan penuh)');
assert.ok(!/xl:max-h-\[calc\(100vh-7rem\)\]/.test(card), 'batas tinggi viewport dihapus (sumber ukuran "lebih kecil" dari card form)');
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

/* ---------- 5. Urutan card tidak berubah (mobile maupun desktop) ---------- */
const iGuri = card.indexOf('<AiAssistantCard');
const iGuide = card.indexOf('<OrderGuideCard />');
const iForm = card.indexOf('id="buat-pesanan-server"');
const iAside = card.indexOf('data-panduan-samping="true"');
assert.ok(iGuri > -1 && iGuide > iGuri && iForm > iGuide, 'urutan mobile: Guri Booster → Panduan → form');
assert.ok(iAside > iForm, 'panel kanan dirender setelah card form (desktop)');
/* Wrapper baris 1 harus ditutup SEBELUM card form agar keduanya jadi item grid terpisah. */
assert.ok(card.indexOf('</div>', iGuide) < card.indexOf('data-kartu-form="buat-pesanan"'), 'card form bukan lagi anak wrapper asisten AI');

/* ---------- 6. Karakter 3D gabut di sebelah slider (desktop saja, tanpa card) ---------- */
const stage = read('src/components/GabutModelStage.tsx');
const panggung = read('src/components/EmptyStateModel.tsx');
assert.match(stage, /export const GABUT_MODEL_URL = '\/models\/gabut\.glb';/, 'model 3D lokal /models/gabut.glb');
assert.match(stage, /data-model-gabut="desktop"/, 'penanda slot karakter 3D');
assert.match(stage, /className="hidden w-\[240px\] shrink-0 self-center lg:block xl:w-\[300px\]"/, 'slot 3D hanya tampil di lg+ (mobile tidak mengunduh model)');
assert.ok(!/border|rounded|bg-/.test(stage.match(/className="hidden[^"]*"/)[0]), 'tanpa card pembungkus: panggung transparan menyatu dengan latar');
assert.match(stage, /window\.matchMedia\('\(min-width: 1024px\)'\)/, 'panggung 3D hanya dimount saat viewport desktop');
assert.match(stage, /\{desktop \? \(/, 'GLB tidak diunduh sama sekali di bawah 1024px');
assert.match(stage, /fitBy="height"/, 'ukuran karakter disesuaikan tinggi panggung (sejajar slider)');
assert.match(stage, /dense/, 'padding bawaan panggung dilepas supaya pas di slot sempit');
assert.match(page, /import GabutModelStage from '..\/components\/GabutModelStage';/, 'halaman layanan memakai panggung karakter 3D');
assert.match(page, /data-baris-slider-gabut="true"/, 'baris flex slider + karakter 3D punya penanda');
assert.match(page, /lg:flex lg:items-center lg:gap-7/, 'desktop: slider dan karakter 3D berdampingan');
assert.match(page, /className="relative mx-auto aspect-\[16\/9\] w-full max-w-2xl overflow-hidden rounded-\[22px\] border border-slate-200 shadow-\[0_18px_44px_-28px_rgba\(15,23,42,0\.5\)\] dark:border-slate-700\/60 sm:aspect-\[21\/8\] lg:!aspect-\[21\/7\]"/, 'markup card slider TIDAK berubah (3D bukan overlay di card, hanya saudara sebelah)');
assert.match(page, /<GabutModelStage \/>/, 'karakter 3D dirender di sebelah slider (ruang kosong kanan slider)');
assert.match(panggung, /loader\.setMeshoptDecoder\(MeshoptDecoder\)/, 'GLTFLoader dilengkapi decoder meshopt untuk gabut.glb');
const ukuranGlb = fs.statSync('public/models/gabut.glb').size;
assert.ok(ukuranGlb < 25 * 1024 * 1024, `gabut.glb harus di bawah batas 25 MiB per aset Cloudflare (nyata: ${(ukuranGlb / 1048576).toFixed(2)} MiB)`);
assert.ok(ukuranGlb > 100000, 'gabut.glb bukan berkas kosong/rusak');

console.log('PASS /layanan desktop: konten rata kiri; card vertikal panduan pemesanan kini BESAR - kolom kanan dilebarkan 336px menjadi 460px (card form Buat Pesanan otomatis menyempit) dan panel merentang baris 1-2 dari sejajar card AI sampai dasar card form tanpa slot kosong (stretch + inset-0, isi digulir di dalam card); teks panduan satu sumber; karakter 3D gabut.glb (terkompresi meshopt+webp, di bawah batas 25 MiB Cloudflare) tampil di sebelah slider khusus desktop tanpa card pembungkus; mobile tidak berubah.');
