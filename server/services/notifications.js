import { config } from '../config.js';
import { getDb } from '../db/index.js';

export async function notifyUser({ user_id, title, message, kind = 'info' }) {
  const db = await getDb();
  return db.createNotification({ user_id, title, message, kind });
}

export async function broadcastNotification({ title, message, kind = 'info' }) {
  const db = await getDb();
  return db.createNotification({ user_id: null, title, message, kind });
}

export async function sendPasswordResetEmail({ to, fullName, resetUrl }) {
  if (!config.email.resendApiKey) {
    return { sent: false, reason: 'RESEND_API_KEY not configured' };
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.email.resendApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: config.email.from,
      to: [to],
      subject: 'Reset your GURJIYA RAHUSA DATA APP password',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
          <div style="background:#064531;color:#f2c14e;padding:20px 24px;font-weight:bold;font-size:18px">GURJIYA RAHUSA DATA APP</div>
          <div style="padding:24px;color:#111827">
            <p>Hello ${fullName},</p>
            <p>We received a request to reset your password. Click the button below within 30 minutes:</p>
            <p style="margin:24px 0"><a href="${resetUrl}" style="background:#064531;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Reset Password</a></p>
            <p style="font-size:12px;color:#6b7280">If you did not request this, you can safely ignore this email.</p>
          </div>
        </div>
      `
    }),
    signal: AbortSignal.timeout(10000)
  });
  return { sent: res.ok };
}
