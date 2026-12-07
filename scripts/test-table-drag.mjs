// Uji mouse, kontrol dan sentuhan pada tabel yang muncul dinamis maupun dalam aplikasi.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const executable = require('@sparticuz/chromium').default;
let server, browser;
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: await executable.executablePath(), args: executable.args });
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, hasTouch: true });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  // Halaman uji terisolasi menggunakan modul yang sama dengan aplikasi.
  await page.setContent(`<style>.scroll{width:300px;overflow-x:auto;border:1px solid} table{width:900px;table-layout:fixed}td{height:70px} .other{width:300px;overflow:auto}.inner{width:900px;height:50px}</style>
    <div role="dialog"><div id="user" class="scroll"><table><tbody><tr id="row"><td id="text">Data User</td><td><button id="button">Ubah</button><input id="input" value="123"><a id="link" href="#detail">Detail</a></td><td>akhir</td></tr></tbody></table></div></div>
    <div id="deposit" class="scroll"><table><tr><td>Riwayat Deposit</td><td>Nominal</td><td>Akhir</td></tr></table></div>
    <div id="other" class="other"><div class="inner">Bukan tabel</div></div>`);
  await page.evaluate(async origin => {
    const { installTableDrag } = await import(`${origin}/src/lib/tableDrag.ts`);
    window.cleanupDrag = installTableDrag(document);
    window.rowClicks = 0; window.buttonClicks = 0;
    document.querySelector('#row').addEventListener('click', () => window.rowClicks++);
    document.querySelector('#button').addEventListener('click', () => window.buttonClicks++);
  }, origin);
  async function drag(selector, from, to, outside = false) {
    const box = await page.locator(selector).boundingBox();
    await page.mouse.move(box.x + from, box.y + 35);
    await page.mouse.down();
    await page.mouse.move(box.x + to, box.y + 35, { steps: 8 });
    if (outside) await page.mouse.move(box.x + to, box.y + box.height + 80);
    await page.mouse.up();
  }
  const scroll = selector => page.locator(selector).evaluate(el => el.scrollLeft);
  await drag('#user', 230, 80);
  assert.ok(await scroll('#user') >= 140, 'tabel dialog dapat digeser ke kanan');
  assert.equal(await page.evaluate(() => window.rowClicks), 0, 'seret tidak memicu klik baris');
  await drag('#user', 80, 190, true);
  assert.ok(await scroll('#user') < 60, 'seret dan lepas di luar tabel tetap selesai');
  assert.equal(await page.locator('#user').evaluate(el => el.classList.contains('table-drag-active')), false);
  await page.locator('#text').click();
  assert.equal(await page.evaluate(() => window.rowClicks), 1, 'klik biasa tetap bekerja');
  await page.locator('#button').click();
  assert.equal(await page.evaluate(() => window.buttonClicks), 1, 'tombol tetap bekerja');
  await page.locator('#input').fill('987');
  assert.equal(await page.locator('#input').inputValue(), '987');
  await page.locator('#link').click();
  assert.equal(new URL(page.url()).hash, '#detail');
  await drag('#deposit', 240, 90);
  assert.ok(await scroll('#deposit') >= 140, 'tabel riwayat juga dapat digeser');
  await drag('#other', 230, 80);
  assert.equal(await scroll('#other'), 0, 'elemen bukan tabel tidak berubah');
  const box = await page.locator('#deposit').boundingBox();
  await page.mouse.move(box.x + 230, box.y + 35); await page.mouse.down({ button: 'right' });
  await page.mouse.move(box.x + 80, box.y + 35); await page.mouse.up({ button: 'right' });
  assert.ok(await scroll('#deposit') < 200, 'klik kanan tidak menggeser');
  await page.evaluate(() => {
    const el = document.querySelector('#deposit'); el.scrollLeft = 0;
    el.querySelector('td').dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, pointerType:'touch', isPrimary:true, pointerId:30, clientX:220 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles:true, pointerType:'touch', isPrimary:true, pointerId:30, clientX:20 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles:true, pointerType:'touch', isPrimary:true, pointerId:30, clientX:20 }));
  });
  assert.equal(await scroll('#deposit'), 0, 'sentuhan tidak ditangani sebagai mouse');
  // Konten baru tanpa registrasi ulang juga bekerja.
  await page.evaluate(() => { document.querySelector('#deposit').insertAdjacentHTML('afterend', '<div id="new" class="scroll"><table><tr><td>Baru</td><td>Isi</td><td>Akhir</td></tr></table></div>'); });
  await drag('#new', 240, 90);
  assert.ok(await scroll('#new') >= 140, 'tabel dinamis dapat digeser');
  await page.evaluate(() => window.cleanupDrag());
  await page.locator('#new').evaluate(el => { el.scrollLeft = 0; });
  await drag('#new', 240, 90);
  assert.equal(await scroll('#new'), 0, 'cleanup melepas listener');
  await page.close();

  // Sentuhan tetap menggunakan perilaku scroll bawaan browser.
  const mobile = await browser.newPage({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  await mobile.goto(origin, { waitUntil: 'domcontentloaded' });
  await mobile.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="touch" style="width:300px;overflow-x:auto"><table style="width:900px;table-layout:fixed"><tr><td style="height:100px">A</td><td>B</td><td>C</td></tr></table></div>');
  await mobile.evaluate(async origin => { const { installTableDrag } = await import(`${origin}/src/lib/tableDrag.ts`); installTableDrag(document); }, origin);
  const cdp = await mobile.context().newCDPSession(mobile);
  const touchBox = await mobile.locator('#touch').boundingBox();
  const y = touchBox.y + 45;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchBox.x + 250, y }] });
  for (const x of [220, 180, 140, 100, 60]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchBox.x + x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.ok(await mobile.locator('#touch').evaluate(el => el.scrollLeft) > 0, 'swipe sentuh asli tetap berfungsi');
  await mobile.close();

  // Pastikan pemasangan pada aplikasi React benar-benar aktif, bukan hanya fixture.
  const app = await browser.newPage({ viewport: { width: 420, height: 900 } });
  await app.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await app.goto(`${origin}/artikel/panduan-layanan-ppob-untuk-kebutuhan-sehari-hari`, { waitUntil: 'domcontentloaded' });
  const wrapper = app.locator('.bk-table');
  await wrapper.waitFor({ state: 'visible' });
  await wrapper.scrollIntoViewIfNeeded();
  assert.ok(await wrapper.evaluate(el => el.scrollWidth > el.clientWidth), 'tabel aplikasi meluap');
  const tableBox = await wrapper.boundingBox();
  await app.mouse.move(tableBox.x + tableBox.width - 35, tableBox.y + 25);
  await app.mouse.down();
  await app.mouse.move(tableBox.x + 30, tableBox.y + 25, { steps: 8 });
  await app.mouse.up();
  assert.ok(await wrapper.evaluate(el => el.scrollLeft) > 0, 'pemasangan React menggeser tabel asli');
  assert.match(readFileSync('src/pages/admin/AdminUsersPage.tsx','utf8'), /overflow-x-auto[\s\S]*?<table/);
  assert.match(readFileSync('src/pages/DepositHistoryPage.tsx','utf8'), /overflow-x-auto[\s\S]*?<table/);
  await app.close();
  console.log('PASS geser tabel: dialog, riwayat, tabel dinamis, aplikasi, kontrol, klik, sentuhan, dan cleanup.');
} finally { if (browser) await browser.close(); if (server) await server.close(); }
