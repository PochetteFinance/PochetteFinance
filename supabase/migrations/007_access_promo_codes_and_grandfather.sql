-- Pochette Personal Finance — Access Promo Codes (Pro / Plus) & Early-User Pro Grandfathering
-- Safe additive migration:
-- 1. Grants permanent Pro access (`source = 'promo'`) to every existing non-anonymous user.
--    Every new user created after this migration defaults to Free unless they subscribe or redeem a code.
-- 2. Adds server-only `public.access_promo_codes` table and atomic `redeem_access_promo_code` RPC
--    so testers and family can unlock Pro or Plus securely via Supabase Edge Function `monetization`.

-- ============================================================================
-- 1. Grandfather All Existing Non-Anonymous Users to Pro
-- ============================================================================
INSERT INTO public.user_entitlement_grants (
  user_id,
  tier,
  source,
  status,
  starts_at,
  expires_at,
  idempotency_key,
  metadata_json
)
SELECT
  u.id,
  'pro',
  'promo',
  'active',
  NOW(),
  TIMESTAMPTZ '2099-01-01 00:00:00+00',
  'founder_grandfather:' || u.id::text,
  jsonb_build_object('reason', 'early_user_grandfather')
FROM auth.users u
WHERE COALESCE(u.is_anonymous, FALSE) = FALSE
ON CONFLICT (idempotency_key) DO NOTHING;

-- ============================================================================
-- 2. Server-Only Access Promo Codes Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.access_promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code = UPPER(TRIM(code)) AND LENGTH(code) BETWEEN 4 AND 48),
  tier TEXT NOT NULL CHECK (tier IN ('plus', 'pro')),
  duration_days INTEGER CHECK (duration_days IS NULL OR duration_days > 0),
  max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  current_redemptions INTEGER NOT NULL DEFAULT 0 CHECK (current_redemptions >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'expired')),
  expires_at TIMESTAMPTZ,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.access_promo_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.access_promo_codes FROM anon, authenticated, PUBLIC;

-- Seed initial tester & family access codes (editable / pausable anytime in Supabase)
INSERT INTO public.access_promo_codes (code, tier, duration_days, max_redemptions, status, note)
VALUES
  ('POCHETTE-PRO-7X9K', 'pro', NULL, 100, 'active', 'Testers & family full Pro access'),
  ('POCHETTE-PLUS-4M2Q', 'plus', NULL, 100, 'active', 'Testers & family full Plus access')
ON CONFLICT (code) DO NOTHING;

-- ============================================================================
-- 3. Atomic Server-Only Redemption RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.redeem_access_promo_code(
  p_user_id UUID,
  p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm TEXT;
  v_row public.access_promo_codes%ROWTYPE;
  v_idem TEXT;
  v_expires TIMESTAMPTZ;
BEGIN
  v_norm := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_code, '')), '\s+', '', 'g'));
  IF LENGTH(v_norm) < 4 THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'invalid', 'message', 'This promo code is not valid.');
  END IF;

  SELECT *
  INTO v_row
  FROM public.access_promo_codes
  WHERE code = v_norm
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'not_found', 'message', 'This promo code is not valid.');
  END IF;

  IF v_row.status <> 'active' THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'expired', 'message', 'This promo code is no longer active.');
  END IF;

  IF v_row.expires_at IS NOT NULL AND v_row.expires_at <= NOW() THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'expired', 'message', 'This promo code has expired.');
  END IF;

  v_idem := 'access_promo:' || v_row.id::text || ':' || p_user_id::text;
  IF EXISTS (
    SELECT 1 FROM public.user_entitlement_grants WHERE idempotency_key = v_idem
  ) THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'already_used', 'message', 'You have already redeemed this promo code.');
  END IF;

  IF v_row.max_redemptions IS NOT NULL AND v_row.current_redemptions >= v_row.max_redemptions THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'exhausted', 'message', 'This promo code has reached its redemption limit.');
  END IF;

  v_expires := CASE
    WHEN v_row.duration_days IS NULL THEN TIMESTAMPTZ '2099-01-01 00:00:00+00'
    ELSE NOW() + make_interval(days => v_row.duration_days)
  END;

  INSERT INTO public.user_entitlement_grants (
    user_id,
    tier,
    source,
    status,
    starts_at,
    expires_at,
    idempotency_key,
    metadata_json
  ) VALUES (
    p_user_id,
    v_row.tier,
    'promo',
    'active',
    NOW(),
    v_expires,
    v_idem,
    jsonb_build_object('code_id', v_row.id, 'note', COALESCE(v_row.note, ''))
  );

  UPDATE public.access_promo_codes
  SET current_redemptions = current_redemptions + 1,
      updated_at = NOW()
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'outcome', 'redeemed',
    'tier', v_row.tier,
    'expiresAt', v_expires,
    'message', CASE
      WHEN v_row.tier = 'pro' THEN 'Pochette Pro unlocked! Enjoy full access.'
      ELSE 'Pochette Plus unlocked! Enjoy full Plus access.'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_access_promo_code(UUID, TEXT) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_access_promo_code(UUID, TEXT) TO service_role;
