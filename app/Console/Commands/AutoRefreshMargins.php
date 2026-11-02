<?php

namespace App\Console\Commands;

use App\Services\MarginService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class AutoRefreshMargins extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'margins:auto-refresh 
                            {--segment=cm : Segment to refresh (cm, slb, fo, cd, co, egr)}
                            {--types=tm,security,settlement : Comma-separated margin types (total, tm, security, settlement, cli, cm)}';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Fetch latest margin data from NSE API and broadcast updates to clients';

    /**
     * Execute the console command.
     */
    public function handle(MarginService $marginService): int
    {
        $segment = strtolower($this->option('segment') ?: 'cm');
        $typesInput = $this->option('types') ?: 'tm,security,settlement';
        $types = array_filter(array_map('trim', explode(',', $typesInput)));

        $this->info("Starting auto-refresh for segment [{$segment}] with types: " . implode(', ', $types));
        Log::channel('daily')->info("AutoRefreshMargins started for segment [{$segment}]", ['types' => $types]);

        foreach ($types as $type) {
            try {
                if ($type === 'total') {
                    if (!in_array($segment, ['slb', 'egr'])) {
                        $marginService->refreshMargins('cm', $segment);
                    }
                    $marginService->refreshMargins('tm', $segment);
                } else {
                    $marginService->refreshMargins($type, $segment);
                }
                $this->info("✓ Successfully refreshed [{$type}] for segment [{$segment}]");
            } catch (\Throwable $e) {
                $this->error("✗ Failed to refresh [{$type}] for [{$segment}]: " . $e->getMessage());
                Log::channel('daily')->error("AutoRefreshMargins error for [{$type}] / [{$segment}]: " . $e->getMessage(), [
                    'exception' => $e
                ]);
            }
        }

        $this->info("Auto-refresh completed for [{$segment}].");
        return self::SUCCESS;
    }
}

