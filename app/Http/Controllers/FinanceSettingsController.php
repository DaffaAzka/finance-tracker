<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FinanceSettingsController extends Controller
{
    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'opening_balance' => ['sometimes', 'integer', 'min:0'],
            'savings_target' => ['sometimes', 'integer', 'min:0'],
        ]);

        $request->user()->update($validated);

        return response()->json([
            'opening_balance' => (int) $request->user()->opening_balance,
            'savings_target' => (int) $request->user()->savings_target,
        ]);
    }
}
