-- Pochette Personal Finance — Monetization, Launch Offer, Promo Codes & Referrals
-- Safe additive migration: preserves all existing users, tables, and financial records.
-- Does NOT activate live billing or grant paid entitlements until a verified billing
-- provider (e.g. RevenueCat) is configured server-side.

-- ============================================================================
-- 1. Authoritative User Entitlements (Billing-Provider Backed)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_entitlements (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'plus', 'pro')),
  status TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('inactive', 'active', 'grace_period', 'expired', 'revoked')),
  provider TEXT NOT NULL DEFAULT 'none' CHECK (provider IN ('none', 'revenuecat')),
  product_id TEXT,
  provider_product_id TEXT,
  has_plus_lifetime BOOLEAN NOT NULL DEFAULT FALSE,
  will_renew BOOLEAN NOT NULL DEFAULT FALSE,
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  last_event_at TIMESTAMPTZ,
  management_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_entitlements_tier_status
  ON public.user_entitlements (tier, status);

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_entitlements_select_own" ON public.user_entitlements;
CREATE POLICY "user_entitlements_select_own" ON public.user_entitlements
  FOR SELECT
  USING (auth.uid() = user_id);

-- Ordinary users may only read their own entitlement row; only service_role /
-- SECURITY DEFINER RPCs may insert or modify entitlement records.
REVOKE ALL ON TABLE public.user_entitlements FROM anon, PUBLIC;
GRANT SELECT ON TABLE public.user_entitlements TO authenticated;

-- ============================================================================
-- 2. Time-Boxed Entitlement Grants (Referral Rewards & Verified Grants)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_entitlement_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('plus', 'pro')),
  source TEXT NOT NULL CHECK (source IN ('referral_setup', 'referral_paid_reward', 'promo')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked', 'superseded')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > starts_at),
  idempotency_key TEXT NOT NULL UNIQUE,
  source_transaction_id TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entitlement_grants_user_active
  ON public.user_entitlement_grants (user_id, status, expires_at DESC);

ALTER TABLE public.user_entitlement_grants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_entitlement_grants_select_own" ON public.user_entitlement_grants;
CREATE POLICY "user_entitlement_grants_select_own" ON public.user_entitlement_grants
  FOR SELECT
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.user_entitlement_grants FROM anon, PUBLIC;
GRANT SELECT ON TABLE public.user_entitlement_grants TO authenticated;

-- ============================================================================
-- 3. Launch Offer Campaigns & Atomic Cap Tracking
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.offer_campaigns (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('plus', 'pro')),
  max_redemptions INTEGER NOT NULL CHECK (max_redemptions > 0),
  completed_count INTEGER NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  intro_price_minor INTEGER NOT NULL CHECK (intro_price_minor >= 0),
  renewal_price_minor INTEGER CHECK (renewal_price_minor IS NULL OR renewal_price_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'USD',
  -- Stays FALSE until real billing provider (RevenueCat) is connected and verified.
  billing_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  customer_facing BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'configured' CHECK (status IN ('configured', 'active', 'cap_reached', 'paused', 'ended')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.offer_campaigns (
  id, product_id, plan, max_redemptions, completed_count,
  intro_price_minor, renewal_price_minor, currency_code,
  billing_enabled, customer_facing, status
)
VALUES
  ('pro_annual_launch', 'pochette_pro_yearly', 'pro', 1000, 0, 2999, 3999, 'USD', FALSE, TRUE, 'configured'),
  ('plus_lifetime_launch', 'pochette_plus_lifetime', 'plus', 1000, 0, 2999, NULL, 'USD', FALSE, TRUE, 'configured')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.offer_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id TEXT NOT NULL REFERENCES public.offer_campaigns(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_transaction_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'refunded', 'charged_back')),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reversed_at TIMESTAMPTZ,
  UNIQUE (campaign_id, user_id),
  UNIQUE (campaign_id, provider_transaction_id)
);

CREATE INDEX IF NOT EXISTS idx_offer_redemptions_campaign_status
  ON public.offer_redemptions (campaign_id, status);

ALTER TABLE public.offer_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offer_redemptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.offer_campaigns, public.offer_redemptions FROM anon, authenticated, PUBLIC;

-- ============================================================================
-- 4. Promo Codes & Redemptions (Server-Only Access — Never Exposed to Clients)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code = UPPER(TRIM(code)) AND LENGTH(code) BETWEEN 3 AND 40),
  campaign_id TEXT NOT NULL,
  eligible_plans TEXT[] NOT NULL CHECK (cardinality(eligible_plans) > 0),
  eligible_purchase_types TEXT[] NOT NULL CHECK (cardinality(eligible_purchase_types) > 0),
  discount_type TEXT NOT NULL CHECK (discount_type IN ('fixed_amount', 'percentage')),
  discount_amount_minor INTEGER CHECK (
    (discount_type = 'fixed_amount' AND discount_amount_minor > 0)
    OR (discount_type = 'percentage' AND discount_amount_minor IS NULL)
  ),
  discount_percent INTEGER CHECK (
    (discount_type = 'percentage' AND discount_percent BETWEEN 1 AND 100)
    OR (discount_type = 'fixed_amount' AND discount_percent IS NULL)
  ),
  currency_code TEXT NOT NULL DEFAULT 'USD',
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  current_redemptions INTEGER NOT NULL DEFAULT 0 CHECK (current_redemptions >= 0),
  per_user_limit INTEGER DEFAULT 1 CHECK (per_user_limit IS NULL OR per_user_limit > 0),
  new_customer_only BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'paused' CHECK (status IN ('active', 'paused', 'expired')),
  stackable BOOLEAN NOT NULL DEFAULT FALSE,
  attribution_tag TEXT,
  billing_provider_offer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.promo_code_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_code_id UUID NOT NULL REFERENCES public.promo_codes(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_transaction_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'refunded', 'charged_back')),
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reversed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_code_user
  ON public.promo_code_redemptions (promo_code_id, user_id, status);

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_code_redemptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.promo_codes, public.promo_code_redemptions FROM anon, authenticated, PUBLIC;

-- ============================================================================
-- 5. Referral Profiles, Attributions & Immutable Reward Audit Trail
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.referral_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (code = UPPER(TRIM(code)) AND LENGTH(code) BETWEEN 4 AND 24),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.referral_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referral_profiles_select_own" ON public.referral_profiles;
CREATE POLICY "referral_profiles_select_own" ON public.referral_profiles
  FOR SELECT
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.referral_profiles FROM anon, PUBLIC;
GRANT SELECT ON TABLE public.referral_profiles TO authenticated;

CREATE TABLE IF NOT EXISTS public.referral_attributions (
  invitee_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  inviter_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'setup_rewarded', 'paid_rewarded')),
  attributed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  first_wallet_id TEXT,
  first_wallet_completed_at TIMESTAMPTZ,
  setup_reward_granted_at TIMESTAMPTZ,
  paid_conversion_tx_id TEXT UNIQUE,
  paid_reward_granted_at TIMESTAMPTZ,
  CHECK (inviter_user_id <> invitee_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_attributions_inviter
  ON public.referral_attributions (inviter_user_id, attributed_at DESC);

ALTER TABLE public.referral_attributions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referral_attributions_select_participant" ON public.referral_attributions;
CREATE POLICY "referral_attributions_select_participant" ON public.referral_attributions
  FOR SELECT
  USING (auth.uid() = inviter_user_id OR auth.uid() = invitee_user_id);

REVOKE ALL ON TABLE public.referral_attributions FROM anon, PUBLIC;
GRANT SELECT ON TABLE public.referral_attributions TO authenticated;

CREATE TABLE IF NOT EXISTS public.referral_reward_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invitee_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  beneficiary_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'attribution_created',
      'setup_reward_granted',
      'paid_reward_granted',
      'paid_reward_capped',
      'paid_reward_revoked'
    )
  ),
  reward_tier TEXT CHECK (reward_tier IN ('plus', 'pro')),
  reward_days INTEGER CHECK (reward_days IS NULL OR reward_days > 0),
  counts_toward_annual_cap BOOLEAN NOT NULL DEFAULT FALSE,
  provider_transaction_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'skipped', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_reward_events_inviter_cap
  ON public.referral_reward_events (inviter_user_id, counts_toward_annual_cap, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referral_reward_events_beneficiary
  ON public.referral_reward_events (beneficiary_user_id, created_at DESC);

ALTER TABLE public.referral_reward_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referral_reward_events_select_own" ON public.referral_reward_events;
CREATE POLICY "referral_reward_events_select_own" ON public.referral_reward_events
  FOR SELECT
  USING (auth.uid() = inviter_user_id OR auth.uid() = beneficiary_user_id);

REVOKE ALL ON TABLE public.referral_reward_events FROM anon, PUBLIC;
GRANT SELECT ON TABLE public.referral_reward_events TO authenticated;

-- ============================================================================
-- 6. Idempotent Verified Billing Webhook Event Log (Server-Only)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.billing_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  product_id TEXT,
  provider_transaction_id TEXT,
  event_timestamp TIMESTAMPTZ NOT NULL,
  is_sandbox BOOLEAN NOT NULL DEFAULT FALSE,
  outcome TEXT NOT NULL,
  payload_sanitized JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_webhook_user_ts
  ON public.billing_webhook_events (user_id, event_timestamp DESC);

ALTER TABLE public.billing_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.billing_webhook_events FROM anon, authenticated, PUBLIC;

-- ============================================================================
-- 7. Atomic SECURITY DEFINER RPCs
-- ============================================================================

-- 7a. Get or generate a unique personal referral code for the signed-in user
CREATE OR REPLACE FUNCTION public.get_or_create_referral_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT;
  v_attempt INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT code INTO v_code FROM public.referral_profiles WHERE user_id = v_uid;
  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    v_code := 'POCH-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));
    BEGIN
      INSERT INTO public.referral_profiles (user_id, code)
      VALUES (v_uid, v_code)
      ON CONFLICT (user_id) DO NOTHING;

      SELECT code INTO v_code FROM public.referral_profiles WHERE user_id = v_uid;
      IF v_code IS NOT NULL THEN
        RETURN v_code;
      END IF;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 8 THEN
        RAISE EXCEPTION 'Could not allocate a unique referral code.';
      END IF;
    END;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_referral_code() FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_referral_code() TO authenticated;

-- 7b. Attribute at most ONE inviter to a newly signed-up user (within signup window)
CREATE OR REPLACE FUNCTION public.claim_referral_attribution(
  p_code TEXT,
  p_signup_window_hours INTEGER DEFAULT 168
)
RETURNS TABLE(ok BOOLEAN, code TEXT, message TEXT, attributed_code TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_norm TEXT := UPPER(TRIM(COALESCE(p_code, '')));
  v_inviter UUID;
  v_existing public.referral_attributions%ROWTYPE;
  v_user_created TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN
    RETURN QUERY SELECT FALSE, 'unauthenticated', 'Sign in first.', NULL::TEXT;
    RETURN;
  END IF;

  IF v_norm = '' THEN
    RETURN QUERY SELECT FALSE, 'invalid_code', 'Enter a valid referral code.', NULL::TEXT;
    RETURN;
  END IF;

  -- Check if already attributed (at most one inviter per account)
  SELECT * INTO v_existing FROM public.referral_attributions WHERE invitee_user_id = v_uid;
  IF FOUND THEN
    IF v_existing.referral_code = v_norm THEN
      RETURN QUERY SELECT TRUE, 'already_attributed', 'Referral code already applied to your account.', v_existing.referral_code;
    ELSE
      RETURN QUERY SELECT FALSE, 'already_attributed', 'Your account already has a referral code applied.', v_existing.referral_code;
    END IF;
    RETURN;
  END IF;

  SELECT user_id INTO v_inviter FROM public.referral_profiles WHERE public.referral_profiles.code = v_norm;
  IF v_inviter IS NULL THEN
    RETURN QUERY SELECT FALSE, 'invalid_code', 'This referral code was not found.', NULL::TEXT;
    RETURN;
  END IF;

  IF v_inviter = v_uid THEN
    RETURN QUERY SELECT FALSE, 'self_referral', 'You cannot use your own referral code.', NULL::TEXT;
    RETURN;
  END IF;

  SELECT created_at INTO v_user_created FROM auth.users WHERE id = v_uid;
  IF v_user_created IS NOT NULL
     AND NOW() > (v_user_created + make_interval(hours => GREATEST(1, p_signup_window_hours))) THEN
    RETURN QUERY SELECT FALSE, 'window_expired', 'Referral codes must be applied within 7 days of creating your account.', NULL::TEXT;
    RETURN;
  END IF;

  INSERT INTO public.referral_attributions (invitee_user_id, inviter_user_id, referral_code, status)
  VALUES (v_uid, v_inviter, v_norm, 'joined')
  ON CONFLICT (invitee_user_id) DO NOTHING;

  INSERT INTO public.referral_reward_events (
    inviter_user_id, invitee_user_id, beneficiary_user_id,
    event_type, idempotency_key, status
  )
  VALUES (
    v_inviter, v_uid, v_uid,
    'attribution_created',
    'attribution:' || v_uid::TEXT,
    'applied'
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN QUERY SELECT TRUE, 'attributed', 'Referral code applied! Set up your first wallet to unlock 14 days of Plus for both of you.', v_norm;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_referral_attribution(TEXT, INTEGER) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_referral_attribution(TEXT, INTEGER) TO authenticated;

-- 7c. Atomically grant 14 days of Plus to BOTH invitee and inviter on first-wallet setup
CREATE OR REPLACE FUNCTION public.complete_referral_first_wallet(p_wallet_id TEXT)
RETURNS TABLE(reward_granted BOOLEAN, expires_at TIMESTAMPTZ, reason TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attr public.referral_attributions%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_expires TIMESTAMPTZ := v_now + INTERVAL '14 days';
BEGIN
  IF v_uid IS NULL THEN
    RETURN QUERY SELECT FALSE, NULL::TIMESTAMPTZ, 'unauthenticated';
    RETURN;
  END IF;

  IF NULLIF(TRIM(COALESCE(p_wallet_id, '')), '') IS NULL THEN
    RETURN QUERY SELECT FALSE, NULL::TIMESTAMPTZ, 'wallet_required';
    RETURN;
  END IF;

  -- Lock attribution row for idempotent single-claim execution
  SELECT * INTO v_attr
  FROM public.referral_attributions
  WHERE invitee_user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::TIMESTAMPTZ, 'no_attribution';
    RETURN;
  END IF;

  IF v_attr.setup_reward_granted_at IS NOT NULL THEN
    RETURN QUERY SELECT FALSE, NULL::TIMESTAMPTZ, 'already_claimed';
    RETURN;
  END IF;

  IF v_attr.inviter_user_id = v_uid THEN
    RETURN QUERY SELECT FALSE, NULL::TIMESTAMPTZ, 'self_referral';
    RETURN;
  END IF;

  UPDATE public.referral_attributions
  SET status = 'setup_rewarded',
      first_wallet_id = TRIM(p_wallet_id),
      first_wallet_completed_at = v_now,
      setup_reward_granted_at = v_now
  WHERE invitee_user_id = v_uid;

  -- Grant 14 days of temporary Plus to invitee (no payment method required)
  INSERT INTO public.user_entitlement_grants (
    user_id, tier, source, status, starts_at, expires_at, idempotency_key, metadata_json
  )
  VALUES (
    v_uid, 'plus', 'referral_setup', 'active', v_now, v_expires,
    'referral_setup:' || v_uid::TEXT || ':invitee',
    jsonb_build_object('inviter_user_id', v_attr.inviter_user_id, 'wallet_id', TRIM(p_wallet_id))
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  -- Grant 14 days of temporary Plus to inviter
  INSERT INTO public.user_entitlement_grants (
    user_id, tier, source, status, starts_at, expires_at, idempotency_key, metadata_json
  )
  VALUES (
    v_attr.inviter_user_id, 'plus', 'referral_setup', 'active', v_now, v_expires,
    'referral_setup:' || v_uid::TEXT || ':inviter',
    jsonb_build_object('invitee_user_id', v_uid)
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  -- Audit trail events
  INSERT INTO public.referral_reward_events (
    inviter_user_id, invitee_user_id, beneficiary_user_id,
    event_type, reward_tier, reward_days, counts_toward_annual_cap, idempotency_key, status
  )
  VALUES
    (v_attr.inviter_user_id, v_uid, v_uid, 'setup_reward_granted', 'plus', 14, FALSE, 'setup_evt:' || v_uid::TEXT || ':invitee', 'applied'),
    (v_attr.inviter_user_id, v_uid, v_attr.inviter_user_id, 'setup_reward_granted', 'plus', 14, FALSE, 'setup_evt:' || v_uid::TEXT || ':inviter', 'applied')
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN QUERY SELECT TRUE, v_expires, 'granted';
END;
$$;

REVOKE ALL ON FUNCTION public.complete_referral_first_wallet(TEXT) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_referral_first_wallet(TEXT) TO authenticated;

-- 7d. Service-role-only verified billing event processor (atomic launch cap + 6/yr referral cap)
CREATE OR REPLACE FUNCTION public.process_verified_billing_event(
  p_provider TEXT,
  p_provider_event_id TEXT,
  p_event_type TEXT,
  p_user_id UUID,
  p_product_id TEXT,
  p_provider_product_id TEXT,
  p_transaction_id TEXT,
  p_event_timestamp TIMESTAMPTZ,
  p_expires_at TIMESTAMPTZ,
  p_is_sandbox BOOLEAN DEFAULT FALSE,
  p_offer_campaign_id TEXT DEFAULT NULL,
  p_payload_sanitized JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE(processed BOOLEAN, outcome TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_ent public.user_entitlements%ROWTYPE;
  v_campaign public.offer_campaigns%ROWTYPE;
  v_attr public.referral_attributions%ROWTYPE;
  v_inviter_ent public.user_entitlements%ROWTYPE;
  v_paid_rewards_last_year INTEGER;
  v_tier TEXT := 'free';
  v_is_lifetime BOOLEAN := FALSE;
  v_now TIMESTAMPTZ := NOW();
  v_reward_tier TEXT;
BEGIN
  -- 1. Idempotency check on provider_event_id
  IF EXISTS (SELECT 1 FROM public.billing_webhook_events WHERE provider_event_id = p_provider_event_id) THEN
    RETURN QUERY SELECT FALSE, 'duplicate_event';
    RETURN;
  END IF;

  -- 2. Out-of-order stale event guard
  SELECT * INTO v_existing_ent FROM public.user_entitlements WHERE user_id = p_user_id FOR UPDATE;
  IF FOUND AND v_existing_ent.last_event_at IS NOT NULL AND p_event_timestamp < v_existing_ent.last_event_at THEN
    INSERT INTO public.billing_webhook_events (
      provider, provider_event_id, event_type, user_id, product_id,
      provider_transaction_id, event_timestamp, is_sandbox, outcome, payload_sanitized
    ) VALUES (
      p_provider, p_provider_event_id, p_event_type, p_user_id, p_product_id,
      p_transaction_id, p_event_timestamp, p_is_sandbox, 'ignored_out_of_order', p_payload_sanitized
    );
    RETURN QUERY SELECT FALSE, 'ignored_out_of_order';
    RETURN;
  END IF;

  -- Map internal product to tier
  IF p_product_id IN ('pochette_pro_monthly', 'pochette_pro_yearly', 'pochette_pro_addon_monthly', 'pochette_pro_addon_yearly') THEN
    v_tier := 'pro';
  ELSIF p_product_id IN ('pochette_plus_monthly', 'pochette_plus_yearly', 'pochette_plus_lifetime') THEN
    v_tier := 'plus';
    v_is_lifetime := (p_product_id = 'pochette_plus_lifetime');
  END IF;

  -- 3. Update user_entitlements based on event type (sandbox never alters production caps/rewards)
  IF p_event_type IN ('initial_purchase', 'renewal') AND NOT p_is_sandbox AND v_tier <> 'free' THEN
    INSERT INTO public.user_entitlements (
      user_id, tier, status, provider, product_id, provider_product_id,
      has_plus_lifetime, will_renew, starts_at, expires_at, last_event_at, updated_at
    ) VALUES (
      p_user_id, v_tier, 'active', p_provider, p_product_id, p_provider_product_id,
      v_is_lifetime, NOT v_is_lifetime, p_event_timestamp, p_expires_at, p_event_timestamp, v_now
    )
    ON CONFLICT (user_id) DO UPDATE SET
      tier = EXCLUDED.tier,
      status = 'active',
      provider = EXCLUDED.provider,
      product_id = EXCLUDED.product_id,
      provider_product_id = EXCLUDED.provider_product_id,
      has_plus_lifetime = public.user_entitlements.has_plus_lifetime OR EXCLUDED.has_plus_lifetime,
      will_renew = EXCLUDED.will_renew,
      expires_at = EXCLUDED.expires_at,
      last_event_at = EXCLUDED.last_event_at,
      updated_at = v_now;

    -- 4. Atomic launch offer cap increment (completed eligible production purchases only)
    IF p_event_type = 'initial_purchase' AND p_offer_campaign_id IS NOT NULL THEN
      SELECT * INTO v_campaign FROM public.offer_campaigns WHERE id = p_offer_campaign_id FOR UPDATE;
      IF FOUND AND v_campaign.billing_enabled AND v_campaign.completed_count < v_campaign.max_redemptions THEN
        INSERT INTO public.offer_redemptions (
          campaign_id, user_id, provider, provider_transaction_id, status
        ) VALUES (
          p_offer_campaign_id, p_user_id, p_provider, p_transaction_id, 'completed'
        )
        ON CONFLICT DO NOTHING;

        IF FOUND THEN
          UPDATE public.offer_campaigns
          SET completed_count = completed_count + 1,
              status = CASE WHEN completed_count + 1 >= max_redemptions THEN 'cap_reached' ELSE 'active' END,
              updated_at = v_now
          WHERE id = p_offer_campaign_id;
        END IF;
      END IF;
    END IF;

    -- 5. Paid referral conversion reward (1 month of inviter's current paid plan, capped at 6/rolling 12m)
    IF p_event_type = 'initial_purchase' THEN
      SELECT * INTO v_attr
      FROM public.referral_attributions
      WHERE invitee_user_id = p_user_id
        AND paid_conversion_tx_id IS NULL
      FOR UPDATE;

      IF FOUND AND v_attr.inviter_user_id <> p_user_id THEN
        -- Lock inviter profile row to serialize concurrent cap checks per inviter
        PERFORM 1 FROM public.referral_profiles WHERE user_id = v_attr.inviter_user_id FOR UPDATE;

        SELECT COUNT(*) INTO v_paid_rewards_last_year
        FROM public.referral_reward_events
        WHERE inviter_user_id = v_attr.inviter_user_id
          AND counts_toward_annual_cap = TRUE
          AND status = 'applied'
          AND created_at > (v_now - INTERVAL '365 days');

        SELECT * INTO v_inviter_ent FROM public.user_entitlements WHERE user_id = v_attr.inviter_user_id;
        v_reward_tier := CASE
          WHEN v_inviter_ent.status = 'active' AND v_inviter_ent.tier = 'pro' THEN 'pro'
          ELSE 'plus'
        END;

        UPDATE public.referral_attributions
        SET status = 'paid_rewarded',
            paid_conversion_tx_id = p_transaction_id,
            paid_reward_granted_at = v_now
        WHERE invitee_user_id = p_user_id;

        IF v_paid_rewards_last_year < 6 THEN
          INSERT INTO public.user_entitlement_grants (
            user_id, tier, source, status, starts_at, expires_at,
            idempotency_key, source_transaction_id
          ) VALUES (
            v_attr.inviter_user_id, v_reward_tier, 'referral_paid_reward', 'active',
            v_now, v_now + INTERVAL '30 days',
            'referral_paid:' || p_transaction_id,
            p_transaction_id
          ) ON CONFLICT (idempotency_key) DO NOTHING;

          INSERT INTO public.referral_reward_events (
            inviter_user_id, invitee_user_id, beneficiary_user_id,
            event_type, reward_tier, reward_days, counts_toward_annual_cap,
            provider_transaction_id, idempotency_key, status
          ) VALUES (
            v_attr.inviter_user_id, p_user_id, v_attr.inviter_user_id,
            'paid_reward_granted', v_reward_tier, 30, TRUE,
            p_transaction_id, 'paid_evt:' || p_transaction_id, 'applied'
          ) ON CONFLICT (idempotency_key) DO NOTHING;
        ELSE
          INSERT INTO public.referral_reward_events (
            inviter_user_id, invitee_user_id, beneficiary_user_id,
            event_type, reward_tier, counts_toward_annual_cap,
            provider_transaction_id, idempotency_key, status
          ) VALUES (
            v_attr.inviter_user_id, p_user_id, v_attr.inviter_user_id,
            'paid_reward_capped', v_reward_tier, FALSE,
            p_transaction_id, 'paid_evt:' || p_transaction_id, 'skipped'
          ) ON CONFLICT (idempotency_key) DO NOTHING;
        END IF;
      END IF;
    END IF;

  ELSIF p_event_type IN ('refund', 'chargeback') AND NOT p_is_sandbox THEN
    -- Revoke active entitlement; if user holds permanent Plus Lifetime and the
    -- refunded/revoked product is a Pro add-on, downgrade cleanly to permanent Plus.
    UPDATE public.user_entitlements
    SET status = CASE WHEN has_plus_lifetime AND p_product_id <> 'pochette_plus_lifetime' THEN 'active' ELSE 'revoked' END,
        will_renew = FALSE,
        tier = CASE WHEN has_plus_lifetime AND p_product_id <> 'pochette_plus_lifetime' THEN 'plus' ELSE 'free' END,
        expires_at = CASE WHEN has_plus_lifetime AND p_product_id <> 'pochette_plus_lifetime' THEN NULL ELSE expires_at END,
        has_plus_lifetime = CASE WHEN p_product_id = 'pochette_plus_lifetime' THEN FALSE ELSE has_plus_lifetime END,
        last_event_at = p_event_timestamp,
        updated_at = v_now
    WHERE user_id = p_user_id;

    -- Reverse launch offer redemption count if this purchase consumed a slot
    UPDATE public.offer_redemptions
    SET status = CASE WHEN p_event_type = 'chargeback' THEN 'charged_back' ELSE 'refunded' END,
        reversed_at = v_now
    WHERE provider_transaction_id = p_transaction_id AND status = 'completed';

    IF FOUND THEN
      UPDATE public.offer_campaigns c
      SET completed_count = GREATEST(0, c.completed_count - 1),
          status = CASE WHEN c.billing_enabled AND GREATEST(0, c.completed_count - 1) < c.max_redemptions THEN 'active' ELSE c.status END,
          updated_at = v_now
      FROM public.offer_redemptions r
      WHERE r.provider_transaction_id = p_transaction_id AND r.campaign_id = c.id;
    END IF;

    -- Revoke any paid referral reward issued for this refunded transaction
    UPDATE public.user_entitlement_grants
    SET status = 'revoked', updated_at = v_now
    WHERE source = 'referral_paid_reward' AND source_transaction_id = p_transaction_id AND status = 'active';

    UPDATE public.referral_reward_events
    SET status = 'revoked'
    WHERE provider_transaction_id = p_transaction_id AND event_type = 'paid_reward_granted' AND status = 'applied';

  ELSIF p_event_type = 'cancellation' AND NOT p_is_sandbox THEN
    UPDATE public.user_entitlements
    SET will_renew = FALSE, last_event_at = p_event_timestamp, updated_at = v_now
    WHERE user_id = p_user_id;

  ELSIF p_event_type = 'expiration' AND NOT p_is_sandbox THEN
    UPDATE public.user_entitlements
    SET status = CASE WHEN has_plus_lifetime THEN 'active' ELSE 'expired' END,
        tier = CASE WHEN has_plus_lifetime THEN 'plus' ELSE 'free' END,
        expires_at = CASE WHEN has_plus_lifetime THEN NULL ELSE expires_at END,
        will_renew = FALSE,
        last_event_at = p_event_timestamp,
        updated_at = v_now
    WHERE user_id = p_user_id;
  END IF;

  INSERT INTO public.billing_webhook_events (
    provider, provider_event_id, event_type, user_id, product_id,
    provider_transaction_id, event_timestamp, is_sandbox, outcome, payload_sanitized
  ) VALUES (
    p_provider, p_provider_event_id, p_event_type, p_user_id, p_product_id,
    p_transaction_id, p_event_timestamp, p_is_sandbox,
    CASE WHEN p_is_sandbox THEN 'ignored_sandbox' ELSE 'processed' END,
    p_payload_sanitized
  );

  RETURN QUERY SELECT TRUE, CASE WHEN p_is_sandbox THEN 'ignored_sandbox' ELSE 'processed' END;
END;
$$;

-- Strictly server/service_role only — NEVER executable by anon or ordinary authenticated users!
REVOKE ALL ON FUNCTION public.process_verified_billing_event(
  TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, BOOLEAN, TEXT, JSONB
) FROM anon, authenticated, PUBLIC;
