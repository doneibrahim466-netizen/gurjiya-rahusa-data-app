const NETWORK_PREFIXES = {
  MTN: [
    '07025', '07026', '0703', '0704', '0706', '0707',
    '0803', '0806', '0810', '0813', '0814', '0816',
    '0903', '0906', '0913', '0916'
  ],
  AIRTEL: [
    '0701', '0708', '0802', '0808', '0812',
    '0901', '0902', '0904', '0907', '0911', '0912'
  ],
  GLO: [
    '0705', '0805', '0807', '0811', '0815', '0905', '0915'
  ],
  '9MOBILE': [
    '0809', '0817', '0818', '0908', '0909'
  ]
};

export function normalizeNigerianPhone(raw) {
  if (!raw) return null;
  let cleaned = String(raw).replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+234')) {
    cleaned = '0' + cleaned.slice(4);
  } else if (cleaned.startsWith('234') && cleaned.length === 13) {
    cleaned = '0' + cleaned.slice(3);
  }
  if (!/^0[789][01]\d{8}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function detectNetwork(phone) {
  const normalized = normalizeNigerianPhone(phone);
  if (!normalized) return null;
  for (const [network, prefixes] of Object.entries(NETWORK_PREFIXES)) {
    if (prefixes.some((p) => normalized.startsWith(p))) {
      return network;
    }
  }
  return null;
}

export const SUPPORTED_NETWORKS = ['MTN', 'AIRTEL', 'GLO', '9MOBILE'];
