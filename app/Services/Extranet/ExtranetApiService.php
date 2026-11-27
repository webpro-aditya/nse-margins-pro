<?php

namespace App\Services\Extranet;

use App\Models\NseApiLog;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use InvalidArgumentException;
use RuntimeException;

class ExtranetApiService
{
    public function __construct(
        private readonly ExtranetTokenService $tokenService
    ) {}

    public function validateScope(string $scope): string
    {
        $normalized = strtolower(trim($scope));
        if (! in_array($normalized, config('extranet.scopes', ['member', 'common']), true)) {
            throw new InvalidArgumentException("Invalid Extranet scope: {$scope}");
        }

        return $normalized;
    }

    public function validateSegment(string $segment): string
    {
        $normalized = strtoupper(trim($segment));
        if (! in_array($normalized, config('extranet.segments', ['CM', 'CO', 'CD', 'FO']), true)) {
            throw new InvalidArgumentException("Invalid Extranet segment: {$segment}");
        }

        return $normalized;
    }

    public function normalizeFolder(?string $folder): string
    {
        if (! $folder) {
            return '';
        }

        $folder = preg_replace('/[\x00-\x1F\x7F\xA0]/u', '', $folder) ?? '';
        $folder = preg_replace('/\s+/', ' ', $folder) ?? '';
        $folder = trim($folder);

        if (strtolower($folder) === 'root' || $folder === '') {
            return '';
        }

        $segments = array_values(array_filter(explode('/', trim($folder, '/')), function (string $part): bool {
            if ($part === '.' || $part === '..') {
                throw new InvalidArgumentException('Invalid folder path segment.');
            }

            return $part !== '';
        }));

        return implode('/', $segments);
    }

    /**
     * Fetch folder/file listing from NSE Extranet API (Member or Common scope).
     */
    public function listFolderContents(string $scope, string $segment, ?string $folder = '', bool $isRetry = false): array
    {
        $scope = $this->validateScope($scope);
        $segment = $this->validateSegment($segment);
        $folder = $this->normalizeFolder($folder);

        if (config('extranet.mock_api')) {
            return $this->getMockFolderContents($scope, $segment, $folder);
        }

        $baseUrl = rtrim((string) config('extranet.base_url'), '/');
        $version = (string) config('extranet.version', 'v1');
        $endpoint = "{$scope}/content/{$version}";

        $query = http_build_query([
            'segment' => $segment,
            'folderPath' => $folder,
        ], '', '&', PHP_QUERY_RFC3986);

        $url = "{$baseUrl}/{$endpoint}?{$query}";
        $token = $this->tokenService->getToken();
        $startTime = microtime(true);

        try {
            $response = Http::withOptions([
                'verify' => (bool) config('extranet.ssl_verify', true),
                'connect_timeout' => 10,
                'timeout' => 120,
                'curl' => [
                    CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
                    CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
                ],
            ])
                ->withToken($token)
                ->withHeaders([
                    'Accept' => 'application/json',
                    'User-Agent' => 'Mozilla/5.0',
                ])
                ->get($url);

            $durationMs = (int) round((microtime(true) - $startTime) * 1000);

            if ($response->status() === 401 && ! $isRetry) {
                $this->logApiCall($scope, $segment, $endpoint, ['segment' => $segment, 'folderPath' => $folder], 401, null, 'Token expired, retrying once', $durationMs);
                $this->tokenService->refreshToken();

                return $this->listFolderContents($scope, $segment, $folder, true);
            }

            $json = $response->json();

            if ($response->failed()) {
                $errorMsg = "NSE Extranet list failed with HTTP {$response->status()}.";
                $this->logApiCall($scope, $segment, $endpoint, ['segment' => $segment, 'folderPath' => $folder], $response->status(), is_array($json) ? $json : null, $errorMsg, $durationMs);

                throw new RuntimeException($errorMsg);
            }

            $count = is_array($json['data'] ?? null) ? count($json['data']) : 0;
            $this->logApiCall($scope, $segment, $endpoint, ['segment' => $segment, 'folderPath' => $folder], $response->status(), ['count' => $count], null, $durationMs);

            return is_array($json) ? $json : [];
        } catch (ConnectionException $e) {
            $durationMs = (int) round((microtime(true) - $startTime) * 1000);
            $this->logApiCall($scope, $segment, $endpoint, ['segment' => $segment, 'folderPath' => $folder], null, null, $e->getMessage(), $durationMs);

            throw new RuntimeException('Unable to reach NSE Extranet API: '.$e->getMessage(), 0, $e);
        }
    }

    /**
     * Download a file directly to $absoluteSavePath using Laravel Http streaming sink.
     */
    public function downloadFileToPath(
        string $scope,
        string $segment,
        string $folder,
        string $fileName,
        string $absoluteSavePath,
        bool $isRetry = false
    ): bool {
        $scope = $this->validateScope($scope);
        $segment = $this->validateSegment($segment);
        $folder = $this->normalizeFolder($folder);

        if (config('extranet.mock_api')) {
            return $this->writeMockFile($scope, $segment, $folder, $fileName, $absoluteSavePath);
        }

        $dir = dirname($absoluteSavePath);
        if (! is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        $baseUrl = rtrim((string) config('extranet.base_url'), '/');
        $version = (string) config('extranet.version', 'v1');
        $endpoint = "{$scope}/file/download/{$version}";

        $query = http_build_query([
            'segment' => $segment,
            'folderPath' => '/'.$folder,
            'filename' => $fileName,
        ], '', '&', PHP_QUERY_RFC3986);

        $url = "{$baseUrl}/{$endpoint}?{$query}";
        $token = $this->tokenService->getToken();

        $cookies = ['HttpOnly'];
        if ($abck = config('extranet.cookie_abck')) {
            $cookies[] = '_abck='.$abck;
        }
        if ($bmsz = config('extranet.cookie_bm_sz')) {
            $cookies[] = 'bm_sz='.$bmsz;
        }

        $isCompressed = str_ends_with(strtolower($fileName), '.gz') || str_ends_with(strtolower($fileName), '.zip');
        $headers = [
            'Cookie' => implode('; ', $cookies),
            'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        ];
        if ($isCompressed) {
            $headers['Accept-Encoding'] = 'identity';
        }

        $maxRetries = 3;
        $lastStatus = null;
        $lastError = null;
        $startTime = microtime(true);

        for ($attempt = 1; $attempt <= $maxRetries; $attempt++) {
            try {
                $response = Http::withOptions([
                    'verify' => (bool) config('extranet.ssl_verify', true),
                    'sink' => $absoluteSavePath,
                    'connect_timeout' => 15,
                    'timeout' => 300,
                    'decode_content' => ! $isCompressed,
                    'curl' => [
                        CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
                        CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
                    ],
                ])
                    ->withToken($token)
                    ->withHeaders($headers)
                    ->get($url);

                $lastStatus = $response->status();

                if ($lastStatus === 401 && ! $isRetry) {
                    if (file_exists($absoluteSavePath)) {
                        @unlink($absoluteSavePath);
                    }
                    $this->tokenService->refreshToken();

                    return $this->downloadFileToPath($scope, $segment, $folder, $fileName, $absoluteSavePath, true);
                }

                $contentType = strtolower((string) $response->header('Content-Type'));
                if ($contentType !== '' && str_contains($contentType, 'text/html')) {
                    if (file_exists($absoluteSavePath)) {
                        @unlink($absoluteSavePath);
                    }
                    $lastError = "NSE Extranet returned unexpected HTML error page (HTTP {$lastStatus}).";
                    break;
                }

                if ($response->successful() && file_exists($absoluteSavePath) && filesize($absoluteSavePath) > 0) {
                    $durationMs = (int) round((microtime(true) - $startTime) * 1000);
                    $this->logApiCall($scope, $segment, $endpoint, ['segment' => $segment, 'folderPath' => $folder, 'filename' => $fileName], $lastStatus, ['bytes' => filesize($absoluteSavePath)], null, $durationMs);

                    return true;
                }

                $lastError = "HTTP {$lastStatus}";
                if (file_exists($absoluteSavePath)) {
                    @unlink($absoluteSavePath);
                }

                if ($lastStatus >= 500 || $lastStatus === 429) {
                    if ($attempt < $maxRetries) {
                        sleep(2 * $attempt);
                    }

                    continue;
                }

                break;
            } catch (ConnectionException $e) {
                $lastError = $e->getMessage();
                if (file_exists($absoluteSavePath)) {
                    @unlink($absoluteSavePath);
                }
                if ($attempt < $maxRetries) {
                    sleep(2 * $attempt);
                }
            }
        }

        $durationMs = (int) round((microtime(true) - $startTime) * 1000);
        $this->logApiCall($scope, $segment, $endpoint, ['segment' => $segment, 'folderPath' => $folder, 'filename' => $fileName], $lastStatus, null, $lastError ?? 'Download failed', $durationMs);

        return false;
    }

    private function logApiCall(
        string $scope,
        string $segment,
        string $endpoint,
        array $payload,
        ?int $status,
        ?array $responseData,
        ?string $errorMsg,
        int $durationMs
    ): void {
        try {
            NseApiLog::create([
                'segment' => "extranet:{$scope}:{$segment}",
                'endpoint' => $endpoint,
                'msg_id' => null,
                'request_payload' => $payload,
                'response_status' => $status,
                'response_data' => $responseData,
                'error_message' => $errorMsg,
                'duration_ms' => $durationMs,
            ]);
        } catch (\Throwable $e) {
            Log::warning('Failed to log Extranet API call: '.$e->getMessage());
        }
    }

    private function getMockFolderContents(string $scope, string $segment, string $folder): array
    {
        $nowIso = now('Asia/Kolkata')->toIso8601String();
        $yesterdayIso = now('Asia/Kolkata')->subDay()->toIso8601String();
        $memberCode = config('extranet.member_code') ?: '90377';

        if ($folder === '') {
            return [
                'status' => 'success',
                'data' => [
                    [
                        'type' => 'Folder',
                        'name' => $scope === 'member' ? 'Reports' : 'Circulars',
                        'size' => 0,
                        'lastUpdated' => $nowIso,
                    ],
                    [
                        'type' => 'Folder',
                        'name' => 'Margins',
                        'size' => 0,
                        'lastUpdated' => $nowIso,
                    ],
                    [
                        'type' => 'File',
                        'name' => "{$segment}_".Str::upper($scope)."_MG13_{$memberCode}_".now()->format('dmY').'.csv',
                        'size' => 24576,
                        'lastUpdated' => $nowIso,
                    ],
                    [
                        'type' => 'File',
                        'name' => "{$segment}_PRIOR_DAY_SNAPSHOT_".now()->subDay()->format('dmY').'.lis.gz',
                        'size' => 14200,
                        'lastUpdated' => $yesterdayIso,
                    ],
                ],
            ];
        }

        return [
            'status' => 'success',
            'data' => [
                [
                    'type' => 'File',
                    'name' => "{$segment}_".Str::upper(basename($folder))."_DETAIL_{$memberCode}.csv",
                    'size' => 8192,
                    'lastUpdated' => $nowIso,
                ],
            ],
        ];
    }

    private function writeMockFile(string $scope, string $segment, string $folder, string $fileName, string $absoluteSavePath): bool
    {
        $dir = dirname($absoluteSavePath);
        if (! is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        $sampleCsv = "TM_CODE|SEGMENT|SCOPE|FOLDER|GENERATED_AT\n90377|{$segment}|{$scope}|".($folder ?: 'root').'|'.now('Asia/Kolkata')->toDateTimeString()."\n";

        if (str_ends_with(strtolower($fileName), '.gz')) {
            $gz = gzopen($absoluteSavePath, 'wb9');
            if (! $gz) {
                return false;
            }
            gzwrite($gz, $sampleCsv);
            gzclose($gz);

            return true;
        }

        return file_put_contents($absoluteSavePath, $sampleCsv) !== false;
    }
}
