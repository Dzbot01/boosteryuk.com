import assert from 'node:assert/strict';import fs from 'node:fs';
const card=fs.readFileSync('src/components/BuatPesananCard.tsx','utf8');
// Panduan mobile tetap di atas form; asisten kini mengambang saat dibuka.
const iGuri=card.indexOf('<AiAssistantCard');const iGuide=card.indexOf('<OrderGuideCard />');const iForm=card.indexOf('id="buat-pesanan-kategori"');
assert.ok(iGuide>-1&&iGuri>iGuide&&iForm>iGuri,'panduan -> asisten mengambang -> form');
assert.match(card,/<div hidden=\{!aiOpen\}[^>]*role="dialog"/,'asisten hanya muncul saat dibuka');
assert.match(card,/aria-label="Panduan Pemesanan"/);
for (const section of ['Wajib Dibaca!', 'Rules Pemesanan:', 'Penting!']) assert.ok(card.includes(section), `bagian panduan ${section}`);
assert.match(card,/className="list-disc space-y-2 pl-4"/,'poin bulat tanpa ikon');
// Buka/tutup dari tombol pojok kanan, default tertutup.
assert.match(card,/function OrderGuideCard\(\) \{\n  const \[open, setOpen\] = useState\(false\);/,'panduan default tertutup');
assert.match(card,/aria-expanded=\{open\}/);assert.match(card,/aria-controls="panduan-pemesanan-isi"/);
assert.match(card,/aria-label=\{open \? 'Tutup panduan pemesanan' : 'Buka panduan pemesanan'\}/,'tombol buka/tutup berlabel');
assert.doesNotMatch(card,/sm:hidden[^\n]*ayo-membaca/,'animasi mobile di dalam card dihapus');assert.match(card,/\{open && \(/,'isi hanya saat terbuka');
assert.ok(!card.includes('Langkah pemesanan & catatan wajib (target public, followers Instagram). Ketuk tombol di pojok kanan untuk membuka.'),'deskripsi saat tertutup dihapus');
assert.ok(fs.existsSync('public/guides/ayo-membaca-transparan.webp'),'aset animasi panduan ada');
assert.match(card,/className="ml-auto flex h-8 shrink-0/,'tombol di pojok kanan header');
// Gambar Instagram tetap tersedia di bagian Wajib Dibaca.
assert.ok(fs.existsSync('public/guides/instagram-flag-for-review.png'),'aset gambar panduan Instagram ada');
assert.match(card,/src="\/guides\/instagram-flag-for-review\.png"/,'gambar contoh dipakai di kartu');
assert.match(card,/sm:w-\[380px\] sm:max-w-full/,'gambar panduan diperkecil khusus desktop (mobile tetap penuh)');
const ai=fs.readFileSync('src/components/AiAssistantCard.tsx','utf8');
assert.match(ai,/import aiAgent from '\.\.\/assets\/ai-agent\.png'/,'ikon AI agent memakai gambar baru');
assert.match(ai,/src=\{aiAgent\} alt="AI Agent"/,'avatar AI agent diganti gambar robot');
assert.ok(fs.existsSync('src/assets/ai-agent.png'),'aset ai-agent.png ada');
assert.ok(!ai.includes('guri.webp'),'avatar lama guri.webp tidak dipakai lagi');
// Nama card asisten diganti dari "Guri Booster" menjadi "AI".
assert.match(ai,/dark:text-white">\s*AI\s*<\/p>/,'nama card asisten diganti menjadi AI');
assert.ok(!ai.includes('Guri Booster'),'nama lama Guri Booster tidak tampil lagi di card');
const pe=fs.readFileSync('src/components/childpanel/PanelEditor.tsx','utf8');
assert.match(pe,/Voice AI saat login/,'label admin suara mengikuti nama baru');
// Ikon agen AI aktif di data riwayat = ikon yang dipakai card AI (ai-agent.png).
const sewa=fs.readFileSync('src/pages/SewaAgenAiPage.tsx','utf8');
assert.match(sewa,/import aiAgent from '\.\.\/assets\/ai-agent\.png'/,'halaman Sewa Agen AI memakai ikon card AI');
assert.match(sewa,/Ikon agen aktif sama dengan ikon card AI/,'ikon agen aktif diganti ikon card AI');
const saya=fs.readFileSync('src/pages/AgenAiSayaPage.tsx','utf8');
assert.match(saya,/<img src=\{aiAgent\} alt="AI Agent"/,'header data riwayat agen memakai ikon card AI');
assert.ok(!saya.includes('{ Bot,'),'ikon Bot lama di header riwayat agen diganti');
assert.ok(!card.includes('id="buat-pesanan-server"'), 'pilihan server dihapus');
// Ikon kategori: brand lokal luas + globe website + fallback inisial untuk kategori tanpa merek.
const con=fs.readFileSync('src/constants.ts','utf8');
for (const slug of ['audiomack','deezer','mixcloud','soundcloud','medium','tumblr','steam','trustpilot','tripadvisor','imdb','vk','reddit','kick','rumble','quora','vimeo','dailymotion']) assert.ok(con.includes(`{ slug: '${slug}'`),`brand kategori ${slug}`);
assert.ok(con.includes("slug: 'website'")&&con.includes('/brands/website.svg'),'ikon globe untuk kategori website');
assert.ok(fs.existsSync('public/brands/website.svg'),'aset website.svg ada');
const select=fs.readFileSync('src/components/CustomSelect.tsx','utf8');
assert.match(select,/if \(!brand\) \{/,'BrandBadge punya fallback');
assert.match(select,/font-display text-\[8px\] font-extrabold text-white">\{initials\}/,'fallback inisial nama kategori');
// Pengelompokan kategori: kunci ternormalisasi, varian huruf/spasi tidak memecah kelompok.
assert.match(card,/function normCategory/);assert.match(card,/normCategory\(s\.category\) === category/);assert.match(card,/setCategory\(normCategory\(pre\.category\)\)/);
console.log('PASS panduan pemesanan berpoin, gambar Instagram, urutan card, ikon kategori dan pengelompokan kategori.');
