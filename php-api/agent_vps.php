<?php
/**
 * agent_vps.php — Konfigurasi & klien HTTP bersama untuk menghubungi
 * server penghubung bot di VPS luar (bot/server.js) lewat Cloudflare Tunnel.
 *
 * Dipakai oleh agent_order.php, agent.php, dan agent_lifecycle.php agar
 * origin + token selalu sama. Upload ke /api bersama agent_config.php.
 *
 * Konfigurasi (salah satu / kombinasi):
 *   env AGENT_ORIGIN / AGENT_TOKEN
 *   atau file /api/agent_config.php:
 *     <?php return ['origin' => 'https://wa-origin.boosteryuk.com',
 *                   'token'  => 'rahasia-yang-sama-dengan-AGENT_TOKEN-di-vps-bot'];
 *   Opsi 'bot_origin' di agent_config.php (atau env AGENT_BOT_ORIGIN) bisa
 *   dipakai bila endpoint bot berbeda dari endpoint NexSpace lama.
 */

function agent_vps_credentials() {
    $token = getenv('AGENT_TOKEN') ?: '';
    $origin = getenv('AGENT_BOT_ORIGIN') ?: (getenv('AGENT_ORIGIN') ?: '');
    if ((!$token || !$origin) && is_file(__DIR__ . '/agent_config.php')) {
        $cfg = include __DIR__ . '/agent_config.php';
        if (is_array($cfg)) {
            if (!$token && !empty($cfg['token'])) $token = (string)$cfg['token'];
            if (!$origin && !empty($cfg['bot_origin'])) $origin = (string)$cfg['bot_origin'];
            if (!$origin && !empty($cfg['origin'])) $origin = (string)$cfg['origin'];
        }
    }
    return [
        'token'  => $token,
        'origin' => rtrim($origin ?: 'https://wa-origin.boosteryuk.com', '/'),
    ];
}

/**
 * Kirim request ke bot/server.js di VPS bot.
 * @return array [httpCode, bodyString, curlError]
 */
function agent_vps_request($method, $path, $payload = null, $timeout = 25) {
    $cfg = agent_vps_credentials();
    if (!$cfg['token']) return [0, '', 'AGENT_TOKEN belum diset di agent_config.php / env'];
    $url = $cfg['origin'] . '/' . ltrim($path, '/');
    $headers = ['x-agent-token: ' . $cfg['token'], 'Accept: application/json'];
    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_HTTPHEADER => $headers,
    ];
    if (strtoupper($method) === 'POST') {
        $opts[CURLOPT_POST] = true;
        $opts[CURLOPT_POSTFIELDS] = $payload !== null ? json_encode($payload, JSON_UNESCAPED_UNICODE) : '';
        $headers[] = 'Content-Type: application/json';
        $opts[CURLOPT_HTTPHEADER] = $headers;
    } elseif (strtoupper($method) === 'DELETE') {
        $opts[CURLOPT_CUSTOMREQUEST] = 'DELETE';
    }
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    return [$code, $body === false ? '' : $body, $err];
}

/** Ubah balasan VPS / Cloudflare menjadi array JSON + petunjuk bila tunnel mati. */
function agent_vps_relay($code, $body) {
    $j = is_string($body) ? json_decode($body, true) : null;
    if (is_array($j)) return $j;
    $hint = '';
    if ($code == 530 || $code == 1033) $hint = ' — Cloudflare 530: tunnel ke VPS bot belum aktif. Jalankan cloudflared & cek route DNS.';
    elseif ($code == 502 || $code == 504) $hint = ' — tunnel aktif tapi bot/server.js (port 8787) tidak merespons / POST gagal. Cek pm2 logs agent-connector.';
    elseif ($code >= 500) $hint = ' — VPS bot tidak terjangkau.';
    $preview = is_string($body) ? trim(preg_replace('/\s+/', ' ', strip_tags($body))) : '';
    if ($preview !== '') $hint .= ' Body: ' . (function_exists('mb_substr') ? mb_substr($preview, 0, 180, 'UTF-8') : substr($preview, 0, 360));
    return ['ok' => false, 'message' => "VPS HTTP $code$hint", 'httpCode' => $code];
}
