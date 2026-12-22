<?php

namespace App\Services\Finance;

use App\Models\Transaction;
use App\Models\User;

class TransactionAnalysisService
{
    public function __construct(private FinancialSummaryService $summaryService)
    {
    }

    public function getRecentTransactions(User $user, string $month, int $limit = 10): array
    {
        [$start, $end] = $this->summaryService->monthBounds($month);

        return Transaction::with('category')
            ->where('user_id', $user->id)
            ->whereBetween('date', [$start, $end])
            ->orderByDesc('date')
            ->orderByDesc('id')
            ->limit($limit)
            ->get()
            ->map(fn (Transaction $tx) => [
                'id' => $tx->id,
                'name' => $tx->name,
                'amount' => $tx->amount,
                'type' => $tx->type,
                'date' => $tx->date->format('Y-m-d'),
                'description' => $tx->description,
                'category_id' => $tx->category_id,
                'category_slug' => $tx->category?->slug,
                'category_label' => $tx->category?->label,
                'category_icon' => $tx->category?->icon,
                'category_color' => $tx->category?->color,
            ])
            ->toArray();
    }

    public function getMonthComparison(User $user, string $currentMonth, string $previousMonth): array
    {
        $current = $this->summaryService->getMonthlySummary($user, $currentMonth);
        $previous = $this->summaryService->getMonthlySummary($user, $previousMonth);

        $expenseDiff = $current['expenses'] - $previous['expenses'];
        $expenseDiffPct = $previous['expenses'] > 0
            ? round(($expenseDiff / $previous['expenses']) * 100, 1)
            : null;

        $incomeDiff = $current['income'] - $previous['income'];
        $incomeDiffPct = $previous['income'] > 0
            ? round(($incomeDiff / $previous['income']) * 100, 1)
            : null;

        return [
            'current_month' => $currentMonth,
            'previous_month' => $previousMonth,
            'current' => $current,
            'previous' => $previous,
            'expense_diff' => $expenseDiff,
            'expense_diff_pct' => $expenseDiffPct,
            'income_diff' => $incomeDiff,
            'income_diff_pct' => $incomeDiffPct,
        ];
    }
}
