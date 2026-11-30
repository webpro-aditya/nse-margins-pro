<?php

namespace App\Http\Controllers;

use App\Jobs\BulkGenerateJob;
use App\Jobs\FetchMarginsJob;
use App\Jobs\FetchMwplJob;
use App\Services\MwplService;
use App\Services\Nse\NseApiService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;

class MarginController extends Controller
{
    public function __construct(
        private readonly \App\Services\MarginService $marginService,
        private readonly MwplService $mwplService
    ) {}

    public function dashboard(\Illuminate\Http\Request $request)
    {
        $memberCode = (string) (config('nse.member_code') ?? '');
        $segment = $request->query('segment', 'cm');
        $dashboardData = [];
        $mwplData = [];
        $error = null;
        
        try {
            $dashboardData = $this->marginService->getDashboardData($memberCode, strtolower($segment));

            $mwplData = $this->mwplService->getCachedMwplData();
            if (empty($mwplData)) {
                // Trigger background fetch if missing
                FetchMwplJob::dispatch();
            }
        } catch (\Exception $e) {
            Log::error("Failed to fetch main dashboard data: " . $e->getMessage());
            $error = formatAppErrorMessage('Unable to load dashboard data. Please try again later.', $e);
        }

        return Inertia::render('Dashboard', [
            'securityMargins' => $dashboardData['securityMargins'] ?? [],
            'cmMargins' => $dashboardData['cmMargins'] ?? [],
            'tmMargins' => $dashboardData['tmMargins'] ?? [],
            'mwplData' => $mwplData,
            'segment' => strtoupper($segment),
            'error' => $error,
        ]);
    }

    public function dashboardV2(Request $request)
    {
        $memberCode = (string) (config('nse.member_code') ?? '');
        $segment = $request->query('segment', 'cm');
        $dashboardData = [];
        $mwplData = [];
        $error = null;
        
        try {
            $dashboardData = $this->marginService->getDashboardData($memberCode, strtolower($segment));

            $mwplData = $this->mwplService->getCachedMwplData();
            if (empty($mwplData)) {
                // Trigger background fetch if missing
                FetchMwplJob::dispatch();
            }
        } catch (\Exception $e) {
            Log::error("Failed to fetch main dashboard data v2: " . $e->getMessage());
            $error = formatAppErrorMessage('Unable to load dashboard data. Please try again later.', $e);
        }

        return Inertia::render('V2/DashboardV2', [
            'securityMargins' => $dashboardData['securityMargins'] ?? [],
            'cmMargins' => $dashboardData['cmMargins'] ?? [],
            'tmMargins' => $dashboardData['tmMargins'] ?? [],
            'mwplData' => $mwplData,
            'segment' => strtoupper($segment),
            'error' => $error,
        ]);
    }

    public function dashboardV3(Request $request)
    {
        $memberCode = (string) (config('nse.member_code') ?? '');
        $segment = $request->query('segment', 'cm');
        $dashboardData = [];
        $mwplData = [];
        $error = null;
        
        try {
            $dashboardData = $this->marginService->getDashboardData($memberCode, strtolower($segment));

            $mwplData = $this->mwplService->getCachedMwplData();
            if (empty($mwplData)) {
                // Trigger background fetch if missing
                FetchMwplJob::dispatch();
            }
        } catch (\Exception $e) {
            Log::error("Failed to fetch main dashboard data v3: " . $e->getMessage());
            $error = formatAppErrorMessage('Unable to load dashboard data. Please try again later.', $e);
        }

        return Inertia::render('V3/DashboardV3', [
            'securityMargins' => $dashboardData['securityMargins'] ?? [],
            'cmMargins' => $dashboardData['cmMargins'] ?? [],
            'tmMargins' => $dashboardData['tmMargins'] ?? [],
            'mwplData' => $mwplData,
            'segment' => strtoupper($segment),
            'error' => $error,
        ]);
    }

    public function marginsV3($segment)
    {
        $memberCode = (string) (config('nse.member_code') ?? '');
        $dashboardData = [];
        $error = null;

        try {
            $dashboardData = $this->marginService->getDashboardData($memberCode, $segment);
        } catch (\Exception $e) {
            Log::error("Failed to fetch margins v3 data: " . $e->getMessage());
            $error = formatAppErrorMessage('Unable to load margin data. Please try again later.', $e);
        }

        return Inertia::render('V3/ListingV3', [
            'data' => $dashboardData['cmMargins'] ?? [], // CM defaults
            'tmMargins' => $dashboardData['tmMargins'] ?? [],
            'cmMargins' => $dashboardData['cmMargins'] ?? [],
            'cliMargins' => $dashboardData['cliMargins'] ?? [],
            'securityMargins' => $dashboardData['securityMargins'] ?? [],
            'settlementMargins' => $dashboardData['settlementMargins'] ?? [],
            'segment' => $segment,
            'error' => $error,
        ]);
    }
    public function marginsV2($segment)
    {
        $memberCode = (string) (config('nse.member_code') ?? '');
        $dashboardData = [];
        $error = null;

        try {
            $dashboardData = $this->marginService->getDashboardData($memberCode, $segment);
        } catch (\Exception $e) {
            Log::error("Failed to fetch margins v2 data: " . $e->getMessage());
            $error = formatAppErrorMessage('Unable to load margin data. Please try again later.', $e);
        }

        return Inertia::render('V2/ListingV2', [
            'data' => $dashboardData['cmMargins'] ?? [], // CM defaults
            'tmMargins' => $dashboardData['tmMargins'] ?? [],
            'cmMargins' => $dashboardData['cmMargins'] ?? [],
            'cliMargins' => $dashboardData['cliMargins'] ?? [],
            'securityMargins' => $dashboardData['securityMargins'] ?? [],
            'settlementMargins' => $dashboardData['settlementMargins'] ?? [],
            'segment' => $segment,
            'error' => $error,
        ]);
    }



    /**
     * API Endpoint to refresh margins asynchronously.
     */
    public function refresh(Request $request)
    {
        $request->validate([
            'type' => 'required|string|in:cm,tm,cli,security,settlement,total',
            'segment' => 'required|string|in:cm,egr,slb,fo,cd,co',
            'params' => 'nullable|array'
        ]);
        
        $type = $request->input('type');
        $segment = strtolower($request->input('segment'));
        $params = $request->input('params', []);

        // Debounce lock: prevent concurrent / duplicate refresh requests across all users
        $lockKey = "margins:refresh:{$segment}:{$type}";
        $lockDuration = 15; // 15 seconds cooldown/lock window

        $lock = Cache::lock($lockKey, $lockDuration);

        if (!$lock->get()) {
            return response()->json([
                'status' => 'in_progress',
                'message' => 'A refresh is already in progress for ' . strtoupper($segment) . ' (' . ucfirst($type) . '). Live data will update automatically.',
            ], 200);
        }

        try {
            if ($type === 'total') {
                if (!in_array($segment, ['slb', 'egr'])) {
                    FetchMarginsJob::dispatch('cm', $segment, $params);
                }
                FetchMarginsJob::dispatch('tm', $segment, $params);
            } else {
                FetchMarginsJob::dispatch($type, $segment, $params);
            }

            return response()->json([
                'status' => 'dispatched',
                'message' => 'Refresh job dispatched'
            ]);
        } catch (\Throwable $e) {
            $lock->release();
            Log::error("Margin refresh failed ({$segment}/{$type}): " . $e->getMessage());

            return response()->json([
                'status' => 'error',
                'message' => formatAppErrorMessage('Failed to dispatch refresh. Please try again later.', $e),
            ], 500);
        }
    }

    /**
     * API Endpoint to trigger bulk file generation.
     */
    public function triggerBulkGenerate(Request $request)
    {
        $request->validate([
            'type' => 'required|string|in:cli-margins,security-margin,settlement-margin',
            'segment' => 'required|string|in:cm,egr,slb,fo,cd,co'
        ]);

        $type = $request->input('type');
        $segment = strtolower($request->input('segment'));

        // Debounce lock for bulk generation
        $lockKey = "bulk:generate:{$segment}:{$type}";
        $lockDuration = 30; // 30 seconds debounce

        $lock = Cache::lock($lockKey, $lockDuration);

        if (!$lock->get()) {
            return response()->json([
                'status' => 'in_progress',
                'message' => 'Bulk export generation is already in progress for ' . strtoupper($segment) . '. Please wait a moment.'
            ], 200);
        }

        try {
            BulkGenerateJob::dispatch($type, $segment);

            return response()->json([
                'status' => 'started',
                'message' => 'Bulk generation started'
            ]);
        } catch (\Throwable $e) {
            $lock->release();
            Log::error("Margin refresh failed ({$segment}/{$type}): " . $e->getMessage());

            return response()->json([
                'status' => 'error',
                'message' => formatAppErrorMessage('Failed to dispatch refresh. Please try again later.', $e),
            ], 500);
        }
    }

    /**
     * Download generated bulk file.
     */
    public function downloadBulkFile(string $filename)
    {
        // Sanitize: strip directory traversal sequences
        $sanitized = basename($filename);

        // Only allow files from the designated bulk directory
        $bulkDir = 'bulk-downloads';
        $path = "{$bulkDir}/{$sanitized}";

        // Security check to ensure it's in the allowed directory
        if (!Storage::exists($path)) {
            abort(404, 'File not found');
        }

        return Storage::download($path);
    }

    /**
     * API Endpoint to fetch underlying security margins for a settlement row.
     */
    public function settlementSecurities(Request $request)
    {
        $request->validate([
            'settlement_no' => 'required|string',
            'cli_code' => 'nullable|string',
            'segment' => 'nullable|string',
            'tm_cp_code' => 'nullable|string',
        ]);

        $settlementNo = trim($request->input('settlement_no'));
        $cliCode = trim($request->input('cli_code', ''));
        $segment = strtoupper(trim($request->input('segment', 'CM')));
        $tmCpCode = trim($request->input('tm_cp_code', ''));

        $query = \App\Models\SecurityMargin::where('segment', $segment);

        // Handle settlement number matching flexibly (e.g. M2026142 vs Z2026142)
        $query->where(function ($q) use ($settlementNo) {
            $q->where('settlement_typ_no', $settlementNo);
            $numeric = preg_replace('/[^0-9]/', '', $settlementNo);
            if (!empty($numeric)) {
                $q->orWhere('settlement_typ_no', 'like', "%{$numeric}%");
            }
        });

        if (!empty($cliCode) && $cliCode !== '-') {
            $query->where('cli_code', $cliCode);
        }

        if (!empty($tmCpCode)) {
            $query->where('tm_cp_code', $tmCpCode);
        }

        $securities = $query->orderBy('total_margin', 'desc')
            ->orderBy('symb_ser', 'asc')
            ->get();

        return response()->json([
            'status' => 'success',
            'count' => $securities->count(),
            'data' => $securities
        ]);
    }
}
