-- Pochette Personal Finance — Production Supabase Postgres Schema
-- Offline-first multi-device sync with strict per-user Row-Level Security (RLS).

-- ============================================================================
-- 1. Categories
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  parent_id TEXT,
  FOREIGN KEY (user_id, parent_id) REFERENCES public.categories(user_id, id) ON DELETE SET NULL (parent_id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_categories_user_updated ON public.categories (user_id, updated_at DESC);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "categories_user_isolation" ON public.categories
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 2. Accounts
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.accounts (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  opening_balance_minor BIGINT NOT NULL DEFAULT 0,
  current_balance_minor BIGINT NOT NULL DEFAULT 0,
  credit_limit_minor BIGINT,
  icon TEXT NOT NULL,
  card_style TEXT NOT NULL,
  include_in_net_worth BOOLEAN NOT NULL DEFAULT TRUE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_accounts_user_updated ON public.accounts (user_id, updated_at DESC);

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "accounts_user_isolation" ON public.accounts
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 3. Exchange Rates
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.exchange_rates (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  from_currency TEXT NOT NULL,
  to_currency TEXT NOT NULL,
  rate DOUBLE PRECISION NOT NULL CHECK (rate > 0),
  rate_date TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual', 'online')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fx_user_pair_date
  ON public.exchange_rates (user_id, from_currency, to_currency, rate_date DESC);

ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "exchange_rates_user_isolation" ON public.exchange_rates
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 4. Vehicles
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.vehicles (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  name TEXT NOT NULL,
  make TEXT NOT NULL,
  model TEXT NOT NULL,
  year INTEGER,
  current_odometer_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  purchase_price_minor BIGINT,
  currency_code TEXT NOT NULL,
  mileage_unit TEXT NOT NULL DEFAULT 'km' CHECK (mileage_unit IN ('km', 'mi')),
  next_service_odometer_km DOUBLE PRECISION,
  next_service_date TEXT,
  next_insurance_date TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_vehicles_user_updated ON public.vehicles (user_id, updated_at DESC);

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vehicles_user_isolation" ON public.vehicles
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 5. Savings Goals
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  name TEXT NOT NULL,
  target_amount_minor BIGINT NOT NULL CHECK (target_amount_minor >= 0),
  current_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (current_amount_minor >= 0),
  currency_code TEXT NOT NULL,
  target_date TEXT,
  linked_account_id TEXT,
  FOREIGN KEY (user_id, linked_account_id) REFERENCES public.accounts(user_id, id) ON DELETE SET NULL (linked_account_id),
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_savings_goals_user_updated
  ON public.savings_goals (user_id, updated_at DESC);

ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "savings_goals_user_isolation" ON public.savings_goals
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 6. Recurring Rules
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.recurring_rules (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency_code TEXT NOT NULL,
  category_id TEXT,
  FOREIGN KEY (user_id, category_id) REFERENCES public.categories(user_id, id) ON DELETE SET NULL (category_id),
  account_id TEXT NOT NULL,
  FOREIGN KEY (user_id, account_id) REFERENCES public.accounts(user_id, id) ON DELETE RESTRICT,
  to_account_id TEXT,
  FOREIGN KEY (user_id, to_account_id) REFERENCES public.accounts(user_id, id) ON DELETE SET NULL (to_account_id),
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly', 'custom_days')),
  custom_interval_days INTEGER,
  start_date TEXT NOT NULL,
  end_date TEXT,
  next_due_date TEXT NOT NULL,
  reminder_days_before INTEGER NOT NULL DEFAULT 1,
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  is_subscription BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_recurring_rules_user_updated
  ON public.recurring_rules (user_id, updated_at DESC);

ALTER TABLE public.recurring_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "recurring_rules_user_isolation" ON public.recurring_rules
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 7. Transactions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.transactions (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer', 'adjustment')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  adjustment_sign SMALLINT CHECK (adjustment_sign IS NULL OR adjustment_sign IN (-1, 1)),
  currency_code TEXT NOT NULL,
  base_currency_code TEXT NOT NULL,
  exchange_rate DOUBLE PRECISION CHECK (exchange_rate IS NULL OR exchange_rate > 0),
  converted_base_amount_minor BIGINT,
  account_id TEXT NOT NULL,
  FOREIGN KEY (user_id, account_id) REFERENCES public.accounts(user_id, id) ON DELETE RESTRICT,
  to_account_id TEXT,
  FOREIGN KEY (user_id, to_account_id) REFERENCES public.accounts(user_id, id) ON DELETE SET NULL (to_account_id),
  to_amount_minor BIGINT CHECK (to_amount_minor IS NULL OR to_amount_minor >= 0),
  to_currency_code TEXT,
  category_id TEXT,
  FOREIGN KEY (user_id, category_id) REFERENCES public.categories(user_id, id) ON DELETE SET NULL (category_id),
  subcategory_id TEXT,
  FOREIGN KEY (user_id, subcategory_id) REFERENCES public.categories(user_id, id) ON DELETE SET NULL (subcategory_id),
  merchant TEXT NOT NULL,
  notes TEXT,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL,
  recurring_id TEXT,
  FOREIGN KEY (user_id, recurring_id) REFERENCES public.recurring_rules(user_id, id) ON DELETE SET NULL (recurring_id),
  recurring_occurrence_date TEXT,
  savings_goal_id TEXT,
  FOREIGN KEY (user_id, savings_goal_id) REFERENCES public.savings_goals(user_id, id) ON DELETE SET NULL (savings_goal_id),
  vehicle_id TEXT,
  FOREIGN KEY (user_id, vehicle_id) REFERENCES public.vehicles(user_id, id) ON DELETE SET NULL (vehicle_id),
  vehicle_expense_kind TEXT,
  fuel_liters DOUBLE PRECISION,
  fuel_price_per_liter_minor BIGINT,
  odometer_km DOUBLE PRECISION,
  is_full_tank BOOLEAN,
  is_excluded_from_reports BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tx_user_occurred ON public.transactions (user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_user_updated ON public.transactions (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_account ON public.transactions (account_id, to_account_id);
CREATE INDEX IF NOT EXISTS idx_tx_category ON public.transactions (category_id);
CREATE INDEX IF NOT EXISTS idx_tx_type ON public.transactions (type);
CREATE INDEX IF NOT EXISTS idx_tx_vehicle ON public.transactions (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_tx_recurring ON public.transactions (recurring_id);
CREATE INDEX IF NOT EXISTS idx_tx_deleted ON public.transactions (deleted_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_recurring_unique
  ON public.transactions (user_id, recurring_id, recurring_occurrence_date)
  WHERE recurring_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL AND deleted_at IS NULL;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "transactions_user_isolation" ON public.transactions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 8. Budgets
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.budgets (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  name TEXT NOT NULL,
  category_id TEXT,
  FOREIGN KEY (user_id, category_id) REFERENCES public.categories(user_id, id) ON DELETE SET NULL (category_id),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency_code TEXT NOT NULL,
  period TEXT NOT NULL CHECK (period IN ('weekly', 'monthly', 'custom')),
  start_date TEXT,
  end_date TEXT,
  rollover_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_budgets_user_updated ON public.budgets (user_id, updated_at DESC);

ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "budgets_user_isolation" ON public.budgets
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 9. Goal Contributions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.goal_contributions (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  goal_id TEXT NOT NULL,
  FOREIGN KEY (user_id, goal_id) REFERENCES public.savings_goals(user_id, id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL,
  currency_code TEXT NOT NULL,
  account_id TEXT,
  FOREIGN KEY (user_id, account_id) REFERENCES public.accounts(user_id, id) ON DELETE SET NULL (account_id),
  note TEXT,
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_goal_contributions_user_updated
  ON public.goal_contributions (user_id, updated_at DESC);

ALTER TABLE public.goal_contributions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "goal_contributions_user_isolation" ON public.goal_contributions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 10. Recurring Occurrences
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.recurring_occurrences (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, id),
  recurring_id TEXT NOT NULL,
  FOREIGN KEY (user_id, recurring_id) REFERENCES public.recurring_rules(user_id, id) ON DELETE CASCADE,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'skipped', 'rescheduled')),
  rescheduled_to TEXT,
  transaction_id TEXT,
  FOREIGN KEY (user_id, transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE SET NULL (transaction_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, recurring_id, due_date)
);

CREATE INDEX IF NOT EXISTS idx_recurring_occ_user_created
  ON public.recurring_occurrences (user_id, created_at DESC);

ALTER TABLE public.recurring_occurrences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "recurring_occurrences_user_isolation" ON public.recurring_occurrences
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Built-in category IDs repeat on each installation. Composite keys keep
-- parent references within the same owner, including during an upsert.
REVOKE ALL ON TABLE
  public.categories,
  public.accounts,
  public.exchange_rates,
  public.vehicles,
  public.savings_goals,
  public.recurring_rules,
  public.transactions,
  public.budgets,
  public.goal_contributions,
  public.recurring_occurrences
FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.categories,
  public.accounts,
  public.exchange_rates,
  public.vehicles,
  public.savings_goals,
  public.recurring_rules,
  public.transactions,
  public.budgets,
  public.goal_contributions,
  public.recurring_occurrences
TO authenticated;
