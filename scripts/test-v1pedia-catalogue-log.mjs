import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const parser = new (require('php-parser'))({parser:{php7:true}});
for (const file of ['v1pedia_lib.php','v1pedia_services.php','v1pedia_catalogue_log.php']) parser.parseCode(fs.readFileSync(`php-api/${file}`,'utf8'),file);
const result = spawnSync(process.env.PHP_TEST_BIN || 'php',['scripts/test-v1pedia-catalogue-log.php'],{encoding:'utf8'});
if (result.error?.code === 'ENOENT') console.log('SKIP runtime PHP: PHP_TEST_BIN tidak tersedia.');
else { assert.equal(result.status,0,result.stdout+result.stderr); assert.match(result.stdout,/PASS log katalog privat, diagnosis dan sanitasi\./, result.stdout+result.stderr); assert.doesNotMatch(result.stderr,/FAIL:/); console.log(result.stdout.trim()); }
const api=fs.readFileSync('php-api/v1pedia_services.php','utf8');
assert.match(api,/\['ok' => true, 'services' => \$services\]/);
assert.match(api,/\['ok' => false, 'message' => 'Katalog tambahan belum tersedia\.'\]/);
assert.doesNotMatch(api,/echo json_encode\([^;]*getMessage\(/);
console.log('PASS parser dan kontrak UI tidak berubah.');
