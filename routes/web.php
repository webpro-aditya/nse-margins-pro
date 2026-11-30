<?php

use App\Http\Controllers\Auth\ChangePasswordController;
use App\Http\Controllers\Segments\CmController;
use App\Http\Controllers\Segments\EgrController;
use App\Http\Controllers\Segments\FoController;
use App\Http\Controllers\Segments\CdController;
use App\Http\Controllers\Segments\CoController;
use App\Http\Controllers\Auth\ForgotPasswordController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\MarginController;
use App\Http\Controllers\Auth\ResetPasswordController;
use App\Http\Controllers\ExtranetController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\Segments\SettlementController;
use App\Http\Controllers\Segments\SlbController;
use Illuminate\Foundation\Application;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
/*
|--------------------------------------------------------------------------
| Web Routes
|--------------------------------------------------------------------------
|
| Authentication routes are organized into two groups:
| 1. Guest routes — accessible only when NOT logged in (middleware: guest)
| 2. Auth routes — accessible only when logged in (middleware: auth)
|
| The 'guest' middleware redirects authenticated users to the dashboard.
| The 'auth' middleware redirects unauthenticated users to the login page.
|
*/

// Public routes (accessible to everyone)
Route::get('/', function () {
    return Inertia::render('Welcome', [
        'laravelVersion' => config('app.debug') ? Application::VERSION : null,
        'phpVersion' => config('app.debug') ? PHP_VERSION : null,
    ]);
})->name('home');

// Guest routes — redirect to dashboard if already authenticated
Route::middleware('guest')->group(function () {
    Route::get('/login', [LoginController::class, 'create'])->name('login');
    Route::post('/login', [LoginController::class, 'store']);

    Route::get('/forgot-password', [ForgotPasswordController::class, 'create'])->name('password.request');
    Route::post('/forgot-password', [ForgotPasswordController::class, 'store'])->name('password.email');

    Route::get('/reset-password/{token}', [ResetPasswordController::class, 'create'])->name('password.reset');
    Route::post('/reset-password', [ResetPasswordController::class, 'store'])->name('password.store');
});

// Authenticated routes — redirect to login if not authenticated
Route::middleware('auth')->group(function () {
    Route::post('/logout', [LoginController::class, 'destroy'])->name('logout');

    Route::get('/change-password', [ChangePasswordController::class, 'create'])->name('password.change');
    Route::put('/change-password', [ChangePasswordController::class, 'store'])->name('password.update');

    Route::get('/dashboard', [MarginController::class, 'dashboard'])
    ->middleware(['auth', 'verified'])
    ->name('dashboard');

    // V2 UI Routes
    Route::prefix('v2')->name('v2.')->middleware(['auth', 'verified'])->group(function () {
        Route::get('/dashboard', [MarginController::class, 'dashboardV2'])->name('dashboard');
        Route::get('/margins/{segment}', [MarginController::class, 'marginsV2'])->name('margins');
    });

    // V3 UI Routes (Sidebar layout)
    Route::prefix('v3')->name('v3.')->middleware(['auth', 'verified'])->group(function () {
        Route::get('/dashboard', [MarginController::class, 'dashboardV3'])->name('dashboard');
        Route::get('/margins/{segment}', [MarginController::class, 'marginsV3'])->name('margins');
    });

    // Profile routes removed as controller doesn't exist
    // Margin Pages
    Route::prefix('margins')->name('margins.')->group(function () {
        Route::get('/cm', [CmController::class, 'index'])->name('cm');
        Route::get('/egr', [EgrController::class, 'index'])->name('egr');
        Route::get('/fo', [FoController::class, 'index'])->name('fo');
        Route::get('/cd', [CdController::class, 'index'])->name('cd');
        Route::get('/co', [CoController::class, 'index'])->name('co');
        Route::get('/slb', [SlbController::class, 'index'])->name('slb');
        Route::get('/settlement', [SettlementController::class, 'index'])->name('settlement');
    });

    // API Routes for async ops
    Route::prefix('api/margins')->name('api.margins.')->group(function () {
        Route::post('/refresh', [MarginController::class, 'refresh'])->name('refresh');
        Route::post('/bulk-generate', [MarginController::class, 'triggerBulkGenerate'])->name('bulk-generate');
        Route::get('/bulk-download/{filename}', [MarginController::class, 'downloadBulkFile'])->name('bulk-download')->where('filename', '.*');
        Route::get('/settlement-securities', [MarginController::class, 'settlementSecurities'])->name('settlement-securities');
    });

    // Extranet Sync Pages & File Downloads
    Route::prefix('extranet')->name('extranet.')->middleware(['auth', 'verified'])->group(function () {
        Route::get('/', [ExtranetController::class, 'index'])->name('index');
        Route::get('/cm', [ExtranetController::class, 'cm'])->name('cm');
        Route::get('/fo', [ExtranetController::class, 'fo'])->name('fo');
        Route::get('/cd', [ExtranetController::class, 'cd'])->name('cd');
        Route::get('/co', [ExtranetController::class, 'co'])->name('co');
        Route::get('/archives', [ExtranetController::class, 'archives'])->name('archives');
        Route::get('/logs', [ExtranetController::class, 'logs'])->name('logs');
        Route::get('/download/serve/{content}', [ExtranetController::class, 'serveFile'])->name('download.serve');
        Route::get('/download/bulk/{filename}', [ExtranetController::class, 'serveBulkZip'])->name('download.bulk');
    });

    // Extranet Async Sync & Download Prep APIs
    Route::prefix('api/extranet')->name('api.extranet.')->middleware(['auth', 'verified'])->group(function () {
        Route::post('/sync', [ExtranetController::class, 'sync'])->name('sync');
        Route::post('/download/prepare/{content}', [ExtranetController::class, 'prepareDownload'])->name('download.prepare');
        Route::post('/download/bulk-prepare', [ExtranetController::class, 'prepareBulkDownload'])->name('download.bulk-prepare');
    });
});