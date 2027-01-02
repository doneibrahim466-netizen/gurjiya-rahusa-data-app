import { api } from '../api.js';
import { state } from '../state.js';
import { icons, networkBadge } from '../icons.js';
import { escapeHtml, formatNaira, detectNigerianNetwork, openModal, closeModal, showReceiptModal, toast } from '../utils.js';

export function renderBuyData(container, { query, onBalanceChange }) {
  let selectedNetwork = (query?.get('network') || 'MTN').toUpperCase();
  if (!['MTN', 'AIRTEL', 'GLO', '9MOBILE'].includes(selectedNetwork)) selectedNetwork = 'MTN';
  let selectedType = 'ALL';
  let selectedPlanId = null;
  let phoneValue = state.user?.phone || '';

  const networks = ['MTN', 'AIRTEL', 'GLO', '9MOBILE'];

  function sizeMB(p) {
    const m = String(p.size_label || '').match(/([\d.]+)\s*(GB|MB)/i);
    if (!m) return 0;
    return parseFloat(m[1]) * (m[2].toUpperCase() === 'GB' ? 1024 : 1);
  }
  function validityDays(p) {
    const m = String(p.validity || '').match(/(\d+)\s*day/i);
    return m ? parseInt(m[1], 10) : 0;
  }
  // Hide bad-value plans: another plan on same network gives same/more data,
  // same/longer validity, for same/less money. Keeps list customer-friendly.
  function cleanPlans(plans) {
    // 1) Hide bad-value plans: another plan gives same/more data, same/longer
    //    validity, for same/less money.
    let kept = plans.filter((p) => !plans.some((q) => q !== p &&
      sizeMB(q) >= sizeMB(p) && validityDays(q) >= validityDays(p) &&
      q.selling_price <= p.selling_price &&
      (sizeMB(q) > sizeMB(p) || validityDays(q) > validityDays(p) || q.selling_price < p.selling_price)
    ));
    // 2) Remove exact duplicates (same size, validity and price).
    const seen = new Set();
    kept = kept.filter((p) => {
      const key = `${sizeMB(p)}|${validityDays(p)}|${p.selling_price}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    // 3) For each size keep only the cheapest plan, plus the cheapest
    //    30-day plan when it is a different one. Simple list for customers.
    const bySize = new Map();
    for (const p of kept) {
      const s = sizeMB(p);
      if (!bySize.has(s)) bySize.set(s, []);
      bySize.get(s).push(p);
    }
    const out = [];
    for (const group of bySize.values()) {
      const cheapest = [...group].sort((a, b) => a.selling_price - b.selling_price)[0];
      out.push(cheapest);
      const monthly = group.filter((p) => validityDays(p) >= 28)
        .sort((a, b) => a.selling_price - b.selling_price)[0];
      if (monthly && monthly !== cheapest) out.push(monthly);
    }
    return out.sort((a, b) => sizeMB(a) - sizeMB(b) || a.selling_price - b.selling_price);
  }

  function getFilteredPlans() {
    const net = state.plans.filter((p) => p.network === selectedNetwork);
    const cleaned = cleanPlans(net);
    return selectedType === 'ALL' ? cleaned : cleaned.filter((p) => p.plan_type === selectedType);
  }

  function render() {
    const netPlans = state.plans.filter((p) => p.network === selectedNetwork);
    const planTypes = ['ALL', ...new Set(netPlans.map((p) => p.plan_type))];
    const filtered = getFilteredPlans();
    const chosen = filtered.find((p) => p.id === selectedPlanId) || state.plans.find((p) => p.id === selectedPlanId && p.network === selectedNetwork) || null;
    if (chosen) selectedPlanId = chosen.id;

    container.innerHTML = `
      ${!state.integrations.vtu_configured ? `
        <div class="alert alert-warn mb-3">
          ${icons.alert}
          <div>
            <strong>VTU Provider Not Configured:</strong> Live data delivery requires VTpass, Clubkonnect or VTUAgent credentials in the server environment. You can browse bundles now, and no wallet funds will be charged until live fulfillment is enabled.
          </div>
        </div>
      ` : ''}

      <div class="purchase-layout">
        <div class="card card-lg">
          <h2 class="card-title">Buy Mobile Data</h2>
          <p class="card-sub mb-3">Choose a Nigerian network, enter recipient number, and pick your bundle.</p>

          <div class="field">
            <label>1. Select Network</label>
            <div class="network-grid">
              ${networks.map((net) => `
                <button type="button" class="network-btn ${selectedNetwork === net ? 'selected' : ''}" data-network="${net}">
                  ${networkBadge(net)}
                  <span>${net}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="field">
            <label for="data-phone">2. Recipient Phone Number</label>
            <input id="data-phone" class="input mono" type="tel" maxlength="14" value="${escapeHtml(phoneValue)}" placeholder="e.g., 08031234567" />
            <div class="field-hint" id="data-phone-hint">Enter any 11-digit Nigerian number. Network auto-detection is active.</div>
          </div>

          <div class="field">
            <label>3. Select Data Bundle (${selectedNetwork})</label>
            <div class="filter-pills">
              ${planTypes.map((t) => `
                <button type="button" class="pill ${selectedType === t ? 'active' : ''}" data-plan-type="${escapeHtml(t)}">${t === 'ALL' ? 'All Plans' : escapeHtml(t)}</button>
              `).join('')}
            </div>
            <div class="bundle-grid">
              ${filtered.length ? filtered.map((p) => `
                <button type="button" class="bundle-card ${chosen?.id === p.id ? 'selected' : ''}" data-plan-id="${escapeHtml(p.id)}">
                  ${p.is_popular ? '<span class="bundle-tag">Popular</span>' : ''}
                  <div class="bundle-size">${escapeHtml(p.size_label)}</div>
                  <div class="bundle-meta">${escapeHtml(p.plan_type)} · ${escapeHtml(p.validity)}</div>
                  <div class="bundle-price">${formatNaira(p.selling_price)}</div>
                </button>
              `).join('') : '<p class="text-muted">No bundles available in this category.</p>'}
            </div>
          </div>
        </div>

        <aside class="card card-lg" style="position:sticky;top:90px">
          <h3 class="card-title mb-2">Order Summary</h3>
          <div class="summary-line"><span class="text-muted">Wallet Balance</span><span class="fw-700 mono text-green">${formatNaira(state.user?.wallet_balance || 0)}</span></div>
          <div class="summary-line"><span class="text-muted">Network</span><span class="fw-700">${selectedNetwork}</span></div>
          <div class="summary-line"><span class="text-muted">Phone Number</span><span class="fw-700 mono" id="sum-phone">${escapeHtml(phoneValue || '—')}</span></div>
          <div class="summary-line"><span class="text-muted">Bundle</span><span class="fw-700">${chosen ? escapeHtml(chosen.name) : 'None selected'}</span></div>
          <div class="summary-line"><span class="text-muted">Validity</span><span class="fw-600">${chosen ? escapeHtml(chosen.validity) : '—'}</span></div>
          <div class="summary-line" style="padding-top:14px">
            <span class="fw-700">Amount to Pay</span>
            <span class="summary-total mono">${chosen ? formatNaira(chosen.selling_price) : '₦0'}</span>
          </div>

          ${chosen && (state.user?.wallet_balance || 0) < chosen.selling_price ? `
            <div class="alert alert-info mt-3">
              ${icons.wallet}
              <div>Balance is low for this plan. <a href="#/wallet" class="fw-800 text-green" style="text-decoration:underline">Fund wallet</a> first.</div>
            </div>
          ` : ''}

          <button type="button" class="btn btn-primary btn-block btn-lg mt-3" id="data-proceed-btn" ${!chosen ? 'disabled' : ''}>
            Proceed to Confirm
          </button>
        </aside>
      </div>
    `;

    container.querySelectorAll('[data-network]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedNetwork = btn.dataset.network;
        selectedType = 'ALL';
        selectedPlanId = null;
        render();
      });
    });

    container.querySelectorAll('[data-plan-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedType = btn.dataset.planType;
        render();
      });
    });

    container.querySelectorAll('[data-plan-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedPlanId = btn.dataset.planId;
        render();
      });
    });

    const phoneInput = container.querySelector('#data-phone');
    const phoneHint = container.querySelector('#data-phone-hint');
    const sumPhone = container.querySelector('#sum-phone');
    phoneInput.addEventListener('input', () => {
      phoneValue = phoneInput.value.trim();
      sumPhone.textContent = phoneValue || '—';
      const detected = detectNigerianNetwork(phoneValue);
      if (detected && detected !== selectedNetwork) {
        phoneHint.innerHTML = `Looks like an <strong>${detected}</strong> number. <button type="button" id="switch-net-btn" style="color:var(--green-700);font-weight:800;text-decoration:underline">Switch to ${detected}</button>`;
        phoneHint.querySelector('#switch-net-btn')?.addEventListener('click', () => {
          selectedNetwork = detected;
          selectedType = 'ALL';
          selectedPlanId = null;
          render();
        });
      } else if (detected) {
        phoneHint.innerHTML = `<span style="color:var(--success-fg);font-weight:700">✓ Detected ${detected} number</span>`;
      } else {
        phoneHint.textContent = 'Enter any 11-digit Nigerian number (e.g., 08031234567).';
      }
    });

    container.querySelector('#data-proceed-btn')?.addEventListener('click', () => {
      if (!chosen) return;
      if (!phoneValue || phoneValue.replace(/\D/g, '').length < 10) {
        toast('Please enter a valid Nigerian phone number.', 'error');
        phoneInput.focus();
        return;
      }

      openModal({
        title: 'Confirm Data Purchase',
        bodyHtml: `
          <div class="mb-3 text-muted" style="font-size:0.9rem">Please double-check your purchase details before confirming.</div>
          <div class="summary-line"><span class="text-muted">Network</span><span class="fw-700">${escapeHtml(chosen.network)}</span></div>
          <div class="summary-line"><span class="text-muted">Phone Number</span><span class="fw-700 mono">${escapeHtml(phoneValue)}</span></div>
          <div class="summary-line"><span class="text-muted">Data Plan</span><span class="fw-700">${escapeHtml(chosen.name)} (${escapeHtml(chosen.validity)})</span></div>
          <div class="summary-line"><span class="text-muted">Amount</span><span class="summary-total mono">${formatNaira(chosen.selling_price)}</span></div>
          <div id="confirm-data-err" class="mt-2"></div>
          <div class="flex gap-2 mt-4">
            <button type="button" class="btn btn-outline w-full" id="cancel-buy">Cancel</button>
            <button type="button" class="btn btn-primary w-full" id="confirm-buy">Confirm Purchase</button>
          </div>
        `,
        onMount(dialog) {
          dialog.querySelector('#cancel-buy').addEventListener('click', closeModal);
          dialog.querySelector('#confirm-buy').addEventListener('click', async () => {
            const btn = dialog.querySelector('#confirm-buy');
            btn.disabled = true;
            btn.textContent = 'Processing...';
            try {
              const res = await api.post('/vtu/data', {
                network: chosen.network,
                phone: phoneValue,
                plan_id: chosen.id
              });
              state.user.wallet_balance = res.wallet_balance;
              if (onBalanceChange) onBalanceChange(res.wallet_balance);
              toast(res.message, res.transaction.status === 'success' ? 'success' : 'info');
              showReceiptModal(res.transaction);
              render();
            } catch (err) {
              dialog.querySelector('#confirm-data-err').innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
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
