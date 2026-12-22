<?php

namespace Tests\Unit;

use App\Services\AI\FinancialIntentClassifier;
use PHPUnit\Framework\TestCase;

class FinancialIntentClassifierTest extends TestCase
{
    public function test_classifies_spending_and_budget_intents(): void
    {
        $classifier = new FinancialIntentClassifier();

        $this->assertContains('spending_analysis', $classifier->classify('How much did I spend on food this month?'));
        $this->assertContains('budget_status', $classifier->classify('Which budget category should I reduce?'));
        $this->assertContains('affordability', $classifier->classify('Can I afford to buy something worth Rp500.000?'));
        $this->assertContains('monthly_comparison', $classifier->classify('Compare my November and December expenses.'));
        $this->assertContains('savings_analysis', $classifier->classify('How much money can I save this month?'));
        $this->assertSame(['general'], $classifier->classify('Hello there'));
    }
}
