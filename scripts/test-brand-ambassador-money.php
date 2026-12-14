<?php
require __DIR__ . '/../php-api/brand_ambassador_money.php';
function same($expected, $actual, $case) {
    if ($expected !== $actual) throw new RuntimeException($case . ': ' . var_export($actual, true));
}
function fails($fn, $case) {
    try { $fn(); } catch (InvalidArgumentException | OverflowException $e) { return; }
    throw new RuntimeException($case . ': seharusnya ditolak');
}
same(1000000, ba_commission_units('10000.00'), 'komisi 1 persen');
same(100001, ba_commission_units('1000.01'), 'presisi pecahan');
same(1, ba_commission_units('0.01'), 'satu sen');
same(123456, ba_decimal_units('12.3456'), 'decimal empat angka');
same(-123456, ba_decimal_units('-12.3456'), 'decimal negatif');
same('12.3456', ba_units_decimal(123456), 'format decimal');
same('-0.0001', ba_units_decimal(-1), 'format decimal negatif');
foreach (['1e3', '12.34567', ' 12', 12.5] as $invalid) fails(fn() => ba_decimal_units($invalid), 'decimal tidak valid');
same(999999999999999, ba_commission_units('9999999999999.99'), 'batas DECIMAL(15,2)');
foreach (['-1', '1.001', '1e4', '00', ' 100', '100.', '', 100.0] as $invalid) {
    fails(fn() => ba_commission_units($invalid), 'harga tidak valid');
}
same(50000000, ba_withdraw_units('5000'), 'minimal withdraw');
foreach (['4999', '5000.00', '-5000', '1e5', '0005000', 5000] as $invalid) {
    fails(fn() => ba_withdraw_units($invalid), 'withdraw tidak valid');
}
same(12500, ba_available_rupiah(200005000, 50000000, 25000000), 'saldo setelah bayar dan reservasi');
same(-10000000, ba_balance_units(90000000, 100000000, 0), 'pembatalan pasca pencairan');
same(0, ba_available_rupiah(90000000, 100000000, 0), 'saldo negatif tidak bisa ditarik');
same(2000, ba_available_rupiah(120000000, 100000000, 0), 'saldo negatif ditutup komisi berikutnya');
fails(fn() => ba_balance_units(0, -1, 0), 'reservasi negatif');
fails(fn() => ba_balance_units(0, PHP_INT_MAX, 1), 'jumlah pencairan overflow');
fails(fn() => ba_balance_units(PHP_INT_MIN, 1, 0), 'saldo underflow');
echo "PASS perhitungan komisi dan dasar saldo Brand Ambassador\n";
