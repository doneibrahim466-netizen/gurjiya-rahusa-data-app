import { api } from '../api.js';
import { state } from '../state.js';
import { icons } from '../icons.js';
import { escapeHtml, formatNaira, formatDate, copyText, toast, whatsappUrl } from '../utils.js';
import { isPasskeySupported, registerPasskey } from '../passkey.js';

export async function renderAccount(container, { query, onLogout, onInstallClick, onNotifChange }) {
  let tab = query?.get('tab') || 'profile';
  let refData = null;
  let notifs = [];

  async function loadTabData() {
    if (tab === 'referrals') {
      refData = await api.get('/referrals');
    } else if (tab === 'notifications') {
      const res = await api.get('/notifications');
      notifs = res.notifications;
      state.unreadCount = res.unread_count;
      if (onNotifChange) onNotifChange(res.unread_count);
    }
  }

  function render() {
    const u = state.user || {};
    const shareLink = `${window.location.origin}/#/register?ref=${encodeURIComponent(u.referral_code || '')}`;

    container.innerHTML = `
      <div class="card card-lg mb-3" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px">
        <div class="flex items-center gap-3">
          <div style="width:56px;height:56px;border-radius:16px;background:var(--green-800);color:var(--gold-400);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.3rem">
            ${escapeHtml((u.full_name || 'G').slice(0, 2).toUpperCase())}
          </div>
          <div>
            <div class="fw-800" style="font-size:1.15rem;color:var(--green-900)">${escapeHtml(u.full_name)}</div>
            <div class="text-muted" style="font-size:0.86rem">${escapeHtml(u.email)} · ${escapeHtml(u.phone)}</div>
            <div class="mt-1"><span class="badge badge-${u.role === 'admin' ? 'gold' : 'green'}">${u.role === 'admin' ? 'Administrator' : 'Verified Member'}</span></div>
          </div>
        </div>
        <button class="btn btn-danger btn-sm" id="acc-logout-btn">${icons.logout} Log Out</button>
      </div>

      <div class="tabs">
        <button class="tab-btn ${tab === 'profile' ? 'active' : ''}" data-atab="profile">${icons.user} Profile &amp; Security</button>
        <button class="tab-btn ${tab === 'referrals' ? 'active' : ''}" data-atab="referrals">${icons.gift} Referrals</button>
        <button class="tab-btn ${tab === 'notifications' ? 'active' : ''}" data-atab="notifications">${icons.bell} Notifications ${state.unreadCount ? `(${state.unreadCount})` : ''}</button>
        <button class="tab-btn ${tab === 'support' ? 'active' : ''}" data-atab="support">${icons.whatsapp} Support &amp; App</button>
      </div>

      ${tab === 'profile' ? `
        <div class="purchase-layout" style="grid-template-columns:1fr 1fr">
          <section class="card card-lg">
            <h3 class="card-title mb-2">Profile Details</h3>
            <form id="profile-form">
              <div class="field">
                <label for="prof-name">Full Name</label>
                <input id="prof-name" class="input" type="text" value="${escapeHtml(u.full_name)}" required />
              </div>
              <div class="field">
                <label for="prof-phone">Phone Number</label>
                <input id="prof-phone" class="input mono" type="tel" value="${escapeHtml(u.phone)}" required />
              </div>
              <div class="field">
                <label>Email Address</label>
                <input class="input" type="email" value="${escapeHtml(u.email)}" disabled />
              </div>
              <button type="submit" class="btn btn-primary">Save Profile</button>
            </form>
          </section>

          <section class="card card-lg">
            <h3 class="card-title mb-2">Change Password</h3>
            <form id="pw-form">
              <div class="field">
                <label for="pw-cur">Current Password</label>
                <input id="pw-cur" class="input" type="password" required />
              </div>
              <div class="field">
                <label for="pw-new">New Password</label>
                <input id="pw-new" class="input" type="password" minlength="8" placeholder="At least 8 characters" required />
              </div>
              <button type="submit" class="btn btn-outline">Update Password</button>
            </form>
          </section>
        </div>

        <section class="card card-lg mt-3">
          <h3 class="card-title mb-2">Fingerprint Login</h3>
          ${isPasskeySupported() ? `
            <p class="card-sub mb-3">Enable fingerprint on this phone, then next time you can log in with your fingerprint instead of your password.</p>
            <button type="button" class="btn btn-primary" id="enable-fingerprint-btn">👆 Enable Fingerprint Login</button>
          ` : `
            <div class="alert alert-info"><div>Fingerprint login is not supported on this phone or browser. Please keep using your password.</div></div>
          `}
        </section>
      ` : ''}

      ${tab === 'referrals' ? `
        <div class="referral-box">
          <div>
            <div style="font-size:0.78rem;text-transform:uppercase;letter-spacing:0.08em;color:rgba(255,255,255,0.75)">Your Referral Code</div>
            <div class="referral-code mt-1">${escapeHtml(u.referral_code || '')}</div>
            <div style="font-size:0.84rem;color:rgba(255,255,255,0.82);margin-top:4px">
              Earn ${formatNaira(refData?.bonus_per_referral || state.settings.referral_bonus_ngn)} when a referred friend completes their first purchase.
            </div>
          </div>
          <div class="flex gap-2 wrap">
            <button class="btn btn-gold btn-sm" id="copy-ref-code">${icons.copy} Copy Code</button>
            <button class="btn btn-outline btn-sm" id="copy-ref-link" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.35)">Copy Invite Link</button>
          </div>
        </div>

        <div class="stats-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
          <div class="stat-card"><label>Invited Friends</label><strong>${refData?.total_referred ?? 0}</strong></div>
          <div class="stat-card"><label>Qualified Referrals</label><strong>${refData?.paid_referrals ?? 0}</strong></div>
          <div class="stat-card highlight"><label>Total Earned</label><strong>${formatNaira(refData?.referral_earnings ?? u.referral_earnings ?? 0)}</strong></div>
        </div>

        <div class="card card-lg">
          <h3 class="card-title mb-3">Referred Users</h3>
          ${refData?.referrals?.length ? `
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Name</th><th>Phone</th><th>Joined</th><th>Bonus Status</th></tr></thead>
                <tbody>
                  ${refData.referrals.map((r) => `
                    <tr>
                      <td class="fw-700">${escapeHtml(r.full_name)}</td>
                      <td class="mono">${escapeHtml(r.phone)}</td>
                      <td class="text-muted">${escapeHtml(formatDate(r.created_at))}</td>
                      <td><span class="badge badge-${r.referral_bonus_paid ? 'success' : 'pending'}">${r.referral_bonus_paid ? 'Paid' : 'Pending 1st Order'}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `<div class="empty-state">${icons.gift}<h4>No referrals yet</h4><p>Share your invite link on WhatsApp to start earning bonuses.</p></div>`}
        </div>
      ` : ''}

      ${tab === 'notifications' ? `
        <div class="card card-lg">
          <div class="flex justify-between items-center mb-3">
            <h3 class="card-title">Notifications</h3>
            ${notifs.length ? `<button class="btn btn-outline btn-sm" id="mark-all-read">Mark all read</button>` : ''}
          </div>
          ${notifs.length ? notifs.map((n) => `
            <div class="notif-item ${n.user_id && !n.is_read ? 'unread' : ''}">
              <div class="flex justify-between items-center gap-2">
                <strong style="color:var(--green-900)">${escapeHtml(n.title)}</strong>
                <span class="text-muted" style="font-size:0.75rem">${escapeHtml(formatDate(n.created_at))}</span>
              </div>
              <p class="mt-1" style="font-size:0.88rem;color:var(--text-700)">${escapeHtml(n.message)}</p>
            </div>
          `).join('') : `<div class="empty-state">${icons.bell}<h4>You're all caught up</h4><p>No notifications yet.</p></div>`}
        </div>
      ` : ''}

      ${tab === 'support' ? `
        <div class="purchase-layout" style="grid-template-columns:1fr 1fr">
          <section class="card card-lg">
            <h3 class="card-title mb-2">Customer Support</h3>
            <p class="card-sub mb-3">Need help with a transfer, data plan, or account issue? Reach our Nigerian support team directly.</p>
            <div class="summary-line"><span class="text-muted">WhatsApp</span><span class="fw-700 mono">${escapeHtml(state.settings.support_whatsapp || '—')}</span></div>
            <div class="summary-line"><span class="text-muted">Phone</span><span class="fw-700 mono">${escapeHtml(state.settings.support_phone || '—')}</span></div>
            <div class="summary-line"><span class="text-muted">Email</span><span class="fw-700">${escapeHtml(state.settings.support_email || '—')}</span></div>
            <a href="${whatsappUrl()}" target="_blank" rel="noopener" class="btn btn-primary btn-block mt-3" style="background:#128c7e">${icons.whatsapp} Chat on WhatsApp</a>
          </section>

          <section class="card card-lg">
            <h3 class="card-title mb-2">Install Android App (PWA)</h3>
            <p class="card-sub mb-3">Install GURJIYA RAHUSA DATA APP on your Android phone through Chrome for a fast full-screen app experience.</p>
            ${state.deferredInstallPrompt ? `
              <button class="btn btn-gold btn-block" id="acc-install-btn">${icons.download} Install GRA Data App</button>
            ` : `
              <div class="alert alert-info">
                ${icons.download}
                <div>On Android Chrome, tap the <strong>⋮ menu</strong> in the top-right corner and select <strong>"Add to Home screen"</strong> or <strong>"Install app"</strong>.</div>
              </div>
            `}
          </section>
        </div>
      ` : ''}
    `;

    container.querySelector('#acc-logout-btn')?.addEventListener('click', onLogout);
    container.querySelectorAll('[data-atab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        tab = btn.dataset.atab;
        await loadTabData();
        render();
      });
    });

    container.querySelector('#profile-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api.patch('/auth/profile', {
          full_name: container.querySelector('#prof-name').value.trim(),
          phone: container.querySelector('#prof-phone').value.trim()
        });
        state.user = res.user;
        toast('Profile updated!', 'success');
        render();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    container.querySelector('#pw-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api.post('/auth/change-password', {
          current_password: container.querySelector('#pw-cur').value,
          new_password: container.querySelector('#pw-new').value
        });
        toast(res.message, 'success');
        e.target.reset();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    container.querySelector('#enable-fingerprint-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Touch fingerprint sensor...';
      try {
        const res = await registerPasskey();
        toast(res.message || 'Fingerprint login enabled!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '👆 Enable Fingerprint Login';
      }
    });

    container.querySelector('#copy-ref-code')?.addEventListener('click', () => copyText(u.referral_code, 'Referral code copied!'));
    container.querySelector('#copy-ref-link')?.addEventListener('click', () => copyText(shareLink, 'Invite link copied!'));
    container.querySelector('#acc-install-btn')?.addEventListener('click', onInstallClick);

    container.querySelector('#mark-all-read')?.addEventListener('click', async () => {
      await api.post('/notifications/read-all');
      state.unreadCount = 0;
      if (onNotifChange) onNotifChange(0);
      await loadTabData();
      toast('All notifications marked read.', 'success');
      render();
    });
  }

  await loadTabData();
  render();
}
