import dotenv from 'dotenv';
import crypto from 'node:crypto';
import path from 'node:path';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

// Require an explicit JWT secret in production; generate a process-local random secret in dev if unset
let jwtSecret = process.env.JWT_SECRET?.trim();
if (!jwtSecret || jwtSecret === 'change-this-to-a-long-random-secret-in-production') {
  if (isProduction) {
    console.warn('[SECURITY] JWT_SECRET is missing or using placeholder in production! Generating an ephemeral secret. Set JWT_SECRET in your environment for persistent sessions.');
  }
  jwtSecret = crypto.randomBytes(48).toString('hex');
}

const rootDir = path.resolve(import.meta.dirname, '..');

export const config = {
  isProduction,
  port: Number(process.env.PORT || 3000),
  appUrl: process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`,
  rootDir,
  jwtSecret,
  cookieName: 'gra_session',

  // Database selection: automatically uses Supabase when both keys are provided
  sqlitePath: path.resolve(rootDir, process.env.SQLITE_PATH || './data/gurjiya.db'),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseServiceKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  get dbMode() {
    return this.supabaseUrl && this.supabaseServiceKey ? 'supabase' : 'sqlite';
  },

  // Initial admin bootstrap (server-only)
  adminBootstrap: {
    name: (process.env.ADMIN_NAME || 'Gurjiya Admin').trim(),
    email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    phone: (process.env.ADMIN_PHONE || '08000000000').trim(),
    password: process.env.ADMIN_PASSWORD || ''
  },

  // VTU API Providers (server-only)
  vtu: {
    provider: (process.env.VTU_PROVIDER || '').trim().toLowerCase(),
    vtpass: {
      baseUrl: (process.env.VTPASS_BASE_URL || 'https://sandbox.vtpass.com/api').replace(/\/$/, ''),
      apiKey: (process.env.VTPASS_API_KEY || '').trim(),
      publicKey: (process.env.VTPASS_PUBLIC_KEY || '').trim(),
      secretKey: (process.env.VTPASS_SECRET_KEY || '').trim()
    },
    clubkonnect: {
      baseUrl: (process.env.CLUBKONNECT_BASE_URL || 'https://www.nellobytesystems.com').replace(/\/$/, ''),
      userId: (process.env.CLUBKONNECT_USER_ID || '').trim(),
      apiKey: (process.env.CLUBKONNECT_API_KEY || '').trim()
    },
    vtuagent: {
      baseUrl: (process.env.VTUAGENT_BASE_URL || 'https://api.vtuagent.com').replace(/\/$/, ''),
      apiKey: (process.env.VTUAGENT_API_KEY || '').trim()
    }
  },

  // Payment Gateways (server-only)
  payments: {
    paystack: {
      secretKey: (process.env.PAYSTACK_SECRET_KEY || '').trim(),
      publicKey: (process.env.PAYSTACK_PUBLIC_KEY || '').trim()
    },
    monnify: {
      baseUrl: (process.env.MONNIFY_BASE_URL || 'https://sandbox.monnify.com').replace(/\/$/, ''),
      apiKey: (process.env.MONNIFY_API_KEY || '').trim(),
      secretKey: (process.env.MONNIFY_SECRET_KEY || '').trim(),
      contractCode: (process.env.MONNIFY_CONTRACT_CODE || '').trim()
    }
  },

  // Default seed settings (editable later by admin in DB)
  defaults: {
    bankName: process.env.BANK_NAME || 'Configure Bank Name in Admin Settings',
    bankAccountName: process.env.BANK_ACCOUNT_NAME || 'GURJIYA RAHUSA DATA SERVICES',
    bankAccountNumber: process.env.BANK_ACCOUNT_NUMBER || '',
    supportWhatsapp: process.env.SUPPORT_WHATSAPP || '2348000000000',
    supportPhone: process.env.SUPPORT_PHONE || '08000000000',
    supportEmail: process.env.SUPPORT_EMAIL || 'support@gurjiyarahusa.ng',
    referralBonusNgn: String(Number(process.env.REFERRAL_BONUS_NGN || 100)),
    announcement: 'Fast, reliable & affordable MTN, Airtel, Glo, and 9mobile data & airtime across Nigeria.'
  },

  email: {
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    from: (process.env.EMAIL_FROM || 'no-reply@gurjiyarahusa.ng').trim()
  }
};

export function getIntegrationStatus() {
  const vtuProvider = config.vtu.provider;
  const vtpassConfigured = Boolean(
    config.vtu.vtpass.apiKey && (config.vtu.vtpass.secretKey || config.vtu.vtpass.publicKey)
  );
  const clubkonnectConfigured = Boolean(
    config.vtu.clubkonnect.userId && config.vtu.clubkonnect.apiKey
  );
  const vtuagentConfigured = Boolean(config.vtu.vtuagent.apiKey);
  const vtuConfigured =
    (vtuProvider === 'vtpass' && vtpassConfigured) ||
    (vtuProvider === 'clubkonnect' && clubkonnectConfigured) ||
    (vtuProvider === 'vtuagent' && vtuagentConfigured);

  return {
    dbMode: config.dbMode,
    vtuProvider: vtuProvider || 'unconfigured',
    vtuConfigured,
    vtuSandbox: vtuProvider === 'vtpass' && config.vtu.vtpass.baseUrl.includes('sandbox'),
    paystackConfigured: Boolean(config.payments.paystack.secretKey),
    monnifyConfigured: Boolean(
      config.payments.monnify.apiKey &&
        config.payments.monnify.secretKey &&
        config.payments.monnify.contractCode
    ),
    emailConfigured: Boolean(config.email.resendApiKey)
  };
}
