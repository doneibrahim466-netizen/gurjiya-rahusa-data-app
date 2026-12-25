import express from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const [referrals, settings] = await Promise.all([
      db.listReferrals(req.user.id),
      db.getSettings()
    ]);
    res.json({
      referral_code: req.user.referral_code,
      referral_earnings: req.user.referral_earnings || 0,
      bonus_per_referral: Number(settings.referral_bonus_ngn || 100),
      total_referred: referrals.length,
      paid_referrals: referrals.filter((r) => r.referral_bonus_paid).length,
      referrals
    });
  } catch (err) {
    next(err);
  }
});

export default router;
