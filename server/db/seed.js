import { config } from '../config.js';

export const SEED_DATA_PLANS = [
  // MTN Data Plans
  { network: 'MTN', plan_type: 'SME', name: 'MTN SME 500MB', size_label: '500MB', validity: '30 Days', cost_price: 140, selling_price: 165, provider_code: 'mtn-sme-500mb', is_popular: false, sort_order: 1 },
  { network: 'MTN', plan_type: 'SME', name: 'MTN SME 1GB', size_label: '1GB', validity: '30 Days', cost_price: 265, selling_price: 295, provider_code: 'mtn-sme-1gb', is_popular: true, sort_order: 2 },
  { network: 'MTN', plan_type: 'SME', name: 'MTN SME 2GB', size_label: '2GB', validity: '30 Days', cost_price: 530, selling_price: 585, provider_code: 'mtn-sme-2gb', is_popular: true, sort_order: 3 },
  { network: 'MTN', plan_type: 'SME', name: 'MTN SME 3GB', size_label: '3GB', validity: '30 Days', cost_price: 795, selling_price: 875, provider_code: 'mtn-sme-3gb', is_popular: false, sort_order: 4 },
  { network: 'MTN', plan_type: 'SME', name: 'MTN SME 5GB', size_label: '5GB', validity: '30 Days', cost_price: 1325, selling_price: 1450, provider_code: 'mtn-sme-5gb', is_popular: true, sort_order: 5 },
  { network: 'MTN', plan_type: 'CORPORATE', name: 'MTN CG 10GB', size_label: '10GB', validity: '30 Days', cost_price: 2650, selling_price: 2890, provider_code: 'mtn-cg-10gb', is_popular: false, sort_order: 6 },
  { network: 'MTN', plan_type: 'GIFTING', name: 'MTN Direct 1.5GB', size_label: '1.5GB', validity: '30 Days', cost_price: 1120, selling_price: 1180, provider_code: 'mtn-10mb-1000', is_popular: false, sort_order: 7 },
  { network: 'MTN', plan_type: 'AWOOF', name: 'MTN Daily 1GB Awoof', size_label: '1GB', validity: '1 Day', cost_price: 340, selling_price: 380, provider_code: 'mtn-1gb-daily', is_popular: false, sort_order: 8 },

  // Airtel Data Plans
  { network: 'AIRTEL', plan_type: 'CORPORATE', name: 'Airtel CG 500MB', size_label: '500MB', validity: '30 Days', cost_price: 145, selling_price: 170, provider_code: 'airt-cg-500mb', is_popular: false, sort_order: 1 },
  { network: 'AIRTEL', plan_type: 'CORPORATE', name: 'Airtel CG 1GB', size_label: '1GB', validity: '30 Days', cost_price: 280, selling_price: 315, provider_code: 'airt-cg-1gb', is_popular: true, sort_order: 2 },
  { network: 'AIRTEL', plan_type: 'CORPORATE', name: 'Airtel CG 2GB', size_label: '2GB', validity: '30 Days', cost_price: 560, selling_price: 625, provider_code: 'airt-cg-2gb', is_popular: true, sort_order: 3 },
  { network: 'AIRTEL', plan_type: 'CORPORATE', name: 'Airtel CG 5GB', size_label: '5GB', validity: '30 Days', cost_price: 1400, selling_price: 1550, provider_code: 'airt-cg-5gb', is_popular: false, sort_order: 4 },
  { network: 'AIRTEL', plan_type: 'GIFTING', name: 'Airtel Direct 3GB', size_label: '3GB', validity: '30 Days', cost_price: 1450, selling_price: 1520, provider_code: 'airt-1500', is_popular: false, sort_order: 5 },
  { network: 'AIRTEL', plan_type: 'CORPORATE', name: 'Airtel CG 10GB', size_label: '10GB', validity: '30 Days', cost_price: 2780, selling_price: 3050, provider_code: 'airt-cg-10gb', is_popular: true, sort_order: 6 },

  // Glo Data Plans
  { network: 'GLO', plan_type: 'CORPORATE', name: 'Glo CG 500MB', size_label: '500MB', validity: '30 Days', cost_price: 135, selling_price: 160, provider_code: 'glo-cg-500mb', is_popular: false, sort_order: 1 },
  { network: 'GLO', plan_type: 'CORPORATE', name: 'Glo CG 1GB', size_label: '1GB', validity: '30 Days', cost_price: 255, selling_price: 285, provider_code: 'glo-cg-1gb', is_popular: true, sort_order: 2 },
  { network: 'GLO', plan_type: 'CORPORATE', name: 'Glo CG 2GB', size_label: '2GB', validity: '30 Days', cost_price: 510, selling_price: 565, provider_code: 'glo-cg-2gb', is_popular: false, sort_order: 3 },
  { network: 'GLO', plan_type: 'CORPORATE', name: 'Glo CG 3GB', size_label: '3GB', validity: '30 Days', cost_price: 765, selling_price: 845, provider_code: 'glo-cg-3gb', is_popular: true, sort_order: 4 },
  { network: 'GLO', plan_type: 'CORPORATE', name: 'Glo CG 5GB', size_label: '5GB', validity: '30 Days', cost_price: 1275, selling_price: 1390, provider_code: 'glo-cg-5gb', is_popular: false, sort_order: 5 },
  { network: 'GLO', plan_type: 'GIFTING', name: 'Glo Direct 7.5GB', size_label: '7.5GB', validity: '30 Days', cost_price: 1920, selling_price: 2050, provider_code: 'glo2000', is_popular: false, sort_order: 6 },

  // 9mobile Data Plans
  { network: '9MOBILE', plan_type: 'SME', name: '9mobile SME 1GB', size_label: '1GB', validity: '30 Days', cost_price: 220, selling_price: 260, provider_code: '9mob-sme-1gb', is_popular: true, sort_order: 1 },
  { network: '9MOBILE', plan_type: 'SME', name: '9mobile SME 2GB', size_label: '2GB', validity: '30 Days', cost_price: 440, selling_price: 510, provider_code: '9mob-sme-2gb', is_popular: false, sort_order: 2 },
  { network: '9MOBILE', plan_type: 'SME', name: '9mobile SME 5GB', size_label: '5GB', validity: '30 Days', cost_price: 1100, selling_price: 1250, provider_code: '9mob-sme-5gb', is_popular: true, sort_order: 3 },
  { network: '9MOBILE', plan_type: 'GIFTING', name: '9mobile Direct 1.5GB', size_label: '1.5GB', validity: '30 Days', cost_price: 940, selling_price: 1000, provider_code: 'eti-1000', is_popular: false, sort_order: 4 }
];

export const SEED_AIRTIME_RATES = [
  { network: 'MTN', discount_percent: 2.0, provider_cost_percent: 97.0, min_amount: 50, max_amount: 50000, is_active: true },
  { network: 'AIRTEL', discount_percent: 2.0, provider_cost_percent: 97.0, min_amount: 50, max_amount: 50000, is_active: true },
  { network: 'GLO', discount_percent: 3.0, provider_cost_percent: 95.5, min_amount: 50, max_amount: 50000, is_active: true },
  { network: '9MOBILE', discount_percent: 2.5, provider_cost_percent: 96.0, min_amount: 50, max_amount: 50000, is_active: true }
];

export const SEED_OFFERS = [
  {
    title: 'MTN 1GB SME — ₦295 Only',
    description: 'Enjoy ultra-fast 30-day SME data on MTN with instant wallet checkout and zero hidden fees.',
    badge: 'BEST SELLER',
    cta_label: 'Buy MTN Data',
    cta_route: '/data?network=MTN',
    is_active: true,
    sort_order: 1
  },
  {
    title: 'Up to 3% Off Airtime',
    description: 'Save automatically on every MTN, Airtel, Glo, and 9mobile airtime recharge straight from your wallet.',
    badge: 'INSTANT DISCOUNT',
    cta_label: 'Buy Airtime',
    cta_route: '/airtime',
    is_active: true,
    sort_order: 2
  },
  {
    title: 'Invite Friends, Earn ₦100',
    description: 'Share your unique GRA referral code and earn wallet rewards when your friends complete their first purchase.',
    badge: 'REFERRAL BONUS',
    cta_label: 'View Referral Code',
    cta_route: '/account?tab=referrals',
    is_active: true,
    sort_order: 3
  }
];

export const SEED_SETTINGS = {
  bank_name: config.defaults.bankName,
  bank_account_name: config.defaults.bankAccountName,
  bank_account_number: config.defaults.bankAccountNumber,
  support_whatsapp: config.defaults.supportWhatsapp,
  support_phone: config.defaults.supportPhone,
  support_email: config.defaults.supportEmail,
  referral_bonus_ngn: config.defaults.referralBonusNgn,
  announcement: config.defaults.announcement
};
