// Uji data, SEO statis, dan UI artikel PPOB pada layar mobile dan desktop.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { renderPage, seoPages } from './seo-pages.mjs';

const data = JSON.parse(readFileSync('src/content/articles.json', 'utf8'));
const slug = 'panduan-layanan-ppob-untuk-kebutuhan-sehari-hari';
const article = data.articles.find(a => a.slug === slug);
assert.ok(article);
assert.equal(data.articles.filter(a => a.slug === slug).length, 1);
assert.equal(article.thumbnail, '/artikel/panduan-layanan-ppob.png');
const png = readFileSync('public' + article.thumbnail);
assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
assert.equal(png.readUInt32BE(16), article.thumbnailWidth);
assert.equal(png.readUInt32BE(20), article.thumbnailHeight);
const pageInfo = seoPages().find(p => p.path === `/artikel/${slug}`);
assert.equal(pageInfo.article.title, article.title);
assert.ok(article.blocks.find(b => b.t === 'table' && b.rows.length >= 5));
assert.ok(article.blocks.find(b => b.t === 'cta' && b.href === '/ppob'));
assert.ok(article.faq.length >= 3);
const copy = JSON.stringify(article.blocks);
for (const word of ['Token listrik', 'Pulsa', 'Paket data', 'Tagihan', 'pending']) assert.ok(copy.toLowerCase().includes(word.toLowerCase()), `topik ${word} ada`);
assert.ok(copy.includes('belum tersambung ke checkout penyedia'), 'keterbatasan menu Pulsa Reguler dijelaskan');
assert.ok(copy.includes('[halaman PPOB](/ppob)'), 'panduan menuju halaman PPOB');
assert.match(readFileSync('public/sitemap.xml','utf8'), new RegExp(`/artikel/${slug}</loc>`));
const staticHtml = renderPage(readFileSync('index.html', 'utf8'), pageInfo, seoPages(), 'https://boosteryuk.com');
for (const expected of [article.title, article.thumbnail, 'application/ld+json', 'FAQPage', 'og:image:type" content="image/png', 'og:image:width" content="1366', 'og:image:height" content="768', 'Cara menggunakan layanan PPOB di Boosteryuk']) assert.ok(staticHtml.includes(expected), `SEO statis memuat ${expected}`);

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const executable = require('@sparticuz/chromium').default;
let server, browser;
try {
  server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: await executable.executablePath(), args: executable.args });
  for (const width of [320, 375, 768, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    await p.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await p.goto(`${origin}/artikel`, { waitUntil: 'domcontentloaded' });
    const card = p.locator(`.bk-card[href="/artikel/${slug}"]`);
    await card.waitFor({state:'visible'});
    assert.equal(await card.locator('img').getAttribute('src'), article.thumbnail);
    assert.equal(await card.locator('img').evaluate(el => getComputedStyle(el).objectFit), 'contain');
    await card.click();
    await p.getByRole('heading', {name: article.title, exact: true}).waitFor();
    assert.equal(new URL(p.url()).pathname, `/artikel/${slug}`);
    const image = p.locator('article .bk-figure img');
    await image.waitFor({ state: 'visible' });
    await p.waitForFunction(el => el.complete && el.naturalWidth === 1366 && el.naturalHeight === 768, await image.elementHandle());
    assert.equal(await image.evaluate(el => getComputedStyle(el).objectFit), 'contain');
    assert.equal(await p.locator('.bk-cta a').getAttribute('href'), '/ppob');
    assert.equal(await p.locator('.bk-prose a[href="/ppob"]').count(), 2);
    assert.equal(await p.locator('.bk-faq details').count(), article.faq.length);
    assert.ok(await p.locator('.bk-prose table').count());
    assert.ok((await p.locator('.bk-prose').innerText()).includes('Menu Pulsa Reguler tersendiri saat ini belum tersambung'));
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `tidak ada overflow pada ${width}`);
    await p.close();
  }
  console.log('PASS artikel PPOB: data, gambar utuh, sitemap, SEO, navigasi dan UI mobile hingga desktop.');
} finally { if (browser) await browser.close(); if (server) await server.close(); }
