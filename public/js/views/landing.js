import { state } from '../state.js';
import { icons, networkBadge } from '../icons.js';
import { escapeHtml, formatNaira, whatsappUrl } from '../utils.js';

export function renderLanding(container, { onInstallClick }) {
  const samplePlans = ['MTN', 'AIRTEL', 'GLO', '9MOBILE']
    .map((net) => state.plans.find((p) => p.network === net && p.size_label === '1GB') || state.plans.find((p) => p.network === net))
    .filter(Boolean);

  container.innerHTML = `
    <div class="landing">
      <header class="landing-nav">
        <div class="landing-nav-inner">
          <a href="#/" class="brand-lockup">
            <img src="/icons/gra-mark.svg" alt="GRA Logo" />
            <div>
              <div class="brand-name">GURJIYA RAHUSA</div>
              <div class="brand-sub">Data App · Nigeria</div>
            </div>
          </a>
          <div class="flex items-center gap-2">
            <a href="#/login" class="btn btn-ghost">Log In</a>
            <a href="#/register" class="btn btn-primary btn-sm">Create Account</a>
          </div>
        </div>
      </header>

      <section class="landing-hero">
        <div class="landing-hero-inner">
          <div>
            <h1 class="hero-title">
              Welcome to <span class="gold-accent">Gurjiya Rahusa</span> Data App
            </h1>
            <p class="hero-desc">
              Buy affordable mobile data bundles, discounted airtime, and digital services across MTN, Airtel, Glo, and 9mobile in Nigeria. Powered by secure wallet funding, instant digital receipts, and WhatsApp support.
            </p>
            <div class="hero-actions">
              <a href="#/register" class="btn btn-gold btn-lg">Get Started Free</a>
              <a href="#/login" class="btn btn-outline btn-lg" style="background:rgba(255,255,255,0.08);color:#fff;border-color:rgba(255,255,255,0.35)">Sign In</a>
              ${state.deferredInstallPrompt ? `<button class="btn btn-outline btn-lg" id="landing-install-btn" style="background:rgba(255,255,255,0.08);color:#f8da85;border-color:rgba(242,193,78,0.45)">${icons.download} Install App</button>` : ''}
            </div>
            <div class="hero-stats">
              <div class="hero-stat">
                <strong>4 Networks</strong>
                <span>MTN · Airtel · Glo · 9mobile</span>
              </div>
              <div class="hero-stat">
                <strong>₦100+</strong>
                <span>Low Minimum Wallet Funding</span>
              </div>
              <div class="hero-stat">
                <strong>Up to 3%</strong>
                <span>Instant Airtime Discounts</span>
              </div>
            </div>
          </div>

          <div class="hero-showcase">
            <div class="hero-showcase-head">
              <div class="brand-lockup">
                <img src="/icons/gra-mark.svg" alt="GRA" style="width:36px;height:36px" />
                <div>
                  <div class="brand-name" style="font-size:0.86rem">Live Bundle Rates</div>
                  <div class="brand-sub" style="font-size:0.65rem">Updated in Naira (₦)</div>
                </div>
              </div>
              <span class="badge badge-green">Nigeria</span>
            </div>
            <div class="hero-showcase-wallet">
              <small>Sample 1GB Data Pricing</small>
              <strong>${samplePlans[0] ? formatNaira(samplePlans[0].selling_price) : '₦295'}</strong>
            </div>
            <div class="showcase-rate-list">
              ${samplePlans.map((p) => `
                <div class="showcase-rate-item">
                  <div class="flex items-center gap-2">
                    ${networkBadge(p.network, 'sm')}
                    <div>
                      <div class="fw-700" style="font-size:0.88rem">${escapeHtml(p.name)}</div>
                      <div class="text-muted" style="font-size:0.74rem">${escapeHtml(p.validity)} · ${escapeHtml(p.plan_type)}</div>
                    </div>
                  </div>
                  <div class="fw-800 mono" style="color:var(--green-800)">${formatNaira(p.selling_price)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </section>

      <section class="landing-section">
        <div class="section-header">
          <h2>Built for Everyday Nigerians</h2>
          <p>Simple, fast, and transparent VTU services designed for Android phones and desktop computers.</p>
        </div>
        <div class="features-grid">
          <div class="feature-card">
            <div class="feature-icon">${icons.wifi}</div>
            <h3>Affordable Data Bundles</h3>
            <p>Access SME, Corporate, Gifting, and Awoof bundles for MTN, Airtel, Glo, and 9mobile priced clearly in Naira (₦).</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon">${icons.phone}</div>
            <h3>Discounted Airtime</h3>
            <p>Top up any Nigerian phone number with automatic discounts straight from your GRA wallet.</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon">${icons.wallet}</div>
            <h3>Secure Wallet &amp; Payments</h3>
            <p>Fund via Bank Transfer verification or Paystack online checkout. Every naira is recorded in an atomic ledger.</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon">${icons.gift}</div>
            <h3>Referral Rewards</h3>
            <p>Invite friends with your personal GRA referral code and earn wallet bonuses when they complete their first purchase.</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon">${icons.download}</div>
            <h3>Installable Android App</h3>
            <p>Add GURJIYA RAHUSA DATA APP directly to your Android home screen from Chrome for fast one-tap access.</p>
          </div>
          <div class="feature-card">
            <div class="feature-icon">${icons.whatsapp}</div>
            <h3>WhatsApp Support</h3>
            <p>Reach customer support directly on WhatsApp whenever you need help with an order or wallet transfer.</p>
          </div>
        </div>
      </section>

      <section class="landing-section" style="padding-top:0">
        <div class="card card-lg" style="background:var(--green-50);border-color:rgba(14,117,83,0.22);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px">
          <div>
            <h2 class="card-title" style="font-size:1.35rem;color:var(--green-900)">Ready to start saving on data &amp; airtime?</h2>
            <p class="card-sub">Create your free Gurjiya Rahusa account in under 30 seconds.</p>
          </div>
          <div class="flex gap-2 wrap">
            <a href="#/register" class="btn btn-primary btn-lg">Register Now</a>
            <a href="${whatsappUrl()}" target="_blank" rel="noopener" class="btn btn-outline btn-lg">${icons.whatsapp} Chat Support</a>
          </div>
        </div>
      </section>

      <footer class="landing-footer">
        <div class="landing-footer-inner">
          <div class="flex items-center gap-2">
            <img src="/icons/gra-mark.svg" alt="GRA" width="32" height="32" style="border-radius:8px" />
            <div>
              <strong style="color:#fff">GURJIYA RAHUSA DATA APP</strong>
              <div style="font-size:0.78rem;opacity:0.75">Nigeria · Mobile Data, Airtime &amp; Digital Services</div>
            </div>
          </div>
          <div>© ${new Date().getFullYear()} Gurjiya Rahusa Data Services. All rights reserved.</div>
        </div>
      </footer>
    </div>
  `;

  const installBtn = container.querySelector('#landing-install-btn');
  if (installBtn && onInstallClick) {
    installBtn.addEventListener('click', onInstallClick);
  }
}
