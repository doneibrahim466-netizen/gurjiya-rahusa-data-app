import express from 'express';
import jwt from 'jsonwebtoken';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse
} from '@simplewebauthn/server';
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

// ---------------------------------------------------------------------------
// Fingerprint / passkey login (WebAuthn)
// ---------------------------------------------------------------------------
// The challenge is kept in a short-lived signed (JWT) httpOnly cookie, so it
// survives Render restarts and needs no server-side session store. It relies
// on JWT_SECRET being stable, exactly like the normal session cookie.
// RP ID / origin are derived from the request Origin header (falling back to
// x-forwarded-host / host) so the same code works on the Cloudflare proxy
// domain (gurjiyarahusa.doneibrahim466.workers.dev, which forwards the
// browser Origin) and on the onrender.com origin. A passkey registered on
// one domain will not work on the other — customers use the workers.dev link.

const PASSKEY_CHALLENGE_COOKIE = 'gra_passkey_challenge';
const RP_NAME = 'Gurjiya Rahusa Data App';

function getRpInfo(req) {
  const originHeader = req.headers.origin;
  if (originHeader) {
    try {
      const url = new URL(originHeader);
      return { rpID: url.hostname, origin: url.origin };
    } catch {
      // fall through to host-based derivation
    }
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const hostname = host.split(':')[0];
  const proto = String(req.headers['x-forwarded-proto'] || (config.isProduction ? 'https' : 'http')).split(',')[0].trim();
  return { rpID: hostname, origin: host ? `${proto}://${host}` : '' };
}

function setChallengeCookie(res, payload) {
  const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '5m' });
  res.cookie(PASSKEY_CHALLENGE_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: 5 * 60 * 1000,
    path: '/api/auth/passkey'
  });
}

function readChallengeCookie(req, res, purpose) {
  const token = req.cookies?.[PASSKEY_CHALLENGE_COOKIE];
  res.clearCookie(PASSKEY_CHALLENGE_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/api/auth/passkey'
  });
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.purpose !== purpose || !payload.challenge) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseTransports(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

router.post('/passkey/register/options', requireAuth, async (req, res, next) => {
  try {
    const { rpID } = getRpInfo(req);
    if (!rpID) return res.status(400).json({ error: 'Could not determine this site address for fingerprint setup.' });
    const db = await getDb();
    const existing = await db.listPasskeysByUserId(req.user.id);
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID,
      userName: req.user.email,
      userDisplayName: req.user.full_name,
      userID: new TextEncoder().encode(String(req.user.id)),
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.credential_id, transports: parseTransports(p.transports) })),
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'preferred'
      }
    });
    setChallengeCookie(res, { purpose: 'register', challenge: options.challenge, user_id: req.user.id });
    res.json(options);
  } catch (err) {
    next(err);
  }
});

router.post('/passkey/register/verify', requireAuth, async (req, res, next) => {
  try {
    const saved = readChallengeCookie(req, res, 'register');
    if (!saved || String(saved.user_id) !== String(req.user.id)) {
      return res.status(400).json({ error: 'Fingerprint setup expired. Please tap Enable Fingerprint Login again.' });
    }
    const response = req.body?.response;
    if (!response?.id || !response?.response?.attestationObject) {
      return res.status(400).json({ error: 'Invalid fingerprint response. Please try again.' });
    }
    const { rpID, origin } = getRpInfo(req);
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: saved.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false
      });
    } catch {
      return res.status(400).json({ error: 'Fingerprint setup could not be verified. Please try again.' });
    }
    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ error: 'Fingerprint setup could not be verified. Please try again.' });
    }

    const { credential } = verification.registrationInfo;
    const db = await getDb();
    const existing = await db.findPasskeyByCredentialId(credential.id);
    if (existing && String(existing.user_id) !== String(req.user.id)) {
      return res.status(409).json({ error: 'This fingerprint is already linked to another account.' });
    }
    if (!existing) {
      await db.createPasskey({
        user_id: req.user.id,
        credential_id: credential.id,
        public_key: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter || 0,
        transports: JSON.stringify(credential.transports || response.response.transports || [])
      });
    }
    res.json({ ok: true, message: 'Fingerprint login enabled! Next time, tap Login with Fingerprint.' });
  } catch (err) {
    next(err);
  }
});

router.post('/passkey/login/options', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Enter your email address first, then tap Login with Fingerprint.' });
    }
    const db = await getDb();
    const user = await db.findUserByEmail(email);
    const passkeys = user ? await db.listPasskeysByUserId(user.id) : [];
    if (!user || passkeys.length === 0) {
      return res.status(404).json({
        error: 'Fingerprint login is not enabled for this account yet. Log in with your password, then enable it in Account first.'
      });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended. Contact customer support on WhatsApp.' });
    }
    const { rpID } = getRpInfo(req);
    if (!rpID) return res.status(400).json({ error: 'Could not determine this site address for fingerprint login.' });
    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: passkeys.map((p) => ({ id: p.credential_id, transports: parseTransports(p.transports) })),
      userVerification: 'preferred'
    });
    setChallengeCookie(res, { purpose: 'login', challenge: options.challenge, user_id: user.id });
    res.json(options);
  } catch (err) {
    next(err);
  }
});

router.post('/passkey/login/verify', async (req, res, next) => {
  try {
    const saved = readChallengeCookie(req, res, 'login');
    if (!saved) {
      return res.status(400).json({ error: 'Fingerprint login expired. Please tap Login with Fingerprint again.' });
    }
    const response = req.body?.response;
    if (!response?.id || !response?.response?.signature) {
      return res.status(400).json({ error: 'Invalid fingerprint response. Please try again.' });
    }
    const db = await getDb();
    const passkey = await db.findPasskeyByCredentialId(response.id);
    if (!passkey || String(passkey.user_id) !== String(saved.user_id)) {
      return res.status(401).json({ error: 'Fingerprint not recognized for this account. Enable fingerprint in Account first, or use your password.' });
    }
    const user = await db.findUserById(passkey.user_id);
    if (!user) {
      return res.status(401).json({ error: 'Account not found. Please log in with your password.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Your account has been suspended. Contact customer support on WhatsApp.' });
    }
    const { rpID, origin } = getRpInfo(req);
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: saved.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
        credential: {
          id: passkey.credential_id,
          publicKey: new Uint8Array(Buffer.from(passkey.public_key, 'base64url')),
          counter: Number(passkey.counter) || 0,
          transports: parseTransports(passkey.transports)
        }
      });
    } catch {
      return res.status(401).json({ error: 'Fingerprint login failed. Please try again or use your password.' });
    }
    if (!verification.verified) {
      return res.status(401).json({ error: 'Fingerprint login failed. Please try again or use your password.' });
    }
    await db.updatePasskeyCounter(passkey.id, verification.authenticationInfo.newCounter);
    issueSessionCookie(res, user);
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

export default router;
