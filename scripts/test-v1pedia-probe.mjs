import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const parser = new (require('php-parser'))({parser:{php7:true}});
const source = fs.readFileSync('php-api/v1pedia_probe.php','utf8');
parser.parseCode(source); parser.parseCode(fs.readFileSync('php-api/v1pedia_probe_once.php','utf8'));
assert.match(source,/v1_call\('services', \[\], \$diagnostic\)/);
assert.match(source,/https:\/\/v1pedia\.com\/api\/services/);
assert.doesNotMatch(source,/v1_call\('(order|status|refill|status_refill)'/);
assert.match(source,/!\$armed/); assert.match(source,/@unlink\(\$flag\)/);
assert.match(source,/CURLOPT_SSL_VERIFYPEER => true/); assert.match(source,/CURLOPT_FOLLOWLOCATION => false/);
const dir='scripts/.v1pedia-probe-test'; const bin=process.env.PHP_TEST_BIN || 'php';
fs.mkdirSync(dir,{recursive:true});
try {
  for (const file of ['v1pedia_catalogue_log.php','v1pedia_lib.php','v1pedia_probe.php','v1pedia_probe_once.php']) fs.copyFileSync(`php-api/${file}`,`${dir}/${file}`);
  fs.writeFileSync(`${dir}/request.php`,"<?php $_SERVER['REQUEST_METHOD']='GET'; register_shutdown_function(function(){echo 'http='.http_response_code();}); require __DIR__.'/v1pedia_probe.php';");
  const run=()=>spawnSync(bin,[`${dir}/request.php`],{encoding:'utf8'});
  let r=run();
  if (r.error?.code === 'ENOENT') console.log('SKIP runtime PHP: PHP_TEST_BIN tidak tersedia.');
  else {
    assert.match(r.stdout,/http=204/,r.stdout+r.stderr); assert.ok(!fs.existsSync(`${dir}/v1pedia_probe_once.php`));
    let log=fs.readFileSync(`${dir}/v1pedia_catalogue_debug.php`,'utf8');
    assert.match(log,/"percobaan_format":"form"/); assert.match(log,/"percobaan_format":"json"/);
    assert.equal((log.match(/"konfigurasi":"file_tidak_ada"/g)||[]).length,2);
    r=run(); assert.match(r.stdout,/http=404/,r.stdout+r.stderr);
    assert.equal(fs.readFileSync(`${dir}/v1pedia_catalogue_debug.php`,'utf8'),log,'tanpa pemicu tidak ada percobaan baru');
    fs.writeFileSync(`${dir}/v1pedia_probe_once.php`,'bukan guard');
    r=run(); assert.match(r.stdout,/http=404/); assert.equal(fs.readFileSync(`${dir}/v1pedia_probe_once.php`,'utf8'),'bukan guard');
    fs.copyFileSync('php-api/v1pedia_probe_once.php',`${dir}/v1pedia_probe_once.php`);
    let mock=source.replace(/\bcurl_(init|setopt_array|exec|getinfo|errno|close)\s*\(/g,'fake_curl_$1(');
    fs.writeFileSync(`${dir}/v1pedia_probe.php`,mock);
    fs.writeFileSync(`${dir}/v1pedia_lib.php`, `<?php
class V1Reject extends RuntimeException {}
function v1_config() { return ['api_id'=>12,'api_key'=>'RAHASIA-UJI','secret_key'=>'RAHASIA-UJI-2']; }
function v1_call($path, $fields, &$d) { if ($path!=='services' || $fields!==[]) throw new Exception('jalur salah'); $d['http']=200; return []; }
function v1_parse_response($body,$status) { if ($status!==200) throw new Exception('gagal'); return json_decode($body,true)['data']; }
function v1_normalize_catalogue($rows) { return $rows; }
function fake_curl_init($url) { if ($url!=='https://v1pedia.com/api/services') throw new Exception('URL salah'); return 1; }
function fake_curl_setopt_array($ch,$options) { $body=json_decode($options[CURLOPT_POSTFIELDS],true); if (($body['api_key']??'')!=='RAHASIA-UJI' || $options[CURLOPT_SSL_VERIFYPEER]!==true || $options[CURLOPT_SSL_VERIFYHOST]!==2 || $options[CURLOPT_FOLLOWLOCATION]!==false || !in_array('Content-Type: application/json',$options[CURLOPT_HTTPHEADER],true)) throw new Exception('opsi salah'); }
function fake_curl_exec($ch) { return '{"response":true,"data":[]}'; }
function fake_curl_getinfo($ch,$option) { return 200; }
function fake_curl_errno($ch) { return 0; }
function fake_curl_close($ch) { }
`);
    r=run(); assert.match(r.stdout,/http=204/,r.stdout+r.stderr);
    log=fs.readFileSync(`${dir}/v1pedia_catalogue_debug.php`,'utf8');
    const records=log.split('\n').slice(1).filter(Boolean).map(JSON.parse);
    assert.equal(records.at(-2).percobaan_format,'form'); assert.equal(records.at(-2).tahap,'selesai');
    assert.equal(records.at(-1).percobaan_format,'json'); assert.equal(records.at(-1).tahap,'selesai'); assert.equal(records.at(-1).http,200);
    assert.doesNotMatch(log,/RAHASIA-UJI/,'kredensial tidak dicatat');
    console.log('PASS uji satu kali, tanpa pemicu, form/JSON mock, TLS dan sanitasi.');
  }
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
