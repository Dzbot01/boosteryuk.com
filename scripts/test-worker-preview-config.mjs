import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
assert.deepEqual(config.previews, {}, 'Wrangler preview memerlukan blok preview tanpa secret atau binding produksi tambahan');
assert.equal(config.main, 'worker/app-api-proxy.js');
assert.equal(config.assets.binding, 'ASSETS');
assert.deepEqual(config.assets.run_worker_first, ['/api/*', '/app/version.json', '/app/app-release.apk']);
assert.deepEqual(config.r2_buckets, [{ binding: 'APP_RELEASES', bucket_name: 'boosteryuk-app-releases' }]);
console.log('PASS: konfigurasi preview ada tanpa mengubah route produksi atau menyertakan secret.');
