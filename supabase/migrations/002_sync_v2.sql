-- Pochette Personal Finance — Sync v2 Migration
-- Adds:
--   1. user_sync_state (ledger_epoch for atomic cross-device resets, base_currency sync)
--   2. server_updated_at monotonic timestamps on all synced tables (eliminates clock skew & missed offline edits)
--   3. deleted_at tombstone support on exchange_rates
--   4. Conflict-guard triggers preventing stale offline writes from overwriting newer rows or resurrecting tombstones
--   5. Atomic reset_user_ledger() RPC that wipes all cloud tables in FK order and increments ledger_epoch
--   6. Supabase Realtime publication membership for live cross-device sync

-- ============================================================================
-- 1. User Sync State (Epoch + Financial Settings)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_sync_state (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  ledger_epoch BIGINT NOT NULL DEFAULT 1 CHECK (ledger_epoch >= 1),
  reset_at TIMESTAMPTZ,
  base_currency TEXT,
  settings_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_sync_state_user_isolation" ON public.user_sync_state;
CREATE POLICY "user_sync_state_user_isolation" ON public.user_sync_state
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

REVOKE ALL ON TABLE public.user_sync_state FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_sync_state TO authenticated;

-- ============================================================================
-- 2. Soft-delete Tombstone on Exchange Rates
-- ============================================================================
ALTER TABLE public.exchange_rates
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_fx_deleted ON public.exchange_rates (deleted_at);

-- ============================================================================
-- 3. Monotonic Server Timestamps (server_updated_at) on All Synced Tables
-- ============================================================================
ALTER TABLE public.categories            ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.accounts              ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.exchange_rates        ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.vehicles              ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.savings_goals         ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.recurring_rules       ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.transactions          ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.budgets               ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.goal_contributions    ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.recurring_occurrences ADD COLUMN IF NOT EXISTS server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_categories_user_server_updated            ON public.categories (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounts_user_server_updated              ON public.accounts (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_exchange_rates_user_server_updated        ON public.exchange_rates (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicles_user_server_updated              ON public.vehicles (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_savings_goals_user_server_updated         ON public.savings_goals (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_recurring_rules_user_server_updated       ON public.recurring_rules (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_user_server_updated          ON public.transactions (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_budgets_user_server_updated               ON public.budgets (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_goal_contributions_user_server_updated    ON public.goal_contributions (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_recurring_occurrences_user_server_updated ON public.recurring_occurrences (user_id, server_updated_at DESC);

-- ============================================================================
-- 4. Server-Side Conflict Guard + server_updated_at Triggers
-- ============================================================================
CREATE OR REPLACE FUNCTION public.sync_guard_versioned_row()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.version < OLD.version THEN
      RETURN OLD;
    END IF;
    IF NEW.version = OLD.version AND NEW.updated_at < OLD.updated_at THEN
      RETURN OLD;
    END IF;
    IF NEW.version = OLD.version AND NEW.updated_at = OLD.updated_at
       AND OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      RETURN OLD;
    END IF;
  END IF;
  NEW.server_updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_guard_exchange_rate_row()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.updated_at < OLD.updated_at THEN
      RETURN OLD;
    END IF;
    IF NEW.updated_at = OLD.updated_at
       AND OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      RETURN OLD;
    END IF;
  END IF;
  NEW.server_updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_stamp_server_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.server_updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_stamp_state_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'categories',
    'accounts',
    'vehicles',
    'savings_goals',
    'recurring_rules',
    'transactions',
    'budgets',
    'goal_contributions'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_sync_guard_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_sync_guard_%I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sync_guard_versioned_row();',
      tbl,
      tbl
    );
  END LOOP;
END
$$;

DROP TRIGGER IF EXISTS trg_sync_guard_exchange_rates ON public.exchange_rates;
CREATE TRIGGER trg_sync_guard_exchange_rates
  BEFORE INSERT OR UPDATE ON public.exchange_rates
  FOR EACH ROW EXECUTE FUNCTION public.sync_guard_exchange_rate_row();

DROP TRIGGER IF EXISTS trg_sync_stamp_recurring_occurrences ON public.recurring_occurrences;
CREATE TRIGGER trg_sync_stamp_recurring_occurrences
  BEFORE INSERT OR UPDATE ON public.recurring_occurrences
  FOR EACH ROW EXECUTE FUNCTION public.sync_stamp_server_updated_at();

DROP TRIGGER IF EXISTS trg_sync_stamp_user_sync_state ON public.user_sync_state;
CREATE TRIGGER trg_sync_stamp_user_sync_state
  BEFORE INSERT OR UPDATE ON public.user_sync_state
  FOR EACH ROW EXECUTE FUNCTION public.sync_stamp_state_updated_at();

-- ============================================================================
-- 5. Atomic Cloud Ledger Reset RPC (Propagates Across All Signed-In Devices)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reset_user_ledger(p_base_currency TEXT DEFAULT NULL)
RETURNS TABLE(ledger_epoch BIGINT, reset_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := NOW();
  v_epoch BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to reset cloud ledger.' USING ERRCODE = '42501';
  END IF;

  -- Delete in strict child-before-parent foreign-key order
  DELETE FROM public.recurring_occurrences WHERE user_id = v_uid;
  DELETE FROM public.goal_contributions    WHERE user_id = v_uid;
  DELETE FROM public.transactions          WHERE user_id = v_uid;
  DELETE FROM public.budgets               WHERE user_id = v_uid;
  DELETE FROM public.recurring_rules       WHERE user_id = v_uid;
  DELETE FROM public.savings_goals         WHERE user_id = v_uid;
  DELETE FROM public.vehicles              WHERE user_id = v_uid;
  DELETE FROM public.exchange_rates        WHERE user_id = v_uid;
  DELETE FROM public.accounts              WHERE user_id = v_uid;
  DELETE FROM public.categories            WHERE user_id = v_uid;

  INSERT INTO public.user_sync_state (
    user_id,
    ledger_epoch,
    reset_at,
    base_currency,
    settings_updated_at,
    updated_at
  )
  VALUES (
    v_uid,
    2,
    v_now,
    NULLIF(TRIM(COALESCE(p_base_currency, '')), ''),
    v_now,
    v_now
  )
  ON CONFLICT (user_id) DO UPDATE SET
    ledger_epoch        = public.user_sync_state.ledger_epoch + 1,
    reset_at            = v_now,
    base_currency       = NULLIF(TRIM(COALESCE(EXCLUDED.base_currency, '')), ''),
    settings_updated_at = v_now,
    updated_at          = v_now
  RETURNING public.user_sync_state.ledger_epoch INTO v_epoch;

  RETURN QUERY SELECT v_epoch, v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_user_ledger(TEXT) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_user_ledger(TEXT) TO authenticated;

-- ============================================================================
-- 6. Enable Supabase Realtime for Cross-Device Live Sync
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'user_sync_state',
      'categories',
      'accounts',
      'exchange_rates',
      'vehicles',
      'savings_goals',
      'recurring_rules',
      'transactions',
      'budgets',
      'goal_contributions',
      'recurring_occurrences'
    ] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
      END IF;
    END LOOP;
  END IF;
END
$$;
