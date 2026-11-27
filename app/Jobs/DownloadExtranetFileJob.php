<?php

namespace App\Jobs;

use App\Models\ExtranetContent;
use App\Services\Extranet\ExtranetFileService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class DownloadExtranetFileJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $timeout = 600;

    public int $tries = 2;

    public function __construct(
        public readonly int $contentId,
        public readonly string $source = 'today',
        public readonly ?string $archiveDate = null
    ) {}

    public function handle(ExtranetFileService $fileService): string
    {
        $content = ExtranetContent::findOrFail($this->contentId);

        return $fileService->prepareDownload($content, $this->source, $this->archiveDate);
    }
}
