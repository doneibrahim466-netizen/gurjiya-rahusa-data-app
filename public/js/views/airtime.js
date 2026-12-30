import { api } from '../api.js';
import { state } from '../state.js';
import { icons, networkBadge } from '../icons.js';
import { escapeHtml, formatNaira, detectNigerianNetwork, openModal, closeModal, showReceiptModal, toast } from '../utils.js';

const QUICK_AMOUNTS = [100, 200, 500, 1000, 2000, 5000];

export function renderBuyAirtime(container, { onBalanceChange }) {
  let selectedNetwork = 'MTN';
  let phoneValue = state.user?.phone || '';
  let amountValue = 500;

  function getRate() {
    return state.airtimeRates.find((r) => r.network === selectedNetwork) || { discount_percent: 2, min_amount: 50, max_amount: 50000 };
  }

  function render() {
    const rate = getRate();
    const numAmt = Number(amountValue || 0);
    const payable = Math.round(numAmt * (1 - rate.discount_percent / 100) * 100) / 100;
    const saved = Math.max(0, numAmt - payable);

    container.innerHTML = `
      ${!state.integrations.vtu_configured ? `
        <div class="alert alert-warn mb-3">
          ${icons.alert}
          <div>
            <strong>VTU Provider Not Configured:</strong> Live airtime top-up requires VTpass, Clubkonnect or VTUAgent API keys on the server. No funds will be deducted until configured.
          </div>
        </div>
      ` : ''}

      <div class="purchase-layout">
        <div class="card card-lg">
          <h2 class="card-title">Buy Airtime</h2>
          <p class="card-sub mb-3">Instant VTU airtime recharge with automatic discount across Nigeria.</p>

          <div class="field">
            <label>1. Select Network</label>
            <div class="network-grid">
              ${['MTN', 'AIRTEL', 'GLO', '9MOBILE'].map((net) => {
                const nr = state.airtimeRates.find((r) => r.network === net);
                return `
                  <button type="button" class="network-btn ${selectedNetwork === net ? 'selected' : ''}" data-network="${net}">
                    ${networkBadge(net)}
                    <span>${net}</span>
                    <small style="font-size:0.7rem;color:var(--green-700);font-weight:700">${nr ? nr.discount_percent : 0}% off</small>
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div class="field">
            <label for="air-phone">2. Phone Number</label>
            <input id="air-phone" class="input mono" type="tel" maxlength="14" value="${escapeHtml(phoneValue)}" placeholder="08031234567" />
            <div class="field-hint" id="air-phone-hint">Enter any 11-digit Nigerian mobile number.</div>
          </div>

          <div class="field">
            <label for="air-amount">3. Airtime Amount (₦)</label>
            <input id="air-amount" class="input mono" type="number" min="${rate.min_amount}" max="${rate.max_amount}" step="50" value="${escapeHtml(amountValue)}" placeholder="500" />
            <div class="chip-grid">
              ${QUICK_AMOUNTS.map((a) => `
                <button type="button" class="amount-chip ${Number(amountValue) === a ? 'active' : ''}" data-chip="${a}">${formatNaira(a)}</button>
              `).join('')}
            </div>
          </div>
        </div>

        <aside class="card card-lg" style="position:sticky;top:90px">
          <h3 class="card-title mb-2">Recharge Summary</h3>
          <div class="summary-line"><span class="text-muted">Wallet Balance</span><span class="fw-700 mono text-green">${formatNaira(state.user?.wallet_balance || 0)}</span></div>
          <div class="summary-line"><span class="text-muted">Network</span><span class="fw-700">${selectedNetwork}</span></div>
          <div class="summary-line"><span class="text-muted">Recipient</span><span class="fw-700 mono" id="air-sum-phone">${escapeHtml(phoneValue || '—')}</span></div>
          <div class="summary-line"><span class="text-muted">Airtime Value</span><span class="fw-700 mono" id="air-sum-val">${formatNaira(numAmt)}</span></div>
          <div class="summary-line"><span class="text-muted">Discount (${rate.discount_percent}%)</span><span class="fw-700 mono text-green" id="air-sum-disc">-${formatNaira(saved)}</span></div>
          <div class="summary-line" style="padding-top:14px">
            <span class="fw-700">You Pay</span>
            <span class="summary-total mono" id="air-sum-pay">${formatNaira(payable)}</span>
          </div>
          <button type="button" class="btn btn-primary btn-block btn-lg mt-3" id="air-proceed-btn">
            Proceed to Confirm
          </button>
        </aside>
      </div>
    `;

    container.querySelectorAll('[data-network]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedNetwork = btn.dataset.network;
        render();
      });
    });

    container.querySelectorAll('[data-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        amountValue = Number(btn.dataset.chip);
        render();
      });
    });

    const phoneInput = container.querySelector('#air-phone');
    const hint = container.querySelector('#air-phone-hint');
    phoneInput.addEventListener('input', () => {
      phoneValue = phoneInput.value.trim();
      container.querySelector('#air-sum-phone').textContent = phoneValue || '—';
      const detected = detectNigerianNetwork(phoneValue);
      if (detected && detected !== selectedNetwork) {
        hint.innerHTML = `Detected <strong>${detected}</strong>. <button type="button" id="air-sw" style="color:var(--green-700);font-weight:800;text-decoration:underline">Switch</button>`;
        hint.querySelector('#air-sw')?.addEventListener('click', () => {
          selectedNetwork = detected;
          render();
        });
      } else if (detected) {
        hint.innerHTML = `<span style="color:var(--success-fg);font-weight:700">✓ ${detected} number</span>`;
      } else {
        hint.textContent = 'Enter any 11-digit Nigerian mobile number.';
      }
    });

    const amtInput = container.querySelector('#air-amount');
    amtInput.addEventListener('input', () => {
      amountValue = Number(amtInput.value || 0);
      const r = getRate();
      const pay = Math.round(amountValue * (1 - r.discount_percent / 100) * 100) / 100;
      const sav = Math.max(0, amountValue - pay);
      container.querySelector('#air-sum-val').textContent = formatNaira(amountValue);
      container.querySelector('#air-sum-disc').textContent = `-${formatNaira(sav)}`;
      container.querySelector('#air-sum-pay').textContent = formatNaira(pay);
    });

    container.querySelector('#air-proceed-btn').addEventListener('click', () => {
      const r = getRate();
      if (!phoneValue || phoneValue.replace(/\D/g, '').length < 10) {
        toast('Please enter a valid Nigerian phone number.', 'error');
        return;
      }
      if (!amountValue || amountValue < r.min_amount || amountValue > r.max_amount) {
        toast(`Amount must be between ${formatNaira(r.min_amount)} and ${formatNaira(r.max_amount)}.`, 'error');
        return;
      }
      const pay = Math.round(amountValue * (1 - r.discount_percent / 100) * 100) / 100;

      openModal({
        title: 'Confirm Airtime Purchase',
        bodyHtml: `
          <div class="summary-line"><span class="text-muted">Network</span><span class="fw-700">${selectedNetwork}</span></div>
          <div class="summary-line"><span class="text-muted">Phone Number</span><span class="fw-700 mono">${escapeHtml(phoneValue)}</span></div>
          <div class="summary-line"><span class="text-muted">Airtime Value</span><span class="fw-700 mono">${formatNaira(amountValue)}</span></div>
          <div class="summary-line"><span class="text-muted">Discount</span><span class="fw-700 text-green">${r.discount_percent}%</span></div>
          <div class="summary-line"><span class="text-muted">Amount Debited</span><span class="summary-total mono">${formatNaira(pay)}</span></div>
          <div id="confirm-air-err" class="mt-2"></div>
          <div class="flex gap-2 mt-4">
            <button type="button" class="btn btn-outline w-full" id="air-cancel">Cancel</button>
            <button type="button" class="btn btn-primary w-full" id="air-confirm">Confirm Purchase</button>
          </div>
        `,
        onMount(dialog) {
          dialog.querySelector('#air-cancel').addEventListener('click', closeModal);
          dialog.querySelector('#air-confirm').addEventListener('click', async () => {
            const btn = dialog.querySelector('#air-confirm');
            btn.disabled = true;
            btn.textContent = 'Processing...';
            try {
              const res = await api.post('/vtu/airtime', {
                network: selectedNetwork,
                phone: phoneValue,
                amount: amountValue
              });
              state.user.wallet_balance = res.wallet_balance;
              if (onBalanceChange) onBalanceChange(res.wallet_balance);
              toast(res.message, res.transaction.status === 'success' ? 'success' : 'info');
              showReceiptModal(res.transaction);
              render();
            } catch (err) {
              dialog.querySelector('#confirm-air-err').innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
              btn.disabled = false;
              btn.textContent = 'Confirm Purchase';
            }
          });
        }
      });
    });
  }

  render();
}
