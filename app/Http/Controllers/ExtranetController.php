<?php

namespace App\Http\Controllers;

use App\Models\ExtranetContent;
use App\Models\ExtranetSyncJob;
use App\Models\NseApiLog;
use App\Models\TmMargin;
use App\Services\Extranet\ExtranetApiService;
use App\Services\Extranet\ExtranetFileService;
use App\Services\Extranet\ExtranetSyncService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExtranetController extends Controller
{
    public function __construct(
        private readonly ExtranetSyncService $syncService,
        private readonly ExtranetFileService $fileService,
        private readonly ExtranetApiService $apiService
    ) {}

    /**
     * Render Extranet file explorer (defaults to CM or ?segment= query).
     */
    public function index(Request $request): Response
    {
        $segment = $this->safeSegment((string) $request->query('segment', 'CM'));

        return $this->renderSegmentPage($request, $segment, 'Extranet/'.$this->segmentComponent($segment));
    }

    public function cm(Request $request): Response
    {
        return $this->renderSegmentPage($request, 'CM', 'Extranet/CmExtranet');
    }

    public function fo(Request $request): Response
    {
        return $this->renderSegmentPage($request, 'FO', 'Extranet/FoExtranet');
    }

    public function cd(Request $request): Response
    {
        return $this->renderSegmentPage($request, 'CD', 'Extranet/CdExtranet');
    }

    public function co(Request $request): Response
    {
        return $this->renderSegmentPage($request, 'CO', 'Extranet/CoExtranet');
    }

    private function renderSegmentPage(Request $request, string $segment, string $component): Response
    {
        $scope = $this->safeScope((string) $request->query('scope', 'member'));
        $segment = $this->safeSegment($segment);
        $folder = $this->safeFolder((string) $request->query('folder', ''));

        $search = trim((string) $request->query('search', ''));
        $sort = (string) $request->query('sort', 'nse_modified_at');
        $direction = strtolower((string) $request->query('direction', 'desc')) === 'asc' ? 'asc' : 'desc';

        $contents = $this->syncService->getPaginatedContents($scope, $segment, $folder, [
            'search' => $search,
            'sort' => $sort,
            'direction' => $direction,
        ]);

        $syncJob = $this->syncService->getLastSyncInfo($scope, $segment);

        return Inertia::render($component, [
            'scope' => $scope,
            'segment' => $segment,
            'folder' => $folder,
            'memberCode' => $this->resolveMemberCode(),
            'memberName' => $this->resolveMemberName(),
            'segments' => config('extranet.segments', ['CM', 'CO', 'CD', 'FO']),
            'contents' => $contents,
            'filters' => [
                'search' => $search,
                'sort' => $sort,
                'direction' => $direction,
            ],
            'syncMeta' => $this->formatSyncMeta($syncJob),
            'mockApi' => (bool) config('extranet.mock_api', false),
        ]);
    }

    private function segmentComponent(string $segment): string
    {
        return match (strtoupper($segment)) {
            'FO' => 'FoExtranet',
            'CD' => 'CdExtranet',
            'CO' => 'CoExtranet',
            default => 'CmExtranet',
        };
    }

    private function resolveMemberCode(): string
    {
        return (string) (config('extranet.member_code') ?: config('nse.member_code') ?: '');
    }

    private function resolveMemberName(): string
    {
        $memberCode = $this->resolveMemberCode();

        try {
            $name = TmMargin::where('tm_cp_code', $memberCode)->value('tm_cp_name')
                ?? TmMargin::value('tm_cp_name');

            if (is_string($name) && trim($name) !== '') {
                return trim($name);
            }
        } catch (\Throwable) {
            // Fall back safely if margin snapshot is not populated yet.
        }

        return $memberCode !== '' ? "Trading Member ({$memberCode})" : config('app.name', 'NSE Member');
    }

    /**
     * Render date-grouped archive history browser.
     */
    public function archives(Request $request): Response
    {
        $scope = $this->safeScope((string) $request->query('scope', 'member'));
        $segment = $this->safeSegment((string) $request->query('segment', 'CM'));

        $treeByDate = $this->syncService->getArchiveTree($scope, $segment);
        $syncJob = $this->syncService->getLastSyncInfo($scope, $segment);

        return Inertia::render('Extranet/Archives', [
            'scope' => $scope,
            'segment' => $segment,
            'memberCode' => $this->resolveMemberCode(),
            'memberName' => $this->resolveMemberName(),
            'segments' => config('extranet.segments', ['CM', 'CO', 'CD', 'FO']),
            'treeByDate' => $treeByDate,
            'syncMeta' => $this->formatSyncMeta($syncJob),
        ]);
    }

    /**
     * Render Extranet API call & sync job logs (using NseApiLog + ExtranetSyncJob).
     */
    public function logs(Request $request): Response
    {
        $scope = $request->filled('scope') ? $this->safeScope((string) $request->query('scope')) : null;
        $segment = $request->filled('segment') ? $this->safeSegment((string) $request->query('segment')) : null;

        $query = NseApiLog::where('segment', 'like', 'extranet:%')
            ->orderByDesc('id');

        if ($scope && $segment) {
            $query->where('segment', "extranet:{$scope}:{$segment}");
        } elseif ($scope) {
            $query->where('segment', 'like', "extranet:{$scope}:%");
        } elseif ($segment) {
            $query->where('segment', 'like', "extranet:%:{$segment}");
        }

        $logs = $query->paginate(25)->withQueryString();
        $logs->through(function (NseApiLog $log): NseApiLog {
            if ($log->error_message !== null) {
                $log->error_message = formatAppErrorMessage('Request failed', $log->error_message);
            }

            return $log;
        });

        $syncJobs = ExtranetSyncJob::orderBy('scope')->orderBy('segment')->get()
            ->map(function (ExtranetSyncJob $job): ExtranetSyncJob {
                if ($job->error_message !== null) {
                    $job->error_message = formatAppErrorMessage('Extranet sync failed', $job->error_message);
                }

                return $job;
            });

        return Inertia::render('Extranet/Logs', [
            'logs' => $logs,
            'syncJobs' => $syncJobs,
            'memberCode' => $this->resolveMemberCode(),
            'memberName' => $this->resolveMemberName(),
            'filters' => [
                'scope' => $scope ?? '',
                'segment' => $segment ?? '',
            ],
            'segments' => config('extranet.segments', ['CM', 'CO', 'CD', 'FO']),
        ]);
    }

    /**
     * Async AJAX endpoint to sync a single Extranet folder level (matches /api/margins/refresh pattern).
     */
    public function sync(Request $request): JsonResponse
    {
        session()->save();

        $validated = $request->validate([
            'scope' => ['required', 'string', 'in:member,common'],
            'segment' => ['required', 'string', 'max:20'],
            'folder' => ['nullable', 'string', 'max:500'],
        ]);

        try {
            set_time_limit(0);

            $result = $this->syncService->syncFolder(
                $validated['scope'],
                $validated['segment'],
                $validated['folder'] ?? ''
            );

            return response()->json($result);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'status' => 'error',
                'message' => formatAppErrorMessage('Invalid Extranet request parameters.', $e),
            ], 422);
        } catch (\Throwable $e) {
            Log::error('Extranet sync failed: '.$e->getMessage());

            return response()->json([
                'status' => 'error',
                'message' => formatAppErrorMessage('Extranet sync failed. Please try again later.', $e),
            ], 500);
        }
    }

    /**
     * Prepare single file download (downloads, decompresses .gz, converts pipe CSV).
     */
    public function prepareDownload(Request $request, ExtranetContent $content): JsonResponse
    {
        session()->save();

        $validated = $request->validate([
            'source' => ['nullable', 'string', 'in:today,archive'],
            'date' => ['nullable', 'date'],
        ]);

        $source = $validated['source'] ?? 'today';
        $archiveDate = $validated['date'] ?? null;

        try {
            set_time_limit(0);
            $this->fileService->prepareDownload($content, $source, $archiveDate);

            return response()->json([
                'success' => true,
                'url' => route('extranet.download.serve', [
                    'content' => $content->id,
                    'source' => $source,
                    'date' => $archiveDate,
                ]),
            ]);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'success' => false,
                'message' => formatAppErrorMessage('Invalid Extranet download request.', $e),
            ], 422);
        } catch (\Throwable $e) {
            Log::error("Extranet prepareDownload failed for ID {$content->id}: ".$e->getMessage());

            return response()->json([
                'success' => false,
                'message' => formatAppErrorMessage('File download failed. Please try again later.', $e),
            ], 500);
        }
    }

    /**
     * Serve a prepared file from storage.
     */
    public function serveFile(Request $request, ExtranetContent $content): StreamedResponse|JsonResponse|RedirectResponse
    {
        $source = $request->query('source', 'today') === 'archive' ? 'archive' : 'today';
        $archiveDate = $request->query('date') ? (string) $request->query('date') : null;

        $relativePath = $this->fileService->buildRelativePath($content, $source, $archiveDate, false);

        if (! Storage::exists($relativePath)) {
            if ($request->wantsJson()) {
                return response()->json(['success' => false, 'message' => 'File not found on server.'], 404);
            }

            return redirect()->back()->with('error', 'File not found. Please retry download.');
        }

        return Storage::download($relativePath, basename($relativePath));
    }

    /**
     * Download & package multiple Extranet files into a ZIP archive.
     */
    public function prepareBulkDownload(Request $request): JsonResponse
    {
        session()->save();

        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:100'],
            'ids.*' => ['integer'],
            'source' => ['nullable', 'string', 'in:today,archive'],
            'date' => ['nullable', 'date'],
        ]);

        try {
            set_time_limit(0);
            $zipFilename = $this->fileService->createBulkZip(
                $validated['ids'],
                $validated['source'] ?? 'today',
                $validated['date'] ?? null
            );

            return response()->json([
                'success' => true,
                'url' => route('extranet.download.bulk', ['filename' => $zipFilename]),
            ]);
        } catch (InvalidArgumentException $e) {
            return response()->json([
                'success' => false,
                'message' => formatAppErrorMessage('Invalid bulk download request.', $e),
            ], 422);
        } catch (\Throwable $e) {
            Log::error('Extranet bulk download failed: '.$e->getMessage());

            return response()->json([
                'success' => false,
                'message' => formatAppErrorMessage('Bulk download failed. Please try again later.', $e),
            ], 500);
        }
    }

    /**
     * Serve temporary bulk ZIP archive and remove immediately after transfer.
     */
    public function serveBulkZip(string $filename): BinaryFileResponse
    {
        $absolutePath = $this->fileService->getBulkZipAbsolutePath($filename);

        return response()->download($absolutePath)->deleteFileAfterSend(true);
    }

    private function safeScope(string $scope): string
    {
        try {
            return $this->apiService->validateScope($scope);
        } catch (InvalidArgumentException) {
            return 'member';
        }
    }

    private function safeSegment(string $segment): string
    {
        try {
            return $this->apiService->validateSegment($segment);
        } catch (InvalidArgumentException) {
            return 'CM';
        }
    }

    private function safeFolder(string $folder): string
    {
        try {
            return $this->apiService->normalizeFolder($folder);
        } catch (InvalidArgumentException) {
            return '';
        }
    }

    private function formatSyncMeta(?ExtranetSyncJob $syncJob): array
    {
        if (! $syncJob) {
            return [
                'status' => 'idle',
                'lastSynced' => null,
                'lastSyncedAt' => null,
                'isToday' => false,
                'created' => 0,
                'updated' => 0,
                'deleted' => 0,
                'errorMessage' => null,
            ];
        }

        $syncedAt = $syncJob->last_synced_at?->timezone('Asia/Kolkata');

        return [
            'status' => $syncJob->status,
            'lastSynced' => $syncedAt?->format('h:i a'),
            'lastSyncedAt' => $syncedAt?->toIso8601String(),
            'isToday' => $syncedAt?->isToday() ?? false,
            'created' => $syncJob->created_count,
            'updated' => $syncJob->updated_count,
            'deleted' => $syncJob->deleted_count,
            'errorMessage' => $syncJob->error_message
                ? formatAppErrorMessage('Extranet sync failed. Please try again later.', $syncJob->error_message)
                : null,
        ];
    }
}
