// NODE_PATH=/tmp/otp-browser/node_modules LD_LIBRARY_PATH=/tmp/otp-al2023/lib node scripts/test-layanan-slider-six.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require = createRequire(import.meta.url);
const { chromium: playwright } = require('playwright');
const chromium = require('@sparticuz/chromium').default;
let server, browser;
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' }); await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await playwright.launch({ headless: true, executablePath: await chromium.executablePath(), args: chromium.args });
  for (const width of [375, 768, 1280, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/site_settings.php') {
        if (url.searchParams.get('asset') === 'slide') {
          const i = Number(url.searchParams.get('index')); const dims = i === 1 ? [600, 800] : i === 5 ? [1600, 900] : [1200, 400];
          return route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="${dims[0]}" height="${dims[1]}"><rect width="100%" height="100%" fill="#168da4"/></svg>` });
        }
        return route.fulfill({ json: { ok: true, settings: { rootSlideImages: Array.from({ length: 6 }, (_, i) => `asset:slide:${i}:aaa`) } }, headers: { 'access-control-allow-origin': '*' } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/layanan`, { waitUntil: 'domcontentloaded' });
    const slider = page.locator('[data-slider-layanan]');
    await page.waitForFunction(() => document.querySelectorAll('[data-slider-layanan] button').length === 6);
    await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}' });
    const desktop = width >= 1024;
    if (desktop || width < 640) {
      assert.equal(await slider.isVisible(), false, `slider tersembunyi di mobile dan desktop ${width}`);
      assert.equal(await page.locator('[data-panduan-samping] img[alt="Ayo Membaca! Panduan Pemesanan"]').count(), 0, 'animasi desktop di atas panduan dihapus');
      if (width >= 1280) await page.locator('[data-panduan-vertikal]').waitFor({ state: 'visible' });
    } else {
      assert.equal(await slider.isVisible(), true, `slider tablet tetap seperti sebelumnya ${width}`);
      if (width === 768) {
        // Timer mengikuti enam gambar yang diterima dari API, bukan jumlah awal.
        await page.mouse.move(0, 0);
        await page.waitForFunction(() => document.querySelector('[data-slider-layanan] button[aria-label="Slide 4"]')?.className.includes('w-6'), null, { timeout: 20000 });
      }
      for (const [num, ratio] of [[1, 3], [2, 0.75], [6, 1600 / 900]]) {
        await slider.getByRole('button', { name: `Slide ${num}`, exact: true }).click();
        await page.waitForFunction(({ num, ratio }) => {
          const image = document.querySelector('[data-slider-layanan]').querySelectorAll('img')[num - 1];
          return image.complete && image.naturalHeight && Math.abs(image.naturalWidth / image.naturalHeight - ratio) < .01;
        }, { num, ratio });
        const r = await slider.evaluate(el => ({ w: el.clientWidth, h: el.clientHeight, overflow: document.documentElement.scrollWidth > innerWidth }));
        assert(Math.abs(r.w / r.h - (width < 640 ? 16 / 9 : 21 / 8)) < .02, `mobile/tablet ${width} tidak berubah`);
        assert.equal(r.overflow, false);
      }
    }
    await page.close();
  }
  console.log('PASS Chromium: slider tersembunyi dan animasi di atas panduan dihapus pada desktop; enam slide mobile/tablet tetap berfungsi.');
} finally { if (browser) await browser.close(); if (server) await server.close(); }
