import assert from 'node:assert/strict';

const BASE = process.env.TEST_URL || 'http://127.0.0.1:3000';

class Session {
  constructor() { this.cookie = ''; }
  async req(path, opts = {}) {
    const res = await fetch(`${BASE}${path}`, {
      method: opts.method || 'GET',
      headers: {
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(this.cookie ? { Cookie: this.cookie } : {})
      },
      ...(opts.body ? { body: JSON.stringify(opts.body) } : {})
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, headers: res.headers, json, text };
  }
}

async function run() {
  console.log(`Running smoke tests against ${BASE}...`);
  const anon = new Session();

  // 1. Health & public catalog must hide cost_price and provider_code
  const health = await anon.req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);

  const boot = await anon.req('/api/catalog/bootstrap');
  assert.equal(boot.status, 200);
  assert.ok(boot.json.plans.length >= 20, 'Expected seeded Nigerian plans');
  assert.equal(boot.json.plans[0].cost_price, undefined, 'Must NOT leak cost_price publicly');
  assert.equal(boot.json.plans[0].provider_code, undefined, 'Must NOT leak provider_code publicly');
  assert.equal(boot.json.airtime_rates.length, 4, 'Expected 4 Nigerian networks');

  // 2. PWA files served properly
  const manifest = await anon.req('/manifest.webmanifest');
  assert.equal(manifest.status, 200);
  assert.equal(manifest.json.short_name, 'GRA Data');
  const sw = await anon.req('/sw.js');
  assert.equal(sw.status, 200);

  // 3. Unauthenticated guards
  assert.equal((await anon.req('/api/wallet')).status, 401);
  assert.equal((await anon.req('/api/admin/summary')).status, 401);

  // 4. Register user & login
  const uniq = Date.now();
  const userEmail = `customer.${uniq}@test.ng`;
  const user = new Session();
  const reg = await user.req('/api/auth/register', {
    method: 'POST',
    body: {
      full_name: 'Amina Bello',
      email: userEmail,
      phone: '08031234567',
      password: 'Password123!'
    }
  });
  assert.equal(reg.status, 201, reg.text);
  assert.equal(reg.json.user.role, 'user');
  assert.equal(reg.json.user.password_hash, undefined);
  assert.ok(reg.json.user.referral_code.startsWith('GRA'));

  // 5. Regular user blocked from admin
  assert.equal((await user.req('/api/admin/summary')).status, 403);

  // 6. VTU purchase without live API key refuses cleanly (503) and does NOT fake success or debit wallet
  const dataTry = await user.req('/api/vtu/data', {
    method: 'POST',
    body: { network: 'MTN', phone: '08031234567', plan_id: boot.json.plans[0].id }
  });
  assert.equal(dataTry.status, 503, `Expected 503 when VTU unconfigured, got ${dataTry.status}`);
  assert.equal(dataTry.json.code, 'VTU_NOT_CONFIGURED');

  // 7. Paystack without key refuses cleanly (503)
  const psTry = await user.req('/api/wallet/paystack/initialize', {
    method: 'POST',
    body: { amount: 1000 }
  });
  assert.equal(psTry.status, 503);

  // 8. Bank transfer submission creates PENDING record (does NOT credit wallet!)
  const trf = await user.req('/api/wallet/bank-transfer', {
    method: 'POST',
    body: {
      amount: 2500,
      sender_name: 'Amina Bello',
      sender_bank: 'GTBank',
      reference: `GTB-TEST-${uniq}`
    }
  });
  assert.equal(trf.status, 201, trf.text);
  assert.equal(trf.json.payment.status, 'pending');
  const walletAfterSubmit = await user.req('/api/wallet');
  assert.equal(walletAfterSubmit.json.balance, 0, 'Pending transfer MUST NOT credit wallet');

  // 9. Admin approves payment atomically & idempotently
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    const admin = new Session();
    const aLogin = await admin.req('/api/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password: adminPassword }
    });
    assert.equal(aLogin.status, 200, aLogin.text);

    const approve1 = await admin.req(`/api/admin/payments/${trf.json.payment.id}/approve`, { method: 'POST' });
    assert.equal(approve1.status, 200, approve1.text);
    assert.equal(approve1.json.alreadyApproved, false);

    // Double-approval must be idempotent
    const approve2 = await admin.req(`/api/admin/payments/${trf.json.payment.id}/approve`, { method: 'POST' });
    assert.equal(approve2.status, 200);
    assert.equal(approve2.json.alreadyApproved, true);

    const walletAfterApprove = await user.req('/api/wallet');
    assert.equal(walletAfterApprove.json.balance, 2500, 'Wallet should be credited ONCE with ₦2,500');

    const summary = await admin.req('/api/admin/summary');
    assert.equal(summary.status, 200);
    assert.ok(summary.json.summary.total_users >= 2);
  } else {
    console.log('(Skipping admin approval check: ADMIN_EMAIL/ADMIN_PASSWORD not passed)');
  }

  console.log('ALL SMOKE TESTS PASSED!');
}

run().catch((err) => {
  console.error('SMOKE TEST FAILED:', err);
  process.exit(1);
});
