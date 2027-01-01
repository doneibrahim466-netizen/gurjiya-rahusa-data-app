import { api } from '../api.js';
import { state } from '../state.js';
import { toast, escapeHtml } from '../utils.js';
import { isPasskeySupported, loginWithPasskey } from '../passkey.js';

function authShell(title, subtitle, formHtml, footerHtml) {
  return `
    <div class="auth-page">
      <div class="auth-brand-panel">
        <a href="#/" class="brand-lockup" style="position:relative;z-index:1">
          <img src="/icons/gra-logo.png" alt="GRA Logo" style="width:46px;height:46px" />
          <div>
            <div class="brand-name" style="color:#fff;font-size:1.05rem">GURJIYA RAHUSA</div>
            <div class="brand-sub" style="color:var(--gold-400)">DATA APP · NIGERIA</div>
          </div>
        </a>
        <div class="auth-panel-content">
          <img src="/icons/gra-logo.png" alt="GRA Emblem" width="88" height="88" style="border-radius:20px;box-shadow:0 14px 30px rgba(0,0,0,0.28)" />
          <h1>Affordable Nigerian data &amp; airtime in your pocket.</h1>
          <p>Fast wallet funding, clear Naira pricing on MTN, Airtel, Glo, and 9mobile, referral rewards, and reliable customer support on WhatsApp.</p>
        </div>
        <div style="position:relative;z-index:1;font-size:0.82rem;color:rgba(255,255,255,0.68)">
          Secured with encrypted sessions &amp; server-side payment verification.
        </div>
      </div>

      <div class="auth-form-panel">
        <div class="auth-card">
          <a href="#/" class="auth-card-logo">
            <img src="/icons/gra-logo.png" alt="GRA" width="38" height="38" style="border-radius:9px" />
            <div>
              <div class="brand-name">GURJIYA RAHUSA</div>
              <div class="brand-sub">DATA APP</div>
            </div>
          </a>
          <h2>${escapeHtml(title)}</h2>
          <p class="subtitle">${escapeHtml(subtitle)}</p>
          <div id="auth-error"></div>
          ${formHtml}
          <div class="auth-footer-link">${footerHtml}</div>
        </div>
      </div>
    </div>
  `;
}

function showAuthError(container, msg) {
  const box = container.querySelector('#auth-error');
  if (!box) return;
  box.innerHTML = msg ? `<div class="alert alert-danger mb-2">${escapeHtml(msg)}</div>` : '';
}

export function renderLogin(container, { onAuthSuccess }) {
  container.innerHTML = authShell(
    'Welcome Back',
    'Log in to your Gurjiya Rahusa Data App account.',
    `
      <form id="login-form" novalidate>
        <div class="field">
          <label for="login-email">Email Address</label>
          <input id="login-email" class="input" type="email" autocomplete="email" placeholder="you@example.com" required />
        </div>
        <div class="field">
          <div class="flex justify-between items-center">
            <label for="login-password">Password</label>
            <a href="#/forgot-password" style="font-size:0.8rem;font-weight:700;color:var(--green-700)">Forgot password?</a>
          </div>
          <input id="login-password" class="input" type="password" autocomplete="current-password" placeholder="Enter your password" required />
        </div>
        <button type="submit" class="btn btn-primary btn-block btn-lg" id="login-submit">Log In</button>
      </form>
      ${isPasskeySupported() ? `
        <button type="button" class="btn btn-outline btn-block btn-lg mt-2" id="login-fingerprint">👆 Login with Fingerprint</button>
        <p class="text-muted mt-1" style="font-size:0.8rem;text-align:center">Enter your email above first. Fingerprint must be enabled in Account before first use.</p>
      ` : ''}
    `,
    `Don't have an account? <a href="#/register">Create Account</a>`
  );

  const form = container.querySelector('#login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthError(container, '');
    const btn = container.querySelector('#login-submit');
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      const email = container.querySelector('#login-email').value.trim();
      const password = container.querySelector('#login-password').value;
      const res = await api.post('/auth/login', { email, password });
      state.user = res.user;
      toast(`Welcome back, ${res.user.full_name.split(' ')[0]}!`, 'success');
      onAuthSuccess(res.user);
    } catch (err) {
      showAuthError(container, err.message);
      btn.disabled = false;
      btn.textContent = 'Log In';
    }
  });

  container.querySelector('#login-fingerprint')?.addEventListener('click', async (e) => {
    showAuthError(container, '');
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Touch fingerprint sensor...';
    try {
      const email = container.querySelector('#login-email').value.trim();
      const res = await loginWithPasskey(email);
      state.user = res.user;
      toast(`Welcome back, ${res.user.full_name.split(' ')[0]}!`, 'success');
      onAuthSuccess(res.user);
    } catch (err) {
      showAuthError(container, err.message);
      btn.disabled = false;
      btn.textContent = '👆 Login with Fingerprint';
    }
  });
}

export function renderRegister(container, { onAuthSuccess, query }) {
  const prefillRef = query?.get('ref') || '';
  container.innerHTML = authShell(
    'Create Your Account',
    'Join GURJIYA RAHUSA DATA APP to buy data & airtime at great rates.',
    `
      <form id="register-form" novalidate>
        <div class="field">
          <label for="reg-name">Full Name</label>
          <input id="reg-name" class="input" type="text" autocomplete="name" placeholder="e.g., Musa Ibrahim" required />
        </div>
        <div class="field">
          <label for="reg-email">Email Address</label>
          <input id="reg-email" class="input" type="email" autocomplete="email" placeholder="you@example.com" required />
        </div>
        <div class="field">
          <label for="reg-phone">Phone Number (Nigeria)</label>
          <input id="reg-phone" class="input" type="tel" autocomplete="tel" placeholder="08031234567" required />
        </div>
        <div class="field">
          <label for="reg-password">Password</label>
          <input id="reg-password" class="input" type="password" autocomplete="new-password" placeholder="At least 8 characters" minlength="8" required />
        </div>
        <div class="field">
          <label for="reg-ref">Referral Code <span class="text-muted" style="font-weight:500">(Optional)</span></label>
          <input id="reg-ref" class="input" type="text" value="${escapeHtml(prefillRef)}" placeholder="e.g., GRAAHM12345" />
        </div>
        <button type="submit" class="btn btn-primary btn-block btn-lg" id="reg-submit">Create Free Account</button>
      </form>
    `,
    `Already have an account? <a href="#/login">Log In</a>`
  );

  const form = container.querySelector('#register-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthError(container, '');
    const btn = container.querySelector('#reg-submit');
    btn.disabled = true;
    btn.textContent = 'Creating account...';
    try {
      const payload = {
        full_name: container.querySelector('#reg-name').value.trim(),
        email: container.querySelector('#reg-email').value.trim(),
        phone: container.querySelector('#reg-phone').value.trim(),
        password: container.querySelector('#reg-password').value,
        referral_code: container.querySelector('#reg-ref').value.trim()
      };
      const res = await api.post('/auth/register', payload);
      state.user = res.user;
      toast('Account created! Welcome to Gurjiya Rahusa.', 'success');
      onAuthSuccess(res.user);
    } catch (err) {
      showAuthError(container, err.message);
      btn.disabled = false;
      btn.textContent = 'Create Free Account';
    }
  });
}

export function renderForgotPassword(container) {
  container.innerHTML = authShell(
    'Forgot Password',
    'Enter your email address and we will prepare a reset link.',
    `
      <div id="fp-success"></div>
      <form id="fp-form">
        <div class="field">
          <label for="fp-email">Email Address</label>
          <input id="fp-email" class="input" type="email" placeholder="you@example.com" required />
        </div>
        <button type="submit" class="btn btn-primary btn-block btn-lg" id="fp-submit">Send Reset Instructions</button>
      </form>
    `,
    `Remembered your password? <a href="#/login">Back to Log In</a>`
  );

  container.querySelector('#fp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthError(container, '');
    const btn = container.querySelector('#fp-submit');
    btn.disabled = true;
    btn.textContent = 'Sending...';
    try {
      const email = container.querySelector('#fp-email').value.trim();
      const res = await api.post('/auth/forgot-password', { email });
      container.querySelector('#fp-success').innerHTML = `<div class="alert alert-success mb-2">${escapeHtml(res.message)}</div>`;
    } catch (err) {
      showAuthError(container, err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Send Reset Instructions';
    }
  });
}

export function renderResetPassword(container, { query }) {
  const token = query?.get('token') || '';
  container.innerHTML = authShell(
    'Set New Password',
    'Choose a strong new password for your account.',
    `
      <div id="rp-success"></div>
      <form id="rp-form">
        <div class="field">
          <label for="rp-token">Reset Token</label>
          <input id="rp-token" class="input mono" type="text" value="${escapeHtml(token)}" placeholder="Paste your reset token" required />
        </div>
        <div class="field">
          <label for="rp-password">New Password</label>
          <input id="rp-password" class="input" type="password" placeholder="At least 8 characters" minlength="8" required />
        </div>
        <button type="submit" class="btn btn-primary btn-block btn-lg" id="rp-submit">Update Password</button>
      </form>
    `,
    `<a href="#/login">Back to Log In</a>`
  );

  container.querySelector('#rp-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthError(container, '');
    const btn = container.querySelector('#rp-submit');
    btn.disabled = true;
    try {
      const res = await api.post('/auth/reset-password', {
        token: container.querySelector('#rp-token').value.trim(),
        password: container.querySelector('#rp-password').value
      });
      container.querySelector('#rp-success').innerHTML = `<div class="alert alert-success mb-2">${escapeHtml(res.message)}</div>`;
      toast('Password updated! You can now log in.', 'success');
    } catch (err) {
      showAuthError(container, err.message);
    } finally {
      btn.disabled = false;
    }
  });
}
