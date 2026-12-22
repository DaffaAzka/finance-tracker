<?php

namespace App\Services\Finance;

use App\Models\Budget;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class BudgetAnalysisService
{
    public function __construct(private FinancialSummaryService $summaryService)
    {
    }

    public function getBudgetsForMonth(User $user, string $month): array
    {
        [$start, $end] = $this->summaryService->monthBounds($month);

        $budgets = Budget::with('category')
            ->where('user_id', $user->id)
            ->where(function ($q) use ($month) {
                $q->where('month', $month)->orWhereNull('month');
            })
            ->get();

        $spendingByCategory = Transaction::where('user_id', $user->id)
            ->where('type', 'expense')
            ->whereBetween('date', [$start, $end])
            ->groupBy('category_id')
            ->select('category_id', DB::raw('SUM(amount) as total'))
            ->pluck('total', 'category_id');

        return $budgets->map(function (Budget $budget) use ($spendingByCategory) {
            $spent = (int) ($spendingByCategory[$budget->category_id] ?? 0);
            $limit = (int) $budget->limit_amount;
            $remaining = $limit - $spent;
            $pct = $limit > 0 ? (int) round(($spent / $limit) * 100) : 0;

            $status = 'healthy';
            if ($spent > $limit) {
                $status = 'exceeded';
            } elseif ($pct >= 80) {
                $status = 'approaching';
            }

            return [
                'id' => $budget->id,
                'category_id' => $budget->category_id,
                'category_slug' => $budget->category?->slug,
                'category_label' => $budget->category?->label,
                'category_icon' => $budget->category?->icon,
                'category_color' => $budget->category?->color,
                'month' => $budget->month,
                'limit_amount' => $limit,
                'spent' => $spent,
                'remaining' => $remaining,
                'percentage' => $pct,
                'status' => $status,
            ];
        })->values()->toArray();
    }
}
