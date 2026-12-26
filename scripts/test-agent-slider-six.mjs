// Halaman AI Agent: modal/image slider DIHAPUS, form order mengikuti config.json bot.
// NODE_PATH=/tmp/otp-browser/node_modules LD_LIBRARY_PATH=/tmp/otp-al2023/lib node scripts/test-agent-slider-six.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require = createRequire(import.meta.url);
const { chromium: playwright } = require('playwright');
const chromium = require('@sparticuz/chromium').default;

const pageSrc = fs.readFileSync('src/pages/SewaAgenAiPage.tsx', 'utf8');
assert.ok(!/useSlides|data-slider-agent-ai|SLIDE_INTERVAL|aria-label=\{`Slide/.test(pageSrc), 'tidak ada slider & hook slider di halaman AI Agent');
assert.ok(!/role="dialog"|data-modal|<dialog/.test(pageSrc), 'tidak ada modal gambar di halaman AI Agent');
assert.ok(!/namaAi|setNamaAi|setEwallet|setToko|Alamat e-wallet|Nama Toko|Fitur Store|tier\.paymentGateway/.test(pageSrc), 'field & blok form order lama dihapus total');

let server, browser;
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' }); await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await playwright.launch({ headless: true, executablePath: await chromium.executablePath(), args: chromium.args });
  for (const width of [375, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/sewa-agen-ai`, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('[data-slider-agent-ai]').count(), 0);
    assert.equal(await page.locator('[role="dialog"]').count(), 0);
    assert.equal(await page.locator('img[alt^="Slide"]').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `tanpa overflow pada ${width}px`);

    await page.getByRole('button', { name: /^Pilih / }).first().click();
    await page.getByRole('heading', { name: /Konfigurasi Agen AI/ }).waitFor();
    const labels = await page.evaluate(() => [...document.querySelectorAll('label > span')].map(s => s.textContent.trim()));
    const text = await page.evaluate(() => document.body.textContent);
    for (const field of ['botName', 'ownerName', 'botVersion', 'ownerNumbers', 'channelID', 'packname', 'author', 'single', 'list', 'apikey', 'base', 'owner', 'group', 'private', 'admin', 'botAdmin', 'registered']) {
      assert.ok(labels.some(l => l.startsWith(field)), `field ${field} tampil di form (${width}px)`);
    }
    for (const token of ['multi (aktifkan beberapa prefix)', 'messages.wait (satu pesan per baris)', 'messages.permission']) {
      assert.ok(text.includes(token), `bagian ${token} tampil di form (${width}px)`);
    }
    for (const old of ['Nama AI', 'Nomor Pemilik (WhatsApp)', 'Alamat e-wallet', 'Nama Toko', 'API Payment Gateway', 'Fitur Store']) {
      assert.ok(!text.includes(old), `field lama "${old}" sudah dihapus`);
    }
    assert.equal(await page.locator('[role="dialog"]').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `form tanpa overflow pada ${width}px`);
    await page.close();
  }
  console.log('PASS Agen AI: tanpa modal/image slider; form order memakai seluruh field config.json & responsif.');
} finally { if (browser) await browser.close(); if (server) await server.close(); }
