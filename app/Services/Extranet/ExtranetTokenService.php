<?php

namespace App\Services\Extranet;

use App\Models\NseApiLog;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class ExtranetTokenService
{
    private const CACHE_KEY = 'nse:extranet:token';

    private const LOCK_KEY = 'nse:extranet:token-lock';

    /**
     * Retrieve a cached Extranet JWT bearer token or authenticate with NSE Extranet.
     */
    public function getToken(): string
    {
        if (config('extranet.mock_api')) {
            return 'mock-extranet-token';
        }

        $this->assertConfigured();

        if (Cache::has(self::CACHE_KEY)) {
            $cached = Cache::get(self::CACHE_KEY);
            if (is_string($cached) && $cached !== '') {
                return $cached;
            }
        }

        $lock = Cache::lock(self::LOCK_KEY, 15);

        try {
            if ($lock->block(10)) {
                if (Cache::has(self::CACHE_KEY)) {
                    $cached = Cache::get(self::CACHE_KEY);
                    if (is_string($cached) && $cached !== '') {
                        return $cached;
                    }
                }

                $token = $this->fetchNewToken();
                $ttl = max(60, (int) config('extranet.token_ttl', 3500));
                Cache::put(self::CACHE_KEY, $token, $ttl);

                return $token;
            }
        } finally {
            $lock?->release();
        }

        throw new RuntimeException('Could not acquire Extranet authentication token lock.');
    }

    /**
     * Force-refresh the Extranet auth token after a 401 expiry.
     */
    public function refreshToken(): string
    {
        $this->clearToken();

        return $this->getToken();
    }

    /**
     * Evict cached Extranet token.
     */
    public function clearToken(): void
    {
        Cache::forget(self::CACHE_KEY);
    }

    private function assertConfigured(): void
    {
        $missing = [];
        foreach (['base_url', 'member_code', 'login_id', 'password', 'secret'] as $key) {
            if (empty(config("extranet.{$key}"))) {
                $missing[] = $key;
            }
        }

        if (! empty($missing)) {
            throw new RuntimeException(
                'NSE Extranet credentials not configured ('.implode(', ', $missing).'). Set NSE_EXTRANET_* in .env or enable NSE_EXTRANET_MOCK_API=true.'
            );
        }
    }

    private function fetchNewToken(): string
    {
        $baseUrl = rtrim((string) config('extranet.base_url'), '/');
        $version = (string) config('extranet.version', 'v1');
        $endpoint = "{$baseUrl}/login/{$version}";

        $encryptedPassword = encryptExtranetPassword(
            (string) config('extranet.password'),
            (string) config('extranet.secret')
        );

        $requestPayload = [
            'memberCode' => (string) config('extranet.member_code'),
            'loginId' => (string) config('extranet.login_id'),
            'password' => $encryptedPassword,
        ];

        $logPayload = [
            'memberCode' => $requestPayload['memberCode'],
            'loginId' => $requestPayload['loginId'],
            'password' => '[REDACTED]',
        ];

        $startTime = microtime(true);

        $response = Http::withOptions([
            'verify' => (bool) config('extranet.ssl_verify', true),
            'connect_timeout' => 10,
            'timeout' => 30,
            'curl' => [
                CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
                CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
            ],
        ])
            ->withHeaders([
                'Accept' => 'application/json',
                'User-Agent' => 'Mozilla/5.0',
            ])
            ->post($endpoint, $requestPayload);

        $durationMs = (int) round((microtime(true) - $startTime) * 1000);
        $data = $response->json() ?? [];

        if ($response->failed() || ($data['status'] ?? null) !== 'success' || empty($data['token'])) {
            $errorCode = (string) ($data['responseCode'][0] ?? $response->status());
            $hint = $errorCode === '701'
                ? ' — NSE rejected Member Code, Login ID, or Password (verify or update NSE_EXTRANET_* credentials in .env)'
                : '';
            $message = "NSE Extranet authentication failed (Code: {$errorCode}{$hint}).";

            $responseSummary = is_array($data) ? array_diff_key($data, ['token' => true]) : null;
            $this->logAuthAttempt("login/{$version}", $logPayload, $response->status(), $message, $durationMs, $responseSummary);
            Log::error($message);

            throw new RuntimeException($message);
        }

        $this->logAuthAttempt("login/{$version}", $logPayload, $response->status(), null, $durationMs, ['status' => 'success']);

        return (string) $data['token'];
    }

    private function logAuthAttempt(
        string $endpoint,
        array $payload,
        ?int $status,
        ?string $errorMessage,
        int $durationMs,
        ?array $responseData = null
    ): void {
        try {
            NseApiLog::create([
                'segment' => 'extranet:auth',
                'endpoint' => $endpoint,
                'msg_id' => null,
                'request_payload' => $payload,
                'response_status' => $status,
                'response_data' => $responseData ?? ($errorMessage ? null : ['status' => 'success']),
                'error_message' => $errorMessage,
                'duration_ms' => $durationMs,
            ]);
        } catch (\Throwable $e) {
            Log::warning('Failed to record Extranet auth log: '.$e->getMessage());
        }
    }
}
