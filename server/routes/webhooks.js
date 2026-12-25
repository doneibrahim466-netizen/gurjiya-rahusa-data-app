import express from 'express';
import { getDb } from '../db/index.js';
import { roundMoney } from '../utils/crypto.js';
import { verifyPaystackWebhook } from '../services/payments/paystack.js';
import { notifyUser } from '../services/notifications.js';

const router = express.Router();

// Must receive raw Buffer body (configured in server/index.js before express.json)
router.post('/paystack', async (req, res, next) => {
  try {
    const signature = req.headers['x-paystack-signature'];
    const rawBody = req.body;
    if (!verifyPaystackWebhook(rawBody, signature)) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const event = JSON.parse(rawBody.toString('utf8'));
    if (event?.event === 'charge.success' && event.data?.reference) {
      const data = event.data;
      const db = await getDb();
      const payment = await db.findPaymentByReference(data.reference);
      if (payment && payment.status === 'pending') {
        const paidNgn = roundMoney(Number(data.amount || 0) / 100);
        if (data.currency === 'NGN' && paidNgn + 0.01 >= payment.amount) {
          const result = await db.approvePaymentAtomic({
            payment_id: payment.id,
            gateway_reference: String(data.id || data.reference),
            gateway_response: { event: event.event, channel: data.channel, paid_at: data.paid_at },
            description: `Paystack webhook wallet funding (${data.channel || 'online'})`
          });
          if (!result.alreadyApproved) {
            await notifyUser({
              user_id: payment.user_id,
              title: 'Wallet Funded via Paystack',
              message: `₦${payment.net_amount.toLocaleString('en-NG')} has been added to your wallet.`,
              kind: 'success'
            });
          }
        }
      }
    }

    res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
});

export default router;
