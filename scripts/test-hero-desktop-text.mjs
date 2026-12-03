// Uji responsif dashboard nyata. Dependensi browser hanya untuk pengujian:
// NODE_PATH=/tmp/otp-browser/node_modules LD_LIBRARY_PATH=/tmp/otp-al2023/lib node scripts/test-hero-desktop-text.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require = createRequire(import.meta.url);
const { chromium: playwright } = require('playwright');
const chromium = require('@sparticuz/chromium').default;
let server, browser;
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await playwright.launch({ headless: true, executablePath: await chromium.executablePath(), args: chromium.args });
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const request = new URL(route.request().url());
    if (request.origin !== origin) return route.abort();
    if (request.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    return route.continue();
  });
  const measure = async () => page.evaluate(() => {
    const get = selector => document.querySelector(selector);
    const rect = selector => { const r = get(selector).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, center: r.x + r.width / 2 }; };
    const style = selector => { const s = getComputedStyle(get(selector)); return { font: parseFloat(s.fontSize), line: parseFloat(s.lineHeight) }; };
    return { title: style('.home-hero-tagline'), desc: style('.home-hero-description'), titleRect: rect('.home-hero-tagline'), copy: rect('.home-hero-copy'), container: rect('.home-hero-container'), rating: style('.home-hero-rating p'), stat: style('.home-hero-stats > div > p:first-child'), buttons: [...document.querySelectorAll('.home-hero-actions button')].map(b => ({ w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, font: parseFloat(getComputedStyle(b).fontSize) })), overflow: document.documentElement.scrollWidth > innerWidth };
  });
  for (const [width, height] of [[320, 800], [375, 812], [768, 1024], [1023, 900], [1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('.home-hero-tagline').waitFor();
    // Matikan animasi agar ukuran layout tidak terpengaruh saat awal render.
    await page.addStyleTag({ content: '* { animation: none !important; transition: none !important; }' });
    const current = await measure();
    assert.equal(current.overflow, false, `tidak overflow ${width}`);
    if (width >= 1024) {
      assert(current.title.font >= 40 && current.title.font <= 56, `judul desktop ${width}`);
      assert.equal(current.desc.font, 18);
      assert(Math.abs(current.titleRect.center - width / 2) < 1, `judul tetap di tengah ${width}`);
      assert(current.titleRect.h <= current.title.line * 2 + 1, `judul tidak pecah lebih dari dua baris ${width}`);
      assert(current.buttons.every(b => b.h === 44), `tinggi tombol desktop tetap ${width}`);
    } else {
      assert.equal(current.desc.font, 16);
    }
    // Pasang aturan desktop sebelum perubahan untuk membandingkan ukuran lain
    // serta memastikan aturan mobile/tablet benar-benar tidak terpengaruh.
    const baseline = await page.addStyleTag({ content: '@media (min-width:1024px) {.home-hero-copy > .home-hero-tagline {font-size:clamp(24px,2.2vw,32px);line-height:1.25}.home-hero-copy > .home-hero-description {max-width:620px;font-size:16px}}' });
    const before = await measure();
    if (width >= 1024) {
      assert(current.title.font > before.title.font && current.desc.font > before.desc.font);
      assert.deepEqual(current.rating, before.rating); assert.deepEqual(current.stat, before.stat);
      assert.deepEqual(current.buttons, before.buttons, 'ukuran tombol dan label tidak berubah');
      assert(current.container.h - before.container.h < 100, 'kenaikan tinggi hero tetap wajar');
    } else {
      assert.deepEqual(current, before, `seluruh ukuran tidak berubah di ${width}px`);
    }
    await baseline.evaluate(el => el.remove());
  }
  console.log('PASS Chromium: teks hero desktop lebih besar dan terpusat; mobile/tablet, tombol dan statistik tetap; tanpa overflow.');
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
}
