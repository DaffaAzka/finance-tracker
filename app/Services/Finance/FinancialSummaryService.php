<?php

namespace App\Services\Finance;

use App\Models\Budget;
use App\Models\Transaction;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class FinancialSummaryService
{
    public function getAvailableMonths(User $user): array
    {
        $txMonths = Transaction::where('user_id', $user->id)
            ->selectRaw("DISTINCT to_char(date, 'YYYY-MM') as month")
            ->pluck('month')
            ->toArray();

        $budgetMonths = Budget::where('user_id', $user->id)
            ->whereNotNull('month')
            ->distinct()
            ->pluck('month')
            ->toArray();

        $currentMonth = now()->format('Y-m');

        $months = array_unique(array_merge([$currentMonth], $txMonths, $budgetMonths));
        sort($months);

        return array_values($months);
    }

    public function getMonthlySummary(User $user, string $month): array
    {
        [$start, $end] = $this->monthBounds($month);

        $monthlyTotals = Transaction::where('user_id', $user->id)
            ->whereBetween('date', [$start, $end])
            ->select('type', DB::raw('COALESCE(SUM(amount), 0) as total'))
            ->groupBy('type')
            ->pluck('total', 'type');

        $income = (int) ($monthlyTotals['income'] ?? 0);
        $expenses = (int) ($monthlyTotals['expense'] ?? 0);
        $surplus = $income - $expenses;

        // Overall current balance = opening_balance + all-time income - all-time expenses
        $allTimeTotals = Transaction::where('user_id', $user->id)
            ->select('type', DB::raw('COALESCE(SUM(amount), 0) as total'))
            ->groupBy('type')
            ->pluck('total', 'type');

        $allTimeIncome = (int) ($allTimeTotals['income'] ?? 0);
        $allTimeExpenses = (int) ($allTimeTotals['expense'] ?? 0);
        $currentBalance = (int) $user->opening_balance + $allTimeIncome - $allTimeExpenses;

        // Budgets for this month (or global null-month budgets)
        $budgets = Budget::where('user_id', $user->id)
            ->where(function ($q) use ($month) {
                $q->where('month', $month)->orWhereNull('month');
            })
            ->get();

        $totalBudget = (int) $budgets->sum('limit_amount');
        $budgetCategoryIds = $budgets->pluck('category_id')->unique()->toArray();

        $totalBudgetSpent = 0;
        if (! empty($budgetCategoryIds)) {
            $totalBudgetSpent = (int) Transaction::where('user_id', $user->id)
                ->where('type', 'expense')
                ->whereBetween('date', [$start, $end])
                ->whereIn('category_id', $budgetCategoryIds)
                ->sum('amount');
        }

        $remainingBudget = $totalBudget - $totalBudgetSpent;
        $savingsTarget = (int) $user->savings_target;
        $savingsProgressPct = $savingsTarget > 0
            ? (int) min(100, max(0, round(($surplus / $savingsTarget) * 100)))
            : ($surplus > 0 ? 100 : 0);

        return [
            'month' => $month,
            'opening_balance' => (int) $user->opening_balance,
            'current_balance' => $currentBalance,
            'income' => $income,
            'expenses' => $expenses,
            'surplus' => $surplus,
            'savings_target' => $savingsTarget,
            'savings_progress_pct' => $savingsProgressPct,
            'total_budget' => $totalBudget,
            'total_budget_spent' => $totalBudgetSpent,
            'remaining_budget' => $remainingBudget,
        ];
    }

    public function getCategoryBreakdown(User $user, string $month, string $type = 'expense'): array
    {
        [$start, $end] = $this->monthBounds($month);

        return Transaction::query()
            ->join('categories', 'transactions.category_id', '=', 'categories.id')
            ->where('transactions.user_id', $user->id)
            ->where('transactions.type', $type)
            ->whereBetween('transactions.date', [$start, $end])
            ->groupBy('categories.id', 'categories.slug', 'categories.label', 'categories.icon', 'categories.color')
            ->select(
                'categories.id as category_id',
                'categories.slug',
                'categories.label',
                'categories.icon',
                'categories.color',
                DB::raw('SUM(transactions.amount) as total'),
                DB::raw('COUNT(transactions.id) as count')
            )
            ->orderByDesc('total')
            ->get()
            ->map(fn ($row) => [
                'category_id' => (int) $row->category_id,
                'slug' => $row->slug,
                'label' => $row->label,
                'icon' => $row->icon,
                'color' => $row->color,
                'total' => (int) $row->total,
                'count' => (int) $row->count,
            ])
            ->toArray();
    }

    public function getMonthlyCashFlow(User $user, int $months = 6): array
    {
        $end = now()->endOfMonth();
        $start = now()->subMonths($months - 1)->startOfMonth();

        $rows = Transaction::where('user_id', $user->id)
            ->whereBetween('date', [$start->toDateString(), $end->toDateString()])
            ->selectRaw("to_char(date, 'YYYY-MM') as month, type, SUM(amount) as total")
            ->groupBy('month', 'type')
            ->get();

        $grouped = [];
        foreach ($rows as $row) {
            $grouped[$row->month][$row->type] = (int) $row->total;
        }

        $result = [];
        for ($i = $months - 1; $i >= 0; $i--) {
            $m = now()->subMonths($i)->format('Y-m');
            $result[] = [
                'month' => $m,
                'income' => $grouped[$m]['income'] ?? 0,
                'expenses' => $grouped[$m]['expense'] ?? 0,
            ];
        }

        return $result;
    }

    public function monthBounds(string $month): array
    {
        $date = Carbon::createFromFormat('Y-m', $month)->startOfMonth();

        return [$date->toDateString(), $date->copy()->endOfMonth()->toDateString()];
    }
}
