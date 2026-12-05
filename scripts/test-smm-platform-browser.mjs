import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const require=createRequire(import.meta.url), {chromium}=require('playwright'), executable=require('@sparticuz/chromium').default;
let server,browser;
try {
  server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});await server.listen();
  const origin=`http://127.0.0.1:${server.httpServer.address().port}`;
  browser=await chromium.launch({headless:true,executablePath:await executable.executablePath(),args:executable.args});
  for(const width of [280,320,360,375,414,640,768,1024,1280,1920]){
    const page=await browser.newPage({viewport:{width,height:900}});
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.pathname.endsWith('/services.php'))return route.fulfill({json:[{id:1,name:'Instagram Likes',category:'Instagram',rate:1000,min:1,max:1000}],headers:{'access-control-allow-origin':'*'}});
      if(u.pathname.endsWith('/v1pedia_services.php'))return route.fulfill({json:{ok:true,services:[{id:17,name:'Squad A',category:'Mobile Legend Squad Verified',type:'Default',rate:1000,min:1,max:1000}]},headers:{'access-control-allow-origin':'*'}});
      if(u.pathname.endsWith('/medanpedia_services.php'))return route.fulfill({json:{ok:true,services:[]},headers:{'access-control-allow-origin':'*'}});
      if(u.pathname.startsWith('/api/'))return route.fulfill({json:{},headers:{'access-control-allow-origin':'*'}});
      return u.origin===origin?route.continue():route.abort();
    });
    await page.mouse.move(width - 10, 20);
    await page.goto(`${origin}/layanan`,{waitUntil:'domcontentloaded'});
    const guide = width < 1280 ? page.locator('[data-panduan-mobile] section[aria-label="Panduan Pemesanan"]') : page.locator('[data-panduan-vertikal]');
    await guide.waitFor({state:'visible'});
    if (width < 1280) await guide.getByRole('button', {name:'Buka panduan pemesanan'}).click();
    for (const heading of ['Wajib Dibaca!', 'Rules Pemesanan:', 'Penting!']) assert.equal(await guide.getByRole('heading', {name:heading, exact:true}).count(), 1);
    assert.equal(await guide.locator('section[aria-label="Wajib Dibaca"] img').getAttribute('src'), '/guides/instagram-flag-for-review.png');
    assert.equal(await guide.locator('svg').count(), 0);
    assert.equal(await guide.locator('a[href]').count(), 0);
    assert.ok((await guide.locator('section[aria-label="Wajib Dibaca"]').innerText()).includes('dapat kamu lihat pada gambar di bawah ini.'));
    if (width < 1280) await guide.getByRole('button', {name:'Tutup panduan pemesanan'}).click();
    const grid=page.getByRole('group',{name:'Filter kategori berdasarkan platform'});await grid.waitFor({state:'visible'});
    const all=grid.getByRole('button',{name:'Semua',exact:true});await all.waitFor({state:'visible'});assert.equal(await all.getAttribute('aria-pressed'),'true');
    const ml=grid.getByRole('button',{name:'Mobile Legend',exact:true});await ml.scrollIntoViewIfNeeded();await page.mouse.move(width - 10, 20);await page.keyboard.press('Escape');await ml.click({timeout:15000});assert.equal(await ml.getAttribute('aria-pressed'),'true');
    assert.match(await page.locator('#buat-pesanan-kategori').innerText(), /Mobile Legend Squad Verified/);
    assert.equal(await page.locator('#buat-pesanan-server').count(), 0);
    for (const name of ['LinkedIn','Shopee','Snack Video','Spotify','Threads','Twitter','Tokopedia','Twitch']) assert.equal(await grid.getByRole('button',{name,exact:true}).count(),1);
    assert.equal(await grid.getByRole('button',{name:'Instagram'}).locator('img').getAttribute('src'), '/brands/instagram-filter.png');
    for (const name of ['Instagram','LinkedIn','Shopee','Snack Video','Spotify','Threads','Twitter','Tokopedia','Twitch']) {
      const icon = grid.getByRole('button',{name,exact:true}).locator('img');
      await icon.waitFor();
      await page.waitForFunction(el => el.complete && el.naturalWidth > 0, await icon.elementHandle());
    }
    for (const button of await grid.getByRole('button').all()) {
      const dims = await button.evaluate(el => {
        const label = el.lastElementChild, icon = el.firstElementChild;
        const rect = el.getBoundingClientRect(), text = label.getBoundingClientRect(), mark = icon.getBoundingClientRect();
        return { border: parseFloat(getComputedStyle(el).borderLeftWidth), whitespace: getComputedStyle(label).whiteSpace,
          fits: text.left >= rect.left && text.right <= rect.right + 0.5 && text.width + 1 >= label.scrollWidth,
          aligned: mark.right <= text.left && Math.abs((mark.top+mark.bottom)/2 - (text.top+text.bottom)/2) < 1,
          width: rect.width, height: rect.height, textWidth: text.width, scrollWidth: label.scrollWidth, iconWidth: mark.width, textLeft: text.left, textRight: text.right, rectRight: rect.right, name: label.textContent };
      });
      assert.ok(dims.border > 0 && dims.width > dims.height, `card persegi panjang ${dims.name} ${width}`);
      assert.equal(dims.whitespace, 'nowrap', `${dims.name} satu baris ${width}`);
      assert.ok(dims.fits && dims.aligned, `${dims.name} muat dan di samping ikon pada ${width}: ${JSON.stringify(dims)}`);
    }
    await page.locator('#buat-pesanan-layanan').click();await page.getByRole('option',{name:'Squad A'}).click();
    assert.equal(await page.getByLabel('Nama Squad').isVisible(),true);
    assert.deepEqual(await page.getByLabel('Nama Squad').locator('option').allTextContents(), ['Pilih nama squad...', 'RRQ (RRQ Academy)', '#1 (Nevermind)', 'ig (Imperial Glory)', 'ONIC (Onic Esports)', 'TLID (EAM LIQUID)']);
    await page.getByLabel('Nama Squad').selectOption('TLID (EAM LIQUID)');
    assert.equal(await page.getByLabel('Nama Squad').inputValue(), 'TLID (EAM LIQUID)');
    await grid.getByRole('button',{name:'Instagram',exact:true}).click();assert.equal(await page.getByLabel('Nama Squad').count(),0);
    assert.match(await page.locator('#buat-pesanan-kategori').innerText(), /Instagram/);
    await page.locator('#buat-pesanan-kategori').click();assert.equal(await page.getByRole('option',{name:'Instagram',exact:true}).count(),1);assert.equal(await page.getByRole('option',{name:'Mobile Legend Squad Verified'}).count(),0);
    await page.keyboard.press('Escape');
    await grid.getByRole('button',{name:'Spotify',exact:true}).click();
    assert.equal(await page.locator('#buat-pesanan-layanan').isDisabled(),true);
    assert.doesNotMatch(await page.locator('#buat-pesanan-kategori').innerText(), /Instagram|Mobile Legend/);
    await ml.click();
    await page.locator('#buat-pesanan-layanan').click();await page.getByRole('option',{name:'Squad A'}).click();
    assert.equal(await page.getByLabel('Nama Squad').inputValue(), '', 'pilihan squad ter-reset saat ganti layanan');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`tanpa overflow ${width}`);
    await page.close();
  }
  console.log('PASS browser: grid dan filter kategori, Nama Squad, mobile hingga desktop tanpa overflow.');
} finally {if(browser)await browser.close();if(server)await server.close();}
