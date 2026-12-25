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
