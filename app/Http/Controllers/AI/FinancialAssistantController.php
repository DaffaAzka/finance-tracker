<?php

namespace App\Http\Controllers\AI;

use App\Http\Controllers\Controller;
use App\Models\ChatMessage;
use App\Services\AI\FinancialAssistantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Throwable;

class FinancialAssistantController extends Controller
{
    public function __construct(private FinancialAssistantService $assistantService)
    {
    }

    public function history(Request $request): JsonResponse
    {
        $messages = ChatMessage::where('user_id', $request->user()->id)
            ->orderBy('id')
            ->limit(100)
            ->get()
            ->map(fn (ChatMessage $msg) => [
                'id' => $msg->id,
                'role' => $msg->role,
                'content' => $msg->content,
                'created_at' => $msg->created_at?->toIso8601String(),
            ]);

        return response()->json(['messages' => $messages]);
    }

    public function ask(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'message' => ['required', 'string', 'min:2', 'max:1000'],
            'month' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
        ]);

        $month = $validated['month'] ?? now()->format('Y-m');

        try {
            $result = $this->assistantService->ask(
                $request->user(),
                trim($validated['message']),
                $month
            );

            return response()->json($result);
        } catch (Throwable $e) {
            return response()->json([
                'message' => 'AI Assistant is currently unavailable. Please check your Groq configuration or try again later.',
            ], 503);
        }
    }

    public function clear(Request $request): JsonResponse
    {
        ChatMessage::where('user_id', $request->user()->id)->delete();

        return response()->json(['cleared' => true]);
    }
}
