import type {
  Account,
  Budget,
  Category,
  ExchangeRate,
  MonthlyReport,
  MonthlyReportCategoryItem,
  MonthlyReportDailyPoint,
  MonthlyReportOverAverageAlert,
  MonthlyReportTransactionSnapshot,
  Transaction,
} from '@/types/domain';
import { getTransactionBaseAmountMinor } from '@/services/analytics/engine';
import { convertMinorAmount, resolveExchangeRate } from '@/utils/money';

const FIXED_CATEGORY_IDS = new Set([
  'cat_housing',
  'cat_utilities',
  'cat_subscriptions',
  'cat_car_ins',
  'cat_education',
]);

const FIXED_CATEGORY_KEYWORDS = [
  'housing',
  'rent',
  'mortgage',
  'utilit',
  'bill',
  'subscription',
  'insurance',
  'loan',
  'debt',
  'tuition',
];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toMonthYear(input: Date | string): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}$/.test(input)) {
    return input;
  }
  const d = typeof input === 'string' ? new Date(input) : input;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function parseMonthYear(monthYear: string): { year: number; month: number } {
  const [yStr, mStr] = monthYear.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  return {
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
    month: Number.isFinite(month) && month >= 1 && month <= 12 ? month : 1,
  };
}

export function getDaysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function getPreviousMonthYear(monthYear: string, offset = 1): string {
  const { year, month } = parseMonthYear(monthYear);
  const d = new Date(year, month - 1 - offset, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function formatMonthYearLabel(monthYear: string): string {
  const { year, month } = parseMonthYear(monthYear);
  return `${MONTH_NAMES[month - 1] ?? 'Month'} ${year}`;
}

export function isLastDayOfMonth(date: Date): boolean {
  const lastDay = getDaysInMonth(date.getFullYear(), date.getMonth() + 1);
  return date.getDate() === lastDay;
}

export interface EndOfMonthTriggerTarget {
  monthYear: string;
  reason: 'last_day_evening' | 'new_month_grace';
}

/**
 * Trigger window:
 * - Last day of the month at/after 18:00 -> targets the closing month (current YYYY-MM)
 * - Days 1..3 of the new month -> targets the just-closed previous month
 * - Any other day/time -> null (never show pop-up mid-month)
 */
export function getEndOfMonthTriggerTarget(now: Date = new Date()): EndOfMonthTriggerTarget | null {
  if (isLastDayOfMonth(now) && now.getHours() >= 18) {
    return {
      monthYear: toMonthYear(now),
      reason: 'last_day_evening',
    };
  }
  const day = now.getDate();
  if (day >= 1 && day <= 3) {
    return {
      monthYear: getPreviousMonthYear(toMonthYear(now), 1),
      reason: 'new_month_grace',
    };
  }
  return null;
}

/**
 * Returns the report that should be shown in the End-of-Month edge pop-up right now,
 * or null if outside the trigger window, already seen, or empty.
 */
export function getPopupCandidateReport(
  reports: readonly MonthlyReport[],
  now: Date = new Date(),
): MonthlyReport | null {
  const target = getEndOfMonthTriggerTarget(now);
  if (!target) return null;
  const report = reports.find((r) => r.monthYear === target.monthYear);
  if (!report || report.isSeen || report.isEmpty) {
    return null;
  }
  return report;
}

export function isFixedExpense(tx: Transaction, category?: Category | null): boolean {
  if (tx.recurringId != null) return true;
  if (!category) return false;
  if (FIXED_CATEGORY_IDS.has(category.id)) return true;
  const lower = category.name.toLowerCase();
  return FIXED_CATEGORY_KEYWORDS.some((kw) => lower.includes(kw));
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function getEffectiveAmountMinor(tx: Transaction, baseCurrency: string): number | null {
  return getTransactionBaseAmountMinor(tx, baseCurrency);
}

export interface BuildMonthlyReportParams {
  monthYear: string;
  transactions: readonly Transaction[];
  accounts: readonly Account[];
  categories: readonly Category[];
  budgets: readonly Budget[];
  exchangeRates?: readonly ExchangeRate[];
  baseCurrency: string;
  isSeen: boolean;
  generatedAt?: string;
}

export function buildMonthlyReport(params: BuildMonthlyReportParams): MonthlyReport {
  const {
    monthYear,
    transactions,
    accounts,
    categories,
    budgets,
    exchangeRates = [],
    baseCurrency,
    isSeen,
    generatedAt = new Date().toISOString(),
  } = params;

  const { year, month } = parseMonthYear(monthYear);
  const daysInMonth = getDaysInMonth(year, month);

  const accountMap = new Map<string, Account>();
  for (const a of accounts) accountMap.set(a.id, a);

  const categoryMap = new Map<string, Category>();
  for (const c of categories) categoryMap.set(c.id, c);

  const resolveRootCategoryId = (
    categoryId: string | null | undefined,
    fallback: string,
  ): string => {
    if (!categoryId) return fallback;
    let current = categoryMap.get(categoryId);
    const visited = new Set<string>();
    while (current?.parentId && !visited.has(current.id)) {
      visited.add(current.id);
      const parent = categoryMap.get(current.parentId);
      if (!parent) break;
      current = parent;
    }
    return current?.id ?? categoryId;
  };

  // Active monthly budgets by top-level categoryId converted into baseCurrency (skipping unconverted foreign budgets)
  const monthlyBudgetByCategory = new Map<string, number>();
  for (const b of budgets) {
    if (b.deletedAt != null || !b.isActive || b.period !== 'monthly' || b.categoryIds.length !== 1) continue;
    const budgetAmtBase =
      b.currencyCode.toUpperCase() === baseCurrency.toUpperCase()
        ? Math.round(b.amountMinor)
        : convertMinorAmount(
            b.amountMinor,
            b.currencyCode,
            baseCurrency,
            resolveExchangeRate(b.currencyCode, baseCurrency, exchangeRates)?.rate,
          );
    if (budgetAmtBase === null) continue;
    const catId = b.categoryIds[0];
    const rootBudgetCatId = resolveRootCategoryId(catId, catId);
    const prev = monthlyBudgetByCategory.get(rootBudgetCatId) ?? 0;
    monthlyBudgetByCategory.set(rootBudgetCatId, prev + budgetAmtBase);
  }

  // Filter all active non-deleted transactions in this month
  const monthTxs: Transaction[] = [];
  const prevMonthYear = getPreviousMonthYear(monthYear, 1);
  const trailing3Months = new Set([
    getPreviousMonthYear(monthYear, 1),
    getPreviousMonthYear(monthYear, 2),
    getPreviousMonthYear(monthYear, 3),
  ]);

  const prevExpenseByCategory = new Map<string, number>();
  const prevIncomeByCategory = new Map<string, number>();
  const trailingExpenseByCatMonth = new Map<string, Map<string, number>>();

  for (const tx of transactions) {
    if (tx.deletedAt != null) continue;
    const txMonth = toMonthYear(tx.occurredAt);
    if (txMonth === monthYear) {
      monthTxs.push(tx);
    } else if (!tx.isExcludedFromReports) {
      const catId = resolveRootCategoryId(
        tx.categoryId,
        tx.type === 'income' ? 'uncategorized_income' : 'uncategorized',
      );
      const amt = getEffectiveAmountMinor(tx, baseCurrency);
      if (amt === null) continue;
      if (txMonth === prevMonthYear) {
        if (tx.type === 'expense') {
          prevExpenseByCategory.set(catId, (prevExpenseByCategory.get(catId) ?? 0) + amt);
        } else if (tx.type === 'income') {
          prevIncomeByCategory.set(catId, (prevIncomeByCategory.get(catId) ?? 0) + amt);
        }
      }
      if (trailing3Months.has(txMonth) && tx.type === 'expense') {
        let byMonth = trailingExpenseByCatMonth.get(catId);
        if (!byMonth) {
          byMonth = new Map<string, number>();
          trailingExpenseByCatMonth.set(catId, byMonth);
        }
        byMonth.set(txMonth, (byMonth.get(txMonth) ?? 0) + amt);
      }
    }
  }

  monthTxs.sort(
    (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt),
  );

  // Initialize daily trend for every day of the month
  const dailyTrend: MonthlyReportDailyPoint[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const day = idx + 1;
    return {
      dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
      dayOfMonth: day,
      expenseMinor: 0,
      incomeMinor: 0,
      transferMinor: 0,
      transactionCount: 0,
    };
  });

  let totalIncomeMinor = 0;
  let totalExpensesMinor = 0;
  let totalTransfersMinor = 0;
  let transferCount = 0;
  let fixedMinor = 0;
  let discretionaryMinor = 0;

  const expenseCatAcc = new Map<string, { amountMinor: number; count: number }>();
  const incomeCatAcc = new Map<string, { amountMinor: number; count: number }>();
  const merchantAcc = new Map<string, { amountMinor: number; count: number }>();

  let highestSingleExpense: MonthlyReport['highlights']['highestSingleExpense'] = null;

  const transactionsSnapshot: MonthlyReportTransactionSnapshot[] = [];

  for (const tx of monthTxs) {
    const amt = getEffectiveAmountMinor(tx, baseCurrency);
    const cat = tx.categoryId ? categoryMap.get(tx.categoryId) ?? null : null;
    const acc = accountMap.get(tx.accountId);
    const toAcc = tx.toAccountId ? accountMap.get(tx.toAccountId) : undefined;

    transactionsSnapshot.push({
      id: tx.id,
      type: tx.type,
      amountMinor: tx.amountMinor,
      adjustmentSign: tx.adjustmentSign,
      currencyCode: tx.currencyCode,
      convertedBaseAmountMinor: tx.convertedBaseAmountMinor,
      accountId: tx.accountId,
      accountName: acc?.name ?? 'Account',
      toAccountId: tx.toAccountId,
      toAccountName: toAcc?.name ?? null,
      categoryId: tx.categoryId,
      categoryName: cat?.name ?? null,
      categoryIcon: cat?.icon ?? null,
      categoryColor: cat?.color ?? null,
      merchant: tx.merchant,
      notes: tx.notes,
      occurredAt: tx.occurredAt,
      recurringId: tx.recurringId,
    });

    const txDate = new Date(tx.occurredAt);
    const dayIdx = Math.max(0, Math.min(daysInMonth - 1, txDate.getDate() - 1));
    const dayBucket = dailyTrend[dayIdx];
    dayBucket.transactionCount += 1;

    if (amt === null) continue;

    if (tx.type === 'transfer') {
      totalTransfersMinor += amt;
      transferCount += 1;
      dayBucket.transferMinor += amt;
      continue;
    }

    if (tx.isExcludedFromReports) continue;

    if (tx.type === 'income') {
      totalIncomeMinor += amt;
      dayBucket.incomeMinor += amt;
      const catId = resolveRootCategoryId(tx.categoryId, 'uncategorized_income');
      const entry = incomeCatAcc.get(catId) ?? { amountMinor: 0, count: 0 };
      entry.amountMinor += amt;
      entry.count += 1;
      incomeCatAcc.set(catId, entry);
    } else if (tx.type === 'expense') {
      totalExpensesMinor += amt;
      dayBucket.expenseMinor += amt;

      if (isFixedExpense(tx, cat)) {
        fixedMinor += amt;
      } else {
        discretionaryMinor += amt;
      }

      const catId = resolveRootCategoryId(tx.categoryId, 'uncategorized');
      const entry = expenseCatAcc.get(catId) ?? { amountMinor: 0, count: 0 };
      entry.amountMinor += amt;
      entry.count += 1;
      expenseCatAcc.set(catId, entry);

      const merchantName = tx.merchant.trim() || cat?.name || 'Unknown';
      const mEntry = merchantAcc.get(merchantName) ?? { amountMinor: 0, count: 0 };
      mEntry.amountMinor += amt;
      mEntry.count += 1;
      merchantAcc.set(merchantName, mEntry);

      if (!highestSingleExpense || amt > highestSingleExpense.amountMinor) {
        highestSingleExpense = {
          transactionId: tx.id,
          merchant: merchantName,
          amountMinor: amt,
          categoryName: cat?.name ?? 'Uncategorized',
          occurredAt: tx.occurredAt,
        };
      }
    }
  }

  const netSavingsMinor = totalIncomeMinor - totalExpensesMinor;
  const savingsRatePct =
    totalIncomeMinor > 0
      ? Math.round((netSavingsMinor / totalIncomeMinor) * 1000) / 10
      : null;
  const dailyBurnRateMinor = Math.round(totalExpensesMinor / Math.max(1, daysInMonth));

  const categoryBreakdown: MonthlyReportCategoryItem[] = Array.from(expenseCatAcc.entries())
    .map(([categoryId, stats]) => {
      const cat = categoryMap.get(categoryId);
      const budgetLimitMinor = monthlyBudgetByCategory.get(categoryId) ?? null;
      const budgetUtilizationPct =
        budgetLimitMinor && budgetLimitMinor > 0
          ? Math.round((stats.amountMinor / budgetLimitMinor) * 1000) / 10
          : null;
      const previousAmountMinor = prevExpenseByCategory.get(categoryId) ?? 0;
      return {
        categoryId,
        categoryName: cat?.name ?? 'Uncategorized',
        kind: 'expense' as const,
        icon: cat?.icon ?? 'layers',
        color: cat?.color ?? '#71717A',
        amountMinor: stats.amountMinor,
        sharePct:
          totalExpensesMinor > 0
            ? Math.round((stats.amountMinor / totalExpensesMinor) * 1000) / 10
            : 0,
        transactionCount: stats.count,
        budgetLimitMinor,
        budgetUtilizationPct,
        previousAmountMinor,
        deltaPct: computeDeltaPct(stats.amountMinor, previousAmountMinor),
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor);

  const incomeCategoryBreakdown: MonthlyReportCategoryItem[] = Array.from(incomeCatAcc.entries())
    .map(([categoryId, stats]) => {
      const cat = categoryMap.get(categoryId);
      const previousAmountMinor = prevIncomeByCategory.get(categoryId) ?? 0;
      return {
        categoryId,
        categoryName: cat?.name ?? 'Other Income',
        kind: 'income' as const,
        icon: cat?.icon ?? 'coins',
        color: cat?.color ?? '#2D9D78',
        amountMinor: stats.amountMinor,
        sharePct:
          totalIncomeMinor > 0
            ? Math.round((stats.amountMinor / totalIncomeMinor) * 1000) / 10
            : 0,
        transactionCount: stats.count,
        budgetLimitMinor: null,
        budgetUtilizationPct: null,
        previousAmountMinor,
        deltaPct: computeDeltaPct(stats.amountMinor, previousAmountMinor),
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor);

  const fixedPct =
    totalExpensesMinor > 0 ? Math.round((fixedMinor / totalExpensesMinor) * 1000) / 10 : 0;
  const discretionaryPct =
    totalExpensesMinor > 0 ? Math.round((100 - fixedPct) * 10) / 10 : 0;

  // Most frequent expense category
  let mostFrequentCategory: MonthlyReport['highlights']['mostFrequentCategory'] = null;
  for (const item of categoryBreakdown) {
    if (
      !mostFrequentCategory ||
      item.transactionCount > mostFrequentCategory.count ||
      (item.transactionCount === mostFrequentCategory.count &&
        item.amountMinor > mostFrequentCategory.amountMinor)
    ) {
      mostFrequentCategory = {
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        count: item.transactionCount,
        amountMinor: item.amountMinor,
      };
    }
  }

  // Top merchant by expense spend
  let topMerchant: MonthlyReport['highlights']['topMerchant'] = null;
  for (const [merchant, stats] of merchantAcc.entries()) {
    if (!topMerchant || stats.amountMinor > topMerchant.amountMinor) {
      topMerchant = {
        merchant,
        amountMinor: stats.amountMinor,
        transactionCount: stats.count,
      };
    }
  }

  // Categories exceeding their 3-month average by >20%
  const overAverageCategories: MonthlyReportOverAverageAlert[] = [];
  for (const item of categoryBreakdown) {
    const byMonth = trailingExpenseByCatMonth.get(item.categoryId);
    if (!byMonth || byMonth.size === 0) continue;
    let sum = 0;
    for (const val of byMonth.values()) sum += val;
    const avg = Math.round(sum / byMonth.size);
    if (avg <= 0) continue;
    const exceedPct = Math.round(((item.amountMinor - avg) / avg) * 1000) / 10;
    if (exceedPct > 20) {
      overAverageCategories.push({
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        currentMinor: item.amountMinor,
        threeMonthAvgMinor: avg,
        exceedPct,
      });
    }
  }
  overAverageCategories.sort((a, b) => b.exceedPct - a.exceedPct);

  return {
    id: `report_${monthYear}`,
    monthYear,
    generatedAt,
    isSeen,
    isEmpty: monthTxs.length === 0,
    baseCurrency,
    totalIncomeMinor,
    totalExpensesMinor,
    netSavingsMinor,
    savingsRatePct,
    dailyBurnRateMinor,
    totalTransfersMinor,
    transferCount,
    transactionCount: monthTxs.length,
    categoryBreakdown,
    incomeCategoryBreakdown,
    dailyTrend,
    fixedVsDiscretionary: {
      fixedMinor,
      discretionaryMinor,
      fixedPct,
      discretionaryPct,
    },
    highlights: {
      highestSingleExpense,
      mostFrequentCategory,
      topMerchant,
      overAverageCategories,
    },
    transactionsSnapshot,
  };
}

export interface SyncMonthlyReportsParams {
  transactions: readonly Transaction[];
  accounts: readonly Account[];
  categories: readonly Category[];
  budgets: readonly Budget[];
  exchangeRates?: readonly ExchangeRate[];
  existingReports: readonly MonthlyReport[];
  baseCurrency: string;
  now?: Date;
  /** Optional explicit monthYear keys to force-recalculate (e.g. after transaction edit) */
  affectedMonthYears?: readonly string[];
}

/**
 * Computes the complete, idempotent set of MonthlyReports that should be persisted:
 * - Backfills all past closed months that have transactions (marked isSeen = true unless
 *   it is the active end-of-month trigger target).
 * - Always generates the immediately preceding closed month (even if empty, suppressed from pop-up).
 * - Generates the current closing month when on the last day at/after 18:00.
 * - Recalculates any existing or affected months while preserving existing `isSeen`.
 */
export function computeSyncedMonthlyReports(params: SyncMonthlyReportsParams): MonthlyReport[] {
  const {
    transactions,
    accounts,
    categories,
    budgets,
    exchangeRates = [],
    existingReports,
    baseCurrency,
    now = new Date(),
    affectedMonthYears = [],
  } = params;

  const currentMonthYear = toMonthYear(now);
  const previousMonthYear = getPreviousMonthYear(currentMonthYear, 1);
  const triggerTarget = getEndOfMonthTriggerTarget(now);

  const existingMap = new Map<string, MonthlyReport>();
  for (const r of existingReports) {
    existingMap.set(r.monthYear, r);
  }

  const targetMonths = new Set<string>();

  // 1. Always include the immediately preceding closed month (handles empty-month zero-state too)
  targetMonths.add(previousMonthYear);

  // 2. If inside the end-of-month trigger window (last day >= 18:00 or days 1-3), include trigger month
  if (triggerTarget) {
    targetMonths.add(triggerTarget.monthYear);
  }

  // 3. Backfill all past closed months that have at least one non-deleted transaction
  for (const tx of transactions) {
    if (tx.deletedAt != null) continue;
    const my = toMonthYear(tx.occurredAt);
    if (my < currentMonthYear) {
      targetMonths.add(my);
    }
  }

  // 4. Keep any existing report months up to date (plus explicitly affected months if closed or existing)
  for (const r of existingReports) {
    targetMonths.add(r.monthYear);
  }
  for (const my of affectedMonthYears) {
    if (my < currentMonthYear || existingMap.has(my) || triggerTarget?.monthYear === my) {
      targetMonths.add(my);
    }
  }

  const nowIso = now.toISOString();
  const nextReports: MonthlyReport[] = [];

  for (const monthYear of targetMonths) {
    const existing = existingMap.get(monthYear);
    const isTriggerMonth = triggerTarget?.monthYear === monthYear;

    // Initial seen state for brand-new reports:
    // - Trigger target month -> false (unless empty, handled below)
    // - Historical backfill months -> true (populate archive without spamming pop-ups)
    const provisionalSeen = existing ? existing.isSeen : !isTriggerMonth;

    const built = buildMonthlyReport({
      monthYear,
      transactions,
      accounts,
      categories,
      budgets,
      exchangeRates,
      baseCurrency,
      isSeen: provisionalSeen,
      generatedAt: nowIso,
    });

    // Empty months never trigger the pop-up and don't show a spurious "New" badge
    if (built.isEmpty && !existing) {
      built.isSeen = true;
    }

    nextReports.push(built);
  }

  nextReports.sort((a, b) => b.monthYear.localeCompare(a.monthYear));
  return nextReports;
}
