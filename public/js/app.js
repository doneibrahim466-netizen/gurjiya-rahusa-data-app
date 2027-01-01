import { api } from './api.js';
import { state } from './state.js';
import { icons } from './icons.js';
import { escapeHtml, formatNaira, toast, whatsappUrl } from './utils.js';

import { renderLanding } from './views/landing.js';
import { renderLogin, renderRegister, renderForgotPassword, renderResetPassword } from './views/auth.js';
import { renderHome } from './views/home.js';
import { renderBuyData } from './views/data.js';
import { renderBuyAirtime } from './views/airtime.js';
import { renderWallet } from './views/wallet.js';
import { renderTransactions } from './views/transactions.js';
import { renderAccount } from './views/account.js';
import { renderAdmin } from './views/admin.js';

const appRoot = document.getElementById('app');

// PWA Service Worker + Android Chrome Install Prompt
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  renderRoute();
});

async function triggerInstall() {
  if (!state.deferredInstallPrompt) {
    toast('On Android Chrome, open the ⋮ menu and tap "Install app".', 'info');
    return;
  }
  state.deferredInstallPrompt.prompt();
  const choice = await state.deferredInstallPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    toast('GRA Data App installed!', 'success');
  }
  state.deferredInstallPrompt = null;
  renderRoute();
}

async function refreshCatalog() {
  const data = await api.get('/catalog/bootstrap');
  state.plans = data.plans;
  state.airtimeRates = data.airtime_rates;
  state.offers = data.offers;
  state.settings = data.settings;
  state.integrations = data.integrations;
}

async function refreshSession() {
  try {
    const res = await api.get('/auth/session');
    state.user = res.user;
    if (state.user) {
      const notifRes = await api.get('/notifications').catch(() => ({ unread_count: 0 }));
      state.unreadCount = notifRes.unread_count || 0;
    } else {
      state.unreadCount = 0;
    }
  } catch {
    state.user = null;
  }
}

function parseHash() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : '/' + pathPart;
  return { path, query: new URLSearchParams(queryPart || '') };
}

function navigate(hashPath) {
  window.location.hash = hashPath;
}

async function handleLogout() {
  try { await api.post('/auth/logout'); } catch {}
  state.user = null;
  state.unreadCount = 0;
  toast('You have been logged out.', 'info');
  navigate('/');
}

const ROUTE_TITLES = {
  '/': 'Dashboard',
  '/home': 'Dashboard',
  '/data': 'Buy Data',
  '/airtime': 'Buy Airtime',
  '/wallet': 'Wallet & Payments',
  '/transactions': 'Transactions',
  '/account': 'Account',
  '/admin': 'Admin Dashboard'
};

function renderShell(activePath, contentRenderer) {
  const isAdmin = state.user?.role === 'admin';
  const navItems = [
    { path: '/home', label: 'Home', icon: icons.home },
    { path: '/data', label: 'Buy Data', icon: icons.wifi },
    { path: '/airtime', label: 'Buy Airtime', icon: icons.phone },
    { path: '/wallet', label: 'Wallet', icon: icons.wallet },
    { path: '/transactions', label: 'History', icon: icons.history },
    { path: '/account', label: 'Account', icon: icons.user }
  ];
  const current = activePath === '/' ? '/home' : activePath;

  appRoot.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <a href="#/home" class="sidebar-brand">
          <img src="/icons/gra-logo.png" alt="GRA Logo" />
          <div>
            <div class="brand-name">GURJIYA RAHUSA</div>
            <div class="brand-sub">Data App · NG</div>
          </div>
        </a>

        <nav class="nav-list" aria-label="Main navigation">
          ${navItems.map((item) => `
            <a href="#${item.path}" class="nav-item ${current === item.path ? 'active' : ''}">
              ${item.icon}<span>${item.label}</span>
            </a>
          `).join('')}
          ${isAdmin ? `
            <a href="#/admin" class="nav-item nav-admin ${current === '/admin' ? 'active' : ''}">
              ${icons.shield}<span>Admin Panel</span>
            </a>
          ` : ''}
        </nav>

        <div class="sidebar-footer">
          <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06)">
            <div style="font-size:0.72rem;color:rgba(255,255,255,0.68);text-transform:uppercase;letter-spacing:0.06em">Wallet Balance</div>
            <div id="sidebar-balance" class="mono fw-800" style="color:var(--gold-400);font-size:1.1rem">${formatNaira(state.user?.wallet_balance || 0)}</div>
          </div>
          <button class="nav-item" id="sidebar-logout" style="color:#fca5a5">${icons.logout}<span>Log Out</span></button>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <img src="/icons/gra-logo.png" alt="GRA" class="topbar-mobile-logo" />
            <h1 class="topbar-title">${escapeHtml(ROUTE_TITLES[activePath] || 'GRA Data')}</h1>
          </div>
          <div class="topbar-right">
            <a href="#/wallet" class="badge badge-gold mono" id="topbar-balance" style="padding:7px 12px;font-size:0.8rem">${formatNaira(state.user?.wallet_balance || 0)}</a>
            <a href="#/account?tab=notifications" class="icon-btn" aria-label="Notifications">
              ${icons.bell}
              ${state.unreadCount > 0 ? `<span class="notif-dot" id="topbar-notif-dot">${state.unreadCount}</span>` : ''}
            </a>
          </div>
        </header>

        <main class="content" id="view-root"></main>
      </div>

      <nav class="bottom-nav" aria-label="Mobile navigation">
        ${[
          { path: '/home', label: 'Home', icon: icons.home },
          { path: '/data', label: 'Data', icon: icons.wifi },
          { path: '/airtime', label: 'Airtime', icon: icons.phone },
          { path: '/wallet', label: 'Wallet', icon: icons.wallet },
          { path: isAdmin ? '/admin' : '/account', label: isAdmin ? 'Admin' : 'Account', icon: isAdmin ? icons.shield : icons.user }
        ].map((item) => `
          <a href="#${item.path}" class="bottom-nav-item ${current === item.path ? 'active' : ''}">
            ${item.icon}<span>${item.label}</span>
          </a>
        `).join('')}
      </nav>

      <a href="${whatsappUrl()}" target="_blank" rel="noopener" class="wa-fab" aria-label="WhatsApp customer support">
        ${icons.whatsapp}<span>Support</span>
      </a>
    </div>
  `;

  appRoot.querySelector('#sidebar-logout')?.addEventListener('click', handleLogout);

  const viewRoot = appRoot.querySelector('#view-root');
  const onBalanceChange = (newBal) => {
    const sb = document.querySelector('#sidebar-balance');
    const tb = document.querySelector('#topbar-balance');
    if (sb) sb.textContent = formatNaira(newBal);
    if (tb) tb.textContent = formatNaira(newBal);
  };
  const onNotifChange = (count) => {
    const dot = document.querySelector('#topbar-notif-dot');
    if (count > 0 && dot) dot.textContent = String(count);
    else if (dot) dot.remove();
  };

  contentRenderer(viewRoot, { onBalanceChange, onNotifChange });
}

function renderRoute() {
  const { path, query } = parseHash();

  // Public routes
  if (path === '/login') {
    if (state.user) return navigate('/home');
    return renderLogin(appRoot, { onAuthSuccess: async () => { await refreshSession(); navigate('/home'); } });
  }
  if (path === '/register') {
    if (state.user) return navigate('/home');
    return renderRegister(appRoot, { query, onAuthSuccess: async () => { await refreshSession(); navigate('/home'); } });
  }
  if (path === '/forgot-password') return renderForgotPassword(appRoot);
  if (path === '/reset-password') return renderResetPassword(appRoot, { query });

  if (path === '/' && !state.user) {
    return renderLanding(appRoot, { onInstallClick: triggerInstall });
  }

  // Protected routes
  if (!state.user) {
    return navigate('/login');
  }

  if (path === '/data') {
    return renderShell(path, (root, ctx) => renderBuyData(root, { query, ...ctx }));
  }
  if (path === '/airtime') {
    return renderShell(path, (root, ctx) => renderBuyAirtime(root, ctx));
  }
  if (path === '/wallet') {
    return renderShell(path, (root, ctx) => renderWallet(root, { query, ...ctx }));
  }
  if (path === '/transactions') {
    return renderShell(path, (root) => renderTransactions(root));
  }
  if (path === '/account') {
    return renderShell(path, (root, ctx) => renderAccount(root, { query, onLogout: handleLogout, onInstallClick: triggerInstall, ...ctx }));
  }
  if (path === '/admin') {
    return renderShell(path, (root) => renderAdmin(root, { onCatalogRefresh: refreshCatalog }));
  }
  return renderShell('/home', (root) => renderHome(root, { onInstallClick: triggerInstall }));
}

window.addEventListener('hashchange', renderRoute);

async function boot() {
  try {
    await Promise.all([refreshCatalog(), refreshSession()]);
  } catch (err) {
    console.error('Boot error:', err);
  }
  renderRoute();
}

boot();
