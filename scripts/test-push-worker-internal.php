<?php
// Uji cabang internal PHP pada runtime tanpa database produksi.
$source = file_get_contents(__DIR__.'/../php-api/push.php');
$keyStart = strpos($source, 'function push_worker_key()');
$keyEnd = strpos($source, 'set_exception_handler(', $keyStart);
$actionStart = strpos($source, "if (\$action === 'worker_prepare' || \$action === 'worker_cleanup')");
$actionEnd = strpos($source, "if (\$action !== 'send')", $actionStart);
if ($keyStart === false || $keyEnd === false || $actionStart === false || $actionEnd === false) throw new Exception('Cabang pengujian tidak ditemukan');
if (strpos($source, 'cp_require_admin(') > $actionStart) throw new Exception('Pemeriksaan admin harus sebelum aksi internal');
eval(substr($source, $keyStart, $keyEnd - $keyStart));
class PushResult extends Exception { public $data; public $status; function __construct($data, $status) { $this->data=$data; $this->status=$status; } }
function push_out($data, $status=200) { throw new PushResult($data,$status); }
class TestResult { private $rows; function __construct($rows) { $this->rows=$rows; } function fetch_assoc() { return array_shift($this->rows) ?: null; } }
class TestStatement { function get_result() { return new TestResult([['id'=>7,'fcm_token'=>str_repeat('t',30),'token_hash'=>str_repeat('b',64)]]); } function close() {} }
$GLOBALS['testQueries'] = [];
function cp_q($conn, $sql, $types='', ...$params) { $GLOBALS['testQueries'][]=[$sql,$types,$params]; return new TestStatement(); }
function check_push($condition, $message) { if (!$condition) throw new Exception($message); }
function run_internal($action, $in, $header) {
    global $source, $actionStart, $actionEnd;
    $conn = null; $_SERVER['HTTP_X_PUSH_GATEWAY_KEY'] = $header; $GLOBALS['testQueries'] = [];
    try { eval(substr($source, $actionStart, $actionEnd - $actionStart)); }
    catch (PushResult $r) { return [$r->status, $r->data, $GLOBALS['testQueries']]; }
    throw new Exception('Cabang tidak mengeluarkan respons');
}
$key = str_repeat('a',64); putenv('PUSH_WORKER_KEY='.$key);
[$status,$data,$queries]=run_internal('worker_prepare',['ids'=>[7]],'');
check_push($status===403 && !$queries && empty($data['devices']), 'Tanpa key harus ditolak sebelum query perangkat');
[$status,$data,$queries]=run_internal('worker_prepare',['ids'=>[7]],str_repeat('c',64));
check_push($status===403 && !$queries && empty($data['devices']), 'Key salah harus ditolak');
[$status,$data,$queries]=run_internal('worker_prepare',['ids'=>[7]],$key);
check_push($status===200 && $data['devices'][0]['id']===7 && $queries[0][2]===[7], 'Prepare dengan key valid harus mengambil perangkat yang diminta');
[$status,$data,$queries]=run_internal('worker_prepare',['ids'=>[1,2,3,4,5,6]],$key);
check_push($status===400 && !$queries, 'Batch lebih dari lima harus ditolak');
[$status,$data,$queries]=run_internal('worker_cleanup',['invalid'=>[['id'=>7,'hash'=>str_repeat('b',64)]]],$key);
check_push($status===200 && count($queries)===1 && strpos($queries[0][0], 'id=? AND token_hash=?')!==false && $queries[0][2]===[7,str_repeat('b',64)], 'Cleanup harus memakai ID dan hash untuk melindungi token baru');
[$status,$data,$queries]=run_internal('worker_cleanup',['invalid'=>[['id'=>7,'hash'=>'salah']]],$key);
check_push($status===400 && !$queries, 'Hash cleanup tidak valid harus ditolak');
putenv('PUSH_WORKER_KEY=tidak-valid');
[$status,$data,$queries]=run_internal('worker_prepare',['ids'=>[7]],$key);
check_push($status===503 && !$queries, 'Konfigurasi key tidak valid harus gagal tertutup');
echo "PASS: key internal PHP, batch, pencegahan kebocoran dan cleanup ID/hash.\n";
