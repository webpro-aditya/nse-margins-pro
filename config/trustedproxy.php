<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Trusted Proxies
    |--------------------------------------------------------------------------
    |
    | Comma-separated list of reverse proxy IP addresses (or "*") when the
    | application sits behind Nginx, Cloudflare, or a load balancer.
    |
    */

    'proxies' => env('TRUSTED_PROXIES'),

];
