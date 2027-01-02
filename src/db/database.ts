import type {
  Account,
  AppSettings,
  Budget,
  Category,
  ExchangeRate,
  GoalContribution,
  IouItem,
  IouPerson,
  IouSettlement,
  MonthlyReport,
  RecurringOccurrence,
  RecurringRule,
  SavingsGoal,
  SyncEntityType,
  SyncOutboxItem,
  Transaction,
  TransactionFilter,
  Vehicle,
} from '@/types/domain';
import { generateId } from '@/utils/id';
import { DEFAULT_APP_SETTINGS, DEFAULT_CATEGORIES } from './defaultCategories';
import { recalculateAllAccountBalances } from './ledger';
import { SCHEMA_MIGRATIONS, SQLITE_PRAGMAS } from './schema';
import { openNativeSqliteDatabase } from './sqliteLoader';

export interface DatabaseSnapshot {
  settings: AppSettings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  goalContributions: GoalContribution[];
  vehicles: Vehicle[];
  recurringRules: RecurringRule[];
  recurringOccurrences: RecurringOccurrence[];
  exchangeRates: ExchangeRate[];
  syncOutbox: SyncOutboxItem[];
  monthlyReports: MonthlyReport[];
  iouPeople?: IouPerson[];
  iouItems?: IouItem[];
  iouSettlements?: IouSettlement[];
}

export interface MergeResult {
  added: number;
  updated: number;
  skipped: number;
  removed?: number;
}

interface TransactionExtras {
  settings: AppSettings;
  vehicle?: Vehicle;
}

export interface DatabaseRepository {
  readonly backend: 'sqlite' | 'web-storage' | 'memory';
  init(): Promise<void>;
  loadActiveSnapshot(): Promise<DatabaseSnapshot>;
  loadFullSnapshot(): Promise<DatabaseSnapshot>;
  saveSettings(settings: AppSettings): Promise<void>;

  upsertAccount(account: Account, outboxItems?: SyncOutboxItem[]): Promise<void>;
  upsertAccounts(accounts: Account[]): Promise<void>;
  saveAccountOrder(accounts: Account[], outboxItems?: SyncOutboxItem[]): Promise<void>;
  upsertCategory(category: Category): Promise<void>;
  upsertCategories(categories: Category[]): Promise<void>;

  getTransactionById(id: string): Promise<Transaction | null>;
  queryTransactions(filter: TransactionFilter): Promise<Transaction[]>;
  saveTransactionWithBalances(
    tx: Transaction,
    updatedAccounts: Account[],
    outboxItems?: SyncOutboxItem[],
    extras?: TransactionExtras,
  ): Promise<void>;
  saveTransactionsBulkWithBalances(
    txs: Transaction[],
    updatedAccounts: Account[],
    outboxItems?: SyncOutboxItem[],
  ): Promise<void>;

  upsertBudget(budget: Budget, outboxItems?: SyncOutboxItem[]): Promise<void>;
  upsertSavingsGoal(goal: SavingsGoal, outboxItems?: SyncOutboxItem[]): Promise<void>;
  saveGoalContributionWithGoal(
    contribution: GoalContribution,
    updatedGoal: SavingsGoal,
    outboxItems?: SyncOutboxItem[],
  ): Promise<void>;
  upsertVehicle(vehicle: Vehicle, outboxItems?: SyncOutboxItem[]): Promise<void>;

  upsertRecurringRule(rule: RecurringRule, outboxItems?: SyncOutboxItem[]): Promise<void>;
  upsertRecurringOccurrence(occurrence: RecurringOccurrence): Promise<void>;
  deleteRecurringOccurrence(id: string, outboxItems?: SyncOutboxItem[]): Promise<void>;
  confirmRecurringWithTransaction(params: {
    rule: RecurringRule;
    occurrence: RecurringOccurrence;
    transaction: Transaction;
    updatedAccounts: Account[];
    outboxItems?: SyncOutboxItem[];
  }): Promise<void>;

  upsertExchangeRate(rate: ExchangeRate): Promise<void>;
  deleteExchangeRate(id: string): Promise<void>;

  upsertMonthlyReport(report: MonthlyReport): Promise<void>;
  upsertMonthlyReports(reports: MonthlyReport[]): Promise<void>;
  markMonthlyReportSeen(monthYear: string, isSeen?: boolean): Promise<void>;

  upsertIouPerson(person: IouPerson, outboxItems?: SyncOutboxItem[]): Promise<void>;
  upsertIouItem(item: IouItem, outboxItems?: SyncOutboxItem[]): Promise<void>;
  saveTransactionWithSplits(params: {
    tx: Transaction;
    updatedAccounts: Account[];
    iouItems: IouItem[];
    outboxItems?: SyncOutboxItem[];
    extras?: TransactionExtras;
  }): Promise<void>;
  saveIouSettlementBundle(params: {
    updatedItems: IouItem[];
    settlements: IouSettlement[];
    transaction?: Transaction | null;
    updatedAccounts?: Account[];
    outboxItems?: SyncOutboxItem[];
  }): Promise<void>;

  enqueueOutbox(items: SyncOutboxItem[]): Promise<void>;
  getOutboxItems(): Promise<SyncOutboxItem[]>;
  removeOutboxItems(ids: string[]): Promise<void>;
  markOutboxError(id: string, errorMessage: string): Promise<void>;
  clearOutbox(): Promise<void>;

  replaceAllData(snapshot: DatabaseSnapshot): Promise<void>;
  mergeAllData(snapshot: DatabaseSnapshot, options?: { seedCloud?: boolean }): Promise<MergeResult>;
  reconcileFullRemoteData(
    snapshot: DatabaseSnapshot,
    pendingEntityKeys?: ReadonlySet<string>,
  ): Promise<MergeResult>;
  reloadFromDisk(): Promise<void>;
  wipeAllData(keepSettings?: Partial<AppSettings>): Promise<DatabaseSnapshot>;
}

export const WEB_STORAGE_KEY = 'mizan_finance_db_v1';
const SETTINGS_ROW_KEY = 'app_settings';

export function buildDefaultCategories(nowIso = new Date().toISOString()): Category[] {
  return DEFAULT_CATEGORIES.map((seed) => ({
    ...seed,
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
    deletedAt: null,
  }));
}

export function buildDefaultSettings(overrides?: Partial<AppSettings>): AppSettings {
  return {
    ...DEFAULT_APP_SETTINGS,
    notifications: {
      ...DEFAULT_APP_SETTINGS.notifications,
      ...(overrides?.notifications ?? {}),
    },
    recentCategoryIds: [...(overrides?.recentCategoryIds ?? DEFAULT_APP_SETTINGS.recentCategoryIds)],
    ...overrides,
  };
}

export function createEmptySnapshot(
  keepSettings?: Partial<AppSettings>,
  nowIso = new Date().toISOString(),
): DatabaseSnapshot {
  return {
    settings: buildDefaultSettings(keepSettings),
    accounts: [],
    categories: buildDefaultCategories(nowIso),
    transactions: [],
    budgets: [],
    savingsGoals: [],
    goalContributions: [],
    vehicles: [],
    recurringRules: [],
    recurringOccurrences: [],
    exchangeRates: [],
    syncOutbox: [],
    monthlyReports: [],
    iouPeople: [],
    iouItems: [],
    iouSettlements: [],
  };
}

export function filterActiveSnapshot(full: DatabaseSnapshot): DatabaseSnapshot {
  return {
    settings: buildDefaultSettings(full.settings),
    accounts: full.accounts
      .filter((a) => a.deletedAt == null)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt)),
    categories: full.categories
      .filter((c) => c.deletedAt == null)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    transactions: full.transactions
      .filter((t) => t.deletedAt == null)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt)),
    budgets: full.budgets
      .filter((b) => b.deletedAt == null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    savingsGoals: full.savingsGoals
      .filter((g) => g.deletedAt == null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    goalContributions: full.goalContributions
      .filter((c) => c.deletedAt == null)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    vehicles: full.vehicles
      .filter((v) => v.deletedAt == null)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    recurringRules: full.recurringRules
      .filter((r) => r.deletedAt == null)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
    recurringOccurrences: [...full.recurringOccurrences].sort((a, b) =>
      b.dueDate.localeCompare(a.dueDate),
    ),
    exchangeRates: full.exchangeRates
      .filter((r) => r.deletedAt == null)
      .sort((a, b) =>
        b.rateDate !== a.rateDate
          ? b.rateDate.localeCompare(a.rateDate)
          : b.updatedAt.localeCompare(a.updatedAt),
      ),
    syncOutbox: [...full.syncOutbox].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    monthlyReports: [...(full.monthlyReports ?? [])].sort((a, b) =>
      b.monthYear.localeCompare(a.monthYear),
    ),
    iouPeople: (full.iouPeople ?? [])
      .filter((p) => p.deletedAt == null)
      .sort((a, b) => a.name.localeCompare(b.name)),
    iouItems: (full.iouItems ?? [])
      .filter((i) => i.deletedAt == null)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt)),
    iouSettlements: (full.iouSettlements ?? [])
      .filter((st) => st.deletedAt == null)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt)),
  };
}

export function applyTransactionFilter(
  transactions: readonly Transaction[],
  filter: TransactionFilter,
): Transaction[] {
  const searchLower = filter.search?.trim().toLowerCase() ?? '';
  const typeSet = filter.types && filter.types.length > 0 ? new Set(filter.types) : null;
  const catSet =
    filter.categoryIds && filter.categoryIds.length > 0 ? new Set(filter.categoryIds) : null;
  const accSet =
    filter.accountIds && filter.accountIds.length > 0 ? new Set(filter.accountIds) : null;
  const currSet =
    filter.currencies && filter.currencies.length > 0
      ? new Set(filter.currencies.map((c) => c.toUpperCase()))
      : null;
  const tagSet =
    filter.tags && filter.tags.length > 0
      ? new Set(filter.tags.map((t) => t.toLowerCase()))
      : null;

  const filtered: Transaction[] = [];
  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (tx.deletedAt != null) continue;
    if (typeSet && !typeSet.has(tx.type)) continue;
    if (catSet && !(tx.categoryId && catSet.has(tx.categoryId)) && !(tx.subcategoryId && catSet.has(tx.subcategoryId))) {
      continue;
    }
    if (accSet && !accSet.has(tx.accountId) && !(tx.toAccountId && accSet.has(tx.toAccountId))) {
      continue;
    }
    if (currSet && !currSet.has(tx.currencyCode.toUpperCase())) continue;
    if (filter.vehicleId && tx.vehicleId !== filter.vehicleId) continue;
    if (filter.startIso && tx.occurredAt < filter.startIso) continue;
    if (filter.endIso && tx.occurredAt > filter.endIso) continue;
    if (filter.minAmountMinor != null && tx.amountMinor < filter.minAmountMinor) continue;
    if (filter.maxAmountMinor != null && tx.amountMinor > filter.maxAmountMinor) continue;
    if (tagSet) {
      let hasTag = false;
      for (const tag of tx.tags) {
        if (tagSet.has(tag.toLowerCase())) {
          hasTag = true;
          break;
        }
      }
      if (!hasTag) continue;
    }
    if (searchLower) {
      const inMerchant = tx.merchant.toLowerCase().includes(searchLower);
      const inNotes = tx.notes ? tx.notes.toLowerCase().includes(searchLower) : false;
      const inTags = tx.tags.some((t) => t.toLowerCase().includes(searchLower));
      if (!inMerchant && !inNotes && !inTags) continue;
    }
    filtered.push(tx);
  }

  switch (filter.sortBy ?? 'date_desc') {
    case 'date_asc':
      filtered.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
      break;
    case 'amount_desc':
      filtered.sort((a, b) => b.amountMinor - a.amountMinor);
      break;
    case 'amount_asc':
      filtered.sort((a, b) => a.amountMinor - b.amountMinor);
      break;
    case 'date_desc':
    default:
      filtered.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      break;
  }

  return filtered;
}

function mergeVersionedList<
  T extends { id: string; version?: number; updatedAt?: string; deletedAt?: string | null },
>(
  existing: readonly T[],
  incoming: readonly T[],
  counters: MergeResult,
  options?: { stampUpdatedAt?: string; onAdded?: (item: T) => void; onUpdated?: (item: T) => void },
): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const inc of incoming) {
    const cur = map.get(inc.id);
    if (!cur) {
      const next =
        options?.stampUpdatedAt && (!inc.updatedAt || inc.updatedAt < options.stampUpdatedAt)
          ? { ...inc, updatedAt: options.stampUpdatedAt }
          : inc;
      map.set(inc.id, next);
      counters.added += 1;
      options?.onAdded?.(next);
      continue;
    }
    const curVer = cur.version ?? 0;
    const incVer = inc.version ?? 0;
    const curUpd = cur.updatedAt ?? '';
    const incUpd = inc.updatedAt ?? '';
    const incomingWins =
      incVer > curVer ||
      (incVer === curVer && incUpd > curUpd) ||
      (incVer === curVer && incUpd === curUpd && inc.deletedAt != null && cur.deletedAt == null);
    if (incomingWins) {
      const next =
        options?.stampUpdatedAt && (!inc.updatedAt || inc.updatedAt < options.stampUpdatedAt)
          ? { ...inc, updatedAt: options.stampUpdatedAt }
          : inc;
      map.set(inc.id, next);
      counters.updated += 1;
      options?.onUpdated?.(next);
    } else {
      counters.skipped += 1;
    }
  }
  return Array.from(map.values());
}

function pruneMissingRemoteItems<T extends { id: string }>(
  merged: readonly T[],
  remoteItems: readonly T[],
  entityType: SyncEntityType,
  pendingEntityKeys: ReadonlySet<string> | undefined,
  counters: MergeResult,
  keepPredicate?: (item: T) => boolean,
): T[] {
  const remoteIds = new Set(remoteItems.map((i) => i.id));
  const kept: T[] = [];
  for (const item of merged) {
    const pendingKey = `${entityType}::${item.id}`;
    if (remoteIds.has(item.id) || pendingEntityKeys?.has(pendingKey) || keepPredicate?.(item)) {
      kept.push(item);
    } else {
      counters.removed = (counters.removed ?? 0) + 1;
    }
  }
  return kept;
}

function buildSeedOutboxItem(
  entityType: SyncEntityType,
  entityId: string,
  payload: unknown,
  nowIso: string,
): SyncOutboxItem {
  return {
    id: generateId(),
    entityType,
    entityId,
    operation: 'upsert',
    payloadJson: JSON.stringify(payload),
    createdAt: nowIso,
    retryCount: 0,
    lastError: null,
  };
}

function cloneSnapshot(s: DatabaseSnapshot): DatabaseSnapshot {
  return {
    settings: buildDefaultSettings(s.settings),
    accounts: s.accounts.map((x) => ({ ...x })),
    categories: s.categories.map((x) => ({ ...x })),
    transactions: s.transactions.map((x) => ({ ...x, tags: [...x.tags] })),
    budgets: s.budgets.map((x) => ({ ...x })),
    savingsGoals: s.savingsGoals.map((x) => ({ ...x })),
    goalContributions: s.goalContributions.map((x) => ({ ...x })),
    vehicles: s.vehicles.map((x) => ({ ...x })),
    recurringRules: s.recurringRules.map((x) => ({ ...x })),
    recurringOccurrences: s.recurringOccurrences.map((x) => ({ ...x })),
    exchangeRates: s.exchangeRates.map((x) => ({ ...x })),
    syncOutbox: s.syncOutbox.map((x) => ({ ...x })),
    monthlyReports: (s.monthlyReports ?? []).map((r) => ({
      ...r,
      categoryBreakdown: r.categoryBreakdown.map((c) => ({ ...c })),
      incomeCategoryBreakdown: (r.incomeCategoryBreakdown ?? []).map((c) => ({ ...c })),
      dailyTrend: r.dailyTrend.map((d) => ({ ...d })),
      fixedVsDiscretionary: { ...r.fixedVsDiscretionary },
      highlights: {
        highestSingleExpense: r.highlights.highestSingleExpense
          ? { ...r.highlights.highestSingleExpense }
          : null,
        mostFrequentCategory: r.highlights.mostFrequentCategory
          ? { ...r.highlights.mostFrequentCategory }
          : null,
        topMerchant: r.highlights.topMerchant ? { ...r.highlights.topMerchant } : null,
        overAverageCategories: r.highlights.overAverageCategories.map((o) => ({ ...o })),
      },
      transactionsSnapshot: r.transactionsSnapshot.map((t) => ({ ...t })),
    })),
    iouPeople: (s.iouPeople ?? []).map((x) => ({ ...x })),
    iouItems: (s.iouItems ?? []).map((x) => ({ ...x })),
    iouSettlements: (s.iouSettlements ?? []).map((x) => ({ ...x })),
  };
}

// ============================================================================
// Memory / Web LocalStorage Repository
// ============================================================================

class LocalStoreRepository implements DatabaseRepository {
  readonly backend: 'web-storage' | 'memory';
  private state: DatabaseSnapshot | null = null;
  private initialized = false;

  constructor(useWebStorage: boolean) {
    this.backend = useWebStorage ? 'web-storage' : 'memory';
  }

  private persist(): void {
    if (this.backend !== 'web-storage' || !this.state) return;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // Discard the uncommitted snapshot. Reload the last durable copy on retry.
      this.state = null;
      this.initialized = false;
      throw new Error('Could not save to browser storage. Check available space and storage permissions.');
    }
  }

  private ensureState(): DatabaseSnapshot {
    if (!this.state) {
      this.state = createEmptySnapshot();
    }
    return this.state;
  }

  async init(): Promise<void> {
    if (this.initialized && this.state) return;

    if (this.backend === 'web-storage') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(WEB_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<DatabaseSnapshot>;
            this.state = {
              settings: buildDefaultSettings(parsed.settings),
              accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
              categories: (() => {
                if (!Array.isArray(parsed.categories) || parsed.categories.length === 0) {
                  return buildDefaultCategories();
                }
                const existingIds = new Set(parsed.categories.map((c) => c.id));
                const missing = buildDefaultCategories().filter((c) => !existingIds.has(c.id));
                const normalized = parsed.categories.map((c) => {
                  if (c.id === 'cat_other_expense' && c.sortOrder < 99) return { ...c, sortOrder: 99 };
                  if (c.id === 'cat_other_income' && c.sortOrder < 199) return { ...c, sortOrder: 199 };
                  return c;
                });
                return missing.length > 0 ? [...normalized, ...missing] : normalized;
              })(),
              transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
              budgets: Array.isArray(parsed.budgets)
                ? parsed.budgets.map((b) => {
                    const raw = b as Budget & { categoryId?: string | null };
                    return {
                      ...raw,
                      categoryIds: normalizeBudgetCategoryIds(raw.categoryIds, raw.categoryId),
                    };
                  })
                : [],
              savingsGoals: Array.isArray(parsed.savingsGoals) ? parsed.savingsGoals : [],
              goalContributions: Array.isArray(parsed.goalContributions)
                ? parsed.goalContributions
                : [],
              vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : [],
              recurringRules: Array.isArray(parsed.recurringRules) ? parsed.recurringRules : [],
              recurringOccurrences: Array.isArray(parsed.recurringOccurrences)
                ? parsed.recurringOccurrences
                : [],
              exchangeRates: Array.isArray(parsed.exchangeRates) ? parsed.exchangeRates : [],
              syncOutbox: Array.isArray(parsed.syncOutbox) ? parsed.syncOutbox : [],
              monthlyReports: Array.isArray(parsed.monthlyReports) ? parsed.monthlyReports : [],
              iouPeople: Array.isArray(parsed.iouPeople) ? parsed.iouPeople : [],
              iouItems: Array.isArray(parsed.iouItems) ? parsed.iouItems : [],
              iouSettlements: Array.isArray(parsed.iouSettlements) ? parsed.iouSettlements : [],
            };
          }
        }
      } catch {
        throw new Error('Could not read browser storage. Existing data has been left untouched.');
      }
    }

    if (!this.state) {
      this.state = createEmptySnapshot();
      this.persist();
    }
    this.initialized = true;
  }

  async loadActiveSnapshot(): Promise<DatabaseSnapshot> {
    await this.init();
    return filterActiveSnapshot(cloneSnapshot(this.ensureState()));
  }

  async loadFullSnapshot(): Promise<DatabaseSnapshot> {
    await this.init();
    return cloneSnapshot(this.ensureState());
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await this.init();
    this.ensureState().settings = buildDefaultSettings(settings);
    this.persist();
  }

  private upsertById<T extends { id: string }>(list: T[], item: T): void {
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
  }

  async upsertAccount(account: Account, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    this.upsertById(this.ensureState().accounts, { ...account });
    for (const item of outboxItems) this.upsertById(this.ensureState().syncOutbox, { ...item });
    this.persist();
  }

  async upsertAccounts(accounts: Account[]): Promise<void> {
    await this.init();
    const s = this.ensureState();
    for (const acc of accounts) {
      this.upsertById(s.accounts, { ...acc });
    }
    this.persist();
  }

  async saveAccountOrder(accounts: Account[], outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    const state = this.ensureState();
    const changes = new Map(accounts.map((account) => [account.id, account]));
    const updated = state.accounts.map((account) => {
      const change = changes.get(account.id);
      if (!change) return account;
      if (account.isArchived || account.deletedAt || account.version !== change.version - 1) {
        throw new Error('Accounts changed while reordering. Reopen the list and try again.');
      }
      changes.delete(account.id);
      return { ...account, sortOrder: change.sortOrder, updatedAt: change.updatedAt, version: change.version };
    });
    if (changes.size) throw new Error('Accounts changed while reordering. Reopen the list and try again.');
    state.accounts = updated;
    for (const item of outboxItems) this.upsertById(state.syncOutbox, { ...item });
    this.persist();
  }

  async upsertCategory(category: Category): Promise<void> {
    await this.init();
    this.upsertById(this.ensureState().categories, { ...category });
    this.persist();
  }

  async upsertCategories(categories: Category[]): Promise<void> {
    await this.init();
    const s = this.ensureState();
    for (const cat of categories) {
      this.upsertById(s.categories, { ...cat });
    }
    this.persist();
  }

  async getTransactionById(id: string): Promise<Transaction | null> {
    await this.init();
    const found = this.ensureState().transactions.find((t) => t.id === id);
    return found ? { ...found, tags: [...found.tags] } : null;
  }

  async queryTransactions(filter: TransactionFilter): Promise<Transaction[]> {
    await this.init();
    return applyTransactionFilter(this.ensureState().transactions, filter);
  }

  async saveTransactionWithBalances(
    tx: Transaction,
    updatedAccounts: Account[],
    outboxItems: SyncOutboxItem[] = [],
    extras?: TransactionExtras,
  ): Promise<void> {
    await this.init();
    const s = this.ensureState();
    if (extras) s.settings = buildDefaultSettings(extras.settings);
    if (extras?.vehicle) this.upsertById(s.vehicles, { ...extras.vehicle });
    this.upsertById(s.transactions, { ...tx, tags: [...tx.tags] });
    for (const acc of updatedAccounts) {
      this.upsertById(s.accounts, { ...acc });
    }
    for (const item of outboxItems) {
      this.upsertById(s.syncOutbox, { ...item });
    }
    this.persist();
  }

  async saveTransactionsBulkWithBalances(
    txs: Transaction[],
    updatedAccounts: Account[],
    outboxItems: SyncOutboxItem[] = [],
  ): Promise<void> {
    await this.init();
    const s = this.ensureState();
    const txIndex = new Map<string, number>();
    for (let i = 0; i < s.transactions.length; i++) {
      txIndex.set(s.transactions[i].id, i);
    }
    for (const tx of txs) {
      const idx = txIndex.get(tx.id);
      const copy = { ...tx, tags: [...tx.tags] };
      if (idx != null) {
        s.transactions[idx] = copy;
      } else {
        txIndex.set(tx.id, s.transactions.length);
        s.transactions.push(copy);
      }
    }
    for (const acc of updatedAccounts) {
      this.upsertById(s.accounts, { ...acc });
    }
    for (const item of outboxItems) {
      this.upsertById(s.syncOutbox, { ...item });
    }
    this.persist();
  }

  async upsertBudget(budget: Budget, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    this.upsertById(this.ensureState().budgets, { ...budget });
    for (const item of outboxItems) this.upsertById(this.ensureState().syncOutbox, { ...item });
    this.persist();
  }

  async upsertSavingsGoal(goal: SavingsGoal, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    this.upsertById(this.ensureState().savingsGoals, { ...goal });
    for (const item of outboxItems) this.upsertById(this.ensureState().syncOutbox, { ...item });
    this.persist();
  }

  async saveGoalContributionWithGoal(
    contribution: GoalContribution,
    updatedGoal: SavingsGoal,
    outboxItems: SyncOutboxItem[] = [],
  ): Promise<void> {
    await this.init();
    const s = this.ensureState();
    this.upsertById(s.goalContributions, { ...contribution });
    this.upsertById(s.savingsGoals, { ...updatedGoal });
    for (const item of outboxItems) {
      this.upsertById(s.syncOutbox, { ...item });
    }
    this.persist();
  }

  async upsertVehicle(vehicle: Vehicle, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    this.upsertById(this.ensureState().vehicles, { ...vehicle });
    for (const item of outboxItems) this.upsertById(this.ensureState().syncOutbox, { ...item });
    this.persist();
  }

  async upsertRecurringRule(rule: RecurringRule, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    this.upsertById(this.ensureState().recurringRules, { ...rule });
    for (const item of outboxItems) this.upsertById(this.ensureState().syncOutbox, { ...item });
    this.persist();
  }

  async upsertRecurringOccurrence(occurrence: RecurringOccurrence): Promise<void> {
    await this.init();
    const s = this.ensureState();
    const idx = s.recurringOccurrences.findIndex(
      (o) =>
        o.id === occurrence.id ||
        (o.recurringId === occurrence.recurringId && o.dueDate === occurrence.dueDate),
    );
    if (idx >= 0) {
      s.recurringOccurrences[idx] = { ...occurrence };
    } else {
      s.recurringOccurrences.push({ ...occurrence });
    }
    this.persist();
  }

  async deleteRecurringOccurrence(id: string, outboxItems?: SyncOutboxItem[]): Promise<void> {
    await this.init();
    const s = this.ensureState();
    s.recurringOccurrences = s.recurringOccurrences.filter((o) => o.id !== id);
    for (const item of outboxItems ?? []) {
      this.upsertById(s.syncOutbox, { ...item });
    }
    this.persist();
  }

  async confirmRecurringWithTransaction(params: {
    rule: RecurringRule;
    occurrence: RecurringOccurrence;
    transaction: Transaction;
    updatedAccounts: Account[];
    outboxItems?: SyncOutboxItem[];
  }): Promise<void> {
    await this.init();
    const s = this.ensureState();
    this.upsertById(s.recurringRules, { ...params.rule });
    await this.upsertRecurringOccurrence(params.occurrence);
    this.upsertById(s.transactions, { ...params.transaction, tags: [...params.transaction.tags] });
    for (const acc of params.updatedAccounts) {
      this.upsertById(s.accounts, { ...acc });
    }
    for (const item of params.outboxItems ?? []) {
      this.upsertById(s.syncOutbox, { ...item });
    }
    this.persist();
  }

  async upsertExchangeRate(rate: ExchangeRate): Promise<void> {
    await this.init();
    this.upsertById(this.ensureState().exchangeRates, { ...rate });
    this.persist();
  }

  async deleteExchangeRate(id: string): Promise<void> {
    await this.init();
    const s = this.ensureState();
    const nowIso = new Date().toISOString();
    s.exchangeRates = s.exchangeRates.map((r) =>
      r.id === id ? { ...r, deletedAt: nowIso, updatedAt: nowIso } : r,
    );
    this.persist();
  }

  async upsertMonthlyReport(report: MonthlyReport): Promise<void> {
    await this.init();
    const s = this.ensureState();
    const idx = s.monthlyReports.findIndex((r) => r.monthYear === report.monthYear);
    if (idx >= 0) {
      s.monthlyReports[idx] = { ...report };
    } else {
      s.monthlyReports.push({ ...report });
    }
    this.persist();
  }

  async upsertMonthlyReports(reports: MonthlyReport[]): Promise<void> {
    await this.init();
    const s = this.ensureState();
    for (const report of reports) {
      const idx = s.monthlyReports.findIndex((r) => r.monthYear === report.monthYear);
      if (idx >= 0) {
        s.monthlyReports[idx] = { ...report };
      } else {
        s.monthlyReports.push({ ...report });
      }
    }
    this.persist();
  }

  async markMonthlyReportSeen(monthYear: string, isSeen = true): Promise<void> {
    await this.init();
    const s = this.ensureState();
    const idx = s.monthlyReports.findIndex((r) => r.monthYear === monthYear);
    if (idx >= 0) {
      s.monthlyReports[idx] = { ...s.monthlyReports[idx], isSeen };
      this.persist();
    }
  }

  async upsertIouPerson(person: IouPerson, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    const s = this.ensureState();
    if (!s.iouPeople) s.iouPeople = [];
    this.upsertById(s.iouPeople, { ...person });
    for (const item of outboxItems) this.upsertById(s.syncOutbox, { ...item });
    this.persist();
  }

  async upsertIouItem(item: IouItem, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.init();
    const s = this.ensureState();
    if (!s.iouItems) s.iouItems = [];
    this.upsertById(s.iouItems, { ...item });
    for (const ob of outboxItems) this.upsertById(s.syncOutbox, { ...ob });
    this.persist();
  }

  async saveTransactionWithSplits(params: {
    tx: Transaction;
    updatedAccounts: Account[];
    iouItems: IouItem[];
    outboxItems?: SyncOutboxItem[];
    extras?: TransactionExtras;
  }): Promise<void> {
    await this.init();
    const s = this.ensureState();
    this.upsertById(s.transactions, { ...params.tx, tags: [...params.tx.tags] });
    for (const acc of params.updatedAccounts) {
      this.upsertById(s.accounts, { ...acc });
    }
    if (!s.iouItems) s.iouItems = [];
    for (const item of params.iouItems) {
      this.upsertById(s.iouItems, { ...item });
    }
    if (params.extras) {
      s.settings = buildDefaultSettings(params.extras.settings);
      if (params.extras.vehicle) {
        this.upsertById(s.vehicles, { ...params.extras.vehicle });
      }
    }
    for (const ob of params.outboxItems ?? []) {
      this.upsertById(s.syncOutbox, { ...ob });
    }
    this.persist();
  }

  async saveIouSettlementBundle(params: {
    updatedItems: IouItem[];
    settlements: IouSettlement[];
    transaction?: Transaction | null;
    updatedAccounts?: Account[];
    outboxItems?: SyncOutboxItem[];
  }): Promise<void> {
    await this.init();
    const s = this.ensureState();
    if (!s.iouItems) s.iouItems = [];
    if (!s.iouSettlements) s.iouSettlements = [];
    for (const item of params.updatedItems) {
      this.upsertById(s.iouItems, { ...item });
    }
    for (const st of params.settlements) {
      this.upsertById(s.iouSettlements, { ...st });
    }
    if (params.transaction) {
      this.upsertById(s.transactions, { ...params.transaction, tags: [...params.transaction.tags] });
    }
    for (const acc of params.updatedAccounts ?? []) {
      this.upsertById(s.accounts, { ...acc });
    }
    for (const ob of params.outboxItems ?? []) {
      this.upsertById(s.syncOutbox, { ...ob });
    }
    this.persist();
  }

  async enqueueOutbox(items: SyncOutboxItem[]): Promise<void> {
    await this.init();
    const s = this.ensureState();
    for (const item of items) {
      this.upsertById(s.syncOutbox, { ...item });
    }
    this.persist();
  }

  async getOutboxItems(): Promise<SyncOutboxItem[]> {
    await this.init();
    return this.ensureState().syncOutbox.map((x) => ({ ...x }));
  }

  async removeOutboxItems(ids: string[]): Promise<void> {
    await this.init();
    const idSet = new Set(ids);
    const s = this.ensureState();
    s.syncOutbox = s.syncOutbox.filter((i) => !idSet.has(i.id));
    this.persist();
  }

  async markOutboxError(id: string, errorMessage: string): Promise<void> {
    await this.init();
    const s = this.ensureState();
    const found = s.syncOutbox.find((i) => i.id === id);
    if (found) {
      found.retryCount += 1;
      found.lastError = errorMessage;
      this.persist();
    }
  }

  async clearOutbox(): Promise<void> {
    await this.init();
    this.ensureState().syncOutbox = [];
    this.persist();
  }

  async replaceAllData(snapshot: DatabaseSnapshot): Promise<void> {
    await this.init();
    const copy = cloneSnapshot(snapshot);
    if (copy.categories.length === 0) {
      copy.categories = buildDefaultCategories();
    }
    copy.accounts = recalculateAllAccountBalances(
      copy.accounts,
      copy.transactions,
      copy.exchangeRates,
    );
    this.state = copy;
    this.persist();
  }

  async mergeAllData(snapshot: DatabaseSnapshot, options?: { seedCloud?: boolean }): Promise<MergeResult> {
    await this.init();
    const s = this.ensureState();
    const result: MergeResult = { added: 0, updated: 0, skipped: 0 };
    const nowIso = options?.seedCloud ? new Date().toISOString() : undefined;
    const updatedOutbox: SyncOutboxItem[] = [];
    const mergeOpts = <
      T extends { id: string; version?: number; updatedAt?: string; deletedAt?: string | null },
    >(
      entityType: SyncEntityType,
    ) =>
      nowIso
        ? {
            stampUpdatedAt: nowIso,
            onAdded: (item: T) => {
              updatedOutbox.push(buildSeedOutboxItem(entityType, item.id, item, nowIso));
            },
            onUpdated: (item: T) => {
              updatedOutbox.push(buildSeedOutboxItem(entityType, item.id, item, nowIso));
            },
          }
        : undefined;

    s.categories = mergeVersionedList(s.categories, snapshot.categories, result, mergeOpts('categories'));
    s.accounts = mergeVersionedList(s.accounts, snapshot.accounts, result, mergeOpts('accounts'));
    s.vehicles = mergeVersionedList(s.vehicles, snapshot.vehicles, result, mergeOpts('vehicles'));
    s.savingsGoals = mergeVersionedList(s.savingsGoals, snapshot.savingsGoals, result, mergeOpts('savings_goals'));
    s.recurringRules = mergeVersionedList(
      s.recurringRules,
      snapshot.recurringRules,
      result,
      mergeOpts('recurring_rules'),
    );
    s.transactions = mergeVersionedList(
      s.transactions,
      snapshot.transactions,
      result,
      mergeOpts('transactions'),
    );
    s.budgets = mergeVersionedList(s.budgets, snapshot.budgets, result, mergeOpts('budgets'));
    s.goalContributions = mergeVersionedList(
      s.goalContributions,
      snapshot.goalContributions,
      result,
      mergeOpts('goal_contributions'),
    );
    s.exchangeRates = mergeVersionedList(
      s.exchangeRates,
      snapshot.exchangeRates,
      result,
      mergeOpts('exchange_rates'),
    );
    s.iouPeople = mergeVersionedList(
      s.iouPeople ?? [],
      snapshot.iouPeople ?? [],
      result,
      mergeOpts('iou_people'),
    );
    s.iouItems = mergeVersionedList(
      s.iouItems ?? [],
      snapshot.iouItems ?? [],
      result,
      mergeOpts('iou_items'),
    );
    s.iouSettlements = mergeVersionedList(
      s.iouSettlements ?? [],
      snapshot.iouSettlements ?? [],
      result,
      mergeOpts('iou_settlements'),
    );

    const occMap = new Map<string, RecurringOccurrence>();
    for (const o of s.recurringOccurrences) occMap.set(`${o.recurringId}::${o.dueDate}`, o);
    for (const inc of snapshot.recurringOccurrences) {
      const k = `${inc.recurringId}::${inc.dueDate}`;
      if (!occMap.has(k)) {
        const next = nowIso && inc.createdAt < nowIso ? { ...inc, createdAt: nowIso } : inc;
        occMap.set(k, next);
        result.added += 1;
        if (nowIso) {
          updatedOutbox.push(buildSeedOutboxItem('recurring_occurrences', next.id, next, nowIso));
        }
      } else {
        result.skipped += 1;
      }
    }
    s.recurringOccurrences = Array.from(occMap.values());

    const reportMap = new Map<string, MonthlyReport>();
    for (const r of s.monthlyReports ?? []) reportMap.set(r.monthYear, r);
    for (const inc of snapshot.monthlyReports ?? []) {
      const existing = reportMap.get(inc.monthYear);
      if (!existing) {
        reportMap.set(inc.monthYear, inc);
        result.added += 1;
      } else if (inc.generatedAt > existing.generatedAt) {
        reportMap.set(inc.monthYear, { ...inc, isSeen: existing.isSeen || inc.isSeen });
        result.updated += 1;
      } else {
        result.skipped += 1;
      }
    }
    s.monthlyReports = Array.from(reportMap.values());

    // Recalculate account balances cleanly from opening balances + merged transactions
    s.accounts = recalculateAllAccountBalances(s.accounts, s.transactions, s.exchangeRates);
    if (options?.seedCloud && (result.added || result.updated)) {
      s.settings.lastSyncedAt = null;
      if (updatedOutbox.length > 0) {
        s.syncOutbox = [...s.syncOutbox, ...updatedOutbox];
      }
    }
    this.persist();
    return result;
  }

  async reconcileFullRemoteData(
    snapshot: DatabaseSnapshot,
    pendingEntityKeys?: ReadonlySet<string>,
  ): Promise<MergeResult> {
    await this.init();
    const s = this.ensureState();
    const result: MergeResult = { added: 0, updated: 0, skipped: 0, removed: 0 };

    const mergedCategories = mergeVersionedList(s.categories, snapshot.categories, result);
    const keepDefaultCatsWhenCloudEmpty = snapshot.categories.length === 0;
    const prunedCategories = pruneMissingRemoteItems(
      mergedCategories,
      snapshot.categories,
      'categories',
      pendingEntityKeys,
      result,
      keepDefaultCatsWhenCloudEmpty ? (c) => c.isSystem : undefined,
    );
    s.categories = prunedCategories.length > 0 ? prunedCategories : buildDefaultCategories();

    s.accounts = pruneMissingRemoteItems(
      mergeVersionedList(s.accounts, snapshot.accounts, result),
      snapshot.accounts,
      'accounts',
      pendingEntityKeys,
      result,
    );
    s.vehicles = pruneMissingRemoteItems(
      mergeVersionedList(s.vehicles, snapshot.vehicles, result),
      snapshot.vehicles,
      'vehicles',
      pendingEntityKeys,
      result,
    );
    s.savingsGoals = pruneMissingRemoteItems(
      mergeVersionedList(s.savingsGoals, snapshot.savingsGoals, result),
      snapshot.savingsGoals,
      'savings_goals',
      pendingEntityKeys,
      result,
    );
    s.recurringRules = pruneMissingRemoteItems(
      mergeVersionedList(s.recurringRules, snapshot.recurringRules, result),
      snapshot.recurringRules,
      'recurring_rules',
      pendingEntityKeys,
      result,
    );
    s.transactions = pruneMissingRemoteItems(
      mergeVersionedList(s.transactions, snapshot.transactions, result),
      snapshot.transactions,
      'transactions',
      pendingEntityKeys,
      result,
    );
    s.budgets = pruneMissingRemoteItems(
      mergeVersionedList(s.budgets, snapshot.budgets, result),
      snapshot.budgets,
      'budgets',
      pendingEntityKeys,
      result,
    );
    s.goalContributions = pruneMissingRemoteItems(
      mergeVersionedList(s.goalContributions, snapshot.goalContributions, result),
      snapshot.goalContributions,
      'goal_contributions',
      pendingEntityKeys,
      result,
    );
    s.exchangeRates = pruneMissingRemoteItems(
      mergeVersionedList(s.exchangeRates, snapshot.exchangeRates, result),
      snapshot.exchangeRates,
      'exchange_rates',
      pendingEntityKeys,
      result,
    );
    s.iouPeople = pruneMissingRemoteItems(
      mergeVersionedList(s.iouPeople ?? [], snapshot.iouPeople ?? [], result),
      snapshot.iouPeople ?? [],
      'iou_people',
      pendingEntityKeys,
      result,
    );
    s.iouItems = pruneMissingRemoteItems(
      mergeVersionedList(s.iouItems ?? [], snapshot.iouItems ?? [], result),
      snapshot.iouItems ?? [],
      'iou_items',
      pendingEntityKeys,
      result,
    );
    s.iouSettlements = pruneMissingRemoteItems(
      mergeVersionedList(s.iouSettlements ?? [], snapshot.iouSettlements ?? [], result),
      snapshot.iouSettlements ?? [],
      'iou_settlements',
      pendingEntityKeys,
      result,
    );

    const occMap = new Map<string, RecurringOccurrence>();
    for (const o of s.recurringOccurrences) occMap.set(`${o.recurringId}::${o.dueDate}`, o);
    for (const inc of snapshot.recurringOccurrences) {
      const k = `${inc.recurringId}::${inc.dueDate}`;
      if (!occMap.has(k)) {
        occMap.set(k, inc);
        result.added += 1;
      } else {
        result.skipped += 1;
      }
    }
    s.recurringOccurrences = pruneMissingRemoteItems(
      Array.from(occMap.values()),
      snapshot.recurringOccurrences,
      'recurring_occurrences',
      pendingEntityKeys,
      result,
    );

    s.accounts = recalculateAllAccountBalances(s.accounts, s.transactions, s.exchangeRates);
    if (s.transactions.every((t) => t.deletedAt != null)) {
      s.monthlyReports = [];
    }
    this.persist();
    return result;
  }

  async reloadFromDisk(): Promise<void> {
    if (this.backend !== 'web-storage') return;
    this.state = null;
    this.initialized = false;
    await this.init();
  }

  async wipeAllData(keepSettings?: Partial<AppSettings>): Promise<DatabaseSnapshot> {
    await this.init();
    this.state = createEmptySnapshot(keepSettings);
    this.persist();
    return filterActiveSnapshot(cloneSnapshot(this.state));
  }
}

// ============================================================================
// Native SQLite Repository (iOS / Android via expo-sqlite SDK 58)
// ============================================================================

type SQLiteDB = import('expo-sqlite').SQLiteDatabase;

interface AccountRow {
  id: string;
  name: string;
  type: Account['type'];
  currency_code: string;
  opening_balance_minor: number;
  current_balance_minor: number;
  credit_limit_minor: number | null;
  icon: string;
  card_style: Account['cardStyle'];
  include_in_net_worth: number;
  is_archived: number;
  sort_order: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface CategoryRow {
  id: string;
  name: string;
  kind: Category['kind'];
  icon: string;
  color: string;
  parent_id: string | null;
  sort_order: number;
  is_system: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface TransactionRow {
  id: string;
  type: Transaction['type'];
  amount_minor: number;
  adjustment_sign: number | null;
  currency_code: string;
  base_currency_code: string;
  exchange_rate: number | null;
  converted_base_amount_minor: number | null;
  account_id: string;
  to_account_id: string | null;
  to_amount_minor: number | null;
  to_currency_code: string | null;
  category_id: string | null;
  subcategory_id: string | null;
  merchant: string;
  notes: string | null;
  tags_json: string;
  occurred_at: string;
  recurring_id: string | null;
  recurring_occurrence_date: string | null;
  savings_goal_id: string | null;
  vehicle_id: string | null;
  vehicle_expense_kind: Transaction['vehicleExpenseKind'];
  fuel_liters: number | null;
  fuel_price_per_liter_minor: number | null;
  odometer_km: number | null;
  is_full_tank: number | null;
  is_excluded_from_reports: number;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface BudgetRow {
  id: string;
  name: string;
  category_id: string | null;
  category_ids_json?: string | null;
  amount_minor: number;
  currency_code: string;
  period: Budget['period'];
  start_date: string | null;
  end_date: string | null;
  rollover_enabled: number;
  alert_threshold_pct: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

function normalizeBudgetCategoryIds(
  categoryIds?: unknown,
  legacyCategoryId?: string | null,
): string[] {
  if (Array.isArray(categoryIds)) {
    const cleaned = categoryIds.filter((x): x is string => typeof x === 'string' && x.length > 0);
    if (cleaned.length > 0) return Array.from(new Set(cleaned));
  }
  return legacyCategoryId ? [legacyCategoryId] : [];
}

function parseBudgetCategoryIdsJson(
  json?: string | null,
  legacyCategoryId?: string | null,
): string[] {
  if (json) {
    try {
      const parsed = JSON.parse(json) as unknown;
      return normalizeBudgetCategoryIds(parsed, legacyCategoryId);
    } catch {
      // Fallback to legacy single column
    }
  }
  return legacyCategoryId ? [legacyCategoryId] : [];
}

interface SavingsGoalRow {
  id: string;
  name: string;
  target_amount_minor: number;
  current_amount_minor: number;
  currency_code: string;
  target_date: string | null;
  linked_account_id: string | null;
  icon: string;
  color: string;
  is_completed: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface GoalContributionRow {
  id: string;
  goal_id: string;
  amount_minor: number;
  currency_code: string;
  account_id: string | null;
  note: string | null;
  occurred_at: string;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface VehicleRow {
  id: string;
  name: string;
  make: string;
  model: string;
  year: number | null;
  current_odometer_km: number;
  purchase_price_minor: number | null;
  currency_code: string;
  mileage_unit: 'km' | 'mi';
  next_service_odometer_km: number | null;
  next_service_date: string | null;
  next_insurance_date: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface RecurringRuleRow {
  id: string;
  title: string;
  type: RecurringRule['type'];
  amount_minor: number;
  currency_code: string;
  category_id: string | null;
  account_id: string;
  to_account_id: string | null;
  frequency: RecurringRule['frequency'];
  custom_interval_days: number | null;
  start_date: string;
  end_date: string | null;
  next_due_date: string;
  reminder_days_before: number;
  is_paused: number;
  is_subscription: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface RecurringOccurrenceRow {
  id: string;
  recurring_id: string;
  due_date: string;
  status: RecurringOccurrence['status'];
  rescheduled_to: string | null;
  transaction_id: string | null;
  created_at: string;
}

interface ExchangeRateRow {
  id: string;
  from_currency: string;
  to_currency: string;
  rate: number;
  rate_date: string;
  source: ExchangeRate['source'];
  updated_at: string;
  deleted_at?: string | null;
}

interface OutboxRow {
  id: string;
  entity_type: SyncOutboxItem['entityType'];
  entity_id: string;
  operation: SyncOutboxItem['operation'];
  payload_json: string;
  created_at: string;
  retry_count: number;
  last_error: string | null;
}

interface MonthlyReportRow {
  id: string;
  month_year: string;
  generated_at: string;
  is_seen: number;
  is_empty: number;
  base_currency: string;
  total_income_minor: number;
  total_expenses_minor: number;
  net_savings_minor: number;
  savings_rate_pct: number | null;
  daily_burn_rate_minor: number;
  total_transfers_minor: number;
  transfer_count: number;
  transaction_count: number;
  category_breakdown_json: string;
  income_category_breakdown_json: string;
  daily_trend_json: string;
  fixed_vs_discretionary_json: string;
  highlights_json: string;
  transactions_snapshot_json: string;
}

interface IouPersonRow {
  id: string;
  name: string;
  avatar_color: string;
  notes: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface IouItemRow {
  id: string;
  person_id: string;
  direction: IouItem['direction'];
  source_transaction_id: string | null;
  original_amount_minor: number;
  remaining_amount_minor: number;
  currency_code: string;
  status: IouItem['status'];
  occurred_at: string;
  note: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

interface IouSettlementRow {
  id: string;
  iou_item_id: string;
  settlement_transaction_id: string | null;
  amount_minor: number;
  currency_code: string;
  applied_to_iou_minor: number;
  exchange_rate: number | null;
  kind: IouSettlement['kind'];
  occurred_at: string;
  note: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapMonthlyReportRow(r: MonthlyReportRow): MonthlyReport {
  return {
    id: r.id,
    monthYear: r.month_year,
    generatedAt: r.generated_at,
    isSeen: r.is_seen === 1,
    isEmpty: r.is_empty === 1,
    baseCurrency: r.base_currency,
    totalIncomeMinor: r.total_income_minor,
    totalExpensesMinor: r.total_expenses_minor,
    netSavingsMinor: r.net_savings_minor,
    savingsRatePct: r.savings_rate_pct,
    dailyBurnRateMinor: r.daily_burn_rate_minor,
    totalTransfersMinor: r.total_transfers_minor,
    transferCount: r.transfer_count,
    transactionCount: r.transaction_count,
    categoryBreakdown: safeParseJson(r.category_breakdown_json, []),
    incomeCategoryBreakdown: safeParseJson(r.income_category_breakdown_json, []),
    dailyTrend: safeParseJson(r.daily_trend_json, []),
    fixedVsDiscretionary: safeParseJson(r.fixed_vs_discretionary_json, {
      fixedMinor: 0,
      discretionaryMinor: 0,
      fixedPct: 0,
      discretionaryPct: 0,
    }),
    highlights: safeParseJson(r.highlights_json, {
      highestSingleExpense: null,
      mostFrequentCategory: null,
      topMerchant: null,
      overAverageCategories: [],
    }),
    transactionsSnapshot: safeParseJson(r.transactions_snapshot_json, []),
  };
}

function mapAccountRow(r: AccountRow): Account {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    currencyCode: r.currency_code,
    openingBalanceMinor: r.opening_balance_minor,
    currentBalanceMinor: r.current_balance_minor,
    creditLimitMinor: r.credit_limit_minor,
    icon: r.icon,
    cardStyle: r.card_style,
    includeInNetWorth: r.include_in_net_worth === 1,
    isArchived: r.is_archived === 1,
    sortOrder: r.sort_order,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function mapCategoryRow(r: CategoryRow): Category {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    icon: r.icon,
    color: r.color,
    parentId: r.parent_id,
    sortOrder: r.sort_order,
    isSystem: r.is_system === 1,
    isArchived: r.is_archived === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function mapTransactionRow(r: TransactionRow): Transaction {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(r.tags_json);
    if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === 'string');
  } catch {
    tags = [];
  }
  return {
    id: r.id,
    type: r.type,
    amountMinor: r.amount_minor,
    adjustmentSign: r.adjustment_sign === 1 ? 1 : r.adjustment_sign === -1 ? -1 : null,
    currencyCode: r.currency_code,
    baseCurrencyCode: r.base_currency_code,
    exchangeRate: r.exchange_rate,
    convertedBaseAmountMinor: r.converted_base_amount_minor,
    accountId: r.account_id,
    toAccountId: r.to_account_id,
    toAmountMinor: r.to_amount_minor,
    toCurrencyCode: r.to_currency_code,
    categoryId: r.category_id,
    subcategoryId: r.subcategory_id,
    merchant: r.merchant,
    notes: r.notes,
    tags,
    occurredAt: r.occurred_at,
    recurringId: r.recurring_id,
    recurringOccurrenceDate: r.recurring_occurrence_date,
    savingsGoalId: r.savings_goal_id,
    vehicleId: r.vehicle_id,
    vehicleExpenseKind: r.vehicle_expense_kind,
    fuelLiters: r.fuel_liters,
    fuelPricePerLiterMinor: r.fuel_price_per_liter_minor,
    odometerKm: r.odometer_km,
    isFullTank: r.is_full_tank == null ? null : r.is_full_tank === 1,
    isExcludedFromReports: r.is_excluded_from_reports === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

// Update referenced rows in place. SQLite REPLACE deletes the original row,
// which can reject a balance update or cascade into child records.
export class SqliteRepository implements DatabaseRepository {
  readonly backend = 'sqlite' as const;
  private db: SQLiteDB | null = null;
  private initPromise: Promise<void> | null = null;
  private txQueue: Promise<void> = Promise.resolve();

  private runSerializedTransaction(
    db: SQLiteDB,
    task: () => Promise<void>,
  ): Promise<void> {
    const run = () => db.withTransactionAsync(task);
    const next = this.txQueue.then(run, run);
    this.txQueue = next.catch(() => {});
    return next;
  }

  private runSerializedExclusiveTransaction(
    db: SQLiteDB,
    task: (txn: Parameters<Parameters<SQLiteDB['withExclusiveTransactionAsync']>[0]>[0]) => Promise<void>,
  ): Promise<void> {
    const run = () => db.withExclusiveTransactionAsync(task);
    const next = this.txQueue.then(run, run);
    this.txQueue = next.catch(() => {});
    return next;
  }

  private async getDb(): Promise<SQLiteDB> {
    if (!this.db) {
      await this.init();
    }
    if (!this.db) {
      throw new Error('SQLite database failed to initialize.');
    }
    return this.db;
  }

  async init(): Promise<void> {
    if (this.db) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const db = await openNativeSqliteDatabase('mizan.db');

      for (const pragma of SQLITE_PRAGMAS) {
        await db.execAsync(pragma);
      }

      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );`,
      );

      const appliedRows = await db.getAllAsync<{ version: number }>(
        'SELECT version FROM schema_migrations',
      );
      const applied = new Set(appliedRows.map((r) => r.version));

      for (const migration of SCHEMA_MIGRATIONS) {
        if (applied.has(migration.version)) continue;
        await this.runSerializedTransaction(db, async () => {
          for (const stmt of migration.statements) {
            await db.execAsync(stmt);
          }
          await db.runAsync(
            'INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
            [migration.version, migration.name, new Date().toISOString()],
          );
        });
      }

      // Seed default categories if empty, and backfill any newly added built-in categories
      // without resurrecting categories the user deleted/archived (their rows still exist by id).
      const existingCatRows = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM categories',
      );
      const existingCatIds = new Set(existingCatRows.map((r) => r.id));
      const missingDefaults = buildDefaultCategories().filter((c) => !existingCatIds.has(c.id));
      if (missingDefaults.length > 0) {
        await this.runSerializedTransaction(db, async () => {
          for (const c of missingDefaults) {
            await this.runUpsertCategory(db, c);
          }
          await db.runAsync(
            "UPDATE categories SET sort_order = 99 WHERE id = 'cat_other_expense' AND sort_order < 99",
          );
          await db.runAsync(
            "UPDATE categories SET sort_order = 199 WHERE id = 'cat_other_income' AND sort_order < 199",
          );
        });
      } else {
        await db.runAsync(
          "UPDATE categories SET sort_order = 99 WHERE id = 'cat_other_expense' AND sort_order < 99",
        );
        await db.runAsync(
          "UPDATE categories SET sort_order = 199 WHERE id = 'cat_other_income' AND sort_order < 199",
        );
      }

      // Seed default settings if empty
      const settingsRow = await db.getFirstAsync<{ value_json: string }>(
        'SELECT value_json FROM app_settings WHERE key = ?',
        [SETTINGS_ROW_KEY],
      );
      if (!settingsRow) {
        const nowIso = new Date().toISOString();
        await db.runAsync(
          'INSERT OR REPLACE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)',
          [SETTINGS_ROW_KEY, JSON.stringify(buildDefaultSettings()), nowIso],
        );
      }

      this.db = db;
    })();

    return this.initPromise;
  }

  private async runUpsertAccount(db: SQLiteDB, a: Account): Promise<void> {
    await db.runAsync(
      `INSERT INTO accounts (
        id, name, type, currency_code, opening_balance_minor, current_balance_minor,
        credit_limit_minor, icon, card_style, include_in_net_worth, is_archived,
        sort_order, notes, created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        type = excluded.type,
        currency_code = excluded.currency_code,
        opening_balance_minor = excluded.opening_balance_minor,
        current_balance_minor = excluded.current_balance_minor,
        credit_limit_minor = excluded.credit_limit_minor,
        icon = excluded.icon,
        card_style = excluded.card_style,
        include_in_net_worth = excluded.include_in_net_worth,
        is_archived = excluded.is_archived,
        sort_order = excluded.sort_order,
        notes = excluded.notes,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        version = excluded.version,
        deleted_at = excluded.deleted_at`,
      [
        a.id,
        a.name,
        a.type,
        a.currencyCode,
        a.openingBalanceMinor,
        a.currentBalanceMinor,
        a.creditLimitMinor,
        a.icon,
        a.cardStyle,
        a.includeInNetWorth ? 1 : 0,
        a.isArchived ? 1 : 0,
        a.sortOrder,
        a.notes,
        a.createdAt,
        a.updatedAt,
        a.version,
        a.deletedAt,
      ],
    );
  }

  private async runUpsertCategory(db: SQLiteDB, c: Category): Promise<void> {
    await db.runAsync(
      `INSERT INTO categories (
        id, name, kind, icon, color, parent_id, sort_order, is_system,
        is_archived, created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        kind = excluded.kind,
        icon = excluded.icon,
        color = excluded.color,
        parent_id = excluded.parent_id,
        sort_order = excluded.sort_order,
        is_system = excluded.is_system,
        is_archived = excluded.is_archived,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        version = excluded.version,
        deleted_at = excluded.deleted_at`,
      [
        c.id,
        c.name,
        c.kind,
        c.icon,
        c.color,
        c.parentId,
        c.sortOrder,
        c.isSystem ? 1 : 0,
        c.isArchived ? 1 : 0,
        c.createdAt,
        c.updatedAt,
        c.version,
        c.deletedAt,
      ],
    );
  }

  private async runUpsertTransaction(db: SQLiteDB, t: Transaction): Promise<void> {
    await db.runAsync(
      `INSERT INTO transactions (
        id, type, amount_minor, adjustment_sign, currency_code, base_currency_code,
        exchange_rate, converted_base_amount_minor, account_id, to_account_id,
        to_amount_minor, to_currency_code, category_id, subcategory_id, merchant,
        notes, tags_json, occurred_at, recurring_id, recurring_occurrence_date,
        savings_goal_id, vehicle_id, vehicle_expense_kind, fuel_liters,
        fuel_price_per_liter_minor, odometer_km, is_full_tank, is_excluded_from_reports,
        created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        type = excluded.type,
        amount_minor = excluded.amount_minor,
        adjustment_sign = excluded.adjustment_sign,
        currency_code = excluded.currency_code,
        base_currency_code = excluded.base_currency_code,
        exchange_rate = excluded.exchange_rate,
        converted_base_amount_minor = excluded.converted_base_amount_minor,
        account_id = excluded.account_id,
        to_account_id = excluded.to_account_id,
        to_amount_minor = excluded.to_amount_minor,
        to_currency_code = excluded.to_currency_code,
        category_id = excluded.category_id,
        subcategory_id = excluded.subcategory_id,
        merchant = excluded.merchant,
        notes = excluded.notes,
        tags_json = excluded.tags_json,
        occurred_at = excluded.occurred_at,
        recurring_id = excluded.recurring_id,
        recurring_occurrence_date = excluded.recurring_occurrence_date,
        savings_goal_id = excluded.savings_goal_id,
        vehicle_id = excluded.vehicle_id,
        vehicle_expense_kind = excluded.vehicle_expense_kind,
        fuel_liters = excluded.fuel_liters,
        fuel_price_per_liter_minor = excluded.fuel_price_per_liter_minor,
        odometer_km = excluded.odometer_km,
        is_full_tank = excluded.is_full_tank,
        is_excluded_from_reports = excluded.is_excluded_from_reports,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        version = excluded.version,
        deleted_at = excluded.deleted_at`,
      [
        t.id,
        t.type,
        t.amountMinor,
        t.adjustmentSign,
        t.currencyCode,
        t.baseCurrencyCode,
        t.exchangeRate,
        t.convertedBaseAmountMinor,
        t.accountId,
        t.toAccountId,
        t.toAmountMinor,
        t.toCurrencyCode,
        t.categoryId,
        t.subcategoryId,
        t.merchant,
        t.notes,
        JSON.stringify(t.tags),
        t.occurredAt,
        t.recurringId,
        t.recurringOccurrenceDate,
        t.savingsGoalId,
        t.vehicleId,
        t.vehicleExpenseKind,
        t.fuelLiters,
        t.fuelPricePerLiterMinor,
        t.odometerKm,
        t.isFullTank == null ? null : t.isFullTank ? 1 : 0,
        t.isExcludedFromReports ? 1 : 0,
        t.createdAt,
        t.updatedAt,
        t.version,
        t.deletedAt,
      ],
    );
  }

  private async runUpsertBudget(db: SQLiteDB, b: Budget): Promise<void> {
    await db.runAsync(
      `INSERT OR REPLACE INTO budgets (
        id, name, category_id, category_ids_json, amount_minor, currency_code, period, start_date,
        end_date, rollover_enabled, alert_threshold_pct, is_active,
        created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        b.id,
        b.name,
        b.categoryIds.length === 1 ? b.categoryIds[0] : null,
        JSON.stringify(b.categoryIds),
        b.amountMinor,
        b.currencyCode,
        b.period,
        b.startDate,
        b.endDate,
        b.rolloverEnabled ? 1 : 0,
        b.alertThresholdPct,
        b.isActive ? 1 : 0,
        b.createdAt,
        b.updatedAt,
        b.version,
        b.deletedAt,
      ],
    );
  }

  private async runUpsertGoal(db: SQLiteDB, g: SavingsGoal): Promise<void> {
    await db.runAsync(
      `INSERT INTO savings_goals (
        id, name, target_amount_minor, current_amount_minor, currency_code,
        target_date, linked_account_id, icon, color, is_completed, is_archived,
        created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        target_amount_minor = excluded.target_amount_minor,
        current_amount_minor = excluded.current_amount_minor,
        currency_code = excluded.currency_code,
        target_date = excluded.target_date,
        linked_account_id = excluded.linked_account_id,
        icon = excluded.icon,
        color = excluded.color,
        is_completed = excluded.is_completed,
        is_archived = excluded.is_archived,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        version = excluded.version,
        deleted_at = excluded.deleted_at`,
      [
        g.id,
        g.name,
        g.targetAmountMinor,
        g.currentAmountMinor,
        g.currencyCode,
        g.targetDate,
        g.linkedAccountId,
        g.icon,
        g.color,
        g.isCompleted ? 1 : 0,
        g.isArchived ? 1 : 0,
        g.createdAt,
        g.updatedAt,
        g.version,
        g.deletedAt,
      ],
    );
  }

  private async runUpsertGoalContribution(db: SQLiteDB, c: GoalContribution): Promise<void> {
    await db.runAsync(
      `INSERT OR REPLACE INTO goal_contributions (
        id, goal_id, amount_minor, currency_code, account_id, note,
        occurred_at, created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        c.id,
        c.goalId,
        c.amountMinor,
        c.currencyCode,
        c.accountId,
        c.note,
        c.occurredAt,
        c.createdAt,
        c.updatedAt,
        c.version,
        c.deletedAt,
      ],
    );
  }

  private async runUpsertVehicle(db: SQLiteDB, v: Vehicle): Promise<void> {
    await db.runAsync(
      `INSERT INTO vehicles (
        id, name, make, model, year, current_odometer_km, purchase_price_minor,
        currency_code, mileage_unit, next_service_odometer_km, next_service_date,
        next_insurance_date, is_archived, created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        make = excluded.make,
        model = excluded.model,
        year = excluded.year,
        current_odometer_km = excluded.current_odometer_km,
        purchase_price_minor = excluded.purchase_price_minor,
        currency_code = excluded.currency_code,
        mileage_unit = excluded.mileage_unit,
        next_service_odometer_km = excluded.next_service_odometer_km,
        next_service_date = excluded.next_service_date,
        next_insurance_date = excluded.next_insurance_date,
        is_archived = excluded.is_archived,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        version = excluded.version,
        deleted_at = excluded.deleted_at`,
      [
        v.id,
        v.name,
        v.make,
        v.model,
        v.year,
        v.currentOdometerKm,
        v.purchasePriceMinor,
        v.currencyCode,
        v.mileageUnit,
        v.nextServiceOdometerKm,
        v.nextServiceDate,
        v.nextInsuranceDate,
        v.isArchived ? 1 : 0,
        v.createdAt,
        v.updatedAt,
        v.version,
        v.deletedAt,
      ],
    );
  }

  private async runUpsertRecurringRule(db: SQLiteDB, r: RecurringRule): Promise<void> {
    await db.runAsync(
      `INSERT INTO recurring_rules (
        id, title, type, amount_minor, currency_code, category_id, account_id,
        to_account_id, frequency, custom_interval_days, start_date, end_date,
        next_due_date, reminder_days_before, is_paused, is_subscription, notes,
        created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        type = excluded.type,
        amount_minor = excluded.amount_minor,
        currency_code = excluded.currency_code,
        category_id = excluded.category_id,
        account_id = excluded.account_id,
        to_account_id = excluded.to_account_id,
        frequency = excluded.frequency,
        custom_interval_days = excluded.custom_interval_days,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        next_due_date = excluded.next_due_date,
        reminder_days_before = excluded.reminder_days_before,
        is_paused = excluded.is_paused,
        is_subscription = excluded.is_subscription,
        notes = excluded.notes,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        version = excluded.version,
        deleted_at = excluded.deleted_at`,
      [
        r.id,
        r.title,
        r.type,
        r.amountMinor,
        r.currencyCode,
        r.categoryId,
        r.accountId,
        r.toAccountId,
        r.frequency,
        r.customIntervalDays,
        r.startDate,
        r.endDate,
        r.nextDueDate,
        r.reminderDaysBefore,
        r.isPaused ? 1 : 0,
        r.isSubscription ? 1 : 0,
        r.notes,
        r.createdAt,
        r.updatedAt,
        r.version,
        r.deletedAt,
      ],
    );
  }

  private async runUpsertRecurringOccurrence(db: SQLiteDB, o: RecurringOccurrence): Promise<void> {
    await db.runAsync(
      `INSERT OR REPLACE INTO recurring_occurrences (
        id, recurring_id, due_date, status, rescheduled_to, transaction_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [o.id, o.recurringId, o.dueDate, o.status, o.rescheduledTo, o.transactionId, o.createdAt],
    );
  }

  private async runUpsertExchangeRate(db: SQLiteDB, r: ExchangeRate): Promise<void> {
    await db.runAsync(
      `INSERT OR REPLACE INTO exchange_rates (
        id, from_currency, to_currency, rate, rate_date, source, updated_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, r.fromCurrency, r.toCurrency, r.rate, r.rateDate, r.source, r.updatedAt, r.deletedAt ?? null],
    );
  }

  private async runUpsertOutbox(db: SQLiteDB, o: SyncOutboxItem): Promise<void> {
    await db.runAsync(
      `INSERT OR REPLACE INTO sync_outbox (
        id, entity_type, entity_id, operation, payload_json, created_at, retry_count, last_error
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        o.id,
        o.entityType,
        o.entityId,
        o.operation,
        o.payloadJson,
        o.createdAt,
        o.retryCount,
        o.lastError,
      ],
    );
  }

  private async runUpsertMonthlyReport(db: SQLiteDB, r: MonthlyReport): Promise<void> {
    await db.runAsync(
      `INSERT INTO monthly_reports (
        id, month_year, generated_at, is_seen, is_empty, base_currency,
        total_income_minor, total_expenses_minor, net_savings_minor, savings_rate_pct,
        daily_burn_rate_minor, total_transfers_minor, transfer_count, transaction_count,
        category_breakdown_json, income_category_breakdown_json, daily_trend_json,
        fixed_vs_discretionary_json, highlights_json, transactions_snapshot_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(month_year) DO UPDATE SET
        generated_at=excluded.generated_at,
        is_seen=excluded.is_seen,
        is_empty=excluded.is_empty,
        base_currency=excluded.base_currency,
        total_income_minor=excluded.total_income_minor,
        total_expenses_minor=excluded.total_expenses_minor,
        net_savings_minor=excluded.net_savings_minor,
        savings_rate_pct=excluded.savings_rate_pct,
        daily_burn_rate_minor=excluded.daily_burn_rate_minor,
        total_transfers_minor=excluded.total_transfers_minor,
        transfer_count=excluded.transfer_count,
        transaction_count=excluded.transaction_count,
        category_breakdown_json=excluded.category_breakdown_json,
        income_category_breakdown_json=excluded.income_category_breakdown_json,
        daily_trend_json=excluded.daily_trend_json,
        fixed_vs_discretionary_json=excluded.fixed_vs_discretionary_json,
        highlights_json=excluded.highlights_json,
        transactions_snapshot_json=excluded.transactions_snapshot_json`,
      [
        r.id,
        r.monthYear,
        r.generatedAt,
        r.isSeen ? 1 : 0,
        r.isEmpty ? 1 : 0,
        r.baseCurrency,
        r.totalIncomeMinor,
        r.totalExpensesMinor,
        r.netSavingsMinor,
        r.savingsRatePct,
        r.dailyBurnRateMinor,
        r.totalTransfersMinor,
        r.transferCount,
        r.transactionCount,
        JSON.stringify(r.categoryBreakdown),
        JSON.stringify(r.incomeCategoryBreakdown),
        JSON.stringify(r.dailyTrend),
        JSON.stringify(r.fixedVsDiscretionary),
        JSON.stringify(r.highlights),
        JSON.stringify(r.transactionsSnapshot),
      ],
    );
  }

  private async runUpsertIouPerson(db: SQLiteDB, p: IouPerson): Promise<void> {
    await db.runAsync(
      `INSERT INTO iou_people (
        id, name, avatar_color, notes, is_archived,
        created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name,
        avatar_color=excluded.avatar_color,
        notes=excluded.notes,
        is_archived=excluded.is_archived,
        updated_at=excluded.updated_at,
        version=excluded.version,
        deleted_at=excluded.deleted_at`,
      [
        p.id,
        p.name,
        p.avatarColor,
        p.notes,
        p.isArchived ? 1 : 0,
        p.createdAt,
        p.updatedAt,
        p.version,
        p.deletedAt,
      ],
    );
  }

  private async runUpsertIouItem(db: SQLiteDB, i: IouItem): Promise<void> {
    await db.runAsync(
      `INSERT INTO iou_items (
        id, person_id, direction, source_transaction_id,
        original_amount_minor, remaining_amount_minor, currency_code,
        status, occurred_at, note, created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        person_id=excluded.person_id,
        direction=excluded.direction,
        source_transaction_id=excluded.source_transaction_id,
        original_amount_minor=excluded.original_amount_minor,
        remaining_amount_minor=excluded.remaining_amount_minor,
        currency_code=excluded.currency_code,
        status=excluded.status,
        occurred_at=excluded.occurred_at,
        note=excluded.note,
        updated_at=excluded.updated_at,
        version=excluded.version,
        deleted_at=excluded.deleted_at`,
      [
        i.id,
        i.personId,
        i.direction,
        i.sourceTransactionId,
        i.originalAmountMinor,
        i.remainingAmountMinor,
        i.currencyCode,
        i.status,
        i.occurredAt,
        i.note,
        i.createdAt,
        i.updatedAt,
        i.version,
        i.deletedAt,
      ],
    );
  }

  private async runUpsertIouSettlement(db: SQLiteDB, st: IouSettlement): Promise<void> {
    await db.runAsync(
      `INSERT INTO iou_settlements (
        id, iou_item_id, settlement_transaction_id, amount_minor, currency_code,
        applied_to_iou_minor, exchange_rate, kind, occurred_at, note,
        created_at, updated_at, version, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        iou_item_id=excluded.iou_item_id,
        settlement_transaction_id=excluded.settlement_transaction_id,
        amount_minor=excluded.amount_minor,
        currency_code=excluded.currency_code,
        applied_to_iou_minor=excluded.applied_to_iou_minor,
        exchange_rate=excluded.exchange_rate,
        kind=excluded.kind,
        occurred_at=excluded.occurred_at,
        note=excluded.note,
        updated_at=excluded.updated_at,
        version=excluded.version,
        deleted_at=excluded.deleted_at`,
      [
        st.id,
        st.iouItemId,
        st.settlementTransactionId,
        st.amountMinor,
        st.currencyCode,
        st.appliedToIouMinor,
        st.exchangeRate,
        st.kind,
        st.occurredAt,
        st.note,
        st.createdAt,
        st.updatedAt,
        st.version,
        st.deletedAt,
      ],
    );
  }

  async loadFullSnapshot(): Promise<DatabaseSnapshot> {
    const db = await this.getDb();

    const [
      settingsRow,
      accRows,
      catRows,
      txRows,
      budgetRows,
      goalRows,
      contribRows,
      vehicleRows,
      ruleRows,
      occRows,
      rateRows,
      outboxRows,
      monthlyReportRows,
      iouPeopleRows,
      iouItemRows,
      iouSettlementRows,
    ] = await Promise.all([
      db.getFirstAsync<{ value_json: string }>('SELECT value_json FROM app_settings WHERE key = ?', [
        SETTINGS_ROW_KEY,
      ]),
      db.getAllAsync<AccountRow>('SELECT * FROM accounts ORDER BY sort_order ASC, created_at ASC'),
      db.getAllAsync<CategoryRow>('SELECT * FROM categories ORDER BY sort_order ASC, name ASC'),
      db.getAllAsync<TransactionRow>(
        'SELECT * FROM transactions ORDER BY occurred_at DESC, created_at DESC',
      ),
      db.getAllAsync<BudgetRow>('SELECT * FROM budgets ORDER BY created_at ASC'),
      db.getAllAsync<SavingsGoalRow>('SELECT * FROM savings_goals ORDER BY created_at ASC'),
      db.getAllAsync<GoalContributionRow>(
        'SELECT * FROM goal_contributions ORDER BY occurred_at DESC',
      ),
      db.getAllAsync<VehicleRow>('SELECT * FROM vehicles ORDER BY created_at ASC'),
      db.getAllAsync<RecurringRuleRow>('SELECT * FROM recurring_rules ORDER BY next_due_date ASC'),
      db.getAllAsync<RecurringOccurrenceRow>(
        'SELECT * FROM recurring_occurrences ORDER BY due_date DESC',
      ),
      db.getAllAsync<ExchangeRateRow>(
        'SELECT * FROM exchange_rates ORDER BY rate_date DESC, updated_at DESC',
      ),
      db.getAllAsync<OutboxRow>('SELECT * FROM sync_outbox ORDER BY created_at ASC'),
      db.getAllAsync<MonthlyReportRow>('SELECT * FROM monthly_reports ORDER BY month_year DESC'),
      db.getAllAsync<IouPersonRow>('SELECT * FROM iou_people ORDER BY name ASC'),
      db.getAllAsync<IouItemRow>('SELECT * FROM iou_items ORDER BY occurred_at DESC, created_at DESC'),
      db.getAllAsync<IouSettlementRow>(
        'SELECT * FROM iou_settlements ORDER BY occurred_at DESC, created_at DESC',
      ),
    ]);

    let parsedSettings: Partial<AppSettings> = {};
    if (settingsRow?.value_json) {
      try {
        parsedSettings = JSON.parse(settingsRow.value_json) as Partial<AppSettings>;
      } catch {
        parsedSettings = {};
      }
    }

    return {
      settings: buildDefaultSettings(parsedSettings),
      accounts: accRows.map(mapAccountRow),
      categories: catRows.map(mapCategoryRow),
      transactions: txRows.map(mapTransactionRow),
      budgets: budgetRows.map((b) => ({
        id: b.id,
        name: b.name,
        categoryIds: parseBudgetCategoryIdsJson(b.category_ids_json, b.category_id),
        amountMinor: b.amount_minor,
        currencyCode: b.currency_code,
        period: b.period,
        startDate: b.start_date,
        endDate: b.end_date,
        rolloverEnabled: b.rollover_enabled === 1,
        alertThresholdPct: b.alert_threshold_pct,
        isActive: b.is_active === 1,
        createdAt: b.created_at,
        updatedAt: b.updated_at,
        version: b.version,
        deletedAt: b.deleted_at,
      })),
      savingsGoals: goalRows.map((g) => ({
        id: g.id,
        name: g.name,
        targetAmountMinor: g.target_amount_minor,
        currentAmountMinor: g.current_amount_minor,
        currencyCode: g.currency_code,
        targetDate: g.target_date,
        linkedAccountId: g.linked_account_id,
        icon: g.icon,
        color: g.color,
        isCompleted: g.is_completed === 1,
        isArchived: g.is_archived === 1,
        createdAt: g.created_at,
        updatedAt: g.updated_at,
        version: g.version,
        deletedAt: g.deleted_at,
      })),
      goalContributions: contribRows.map((c) => ({
        id: c.id,
        goalId: c.goal_id,
        amountMinor: c.amount_minor,
        currencyCode: c.currency_code,
        accountId: c.account_id,
        note: c.note,
        occurredAt: c.occurred_at,
        createdAt: c.created_at,
        updatedAt: c.updated_at,
        version: c.version,
        deletedAt: c.deleted_at,
      })),
      vehicles: vehicleRows.map((v) => ({
        id: v.id,
        name: v.name,
        make: v.make,
        model: v.model,
        year: v.year,
        currentOdometerKm: v.current_odometer_km,
        purchasePriceMinor: v.purchase_price_minor,
        currencyCode: v.currency_code,
        mileageUnit: v.mileage_unit,
        nextServiceOdometerKm: v.next_service_odometer_km,
        nextServiceDate: v.next_service_date,
        nextInsuranceDate: v.next_insurance_date,
        isArchived: v.is_archived === 1,
        createdAt: v.created_at,
        updatedAt: v.updated_at,
        version: v.version,
        deletedAt: v.deleted_at,
      })),
      recurringRules: ruleRows.map((r) => ({
        id: r.id,
        title: r.title,
        type: r.type,
        amountMinor: r.amount_minor,
        currencyCode: r.currency_code,
        categoryId: r.category_id,
        accountId: r.account_id,
        toAccountId: r.to_account_id,
        frequency: r.frequency,
        customIntervalDays: r.custom_interval_days,
        startDate: r.start_date,
        endDate: r.end_date,
        nextDueDate: r.next_due_date,
        reminderDaysBefore: r.reminder_days_before,
        isPaused: r.is_paused === 1,
        isSubscription: r.is_subscription === 1,
        notes: r.notes,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        version: r.version,
        deletedAt: r.deleted_at,
      })),
      recurringOccurrences: occRows.map((o) => ({
        id: o.id,
        recurringId: o.recurring_id,
        dueDate: o.due_date,
        status: o.status,
        rescheduledTo: o.rescheduled_to,
        transactionId: o.transaction_id,
        createdAt: o.created_at,
      })),
      exchangeRates: rateRows.map((r) => ({
        id: r.id,
        fromCurrency: r.from_currency,
        toCurrency: r.to_currency,
        rate: r.rate,
        rateDate: r.rate_date,
        source: r.source,
        updatedAt: r.updated_at,
        deletedAt: r.deleted_at ?? null,
      })),
      syncOutbox: outboxRows.map((o) => ({
        id: o.id,
        entityType: o.entity_type,
        entityId: o.entity_id,
        operation: o.operation,
        payloadJson: o.payload_json,
        createdAt: o.created_at,
        retryCount: o.retry_count,
        lastError: o.last_error,
      })),
      monthlyReports: monthlyReportRows.map(mapMonthlyReportRow),
      iouPeople: iouPeopleRows.map((p) => ({
        id: p.id,
        name: p.name,
        avatarColor: p.avatar_color,
        notes: p.notes,
        isArchived: p.is_archived === 1,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        version: p.version,
        deletedAt: p.deleted_at,
      })),
      iouItems: iouItemRows.map((i) => ({
        id: i.id,
        personId: i.person_id,
        direction: i.direction,
        sourceTransactionId: i.source_transaction_id,
        originalAmountMinor: i.original_amount_minor,
        remainingAmountMinor: i.remaining_amount_minor,
        currencyCode: i.currency_code,
        status: i.status,
        occurredAt: i.occurred_at,
        note: i.note,
        createdAt: i.created_at,
        updatedAt: i.updated_at,
        version: i.version,
        deletedAt: i.deleted_at,
      })),
      iouSettlements: iouSettlementRows.map((st) => ({
        id: st.id,
        iouItemId: st.iou_item_id,
        settlementTransactionId: st.settlement_transaction_id,
        amountMinor: st.amount_minor,
        currencyCode: st.currency_code,
        appliedToIouMinor: st.applied_to_iou_minor,
        exchangeRate: st.exchange_rate,
        kind: st.kind,
        occurredAt: st.occurred_at,
        note: st.note,
        createdAt: st.created_at,
        updatedAt: st.updated_at,
        version: st.version,
        deletedAt: st.deleted_at,
      })),
    };
  }

  async loadActiveSnapshot(): Promise<DatabaseSnapshot> {
    const full = await this.loadFullSnapshot();
    return filterActiveSnapshot(full);
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)',
      [SETTINGS_ROW_KEY, JSON.stringify(buildDefaultSettings(settings)), new Date().toISOString()],
    );
  }

  private async saveRowWithOutbox(saveRow: (db: SQLiteDB) => Promise<void>, outboxItems: SyncOutboxItem[]): Promise<void> {
    const db = await this.getDb();
    if (!outboxItems.length) return saveRow(db);
    await this.runSerializedExclusiveTransaction(db, async (transaction) => {
      await saveRow(transaction);
      for (const item of outboxItems) await this.runUpsertOutbox(transaction, item);
    });
  }

  async upsertAccount(account: Account, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.saveRowWithOutbox(db => this.runUpsertAccount(db, account), outboxItems);
  }

  async upsertAccounts(accounts: Account[]): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      for (const acc of accounts) {
        await this.runUpsertAccount(db, acc);
      }
    });
  }

  async saveAccountOrder(accounts: Account[], outboxItems: SyncOutboxItem[] = []): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedExclusiveTransaction(db, async (transaction) => {
      for (const account of accounts) {
        const result = await transaction.runAsync(
          `UPDATE accounts SET sort_order = ?, updated_at = ?, version = ?
           WHERE id = ? AND version = ? AND is_archived = 0 AND deleted_at IS NULL`,
          [account.sortOrder, account.updatedAt, account.version, account.id, account.version - 1],
        );
        if (result.changes !== 1) {
          throw new Error('Accounts changed while reordering. Reopen the list and try again.');
        }
      }
      for (const item of outboxItems) await this.runUpsertOutbox(transaction, item);
    });
  }

  async upsertCategory(category: Category): Promise<void> {
    const db = await this.getDb();
    await this.runUpsertCategory(db, category);
  }

  async upsertCategories(categories: Category[]): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      for (const cat of categories) {
        await this.runUpsertCategory(db, cat);
      }
    });
  }

  async getTransactionById(id: string): Promise<Transaction | null> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<TransactionRow>(
      'SELECT * FROM transactions WHERE id = ?',
      [id],
    );
    return row ? mapTransactionRow(row) : null;
  }

  async queryTransactions(filter: TransactionFilter): Promise<Transaction[]> {
    const db = await this.getDb();
    const clauses: string[] = ['deleted_at IS NULL'];
    const params: (string | number)[] = [];

    if (filter.startIso) {
      clauses.push('occurred_at >= ?');
      params.push(filter.startIso);
    }
    if (filter.endIso) {
      clauses.push('occurred_at <= ?');
      params.push(filter.endIso);
    }
    if (filter.vehicleId) {
      clauses.push('vehicle_id = ?');
      params.push(filter.vehicleId);
    }
    if (filter.minAmountMinor != null) {
      clauses.push('amount_minor >= ?');
      params.push(filter.minAmountMinor);
    }
    if (filter.maxAmountMinor != null) {
      clauses.push('amount_minor <= ?');
      params.push(filter.maxAmountMinor);
    }

    const orderBy =
      filter.sortBy === 'date_asc'
        ? 'occurred_at ASC'
        : filter.sortBy === 'amount_desc'
          ? 'amount_minor DESC'
          : filter.sortBy === 'amount_asc'
            ? 'amount_minor ASC'
            : 'occurred_at DESC';

    const rows = await db.getAllAsync<TransactionRow>(
      `SELECT * FROM transactions WHERE ${clauses.join(' AND ')} ORDER BY ${orderBy}`,
      params,
    );
    return applyTransactionFilter(rows.map(mapTransactionRow), filter);
  }

  async saveTransactionWithBalances(
    tx: Transaction,
    updatedAccounts: Account[],
    outboxItems: SyncOutboxItem[] = [],
    extras?: TransactionExtras,
  ): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      if (extras) await this.saveSettings(extras.settings);
      if (extras?.vehicle) await this.runUpsertVehicle(db, extras.vehicle);
      await this.runUpsertTransaction(db, tx);
      for (const acc of updatedAccounts) {
        await this.runUpsertAccount(db, acc);
      }
      for (const item of outboxItems) {
        await this.runUpsertOutbox(db, item);
      }
    });
  }

  async saveTransactionsBulkWithBalances(
    txs: Transaction[],
    updatedAccounts: Account[],
    outboxItems: SyncOutboxItem[] = [],
  ): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      for (const tx of txs) {
        await this.runUpsertTransaction(db, tx);
      }
      for (const acc of updatedAccounts) {
        await this.runUpsertAccount(db, acc);
      }
      for (const item of outboxItems) {
        await this.runUpsertOutbox(db, item);
      }
    });
  }

  async upsertBudget(budget: Budget, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.saveRowWithOutbox(db => this.runUpsertBudget(db, budget), outboxItems);
  }

  async upsertSavingsGoal(goal: SavingsGoal, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.saveRowWithOutbox(db => this.runUpsertGoal(db, goal), outboxItems);
  }

  async saveGoalContributionWithGoal(
    contribution: GoalContribution,
    updatedGoal: SavingsGoal,
    outboxItems: SyncOutboxItem[] = [],
  ): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      await this.runUpsertGoal(db, updatedGoal);
      await this.runUpsertGoalContribution(db, contribution);
      for (const item of outboxItems) {
        await this.runUpsertOutbox(db, item);
      }
    });
  }

  async upsertVehicle(vehicle: Vehicle, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.saveRowWithOutbox(db => this.runUpsertVehicle(db, vehicle), outboxItems);
  }

  async upsertRecurringRule(rule: RecurringRule, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.saveRowWithOutbox(db => this.runUpsertRecurringRule(db, rule), outboxItems);
  }

  async upsertRecurringOccurrence(occurrence: RecurringOccurrence): Promise<void> {
    const db = await this.getDb();
    await this.runUpsertRecurringOccurrence(db, occurrence);
  }

  async deleteRecurringOccurrence(id: string, outboxItems?: SyncOutboxItem[]): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      await db.runAsync('DELETE FROM recurring_occurrences WHERE id = ?', [id]);
      for (const item of outboxItems ?? []) {
        await this.runUpsertOutbox(db, item);
      }
    });
  }

  async confirmRecurringWithTransaction(params: {
    rule: RecurringRule;
    occurrence: RecurringOccurrence;
    transaction: Transaction;
    updatedAccounts: Account[];
    outboxItems?: SyncOutboxItem[];
  }): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      await this.runUpsertRecurringRule(db, params.rule);
      await this.runUpsertTransaction(db, params.transaction);
      await this.runUpsertRecurringOccurrence(db, params.occurrence);
      for (const acc of params.updatedAccounts) {
        await this.runUpsertAccount(db, acc);
      }
      for (const item of params.outboxItems ?? []) {
        await this.runUpsertOutbox(db, item);
      }
    });
  }

  async upsertExchangeRate(rate: ExchangeRate): Promise<void> {
    const db = await this.getDb();
    await this.runUpsertExchangeRate(db, rate);
  }

  async upsertIouPerson(person: IouPerson, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.saveRowWithOutbox((db) => this.runUpsertIouPerson(db, person), outboxItems);
  }

  async upsertIouItem(item: IouItem, outboxItems: SyncOutboxItem[] = []): Promise<void> {
    await this.saveRowWithOutbox((db) => this.runUpsertIouItem(db, item), outboxItems);
  }

  async saveTransactionWithSplits(params: {
    tx: Transaction;
    updatedAccounts: Account[];
    iouItems: IouItem[];
    outboxItems?: SyncOutboxItem[];
    extras?: TransactionExtras;
  }): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedExclusiveTransaction(db, async (transaction) => {
      await this.runUpsertTransaction(transaction, params.tx);
      for (const acc of params.updatedAccounts) {
        await this.runUpsertAccount(transaction, acc);
      }
      for (const item of params.iouItems) {
        await this.runUpsertIouItem(transaction, item);
      }
      if (params.extras) {
        await transaction.runAsync(
          'INSERT OR REPLACE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)',
          [
            SETTINGS_ROW_KEY,
            JSON.stringify(buildDefaultSettings(params.extras.settings)),
            new Date().toISOString(),
          ],
        );
        if (params.extras.vehicle) {
          await this.runUpsertVehicle(transaction, params.extras.vehicle);
        }
      }
      for (const ob of params.outboxItems ?? []) {
        await this.runUpsertOutbox(transaction, ob);
      }
    });
  }

  async saveIouSettlementBundle(params: {
    updatedItems: IouItem[];
    settlements: IouSettlement[];
    transaction?: Transaction | null;
    updatedAccounts?: Account[];
    outboxItems?: SyncOutboxItem[];
  }): Promise<void> {
    const db = await this.getDb();
    await this.runSerializedExclusiveTransaction(db, async (transaction) => {
      if (params.transaction) {
        await this.runUpsertTransaction(transaction, params.transaction);
      }
      for (const acc of params.updatedAccounts ?? []) {
        await this.runUpsertAccount(transaction, acc);
      }
      for (const item of params.updatedItems) {
        await this.runUpsertIouItem(transaction, item);
      }
      for (const st of params.settlements) {
        await this.runUpsertIouSettlement(transaction, st);
      }
      for (const ob of params.outboxItems ?? []) {
        await this.runUpsertOutbox(transaction, ob);
      }
    });
  }

  async deleteExchangeRate(id: string): Promise<void> {
    const db = await this.getDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      'UPDATE exchange_rates SET deleted_at = ?, updated_at = ? WHERE id = ?',
      [nowIso, nowIso, id],
    );
  }

  async upsertMonthlyReport(report: MonthlyReport): Promise<void> {
    const db = await this.getDb();
    await this.runUpsertMonthlyReport(db, report);
  }

  async upsertMonthlyReports(reports: MonthlyReport[]): Promise<void> {
    if (reports.length === 0) return;
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      for (const report of reports) {
        await this.runUpsertMonthlyReport(db, report);
      }
    });
  }

  async markMonthlyReportSeen(monthYear: string, isSeen = true): Promise<void> {
    const db = await this.getDb();
    await db.runAsync('UPDATE monthly_reports SET is_seen = ? WHERE month_year = ?', [
      isSeen ? 1 : 0,
      monthYear,
    ]);
  }

  async enqueueOutbox(items: SyncOutboxItem[]): Promise<void> {
    if (items.length === 0) return;
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      for (const item of items) {
        await this.runUpsertOutbox(db, item);
      }
    });
  }

  async getOutboxItems(): Promise<SyncOutboxItem[]> {
    const db = await this.getDb();
    const rows = await db.getAllAsync<OutboxRow>(
      'SELECT * FROM sync_outbox ORDER BY created_at ASC',
    );
    return rows.map((o) => ({
      id: o.id,
      entityType: o.entity_type,
      entityId: o.entity_id,
      operation: o.operation,
      payloadJson: o.payload_json,
      createdAt: o.created_at,
      retryCount: o.retry_count,
      lastError: o.last_error,
    }));
  }

  async removeOutboxItems(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const db = await this.getDb();
    await this.runSerializedTransaction(db, async () => {
      for (const id of ids) {
        await db.runAsync('DELETE FROM sync_outbox WHERE id = ?', [id]);
      }
    });
  }

  async markOutboxError(id: string, errorMessage: string): Promise<void> {
    const db = await this.getDb();
    await db.runAsync(
      'UPDATE sync_outbox SET retry_count = retry_count + 1, last_error = ? WHERE id = ?',
      [errorMessage, id],
    );
  }

  async clearOutbox(): Promise<void> {
    const db = await this.getDb();
    await db.runAsync('DELETE FROM sync_outbox');
  }

  async replaceAllData(snapshot: DatabaseSnapshot): Promise<void> {
    const db = await this.getDb();
    const cats = snapshot.categories.length > 0 ? snapshot.categories : buildDefaultCategories();
    const reconciledAccounts = recalculateAllAccountBalances(
      snapshot.accounts,
      snapshot.transactions,
      snapshot.exchangeRates,
    );

    await this.runSerializedTransaction(db, async () => {
      // Delete in child-before-parent FK order
      await db.execAsync(`
        DELETE FROM iou_settlements;
        DELETE FROM iou_items;
        DELETE FROM iou_people;
        DELETE FROM recurring_occurrences;
        DELETE FROM goal_contributions;
        DELETE FROM transactions;
        DELETE FROM budgets;
        DELETE FROM recurring_rules;
        DELETE FROM savings_goals;
        DELETE FROM vehicles;
        DELETE FROM exchange_rates;
        DELETE FROM accounts;
        DELETE FROM categories;
        DELETE FROM sync_outbox;
        DELETE FROM monthly_reports;
      `);

      // Insert parent-first (categories with null parent first, then subcategories)
      const rootCats = cats.filter((c) => !c.parentId);
      const subCats = cats.filter((c) => c.parentId);
      for (const c of rootCats) await this.runUpsertCategory(db, c);
      for (const c of subCats) await this.runUpsertCategory(db, c);

      for (const a of reconciledAccounts) await this.runUpsertAccount(db, a);
      for (const r of snapshot.exchangeRates) await this.runUpsertExchangeRate(db, r);
      for (const v of snapshot.vehicles) await this.runUpsertVehicle(db, v);
      for (const g of snapshot.savingsGoals) await this.runUpsertGoal(db, g);
      for (const rr of snapshot.recurringRules) await this.runUpsertRecurringRule(db, rr);
      for (const tx of snapshot.transactions) await this.runUpsertTransaction(db, tx);
      for (const b of snapshot.budgets) await this.runUpsertBudget(db, b);
      for (const gc of snapshot.goalContributions) await this.runUpsertGoalContribution(db, gc);
      for (const occ of snapshot.recurringOccurrences) {
        await this.runUpsertRecurringOccurrence(db, occ);
      }
      for (const ob of snapshot.syncOutbox) await this.runUpsertOutbox(db, ob);
      for (const mr of snapshot.monthlyReports ?? []) await this.runUpsertMonthlyReport(db, mr);
      for (const p of snapshot.iouPeople ?? []) await this.runUpsertIouPerson(db, p);
      for (const i of snapshot.iouItems ?? []) await this.runUpsertIouItem(db, i);
      for (const st of snapshot.iouSettlements ?? []) await this.runUpsertIouSettlement(db, st);

      await db.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)',
        [
          SETTINGS_ROW_KEY,
          JSON.stringify(buildDefaultSettings(snapshot.settings)),
          new Date().toISOString(),
        ],
      );
    });
  }

  async mergeAllData(snapshot: DatabaseSnapshot, options?: { seedCloud?: boolean }): Promise<MergeResult> {
    const current = await this.loadFullSnapshot();
    const counters: MergeResult = { added: 0, updated: 0, skipped: 0 };
    const nowIso = options?.seedCloud ? new Date().toISOString() : undefined;
    const updatedOutbox: SyncOutboxItem[] = [];
    const mergeOpts = <
      T extends { id: string; version?: number; updatedAt?: string; deletedAt?: string | null },
    >(
      entityType: SyncEntityType,
    ) =>
      nowIso
        ? {
            stampUpdatedAt: nowIso,
            onAdded: (item: T) => {
              updatedOutbox.push(buildSeedOutboxItem(entityType, item.id, item, nowIso));
            },
            onUpdated: (item: T) => {
              updatedOutbox.push(buildSeedOutboxItem(entityType, item.id, item, nowIso));
            },
          }
        : undefined;

    const merged: DatabaseSnapshot = {
      settings: buildDefaultSettings(current.settings),
      categories: mergeVersionedList(
        current.categories,
        snapshot.categories,
        counters,
        mergeOpts('categories'),
      ),
      accounts: mergeVersionedList(
        current.accounts,
        snapshot.accounts,
        counters,
        mergeOpts('accounts'),
      ),
      vehicles: mergeVersionedList(
        current.vehicles,
        snapshot.vehicles,
        counters,
        mergeOpts('vehicles'),
      ),
      savingsGoals: mergeVersionedList(
        current.savingsGoals,
        snapshot.savingsGoals,
        counters,
        mergeOpts('savings_goals'),
      ),
      recurringRules: mergeVersionedList(
        current.recurringRules,
        snapshot.recurringRules,
        counters,
        mergeOpts('recurring_rules'),
      ),
      transactions: mergeVersionedList(
        current.transactions,
        snapshot.transactions,
        counters,
        mergeOpts('transactions'),
      ),
      budgets: mergeVersionedList(
        current.budgets,
        snapshot.budgets,
        counters,
        mergeOpts('budgets'),
      ),
      goalContributions: mergeVersionedList(
        current.goalContributions,
        snapshot.goalContributions,
        counters,
        mergeOpts('goal_contributions'),
      ),
      exchangeRates: mergeVersionedList(
        current.exchangeRates,
        snapshot.exchangeRates,
        counters,
        mergeOpts('exchange_rates'),
      ),
      iouPeople: mergeVersionedList(
        current.iouPeople ?? [],
        snapshot.iouPeople ?? [],
        counters,
        mergeOpts('iou_people'),
      ),
      iouItems: mergeVersionedList(
        current.iouItems ?? [],
        snapshot.iouItems ?? [],
        counters,
        mergeOpts('iou_items'),
      ),
      iouSettlements: mergeVersionedList(
        current.iouSettlements ?? [],
        snapshot.iouSettlements ?? [],
        counters,
        mergeOpts('iou_settlements'),
      ),
      recurringOccurrences: (() => {
        const map = new Map<string, RecurringOccurrence>();
        for (const o of current.recurringOccurrences) map.set(`${o.recurringId}::${o.dueDate}`, o);
        for (const inc of snapshot.recurringOccurrences) {
          const k = `${inc.recurringId}::${inc.dueDate}`;
          if (!map.has(k)) {
            const next = nowIso && inc.createdAt < nowIso ? { ...inc, createdAt: nowIso } : inc;
            map.set(k, next);
            counters.added += 1;
            if (nowIso) {
              updatedOutbox.push(buildSeedOutboxItem('recurring_occurrences', next.id, next, nowIso));
            }
          } else {
            counters.skipped += 1;
          }
        }
        return Array.from(map.values());
      })(),
      syncOutbox: updatedOutbox.length > 0 ? [...current.syncOutbox, ...updatedOutbox] : current.syncOutbox,
      monthlyReports: (() => {
        const map = new Map<string, MonthlyReport>();
        for (const r of current.monthlyReports ?? []) map.set(r.monthYear, r);
        for (const inc of snapshot.monthlyReports ?? []) {
          const existing = map.get(inc.monthYear);
          if (!existing) {
            map.set(inc.monthYear, inc);
            counters.added += 1;
          } else if (inc.generatedAt > existing.generatedAt) {
            map.set(inc.monthYear, { ...inc, isSeen: existing.isSeen || inc.isSeen });
            counters.updated += 1;
          } else {
            counters.skipped += 1;
          }
        }
        return Array.from(map.values());
      })(),
    };

    // Persist the seed request atomically so the next sync uploads missing rows even after a restart.
    if (options?.seedCloud && (counters.added || counters.updated)) merged.settings.lastSyncedAt = null;
    if (counters.added || counters.updated) await this.replaceAllData(merged);
    return counters;
  }

  async reconcileFullRemoteData(
    snapshot: DatabaseSnapshot,
    pendingEntityKeys?: ReadonlySet<string>,
  ): Promise<MergeResult> {
    const current = await this.loadFullSnapshot();
    const counters: MergeResult = { added: 0, updated: 0, skipped: 0, removed: 0 };

    const mergedCategories = mergeVersionedList(current.categories, snapshot.categories, counters);
    const keepDefaultCatsWhenCloudEmpty = snapshot.categories.length === 0;
    const prunedCategories = pruneMissingRemoteItems(
      mergedCategories,
      snapshot.categories,
      'categories',
      pendingEntityKeys,
      counters,
      keepDefaultCatsWhenCloudEmpty ? (c) => c.isSystem : undefined,
    );

    const accounts = pruneMissingRemoteItems(
      mergeVersionedList(current.accounts, snapshot.accounts, counters),
      snapshot.accounts,
      'accounts',
      pendingEntityKeys,
      counters,
    );
    const vehicles = pruneMissingRemoteItems(
      mergeVersionedList(current.vehicles, snapshot.vehicles, counters),
      snapshot.vehicles,
      'vehicles',
      pendingEntityKeys,
      counters,
    );
    const savingsGoals = pruneMissingRemoteItems(
      mergeVersionedList(current.savingsGoals, snapshot.savingsGoals, counters),
      snapshot.savingsGoals,
      'savings_goals',
      pendingEntityKeys,
      counters,
    );
    const recurringRules = pruneMissingRemoteItems(
      mergeVersionedList(current.recurringRules, snapshot.recurringRules, counters),
      snapshot.recurringRules,
      'recurring_rules',
      pendingEntityKeys,
      counters,
    );
    const transactions = pruneMissingRemoteItems(
      mergeVersionedList(current.transactions, snapshot.transactions, counters),
      snapshot.transactions,
      'transactions',
      pendingEntityKeys,
      counters,
    );
    const budgets = pruneMissingRemoteItems(
      mergeVersionedList(current.budgets, snapshot.budgets, counters),
      snapshot.budgets,
      'budgets',
      pendingEntityKeys,
      counters,
    );
    const goalContributions = pruneMissingRemoteItems(
      mergeVersionedList(current.goalContributions, snapshot.goalContributions, counters),
      snapshot.goalContributions,
      'goal_contributions',
      pendingEntityKeys,
      counters,
    );
    const exchangeRates = pruneMissingRemoteItems(
      mergeVersionedList(current.exchangeRates, snapshot.exchangeRates, counters),
      snapshot.exchangeRates,
      'exchange_rates',
      pendingEntityKeys,
      counters,
    );
    const iouPeople = pruneMissingRemoteItems(
      mergeVersionedList(current.iouPeople ?? [], snapshot.iouPeople ?? [], counters),
      snapshot.iouPeople ?? [],
      'iou_people',
      pendingEntityKeys,
      counters,
    );
    const iouItems = pruneMissingRemoteItems(
      mergeVersionedList(current.iouItems ?? [], snapshot.iouItems ?? [], counters),
      snapshot.iouItems ?? [],
      'iou_items',
      pendingEntityKeys,
      counters,
    );
    const iouSettlements = pruneMissingRemoteItems(
      mergeVersionedList(current.iouSettlements ?? [], snapshot.iouSettlements ?? [], counters),
      snapshot.iouSettlements ?? [],
      'iou_settlements',
      pendingEntityKeys,
      counters,
    );

    const occMap = new Map<string, RecurringOccurrence>();
    for (const o of current.recurringOccurrences) occMap.set(`${o.recurringId}::${o.dueDate}`, o);
    for (const inc of snapshot.recurringOccurrences) {
      const k = `${inc.recurringId}::${inc.dueDate}`;
      if (!occMap.has(k)) {
        occMap.set(k, inc);
        counters.added += 1;
      } else {
        counters.skipped += 1;
      }
    }
    const recurringOccurrences = pruneMissingRemoteItems(
      Array.from(occMap.values()),
      snapshot.recurringOccurrences,
      'recurring_occurrences',
      pendingEntityKeys,
      counters,
    );

    const merged: DatabaseSnapshot = {
      settings: buildDefaultSettings(current.settings),
      categories: prunedCategories.length > 0 ? prunedCategories : buildDefaultCategories(),
      accounts,
      vehicles,
      savingsGoals,
      recurringRules,
      transactions,
      budgets,
      goalContributions,
      exchangeRates,
      recurringOccurrences,
      syncOutbox: current.syncOutbox,
      monthlyReports: transactions.every((t) => t.deletedAt != null) ? [] : current.monthlyReports,
      iouPeople,
      iouItems,
      iouSettlements,
    };

    if (counters.added || counters.updated || (counters.removed ?? 0) > 0) {
      await this.replaceAllData(merged);
    }
    return counters;
  }

  async reloadFromDisk(): Promise<void> {
    // SQLite reads directly from disk; no in-memory cache to invalidate.
  }

  async wipeAllData(keepSettings?: Partial<AppSettings>): Promise<DatabaseSnapshot> {
    const fresh = createEmptySnapshot(keepSettings);
    await this.replaceAllData(fresh);
    return filterActiveSnapshot(fresh);
  }
}

// ============================================================================
// Platform Selection & Singleton Accessor
// ============================================================================

function detectRuntimeBackend(): 'sqlite' | 'web-storage' | 'memory' {
  // Jest or Node test runner -> pure isolated in-memory store
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID != null) {
    return 'memory';
  }

  // React Native native runtime (iOS / Android)
  if (typeof navigator !== 'undefined' && navigator.product === 'ReactNative') {
    return 'sqlite';
  }

  // Web browser runtime (isolated in-memory DB when running inside the landing page live phone demo)
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (new URLSearchParams(window.location.search).get('demo') === '1') {
      return 'memory';
    }
    return 'web-storage';
  }

  return 'memory';
}

let singletonRepo: DatabaseRepository | null = null;

export function createInMemoryRepository(): DatabaseRepository {
  return new LocalStoreRepository(false);
}

export function getDatabase(): DatabaseRepository {
  if (!singletonRepo) {
    const backend = detectRuntimeBackend();
    if (backend === 'sqlite') {
      singletonRepo = new SqliteRepository();
    } else if (backend === 'web-storage') {
      singletonRepo = new LocalStoreRepository(true);
    } else {
      singletonRepo = new LocalStoreRepository(false);
    }
  }
  return singletonRepo;
}

/**
 * Replaces the singleton repository with a fresh in-memory instance (intended for unit tests).
 */
export function resetDatabaseForTests(): DatabaseRepository {
  singletonRepo = createInMemoryRepository();
  return singletonRepo;
}
