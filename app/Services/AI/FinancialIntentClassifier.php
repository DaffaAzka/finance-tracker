<?php

namespace App\Services\AI;

class FinancialIntentClassifier
{
    /**
     * Classify the user's question into structured financial intents.
     *
     * @return array<int, string>
     */
    public function classify(string $question): array
    {
        $q = mb_strtolower($question);
        $intents = [];

        if (preg_match('/(spend|spent|expense|pengeluaran|belanja|habis|keluar|boros|makan|food|transport|housing|shopping|entertainment|health|kategori)/u', $q)) {
            $intents[] = 'spending_analysis';
        }

        if (preg_match('/(income|pemasukan|gaji|salary|terima|dapat|penghasilan|freelance)/u', $q)) {
            $intents[] = 'income_analysis';
        }

        if (preg_match('/(budget|anggaran|batas|limit|overbudget|melebihi|kurangi|reduce)/u', $q)) {
            $intents[] = 'budget_status';
        }

        if (preg_match('/(compare|comparison|banding|dibanding|bulan lalu|last month|previous|naik|turun|higher|lower|november|december|oktober|september)/u', $q)) {
            $intents[] = 'monthly_comparison';
        }

        if (preg_match('/(afford|beli|buy|cukup|mampu|sanggup|rp\s?\d+)/u', $q)) {
            $intents[] = 'affordability';
        }

        if (preg_match('/(save|saving|tabung|tabungan|sisa|surplus|target)/u', $q)) {
            $intents[] = 'savings_analysis';
        }

        if (empty($intents)) {
            $intents[] = 'general';
        }

        return array_values(array_unique($intents));
    }
}
