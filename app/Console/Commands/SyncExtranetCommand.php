<?php

namespace App\Console\Commands;

use App\Jobs\SyncExtranetFoldersJob;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class SyncExtranetCommand extends Command
{
    protected $signature = 'nse:extranet-sync
        {--scope=all : Extranet scope (member, common, or all)}
        {--segment=all : Segment code (CM, CO, CD, FO, or all)}';

    protected $description = 'Synchronize NSE Extranet Member and Common folder contents';

    public function handle(): int
    {
        if (! config('extranet.cron_enabled', true)) {
            $this->info('NSE Extranet scheduled sync is disabled in config.');

            return self::SUCCESS;
        }

        $scopeOpt = strtolower((string) $this->option('scope'));
        $segmentOpt = strtoupper((string) $this->option('segment'));

        $scopes = $scopeOpt === 'all'
            ? config('extranet.scopes', ['member', 'common'])
            : [$scopeOpt];

        $segments = $segmentOpt === 'ALL'
            ? config('extranet.segments', ['CM', 'CO', 'CD', 'FO'])
            : [$segmentOpt];

        foreach ($scopes as $scope) {
            foreach ($segments as $segment) {
                try {
                    SyncExtranetFoldersJob::dispatchSync($scope, $segment, '');
                    $this->info("Synced Extranet [{$scope} / {$segment}]");
                } catch (\Throwable $e) {
                    Log::error("Scheduled Extranet sync failed for {$scope}/{$segment}: ".$e->getMessage());
                    $this->error("Failed Extranet [{$scope} / {$segment}]: ".$e->getMessage());
                }
            }
        }

        return self::SUCCESS;
    }
}
