import express from 'express';
import { getDb } from '../db/index.js';
import { getIntegrationStatus } from '../config.js';

const router = express.Router();

// Public non-sensitive catalog & brand settings (no API keys, no provider cost prices)
router.get('/bootstrap', async (_req, res, next) => {
  try {
    const db = await getDb();
    const [plans, airtimeRates, offers, settings] = await Promise.all([
      db.listDataPlans({ includeInactive: false }),
      db.listAirtimeRates(),
      db.listOffers({ includeInactive: false }),
      db.getSettings()
    ]);

    const safePlans = plans.map(({ cost_price, provider_code, ...p }) => p);
    const safeRates = airtimeRates.map(({ provider_cost_percent, ...r }) => r);
    const integrations = getIntegrationStatus();

    res.json({
      plans: safePlans,
      airtime_rates: safeRates,
      offers,
      settings: {
        bank_name: settings.bank_name || '',
        bank_account_name: settings.bank_account_name || '',
        bank_account_number: settings.bank_account_number || '',
        support_whatsapp: settings.support_whatsapp || '',
        support_phone: settings.support_phone || '',
        support_email: settings.support_email || '',
        referral_bonus_ngn: Number(settings.referral_bonus_ngn || 100),
        announcement: settings.announcement || ''
      },
      integrations: {
        vtu_configured: integrations.vtuConfigured,
        vtu_sandbox: integrations.vtuSandbox,
        paystack_configured: integrations.paystackConfigured
      }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/plans', async (req, res, next) => {
  try {
    const network = req.query.network ? String(req.query.network).toUpperCase() : null;
    const db = await getDb();
    const plans = await db.listDataPlans({ network, includeInactive: false });
    res.json({ plans: plans.map(({ cost_price, provider_code, ...p }) => p) });
  } catch (err) {
    next(err);
  }
});

router.get('/airtime-rates', async (_req, res, next) => {
  try {
    const db = await getDb();
    const rates = await db.listAirtimeRates();
    res.json({ rates: rates.map(({ provider_cost_percent, ...r }) => r) });
  } catch (err) {
    next(err);
  }
});

export default router;
