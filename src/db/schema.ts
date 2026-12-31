export const CURRENT_SCHEMA_VERSION = 6;

export interface SchemaMigration {
  version: number;
  name: string;
  statements: readonly string[];
}

export const SQLITE_PRAGMAS: readonly string[] = [
  'PRAGMA journal_mode = WAL;',
  'PRAGMA busy_timeout = 5000;',
  'PRAGMA foreign_keys = ON;',
  'PRAGMA synchronous = NORMAL;',
  'PRAGMA temp_store = MEMORY;',
];

export const SCHEMA_MIGRATIONS: readonly SchemaMigration[] = [
  {
    version: 1,
    name: '001_initial_mizan_schema',
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY NOT NULL,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        currency_code TEXT NOT NULL,
        opening_balance_minor INTEGER NOT NULL DEFAULT 0,
        current_balance_minor INTEGER NOT NULL DEFAULT 0,
        credit_limit_minor INTEGER,
        icon TEXT NOT NULL,
        card_style TEXT NOT NULL,
        include_in_net_worth INTEGER NOT NULL DEFAULT 1,
        is_archived INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_system INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS exchange_rates (
        id TEXT PRIMARY KEY NOT NULL,
        from_currency TEXT NOT NULL,
        to_currency TEXT NOT NULL,
        rate REAL NOT NULL CHECK (rate > 0),
        rate_date TEXT NOT NULL,
        source TEXT NOT NULL CHECK (source IN ('manual', 'online')),
        updated_at TEXT NOT NULL
      );`,

      `CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        make TEXT NOT NULL,
        model TEXT NOT NULL,
        year INTEGER,
        current_odometer_km REAL NOT NULL DEFAULT 0,
        purchase_price_minor INTEGER,
        currency_code TEXT NOT NULL,
        mileage_unit TEXT NOT NULL DEFAULT 'km' CHECK (mileage_unit IN ('km', 'mi')),
        next_service_odometer_km REAL,
        next_service_date TEXT,
        next_insurance_date TEXT,
        is_archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS savings_goals (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        target_amount_minor INTEGER NOT NULL CHECK (target_amount_minor >= 0),
        current_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (current_amount_minor >= 0),
        currency_code TEXT NOT NULL,
        target_date TEXT,
        linked_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        is_completed INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS recurring_rules (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer')),
        amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
        currency_code TEXT NOT NULL,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        to_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly', 'custom_days')),
        custom_interval_days INTEGER,
        start_date TEXT NOT NULL,
        end_date TEXT,
        next_due_date TEXT NOT NULL,
        reminder_days_before INTEGER NOT NULL DEFAULT 1,
        is_paused INTEGER NOT NULL DEFAULT 0,
        is_subscription INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('expense', 'income', 'transfer', 'adjustment')),
        amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
        adjustment_sign INTEGER CHECK (adjustment_sign IS NULL OR adjustment_sign IN (-1, 1)),
        currency_code TEXT NOT NULL,
        base_currency_code TEXT NOT NULL,
        exchange_rate REAL CHECK (exchange_rate IS NULL OR exchange_rate > 0),
        converted_base_amount_minor INTEGER,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        to_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        to_amount_minor INTEGER CHECK (to_amount_minor IS NULL OR to_amount_minor >= 0),
        to_currency_code TEXT,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        subcategory_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        merchant TEXT NOT NULL,
        notes TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]',
        occurred_at TEXT NOT NULL,
        recurring_id TEXT REFERENCES recurring_rules(id) ON DELETE SET NULL,
        recurring_occurrence_date TEXT,
        savings_goal_id TEXT REFERENCES savings_goals(id) ON DELETE SET NULL,
        vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
        vehicle_expense_kind TEXT,
        fuel_liters REAL,
        fuel_price_per_liter_minor INTEGER,
        odometer_km REAL,
        is_full_tank INTEGER,
        is_excluded_from_reports INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS budgets (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
        currency_code TEXT NOT NULL,
        period TEXT NOT NULL CHECK (period IN ('weekly', 'monthly', 'custom')),
        start_date TEXT,
        end_date TEXT,
        rollover_enabled INTEGER NOT NULL DEFAULT 0,
        alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS goal_contributions (
        id TEXT PRIMARY KEY NOT NULL,
        goal_id TEXT NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
        amount_minor INTEGER NOT NULL,
        currency_code TEXT NOT NULL,
        account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
        note TEXT,
        occurred_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,

      `CREATE TABLE IF NOT EXISTS recurring_occurrences (
        id TEXT PRIMARY KEY NOT NULL,
        recurring_id TEXT NOT NULL REFERENCES recurring_rules(id) ON DELETE CASCADE,
        due_date TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('confirmed', 'skipped', 'rescheduled')),
        rescheduled_to TEXT,
        transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        UNIQUE(recurring_id, due_date)
      );`,

      `CREATE TABLE IF NOT EXISTS sync_outbox (
        id TEXT PRIMARY KEY NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );`,

      // Core query indexes
      'CREATE INDEX IF NOT EXISTS idx_tx_occurred_at ON transactions(occurred_at DESC);',
      'CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id, to_account_id);',
      'CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);',
      'CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);',
      'CREATE INDEX IF NOT EXISTS idx_tx_vehicle ON transactions(vehicle_id);',
      'CREATE INDEX IF NOT EXISTS idx_tx_recurring ON transactions(recurring_id);',
      'CREATE INDEX IF NOT EXISTS idx_tx_deleted ON transactions(deleted_at);',
      // Unique partial index preventing duplicate recurring confirmation
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_recurring_unique
        ON transactions(recurring_id, recurring_occurrence_date)
        WHERE recurring_id IS NOT NULL AND recurring_occurrence_date IS NOT NULL AND deleted_at IS NULL;`,
      'CREATE INDEX IF NOT EXISTS idx_fx_pair_date ON exchange_rates(from_currency, to_currency, rate_date DESC);',
      'CREATE INDEX IF NOT EXISTS idx_goal_contrib_goal ON goal_contributions(goal_id);',
      'CREATE INDEX IF NOT EXISTS idx_outbox_created ON sync_outbox(created_at ASC);',
    ],
  },
  {
    version: 2,
    name: '002_monthly_reports',
    statements: [
      `CREATE TABLE IF NOT EXISTS monthly_reports (
        id TEXT PRIMARY KEY NOT NULL,
        month_year TEXT NOT NULL UNIQUE,
        generated_at TEXT NOT NULL,
        is_seen INTEGER NOT NULL DEFAULT 0,
        is_empty INTEGER NOT NULL DEFAULT 0,
        base_currency TEXT NOT NULL,
        total_income_minor INTEGER NOT NULL DEFAULT 0,
        total_expenses_minor INTEGER NOT NULL DEFAULT 0,
        net_savings_minor INTEGER NOT NULL DEFAULT 0,
        savings_rate_pct REAL,
        daily_burn_rate_minor INTEGER NOT NULL DEFAULT 0,
        total_transfers_minor INTEGER NOT NULL DEFAULT 0,
        transfer_count INTEGER NOT NULL DEFAULT 0,
        transaction_count INTEGER NOT NULL DEFAULT 0,
        category_breakdown_json TEXT NOT NULL DEFAULT '[]',
        income_category_breakdown_json TEXT NOT NULL DEFAULT '[]',
        daily_trend_json TEXT NOT NULL DEFAULT '[]',
        fixed_vs_discretionary_json TEXT NOT NULL DEFAULT '{}',
        highlights_json TEXT NOT NULL DEFAULT '{}',
        transactions_snapshot_json TEXT NOT NULL DEFAULT '[]'
      );`,
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_monthly_reports_month_year ON monthly_reports(month_year DESC);',
    ],
  },
  {
    version: 3,
    name: '003_exchange_rates_tombstone',
    statements: [
      'ALTER TABLE exchange_rates ADD COLUMN deleted_at TEXT;',
      'CREATE INDEX IF NOT EXISTS idx_fx_deleted ON exchange_rates(deleted_at);',
    ],
  },
  {
    version: 4,
    name: '004_investments_module',
    statements: [
      `CREATE TABLE IF NOT EXISTS investment_items (
        id TEXT PRIMARY KEY NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('crypto_holding', 'platform_balance')),
        name TEXT NOT NULL,
        platform TEXT NOT NULL,
        asset_class TEXT NOT NULL CHECK (asset_class IN ('crypto', 'forex', 'stocks', 'commodities', 'other')),
        symbol TEXT,
        quantity REAL,
        avg_buy_price_usd REAL,
        currency_code TEXT NOT NULL DEFAULT 'USD',
        current_value_minor INTEGER NOT NULL DEFAULT 0,
        cost_basis_minor INTEGER,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS investment_snapshots (
        id TEXT PRIMARY KEY NOT NULL,
        source TEXT NOT NULL CHECK (source IN ('portfolio', 'binance', 'manual')),
        investment_id TEXT,
        date_key TEXT NOT NULL,
        value_usd REAL NOT NULL,
        created_at TEXT NOT NULL
      );`,
      'CREATE INDEX IF NOT EXISTS idx_inv_snapshots_source_date ON investment_snapshots(source, date_key DESC);',
      `CREATE TABLE IF NOT EXISTS investment_watchlist (
        symbol TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        pair TEXT NOT NULL,
        added_at TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );`,
      `CREATE TABLE IF NOT EXISTS investment_cache (
        key TEXT PRIMARY KEY NOT NULL,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
    ],
  },
  {
    version: 5,
    name: '005_budget_category_ids',
    statements: [
      `ALTER TABLE budgets ADD COLUMN category_ids_json TEXT NOT NULL DEFAULT '[]';`,
      `UPDATE budgets SET category_ids_json = json_array(category_id) WHERE category_id IS NOT NULL AND category_ids_json = '[]';`,
    ],
  },
  {
    version: 6,
    name: '006_splits_and_ious',
    statements: [
      `CREATE TABLE IF NOT EXISTS iou_people (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        avatar_color TEXT NOT NULL,
        notes TEXT,
        is_archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS iou_items (
        id TEXT PRIMARY KEY NOT NULL,
        person_id TEXT NOT NULL REFERENCES iou_people(id) ON DELETE RESTRICT,
        direction TEXT NOT NULL CHECK (direction IN ('owed_to_me', 'i_owe')),
        source_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
        original_amount_minor INTEGER NOT NULL CHECK (original_amount_minor > 0),
        remaining_amount_minor INTEGER NOT NULL CHECK (remaining_amount_minor >= 0),
        currency_code TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('open', 'partial', 'settled', 'written_off')),
        occurred_at TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,
      `CREATE TABLE IF NOT EXISTS iou_settlements (
        id TEXT PRIMARY KEY NOT NULL,
        iou_item_id TEXT NOT NULL REFERENCES iou_items(id) ON DELETE CASCADE,
        settlement_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
        amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
        currency_code TEXT NOT NULL,
        applied_to_iou_minor INTEGER NOT NULL CHECK (applied_to_iou_minor > 0),
        exchange_rate REAL CHECK (exchange_rate IS NULL OR exchange_rate > 0),
        kind TEXT NOT NULL CHECK (kind IN ('payment', 'offset', 'write_off')),
        occurred_at TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT
      );`,
      'CREATE INDEX IF NOT EXISTS idx_iou_people_deleted ON iou_people(deleted_at);',
      'CREATE INDEX IF NOT EXISTS idx_iou_items_person ON iou_items(person_id);',
      'CREATE INDEX IF NOT EXISTS idx_iou_items_source_tx ON iou_items(source_transaction_id);',
      'CREATE INDEX IF NOT EXISTS idx_iou_items_status ON iou_items(status);',
      'CREATE INDEX IF NOT EXISTS idx_iou_items_deleted ON iou_items(deleted_at);',
      'CREATE INDEX IF NOT EXISTS idx_iou_settlements_item ON iou_settlements(iou_item_id);',
      'CREATE INDEX IF NOT EXISTS idx_iou_settlements_deleted ON iou_settlements(deleted_at);',
    ],
  },
];
