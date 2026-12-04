import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), parser = new (require('php-parser'))({parser:{php7:true}});
const auth=fs.readFileSync('php-api/google_auth.php','utf8'), flow=fs.readFileSync('php-api/google_oauth_flow.php','utf8');
parser.parseCode(auth); parser.parseCode(flow);
assert.match(auth,/function google_log_failure/); assert.match(auth,/tahap=.*kode=/); assert.doesNotMatch(auth,/error_log\([^\n]*getMessage/);
assert.match(flow,/if \(\$code !== '1146' && \$code !== '42S02' && \$driverCode !== 1146\) throw \$e/);
assert.match(flow,/Database login Google belum siap/); assert.match(flow,/DELETE FROM google_oauth_states/); assert.match(flow,/DELETE FROM google_oauth_grants/);
const bin=process.env.PHP_TEST_BIN || 'php'; const run=spawnSync(bin,['scripts/test-google-oauth-schema.php'],{encoding:'utf8'});
if (run.error?.code==='ENOENT') console.log('SKIP runtime PHP: PHP_TEST_BIN tidak tersedia.');
else {assert.equal(run.status,0,run.stderr); console.log(run.stdout.trim());}
const index=fs.readFileSync('index.html','utf8');
assert.match(index,/href="\/branding\/child-favicon-legacy\.ico"/);
assert.deepEqual(fs.readFileSync('public/favicon.ico'),fs.readFileSync('public/branding/root-favicon-zigzag.ico'),'fallback browser sama dengan favicon root terbaru');
assert.notDeepEqual(fs.readFileSync('public/branding/child-favicon-legacy.ico'),fs.readFileSync('public/favicon.ico'),'favicon lama child tetap tersedia');
console.log('PASS parser, error sanitasi, fallback favicon root dan child.');
