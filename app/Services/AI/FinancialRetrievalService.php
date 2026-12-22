<?php

namespace App\Services\AI;

use App\Models\User;
use App\Services\Finance\BudgetAnalysisService;
use App\Services\Finance\FinancialSummaryService;
use App\Services\Finance\TransactionAnalysisService;
use Carbon\Carbon;

class FinancialRetrievalService
{
    public function __construct(
        private FinancialSummaryService $summaryService,
        private BudgetAnalysisService $budgetService,
        private TransactionAnalysisService $transactionService,
    ) {
    }

    public function retrieve(User $user, string $month, array $intents): array
    {
        $sources = ['transactions'];
        $recordsRetrieved = 0;

        $summary = $this->summaryService->getMonthlySummary($user, $month);
        $data = [
            'period' => $month,
            'financial_summary' => $summary,
        ];

        if (in_array('spending_analysis', $intents, true) || in_array('general', $intents, true) || in_array('affordability', $intents, true)) {
            $breakdown = $this->summaryService->getCategoryBreakdown($user, $month, 'expense');
            $data['expense_breakdown'] = $breakdown;
            $recordsRetrieved += count($breakdown);
            $sources[] = 'categories';
        }

        if (in_array('income_analysis', $intents, true) || in_array('general', $intents, true)) {
            $incomeBreakdown = $this->summaryService->getCategoryBreakdown($user, $month, 'income');
            $data['income_breakdown'] = $incomeBreakdown;
            $recordsRetrieved += count($incomeBreakdown);
            $sources[] = 'categories';
        }

        if (in_array('budget_status', $intents, true) || in_array('spending_analysis', $intents, true) || in_array('general', $intents, true)) {
            $budgets = $this->budgetService->getBudgetsForMonth($user, $month);
            $data['budgets'] = $budgets;
            $recordsRetrieved += count($budgets);
            $sources[] = 'budgets';
        }

        if (in_array('monthly_comparison', $intents, true)) {
            $prevMonth = Carbon::createFromFormat('Y-m', $month)->subMonth()->format('Y-m');
            $data['comparison'] = $this->transactionService->getMonthComparison($user, $month, $prevMonth);
            $data['previous_expense_breakdown'] = $this->summaryService->getCategoryBreakdown($user, $prevMonth, 'expense');
            $recordsRetrieved += count($data['previous_expense_breakdown']);
        }

        if (in_array('spending_analysis', $intents, true) || in_array('income_analysis', $intents, true) || in_array('general', $intents, true)) {
            $recent = $this->transactionService->getRecentTransactions($user, $month, 10);
            $data['recent_transactions'] = $recent;
            $recordsRetrieved += count($recent);
        }

        $data['retrieval_metadata'] = [
            'period' => $month,
            'sources' => array_values(array_unique($sources)),
            'intents' => $intents,
            'records_retrieved' => $recordsRetrieved,
        ];

        return $data;
    }
}
