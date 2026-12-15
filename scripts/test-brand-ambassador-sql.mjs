// Uji sintaks/query InnoDB dengan MariaDB WASM opsional, bukan hosting/MySQL live.
// BA_MARIADB_MODULE=/path/to/lite4mariadb/dist/index.mjs node scripts/test-brand-ambassador-sql.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

if (!process.env.BA_MARIADB_MODULE) {
  console.log('SKIP MariaDB: set BA_MARIADB_MODULE untuk menjalankan uji SQL.');
} else {
  const { Lite4MariaDB } = await import(pathToFileURL(process.env.BA_MARIADB_MODULE).href);
  const db = await Lite4MariaDB.create();
  const lib = readFileSync('php-api/brand_ambassador_lib.php','utf8');
  const actions = readFileSync('php-api/brand_ambassador_actions.php','utf8');
  // Ambil SQL aktual dari sumber PHP, bukan salinan yang bisa menyimpang.
  function sql(source, fragment) {
    const double = [...source.matchAll(/"([^"\n]*(?:\n[^"\n]*)*)"/g)].map(m=>m[1]);
    const single = [...source.matchAll(/'([^'\n]*(?:\n[^'\n]*)*)'/g)].map(m=>m[1]);
    const found = [...double,...single].filter(s=>s.includes(fragment));
    assert.equal(found.length,1,`query unik: ${fragment}`);
    return found[0].replaceAll('$offset','0').replaceAll('$mo','0').replaceAll('$wo','0');
  }
  try {
    db.exec('CREATE TABLE users (id INT PRIMARY KEY, name VARCHAR(80), email VARCHAR(120), role VARCHAR(32) NOT NULL) ENGINE=InnoDB');
    db.exec('CREATE TABLE riwayat_pesanan (id BIGINT PRIMARY KEY, status VARCHAR(16), price DECIMAL(15,2), service_name VARCHAR(255), created_at DATETIME(6)) ENGINE=InnoDB');
    db.execMulti(readFileSync('php-api/brand_ambassador.sql','utf8'));
    db.execMulti(readFileSync('php-api/brand_ambassador.sql','utf8'));
    db.exec("INSERT INTO users VALUES (1,'Admin','admin@example.test','admin'),(2,'Satu','satu@example.test','brand_ambassador'),(3,'Dua','dua@example.test','brand_ambassador'),(4,'Lain','lain@example.test','user')");
    db.exec("INSERT INTO ba_memberships (user_id,joined_at) VALUES (2,NOW(6)),(3,NOW(6))");
    db.exec("INSERT INTO riwayat_pesanan VALUES (10,'pending',10000.01,'Layanan SMM',NOW(6)),(20,'pending',10000.00,'OTP Child',NOW(6))");
    db.exec('START TRANSACTION');
    assert.equal(db.query(sql(lib,'SELECT id FROM ba_mutex WHERE id=1 FOR UPDATE'))[0].id,1);
    const create = sql(lib,'INSERT INTO ba_orders (history_id, order_type, is_root');
    assert.equal(db.exec(create,['smm',1,10]).affected,1);
    assert.equal(db.exec(create,['otp',0,20]).affected,1);
    db.exec('COMMIT');
    const order=db.query(sql(lib,'SELECT id, order_type, is_root, price, status, revision FROM ba_orders'),[10])[0];
    assert.equal(order.order_type,'smm'); assert.equal(String(order.price),'10000.01');
    const credit=sql(lib,'INSERT INTO ba_commission_ledger (ba_order_id,membership_id,user_id,revision,amount,created_at) SELECT');
    db.exec('START TRANSACTION');
    db.query(sql(lib,'SELECT id FROM ba_mutex WHERE id=1 FOR UPDATE'));
    db.exec("UPDATE riwayat_pesanan SET status='selesai' WHERE id=10");
    assert.equal(db.exec(credit,[order.id,1,'100.0001']).affected,2);
    assert.equal(db.exec(sql(lib,'UPDATE ba_orders SET status=?, revision=?'),['selesai',1,order.id,0]).affected,1);
    db.exec('COMMIT');
    const earned=sql(lib,'SELECT COALESCE(SUM(amount),0) AS earned');
    assert.equal(String(db.query(earned,[2])[0].earned),'100.0001');
    const dashboard=sql(actions,'SELECT o.ordered_at, o.service_name, o.price, SUM(l.amount) AS commission');
    const rows=db.query(dashboard,[2]);
    assert.equal(rows.length,1); assert.equal(rows[0].service_name,'Layanan SMM'); assert.equal(String(rows[0].commission),'100.0001');
    const members=sql(actions,'SELECT u.id, u.name, u.email, m.joined_at,');
    assert.equal(db.query(members).length,2);
    db.exec('START TRANSACTION');
    db.query(sql(lib,'SELECT id FROM ba_mutex WHERE id=1 FOR UPDATE'));
    const totals=db.query(sql(lib,'SELECT membership_id, user_id, SUM(amount) AS amount'),[order.id]);
    assert.equal(totals.length,2);
    const reversal=sql(lib,'INSERT INTO ba_commission_ledger (ba_order_id,membership_id,user_id,revision,amount,created_at) VALUES');
    for (const r of totals) db.exec(reversal,[order.id,r.membership_id,r.user_id,2,`-${r.amount}`]);
    db.exec('ROLLBACK');
    assert.equal(String(db.query(earned,[2])[0].earned),'100.0001','rollback tidak mengubah komisi');
    db.exec('START TRANSACTION');
    for (const r of totals) db.exec(reversal,[order.id,r.membership_id,r.user_id,2,`-${r.amount}`]);
    db.exec('COMMIT');
    assert.equal(Number(db.query(earned,[2])[0].earned),0,'pembalikan komisi');
    assert.equal(db.query(dashboard,[2]).length,0,'komisi yang dibalik tidak tampil');
    assert.throws(()=>db.exec(reversal,[order.id,totals[0].membership_id,totals[0].user_id,2,'-100.0001']),'kunci unik mencegah entri ganda');
    const withdraw=sql(lib,'INSERT INTO ba_withdrawals (user_id, account_number, request_key');
    db.exec(withdraw,[2,'081234567890','a'.repeat(32),'5000']);
    assert.throws(()=>db.exec(withdraw,[2,'081234567890','a'.repeat(32),'5000']),'kunci retry unik');
    const bal=sql(lib,"SELECT COALESCE(SUM(CASE WHEN status='sukses'");
    const wd=db.query(bal,[2])[0]; assert.equal(Number(wd.reserved),5000); assert.equal(Number(wd.paid),0);
    const requests=sql(actions,'SELECT w.id,w.user_id,u.name,u.email,w.account_number');
    assert.equal(db.query(requests)[0].status,'proses');
    assert.equal(db.exec(sql(lib,"UPDATE ba_withdrawals SET status='sukses'"),[1,1]).affected,1);
    assert.equal(db.exec(sql(lib,"UPDATE ba_withdrawals SET status='sukses'"),[1,1]).affected,0,'status sukses idempoten');
    console.log('PASS SQL skema, transaksi, ledger dan withdraw pada MariaDB 13 WASM (bukan hosting).');
  } finally { await db.close(); }
}
