import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';
import { roundMoney, hashPassword, generateReferralCode } from '../utils/crypto.js';
import { SEED_DATA_PLANS, SEED_AIRTIME_RATES, SEED_OFFERS, SEED_SETTINGS } from './seed.js';

function num(v) {
  return roundMoney(v || 0);
}

export function createSupabaseDb() {
  const supabase = createClient(config.supabaseUrl, config.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  function assertOk(res, context) {
    if (res.error) {
      const err = new Error(`${context}: ${res.error.message}`);
      err.statusCode = 500;
      throw err;
    }
    return res.data;
  }

  async function init() {
    const { count: planCount } = await supabase.from('data_plans').select('id', { count: 'exact', head: true });
    if (!planCount) {
      await supabase.from('data_plans').insert(SEED_DATA_PLANS);
    }
    const { count: rateCount } = await supabase.from('airtime_rates').select('network', { count: 'exact', head: true });
    if (!rateCount) {
      await supabase.from('airtime_rates').insert(SEED_AIRTIME_RATES);
    }
    const { count: offerCount } = await supabase.from('offers').select('id', { count: 'exact', head: true });
    if (!offerCount) {
      await supabase.from('offers').insert(SEED_OFFERS);
    }
    for (const [key, value] of Object.entries(SEED_SETTINGS)) {
      await supabase.from('settings').upsert({ key, value: String(value ?? '') }, { onConflict: 'key', ignoreDuplicates: true });
    }

    const { email, password, name, phone } = config.adminBootstrap;
    if (email && password) {
      const { data: existing } = await supabase.from('users').select('id').eq('email', email).maybeSingle();
      if (!existing) {
        const password_hash = await hashPassword(password);
        await supabase.from('users').insert({
          full_name: name,
          email,
          phone,
          password_hash,
          role: 'admin',
          referral_code: generateReferralCode(name)
        });
        console.log(`[ADMIN] Bootstrapped Supabase admin account for ${email}`);
      }
    }
  }

  return {
    mode: 'supabase',
    init,

    async findUserByEmail(email) {
      const { data, error } = await supabase.from('users').select('*').ilike('email', email).maybeSingle();
      if (error) throw error;
      return data ? { ...data, wallet_balance: num(data.wallet_balance), referral_earnings: num(data.referral_earnings) } : null;
    },
    async findUserById(id) {
      const { data, error } = await supabase.from('users').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? { ...data, wallet_balance: num(data.wallet_balance), referral_earnings: num(data.referral_earnings) } : null;
    },
    async findUserByReferralCode(code) {
      if (!code) return null;
      const { data, error } = await supabase.from('users').select('*').ilike('referral_code', code).maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async createUser(payload) {
      const data = assertOk(
        await supabase.from('users').insert({ ...payload, email: payload.email.toLowerCase() }).select('*').single(),
        'createUser'
      );
      return { ...data, wallet_balance: num(data.wallet_balance), referral_earnings: num(data.referral_earnings) };
    },
    async updateUser(id, patch) {
      const data = assertOk(
        await supabase.from('users').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select('*').single(),
        'updateUser'
      );
      return { ...data, wallet_balance: num(data.wallet_balance), referral_earnings: num(data.referral_earnings) };
    },
    async listUsers({ search = '', limit = 100 } = {}) {
      let query = supabase.from('users').select('*').order('created_at', { ascending: false }).limit(limit);
      if (search.trim()) {
        const s = search.trim();
        query = query.or(`full_name.ilike.%${s}%,email.ilike.%${s}%,phone.ilike.%${s}%`);
      }
      return assertOk(await query, 'listUsers').map((u) => ({ ...u, wallet_balance: num(u.wallet_balance), referral_earnings: num(u.referral_earnings) }));
    },
    async listReferrals(userId) {
      return assertOk(
        await supabase.from('users').select('id,full_name,email,phone,referral_bonus_paid,created_at').eq('referred_by', userId).order('created_at', { ascending: false }),
        'listReferrals'
      );
    },

    async createPasswordReset(payload) {
      return assertOk(await supabase.from('password_resets').insert(payload).select('*').single(), 'createPasswordReset');
    },
    async findValidPasswordReset(token_hash) {
      const { data, error } = await supabase
        .from('password_resets')
        .select('*')
        .eq('token_hash', token_hash)
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async markPasswordResetUsed(id) {
      assertOk(await supabase.from('password_resets').update({ used_at: new Date().toISOString() }).eq('id', id), 'markPasswordResetUsed');
    },

    async listPasskeysByUserId(userId) {
      return assertOk(
        await supabase.from('passkeys').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
        'listPasskeysByUserId'
      );
    },
    async findPasskeyByCredentialId(credentialId) {
      const { data, error } = await supabase.from('passkeys').select('*').eq('credential_id', credentialId).maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async createPasskey(payload) {
      return assertOk(await supabase.from('passkeys').insert(payload).select('*').single(), 'createPasskey');
    },
    async updatePasskeyCounter(id, counter) {
      assertOk(await supabase.from('passkeys').update({ counter }).eq('id', id), 'updatePasskeyCounter');
    },

    async debitWalletAtomic({ user_id, amount, reference, description, actor_id = null }) {
      const { data, error } = await supabase.rpc('debit_wallet', {
        p_user_id: user_id,
        p_amount: num(amount),
        p_reference: reference,
        p_description: description,
        p_actor_id: actor_id
      });
      if (error) {
        if (error.message.includes('INSUFFICIENT_BALANCE')) {
          const err = new Error('Insufficient wallet balance');
          err.code = 'INSUFFICIENT_BALANCE';
          err.statusCode = 400;
          throw err;
        }
        throw error;
      }
      const row = Array.isArray(data) ? data[0] : data;
      return { balance_before: num(row.balance_before), balance_after: num(row.balance_after) };
    },
    async creditWalletAtomic({ user_id, amount, reference, description, actor_id = null }) {
      const { data, error } = await supabase.rpc('credit_wallet', {
        p_user_id: user_id,
        p_amount: num(amount),
        p_reference: reference,
        p_description: description,
        p_actor_id: actor_id
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return { balance_before: num(row.balance_before), balance_after: num(row.balance_after) };
    },
    async listWalletLedger(userId, limit = 50) {
      return assertOk(
        await supabase.from('wallet_ledger').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(limit),
        'listWalletLedger'
      ).map((r) => ({ ...r, amount: num(r.amount), balance_before: num(r.balance_before), balance_after: num(r.balance_after) }));
    },

    async listDataPlans({ network = null, includeInactive = false } = {}) {
      let query = supabase.from('data_plans').select('*').order('network').order('sort_order').order('selling_price');
      if (network) query = query.eq('network', network);
      if (!includeInactive) query = query.eq('is_active', true);
      return assertOk(await query, 'listDataPlans').map((p) => ({ ...p, cost_price: num(p.cost_price), selling_price: num(p.selling_price) }));
    },
    async findDataPlanById(id) {
      const { data, error } = await supabase.from('data_plans').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? { ...data, cost_price: num(data.cost_price), selling_price: num(data.selling_price) } : null;
    },
    async createDataPlan(plan) {
      return assertOk(await supabase.from('data_plans').insert(plan).select('*').single(), 'createDataPlan');
    },
    async updateDataPlan(id, patch) {
      return assertOk(await supabase.from('data_plans').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select('*').single(), 'updateDataPlan');
    },
    async deleteDataPlan(id) {
      assertOk(await supabase.from('data_plans').delete().eq('id', id), 'deleteDataPlan');
      return true;
    },

    async listAirtimeRates() {
      return assertOk(await supabase.from('airtime_rates').select('*').order('network'), 'listAirtimeRates').map((r) => ({
        ...r,
        discount_percent: Number(r.discount_percent),
        provider_cost_percent: Number(r.provider_cost_percent),
        min_amount: num(r.min_amount),
        max_amount: num(r.max_amount)
      }));
    },
    async findAirtimeRate(network) {
      const { data, error } = await supabase.from('airtime_rates').select('*').eq('network', network).maybeSingle();
      if (error) throw error;
      return data ? { ...data, discount_percent: Number(data.discount_percent), provider_cost_percent: Number(data.provider_cost_percent), min_amount: num(data.min_amount), max_amount: num(data.max_amount) } : null;
    },
    async updateAirtimeRate(network, patch) {
      return assertOk(await supabase.from('airtime_rates').update({ ...patch, updated_at: new Date().toISOString() }).eq('network', network).select('*').single(), 'updateAirtimeRate');
    },

    async createTransaction(tx) {
      return assertOk(await supabase.from('transactions').insert(tx).select('*').single(), 'createTransaction');
    },
    async findTransactionById(id) {
      const { data, error } = await supabase.from('transactions').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async findTransactionByReference(reference) {
      const { data, error } = await supabase.from('transactions').select('*').eq('reference', reference).maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async updateTransaction(id, patch) {
      return assertOk(await supabase.from('transactions').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select('*').single(), 'updateTransaction');
    },
    async listTransactions({ user_id = null, type = null, status = null, search = '', limit = 100 } = {}) {
      let query = supabase.from('transactions').select('*, users(full_name,email)').order('created_at', { ascending: false }).limit(limit);
      if (user_id) query = query.eq('user_id', user_id);
      if (type) query = query.eq('type', type);
      if (status) query = query.eq('status', status);
      if (search.trim()) {
        const s = search.trim();
        query = query.or(`reference.ilike.%${s}%,title.ilike.%${s}%,recipient.ilike.%${s}%`);
      }
      return assertOk(await query, 'listTransactions').map((t) => ({
        ...t,
        user_name: t.users?.full_name || null,
        user_email: t.users?.email || null,
        amount: num(t.amount),
        face_amount: num(t.face_amount),
        cost_price: num(t.cost_price),
        profit: num(t.profit)
      }));
    },

    async createPayment(p) {
      return assertOk(await supabase.from('payments').insert(p).select('*').single(), 'createPayment');
    },
    async findPaymentById(id) {
      const { data, error } = await supabase.from('payments').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async findPaymentByReference(reference) {
      const { data, error } = await supabase.from('payments').select('*').eq('reference', reference).maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async listPayments({ user_id = null, status = null, method = null, limit = 100 } = {}) {
      let query = supabase.from('payments').select('*, users!payments_user_id_fkey(full_name,email)').order('created_at', { ascending: false }).limit(limit);
      if (user_id) query = query.eq('user_id', user_id);
      if (status) query = query.eq('status', status);
      if (method) query = query.eq('method', method);
      return assertOk(await query, 'listPayments').map((p) => ({
        ...p,
        user_name: p.users?.full_name || null,
        user_email: p.users?.email || null,
        amount: num(p.amount),
        fee: num(p.fee),
        net_amount: num(p.net_amount)
      }));
    },
    async approvePaymentAtomic({ payment_id, actor_id = null, gateway_reference = null, gateway_response = null, description }) {
      const payment = await this.findPaymentById(payment_id);
      if (!payment) throw new Error('PAYMENT_NOT_FOUND');
      if (payment.status === 'approved') return { alreadyApproved: true, payment };
      if (payment.status !== 'pending') {
        const err = new Error(`Payment cannot be approved from status: ${payment.status}`);
        err.statusCode = 409;
        throw err;
      }
      const { data: claimed } = await supabase
        .from('payments')
        .update({
          status: 'approved',
          gateway_reference: gateway_reference || payment.gateway_reference,
          gateway_response: gateway_response || payment.gateway_response,
          reviewed_by: actor_id,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', payment_id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();
      if (!claimed) return { alreadyApproved: true, payment: await this.findPaymentById(payment_id) };

      const wallet = await this.creditWalletAtomic({
        user_id: claimed.user_id,
        amount: claimed.net_amount,
        reference: claimed.reference,
        description: description || `Wallet funding (${claimed.method})`,
        actor_id
      });
      await this.createTransaction({
        reference: claimed.reference,
        user_id: claimed.user_id,
        type: 'funding',
        title: claimed.method === 'bank_transfer' ? 'Wallet Funding (Bank Transfer)' : `Wallet Funding (${claimed.method})`,
        face_amount: claimed.amount,
        amount: claimed.net_amount,
        cost_price: 0,
        profit: 0,
        status: 'success',
        provider: claimed.method,
        provider_reference: gateway_reference || claimed.reference,
        meta: { method: claimed.method }
      });
      return { alreadyApproved: false, payment: claimed, ...wallet };
    },
    async rejectPayment({ payment_id, actor_id, reason }) {
      return assertOk(
        await supabase.from('payments').update({
          status: 'rejected',
          reviewed_by: actor_id,
          reviewed_at: new Date().toISOString(),
          rejection_reason: reason || 'Could not verify transfer',
          updated_at: new Date().toISOString()
        }).eq('id', payment_id).eq('status', 'pending').select('*').maybeSingle(),
        'rejectPayment'
      );
    },

    async listOffers({ includeInactive = false } = {}) {
      let query = supabase.from('offers').select('*').order('sort_order').order('created_at', { ascending: false });
      if (!includeInactive) query = query.eq('is_active', true);
      return assertOk(await query, 'listOffers');
    },
    async createOffer(o) {
      return assertOk(await supabase.from('offers').insert(o).select('*').single(), 'createOffer');
    },
    async updateOffer(id, o) {
      return assertOk(await supabase.from('offers').update(o).eq('id', id).select('*').single(), 'updateOffer');
    },
    async deleteOffer(id) {
      assertOk(await supabase.from('offers').delete().eq('id', id), 'deleteOffer');
      return true;
    },

    async createNotification(n) {
      return assertOk(await supabase.from('notifications').insert(n).select('*').single(), 'createNotification');
    },
    async listNotifications(userId, limit = 40) {
      return assertOk(
        await supabase.from('notifications').select('*').or(`user_id.eq.${userId},user_id.is.null`).order('created_at', { ascending: false }).limit(limit),
        'listNotifications'
      );
    },
    async markNotificationRead(id, userId) {
      await supabase.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', userId);
    },
    async markAllNotificationsRead(userId) {
      await supabase.from('notifications').update({ is_read: true }).eq('user_id', userId);
    },

    async getSettings() {
      const rows = assertOk(await supabase.from('settings').select('key,value'), 'getSettings');
      const map = {};
      for (const r of rows) map[r.key] = r.value;
      return map;
    },
    async updateSettings(updates) {
      const rows = Object.entries(updates).map(([key, value]) => ({ key, value: String(value ?? ''), updated_at: new Date().toISOString() }));
      assertOk(await supabase.from('settings').upsert(rows, { onConflict: 'key' }), 'updateSettings');
      return this.getSettings();
    },

    async getAdminSummary() {
      const [users, txs, payments, recent] = await Promise.all([
        this.listUsers({ limit: 5000 }),
        this.listTransactions({ limit: 5000 }),
        this.listPayments({ limit: 5000 }),
        this.listTransactions({ limit: 8 })
      ]);
      const orders = txs.filter((t) => t.type === 'data' || t.type === 'airtime');
      const okOrders = orders.filter((t) => t.status === 'success');
      const pendingPay = payments.filter((p) => p.status === 'pending');
      return {
        total_users: users.length,
        active_users: users.filter((u) => u.status === 'active').length,
        total_wallet_liability: num(users.reduce((s, u) => s + num(u.wallet_balance), 0)),
        total_orders: orders.length,
        data_orders: okOrders.filter((t) => t.type === 'data').length,
        airtime_orders: okOrders.filter((t) => t.type === 'airtime').length,
        total_sales: num(okOrders.reduce((s, t) => s + num(t.amount), 0)),
        total_profit: num(okOrders.reduce((s, t) => s + num(t.profit), 0)),
        pending_payments_count: pendingPay.length,
        pending_payments_amount: num(pendingPay.reduce((s, p) => s + num(p.amount), 0)),
        approved_funding_total: num(payments.filter((p) => p.status === 'approved').reduce((s, p) => s + num(p.net_amount), 0)),
        recent_transactions: recent
      };
    }
  };
}
