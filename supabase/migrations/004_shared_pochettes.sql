-- ============================================================================
-- Pochette — Shared Pochettes Migration (004_shared_pochettes.sql)
--
-- Safe, additive, idempotent migration evolving Pochette from a single-user
-- ledger into a multi-workspace collaborative platform with strict RLS,
-- server-side entitlement enforcement, cross-workspace FK isolation,
-- atomic invitation acceptance, expense splitting, and audit history.
--
-- Non-destructive guarantees:
--   1. Every existing user receives exactly one private personal workspace.
--   2. Every existing financial row is preserved and linked to that workspace.
--   3. Pre-migration and post-migration row counts & balance sums are asserted.
--   4. No existing pricing, offers, lifetime entitlements, or user data are lost.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Core Workspace Tables
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) BETWEEN 1 AND 80),
  description TEXT,
  type TEXT NOT NULL DEFAULT 'personal'
    CHECK (type IN ('personal', 'couple', 'family', 'trip', 'household', 'friends', 'custom')),
  icon TEXT NOT NULL DEFAULT 'wallet',
  accent_color TEXT,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  base_currency TEXT NOT NULL DEFAULT 'USD',
  is_personal BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'read_only', 'archived')),
  restricted_reason TEXT
    CHECK (restricted_reason IS NULL OR restricted_reason IN (
      'owner_downgraded_free',
      'owner_downgraded_plus_limit',
      'owner_downgraded_plus_member_limit',
      'archived'
    )),
  is_plus_selected BOOLEAN NOT NULL DEFAULT FALSE,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

-- Prevent duplicate personal workspaces per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_unique_personal
  ON public.workspaces (owner_user_id)
  WHERE is_personal = TRUE AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_active
  ON public.workspaces (owner_user_id, is_personal, status)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  permissions_json JSONB NOT NULL DEFAULT '{
    "editOwnTransactionsOnly": false,
    "manageAccounts": true,
    "manageBudgets": true,
    "manageGoals": true,
    "exportData": true,
    "inviteMembers": false
  }'::jsonb,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user_active
  ON public.workspace_members (user_id, workspace_id)
  WHERE removed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace_active
  ON public.workspace_members (workspace_id, role)
  WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.workspace_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  inviter_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  inviter_name TEXT NOT NULL DEFAULT 'A Pochette member',
  invited_email TEXT,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('editor', 'viewer')),
  permissions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Cryptographic SHA-256 hex digest of the opaque share token; raw token is never stored.
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspace_invitations_ws_status
  ON public.workspace_invitations (workspace_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.workspace_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT 'Member',
  action_type TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  summary TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspace_activity_ws_created
  ON public.workspace_activity (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.workspace_member_preferences (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, user_id),
  notify_invites BOOLEAN NOT NULL DEFAULT TRUE,
  notify_member_joined BOOLEAN NOT NULL DEFAULT TRUE,
  notify_budget_limit BOOLEAN NOT NULL DEFAULT TRUE,
  notify_large_expense BOOLEAN NOT NULL DEFAULT TRUE,
  large_expense_threshold_minor BIGINT NOT NULL DEFAULT 10000 CHECK (large_expense_threshold_minor >= 0),
  notify_recurring_due BOOLEAN NOT NULL DEFAULT TRUE,
  notify_goal_milestone BOOLEAN NOT NULL DEFAULT TRUE,
  notify_settlement BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workspace_sync_state (
  workspace_id UUID PRIMARY KEY REFERENCES public.workspaces(id) ON DELETE CASCADE,
  ledger_epoch BIGINT NOT NULL DEFAULT 1 CHECK (ledger_epoch >= 1),
  reset_at TIMESTAMPTZ,
  base_currency TEXT,
  settings_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. Expense Splitting & Settlement Tables
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.expense_splits (
  id TEXT NOT NULL,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, id),
  transaction_id TEXT NOT NULL,
  paid_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  paid_by_name TEXT NOT NULL DEFAULT 'Member',
  payers_json JSONB,
  method TEXT NOT NULL CHECK (method IN ('equal', 'exact', 'percentage', 'shares')),
  total_amount_minor BIGINT NOT NULL CHECK (total_amount_minor >= 0),
  currency_code TEXT NOT NULL,
  exchange_rate_to_base DOUBLE PRECISION CHECK (exchange_rate_to_base IS NULL OR exchange_rate_to_base > 0),
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_expense_splits_ws_tx
  ON public.expense_splits (workspace_id, transaction_id)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.expense_split_participants (
  id TEXT NOT NULL,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, id),
  split_id TEXT NOT NULL,
  FOREIGN KEY (workspace_id, split_id)
    REFERENCES public.expense_splits(workspace_id, id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  display_name TEXT NOT NULL DEFAULT 'Member',
  owed_amount_minor BIGINT NOT NULL CHECK (owed_amount_minor >= 0),
  share_value DOUBLE PRECISION,
  is_payer BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_split_participants_ws_split
  ON public.expense_split_participants (workspace_id, split_id);

CREATE TABLE IF NOT EXISTS public.expense_settlements (
  id TEXT NOT NULL,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, id),
  from_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  from_name TEXT NOT NULL DEFAULT 'Member',
  to_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  to_name TEXT NOT NULL DEFAULT 'Member',
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency_code TEXT NOT NULL,
  exchange_rate_to_base DOUBLE PRECISION CHECK (exchange_rate_to_base IS NULL OR exchange_rate_to_base > 0),
  note TEXT,
  settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  linked_transaction_id TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  CHECK (from_user_id <> to_user_id)
);

CREATE INDEX IF NOT EXISTS idx_expense_settlements_ws_settled
  ON public.expense_settlements (workspace_id, settled_at DESC)
  WHERE deleted_at IS NULL;

-- ============================================================================
-- 3. Safe Zero-Data-Loss Backfill of Existing Users & Financial Tables
-- ============================================================================
ALTER TABLE public.categories            ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.accounts              ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.exchange_rates        ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.vehicles              ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.savings_goals         ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.recurring_rules       ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.transactions          ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.budgets               ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.goal_contributions    ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;
ALTER TABLE public.recurring_occurrences ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

-- Attribution metadata on transactions & key financial entities
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS created_by_name TEXT;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS updated_by_name TEXT;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS linked_personal_transaction_id TEXT;

ALTER TABLE public.accounts     ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.budgets      ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.savings_goals ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.recurring_rules ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Idempotent personal workspace creation & row backfill with pre/post validation
DO $$
DECLARE
  v_pre_tx_count BIGINT;
  v_pre_acc_count BIGINT;
  v_pre_bal_sum NUMERIC;
  v_post_tx_count BIGINT;
  v_post_acc_count BIGINT;
  v_post_bal_sum NUMERIC;
  v_uid RECORD;
  v_ws_id UUID;
BEGIN
  SELECT COUNT(*) INTO v_pre_tx_count FROM public.transactions;
  SELECT COUNT(*), COALESCE(SUM(current_balance_minor), 0)
    INTO v_pre_acc_count, v_pre_bal_sum
  FROM public.accounts;

  -- Create a personal workspace for every existing auth user who doesn't have one yet
  FOR v_uid IN
    SELECT
      u.id AS user_id,
      COALESCE(
        NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''),
        NULLIF(TRIM(u.raw_user_meta_data->>'name'), ''),
        SPLIT_PART(COALESCE(u.email, ''), '@', 1),
        'Me'
      ) AS display_name,
      u.email AS email,
      COALESCE(s.base_currency, 'USD') AS base_currency,
      COALESCE(s.ledger_epoch, 1) AS ledger_epoch,
      s.reset_at AS reset_at
    FROM auth.users u
    LEFT JOIN public.user_sync_state s ON s.user_id = u.id
  LOOP
    SELECT id INTO v_ws_id
    FROM public.workspaces
    WHERE owner_user_id = v_uid.user_id
      AND is_personal = TRUE
      AND deleted_at IS NULL
    LIMIT 1;

    IF v_ws_id IS NULL THEN
      INSERT INTO public.workspaces (
        name, type, icon, owner_user_id, base_currency, is_personal, status
      )
      VALUES (
        'Personal Pochette', 'personal', 'wallet', v_uid.user_id, v_uid.base_currency, TRUE, 'active'
      )
      RETURNING id INTO v_ws_id;
    END IF;

    INSERT INTO public.workspace_members (workspace_id, user_id, display_name, email, role)
    VALUES (v_ws_id, v_uid.user_id, v_uid.display_name, v_uid.email, 'owner')
    ON CONFLICT (workspace_id, user_id) DO NOTHING;

    INSERT INTO public.workspace_sync_state (workspace_id, ledger_epoch, reset_at, base_currency)
    VALUES (v_ws_id, v_uid.ledger_epoch, v_uid.reset_at, v_uid.base_currency)
    ON CONFLICT (workspace_id) DO NOTHING;
  END LOOP;

  -- Backfill workspace_id on all 10 existing financial tables
  UPDATE public.categories t
     SET workspace_id = w.id
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.accounts t
     SET workspace_id = w.id, created_by = COALESCE(t.created_by, t.user_id)
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.exchange_rates t
     SET workspace_id = w.id
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.vehicles t
     SET workspace_id = w.id
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.savings_goals t
     SET workspace_id = w.id, created_by = COALESCE(t.created_by, t.user_id)
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.recurring_rules t
     SET workspace_id = w.id, created_by = COALESCE(t.created_by, t.user_id)
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.transactions t
     SET workspace_id = w.id,
         created_by = COALESCE(t.created_by, t.user_id),
         updated_by = COALESCE(t.updated_by, t.user_id)
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.budgets t
     SET workspace_id = w.id, created_by = COALESCE(t.created_by, t.user_id)
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.goal_contributions t
     SET workspace_id = w.id
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  UPDATE public.recurring_occurrences t
     SET workspace_id = w.id
    FROM public.workspaces w
   WHERE t.workspace_id IS NULL AND w.owner_user_id = t.user_id AND w.is_personal = TRUE AND w.deleted_at IS NULL;

  -- Post-migration integrity verification
  SELECT COUNT(*) INTO v_post_tx_count FROM public.transactions WHERE workspace_id IS NOT NULL;
  SELECT COUNT(*), COALESCE(SUM(current_balance_minor), 0)
    INTO v_post_acc_count, v_post_bal_sum
  FROM public.accounts WHERE workspace_id IS NOT NULL;

  IF v_pre_tx_count <> v_post_tx_count
     OR v_pre_acc_count <> v_post_acc_count
     OR v_pre_bal_sum <> v_post_bal_sum THEN
    RAISE EXCEPTION 'Workspace backfill validation failed (tx % vs %, acc % vs %, bal % vs %)',
      v_pre_tx_count, v_post_tx_count, v_pre_acc_count, v_post_acc_count, v_pre_bal_sum, v_post_bal_sum;
  END IF;
END
$$;

-- Enforce NOT NULL workspace_id now that all rows are backfilled
ALTER TABLE public.categories            ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.accounts              ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.exchange_rates        ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.vehicles              ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.savings_goals         ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.recurring_rules       ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.transactions          ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.budgets               ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.goal_contributions    ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.recurring_occurrences ALTER COLUMN workspace_id SET NOT NULL;

-- ============================================================================
-- 4. Upgrade Composite Keys & FKs from (user_id, id) to (workspace_id, id)
--    Prevents cross-workspace FK references at the database engine level.
-- ============================================================================
DO $$
DECLARE
  r RECORD;
BEGIN
  -- Only migrate PKs if transactions still uses (user_id, id)
  IF EXISTS (
    SELECT 1
    FROM information_schema.key_column_usage
    WHERE table_schema = 'public'
      AND table_name = 'transactions'
      AND constraint_name = 'transactions_pkey'
      AND column_name = 'user_id'
  ) THEN
    -- Drop old composite foreign keys referencing (user_id, id)
    FOR r IN
      SELECT conrelid::regclass AS tbl, conname
      FROM pg_constraint
      WHERE contype = 'f'
        AND connamespace = 'public'::regnamespace
        AND conrelid::regclass::TEXT IN (
          'categories', 'savings_goals', 'recurring_rules', 'transactions',
          'budgets', 'goal_contributions', 'recurring_occurrences'
        )
        AND confrelid::regclass::TEXT IN (
          'categories', 'accounts', 'vehicles', 'savings_goals', 'recurring_rules', 'transactions'
        )
    LOOP
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I;', r.tbl, r.conname);
    END LOOP;

    -- Replace primary keys with (workspace_id, id)
    ALTER TABLE public.recurring_occurrences DROP CONSTRAINT IF EXISTS recurring_occurrences_pkey;
    ALTER TABLE public.goal_contributions    DROP CONSTRAINT IF EXISTS goal_contributions_pkey;
    ALTER TABLE public.budgets               DROP CONSTRAINT IF EXISTS budgets_pkey;
    ALTER TABLE public.transactions          DROP CONSTRAINT IF EXISTS transactions_pkey;
    ALTER TABLE public.recurring_rules       DROP CONSTRAINT IF EXISTS recurring_rules_pkey;
    ALTER TABLE public.savings_goals         DROP CONSTRAINT IF EXISTS savings_goals_pkey;
    ALTER TABLE public.vehicles              DROP CONSTRAINT IF EXISTS vehicles_pkey;
    ALTER TABLE public.exchange_rates        DROP CONSTRAINT IF EXISTS exchange_rates_pkey;
    ALTER TABLE public.accounts              DROP CONSTRAINT IF EXISTS accounts_pkey;
    ALTER TABLE public.categories            DROP CONSTRAINT IF EXISTS categories_pkey;

    ALTER TABLE public.categories            ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.accounts              ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.exchange_rates        ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.vehicles              ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.savings_goals         ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.recurring_rules       ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.transactions          ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.budgets               ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.goal_contributions    ADD PRIMARY KEY (workspace_id, id);
    ALTER TABLE public.recurring_occurrences ADD PRIMARY KEY (workspace_id, id);

    -- Re-add strict same-workspace foreign keys
    ALTER TABLE public.categories
      ADD CONSTRAINT fk_categories_parent_ws
      FOREIGN KEY (workspace_id, parent_id) REFERENCES public.categories(workspace_id, id) ON DELETE SET NULL (parent_id);

    ALTER TABLE public.savings_goals
      ADD CONSTRAINT fk_goals_account_ws
      FOREIGN KEY (workspace_id, linked_account_id) REFERENCES public.accounts(workspace_id, id) ON DELETE SET NULL (linked_account_id);

    ALTER TABLE public.recurring_rules
      ADD CONSTRAINT fk_recurring_category_ws
      FOREIGN KEY (workspace_id, category_id) REFERENCES public.categories(workspace_id, id) ON DELETE SET NULL (category_id),
      ADD CONSTRAINT fk_recurring_account_ws
      FOREIGN KEY (workspace_id, account_id) REFERENCES public.accounts(workspace_id, id) ON DELETE RESTRICT,
      ADD CONSTRAINT fk_recurring_to_account_ws
      FOREIGN KEY (workspace_id, to_account_id) REFERENCES public.accounts(workspace_id, id) ON DELETE SET NULL (to_account_id);

    ALTER TABLE public.transactions
      ADD CONSTRAINT fk_tx_account_ws
      FOREIGN KEY (workspace_id, account_id) REFERENCES public.accounts(workspace_id, id) ON DELETE RESTRICT,
      ADD CONSTRAINT fk_tx_to_account_ws
      FOREIGN KEY (workspace_id, to_account_id) REFERENCES public.accounts(workspace_id, id) ON DELETE SET NULL (to_account_id),
      ADD CONSTRAINT fk_tx_category_ws
      FOREIGN KEY (workspace_id, category_id) REFERENCES public.categories(workspace_id, id) ON DELETE SET NULL (category_id),
      ADD CONSTRAINT fk_tx_subcategory_ws
      FOREIGN KEY (workspace_id, subcategory_id) REFERENCES public.categories(workspace_id, id) ON DELETE SET NULL (subcategory_id),
      ADD CONSTRAINT fk_tx_recurring_ws
      FOREIGN KEY (workspace_id, recurring_id) REFERENCES public.recurring_rules(workspace_id, id) ON DELETE SET NULL (recurring_id),
      ADD CONSTRAINT fk_tx_goal_ws
      FOREIGN KEY (workspace_id, savings_goal_id) REFERENCES public.savings_goals(workspace_id, id) ON DELETE SET NULL (savings_goal_id),
      ADD CONSTRAINT fk_tx_vehicle_ws
      FOREIGN KEY (workspace_id, vehicle_id) REFERENCES public.vehicles(workspace_id, id) ON DELETE SET NULL (vehicle_id);

    ALTER TABLE public.budgets
      ADD CONSTRAINT fk_budgets_category_ws
      FOREIGN KEY (workspace_id, category_id) REFERENCES public.categories(workspace_id, id) ON DELETE SET NULL (category_id);

    ALTER TABLE public.goal_contributions
      ADD CONSTRAINT fk_goal_contrib_goal_ws
      FOREIGN KEY (workspace_id, goal_id) REFERENCES public.savings_goals(workspace_id, id) ON DELETE CASCADE,
      ADD CONSTRAINT fk_goal_contrib_account_ws
      FOREIGN KEY (workspace_id, account_id) REFERENCES public.accounts(workspace_id, id) ON DELETE SET NULL (account_id);

    ALTER TABLE public.recurring_occurrences
      ADD CONSTRAINT fk_rec_occ_rule_ws
      FOREIGN KEY (workspace_id, recurring_id) REFERENCES public.recurring_rules(workspace_id, id) ON DELETE CASCADE,
      ADD CONSTRAINT fk_rec_occ_tx_ws
      FOREIGN KEY (workspace_id, transaction_id) REFERENCES public.transactions(workspace_id, id) ON DELETE SET NULL (transaction_id);

    -- Enforce unique recurring generation per workspace (prevents duplicate generation across devices/members)
    DROP INDEX IF EXISTS public.idx_tx_recurring_unique;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_recurring_ws_unique
      ON public.transactions (workspace_id, recurring_id, recurring_occurrence_date)
      WHERE recurring_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL AND deleted_at IS NULL;

    ALTER TABLE public.recurring_occurrences
      DROP CONSTRAINT IF EXISTS recurring_occurrences_user_id_recurring_id_due_date_key;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_rec_occ_ws_unique
      ON public.recurring_occurrences (workspace_id, recurring_id, due_date);
  END IF;
END
$$;

-- Link expense_splits & expense_settlements strictly inside the same workspace
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_splits_tx_ws') THEN
    ALTER TABLE public.expense_splits
      ADD CONSTRAINT fk_splits_tx_ws
      FOREIGN KEY (workspace_id, transaction_id) REFERENCES public.transactions(workspace_id, id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_settlements_tx_ws') THEN
    ALTER TABLE public.expense_settlements
      ADD CONSTRAINT fk_settlements_tx_ws
      FOREIGN KEY (workspace_id, linked_transaction_id) REFERENCES public.transactions(workspace_id, id) ON DELETE SET NULL (linked_transaction_id);
  END IF;
END
$$;

-- Workspace-scoped performance indexes
CREATE INDEX IF NOT EXISTS idx_categories_ws_server_updated            ON public.categories (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounts_ws_server_updated              ON public.accounts (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_exchange_rates_ws_server_updated        ON public.exchange_rates (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicles_ws_server_updated              ON public.vehicles (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_savings_goals_ws_server_updated         ON public.savings_goals (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_recurring_rules_ws_server_updated       ON public.recurring_rules (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_ws_occurred                ON public.transactions (workspace_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_ws_server_updated          ON public.transactions (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_budgets_ws_server_updated               ON public.budgets (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_goal_contributions_ws_server_updated    ON public.goal_contributions (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_recurring_occurrences_ws_server_updated ON public.recurring_occurrences (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_expense_splits_ws_server_updated        ON public.expense_splits (workspace_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_expense_settlements_ws_server_updated   ON public.expense_settlements (workspace_id, server_updated_at DESC);

-- Sync conflict triggers on splits & settlements
DROP TRIGGER IF EXISTS trg_sync_guard_expense_splits ON public.expense_splits;
CREATE TRIGGER trg_sync_guard_expense_splits
  BEFORE INSERT OR UPDATE ON public.expense_splits
  FOR EACH ROW EXECUTE FUNCTION public.sync_guard_versioned_row();

DROP TRIGGER IF EXISTS trg_sync_guard_expense_settlements ON public.expense_settlements;
CREATE TRIGGER trg_sync_guard_expense_settlements
  BEFORE INSERT OR UPDATE ON public.expense_settlements
  FOR EACH ROW EXECUTE FUNCTION public.sync_guard_versioned_row();

-- ============================================================================
-- 5. Centralized Server-Side Entitlement & Authorization Functions
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_effective_user_tier(p_user_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ent public.user_entitlements%ROWTYPE;
  v_grant_tier TEXT;
  v_tier TEXT := 'free';
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 'free';
  END IF;

  SELECT * INTO v_ent FROM public.user_entitlements WHERE user_id = p_user_id;
  IF FOUND THEN
    IF v_ent.has_plus_lifetime THEN
      v_tier := 'plus';
    END IF;
    IF v_ent.status IN ('active', 'grace_period')
       AND (v_ent.expires_at IS NULL OR v_ent.expires_at > NOW()) THEN
      IF v_ent.tier = 'pro' THEN
        RETURN 'pro';
      ELSIF v_ent.tier = 'plus' THEN
        v_tier := 'plus';
      END IF;
    END IF;
  END IF;

  SELECT tier INTO v_grant_tier
  FROM public.user_entitlement_grants
  WHERE user_id = p_user_id
    AND status = 'active'
    AND expires_at > NOW()
  ORDER BY CASE tier WHEN 'pro' THEN 2 WHEN 'plus' THEN 1 ELSE 0 END DESC, expires_at DESC
  LIMIT 1;

  IF v_grant_tier = 'pro' THEN
    RETURN 'pro';
  ELSIF v_grant_tier = 'plus' THEN
    RETURN 'plus';
  END IF;

  RETURN v_tier;
END;
$$;

CREATE OR REPLACE FUNCTION public.workspace_active_member_count(p_workspace_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::INTEGER
  FROM public.workspace_members
  WHERE workspace_id = p_workspace_id
    AND removed_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.workspace_is_writable(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ws public.workspaces%ROWTYPE;
  v_owner_tier TEXT;
  v_member_count INTEGER;
  v_owned_shared_count INTEGER;
BEGIN
  SELECT * INTO v_ws FROM public.workspaces WHERE id = p_workspace_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;
  IF v_ws.is_personal THEN
    RETURN TRUE;
  END IF;
  IF v_ws.status <> 'active' THEN
    RETURN FALSE;
  END IF;

  v_owner_tier := public.get_effective_user_tier(v_ws.owner_user_id);
  IF v_owner_tier = 'free' THEN
    RETURN FALSE;
  END IF;

  v_member_count := public.workspace_active_member_count(p_workspace_id);

  IF v_owner_tier = 'plus' THEN
    IF v_member_count > 2 THEN
      RETURN FALSE;
    END IF;
    SELECT COUNT(*)::INTEGER INTO v_owned_shared_count
    FROM public.workspaces
    WHERE owner_user_id = v_ws.owner_user_id
      AND is_personal = FALSE
      AND deleted_at IS NULL
      AND status <> 'archived';
    IF v_owned_shared_count > 1 AND NOT v_ws.is_plus_selected THEN
      RETURN FALSE;
    END IF;
    RETURN TRUE;
  END IF;

  -- Pro owner
  RETURN v_member_count <= 10;
END;
$$;

CREATE OR REPLACE FUNCTION public.can_read_workspace(p_workspace_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.workspace_members m
    JOIN public.workspaces w ON w.id = m.workspace_id
    WHERE m.workspace_id = p_workspace_id
      AND m.user_id = p_user_id
      AND m.removed_at IS NULL
      AND w.deleted_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.can_write_workspace(
  p_workspace_id UUID,
  p_user_id UUID,
  p_permission TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.workspace_members%ROWTYPE;
  v_ws public.workspaces%ROWTYPE;
  v_owner_tier TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_ws FROM public.workspaces WHERE id = p_workspace_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_member
  FROM public.workspace_members
  WHERE workspace_id = p_workspace_id
    AND user_id = p_user_id
    AND removed_at IS NULL;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF NOT public.workspace_is_writable(p_workspace_id) THEN
    RETURN FALSE;
  END IF;

  IF v_member.role = 'owner' THEN
    RETURN TRUE;
  END IF;

  IF v_member.role = 'viewer' THEN
    RETURN FALSE;
  END IF;

  -- Editor role: apply Pro granular permissions if owner is Pro
  IF p_permission IS NOT NULL THEN
    v_owner_tier := public.get_effective_user_tier(v_ws.owner_user_id);
    IF v_owner_tier = 'pro' THEN
      RETURN COALESCE((v_member.permissions_json->>p_permission)::BOOLEAN, TRUE);
    END IF;
  END IF;

  RETURN TRUE;
END;
$$;

-- Prevent modifying workspace_id or created_by on financial UPDATEs,
-- and enforce Pro editOwnTransactionsOnly for editors.
CREATE OR REPLACE FUNCTION public.guard_workspace_financial_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_member public.workspace_members%ROWTYPE;
  v_ws public.workspaces%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.workspace_id <> OLD.workspace_id THEN
      RAISE EXCEPTION 'Moving records across workspaces is forbidden.' USING ERRCODE = '42501';
    END IF;
    IF TG_TABLE_NAME = 'transactions' AND v_uid IS NOT NULL THEN
      -- Preserve immutable original creator
      NEW.created_by := OLD.created_by;
      NEW.created_by_name := OLD.created_by_name;

      SELECT * INTO v_ws FROM public.workspaces WHERE id = OLD.workspace_id;
      IF NOT v_ws.is_personal THEN
        SELECT * INTO v_member
        FROM public.workspace_members
        WHERE workspace_id = OLD.workspace_id AND user_id = v_uid AND removed_at IS NULL;

        IF v_member.role = 'editor'
           AND public.get_effective_user_tier(v_ws.owner_user_id) = 'pro'
           AND COALESCE((v_member.permissions_json->>'editOwnTransactionsOnly')::BOOLEAN, FALSE)
           AND OLD.created_by IS DISTINCT FROM v_uid THEN
          RAISE EXCEPTION 'You can only edit transactions you created in this workspace.' USING ERRCODE = '42501';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tx_workspace_mutation ON public.transactions;
CREATE TRIGGER trg_guard_tx_workspace_mutation
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.guard_workspace_financial_mutation();

-- ============================================================================
-- 6. Strict Row Level Security (RLS) on Every Workspace-Scoped Table
-- ============================================================================
ALTER TABLE public.workspaces                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_invitations       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_activity          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_member_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_sync_state        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_split_participants  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_settlements         ENABLE ROW LEVEL SECURITY;

-- Workspaces: members can read; only owners can update non-ownership metadata (ownership changes go through RPC)
DROP POLICY IF EXISTS "workspaces_select_member" ON public.workspaces;
CREATE POLICY "workspaces_select_member" ON public.workspaces
  FOR SELECT USING (public.can_read_workspace(id, auth.uid()));

DROP POLICY IF EXISTS "workspaces_update_owner" ON public.workspaces;
CREATE POLICY "workspaces_update_owner" ON public.workspaces
  FOR UPDATE
  USING (owner_user_id = auth.uid() AND deleted_at IS NULL)
  WITH CHECK (owner_user_id = auth.uid());

-- Workspace members: active members can see fellow members; all mutations go through SECURITY DEFINER RPCs
DROP POLICY IF EXISTS "workspace_members_select_member" ON public.workspace_members;
CREATE POLICY "workspace_members_select_member" ON public.workspace_members
  FOR SELECT USING (public.can_read_workspace(workspace_id, auth.uid()));

-- Invitations: only owners / authorized inviters of that workspace can view invitation metadata (token_hash never usable to forge tokens)
DROP POLICY IF EXISTS "workspace_invitations_select_authorized" ON public.workspace_invitations;
CREATE POLICY "workspace_invitations_select_authorized" ON public.workspace_invitations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.workspace_id = workspace_invitations.workspace_id
        AND m.user_id = auth.uid()
        AND m.removed_at IS NULL
        AND (
          m.role = 'owner'
          OR COALESCE((m.permissions_json->>'inviteMembers')::BOOLEAN, FALSE)
        )
    )
  );

-- Activity history: members can read; append-only inserts via writable member or RPC; NO UPDATE or DELETE
DROP POLICY IF EXISTS "workspace_activity_select_member" ON public.workspace_activity;
CREATE POLICY "workspace_activity_select_member" ON public.workspace_activity
  FOR SELECT USING (public.can_read_workspace(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "workspace_activity_insert_member" ON public.workspace_activity;
CREATE POLICY "workspace_activity_insert_member" ON public.workspace_activity
  FOR INSERT WITH CHECK (
    public.can_write_workspace(workspace_id, auth.uid(), NULL)
    AND actor_user_id = auth.uid()
  );

-- Member preferences: strictly private to each member
DROP POLICY IF EXISTS "workspace_member_prefs_own" ON public.workspace_member_preferences;
CREATE POLICY "workspace_member_prefs_own" ON public.workspace_member_preferences
  FOR ALL
  USING (user_id = auth.uid() AND public.can_read_workspace(workspace_id, auth.uid()))
  WITH CHECK (user_id = auth.uid() AND public.can_read_workspace(workspace_id, auth.uid()));

-- Workspace sync state
DROP POLICY IF EXISTS "workspace_sync_state_select" ON public.workspace_sync_state;
CREATE POLICY "workspace_sync_state_select" ON public.workspace_sync_state
  FOR SELECT USING (public.can_read_workspace(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "workspace_sync_state_write" ON public.workspace_sync_state;
CREATE POLICY "workspace_sync_state_write" ON public.workspace_sync_state
  FOR ALL
  USING (public.can_write_workspace(workspace_id, auth.uid(), NULL))
  WITH CHECK (public.can_write_workspace(workspace_id, auth.uid(), NULL));

-- Financial tables: replace single-user policies with strict workspace RLS
DO $$
DECLARE
  cfg RECORD;
BEGIN
  FOR cfg IN
    SELECT * FROM (VALUES
      ('categories',            NULL::TEXT),
      ('accounts',              'manageAccounts'),
      ('exchange_rates',        NULL::TEXT),
      ('vehicles',              NULL::TEXT),
      ('savings_goals',         'manageGoals'),
      ('recurring_rules',       NULL::TEXT),
      ('transactions',          NULL::TEXT),
      ('budgets',               'manageBudgets'),
      ('goal_contributions',    NULL::TEXT),
      ('recurring_occurrences', NULL::TEXT),
      ('expense_splits',        NULL::TEXT),
      ('expense_split_participants', NULL::TEXT),
      ('expense_settlements',   NULL::TEXT)
    ) AS t(tbl, perm)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', cfg.tbl || '_user_isolation', cfg.tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', cfg.tbl || '_ws_select', cfg.tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', cfg.tbl || '_ws_insert', cfg.tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', cfg.tbl || '_ws_update', cfg.tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', cfg.tbl || '_ws_delete', cfg.tbl);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (public.can_read_workspace(workspace_id, auth.uid()));',
      cfg.tbl || '_ws_select', cfg.tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.can_write_workspace(workspace_id, auth.uid(), %L));',
      cfg.tbl || '_ws_insert', cfg.tbl, cfg.perm
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (public.can_write_workspace(workspace_id, auth.uid(), %L)) WITH CHECK (public.can_write_workspace(workspace_id, auth.uid(), %L));',
      cfg.tbl || '_ws_update', cfg.tbl, cfg.perm, cfg.perm
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE USING (public.can_write_workspace(workspace_id, auth.uid(), %L));',
      cfg.tbl || '_ws_delete', cfg.tbl, cfg.perm
    );
  END LOOP;
END
$$;

-- Table grants
REVOKE ALL ON TABLE
  public.workspaces,
  public.workspace_members,
  public.workspace_invitations,
  public.workspace_activity,
  public.workspace_member_preferences,
  public.workspace_sync_state,
  public.expense_splits,
  public.expense_split_participants,
  public.expense_settlements
FROM anon, PUBLIC;

GRANT SELECT, UPDATE ON TABLE public.workspaces TO authenticated;
GRANT SELECT ON TABLE public.workspace_members, public.workspace_invitations TO authenticated;
GRANT SELECT, INSERT ON TABLE public.workspace_activity TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.workspace_member_preferences,
  public.workspace_sync_state,
  public.expense_splits,
  public.expense_split_participants,
  public.expense_settlements
TO authenticated;

-- ============================================================================
-- 7. Atomic SECURITY DEFINER RPCs for Workspace & Invitation Lifecycle
-- ============================================================================

-- 7a. Ensure the signed-in user has their personal workspace (idempotent)
CREATE OR REPLACE FUNCTION public.ensure_personal_workspace(p_base_currency TEXT DEFAULT 'USD')
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws_id UUID;
  v_name TEXT;
  v_email TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_ws_id
  FROM public.workspaces
  WHERE owner_user_id = v_uid AND is_personal = TRUE AND deleted_at IS NULL
  LIMIT 1;

  IF v_ws_id IS NOT NULL THEN
    RETURN v_ws_id;
  END IF;

  SELECT
    COALESCE(
      NULLIF(TRIM(raw_user_meta_data->>'full_name'), ''),
      NULLIF(TRIM(raw_user_meta_data->>'name'), ''),
      SPLIT_PART(COALESCE(email, ''), '@', 1),
      'Me'
    ),
    email
  INTO v_name, v_email
  FROM auth.users WHERE id = v_uid;

  INSERT INTO public.workspaces (name, type, icon, owner_user_id, base_currency, is_personal, status)
  VALUES ('Personal Pochette', 'personal', 'wallet', v_uid, COALESCE(NULLIF(TRIM(p_base_currency), ''), 'USD'), TRUE, 'active')
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_ws_id;

  IF v_ws_id IS NULL THEN
    SELECT id INTO v_ws_id
    FROM public.workspaces
    WHERE owner_user_id = v_uid AND is_personal = TRUE AND deleted_at IS NULL
    LIMIT 1;
  END IF;

  INSERT INTO public.workspace_members (workspace_id, user_id, display_name, email, role)
  VALUES (v_ws_id, v_uid, COALESCE(v_name, 'Me'), v_email, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  INSERT INTO public.workspace_sync_state (workspace_id, ledger_epoch, base_currency)
  VALUES (v_ws_id, 1, COALESCE(NULLIF(TRIM(p_base_currency), ''), 'USD'))
  ON CONFLICT (workspace_id) DO NOTHING;

  RETURN v_ws_id;
END;
$$;

-- 7b. Create a Shared Pochette with server-side concurrency-safe subscription limit check
CREATE OR REPLACE FUNCTION public.create_shared_workspace(
  p_name TEXT,
  p_type TEXT DEFAULT 'couple',
  p_icon TEXT DEFAULT 'heart',
  p_base_currency TEXT DEFAULT 'USD',
  p_description TEXT DEFAULT NULL
)
RETURNS public.workspaces
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_tier TEXT;
  v_owned_count INTEGER;
  v_max_owned INTEGER;
  v_clean_name TEXT := TRIM(COALESCE(p_name, ''));
  v_display_name TEXT;
  v_email TEXT;
  v_ws public.workspaces%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF LENGTH(v_clean_name) < 1 OR LENGTH(v_clean_name) > 80 THEN
    RAISE EXCEPTION 'Workspace name must be between 1 and 80 characters.';
  END IF;
  IF p_type = 'personal' THEN
    RAISE EXCEPTION 'Use ensure_personal_workspace for personal workspaces.';
  END IF;

  -- Serialize concurrent shared workspace creations per user
  PERFORM pg_advisory_xact_lock(hashtext('create_shared_ws:' || v_uid::TEXT));

  v_tier := public.get_effective_user_tier(v_uid);
  IF v_tier = 'free' THEN
    RAISE EXCEPTION 'Pochette Plus or Pro is required to create a shared Pochette.' USING ERRCODE = '42501';
  END IF;

  v_max_owned := CASE WHEN v_tier = 'pro' THEN 25 ELSE 1 END;

  SELECT COUNT(*)::INTEGER INTO v_owned_count
  FROM public.workspaces
  WHERE owner_user_id = v_uid
    AND is_personal = FALSE
    AND deleted_at IS NULL
    AND status <> 'archived';

  IF v_owned_count >= v_max_owned THEN
    RAISE EXCEPTION 'Owned shared Pochette limit reached for your current plan (%).', v_max_owned
      USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(
      NULLIF(TRIM(raw_user_meta_data->>'full_name'), ''),
      NULLIF(TRIM(raw_user_meta_data->>'name'), ''),
      SPLIT_PART(COALESCE(email, ''), '@', 1),
      'Owner'
    ),
    email
  INTO v_display_name, v_email
  FROM auth.users WHERE id = v_uid;

  INSERT INTO public.workspaces (
    name, description, type, icon, owner_user_id, base_currency,
    is_personal, status, is_plus_selected
  )
  VALUES (
    v_clean_name,
    NULLIF(TRIM(COALESCE(p_description, '')), ''),
    p_type,
    COALESCE(NULLIF(TRIM(p_icon), ''), 'layers'),
    v_uid,
    UPPER(COALESCE(NULLIF(TRIM(p_base_currency), ''), 'USD')),
    FALSE,
    'active',
    v_owned_count = 0
  )
  RETURNING * INTO v_ws;

  INSERT INTO public.workspace_members (workspace_id, user_id, display_name, email, role)
  VALUES (v_ws.id, v_uid, COALESCE(v_display_name, 'Owner'), v_email, 'owner');

  INSERT INTO public.workspace_sync_state (workspace_id, ledger_epoch, base_currency)
  VALUES (v_ws.id, 1, v_ws.base_currency);

  INSERT INTO public.workspace_activity (workspace_id, actor_user_id, actor_name, action_type, summary)
  VALUES (v_ws.id, v_uid, COALESCE(v_display_name, 'Owner'), 'workspace_created', 'Created ' || v_ws.name);

  RETURN v_ws;
END;
$$;

-- 7c. Create cryptographic single-use invitation (stores SHA-256 hash only, rate-limited)
CREATE OR REPLACE FUNCTION public.create_workspace_invitation(
  p_workspace_id UUID,
  p_invited_email TEXT DEFAULT NULL,
  p_role TEXT DEFAULT 'editor',
  p_permissions_json JSONB DEFAULT '{}'::jsonb,
  p_expires_hours INTEGER DEFAULT 168
)
RETURNS TABLE(invitation_id UUID, raw_token TEXT, expires_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces%ROWTYPE;
  v_member public.workspace_members%ROWTYPE;
  v_owner_tier TEXT;
  v_member_count INTEGER;
  v_member_limit INTEGER;
  v_recent_invites INTEGER;
  v_token TEXT;
  v_hash TEXT;
  v_exp TIMESTAMPTZ := NOW() + make_interval(hours => GREATEST(1, LEAST(720, COALESCE(p_expires_hours, 168))));
  v_inv_id UUID;
  v_role TEXT := COALESCE(p_role, 'editor');
  v_clean_email TEXT := NULLIF(LOWER(TRIM(COALESCE(p_invited_email, ''))), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ws FROM public.workspaces WHERE id = p_workspace_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_ws.is_personal THEN
    RAISE EXCEPTION 'Shared workspace not found.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.workspace_is_writable(p_workspace_id) THEN
    RAISE EXCEPTION 'Workspace is currently read-only.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_member
  FROM public.workspace_members
  WHERE workspace_id = p_workspace_id AND user_id = v_uid AND removed_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  v_owner_tier := public.get_effective_user_tier(v_ws.owner_user_id);
  IF v_member.role <> 'owner' THEN
    IF v_owner_tier <> 'pro'
       OR NOT COALESCE((v_member.permissions_json->>'inviteMembers')::BOOLEAN, FALSE) THEN
      RAISE EXCEPTION 'You do not have permission to invite members.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Plus only supports owner + editor; Viewer role requires Pro
  IF v_role = 'viewer' AND v_owner_tier <> 'pro' THEN
    v_role := 'editor';
  END IF;
  IF v_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'Invalid invitation role.';
  END IF;

  v_member_limit := CASE WHEN v_owner_tier = 'pro' THEN 10 ELSE 2 END;
  v_member_count := public.workspace_active_member_count(p_workspace_id);
  IF v_member_count >= v_member_limit THEN
    RAISE EXCEPTION 'Workspace member limit (%) reached.', v_member_limit USING ERRCODE = '42501';
  END IF;

  -- Rate limit: max 20 invitations per workspace per rolling hour
  SELECT COUNT(*)::INTEGER INTO v_recent_invites
  FROM public.workspace_invitations
  WHERE workspace_id = p_workspace_id AND created_at > NOW() - INTERVAL '1 hour';
  IF v_recent_invites >= 20 THEN
    RAISE EXCEPTION 'Too many invitations created recently. Try again shortly.' USING ERRCODE = '42501';
  END IF;

  v_token := 'ws_' || encode(gen_random_bytes(24), 'hex');
  v_hash := encode(digest(v_token, 'sha256'), 'hex');

  INSERT INTO public.workspace_invitations (
    workspace_id, inviter_user_id, inviter_name, invited_email,
    role, permissions_json, token_hash, status, expires_at
  )
  VALUES (
    p_workspace_id, v_uid, COALESCE(NULLIF(TRIM(v_member.display_name), ''), 'A Pochette member'),
    v_clean_email, v_role, COALESCE(p_permissions_json, '{}'::jsonb),
    v_hash, 'pending', v_exp
  )
  RETURNING id INTO v_inv_id;

  INSERT INTO public.workspace_activity (workspace_id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary)
  VALUES (
    p_workspace_id, v_uid, COALESCE(NULLIF(TRIM(v_member.display_name), ''), 'Owner'),
    'member_invited', 'invitation', v_inv_id::TEXT,
    CASE WHEN v_clean_email IS NOT NULL THEN 'Invited ' || v_clean_email ELSE 'Created an invitation link' END
  );

  RETURN QUERY SELECT v_inv_id, v_token, v_exp;
END;
$$;

-- 7d. Safe public/authenticated invitation preview (NEVER exposes financial data)
CREATE OR REPLACE FUNCTION public.preview_workspace_invitation(p_token TEXT)
RETURNS TABLE(
  invitation_id UUID,
  workspace_id UUID,
  workspace_name TEXT,
  workspace_type TEXT,
  workspace_icon TEXT,
  inviter_name TEXT,
  role TEXT,
  invited_email TEXT,
  expires_at TIMESTAMPTZ,
  status TEXT,
  member_count INTEGER,
  member_limit INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash TEXT := encode(digest(TRIM(COALESCE(p_token, '')), 'sha256'), 'hex');
  v_inv public.workspace_invitations%ROWTYPE;
  v_ws public.workspaces%ROWTYPE;
  v_eff_status TEXT;
  v_owner_tier TEXT;
BEGIN
  SELECT * INTO v_inv FROM public.workspace_invitations WHERE token_hash = v_hash;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_ws FROM public.workspaces WHERE id = v_inv.workspace_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_eff_status := CASE
    WHEN v_inv.status = 'pending' AND v_inv.expires_at <= NOW() THEN 'expired'
    ELSE v_inv.status
  END;
  v_owner_tier := public.get_effective_user_tier(v_ws.owner_user_id);

  RETURN QUERY SELECT
    v_inv.id,
    v_ws.id,
    v_ws.name,
    v_ws.type,
    v_ws.icon,
    v_inv.inviter_name,
    v_inv.role,
    v_inv.invited_email,
    v_inv.expires_at,
    v_eff_status,
    public.workspace_active_member_count(v_ws.id),
    CASE WHEN v_owner_tier = 'pro' THEN 10 ELSE 2 END;
END;
$$;

-- 7e. Atomic invitation acceptance (single-use, email-bound check, concurrent member limit lock)
CREATE OR REPLACE FUNCTION public.accept_workspace_invitation(p_token TEXT)
RETURNS TABLE(ok BOOLEAN, code TEXT, message TEXT, workspace_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_hash TEXT := encode(digest(TRIM(COALESCE(p_token, '')), 'sha256'), 'hex');
  v_inv public.workspace_invitations%ROWTYPE;
  v_ws public.workspaces%ROWTYPE;
  v_owner_tier TEXT;
  v_member_limit INTEGER;
  v_member_count INTEGER;
  v_existing public.workspace_members%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN QUERY SELECT FALSE, 'unauthenticated', 'Sign in first to accept this invitation.', NULL::UUID;
    RETURN;
  END IF;

  SELECT
    LOWER(TRIM(COALESCE(email, ''))),
    COALESCE(
      NULLIF(TRIM(raw_user_meta_data->>'full_name'), ''),
      NULLIF(TRIM(raw_user_meta_data->>'name'), ''),
      SPLIT_PART(COALESCE(email, ''), '@', 1),
      'Member'
    )
  INTO v_user_email, v_user_name
  FROM auth.users WHERE id = v_uid;

  SELECT * INTO v_inv FROM public.workspace_invitations WHERE token_hash = v_hash FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'not_found', 'This invitation link is invalid.', NULL::UUID;
    RETURN;
  END IF;

  IF v_inv.status = 'revoked' THEN
    RETURN QUERY SELECT FALSE, 'revoked', 'This invitation was revoked by the workspace owner.', NULL::UUID;
    RETURN;
  END IF;

  IF v_inv.status = 'accepted' THEN
    RETURN QUERY SELECT FALSE, 'already_used', 'This invitation has already been used.', NULL::UUID;
    RETURN;
  END IF;

  IF v_inv.expires_at <= NOW() THEN
    UPDATE public.workspace_invitations SET status = 'expired' WHERE id = v_inv.id;
    RETURN QUERY SELECT FALSE, 'expired', 'This invitation link has expired.', NULL::UUID;
    RETURN;
  END IF;

  IF v_inv.invited_email IS NOT NULL AND v_inv.invited_email <> v_user_email THEN
    RETURN QUERY SELECT FALSE, 'email_mismatch', 'This invitation was sent to a different email address.', NULL::UUID;
    RETURN;
  END IF;

  -- Lock workspace row to enforce member limits atomically under concurrent accepts
  SELECT * INTO v_ws FROM public.workspaces WHERE id = v_inv.workspace_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_ws.is_personal THEN
    RETURN QUERY SELECT FALSE, 'workspace_unavailable', 'This workspace is no longer available.', NULL::UUID;
    RETURN;
  END IF;

  SELECT * INTO v_existing
  FROM public.workspace_members
  WHERE workspace_id = v_ws.id AND user_id = v_uid;

  IF FOUND AND v_existing.removed_at IS NULL THEN
    RETURN QUERY SELECT FALSE, 'already_member', 'You are already a member of this workspace.', v_ws.id;
    RETURN;
  END IF;

  v_owner_tier := public.get_effective_user_tier(v_ws.owner_user_id);
  IF v_owner_tier = 'free' THEN
    RETURN QUERY SELECT FALSE, 'owner_restricted', 'The workspace owner must have an active Plus or Pro subscription to add members.', NULL::UUID;
    RETURN;
  END IF;

  v_member_limit := CASE WHEN v_owner_tier = 'pro' THEN 10 ELSE 2 END;
  v_member_count := public.workspace_active_member_count(v_ws.id);
  IF v_member_count >= v_member_limit THEN
    RETURN QUERY SELECT FALSE, 'member_limit_reached', 'This workspace has reached its member limit.', NULL::UUID;
    RETURN;
  END IF;

  -- Upsert membership (re-activates cleanly if previously left/removed and explicitly re-invited)
  INSERT INTO public.workspace_members (
    workspace_id, user_id, display_name, email, role, permissions_json, joined_at, removed_at, updated_at
  )
  VALUES (
    v_ws.id, v_uid, v_user_name, NULLIF(v_user_email, ''), v_inv.role,
    COALESCE(v_inv.permissions_json, '{}'::jsonb), NOW(), NULL, NOW()
  )
  ON CONFLICT (workspace_id, user_id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    email = EXCLUDED.email,
    role = EXCLUDED.role,
    permissions_json = EXCLUDED.permissions_json,
    joined_at = NOW(),
    removed_at = NULL,
    updated_at = NOW();

  UPDATE public.workspace_invitations
  SET status = 'accepted', accepted_by = v_uid, accepted_at = NOW()
  WHERE id = v_inv.id;

  INSERT INTO public.workspace_activity (workspace_id, actor_user_id, actor_name, action_type, summary)
  VALUES (v_ws.id, v_uid, v_user_name, 'member_joined', v_user_name || ' joined the workspace');

  RETURN QUERY SELECT TRUE, 'accepted', 'Welcome to ' || v_ws.name || '!', v_ws.id;
END;
$$;

-- 7f. Revoke invitation
CREATE OR REPLACE FUNCTION public.revoke_workspace_invitation(p_invitation_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_inv public.workspace_invitations%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv FROM public.workspace_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = v_inv.workspace_id
      AND m.user_id = v_uid
      AND m.removed_at IS NULL
      AND (m.role = 'owner' OR COALESCE((m.permissions_json->>'inviteMembers')::BOOLEAN, FALSE))
  ) THEN
    RAISE EXCEPTION 'Not authorized to revoke this invitation.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_invitations
  SET status = 'revoked', revoked_at = NOW()
  WHERE id = p_invitation_id AND status = 'pending';

  RETURN TRUE;
END;
$$;

-- 7g. Update member role / Pro granular permissions (owner only)
CREATE OR REPLACE FUNCTION public.update_workspace_member_permissions(
  p_workspace_id UUID,
  p_member_user_id UUID,
  p_role TEXT,
  p_permissions_json JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces%ROWTYPE;
  v_owner_tier TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ws FROM public.workspaces WHERE id = p_workspace_id AND deleted_at IS NULL;
  IF NOT FOUND OR v_ws.owner_user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the workspace owner can manage permissions.' USING ERRCODE = '42501';
  END IF;
  IF p_member_user_id = v_uid THEN
    RAISE EXCEPTION 'Owner role cannot be downgraded directly. Transfer ownership instead.';
  END IF;
  IF p_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'Invalid role.';
  END IF;

  v_owner_tier := public.get_effective_user_tier(v_uid);
  IF (p_role = 'viewer' OR p_permissions_json IS NOT NULL) AND v_owner_tier <> 'pro' THEN
    RAISE EXCEPTION 'Pochette Pro is required for advanced permissions and viewer roles.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_members
  SET role = p_role,
      permissions_json = COALESCE(p_permissions_json, permissions_json),
      updated_at = NOW()
  WHERE workspace_id = p_workspace_id
    AND user_id = p_member_user_id
    AND removed_at IS NULL;

  INSERT INTO public.workspace_activity (workspace_id, actor_user_id, actor_name, action_type, summary)
  VALUES (p_workspace_id, v_uid, 'Owner', 'permissions_updated', 'Updated member permissions (' || p_role || ')');

  RETURN TRUE;
END;
$$;

-- 7h. Remove member (owner only — immediately revokes server-side access)
CREATE OR REPLACE FUNCTION public.remove_workspace_member(
  p_workspace_id UUID,
  p_member_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces%ROWTYPE;
  v_removed_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ws FROM public.workspaces WHERE id = p_workspace_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_ws.owner_user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the workspace owner can remove members.' USING ERRCODE = '42501';
  END IF;
  IF p_member_user_id = v_uid THEN
    RAISE EXCEPTION 'Owner cannot remove themselves. Transfer ownership or delete the workspace.';
  END IF;

  UPDATE public.workspace_members
  SET removed_at = NOW(), updated_at = NOW()
  WHERE workspace_id = p_workspace_id AND user_id = p_member_user_id AND removed_at IS NULL
  RETURNING display_name INTO v_removed_name;

  IF v_removed_name IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Also revoke any pending invitations bound to that member's email
  UPDATE public.workspace_invitations
  SET status = 'revoked', revoked_at = NOW()
  WHERE workspace_id = p_workspace_id
    AND status = 'pending'
    AND invited_email IS NOT NULL
    AND invited_email = (
      SELECT LOWER(TRIM(COALESCE(email, ''))) FROM public.workspace_members
      WHERE workspace_id = p_workspace_id AND user_id = p_member_user_id
    );

  INSERT INTO public.workspace_activity (workspace_id, actor_user_id, actor_name, action_type, summary)
  VALUES (p_workspace_id, v_uid, 'Owner', 'member_removed', 'Removed ' || COALESCE(v_removed_name, 'a member'));

  RETURN TRUE;
END;
$$;

-- 7i. Leave workspace (non-owner member)
CREATE OR REPLACE FUNCTION public.leave_workspace(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces%ROWTYPE;
  v_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ws FROM public.workspaces WHERE id = p_workspace_id AND deleted_at IS NULL;
  IF NOT FOUND OR v_ws.is_personal THEN
    RAISE EXCEPTION 'Cannot leave personal workspace.';
  END IF;
  IF v_ws.owner_user_id = v_uid THEN
    RAISE EXCEPTION 'Transfer ownership or archive/delete this workspace before leaving.';
  END IF;

  UPDATE public.workspace_members
  SET removed_at = NOW(), updated_at = NOW()
  WHERE workspace_id = p_workspace_id AND user_id = v_uid AND removed_at IS NULL
  RETURNING display_name INTO v_name;

  IF v_name IS NULL THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.workspace_activity (workspace_id, actor_user_id, actor_name, action_type, summary)
  VALUES (p_workspace_id, v_uid, COALESCE(v_name, 'Member'), 'member_left', COALESCE(v_name, 'Member') || ' left the workspace');

  RETURN TRUE;
END;
$$;

-- 7j. Transfer ownership to an eligible existing member
CREATE OR REPLACE FUNCTION public.transfer_workspace_ownership(
  p_workspace_id UUID,
  p_new_owner_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces%ROWTYPE;
  v_new_tier TEXT;
  v_new_owned INTEGER;
  v_new_max INTEGER;
  v_member_count INTEGER;
  v_new_limit INTEGER;
  v_new_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ws FROM public.workspaces WHERE id = p_workspace_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_ws.is_personal OR v_ws.owner_user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the current owner can transfer ownership.' USING ERRCODE = '42501';
  END IF;
  IF p_new_owner_user_id = v_uid THEN
    RETURN TRUE;
  END IF;

  SELECT display_name INTO v_new_name
  FROM public.workspace_members
  WHERE workspace_id = p_workspace_id AND user_id = p_new_owner_user_id AND removed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user must be an active member of this workspace.';
  END IF;

  v_new_tier := public.get_effective_user_tier(p_new_owner_user_id);
  IF v_new_tier = 'free' THEN
    RAISE EXCEPTION 'The new owner must have an active Pochette Plus or Pro subscription.' USING ERRCODE = '42501';
  END IF;

  v_new_max := CASE WHEN v_new_tier = 'pro' THEN 25 ELSE 1 END;
  SELECT COUNT(*)::INTEGER INTO v_new_owned
  FROM public.workspaces
  WHERE owner_user_id = p_new_owner_user_id AND is_personal = FALSE AND deleted_at IS NULL AND status <> 'archived';
  IF v_new_owned >= v_new_max THEN
    RAISE EXCEPTION 'The target member has already reached their owned shared Pochette limit.' USING ERRCODE = '42501';
  END IF;

  v_new_limit := CASE WHEN v_new_tier = 'pro' THEN 10 ELSE 2 END;
  v_member_count := public.workspace_active_member_count(p_workspace_id);
  IF v_member_count > v_new_limit THEN
    RAISE EXCEPTION 'Workspace has % members, exceeding the new owner plan limit (%).', v_member_count, v_new_limit
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspaces
  SET owner_user_id = p_new_owner_user_id, updated_at = NOW(), server_updated_at = NOW(), version = version + 1
  WHERE id = p_workspace_id;

  UPDATE public.workspace_members SET role = 'editor', updated_at = NOW()
  WHERE workspace_id = p_workspace_id AND user_id = v_uid;

  UPDATE public.workspace_members SET role = 'owner', updated_at = NOW()
  WHERE workspace_id = p_workspace_id AND user_id = p_new_owner_user_id;

  INSERT INTO public.workspace_activity (workspace_id, actor_user_id, actor_name, action_type, summary)
  VALUES (p_workspace_id, v_uid, 'Owner', 'ownership_transferred', 'Transferred ownership to ' || COALESCE(v_new_name, 'member'));

  RETURN TRUE;
END;
$$;

-- 7k. Select active Plus workspace after Pro -> Plus downgrade
CREATE OR REPLACE FUNCTION public.select_active_plus_workspace(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ws public.workspaces%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ws FROM public.workspaces
  WHERE id = p_workspace_id AND owner_user_id = v_uid AND is_personal = FALSE AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Owned shared workspace not found.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspaces
  SET is_plus_selected = (id = p_workspace_id),
      updated_at = NOW(),
      server_updated_at = NOW()
  WHERE owner_user_id = v_uid AND is_personal = FALSE AND deleted_at IS NULL;

  RETURN TRUE;
END;
$$;

-- 7l. Workspace-scoped atomic reset (keeps backward-compatible reset_user_ledger for personal workspace)
CREATE OR REPLACE FUNCTION public.reset_workspace_ledger(
  p_workspace_id UUID,
  p_base_currency TEXT DEFAULT NULL
)
RETURNS TABLE(ledger_epoch BIGINT, reset_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := NOW();
  v_epoch BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspaces
    WHERE id = p_workspace_id AND owner_user_id = v_uid AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Only the workspace owner can reset this ledger.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.expense_split_participants WHERE workspace_id = p_workspace_id;
  DELETE FROM public.expense_splits             WHERE workspace_id = p_workspace_id;
  DELETE FROM public.expense_settlements        WHERE workspace_id = p_workspace_id;
  DELETE FROM public.recurring_occurrences      WHERE workspace_id = p_workspace_id;
  DELETE FROM public.goal_contributions         WHERE workspace_id = p_workspace_id;
  DELETE FROM public.transactions               WHERE workspace_id = p_workspace_id;
  DELETE FROM public.budgets                    WHERE workspace_id = p_workspace_id;
  DELETE FROM public.recurring_rules            WHERE workspace_id = p_workspace_id;
  DELETE FROM public.savings_goals              WHERE workspace_id = p_workspace_id;
  DELETE FROM public.vehicles                   WHERE workspace_id = p_workspace_id;
  DELETE FROM public.exchange_rates             WHERE workspace_id = p_workspace_id;
  DELETE FROM public.accounts                   WHERE workspace_id = p_workspace_id;
  DELETE FROM public.categories                 WHERE workspace_id = p_workspace_id;

  INSERT INTO public.workspace_sync_state (
    workspace_id, ledger_epoch, reset_at, base_currency, settings_updated_at, updated_at
  )
  VALUES (
    p_workspace_id, 2, v_now, NULLIF(TRIM(COALESCE(p_base_currency, '')), ''), v_now, v_now
  )
  ON CONFLICT (workspace_id) DO UPDATE SET
    ledger_epoch        = public.workspace_sync_state.ledger_epoch + 1,
    reset_at            = v_now,
    base_currency       = NULLIF(TRIM(COALESCE(EXCLUDED.base_currency, '')), ''),
    settings_updated_at = v_now,
    updated_at          = v_now
  RETURNING public.workspace_sync_state.ledger_epoch INTO v_epoch;

  RETURN QUERY SELECT v_epoch, v_now;
END;
$$;

-- Restrict RPC execute grants strictly
REVOKE ALL ON FUNCTION
  public.get_effective_user_tier(UUID),
  public.workspace_active_member_count(UUID),
  public.workspace_is_writable(UUID),
  public.can_read_workspace(UUID, UUID),
  public.can_write_workspace(UUID, UUID, TEXT),
  public.ensure_personal_workspace(TEXT),
  public.create_shared_workspace(TEXT, TEXT, TEXT, TEXT, TEXT),
  public.create_workspace_invitation(UUID, TEXT, TEXT, JSONB, INTEGER),
  public.preview_workspace_invitation(TEXT),
  public.accept_workspace_invitation(TEXT),
  public.revoke_workspace_invitation(UUID),
  public.update_workspace_member_permissions(UUID, UUID, TEXT, JSONB),
  public.remove_workspace_member(UUID, UUID),
  public.leave_workspace(UUID),
  public.transfer_workspace_ownership(UUID, UUID),
  public.select_active_plus_workspace(UUID),
  public.reset_workspace_ledger(UUID, TEXT)
FROM anon, PUBLIC;

GRANT EXECUTE ON FUNCTION
  public.ensure_personal_workspace(TEXT),
  public.create_shared_workspace(TEXT, TEXT, TEXT, TEXT, TEXT),
  public.create_workspace_invitation(UUID, TEXT, TEXT, JSONB, INTEGER),
  public.preview_workspace_invitation(TEXT),
  public.accept_workspace_invitation(TEXT),
  public.revoke_workspace_invitation(UUID),
  public.update_workspace_member_permissions(UUID, UUID, TEXT, JSONB),
  public.remove_workspace_member(UUID, UUID),
  public.leave_workspace(UUID),
  public.transfer_workspace_ownership(UUID, UUID),
  public.select_active_plus_workspace(UUID),
  public.reset_workspace_ledger(UUID, TEXT)
TO authenticated;

-- Allow anon invitation preview ONLY (returns non-financial metadata: workspace name/type/icon/inviter)
GRANT EXECUTE ON FUNCTION public.preview_workspace_invitation(TEXT) TO anon;

-- ============================================================================
-- 8. Enable Supabase Realtime on New Workspace Tables
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'workspaces',
      'workspace_members',
      'workspace_invitations',
      'workspace_activity',
      'workspace_sync_state',
      'expense_splits',
      'expense_split_participants',
      'expense_settlements'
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
