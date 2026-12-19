import { Platform } from 'react-native';
import type {
  BinanceSyncSnapshot,
  CoinMarketQuote,
  InvestmentAssetClass,
  InvestmentPreferences,
  InvestmentSnapshot,
  InvestmentsPersistedState,
  ManualInvestment,
  ManualInvestmentMode,
  WatchlistCoin,
} from '@/types/investments';
import { openNativeSqliteDatabase } from './sqliteLoader';

export const INVESTMENTS_WEB_STORAGE_KEY = 'pochette_investments_v1';

export const DEFAULT_WATCHLIST_COINS: readonly Omit<WatchlistCoin, 'addedAt'>[] = [
  { symbol: 'BTC', name: 'Bitcoin', pair: 'BTCUSDT', sortOrder: 0 },
  { symbol: 'ETH', name: 'Ethereum', pair: 'ETHUSDT', sortOrder: 1 },
  { symbol: 'SOL', name: 'Solana', pair: 'SOLUSDT', sortOrder: 2 },
  { symbol: 'BNB', name: 'BNB', pair: 'BNBUSDT', sortOrder: 3 },
];

export const EMPTY_BINANCE_SNAPSHOT: BinanceSyncSnapshot = {
  connected: false,
  apiKeyMasked: null,
  lastSyncedAt: null,
  totalUsd: 0,
  spotUsd: 0,
  fundingUsd: 0,
  earnUsd: 0,
  holdings: [],
  dailyHistory: [],
  warnings: [],
  trades: [],
  transfers: [],
  openOrders: [],
  yieldRewards: [],
  costBasisByAsset: {},
  totalDepositedUsd: 0,
  totalWithdrawnUsd: 0,
  totalFeesPaidUsd: 0,
  totalYield30dUsd: 0,
  totalRealizedPnlUsd: 0,
};

export const DEFAULT_INVESTMENT_PREFERENCES: InvestmentPreferences = {
  manualAccountId: null,
  automatedAccountId: null,
  hideDust: true,
};

const CREATE_TABLES_SQL: readonly string[] = [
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
];

interface InvestmentItemRow {
  id: string;
  mode: string;
  name: string;
  platform: string;
  asset_class: string;
  symbol: string | null;
  quantity: number | null;
  avg_buy_price_usd: number | null;
  currency_code: string;
  current_value_minor: number;
  cost_basis_minor: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SnapshotRow {
  id: string;
  source: string;
  investment_id: string | null;
  date_key: string;
  value_usd: number;
  created_at: string;
}

interface WatchlistRow {
  symbol: string;
  name: string;
  pair: string;
  added_at: string;
  sort_order: number;
}

interface CacheRow {
  key: string;
  value_json: string;
}

function makeInitialWatchlist(): WatchlistCoin[] {
  const now = new Date().toISOString();
  return DEFAULT_WATCHLIST_COINS.map((c) => ({ ...c, addedAt: now }));
}

function makeDefaultState(): InvestmentsPersistedState {
  return {
    investments: [],
    snapshots: [],
    watchlist: makeInitialWatchlist(),
    quotes: {},
    binance: { ...EMPTY_BINANCE_SNAPSHOT },
    preferences: { ...DEFAULT_INVESTMENT_PREFERENCES },
  };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function canUseLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

type NativeDb = Awaited<ReturnType<typeof openNativeSqliteDatabase>>;

let cachedNativeDb: NativeDb | null = null;
let nativeDbFailed = false;
let memoryState: InvestmentsPersistedState | null = null;

async function getNativeDb(): Promise<NativeDb | null> {
  if (Platform.OS === 'web' || nativeDbFailed) return null;
  if (cachedNativeDb) return cachedNativeDb;
  try {
    const db = await openNativeSqliteDatabase('mizan.db');
    for (const stmt of CREATE_TABLES_SQL) {
      await db.execAsync(stmt);
    }
    cachedNativeDb = db;
    return db;
  } catch {
    nativeDbFailed = true;
    return null;
  }
}

function readWebOrMemory(): InvestmentsPersistedState {
  if (canUseLocalStorage()) {
    const raw = window.localStorage.getItem(INVESTMENTS_WEB_STORAGE_KEY);
    if (raw) {
      const parsed = safeJsonParse<Partial<InvestmentsPersistedState>>(raw, {});
      return {
        investments: Array.isArray(parsed.investments) ? parsed.investments : [],
        snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
        watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : makeInitialWatchlist(),
        quotes: parsed.quotes && typeof parsed.quotes === 'object' ? parsed.quotes : {},
        binance: parsed.binance
          ? { ...EMPTY_BINANCE_SNAPSHOT, ...parsed.binance }
          : { ...EMPTY_BINANCE_SNAPSHOT },
        preferences: parsed.preferences
          ? { ...DEFAULT_INVESTMENT_PREFERENCES, ...parsed.preferences }
          : { ...DEFAULT_INVESTMENT_PREFERENCES },
      };
    }
    const initial = makeDefaultState();
    writeWebOrMemory(initial);
    return initial;
  }

  if (!memoryState) {
    memoryState = makeDefaultState();
  }
  return memoryState;
}

function writeWebOrMemory(next: InvestmentsPersistedState): void {
  memoryState = next;
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(INVESTMENTS_WEB_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export async function loadInvestmentsState(): Promise<InvestmentsPersistedState> {
  const db = await getNativeDb();
  if (!db) {
    return readWebOrMemory();
  }

  const itemRows = await db.getAllAsync<InvestmentItemRow>(
    'SELECT * FROM investment_items ORDER BY updated_at DESC',
  );
  const snapshotRows = await db.getAllAsync<SnapshotRow>(
    'SELECT * FROM investment_snapshots ORDER BY date_key ASC, created_at ASC',
  );
  const watchlistRows = await db.getAllAsync<WatchlistRow>(
    'SELECT * FROM investment_watchlist ORDER BY sort_order ASC, added_at ASC',
  );
  const cacheRows = await db.getAllAsync<CacheRow>(
    'SELECT key, value_json FROM investment_cache',
  );

  const cacheMap = new Map<string, string>();
  for (const row of cacheRows) {
    cacheMap.set(row.key, row.value_json);
  }

  const seeded = cacheMap.get('watchlist_seeded') === '1';
  let watchlist: WatchlistCoin[] = watchlistRows.map((r) => ({
    symbol: r.symbol,
    name: r.name,
    pair: r.pair,
    addedAt: r.added_at,
    sortOrder: r.sort_order,
  }));

  if (!seeded && watchlist.length === 0) {
    watchlist = makeInitialWatchlist();
    const now = new Date().toISOString();
    for (const coin of watchlist) {
      await db.runAsync(
        `INSERT OR REPLACE INTO investment_watchlist (symbol, name, pair, added_at, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
        coin.symbol,
        coin.name,
        coin.pair,
        coin.addedAt,
        coin.sortOrder,
      );
    }
    await db.runAsync(
      `INSERT OR REPLACE INTO investment_cache (key, value_json, updated_at) VALUES (?, ?, ?)`,
      'watchlist_seeded',
      '1',
      now,
    );
  }

  const investments: ManualInvestment[] = itemRows.map((r) => ({
    id: r.id,
    mode: r.mode as ManualInvestmentMode,
    name: r.name,
    platform: r.platform,
    assetClass: r.asset_class as InvestmentAssetClass,
    symbol: r.symbol,
    quantity: r.quantity,
    avgBuyPriceUsd: r.avg_buy_price_usd,
    currencyCode: r.currency_code,
    currentValueMinor: r.current_value_minor,
    costBasisMinor: r.cost_basis_minor,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const snapshots: InvestmentSnapshot[] = snapshotRows.map((r) => ({
    id: r.id,
    source: r.source as InvestmentSnapshot['source'],
    investmentId: r.investment_id,
    dateKey: r.date_key,
    valueUsd: r.value_usd,
    createdAt: r.created_at,
  }));

  const quotes = safeJsonParse<Record<string, CoinMarketQuote>>(
    cacheMap.get('market_quotes'),
    {},
  );
  const binance = {
    ...EMPTY_BINANCE_SNAPSHOT,
    ...safeJsonParse<Partial<BinanceSyncSnapshot>>(cacheMap.get('binance_snapshot'), {}),
  };
  const preferences = {
    ...DEFAULT_INVESTMENT_PREFERENCES,
    ...safeJsonParse<Partial<InvestmentPreferences>>(cacheMap.get('preferences'), {}),
  };

  return {
    investments,
    snapshots,
    watchlist,
    quotes,
    binance,
    preferences,
  };
}

export async function upsertManualInvestmentDb(item: ManualInvestment): Promise<void> {
  const db = await getNativeDb();
  if (!db) {
    const state = readWebOrMemory();
    const exists = state.investments.some((i) => i.id === item.id);
    const investments = exists
      ? state.investments.map((i) => (i.id === item.id ? item : i))
      : [item, ...state.investments];
    writeWebOrMemory({ ...state, investments });
    return;
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO investment_items (
      id, mode, name, platform, asset_class, symbol, quantity, avg_buy_price_usd,
      currency_code, current_value_minor, cost_basis_minor, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    item.id,
    item.mode,
    item.name,
    item.platform,
    item.assetClass,
    item.symbol,
    item.quantity,
    item.avgBuyPriceUsd,
    item.currencyCode,
    item.currentValueMinor,
    item.costBasisMinor,
    item.notes,
    item.createdAt,
    item.updatedAt,
  );
}

export async function deleteManualInvestmentDb(id: string): Promise<void> {
  const db = await getNativeDb();
  if (!db) {
    const state = readWebOrMemory();
    writeWebOrMemory({
      ...state,
      investments: state.investments.filter((i) => i.id !== id),
      snapshots: state.snapshots.filter((s) => s.investmentId !== id),
    });
    return;
  }

  await db.runAsync('DELETE FROM investment_items WHERE id = ?', id);
  await db.runAsync('DELETE FROM investment_snapshots WHERE investment_id = ?', id);
}

export async function upsertInvestmentSnapshotDb(snapshot: InvestmentSnapshot): Promise<void> {
  const db = await getNativeDb();
  if (!db) {
    const state = readWebOrMemory();
    const filtered = state.snapshots.filter(
      (s) =>
        !(
          s.source === snapshot.source &&
          s.investmentId === snapshot.investmentId &&
          s.dateKey === snapshot.dateKey
        ),
    );
    filtered.push(snapshot);
    filtered.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    writeWebOrMemory({ ...state, snapshots: filtered });
    return;
  }

  if (snapshot.investmentId === null) {
    await db.runAsync(
      'DELETE FROM investment_snapshots WHERE source = ? AND investment_id IS NULL AND date_key = ?',
      snapshot.source,
      snapshot.dateKey,
    );
  } else {
    await db.runAsync(
      'DELETE FROM investment_snapshots WHERE source = ? AND investment_id = ? AND date_key = ?',
      snapshot.source,
      snapshot.investmentId,
      snapshot.dateKey,
    );
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO investment_snapshots (
      id, source, investment_id, date_key, value_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
    snapshot.id,
    snapshot.source,
    snapshot.investmentId,
    snapshot.dateKey,
    snapshot.valueUsd,
    snapshot.createdAt,
  );
}

export async function saveWatchlistDb(watchlist: WatchlistCoin[]): Promise<void> {
  const db = await getNativeDb();
  if (!db) {
    const state = readWebOrMemory();
    writeWebOrMemory({ ...state, watchlist });
    return;
  }

  const now = new Date().toISOString();
  await db.runAsync('DELETE FROM investment_watchlist');
  for (let i = 0; i < watchlist.length; i += 1) {
    const coin = watchlist[i];
    await db.runAsync(
      `INSERT OR REPLACE INTO investment_watchlist (symbol, name, pair, added_at, sort_order)
       VALUES (?, ?, ?, ?, ?)`,
      coin.symbol,
      coin.name,
      coin.pair,
      coin.addedAt,
      i,
    );
  }
  await db.runAsync(
    `INSERT OR REPLACE INTO investment_cache (key, value_json, updated_at) VALUES (?, ?, ?)`,
    'watchlist_seeded',
    '1',
    now,
  );
}

async function saveCacheEntry(key: string, value: unknown): Promise<void> {
  const db = await getNativeDb();
  if (!db) return;
  await db.runAsync(
    `INSERT OR REPLACE INTO investment_cache (key, value_json, updated_at) VALUES (?, ?, ?)`,
    key,
    JSON.stringify(value),
    new Date().toISOString(),
  );
}

export async function saveMarketQuotesDb(quotes: Record<string, CoinMarketQuote>): Promise<void> {
  const db = await getNativeDb();
  if (!db) {
    const state = readWebOrMemory();
    writeWebOrMemory({ ...state, quotes });
    return;
  }
  await saveCacheEntry('market_quotes', quotes);
}

export async function saveBinanceSnapshotDb(binance: BinanceSyncSnapshot): Promise<void> {
  const db = await getNativeDb();
  if (!db) {
    const state = readWebOrMemory();
    writeWebOrMemory({ ...state, binance });
    return;
  }
  await saveCacheEntry('binance_snapshot', binance);
}

export async function saveInvestmentPreferencesDb(
  preferences: InvestmentPreferences,
): Promise<void> {
  const db = await getNativeDb();
  if (!db) {
    const state = readWebOrMemory();
    writeWebOrMemory({ ...state, preferences });
    return;
  }
  await saveCacheEntry('preferences', preferences);
}
