<?php

namespace App\Services\AI;

use Illuminate\Support\Facades\Http;
use RuntimeException;

class GroqService
{
    public function chat(array $messages): string
    {
        $apiKey = config('services.groq.key');
        $rawUrl = config('services.groq.url');
        $model = config('services.groq.model', 'llama-3.3-70b-versatile');

        if (empty($apiKey) || empty($rawUrl)) {
            throw new RuntimeException('Groq API credentials are not configured.');
        }

        $endpoint = $this->resolveEndpoint($rawUrl);

        $response = Http::withToken($apiKey)
            ->withOptions(['verify' => ! app()->environment('local')])
            ->timeout(30)
            ->acceptJson()
            ->post($endpoint, [
                'model' => $model,
                'messages' => $messages,
                'temperature' => 0.3,
                'max_tokens' => 1024,
            ]);

        if (! $response->successful()) {
            throw new RuntimeException('Groq inference request failed with status ' . $response->status());
        }

        $content = $response->json('choices.0.message.content');
        if (! is_string($content) || trim($content) === '') {
            throw new RuntimeException('Groq returned an empty response.');
        }

        return trim($content);
    }

    private function resolveEndpoint(string $url): string
    {
        $trimmed = rtrim($url, '/');
        if (str_ends_with($trimmed, '/chat/completions')) {
            return $trimmed;
        }

        return $trimmed . '/chat/completions';
    }
}
