<?php
/**
 * Dasar hitung komisi Brand Ambassador; belum terhubung ke transaksi atau withdraw.
 *
 * Satu unit = Rp0,0001. Untuk harga DECIMAL(15,2), nilai 1% dalam unit ini
 * persis sama dengan harga dalam sen. Semua operasi uang memakai bilangan bulat,
 * bukan float; pencairan hanya menerima rupiah utuh.
 */

/** @return int komisi dalam unit Rp0,0001; hanya menerima harga desimal server. */
function ba_commission_units($price) {
    if (!is_string($price) || !preg_match('/^(0|[1-9][0-9]{0,12})(?:\.([0-9]{1,2}))?$/D', $price, $m)) {
        throw new InvalidArgumentException('Harga transaksi tidak valid.');
    }
    if (PHP_INT_SIZE < 8) throw new RuntimeException('Perhitungan komisi memerlukan integer 64-bit.');
    $fraction = str_pad($m[2] ?? '', 2, '0');
    return ((int)$m[1] * 100) + (int)$fraction;
}

/** Saldo dalam unit dapat negatif jika komisi telah dicairkan sebelum dibatalkan. */
function ba_balance_units($earned, $paid, $reserved) {
    foreach ([$earned, $paid, $reserved] as $amount) {
        if (!is_int($amount)) throw new InvalidArgumentException('Saldo harus berupa integer.');
    }
    if ($paid < 0 || $reserved < 0) throw new InvalidArgumentException('Pencairan tidak valid.');
    if ($paid > PHP_INT_MAX - $reserved) throw new OverflowException('Jumlah pencairan terlalu besar.');
    $spent = $paid + $reserved;
    if ($earned < PHP_INT_MIN + $spent) throw new OverflowException('Saldo terlalu kecil.');
    return $earned - $spent;
}

/** Rupiah utuh yang dapat ditarik; saldo negatif tetap disimpan untuk mengurangi komisi berikutnya. */
function ba_available_rupiah($earned, $paid, $reserved) {
    return intdiv(max(0, ba_balance_units($earned, $paid, $reserved)), 10000);
}

/** Nominal dari permintaan harus bilangan rupiah utuh, minimal Rp5.000. */
function ba_withdraw_units($amount) {
    if (!is_string($amount) || !preg_match('/^[1-9][0-9]{0,12}$/D', $amount)) {
        throw new InvalidArgumentException('Nominal withdraw harus berupa rupiah utuh.');
    }
    if (PHP_INT_SIZE < 8) throw new RuntimeException('Perhitungan komisi memerlukan integer 64-bit.');
    $rupiah = (int)$amount;
    if ($rupiah < 5000) throw new InvalidArgumentException('Minimal withdraw Rp5.000.');
    return $rupiah * 10000;
}
