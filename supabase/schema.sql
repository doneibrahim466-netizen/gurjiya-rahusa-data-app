-- ==============================================================================
-- GURJIYA RAHUSA DATA APP — Supabase PostgreSQL Schema
-- Apply this script in your Supabase SQL Editor before connecting the backend.
-- Uses NUMERIC(14,2) for exact Nigerian Naira (₦) accounting and atomic RPCs
-- for wallet operations to prevent race conditions or double-spending.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. USERS
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  wallet_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (wallet_balance >= 0),
  referral_code TEXT NOT NULL UNIQUE,
  referred_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  referral_earnings NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  referral_bonus_paid BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PASSWORD RESETS
CREATE TABLE IF NOT EXISTS public.password_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. DATA PLANS
CREATE TABLE IF NOT EXISTS public.data_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  network TEXT NOT NULL CHECK (network IN ('MTN', 'AIRTEL', 'GLO', '9MOBILE')),
  plan_type TEXT NOT NULL CHECK (plan_type IN ('SME', 'GIFTING', 'CORPORATE', 'AWOOF')),
  name TEXT NOT NULL,
  size_label TEXT NOT NULL,
  validity TEXT NOT NULL,
  cost_price NUMERIC(14,2) NOT NULL CHECK (cost_price >= 0),
  selling_price NUMERIC(14,2) NOT NULL CHECK (selling_price >= 0),
  provider_code TEXT NOT NULL,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. AIRTIME RATES
CREATE TABLE IF NOT EXISTS public.airtime_rates (
  network TEXT PRIMARY KEY CHECK (network IN ('MTN', 'AIRTEL', 'GLO', '9MOBILE')),
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 2.00 CHECK (discount_percent >= 0 AND discount_percent <= 30),
  provider_cost_percent NUMERIC(5,2) NOT NULL DEFAULT 97.00 CHECK (provider_cost_percent >= 50 AND provider_cost_percent <= 100),
  min_amount NUMERIC(14,2) NOT NULL DEFAULT 50.00,
  max_amount NUMERIC(14,2) NOT NULL DEFAULT 50000.00,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. TRANSACTIONS (Data, Airtime, Wallet credits/debits, Referral bonus)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('data', 'airtime', 'funding', 'admin_credit', 'admin_debit', 'refund', 'referral_bonus')),
  network TEXT,
  recipient TEXT,
  plan_id UUID REFERENCES public.data_plans(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  face_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  cost_price NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  profit NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'success', 'failed', 'refunded')),
  provider TEXT,
  provider_reference TEXT,
  provider_message TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON public.transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON public.transactions(status);

-- 6. WALLET LEDGER (Immutable audit trail)
CREATE TABLE IF NOT EXISTS public.wallet_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  balance_before NUMERIC(14,2) NOT NULL,
  balance_after NUMERIC(14,2) NOT NULL,
  reference TEXT NOT NULL,
  description TEXT NOT NULL,
  actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_user_created ON public.wallet_ledger(user_id, created_at DESC);

-- 7. PAYMENTS (Paystack, Monnify, Manual Bank Transfer)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('paystack', 'monnify', 'bank_transfer')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  fee NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  net_amount NUMERIC(14,2) NOT NULL CHECK (net_amount > 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'failed')),
  sender_name TEXT,
  sender_bank TEXT,
  proof_note TEXT,
  gateway_reference TEXT,
  gateway_response JSONB,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. SPECIAL OFFERS
CREATE TABLE IF NOT EXISTS public.offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  badge TEXT NOT NULL DEFAULT 'HOT DEAL',
  cta_label TEXT NOT NULL DEFAULT 'Buy Now',
  cta_route TEXT NOT NULL DEFAULT '/data',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info' CHECK (kind IN ('info', 'success', 'warning', 'error')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

-- 10. APP SETTINGS
CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- ROW LEVEL SECURITY (Server uses service_role; client cannot bypass API)
-- ==============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.airtime_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- Public read policies only for non-sensitive catalog items
DROP POLICY IF EXISTS "Public can view active data plans" ON public.data_plans;
CREATE POLICY "Public can view active data plans" ON public.data_plans FOR SELECT USING (is_active = TRUE);
DROP POLICY IF EXISTS "Public can view airtime rates" ON public.airtime_rates;
CREATE POLICY "Public can view airtime rates" ON public.airtime_rates FOR SELECT USING (is_active = TRUE);
DROP POLICY IF EXISTS "Public can view active offers" ON public.offers;
CREATE POLICY "Public can view active offers" ON public.offers FOR SELECT USING (is_active = TRUE);

-- ==============================================================================
-- ATOMIC WALLET FUNCTIONS (Prevent double-spending under concurrent requests)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id UUID,
  p_amount NUMERIC,
  p_reference TEXT,
  p_description TEXT,
  p_actor_id UUID DEFAULT NULL
) RETURNS TABLE(balance_before NUMERIC, balance_after NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_before NUMERIC;
  v_after NUMERIC;
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;

  SELECT wallet_balance INTO v_before
  FROM public.users
  WHERE id = p_user_id
  FOR UPDATE;

  IF v_before IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  IF v_before < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  v_after := v_before - p_amount;

  UPDATE public.users
  SET wallet_balance = v_after, updated_at = NOW()
  WHERE id = p_user_id;

  INSERT INTO public.wallet_ledger(user_id, direction, amount, balance_before, balance_after, reference, description, actor_id)
  VALUES (p_user_id, 'debit', p_amount, v_before, v_after, p_reference, p_description, p_actor_id);

  RETURN QUERY SELECT v_before, v_after;
END;
$$;

CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id UUID,
  p_amount NUMERIC,
  p_reference TEXT,
  p_description TEXT,
  p_actor_id UUID DEFAULT NULL
) RETURNS TABLE(balance_before NUMERIC, balance_after NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_before NUMERIC;
  v_after NUMERIC;
BEGIN
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be positive';
  END IF;

  SELECT wallet_balance INTO v_before
  FROM public.users
  WHERE id = p_user_id
  FOR UPDATE;

  IF v_before IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  v_after := v_before + p_amount;

  UPDATE public.users
  SET wallet_balance = v_after, updated_at = NOW()
  WHERE id = p_user_id;

  INSERT INTO public.wallet_ledger(user_id, direction, amount, balance_before, balance_after, reference, description, actor_id)
  VALUES (p_user_id, 'credit', p_amount, v_before, v_after, p_reference, p_description, p_actor_id);

  RETURN QUERY SELECT v_before, v_after;
END;
$$;
