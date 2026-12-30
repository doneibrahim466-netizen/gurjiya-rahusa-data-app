import express from 'express';
import { getDb } from '../db/index.js';
import { getIntegrationStatus } from '../config.js';
import { requireAuth, requireAdmin, sanitizeUser } from '../middleware/auth.js';
import { generateReference, roundMoney } from '../utils/crypto.js';
import {
  parseOrThrow,
  adminWalletAdjustSchema,
  adminDataPlanSchema,
  adminAirtimeRateSchema,
  adminOfferSchema
} from '../utils/validators.js';
import { getVtuProvider } from '../services/vtu/index.js';
import { notifyUser, broadcastNotification } from '../services/notifications.js';

const router = express.Router();

// Every admin route requires authenticated admin role
router.use(requireAuth, requireAdmin);

// --- VTUAgent data-plan sync helpers ---
const VTUAGENT_NETWORK_MAP = {
  mtn: 'MTN',
  airtel: 'AIRTEL',
  glo: 'GLO',
  etisalat: '9MOBILE',
  '9mobile': '9MOBILE',
  '9-mobile': '9MOBILE'
};

function firstText(...values) {
  for (const value of values) {
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return '';
}

function truncate(value, max) {
  return String(value).slice(0, max);
}

function mapVtuAgentPlanType(rawType, fallback = 'SME') {
  const type = String(rawType || '').toLowerCase();
  if (type.includes('awoof')) return 'AWOOF';
  if (type.includes('gift')) return 'GIFTING';
  if (type.includes('corporate') || type.includes('cg')) return 'CORPORATE';
  if (type.includes('sme')) return 'SME';
  return fallback;
}

function deriveSizeLabel(plan, planId, name) {
  const explicit = firstText(
    plan.size_label, plan.size, plan.data_size, plan.volume,
    plan.data_volume, plan.bundle_size, plan.capacity
  );
  if (explicit) {
    // A bare number is treated as GB (e.g. 1 -> "1GB", 0.5 -> "500MB").
    if (/^\d+(\.\d+)?$/.test(explicit)) {
      const gb = Number(explicit);
      return gb < 1 ? `${Math.round(gb * 1000)}MB` : `${gb}GB`;
    }
    return truncate(explicit.replace(/\s+/g, ''), 30);
  }
  const match = `${name} ${planId}`.match(/(\d+(?:\.\d+)?)\s*(GB|MB)/i);
  if (match) return `${match[1]}${match[2].toUpperCase()}`;
  return truncate(planId, 30);
}

function deriveValidity(plan, planId, name) {
  const explicit = firstText(
    plan.validity, plan.validity_label, plan.duration, plan.expiry, plan.valid_for
  );
  if (explicit) {
    if (/^\d+$/.test(explicit)) {
      const days = Number(explicit);
      return `${days} Day${days === 1 ? '' : 's'}`;
    }
    return truncate(explicit, 40);
  }
  const days = plan.validity_days ?? plan.duration_days ?? plan.days;
  if (days !== null && days !== undefined && Number.isFinite(Number(days)) && Number(days) > 0) {
    const n = Number(days);
    return `${n} Day${n === 1 ? '' : 's'}`;
  }
  const match = `${name} ${planId}`.match(/(\d+)\s*(?:days?|d)\b/i)
    || planId.match(/[_-](\d+)d(?:$|[_-])/i);
  if (match) {
    const n = Number(match[1]);
    return `${n} Day${n === 1 ? '' : 's'}`;
  }
  if (/daily/i.test(`${name} ${planId}`)) return '1 Day';
  if (/weekly/i.test(`${name} ${planId}`)) return '7 Days';
  if (/monthly/i.test(`${name} ${planId}`)) return '30 Days';
  return '30 Days';
}

function normalizeVtuAgentPlan(plan) {
  if (!plan || typeof plan !== 'object') return null;
  const planId = firstText(plan.plan_id);
  if (!planId || planId.length > 80) return null;
  const network = VTUAGENT_NETWORK_MAP[String(plan.network || '').trim().toLowerCase().replace(/\s+/g, '')];
  if (!network) return null;
  // VTUAgent price is a decimal string; strip currency/commas defensively.
  const rawCost = plan.price ?? plan.cost_price ?? plan.api_price ?? plan.amount;
  const cost = Number(String(rawCost ?? '').replace(/[₦,\s]/g, ''));
  if (!Number.isFinite(cost) || cost <= 0) return null;
  const name = truncate(
    firstText(plan.name, plan.title, plan.plan_name, plan.description, plan.label) || planId,
    100
  );
  return {
    network,
    rawType: firstText(plan.plan_type, plan.type, plan.category),
    name,
    size_label: deriveSizeLabel(plan, planId, name),
    validity: deriveValidity(plan, planId, name),
    cost_price: roundMoney(cost),
    provider_code: planId
  };
}

router.get('/summary', async (_req, res, next) => {
  try {
    const db = await getDb();
    const summary = await db.getAdminSummary();
    const integrations = getIntegrationStatus();
    let providerBalance = null;
    const provider = getVtuProvider();
    if (provider) {
      providerBalance = await provider.getBalance().catch(() => null);
    }
    res.json({ summary, integrations, provider_balance: providerBalance });
  } catch (err) {
    next(err);
  }
});

// --- USERS ---
router.get('/users', async (req, res, next) => {
  try {
    const db = await getDb();
    const search = String(req.query.search || '');
    const users = await db.listUsers({ search, limit: 200 });
    res.json({ users: users.map(sanitizeUser) });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', async (req, res, next) => {
  try {
    const db = await getDb();
    const target = await db.findUserById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const patch = {};
    if (req.body.status === 'active' || req.body.status === 'suspended') {
      if (target.id === req.user.id && req.body.status === 'suspended') {
        return res.status(400).json({ error: 'You cannot suspend your own admin account.' });
      }
      patch.status = req.body.status;
    }
    if (req.body.role === 'user' || req.body.role === 'admin') {
      if (target.id === req.user.id && req.body.role !== 'admin') {
        return res.status(400).json({ error: 'You cannot remove your own admin privileges.' });
      }
      patch.role = req.body.role;
    }

    const updated = await db.updateUser(target.id, patch);
    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    next(err);
  }
});

router.post('/users/:id/wallet', async (req, res, next) => {
  try {
    const input = parseOrThrow(adminWalletAdjustSchema, req.body);
    const db = await getDb();
    const target = await db.findUserById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const amount = roundMoney(input.amount);
    const reference = generateReference('ADM');
    const description = `Admin ${input.direction}: ${input.reason}`;

    const wallet =
      input.direction === 'credit'
        ? await db.creditWalletAtomic({ user_id: target.id, amount, reference, description, actor_id: req.user.id })
        : await db.debitWalletAtomic({ user_id: target.id, amount, reference, description, actor_id: req.user.id });

    await db.createTransaction({
      reference,
      user_id: target.id,
      type: input.direction === 'credit' ? 'admin_credit' : 'admin_debit',
      title: input.direction === 'credit' ? 'Wallet Credit (Admin)' : 'Wallet Debit (Admin)',
      face_amount: amount,
      amount,
      cost_price: 0,
      profit: 0,
      status: 'success',
      provider: 'admin',
      provider_message: input.reason,
      meta: { actor_id: req.user.id, actor_email: req.user.email }
    });

    await notifyUser({
      user_id: target.id,
      title: input.direction === 'credit' ? 'Wallet Credited' : 'Wallet Debited',
      message: `Your wallet was ${input.direction}ed ₦${amount.toLocaleString('en-NG')}. Reason: ${input.reason}`,
      kind: input.direction === 'credit' ? 'success' : 'warning'
    });

    res.json({
      user: sanitizeUser(await db.findUserById(target.id)),
      wallet,
      message: `Wallet ${input.direction}ed ₦${amount.toLocaleString('en-NG')} successfully.`
    });
  } catch (err) {
    next(err);
  }
});

// --- DATA PLANS ---
router.get('/plans', async (_req, res, next) => {
  try {
    const db = await getDb();
    const plans = await db.listDataPlans({ includeInactive: true });
    res.json({ plans });
  } catch (err) {
    next(err);
  }
});

// Sync the catalog from VTUAgent GET /v1/data/plans. Upserts by
// provider_code = plan_id (non-null only), sets cost_price to the VTUAgent
// price and selling_price to cost + margin (default +10%, rounded up to the
// nearest ₦10), preserving an existing selling price that is already above
// cost. Plans whose provider_code is not a real VTUAgent plan_id (e.g. the
// seeded placeholders) are deactivated (is_active = 0) so customers cannot
// buy wrongly-priced plans.
router.post('/plans/sync-vtuagent', async (req, res, next) => {
  try {
    const provider = getVtuProvider();
    if (!provider || provider.name !== 'vtuagent' || typeof provider.listDataPlans !== 'function') {
      return res.status(503).json({
        error: 'VTUAgent is not the configured VTU provider. Set VTU_PROVIDER=vtuagent and VTUAGENT_API_KEY in the server environment, then redeploy.'
      });
    }

    const marginPercent = req.body?.margin_percent === undefined
      ? 10
      : Number(req.body.margin_percent);
    if (!Number.isFinite(marginPercent) || marginPercent < 0 || marginPercent > 100) {
      return res.status(400).json({ error: 'margin_percent must be a number between 0 and 100.' });
    }

    let remotePlans;
    try {
      remotePlans = await provider.listDataPlans();
    } catch (err) {
      console.error('[VTUAgent sync] provider fetch failed:', err?.message || err);
      return res.status(502).json({
        error: `Could not fetch plans from VTUAgent: ${err?.message || 'provider request failed'}. Check VTUAGENT_API_KEY in Render and try again.`
      });
    }
    if (!Array.isArray(remotePlans)) remotePlans = [];
    const normalizedByCode = new Map();
    let skipped = 0;
    for (const remote of remotePlans) {
      const normalized = normalizeVtuAgentPlan(remote);
      if (!normalized) {
        skipped += 1;
        continue;
      }
      normalizedByCode.set(normalized.provider_code, normalized);
    }

    // Never wipe the catalog on an empty/unusable provider response.
    if (normalizedByCode.size === 0) {
      return res.status(502).json({
        error: 'VTUAgent returned no purchasable data plans (non-null plan_id with a valid network and price). Nothing was changed.'
      });
    }

    const db = await getDb();
    const existingPlans = await db.listDataPlans({ includeInactive: true });
    const existingByCode = new Map(existingPlans.map((p) => [p.provider_code, p]));

    let created = 0;
    let updated = 0;
    let failed = 0;
    const matchedExistingIds = new Set();
    for (const plan of normalizedByCode.values()) {
      const existing = existingByCode.get(plan.provider_code);
      const defaultSelling = Math.ceil((plan.cost_price * (1 + marginPercent / 100)) / 10) * 10;
      const sellingPrice = existing && Number(existing.selling_price) > plan.cost_price
        ? roundMoney(existing.selling_price)
        : defaultSelling;
      const fields = {
        network: plan.network,
        plan_type: mapVtuAgentPlanType(plan.rawType, existing?.plan_type || 'SME'),
        name: plan.name,
        size_label: plan.size_label,
        validity: plan.validity,
        cost_price: plan.cost_price,
        selling_price: sellingPrice,
        provider_code: plan.provider_code,
        is_active: true
      };
      // One bad plan (e.g. a DB constraint) must not abort the whole sync.
      try {
        if (existing) {
          matchedExistingIds.add(existing.id);
          await db.updateDataPlan(existing.id, fields);
          updated += 1;
        } else {
          await db.createDataPlan({ ...fields, is_popular: false, sort_order: 100 });
          created += 1;
        }
      } catch (err) {
        failed += 1;
        console.error(`[VTUAgent sync] failed to save plan ${plan.provider_code}:`, err?.message || err);
      }
    }

    if (created + updated === 0) {
      console.error(`[VTUAgent sync] no plans saved (${failed} failed of ${normalizedByCode.size} valid).`);
      return res.status(502).json({
        error: `VTUAgent returned ${normalizedByCode.size} valid plan(s) but none could be saved to the database. Check Render logs for "[VTUAgent sync]".`
      });
    }

    let deactivated = 0;
    for (const existing of existingPlans) {
      if (!matchedExistingIds.has(existing.id) && existing.is_active) {
        try {
          await db.updateDataPlan(existing.id, { is_active: false });
          deactivated += 1;
        } catch (err) {
          console.error(`[VTUAgent sync] failed to deactivate plan ${existing.id}:`, err?.message || err);
        }
      }
    }

    const plans = await db.listDataPlans({ includeInactive: true });
    res.json({
      ok: true,
      fetched: remotePlans.length,
      valid: normalizedByCode.size,
      created,
      updated,
      deactivated,
      skipped,
      failed,
      margin_percent: marginPercent,
      plans,
      message: `VTUAgent sync complete: ${created} created, ${updated} updated, ${deactivated} placeholder plan(s) deactivated${skipped ? `, ${skipped} skipped` : ''}${failed ? `, ${failed} failed (see Render logs)` : ''}.`
    });
  } catch (err) {
    console.error('[VTUAgent sync] unexpected error:', err?.message || err, err?.stack || '');
    return res.status(500).json({
      error: `VTUAgent sync failed: ${err?.message || 'unexpected server error'}`
    });
  }
});

router.post('/plans', async (req, res, next) => {
  try {
    const input = parseOrThrow(adminDataPlanSchema, req.body);
    const db = await getDb();
    const plan = await db.createDataPlan(input);
    res.status(201).json({ plan });
  } catch (err) {
    next(err);
  }
});

router.patch('/plans/:id', async (req, res, next) => {
  try {
    const input = parseOrThrow(adminDataPlanSchema, req.body);
    const db = await getDb();
    const updated = await db.updateDataPlan(req.params.id, input);
    if (!updated) return res.status(404).json({ error: 'Data plan not found.' });
    res.json({ plan: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/plans/:id', async (req, res, next) => {
  try {
    const db = await getDb();
    await db.deleteDataPlan(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- AIRTIME RATES ---
router.get('/airtime-rates', async (_req, res, next) => {
  try {
    const db = await getDb();
    res.json({ rates: await db.listAirtimeRates() });
  } catch (err) {
    next(err);
  }
});

router.patch('/airtime-rates/:network', async (req, res, next) => {
  try {
    const network = String(req.params.network || '').toUpperCase();
    if (!['MTN', 'AIRTEL', 'GLO', '9MOBILE'].includes(network)) {
      return res.status(400).json({ error: 'Invalid network.' });
    }
    const input = parseOrThrow(adminAirtimeRateSchema, req.body);
    const db = await getDb();
    const rate = await db.updateAirtimeRate(network, input);
    res.json({ rate });
  } catch (err) {
    next(err);
  }
});

// --- PAYMENTS ---
router.get('/payments', async (req, res, next) => {
  try {
    const db = await getDb();
    const status = req.query.status ? String(req.query.status) : null;
    const method = req.query.method ? String(req.query.method) : null;
    const payments = await db.listPayments({ status, method, limit: 200 });
    res.json({ payments });
  } catch (err) {
    next(err);
  }
});

router.post('/payments/:id/approve', async (req, res, next) => {
  try {
    const db = await getDb();
    const result = await db.approvePaymentAtomic({
      payment_id: req.params.id,
      actor_id: req.user.id,
      description: 'Bank transfer verified and approved by admin'
    });
    if (!result.alreadyApproved) {
      await notifyUser({
        user_id: result.payment.user_id,
        title: 'Payment Approved!',
        message: `Your transfer of ₦${result.payment.net_amount.toLocaleString('en-NG')} (${result.payment.reference}) has been confirmed and credited to your wallet.`,
        kind: 'success'
      });
    }
    res.json({
      payment: result.payment,
      alreadyApproved: result.alreadyApproved,
      message: result.alreadyApproved ? 'Payment was already approved.' : 'Payment approved and wallet credited.'
    });
  } catch (err) {
    next(err);
  }
});

router.post('/payments/:id/reject', async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || 'Transfer could not be confirmed in bank statement').trim();
    const db = await getDb();
    const payment = await db.rejectPayment({ payment_id: req.params.id, actor_id: req.user.id, reason });
    if (!payment) return res.status(404).json({ error: 'Pending payment not found.' });
    await notifyUser({
      user_id: payment.user_id,
      title: 'Payment Rejected',
      message: `Your transfer submission (${payment.reference}) could not be verified: ${reason}`,
      kind: 'error'
    });
    res.json({ payment, message: 'Payment rejected.' });
  } catch (err) {
    next(err);
  }
});

// --- TRANSACTIONS ---
router.get('/transactions', async (req, res, next) => {
  try {
    const db = await getDb();
    const type = req.query.type ? String(req.query.type) : null;
    const status = req.query.status ? String(req.query.status) : null;
    const search = String(req.query.search || '');
    const transactions = await db.listTransactions({ type, status, search, limit: 250 });
    res.json({ transactions });
  } catch (err) {
    next(err);
  }
});

// --- OFFERS ---
router.get('/offers', async (_req, res, next) => {
  try {
    const db = await getDb();
    res.json({ offers: await db.listOffers({ includeInactive: true }) });
  } catch (err) {
    next(err);
  }
});

router.post('/offers', async (req, res, next) => {
  try {
    const input = parseOrThrow(adminOfferSchema, req.body);
    const db = await getDb();
    res.status(201).json({ offer: await db.createOffer(input) });
  } catch (err) {
    next(err);
  }
});

router.patch('/offers/:id', async (req, res, next) => {
  try {
    const input = parseOrThrow(adminOfferSchema, req.body);
    const db = await getDb();
    res.json({ offer: await db.updateOffer(req.params.id, input) });
  } catch (err) {
    next(err);
  }
});

router.delete('/offers/:id', async (req, res, next) => {
  try {
    const db = await getDb();
    await db.deleteOffer(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- SETTINGS & BROADCAST ---
router.get('/settings', async (_req, res, next) => {
  try {
    const db = await getDb();
    res.json({ settings: await db.getSettings() });
  } catch (err) {
    next(err);
  }
});

router.patch('/settings', async (req, res, next) => {
  try {
    const allowed = [
      'bank_name', 'bank_account_name', 'bank_account_number',
      'support_whatsapp', 'support_phone', 'support_email',
      'referral_bonus_ngn', 'announcement'
    ];
    const patch = {};
    for (const key of allowed) {
      if (key in (req.body || {})) {
        patch[key] = String(req.body[key] ?? '').trim();
      }
    }
    const db = await getDb();
    res.json({ settings: await db.updateSettings(patch) });
  } catch (err) {
    next(err);
  }
});

router.post('/broadcast', async (req, res, next) => {
  try {
    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    const kind = ['info', 'success', 'warning'].includes(req.body?.kind) ? req.body.kind : 'info';
    if (title.length < 2 || message.length < 4) {
      return res.status(400).json({ error: 'Provide a title and message for the broadcast notification.' });
    }
    const note = await broadcastNotification({ title, message, kind });
    res.status(201).json({ notification: note });
  } catch (err) {
    next(err);
  }
});

export default router;
