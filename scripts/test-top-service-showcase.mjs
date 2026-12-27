// node scripts/test-top-service-showcase.mjs
// Dua ilustrasi transparan tanpa background di dashboard, tepat di bawah CTA order Top Service.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(f, 'utf8');
const home = read('src/pages/HomePage.tsx');
const comp = read('src/components/TopServiceShowcaseImages.tsx');

const topService = home.indexOf('aria-labelledby="top-service-title"');
const topImg = home.indexOf('/images/top-service-google-maps.png');
const cta = home.indexOf('<GoogleMapsReviewColumns />');
const showcase = home.indexOf('<TopServiceShowcaseImages />');
const divider = home.indexOf('mt-10 h-px w-full bg-slate-200/90', topService);
assert.ok(topService > 0 && topImg > topService && cta > topImg && showcase > cta && divider > showcase,
  'showcase terpasang setelah gambar top service & CTA order, sebelum pembatas');

assert.match(comp, /top-service-influencer\.png/);
assert.match(comp, /top-service-visibility\.png/);
assert.match(comp, /kepercayaan terhadap brand/, 'deskripsi profesional gambar influencer');
assert.match(comp, /nilai suatu produk atau merk/);
assert.match(comp, /lebih mudah dilirik/);
assert.match(comp, /Dapatkan peluang lebih besar untuk dilirik\./, 'deskripsi gambar kedua');
assert.match(comp, /object-contain/, 'gambar tidak dipotong');
assert.doesNotMatch(comp, /bg-white|bg-slate|border |rounded-\d|shadow-/, 'tanpa background/kotak card');

for (const f of ['public/images/top-service-influencer.png', 'public/images/top-service-visibility.png']) {
  const b = fs.readFileSync(f);
  assert.equal(b.toString('ascii', 1, 4), 'PNG', `${f} adalah PNG`);
  assert.equal(b[25], 6, `${f} RGBA (transparan)`);
  assert.ok(b.length > 10000, `${f} tidak kosong`);
}
console.log('PASS: dua gambar transparan + deskripsi tampil di bawah CTA order Top Service.');
