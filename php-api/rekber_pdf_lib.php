<?php
/**
 * rekber_pdf_lib.php — generator PDF dokumen resmi pernyataan transaksi Jasa Rekber.
 *
 * Murni PHP (tanpa library eksternal): menghasilkan PDF 1.4 A4 dengan font Type1
 * Helvetica / Helvetica-Bold (WinAnsiEncoding) agar bisa langsung diunduh browser.
 * Dipanggil oleh php-api/rekber.php saat admin menekan "Buat dokumen resmi".
 */

function rk_pdf_esc($s) {
    $s = (string)$s;
    if (function_exists('iconv')) {
        $conv = @iconv('UTF-8', 'Windows-1252//IGNORE', $s);
        if ($conv !== false) $s = $conv;
    }
    $s = preg_replace('/[^\x20-\x7E\xA0-\xFF]/', ' ', $s) ?? '';
    return str_replace(['\\', '(', ')', "\r", "\n"], ['\\\\', '\\(', '\\)', ' ', ' '], $s);
}

function rk_pdf_wrap($s, $max = 78) {
    $s = trim(preg_replace('/\s+/u', ' ', (string)$s) ?? '');
    return $s === '' ? ['-'] : (explode("\n", wordwrap($s, $max, "\n", true)) ?: ['-']);
}

/** Bangun satu berkas PDF A4 berisi pernyataan transaksi Jasa Rekber. */
function rk_build_document_pdf($room) {
    $ops = [];
    $text = function ($x, $y, $s, $size = 10, $bold = false) use (&$ops) {
        $font = $bold ? '/F2' : '/F1';
        $ops[] = sprintf('BT %s %.2f Tf 1 0 0 1 %.2f %.2f Tm (%s) Tj ET', $font, $size, $x, $y, rk_pdf_esc($s));
    };
    $center = function ($y, $s, $size = 10, $bold = false) use ($text) {
        $w = strlen(rk_pdf_esc($s)) * $size * 0.52;
        $text(max(40, (595 - $w) / 2), $y, $s, $size, $bold);
    };
    $rect = function ($x, $y, $w, $h, $lw = 0.6) use (&$ops) {
        $ops[] = sprintf('%.2f w %.2f %.2f %.2f %.2f re S', $lw, $x, $y, $w, $h);
    };
    $line = function ($x1, $y1, $x2, $y2, $lw = 0.6) use (&$ops) {
        $ops[] = sprintf('%.2f w %.2f %.2f m %.2f %.2f l S', $lw, $x1, $y1, $x2, $y2);
    };

    $rupiah = function ($n) {
        return 'Rp' . number_format((int)$n, 0, ',', '.');
    };
    $tanggal = function ($v) {
        if (!$v) return '-';
        $ts = strtotime((string)$v);
        return $ts ? date('d/m/Y H:i', $ts) . ' WIB' : (string)$v;
    };

    // Kop dokumen
    $center(792, 'BOOSTERYUK', 18, true);
    $center(774, 'JASA REKBER - REKENING BERSAMA', 11, true);
    $line(45, 762, 550, 762, 1.2);
    $center(738, 'SURAT PERNYATAAN TRANSAKSI JASA REKBER', 14, true);
    $center(720, 'Dokumen ini dibuat oleh Boosteryuk', 9.5, false);
    $line(45, 708, 550, 708, 0.6);

    // Detail transaksi
    $y = 686;
    $text(50, $y, 'Nomor Room', 10, true);
    $text(200, $y, (string)$room['id'], 10);
    $y -= 18;
    $text(50, $y, 'Tanggal Transaksi', 10, true);
    $text(200, $y, $tanggal($room['paid_at'] ?: $room['created_at']), 10);
    $y -= 18;
    $text(50, $y, 'Nama Lengkap Penjual', 10, true);
    foreach (rk_pdf_wrap($room['seller_name'], 62) as $i => $baris) $text(200, $y - ($i * 13), $baris, 10);
    $y -= 13 * max(1, count(rk_pdf_wrap($room['seller_name'], 62)));
    $y -= 5;
    $text(50, $y, 'Nama Lengkap Pembeli', 10, true);
    foreach (rk_pdf_wrap($room['buyer_name'], 62) as $i => $baris) $text(200, $y - ($i * 13), $baris, 10);
    $y -= 13 * max(1, count(rk_pdf_wrap($room['buyer_name'], 62)));
    $y -= 5;
    $text(50, $y, 'Nama Barang/Item', 10, true);
    foreach (rk_pdf_wrap($room['item_name'], 62) as $i => $baris) $text(200, $y - ($i * 13), $baris, 10);
    $y -= 13 * max(1, count(rk_pdf_wrap($room['item_name'], 62)));
    $y -= 5;

    $rows = [
        ['Harga Barang', $rupiah($room['item_price'])],
        ['Biaya Jasa (Fee Admin)', $rupiah((int)$room['service_fee'] + (int)$room['meterai_fee'])],
        ['Surat & Dokumen Resmi Bermaterai', !empty($room['with_meterai']) ? 'Ya (e-Meterai Peruri, ' . $rupiah($room['meterai_fee']) . ')' : 'Tidak'],
        ['Total Pembayaran', $rupiah((int)$room['item_price'] + (int)$room['service_fee'] + (int)$room['meterai_fee'])],
        ['Status Transaksi', 'Barang/Item diterima dengan aman oleh Pembeli (Done)'],
    ];
    foreach ($rows as $idx => $row) {
        $bold = $row[0] === 'Total Pembayaran';
        $text(50, $y, $row[0], 10, $bold);
        $text(200, $y, $row[1], 10, $bold);
        $line(50, $y - 6, 545, $y - 6, 0.3);
        $y -= 20;
    }

    // Footer / pernyataan akhir
    $y -= 8;
    $rect(45, $y - 92, 505, 104, 0.8);
    $text(58, $y, 'PERNYATAAN AKHIR', 11, true);
    $pernyataan = 'Dengan ini Penjual dan Pembeli menyatakan bahwa Barang/Item yang diperjualbelikan telah diterima oleh Pembeli dengan aman dan sesuai kesepakatan. Admin Rekber dapat meneruskan dana transaksi ke rekening Penjual. Apabila kemudian ditemukan ketidaksesuaian, penyelesaian mengikuti ketentuan layanan Jasa Rekber Boosteryuk. Dokumen ini dibuat oleh Boosteryuk sebagai bukti pernyataan transaksi yang sah.'
        . (!empty($room['with_meterai']) ? ' Surat & dokumen resmi bermatrai (e-Meterai Peruri) diberikan setelah transaksi selesai.' : '');
    $py = $y - 18;
    foreach (rk_pdf_wrap($pernyataan, 96) as $baris) {
        $text(58, $py, $baris, 9.2);
        $py -= 13;
    }

    // Tanda tangan digital Penjual & Pembeli
    $sigY = $y - 122;
    $rect(45, $sigY, 242, 92, 0.7);
    $rect(308, $sigY, 242, 92, 0.7);
    $text(58, $sigY + 76, 'Tanda Tangan Digital Penjual', 10, true);
    $text(321, $sigY + 76, 'Tanda Tangan Digital Pembeli', 10, true);
    $text(58, $sigY + 54, 'Nama: ' . rk_pdf_wrap($room['seller_name'], 26)[0], 9);
    $text(321, $sigY + 54, 'Nama: ' . rk_pdf_wrap($room['buyer_name'], 26)[0], 9);
    $line(62, $sigY + 26, 270, $sigY + 26, 0.4);
    $line(325, $sigY + 26, 533, $sigY + 26, 0.4);
    $text(58, $sigY + 12, 'Penjual · ditandatangani secara digital', 8.5);
    $text(321, $sigY + 12, 'Pembeli · ditandatangani secara digital', 8.5);

    // Kotak Matrai
    $matY = $sigY - 86;
    $rect(190, $matY, 215, 70, 0.9);
    $center($matY + 52, 'KOTAK MATRAI', 10.5, true);
    $center($matY + 35, 'e-Meterai Peruri', 9.5);
    $center($matY + 18, !empty($room['with_meterai']) ? 'Surat & Dokumen Resmi Bermaterai' : 'Tidak menggunakan e-Meterai', 8.5);

    // Footer pembuat
    $center(42, 'Dibuat otomatis oleh Boosteryuk · ' . date('d/m/Y H:i') . ' WIB · Room ' . $room['id'], 8);

    $content = implode("\n", $ops) . "\n";
    $objects = [
        1 => '<< /Type /Catalog /Pages 2 0 R >>',
        2 => '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        3 => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
        4 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        5 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        6 => '<< /Length ' . strlen($content) . " >>\nstream\n" . $content . "endstream",
    ];

    $pdf = "%PDF-1.4\n";
    $offsets = [];
    foreach ($objects as $num => $body) {
        $offsets[$num] = strlen($pdf);
        $pdf .= $num . " 0 obj\n" . $body . "\nendobj\n";
    }
    $xref = strlen($pdf);
    $pdf .= "xref\n0 " . (count($objects) + 1) . "\n0000000000 65535 f \n";
    for ($i = 1; $i <= count($objects); $i++) {
        $pdf .= sprintf("%010d 00000 n \n", $offsets[$i]);
    }
    $pdf .= "trailer\n<< /Size " . (count($objects) + 1) . " /Root 1 0 R >>\nstartxref\n" . $xref . "\n%%EOF\n";
    return $pdf;
}
