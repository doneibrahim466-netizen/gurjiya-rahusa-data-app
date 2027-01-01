import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { roundMoney, hashPassword, generateReferralCode } from '../utils/crypto.js';
import { SEED_DATA_PLANS, SEED_AIRTIME_RATES, SEED_OFFERS, SEED_SETTINGS } from './seed.js';

function nowIso() {
  return new Date().toISOString();
}

function parseBool(v) {
  return v === 1 || v === true || v === '1' || v === 'true';
}

function mapUser(row) {
  if (!row) return null;
  return {
    ...row,
    wallet_balance: roundMoney(row.wallet_balance),
    referral_earnings: roundMoney(row.referral_earnings),
    referral_bonus_paid: parseBool(row.referral_bonus_paid)
  };
}

function mapPlan(row) {
  if (!row) return null;
  return {
    ...row,
    cost_price: roundMoney(row.cost_price),
    selling_price: roundMoney(row.selling_price),
    is_popular: parseBool(row.is_popular),
    is_active: parseBool(row.is_active)
  };
}

function mapAirtimeRate(row) {
  if (!row) return null;
  return {
    ...row,
    discount_percent: Number(row.discount_percent),
    provider_cost_percent: Number(row.provider_cost_percent),
    min_amount: roundMoney(row.min_amount),
    max_amount: roundMoney(row.max_amount),
    is_active: parseBool(row.is_active)
  };
}

function mapTransaction(row) {
  if (!row) return null;
  let meta = {};
  try {
    meta = row.meta ? JSON.parse(row.meta) : {};
  } catch {
    meta = {};
  }
  return {
    ...row,
    face_amount: roundMoney(row.face_amount),
    amount: roundMoney(row.amount),
    cost_price: roundMoney(row.cost_price),
    profit: roundMoney(row.profit),
    meta
  };
}

function mapPayment(row) {
  if (!row) return null;
  let gateway_response = null;
  try {
    gateway_response = row.gateway_response ? JSON.parse(row.gateway_response) : null;
  } catch {
    gateway_response = null;
  }
  return {
    ...row,
    amount: roundMoney(row.amount),
    fee: roundMoney(row.fee),
    net_amount: roundMoney(row.net_amount),
    gateway_response
  };
}

function mapOffer(row) {
  if (!row) return null;
  return { ...row, is_active: parseBool(row.is_active) };
}

function mapNotification(row) {
  if (!row) return null;
  return { ...row, is_read: parseBool(row.is_read) };
}

export function createSqliteDb() {
  const dir = path.dirname(config.sqlitePath);
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(config.sqlitePath);

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      wallet_balance REAL NOT NULL DEFAULT 0 CHECK (wallet_balance >= 0),
      referral_code TEXT NOT NULL UNIQUE,
      referred_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      referral_earnings REAL NOT NULL DEFAULT 0,
      referral_bonus_paid INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS data_plans (
      id TEXT PRIMARY KEY,
      network TEXT NOT NULL CHECK (network IN ('MTN', 'AIRTEL', 'GLO', '9MOBILE')),
      plan_type TEXT NOT NULL CHECK (plan_type IN ('SME', 'GIFTING', 'CORPORATE', 'AWOOF')),
      name TEXT NOT NULL,
      size_label TEXT NOT NULL,
      validity TEXT NOT NULL,
      cost_price REAL NOT NULL CHECK (cost_price >= 0),
      selling_price REAL NOT NULL CHECK (selling_price >= 0),
      provider_code TEXT NOT NULL,
      is_popular INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS airtime_rates (
      network TEXT PRIMARY KEY CHECK (network IN ('MTN', 'AIRTEL', 'GLO', '9MOBILE')),
      discount_percent REAL NOT NULL DEFAULT 2,
      provider_cost_percent REAL NOT NULL DEFAULT 97,
      min_amount REAL NOT NULL DEFAULT 50,
      max_amount REAL NOT NULL DEFAULT 50000,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      network TEXT,
      recipient TEXT,
      plan_id TEXT REFERENCES data_plans(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      face_amount REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      cost_price REAL NOT NULL DEFAULT 0,
      profit REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      provider TEXT,
      provider_reference TEXT,
      provider_message TEXT,
      meta TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tx_user_created ON transactions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);

    CREATE TABLE IF NOT EXISTS wallet_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
      amount REAL NOT NULL CHECK (amount > 0),
      balance_before REAL NOT NULL,
      balance_after REAL NOT NULL,
      reference TEXT NOT NULL,
      description TEXT NOT NULL,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ledger_user_created ON wallet_ledger(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      method TEXT NOT NULL CHECK (method IN ('paystack', 'monnify', 'bank_transfer')),
      amount REAL NOT NULL CHECK (amount > 0),
      fee REAL NOT NULL DEFAULT 0,
      net_amount REAL NOT NULL CHECK (net_amount > 0),
      status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'failed')),
      sender_name TEXT,
      sender_bank TEXT,
      proof_note TEXT,
      gateway_reference TEXT,
      gateway_response TEXT,
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      rejection_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pay_user_created ON payments(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS offers (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      badge TEXT NOT NULL DEFAULT 'HOT DEAL',
      cta_label TEXT NOT NULL DEFAULT 'Buy Now',
      cta_route TEXT NOT NULL DEFAULT '/data',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notif_user_created ON notifications(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      credential_id TEXT NOT NULL UNIQUE,
      public_key TEXT NOT NULL,
      counter INTEGER NOT NULL DEFAULT 0,
      transports TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id);
  `);

  function runInTransaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  async function init() {
    const ts = nowIso();
    const planCount = db.prepare('SELECT COUNT(*) AS c FROM data_plans').get().c;
    if (planCount === 0) {
      const stmt = db.prepare(`
        INSERT INTO data_plans (id, network, plan_type, name, size_label, validity, cost_price, selling_price, provider_code, is_popular, is_active, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `);
      for (const p of SEED_DATA_PLANS) {
        stmt.run(
          crypto.randomUUID(), p.network, p.plan_type, p.name, p.size_label, p.validity,
          p.cost_price, p.selling_price, p.provider_code, p.is_popular ? 1 : 0, p.sort_order, ts, ts
        );
      }
    }

    const rateCount = db.prepare('SELECT COUNT(*) AS c FROM airtime_rates').get().c;
    if (rateCount === 0) {
      const stmt = db.prepare(`
        INSERT INTO airtime_rates (network, discount_percent, provider_cost_percent, min_amount, max_amount, is_active, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of SEED_AIRTIME_RATES) {
        stmt.run(r.network, r.discount_percent, r.provider_cost_percent, r.min_amount, r.max_amount, r.is_active ? 1 : 0, ts);
      }
    }

    const offerCount = db.prepare('SELECT COUNT(*) AS c FROM offers').get().c;
    if (offerCount === 0) {
      const stmt = db.prepare(`
        INSERT INTO offers (id, title, description, badge, cta_label, cta_route, is_active, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const o of SEED_OFFERS) {
        stmt.run(crypto.randomUUID(), o.title, o.description, o.badge, o.cta_label, o.cta_route, o.is_active ? 1 : 0, o.sort_order, ts);
      }
    }

    const settingStmt = db.prepare(`INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)`);
    for (const [k, v] of Object.entries(SEED_SETTINGS)) {
      settingStmt.run(k, String(v ?? ''), ts);
    }

    // Optional admin bootstrap via server environment variables
    const { email, password, name, phone } = config.adminBootstrap;
    if (email && password) {
      const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (!existing) {
        const hash = await hashPassword(password);
        db.prepare(`
          INSERT INTO users (id, full_name, email, phone, password_hash, role, status, wallet_balance, referral_code, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'admin', 'active', 0, ?, ?, ?)
        `).run(crypto.randomUUID(), name, email, phone, hash, generateReferralCode(name), ts, ts);
        console.log(`[ADMIN] Bootstrapped admin account for ${email}`);
      }
    }
  }

  return {
    mode: 'sqlite',
    init,

    // --- USERS ---
    async findUserByEmail(email) {
      return mapUser(db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email));
    },
    async findUserById(id) {
      return mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
    },
    async findUserByReferralCode(code) {
      if (!code) return null;
      return mapUser(db.prepare('SELECT * FROM users WHERE upper(referral_code) = upper(?)').get(code));
    },
    async createUser({ full_name, email, phone, password_hash, role = 'user', referral_code, referred_by = null }) {
      const id = crypto.randomUUID();
      const ts = nowIso();
      db.prepare(`
        INSERT INTO users (id, full_name, email, phone, password_hash, role, status, wallet_balance, referral_code, referred_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?, ?)
      `).run(id, full_name, email.toLowerCase(), phone, password_hash, role, referral_code, referred_by, ts, ts);
      return this.findUserById(id);
    },
    async updateUser(id, patch) {
      const allowed = ['full_name', 'phone', 'password_hash', 'role', 'status', 'referral_earnings', 'referral_bonus_paid'];
      const entries = Object.entries(patch).filter(([k]) => allowed.includes(k));
      if (entries.length === 0) return this.findUserById(id);
      const sets = entries.map(([k]) => `${k} = ?`).concat('updated_at = ?');
      const vals = entries.map(([k, v]) => (k === 'referral_bonus_paid' ? (v ? 1 : 0) : v)).concat(nowIso(), id);
      db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
      return this.findUserById(id);
    },
    async listUsers({ search = '', limit = 100 } = {}) {
      const q = `%${search.trim().toLowerCase()}%`;
      const rows = search.trim()
        ? db.prepare(`SELECT * FROM users WHERE lower(full_name) LIKE ? OR lower(email) LIKE ? OR phone LIKE ? ORDER BY created_at DESC LIMIT ?`).all(q, q, q, limit)
        : db.prepare(`SELECT * FROM users ORDER BY created_at DESC LIMIT ?`).all(limit);
      return rows.map(mapUser);
    },
    async listReferrals(userId) {
      const rows = db.prepare(`
        SELECT id, full_name, email, phone, referral_bonus_paid, created_at
        FROM users WHERE referred_by = ? ORDER BY created_at DESC
      `).all(userId);
      return rows.map((r) => ({ ...r, referral_bonus_paid: parseBool(r.referral_bonus_paid) }));
    },

    // --- PASSWORD RESETS ---
    async createPasswordReset({ user_id, token_hash, expires_at }) {
      const id = crypto.randomUUID();
      db.prepare(`
        INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, user_id, token_hash, expires_at, nowIso());
      return { id, user_id, expires_at };
    },
    async findValidPasswordReset(token_hash) {
      const row = db.prepare(`
        SELECT * FROM password_resets
        WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
      `).get(token_hash, nowIso());
      return row || null;
    },
    async markPasswordResetUsed(id) {
      db.prepare(`UPDATE password_resets SET used_at = ? WHERE id = ?`).run(nowIso(), id);
    },

    // --- PASSKEYS (fingerprint login) ---
    async listPasskeysByUserId(userId) {
      return db.prepare(`SELECT * FROM passkeys WHERE user_id = ? ORDER BY created_at ASC`).all(userId);
    },
    async findPasskeyByCredentialId(credentialId) {
      return db.prepare(`SELECT * FROM passkeys WHERE credential_id = ?`).get(credentialId) || null;
    },
    async createPasskey({ user_id, credential_id, public_key, counter = 0, transports = '[]' }) {
      const id = crypto.randomUUID();
      db.prepare(`
        INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, transports, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, user_id, credential_id, public_key, counter, transports, nowIso());
      return db.prepare(`SELECT * FROM passkeys WHERE id = ?`).get(id);
    },
    async updatePasskeyCounter(id, counter) {
      db.prepare(`UPDATE passkeys SET counter = ? WHERE id = ?`).run(counter, id);
    },

    // --- ATOMIC WALLET OPERATIONS ---
    async debitWalletAtomic({ user_id, amount, reference, description, actor_id = null }) {
      const amt = roundMoney(amount);
      if (amt <= 0) throw new Error('Amount must be positive');
      return runInTransaction(() => {
        const user = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(user_id);
        if (!user) throw new Error('USER_NOT_FOUND');
        const before = roundMoney(user.wallet_balance);
        if (before < amt) {
          const err = new Error('Insufficient wallet balance');
          err.code = 'INSUFFICIENT_BALANCE';
          err.statusCode = 400;
          throw err;
        }
        const after = roundMoney(before - amt);
        const ts = nowIso();
        db.prepare('UPDATE users SET wallet_balance = ?, updated_at = ? WHERE id = ?').run(after, ts, user_id);
        db.prepare(`
          INSERT INTO wallet_ledger (id, user_id, direction, amount, balance_before, balance_after, reference, description, actor_id, created_at)
          VALUES (?, ?, 'debit', ?, ?, ?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), user_id, amt, before, after, reference, description, actor_id, ts);
        return { balance_before: before, balance_after: after };
      });
    },
    async creditWalletAtomic({ user_id, amount, reference, description, actor_id = null }) {
      const amt = roundMoney(amount);
      if (amt <= 0) throw new Error('Amount must be positive');
      return runInTransaction(() => {
        const user = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(user_id);
        if (!user) throw new Error('USER_NOT_FOUND');
        const before = roundMoney(user.wallet_balance);
        const after = roundMoney(before + amt);
        const ts = nowIso();
        db.prepare('UPDATE users SET wallet_balance = ?, updated_at = ? WHERE id = ?').run(after, ts, user_id);
        db.prepare(`
          INSERT INTO wallet_ledger (id, user_id, direction, amount, balance_before, balance_after, reference, description, actor_id, created_at)
          VALUES (?, ?, 'credit', ?, ?, ?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), user_id, amt, before, after, reference, description, actor_id, ts);
        return { balance_before: before, balance_after: after };
      });
    },
    async listWalletLedger(userId, limit = 50) {
      return db.prepare(`SELECT * FROM wallet_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`).all(userId, limit).map((r) => ({
        ...r,
        amount: roundMoney(r.amount),
        balance_before: roundMoney(r.balance_before),
        balance_after: roundMoney(r.balance_after)
      }));
    },

    // --- DATA PLANS ---
    async listDataPlans({ network = null, includeInactive = false } = {}) {
      let sql = 'SELECT * FROM data_plans WHERE 1=1';
      const params = [];
      if (network) { sql += ' AND network = ?'; params.push(network); }
      if (!includeInactive) { sql += ' AND is_active = 1'; }
      sql += ' ORDER BY network ASC, sort_order ASC, selling_price ASC';
      return db.prepare(sql).all(...params).map(mapPlan);
    },
    async findDataPlanById(id) {
      return mapPlan(db.prepare('SELECT * FROM data_plans WHERE id = ?').get(id));
    },
    async createDataPlan(plan) {
      const id = crypto.randomUUID();
      const ts = nowIso();
      db.prepare(`
        INSERT INTO data_plans (id, network, plan_type, name, size_label, validity, cost_price, selling_price, provider_code, is_popular, is_active, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, plan.network, plan.plan_type, plan.name, plan.size_label, plan.validity,
        roundMoney(plan.cost_price), roundMoney(plan.selling_price), plan.provider_code,
        plan.is_popular ? 1 : 0, plan.is_active === false ? 0 : 1, plan.sort_order || 0, ts, ts
      );
      return this.findDataPlanById(id);
    },
    async updateDataPlan(id, patch) {
      const allowed = ['network', 'plan_type', 'name', 'size_label', 'validity', 'cost_price', 'selling_price', 'provider_code', 'is_popular', 'is_active', 'sort_order'];
      const entries = Object.entries(patch).filter(([k]) => allowed.includes(k));
      if (entries.length === 0) return this.findDataPlanById(id);
      const sets = entries.map(([k]) => `${k} = ?`).concat('updated_at = ?');
      const vals = entries.map(([k, v]) => (k === 'is_popular' || k === 'is_active' ? (v ? 1 : 0) : v)).concat(nowIso(), id);
      db.prepare(`UPDATE data_plans SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
      return this.findDataPlanById(id);
    },
    async deleteDataPlan(id) {
      const res = db.prepare('DELETE FROM data_plans WHERE id = ?').run(id);
      return res.changes > 0;
    },

    // --- AIRTIME RATES ---
    async listAirtimeRates() {
      return db.prepare('SELECT * FROM airtime_rates ORDER BY network ASC').all().map(mapAirtimeRate);
    },
    async findAirtimeRate(network) {
      return mapAirtimeRate(db.prepare('SELECT * FROM airtime_rates WHERE network = ?').get(network));
    },
    async updateAirtimeRate(network, patch) {
      const ts = nowIso();
      db.prepare(`
        UPDATE airtime_rates
        SET discount_percent = ?, provider_cost_percent = ?, min_amount = ?, max_amount = ?, is_active = ?, updated_at = ?
        WHERE network = ?
      `).run(patch.discount_percent, patch.provider_cost_percent, patch.min_amount, patch.max_amount, patch.is_active ? 1 : 0, ts, network);
      return this.findAirtimeRate(network);
    },

    // --- TRANSACTIONS ---
    async createTransaction(tx) {
      const id = crypto.randomUUID();
      const ts = nowIso();
      db.prepare(`
        INSERT INTO transactions (id, reference, user_id, type, network, recipient, plan_id, title, face_amount, amount, cost_price, profit, status, provider, provider_reference, provider_message, meta, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, tx.reference, tx.user_id, tx.type, tx.network || null, tx.recipient || null, tx.plan_id || null,
        tx.title, roundMoney(tx.face_amount || 0), roundMoney(tx.amount || 0), roundMoney(tx.cost_price || 0),
        roundMoney(tx.profit || 0), tx.status, tx.provider || null, tx.provider_reference || null,
        tx.provider_message || null, JSON.stringify(tx.meta || {}), ts, ts
      );
      return this.findTransactionById(id);
    },
    async findTransactionById(id) {
      return mapTransaction(db.prepare('SELECT * FROM transactions WHERE id = ?').get(id));
    },
    async findTransactionByReference(reference) {
      return mapTransaction(db.prepare('SELECT * FROM transactions WHERE reference = ?').get(reference));
    },
    async updateTransaction(id, patch) {
      const allowed = ['status', 'provider', 'provider_reference', 'provider_message', 'cost_price', 'profit', 'meta'];
      const entries = Object.entries(patch).filter(([k]) => allowed.includes(k));
      if (entries.length === 0) return this.findTransactionById(id);
      const sets = entries.map(([k]) => `${k} = ?`).concat('updated_at = ?');
      const vals = entries.map(([k, v]) => (k === 'meta' ? JSON.stringify(v || {}) : v)).concat(nowIso(), id);
      db.prepare(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
      return this.findTransactionById(id);
    },
    async listTransactions({ user_id = null, type = null, status = null, search = '', limit = 100 } = {}) {
      let sql = `
        SELECT t.*, u.full_name AS user_name, u.email AS user_email
        FROM transactions t
        LEFT JOIN users u ON u.id = t.user_id
        WHERE 1=1
      `;
      const params = [];
      if (user_id) { sql += ' AND t.user_id = ?'; params.push(user_id); }
      if (type) { sql += ' AND t.type = ?'; params.push(type); }
      if (status) { sql += ' AND t.status = ?'; params.push(status); }
      if (search.trim()) {
        const q = `%${search.trim().toLowerCase()}%`;
        sql += ' AND (lower(t.reference) LIKE ? OR lower(t.title) LIKE ? OR lower(COALESCE(t.recipient, "")) LIKE ? OR lower(COALESCE(u.email, "")) LIKE ?)';
        params.push(q, q, q, q);
      }
      sql += ' ORDER BY t.created_at DESC LIMIT ?';
      params.push(limit);
      return db.prepare(sql).all(...params).map(mapTransaction);
    },

    // --- PAYMENTS ---
    async createPayment(p) {
      const id = crypto.randomUUID();
      const ts = nowIso();
      db.prepare(`
        INSERT INTO payments (id, reference, user_id, method, amount, fee, net_amount, status, sender_name, sender_bank, proof_note, gateway_reference, gateway_response, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, p.reference, p.user_id, p.method, roundMoney(p.amount), roundMoney(p.fee || 0), roundMoney(p.net_amount ?? p.amount),
        p.status, p.sender_name || null, p.sender_bank || null, p.proof_note || null,
        p.gateway_reference || null, p.gateway_response ? JSON.stringify(p.gateway_response) : null, ts, ts
      );
      return this.findPaymentById(id);
    },
    async findPaymentById(id) {
      return mapPayment(db.prepare('SELECT * FROM payments WHERE id = ?').get(id));
    },
    async findPaymentByReference(reference) {
      return mapPayment(db.prepare('SELECT * FROM payments WHERE reference = ?').get(reference));
    },
    async listPayments({ user_id = null, status = null, method = null, limit = 100 } = {}) {
      let sql = `
        SELECT p.*, u.full_name AS user_name, u.email AS user_email
        FROM payments p
        LEFT JOIN users u ON u.id = p.user_id
        WHERE 1=1
      `;
      const params = [];
      if (user_id) { sql += ' AND p.user_id = ?'; params.push(user_id); }
      if (status) { sql += ' AND p.status = ?'; params.push(status); }
      if (method) { sql += ' AND p.method = ?'; params.push(method); }
      sql += ' ORDER BY p.created_at DESC LIMIT ?';
      params.push(limit);
      return db.prepare(sql).all(...params).map(mapPayment);
    },
    async approvePaymentAtomic({ payment_id, actor_id = null, gateway_reference = null, gateway_response = null, description }) {
      return runInTransaction(() => {
        const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(payment_id);
        if (!payment) throw new Error('PAYMENT_NOT_FOUND');
        if (payment.status === 'approved') {
          return { alreadyApproved: true, payment: mapPayment(payment) };
        }
        if (payment.status !== 'pending') {
          const err = new Error(`Payment cannot be approved from status: ${payment.status}`);
          err.statusCode = 409;
          throw err;
        }
        const user = db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(payment.user_id);
        if (!user) throw new Error('USER_NOT_FOUND');
        const creditAmt = roundMoney(payment.net_amount);
        const before = roundMoney(user.wallet_balance);
        const after = roundMoney(before + creditAmt);
        const ts = nowIso();

        db.prepare(`
          UPDATE payments
          SET status = 'approved', gateway_reference = COALESCE(?, gateway_reference), gateway_response = COALESCE(?, gateway_response),
              reviewed_by = ?, reviewed_at = ?, updated_at = ?
          WHERE id = ?
        `).run(gateway_reference, gateway_response ? JSON.stringify(gateway_response) : null, actor_id, ts, ts, payment.id);

        db.prepare('UPDATE users SET wallet_balance = ?, updated_at = ? WHERE id = ?').run(after, ts, payment.user_id);

        db.prepare(`
          INSERT INTO wallet_ledger (id, user_id, direction, amount, balance_before, balance_after, reference, description, actor_id, created_at)
          VALUES (?, ?, 'credit', ?, ?, ?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), payment.user_id, creditAmt, before, after, payment.reference, description || `Wallet funding (${payment.method})`, actor_id, ts);

        db.prepare(`
          INSERT INTO transactions (id, reference, user_id, type, title, face_amount, amount, cost_price, profit, status, provider, provider_reference, meta, created_at, updated_at)
          VALUES (?, ?, ?, 'funding', ?, ?, ?, 0, 0, 'success', ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(), payment.reference, payment.user_id,
          payment.method === 'bank_transfer' ? 'Wallet Funding (Bank Transfer)' : `Wallet Funding (${payment.method})`,
          roundMoney(payment.amount), creditAmt, payment.method, gateway_reference || payment.reference,
          JSON.stringify({ method: payment.method, sender_name: payment.sender_name, sender_bank: payment.sender_bank }),
          ts, ts
        );

        return {
          alreadyApproved: false,
          payment: mapPayment(db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id)),
          balance_before: before,
          balance_after: after
        };
      });
    },
    async rejectPayment({ payment_id, actor_id, reason }) {
      const payment = await this.findPaymentById(payment_id);
      if (!payment) return null;
      if (payment.status !== 'pending') {
        const err = new Error(`Payment cannot be rejected from status: ${payment.status}`);
        err.statusCode = 409;
        throw err;
      }
      const ts = nowIso();
      db.prepare(`
        UPDATE payments SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, rejection_reason = ?, updated_at = ?
        WHERE id = ?
      `).run(actor_id, ts, reason || 'Could not verify transfer', ts, payment_id);
      return this.findPaymentById(payment_id);
    },

    // --- OFFERS ---
    async listOffers({ includeInactive = false } = {}) {
      const sql = includeInactive
        ? 'SELECT * FROM offers ORDER BY sort_order ASC, created_at DESC'
        : 'SELECT * FROM offers WHERE is_active = 1 ORDER BY sort_order ASC, created_at DESC';
      return db.prepare(sql).all().map(mapOffer);
    },
    async createOffer(o) {
      const id = crypto.randomUUID();
      db.prepare(`
        INSERT INTO offers (id, title, description, badge, cta_label, cta_route, is_active, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, o.title, o.description, o.badge, o.cta_label, o.cta_route, o.is_active ? 1 : 0, o.sort_order || 0, nowIso());
      return mapOffer(db.prepare('SELECT * FROM offers WHERE id = ?').get(id));
    },
    async updateOffer(id, o) {
      db.prepare(`
        UPDATE offers SET title = ?, description = ?, badge = ?, cta_label = ?, cta_route = ?, is_active = ?, sort_order = ?
        WHERE id = ?
      `).run(o.title, o.description, o.badge, o.cta_label, o.cta_route, o.is_active ? 1 : 0, o.sort_order || 0, id);
      return mapOffer(db.prepare('SELECT * FROM offers WHERE id = ?').get(id));
    },
    async deleteOffer(id) {
      return db.prepare('DELETE FROM offers WHERE id = ?').run(id).changes > 0;
    },

    // --- NOTIFICATIONS ---
    async createNotification({ user_id = null, title, message, kind = 'info' }) {
      const id = crypto.randomUUID();
      db.prepare(`
        INSERT INTO notifications (id, user_id, title, message, kind, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, 0, ?)
      `).run(id, user_id, title, message, kind, nowIso());
      return mapNotification(db.prepare('SELECT * FROM notifications WHERE id = ?').get(id));
    },
    async listNotifications(userId, limit = 40) {
      return db.prepare(`
        SELECT * FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY created_at DESC LIMIT ?
      `).all(userId, limit).map(mapNotification);
    },
    async markNotificationRead(id, userId) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
    },
    async markAllNotificationsRead(userId) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
    },

    // --- SETTINGS ---
    async getSettings() {
      const rows = db.prepare('SELECT key, value FROM settings').all();
      const map = {};
      for (const r of rows) map[r.key] = r.value;
      return map;
    },
    async updateSettings(updates) {
      const ts = nowIso();
      const stmt = db.prepare(`
        INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
      `);
      for (const [k, v] of Object.entries(updates)) {
        stmt.run(k, String(v ?? ''), ts);
      }
      return this.getSettings();
    },

    // --- ADMIN METRICS ---
    async getAdminSummary() {
      const users = db.prepare(`SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active, COALESCE(SUM(wallet_balance), 0) AS total_wallets FROM users`).get();
      const sales = db.prepare(`
        SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(CASE WHEN status = 'success' THEN amount ELSE 0 END), 0) AS total_sales,
          COALESCE(SUM(CASE WHEN status = 'success' THEN profit ELSE 0 END), 0) AS total_profit,
          SUM(CASE WHEN status = 'success' AND type = 'data' THEN 1 ELSE 0 END) AS data_orders,
          SUM(CASE WHEN status = 'success' AND type = 'airtime' THEN 1 ELSE 0 END) AS airtime_orders
        FROM transactions
        WHERE type IN ('data', 'airtime')
      `).get();
      const payments = db.prepare(`
        SELECT
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
          COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) AS pending_amount,
          COALESCE(SUM(CASE WHEN status = 'approved' THEN net_amount ELSE 0 END), 0) AS approved_total
        FROM payments
      `).get();
      const recentTx = await this.listTransactions({ limit: 8 });
      return {
        total_users: Number(users.total || 0),
        active_users: Number(users.active || 0),
        total_wallet_liability: roundMoney(users.total_wallets || 0),
        total_orders: Number(sales.total_orders || 0),
        data_orders: Number(sales.data_orders || 0),
        airtime_orders: Number(sales.airtime_orders || 0),
        total_sales: roundMoney(sales.total_sales || 0),
        total_profit: roundMoney(sales.total_profit || 0),
        pending_payments_count: Number(payments.pending_count || 0),
        pending_payments_amount: roundMoney(payments.pending_amount || 0),
        approved_funding_total: roundMoney(payments.approved_total || 0),
        recent_transactions: recentTx
      };
    }
  };
}
