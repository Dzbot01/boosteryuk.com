<?php
/** Uji alur isolasi dengan stub DB; bukan pengganti uji InnoDB/balapan nyata. */
if (!defined('MYSQLI_ASSOC')) define('MYSQLI_ASSOC', 1);
require __DIR__ . '/../php-api/brand_ambassador_actions.php';

class BaResult {
    private $rows; function __construct($rows) { $this->rows = $rows; }
    function fetch_assoc() { return array_shift($this->rows); }
    function fetch_all($mode) { return $this->rows; }
}
class BaConnection {
    public $users = [1 => 'admin', 2 => 'user', 3 => 'user'];
    public $members = [], $withdrawals = [], $ledger = [], $insert_id = 0, $backup, $coerce = false, $locked = false, $schemaOk = true, $roleType = 'varchar(32)';
    function begin_transaction() { $this->backup = serialize([$this->users, $this->members, $this->withdrawals, $this->insert_id]); $this->locked = false; return true; }
    function commit() { $this->backup = null; $this->locked = false; return true; }
    function rollback() { [$this->users, $this->members, $this->withdrawals, $this->insert_id] = unserialize($this->backup); $this->locked = false; return true; }
    function prepare($sql) { return new BaStatement($this, $sql); }
}
class BaStatement {
    public $affected_rows = 0, $rows = [], $p = [];
    private $db, $sql;
    function __construct($db, $sql) { $this->db = $db; $this->sql = $sql; }
    function bind_param($types, ...$p) { $this->p = $p; return true; }
    function close() { }
    function get_result() { return new BaResult($this->rows); }
    function execute() {
        $d = $this->db; $s = $this->sql; $p = $this->p;
        if (str_starts_with($s, 'SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES')) {
            foreach (['users','riwayat_pesanan','ba_mutex','ba_memberships','ba_orders','ba_commission_ledger','ba_withdrawals'] as $name) $this->rows[] = ['TABLE_NAME'=>$name, 'ENGINE'=>!$d->schemaOk && $name === 'users' ? 'MyISAM' : 'InnoDB'];
            return true;
        }
        if (str_starts_with($s, 'SHOW COLUMNS FROM users')) { $this->rows = [['Type'=>$d->roleType]]; return true; }
        if ($s === 'SELECT id FROM ba_mutex WHERE id=1 FOR UPDATE') { $d->locked = true; $this->rows = [['id'=>1]]; return true; }
        if (!$d->locked) throw new RuntimeException('Query tanpa kunci.');
        if (str_starts_with($s, 'SELECT role FROM users')) { if (isset($d->users[$p[0]])) $this->rows = [['role'=>$d->users[$p[0]]]]; }
        elseif (str_starts_with($s, 'SELECT id FROM ba_memberships')) {
            foreach ($d->members as $id=>$m) if ($m['user_id'] === $p[0] && !$m['ended']) $this->rows[] = ['id'=>$id];
        } elseif (str_starts_with($s, 'UPDATE users SET role=')) { $d->users[$p[1]] = $d->coerce ? '' : $p[0]; $this->affected_rows = 1; }
        elseif (str_starts_with($s, 'UPDATE ba_memberships SET ended_at=')) { if (isset($d->members[$p[0]]) && !$d->members[$p[0]]['ended']) { $d->members[$p[0]]['ended'] = true; $this->affected_rows = 1; } }
        elseif (str_starts_with($s, 'INSERT INTO ba_memberships')) { $d->members[count($d->members)+1] = ['user_id'=>$p[0], 'ended'=>false]; $this->affected_rows = 1; }
        elseif (str_starts_with($s, 'SELECT COALESCE(SUM(amount),0) AS earned')) { $this->rows = [['earned'=>$d->ledger[$p[0]] ?? '0.0000']]; }
        elseif (str_starts_with($s, 'SELECT COALESCE(SUM(CASE WHEN status=')) {
            $paid=0; $reserved=0; $invalid=0;
            foreach ($d->withdrawals as $w) if ($w['user_id'] === $p[0]) {
                if ($w['status'] === 'sukses') $paid += (int)$w['amount'];
                elseif ($w['status'] === 'proses') $reserved += (int)$w['amount'];
                else $invalid++;
            }
            $this->rows = [['paid'=>(string)$paid,'reserved'=>(string)$reserved,'invalid'=>$invalid]];
        } elseif (str_starts_with($s, 'SELECT o.ordered_at')) {
            $this->rows = [['ordered_at'=>'2026-12-01 08:00:00','service_name'=>'SMM','price'=>'10000.00','commission'=>'100.0000','target'=>'rahasia','user_id'=>999]];
        } elseif (str_starts_with($s, 'SELECT u.id, u.name, u.email, m.joined_at,')) {
            $this->rows = [['id'=>2,'name'=>'Ambassador','email'=>'a@example.test','joined_at'=>'2026-12-01 00:00:00','income'=>'12000.1234','balance'=>'rahasia']];
        } elseif (str_starts_with($s, 'SELECT w.id,w.user_id,u.name,u.email')) {
            foreach ($d->withdrawals as $w) $this->rows[] = $w + ['name'=>'Ambassador','email'=>'a@example.test','created_at'=>'2026-12-01 00:00:00','completed_at'=>null,'request_key'=>'rahasia','role'=>$d->users[$w['user_id']],'active_periods'=>1,'earned'=>$d->ledger[$w['user_id']] ?? '0.0000','committed'=>$w['amount'],'invalid_count'=>0];
        } elseif (str_starts_with($s, 'SELECT id, account_number, amount FROM ba_withdrawals')) {
            foreach ($d->withdrawals as $w) if ($w['user_id'] === $p[0] && $w['request_key'] === $p[1]) $this->rows[] = $w;
        } elseif (str_starts_with($s, "SELECT id FROM ba_withdrawals WHERE user_id=")) {
            foreach ($d->withdrawals as $w) if ($w['user_id'] === $p[0] && $w['status'] === 'proses') { $this->rows[] = ['id'=>$w['id']]; break; }
        } elseif (str_starts_with($s, 'INSERT INTO ba_withdrawals')) {
            $d->insert_id++; $d->withdrawals[$d->insert_id] = ['id'=>$d->insert_id, 'user_id'=>$p[0], 'account_number'=>$p[1], 'request_key'=>$p[2], 'amount'=>$p[3], 'status'=>'proses']; $this->affected_rows=1;
        } elseif (str_starts_with($s, 'SELECT id, user_id, status FROM ba_withdrawals')) { if (isset($d->withdrawals[$p[0]])) $this->rows = [$d->withdrawals[$p[0]]]; }
        elseif (str_starts_with($s, 'UPDATE ba_withdrawals SET status=')) { if (($d->withdrawals[$p[1]]['status'] ?? '') === 'proses') { $d->withdrawals[$p[1]]['status']='sukses'; $this->affected_rows=1; } }
        else throw new RuntimeException('SQL belum disimulasikan: ' . $s);
        return true;
    }
}
function eq($expected, $actual, $message) { if ($expected !== $actual) throw new RuntimeException($message . ': ' . var_export($actual, true)); }
function rejected($fn, $message) { try { $fn(); } catch (DomainException | InvalidArgumentException | RuntimeException $e) { return; } throw new RuntimeException($message); }
eq(true, ba_role_type_supported('varchar(16)'), 'varchar cukup panjang');
eq(true, ba_role_type_supported("enum('user','admin','brand_ambassador')"), 'enum berisi semua role');
eq(false, ba_role_type_supported('varchar(15)'), 'varchar terlalu pendek');
eq(false, ba_role_type_supported("enum('user','admin')"), 'enum belum memiliki ambassador');
eq(false, ba_role_type_supported('text'), 'tipe tidak diverifikasi ditolak');
$db = new BaConnection();
ba_assert_schema_ready($db);
$db->schemaOk = false;
rejected(fn()=>ba_assert_schema_ready($db), 'tabel non-InnoDB ditolak');
$db->schemaOk = true; $db->roleType = 'varchar(15)';
rejected(fn()=>ba_assert_schema_ready($db), 'role terlalu pendek ditolak');
$db->roleType = 'varchar(32)';
rejected(fn()=>ba_change_role($db, 3, 2, 'brand_ambassador'), 'non-admin mengubah role');
rejected(fn()=>ba_change_role($db, 1, 1, 'user'), 'admin menghapus role sendiri');
$db->coerce = true;
rejected(fn()=>ba_change_role($db, 1, 2, 'brand_ambassador'), 'kolom enum tidak mendukung');
eq('user', $db->users[2], 'rollback role gagal');
$db->coerce = false;
rejected(fn()=>ba_transaction($db, function () use ($db) {
    ba_change_role_locked($db, 1, 2, 'brand_ambassador');
    // Simulasi update nama/email dalam request yang sama gagal.
    throw new RuntimeException('Gagal memperbarui data user.');
}), 'gagal simpan gabungan harus rollback');
eq('user', $db->users[2], 'role gabungan di-rollback');
eq(0, count($db->members), 'periode gabungan di-rollback');
eq(true, ba_change_role($db, 1, 2, 'brand_ambassador'), 'buka periode');
eq(false, ba_change_role($db, 1, 2, 'brand_ambassador'), 'pengulangan role');
eq(1, count($db->members), 'tidak ada periode ganda');
$db->ledger[2] = '12000.1234';
$dashboard = ba_dispatch($db, 2, 'dashboard', ['page'=>1]);
eq(['date','service_name','price','commission'], array_keys($dashboard['transactions'][0]), 'data user lain tidak bocor');
eq('12000.1234', $dashboard['income'], 'pendapatan decimal tepat');
eq('12000', $dashboard['available'], 'saldo untuk withdraw');
rejected(fn()=>ba_dispatch($db, 3, 'dashboard', []), 'non-ambassador tidak boleh melihat transaksi');
rejected(fn()=>ba_dispatch($db, 3, 'admin_dashboard', []), 'non-admin tidak boleh melihat admin');
rejected(fn()=>ba_dispatch($db, 2, 'dashboard', ['page'=>'1e3']), 'halaman tidak valid');
$key1 = str_repeat('a', 32); $key2 = str_repeat('b', 32); $key3 = str_repeat('c', 32);
rejected(fn()=>ba_request_withdraw($db, 2, '081234567890', '4999', $key1), 'batas minimal');
rejected(fn()=>ba_request_withdraw($db, 2, '081234567890', '12001', $key1), 'saldo kurang');
rejected(fn()=>ba_request_withdraw($db, 2, '08123abc456', '5000', $key1), 'nomor tidak valid');
$id = ba_request_withdraw($db, 2, '+62 812-3456-7890', '5000', $key1);
eq('081234567890', $db->withdrawals[$id]['account_number'], 'nomor dinormalisasi');
eq($id, ba_request_withdraw($db, 2, '081234567890', '5000', $key1), 'retry idempoten');
rejected(fn()=>ba_request_withdraw($db, 2, '081234567890', '6000', $key1), 'kunci sama dengan nominal berbeda');
eq(1, count($db->withdrawals), 'retry tidak menggandakan request');
$admin = ba_dispatch($db, 1, 'admin_dashboard', []);
eq('Ambassador', $admin['members'][0]['name'], 'admin melihat ambassador');
eq('proses', $admin['withdrawals'][0]['status'], 'admin melihat withdraw');
eq(true, $admin['withdrawals'][0]['can_complete'], 'withdraw layak diproses');
eq(false, array_key_exists('request_key', $admin['withdrawals'][0]), 'kunci retry tidak dikirim ke admin');
rejected(fn()=>ba_request_withdraw($db, 2, '081234567890', '5000', $key2), 'dua request pending berbeda ditolak');
rejected(fn()=>ba_complete_withdraw($db, 3, $id), 'non-admin menyelesaikan');
eq(true, ba_complete_withdraw($db, 1, $id), 'selesaikan withdraw');
eq(false, ba_complete_withdraw($db, 1, $id), 'penyelesaian idempoten');
rejected(fn()=>ba_request_withdraw($db, 2, '081234567890', '8000', $key2), 'saldo setelah dibayar berkurang');
$second = ba_request_withdraw($db, 2, '081234567890', '7000', $key2);
eq(true, ba_change_role($db, 1, 2, 'user'), 'tutup periode');
$held = ba_dispatch($db, 1, 'admin_dashboard', []);
eq(false, $held['withdrawals'][1]['can_complete'], 'withdraw tercabut ditandai ditahan');
rejected(fn()=>ba_complete_withdraw($db, 1, $second), 'withdraw ditahan setelah role dicabut');
rejected(fn()=>ba_request_withdraw($db, 2, '081234567890', '5000', $key3), 'role dicabut tidak bisa withdraw');
eq(true, ba_change_role($db, 1, 2, 'brand_ambassador'), 'role diberikan lagi');
eq(2, count($db->members), 'periode baru');
$db->ledger[2] = '11000.1234';
rejected(fn()=>ba_complete_withdraw($db, 1, $second), 'pembalikan komisi menahan request');
$db->ledger[2] = '12000.1234';
eq(true, ba_complete_withdraw($db, 1, $second), 'withdraw dilanjutkan');
$db->ledger[2] = '1000.1234';
rejected(fn()=>ba_request_withdraw($db, 2, '081234567890', '5000', $key3), 'komisi yang dibalikkan menahan saldo');
echo "PASS role dan withdraw dengan stub DB (belum uji MySQL nyata)\n";
