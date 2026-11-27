<?php

use Illuminate\Support\Facades\Schedule;
use App\Jobs\FetchMwplJob;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

// Scheduled MWPL fetch
Schedule::job(new FetchMwplJob)
    ->everyFiveMinutes()
    ->between('9:15', '15:35')
    ->weekdays();

// Scheduled Margin Auto-Refresh
if (config('nse.auto_refresh.enabled', true)) {
    $segments = config('nse.auto_refresh.segments', ['cm']);
    $marketOpen = config('nse.auto_refresh.market_open', '09:15');
    $marketClose = config('nse.auto_refresh.market_close', '15:35');

    foreach ($segments as $segment) {
        $types = strtolower($segment) === 'cd'
            ? 'tm'
            : (in_array(strtolower($segment), ['fo', 'co']) ? 'tm,cli' : 'tm,security,settlement');

        Schedule::command("margins:auto-refresh --segment={$segment} --types={$types}")
            ->everyThirtySeconds()
            ->between($marketOpen, $marketClose)
            ->weekdays()
            ->withoutOverlapping(60)
            ->runInBackground();
    }
}

// Scheduled NSE Extranet Sync
if (config('extranet.cron_enabled', true)) {
    Schedule::command('nse:extranet-sync --scope=member')
        ->dailyAt('05:00')
        ->timezone('Asia/Kolkata')
        ->withoutOverlapping()
        ->onOneServer();

    Schedule::command('nse:extranet-sync --scope=common')
        ->dailyAt('06:00')
        ->timezone('Asia/Kolkata')
        ->withoutOverlapping()
        ->onOneServer();
}

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');
