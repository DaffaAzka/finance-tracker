<?php

namespace App\Services\AI;

class FinancialContextBuilder
{
    public function build(array $retrievedData): string
    {
        return json_encode($retrievedData, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    }
}
