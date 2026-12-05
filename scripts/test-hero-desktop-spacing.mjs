// Uji dashboard dan banner nyata di browser; dependency browser hanya untuk tes.
// NODE_PATH=/tmp/otp-browser/node_modules LD_LIBRARY_PATH=/tmp/otp-al2023/lib node scripts/test-hero-desktop-spacing.mjs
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
  for (const loggedIn of [false, true]) {
    const context = await browser.newContext();
    if (loggedIn) await context.addInitScript(() => localStorage.setItem('token', 'sesi-tes'));
    const page = await context.newPage();
    await page.route('**/*', route => {
      const req = route.request(); const url = new URL(req.url());
      if (url.pathname.startsWith('/api/')) {
        const data = url.pathname === '/api/me.php' ? { ok: true, user: { id: 1, name: 'Tester', username: 'tester', balance: 0, role: 'user' } } : {};
        return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' }, contentType: 'application/json', body: JSON.stringify(data) });
      }
      return url.origin === origin ? route.continue() : route.abort();
    });
    for (const [width, height] of [[375, 812], [768, 1024], [1023, 900], [1024, 768], [1280, 720], [1440, 900], [1920, 720], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.locator('.home-hero-tagline').waitFor();
      if (loggedIn) await page.locator('.home-hero-auth').waitFor({ state: 'detached' });
      else await page.locator('.home-hero-auth').waitFor({ state: 'attached' });
      await page.addStyleTag({ content: '*{transition:none!important;animation:none!important}.home-hero-copy{transform:none!important;opacity:1!important}' });
      for (const bannerVisible of loggedIn ? [true, false] : [false]) {
        if (loggedIn && !bannerVisible) await page.getByRole('button', { name: 'Tutup informasi unduhan aplikasi' }).click();
        const measure = () => page.evaluate(() => {
          const rect = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom }; };
          const query = s => document.querySelector(s);
          const banner = query('button[aria-label="Tutup informasi unduhan aplikasi"]');
          const title = query('.home-hero-tagline');
          return {
            header: rect(query('header')), banner: banner ? rect(banner.parentElement) : null,
            title: rect(title), copy: rect(query('.home-hero-copy')),
            buttons: [...document.querySelectorAll('.home-hero-actions button')].map(rect),
            font: getComputedStyle(title).fontSize, overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        const current = await measure();
        assert.equal(!!current.banner, bannerVisible);
        assert.equal(current.overflow, false, `tanpa overflow ${width}`);
        // Bandingkan dengan jarak 32px yang sudah dirilis sebelumnya.
        const baseline = await page.addStyleTag({ content: '@media (min-width:1024px){.home-hero-stage{padding-top:32px!important}}' });
        const before = await measure();
        const offset = width >= 1024 ? 48 : 0;
        assert(Math.abs(current.title.y - before.title.y - offset) < 1, `pergeseran judul ${width}, banner ${bannerVisible}, login ${loggedIn}`);
        assert.deepEqual(current.header, before.header, 'header tetap pada posisinya');
        assert.deepEqual(current.banner, before.banner, 'banner tetap pada posisinya');
        assert.equal(current.font, before.font); assert.equal(current.title.w, before.title.w); assert.equal(current.title.h, before.title.h);
        assert.equal(current.buttons.length, before.buttons.length);
        current.buttons.forEach((b, i) => { assert(Math.abs(b.y - before.buttons[i].y - offset) < 1); assert.equal(b.w, before.buttons[i].w); assert.equal(b.h, before.buttons[i].h); });
        if (width >= 1024) {
          assert(current.title.y - current.header.bottom >= 98, `jarak judul dari header ${width}`);
          if (bannerVisible) assert(current.title.y - current.banner.bottom >= 103, `jarak judul dari banner ${width}`);
          assert(Math.abs(current.title.x + current.title.w / 2 - width / 2) < 1, `judul tetap terpusat ${width}`);
          if (height === 720) assert(current.buttons.every(b => b.bottom <= height), 'tombol tetap terlihat pada layar 720px');
        }
        await baseline.evaluate(el => el.remove());
      }
    }
    await context.close();
  }
  console.log('PASS Chromium: jarak desktop bertambah 48px dari versi sebelumnya, mobile tetap; uji login, tamu dan layar pendek.');
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
}
