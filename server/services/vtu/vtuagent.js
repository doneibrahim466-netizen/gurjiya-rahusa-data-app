import { config } from '../../config.js';

const NETWORK_CODES = {
  MTN: 'mtn',
  AIRTEL: 'airtel',
  GLO: 'glo',
  '9MOBILE': 'etisalat'
};

function apiBase() {
  // Accept either https://api.vtuagent.com or https://api.vtuagent.com/v1
  return config.vtu.vtuagent.baseUrl.replace(/\/v1$/, '');
}

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.vtu.vtuagent.apiKey}`
  };
}

// VTUAgent: 200 successful, 202 pending, 424 failed (wallet refunded),
// 400 error (bad payload / insufficient balance / duplicate request_ref,
// wallet not debited), 401 bad key, 500 error (wallet rolled back).
// Only 200 is success; pending stays pending; everything else is failed
// so the route refunds the customer's wallet. Never fake success.
function mapVtuAgentStatus(httpStatus, json) {
  const bodyStatus = String(json?.status || '').toLowerCase();
  const message =
    json?.message || json?.error || 'Provider response received';
  const reference = json?.platform_reference || json?.reference || null;

  if (httpStatus === 200 && (bodyStatus === 'successful' || bodyStatus === 'success')) {
    return { status: 'success', reference, message, raw: json };
  }
  if (httpStatus === 202 || bodyStatus === 'pending') {
    return { status: 'pending', reference, message, raw: json };
  }
  return { status: 'failed', reference, message, raw: json };
}

async function postJson(path, body, timeoutMs = 30000) {
  const res = await fetch(`${apiBase()}${path}`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const json = await res.json().catch(() => ({}));
  return mapVtuAgentStatus(res.status, json);
}

export const vtuagentProvider = {
  name: 'vtuagent',

  isConfigured() {
    return Boolean(config.vtu.vtuagent.apiKey);
  },

  async purchaseData({ network, phone, plan, reference }) {
    if (!NETWORK_CODES[network]) throw new Error(`Unsupported VTUAgent network: ${network}`);
    if (!plan.provider_code) throw new Error('Data plan has no VTUAgent plan_id in provider_code');
    // plan.provider_code (set in Admin Dashboard -> Data Prices) must be the
    // plan_id returned by GET /v1/data/plans for this VTUAgent account.
    const result = await postJson('/v1/data/purchase', {
      plan_id: plan.provider_code,
      phone,
      request_ref: String(reference).slice(0, 50)
    });
    return { ...result, request_id: reference };
  },

  async purchaseAirtime({ network, phone, amount, reference }) {
    const networkCode = NETWORK_CODES[network];
    if (!networkCode) throw new Error(`Unsupported VTUAgent network: ${network}`);
    const result = await postJson('/v1/airtime/purchase', {
      network: networkCode,
      phone,
      amount,
      request_ref: String(reference).slice(0, 50)
    });
    return { ...result, request_id: reference };
  },

  async requery(requestRef) {
    return postJson(
      '/v1/transaction/status',
      { request_ref: String(requestRef).slice(0, 50) },
      15000
    );
  },

  async listDataPlans() {
    let res;
    try {
      res = await fetch(`${apiBase()}/v1/data/plans`, {
        method: 'GET',
        headers: authHeaders(),
        signal: AbortSignal.timeout(30000)
      });
    } catch (err) {
      throw new Error(`Could not reach VTUAgent to fetch data plans: ${err?.message || err}`);
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        `VTUAgent data plans request failed (${res.status}): ${json?.message || json?.error || 'unknown provider error'}`
      );
    }
    // Documented shape is { status, message, data: [...] }; tolerate
    // { data: { plans: [...] } } / { plans: [...] } / bare array too.
    if (Array.isArray(json?.data)) return json.data;
    if (Array.isArray(json?.data?.plans)) return json.data.plans;
    if (Array.isArray(json?.plans)) return json.plans;
    if (Array.isArray(json)) return json;
    return [];
  },

  async getBalance() {
    const res = await fetch(`${apiBase()}/v1/balance`, {
      method: 'GET',
      headers: authHeaders(),
      signal: AbortSignal.timeout(10000)
    });
    const json = await res.json().catch(() => ({}));
    const balance = json?.data?.balance;
    return balance === undefined || balance === null ? null : Number(balance);
  }
};
