import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const parser = new (require('php-parser'))({parser:{php7:true}});
for (const file of ['v1pedia_lib.php','v1pedia_services.php','v1pedia_catalogue_log.php']) parser.parseCode(fs.readFileSync(`php-api/${file}`,'utf8'),file);
const result = spawnSync(process.env.PHP_TEST_BIN || 'php',['scripts/test-v1pedia-catalogue-log.php'],{encoding:'utf8'});
if (result.error?.code === 'ENOENT') console.log('SKIP runtime PHP: PHP_TEST_BIN tidak tersedia.');
else { assert.equal(result.status,0,result.stdout+result.stderr); assert.match(result.stdout,/PASS log katalog terlindungi, diagnosis dan sanitasi\./, result.stdout+result.stderr); assert.doesNotMatch(result.stderr,/FAIL:/); console.log(result.stdout.trim()); }
const api=fs.readFileSync('php-api/v1pedia_services.php','utf8');
assert.match(api,/\['ok' => true, 'services' => \$services\]/);
assert.match(api,/\['ok' => false, 'message' => 'Katalog tambahan belum tersedia\.'\]/);
assert.doesNotMatch(api,/echo json_encode\([^;]*getMessage\(/);
const dir='scripts/.v1pedia-guard-test';
fs.mkdirSync(dir,{recursive:true});
try {
  for (const f of ['v1pedia_catalogue_log.php','v1pedia_lib.php','v1pedia_services.php']) fs.copyFileSync(`php-api/${f}`,`${dir}/${f}`);
  fs.writeFileSync(`${dir}/request.php`,"<?php $_SERVER['REQUEST_METHOD']='POST'; ob_start(); require __DIR__.'/v1pedia_services.php'; $json=ob_get_clean(); echo http_response_code().' '.$json;");
  const make=spawnSync(process.env.PHP_TEST_BIN || 'php',[`${dir}/request.php`],{encoding:'utf8'});
  if (make.error?.code !== 'ENOENT') {
    assert.match(make.stdout,/503 .*Katalog tambahan belum tersedia/,make.stdout+make.stderr);
    assert.match(fs.readFileSync(`${dir}/v1pedia_catalogue_debug.php`,'utf8'),/\"konfigurasi\":\"file_tidak_ada\"/);
    const get=spawnSync(process.env.PHP_TEST_BIN || 'php',[`${dir}/v1pedia_catalogue_debug.php`],{encoding:'utf8'});
    assert.equal(get.stdout,'','log tidak boleh tercetak ketika dieksekusi PHP');
  }
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
console.log('PASS parser, guard PHP dan kontrak UI tidak berubah.');
