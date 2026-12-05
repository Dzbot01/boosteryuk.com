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
assert.match(card, /className="min-w-0 xl:col-start-1 xl:row-start-1"/, 'panduan mobile di baris 1 kolom kiri');
assert.match(card, /data-kartu-form="buat-pesanan"/, 'penanda card form Buat Pesanan');
assert.match(card, /<ElectricBorder active=\{aiOpen\}[\s\S]*?xl:col-start-1 xl:row-start-2/, 'wrapper card form di baris 2 kolom kiri');
assert.match(card, /className="w-full min-w-0 rounded-\[18px\] px-4 py-5 sm:px-6 lg:px-7"/, 'card form tetap berukuran penuh');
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
assert.match(card, /className="mb-4 xl:hidden" data-panduan-mobile="true"/, 'wadah panduan mobile beserta animasi disembunyikan di desktop (teks tidak dobel)');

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
assert.ok(iGuide > -1 && iGuri > iGuide && iForm > iGuri, 'panduan mobile mendahului AI mengambang dan form');
assert.match(card, /<div hidden=\{!aiOpen\}[^>]*role="dialog"/, 'AI hanya muncul sebagai card mengambang saat dibuka');
assert.ok(iAside > iForm, 'panel kanan dirender setelah card form (desktop)');
/* Wrapper baris 1 harus ditutup SEBELUM card form agar keduanya jadi item grid terpisah. */
assert.ok(card.indexOf('</div>', iGuide) < card.indexOf('data-kartu-form="buat-pesanan"', iGuide), 'card form bukan lagi anak wrapper asisten AI');

/* ---------- 6. TIDAK ada model 3D di halaman Layanan/SMM (dihapus atas permintaan user) ---------- */
assert.ok(!fs.existsSync('src/components/GabutModelStage.tsx'), 'komponen panggung karakter 3D gabut dihapus dari repo');
assert.ok(!/GabutModelStage|data-model-gabut|data-baris-slider-gabut/.test(page), 'halaman layanan tidak lagi merender model 3D apa pun');
assert.ok(!/EmptyStateModel/.test(page), 'halaman layanan tidak memakai panggung 3D (slider bersih tanpa overlay)');
assert.match(page, /<Reveal delay=\{40\} className="lg:hidden">/, 'slider disembunyikan di desktop tanpa mengubah mobile/tablet');
assert.match(page, /<Reveal delay=\{120\} className="mt-8 lg:mt-0">/, 'jarak bekas slider tidak tersisa di desktop');
const aside = card.slice(card.indexOf('data-panduan-samping="true"'), card.indexOf('</aside>', card.indexOf('data-panduan-samping="true"')));
assert.doesNotMatch(aside, /ayo-membaca-transparan|<img/, 'animasi di atas panduan desktop dihapus');
assert.match(aside, /<OrderGuidePanel \/>/, 'panel panduan desktop tetap ada');
/* Aset GLB lokal boleh tetap ada untuk pemakaian lain, tetapi wajib di bawah
   batas 25 MiB per aset Cloudflare supaya build Workers tidak gagal lagi. */
if (fs.existsSync('public/models/gabut.glb')) {
  const ukuranGlb = fs.statSync('public/models/gabut.glb').size;
  assert.ok(ukuranGlb < 25 * 1024 * 1024, `gabut.glb harus di bawah batas 25 MiB per aset Cloudflare (nyata: ${(ukuranGlb / 1048576).toFixed(2)} MiB)`);
}

console.log('PASS /layanan desktop: konten rata kiri; card vertikal panduan pemesanan kini BESAR - kolom kanan dilebarkan 336px menjadi 460px (card form Buat Pesanan otomatis menyempit) dan panel merentang baris 1-2 dari sejajar card AI sampai dasar card form tanpa slot kosong (stretch + inset-0, isi digulir di dalam card); teks panduan satu sumber; TIDAK ada model 3D di halaman ini lagi (stage gabut + semua referensinya dihapus total, slider disembunyikan di desktop, aset glb lokal dijaga tetap di bawah 25 MiB); mobile tidak berubah.');
