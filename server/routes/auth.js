import express from 'express';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { requireAuth, sanitizeUser, issueSessionCookie, clearSessionCookie } from '../middleware/auth.js';
import { hashPassword, verifyPassword, generateReferralCode, generateResetToken, hashToken } from '../utils/crypto.js';
import { normalizeNigerianPhone } from '../utils/phone.js';
import {
  parseOrThrow,
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  profileUpdateSchema,
  changePasswordSchema
} from '../utils/validators.js';
import { notifyUser, sendPasswordResetEmail } from '../services/notifications.js';

const router = express.Router();

router.post('/register', async (req, res, next) => {
  try {
    const data = parseOrThrow(registerSchema, req.body);
    const phone = normalizeNigerianPhone(data.phone);
    if (!phone) {
      return res.status(400).json({ error: 'Please enter a valid 11-digit Nigerian phone number (e.g., 08031234567).' });
    }
    const db = await getDb();
    const existing = await db.findUserByEmail(data.email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email address already exists.' });
    }

    let referredBy = null;
    if (data.referral_code) {
      const referrer = await db.findUserByReferralCode(data.referral_code);
      if (referrer) referredBy = referrer.id;
    }

    const password_hash = await hashPassword(data.password);
    const user = await db.createUser({
      full_name: data.full_name,
      email: data.email,
      phone,
      password_hash,
      role: 'user',
      referral_code: generateReferralCode(data.full_name),
      referred_by: referredBy
    });

    await notifyUser({
      user_id: user.id,
      title: 'Welcome to Gurjiya Rahusa Data App!',
      message: 'Your account is ready. Fund your wallet via Bank Transfer or Paystack to start buying affordable data and airtime.',
      kind: 'success'
    });

    issueSessionCookie(res, user);
    res.status(201).json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const data = parseOrThrow(loginSchema, req.body);
    const db = await getDb();
    const user = await db.findUserByEmail(data.email);
    if (!user || !(await verifyPassword(data.password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended. Contact customer support on WhatsApp.' });
    }
    issueSessionCookie(res, user);
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.get('/session', async (req, res) => {
  try {
    const token = req.cookies?.[config.cookieName];
    if (!token) return res.json({ user: null });
    const jwt = (await import('jsonwebtoken')).default;
    const payload = jwt.verify(token, config.jwtSecret);
    const db = await getDb();
    const user = await db.findUserById(payload.sub);
    if (!user || user.status === 'suspended') return res.json({ user: null });
    return res.json({ user: sanitizeUser(user) });
  } catch {
    return res.json({ user: null });
  }
});

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const data = parseOrThrow(profileUpdateSchema, req.body);
    const phone = normalizeNigerianPhone(data.phone);
    if (!phone) {
      return res.status(400).json({ error: 'Enter a valid 11-digit Nigerian phone number.' });
    }
    const db = await getDb();
    const updated = await db.updateUser(req.user.id, { full_name: data.full_name, phone });
    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const data = parseOrThrow(changePasswordSchema, req.body);
    const valid = await verifyPassword(data.current_password, req.user.password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Your current password is incorrect.' });
    }
    const db = await getDb();
    const password_hash = await hashPassword(data.new_password);
    await db.updateUser(req.user.id, { password_hash });
    await notifyUser({
      user_id: req.user.id,
      title: 'Password Updated',
      message: 'Your account password was changed successfully.',
      kind: 'info'
    });
    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const data = parseOrThrow(forgotPasswordSchema, req.body);
    const db = await getDb();
    const user = await db.findUserByEmail(data.email);

    // Always respond generically to prevent email enumeration
    const genericMsg = 'If an account matches that email, password reset instructions have been prepared.';
    if (!user) {
      return res.json({ ok: true, message: genericMsg });
    }

    const token = generateResetToken();
    const token_hash = hashToken(token);
    const expires_at = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await db.createPasswordReset({ user_id: user.id, token_hash, expires_at });

    const resetUrl = `${config.appUrl}/#/reset-password?token=${token}`;
    const mail = await sendPasswordResetEmail({ to: user.email, fullName: user.full_name, resetUrl });

    if (!mail.sent) {
      console.log(`[PASSWORD RESET] (Email provider unconfigured) Reset link for ${user.email}: ${resetUrl}`);
    }

    res.json({
      ok: true,
      message: mail.sent
        ? genericMsg
        : `${genericMsg} (Note: Email delivery is not configured on this server yet; check server logs or ask admin to configure RESEND_API_KEY.)`
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const data = parseOrThrow(resetPasswordSchema, req.body);
    const db = await getDb();
    const reset = await db.findValidPasswordReset(hashToken(data.token));
    if (!reset) {
      return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
    }
    const password_hash = await hashPassword(data.password);
    await db.updateUser(reset.user_id, { password_hash });
    await db.markPasswordResetUsed(reset.id);
    res.json({ ok: true, message: 'Password reset successfully. You can now log in.' });
  } catch (err) {
    next(err);
  }
});

export default router;
