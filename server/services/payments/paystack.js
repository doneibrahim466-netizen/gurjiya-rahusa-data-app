import { config } from '../../config.js';
import { roundMoney, verifyHmacSha512 } from '../../utils/crypto.js';

export function isPaystackConfigured() {
  return Boolean(config.payments.paystack.secretKey);
}

export async function initializePaystackTransaction({ email, amountNgn, reference, callbackUrl, metadata = {} }) {
  if (!isPaystackConfigured()) {
    const err = new Error(
      'Paystack online checkout is not configured yet. Please set PAYSTACK_SECRET_KEY on the server or use the Bank Transfer option to fund your wallet.'
    );
    err.statusCode = 503;
    err.code = 'PAYSTACK_NOT_CONFIGURED';
    throw err;
  }

  const amountKobo = Math.round(roundMoney(amountNgn) * 100);
  const res = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.payments.paystack.secretKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email,
      amount: amountKobo,
      currency: 'NGN',
      reference,
      callback_url: callbackUrl,
      metadata
    }),
    signal: AbortSignal.timeout(15000)
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.status || !json.data?.authorization_url) {
    const err = new Error(json.message || 'Unable to initialize Paystack checkout.');
    err.statusCode = 502;
    throw err;
  }
  return json.data;
}

export async function verifyPaystackTransaction(reference) {
  if (!isPaystackConfigured()) {
    const err = new Error('Paystack is not configured on this server.');
    err.statusCode = 503;
    err.code = 'PAYSTACK_NOT_CONFIGURED';
    throw err;
  }

  const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${config.payments.paystack.secretKey}`
    },
    signal: AbortSignal.timeout(15000)
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.status || !json.data) {
    const err = new Error(json.message || 'Unable to verify Paystack transaction.');
    err.statusCode = 502;
    throw err;
  }
  return json.data;
}

export function verifyPaystackWebhook(rawBody, signatureHeader) {
  if (!isPaystackConfigured()) return false;
  return verifyHmacSha512(rawBody, signatureHeader, config.payments.paystack.secretKey);
}
