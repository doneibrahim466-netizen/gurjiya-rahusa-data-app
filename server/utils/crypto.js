import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export async function hashPassword(password) {
  return bcrypt.hash(String(password), 12);
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(String(password), String(hash || ''));
}

export function generateReference(prefix = 'GRA') {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function generateVtpassRequestId() {
  // VTpass requires YYYYMMDDHHII (Africa/Lagos) prefix + alphanumeric suffix
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value || '00';
  const suffix = crypto.randomBytes(5).toString('hex');
  return `${get('year')}${get('month')}${get('day')}${get('hour')}${get('minute')}${suffix}`;
}

export function generateReferralCode(name = 'GRA') {
  const letters = String(name)
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3)
    .padEnd(3, 'G');
  const digits = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  return `GRA${letters}${digits}`;
}

export function generateResetToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function verifyHmacSha512(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false;
  const computed = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(String(signature), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}
