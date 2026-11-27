<?php

namespace App\Services\Extranet;

use App\Models\ExtranetContent;
use App\Models\ExtranetSyncJob;
use Carbon\Carbon;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ExtranetSyncService
{
    public function __construct(
        private readonly ExtranetApiService $apiService
    ) {}

    /**
     * Synchronize one Extranet folder level safely under a distributed cache lock.
     *
     * @return array{status: string, created: int, updated: int, deleted: int, hasChanges: bool, message: string, lastSynced: string}
     */
    public function syncFolder(string $scope, string $segment, ?string $folder = ''): array
    {
        $scope = $this->apiService->validateScope($scope);
        $segment = $this->apiService->validateSegment($segment);
        $folder = $this->apiService->normalizeFolder($folder);
        $parent = $folder ?: 'root';

        $lockKey = $this->buildLockKey($scope, $segment, $parent);
        $lock = Cache::lock($lockKey, 60);

        if (! $lock->get()) {
            return [
                'status' => 'in_progress',
                'created' => 0,
                'updated' => 0,
                'deleted' => 0,
                'hasChanges' => false,
                'message' => 'Sync already in progress for this folder.',
                'lastSynced' => Carbon::now('Asia/Kolkata')->format('h:i a'),
            ];
        }

        $syncJob = ExtranetSyncJob::updateOrCreate(
            ['scope' => $scope, 'segment' => $segment],
            ['status' => 'syncing', 'error_message' => null]
        );

        try {
            $apiResponse = $this->apiService->listFolderContents($scope, $segment, $folder);
            $items = is_array($apiResponse['data'] ?? null) ? $apiResponse['data'] : [];

            $created = 0;
            $updated = 0;
            $deleted = 0;

            $existingItems = ExtranetContent::where('scope', $scope)
                ->where('segment', $segment)
                ->where('parent_folder', $parent)
                ->get()
                ->keyBy('name');

            $apiNames = [];
            $inserts = [];
            $now = now();

            foreach ($items as $item) {
                $rawName = (string) ($item['name'] ?? '');
                $name = $this->sanitizeName($rawName);
                if ($name === '') {
                    continue;
                }

                $type = (string) ($item['type'] ?? 'File');
                $apiNames[] = $name;

                $fullPath = ltrim(
                    $segment.'/'.($parent !== 'root' ? $parent.'/' : '').$name,
                    '/'
                );

                $rawDate = $item['lastUpdated'] ?? $item['lastModified'] ?? null;
                $apiDate = $rawDate ? Carbon::parse((string) $rawDate) : null;
                $existing = $existingItems->get($name);

                if (! $existing) {
                    $inserts[] = [
                        'scope' => $scope,
                        'segment' => $segment,
                        'parent_folder' => $parent,
                        'name' => $name,
                        'type' => $type,
                        'path' => $fullPath,
                        'size' => (int) ($item['size'] ?? 0),
                        'nse_created_at' => $apiDate,
                        'nse_modified_at' => $apiDate,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                    $created++;
                } elseif ($apiDate && (! $existing->nse_modified_at || $apiDate->gt($existing->nse_modified_at))) {
                    $existing->update([
                        'size' => (int) ($item['size'] ?? 0),
                        'nse_modified_at' => $apiDate,
                    ]);
                    $updated++;
                }
            }

            if (! empty($inserts)) {
                foreach (array_chunk($inserts, 500) as $chunk) {
                    ExtranetContent::insert($chunk);
                }
            }

            $dbNames = $existingItems->keys()->all();
            $toDelete = array_values(array_diff($dbNames, $apiNames));

            if (! empty($toDelete)) {
                ExtranetContent::where('scope', $scope)
                    ->where('segment', $segment)
                    ->where('parent_folder', $parent)
                    ->whereIn('name', $toDelete)
                    ->delete();
                $deleted = count($toDelete);
            }

            $this->bumpCacheVersion($scope, $segment, $parent);

            $syncJob->update([
                'status' => 'completed',
                'last_synced_at' => $now,
                'created_count' => $created,
                'updated_count' => $updated,
                'deleted_count' => $deleted,
                'error_message' => null,
            ]);

            $hasChanges = ($created + $updated + $deleted) > 0;

            return [
                'status' => 'ok',
                'created' => $created,
                'updated' => $updated,
                'deleted' => $deleted,
                'hasChanges' => $hasChanges,
                'message' => $hasChanges
                    ? "Updated ({$created} new, {$updated} modified, {$deleted} removed)"
                    : 'Already up to date',
                'lastSynced' => Carbon::now('Asia/Kolkata')->format('h:i a'),
            ];
        } catch (\Throwable $e) {
            $syncJob->update([
                'status' => 'failed',
                'error_message' => Str::limit($e->getMessage(), 500),
            ]);

            throw $e;
        } finally {
            $lock->release();
        }
    }

    /**
     * Paginated folder contents query with wildcard-safe search and SQL folder-timestamp rollup.
     */
    public function getPaginatedContents(string $scope, string $segment, ?string $folder = '', array $filters = []): LengthAwarePaginator
    {
        $scope = $this->apiService->validateScope($scope);
        $segment = $this->apiService->validateSegment($segment);
        $folder = $this->apiService->normalizeFolder($folder);
        $parent = $folder ?: 'root';

        $search = trim((string) ($filters['search'] ?? ''));
        $sort = (string) ($filters['sort'] ?? 'nse_modified_at');
        $direction = strtolower((string) ($filters['direction'] ?? 'desc')) === 'asc' ? 'asc' : 'desc';
        $perPage = (int) ($filters['per_page'] ?? config('extranet.per_page', 15));

        $allowedSorts = ['name', 'nse_created_at', 'nse_modified_at'];
        if (! in_array($sort, $allowedSorts, true)) {
            $sort = 'nse_modified_at';
        }

        $query = ExtranetContent::select([
            'id',
            'scope',
            'segment',
            'parent_folder',
            'name',
            'type',
            'path',
            'size',
            'is_downloaded',
            'nse_created_at',
            'nse_modified_at',
            'created_at',
        ])
            ->where('scope', $scope)
            ->where('segment', $segment)
            ->where('parent_folder', $parent);

        if ($search !== '') {
            $escaped = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], Str::limit($search, 100, ''));
            $query->whereRaw("name LIKE ? ESCAPE '!'", ["%{$escaped}%"]);
        }

        $paginated = $query
            ->orderBy('type', 'desc')
            ->orderBy($sort, $direction)
            ->paginate(max(5, min(100, $perPage)))
            ->withQueryString();

        $collection = $this->attachFolderLatestTimestamps($paginated->getCollection(), $scope, $segment);
        $paginated->setCollection($collection);

        return $paginated;
    }

    /**
     * Build date-grouped archive tree for historical files/folders modified prior to today.
     *
     * @return array<string, array<string, mixed>>
     */
    public function getArchiveTree(string $scope, string $segment): array
    {
        $scope = $this->apiService->validateScope($scope);
        $segment = $this->apiService->validateSegment($segment);

        $today = Carbon::today();

        $records = ExtranetContent::where('scope', $scope)
            ->where('segment', $segment)
            ->whereNotNull('nse_modified_at')
            ->whereDate('nse_modified_at', '<', $today)
            ->orderByDesc('nse_modified_at')
            ->get();

        if ($records->isEmpty()) {
            return [];
        }

        $grouped = $records->groupBy(fn (ExtranetContent $item) => $item->nse_modified_at?->format('Y-m-d') ?? 'unknown');
        $treeByDate = [];

        foreach ($grouped as $date => $items) {
            $nodes = [];

            foreach ($items as $item) {
                $parts = array_values(array_filter(explode('/', $item->path)));
                $current = &$nodes;

                foreach ($parts as $index => $part) {
                    if (! isset($current[$part])) {
                        $current[$part] = [
                            'name' => $part,
                            'meta' => null,
                            'children' => [],
                        ];
                    }

                    if ($index === count($parts) - 1) {
                        $current[$part]['meta'] = [
                            'id' => $item->id,
                            'name' => $item->name,
                            'type' => $item->type,
                            'size' => $item->size,
                            'is_downloaded' => $item->is_downloaded,
                            'nse_modified_at' => $item->nse_modified_at?->timezone('Asia/Kolkata')->format('Y-m-d h:i A'),
                        ];
                    }

                    $current = &$current[$part]['children'];
                }
                unset($current);
            }

            $treeByDate[$date] = $this->normalizeTreeValues($nodes);
        }

        return $treeByDate;
    }

    public function getLastSyncInfo(string $scope, string $segment): ?ExtranetSyncJob
    {
        return ExtranetSyncJob::where('scope', $scope)
            ->where('segment', $segment)
            ->first();
    }

    private function normalizeTreeValues(array $assocTree): array
    {
        $result = [];
        foreach ($assocTree as $node) {
            $node['children'] = $this->normalizeTreeValues($node['children'] ?? []);
            $result[] = $node;
        }

        return $result;
    }

    private function attachFolderLatestTimestamps($contents, string $scope, string $segment)
    {
        $folderPaths = $contents
            ->where('type', 'Folder')
            ->pluck('path')
            ->map(fn (string $path) => Str::after($path, $segment.'/'))
            ->filter()
            ->values()
            ->all();

        if (empty($folderPaths)) {
            return $contents;
        }

        $children = ExtranetContent::where('scope', $scope)
            ->where('segment', $segment)
            ->whereIn('parent_folder', $folderPaths)
            ->select('parent_folder', DB::raw('MAX(nse_modified_at) as latest_modified'))
            ->groupBy('parent_folder')
            ->get()
            ->keyBy('parent_folder');

        return $contents->map(function (ExtranetContent $item) use ($children, $segment) {
            if ($item->type !== 'Folder') {
                return $item;
            }

            $folderKey = Str::after($item->path, $segment.'/');
            $child = $children->get($folderKey);

            if ($child && $child->latest_modified) {
                $item->nse_modified_at = Carbon::parse($child->latest_modified);
            }

            return $item;
        });
    }

    private function sanitizeName(string $value): string
    {
        $value = preg_replace('/[\x00-\x1F\x7F\xA0]/u', '', $value) ?? '';
        $value = preg_replace('/\s+/', ' ', $value) ?? '';

        return trim($value);
    }

    private function buildLockKey(string $scope, string $segment, string $parent): string
    {
        return "extranet:sync:{$scope}:{$segment}:".md5($parent);
    }

    private function bumpCacheVersion(string $scope, string $segment, string $parent): void
    {
        $key = "extranet:ver:{$scope}:{$segment}:".md5($parent);
        if (Cache::has($key)) {
            Cache::increment($key);
        } else {
            Cache::put($key, 2, now()->addDay());
        }
    }
}
