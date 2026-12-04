<?php
// Uji fungsi skema dengan koneksi palsu, tanpa menghubungi Google/database.
$in = []; $_GET = []; $events = []; $tables = []; $mode = '';
function q_exec($db, $sql, $params = []) {
    global $events, $tables, $mode;
    $events[] = $sql;
    $table = str_contains($sql, 'google_oauth_states') ? 'states' : 'grants';
    if (str_starts_with($sql, 'SELECT')) {
        if ($mode === 'column') throw new Exception('rahasia-uji', 1054);
        if (empty($tables[$table])) throw new Exception('rahasia-uji', 1146);
    }
    if (str_starts_with($sql, 'CREATE')) {
        if ($mode === 'no_create') throw new Exception('rahasia-uji', 1142);
        $tables[$table] = true;
    }
}
require __DIR__ . '/../php-api/google_oauth_flow.php';
function check($ok, $description) { if (!$ok) { fwrite(STDERR, "FAIL $description\n"); exit(1); } }
$tables = ['states'=>true,'grants'=>true]; oauth_schema(null);
check(count(array_filter($events, fn($q)=>str_starts_with($q,'CREATE'))) === 0, 'tabel ada tanpa hak CREATE');
check(count(array_filter($events, fn($q)=>str_starts_with($q,'DELETE'))) === 2, 'pembersihan tetap dijalankan');
$events = []; $tables = ['states'=>false,'grants'=>true]; oauth_schema(null);
check(count(array_filter($events, fn($q)=>str_starts_with($q,'CREATE'))) === 1, 'tabel hilang dibuat sekali');
$events = []; $tables = []; $mode='no_create';
try { oauth_schema(null); check(false,'CREATE ditolak harus gagal'); } catch (Exception $e) { check($e->getCode()===1142,'kode izin dipertahankan'); }
$events = []; $tables = ['states'=>true,'grants'=>true]; $mode='column';
try { oauth_schema(null); check(false,'kolom rusak harus gagal'); } catch (Exception $e) { check($e->getCode()===1054,'error kolom dipertahankan'); }
check(count(array_filter($events, fn($q)=>str_starts_with($q,'CREATE'))) === 0, 'jangan CREATE untuk error selain tabel hilang');
echo "PASS skema OAuth: tabel tersedia tanpa CREATE, migrasi tabel hilang, izin dan kolom gagal secara aman.\n";
