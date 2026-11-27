<?php

namespace App\Jobs;

use App\Services\Extranet\ExtranetSyncService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Str;

class SyncExtranetFoldersJob implements ShouldBeUnique, ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $timeout = 1800;

    public int $tries = 3;

    public int $uniqueFor = 30;

    public function __construct(
        public readonly string $scope,
        public readonly string $segment,
        public readonly string $folder = ''
    ) {}

    public function uniqueId(): string
    {
        return strtolower($this->scope).'_'.Str::upper($this->segment).'_'.md5($this->folder);
    }

    public function handle(ExtranetSyncService $syncService): array
    {
        return $syncService->syncFolder($this->scope, $this->segment, $this->folder);
    }
}
