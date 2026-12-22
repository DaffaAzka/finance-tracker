<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Seeder;

class CategorySeeder extends Seeder
{
    public function run(): void
    {
        $categories = [
            // Expense categories
            ['slug' => 'food', 'label' => 'Food & Dining', 'type' => 'expense', 'icon' => 'utensils', 'color' => '#2563EB'],
            ['slug' => 'housing', 'label' => 'Housing & Bills', 'type' => 'expense', 'icon' => 'home', 'color' => '#334155'],
            ['slug' => 'transport', 'label' => 'Transportation', 'type' => 'expense', 'icon' => 'car', 'color' => '#0E7490'],
            ['slug' => 'shopping', 'label' => 'Shopping', 'type' => 'expense', 'icon' => 'shopping-bag', 'color' => '#B45309'],
            ['slug' => 'entertainment', 'label' => 'Entertainment', 'type' => 'expense', 'icon' => 'film', 'color' => '#D94F45'],
            ['slug' => 'health', 'label' => 'Health & Personal', 'type' => 'expense', 'icon' => 'heart-pulse', 'color' => '#16845B'],
            ['slug' => 'education', 'label' => 'Education', 'type' => 'expense', 'icon' => 'book-open', 'color' => '#475569'],
            ['slug' => 'other_expense', 'label' => 'Other Expense', 'type' => 'expense', 'icon' => 'tag', 'color' => '#64748B'],

            // Income categories
            ['slug' => 'salary', 'label' => 'Salary & Allowance', 'type' => 'income', 'icon' => 'briefcase', 'color' => '#16845B'],
            ['slug' => 'freelance', 'label' => 'Freelance & Bonus', 'type' => 'income', 'icon' => 'laptop', 'color' => '#2563EB'],
            ['slug' => 'investment', 'label' => 'Investment Return', 'type' => 'income', 'icon' => 'trending-up', 'color' => '#0E7490'],
            ['slug' => 'other_income', 'label' => 'Other Income', 'type' => 'income', 'icon' => 'plus-circle', 'color' => '#64748B'],
        ];

        foreach ($categories as $category) {
            Category::updateOrCreate(
                ['slug' => $category['slug']],
                $category
            );
        }
    }
}
