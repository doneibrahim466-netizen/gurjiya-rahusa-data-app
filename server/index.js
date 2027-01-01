import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { config, getIntegrationStatus } from './config.js';
import { getDb } from './db/index.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import vtuRoutes from './routes/vtu.js';
import walletRoutes from './routes/wallet.js';
import webhookRoutes from './routes/webhooks.js';
import referralRoutes from './routes/referrals.js';
import notificationRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
        ...(config.isProduction ? {} : { upgradeInsecureRequests: null })
      }
    }
  })
);

// Paystack webhook needs raw body for HMAC-SHA512 signature verification BEFORE express.json()
app.use('/api/webhooks', express.raw({ type: 'application/json', limit: '1mb' }), webhookRoutes);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Rate limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in a few minutes.' }
});
const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' }
});

app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/passkey/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'GURJIYA RAHUSA DATA APP',
    timestamp: new Date().toISOString(),
    integrations: getIntegrationStatus()
  });
});

// API routers
app.use('/api/auth', authRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/vtu', vtuRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/referrals', referralRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/*', notFoundHandler);

// Static PWA & frontend assets
const publicDir = path.join(config.rootDir, 'public');
app.use(
  express.static(publicDir, {
    index: false,
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Service-Worker-Allowed', '/');
      } else if (filePath.endsWith('manifest.webmanifest')) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      }
    }
  })
);

// SPA fallback
app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use(errorHandler);

async function start() {
  const db = await getDb();
  app.listen(config.port, '0.0.0.0', () => {
    const status = getIntegrationStatus();
    console.log(`\n================================================`);
    console.log(`  GURJIYA RAHUSA DATA APP (GRA)`);
    console.log(`  Running on:  ${config.appUrl}`);
    console.log(`  Database:    ${db.mode.toUpperCase()}`);
    console.log(`  VTU API:     ${status.vtuConfigured ? `${status.vtuProvider} (${status.vtuSandbox ? 'sandbox' : 'live'})` : 'unconfigured (set VTU_PROVIDER keys)'}`);
    console.log(`  Paystack:    ${status.paystackConfigured ? 'configured' : 'unconfigured (bank transfer active)'}`);
    console.log(`================================================\n`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
