<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('budgets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('category_id')->constrained()->restrictOnDelete();
            $table->bigInteger('limit_amount');
            $table->string('month', 7)->nullable(); // Format YYYY-MM
            $table->timestamps();

            $table->unique(['user_id', 'category_id', 'month']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('CREATE UNIQUE INDEX budgets_user_category_null_month_unique ON budgets (user_id, category_id) WHERE month IS NULL');
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP INDEX IF EXISTS budgets_user_category_null_month_unique');
        }

        Schema::dropIfExists('budgets');
    }
};
