<?php

namespace Tests\Feature;

use App\Models\ExtranetContent;
use App\Models\ExtranetSyncJob;
use App\Models\NseApiLog;
use App\Models\User;
use App\Services\Extranet\ExtranetApiService;
use App\Services\Extranet\ExtranetSyncService;
use App\Services\Extranet\ExtranetTokenService;
use App\Services\MarginService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use InvalidArgumentException;
use Tests\TestCase;

class ExtranetIntegrationTest extends TestCase
{
    use RefreshDatabase;

    private string $aesSecretB64;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Cache::flush();

        $this->aesSecretB64 = base64_encode(str_repeat('K', 32));

        config([
            'extranet.base_url' => 'https://extranet.example.test',
            'extranet.version' => 'v1',
            'extranet.member_code' => '90377',
            'extranet.login_id' => 'testuser',
            'extranet.password' => 'SecretPass123',
            'extranet.secret' => $this->aesSecretB64,
            'extranet.mock_api' => false,
            'extranet.ssl_verify' => true,
        ]);
    }

    public function test_extranet_token_service_encrypts_password_caches_token_and_redacts_logs(): void
    {
        Http::fake([
            'https://extranet.example.test/login/v1' => Http::response([
                'status' => 'success',
                'token' => 'jwt-extranet-token-123',
            ], 200),
        ]);

        /** @var ExtranetTokenService $tokenService */
        $tokenService = app(ExtranetTokenService::class);
        $token1 = $tokenService->getToken();
        $token2 = $tokenService->getToken();

        $this->assertSame('jwt-extranet-token-123', $token1);
        $this->assertSame('jwt-extranet-token-123', $token2);

        Http::assertSentCount(1);
        Http::assertSent(function ($request) {
            $expectedCipher = encryptExtranetPassword('SecretPass123', $this->aesSecretB64);

            return $request->url() === 'https://extranet.example.test/login/v1'
                && $request['memberCode'] === '90377'
                && $request['loginId'] === 'testuser'
                && $request['password'] === $expectedCipher;
        });

        $log = NseApiLog::where('segment', 'extranet:auth')->first();
        $this->assertNotNull($log);
        $this->assertSame('[REDACTED]', $log->request_payload['password']);
    }

    public function test_extranet_sync_handles_401_retry_and_tracks_created_updated_deleted(): void
    {
        $contentCalls = 0;

        Http::fake(function ($request) use (&$contentCalls) {
            $url = $request->url();

            if (str_contains($url, '/login/v1')) {
                return Http::response([
                    'status' => 'success',
                    'token' => 'token-attempt-'.($contentCalls + 1),
                ], 200);
            }

            if (str_contains($url, '/member/content/v1')) {
                $contentCalls++;
                if ($contentCalls === 1) {
                    return Http::response(['message' => 'Unauthorized'], 401);
                }

                if ($contentCalls === 2) {
                    return Http::response([
                        'status' => 'success',
                        'data' => [
                            [
                                'type' => 'Folder',
                                'name' => 'Reports',
                                'size' => 0,
                                'lastUpdated' => '2026-11-27 10:00:00',
                            ],
                            [
                                'type' => 'File',
                                'name' => 'CM_MG13_90377.csv',
                                'size' => 1024,
                                'lastUpdated' => '2026-11-27 10:00:00',
                            ],
                        ],
                    ], 200);
                }

                return Http::response([
                    'status' => 'success',
                    'data' => [
                        [
                            'type' => 'File',
                            'name' => 'CM_MG13_90377.csv',
                            'size' => 2048,
                            'lastUpdated' => '2026-11-27 10:15:00',
                        ],
                        [
                            'type' => 'File',
                            'name' => 'CM_NEW.csv',
                            'size' => 512,
                            'lastUpdated' => '2026-11-27 10:15:00',
                        ],
                    ],
                ], 200);
            }

            return Http::response([], 404);
        });

        /** @var ExtranetSyncService $syncService */
        $syncService = app(ExtranetSyncService::class);

        $first = $syncService->syncFolder('member', 'CM', '');
        $this->assertSame('ok', $first['status']);
        $this->assertSame(2, $first['created']);
        $this->assertSame(0, $first['updated']);
        $this->assertSame(0, $first['deleted']);

        $second = $syncService->syncFolder('member', 'CM', '');
        $this->assertSame(1, $second['created']);
        $this->assertSame(1, $second['updated']);
        $this->assertSame(1, $second['deleted']);

        $this->assertDatabaseHas('extranet_contents', [
            'scope' => 'member',
            'segment' => 'CM',
            'name' => 'CM_NEW.csv',
        ]);
        $this->assertDatabaseMissing('extranet_contents', [
            'scope' => 'member',
            'segment' => 'CM',
            'name' => 'Reports',
        ]);

        $syncJob = ExtranetSyncJob::where('scope', 'member')->where('segment', 'CM')->first();
        $this->assertNotNull($syncJob);
        $this->assertSame('completed', $syncJob->status);
    }

    public function test_extranet_search_escapes_wildcards_and_blocks_path_traversal(): void
    {
        ExtranetContent::create([
            'scope' => 'common',
            'segment' => 'FO',
            'parent_folder' => 'root',
            'name' => 'FO_100%_MARGIN.csv',
            'type' => 'File',
            'path' => 'FO/FO_100%_MARGIN.csv',
            'size' => 100,
        ]);

        ExtranetContent::create([
            'scope' => 'common',
            'segment' => 'FO',
            'parent_folder' => 'root',
            'name' => 'FO_REGULAR.csv',
            'type' => 'File',
            'path' => 'FO/FO_REGULAR.csv',
            'size' => 100,
        ]);

        /** @var ExtranetSyncService $syncService */
        $syncService = app(ExtranetSyncService::class);
        $results = $syncService->getPaginatedContents('common', 'FO', '', ['search' => '%']);

        $this->assertCount(1, $results->items());
        $this->assertSame('FO_100%_MARGIN.csv', $results->items()[0]->name);

        $this->expectException(InvalidArgumentException::class);
        app(ExtranetApiService::class)->normalizeFolder('../secret');
    }

    public function test_extranet_file_download_decompresses_gz_converts_pipe_to_csv_and_creates_bulk_zip(): void
    {
        $user = User::factory()->create();

        $gzTemp = tempnam(sys_get_temp_dir(), 'ext_gz_');
        $gz = gzopen($gzTemp, 'wb9');
        gzwrite($gz, "TM_CODE|SEG|AMOUNT\n90377|CM|1500\n");
        gzclose($gz);
        $gzBinary = file_get_contents($gzTemp);
        @unlink($gzTemp);

        $file = ExtranetContent::create([
            'scope' => 'member',
            'segment' => 'CM',
            'parent_folder' => 'Reports',
            'name' => 'MG13_REPORT.lis.gz',
            'type' => 'File',
            'path' => 'CM/Reports/MG13_REPORT.lis.gz',
            'size' => strlen((string) $gzBinary),
            'nse_created_at' => now(),
            'nse_modified_at' => now(),
        ]);

        Http::fake([
            'https://extranet.example.test/login/v1' => Http::response([
                'status' => 'success',
                'token' => 'valid-jwt-token',
            ], 200),
            'https://extranet.example.test/member/file/download/v1*' => Http::response($gzBinary, 200, [
                'Content-Type' => 'application/octet-stream',
            ]),
        ]);

        $prepareResp = $this->actingAs($user)
            ->postJson("/api/extranet/download/prepare/{$file->id}", ['source' => 'today']);

        $prepareResp->assertStatus(200)
            ->assertJsonPath('success', true);

        $serveResp = $this->actingAs($user)
            ->get("/extranet/download/serve/{$file->id}?source=today");

        $serveResp->assertStatus(200);

        $storedRelative = 'extranet/member/'.now()->format('Y-m-d').'/CM/Reports/MG13_REPORT.lis';
        $this->assertTrue(Storage::exists($storedRelative));
        $csvContent = Storage::get($storedRelative);
        $this->assertStringContainsString('TM_CODE,SEG,AMOUNT', $csvContent);
        $this->assertStringContainsString('90377,CM,1500', $csvContent);

        $bulkResp = $this->actingAs($user)
            ->postJson('/api/extranet/download/bulk-prepare', [
                'ids' => [$file->id],
                'source' => 'today',
            ]);

        $bulkResp->assertStatus(200)
            ->assertJsonPath('success', true);

        $bulkUrl = $bulkResp->json('url');
        $this->assertStringContainsString('/extranet/download/bulk/', $bulkUrl);
        $this->actingAs($user)->get($bulkUrl)->assertStatus(200);
    }

    public function test_extranet_routes_require_authentication_and_render_for_verified_users(): void
    {
        $this->get('/extranet')->assertRedirect('/login');
        $this->get('/extranet/cm')->assertRedirect('/login');
        $this->get('/extranet/fo')->assertRedirect('/login');
        $this->get('/extranet/cd')->assertRedirect('/login');
        $this->get('/extranet/co')->assertRedirect('/login');

        $user = User::factory()->create([
            'email_verified_at' => now(),
        ]);

        $this->actingAs($user)->get('/extranet')->assertStatus(200);
        $this->actingAs($user)->get('/extranet/cm')->assertStatus(200);
        $this->actingAs($user)->get('/extranet/fo')->assertStatus(200);
        $this->actingAs($user)->get('/extranet/cd')->assertStatus(200);
        $this->actingAs($user)->get('/extranet/co')->assertStatus(200);
        $this->actingAs($user)->get('/extranet/archives')->assertStatus(200);
        $this->actingAs($user)->get('/extranet/logs')->assertStatus(200);
    }

    public function test_error_details_are_hidden_when_app_debug_is_false_and_shown_when_true(): void
    {
        $user = User::factory()->create([
            'email_verified_at' => now(),
        ]);

        ExtranetSyncJob::create([
            'scope' => 'member',
            'segment' => 'CM',
            'status' => 'failed',
            'error_message' => 'Sensitive NSE Code 701 detail',
        ]);

        NseApiLog::create([
            'segment' => 'extranet:member:CM',
            'endpoint' => 'member/content/2.0',
            'response_status' => 500,
            'error_message' => 'Internal cURL error 28 trace',
            'duration_ms' => 120,
        ]);

        // 1. APP_DEBUG = false: never leak details
        config(['app.debug' => false]);

        $this->assertSame(
            'Operation failed.',
            formatAppErrorMessage('Operation failed.', new \RuntimeException('Sensitive secret failure'))
        );

        $invalidResp = $this->actingAs($user)
            ->postJson('/api/extranet/sync', [
                'scope' => 'member',
                'segment' => 'BAD_SEG',
            ]);
        $invalidResp->assertStatus(422)
            ->assertJsonPath('status', 'error');
        $this->assertStringNotContainsString('BAD_SEG', (string) $invalidResp->json('message'));

        $this->actingAs($user)
            ->get('/extranet/cm')
            ->assertStatus(200)
            ->assertInertia(function (AssertableInertia $page): void {
                $props = $page->toArray()['props'];
                $this->assertFalse($props['appDebug']);
                $this->assertStringNotContainsString('701', (string) ($props['syncMeta']['errorMessage'] ?? ''));
            });

        $this->actingAs($user)
            ->get('/extranet/logs')
            ->assertStatus(200)
            ->assertInertia(function (AssertableInertia $page): void {
                $props = $page->toArray()['props'];
                $this->assertStringNotContainsString('cURL error 28', (string) ($props['logs']['data'][0]['error_message'] ?? ''));
                $this->assertStringNotContainsString('701', (string) ($props['syncJobs'][0]['error_message'] ?? ''));
            });

        // 2. APP_DEBUG = true: include detailed error context
        config(['app.debug' => true]);

        $this->assertStringContainsString(
            'Sensitive secret failure',
            formatAppErrorMessage('Operation failed.', new \RuntimeException('Sensitive secret failure'))
        );

        $invalidDebugResp = $this->actingAs($user)
            ->postJson('/api/extranet/sync', [
                'scope' => 'member',
                'segment' => 'BAD_SEG',
            ]);
        $invalidDebugResp->assertStatus(422);
        $this->assertStringContainsString('BAD_SEG', (string) $invalidDebugResp->json('message'));

        $this->actingAs($user)
            ->get('/extranet/cm')
            ->assertStatus(200)
            ->assertInertia(function (AssertableInertia $page): void {
                $props = $page->toArray()['props'];
                $this->assertTrue($props['appDebug']);
                $this->assertStringContainsString('701', (string) ($props['syncMeta']['errorMessage'] ?? ''));
            });

        $this->actingAs($user)
            ->get('/extranet/logs')
            ->assertStatus(200)
            ->assertInertia(function (AssertableInertia $page): void {
                $props = $page->toArray()['props'];
                $this->assertStringContainsString('cURL error 28', (string) ($props['logs']['data'][0]['error_message'] ?? ''));
                $this->assertStringContainsString('701', (string) ($props['syncJobs'][0]['error_message'] ?? ''));
            });

        // 3. Verify MarginController error gating on APP_DEBUG false vs true
        $mockMargin = $this->mock(MarginService::class);
        $mockMargin->shouldReceive('getDashboardData')
            ->twice()
            ->andThrow(new \RuntimeException('Sensitive DB connection error xyz'));

        config(['app.debug' => false]);
        $this->actingAs($user)
            ->get('/dashboard')
            ->assertStatus(200)
            ->assertInertia(function (AssertableInertia $page): void {
                $error = (string) ($page->toArray()['props']['error'] ?? '');
                $this->assertSame('Unable to load dashboard data. Please try again later.', $error);
                $this->assertStringNotContainsString('Sensitive DB connection error xyz', $error);
            });

        config(['app.debug' => true]);
        $this->actingAs($user)
            ->get('/dashboard')
            ->assertStatus(200)
            ->assertInertia(function (AssertableInertia $page): void {
                $error = (string) ($page->toArray()['props']['error'] ?? '');
                $this->assertStringContainsString('Sensitive DB connection error xyz', $error);
            });
    }
}
