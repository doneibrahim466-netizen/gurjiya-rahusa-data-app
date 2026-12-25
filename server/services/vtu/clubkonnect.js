import { config } from '../../config.js';

const NETWORK_CODES = {
  MTN: '01',
  GLO: '02',
  '9MOBILE': '03',
  AIRTEL: '04'
};

function mapClubStatus(json) {
  const status = String(json?.status || json?.statuscode || '').toUpperCase();
  const ref = json?.orderid || json?.requestid || null;
  const message = json?.status || json?.remark || 'Provider response received';

  if (status.includes('ORDER_COMPLETED') || status === '200' || status === '100') {
    return { status: 'success', reference: ref, message, raw: json };
  }
  if (status.includes('RECEIVED') || status.includes('PENDING') || status.includes('PROCESS')) {
    return { status: 'pending', reference: ref, message, raw: json };
  }
  return { status: 'failed', reference: ref, message, raw: json };
}

export const clubkonnectProvider = {
  name: 'clubkonnect',

  isConfigured() {
    const { userId, apiKey } = config.vtu.clubkonnect;
    return Boolean(userId && apiKey);
  },

  async purchaseData({ network, phone, plan, reference }) {
    const mobileNetwork = NETWORK_CODES[network];
    if (!mobileNetwork) throw new Error(`Unsupported Clubkonnect network: ${network}`);
    const { baseUrl, userId, apiKey } = config.vtu.clubkonnect;
    const url = new URL(`${baseUrl}/APIDatabundleV1.asp`);
    url.searchParams.set('UserID', userId);
    url.searchParams.set('APIKey', apiKey);
    url.searchParams.set('MobileNetwork', mobileNetwork);
    url.searchParams.set('DataPlan', plan.provider_code);
    url.searchParams.set('MobileNumber', phone);
    url.searchParams.set('RequestID', reference);
    const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
    const json = await res.json().catch(() => ({}));
    return { ...mapClubStatus(json), request_id: reference };
  },

  async purchaseAirtime({ network, phone, amount, reference }) {
    const mobileNetwork = NETWORK_CODES[network];
    if (!mobileNetwork) throw new Error(`Unsupported Clubkonnect network: ${network}`);
    const { baseUrl, userId, apiKey } = config.vtu.clubkonnect;
    const url = new URL(`${baseUrl}/APIAirtimeV1.asp`);
    url.searchParams.set('UserID', userId);
    url.searchParams.set('APIKey', apiKey);
    url.searchParams.set('MobileNetwork', mobileNetwork);
    url.searchParams.set('Amount', String(amount));
    url.searchParams.set('MobileNumber', phone);
    url.searchParams.set('RequestID', reference);
    const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
    const json = await res.json().catch(() => ({}));
    return { ...mapClubStatus(json), request_id: reference };
  },

  async requery(orderId) {
    const { baseUrl, userId, apiKey } = config.vtu.clubkonnect;
    const url = new URL(`${baseUrl}/APIQueryV1.asp`);
    url.searchParams.set('UserID', userId);
    url.searchParams.set('APIKey', apiKey);
    url.searchParams.set('OrderID', orderId);
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const json = await res.json().catch(() => ({}));
    return mapClubStatus(json);
  },

  async getBalance() {
    const { baseUrl, userId, apiKey } = config.vtu.clubkonnect;
    const url = new URL(`${baseUrl}/APIWalletBalanceV1.asp`);
    url.searchParams.set('UserID', userId);
    url.searchParams.set('APIKey', apiKey);
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const json = await res.json().catch(() => ({}));
    return json?.balance ?? null;
  }
};
