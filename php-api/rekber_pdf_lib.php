<?php
/**
 * rekber_pdf_lib.php — generator PDF dokumen resmi pernyataan transaksi Jasa Rekber.
 *
 * Murni PHP (tanpa library eksternal): PDF 1.4 A4 dengan font Type1
 * Helvetica / Helvetica-Bold (WinAnsiEncoding) + logo Boosteryuk vektor.
 * Dipanggil oleh php-api/rekber.php saat admin menekan "Buat dokumen resmi"
 * dan oleh php-api/emeterai.php untuk PDF contoh uji mode test.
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
    if ($s === '') return ['-'];
    $words = preg_split('/\s+/u', $s) ?: ['-'];
    $lines = [];
    $cur = '';
    foreach ($words as $w) {
        if ($cur === '') { $cur = $w; continue; }
        if (mb_strlen($cur . ' ' . $w) <= $max) { $cur .= ' ' . $w; }
        else { $lines[] = $cur; $cur = $w; }
    }
    if ($cur !== '') $lines[] = $cur;
    return $lines ?: ['-'];
}

/** Bangun satu berkas PDF A4 berisi pernyataan transaksi Jasa Rekber. */
function rk_build_document_pdf($room) {
    $ops = [];
    $text = function ($x, $y, $s, $size = 10, $bold = false, $rgb = null) use (&$ops) {
        $font = $bold ? '/F2' : '/F1';
        $color = $rgb === null ? '0.08 0.10 0.14' : sprintf('%.3f %.3f %.3f', $rgb[0], $rgb[1], $rgb[2]);
        $ops[] = sprintf('BT %s %.2f Tf %s rg 1 0 0 1 %.2f %.2f Tm (%s) Tj ET',
            $font, $size, $color, $x, $y, rk_pdf_esc($s));
    };
    $center = function ($y, $s, $size = 10, $bold = false, $rgb = null) use ($text) {
        // Perkiraan lebar Helvetica (rata-rata ~0.52 em per karakter ASCII).
        $w = mb_strlen(rk_pdf_esc($s)) * $size * 0.52;
        $text(max(45, (595 - $w) / 2), $y, $s, $size, $bold, $rgb);
    };
    $rect = function ($x, $y, $w, $h, $lw = 0.6, $fill = null, $stroke = [0.76, 0.80, 0.85]) use (&$ops) {
        if ($fill !== null) {
            $ops[] = sprintf('%.3f %.3f %.3f rg %.2f %.2f %.2f %.2f re f',
                $fill[0], $fill[1], $fill[2], $x, $y, $w, $h);
        }
        if ($stroke !== null) {
            $ops[] = sprintf('%.3f %.3f %.3f RG %.2f w %.2f %.2f %.2f %.2f re S',
                $stroke[0], $stroke[1], $stroke[2], $lw, $x, $y, $w, $h);
        }
    };
    $line = function ($x1, $y1, $x2, $y2, $lw = 0.6, $rgb = [0.80, 0.84, 0.89]) use (&$ops) {
        $ops[] = sprintf('%.3f %.3f %.3f RG %.2f w %.2f %.2f m %.2f %.2f l S',
            $rgb[0], $rgb[1], $rgb[2], $lw, $x1, $y1, $x2, $y2);
    };
    $rupiah = function ($n) {
        return 'Rp' . number_format((int)$n, 0, ',', '.');
    };
    $tanggal = function ($v) {
        if (!$v) return '-';
        $ts = strtotime((string)$v);
        return $ts ? date('d/m/Y H:i', $ts) . ' WIB' : (string)$v;
    };

    // Warna brand Boosteryuk (sama dengan header website).
    $sky = [0.220, 0.741, 0.973];   // #38bdf8 — text-sky-400 untuk "Boosteryuk"
    $ink = [0.08, 0.10, 0.14];
    $muted = [0.36, 0.41, 0.48];

    // -------------------------------------------------------------------------
    // Kop: logo zigzag Boosteryuk (vektor, gradien biru) + "Boosteryuk" biru sky
    // -------------------------------------------------------------------------
    // Logo asli 768x559 px → skala 0.072 ≈ 55 x 40 pt, ditempatkan di (50, 750).
    $logo = function ($ox, $oy, $s) use (&$ops) {
        $X = function ($v) use ($ox, $s) { return $ox + $v * $s; };
        $Y = function ($v) use ($oy, $s) { return $oy + (559 - $v) * $s; };
        $circle = function ($cx, $cy, $r) use (&$ops, $X, $Y, $s) {
            // Empat kurva Bézier kubik untuk lingkaran (kappa = 0.55228475).
            $x = $X($cx); $y = $Y($cy); $rr = $r * $s; $k = $rr * 0.55228475;
            $ops[] = sprintf('%.2f %.2f m %.2f %.2f %.2f %.2f %.2f %.2f c %.2f %.2f %.2f %.2f %.2f %.2f c %.2f %.2f %.2f %.2f %.2f %.2f c %.2f %.2f %.2f %.2f %.2f %.2f c h f',
                $x + $rr, $y,
                $x + $rr, $y + $k, $x + $k, $y + $rr, $x, $y + $rr,
                $x - $k, $y + $rr, $x - $rr, $y + $k, $x - $rr, $y,
                $x - $rr, $y - $k, $x - $k, $y - $rr, $x, $y - $rr,
                $x + $k, $y - $rr, $x + $rr, $y - $k, $x + $rr, $y);
        };
        // 6 pita warna untuk meniru gradien horizontal logo (#02B4FF → #088EFF).
        $bands = 6;
        for ($b = 0; $b < $bands; $b++) {
            $x0 = 768 * $b / $bands;
            $x1 = 768 * ($b + 1) / $bands;
            $t = ($b + 0.5) / $bands;
            $r = 0.008 + (0.031 - 0.008) * $t;
            $g = 0.706 + (0.557 - 0.706) * $t;
            $bl = 1.0;
            $ops[] = 'q';
            $ops[] = sprintf('%.3f %.3f %.3f rg %.2f %.2f %.2f %.2f re W n',
                $r, $g, $bl, $X($x0), $Y(559), $X($x1) - $X($x0), 559 * $s);
            // Bar atas + chevron atas
            $ops[] = sprintf('%.2f %.2f m %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l h f',
                $X(168), $Y(45), $X(625), $Y(45), $X(708), $Y(155), $X(600), $Y(275),
                $X(555), $Y(275), $X(659), $Y(155), $X(600), $Y(96), $X(168), $Y(96));
            // Bar tengah + ujung panah kiri
            $ops[] = sprintf('%.2f %.2f m %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l h f',
                $X(10), $Y(285), $X(90), $Y(245), $X(600), $Y(245), $X(600), $Y(315), $X(90), $Y(325));
            // Chevron bawah + bar bawah
            $ops[] = sprintf('%.2f %.2f m %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l %.2f %.2f l h f',
                $X(600), $Y(315), $X(703), $Y(400), $X(574), $Y(515), $X(143), $Y(515),
                $X(143), $Y(470), $X(550), $Y(470), $X(645), $Y(400), $X(555), $Y(315));
            $circle(168, 80, 42);
            $circle(143, 490, 42);
            $ops[] = 'Q';
        }
    };
    $logo(50, 750, 0.072);
    $text(114, 773, 'Boosteryuk', 20, true, $sky);
    $text(114, 757, 'JASA REKBER - REKENING BERSAMA', 8.5, true, $muted);
    $line(45, 738, 550, 738, 1.1, $sky);

    // Judul dokumen
    $center(717, 'SURAT PERNYATAAN TRANSAKSI JASA REKBER', 13.5, true, $ink);
    $center(701, 'Dokumen ini dibuat oleh Boosteryuk', 9, false, $muted);
    $line(45, 690, 550, 690, 0.5);

    // -------------------------------------------------------------------------
    // Detail transaksi (baris tabel rapi, tinggi menyesuaikan jumlah baris teks)
    // -------------------------------------------------------------------------
    $y = 672;
    $kv = function ($label, $value, &$y, $bold = false) use ($text, $line, $ink, $muted) {
        $lines = rk_pdf_wrap($value, 48);
        $text(50, $y, $label, 9.5, true, $muted);
        foreach ($lines as $i => $baris) {
            $text(225, $y - ($i * 12), $baris, 9.5, $bold, $ink);
        }
        $h = 12 * count($lines) + 9;
        $line(50, $y - $h + 6, 545, $y - $h + 6, 0.3);
        $y -= $h;
    };
    $kv('Nomor Room', (string)$room['id']);
    $kv('Tanggal Transaksi', $tanggal($room['paid_at'] ?: $room['created_at']));
    $kv('Nama Lengkap Penjual', (string)$room['seller_name']);
    $kv('Nama Lengkap Pembeli', (string)$room['buyer_name']);
    $kv('Nama Barang/Item', (string)$room['item_name']);
    $kv('Harga Barang', $rupiah($room['item_price']));
    $kv('Biaya Jasa (Fee Admin)', $rupiah((int)$room['service_fee'] + (int)$room['meterai_fee']));
    $kv('Surat & Dokumen Resmi Bermaterai', !empty($room['with_meterai'])
        ? 'Ya (e-Meterai Peruri, ' . $rupiah($room['meterai_fee']) . ')' : 'Tidak');
    $kv('Total Pembayaran', $rupiah((int)$room['item_price'] + (int)$room['service_fee'] + (int)$room['meterai_fee']), $y, true);
    $kv('Status Transaksi', 'Barang/Item diterima dengan aman oleh Pembeli (Done)');

    // -------------------------------------------------------------------------
    // Pernyataan akhir — tinggi kotak dihitung dari jumlah baris agar tidak overflow
    // -------------------------------------------------------------------------
    $y -= 10;
    $pernyataan = 'Dengan ini Penjual dan Pembeli menyatakan bahwa Barang/Item yang diperjualbelikan telah diterima oleh Pembeli dengan aman dan sesuai kesepakatan. Admin Rekber dapat meneruskan dana transaksi ke rekening Penjual. Apabila kemudian ditemukan ketidaksesuaian, penyelesaian mengikuti ketentuan layanan Jasa Rekber Boosteryuk. Dokumen ini dibuat oleh Boosteryuk sebagai bukti pernyataan transaksi yang sah.'
        . (!empty($room['with_meterai']) ? ' Surat & dokumen resmi bermatrai (e-Meterai Peruri) diberikan setelah transaksi selesai.' : '');
    $paraLines = rk_pdf_wrap($pernyataan, 88);
    $boxH = 30 + count($paraLines) * 12 + 8;
    $rect(45, $y - $boxH, 505, $boxH, 0.8, [0.97, 0.99, 1.0], [0.62, 0.75, 0.88]);
    $text(58, $y - 16, 'PERNYATAAN AKHIR', 10.5, true, $ink);
    $py = $y - 32;
    foreach ($paraLines as $baris) {
        $text(58, $py, $baris, 9, false, $ink);
        $py -= 12;
    }
    $y -= $boxH + 16;

    // -------------------------------------------------------------------------
    // Tanda tangan digital Penjual & Pembeli (dupisah, tidak menimpa pernyataan)
    // -------------------------------------------------------------------------
    $sigH = 92;
    $sigY = $y - $sigH;
    $rect(45, $sigY, 242, $sigH, 0.7);
    $rect(308, $sigY, 242, $sigH, 0.7);
    $text(58, $sigY + 74, 'Tanda Tangan Digital Penjual', 9.5, true, $ink);
    $text(321, $sigY + 74, 'Tanda Tangan Digital Pembeli', 9.5, true, $ink);
    $sigName = function ($x, $name) use ($text, $muted, $sigY) {
        $parts = rk_pdf_wrap('Nama: ' . (string)$name, 34);
        $size = count($parts) > 1 ? 8 : 8.5;
        foreach (array_slice($parts, 0, 2) as $i => $baris) {
            $text($x, $sigY + 56 - ($i * 12), $baris, $size, false, $muted);
        }
    };
    $sigName(58, $room['seller_name'] ?? '');
    $sigName(321, $room['buyer_name'] ?? '');
    $line(60, $sigY + 28, 272, $sigY + 28, 0.4);
    $line(323, $sigY + 28, 535, $sigY + 28, 0.4);
    $text(58, $sigY + 12, 'Penjual · ditandatangani secara digital', 8, false, $muted);
    $text(321, $sigY + 12, 'Pembeli · ditandatangani secara digital', 8, false, $muted);
    $y = $sigY - 16;

    // -------------------------------------------------------------------------
    // Kotak Matrai (dipusatkan, cukup ruang & tidak menimpa tanda tangan)
    // -------------------------------------------------------------------------
    $matH = 64;
    $matY = $y - $matH;
    $rect(190, $matY, 215, $matH, 0.8, [1, 0.99, 0.96], [0.85, 0.72, 0.45]);
    $center($matY + 47, 'KOTAK MATRAI', 10, true, $ink);
    $center($matY + 31, 'e-Meterai Peruri', 9, false, $muted);
    $center($matY + 14, !empty($room['with_meterai']) ? 'Surat & Dokumen Resmi Bermaterai' : 'Tidak menggunakan e-Meterai', 8, false, $muted);

    // Footer kiri (kanan bawah sengaja kosong untuk cap e-Meterai Resmi.ID)
    $line(45, 52, 420, 52, 0.4);
    $text(50, 36, 'Dibuat otomatis oleh Boosteryuk · ' . date('d/m/Y H:i') . ' WIB · Room ' . (string)$room['id'], 7.5, false, $muted);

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
