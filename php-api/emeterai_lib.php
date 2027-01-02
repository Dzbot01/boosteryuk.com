<?php
/**
 * emeterai_lib.php — klien PHP untuk Worker e-Meterai Resmi.ID.
 *
 * Semua kunci API Resmi.ID dipegang Worker (Worker secret); PHP hanya memegang
 * kunci gateway internal untuk memanggil /api/emeterai/<op>:
 *   - worker_key      → RESMI_GATEWAY_KEY (mode live, produksi)
 *   - test_worker_key → RESMI_TEST_GATEWAY_KEY (mode test, KHUSUS admin panel)
 *
 * Tidak ada kunci dk_live_ / dk_test_ yang pernah ditulis di file PHP maupun
 * dikirim ke browser. Lihat php-api/emeterai_config.example.php untuk setup.
 */

class EmApiException extends Exception {
    public $http;
    public $code;
    public function __construct($message, $http = 502, $code = '') {
        parent::__construct((string)$message);
        $this->http = (int)$http;
        $this->code = (string)$code;
    }
}

function em_cfg() {
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $file = is_file(__DIR__ . '/emeterai_config.php') ? (include __DIR__ . '/emeterai_config.php') : [];
    if (!is_array($file)) $file = [];
    $cfg = array_merge([
        'worker_url'      => 'https://app.boosteryuk.com/api/emeterai',
        'worker_key'      => '',
        'test_worker_key' => '',
        'document_type'   => 'Surat Pernyataan',
        'corner'          => 'bottom_right',
        'page'            => 1,
        'timeout'         => 55,
    ], $file);
    foreach (['RESMI_WORKER_URL' => 'worker_url', 'RESMI_WORKER_KEY' => 'worker_key',
              'RESMI_TEST_WORKER_KEY' => 'test_worker_key', 'RESMI_DOCUMENT_TYPE' => 'document_type'] as $env => $k) {
        $v = getenv($env);
        if ($v !== false && $v !== '') $cfg[$k] = $v;
    }
    $cfg['worker_url'] = rtrim((string)$cfg['worker_url'], '/');
    return $cfg;
}

function em_worker_key($test = false) {
    $cfg = em_cfg();
    return trim((string)($test ? ($cfg['test_worker_key'] ?? '') : ($cfg['worker_key'] ?? '')));
}

function em_enabled($test = false) {
    return em_worker_key($test) !== '';
}

function em_json_out($data, $code = 200) {
    while (ob_get_level()) ob_end_clean();
    http_response_code((int)$code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** Kirim JSON ke Worker e-Meterai. @return array respons Worker. */
function em_worker_call($op, $payload = [], $test = false, $timeout = null) {
    $cfg = em_cfg();
    $key = em_worker_key($test);
    if ($key === '') throw new EmApiException(
        $test
            ? 'Mode test e-Meterai belum aktif: isi test_worker_key di emeterai_config.php dan RESMI_TEST_GATEWAY_KEY di Worker.'
            : 'e-Meterai belum dikonfigurasi: isi worker_key di emeterai_config.php dan RESMI_GATEWAY_KEY di Worker.',
        503, 'WORKER_UNCONFIGURED'
    );
    if (!function_exists('curl_init')) throw new EmApiException('Ekstensi cURL server diperlukan.', 500, 'NO_CURL');
    $url = $cfg['worker_url'] . '/' . rawurlencode($op);
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => (int)($timeout ?: $cfg['timeout']),
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload ?: new stdClass(), JSON_UNESCAPED_UNICODE),
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: application/json',
            'X-Emeterai-Gateway-Key: ' . $key,
        ],
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $raw = curl_exec($ch);
    $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    $r = json_decode((string)$raw, true);
    if (!is_array($r)) {
        throw new EmApiException('Worker e-Meterai tidak merespons JSON (HTTP ' . $http . ')' . ($err !== '' ? ': ' . $err : '') . '.', 502, 'BAD_RESPONSE');
    }
    if (empty($r['success'])) {
        throw new EmApiException(
            (string)($r['message'] ?? 'Permintaan e-Meterai ditolak Worker.'),
            (int)($r['http'] ?? $http),
            (string)($r['code'] ?? '')
        );
    }
    return $r;
}

/** Kirim multipart/form-data (PDF + field Resmi.ID) ke Worker → POST /emeterai. */
function em_submit_multipart($pdfBytes, $fields, $test = false, $idempotencyKey = '', $timeout = null) {
    $cfg = em_cfg();
    $key = em_worker_key($test);
    if ($key === '') throw new EmApiException(
        $test ? 'Kunci gateway test e-Meterai belum diisi.' : 'Kunci gateway e-Meterai belum diisi.',
        503, 'WORKER_UNCONFIGURED'
    );
    $pdf = (string)$pdfBytes;
    if (strlen($pdf) < 5 || substr($pdf, 0, 5) !== '%PDF-') throw new EmApiException('Berkas bukan PDF yang valid.', 422, 'invalid_pdf');
    if (strlen($pdf) > 25 * 1024 * 1024) throw new EmApiException('PDF maksimal 25 MB.', 413, 'file_too_large');
    $boundary = 'BYMET-' . bin2hex(random_bytes(12));
    $body = '';
    foreach ($fields as $k => $v) {
        if ($v === null || $v === '') continue;
        $name = str_replace(['"', "\r", "\n"], '', (string)$k);
        $val = str_replace(["\r", "\n"], ' ', (string)$v);
        $body .= "--{$boundary}\r\nContent-Disposition: form-data; name=\"{$name}\"\r\n\r\n{$val}\r\n";
    }
    $filename = preg_replace('/[^A-Za-z0-9._-]/', '_', (string)($fields['filename'] ?? 'dokumen.pdf')) ?: 'dokumen.pdf';
    if (substr($filename, -4) !== '.pdf') $filename .= '.pdf';
    $body .= "--{$boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{$filename}\"\r\n"
        . "Content-Type: application/pdf\r\n\r\n{$pdf}\r\n--{$boundary}--\r\n";

    $ch = curl_init($cfg['worker_url'] . '/submit');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => (int)($timeout ?: $cfg['timeout']),
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $body,
        CURLOPT_HTTPHEADER => [
            'Content-Type: multipart/form-data; boundary=' . $boundary,
            'Accept: application/json',
            'X-Emeterai-Gateway-Key: ' . $key,
            'Idempotency-Key: ' . substr((string)$idempotencyKey, 0, 100),
        ],
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $raw = curl_exec($ch);
    $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    $r = json_decode((string)$raw, true);
    if (!is_array($r)) {
        throw new EmApiException('Worker e-Meterai tidak merespons JSON saat mengirim PDF (HTTP ' . $http . ')' . ($err !== '' ? ': ' . $err : '') . '.', 502, 'BAD_RESPONSE');
    }
    if (empty($r['success'])) {
        throw new EmApiException(
            (string)($r['message'] ?? 'Pengiriman PDF ke Resmi.ID ditolak.'),
            (int)($r['http'] ?? $http),
            (string)($r['code'] ?? '')
        );
    }
    return $r;
}

function em_ping($test = true) {
    if (!function_exists('curl_init')) throw new EmApiException('Ekstensi cURL PHP di hosting belum aktif.', 500, 'NO_CURL');
    $cfg = em_cfg();
    $ch = curl_init($cfg['worker_url'] . '/ping');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 15]);
    $raw = curl_exec($ch);
    $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $r = json_decode((string)$raw, true);
    if (!is_array($r) || empty($r['success'])) throw new EmApiException('Worker e-Meterai belum aktif (HTTP ' . $http . '). Deploy Worker terlebih dahulu.', 503, 'WORKER_OFFLINE');
    return $r;
}

function em_info($test = false) { return em_worker_call('info', [], $test); }
function em_document_types($test = false) { return em_worker_call('document-types', [], $test); }
function em_status($jobId, $test = false) { return em_worker_call('status', ['id' => (string)$jobId], $test); }
function em_file($jobId, $test = false) { return em_worker_call('file', ['id' => (string)$jobId], $test); }

/**
 * Kirim PDF, tunggu sampai stamped, lalu unduh PDF bermeterai.
 * @param string $pdfBytes Isi berkas PDF (maks. 25 MB)
 * @param string $docNumber Nomor dokumen (maks. 100 karakter)
 * @param array  $opts      document_type, corner, page, external_ref, test, max_poll, delay_ms
 * @return array            ['job' => ..., 'pdf_base64' => ..., 'pending' => bool, 'mode' => ...]
 */
function em_stamp_pdf($pdfBytes, $docNumber, $opts = []) {
    $cfg = em_cfg();
    $test = !empty($opts['test']);
    $docType = (string)($opts['document_type'] ?? $cfg['document_type']);
    $corner = (string)($opts['corner'] ?? $cfg['corner']);
    $page = (int)($opts['page'] ?? $cfg['page']);
    $externalRef = (string)($opts['external_ref'] ?? '');
    $idem = (string)($opts['idempotency_key'] ?? $docNumber);
    $pdf64 = base64_encode((string)$pdfBytes);
    return em_worker_call('stamp', [
        'pdf_base64' => $pdf64,
        'document_type' => $docType,
        'document_number' => substr($docNumber, 0, 100),
        'page' => max(1, $page),
        'corner' => $corner,
        'external_ref' => substr($externalRef, 0, 100),
        'idempotency_key' => substr($idem, 0, 100),
        'max_poll' => (int)($opts['max_poll'] ?? 5),
        'delay_ms' => (int)($opts['delay_ms'] ?? 5000),
    ], $test, max(55, (int)$cfg['timeout']));
}

/** Pesan galat ramah pengguna berdasarkan kode galat Resmi.ID. */
function em_friendly_error($e) {
    $code = $e instanceof EmApiException ? $e->code : '';
    $map = [
        'insufficient_balance' => 'Saldo bisnis Resmi.ID tidak cukup. Isi saldo di dashboard Resmi.ID lalu coba lagi.',
        'insufficient_scope' => 'Kunci API Resmi.ID tidak memiliki akses e-Meterai.',
        'unauthorized' => 'Kunci API Resmi.ID tidak valid atau sudah dicabut.',
        'invalid_document_type' => 'document_type tidak sesuai daftar Peruri. Ambil daftar lewat GET /emeterai/document-types.',
        'invalid_position' => 'Posisi meterai keluar dari halaman PDF.',
        'file_too_large' => 'PDF melebihi batas 25 MB.',
        'rate_limited' => 'Terlalu banyak permintaan ke Resmi.ID (maks. 60/menit). Coba beberapa saat lagi.',
        'test_limit' => 'Batas harian mode test tercapai (100 e-meterai / 24 jam).',
        'live_unavailable' => 'Mode live belum diaktifkan untuk layanan ini.',
        'emeterai_unavailable' => 'Layanan e-meterai Resmi.ID sedang tidak tersedia.',
    ];
    return $map[$code] ?? ($e instanceof Exception && $e->getMessage() !== '' ? $e->getMessage() : 'Gagal membubuhkan e-Meterai.');
}
