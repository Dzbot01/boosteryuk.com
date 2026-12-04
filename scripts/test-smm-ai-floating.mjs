import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require = createRequire(import.meta.url), { chromium: playwright } = require('playwright'), chromium = require('@sparticuz/chromium').default;
let server, browser;
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' }); await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await playwright.launch({ headless: true, executablePath: await chromium.executablePath(), args: chromium.args });
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/smm-ai') return route.fulfill({ contentType: 'text/event-stream', headers: { 'access-control-allow-origin': '*' }, body: 'data: {"choices":[{"delta":{"content":"Halo, siap membantu."},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n' });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, settings: {} }, headers: { 'access-control-allow-origin': '*' } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/layanan`, { waitUntil: 'domcontentloaded' });
    const form = page.locator('[data-kartu-form="buat-pesanan"]');
    const open = form.getByRole('button', { name: 'Pesan dengan AI' });
    await open.click();
    const dialog = page.getByRole('dialog', { name: 'Pesan dengan AI' });
    await dialog.waitFor();
    assert.equal(await form.locator('canvas').count(), 0, 'canvas berada di wrapper, bukan di isi form');
    assert.equal(await page.locator('.electric-border--active canvas').count(), 1);
    assert.equal(await dialog.locator('img').count(), 1);
    assert.equal(await dialog.getByRole('button', { name: 'Bandingkan layanan' }).count(), 1);
    const bounds = await dialog.boundingBox(); assert(bounds.x >= 0 && bounds.x + bounds.width <= width + 1, 'floating tidak keluar layar');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await dialog.getByRole('button', { name: 'Bandingkan layanan' }).click();
    const category = dialog.getByRole('button', { name: 'Kategori 1' });
    await category.click(); assert.equal(await category.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape'); assert.equal(await category.getAttribute('aria-expanded'), 'false'); assert.equal(await dialog.count(), 1, 'Escape menutup daftar dahulu, bukan chat');
    await dialog.getByLabel('Pesan untuk AI').fill('Halo'); await dialog.getByRole('button', { name: 'Kirim' }).click();
    await dialog.getByText('Halo, siap membantu.').waitFor();
    await dialog.getByRole('button', { name: 'Tutup', exact: true }).click();
    assert.equal(await dialog.count(), 0); assert.equal(await page.locator('.electric-border--active').count(), 0);
    await open.click(); await dialog.waitFor(); await dialog.getByText('Halo, siap membantu.').waitFor(); await page.keyboard.press('Escape'); assert.equal(await dialog.count(), 0);
    await page.close();
  }
  console.log('PASS Chromium: AI mengambang, streaming, tutup/Escape, border aktif dan layar mobile/desktop.');
} finally { if (browser) await browser.close(); if (server) await server.close(); }
