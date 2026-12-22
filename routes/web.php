<?php

use App\Http\Controllers\AI\FinancialAssistantController;
use App\Http\Controllers\BudgetController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\FinanceSettingsController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\TransactionController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth')->group(function () {
    Route::get('/', [DashboardController::class, 'index'])->name('home');
    Route::get('/dashboard', fn () => redirect()->route('home'))->name('dashboard');

    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');

    Route::prefix('api/finance')->group(function () {
        Route::get('/bootstrap', [DashboardController::class, 'bootstrap']);

        Route::get('/transactions', [TransactionController::class, 'index']);
        Route::post('/transactions', [TransactionController::class, 'store']);
        Route::put('/transactions/{transaction}', [TransactionController::class, 'update']);
        Route::delete('/transactions/{transaction}', [TransactionController::class, 'destroy']);

        Route::get('/budgets', [BudgetController::class, 'index']);
        Route::post('/budgets', [BudgetController::class, 'store']);
        Route::put('/budgets/{budget}', [BudgetController::class, 'update']);
        Route::delete('/budgets/{budget}', [BudgetController::class, 'destroy']);

        Route::patch('/settings', [FinanceSettingsController::class, 'update']);

        Route::get('/assistant/history', [FinancialAssistantController::class, 'history']);
        Route::post('/assistant/ask', [FinancialAssistantController::class, 'ask'])->middleware('throttle:20,1');
        Route::delete('/assistant/clear', [FinancialAssistantController::class, 'clear']);
    });
});

require __DIR__.'/auth.php';
