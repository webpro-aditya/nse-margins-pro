<?php

namespace App\Services\Nse;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Illuminate\Http\Client\Response;
use App\Models\NseApiLog;

class NseApiService
{
    public function __construct(
        private readonly NseTokenService $tokenService,
        private readonly NseMsgIdService $msgIdService,
        private readonly NseCsvParser $csvParser
    ) {}

    private function logApiCall(string $segment, string $endpoint, array $payload, ?int $status, ?array $responseData, ?string $errorMsg, int $duration): void
    {
        try {
            NseApiLog::create([
                'segment' => $segment,
                'endpoint' => $endpoint,
                'msg_id' => $payload['data']['msgId'] ?? null,
                'request_payload' => $payload,
                'response_status' => $status,
                'response_data' => $responseData,
                'error_message' => $errorMsg,
                'duration_ms' => $duration,
            ]);
        } catch (\Exception $e) {
            Log::error("Failed to log API call to DB: " . $e->getMessage());
        }
    }

    public function getCmMargins(string $memCode, string $segment = 'cm'): array
    {
        if (in_array(strtolower($segment), ['slb', 'egr'])) {
            Log::info("CM margin API is not applicable for " . strtoupper($segment) . " segment.");
            return [];
        }

        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $this->msgIdService->generate(),
                'memCode' => (string) $memCode,
            ]
        ];

        return $this->makeRequest('cm-margins', 'cm', $payload, $segment);
    }

    public function getTmMargins(string $memCode, string $segment = 'cm'): array
    {
        if (strtolower($segment) === 'egr') {
            Log::info("EGR segment is cleared under CM; no standalone EGR Web API gateway exists on NSE.");
            return [];
        }

        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $this->msgIdService->generate(),
                'memCode' => (string) $memCode,
            ]
        ];

        return $this->makeRequest('tm-margins', 'tm', $payload, $segment);
    }

    public function getCliMargins(string $memCode, array $cliList = [], string $segment = 'cm'): array
    {
        if (strtolower($segment) === 'egr') {
            return [];
        }

        if (!config('nse.mock_api') && (empty($cliList) || $cliList === [""])) {
            try {
                $bulkData = $this->fetchBulkCliMargins($segment);
                if (!empty($bulkData)) {
                    return $bulkData;
                }
            } catch (\Exception $e) {
                Log::warning("Bulk cli margin fetch failed, falling back to direct request: " . $e->getMessage());
            }
        }

        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $this->msgIdService->generate(),
                'memCode' => (string) $memCode,
                'cliList' => empty($cliList) ? [""] : $cliList,
            ]
        ];

        return $this->makeRequest('cli-margins', 'cli', $payload, $segment);
    }

    public function getSecurityMargin(string $memCode, ?array $cliList = null, string $segment = 'cm'): array
    {
        if (strtolower($segment) === 'egr') {
            return [];
        }

        if (!config('nse.mock_api') && (empty($cliList) || $cliList === [""])) {
            try {
                $bulkData = $this->fetchBulkSecurityMargins($segment);
                if (!empty($bulkData)) {
                    return $bulkData;
                }
            } catch (\Exception $e) {
                Log::warning("Bulk security margin fetch failed, falling back to direct request: " . $e->getMessage());
            }
        }

        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $this->msgIdService->generate(),
                'memCode' => (string) $memCode,
                'cliList' => empty($cliList) ? [""] : $cliList,
            ]
        ];

        return $this->makeRequest('security-margin', 'security', $payload, $segment);
    }

    public function getSettlementMargin(string $memCode, ?array $cliList = null, string $segment = 'cm'): array
    {
        if (strtolower($segment) === 'egr') {
            return [];
        }

        if (!config('nse.mock_api') && (empty($cliList) || $cliList === [""])) {
            try {
                $bulkData = $this->fetchBulkSettlementMargins($segment);
                if (!empty($bulkData)) {
                    return $bulkData;
                }
            } catch (\Exception $e) {
                Log::warning("Bulk settlement margin fetch failed, falling back to direct request: " . $e->getMessage());
            }
        }

        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $this->msgIdService->generate(),
                'memCode' => (string) $memCode,
                'cliList' => empty($cliList) ? [""] : $cliList,
            ]
        ];

        return $this->makeRequest('settlement-margin', 'settlement', $payload, $segment);
    }

    public function triggerBulkGenerate(string $type, string $segment = 'cm'): array
    {
        if (strtolower($segment) === 'egr') {
            return ['status' => 'failed', 'msgId' => null];
        }
        $startTime = microtime(true);
        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $this->msgIdService->generate(),
            ]
        ];

        // Bulk endpoints format: {type}/generate-all
        $endpoint = "{$type}/generate-all";
        
        try {
            $response = $this->sendEncryptedRequest($endpoint, $payload, $segment);
            $decryptedJson = $this->decryptResponse($response, $segment);
            $data = json_decode($decryptedJson, true);
            
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);
            $this->logApiCall($segment, $endpoint, $payload, $response->status(), $data, null, $durationMs);

            return [
                'status' => $data['status'] ?? 'unknown',
                'code' => $data['data']['code'] ?? null,
                'msgId' => $payload['data']['msgId']
            ];
        } catch (\Exception $e) {
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);
            $this->logApiCall($segment, $endpoint, $payload, null, null, $e->getMessage(), $durationMs);
            throw $e;
        }
    }

    public function inquireBulkResult(string $type, string $msgId, string $segment = 'cm'): array
    {
        $startTime = microtime(true);
        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $msgId,
            ]
        ];

        $endpoint = "{$type}/inquiry";

        try {
            $response = $this->sendEncryptedRequest($endpoint, $payload, $segment);
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);

            if (!$response->successful()) {
                $this->logApiCall($segment, $endpoint, $payload, $response->status(), null, "Inquiry failed status {$response->status()}", $durationMs);
                return ['status' => 'failed'];
            }

            $decryptedJson = $this->decryptResponse($response, $segment);
            $data = json_decode($decryptedJson, true);

            $this->logApiCall($segment, $endpoint, $payload, $response->status(), $data, null, $durationMs);

            return $data ?? ['status' => 'failed'];
        } catch (\Exception $e) {
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);
            $this->logApiCall($segment, $endpoint, $payload, null, null, $e->getMessage(), $durationMs);
            Log::warning("Bulk inquiry exception for {$type}/{$msgId}: " . $e->getMessage());
            return ['status' => 'failed', 'error' => $e->getMessage()];
        }
    }

    public function inquireBulkFile(string $type, string $msgId, string $segment = 'cm')
    {
        $data = $this->inquireBulkResult($type, $msgId, $segment);
        if (($data['status'] ?? '') !== 'success' && ($data['status'] ?? '') !== 'SUCCESS') {
            return json_encode($data);
        }

        if (isset($data['data']['result']['base64str'])) {
            return base64_decode($data['data']['result']['base64str']);
        }

        if (isset($data['data']['result'])) {
            return json_encode($data['data']['result'], JSON_PRETTY_PRINT);
        }

        return json_encode($data);
    }

    public function fetchBulkSecurityMargins(string $segment = 'cm'): array
    {
        $gen = $this->triggerBulkGenerate('security-margin', $segment);
        $msgId = $gen['msgId'] ?? null;
        if (!$msgId) {
            return [];
        }

        $csvContent = null;
        for ($attempt = 0; $attempt < 3; $attempt++) {
            sleep(2);
            $result = $this->inquireBulkResult('security-margin', $msgId, $segment);
            if (isset($result['data']['result']['base64str'])) {
                $csvContent = base64_decode($result['data']['result']['base64str']);
                break;
            }
        }

        if (empty($csvContent)) {
            Log::warning("Failed to retrieve bulk security margin CSV for msgId {$msgId}");
            return [];
        }

        $lines = preg_split('/\r\n|\r|\n/', trim($csvContent));
        $dataLines = [];
        foreach ($lines as $line) {
            $line = trim($line);
            if (empty($line)) continue;
            if (str_starts_with($line, 'TM Code') || str_starts_with($line, 'TM CODE')) continue;
            if (str_starts_with($line, 'All amounts')) continue;
            $dataLines[] = $line;
        }

        return $this->csvParser->parse($dataLines, 'security', $segment);
    }

    public function fetchBulkSettlementMargins(string $segment = 'cm'): array
    {
        $gen = $this->triggerBulkGenerate('settlement-margin', $segment);
        $msgId = $gen['msgId'] ?? null;
        if (!$msgId) {
            return [];
        }

        $csvContent = null;
        for ($attempt = 0; $attempt < 3; $attempt++) {
            sleep(2);
            $result = $this->inquireBulkResult('settlement-margin', $msgId, $segment);
            if (isset($result['data']['result']['base64str'])) {
                $csvContent = base64_decode($result['data']['result']['base64str']);
                break;
            }
        }

        if (empty($csvContent)) {
            Log::warning("Failed to retrieve bulk settlement margin CSV for msgId {$msgId}");
            return [];
        }

        $lines = preg_split('/\r\n|\r|\n/', trim($csvContent));
        $dataLines = [];
        foreach ($lines as $line) {
            $line = trim($line);
            if (empty($line)) continue;
            if (str_starts_with($line, 'TM Code') || str_starts_with($line, 'TM CODE')) continue;
            if (str_starts_with($line, 'All amounts')) continue;
            $dataLines[] = $line;
        }

        return $this->csvParser->parse($dataLines, 'settlement', $segment);
    }

    public function fetchBulkCliMargins(string $segment = 'cm'): array
    {
        $gen = $this->triggerBulkGenerate('cli-margins', $segment);
        $msgId = $gen['msgId'] ?? null;
        if (!$msgId) {
            return [];
        }

        $records = [];
        for ($attempt = 0; $attempt < 3; $attempt++) {
            sleep(2);
            $result = $this->inquireBulkResult('cli-margins', $msgId, $segment);
            if (isset($result['data']['result']) && is_array($result['data']['result'])) {
                $records = $result['data']['result'];
                break;
            }
        }

        if (empty($records)) {
            Log::warning("Failed to retrieve bulk cli margin records for msgId {$msgId}");
            return [];
        }

        $memCode = (string) (config('nse.member_code') ?? '');
        $parsed = [];
        foreach ($records as $item) {
            $parsed[] = [
                'memCode' => $item['cmCode'] ?? ($item['tmcode'] ?? $memCode),
                'memName' => $item['cmName'] ?? '',
                'tmCode' => $item['tmcode'] ?? $memCode,
                'tmName' => $item['tmName'] ?? '',
                'cliCode' => $item['clientCode'] ?? '',
                'cashCollateral' => (float)($item['cash'] ?? 0),
                'nonCashCollateral' => (float)($item['nonCash'] ?? 0),
                'mtmLoss' => (float)($item['mtmLoss'] ?? 0),
                'tradeMargin' => 0.0,
                'icmtm' => (float)($item['icmtm'] ?? 0),
                'marginOnReverseLeg' => 0.0,
                'totalMargin' => (float)($item['totalMargin'] ?? 0),
                'cliMargin' => (float)($item['upfrontMargin'] ?? ($item['cliMultAmt'] ?? 0)),
                'cliExcessNoncash' => (float)($item['cliExcessMrgnNonCash'] ?? 0),
                'eligibleNonCash' => (float)($item['eliNonCash'] ?? 0),
            ];
        }

        return $parsed;
    }

    public function getMwpl(): array
    {
        $startTime = microtime(true);
        $memCode = (string) (config('nse.member_code') ?? '');
        $payload = [
            'version' => '2.0',
            'data' => [
                'msgId' => $this->msgIdService->generate(),
                'memCode' => (string) $memCode,
            ]
        ];

        $endpoint = 'mwpl';
        $segment = 'fo';

        try {
            $response = $this->sendEncryptedRequest($endpoint, $payload, $segment);
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);

            if ($response->status() !== 200) {
                $this->logApiCall($segment, $endpoint, $payload, $response->status(), null, "MWPL status {$response->status()}", $durationMs);
                return [];
            }

            $decryptedJson = $this->decryptResponse($response, $segment);
            $data = json_decode($decryptedJson, true);

            if (!isset($data['status']) || strtoupper($data['status']) !== 'SUCCESS') {
                $this->logApiCall($segment, $endpoint, $payload, $response->status(), $data, "MWPL non-success", $durationMs);
                return [];
            }

            $rawString = $data['data'] ?? '';
            if (is_array($rawString)) {
                $rawString = $rawString[0] ?? '';
            }
            $rawString = trim((string) $rawString, "[] \t\n\r\0\x0B");

            $rows = explode('^', $rawString);
            $parsed = [];
            foreach ($rows as $row) {
                $fields = str_getcsv(trim($row), ',');
                if (count($fields) >= 4 && !empty($fields[0])) {
                    $parsed[] = [
                        'symbol' => trim($fields[0]),
                        'oi' => (float) trim($fields[1] ?? 0),
                        'limit' => (float) trim($fields[2] ?? 0),
                        'percent' => (float) trim($fields[3] ?? 0),
                    ];
                }
            }

            usort($parsed, fn($a, $b) => $b['percent'] <=> $a['percent']);
            $this->logApiCall($segment, $endpoint, $payload, 200, ['total_records' => count($parsed)], null, $durationMs);
            return $parsed;
        } catch (\Exception $e) {
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);
            $this->logApiCall($segment, $endpoint, $payload, null, null, $e->getMessage(), $durationMs);
            Log::error("Failed to fetch MWPL from NSE: " . $e->getMessage());
            return [];
        }
    }

    public function getMockData(string $parserType, string $segment, string $memCode): array
    {
        $mockRows = [];
        $segLower = strtolower($segment);

        if ($parserType === 'security') {
            if ($segLower === 'slb') {
                // SLB Security Margin as per PDF Page 22-23
                $symbols = ['RELIANCEEQ', 'TCSEQ', 'INFYEQ', 'HDFCBANKEQ', 'ICICIBANKEQ', 'SBINEQ', 'BHARTIARTLEQ', 'ITCEQ', 'KOTAKBANKEQ', 'LTEQ'];
                for ($i = 1; $i <= 25; $i++) {
                    $symb = $symbols[($i - 1) % count($symbols)];
                    $buyQty = rand(10, 100);
                    $sellQty = rand(0, 50);
                    $buyMargin = rand(2000, 20000);
                    $sellMargin = rand(0, 10000);
                    $lendFee = rand(500, 5000);
                    $obligation = rand(50000, 300000);
                    $totalMargin = $buyMargin + $sellMargin + $lendFee;
                    $cliCode = "CLI" . str_pad($i, 7, '0', STR_PAD_LEFT);
                    $mockRows[] = "{$memCode},M2026142,{$cliCode},{$symb},{$totalMargin},,,{$buyQty},{$buyMargin},,{$sellQty},,{$sellMargin},{$obligation},{$lendFee},,0,,,,,,,,";
                }
            } else {
                $symbols = ['RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'BHARTIARTL', 'ITC', 'KOTAKBANK', 'LT'];
                for ($i = 1; $i <= 25; $i++) {
                    $symb = $symbols[($i - 1) % count($symbols)];
                    $buyQty = rand(10, 100);
                    $sellQty = rand(5, 50);
                    $netQty = $buyQty - $sellQty;
                    $totalMargin = rand(10000, 95000);
                    $mockRows[] = "{$memCode},M2026142,CLI" . str_pad($i, 5, '0', STR_PAD_LEFT) . ",{$symb},{$totalMargin},{$netQty},0,{$buyQty},0,0,{$sellQty},0,0,0,0,0,0,0,0";
                }
            }
        } elseif ($parserType === 'settlement') {
            if ($segLower === 'slb') {
                // SLB Settlement Margin as per PDF Page 26-27
                for ($i = 1; $i <= 25; $i++) {
                    $buyMargin = rand(50000, 500000);
                    $sellMargin = rand(0, 100000);
                    $lendFee = rand(10000, 100000);
                    $total = $buyMargin + $sellMargin + $lendFee;
                    $cliCode = "CLI" . str_pad($i, 7, '0', STR_PAD_LEFT);
                    $mockRows[] = "{$memCode},{$cliCode},Z2026142,,,,{$buyMargin},{$sellMargin},{$lendFee},{$total},,,,,,";
                }
            } else {
                for ($i = 1; $i <= 25; $i++) {
                    $upfront = rand(5000, 50000);
                    $icmtm = rand(1000, 10000);
                    $mtmLoss = rand(500, 5000);
                    $total = $upfront + $icmtm + $mtmLoss;
                    $mockRows[] = "{$memCode},CLI" . str_pad($i, 5, '0', STR_PAD_LEFT) . ",M2026142,{$upfront},{$icmtm},{$mtmLoss},0,0,0,{$total}";
                }
            }
        } elseif ($parserType === 'tm') {
            if ($segLower === 'slb') {
                // SLB TM Margins as per PDF Page 14-16
                $cash = 5000000.00;
                $nonCash = 500000.00;
                $effDep = 5500000.00;
                $firstLeg = 550000.00;
                $reverseLeg = 600000.00;
                $prop = $firstLeg + $reverseLeg;
                $cli = 2000000.00;
                $total = $prop + $cli;
                $util = round(($total / $effDep) * 100, 2);
                $mockRows[] = "{$memCode},ACME CAPITAL MARKET LTD,{$cash},{$nonCash},{$effDep},{$prop},{$cli},0.00,,{$total},{$util},,,,,{$firstLeg},{$reverseLeg},,,,,,";
            } elseif (in_array($segLower, ['fo', 'cd', 'co'])) {
                $cash = rand(150000, 500000);
                $effDep = 104500000;
                $prop = rand(15000, 45000);
                $cli = rand(5000, 25000);
                $total = $prop + $cli;
                $ini = rand(10000, 30000);
                $ext = rand(2000, 10000);
                $mockRows[] = "{$memCode},ACME CAPITAL MARKET LTD,{$cash},0,{$effDep},{$prop},{$cli},0,0,{$total},0.47,0,0,{$ini},0,0,{$ext}";
            } else {
                $cash = rand(150000, 500000);
                $effDep = 104500000;
                $total = rand(20000, 80000);
                $mockRows[] = "{$memCode},ACME CAPITAL MARKET LTD,{$cash},0,{$effDep},0,0,0,0,{$total},0.47,0,0,0,0";
            }
        } elseif ($parserType === 'cm') {
            $mockRows[] = "{$memCode},104500000,0,104500000,0,0," . rand(20000, 80000) . ",0.47,0,0,0";
        } elseif ($parserType === 'cli') {
            if ($segLower === 'slb') {
                // SLB CLI Margins as per PDF Page 18-19
                for ($i = 1; $i <= 25; $i++) {
                    $cliCode = "CLI" . str_pad($i, 7, '0', STR_PAD_LEFT);
                    $cash = rand(100000, 1000000);
                    $nonCash = rand(50000, 500000);
                    $firstLeg = rand(0, 50000);
                    $reverseLeg = rand(50000, 200000);
                    $total = $firstLeg + $reverseLeg;
                    $cliMargin = rand(1000000, 5000000);
                    $excessNonCash = rand(50000, 200000);
                    $eligibleNonCash = rand(20000, 100000);
                    $mockRows[] = ",,{$memCode},ACME CAPITAL MARKET LTD,{$cliCode},{$cash},{$nonCash},,,,{$firstLeg},{$reverseLeg},{$total},{$cliMargin},{$excessNonCash},{$eligibleNonCash},,,,,,";
                }
            } else {
                for ($i = 1; $i <= 25; $i++) {
                    $cliCode = "CLI" . str_pad($i, 5, '0', STR_PAD_LEFT);
                    $cash = rand(5000, 40000);
                    $total = rand(10000, 90000);
                    if ($segLower === 'cm') {
                        $mockRows[] = "M2026,DUMMY CLEARING MEMBER,{$memCode},ACME CAPITAL MARKET LTD,{$cliCode},{$cash},0,0,0,0,0,0,{$total},0,0,0";
                    } else {
                        $ini = (int)($total * 0.7);
                        $ext = (int)($total * 0.3);
                        $mockRows[] = "M2026,DUMMY CLEARING MEMBER,{$memCode},ACME CAPITAL MARKET LTD,{$cliCode},{$cash},0,{$ini},0,0,{$ext},{$total},0,0,0,0";
                    }
                }
            }
        }

        return $this->csvParser->parse($mockRows, $parserType, $segment);
    }

    private function makeRequest(string $endpoint, string $parserType, array $payload, string $segment): array
    {
        if (config('nse.mock_api')) {
            return $this->getMockData($parserType, $segment, config('nse.member_code', '90377'));
        }

        $startTime = microtime(true);
        try {
            $response = $this->sendEncryptedRequest($endpoint, $payload, $segment);
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);

            if ($response->status() === 404) {
                $this->logApiCall($segment, $endpoint, $payload, 404, null, "Endpoint not available on this gateway", $durationMs);
                return [];
            }

            if ($response->status() === 403) {
                $this->logApiCall($segment, $endpoint, $payload, 403, null, "Member not authorized for this endpoint", $durationMs);
                return [];
            }

            $decryptedJson = $this->decryptResponse($response, $segment);
            $data = json_decode($decryptedJson, true);

            if (!isset($data['status']) || strtoupper($data['status']) !== 'SUCCESS') {
                $msgObj = $data['messages'] ?? ($data['message'] ?? null);
                $code = '';
                $msg = '';
                if (is_array($msgObj)) {
                    $code = $msgObj['CODE'] ?? ($msgObj['code'] ?? '');
                    $msg = $msgObj['MSG'] ?? ($msgObj['msg'] ?? '');
                } elseif (is_string($msgObj)) {
                    $msg = $msgObj;
                }
                if (empty($code)) {
                    $code = $data['data']['code'] ?? ($data['code'] ?? '');
                }
                if (empty($msg) && isset($data['data']['msg'])) {
                    $msg = $data['data']['msg'];
                }

                $errorMsg = trim("NSE Error {$code}: {$msg}");
                if ($errorMsg === 'NSE Error :') {
                    $errorMsg = 'API returned non-success status.';
                }

                // Suppress expected:
                // - *0244: No Data found (01010244, 01140244, 01150244)
                // - 01140200: Member is not allowed to access
                // - 01010200: Mismatch in control and data record
                if (str_ends_with((string)$code, '0244') || in_array($code, ['01140200', '01010200', '0101401', '0101403']) || str_contains(strtolower($msg), 'no data') || str_contains(strtolower($msg), 'not allowed')) {
                    $this->logApiCall($segment, $endpoint, $payload, $response->status(), $data, "Suppressed expected result: {$errorMsg}", $durationMs);
                    return [];
                }

                $this->logApiCall($segment, $endpoint, $payload, $response->status(), $data, $errorMsg, $durationMs);
                throw new RuntimeException($errorMsg);
            }

            // Log successful attempt
            $this->logApiCall($segment, $endpoint, $payload, $response->status(), $data, null, $durationMs);

            $apiData = $data['data'] ?? [];
            if (is_string($apiData) && !empty(trim($apiData))) {
                $apiData = trim($apiData);
                if (str_starts_with($apiData, '[') && str_ends_with($apiData, ']')) {
                    $apiData = substr($apiData, 1, -1);
                }
                $apiData = [$apiData];
            }

            if (empty($apiData) || !is_array($apiData)) {
                return []; // No data available
            }

            return $this->csvParser->parse($apiData, $parserType, $segment);
        } catch (\Exception $e) {
            $durationMs = (int) ((microtime(true) - $startTime) * 1000);
            $this->logApiCall($segment, $endpoint, $payload, null, null, $e->getMessage(), $durationMs);
            throw $e;
        }
    }

    private function sendEncryptedRequest(string $endpoint, array $payload, string $segment, bool $isRetry = false): Response
    {
        $baseUrl = config("nse.segments.{$segment}.base_url");
        $version = config('nse.api_version', 'v2');
        $url = "{$baseUrl}/{$version}/request/{$endpoint}";

        $tokenData = $this->tokenService->getToken($segment);

        $encryptedPayload = encryptNseRequestPayload(
            $payload, 
            $tokenData['key'], 
            $tokenData['iv']
        );

        if (config('app.debug')) {
            Log::debug("Encrypted Request Payload for {$endpoint}: " . json_encode($encryptedPayload));
        }

        $response = Http::timeout((int) config('nse.timeout', 30))
            ->withOptions(['verify' => (bool) config('nse.ssl_verify', true)])
            ->withHeaders([
                'Authorization' => 'Bearer ' . $tokenData['enc_access_token'],
                'nonce' => generateNseNonce(),
                'consumerKey' => config('nse.consumer_key'),
                'Content-Type' => 'application/json',
                'Accept' => 'application/json',
                'User-Agent' => '/',
                'Accept-Encoding' => '',
            ])->post($url, $encryptedPayload);

        // Handle Token Expiry
        if ($response->status() === 401) {
            Log::warning("Received 401 Unauthorized for {$url}. Clearing token and retrying.");
            
            if (!$isRetry) {
                $this->tokenService->refreshToken($segment);
                return $this->sendEncryptedRequest($endpoint, $payload, $segment, true);
            }
            
            throw new RuntimeException("NSE API authentication failed after retry. Please check credentials.");
        }

        if ($response->failed()) {
            // Check for 404 (endpoint not supported or not deployed on this gateway)
            if ($response->status() === 404 || $response->status() === 403) {
                return $response;
            }

            $body = $response->body();
            $decoded = json_decode($body, true);
            if (isset($decoded['data'])) {
                try {
                    $decryptedString = nseAesDecrypt($decoded['data'], $tokenData['key'], $tokenData['iv']);
                    if (config('app.debug')) {
                        Log::debug("NSE API encrypted response ({$response->status()}): {$url}. Body: {$decryptedString}");
                    }
                    if ($response->status() === 400) {
                        return $response;
                    }
                } catch (\Exception $e) {
                    Log::error("NSE API call failed: {$url}. Status: {$response->status()} Body: {$body}");
                }
            } else {
                Log::error("NSE API call failed: {$url}. Status: {$response->status()} Body: {$body}");
            }
            throw new RuntimeException("NSE API call failed with status {$response->status()}.");
        }

        return $response;
    }

    private function decryptResponse(Response $response, string $segment): string
    {
        $responseData = $response->json();
        
        if (!isset($responseData['data'])) {
            // Some error responses are not encrypted, try to parse directly
            if (isset($responseData['status']) && strtolower($responseData['status']) === 'error') {
                $code = $responseData['messages']['code'] ?? 'Unknown';
                throw new RuntimeException("NSE API Error Response. Code: {$code}");
            }
            return json_encode($responseData); // Probably an unencrypted error or unexpected structure
        }

        $tokenData = $this->tokenService->getToken($segment);
        
        try {
            $decryptedString = nseAesDecrypt($responseData['data'], $tokenData['key'], $tokenData['iv']);
            
            // Validate it's valid JSON
            if (!json_validate($decryptedString)) {
                 throw new RuntimeException("Decrypted response is not valid JSON.");
            }
            
            return $decryptedString;
        } catch (\Exception $e) {
            Log::error("Failed to decrypt NSE response: " . $e->getMessage());
            throw new RuntimeException("Failed to decrypt NSE response.", 0, $e);
        }
    }
}
