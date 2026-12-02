<?php
// Uji validasi gambar yang digunakan endpoint push tanpa akses MySQL/FCM.
$source = file_get_contents(__DIR__ . '/../php-api/push.php');
$start = strpos($source, 'function push_image_data(');
$end = strpos($source, 'function push_out(', $start);
if ($start === false || $end === false) throw new Exception('Fungsi validasi tidak ditemukan');
eval(substr($source, $start, $end - $start));
function check_image($ok, $message) { if (!$ok) throw new Exception($message); }
$png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
$valid = push_image_data('data:image/png;base64,' . $png);
check_image($valid !== null && $valid['mime'] === 'image/png' && $valid['base64'] === $png, 'PNG valid harus diterima');
check_image(push_image_data('data:image/jpeg;base64,' . $png) === null, 'MIME palsu harus ditolak');
check_image(push_image_data('data:image/svg+xml;base64,' . $png) === null, 'SVG harus ditolak');
check_image(push_image_data('data:image/png;base64,AAAA') === null, 'Konten bukan gambar harus ditolak');
check_image(push_image_data('data:image/png;base64,' . str_repeat('A', 1333401)) === null, 'Konten terlalu besar harus ditolak');
$img = base64_decode($png);
$img = substr_replace($img, pack('N', 9000), 16, 4);
check_image(push_image_data('data:image/png;base64,' . base64_encode($img)) === null, 'Dimensi terlalu besar harus ditolak');
echo "PASS: validasi gambar broadcast pada runtime PHP.\n";
