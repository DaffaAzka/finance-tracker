<?php

namespace Tests\Unit;

use App\Services\AI\GroqService;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Tests\TestCase;

class GroqServiceTest extends TestCase
{
    public function test_returns_trimmed_response_on_success(): void
    {
        Config::set('services.groq.url', 'https://api.groq.com/openai/v1/chat/completions');
        Config::set('services.groq.key', 'test-key');
        Config::set('services.groq.model', 'llama-3.3-70b-versatile');

        Http::fake([
            'api.groq.com/*' => Http::response([
                'choices' => [
                    ['message' => ['content' => '  Pengeluaran makanan Anda Rp500.000.  ']],
                ],
            ], 200),
        ]);

        $result = app(GroqService::class)->chat([['role' => 'user', 'content' => 'Test']]);

        $this->assertSame('Pengeluaran makanan Anda Rp500.000.', $result);
    }

    public function test_throws_on_api_failure(): void
    {
        Config::set('services.groq.url', 'https://api.groq.com/openai/v1/chat/completions');
        Config::set('services.groq.key', 'bad-key');

        Http::fake([
            'api.groq.com/*' => Http::response(['error' => 'Unauthorized'], 401),
        ]);

        $this->expectException(RuntimeException::class);
        app(GroqService::class)->chat([['role' => 'user', 'content' => 'Test']]);
    }

    public function test_throws_on_empty_response(): void
    {
        Config::set('services.groq.url', 'https://api.groq.com/openai/v1/chat/completions');
        Config::set('services.groq.key', 'test-key');

        Http::fake([
            'api.groq.com/*' => Http::response(['choices' => [['message' => ['content' => '']]]], 200),
        ]);

        $this->expectException(RuntimeException::class);
        app(GroqService::class)->chat([['role' => 'user', 'content' => 'Test']]);
    }
}
