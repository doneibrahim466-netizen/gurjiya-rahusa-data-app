import { api } from '../api.js';
import { state } from '../state.js';
import { icons } from '../icons.js';
import { escapeHtml, formatNaira, formatDate, copyText, toast } from '../utils.js';

export async function renderWallet(container, { query, onBalanceChange }) {
  let activeTab = 'bank';
  let data = {
    balance: state.user?.wallet_balance || 0,
    ledger: [],
    payments: [],
    paystack_configured: state.integrations.paystack_configured,
    bank_details: {
      bank_name: state.settings.bank_name,
      bank_account_name: state.settings.bank_account_name,
      bank_account_number: state.settings.bank_account_number
    }
  };

  async function loadWallet() {
    data = await api.get('/wallet');
    state.user.wallet_balance = data.balance;
    if (onBalanceChange) onBalanceChange(data.balance);
  }

  // Handle Paystack redirect verification automatically if ?reference=... is present
  const refParam = query?.get('reference') || query?.get('trxref');
  if (refParam) {
    container.innerHTML = `<div class="card card-lg"><div class="fw-700">Verifying payment ${escapeHtml(refParam)} with Paystack...</div></div>`;
    try {
      const vr = await api.get(`/wallet/paystack/verify/${encodeURIComponent(refParam)}`);
      toast(vr.message || 'Verification complete.', vr.status === 'approved' ? 'success' : 'info');
      window.history.replaceState({}, '', '/#/wallet');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function render() {
    const bd = data.bank_details || {};
    container.innerHTML = `
      <section class="hero-wallet">
        <div class="hero-wallet-top">
          <div>
            <div class="welcome-text">GRA Wallet Balance</div>
            <div class="balance-amount">${formatNaira(data.balance)}</div>
          </div>
          <span class="badge badge-gold">Nigerian Naira</span>
        </div>
        <div class="mt-2" style="color:rgba(255,255,255,0.78);font-size:0.86rem">
          Fund securely via Bank Transfer confirmation or Paystack online payment. Payments are never faked—every credit is verified server-side.
        </div>
      </section>

      <div class="purchase-layout">
        <section class="card card-lg">
          <div class="tabs">
            <button class="tab-btn ${activeTab === 'bank' ? 'active' : ''}" data-wtab="bank">${icons.bank} Bank Transfer</button>
            <button class="tab-btn ${activeTab === 'paystack' ? 'active' : ''}" data-wtab="paystack">${icons.card} Paystack Online</button>
            <button class="tab-btn ${activeTab === 'payments' ? 'active' : ''}" data-wtab="payments">Payment Records</button>
          </div>

          ${activeTab === 'bank' ? `
            <div class="bank-box">
              <div class="flex justify-between items-center wrap gap-2">
                <div>
                  <div class="text-muted" style="font-size:0.78rem;font-weight:700;text-transform:uppercase">Transfer to this account</div>
                  <div class="fw-800" style="font-size:1.05rem;color:var(--green-900);margin-top:2px">${escapeHtml(bd.bank_name || 'Not configured yet')}</div>
                  <div class="bank-acct-num mt-1">${escapeHtml(bd.bank_account_number || 'Ask Admin to Set Account Number')}</div>
                  <div class="fw-700" style="font-size:0.9rem;color:var(--text-700)">${escapeHtml(bd.bank_account_name || 'GURJIYA RAHUSA DATA SERVICES')}</div>
                </div>
                ${bd.bank_account_number ? `<button type="button" class="btn btn-primary btn-sm" id="copy-acct-btn">${icons.copy} Copy Number</button>` : ''}
              </div>
            </div>

            <h3 class="card-title mb-2">Submit Transfer Confirmation</h3>
            <p class="card-sub mb-3">After transferring from your bank app, submit the details below. Your request enters <strong>pending</strong> status and is credited once confirmed by admin.</p>
            <div id="bank-err"></div>
            <form id="bank-transfer-form">
              <div class="form-row">
                <div class="field">
                  <label for="trf-amount">Amount Transferred (₦)</label>
                  <input id="trf-amount" class="input mono" type="number" min="100" step="1" placeholder="e.g., 2000" required />
                </div>
                <div class="field">
                  <label for="trf-bank">Sender Bank</label>
                  <input id="trf-bank" class="input" type="text" placeholder="e.g., Opay, Access, GTBank" required />
                </div>
              </div>
              <div class="form-row">
                <div class="field">
                  <label for="trf-name">Sender Account Name</label>
                  <input id="trf-name" class="input" type="text" value="${escapeHtml(state.user?.full_name || '')}" placeholder="Name on sending bank account" required />
                </div>
                <div class="field">
                  <label for="trf-ref">Transfer Reference / Session ID</label>
                  <input id="trf-ref" class="input mono" type="text" placeholder="Optional bank ref ID" />
                </div>
              </div>
              <div class="field">
                <label for="trf-note">Note (Optional)</label>
                <input id="trf-note" class="input" type="text" placeholder="e.g., Transfer made at 2:15 PM" />
              </div>
              <button type="submit" class="btn btn-primary btn-lg" id="trf-submit">Submit Payment Confirmation</button>
            </form>
          ` : ''}

          ${activeTab === 'paystack' ? `
            <h3 class="card-title mb-2">Fund Instantly with Paystack</h3>
            <p class="card-sub mb-3">Pay securely using your Nigerian debit card, bank transfer, or USSD via Paystack.</p>
            ${!data.paystack_configured ? `
              <div class="alert alert-warn mb-3">
                ${icons.alert}
                <div>Paystack is not configured on this server yet (<code>PAYSTACK_SECRET_KEY</code> is missing). Please use the <strong>Bank Transfer</strong> tab to fund your wallet securely.</div>
              </div>
            ` : ''}
            <div id="ps-err"></div>
            <form id="paystack-form">
              <div class="field">
                <label for="ps-amount">Amount to Fund (₦)</label>
                <input id="ps-amount" class="input mono" type="number" min="100" max="1000000" placeholder="e.g., 1000" required />
                <div class="field-hint">Minimum ₦100. Verified directly with Paystack API before crediting your wallet.</div>
              </div>
              <button type="submit" class="btn btn-gold btn-lg" id="ps-submit" ${!data.paystack_configured ? 'disabled' : ''}>Continue to Paystack Checkout</button>
            </form>
          ` : ''}

          ${activeTab === 'payments' ? `
            <h3 class="card-title mb-3">Your Funding Requests</h3>
            ${data.payments.length ? `
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Reference</th><th>Method</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
                  <tbody>
                    ${data.payments.map((p) => `
                      <tr>
                        <td class="mono" style="font-size:0.8rem">${escapeHtml(p.reference)}</td>
                        <td style="text-transform:capitalize">${escapeHtml(p.method.replace('_', ' '))}</td>
                        <td class="fw-800 mono">${formatNaira(p.amount)}</td>
                        <td><span class="badge badge-${escapeHtml(p.status)}">${escapeHtml(p.status)}</span></td>
                        <td class="text-muted" style="font-size:0.8rem">${escapeHtml(formatDate(p.created_at))}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : `<div class="empty-state">${icons.wallet}<h4>No payment records yet</h4><p>Submit a bank transfer or Paystack payment to see it here.</p></div>`}
          ` : ''}
        </section>

        <aside class="card card-lg">
          <h3 class="card-title mb-2">Wallet Ledger</h3>
          <p class="card-sub mb-3">Immutable history of credits &amp; debits</p>
          ${data.ledger.length ? `
            <div class="tx-list">
              ${data.ledger.slice(0, 12).map((l) => `
                <div class="tx-row" style="cursor:default">
                  <div class="tx-left">
                    <div class="tx-icon ${l.direction === 'credit' ? 'credit' : 'debit'}">
                      ${l.direction === 'credit' ? icons.arrowDown : icons.arrowUp}
                    </div>
                    <div style="min-width:0">
                      <div class="tx-title">${escapeHtml(l.description)}</div>
                      <div class="tx-sub">${escapeHtml(formatDate(l.created_at))}</div>
                    </div>
                  </div>
                  <div class="tx-right">
                    <div class="tx-amount ${l.direction === 'credit' ? 'credit' : ''}">${l.direction === 'credit' ? '+' : '-'}${formatNaira(l.amount)}</div>
                    <div class="text-muted mono" style="font-size:0.72rem">Bal: ${formatNaira(l.balance_after)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `<div class="empty-state">${icons.history}<h4>No wallet activity</h4><p>Every wallet credit and purchase appears here.</p></div>`}
        </aside>
      </div>
    `;

    container.querySelectorAll('[data-wtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.wtab;
        render();
      });
    });

    container.querySelector('#copy-acct-btn')?.addEventListener('click', () => {
      copyText(bd.bank_account_number, 'Account number copied!');
    });

    container.querySelector('#bank-transfer-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = container.querySelector('#bank-err');
      errBox.innerHTML = '';
      const btn = container.querySelector('#trf-submit');
      btn.disabled = true;
      btn.textContent = 'Submitting...';
      try {
        const res = await api.post('/wallet/bank-transfer', {
          amount: Number(container.querySelector('#trf-amount').value),
          sender_bank: container.querySelector('#trf-bank').value.trim(),
          sender_name: container.querySelector('#trf-name').value.trim(),
          reference: container.querySelector('#trf-ref').value.trim(),
          proof_note: container.querySelector('#trf-note').value.trim()
        });
        toast(res.message, 'success');
        await loadWallet();
        activeTab = 'payments';
        render();
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Submit Payment Confirmation';
      }
    });

    container.querySelector('#paystack-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = container.querySelector('#ps-err');
      errBox.innerHTML = '';
      const btn = container.querySelector('#ps-submit');
      btn.disabled = true;
      btn.textContent = 'Initializing Paystack...';
      try {
        const res = await api.post('/wallet/paystack/initialize', {
          amount: Number(container.querySelector('#ps-amount').value)
        });
        window.location.href = res.authorization_url;
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-danger mb-2">${escapeHtml(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = 'Continue to Paystack Checkout';
      }
    });
  }

  try {
    await loadWallet();
  } catch (err) {
    toast(err.message, 'error');
  }
  render();
}
