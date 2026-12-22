import { CATEGORY_MAP, EXPENSE_CATEGORIES } from './constants.js';
import { financeApi } from './api.js';
import {
    formatIDR,
    formatMonthLabel,
    getBudgetStatus,
    getMonthKey,
    getPreviousMonthKey,
} from './format.js';

function getCurrentMonthKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

function createEmptyState() {
    return {
        version: 2,
        activeMonth: getCurrentMonthKey(),
        openingBalance: 0,
        savingsTarget: 0,
        categories: [],
        budgets: [],
        transactions: [],
        chatHistory: [],
        loaded: false,
    };
}

export function createStore() {
    let state = createEmptyState();
    const listeners = new Set();

    function notify(changeType = 'update') {
        listeners.forEach((fn) => fn(state, changeType));
    }

    function getState() {
        return state;
    }

    function subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    }

    async function resolveCategoryId(slugOrId) {
        if (!state.categories.length) {
            await hydrate(state.activeMonth);
        }
        const bySlug = state.categories.find((c) => c.slug === slugOrId);
        if (bySlug) return bySlug.id;
        const byId = state.categories.find((c) => String(c.id) === String(slugOrId));
        return byId ? byId.id : null;
    }

    async function hydrate(month = state.activeMonth) {
        const [boot, txRes, chatRes] = await Promise.all([
            financeApi.bootstrap(month),
            financeApi.listTransactions({ per_page: 100 }),
            financeApi.getChatHistory(),
        ]);

        state.activeMonth = boot.month || month;
        state.openingBalance = Number(boot.user?.opening_balance ?? 0);
        state.savingsTarget = Number(boot.user?.savings_target ?? 0);
        state.categories = Array.isArray(boot.categories) ? boot.categories : [];

        const txRows = Array.isArray(txRes.data) ? txRes.data : [];
        state.transactions = txRows.map((t) => ({
            id: t.id,
            name: t.name,
            amount: Number(t.amount),
            category: t.category?.slug || 'other_expense',
            type: t.type,
            date: t.date,
            description: t.description || '',
        }));

        if (state.transactions.length > 0) {
            const hasActiveMonthTx = state.transactions.some((t) => String(t.date).startsWith(state.activeMonth));
            if (!hasActiveMonthTx) {
                state.activeMonth = String(state.transactions[0].date).slice(0, 7);
            }
        }

        state.budgets = (Array.isArray(boot.budgets) ? boot.budgets : []).map((b) => ({
            id: b.id,
            category: b.category_slug,
            limit: Number(b.limit_amount),
            month: b.month,
        }));

        state.chatHistory = (Array.isArray(chatRes.messages) ? chatRes.messages : []).map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            timestamp: m.created_at,
        }));

        state.loaded = true;
        notify('hydrate');
    }

    function setActiveMonth(monthKey) {
        if (state.activeMonth === monthKey) return;
        state.activeMonth = monthKey;
        notify('month');
        financeApi.bootstrap(monthKey).then((boot) => {
            state.budgets = (Array.isArray(boot.budgets) ? boot.budgets : []).map((b) => ({
                id: b.id,
                category: b.category_slug,
                limit: Number(b.limit_amount),
                month: b.month,
            }));
            notify('budget');
        }).catch(() => {});
    }

    async function addTransaction(payload) {
        const categoryId = await resolveCategoryId(payload.category);
        const created = await financeApi.createTransaction({
            name: payload.name.trim(),
            amount: Math.round(Number(payload.amount)),
            category_id: categoryId,
            type: payload.type,
            date: payload.date,
            description: (payload.description || '').trim(),
        });

        const tx = {
            id: created.id,
            name: created.name,
            amount: Number(created.amount),
            category: created.category?.slug || payload.category,
            type: created.type,
            date: created.date,
            description: created.description || '',
        };
        state.transactions.unshift(tx);
        notify('tx');
        return tx;
    }

    async function updateTransaction(id, payload) {
        const categoryId = await resolveCategoryId(payload.category);
        const updated = await financeApi.updateTransaction(id, {
            name: payload.name.trim(),
            amount: Math.round(Number(payload.amount)),
            category_id: categoryId,
            type: payload.type,
            date: payload.date,
            description: (payload.description || '').trim(),
        });

        const idx = state.transactions.findIndex((t) => String(t.id) === String(id));
        const tx = {
            id: updated.id,
            name: updated.name,
            amount: Number(updated.amount),
            category: updated.category?.slug || payload.category,
            type: updated.type,
            date: updated.date,
            description: updated.description || '',
        };
        if (idx !== -1) {
            state.transactions[idx] = tx;
        }
        notify('tx');
        return tx;
    }

    async function deleteTransaction(id) {
        await financeApi.deleteTransaction(id);
        const before = state.transactions.length;
        state.transactions = state.transactions.filter((t) => String(t.id) !== String(id));
        if (state.transactions.length !== before) {
            notify('tx');
            return true;
        }
        return false;
    }

    async function upsertBudget(category, limit) {
        const categoryId = await resolveCategoryId(category);
        const cleanLimit = Math.round(Number(limit));
        const saved = await financeApi.upsertBudget({
            category_id: categoryId,
            limit_amount: cleanLimit,
            month: state.activeMonth,
        });

        const existing = state.budgets.find((b) => b.category === category);
        if (existing) {
            existing.id = saved.id;
            existing.limit = cleanLimit;
        } else {
            state.budgets.push({ id: saved.id, category, limit: cleanLimit, month: saved.month });
        }
        notify('budget');
    }

    async function deleteBudget(category) {
        const existing = state.budgets.find((b) => b.category === category);
        if (existing?.id) {
            await financeApi.deleteBudget(existing.id);
        }
        const before = state.budgets.length;
        state.budgets = state.budgets.filter((b) => b.category !== category);
        if (state.budgets.length !== before) {
            notify('budget');
            return true;
        }
        return false;
    }

    async function setSavingsTarget(target) {
        const cleanTarget = Math.max(0, Math.round(Number(target) || 0));
        await financeApi.updateSettings({ savings_target: cleanTarget });
        state.savingsTarget = cleanTarget;
        notify('settings');
    }

    function appendChatMessage(msg) {
        state.chatHistory.push({
            id: msg.id || `msg-${Date.now()}`,
            timestamp: msg.timestamp || new Date().toISOString(),
            ...msg,
        });
        notify('chat');
    }

    async function clearChatHistory() {
        await financeApi.clearChatHistory();
        state.chatHistory = [];
        notify('chat');
    }

    function resetDemoData() {
        hydrate(state.activeMonth);
    }

    // --- Derived selectors (single source of truth for all views & RAG) ---

    function getAvailableMonths() {
        const set = new Set(['2026-09', '2026-10', '2026-11', '2026-12', state.activeMonth]);
        state.transactions.forEach((tx) => {
            const mk = getMonthKey(tx.date);
            if (/^\d{4}-\d{2}$/.test(mk)) set.add(mk);
        });
        return Array.from(set).sort();
    }

    function getTransactionsForMonth(monthKey) {
        return state.transactions.filter((tx) => getMonthKey(tx.date) === monthKey);
    }

    function getMonthSummary(monthKey = state.activeMonth) {
        const txs = getTransactionsForMonth(monthKey);
        const incomeTxs = txs.filter((t) => t.type === 'income');
        const expenseTxs = txs.filter((t) => t.type === 'expense');

        const income = incomeTxs.reduce((sum, t) => sum + t.amount, 0);
        const expenses = expenseTxs.reduce((sum, t) => sum + t.amount, 0);
        const net = income - expenses;
        const savingsRate = income > 0 ? (net / income) * 100 : 0;

        // Category spend map
        const categoryTotals = {};
        expenseTxs.forEach((t) => {
            categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount;
        });

        const categoryBreakdown = Object.entries(categoryTotals)
            .map(([category, amount]) => ({
                category,
                meta: CATEGORY_MAP[category] || { label: category, icon: 'tag', color: '#64748B' },
                amount,
                share: expenses > 0 ? (amount / expenses) * 100 : 0,
                count: expenseTxs.filter((t) => t.category === category).length,
            }))
            .sort((a, b) => b.amount - a.amount);

        // Balance through end of selected month
        const cumulativeTxs = state.transactions.filter((t) => getMonthKey(t.date) <= monthKey);
        const totalBalance =
            state.openingBalance +
            cumulativeTxs.reduce((sum, t) => sum + (t.type === 'income' ? t.amount : -t.amount), 0);

        return {
            monthKey,
            transactions: txs,
            incomeTxs,
            expenseTxs,
            income,
            expenses,
            net,
            savingsRate,
            savingsTarget: state.savingsTarget,
            totalBalance,
            categoryTotals,
            categoryBreakdown,
        };
    }

    function getBudgetStatuses(monthKey = state.activeMonth) {
        const summary = getMonthSummary(monthKey);
        const items = state.budgets
            .map((b) => {
                const spent = summary.categoryTotals[b.category] || 0;
                const remaining = b.limit - spent;
                const status = getBudgetStatus(spent, b.limit);
                const meta = CATEGORY_MAP[b.category] || { label: b.category, icon: 'tag', color: '#64748B' };
                const count = summary.expenseTxs.filter((t) => t.category === b.category).length;
                return {
                    category: b.category,
                    meta,
                    limit: b.limit,
                    spent,
                    remaining,
                    count,
                    status,
                };
            })
            .sort((a, b) => b.status.pct - a.status.pct);

        const totalLimit = items.reduce((sum, i) => sum + i.limit, 0);
        const totalBudgetedSpent = items.reduce((sum, i) => sum + i.spent, 0);
        const remainingBudget = totalLimit - totalBudgetedSpent;
        const overallPct = totalLimit > 0 ? (totalBudgetedSpent / totalLimit) * 100 : 0;

        // Categories with spending but no budget defined
        const budgetedSet = new Set(state.budgets.map((b) => b.category));
        const unbudgeted = summary.categoryBreakdown.filter((c) => !budgetedSet.has(c.category));

        return {
            items,
            totalLimit,
            totalBudgetedSpent,
            remainingBudget,
            overallPct,
            exceededCount: items.filter((i) => i.status.key === 'exceeded').length,
            warningCount: items.filter((i) => i.status.key === 'warning').length,
            healthyCount: items.filter((i) => i.status.key === 'healthy').length,
            unbudgeted,
        };
    }

    function getInsights(monthKey = state.activeMonth) {
        const current = getMonthSummary(monthKey);
        const prevKey = getPreviousMonthKey(monthKey);
        const prev = getMonthSummary(prevKey);
        const budgets = getBudgetStatuses(monthKey);

        const expenseDelta = current.expenses - prev.expenses;
        const expenseDeltaPct = prev.expenses > 0 ? (expenseDelta / prev.expenses) * 100 : null;
        const incomeDelta = current.income - prev.income;
        const incomeDeltaPct = prev.income > 0 ? (incomeDelta / prev.income) * 100 : null;

        // Combine expense categories across both months
        const catSet = new Set([
            ...Object.keys(current.categoryTotals),
            ...Object.keys(prev.categoryTotals),
        ]);
        const budgetMap = Object.fromEntries(budgets.items.map((b) => [b.category, b]));

        const categoryComparison = Array.from(catSet)
            .map((cat) => {
                const curAmt = current.categoryTotals[cat] || 0;
                const prevAmt = prev.categoryTotals[cat] || 0;
                const delta = curAmt - prevAmt;
                const deltaPct = prevAmt > 0 ? (delta / prevAmt) * 100 : null;
                const share = current.expenses > 0 ? (curAmt / current.expenses) * 100 : 0;
                const meta = CATEGORY_MAP[cat] || { label: cat, icon: 'tag', color: '#64748B' };
                return {
                    category: cat,
                    meta,
                    current: curAmt,
                    previous: prevAmt,
                    delta,
                    deltaPct,
                    share,
                    budget: budgetMap[cat] || null,
                };
            })
            .sort((a, b) => b.current - a.current || b.previous - a.previous);

        // Unusual spending detection (excluding fixed rent to surface genuine discretionary spikes)
        const nonFixedExpenses = current.expenseTxs.filter((t) => t.category !== 'housing');
        const avgNonFixed = nonFixedExpenses.length > 0
            ? nonFixedExpenses.reduce((sum, t) => sum + t.amount, 0) / nonFixedExpenses.length
            : 0;
        const outliers = nonFixedExpenses
            .filter((t) => t.amount >= Math.max(avgNonFixed * 1.5, 150000))
            .sort((a, b) => b.amount - a.amount)
            .slice(0, 5)
            .map((t) => ({
                ...t,
                meta: CATEGORY_MAP[t.category] || { label: t.category, icon: 'tag', color: '#64748B' },
                ratio: avgNonFixed > 0 ? t.amount / avgNonFixed : 1,
            }));

        // Generate grounded narrative observations
        const takeaways = [];
        const curLabel = formatMonthLabel(monthKey);
        const prevLabel = formatMonthLabel(prevKey);

        // 1. Biggest MoM increase category
        const biggestIncrease = [...categoryComparison]
            .filter((c) => c.delta > 0 && c.previous > 0)
            .sort((a, b) => b.delta - a.delta)[0];
        if (biggestIncrease) {
            takeaways.push({
                tone: biggestIncrease.deltaPct >= 15 ? 'warning' : 'neutral',
                icon: 'trending-up',
                title: `${biggestIncrease.meta.label} rose ${Math.abs(biggestIncrease.deltaPct).toFixed(0)}% vs ${formatMonthLabel(prevKey, { short: true })}`,
                detail: `You spent ${formatIDR(biggestIncrease.current)} on ${biggestIncrease.meta.label.toLowerCase()} in ${curLabel}, up ${formatIDR(biggestIncrease.delta)} from ${formatIDR(biggestIncrease.previous)} in ${prevLabel}.`,
                prompt: `How much did I spend on ${biggestIncrease.meta.label.toLowerCase()} this month?`,
            });
        }

        // 2. Highest category share
        if (current.categoryBreakdown.length > 0) {
            const top = current.categoryBreakdown[0];
            takeaways.push({
                tone: 'info',
                icon: 'pie-chart',
                title: `${top.meta.label} accounts for ${top.share.toFixed(0)}% of monthly spending`,
                detail: `With ${formatIDR(top.amount)} across ${top.count} transaction${top.count === 1 ? '' : 's'}, it is your largest outflow category in ${curLabel}.`,
                prompt: `Which category should I reduce?`,
            });
        }

        // 3. Exceeded or warning budget
        const exceeded = budgets.items.find((b) => b.status.key === 'exceeded');
        const warning = budgets.items.find((b) => b.status.key === 'warning');
        if (exceeded) {
            takeaways.push({
                tone: 'negative',
                icon: 'alert-circle',
                title: `${exceeded.meta.label} budget exceeded by ${formatIDR(Math.abs(exceeded.remaining))}`,
                detail: `Spent ${formatIDR(exceeded.spent)} against a ${formatIDR(exceeded.limit)} limit (${exceeded.status.pct.toFixed(0)}% utilization).`,
                prompt: 'Which category should I reduce?',
            });
        } else if (warning) {
            takeaways.push({
                tone: 'warning',
                icon: 'alert-triangle',
                title: `You have used ${warning.status.pct.toFixed(0)}% of your ${warning.meta.label} budget`,
                detail: `${formatIDR(warning.remaining)} remains before reaching your ${formatIDR(warning.limit)} monthly limit.`,
                prompt: `How much did I spend on ${warning.meta.label.toLowerCase()} this month?`,
            });
        }

        // 4. Savings performance
        if (current.income > 0) {
            const diffTarget = current.net - state.savingsTarget;
            takeaways.push({
                tone: current.net >= state.savingsTarget ? 'positive' : 'warning',
                icon: 'piggy-bank',
                title: current.net >= state.savingsTarget
                    ? `Savings rate reached ${current.savingsRate.toFixed(1)}% (above goal)`
                    : `Net savings is ${formatIDR(Math.abs(diffTarget))} below your target`,
                detail: `Net cash flow for ${curLabel} is ${formatIDR(current.net, { signed: true })} compared to your ${formatIDR(state.savingsTarget)} monthly savings goal.`,
                prompt: 'How much money can I save this month?',
            });
        }

        return {
            monthKey,
            prevKey,
            current,
            prev,
            budgets,
            expenseDelta,
            expenseDeltaPct,
            incomeDelta,
            incomeDeltaPct,
            categoryComparison,
            outliers,
            avgNonFixed,
            takeaways: takeaways.slice(0, 4),
        };
    }

    function getAllExpenseCategoriesInUse() {
        const ids = new Set(EXPENSE_CATEGORIES.map((c) => c.id));
        state.transactions.filter((t) => t.type === 'expense').forEach((t) => ids.add(t.category));
        return Array.from(ids).map((id) => CATEGORY_MAP[id] || { id, label: id, icon: 'tag', color: '#64748B' });
    }

    return {
        getState,
        subscribe,
        hydrate,
        setActiveMonth,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        upsertBudget,
        deleteBudget,
        setSavingsTarget,
        appendChatMessage,
        clearChatHistory,
        resetDemoData,
        getAvailableMonths,
        getTransactionsForMonth,
        getMonthSummary,
        getBudgetStatuses,
        getInsights,
        getAllExpenseCategoriesInUse,
    };
}
