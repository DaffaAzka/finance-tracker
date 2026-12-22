import { CATEGORY_MAP, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './constants.js';
import { formatIDR, formatMonthLabel } from './format.js';
import { createStore } from './store.js';
import { createChartManager } from './charts.js';
import { createUI } from './ui.js';
import { financeApi } from './api.js';

export function initFinanceApp() {
    const root = document.getElementById('finance-app');
    if (!root) return;

    const store = createStore();
    const charts = createChartManager();
    const ui = createUI(store, charts);

    const viewState = {
        activeView: 'overview',
        cashflowMode: 'monthly',
        budgetFilter: 'all',
        trendCategory: 'all',
        ragStatus: null,
        ragBusy: false,
        txFilters: {
            search: '',
            scope: 'month',
            type: 'all',
            category: 'all',
            from: '',
            to: '',
            sort: 'date-desc',
        },
    };

    let lastFocusedBeforeModal = null;
    let confirmCallback = null;

    function render() {
        ui.renderActiveView(viewState.activeView, viewState);
    }

    function navigate(view) {
        if (!['overview', 'transactions', 'budgets', 'insights', 'assistant'].includes(view)) return;
        viewState.activeView = view;
        window.location.hash = view;
        render();
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    // --- Modal helpers ---
    function openModal(id) {
        const modal = document.getElementById(id);
        if (!modal) return;
        lastFocusedBeforeModal = document.activeElement;
        modal.classList.remove('hidden');
        document.body.classList.add('overflow-hidden');
        const focusTarget = modal.querySelector('input:not([type="hidden"]), select, textarea, button');
        if (focusTarget) setTimeout(() => focusTarget.focus(), 40);
    }

    function closeModal(id) {
        const modal = document.getElementById(id);
        if (!modal) return;
        modal.classList.add('hidden');
        const anyOpen = ['tx-modal', 'budget-modal', 'savings-modal', 'confirm-modal'].some(
            (mid) => !document.getElementById(mid)?.classList.contains('hidden')
        );
        if (!anyOpen) document.body.classList.remove('overflow-hidden');
        if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
            lastFocusedBeforeModal.focus();
            lastFocusedBeforeModal = null;
        }
    }

    function openConfirm({ title, message, confirmText = 'Confirm', onConfirm }) {
        document.getElementById('confirm-title').textContent = title;
        document.getElementById('confirm-message').textContent = message;
        document.getElementById('confirm-accept-btn').textContent = confirmText;
        confirmCallback = onConfirm;
        openModal('confirm-modal');
    }

    // --- Transaction drawer logic ---
    function populateTxCategories(type, selected = '') {
        const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
        const select = document.getElementById('tx-category');
        select.innerHTML = list
            .map((c) => `<option value="${c.id}">${c.label}</option>`)
            .join('');
        select.value = list.some((c) => c.id === selected) ? selected : list[0].id;
    }

    function setTxTypeUI(type) {
        document.getElementById('tx-type').value = type;
        document.querySelectorAll('.tx-type-btn').forEach((btn) => {
            const active = btn.dataset.txType === type;
            const colorClass = type === 'income' ? 'text-positive' : 'text-negative';
            btn.className = `tx-type-btn rounded py-2 text-sm transition-colors ${
                active
                    ? `bg-surface font-semibold ${colorClass} shadow-card border border-line`
                    : 'font-medium text-ink-secondary hover:text-ink border border-transparent'
            }`;
        });
    }

    function clearTxErrors() {
        ['tx-amount-error', 'tx-name-error', 'tx-category-error', 'tx-date-error'].forEach((id) => {
            const el = document.getElementById(id);
            el.textContent = '';
            el.classList.add('hidden');
        });
    }

    function openTransactionModal(txId = null) {
        clearTxErrors();
        const state = store.getState();
        const deleteBtn = document.getElementById('tx-delete-in-modal');
        const tx = txId ? state.transactions.find((t) => t.id === txId) : null;

        if (tx) {
            document.getElementById('tx-modal-title').textContent = 'Edit Transaction';
            document.getElementById('tx-submit-btn').textContent = 'Save changes';
            document.getElementById('tx-id').value = tx.id;
            setTxTypeUI(tx.type);
            populateTxCategories(tx.type, tx.category);
            document.getElementById('tx-amount').value = tx.amount;
            document.getElementById('tx-amount-preview').textContent = formatIDR(tx.amount);
            document.getElementById('tx-name').value = tx.name;
            document.getElementById('tx-date').value = tx.date;
            document.getElementById('tx-description').value = tx.description || '';
            deleteBtn.classList.remove('hidden');
        } else {
            document.getElementById('tx-modal-title').textContent = 'Add Transaction';
            document.getElementById('tx-submit-btn').textContent = 'Save transaction';
            document.getElementById('tx-id').value = '';
            setTxTypeUI('expense');
            populateTxCategories('expense', 'food');
            document.getElementById('tx-amount').value = '';
            document.getElementById('tx-amount-preview').textContent = 'Enter amount in Rupiah (e.g. 45000)';
            document.getElementById('tx-name').value = '';
            // Default date inside active month
            const active = state.activeMonth;
            const today = new Date();
            const day = String(Math.min(today.getDate(), 28)).padStart(2, '0');
            document.getElementById('tx-date').value = `${active}-${day}`;
            document.getElementById('tx-description').value = '';
            deleteBtn.classList.add('hidden');
        }
        openModal('tx-modal');
    }

    // --- Budget modal logic ---
    function clearBudgetErrors() {
        ['budget-category-error', 'budget-limit-error'].forEach((id) => {
            const el = document.getElementById(id);
            el.textContent = '';
            el.classList.add('hidden');
        });
    }

    function openBudgetModal(editCategory = null, preselectCategory = null) {
        clearBudgetErrors();
        const state = store.getState();
        const summary = store.getMonthSummary(state.activeMonth);
        const existingSet = new Set(state.budgets.map((b) => b.category));
        const catSelect = document.getElementById('budget-category');
        const editHidden = document.getElementById('budget-edit-category');
        const limitInput = document.getElementById('budget-limit');

        if (editCategory) {
            const current = state.budgets.find((b) => b.category === editCategory);
            document.getElementById('budget-modal-title').textContent = 'Edit Budget Limit';
            document.getElementById('budget-submit-btn').textContent = 'Update limit';
            editHidden.value = editCategory;
            catSelect.innerHTML = `<option value="${editCategory}">${CATEGORY_MAP[editCategory]?.label || editCategory}</option>`;
            catSelect.value = editCategory;
            catSelect.disabled = true;
            limitInput.value = current ? current.limit : '';
            document.getElementById('budget-current-spent').textContent =
                `Spent in ${formatMonthLabel(state.activeMonth)}: ${formatIDR(summary.categoryTotals[editCategory] || 0)}`;
        } else {
            document.getElementById('budget-modal-title').textContent = 'Add Budget';
            document.getElementById('budget-submit-btn').textContent = 'Save budget';
            editHidden.value = '';
            catSelect.disabled = false;
            const available = EXPENSE_CATEGORIES.filter((c) => !existingSet.has(c.id));
            if (available.length === 0) {
                ui.showToast('All expense categories already have budgets.', 'info');
                return;
            }
            catSelect.innerHTML = available
                .map((c) => `<option value="${c.id}">${c.label}</option>`)
                .join('');
            const chosen = preselectCategory && available.some((c) => c.id === preselectCategory)
                ? preselectCategory
                : available[0].id;
            catSelect.value = chosen;
            const currentSpent = summary.categoryTotals[chosen] || 0;
            limitInput.value = currentSpent > 0 ? Math.ceil(currentSpent / 50000) * 50000 : '';
            document.getElementById('budget-current-spent').textContent =
                `Spent in ${formatMonthLabel(state.activeMonth)}: ${formatIDR(currentSpent)}`;
        }
        openModal('budget-modal');
    }

    function openSavingsModal() {
        document.getElementById('savings-target-error').classList.add('hidden');
        document.getElementById('savings-target-input').value = store.getState().savingsTarget;
        openModal('savings-modal');
    }

    // --- RAG Assistant submission ---
    function submitRagQuestion(questionText) {
        const query = (questionText || '').trim();
        if (!query || viewState.ragBusy) return;

        if (viewState.activeView !== 'assistant') {
            navigate('assistant');
        }

        const input = document.getElementById('rag-input');
        input.value = '';
        input.style.height = 'auto';

        viewState.ragBusy = true;
        document.getElementById('rag-send-btn').disabled = true;
        store.appendChatMessage({ role: 'user', content: query });

        viewState.ragStatus = 'Retrieving financial context & querying Groq AI…';
        ui.renderAssistant(viewState.ragStatus);

        financeApi
            .askAssistant(query, store.getState().activeMonth)
            .then((result) => {
                viewState.ragStatus = null;
                viewState.ragBusy = false;
                document.getElementById('rag-send-btn').disabled = false;

                const intents = result.context?.intents || [];
                const sources = result.context?.sources || [];

                store.appendChatMessage({
                    role: 'assistant',
                    content: result.answer,
                    intent: intents.join(', ') || 'general',
                    confidence: 'high',
                    highlights: [
                        `Period: ${result.context?.period || store.getState().activeMonth}`,
                        `Records retrieved: ${result.context?.records_retrieved ?? 0}`,
                    ],
                    sources: sources.map((s) => ({ label: s, detail: 'PostgreSQL' })),
                    evidenceRecords: [],
                });
            })
            .catch((err) => {
                viewState.ragStatus = null;
                viewState.ragBusy = false;
                document.getElementById('rag-send-btn').disabled = false;

                store.appendChatMessage({
                    role: 'assistant',
                    content: err.message || 'AI Assistant is currently unavailable. Please check your Groq configuration.',
                    intent: 'error',
                    confidence: 'low',
                    highlights: [],
                    sources: [],
                    evidenceRecords: [],
                });
            });
    }

    // --- Delegated click events ---
    root.addEventListener('click', (e) => {
        const navBtn = e.target.closest('[data-nav-trigger]');
        if (navBtn) {
            e.preventDefault();
            navigate(navBtn.dataset.navTrigger);
            return;
        }

        const headerAction = e.target.closest('#header-primary-action');
        if (headerAction) {
            const actionType = headerAction.dataset.headerAction;
            if (actionType === 'add-budget') openBudgetModal();
            else if (actionType === 'open-assistant') navigate('assistant');
            else openTransactionModal();
            return;
        }

        const closeBtn = e.target.closest('[data-close-modal]');
        if (closeBtn) {
            closeModal(closeBtn.dataset.closeModal);
            return;
        }

        const actionBtn = e.target.closest('[data-action]');
        if (actionBtn) {
            const act = actionBtn.dataset.action;
            if (act === 'open-add-tx') openTransactionModal();
            if (act === 'open-add-budget') openBudgetModal();
            if (act === 'edit-savings') openSavingsModal();
            if (act === 'reset-demo') {
                openConfirm({
                    title: 'Reset demo data?',
                    message: 'This restores the default September–December 2026 transactions, budgets, savings target, and clears chat history in localStorage.',
                    confirmText: 'Reset data',
                    onConfirm: () => {
                        store.resetDemoData();
                        viewState.txFilters = {
                            search: '',
                            scope: 'month',
                            type: 'all',
                            category: 'all',
                            from: '',
                            to: '',
                            sort: 'date-desc',
                        };
                        syncFilterInputs();
                        ui.showToast('Demo data restored to defaults.', 'info');
                    },
                });
            }
            return;
        }

        const cfMode = e.target.closest('[data-cashflow-mode]');
        if (cfMode) {
            viewState.cashflowMode = cfMode.dataset.cashflowMode;
            render();
            return;
        }

        const txScope = e.target.closest('[data-tx-scope]');
        if (txScope) {
            viewState.txFilters.scope = txScope.dataset.txScope;
            render();
            return;
        }

        const txTypeBtn = e.target.closest('[data-tx-type]');
        if (txTypeBtn) {
            const type = txTypeBtn.dataset.txType;
            setTxTypeUI(type);
            populateTxCategories(type);
            return;
        }

        const editTxBtn = e.target.closest('[data-edit-tx]');
        if (editTxBtn) {
            openTransactionModal(editTxBtn.dataset.editTx);
            return;
        }

        const delTxBtn = e.target.closest('[data-delete-tx]');
        if (delTxBtn) {
            const id = delTxBtn.dataset.deleteTx;
            const tx = store.getState().transactions.find((t) => t.id === id);
            if (!tx) return;
            openConfirm({
                title: 'Delete transaction?',
                message: `Remove "${tx.name}" (${formatIDR(tx.amount)}) from your ledger? This updates all charts and budgets immediately.`,
                confirmText: 'Delete',
                onConfirm: async () => {
                    try {
                        await store.deleteTransaction(id);
                        ui.showToast('Transaction deleted.', 'info');
                    } catch (err) {
                        ui.showToast(err.message || 'Failed to delete transaction.');
                    }
                },
            });
            return;
        }

        const bgFilter = e.target.closest('[data-budget-filter]');
        if (bgFilter) {
            viewState.budgetFilter = bgFilter.dataset.budgetFilter;
            render();
            return;
        }

        const editBudgetBtn = e.target.closest('[data-edit-budget]');
        if (editBudgetBtn) {
            openBudgetModal(editBudgetBtn.dataset.editBudget);
            return;
        }

        const quickBudgetBtn = e.target.closest('[data-quick-budget]');
        if (quickBudgetBtn) {
            openBudgetModal(null, quickBudgetBtn.dataset.quickBudget);
            return;
        }

        const delBudgetBtn = e.target.closest('[data-delete-budget]');
        if (delBudgetBtn) {
            const cat = delBudgetBtn.dataset.deleteBudget;
            const label = CATEGORY_MAP[cat]?.label || cat;
            openConfirm({
                title: `Delete ${label} budget?`,
                message: 'Your transactions remain intact, but this category will no longer be tracked against a monthly limit.',
                confirmText: 'Delete budget',
                onConfirm: async () => {
                    try {
                        await store.deleteBudget(cat);
                        ui.showToast(`${label} budget removed.`, 'info');
                    } catch (err) {
                        ui.showToast(err.message || 'Failed to remove budget.');
                    }
                },
            });
            return;
        }

        const jumpCat = e.target.closest('[data-jump-category]');
        if (jumpCat) {
            viewState.txFilters.scope = 'month';
            viewState.txFilters.type = 'expense';
            viewState.txFilters.category = jumpCat.dataset.jumpCategory;
            syncFilterInputs();
            navigate('transactions');
            return;
        }

        const askPrompt = e.target.closest('[data-ask-prompt]');
        if (askPrompt) {
            submitRagQuestion(askPrompt.dataset.askPrompt);
            return;
        }

        const ragPrompt = e.target.closest('[data-rag-prompt]');
        if (ragPrompt) {
            submitRagQuestion(ragPrompt.dataset.ragPrompt);
            return;
        }
    });

    // Confirm modal accept button
    document.getElementById('confirm-accept-btn').addEventListener('click', () => {
        const cb = confirmCallback;
        confirmCallback = null;
        closeModal('confirm-modal');
        if (typeof cb === 'function') cb();
    });

    // Month switcher controls
    document.getElementById('month-select').addEventListener('change', (e) => {
        store.setActiveMonth(e.target.value);
    });
    document.getElementById('month-prev-btn').addEventListener('click', () => {
        const months = store.getAvailableMonths();
        const idx = months.indexOf(store.getState().activeMonth);
        if (idx > 0) store.setActiveMonth(months[idx - 1]);
    });
    document.getElementById('month-next-btn').addEventListener('click', () => {
        const months = store.getAvailableMonths();
        const idx = months.indexOf(store.getState().activeMonth);
        if (idx < months.length - 1) store.setActiveMonth(months[idx + 1]);
    });

    // Transaction filters
    function syncFilterInputs() {
        document.getElementById('tx-filter-search').value = viewState.txFilters.search;
        document.getElementById('tx-filter-type').value = viewState.txFilters.type;
        document.getElementById('tx-filter-category').value = viewState.txFilters.category;
        document.getElementById('tx-filter-from').value = viewState.txFilters.from;
        document.getElementById('tx-filter-to').value = viewState.txFilters.to;
        document.getElementById('tx-filter-sort').value = viewState.txFilters.sort;
    }

    document.getElementById('tx-filter-search').addEventListener('input', (e) => {
        viewState.txFilters.search = e.target.value;
        render();
    });
    document.getElementById('tx-filter-type').addEventListener('change', (e) => {
        viewState.txFilters.type = e.target.value;
        render();
    });
    document.getElementById('tx-filter-category').addEventListener('change', (e) => {
        viewState.txFilters.category = e.target.value;
        render();
    });
    document.getElementById('tx-filter-from').addEventListener('change', (e) => {
        viewState.txFilters.from = e.target.value;
        if (e.target.value) viewState.txFilters.scope = 'all';
        render();
    });
    document.getElementById('tx-filter-to').addEventListener('change', (e) => {
        viewState.txFilters.to = e.target.value;
        if (e.target.value) viewState.txFilters.scope = 'all';
        render();
    });
    document.getElementById('tx-filter-sort').addEventListener('change', (e) => {
        viewState.txFilters.sort = e.target.value;
        render();
    });

    const resetTxFilters = () => {
        viewState.txFilters = {
            search: '',
            scope: 'month',
            type: 'all',
            category: 'all',
            from: '',
            to: '',
            sort: 'date-desc',
        };
        syncFilterInputs();
        render();
    };
    document.getElementById('tx-filter-reset').addEventListener('click', resetTxFilters);
    document.getElementById('tx-empty-clear').addEventListener('click', resetTxFilters);

    // Insights trend category selector
    document.getElementById('in-trend-category').addEventListener('change', (e) => {
        viewState.trendCategory = e.target.value;
        render();
    });

    // Live IDR preview inside transaction form
    document.getElementById('tx-amount').addEventListener('input', (e) => {
        const val = Number(e.target.value);
        document.getElementById('tx-amount-preview').textContent =
            val > 0 ? formatIDR(val) : 'Enter amount in Rupiah (e.g. 45000)';
    });

    // Delete inside transaction edit modal
    document.getElementById('tx-delete-in-modal').addEventListener('click', () => {
        const id = document.getElementById('tx-id').value;
        const tx = store.getState().transactions.find((t) => t.id === id);
        if (!tx) return;
        closeModal('tx-modal');
        openConfirm({
            title: 'Delete transaction?',
            message: `Remove "${tx.name}" (${formatIDR(tx.amount)}) from your ledger?`,
            confirmText: 'Delete',
            onConfirm: async () => {
                try {
                    await store.deleteTransaction(id);
                    ui.showToast('Transaction deleted.', 'info');
                } catch (err) {
                    ui.showToast(err.message || 'Failed to delete transaction.');
                }
            },
        });
    });

    // Transaction form submit
    document.getElementById('tx-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        clearTxErrors();

        const id = document.getElementById('tx-id').value;
        const type = document.getElementById('tx-type').value;
        const amount = Number(document.getElementById('tx-amount').value);
        const name = document.getElementById('tx-name').value.trim();
        const category = document.getElementById('tx-category').value;
        const date = document.getElementById('tx-date').value;
        const description = document.getElementById('tx-description').value;

        let valid = true;
        if (!Number.isFinite(amount) || amount <= 0) {
            const err = document.getElementById('tx-amount-error');
            err.textContent = 'Enter a valid amount greater than Rp0.';
            err.classList.remove('hidden');
            valid = false;
        }
        if (name.length < 2) {
            const err = document.getElementById('tx-name-error');
            err.textContent = 'Enter a descriptive transaction name (at least 2 characters).';
            err.classList.remove('hidden');
            valid = false;
        }
        if (!category) {
            const err = document.getElementById('tx-category-error');
            err.textContent = 'Select a category.';
            err.classList.remove('hidden');
            valid = false;
        }
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            const err = document.getElementById('tx-date-error');
            err.textContent = 'Choose a valid transaction date.';
            err.classList.remove('hidden');
            valid = false;
        }
        if (!valid) return;

        const submitBtn = document.getElementById('tx-submit-btn');
        if (submitBtn) submitBtn.disabled = true;

        const payload = { type, amount, name, category, date, description };
        try {
            if (id) {
                await store.updateTransaction(id, payload);
                ui.showToast('Transaction updated.');
            } else {
                await store.addTransaction(payload);
                const txMonth = date.slice(0, 7);
                if (txMonth !== store.getState().activeMonth) {
                    store.setActiveMonth(txMonth);
                }
                ui.showToast('Transaction added to ledger.');
            }
            closeModal('tx-modal');
        } catch (err) {
            ui.showToast(err.message || 'Failed to save transaction.');
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    });

    // Update current spent preview when changing category in Budget modal
    document.getElementById('budget-category').addEventListener('change', (e) => {
        const state = store.getState();
        const summary = store.getMonthSummary(state.activeMonth);
        const spent = summary.categoryTotals[e.target.value] || 0;
        document.getElementById('budget-current-spent').textContent =
            `Spent in ${formatMonthLabel(state.activeMonth)}: ${formatIDR(spent)}`;
    });

    // Budget form submit
    document.getElementById('budget-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        clearBudgetErrors();

        const editCat = document.getElementById('budget-edit-category').value;
        const category = editCat || document.getElementById('budget-category').value;
        const limit = Number(document.getElementById('budget-limit').value);

        if (!category) {
            const err = document.getElementById('budget-category-error');
            err.textContent = 'Select an expense category.';
            err.classList.remove('hidden');
            return;
        }
        if (!Number.isFinite(limit) || limit < 1000) {
            const err = document.getElementById('budget-limit-error');
            err.textContent = 'Monthly limit must be at least Rp1.000.';
            err.classList.remove('hidden');
            return;
        }

        try {
            await store.upsertBudget(category, limit);
            closeModal('budget-modal');
            ui.showToast(editCat ? 'Budget limit updated.' : 'New budget created.');
        } catch (err) {
            ui.showToast(err.message || 'Failed to save budget.');
        }
    });

    // Savings target form submit
    document.getElementById('savings-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const val = Number(document.getElementById('savings-target-input').value);
        if (!Number.isFinite(val) || val < 0) {
            const err = document.getElementById('savings-target-error');
            err.textContent = 'Enter a valid target amount (0 or greater).';
            err.classList.remove('hidden');
            return;
        }
        try {
            await store.setSavingsTarget(val);
            closeModal('savings-modal');
            ui.showToast('Savings target updated.');
        } catch (err) {
            ui.showToast(err.message || 'Failed to update savings target.');
        }
    });

    // RAG chat composer
    const ragInput = document.getElementById('rag-input');
    ragInput.addEventListener('input', () => {
        ragInput.style.height = 'auto';
        ragInput.style.height = `${Math.min(ragInput.scrollHeight, 112)}px`;
    });
    ragInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitRagQuestion(ragInput.value);
        }
    });
    document.getElementById('rag-form').addEventListener('submit', (e) => {
        e.preventDefault();
        submitRagQuestion(ragInput.value);
    });
    document.getElementById('rag-clear-btn').addEventListener('click', () => {
        if (store.getState().chatHistory.length === 0) return;
        openConfirm({
            title: 'Clear conversation?',
            message: 'Remove all simulated RAG messages and source snapshots from your browser storage?',
            confirmText: 'Clear chat',
            onConfirm: async () => {
                try {
                    await store.clearChatHistory();
                    ui.showToast('Conversation cleared.', 'info');
                } catch (err) {
                    ui.showToast(err.message || 'Failed to clear conversation.');
                }
            },
        });
    });

    // Close modals on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        ['confirm-modal', 'savings-modal', 'budget-modal', 'tx-modal'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && !el.classList.contains('hidden')) closeModal(id);
        });
    });

    // Subscribe to state changes
    store.subscribe(() => render());

    // Hash routing support
    const initialHash = window.location.hash.replace('#', '');
    if (['overview', 'transactions', 'budgets', 'insights', 'assistant'].includes(initialHash)) {
        viewState.activeView = initialHash;
    }
    window.addEventListener('hashchange', () => {
        const next = window.location.hash.replace('#', '');
        if (['overview', 'transactions', 'budgets', 'insights', 'assistant'].includes(next) && next !== viewState.activeView) {
            viewState.activeView = next;
            render();
        }
    });

    // First render & hydrate from PostgreSQL
    render();
    store.hydrate().catch((err) => {
        console.error('Failed to hydrate finance store:', err);
    });
}
