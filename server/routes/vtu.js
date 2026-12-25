import express from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { normalizeNigerianPhone } from '../utils/phone.js';
import { generateReference, roundMoney } from '../utils/crypto.js';
import { parseOrThrow, buyDataSchema, buyAirtimeSchema } from '../utils/validators.js';
import { getVtuProvider, vtuNotConfiguredError } from '../services/vtu/index.js';
import { notifyUser } from '../services/notifications.js';

const router = express.Router();

async function maybeAwardReferralBonus(db, buyer) {
  if (!buyer.referred_by || buyer.referral_bonus_paid) return;
  const settings = await db.getSettings();
  const bonus = roundMoney(settings.referral_bonus_ngn || 0);
  if (bonus <= 0) return;

  const referrer = await db.findUserById(buyer.referred_by);
  if (!referrer) return;

  const ref = generateReference('REF');
  await db.updateUser(buyer.id, { referral_bonus_paid: true });
  await db.creditWalletAtomic({
    user_id: referrer.id,
    amount: bonus,
    reference: ref,
    description: `Referral bonus for ${buyer.full_name}'s first purchase`
  });
  await db.updateUser(referrer.id, {
    referral_earnings: roundMoney((referrer.referral_earnings || 0) + bonus)
  });
  await db.createTransaction({
    reference: ref,
    user_id: referrer.id,
    type: 'referral_bonus',
    title: `Referral Bonus (${buyer.full_name})`,
    face_amount: bonus,
    amount: bonus,
    cost_price: 0,
    profit: 0,
    status: 'success',
    provider: 'system',
    meta: { referred_user_id: buyer.id }
  });
  await notifyUser({
    user_id: referrer.id,
    title: 'Referral Bonus Earned!',
    message: `You earned ₦${bonus.toLocaleString('en-NG')} because ${buyer.full_name} completed their first VTU purchase.`,
    kind: 'success'
  });
}

router.post('/data', requireAuth, async (req, res, next) => {
  let debited = false;
  let txRecord = null;
  const db = await getDb();
  try {
    const input = parseOrThrow(buyDataSchema, req.body);
    const phone = normalizeNigerianPhone(input.phone);
    if (!phone) {
      return res.status(400).json({ error: 'Enter a valid 11-digit Nigerian phone number (e.g., 08031234567).' });
    }

    const provider = getVtuProvider();
    if (!provider) {
      throw vtuNotConfiguredError();
    }

    const plan = await db.findDataPlanById(input.plan_id);
    if (!plan || !plan.is_active) {
      return res.status(404).json({ error: 'Selected data bundle is not available.' });
    }
    if (plan.network !== input.network) {
      return res.status(400).json({ error: 'Selected bundle does not match the chosen network.' });
    }

    const reference = generateReference('DATA');
    const amount = roundMoney(plan.selling_price);
    const cost = roundMoney(plan.cost_price);
    const profit = roundMoney(amount - cost);

    // 1. Atomically debit wallet first to prevent race conditions / double-spend
    const wallet = await db.debitWalletAtomic({
      user_id: req.user.id,
      amount,
      reference,
      description: `${plan.name} to ${phone}`
    });
    debited = true;

    txRecord = await db.createTransaction({
      reference,
      user_id: req.user.id,
      type: 'data',
      network: plan.network,
      recipient: phone,
      plan_id: plan.id,
      title: `${plan.name}`,
      face_amount: amount,
      amount,
      cost_price: cost,
      profit,
      status: 'processing',
      provider: provider.name,
      meta: { size_label: plan.size_label, validity: plan.validity, plan_type: plan.plan_type }
    });

    // 2. Call real Nigerian VTU provider
    let providerRes;
    try {
      providerRes = await provider.purchaseData({ network: plan.network, phone, plan, reference });
    } catch (providerErr) {
      providerRes = { status: 'pending', reference: null, message: `Network timeout: ${providerErr.message}` };
    }

    txRecord = await db.updateTransaction(txRecord.id, {
      status: providerRes.status,
      provider_reference: providerRes.reference || providerRes.request_id || null,
      provider_message: providerRes.message,
      ...(providerRes.status === 'failed' ? { profit: 0 } : {})
    });

    let finalBalance = wallet.balance_after;
    if (providerRes.status === 'failed') {
      const refund = await db.creditWalletAtomic({
        user_id: req.user.id,
        amount,
        reference: `${reference}-RF`,
        description: `Refund: failed ${plan.name} to ${phone}`
      });
      finalBalance = refund.balance_after;
      await notifyUser({
        user_id: req.user.id,
        title: 'Data Purchase Failed & Refunded',
        message: `${plan.name} to ${phone} failed (${providerRes.message}). ₦${amount.toLocaleString('en-NG')} has been refunded to your wallet.`,
        kind: 'warning'
      });
    } else if (providerRes.status === 'success') {
      await maybeAwardReferralBonus(db, req.user);
      await notifyUser({
        user_id: req.user.id,
        title: 'Data Delivered!',
        message: `${plan.name} sent to ${phone}. Ref: ${reference}`,
        kind: 'success'
      });
    }

    res.status(providerRes.status === 'failed' ? 502 : 200).json({
      transaction: txRecord,
      wallet_balance: finalBalance,
      message:
        providerRes.status === 'success'
          ? `${plan.name} delivered to ${phone}.`
          : providerRes.status === 'pending'
          ? 'Your order is processing with the network provider. Please refresh status shortly.'
          : `Delivery failed and ₦${amount.toLocaleString('en-NG')} was refunded to your wallet.`
    });
  } catch (err) {
    if (debited && !txRecord) {
      await db.creditWalletAtomic({
        user_id: req.user.id,
        amount: req.body?.amount || 0,
        reference: generateReference('RF'),
        description: 'Automatic rollback refund'
      }).catch(() => {});
    }
    next(err);
  }
});

router.post('/airtime', requireAuth, async (req, res, next) => {
  const db = await getDb();
  try {
    const input = parseOrThrow(buyAirtimeSchema, req.body);
    const phone = normalizeNigerianPhone(input.phone);
    if (!phone) {
      return res.status(400).json({ error: 'Enter a valid 11-digit Nigerian phone number.' });
    }

    const provider = getVtuProvider();
    if (!provider) {
      throw vtuNotConfiguredError();
    }

    const rate = await db.findAirtimeRate(input.network);
    if (!rate || !rate.is_active) {
      return res.status(400).json({ error: `${input.network} airtime is currently unavailable.` });
    }
    if (input.amount < rate.min_amount || input.amount > rate.max_amount) {
      return res.status(400).json({
        error: `Amount for ${input.network} must be between ₦${rate.min_amount.toLocaleString('en-NG')} and ₦${rate.max_amount.toLocaleString('en-NG')}.`
      });
    }

    const faceAmount = roundMoney(input.amount);
    const payableAmount = roundMoney(faceAmount * (1 - rate.discount_percent / 100));
    const cost = roundMoney(faceAmount * (rate.provider_cost_percent / 100));
    const profit = roundMoney(payableAmount - cost);
    const reference = generateReference('AIR');

    const wallet = await db.debitWalletAtomic({
      user_id: req.user.id,
      amount: payableAmount,
      reference,
      description: `${input.network} ₦${faceAmount} Airtime to ${phone}`
    });

    let txRecord = await db.createTransaction({
      reference,
      user_id: req.user.id,
      type: 'airtime',
      network: input.network,
      recipient: phone,
      title: `${input.network} Airtime ₦${faceAmount.toLocaleString('en-NG')}`,
      face_amount: faceAmount,
      amount: payableAmount,
      cost_price: cost,
      profit,
      status: 'processing',
      provider: provider.name,
      meta: { discount_percent: rate.discount_percent }
    });

    let providerRes;
    try {
      providerRes = await provider.purchaseAirtime({
        network: input.network,
        phone,
        amount: faceAmount,
        reference
      });
    } catch (providerErr) {
      providerRes = { status: 'pending', reference: null, message: `Network timeout: ${providerErr.message}` };
    }

    txRecord = await db.updateTransaction(txRecord.id, {
      status: providerRes.status,
      provider_reference: providerRes.reference || providerRes.request_id || null,
      provider_message: providerRes.message,
      ...(providerRes.status === 'failed' ? { profit: 0 } : {})
    });

    let finalBalance = wallet.balance_after;
    if (providerRes.status === 'failed') {
      const refund = await db.creditWalletAtomic({
        user_id: req.user.id,
        amount: payableAmount,
        reference: `${reference}-RF`,
        description: `Refund: failed ${input.network} airtime to ${phone}`
      });
      finalBalance = refund.balance_after;
      await notifyUser({
        user_id: req.user.id,
        title: 'Airtime Purchase Failed & Refunded',
        message: `${input.network} ₦${faceAmount.toLocaleString('en-NG')} airtime to ${phone} failed. ₦${payableAmount.toLocaleString('en-NG')} refunded.`,
        kind: 'warning'
      });
    } else if (providerRes.status === 'success') {
      await maybeAwardReferralBonus(db, req.user);
      await notifyUser({
        user_id: req.user.id,
        title: 'Airtime Delivered!',
        message: `${input.network} ₦${faceAmount.toLocaleString('en-NG')} airtime sent to ${phone}.`,
        kind: 'success'
      });
    }

    res.status(providerRes.status === 'failed' ? 502 : 200).json({
      transaction: txRecord,
      wallet_balance: finalBalance,
      message:
        providerRes.status === 'success'
          ? `${input.network} ₦${faceAmount.toLocaleString('en-NG')} airtime sent to ${phone}.`
          : providerRes.status === 'pending'
          ? 'Airtime order is processing with the provider.'
          : `Delivery failed and ₦${payableAmount.toLocaleString('en-NG')} was refunded.`
    });
  } catch (err) {
    next(err);
  }
});

router.get('/transactions', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const type = req.query.type ? String(req.query.type) : null;
    const status = req.query.status ? String(req.query.status) : null;
    const search = req.query.search ? String(req.query.search) : '';
    const limit = Math.min(Number(req.query.limit || 50), 200);
    const items = await db.listTransactions({ user_id: req.user.id, type, status, search, limit });
    res.json({ transactions: items.map(({ cost_price, profit, ...t }) => t) });
  } catch (err) {
    next(err);
  }
});

router.get('/transactions/:reference', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const tx = await db.findTransactionByReference(req.params.reference);
    if (!tx || (tx.user_id !== req.user.id && req.user.role !== 'admin')) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }
    const { cost_price, profit, ...safe } = tx;
    res.json({ transaction: req.user.role === 'admin' ? tx : safe });
  } catch (err) {
    next(err);
  }
});

export default router;
