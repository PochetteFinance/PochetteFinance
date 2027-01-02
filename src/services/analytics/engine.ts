import type {
  BudgetStatus,
  CategoryBreakdownItem,
  FinanceAnalyticsBundle,
  HeatmapDay,
  IncomeExpenseBarPoint,
  MerchantBreakdownItem,
  MonthlyComparisonPoint,
  PeriodComparisonData,
  PeriodComparisonPoint,
  PeriodSummary,
  TimeSeriesPoint,
  VehicleAnalyticsSummary,
  YearlyMonthlyComparison,
} from '@/types/analytics';
import {
  isLiabilityAccount,
  type Account,
  type AccountType,
  type Budget,
  type Category,
  type DatePeriodPreset,
  type DateRange,
  type ExchangeRate,
  type IouItem,
  type RecurringRule,
  type SavingsGoal,
  type Transaction,
  type Vehicle,
} from '@/types/domain';
import {
  daysBetween,
  endOfDayIso,
  formatShortDate,
  getPeriodRange,
  getPreviousPeriodRange,
  startOfDayIso,
  toDateKey,
} from '@/utils/date';
import {
  convertMinorAmount,
  resolveExchangeRate,
  resolveTransactionAccountAmountMinor,
  resolveTransactionDestinationAmountMinor,
  safeDivide,
} from '@/utils/money';
import { generateOfflineInsights } from '@/services/insights/engine';
import { applyNetShareToTransactions, computeGlobalIouSummary } from '@/services/ious/engine';

const WEEKDAY_SHORT_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const LIQUID_ACCOUNT_TYPES: ReadonlySet<AccountType> = new Set([
  'cash',
  'bank',
  'debit',
  'savings',
  'other',
]);

const MAINTENANCE_VEHICLE_KINDS = new Set([
  'maintenance',
  'repair',
  'oil_change',
  'tires',
]);

const INSURANCE_VEHICLE_KINDS = new Set(['insurance', 'registration']);

/**
 * Returns the historical amount of a transaction in `baseCurrency` minor units.
 * STRICT RULE: Never retroactively mutates historical values using live exchange rates.
 * - If transaction currency equals `baseCurrency`, returns `amountMinor`.
 * - Else if stored `baseCurrencyCode` matches `baseCurrency` and `convertedBaseAmountMinor` exists, returns it.
 * - Otherwise returns `null` so callers count it as unconverted.
 */
export function getTransactionBaseAmountMinor(
  tx: Transaction,
  baseCurrency: string,
): number | null {
  const target = baseCurrency.toUpperCase();
  if (tx.currencyCode.toUpperCase() === target) {
    return Math.round(tx.amountMinor);
  }
  if (
    tx.baseCurrencyCode.toUpperCase() === target &&
    tx.convertedBaseAmountMinor != null &&
    Number.isFinite(tx.convertedBaseAmountMinor)
  ) {
    return Math.round(tx.convertedBaseAmountMinor);
  }
  return null;
}

function isReportableTransaction(tx: Transaction): boolean {
  return tx.deletedAt == null && !tx.isExcludedFromReports;
}

function isInRange(iso: string, startMs: number, endMs: number): boolean {
  const ts = new Date(iso).getTime();
  return ts >= startMs && ts <= endMs;
}

function computeElapsedDaysInRange(range: DateRange, now: Date): number {
  const startMs = new Date(range.startIso).getTime();
  const endMs = new Date(range.endIso).getTime();
  const nowMs = now.getTime();
  const totalDays = daysBetween(range.startIso, range.endIso);

  if (nowMs >= startMs && nowMs <= endMs) {
    const startDate = new Date(startMs);
    const startDay = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
    ).getTime();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return Math.max(1, Math.min(totalDays, Math.round((today - startDay) / 86_400_000) + 1));
  }
  return Math.max(1, totalDays);
}

/**
 * When viewing the current calendar period (offset 0) and no reportable income or
 * expense has been logged yet (e.g. on Jan 1–2 of a new year or the 1st of a month),
 * returns -1 if the immediately preceding period has reportable activity so KPI cards
 * show recent data instead of empty $0 states. Returns 0 otherwise.
 */
export function resolveSmartPeriodOffset(
  transactions: readonly Transaction[],
  preset: Exclude<DatePeriodPreset, 'custom'>,
  now = new Date(),
): 0 | -1 {
  const currentRange = getPeriodRange(preset, 0, undefined, undefined, now);
  const curStartMs = new Date(currentRange.startIso).getTime();
  const curEndMs = new Date(currentRange.endIso).getTime();
  const prevRange = getPeriodRange(preset, -1, undefined, undefined, now);
  const prevStartMs = new Date(prevRange.startIso).getTime();
  const prevEndMs = new Date(prevRange.endIso).getTime();

  let hasCurrent = false;
  let hasPrevious = false;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts >= curStartMs && ts <= curEndMs) {
      hasCurrent = true;
      break;
    }
    if (ts >= prevStartMs && ts <= prevEndMs) {
      hasPrevious = true;
    }
  }

  return !hasCurrent && hasPrevious ? -1 : 0;
}

export interface ComputePeriodSummaryParams {
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  range: DateRange;
  iouItems?: readonly IouItem[];
  includeIousInNetWorth?: boolean;
  now?: Date;
}

export function computePeriodSummary(params: ComputePeriodSummaryParams): PeriodSummary {
  const {
    accounts,
    transactions: rawTransactions,
    exchangeRates,
    baseCurrency,
    range,
    iouItems,
    includeIousInNetWorth = false,
    now = new Date(),
  } = params;
  const transactions = applyNetShareToTransactions(rawTransactions, iouItems);
  const startMs = new Date(range.startIso).getTime();
  const endMs = new Date(range.endIso).getTime();
  const nowMs = now.getTime();
  const isOngoing = nowMs >= startMs && nowMs <= endMs;
  const elapsedDays = computeElapsedDaysInRange(range, now);
  const prevRange = getPreviousPeriodRange(range);
  const prevStartMs = new Date(prevRange.startIso).getTime();
  const fullPrevEndMs = new Date(prevRange.endIso).getTime();
  let prevEndMs = fullPrevEndMs;
  if (isOngoing) {
    // Compare period-to-date against the same elapsed number of days in the prior period
    const prevStartDate = new Date(prevStartMs);
    const paceEndMs = new Date(
      prevStartDate.getFullYear(),
      prevStartDate.getMonth(),
      prevStartDate.getDate() + elapsedDays - 1,
      23,
      59,
      59,
      999,
    ).getTime();
    prevEndMs = Math.min(fullPrevEndMs, paceEndMs);
  }

  let availableBalanceMinor = 0;
  let totalAssetsMinor = 0;
  let totalLiabilitiesMinor = 0;
  const unconvertedAccountIds: string[] = [];

  for (const acc of accounts) {
    if (acc.deletedAt != null || acc.isArchived) continue;
    const rateObj = resolveExchangeRate(acc.currencyCode, baseCurrency, exchangeRates);
    const converted = convertMinorAmount(
      acc.currentBalanceMinor,
      acc.currencyCode,
      baseCurrency,
      rateObj?.rate,
    );
    if (converted === null) {
      unconvertedAccountIds.push(acc.id);
      continue;
    }

    if (LIQUID_ACCOUNT_TYPES.has(acc.type)) {
      availableBalanceMinor += converted;
    }

    if (acc.includeInNetWorth) {
      if (isLiabilityAccount(acc.type)) {
        if (converted < 0) {
          totalLiabilitiesMinor += Math.abs(converted);
        } else {
          totalAssetsMinor += converted;
        }
      } else {
        if (converted >= 0) {
          totalAssetsMinor += converted;
        } else {
          totalLiabilitiesMinor += Math.abs(converted);
        }
      }
    }
  }

  if (includeIousInNetWorth && iouItems && iouItems.length > 0) {
    const iouTotals = computeGlobalIouSummary(iouItems, baseCurrency, exchangeRates);
    totalAssetsMinor += iouTotals.owedToMeBaseMinor;
    totalLiabilitiesMinor += iouTotals.iOweBaseMinor;
  }

  const netWorthMinor = totalAssetsMinor - totalLiabilitiesMinor;

  let incomeMinor = 0;
  let expenseMinor = 0;
  let prevIncomeMinor = 0;
  let prevExpenseMinor = 0;
  let unconvertedTransactionCount = 0;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    // STRICT RULE: Transfers and adjustments NEVER count toward income or expenses
    if (tx.type !== 'income' && tx.type !== 'expense') continue;

    const ts = new Date(tx.occurredAt).getTime();
    if (ts >= startMs && ts <= endMs) {
      const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
      if (baseAmt === null) {
        unconvertedTransactionCount += 1;
        continue;
      }
      if (tx.type === 'income') {
        incomeMinor += baseAmt;
      } else {
        expenseMinor += baseAmt;
      }
    } else if (ts >= prevStartMs && ts <= prevEndMs) {
      const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
      if (baseAmt === null) continue;
      if (tx.type === 'income') {
        prevIncomeMinor += baseAmt;
      } else {
        prevExpenseMinor += baseAmt;
      }
    }
  }

  const netSavingsMinor = incomeMinor - expenseMinor;
  const savingsRateRatio = safeDivide(netSavingsMinor, incomeMinor);
  const savingsRatePct = savingsRateRatio !== null ? savingsRateRatio * 100 : null;

  const averageDailyExpenseMinor = Math.round(expenseMinor / elapsedDays);

  const expenseDeltaRatio =
    isOngoing && expenseMinor === 0
      ? null
      : safeDivide(expenseMinor - prevExpenseMinor, prevExpenseMinor);
  const expenseDeltaPct = expenseDeltaRatio !== null ? expenseDeltaRatio * 100 : null;

  const incomeDeltaRatio =
    isOngoing && incomeMinor === 0
      ? null
      : safeDivide(incomeMinor - prevIncomeMinor, prevIncomeMinor);
  const incomeDeltaPct = incomeDeltaRatio !== null ? incomeDeltaRatio * 100 : null;

  return {
    range,
    baseCurrency,
    availableBalanceMinor,
    totalAssetsMinor,
    totalLiabilitiesMinor,
    netWorthMinor,
    incomeMinor,
    expenseMinor,
    netSavingsMinor,
    savingsRatePct,
    averageDailyExpenseMinor,
    expenseDeltaPct,
    incomeDeltaPct,
    unconvertedTransactionCount,
    unconvertedAccountIds,
  };
}

export interface ComputeCategoryBreakdownParams {
  transactions: readonly Transaction[];
  categories: readonly Category[];
  baseCurrency: string;
  range: DateRange;
  kind?: 'expense' | 'income';
}

function resolveRootCategoryId(
  categoryId: string | null | undefined,
  catMap: ReadonlyMap<string, Category>,
  fallback: string,
): string {
  if (!categoryId) return fallback;
  let current = catMap.get(categoryId);
  const visited = new Set<string>();
  while (current?.parentId && !visited.has(current.id)) {
    visited.add(current.id);
    const parent = catMap.get(current.parentId);
    if (!parent) break;
    current = parent;
  }
  return current?.id ?? categoryId;
}

export function computeCategoryBreakdown(
  params: ComputeCategoryBreakdownParams,
): CategoryBreakdownItem[] {
  const { transactions, categories, baseCurrency, range, kind = 'expense' } = params;
  const startMs = new Date(range.startIso).getTime();
  const endMs = new Date(range.endIso).getTime();
  const prevRange = getPreviousPeriodRange(range);
  const prevStartMs = new Date(prevRange.startIso).getTime();
  const prevEndMs = new Date(prevRange.endIso).getTime();

  const catMap = new Map<string, Category>();
  for (const c of categories) {
    catMap.set(c.id, c);
  }

  const currentTotals = new Map<
    string,
    { amountMinor: number; count: number; transactionIds: string[] }
  >();
  const prevTotals = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== kind) continue;

    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    // Roll up child subcategories into their top-level parent category for charts/breakdowns
    const catKey = resolveRootCategoryId(tx.categoryId, catMap, 'uncategorized');
    const ts = new Date(tx.occurredAt).getTime();

    if (ts >= startMs && ts <= endMs) {
      grandTotal += baseAmt;
      const entry = currentTotals.get(catKey);
      if (entry) {
        entry.amountMinor += baseAmt;
        entry.count += 1;
        entry.transactionIds.push(tx.id);
      } else {
        currentTotals.set(catKey, {
          amountMinor: baseAmt,
          count: 1,
          transactionIds: [tx.id],
        });
      }
    } else if (ts >= prevStartMs && ts <= prevEndMs) {
      prevTotals.set(catKey, (prevTotals.get(catKey) ?? 0) + baseAmt);
    }
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [categoryId, entry] of currentTotals.entries()) {
    const cat = catMap.get(categoryId);
    const previousAmountMinor = prevTotals.get(categoryId) ?? 0;
    const deltaRatio = safeDivide(
      entry.amountMinor - previousAmountMinor,
      previousAmountMinor,
    );
    const shareRatio = safeDivide(entry.amountMinor, grandTotal);

    items.push({
      categoryId,
      categoryName: cat?.name ?? 'Uncategorized',
      icon: cat?.icon ?? 'tag',
      color: cat?.color ?? '#71717A',
      amountMinor: entry.amountMinor,
      sharePct: shareRatio !== null ? shareRatio * 100 : 0,
      transactionCount: entry.count,
      previousAmountMinor,
      deltaPct: deltaRatio !== null ? deltaRatio * 100 : null,
      transactionIds: entry.transactionIds,
    });
  }

  items.sort((a, b) => b.amountMinor - a.amountMinor);
  return items;
}

export interface ComputeBudgetStatusesParams {
  budgets: readonly Budget[];
  transactions: readonly Transaction[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  range: DateRange;
  iouItems?: readonly IouItem[];
  now?: Date;
}

function getBudgetWindow(
  budget: Budget,
  range: DateRange,
  now: Date,
): { start: Date; end: Date; prevStart: Date | null; prevEnd: Date | null } {
  if (budget.period === 'custom' && budget.startDate && budget.endDate) {
    const [sy, sm, sd] = budget.startDate.split('-').map(Number);
    const [ey, em, ed] = budget.endDate.split('-').map(Number);
    const start = new Date(sy, (sm ?? 1) - 1, sd ?? 1, 0, 0, 0, 0);
    const end = new Date(ey, (em ?? 1) - 1, ed ?? 1, 23, 59, 59, 999);
    return { start, end, prevStart: null, prevEnd: null };
  }

  if (budget.period === 'weekly') {
    const ref = range.preset === 'week' ? new Date(range.startIso) : now;
    const day = ref.getDay();
    const diffToMon = (day + 6) % 7;
    const start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - diffToMon, 0, 0, 0, 0);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
    const prevStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7, 0, 0, 0, 0);
    const prevEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, 23, 59, 59, 999);
    return { start, end, prevStart, prevEnd };
  }

  // Monthly budget
  const ref = range.preset === 'month' ? new Date(range.startIso) : now;
  const start = new Date(ref.getFullYear(), ref.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(ref.getFullYear(), ref.getMonth() + 1, 0, 23, 59, 59, 999);
  const prevStart = new Date(ref.getFullYear(), ref.getMonth() - 1, 1, 0, 0, 0, 0);
  const prevEnd = new Date(ref.getFullYear(), ref.getMonth(), 0, 23, 59, 59, 999);
  return { start, end, prevStart, prevEnd };
}

function getTransactionAmountInBudgetCurrency(
  tx: Transaction,
  budgetCurrency: string,
  baseCurrency: string,
  exchangeRates: readonly ExchangeRate[],
): number | null {
  const bCur = budgetCurrency.toUpperCase();
  if (tx.currencyCode.toUpperCase() === bCur) {
    return Math.round(tx.amountMinor);
  }
  const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
  if (baseAmt !== null) {
    if (baseCurrency.toUpperCase() === bCur) {
      return baseAmt;
    }
    const rate = resolveExchangeRate(baseCurrency, bCur, exchangeRates);
    return convertMinorAmount(baseAmt, baseCurrency, bCur, rate?.rate);
  }
  const directRate = resolveExchangeRate(tx.currencyCode, bCur, exchangeRates);
  return convertMinorAmount(Math.round(tx.amountMinor), tx.currencyCode, bCur, directRate?.rate);
}

export function computeBudgetStatuses(params: ComputeBudgetStatusesParams): BudgetStatus[] {
  const {
    budgets,
    transactions: rawTransactions,
    exchangeRates,
    baseCurrency,
    range,
    iouItems,
    now = new Date(),
  } = params;
  const transactions = applyNetShareToTransactions(rawTransactions, iouItems);
  const statuses: BudgetStatus[] = [];

  for (const budget of budgets) {
    if (budget.deletedAt != null || !budget.isActive) continue;

    const { start, end, prevStart, prevEnd } = getBudgetWindow(budget, range, now);
    const startMs = start.getTime();
    const endMs = end.getTime();
    const prevStartMs = prevStart?.getTime() ?? null;
    const prevEndMs = prevEnd?.getTime() ?? null;

    let spentMinor = 0;
    let prevSpentMinor = 0;

    for (const tx of transactions) {
      if (!isReportableTransaction(tx)) continue;
      // STRICT RULE: Transfers and adjustments NEVER count toward budgets
      if (tx.type !== 'expense') continue;
      if (budget.categoryIds.length > 0 && (!tx.categoryId || !budget.categoryIds.includes(tx.categoryId))) continue;

      const ts = new Date(tx.occurredAt).getTime();
      if (ts >= startMs && ts <= endMs) {
        const amt = getTransactionAmountInBudgetCurrency(
          tx,
          budget.currencyCode,
          baseCurrency,
          exchangeRates,
        );
        if (amt !== null) spentMinor += amt;
      } else if (
        budget.rolloverEnabled &&
        prevStartMs !== null &&
        prevEndMs !== null &&
        ts >= prevStartMs &&
        ts <= prevEndMs
      ) {
        const amt = getTransactionAmountInBudgetCurrency(
          tx,
          budget.currencyCode,
          baseCurrency,
          exchangeRates,
        );
        if (amt !== null) prevSpentMinor += amt;
      }
    }

    const limitMinor = Math.max(0, Math.round(budget.amountMinor));
    const rolloverMinor =
      budget.rolloverEnabled && prevStart !== null
        ? Math.max(0, limitMinor - prevSpentMinor)
        : 0;
    const effectiveLimitMinor = limitMinor + rolloverMinor;
    const remainingMinor = effectiveLimitMinor - spentMinor;
    const utilRatio = safeDivide(spentMinor, effectiveLimitMinor);
    const utilizationPct = utilRatio !== null ? utilRatio * 100 : 0;

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endDayStart = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
    const startDayStart = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();

    let daysRemaining = 0;
    if (todayStart <= endDayStart) {
      const effectiveFrom = Math.max(todayStart, startDayStart);
      daysRemaining = Math.max(1, Math.round((endDayStart - effectiveFrom) / 86_400_000) + 1);
    }

    const dailyAllowanceMinor =
      daysRemaining > 0 && remainingMinor > 0 ? Math.floor(remainingMinor / daysRemaining) : 0;

    let health: BudgetStatus['health'] = 'healthy';
    if (spentMinor > effectiveLimitMinor || (effectiveLimitMinor > 0 && utilizationPct >= 100)) {
      health = 'exceeded';
    } else if (utilizationPct >= budget.alertThresholdPct) {
      health = 'approaching';
    }

    statuses.push({
      budgetId: budget.id,
      name: budget.name,
      categoryIds: budget.categoryIds,
      currencyCode: budget.currencyCode,
      limitMinor,
      rolloverMinor,
      effectiveLimitMinor,
      spentMinor,
      remainingMinor,
      utilizationPct,
      dailyAllowanceMinor,
      daysRemaining,
      health,
    });
  }

  statuses.sort((a, b) => b.utilizationPct - a.utilizationPct);
  return statuses;
}

/**
 * Returns the exact expense transactions that counted toward a budget in its active window,
 * sorted newest-first. Uses the exact same window & filtering rules as `computeBudgetStatuses`.
 */
export function getBudgetTransactions(params: {
  budget: Budget;
  transactions: readonly Transaction[];
  range: DateRange;
  now?: Date;
}): Transaction[] {
  const { budget, transactions, range, now = new Date() } = params;
  const { start, end } = getBudgetWindow(budget, range, now);
  const startMs = start.getTime();
  const endMs = end.getTime();

  const matched: Transaction[] = [];
  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'expense') continue;
    if (budget.categoryIds.length > 0 && (!tx.categoryId || !budget.categoryIds.includes(tx.categoryId))) continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts >= startMs && ts <= endMs) {
      matched.push(tx);
    }
  }

  matched.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  return matched;
}

export interface BudgetPeriodHistoryPoint {
  key: string;
  label: string;
  spentMinor: number;
  limitMinor: number;
  utilizationPct: number;
  isCurrent: boolean;
}

export interface BudgetBreakdownItem {
  id: string;
  label: string;
  amountMinor: number;
  sharePct: number;
  txCount: number;
  icon?: string;
  color?: string;
}

export interface BudgetDetailAnalytics {
  windowStart: Date;
  windowEnd: Date;
  totalDays: number;
  elapsedDays: number;
  daysRemaining: number;
  avgDailySpentMinor: number;
  projectedEndMinor: number;
  projectedDeltaMinor: number;
  previousPeriodSpentMinor: number | null;
  previousPeriodDeltaPct: number | null;
  cumulativeSeries: TimeSeriesPoint[];
  periodHistory: BudgetPeriodHistoryPoint[];
  breakdownMode: 'category' | 'merchant';
  breakdown: BudgetBreakdownItem[];
  largestTx: Transaction | null;
}

export function computeBudgetDetailAnalytics(params: {
  budget: Budget;
  status: BudgetStatus;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  range: DateRange;
  now?: Date;
}): BudgetDetailAnalytics {
  const {
    budget,
    status,
    transactions,
    categories,
    exchangeRates,
    baseCurrency,
    range,
    now = new Date(),
  } = params;

  const { start, end, prevStart, prevEnd } = getBudgetWindow(budget, range, now);
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const todayDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const totalDays = Math.max(1, Math.round((endDay.getTime() - startDay.getTime()) / 86_400_000) + 1);
  const clampedTodayMs = Math.min(Math.max(todayDay.getTime(), startDay.getTime()), endDay.getTime());
  const elapsedDays =
    todayDay.getTime() < startDay.getTime()
      ? 0
      : Math.max(1, Math.round((clampedTodayMs - startDay.getTime()) / 86_400_000) + 1);

  const dailyBuckets = new Map<string, number>();
  const breakdownMap = new Map<string, { label: string; amountMinor: number; txCount: number; icon?: string; color?: string }>();
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  let prevSpent = 0;
  let largestTx: Transaction | null = null;
  let largestAmt = -1;

  const startMs = start.getTime();
  const endMs = end.getTime();
  const prevStartMs = prevStart?.getTime() ?? null;
  const prevEndMs = prevEnd?.getTime() ?? null;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'expense') continue;
    if (budget.categoryIds.length > 0 && (!tx.categoryId || !budget.categoryIds.includes(tx.categoryId))) continue;

    const ts = new Date(tx.occurredAt).getTime();
    if (ts >= startMs && ts <= endMs) {
      const amt = getTransactionAmountInBudgetCurrency(
        tx,
        budget.currencyCode,
        baseCurrency,
        exchangeRates,
      );
      if (amt === null) continue;

      if (amt > largestAmt) {
        largestAmt = amt;
        largestTx = tx;
      }

      const d = new Date(ts);
      const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      dailyBuckets.set(dayKey, (dailyBuckets.get(dayKey) ?? 0) + amt);

      if (budget.categoryIds.length !== 1) {
        const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : null;
        const key = cat?.id ?? 'uncategorized';
        const cur = breakdownMap.get(key) ?? {
          label: cat?.name ?? 'Uncategorized',
          amountMinor: 0,
          txCount: 0,
          icon: cat?.icon ?? 'tag',
          color: cat?.color,
        };
        cur.amountMinor += amt;
        cur.txCount += 1;
        breakdownMap.set(key, cur);
      } else {
        const label = tx.merchant.trim() || 'Other';
        const key = label.toLowerCase();
        const cur = breakdownMap.get(key) ?? {
          label,
          amountMinor: 0,
          txCount: 0,
        };
        cur.amountMinor += amt;
        cur.txCount += 1;
        breakdownMap.set(key, cur);
      }
    } else if (prevStartMs !== null && prevEndMs !== null && ts >= prevStartMs && ts <= prevEndMs) {
      const amt = getTransactionAmountInBudgetCurrency(
        tx,
        budget.currencyCode,
        baseCurrency,
        exchangeRates,
      );
      if (amt !== null) prevSpent += amt;
    }
  }

  // Build cumulative daily burn series from period start up to min(today, end)
  const cumulativeSeries: TimeSeriesPoint[] = [];
  let running = 0;
  const seriesDays = Math.max(1, elapsedDays);
  for (let i = 0; i < seriesDays; i++) {
    const d = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    running += dailyBuckets.get(key) ?? 0;
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    cumulativeSeries.push({
      key,
      label,
      dateIso: d.toISOString(),
      valueMinor: running,
    });
  }

  const avgDailySpentMinor = elapsedDays > 0 ? Math.round(status.spentMinor / elapsedDays) : 0;
  const projectedEndMinor = elapsedDays > 0 ? Math.round(avgDailySpentMinor * totalDays) : 0;
  const projectedDeltaMinor = projectedEndMinor - status.effectiveLimitMinor;

  const previousPeriodSpentMinor = prevStart !== null ? prevSpent : null;
  const previousPeriodDeltaPct =
    previousPeriodSpentMinor !== null && previousPeriodSpentMinor > 0
      ? ((status.spentMinor - previousPeriodSpentMinor) / previousPeriodSpentMinor) * 100
      : null;

  // Build last 4 periods history for weekly / monthly budgets
  const periodHistory: BudgetPeriodHistoryPoint[] = [];
  if (budget.period === 'monthly' || budget.period === 'weekly') {
    for (let offset = 3; offset >= 0; offset--) {
      let pStart: Date;
      let pEnd: Date;
      let label: string;
      if (budget.period === 'monthly') {
        pStart = new Date(start.getFullYear(), start.getMonth() - offset, 1, 0, 0, 0, 0);
        pEnd = new Date(start.getFullYear(), start.getMonth() - offset + 1, 0, 23, 59, 59, 999);
        label = pStart.toLocaleDateString('en-US', { month: 'short' });
      } else {
        pStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - offset * 7, 0, 0, 0, 0);
        pEnd = new Date(pStart.getFullYear(), pStart.getMonth(), pStart.getDate() + 6, 23, 59, 59, 999);
        label = offset === 0 ? 'This wk' : pStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      }

      const pStartMs = pStart.getTime();
      const pEndMs = pEnd.getTime();
      let spent = 0;
      for (const tx of transactions) {
        if (!isReportableTransaction(tx)) continue;
        if (tx.type !== 'expense') continue;
        if (budget.categoryIds.length > 0 && (!tx.categoryId || !budget.categoryIds.includes(tx.categoryId))) continue;
        const ts = new Date(tx.occurredAt).getTime();
        if (ts >= pStartMs && ts <= pEndMs) {
          const amt = getTransactionAmountInBudgetCurrency(
            tx,
            budget.currencyCode,
            baseCurrency,
            exchangeRates,
          );
          if (amt !== null) spent += amt;
        }
      }
      const cap = offset === 0 ? status.effectiveLimitMinor : status.limitMinor;
      periodHistory.push({
        key: `${budget.period}-${offset}`,
        label,
        spentMinor: spent,
        limitMinor: cap,
        utilizationPct: cap > 0 ? (spent / cap) * 100 : 0,
        isCurrent: offset === 0,
      });
    }
  }

  const totalSpent = status.spentMinor;
  const breakdown: BudgetBreakdownItem[] = Array.from(breakdownMap.entries())
    .map(([id, entry]) => ({
      id,
      label: entry.label,
      amountMinor: entry.amountMinor,
      sharePct: totalSpent > 0 ? (entry.amountMinor / totalSpent) * 100 : 0,
      txCount: entry.txCount,
      icon: entry.icon,
      color: entry.color,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .slice(0, 6);

  return {
    windowStart: start,
    windowEnd: end,
    totalDays,
    elapsedDays,
    daysRemaining: status.daysRemaining,
    avgDailySpentMinor,
    projectedEndMinor,
    projectedDeltaMinor,
    previousPeriodSpentMinor,
    previousPeriodDeltaPct,
    cumulativeSeries,
    periodHistory,
    breakdownMode: budget.categoryIds.length === 1 ? 'merchant' : 'category',
    breakdown,
    largestTx,
  };
}

interface TimeBucket {
  key: string;
  label: string;
  startMs: number;
  endMs: number;
  dateIso: string;
}

function resolveBalanceHistoryRange(range: DateRange, now: Date): DateRange {
  const startMs = new Date(range.startIso).getTime();
  const endMs = new Date(range.endIso).getTime();
  const nowMs = now.getTime();
  if (nowMs < startMs || nowMs > endMs) {
    return range;
  }

  const elapsedDays = computeElapsedDaysInRange(range, now);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (range.preset === 'week' && elapsedDays < 2) {
    const start = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - 6);
    return {
      ...range,
      startIso: startOfDayIso(start),
      endIso: endOfDayIso(todayStart),
    };
  }

  if (range.preset === 'month' && elapsedDays < 7) {
    const start = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - 29);
    return {
      ...range,
      startIso: startOfDayIso(start),
      endIso: endOfDayIso(todayStart),
    };
  }

  if (range.preset === 'quarter' && elapsedDays < 14) {
    const start = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - 89);
    return {
      ...range,
      startIso: startOfDayIso(start),
      endIso: endOfDayIso(todayStart),
    };
  }

  if (range.preset === 'year' && elapsedDays < 32) {
    const start = new Date(todayStart.getFullYear(), todayStart.getMonth() - 11, 1);
    return {
      ...range,
      startIso: startOfDayIso(start),
      endIso: endOfDayIso(todayStart),
    };
  }

  return range;
}

function buildTimeBuckets(range: DateRange, clampEndAtNow?: Date): TimeBucket[] {
  const start = new Date(range.startIso);
  const rawEnd = new Date(range.endIso);

  let end = rawEnd;
  if (clampEndAtNow) {
    const todayEnd = new Date(
      clampEndAtNow.getFullYear(),
      clampEndAtNow.getMonth(),
      clampEndAtNow.getDate(),
      23,
      59,
      59,
      999,
    );
    if (start.getTime() <= todayEnd.getTime() && rawEnd.getTime() > todayEnd.getTime()) {
      end = todayEnd;
    }
  }

  const totalDays = daysBetween(range.startIso, end.toISOString());
  const buckets: TimeBucket[] = [];

  if (totalDays <= 45) {
    // Daily buckets
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    while (cursor <= endDay) {
      const key = toDateKey(cursor);
      const dayStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 0, 0, 0, 0);
      const dayEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 23, 59, 59, 999);
      buckets.push({
        key,
        label: formatShortDate(cursor),
        startMs: dayStart.getTime(),
        endMs: dayEnd.getTime(),
        dateIso: dayEnd.toISOString(),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return buckets;
  }

  if (totalDays <= 140) {
    // Weekly buckets
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    while (cursor <= endDay) {
      const bucketStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 0, 0, 0, 0);
      const bucketEndDate = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 6);
      const clampedEnd = bucketEndDate > endDay ? endDay : bucketEndDate;
      const bucketEnd = new Date(
        clampedEnd.getFullYear(),
        clampedEnd.getMonth(),
        clampedEnd.getDate(),
        23,
        59,
        59,
        999,
      );
      buckets.push({
        key: toDateKey(bucketStart),
        label: formatShortDate(bucketStart),
        startMs: bucketStart.getTime(),
        endMs: bucketEnd.getTime(),
        dateIso: bucketEnd.toISOString(),
      });
      cursor.setDate(cursor.getDate() + 7);
    }
    return buckets;
  }

  // Monthly buckets
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= endMonth) {
    const mStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1, 0, 0, 0, 0);
    const mEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999);
    buckets.push({
      key: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`,
      label: MONTH_SHORT_LABELS[cursor.getMonth()],
      startMs: mStart.getTime(),
      endMs: mEnd.getTime(),
      dateIso: mEnd.toISOString(),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return buckets;
}

export interface ComputeNetWorthHistoryParams {
  availableOnly?: boolean;
  accounts: readonly Account[];
  transactions: readonly Transaction[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  range: DateRange;
  now?: Date;
}

export function computeNetWorthHistory(params: ComputeNetWorthHistoryParams): TimeSeriesPoint[] {
  const { accounts, transactions, exchangeRates, baseCurrency, range, now = new Date() } = params;
  const effectiveRange = resolveBalanceHistoryRange(range, now);
  const buckets = buildTimeBuckets(effectiveRange, now);
  if (buckets.length === 0) return [];

  const includedAccountIds = new Set<string>();
  let currentNetWorthMinor = 0;

  for (const acc of accounts) {
    if (acc.deletedAt != null || acc.isArchived) continue;
    if (params.availableOnly ? !LIQUID_ACCOUNT_TYPES.has(acc.type) : !acc.includeInNetWorth) continue;
    const rateObj = resolveExchangeRate(acc.currencyCode, baseCurrency, exchangeRates);
    const converted = convertMinorAmount(
      acc.currentBalanceMinor,
      acc.currencyCode,
      baseCurrency,
      rateObj?.rate,
    );
    if (converted === null) continue;
    includedAccountIds.add(acc.id);
    currentNetWorthMinor += converted;
  }

  // Precompute net-worth deltas for transactions up to `now`
  const nowMs = now.getTime();
  const deltas: { ts: number; deltaMinor: number }[] = [];

  for (const tx of transactions) {
    if (tx.deletedAt != null) continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts > nowMs) continue;

    if (tx.type === 'transfer') {
      const fromIncluded = includedAccountIds.has(tx.accountId);
      const toIncluded = tx.toAccountId != null && includedAccountIds.has(tx.toAccountId);
      if (fromIncluded === toIncluded) continue;

      const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
      if (fromIncluded && !toIncluded) {
        if (baseAmt === null) continue;
        deltas.push({ ts, deltaMinor: -baseAmt });
      } else if (!fromIncluded && toIncluded) {
        const destAmt = tx.toAmountMinor ?? tx.amountMinor;
        const destCur = (tx.toCurrencyCode ?? tx.currencyCode).toUpperCase();
        const destConverted =
          destCur === baseCurrency.toUpperCase()
            ? Math.round(destAmt)
            : baseAmt;
        if (destConverted === null) continue;
        deltas.push({ ts, deltaMinor: destConverted });
      }
      continue;
    }

    if (!includedAccountIds.has(tx.accountId)) continue;
    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    if (tx.type === 'income') {
      deltas.push({ ts, deltaMinor: baseAmt });
    } else if (tx.type === 'expense') {
      deltas.push({ ts, deltaMinor: -baseAmt });
    } else if (tx.type === 'adjustment') {
      deltas.push({ ts, deltaMinor: (tx.adjustmentSign ?? 1) * baseAmt });
    }
  }

  // Sort newest first so we can walk backward in O(T + B)
  deltas.sort((a, b) => b.ts - a.ts);

  const points: TimeSeriesPoint[] = new Array(buckets.length);
  let runningNetWorth = currentNetWorthMinor;
  let txIdx = 0;

  for (let i = buckets.length - 1; i >= 0; i--) {
    const bucket = buckets[i];
    const cutoff = Math.min(bucket.endMs, nowMs);
    while (txIdx < deltas.length && deltas[txIdx].ts > cutoff) {
      runningNetWorth -= deltas[txIdx].deltaMinor;
      txIdx += 1;
    }
    points[i] = {
      key: bucket.key,
      label: bucket.label,
      valueMinor: runningNetWorth,
      dateIso: bucket.dateIso,
    };
  }

  return points;
}

export interface ComputeAccountBalanceHistoryParams {
  account: Account;
  transactions: readonly Transaction[];
  exchangeRates?: readonly ExchangeRate[];
  range: DateRange;
  now?: Date;
}

export function computeAccountBalanceHistory(
  params: ComputeAccountBalanceHistoryParams,
): TimeSeriesPoint[] {
  const { account, transactions, exchangeRates = [], range, now = new Date() } = params;
  const effectiveRange = resolveBalanceHistoryRange(range, now);
  const buckets = buildTimeBuckets(effectiveRange, now);
  if (buckets.length === 0) return [];

  const nowMs = now.getTime();
  const deltas: { ts: number; deltaMinor: number }[] = [];

  for (const tx of transactions) {
    if (tx.deletedAt != null) continue;
    if (tx.accountId !== account.id && tx.toAccountId !== account.id) continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts > nowMs) continue;

    let delta = 0;
    if (tx.type === 'transfer') {
      if (tx.accountId === account.id) {
        const sourceAmt = resolveTransactionAccountAmountMinor(
          tx,
          account.currencyCode,
          exchangeRates,
        );
        if (sourceAmt != null) delta -= sourceAmt;
      }
      if (tx.toAccountId === account.id) {
        const destAmt = resolveTransactionDestinationAmountMinor(
          tx,
          account.currencyCode,
          exchangeRates,
        );
        if (destAmt != null) delta += destAmt;
      }
    } else if (tx.accountId === account.id) {
      const accountAmt = resolveTransactionAccountAmountMinor(
        tx,
        account.currencyCode,
        exchangeRates,
      );
      if (accountAmt != null) {
        if (tx.type === 'income') delta = accountAmt;
        else if (tx.type === 'expense') delta = -accountAmt;
        else if (tx.type === 'adjustment') delta = (tx.adjustmentSign ?? 1) * accountAmt;
      }
    }

    if (delta !== 0) {
      deltas.push({ ts, deltaMinor: delta });
    }
  }

  deltas.sort((a, b) => b.ts - a.ts);

  const points: TimeSeriesPoint[] = new Array(buckets.length);
  let runningBalance = Math.round(account.currentBalanceMinor);
  let txIdx = 0;

  for (let i = buckets.length - 1; i >= 0; i--) {
    const bucket = buckets[i];
    const cutoff = Math.min(bucket.endMs, nowMs);
    while (txIdx < deltas.length && deltas[txIdx].ts > cutoff) {
      runningBalance -= deltas[txIdx].deltaMinor;
      txIdx += 1;
    }
    points[i] = {
      key: bucket.key,
      label: bucket.label,
      valueMinor: runningBalance,
      dateIso: bucket.dateIso,
    };
  }

  return points;
}

export interface ComputeSpendingHeatmapParams {
  transactions: readonly Transaction[];
  baseCurrency: string;
  range: DateRange;
  now?: Date;
}

export function computeSpendingHeatmap(params: ComputeSpendingHeatmapParams): HeatmapDay[] {
  const { transactions, baseCurrency, range, now = new Date() } = params;
  const rangeStart = new Date(range.startIso);
  const rangeEnd = new Date(range.endIso);
  const totalDays = daysBetween(range.startIso, range.endIso);

  // For long ranges (quarter/year), display the active/latest month in the range as a clean calendar grid
  let gridStart: Date;
  let gridEnd: Date;
  if (totalDays > 62) {
    const ref = now >= rangeStart && now <= rangeEnd ? now : rangeEnd;
    gridStart = new Date(ref.getFullYear(), ref.getMonth(), 1);
    gridEnd = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
  } else {
    gridStart = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate());
    gridEnd = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate());
  }

  const startMs = new Date(startOfDayIso(gridStart)).getTime();
  const endMs = new Date(endOfDayIso(gridEnd)).getTime();

  const dailyTotals = new Map<string, { expenseMinor: number; count: number }>();

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'expense') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;

    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    const key = toDateKey(tx.occurredAt);
    const existing = dailyTotals.get(key);
    if (existing) {
      existing.expenseMinor += baseAmt;
      existing.count += 1;
    } else {
      dailyTotals.set(key, { expenseMinor: baseAmt, count: 1 });
    }
  }

  let maxExpense = 0;
  for (const val of dailyTotals.values()) {
    if (val.expenseMinor > maxExpense) maxExpense = val.expenseMinor;
  }

  const days: HeatmapDay[] = [];
  const cursor = new Date(gridStart);
  while (cursor <= gridEnd) {
    const dateKey = toDateKey(cursor);
    const stat = dailyTotals.get(dateKey);
    const expenseMinor = stat?.expenseMinor ?? 0;
    const transactionCount = stat?.count ?? 0;

    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (expenseMinor > 0 && maxExpense > 0) {
      const ratio = expenseMinor / maxExpense;
      if (ratio <= 0.25) intensity = 1;
      else if (ratio <= 0.5) intensity = 2;
      else if (ratio <= 0.75) intensity = 3;
      else intensity = 4;
    }

    days.push({
      dateKey,
      dayOfMonth: cursor.getDate(),
      weekday: (cursor.getDay() + 6) % 7, // 0=Mon..6=Sun
      expenseMinor,
      transactionCount,
      intensity,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  return days;
}

export interface ComputeMerchantBreakdownParams {
  transactions: readonly Transaction[];
  baseCurrency: string;
  range: DateRange;
  limit?: number;
}

export function computeMerchantBreakdown(
  params: ComputeMerchantBreakdownParams,
): MerchantBreakdownItem[] {
  const { transactions, baseCurrency, range, limit = 15 } = params;
  const startMs = new Date(range.startIso).getTime();
  const endMs = new Date(range.endIso).getTime();

  const grouped = new Map<
    string,
    {
      displayName: string;
      amountMinor: number;
      transactionCount: number;
      lastOccurredAt: string;
      transactionIds: string[];
    }
  >();

  let totalExpense = 0;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'expense') continue;
    if (!isInRange(tx.occurredAt, startMs, endMs)) continue;

    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    totalExpense += baseAmt;
    const trimmed = tx.merchant.trim();
    const displayName = trimmed.length > 0 ? trimmed : 'Unspecified';
    const key = displayName.toLowerCase();

    const existing = grouped.get(key);
    if (existing) {
      existing.amountMinor += baseAmt;
      existing.transactionCount += 1;
      existing.transactionIds.push(tx.id);
      if (tx.occurredAt > existing.lastOccurredAt) {
        existing.lastOccurredAt = tx.occurredAt;
      }
    } else {
      grouped.set(key, {
        displayName,
        amountMinor: baseAmt,
        transactionCount: 1,
        lastOccurredAt: tx.occurredAt,
        transactionIds: [tx.id],
      });
    }
  }

  const items: MerchantBreakdownItem[] = [];
  for (const entry of grouped.values()) {
    const shareRatio = safeDivide(entry.amountMinor, totalExpense);
    items.push({
      merchant: entry.displayName,
      amountMinor: entry.amountMinor,
      transactionCount: entry.transactionCount,
      sharePct: shareRatio !== null ? shareRatio * 100 : 0,
      lastOccurredAt: entry.lastOccurredAt,
      transactionIds: entry.transactionIds,
    });
  }

  items.sort((a, b) => b.amountMinor - a.amountMinor);
  return limit > 0 ? items.slice(0, limit) : items;
}

export function computeVehicleAnalytics(
  vehicle: Vehicle,
  transactions: readonly Transaction[],
  baseCurrency: string,
  _exchangeRates: readonly ExchangeRate[],
  now = new Date(),
): VehicleAnalyticsSummary {
  const vehicleTxs = transactions
    .filter(
      (tx) =>
        tx.deletedAt == null &&
        tx.type === 'expense' &&
        tx.vehicleId === vehicle.id,
    )
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));

  let totalSpentMinor = 0;
  let yearlyTotalMinor = 0;
  let fuelSpentMinor = 0;
  let maintenanceSpentMinor = 0;
  let insuranceSpentMinor = 0;
  let otherSpentMinor = 0;
  let totalLiters = 0;
  let fuelSpendWithLitersMinor = 0;
  let countedTx = 0;

  const currentYear = now.getFullYear();
  const odometerReadings: number[] = [];
  const fuelMonthMap = new Map<string, { label: string; valueMinor: number; dateIso: string }>();
  const fuelWeekMap = new Map<string, { label: string; valueMinor: number; dateIso: string }>();

  // Fuel entries ordered chronologically for strict full-tank efficiency calculation
  const fuelEntries: Transaction[] = [];

  for (const tx of vehicleTxs) {
    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    countedTx += 1;
    totalSpentMinor += baseAmt;

    const txDate = new Date(tx.occurredAt);
    if (txDate.getFullYear() === currentYear) {
      yearlyTotalMinor += baseAmt;
    }

    if (tx.odometerKm != null && Number.isFinite(tx.odometerKm) && tx.odometerKm > 0) {
      odometerReadings.push(tx.odometerKm);
    }

    const kind = tx.vehicleExpenseKind;
    if (kind === 'fuel') {
      fuelSpentMinor += baseAmt;
      fuelEntries.push(tx);

      if (tx.fuelLiters != null && Number.isFinite(tx.fuelLiters) && tx.fuelLiters > 0) {
        totalLiters += tx.fuelLiters;
        fuelSpendWithLitersMinor += baseAmt;
      }

      const monthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, '0')}`;
      const existingMonth = fuelMonthMap.get(monthKey);
      if (existingMonth) {
        existingMonth.valueMinor += baseAmt;
      } else {
        fuelMonthMap.set(monthKey, {
          label: txDate.toLocaleDateString('en-US', { month: 'short' }),
          valueMinor: baseAmt,
          dateIso: new Date(txDate.getFullYear(), txDate.getMonth() + 1, 0).toISOString(),
        });
      }

      const weekStart = new Date(txDate.getFullYear(), txDate.getMonth(), txDate.getDate());
      const weekdayOffset = (weekStart.getDay() + 6) % 7; // Monday = 0
      weekStart.setDate(weekStart.getDate() - weekdayOffset);
      const weekKey = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-${String(weekStart.getDate()).padStart(2, '0')}`;
      const existingWeek = fuelWeekMap.get(weekKey);
      if (existingWeek) {
        existingWeek.valueMinor += baseAmt;
      } else {
        const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
        fuelWeekMap.set(weekKey, {
          label: weekStart.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          valueMinor: baseAmt,
          dateIso: weekEnd.toISOString(),
        });
      }
    } else if (kind != null && MAINTENANCE_VEHICLE_KINDS.has(kind)) {
      maintenanceSpentMinor += baseAmt;
    } else if (kind != null && INSURANCE_VEHICLE_KINDS.has(kind)) {
      insuranceSpentMinor += baseAmt;
    } else {
      otherSpentMinor += baseAmt;
    }
  }

  // Monthly average based on elapsed span from earliest tx to `now` (min 1 month)
  let monthlyAverageMinor = 0;
  if (countedTx > 0 && vehicleTxs.length > 0) {
    const firstDate = new Date(vehicleTxs[0].occurredAt);
    const monthsElapsed = Math.max(
      1,
      (now.getFullYear() - firstDate.getFullYear()) * 12 +
        (now.getMonth() - firstDate.getMonth()) +
        1,
    );
    monthlyAverageMinor = Math.round(totalSpentMinor / monthsElapsed);
  }

  const averageFuelPricePerLiterMinor =
    totalLiters > 0 && fuelSpendWithLitersMinor > 0
      ? Math.round(fuelSpendWithLitersMinor / totalLiters)
      : null;

  // Cost per km if at least 2 distinct odometer points span a positive distance
  let costPerKmMinor: number | null = null;
  if (odometerReadings.length >= 2) {
    const minOdo = Math.min(...odometerReadings);
    const maxOdo = Math.max(...odometerReadings, vehicle.currentOdometerKm || 0);
    const distanceKm = maxOdo - minOdo;
    if (distanceKm > 0) {
      costPerKmMinor = Math.round(totalSpentMinor / distanceKm);
    }
  }

  // STRICT RULE: litersPer100Km computed ONLY from consecutive `isFullTank === true`
  // fuel entries with strictly increasing valid odometerKm and fuelLiters > 0.
  let reliableLiters = 0;
  let reliableDistanceKm = 0;
  for (let i = 1; i < fuelEntries.length; i++) {
    const prev = fuelEntries[i - 1];
    const curr = fuelEntries[i];
    if (
      prev.isFullTank === true &&
      curr.isFullTank === true &&
      prev.odometerKm != null &&
      curr.odometerKm != null &&
      Number.isFinite(prev.odometerKm) &&
      Number.isFinite(curr.odometerKm) &&
      curr.odometerKm > prev.odometerKm &&
      curr.fuelLiters != null &&
      Number.isFinite(curr.fuelLiters) &&
      curr.fuelLiters > 0
    ) {
      reliableLiters += curr.fuelLiters;
      reliableDistanceKm += curr.odometerKm - prev.odometerKm;
    }
  }

  const litersPer100Km =
    reliableDistanceKm > 0 && reliableLiters > 0
      ? Number(((reliableLiters / reliableDistanceKm) * 100).toFixed(2))
      : null;

  const fuelTrend: TimeSeriesPoint[] = Array.from(fuelMonthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => ({
      key,
      label: item.label,
      valueMinor: item.valueMinor,
      dateIso: item.dateIso,
    }));

  const weeklyFuelTrend: TimeSeriesPoint[] = Array.from(fuelWeekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => ({
      key,
      label: item.label,
      valueMinor: item.valueMinor,
      dateIso: item.dateIso,
    }));

  return {
    vehicleId: vehicle.id,
    currencyCode: baseCurrency,
    totalSpentMinor,
    monthlyAverageMinor,
    yearlyTotalMinor,
    fuelSpentMinor,
    maintenanceSpentMinor,
    insuranceSpentMinor,
    otherSpentMinor,
    totalLiters: Number(totalLiters.toFixed(2)),
    averageFuelPricePerLiterMinor,
    costPerKmMinor,
    litersPer100Km,
    fuelTrend,
    weeklyFuelTrend,
    transactionCount: countedTx,
  };
}

function buildIncomeExpenseComparison(
  transactions: readonly Transaction[],
  baseCurrency: string,
  range: DateRange,
): IncomeExpenseBarPoint[] {
  const buckets: { key: string; label: string; startMs: number; endMs: number }[] = [];
  const rangeStart = new Date(range.startIso);
  const rangeEnd = new Date(range.endIso);

  if (range.preset === 'week') {
    const cursor = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate());
    for (let i = 0; i < 7; i++) {
      const s = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 0, 0, 0, 0);
      const e = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 23, 59, 59, 999);
      buckets.push({
        key: toDateKey(cursor),
        label: WEEKDAY_SHORT_LABELS[cursor.getDay()],
        startMs: s.getTime(),
        endMs: e.getTime(),
      });
      cursor.setDate(cursor.getDate() + 1);
    }
  } else if (range.preset === 'month') {
    // Trailing 6 months ending at the selected month for rich MoM comparison
    for (let i = 5; i >= 0; i--) {
      const m = new Date(rangeStart.getFullYear(), rangeStart.getMonth() - i, 1);
      const s = new Date(m.getFullYear(), m.getMonth(), 1, 0, 0, 0, 0);
      const e = new Date(m.getFullYear(), m.getMonth() + 1, 0, 23, 59, 59, 999);
      buckets.push({
        key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`,
        label: MONTH_SHORT_LABELS[m.getMonth()],
        startMs: s.getTime(),
        endMs: e.getTime(),
      });
    }
  } else if (range.preset === 'quarter') {
    for (let i = 0; i < 3; i++) {
      const m = new Date(rangeStart.getFullYear(), rangeStart.getMonth() + i, 1);
      const s = new Date(m.getFullYear(), m.getMonth(), 1, 0, 0, 0, 0);
      const e = new Date(m.getFullYear(), m.getMonth() + 1, 0, 23, 59, 59, 999);
      buckets.push({
        key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`,
        label: MONTH_SHORT_LABELS[m.getMonth()],
        startMs: s.getTime(),
        endMs: e.getTime(),
      });
    }
  } else if (range.preset === 'year') {
    const year = rangeStart.getFullYear();
    for (let mIdx = 0; mIdx < 12; mIdx++) {
      const s = new Date(year, mIdx, 1, 0, 0, 0, 0);
      const e = new Date(year, mIdx + 1, 0, 23, 59, 59, 999);
      buckets.push({
        key: `${year}-${String(mIdx + 1).padStart(2, '0')}`,
        label: MONTH_SHORT_LABELS[mIdx],
        startMs: s.getTime(),
        endMs: e.getTime(),
      });
    }
  } else {
    // Custom range
    const rawBuckets = buildTimeBuckets(range);
    const step = rawBuckets.length > 12 ? Math.ceil(rawBuckets.length / 12) : 1;
    for (let i = 0; i < rawBuckets.length; i += step) {
      const slice = rawBuckets.slice(i, i + step);
      const first = slice[0];
      const last = slice[slice.length - 1];
      buckets.push({
        key: first.key,
        label: first.label,
        startMs: first.startMs,
        endMs: last.endMs,
      });
    }
  }

  if (buckets.length === 0) return [];
  const overallStart = buckets[0].startMs;
  const overallEnd = buckets[buckets.length - 1].endMs;

  const totals = buckets.map((b) => ({
    key: b.key,
    label: b.label,
    incomeMinor: 0,
    expenseMinor: 0,
    netMinor: 0,
  }));

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < overallStart || ts > overallEnd) continue;

    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    for (let i = 0; i < buckets.length; i++) {
      if (ts >= buckets[i].startMs && ts <= buckets[i].endMs) {
        if (tx.type === 'income') totals[i].incomeMinor += baseAmt;
        else totals[i].expenseMinor += baseAmt;
        break;
      }
    }
  }

  for (const row of totals) {
    row.netMinor = row.incomeMinor - row.expenseMinor;
  }

  // Ensure endMs doesn't leave unused rangeEnd warning
  void rangeEnd;
  return totals;
}

export interface ComputeAnalyticsBundleParams {
  accounts: readonly Account[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
  budgets: readonly Budget[];
  recurringRules: readonly RecurringRule[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  range: DateRange;
  savingsGoals?: readonly SavingsGoal[];
  iouItems?: readonly IouItem[];
  includeIousInNetWorth?: boolean;
  now?: Date;
}

export function computeAnalyticsBundle(
  params: ComputeAnalyticsBundleParams,
): FinanceAnalyticsBundle {
  const {
    accounts,
    categories,
    transactions: rawTransactions,
    budgets,
    recurringRules,
    exchangeRates,
    baseCurrency,
    range,
    savingsGoals = [],
    iouItems,
    includeIousInNetWorth = false,
    now = new Date(),
  } = params;

  const transactions = applyNetShareToTransactions(rawTransactions, iouItems);

  const summary = computePeriodSummary({
    accounts,
    transactions: rawTransactions,
    exchangeRates,
    baseCurrency,
    range,
    iouItems,
    includeIousInNetWorth,
    now,
  });

  const categoryBreakdown = computeCategoryBreakdown({
    transactions,
    categories,
    baseCurrency,
    range,
    kind: 'expense',
  });

  const budgetStatuses = computeBudgetStatuses({
    budgets,
    transactions,
    exchangeRates,
    baseCurrency,
    range,
    now,
  });

  // Daily & cumulative spending time series (clamped at `now` for active periods)
  const buckets = buildTimeBuckets(range, now);
  const bucketTotals = new Array<number>(buckets.length).fill(0);
  const startMs = new Date(range.startIso).getTime();
  const endMs = new Date(range.endIso).getTime();

  let recurringMinor = 0;
  let oneTimeMinor = 0;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'expense') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;

    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    if (tx.recurringId != null) {
      recurringMinor += baseAmt;
    } else {
      oneTimeMinor += baseAmt;
    }

    for (let i = 0; i < buckets.length; i++) {
      if (ts >= buckets[i].startMs && ts <= buckets[i].endMs) {
        bucketTotals[i] += baseAmt;
        break;
      }
    }
  }

  let runningCumulative = 0;
  const dailySpending: TimeSeriesPoint[] = [];
  const cumulativeSpending: TimeSeriesPoint[] = [];

  for (let i = 0; i < buckets.length; i++) {
    const bucket = buckets[i];
    const valueMinor = bucketTotals[i];
    runningCumulative += valueMinor;
    dailySpending.push({
      key: bucket.key,
      label: bucket.label,
      valueMinor,
      dateIso: bucket.dateIso,
    });
    cumulativeSpending.push({
      key: bucket.key,
      label: bucket.label,
      valueMinor: runningCumulative,
      dateIso: bucket.dateIso,
    });
  }

  const incomeVsExpense = buildIncomeExpenseComparison(transactions, baseCurrency, range);

  let cumulativeSavings = 0;
  const savingsGrowth: TimeSeriesPoint[] = incomeVsExpense.map((point) => {
    cumulativeSavings += point.netMinor;
    return {
      key: point.key,
      label: point.label,
      valueMinor: cumulativeSavings,
      secondaryMinor: point.netMinor,
      dateIso: point.key,
    };
  });

  const netWorthHistory = computeNetWorthHistory({
    accounts,
    transactions,
    exchangeRates,
    baseCurrency,
    range,
    now,
  });

  const totalExpenseForSplit = recurringMinor + oneTimeMinor;
  const recurringRatio = safeDivide(recurringMinor, totalExpenseForSplit);
  const recurringVsOneTime = {
    recurringMinor,
    oneTimeMinor,
    recurringPct: recurringRatio !== null ? recurringRatio * 100 : 0,
  };

  const heatmap = computeSpendingHeatmap({
    transactions,
    baseCurrency,
    range,
    now,
  });

  const merchants = computeMerchantBreakdown({
    transactions,
    baseCurrency,
    range,
  });

  const partialBundle = {
    summary,
    categoryBreakdown,
    dailySpending,
    cumulativeSpending,
    incomeVsExpense,
    netWorthHistory,
    savingsGrowth,
    budgetStatuses,
    recurringVsOneTime,
    heatmap,
    merchants,
  };

  const insights = generateOfflineInsights({
    bundle: partialBundle,
    transactions,
    accounts,
    categories,
    recurringRules,
    savingsGoals,
    exchangeRates,
    baseCurrency,
    now,
  });

  return {
    ...partialBundle,
    insights,
  };
}

// Calendar days (including zero-spend days) keep weekday averages comparable.
// Include the six days before the range solely to seed the first rolling window.
export function spendingPatterns(transactions: readonly Transaction[], range: DateRange, base: string, now = new Date()) {
  const start = new Date(range.startIso);
  const end = Math.min(now.getTime(), Date.parse(range.endIso));
  const cursor = new Date(start);
  cursor.setDate(cursor.getDate() - 6);
  const totals = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !isReportableTransaction(tx) || !isInRange(tx.occurredAt, cursor.getTime(), end)) continue;
    const amount = getTransactionBaseAmountMinor(tx, base);
    if (amount === null) continue;
    const key = toDateKey(tx.occurredAt);
    totals.set(key, (totals.get(key) ?? 0) + amount);
  }
  const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(label => ({
    label, days: 0, total: 0, average: 0,
  }));
  const rolling: TimeSeriesPoint[] = [];
  const window: number[] = [];
  let sum = 0;
  while (cursor.getTime() <= end) {
    const key = toDateKey(cursor);
    const amount = totals.get(key) ?? 0;
    window.push(amount);
    sum += amount;
    if (window.length > 7) sum -= window.shift()!;
    if (cursor >= start) {
      const bucket = weekdays[(cursor.getDay() + 6) % 7];
      bucket.days++;
      bucket.total += amount;
      bucket.average = Math.round(bucket.total / bucket.days);
      const dateIso = cursor.toISOString();
      rolling.push({ key, dateIso, label: formatShortDate(dateIso), valueMinor: Math.round(sum / 7) });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return { weekdays, rolling };
}

const MONTH_SHORT_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const MONTH_FULL_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

function computeSignedDelta(current: number, previous: number): {
  deltaMinor: number | null;
  deltaPct: number | null;
} {
  if (current === 0 && previous === 0) {
    return { deltaMinor: null, deltaPct: null };
  }
  const deltaMinor = current - previous;
  const deltaPct = previous === 0 ? null : (deltaMinor / Math.abs(previous)) * 100;
  return { deltaMinor, deltaPct };
}

/**
 * Computes all 12 calendar months (Jan–Dec) for `year` with income, expenses,
 * net savings, and month-over-month deltas (including Jan vs prior-year Dec).
 * Strictly excludes transfers, adjustments, deleted, excluded, and unconverted transactions.
 */
export function computeYearlyMonthlyComparison(
  transactions: readonly Transaction[],
  baseCurrency: string,
  year: number,
  now = new Date(),
): YearlyMonthlyComparison {
  const prevDecStartMs = new Date(year - 1, 11, 1, 0, 0, 0, 0).getTime();
  const yearStartMs = new Date(year, 0, 1, 0, 0, 0, 0).getTime();
  const yearEndMs = new Date(year, 11, 31, 23, 59, 59, 999).getTime();

  let prevDecIncome = 0;
  let prevDecExpense = 0;
  const incomeByMonth = new Array<number>(12).fill(0);
  const expenseByMonth = new Array<number>(12).fill(0);
  let hasAnyData = false;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;
    const d = new Date(tx.occurredAt);
    const ts = d.getTime();
    if (ts < prevDecStartMs || ts > yearEndMs) continue;

    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    if (ts < yearStartMs) {
      if (tx.type === 'income') prevDecIncome += baseAmt;
      else prevDecExpense += baseAmt;
      continue;
    }

    const mIdx = d.getMonth();
    if (mIdx < 0 || mIdx > 11) continue;
    if (tx.type === 'income') incomeByMonth[mIdx] += baseAmt;
    else expenseByMonth[mIdx] += baseAmt;
    if (baseAmt !== 0) hasAnyData = true;
  }

  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth();

  const months: MonthlyComparisonPoint[] = [];
  for (let mIdx = 0; mIdx < 12; mIdx++) {
    const incomeMinor = incomeByMonth[mIdx];
    const expenseMinor = expenseByMonth[mIdx];
    const savingsMinor = incomeMinor - expenseMinor;

    const prevIncome = mIdx === 0 ? prevDecIncome : incomeByMonth[mIdx - 1];
    const prevExpense = mIdx === 0 ? prevDecExpense : expenseByMonth[mIdx - 1];
    const prevSavings = prevIncome - prevExpense;

    const expDelta = computeSignedDelta(expenseMinor, prevExpense);
    const incDelta = computeSignedDelta(incomeMinor, prevIncome);
    const savDelta = computeSignedDelta(savingsMinor, prevSavings);

    const isFuture = year > nowYear || (year === nowYear && mIdx > nowMonth);

    months.push({
      key: `${year}-${String(mIdx + 1).padStart(2, '0')}`,
      monthIndex: mIdx,
      shortLabel: MONTH_SHORT_LABELS[mIdx],
      fullLabel: MONTH_FULL_LABELS[mIdx],
      incomeMinor,
      expenseMinor,
      savingsMinor,
      expenseDeltaMinor: expDelta.deltaMinor,
      expenseDeltaPct: expDelta.deltaPct,
      incomeDeltaMinor: incDelta.deltaMinor,
      incomeDeltaPct: incDelta.deltaPct,
      savingsDeltaMinor: savDelta.deltaMinor,
      savingsDeltaPct: savDelta.deltaPct,
      previousMonthLabel: mIdx === 0 ? `Dec ${year - 1}` : MONTH_SHORT_LABELS[mIdx - 1],
      isFuture,
    });
  }

  return { year, months, hasAnyData };
}

/**
 * Computes aligned cumulative series for the current period, the immediately
 * previous period, and the same period one year earlier across Cash Flow,
 * Expenses, and Income.
 */
export function computePeriodComparison(
  transactions: readonly Transaction[],
  baseCurrency: string,
  range: DateRange,
  now = new Date(),
): PeriodComparisonData {
  const curStart = new Date(range.startIso);
  const curEnd = new Date(range.endIso);
  const prevRange = getPreviousPeriodRange(range);
  const prevStart = new Date(prevRange.startIso);
  const prevEnd = new Date(prevRange.endIso);

  const lyStart = new Date(
    curStart.getFullYear() - 1,
    curStart.getMonth(),
    curStart.getDate(),
    0,
    0,
    0,
    0,
  );
  const lyEnd =
    range.preset === 'month'
      ? new Date(curStart.getFullYear() - 1, curStart.getMonth() + 1, 0, 23, 59, 59, 999)
      : range.preset === 'year'
        ? new Date(curStart.getFullYear() - 1, 11, 31, 23, 59, 59, 999)
        : new Date(
            curEnd.getFullYear() - 1,
            curEnd.getMonth(),
            curEnd.getDate(),
            23,
            59,
            59,
            999,
          );

  const isYearly = range.preset === 'year';
  const bucketCount = isYearly
    ? 12
    : Math.max(1, Math.round((curEnd.getTime() - curStart.getTime()) / 86400000) + 1);

  const curInc = new Array<number>(bucketCount).fill(0);
  const curExp = new Array<number>(bucketCount).fill(0);
  const prevInc = new Array<number>(bucketCount).fill(0);
  const prevExp = new Array<number>(bucketCount).fill(0);
  const lyInc = new Array<number>(bucketCount).fill(0);
  const lyExp = new Array<number>(bucketCount).fill(0);

  const curStartMs = curStart.getTime();
  const curEndMs = curEnd.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();
  const lyStartMs = lyStart.getTime();
  const lyEndMs = lyEnd.getTime();

  const bucketIndexFor = (d: Date, periodStart: Date): number => {
    if (isYearly) {
      return Math.max(0, Math.min(11, d.getMonth()));
    }
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const baseStart = new Date(
      periodStart.getFullYear(),
      periodStart.getMonth(),
      periodStart.getDate(),
    ).getTime();
    const diff = Math.round((dayStart - baseStart) / 86400000);
    return Math.max(0, Math.min(bucketCount - 1, diff));
  };

  let hasAnyData = false;

  for (const tx of transactions) {
    if (!isReportableTransaction(tx)) continue;
    if (tx.type !== 'income' && tx.type !== 'expense') continue;
    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null || baseAmt === 0) continue;

    const d = new Date(tx.occurredAt);
    const ts = d.getTime();

    if (ts >= curStartMs && ts <= curEndMs) {
      const idx = bucketIndexFor(d, curStart);
      if (tx.type === 'income') curInc[idx] += baseAmt;
      else curExp[idx] += baseAmt;
      hasAnyData = true;
    } else if (ts >= prevStartMs && ts <= prevEndMs) {
      const idx = bucketIndexFor(d, prevStart);
      if (tx.type === 'income') prevInc[idx] += baseAmt;
      else prevExp[idx] += baseAmt;
      hasAnyData = true;
    } else if (ts >= lyStartMs && ts <= lyEndMs) {
      const idx = bucketIndexFor(d, lyStart);
      if (tx.type === 'income') lyInc[idx] += baseAmt;
      else lyExp[idx] += baseAmt;
      hasAnyData = true;
    }
  }

  const todayEndMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999,
  ).getTime();

  let currentCutoffIndex = bucketCount - 1;
  if (todayEndMs < curStartMs) {
    currentCutoffIndex = -1;
  } else if (todayEndMs < curEndMs) {
    currentCutoffIndex = bucketIndexFor(now, curStart);
  }

  const points: PeriodComparisonPoint[] = [];
  let runCurInc = 0;
  let runCurExp = 0;
  let runPrevInc = 0;
  let runPrevExp = 0;
  let runLyInc = 0;
  let runLyExp = 0;

  for (let i = 0; i < bucketCount; i++) {
    runCurInc += curInc[i];
    runCurExp += curExp[i];
    runPrevInc += prevInc[i];
    runPrevExp += prevExp[i];
    runLyInc += lyInc[i];
    runLyExp += lyExp[i];

    let label: string;
    let fullLabel: string;
    if (isYearly) {
      label = MONTH_SHORT_LABELS[i];
      fullLabel = `${MONTH_FULL_LABELS[i]} ${curStart.getFullYear()}`;
    } else {
      const dayDate = new Date(
        curStart.getFullYear(),
        curStart.getMonth(),
        curStart.getDate() + i,
      );
      label = `${dayDate.getMonth() + 1}/${dayDate.getDate()}`;
      fullLabel = formatShortDate(dayDate);
    }

    const inCurrentSpan = i <= currentCutoffIndex;
    points.push({
      index: i,
      label,
      fullLabel,
      currentCashFlowMinor: inCurrentSpan ? runCurInc - runCurExp : null,
      currentExpensesMinor: inCurrentSpan ? runCurExp : null,
      currentIncomeMinor: inCurrentSpan ? runCurInc : null,
      previousCashFlowMinor: runPrevInc - runPrevExp,
      previousExpensesMinor: runPrevExp,
      previousIncomeMinor: runPrevInc,
      lastYearCashFlowMinor: runLyInc - runLyExp,
      lastYearExpensesMinor: runLyExp,
      lastYearIncomeMinor: runLyInc,
    });
  }

  const isCurrentPeriod = todayEndMs >= curStartMs && todayEndMs <= curEndMs;
  const periodBannerLabel = isCurrentPeriod
    ? range.preset === 'month'
      ? 'THIS MONTH'
      : range.preset === 'week'
        ? 'THIS WEEK'
        : range.preset === 'quarter'
          ? 'THIS QUARTER'
          : range.preset === 'year'
            ? 'THIS YEAR'
            : range.label.toUpperCase()
    : range.label.toUpperCase();

  const lastYearLabel =
    range.preset === 'month'
      ? `${MONTH_SHORT_LABELS[lyStart.getMonth()]} ${lyStart.getFullYear()}`
      : range.preset === 'year'
        ? String(lyStart.getFullYear())
        : `${formatShortDate(lyStart)} – ${formatShortDate(lyEnd)}`;

  return {
    periodBannerLabel,
    currentLabel: range.label,
    previousLabel: prevRange.label,
    lastYearLabel,
    points,
    currentCutoffIndex,
    hasAnyData,
  };
}
