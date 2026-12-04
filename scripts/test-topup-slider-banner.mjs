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
    await page.route('**/*', route => { const url = new URL(route.request().url()); if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, settings: {} }, headers: { 'access-control-allow-origin': '*' } }); if (url.origin !== origin && route.request().resourceType() === 'image') return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aK8AAAAASUVORK5CYII=', 'base64') }); return url.origin === origin ? route.continue() : route.abort(); });
    await page.goto(`${origin}/topup`, { waitUntil: 'domcontentloaded' });
    const slider = page.locator('[data-slider-topup]'); await slider.waitFor();
    const count = await slider.locator('img').count(); assert(count >= 2);
    const box = await slider.boundingBox(), container = await slider.locator('..').boundingBox();
    assert(Math.abs(box.width - container.width) < 2, 'slider selebar kontainer');
    assert(await slider.evaluate(el => !!(el.compareDocumentPosition(document.querySelector('[data-deskripsi-topup]')) & Node.DOCUMENT_POSITION_FOLLOWING)));
    assert.equal(await page.getByRole('heading', { name: 'Topup Game' }).evaluate(el => getComputedStyle(el).position), 'absolute');
    const dots = slider.getByRole('button', { name: 'Slide 2' }); await dots.click();
    assert.match(await slider.locator('.transition-transform').getAttribute('style'), new RegExp(`translateX\\(-${(100 / count).toFixed(1)}`));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.goto(`${origin}/topup/mobile-legends`, { waitUntil: 'domcontentloaded' });
    const title = page.getByRole('heading', { name: 'Mobile Legends', exact: true }); await title.waitFor();
    const banner = title.locator('..'), logo = banner.locator('img'); await logo.waitFor({ state: 'attached' });
    assert.match(await logo.getAttribute('src'), /^https:/);
    await logo.evaluate(el => el.dispatchEvent(new Event('error')));
    assert.equal(await banner.locator('img').count(), 0, 'fallback saat logo gagal');
    await page.goto(`${origin}/topup/free-fire`, { waitUntil: 'domcontentloaded' });
    const ff = page.getByRole('heading', { name: 'Free Fire', exact: true }).locator('..');
    assert.match(await ff.getAttribute('style'), /free-fire-9th/); assert.equal(await ff.locator('img').count(), 0);
    await page.goto(`${origin}/ppob/voucher/voucher-google-play`, { waitUntil: 'domcontentloaded' });
    const voucher = page.getByRole('heading', { name: 'Voucher Google Play', exact: true }).locator('..');
    assert.equal(await voucher.locator('img').count(), 0, 'voucher tidak memakai logo game');
    await page.close();
  }
  console.log('PASS slider topup & banner game, fallback logo, Free Fire dan voucher pada mobile/desktop.');
} finally { if (browser) await browser.close(); if (server) await server.close(); }
