<?php

namespace App\Http\Controllers;

use App\Models\Category;
use App\Services\Finance\BudgetAnalysisService;
use App\Services\Finance\FinancialSummaryService;
use App\Services\Finance\TransactionAnalysisService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class DashboardController extends Controller
{
    public function __construct(
        private FinancialSummaryService $summaryService,
        private BudgetAnalysisService $budgetService,
        private TransactionAnalysisService $transactionService,
    ) {
    }

    public function index(): View
    {
        return view('finance');
    }

    public function bootstrap(Request $request): JsonResponse
    {
        $user = $request->user();
        $month = $request->string('month')->toString();
        if (! preg_match('/^\d{4}-\d{2}$/', $month)) {
            $month = now()->format('Y-m');
        }

        $previousMonth = Carbon::createFromFormat('Y-m', $month)->subMonth()->format('Y-m');

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'opening_balance' => (int) $user->opening_balance,
                'savings_target' => (int) $user->savings_target,
            ],
            'month' => $month,
            'available_months' => $this->summaryService->getAvailableMonths($user),
            'categories' => Category::orderBy('type')->orderBy('id')->get(),
            'summary' => $this->summaryService->getMonthlySummary($user, $month),
            'expense_breakdown' => $this->summaryService->getCategoryBreakdown($user, $month, 'expense'),
            'income_breakdown' => $this->summaryService->getCategoryBreakdown($user, $month, 'income'),
            'cash_flow' => $this->summaryService->getMonthlyCashFlow($user, 6),
            'budgets' => $this->budgetService->getBudgetsForMonth($user, $month),
            'recent_transactions' => $this->transactionService->getRecentTransactions($user, $month, 8),
            'comparison' => $this->transactionService->getMonthComparison($user, $month, $previousMonth),
        ]);
    }
}
