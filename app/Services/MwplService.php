<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class MwplService
{
    private const NSE_URL = 'https://www.nseindia.com';
    private const MWPL_CSV_URL = 'https://www.nseindia.com/api/market-data-pre-open?key=ALL'; // Example placeholder url, usually finding exact CSV endpoint is needed

    /**
     * Fetch MWPL data from NSE API.
     */
    public function fetchMwplData(): array
    {
        Log::info("Fetching live MWPL data from NSE API...");

        try {
            $apiService = app(\App\Services\Nse\NseApiService::class);
            $data = $apiService->getMwpl();

            if (!empty($data)) {
                // Cache for 5 minutes
                Cache::put('mwpl_data', $data, 300);
                return $data;
            }

            return Cache::get('mwpl_data', []);
        } catch (\Exception $e) {
            Log::error("Failed to fetch MWPL data: " . $e->getMessage());
            return Cache::get('mwpl_data', []);
        }
    }

    public function getCachedMwplData(): array
    {
        $cached = Cache::get('mwpl_data');
        if (!empty($cached)) {
            return $cached;
        }

        return $this->fetchMwplData();
    }

    private function getHeaders(): array
    {
        return [
            'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept' => 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
            'Accept-Language' => 'en-US,en;q=0.9',
            'Connection' => 'keep-alive',
            'Upgrade-Insecure-Requests' => '1',
        ];
    }
}
