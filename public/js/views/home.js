import { api } from '../api.js';
import { state } from '../state.js';
import { icons } from '../icons.js';
import { escapeHtml, formatNaira, whatsappUrl, renderTxRow, showReceiptModal } from '../utils.js';

export async function renderHome(container, { onInstallClick }) {
  const firstName = (state.user?.full_name || 'Customer').split(' ')[0];
  const balanceText = state.balanceHidden ? '₦ ••••••' : formatNaira(state.user?.wallet_balance || 0);

  container.innerHTML = `
    ${state.deferredInstallPrompt && !state.pwaBannerDismissed ? `
      <div class="pwa-banner" id="home-pwa-banner">
        <div class="pwa-banner-info">
          <img src="/icons/gra-mark.svg" alt="GRA" />
          <div>
            <strong>Install Gurjiya Rahusa App</strong>
            <span>Add to your Android home screen for instant one-tap access.</span>
          </div>
        </div>
        <div class="flex gap-2">
          <button class="btn btn-gold btn-sm" id="pwa-install-now">Install</button>
          <button class="btn btn-ghost btn-sm" id="pwa-dismiss" style="color:rgba(255,255,255,0.75)">${icons.x}</button>
        </div>
      </div>
    ` : ''}

    ${!state.integrations.vtu_configured ? `
      <div class="alert alert-warn mb-3">
        ${icons.alert}
        <div>
          <strong>Live VTU Provider Notice:</strong> Data and airtime fulfillment requires an admin to configure VTpass, Clubkonnect or VTUAgent API keys on the server. Wallet funding via Bank Transfer is ready.
        </div>
      </div>
    ` : ''}

    <section class="hero-wallet">
      <div class="hero-wallet-top">
        <div>
          <div class="welcome-text">Welcome to Gurjiya Rahusa Data App</div>
          <div class="welcome-name">Hello, ${escapeHtml(firstName)}</div>
        </div>
        <span class="badge badge-gold">NGN (₦)</span>
      </div>
      <div class="balance-block">
        <div>
          <div class="balance-label">
            Wallet Balance
            <button type="button" id="toggle-balance-btn" aria-label="Toggle balance visibility" style="color:rgba(255,255,255,0.8);display:inline-flex">
              ${state.balanceHidden ? icons.eye : icons.eyeOff}
            </button>
          </div>
          <div class="balance-amount" id="home-balance-val">${balanceText}</div>
        </div>
        <div class="hero-wallet-actions">
          <a href="#/wallet" class="btn btn-gold">${icons.plus} Fund Wallet</a>
          <a href="#/data" class="btn btn-outline" style="background:rgba(255,255,255,0.1);color:#fff;border-color:rgba(255,255,255,0.3)">${icons.wifi} Buy Data</a>
        </div>
      </div>
    </section>

    <section class="quick-grid">
      <a href="#/data" class="quick-tile">
        <div class="quick-icon green">${icons.wifi}</div>
        <strong>Buy Data</strong>
        <span>MTN, Airtel, Glo &amp; 9mobile</span>
      </a>
      <a href="#/airtime" class="quick-tile">
        <div class="quick-icon gold">${icons.phone}</div>
        <strong>Buy Airtime</strong>
        <span>Up to 3% instant discount</span>
      </a>
      <a href="#/transactions" class="quick-tile">
        <div class="quick-icon green">${icons.history}</div>
        <strong>Transactions</strong>
        <span>History &amp; receipts</span>
      </a>
      <a href="${whatsappUrl()}" target="_blank" rel="noopener" class="quick-tile">
        <div class="quick-icon wa">${icons.whatsapp}</div>
        <strong>Support</strong>
        <span>Chat on WhatsApp</span>
      </a>
    </section>

    <div class="home-columns">
      <section class="card">
        <div class="flex justify-between items-center mb-3">
          <div>
            <h2 class="card-title">Recent Transactions</h2>
            <p class="card-sub">Tap any transaction to view or print its receipt</p>
          </div>
          <a href="#/transactions" class="btn btn-ghost btn-sm text-green">View All</a>
        </div>
        <div id="home-tx-list">
          <div class="text-muted" style="padding:20px 0;font-size:0.9rem">Loading your transaction history...</div>
        </div>
      </section>

      <section class="card">
        <div class="mb-3">
          <h2 class="card-title">Special Offers</h2>
          <p class="card-sub">Latest deals on Gurjiya Rahusa</p>
        </div>
        <div>
          ${state.offers.length ? state.offers.map((o) => `
            <div class="offer-card">
              <span class="badge badge-gold">${escapeHtml(o.badge)}</span>
              <h4>${escapeHtml(o.title)}</h4>
              <p>${escapeHtml(o.description)}</p>
              <a href="#${escapeHtml(o.cta_route.startsWith('/') ? o.cta_route : '/' + o.cta_route)}" class="btn btn-primary btn-sm">${escapeHtml(o.cta_label)}</a>
            </div>
          `).join('') : '<p class="text-muted">No special offers right now.</p>'}
        </div>
      </section>
    </div>
  `;

  container.querySelector('#toggle-balance-btn')?.addEventListener('click', () => {
    state.balanceHidden = !state.balanceHidden;
    container.querySelector('#home-balance-val').textContent = state.balanceHidden
      ? '₦ ••••••'
      : formatNaira(state.user?.wallet_balance || 0);
    container.querySelector('#toggle-balance-btn').innerHTML = state.balanceHidden ? icons.eye : icons.eyeOff;
  });

  container.querySelector('#pwa-install-now')?.addEventListener('click', onInstallClick);
  container.querySelector('#pwa-dismiss')?.addEventListener('click', () => {
    state.pwaBannerDismissed = true;
    container.querySelector('#home-pwa-banner')?.remove();
  });

  try {
    const res = await api.get('/vtu/transactions?limit=6');
    const listEl = container.querySelector('#home-tx-list');
    if (!listEl) return;
    if (!res.transactions.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          ${icons.history}
          <h4>No transactions yet</h4>
          <p>Fund your wallet and purchase your first data bundle or airtime recharge.</p>
          <a href="#/wallet" class="btn btn-primary btn-sm mt-2">Fund Wallet</a>
        </div>
      `;
    } else {
      listEl.innerHTML = `<div class="tx-list">${res.transactions.map(renderTxRow).join('')}</div>`;
      listEl.querySelectorAll('.tx-row').forEach((row) => {
        row.addEventListener('click', () => {
          const tx = res.transactions.find((t) => t.reference === row.dataset.txRef);
          if (tx) showReceiptModal(tx);
        });
      });
    }
  } catch (err) {
    const listEl = container.querySelector('#home-tx-list');
    if (listEl) listEl.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
  }
}
