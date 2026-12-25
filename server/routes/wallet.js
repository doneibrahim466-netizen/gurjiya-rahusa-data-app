import express from 'express';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { generateReference, roundMoney } from '../utils/crypto.js';
import { parseOrThrow, initPaystackSchema, bankTransferSchema } from '../utils/validators.js';
import { initializePaystackTransaction, verifyPaystackTransaction, isPaystackConfigured } from '../services/payments/paystack.js';
import { notifyUser } from '../services/notifications.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const [ledger, payments, settings] = await Promise.all([
      db.listWalletLedger(req.user.id, 60),
      db.listPayments({ user_id: req.user.id, limit: 40 }),
      db.getSettings()
    ]);
    res.json({
      balance: req.user.wallet_balance,
      ledger,
      payments,
      paystack_configured: isPaystackConfigured(),
      bank_details: {
        bank_name: settings.bank_name || '',
        bank_account_name: settings.bank_account_name || '',
        bank_account_number: settings.bank_account_number || ''
      }
    });
  } catch (err) {
    next(err);
  }
});

// Real Paystack initialization (never fakes checkout)
router.post('/paystack/initialize', requireAuth, async (req, res, next) => {
  try {
    const input = parseOrThrow(initPaystackSchema, req.body);
    const amount = roundMoney(input.amount);
    const reference = generateReference('PAY');
    const db = await getDb();

    const callbackUrl = `${config.appUrl}/#/wallet?reference=${encodeURIComponent(reference)}`;
    const paystackData = await initializePaystackTransaction({
      email: req.user.email,
      amountNgn: amount,
      reference,
      callbackUrl,
      metadata: { user_id: req.user.id, full_name: req.user.full_name }
    });

    const payment = await db.createPayment({
      reference,
      user_id: req.user.id,
      method: 'paystack',
      amount,
      fee: 0,
      net_amount: amount,
      status: 'pending',
      gateway_reference: paystackData.access_code || reference,
      gateway_response: { authorization_url: paystackData.authorization_url }
    });

    res.status(201).json({
      payment,
      authorization_url: paystackData.authorization_url,
      reference
    });
  } catch (err) {
    next(err);
  }
});

// Server-side Paystack verification (idempotent, verifies amount + currency === NGN)
router.get('/paystack/verify/:reference', requireAuth, async (req, res, next) => {
  try {
    const reference = String(req.params.reference || '').trim();
    const db = await getDb();
    const payment = await db.findPaymentByReference(reference);
    if (!payment || payment.user_id !== req.user.id) {
      return res.status(404).json({ error: 'Payment record not found.' });
    }
    if (payment.status === 'approved') {
      const freshUser = await db.findUserById(req.user.id);
      return res.json({ status: 'approved', payment, wallet_balance: freshUser.wallet_balance, message: 'Payment already confirmed.' });
    }

    const verified = await verifyPaystackTransaction(reference);
    if (verified.status !== 'success') {
      return res.json({
        status: verified.status || 'pending',
        message: `Paystack reports payment status: ${verified.status || 'pending'}. Your wallet has not been credited.`
      });
    }

    const paidNgn = roundMoney(Number(verified.amount || 0) / 100);
    if (verified.currency !== 'NGN' || paidNgn + 0.01 < payment.amount) {
      return res.status(400).json({ error: 'Verified payment currency or amount does not match this order.' });
    }

    const approved = await db.approvePaymentAtomic({
      payment_id: payment.id,
      gateway_reference: String(verified.id || reference),
      gateway_response: { status: verified.status, channel: verified.channel, paid_at: verified.paid_at },
      description: `Paystack wallet funding (${verified.channel || 'online'})`
    });

    if (!approved.alreadyApproved) {
      await notifyUser({
        user_id: req.user.id,
        title: 'Wallet Funded Successfully',
        message: `₦${payment.net_amount.toLocaleString('en-NG')} has been credited to your wallet via Paystack.`,
        kind: 'success'
      });
    }

    res.json({
      status: 'approved',
      payment: approved.payment,
      wallet_balance: approved.balance_after ?? (await db.findUserById(req.user.id)).wallet_balance,
      message: `₦${payment.net_amount.toLocaleString('en-NG')} credited to your wallet.`
    });
  } catch (err) {
    next(err);
  }
});

// Manual bank transfer submission — strictly creates PENDING record for admin verification
router.post('/bank-transfer', requireAuth, async (req, res, next) => {
  try {
    const input = parseOrThrow(bankTransferSchema, req.body);
    const db = await getDb();
    const reference = input.reference?.trim() || generateReference('TRF');
    const amount = roundMoney(input.amount);

    const existing = await db.findPaymentByReference(reference);
    if (existing) {
      return res.status(409).json({ error: 'A transfer with this reference has already been submitted.' });
    }

    const payment = await db.createPayment({
      reference,
      user_id: req.user.id,
      method: 'bank_transfer',
      amount,
      fee: 0,
      net_amount: amount,
      status: 'pending',
      sender_name: input.sender_name,
      sender_bank: input.sender_bank,
      proof_note: input.proof_note || null
    });

    await notifyUser({
      user_id: req.user.id,
      title: 'Bank Transfer Submitted',
      message: `Your ₦${amount.toLocaleString('en-NG')} transfer (${reference}) is awaiting admin verification. Your wallet will be credited immediately once confirmed.`,
      kind: 'info'
    });

    res.status(201).json({
      payment,
      message: 'Transfer submitted for verification! Your wallet will be credited once our team confirms receipt.'
    });
  } catch (err) {
    next(err);
  }
});

export default router;
