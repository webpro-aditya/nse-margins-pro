<?php

namespace App\Services\Nse;

use Illuminate\Support\Facades\Cache;

class NseMsgIdService
{
    /**
     * Generate a unique message ID for NSE API requests.
     * Format: <CODE><YYYYMMDD><nnnnnnn>
     * 
     * @return string
     */
    public function generate(): string
    {
        $memberCode = (string) (config('nse.member_code') ?? '');
        $date = date('Ymd');
        $cacheKey = "nse:msgid:{$date}";

        try {
            $sequence = Cache::increment($cacheKey);
            
            // Ensure it expires to avoid clutter
            if ($sequence === 1) {
                Cache::put($cacheKey, 1, 86400); // Set expiry for 24 hours
            }
        } catch (\Throwable $e) {
            static $fallbackSeq = 1;
            $sequence = $fallbackSeq++;
        }

        return generateNseMsgId($memberCode, $sequence);
    }
}
