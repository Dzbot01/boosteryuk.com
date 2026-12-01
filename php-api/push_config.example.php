<?php
// Copy this file to a private location outside the web root. Configure PHP's
// PUSH_CONFIG_FILE to that absolute path, or use PUSH_WORKER_KEY instead.
// If neither environment variable is available, the endpoint also looks for
// /api/push_config.php; restrict server access and ensure PHP executes it.
// Never commit the real config or put Firebase service-account JSON here.
if (!defined('PUSH_CONFIG_ACCESS')) { http_response_code(404); exit; }
return [
    // Generate 32 random bytes, hex encoded, and set the SAME value in Worker
    // secret PUSH_GATEWAY_KEY. Do not put the real value in this example file.
    'worker_key' => '',
];
