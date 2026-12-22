<?php

namespace App\Http\Controllers;

use App\Models\Category;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TransactionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $query = Transaction::with('category')->where('user_id', $user->id);

        if ($month = $request->string('month')->toString()) {
            if (preg_match('/^\d{4}-\d{2}$/', $month)) {
                $query->whereRaw("to_char(date, 'YYYY-MM') = ?", [$month]);
            }
        }

        if ($search = trim($request->string('search')->toString())) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                    ->orWhere('description', 'ilike', "%{$search}%");
            });
        }

        if ($type = $request->string('type')->toString()) {
            if (in_array($type, ['income', 'expense'], true)) {
                $query->where('type', $type);
            }
        }

        if ($categoryId = $request->integer('category_id')) {
            $query->where('category_id', $categoryId);
        }

        if ($dateFrom = $request->string('date_from')->toString()) {
            $query->whereDate('date', '>=', $dateFrom);
        }

        if ($dateTo = $request->string('date_to')->toString()) {
            $query->whereDate('date', '<=', $dateTo);
        }

        $sortBy = in_array($request->string('sort_by')->toString(), ['date', 'amount', 'name'], true)
            ? $request->string('sort_by')->toString()
            : 'date';
        $sortDir = $request->string('sort_dir')->toString() === 'asc' ? 'asc' : 'desc';

        $perPage = min(100, max(5, $request->integer('per_page', 15)));

        $paginated = $query->orderBy($sortBy, $sortDir)->orderByDesc('id')->paginate($perPage);

        return response()->json($paginated);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'integer', 'min:1'],
            'type' => ['required', Rule::in(['income', 'expense'])],
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'date' => ['required', 'date'],
            'description' => ['nullable', 'string', 'max:1000'],
        ]);

        $category = Category::findOrFail($validated['category_id']);
        if ($category->type !== $validated['type']) {
            return response()->json([
                'message' => 'Selected category does not match the transaction type.',
                'errors' => ['category_id' => ['Selected category does not match the transaction type.']],
            ], 422);
        }

        $transaction = $request->user()->transactions()->create($validated);
        $transaction->load('category');

        return response()->json($transaction, 201);
    }

    public function update(Request $request, Transaction $transaction): JsonResponse
    {
        if ($transaction->user_id !== $request->user()->id) {
            abort(403, 'Unauthorized access to transaction.');
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'integer', 'min:1'],
            'type' => ['required', Rule::in(['income', 'expense'])],
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'date' => ['required', 'date'],
            'description' => ['nullable', 'string', 'max:1000'],
        ]);

        $category = Category::findOrFail($validated['category_id']);
        if ($category->type !== $validated['type']) {
            return response()->json([
                'message' => 'Selected category does not match the transaction type.',
                'errors' => ['category_id' => ['Selected category does not match the transaction type.']],
            ], 422);
        }

        $transaction->update($validated);
        $transaction->load('category');

        return response()->json($transaction);
    }

    public function destroy(Request $request, Transaction $transaction): JsonResponse
    {
        if ($transaction->user_id !== $request->user()->id) {
            abort(403, 'Unauthorized access to transaction.');
        }

        $transaction->delete();

        return response()->json(['deleted' => true]);
    }
}
