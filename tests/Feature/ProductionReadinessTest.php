<?php

namespace Tests\Feature;

use App\Models\User;
use App\Repositories\Contracts\MarginRepositoryInterface;
use App\Services\Auth\PasswordResetService;
use App\Services\MarginService;
use App\Services\Nse\NseApiService;
use App\Services\Nse\NseTokenService;
use Illuminate\Contracts\Broadcasting\Factory as BroadcastFactory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Redis;
use Illuminate\Support\Facades\Route;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ProductionReadinessTest extends TestCase
{
    use RefreshDatabase;

    public function test_live_slb_404_does_not_fabricate_mock_margins(): void
    {
        config([
            'nse.mock_api' => false,
            'nse.member_code' => '12345',
            'nse.consumer_key' => 'test-consumer-key',
        ]);

        $tokenMock = $this->mock(NseTokenService::class);
        $tokenMock->shouldReceive('getToken')
            ->once()
            ->with('slb')
            ->andReturn([
                'enc_access_token' => 'test-token',
                'key' => base64_encode(str_repeat('a', 32)),
                'iv' => base64_encode(str_repeat('b', 16)),
            ]);

        Http::fake([
            '*' => Http::response(['message' => 'Not Found'], 404),
        ]);

        /** @var NseApiService $apiService */
        $apiService = app(NseApiService::class);
        $result = $apiService->getTmMargins('12345', 'slb');

        $this->assertSame([], $result);
    }

    public function test_broadcast_failure_does_not_abort_margin_refresh_and_non_redis_cache_clear_is_safe(): void
    {
        config([
            'nse.mock_api' => false,
            'nse.member_code' => '12345',
            'cache.default' => 'array',
        ]);
        Cache::setDefaultDriver('array');

        Redis::shouldReceive('connection')->never();

        /** @var MarginRepositoryInterface $repo */
        $repo = app(MarginRepositoryInterface::class);
        $repo->saveTmMargins([
            [
                'tm_cp_code' => '12345',
                'tm_cp_name' => 'PRODUCTION BROKER LTD',
                'segment' => 'CM',
                'margin_date' => now()->toDateString(),
            ],
        ]);

        $this->assertDatabaseHas('tm_margins', [
            'tm_cp_code' => '12345',
            'tm_cp_name' => 'PRODUCTION BROKER LTD',
            'segment' => 'CM',
        ]);

        $apiMock = $this->mock(NseApiService::class);
        $apiMock->shouldReceive('getTmMargins')
            ->once()
            ->with('12345', 'cm')
            ->andReturn([]);

        $broadcastFactory = $this->mock(BroadcastFactory::class);
        $broadcastFactory->shouldReceive('event')
            ->andThrow(new \RuntimeException('Reverb server unavailable'));

        /** @var MarginService $marginService */
        $marginService = app(MarginService::class);
        $marginService->refreshMargins('tm', 'cm');

        $this->assertTrue(true);
    }

    public function test_inertia_error_pages_render_without_leaking_details_when_debug_disabled(): void
    {
        config(['app.debug' => false]);

        Route::get('/_prod-test-403', fn () => abort(403));
        Route::get('/_prod-test-500', function () {
            throw new \RuntimeException('Sensitive internal DB host 10.9.8.7');
        });

        $this->get('/_prod-test-403')
            ->assertStatus(403)
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Error')
                ->where('status', 403));

        $response500 = $this->get('/_prod-test-500');
        $response500->assertStatus(500)
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Error')
                ->where('status', 500));

        $this->assertStringNotContainsString(
            'Sensitive internal DB host 10.9.8.7',
            (string) $response500->getContent()
        );
    }

    public function test_home_hides_versions_when_debug_disabled_and_controllers_handle_null_member_code(): void
    {
        $user = User::factory()->create();

        config([
            'app.debug' => false,
            'nse.mock_api' => false,
            'nse.member_code' => null,
        ]);

        $this->get('/')
            ->assertStatus(200)
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Welcome')
                ->where('laravelVersion', null)
                ->where('phpVersion', null));

        $this->actingAs($user)->get('/dashboard')->assertStatus(200);
        $this->actingAs($user)->get('/margins/cm')->assertStatus(200);
        $this->actingAs($user)->get('/margins/slb')->assertStatus(200);
    }

    public function test_change_password_fails_gracefully_when_service_returns_false(): void
    {
        $user = User::factory()->create();

        $serviceMock = $this->mock(PasswordResetService::class);
        $serviceMock->shouldReceive('changePassword')
            ->once()
            ->andReturn(false);

        $response = $this->actingAs($user)->put('/change-password', [
            'current_password' => 'password',
            'password' => 'StrongPass#2026',
            'password_confirmation' => 'StrongPass#2026',
        ]);

        $response->assertSessionHasErrors('current_password');
        $response->assertSessionMissing('success');
    }
}
