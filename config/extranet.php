<?php

return [
    'base_url' => rtrim((string) env('NSE_EXTRANET_BASE_URL', ''), '/'),
    'version' => env('NSE_EXTRANET_VERSION', 'v1'),
    'member_code' => env('NSE_EXTRANET_MEMBER_CODE', env('NSE_MEMBER_CODE', '')),
    'login_id' => env('NSE_EXTRANET_LOGIN_ID', ''),
    'password' => env('NSE_EXTRANET_PASSWORD', ''),
    'secret' => env('NSE_EXTRANET_SECRET', ''),

    'token_ttl' => (int) env('NSE_EXTRANET_TOKEN_TTL', 3500),
    'ssl_verify' => (bool) env('NSE_EXTRANET_SSL_VERIFY', true),
    'mock_api' => (bool) env('NSE_EXTRANET_MOCK_API', false),
    'cron_enabled' => (bool) env('NSE_EXTRANET_CRON_ENABLED', true),

    'cookie_abck' => env('NSE_EXTRANET_COOKIE_ABCK'),
    'cookie_bm_sz' => env('NSE_EXTRANET_COOKIE_BM_SZ'),

    'scopes' => ['member', 'common'],
    'segments' => ['CM', 'CO', 'CD', 'FO'],
    'per_page' => (int) env('NSE_EXTRANET_PER_PAGE', 15),
    'storage_dir' => 'extranet',
];
