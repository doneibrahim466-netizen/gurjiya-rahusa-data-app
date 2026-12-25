import { config } from '../../config.js';
import { generateVtpassRequestId } from '../../utils/crypto.js';

const VTPASS_AIRTIME_SERVICE = {
  MTN: 'mtn',
  AIRTEL: 'airtel',
  GLO: 'glo',
  '9MOBILE': 'etisalat'
};

const VTPASS_DATA_SERVICE = {
  MTN: 'mtn-data',
  AIRTEL: 'airtel-data',
  GLO: 'glo-data',
  '9MOBILE': 'etisalat-data'
};

function authHeaders({ write = false } = {}) {
  const { apiKey, publicKey, secretKey } = config.vtu.vtpass;
  const headers = {
    'Content-Type': 'application/json',
    'api-key': apiKey
  };
  if (write) {
    headers['secret-key'] = secretKey;
  } else {
    headers['public-key'] = publicKey || '';
    if (!publicKey && secretKey) headers['secret-key'] = secretKey;
  }
  return headers;
}

function mapVtpassCode(json) {
  const code = String(json?.code || '');
  const txStatus = String(json?.content?.transactions?.status || '').toLowerCase();
  const message = json?.response_description || json?.content?.transactions?.product_name || 'Provider response received';
  const ref = json?.requestId || json?.content?.transactions?.transactionId || null;

  if (code === '000' && (txStatus === 'delivered' || txStatus === 'successful' || !txStatus)) {
    return { status: 'success', reference: ref, message, raw: json };
  }
  if (code === '099' || txStatus === 'pending' || txStatus === 'initiated') {
    return { status: 'pending', reference: ref, message, raw: json };
  }
  return { status: 'failed', reference: ref, message, raw: json };
}

export const vtpassProvider = {
  name: 'vtpass',

  isConfigured() {
    const { apiKey, secretKey } = config.vtu.vtpass;
    return Boolean(apiKey && secretKey);
  },

  async purchaseData({ network, phone, plan, reference }) {
    const serviceID = VTPASS_DATA_SERVICE[network];
    if (!serviceID) throw new Error(`Unsupported VTpass network: ${network}`);
    const request_id = generateVtpassRequestId();
    const res = await fetch(`${config.vtu.vtpass.baseUrl}/pay`, {
      method: 'POST',
      headers: authHeaders({ write: true }),
      body: JSON.stringify({
        request_id,
        serviceID,
        billersCode: phone,
        variation_code: plan.provider_code,
        amount: plan.selling_price,
        phone
      }),
      signal: AbortSignal.timeout(25000)
    });
    const json = await res.json().catch(() => ({}));
    return { ...mapVtpassCode(json), request_id: request_id || reference };
  },

  async purchaseAirtime({ network, phone, amount, reference }) {
    const serviceID = VTPASS_AIRTIME_SERVICE[network];
    if (!serviceID) throw new Error(`Unsupported VTpass network: ${network}`);
    const request_id = generateVtpassRequestId();
    const res = await fetch(`${config.vtu.vtpass.baseUrl}/pay`, {
      method: 'POST',
      headers: authHeaders({ write: true }),
      body: JSON.stringify({
        request_id,
        serviceID,
        amount,
        phone
      }),
      signal: AbortSignal.timeout(25000)
    });
    const json = await res.json().catch(() => ({}));
    return { ...mapVtpassCode(json), request_id: request_id || reference };
  },

  async requery(request_id) {
    const res = await fetch(`${config.vtu.vtpass.baseUrl}/requery`, {
      method: 'POST',
      headers: authHeaders({ write: true }),
      body: JSON.stringify({ request_id }),
      signal: AbortSignal.timeout(15000)
    });
    const json = await res.json().catch(() => ({}));
    return mapVtpassCode(json);
  },

  async getBalance() {
    const res = await fetch(`${config.vtu.vtpass.baseUrl}/balance`, {
      method: 'GET',
      headers: authHeaders({ write: false }),
      signal: AbortSignal.timeout(10000)
    });
    const json = await res.json().catch(() => ({}));
    return json?.contents?.balance ?? null;
  }
};
