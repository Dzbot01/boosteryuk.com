import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const php = process.env.PHP_TEST_BIN || 'php';
const dir = mkdtempSync(path.join(process.cwd(),'scripts/.squad-test-'));
try {
  let source = readFileSync('php-api/order.php','utf8').replace(/^<\?php/, '');
  for (const line of ["require 'config.php';", "require 'configdb.php';", "require_once __DIR__ . '/order_price.php';", "require_once __DIR__ . '/riwayat_schema.php';", "require_once __DIR__.'/v1pedia_lib.php';"]) {
    assert.ok(source.includes(line), line); source = source.replace(line, '');
  }
  source = source.replace('json_decode(file_get_contents("php://input"), true)', 'json_decode(base64_decode($input), true)');
  source = source.replace('echo $out;\nif (function_exists', 'echo $out; exit;\nif (function_exists');
  const prelude = String.raw`
$events=[]; $scenario=SCENARIO; $input=INPUT;
register_shutdown_function(function() use (&$events) { echo "\n--EVENTS--".json_encode($events); });
class ResultStub { public $rows; function __construct($rows) {$this->rows=$rows;} function fetch_assoc(){return array_shift($this->rows) ?: null;} }
class StatementStub {
 public $sql,$params=[],$affected_rows=0;
 function __construct($sql){$this->sql=$sql;}
 function bind_param($types, &...$values){$this->params=&$values;return true;}
 function execute(){global $scenario,$events,$conn;
  if (strpos($this->sql,'UPDATE users SET balance = balance -')!==false){$events[]='debit';$this->affected_rows=1;}
  if (strpos($this->sql,'INSERT INTO riwayat_pesanan')!==false){$events[]='insert'; if($scenario==='insert_fail')throw new RuntimeException('test'); $events[]=['detail'=>end($this->params),'target'=>$this->params[6]];$conn->insert_id=4;}
  if (strpos($this->sql,'UPDATE riwayat_pesanan SET order_id')!==false) {$events[]='update_id';$this->affected_rows=1;}
  return true;
 }
 function get_result(){
  if(strpos($this->sql,'FROM sessions')!==false)return new ResultStub([['id'=>8,'balance'=>50000,'name'=>'User','email'=>'user@example.test']]);
  if(strpos($this->sql,'SELECT balance FROM users')!==false)return new ResultStub([['balance'=>40000]]);
  return new ResultStub([]);
 }
 function close(){}
}
class ConnectionStub {
 public $insert_id=0;
 function query($q){global $scenario;
  if(strpos($q,"LIKE 'detail'")!==false)return new ResultStub($scenario==='no_detail'?[]:[['Type'=>'text']]);
  if(strpos($q,'information_schema.TABLES')!==false)return new ResultStub([['ENGINE'=>'InnoDB','TABLE_NAME'=>'users'],['ENGINE'=>'InnoDB','TABLE_NAME'=>'riwayat_pesanan']]);
  return new ResultStub([]);
 }
 function prepare($sql){return new StatementStub($sql);}
 function begin_transaction(){global $events;$events[]='begin';return true;}
 function commit(){global $events;$events[]='commit';return true;}
 function rollback(){global $events;$events[]='rollback';return true;}
}
$conn=new ConnectionStub(); $API_ID=1; $API_KEY='test'; $BASE_URL='test';
function bk_order_price($conn,$uid,$service,$qty,$id,$key,$url,$server){global $scenario;if($scenario==='invalid_service')throw new RuntimeException('invalid');return ['price'=>10000,'base'=>null,'tenant'=>null,'unknown'=>false];}
function riwayat_ensure_columns($conn){return true;}
function riwayat_target_width($conn){global $scenario;return $scenario==='no_target'?0:2048;}
function v1_call($path,$fields){global $events,$scenario;$events[]=['provider'=>$fields];if($scenario==='ambiguous')throw new RuntimeException('timeout');return ['id'=>123];}
`;
  const base = {server:1,service:'V1:17',serviceName:'Squad',token:'test',link:'target',quantity:10,price:10000,squadName:'Tim Hebat'};
  for (const scenario of ['success','unicode','ambiguous','insert_fail','no_detail','no_target','invalid_service','missing_name','bad_name','too_long']) {
    const body={...base};if(scenario==='missing_name')delete body.squadName;if(scenario==='bad_name')body.squadName='Test\nName';if(scenario==='too_long')body.squadName='A'.repeat(101);if(scenario==='unicode')body.squadName='Tim 🚀';
    const script = '<?php\n'+prelude.replace('SCENARIO',JSON.stringify(scenario)).replace('INPUT',JSON.stringify(Buffer.from(JSON.stringify(body)).toString('base64'))) + source;
    const file=path.join(dir,scenario+'.php');writeFileSync(file,script);
    const result=spawnSync(php,[file],{encoding:'utf8'});
    if(result.error?.code==='ENOENT'){console.log('SKIP uji runtime PHP: PHP_TEST_BIN tidak tersedia.'); process.exit(0);}
    assert.equal(result.status,0,result.stderr+result.stdout);
    const [out,debug]=result.stdout.split('\n--EVENTS--');assert.ok(debug, result.stdout+result.stderr);
    const response=JSON.parse(out), events=JSON.parse(debug);
    const provider=events.find(x=>typeof x==='object' && x.provider);
    if(['success','unicode','ambiguous'].includes(scenario)) {
      assert.equal(response.ok,true,scenario);assert.deepEqual(provider.provider,{service:17,target:'target',quantity:10});
      assert.ok(events.indexOf('commit') < events.indexOf(provider));
      const saved=events.find(x=>typeof x==='object' && x.detail);assert.equal(JSON.parse(saved.detail).squad_name,body.squadName);assert.equal(saved.target,'target');
      if(scenario==='ambiguous')assert.match(response.orderId,/^V1-PENDING-/);
    } else {
      assert.equal(response.ok,false,scenario);assert.equal(provider,undefined,scenario);
      assert.ok(!events.includes('commit'),scenario);
      if(scenario==='insert_fail')assert.ok(events.includes('rollback'));
      else assert.ok(!events.includes('debit'),scenario);
    }
  }
  console.log('PASS runtime mock: pencatatan sebelum provider, rollback, validasi dan hasil ambigu.');
} finally {rmSync(dir,{recursive:true,force:true});}
