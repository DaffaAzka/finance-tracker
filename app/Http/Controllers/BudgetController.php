<?php

namespace App\Http\Controllers;

use App\Models\Budget;
use App\Models\Category;
use App\Services\Finance\BudgetAnalysisService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BudgetController extends Controller
{
    public function __construct(private BudgetAnalysisService $budgetService)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $month = $request->string('month')->toString();
        if (! preg_match('/^\d{4}-\d{2}$/', $month)) {
            $month = now()->format('Y-m');
        }

        return response()->json([
            'month' => $month,
            'budgets' => $this->budgetService->getBudgetsForMonth($request->user(), $month),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'limit_amount' => ['required', 'integer', 'min:1'],
            'month' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
        ]);

        $category = Category::findOrFail($validated['category_id']);
        if ($category->type !== 'expense') {
            return response()->json([
                'message' => 'Budgets can only be created for expense categories.',
                'errors' => ['category_id' => ['Budgets can only be created for expense categories.']],
            ], 422);
        }

        $month = $validated['month'] ?? null;

        $budget = Budget::updateOrCreate(
            [
                'user_id' => $request->user()->id,
                'category_id' => $validated['category_id'],
                'month' => $month,
            ],
            [
                'limit_amount' => $validated['limit_amount'],
            ]
        );

        $budget->load('category');

        return response()->json($budget, 201);
    }

    public function update(Request $request, Budget $budget): JsonResponse
    {
        if ($budget->user_id !== $request->user()->id) {
            abort(403, 'Unauthorized access to budget.');
        }

        $validated = $request->validate([
            'limit_amount' => ['required', 'integer', 'min:1'],
        ]);

        $budget->update($validated);
        $budget->load('category');

        return response()->json($budget);
    }

    public function destroy(Request $request, Budget $budget): JsonResponse
    {
        if ($budget->user_id !== $request->user()->id) {
            abort(403, 'Unauthorized access to budget.');
        }

        $budget->delete();

        return response()->json(['deleted' => true]);
    }
}
