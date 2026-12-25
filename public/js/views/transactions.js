import { api } from '../api.js';
import { icons } from '../icons.js';
import { escapeHtml, renderTxRow, showReceiptModal } from '../utils.js';

export async function renderTransactions(container) {
  let typeFilter = '';
  let statusFilter = '';
  let search = '';
  let items = [];

  async function load() {
    const params = new URLSearchParams({ limit: '100' });
    if (typeFilter) params.set('type', typeFilter);
    if (statusFilter) params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());
    const res = await api.get(`/vtu/transactions?${params.toString()}`);
    items = res.transactions;
  }

  function render() {
    container.innerHTML = `
      <div class="card card-lg">
        <div class="flex justify-between items-center wrap gap-2 mb-3">
          <div>
            <h2 class="card-title">Transaction History</h2>
            <p class="card-sub">Search, filter, and tap any record to view or print your receipt.</p>
          </div>
        </div>

        <div class="form-row mb-3" style="grid-template-columns:1.5fr 1fr 1fr">
          <input id="tx-search" class="input" type="search" value="${escapeHtml(search)}" placeholder="Search by phone, plan, or reference..." />
          <select id="tx-type" class="select">
            <option value="">All Types</option>
            <option value="data" ${typeFilter === 'data' ? 'selected' : ''}>Data</option>
            <option value="airtime" ${typeFilter === 'airtime' ? 'selected' : ''}>Airtime</option>
            <option value="funding" ${typeFilter === 'funding' ? 'selected' : ''}>Wallet Funding</option>
            <option value="referral_bonus" ${typeFilter === 'referral_bonus' ? 'selected' : ''}>Referral Bonus</option>
            <option value="admin_credit" ${typeFilter === 'admin_credit' ? 'selected' : ''}>Admin Credit</option>
            <option value="admin_debit" ${typeFilter === 'admin_debit' ? 'selected' : ''}>Admin Debit</option>
          </select>
          <select id="tx-status" class="select">
            <option value="">All Statuses</option>
            <option value="success" ${statusFilter === 'success' ? 'selected' : ''}>Success</option>
            <option value="pending" ${statusFilter === 'pending' ? 'selected' : ''}>Pending</option>
            <option value="processing" ${statusFilter === 'processing' ? 'selected' : ''}>Processing</option>
            <option value="failed" ${statusFilter === 'failed' ? 'selected' : ''}>Failed</option>
          </select>
        </div>

        <div id="tx-results">
          ${items.length ? `<div class="tx-list">${items.map(renderTxRow).join('')}</div>` : `
            <div class="empty-state">
              ${icons.history}
              <h4>No matching transactions</h4>
              <p>Try clearing your filters or make your first purchase.</p>
            </div>
          `}
        </div>
      </div>
    `;

    container.querySelectorAll('.tx-row').forEach((row) => {
      row.addEventListener('click', () => {
        const tx = items.find((t) => t.reference === row.dataset.txRef);
        if (tx) showReceiptModal(tx);
      });
    });

    const trigger = async () => {
      await load();
      render();
    };
    container.querySelector('#tx-type').addEventListener('change', (e) => { typeFilter = e.target.value; trigger(); });
    container.querySelector('#tx-status').addEventListener('change', (e) => { statusFilter = e.target.value; trigger(); });
    let timer;
    container.querySelector('#tx-search').addEventListener('input', (e) => {
      search = e.target.value;
      clearTimeout(timer);
      timer = setTimeout(trigger, 320);
    });
  }

  await load();
  render();
}
