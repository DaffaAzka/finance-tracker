function getCsrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

async function request(url, options = {}) {
    const headers = {
        Accept: 'application/json',
        'X-CSRF-TOKEN': getCsrfToken(),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
    };

    const response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const message = data.message || `Request failed (${response.status})`;
        const error = new Error(message);
        error.status = response.status;
        error.errors = data.errors || {};
        throw error;
    }

    return data;
}

export const financeApi = {
    bootstrap(month = '') {
        const query = month ? `?month=${encodeURIComponent(month)}` : '';
        return request(`/api/finance/bootstrap${query}`);
    },
    listTransactions(params = {}) {
        const qs = new URLSearchParams(params).toString();
        return request(`/api/finance/transactions${qs ? `?${qs}` : ''}`);
    },
    createTransaction(payload) {
        return request('/api/finance/transactions', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },
    updateTransaction(id, payload) {
        return request(`/api/finance/transactions/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        });
    },
    deleteTransaction(id) {
        return request(`/api/finance/transactions/${id}`, {
            method: 'DELETE',
        });
    },
    upsertBudget(payload) {
        return request('/api/finance/budgets', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },
    deleteBudget(id) {
        return request(`/api/finance/budgets/${id}`, {
            method: 'DELETE',
        });
    },
    updateSettings(payload) {
        return request('/api/finance/settings', {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
    },
    getChatHistory() {
        return request('/api/finance/assistant/history');
    },
    askAssistant(message, month) {
        return request('/api/finance/assistant/ask', {
            method: 'POST',
            body: JSON.stringify({ message, month }),
        });
    },
    clearChatHistory() {
        return request('/api/finance/assistant/clear', {
            method: 'DELETE',
        });
    },
};
