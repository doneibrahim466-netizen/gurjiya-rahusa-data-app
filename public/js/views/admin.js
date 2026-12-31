import { api } from '../api.js';
import { state } from '../state.js';
import { icons } from '../icons.js';
import { escapeHtml, formatNaira, formatDate, openModal, closeModal, toast } from '../utils.js';

export async function renderAdmin(container, { onCatalogRefresh }) {
  let tab = 'overview';
  let summary = null;
  let integrations = {};
  let providerBalance = null;
  let users = [];
  let plans = [];
  let rates = [];
  let payments = [];
  let transactions = [];
  let offers = [];
  let settings = {};
  let userSearch = '';

  async function loadTab() {
    if (tab === 'overview') {
      const res = await api.get('/admin/summary');
      summary = res.summary;
      integrations = res.integrations;
      providerBalance = res.provider_balance;
    } else if (tab === 'users') {
      users = (await api.get(`/admin/users?search=${encodeURIComponent(userSearch)}`)).users;
    } else if (tab === 'data') {
      plans = (await api.get('/admin/plans')).plans;
    } else if (tab === 'airtime') {
      rates = (await api.get('/admin/airtime-rates')).rates;
    } else if (tab === 'payments') {
      payments = (await api.get('/admin/payments')).payments;
    } else if (tab === 'transactions') {
      transactions = (await api.get('/admin/transactions')).transactions;
    } else if (tab === 'settings') {
      const [oRes, sRes] = await Promise.all([api.get('/admin/offers'), api.get('/admin/settings')]);
      offers = oRes.offers;
      settings = sRes.settings;
    }
  }

  function renderOverview() {
    const s = summary || {};
    return `
      <div class="stats-grid">
        <div class="stat-card highlight">
          <label>Total Sales</label>
          <strong>${formatNaira(s.total_sales)}</strong>
          <small>${s.data_orders || 0} data · ${s.airtime_orders || 0} airtime</small>
        </div>
        <div class="stat-card highlight">
          <label>Total Profit</label>
          <strong>${formatNaira(s.total_profit)}</strong>
          <small>Net margin on completed VTU</small>
        </div>
        <div class="stat-card">
          <label>Registered Users</label>
          <strong>${s.total_users || 0}</strong>
          <small>${s.active_users || 0} active accounts</small>
        </div>
        <div class="stat-card">
          <label>Wallet Liability</label>
          <strong>${formatNaira(s.total_wallet_liability)}</strong>
          <small>${s.pending_payments_count || 0} pending payment(s)</small>
        </div>
      </div>

      <div class="home-columns">
        <section class="card">
          <h3 class="card-title mb-2">Recent Platform Transactions</h3>
          ${s.recent_transactions?.length ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>User</th><th>Description</th><th>Amount</th><th>Profit</th><th>Status</th></tr></thead>
                <tbody>
                  ${s.recent_transactions.map((t) => `
                    <tr>
                      <td><div class="fw-700">${escapeHtml(t.user_name || '—')}</div><div class="text-muted" style="font-size:0.74rem">${escapeHtml(t.user_email || '')}</div></td>
                      <td>${escapeHtml(t.title)}</td>
                      <td class="mono fw-700">${formatNaira(t.amount)}</td>
                      <td class="mono text-green fw-700">${formatNaira(t.profit)}</td>
                      <td><span class="badge badge-${escapeHtml(t.status)}">${escapeHtml(t.status)}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `<div class="empty-state">${icons.history}<h4>No transactions recorded yet</h4><p>Sales and profit metrics update live as customers purchase.</p></div>`}
        </section>

        <section class="card">
          <h3 class="card-title mb-2">Server Integrations</h3>
          <p class="card-sub mb-3">Keys are stored strictly in server environment variables.</p>
          <div class="summary-line"><span class="text-muted">Database</span><span class="badge badge-green">${escapeHtml((integrations.dbMode || 'sqlite').toUpperCase())}</span></div>
          <div class="summary-line"><span class="text-muted">VTU Provider</span><span class="badge badge-${integrations.vtuConfigured ? 'success' : 'pending'}">${integrations.vtuConfigured ? escapeHtml(integrations.vtuProvider) : 'Not configured'}</span></div>
          <div class="summary-line"><span class="text-muted">Paystack</span><span class="badge badge-${integrations.paystackConfigured ? 'success' : 'pending'}">${integrations.paystackConfigured ? 'Connected' : 'Not configured'}</span></div>
          <div class="summary-line"><span class="text-muted">Email (Resend)</span><span class="badge badge-${integrations.emailConfigured ? 'success' : 'pending'}">${integrations.emailConfigured ? 'Connected' : 'Optional'}</span></div>
          ${providerBalance !== null ? `<div class="summary-line"><span class="text-muted">Provider Balance</span><span class="fw-800 mono text-green">${escapeHtml(String(providerBalance))}</span></div>` : ''}
          <div class="summary-line"><span class="text-muted">Pending Transfers</span><span class="fw-800 mono">${formatNaira(s.pending_payments_amount || 0)}</span></div>
        </section>
      </div>
    `;
  }

  function renderUsers() {
    return `
      <div class="card card-lg">
        <div class="flex justify-between items-center wrap gap-2 mb-3">
          <div><h3 class="card-title">Customer Accounts</h3><p class="card-sub">Search users, credit/debit wallets, or manage account status.</p></div>
          <input id="adm-user-search" class="input" style="max-width:260px" placeholder="Search name, email, phone..." value="${escapeHtml(userSearch)}" />
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>User</th><th>Phone</th><th>Role</th><th>Wallet</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${users.map((u) => `
                <tr>
                  <td><div class="fw-700">${escapeHtml(u.full_name)}</div><div class="text-muted" style="font-size:0.75rem">${escapeHtml(u.email)}</div></td>
                  <td class="mono">${escapeHtml(u.phone)}</td>
                  <td><span class="badge badge-${u.role === 'admin' ? 'gold' : 'info'}">${escapeHtml(u.role)}</span></td>
                  <td class="mono fw-800">${formatNaira(u.wallet_balance)}</td>
                  <td><span class="badge badge-${u.status === 'active' ? 'success' : 'suspended'}">${escapeHtml(u.status)}</span></td>
                  <td>
                    <div class="flex gap-1">
                      <button class="btn btn-primary btn-sm" data-wallet-user="${u.id}">Wallet</button>
                      <button class="btn btn-outline btn-sm" data-toggle-user="${u.id}" data-status="${u.status}">${u.status === 'active' ? 'Suspend' : 'Activate'}</button>
                      <button class="btn btn-outline btn-sm" data-role-user="${u.id}" data-role="${u.role}">${u.role === 'admin' ? 'Remove Admin' : 'Make Admin'}</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderDataPlans() {
    return `
      <div class="card card-lg">
        <div class="flex justify-between items-center wrap gap-2 mb-3">
          <div><h3 class="card-title">Manage Data Prices</h3><p class="card-sub">Set cost price, selling price (₦), provider code, and availability.</p></div>
          <div class="flex gap-1 wrap">
            <button class="btn btn-outline btn-sm" id="sync-vtuagent-btn">Sync VTUAgent Plans</button>
            <button class="btn btn-primary btn-sm" id="add-plan-btn">${icons.plus} Add Bundle</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Network</th><th>Type</th><th>Bundle</th><th>Cost</th><th>Selling</th><th>Profit</th><th>Provider Code</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${plans.map((p) => `
                <tr>
                  <td class="fw-800">${escapeHtml(p.network)}</td>
                  <td>${escapeHtml(p.plan_type)}</td>
                  <td><div class="fw-700">${escapeHtml(p.name)}</div><div class="text-muted" style="font-size:0.74rem">${escapeHtml(p.size_label)} · ${escapeHtml(p.validity)}</div></td>
                  <td class="mono">${formatNaira(p.cost_price)}</td>
                  <td class="mono fw-800">${formatNaira(p.selling_price)}</td>
                  <td class="mono text-green fw-700">${formatNaira(p.selling_price - p.cost_price)}</td>
                  <td class="mono" style="font-size:0.78rem">${escapeHtml(p.provider_code)}</td>
                  <td><span class="badge badge-${p.is_active ? 'success' : 'failed'}">${p.is_active ? 'Active' : 'Hidden'}</span></td>
                  <td>
                    <div class="flex gap-1">
                      <button class="btn btn-outline btn-sm" data-edit-plan="${p.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-plan="${p.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAirtimeRates() {
    return `
      <div class="card card-lg">
        <h3 class="card-title mb-2">Manage Airtime Discounts &amp; Limits</h3>
        <p class="card-sub mb-3">Configure customer discount % and your provider cost % per network.</p>
        <div class="features-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          ${rates.map((r) => `
            <form class="card" data-rate-form="${r.network}">
              <div class="flex justify-between items-center mb-2">
                <h4 class="fw-800" style="color:var(--green-900)">${r.network} Airtime</h4>
                <label class="flex items-center gap-1" style="font-size:0.82rem;font-weight:700">
                  <input type="checkbox" name="is_active" ${r.is_active ? 'checked' : ''} /> Active
                </label>
              </div>
              <div class="form-row">
                <div class="field"><label>Customer Discount (%)</label><input class="input mono" name="discount_percent" type="number" step="0.1" min="0" max="30" value="${r.discount_percent}" /></div>
                <div class="field"><label>Provider Cost (%)</label><input class="input mono" name="provider_cost_percent" type="number" step="0.1" min="50" max="100" value="${r.provider_cost_percent}" /></div>
              </div>
              <div class="form-row">
                <div class="field"><label>Min Amount (₦)</label><input class="input mono" name="min_amount" type="number" min="50" value="${r.min_amount}" /></div>
                <div class="field"><label>Max Amount (₦)</label><input class="input mono" name="max_amount" type="number" min="100" value="${r.max_amount}" /></div>
              </div>
              <button class="btn btn-primary btn-sm" type="submit">Save ${r.network} Rate</button>
            </form>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderPayments() {
    return `
      <div class="card card-lg">
        <h3 class="card-title mb-2">Payment Records &amp; Bank Transfer Approvals</h3>
        <p class="card-sub mb-3">Confirm bank transfers in your actual bank app before approving. Approval atomically credits the customer's wallet once.</p>
        ${payments.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Reference</th><th>Customer</th><th>Method / Sender</th><th>Amount</th><th>Status</th><th>Date</th><th>Action</th></tr></thead>
              <tbody>
                ${payments.map((p) => `
                  <tr>
                    <td class="mono" style="font-size:0.78rem">${escapeHtml(p.reference)}</td>
                    <td><div class="fw-700">${escapeHtml(p.user_name || '—')}</div><div class="text-muted" style="font-size:0.74rem">${escapeHtml(p.user_email || '')}</div></td>
                    <td><div style="text-transform:capitalize;font-weight:700">${escapeHtml(p.method.replace('_', ' '))}</div>${p.sender_name ? `<div class="text-muted" style="font-size:0.74rem">${escapeHtml(p.sender_name)} · ${escapeHtml(p.sender_bank || '')}</div>` : ''}</td>
                    <td class="mono fw-800">${formatNaira(p.amount)}</td>
                    <td><span class="badge badge-${escapeHtml(p.status)}">${escapeHtml(p.status)}</span></td>
                    <td class="text-muted" style="font-size:0.78rem">${escapeHtml(formatDate(p.created_at))}</td>
                    <td>
                      ${p.status === 'pending' ? `
                        <div class="flex gap-1">
                          <button class="btn btn-primary btn-sm" data-approve-pay="${p.id}">Approve</button>
                          <button class="btn btn-danger btn-sm" data-reject-pay="${p.id}">Reject</button>
                        </div>
                      ` : '<span class="text-muted" style="font-size:0.78rem">Reviewed</span>'}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state">${icons.wallet}<h4>No payment records</h4><p>Customer wallet funding requests appear here.</p></div>`}
      </div>
    `;
  }

  function renderTransactions() {
    return `
      <div class="card card-lg">
        <h3 class="card-title mb-3">All Platform Transactions</h3>
        ${transactions.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Ref</th><th>User</th><th>Description</th><th>Recipient</th><th>Amount</th><th>Profit</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                ${transactions.map((t) => `
                  <tr>
                    <td class="mono" style="font-size:0.76rem">${escapeHtml(t.reference)}</td>
                    <td>${escapeHtml(t.user_name || '—')}</td>
                    <td class="fw-700">${escapeHtml(t.title)}</td>
                    <td class="mono">${escapeHtml(t.recipient || '—')}</td>
                    <td class="mono fw-700">${formatNaira(t.amount)}</td>
                    <td class="mono text-green fw-700">${formatNaira(t.profit)}</td>
                    <td><span class="badge badge-${escapeHtml(t.status)}">${escapeHtml(t.status)}</span></td>
                    <td class="text-muted" style="font-size:0.76rem">${escapeHtml(formatDate(t.created_at))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state">${icons.history}<h4>No transactions yet</h4><p>All customer orders and wallet actions appear here.</p></div>`}
      </div>
    `;
  }

  function renderSettings() {
    return `
      <div class="purchase-layout" style="grid-template-columns:1fr 1fr">
        <section class="card card-lg">
          <h3 class="card-title mb-2">Bank &amp; Support Settings</h3>
          <form id="adm-settings-form">
            <div class="field"><label>Bank Name</label><input class="input" name="bank_name" value="${escapeHtml(settings.bank_name || '')}" /></div>
            <div class="field"><label>Account Name</label><input class="input" name="bank_account_name" value="${escapeHtml(settings.bank_account_name || '')}" /></div>
            <div class="field"><label>Account Number</label><input class="input mono" name="bank_account_number" value="${escapeHtml(settings.bank_account_number || '')}" /></div>
            <div class="form-row">
              <div class="field"><label>WhatsApp (e.g., 23480...)</label><input class="input mono" name="support_whatsapp" value="${escapeHtml(settings.support_whatsapp || '')}" /></div>
              <div class="field"><label>Support Phone</label><input class="input mono" name="support_phone" value="${escapeHtml(settings.support_phone || '')}" /></div>
            </div>
            <div class="form-row">
              <div class="field"><label>Support Email</label><input class="input" name="support_email" value="${escapeHtml(settings.support_email || '')}" /></div>
              <div class="field"><label>Referral Bonus (₦)</label><input class="input mono" name="referral_bonus_ngn" type="number" min="0" value="${escapeHtml(settings.referral_bonus_ngn || '100')}" /></div>
            </div>
            <button type="submit" class="btn btn-primary">Save Settings</button>
          </form>
        </section>

        <section class="card card-lg">
          <h3 class="card-title mb-2">Broadcast Notification</h3>
          <p class="card-sub mb-3">Send an in-app announcement to all registered customers.</p>
          <form id="adm-broadcast-form">
            <div class="field"><label>Title</label><input class="input" name="title" placeholder="e.g., MTN SME Restored" required /></div>
            <div class="field"><label>Message</label><textarea class="textarea" name="message" placeholder="Write announcement..." required></textarea></div>
            <button type="submit" class="btn btn-gold">Send Broadcast</button>
          </form>

          <hr style="border:none;border-top:1px solid var(--border);margin:24px 0" />
          <div class="flex justify-between items-center mb-2">
            <h3 class="card-title">Special Offers</h3>
            <button class="btn btn-outline btn-sm" id="add-offer-btn">${icons.plus} Add Offer</button>
          </div>
          ${offers.map((o) => `
            <div class="summary-line">
              <div><div class="fw-700">${escapeHtml(o.title)}</div><div class="text-muted" style="font-size:0.78rem">${escapeHtml(o.badge)}</div></div>
              <button class="btn btn-danger btn-sm" data-del-offer="${o.id}">Delete</button>
            </div>
          `).join('')}
        </section>
      </div>
    `;
  }

  function openPlanModal(existing = null) {
    openModal({
      title: existing ? 'Edit Data Bundle' : 'Add New Data Bundle',
      bodyHtml: `
        <form id="plan-modal-form">
          <div class="form-row">
            <div class="field"><label>Network</label><select class="select" name="network">${['MTN', 'AIRTEL', 'GLO', '9MOBILE'].map((n) => `<option value="${n}" ${existing?.network === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="field"><label>Type</label><select class="select" name="plan_type">${['SME', 'GIFTING', 'CORPORATE', 'AWOOF'].map((t) => `<option value="${t}" ${existing?.plan_type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Plan Name</label><input class="input" name="name" value="${escapeHtml(existing?.name || '')}" placeholder="e.g., MTN SME 2GB" required /></div>
          <div class="form-row">
            <div class="field"><label>Size Label</label><input class="input" name="size_label" value="${escapeHtml(existing?.size_label || '')}" placeholder="2GB" required /></div>
            <div class="field"><label>Validity</label><input class="input" name="validity" value="${escapeHtml(existing?.validity || '30 Days')}" required /></div>
          </div>
          <div class="form-row">
            <div class="field"><label>Cost Price (₦)</label><input class="input mono" name="cost_price" type="number" step="0.01" value="${existing?.cost_price ?? ''}" required /></div>
            <div class="field"><label>Selling Price (₦)</label><input class="input mono" name="selling_price" type="number" step="0.01" value="${existing?.selling_price ?? ''}" required /></div>
          </div>
          <div class="field"><label>Provider Code / Variation ID</label><input class="input mono" name="provider_code" value="${escapeHtml(existing?.provider_code || '')}" placeholder="e.g., mtn-sme-2gb" required /></div>
          <div class="flex gap-3 mb-3">
            <label class="flex items-center gap-1" style="font-size:0.86rem;font-weight:700"><input type="checkbox" name="is_popular" ${existing?.is_popular ? 'checked' : ''} /> Popular Tag</label>
            <label class="flex items-center gap-1" style="font-size:0.86rem;font-weight:700"><input type="checkbox" name="is_active" ${existing ? (existing.is_active ? 'checked' : '') : 'checked'} /> Active</label>
          </div>
          <button type="submit" class="btn btn-primary btn-block">${existing ? 'Save Changes' : 'Create Bundle'}</button>
        </form>
      `,
      onMount(dialog) {
        dialog.querySelector('#plan-modal-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const body = {
            network: fd.get('network'),
            plan_type: fd.get('plan_type'),
            name: fd.get('name'),
            size_label: fd.get('size_label'),
            validity: fd.get('validity'),
            cost_price: Number(fd.get('cost_price')),
            selling_price: Number(fd.get('selling_price')),
            provider_code: fd.get('provider_code'),
            is_popular: fd.get('is_popular') === 'on',
            is_active: fd.get('is_active') === 'on',
            sort_order: existing?.sort_order || 10
          };
          try {
            if (existing) await api.patch(`/admin/plans/${existing.id}`, body);
            else await api.post('/admin/plans', body);
            closeModal();
            toast('Data bundle saved!', 'success');
            if (onCatalogRefresh) await onCatalogRefresh();
            await loadTab();
            render();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }
    });
  }

  function render() {
    if (state.user?.role !== 'admin') {
      container.innerHTML = `<div class="alert alert-danger">Access denied. Administrator privileges are required.</div>`;
      return;
    }

    container.innerHTML = `
      <div class="flex justify-between items-center wrap gap-2 mb-3">
        <div>
          <h2 class="card-title" style="font-size:1.35rem;color:var(--green-900)">Admin Control Panel</h2>
          <p class="card-sub">Manage users, wallets, data &amp; airtime pricing, payments, and profits.</p>
        </div>
        <span class="badge badge-gold">${icons.shield} Admin Access</span>
      </div>

      <div class="tabs">
        ${[
          ['overview', 'Sales & Profits'],
          ['users', 'Users & Wallets'],
          ['data', 'Data Prices'],
          ['airtime', 'Airtime Rates'],
          ['payments', 'Payments'],
          ['transactions', 'Transactions'],
          ['settings', 'Offers & Settings']
        ].map(([k, label]) => `<button class="tab-btn ${tab === k ? 'active' : ''}" data-admtab="${k}">${label}</button>`).join('')}
      </div>

      <div id="adm-panel">
        ${tab === 'overview' ? renderOverview() : ''}
        ${tab === 'users' ? renderUsers() : ''}
        ${tab === 'data' ? renderDataPlans() : ''}
        ${tab === 'airtime' ? renderAirtimeRates() : ''}
        ${tab === 'payments' ? renderPayments() : ''}
        ${tab === 'transactions' ? renderTransactions() : ''}
        ${tab === 'settings' ? renderSettings() : ''}
      </div>
    `;

    container.querySelectorAll('[data-admtab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        tab = btn.dataset.admtab;
        await loadTab();
        render();
      });
    });

    // Users handlers
    container.querySelector('#adm-user-search')?.addEventListener('change', async (e) => {
      userSearch = e.target.value;
      await loadTab();
      render();
    });
    container.querySelectorAll('[data-toggle-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.status === 'active' ? 'suspended' : 'active';
        try {
          await api.patch(`/admin/users/${btn.dataset.toggleUser}`, { status: nextStatus });
          toast(`User status set to ${nextStatus}.`, 'success');
          await loadTab();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    container.querySelectorAll('[data-role-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextRole = btn.dataset.role === 'admin' ? 'user' : 'admin';
        if (!confirm(`Change this user role to ${nextRole}?`)) return;
        try {
          await api.patch(`/admin/users/${btn.dataset.roleUser}`, { role: nextRole });
          toast(`User role set to ${nextRole}.`, 'success');
          await loadTab(); render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    container.querySelectorAll('[data-wallet-user]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = users.find((x) => x.id === btn.dataset.walletUser);
        if (!u) return;
        openModal({
          title: `Adjust Wallet — ${u.full_name}`,
          bodyHtml: `
            <div class="mb-3 text-muted" style="font-size:0.9rem">Current Balance: <strong class="mono text-green">${formatNaira(u.wallet_balance)}</strong></div>
            <form id="adm-wallet-form">
              <div class="field"><label>Action</label><select class="select" name="direction"><option value="credit">Credit (+ Add Funds)</option><option value="debit">Debit (- Deduct Funds)</option></select></div>
              <div class="field"><label>Amount (₦)</label><input class="input mono" name="amount" type="number" min="1" step="0.01" required /></div>
              <div class="field"><label>Audit Reason</label><input class="input" name="reason" placeholder="e.g., Manual transfer confirmed / correction" required /></div>
              <button type="submit" class="btn btn-primary btn-block">Apply Adjustment</button>
            </form>
          `,
          onMount(dialog) {
            dialog.querySelector('#adm-wallet-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                const res = await api.post(`/admin/users/${u.id}/wallet`, {
                  direction: fd.get('direction'),
                  amount: Number(fd.get('amount')),
                  reason: fd.get('reason')
                });
                closeModal();
                toast(res.message, 'success');
                await loadTab();
                render();
              } catch (err) { toast(err.message, 'error'); }
            });
          }
        });
      });
    });

    // Data plan handlers
    container.querySelector('#sync-vtuagent-btn')?.addEventListener('click', async (e) => {
      if (!confirm('Sync data plans from VTUAgent? Real VTUAgent plans will be created/updated (selling price = cost + 10%, rounded up to the nearest ₦10, unless your current selling price is already above cost), and placeholder plans that are not real VTUAgent plans will be hidden from customers.')) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Syncing…';
      try {
        const res = await api.post('/admin/plans/sync-vtuagent', {});
        toast(res.message || 'VTUAgent plans synced!', 'success');
        if (onCatalogRefresh) await onCatalogRefresh();
        await loadTab();
        render();
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Sync VTUAgent Plans';
      }
    });
    container.querySelector('#add-plan-btn')?.addEventListener('click', () => openPlanModal());
    container.querySelectorAll('[data-edit-plan]').forEach((btn) => {
      btn.addEventListener('click', () => openPlanModal(plans.find((p) => p.id === btn.dataset.editPlan)));
    });
    container.querySelectorAll('[data-del-plan]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this data bundle?')) return;
        try {
          await api.del(`/admin/plans/${btn.dataset.delPlan}`);
          toast('Bundle deleted.', 'success');
          if (onCatalogRefresh) await onCatalogRefresh();
          await loadTab();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    // Airtime rates
    container.querySelectorAll('[data-rate-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        try {
          await api.patch(`/admin/airtime-rates/${form.dataset.rateForm}`, {
            discount_percent: Number(fd.get('discount_percent')),
            provider_cost_percent: Number(fd.get('provider_cost_percent')),
            min_amount: Number(fd.get('min_amount')),
            max_amount: Number(fd.get('max_amount')),
            is_active: fd.get('is_active') === 'on'
          });
          toast(`${form.dataset.rateForm} airtime rate saved!`, 'success');
          if (onCatalogRefresh) await onCatalogRefresh();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    // Payments
    container.querySelectorAll('[data-approve-pay]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Confirm you have received this transfer in your bank account before crediting the wallet. Proceed?')) return;
        try {
          const res = await api.post(`/admin/payments/${btn.dataset.approvePay}/approve`);
          toast(res.message, 'success');
          await loadTab();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
    container.querySelectorAll('[data-reject-pay]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = prompt('Reason for rejecting this payment?', 'Transfer not received in bank statement');
        if (reason === null) return;
        try {
          await api.post(`/admin/payments/${btn.dataset.rejectPay}/reject`, { reason });
          toast('Payment rejected.', 'success');
          await loadTab();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    // Settings & broadcast & offers
    container.querySelector('#adm-settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api.patch('/admin/settings', Object.fromEntries(fd.entries()));
        toast('Settings updated!', 'success');
        if (onCatalogRefresh) await onCatalogRefresh();
      } catch (err) { toast(err.message, 'error'); }
    });
    container.querySelector('#adm-broadcast-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api.post('/admin/broadcast', { title: fd.get('title'), message: fd.get('message'), kind: 'info' });
        toast('Broadcast notification sent to all users!', 'success');
        e.target.reset();
      } catch (err) { toast(err.message, 'error'); }
    });
    container.querySelector('#add-offer-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Add Special Offer',
        bodyHtml: `
          <form id="offer-form">
            <div class="field"><label>Title</label><input class="input" name="title" placeholder="e.g., Weekend 5GB Promo" required /></div>
            <div class="field"><label>Description</label><textarea class="textarea" name="description" required></textarea></div>
            <div class="form-row">
              <div class="field"><label>Badge</label><input class="input" name="badge" value="HOT DEAL" required /></div>
              <div class="field"><label>CTA Label</label><input class="input" name="cta_label" value="Buy Data" required /></div>
            </div>
            <div class="field"><label>Route</label><input class="input" name="cta_route" value="/data" required /></div>
            <button type="submit" class="btn btn-primary btn-block">Create Offer</button>
          </form>
        `,
        onMount(dialog) {
          dialog.querySelector('#offer-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await api.post('/admin/offers', Object.fromEntries(fd.entries()));
              closeModal();
              toast('Offer created!', 'success');
              if (onCatalogRefresh) await onCatalogRefresh();
              await loadTab();
              render();
            } catch (err) { toast(err.message, 'error'); }
          });
        }
      });
    });
    container.querySelectorAll('[data-del-offer]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.del(`/admin/offers/${btn.dataset.delOffer}`);
          toast('Offer deleted.', 'success');
          if (onCatalogRefresh) await onCatalogRefresh();
          await loadTab();
          render();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  try {
    await loadTab();
  } catch (err) {
    toast(err.message, 'error');
  }
  render();
}
