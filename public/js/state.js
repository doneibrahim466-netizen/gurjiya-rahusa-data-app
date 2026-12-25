export const state = {
  user: null,
  balanceHidden: false,
  plans: [],
  airtimeRates: [],
  offers: [],
  settings: {
    bank_name: '',
    bank_account_name: '',
    bank_account_number: '',
    support_whatsapp: '',
    support_phone: '',
    support_email: '',
    referral_bonus_ngn: 100,
    announcement: ''
  },
  integrations: {
    vtu_configured: false,
    vtu_sandbox: false,
    paystack_configured: false
  },
  unreadCount: 0,
  notifications: [],
  deferredInstallPrompt: null,
  pwaBannerDismissed: false
};
