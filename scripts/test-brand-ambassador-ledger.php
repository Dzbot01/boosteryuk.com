<?php
/** Uji idempotensi/pembalikan dengan stub; tidak menggantikan MySQL bersamaan. */
if (!defined('MYSQLI_ASSOC')) define('MYSQLI_ASSOC', 1);
require __DIR__ . '/../php-api/brand_ambassador_lib.php';
class LedgerResult {
    private $rows; function __construct($rows) { $this->rows = $rows; }
    function fetch_assoc() { return array_shift($this->rows); }
    function fetch_all($mode) { return $this->rows; }
}
class LedgerDB {
    public $history = [], $orders = [], $entries = [], $members = [], $backup, $locked = false;
    function begin_transaction() { $this->backup = serialize([$this->history,$this->orders,$this->entries,$this->members]); $this->locked = false; return true; }
    function commit() { $this->backup = null; $this->locked = false; return true; }
    function rollback() { [$this->history,$this->orders,$this->entries,$this->members] = unserialize($this->backup); $this->locked = false; return true; }
    function prepare($sql) { return new LedgerStmt($this,$sql); }
}
class LedgerStmt {
    public $affected_rows=0, $rows=[], $p=[]; private $db, $sql;
    function __construct($db,$sql) { $this->db=$db; $this->sql=$sql; }
    function bind_param($types,...$p) { $this->p=$p; return true; }
    function close() { }
    function get_result() { return new LedgerResult($this->rows); }
    function execute() {
        $d=$this->db; $s=$this->sql; $p=$this->p;
        if ($s === 'SELECT id FROM ba_mutex WHERE id=1 FOR UPDATE') { $d->locked=true; $this->rows=[['id'=>1]]; return true; }
        if (!$d->locked) throw new RuntimeException('Query tanpa kunci.');
        if (str_starts_with($s,'SELECT id, order_type, is_root FROM ba_orders') || str_starts_with($s,'SELECT id, order_type, is_root, price, status, revision FROM ba_orders')) {
            if (isset($d->orders[$p[0]])) $this->rows=[$d->orders[$p[0]]];
        } elseif (str_starts_with($s,'SELECT id, status FROM riwayat_pesanan')) {
            if (isset($d->history[$p[0]])) $this->rows=[['id'=>$p[0],'status'=>$d->history[$p[0]]['status']]];
        } elseif (str_starts_with($s,'INSERT INTO ba_orders')) {
            $id=$p[2]; $h=$d->history[$id];
            $d->orders[$id]=['id'=>$id,'order_type'=>$p[0],'is_root'=>$p[1],'price'=>$h['price'],'status'=>'pending','revision'=>0]; $this->affected_rows=1;
        } elseif (str_starts_with($s,'INSERT INTO ba_commission_ledger') && str_contains($s,' SELECT ')) {
            foreach ($d->members as $membership=>$m) if ($m['active'] && $m['role']==='brand_ambassador') {
                $d->entries[]=['order'=>$p[0],'member'=>$membership,'user'=>$m['user'],'revision'=>$p[1],'amount'=>$p[2]];
            }
        } elseif (str_starts_with($s,'SELECT membership_id, user_id, SUM(amount)')) {
            $totals=[];
            foreach ($d->entries as $e) if ($e['order']===$p[0]) {
                $k=$e['member'].':'.$e['user'];
                if (!isset($totals[$k])) $totals[$k]=['membership_id'=>$e['member'],'user_id'=>$e['user'],'units'=>0];
                $totals[$k]['units']+=ba_decimal_units($e['amount']);
            }
            foreach ($totals as $v) $this->rows[]=['membership_id'=>$v['membership_id'],'user_id'=>$v['user_id'],'amount'=>ba_units_decimal($v['units'])];
        } elseif (str_starts_with($s,'INSERT INTO ba_commission_ledger') && str_contains($s,' VALUES ')) {
            $d->entries[]=['order'=>$p[0],'member'=>$p[1],'user'=>$p[2],'revision'=>$p[3],'amount'=>$p[4]];
        } elseif (str_starts_with($s,'UPDATE ba_orders SET status=')) {
            if (isset($d->orders[$p[2]]) && $d->orders[$p[2]]['revision']===$p[3]) { $d->orders[$p[2]]['status']=$p[0]; $d->orders[$p[2]]['revision']=$p[1]; $this->affected_rows=1; }
        } else throw new RuntimeException('SQL belum disimulasikan: '.$s);
        return true;
    }
}
function equalValue($a,$b,$m) { if ($a!==$b) throw new RuntimeException($m.': '.var_export($b,true)); }
function bad($fn,$m) { try { $fn(); } catch (InvalidArgumentException | RuntimeException $e) { return; } throw new RuntimeException($m); }
function net($db,$user) { $n=0; foreach ($db->entries as $e) if ($e['user']===$user) $n+=ba_decimal_units($e['amount']); return $n; }
$db=new LedgerDB();
$db->members=[11=>['user'=>1,'active'=>true,'role'=>'brand_ambassador'], 12=>['user'=>2,'active'=>true,'role'=>'brand_ambassador'], 13=>['user'=>3,'active'=>false,'role'=>'user']];
$db->history[10]=['status'=>'pending','price'=>'10000.00'];
ba_transaction($db,fn()=>ba_register_order_locked($db,10,'smm',true));
equalValue(0,count($db->entries),'pending tidak menghasilkan komisi');
ba_transaction($db,function()use($db){ $db->history[10]['status']='selesai'; ba_sync_order_locked($db,10); });
equalValue(1000000,net($db,1),'komisi ambassador pertama');
equalValue(1000000,net($db,2),'komisi ambassador kedua');
equalValue(0,net($db,3),'role tidak aktif');
equalValue(false,ba_transaction($db,fn()=>ba_sync_order_locked($db,10)),'retry idempoten');
equalValue(false,ba_transaction($db,fn()=>ba_register_order_locked($db,10,'smm',true)),'registrasi ulang idempoten');
equalValue(2,count($db->entries),'retry tidak menggandakan komisi');
$db->members[11]['active']=false;
ba_transaction($db,function()use($db){ $db->history[10]['status']='batal'; ba_sync_order_locked($db,10); });
equalValue(0,net($db,1),'komisi ambassador yang dicabut tetap dibalik');
equalValue(0,net($db,2),'komisi kedua dibalik');
$db->members[13]=['user'=>3,'active'=>true,'role'=>'brand_ambassador'];
ba_transaction($db,function()use($db){ $db->history[10]['status']='selesai'; ba_sync_order_locked($db,10); });
equalValue(0,net($db,1),'role sudah dicabut tidak dapat komisi baru');
equalValue(1000000,net($db,2),'komisi kembali saat sukses');
equalValue(1000000,net($db,3),'ambassador aktif saat sukses');
$db->history[20]=['status'=>'selesai','price'=>'10000.00'];
ba_transaction($db,fn()=>ba_register_order_locked($db,20,'otp',false));
equalValue(1000000,net($db,2),'child panel tidak menambah komisi');
ba_transaction($db,function()use($db){ $db->history[20]['status']='batal'; ba_sync_order_locked($db,20); });
equalValue(1000000,net($db,2),'child panel batal tidak membalik komisi root');
bad(fn()=>ba_transaction($db,fn()=>ba_register_order_locked($db,20,'otp',true)),'asal tidak boleh berubah');
bad(fn()=>ba_transaction($db,fn()=>ba_register_order_locked($db,20,'deposit',false)),'deposit tidak termasuk');
equalValue(false,ba_transaction($db,fn()=>ba_sync_order_locked($db,999)),'riwayat tanpa penanda diabaikan');
$count=count($db->entries);
bad(fn()=>ba_transaction($db,function()use($db){ $db->history[10]['status']='tidak-dikenal'; ba_sync_order_locked($db,10); }),'status tak dikenal ditolak');
equalValue('selesai',$db->history[10]['status'],'status di-rollback');
equalValue($count,count($db->entries),'ledger di-rollback');
echo "PASS ledger komisi dengan stub DB (belum uji MySQL nyata)\n";
