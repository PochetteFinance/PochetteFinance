import type {
  FinanceAnalyticsBundle,
  FinancialInsight,
} from '@/types/analytics';
import type {
  Account,
  Category,
  ExchangeRate,
  RecurrenceFrequency,
  RecurringRule,
  SavingsGoal,
  Transaction,
} from '@/types/domain';
import { daysBetween } from '@/utils/date';
import { getGoalCurrentMinor } from '@/utils/goals';
import {
  convertMinorAmount,
  formatMoney,
  formatPercentage,
  resolveExchangeRate,
  safeDivide,
} from '@/utils/money';

export interface GenerateOfflineInsightsParams {
  bundle: Omit<FinanceAnalyticsBundle, 'insights'> & {
    insights?: FinancialInsight[];
  };
  transactions: readonly Transaction[];
  accounts: readonly Account[];
  categories: readonly Category[];
  recurringRules: readonly RecurringRule[];
  savingsGoals?: readonly SavingsGoal[];
  exchangeRates?: readonly ExchangeRate[];
  baseCurrency: string;
  now?: Date;
}

function getBaseAmount(tx: Transaction, baseCurrency: string): number | null {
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

export function normalizeRecurringToMonthlyMinor(
  amountMinor: number,
  frequency: RecurrenceFrequency,
  customIntervalDays?: number | null,
): number {
  switch (frequency) {
    case 'weekly':
      return Math.round((amountMinor * 52) / 12);
    case 'biweekly':
      return Math.round((amountMinor * 26) / 12);
    case 'monthly':
      return Math.round(amountMinor);
    case 'quarterly':
      return Math.round(amountMinor / 3);
    case 'yearly':
      return Math.round(amountMinor / 12);
    case 'custom_days': {
      const interval = Math.max(1, customIntervalDays ?? 30);
      return Math.round((amountMinor * 30.4375) / interval);
    }
  }
}

function computeMedian(sortedAsc: readonly number[]): number {
  const n = sortedAsc.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return sortedAsc[mid];
  return (sortedAsc[mid - 1] + sortedAsc[mid]) / 2;
}

export function generateOfflineInsights(
  params: GenerateOfflineInsightsParams,
): FinancialInsight[] {
  const {
    bundle,
    transactions,
    recurringRules,
    savingsGoals = [],
    exchangeRates = [],
    baseCurrency,
    now = new Date(),
  } = params;

  const { summary, categoryBreakdown, budgetStatuses, recurringVsOneTime } = bundle;
  const insights: FinancialInsight[] = [];

  const startMs = new Date(summary.range.startIso).getTime();
  const endMs = new Date(summary.range.endIso).getTime();

  // Extract reportable expense transactions within the active range
  const periodExpenses: { tx: Transaction; amountMinor: number }[] = [];
  for (const tx of transactions) {
    if (tx.deletedAt != null || tx.isExcludedFromReports) continue;
    if (tx.type !== 'expense') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;
    const amt = getBaseAmount(tx, baseCurrency);
    if (amt !== null && amt > 0) {
      periodExpenses.push({ tx, amountMinor: amt });
    }
  }

  // 1. Budget exceeded / approaching alerts
  const exceededBudgets = budgetStatuses.filter((b) => b.health === 'exceeded');
  if (exceededBudgets.length > 0) {
    const worst = exceededBudgets[0];
    const overMinor = Math.max(0, worst.spentMinor - worst.effectiveLimitMinor);
    insights.push({
      id: `budget_exceeded_${worst.budgetId}`,
      kind: 'fact',
      severity: 'warning',
      priority: 96,
      title: `${worst.name} budget exceeded`,
      body:
        exceededBudgets.length === 1
          ? `You have spent ${formatMoney(worst.spentMinor, worst.currencyCode)} against your ${formatMoney(worst.effectiveLimitMinor, worst.currencyCode)} limit (${formatMoney(overMinor, worst.currencyCode)} over).`
          : `${worst.name} is ${formatMoney(overMinor, worst.currencyCode)} over limit, and ${exceededBudgets.length - 1} other budget${exceededBudgets.length - 1 > 1 ? 's are' : ' is'} also exceeded.`,
      metricLabel: formatPercentage(worst.utilizationPct, 0),
      categoryId: worst.categoryIds.length === 1 ? worst.categoryIds[0] : undefined,
    });
  } else {
    const approachingBudgets = budgetStatuses.filter((b) => b.health === 'approaching');
    if (approachingBudgets.length > 0) {
      const top = approachingBudgets[0];
      insights.push({
        id: `budget_approaching_${top.budgetId}`,
        kind: 'fact',
        severity: 'warning',
        priority: 86,
        title: `${top.name} budget nearing limit`,
        body: `You have used ${formatPercentage(top.utilizationPct, 0)} of ${formatMoney(top.effectiveLimitMinor, top.currencyCode)} with ${formatMoney(Math.max(0, top.remainingMinor), top.currencyCode)} remaining${top.daysRemaining > 0 ? ` (${formatMoney(top.dailyAllowanceMinor, top.currencyCode)}/day left)` : ''}.`,
        metricLabel: formatPercentage(top.utilizationPct, 0),
        categoryId: top.categoryIds.length === 1 ? top.categoryIds[0] : undefined,
      });
    }
  }

  // 2. Top category MoM / period-over-period increase or decrease (ONLY when prior period had real spend)
  const comparableCategories = categoryBreakdown.filter(
    (c) => c.previousAmountMinor > 0 && c.deltaPct !== null && Math.abs(c.deltaPct) >= 15,
  );
  if (comparableCategories.length > 0) {
    // Prioritize highest absolute swing
    const topSwing = [...comparableCategories].sort(
      (a, b) =>
        Math.abs(b.amountMinor - b.previousAmountMinor) -
        Math.abs(a.amountMinor - a.previousAmountMinor),
    )[0];
    const delta = topSwing.deltaPct!;
    const increased = delta > 0;
    const diffMinor = Math.abs(topSwing.amountMinor - topSwing.previousAmountMinor);

    insights.push({
      id: `category_mom_${topSwing.categoryId}`,
      kind: 'fact',
      severity: increased ? 'warning' : 'positive',
      priority: 88,
      title: `${topSwing.categoryName} ${increased ? 'rose' : 'dropped'} ${formatPercentage(Math.abs(delta), 0)}`,
      body: `You spent ${formatMoney(topSwing.amountMinor, baseCurrency)} on ${topSwing.categoryName}, which is ${formatMoney(diffMinor, baseCurrency)} ${increased ? 'more' : 'less'} than the previous period (${formatMoney(topSwing.previousAmountMinor, baseCurrency)}).`,
      metricLabel: formatPercentage(delta, 0, true),
      categoryId: topSwing.categoryId,
      relatedTransactionIds: topSwing.transactionIds,
    });
  }

  // 3. Month-end spending projection (STRICT GUARD: month preset, >= 5 days elapsed, >= 3 expenses)
  if (
    summary.range.preset === 'month' &&
    periodExpenses.length >= 3 &&
    summary.expenseMinor > 0
  ) {
    const nowMs = now.getTime();
    if (nowMs >= startMs && nowMs <= endMs) {
      const rangeStart = new Date(startMs);
      const totalDaysInMonth = daysBetween(summary.range.startIso, summary.range.endIso);
      const startDayMs = new Date(
        rangeStart.getFullYear(),
        rangeStart.getMonth(),
        rangeStart.getDate(),
      ).getTime();
      const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const daysElapsed = Math.round((todayMs - startDayMs) / 86_400_000) + 1;
      const daysRemaining = totalDaysInMonth - daysElapsed;

      if (daysElapsed >= 5 && daysRemaining > 0) {
        const projectedMinor = Math.round(
          (summary.expenseMinor / daysElapsed) * totalDaysInMonth,
        );
        const dailyPaceMinor = Math.round(summary.expenseMinor / daysElapsed);

        insights.push({
          id: `projection_month_end_${rangeStart.getFullYear()}_${rangeStart.getMonth() + 1}`,
          kind: 'projection',
          severity:
            summary.incomeMinor > 0 && projectedMinor > summary.incomeMinor
              ? 'warning'
              : 'neutral',
          priority: 85,
          title: 'Month-end spending projection',
          body: `Based on ${daysElapsed} days of activity (${formatMoney(dailyPaceMinor, baseCurrency)}/day), your projected month-end spend is ${formatMoney(projectedMinor, baseCurrency)}. This is a pace estimate, not a guaranteed outcome.`,
          metricLabel: formatMoney(projectedMinor, baseCurrency, { compact: true }),
        });
      }
    }
  }

  // 4. Spending anomaly detection (single expense > 2.5x median & meaningful share)
  let anomalyTransactionId: string | null = null;
  if (periodExpenses.length >= 4) {
    const sortedAmounts = periodExpenses
      .map((e) => e.amountMinor)
      .sort((a, b) => a - b);
    const median = computeMedian(sortedAmounts);
    const largest = periodExpenses.reduce((max, item) =>
      item.amountMinor > max.amountMinor ? item : max,
    );

    if (
      median > 0 &&
      largest.amountMinor > median * 2.5 &&
      largest.amountMinor >= summary.expenseMinor * 0.2
    ) {
      anomalyTransactionId = largest.tx.id;
      const merchantLabel = largest.tx.merchant.trim() || 'A single transaction';
      const multiple = (largest.amountMinor / median).toFixed(1);
      insights.push({
        id: `anomaly_${largest.tx.id}`,
        kind: 'fact',
        severity: 'warning',
        priority: 84,
        title: 'Unusually large expense detected',
        body: `${merchantLabel} (${formatMoney(largest.amountMinor, baseCurrency)}) is ${multiple}x your typical median expense of ${formatMoney(Math.round(median), baseCurrency)} this period.`,
        metricLabel: formatMoney(largest.amountMinor, baseCurrency, { compact: true }),
        categoryId: largest.tx.categoryId ?? undefined,
        relatedTransactionIds: [largest.tx.id],
      });
    }
  }

  // 5. Net savings & savings rate summary (ONLY when income > 0)
  if (summary.incomeMinor > 0 && summary.savingsRatePct !== null) {
    const rate = summary.savingsRatePct;
    const severity: FinancialInsight['severity'] =
      rate >= 20 ? 'positive' : rate < 0 ? 'warning' : 'neutral';
    insights.push({
      id: `savings_rate_${summary.range.label}`,
      kind: 'fact',
      severity,
      priority: 80,
      title:
        summary.netSavingsMinor >= 0
          ? `Saved ${formatPercentage(rate, 1)} of income`
          : 'Expenses exceeded income',
      body:
        summary.netSavingsMinor >= 0
          ? `You retained ${formatMoney(summary.netSavingsMinor, baseCurrency)} out of ${formatMoney(summary.incomeMinor, baseCurrency)} earned during ${summary.range.label}.`
          : `Spending (${formatMoney(summary.expenseMinor, baseCurrency)}) exceeded income (${formatMoney(summary.incomeMinor, baseCurrency)}) by ${formatMoney(Math.abs(summary.netSavingsMinor), baseCurrency)}.`,
      metricLabel: formatPercentage(rate, 0, true),
    });
  }

  // 6. Top category share of expenses (when >= 2 categories and share >= 25%)
  if (categoryBreakdown.length >= 2 && categoryBreakdown[0].sharePct >= 25) {
    const topCat = categoryBreakdown[0];
    insights.push({
      id: `top_category_share_${topCat.categoryId}`,
      kind: 'fact',
      severity: 'neutral',
      priority: 74,
      title: `${topCat.categoryName} leads your spending`,
      body: `${topCat.categoryName} accounts for ${formatPercentage(topCat.sharePct, 0)} of expenses (${formatMoney(topCat.amountMinor, baseCurrency)} across ${topCat.transactionCount} transaction${topCat.transactionCount === 1 ? '' : 's'}).`,
      metricLabel: formatPercentage(topCat.sharePct, 0),
      categoryId: topCat.categoryId,
      relatedTransactionIds: topCat.transactionIds,
    });
  }

  // 7. Average daily spend & remaining daily allowance
  if (summary.expenseMinor > 0 && periodExpenses.length >= 2) {
    const overallBudget = budgetStatuses.find((b) => b.categoryIds.length === 0 && b.daysRemaining > 0);
    insights.push({
      id: `daily_spend_${summary.range.label}`,
      kind: 'fact',
      severity: 'neutral',
      priority: 70,
      title: `Averaging ${formatMoney(summary.averageDailyExpenseMinor, baseCurrency)}/day`,
      body: overallBudget
        ? `Your daily spend averages ${formatMoney(summary.averageDailyExpenseMinor, baseCurrency)}. To stay within your ${overallBudget.name} budget, keep daily spending under ${formatMoney(overallBudget.dailyAllowanceMinor, overallBudget.currencyCode)} for the remaining ${overallBudget.daysRemaining} days.`
        : `Across ${periodExpenses.length} expenses in ${summary.range.label}, your daily spending pace is ${formatMoney(summary.averageDailyExpenseMinor, baseCurrency)}/day.`,
      metricLabel: `${formatMoney(summary.averageDailyExpenseMinor, baseCurrency, { compact: true })}/d`,
    });
  }

  // 8. Recurring commitments & subscription share
  const activeExpenseRules = recurringRules.filter(
    (r) => r.deletedAt == null && !r.isPaused && r.type === 'expense',
  );
  if (activeExpenseRules.length > 0 || recurringVsOneTime.recurringMinor > 0) {
    let monthlyRecurringCommitment = 0;
    let subscriptionCount = 0;
    for (const rule of activeExpenseRules) {
      if (rule.isSubscription) subscriptionCount += 1;
      const monthlyNative = normalizeRecurringToMonthlyMinor(
        rule.amountMinor,
        rule.frequency,
        rule.customIntervalDays,
      );
      if (rule.currencyCode.toUpperCase() === baseCurrency.toUpperCase()) {
        monthlyRecurringCommitment += monthlyNative;
      } else {
        const rate = resolveExchangeRate(rule.currencyCode, baseCurrency, exchangeRates);
        const conv = convertMinorAmount(monthlyNative, rule.currencyCode, baseCurrency, rate?.rate);
        if (conv !== null) monthlyRecurringCommitment += conv;
      }
    }

    const displayAmount =
      monthlyRecurringCommitment > 0
        ? monthlyRecurringCommitment
        : recurringVsOneTime.recurringMinor;

    if (displayAmount > 0) {
      const shareText =
        recurringVsOneTime.recurringPct > 0
          ? ` Recurring items represent ${formatPercentage(recurringVsOneTime.recurringPct, 0)} of this period's expenses.`
          : '';
      insights.push({
        id: 'recurring_commitments_summary',
        kind: 'fact',
        severity: 'neutral',
        priority: 68,
        title: 'Recurring monthly commitments',
        body:
          activeExpenseRules.length > 0
            ? `${activeExpenseRules.length} active recurring expense${activeExpenseRules.length === 1 ? '' : 's'}${subscriptionCount > 0 ? ` (${subscriptionCount} subscription${subscriptionCount === 1 ? '' : 's'})` : ''} total ~${formatMoney(displayAmount, baseCurrency)}/month.${shareText}`
            : `Confirmed recurring expenses totaled ${formatMoney(displayAmount, baseCurrency)} this period (${formatPercentage(recurringVsOneTime.recurringPct, 0)} of expenses).`,
        metricLabel: `${formatMoney(displayAmount, baseCurrency, { compact: true })}/mo`,
      });
    }
  }

  // 9. Consecutive week spending decrease / increase streak (STRICT: requires >= 3 weeks with real data)
  const weeklyTotals: number[] = [];
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffToMon = (todayStart.getDay() + 6) % 7;
  const currentWeekMon = new Date(
    todayStart.getFullYear(),
    todayStart.getMonth(),
    todayStart.getDate() - diffToMon,
  );

  // Check last 4 completed weeks (oldest -> newest)
  for (let w = 4; w >= 1; w--) {
    const wStart = new Date(
      currentWeekMon.getFullYear(),
      currentWeekMon.getMonth(),
      currentWeekMon.getDate() - w * 7,
      0,
      0,
      0,
      0,
    ).getTime();
    const wEnd = new Date(
      currentWeekMon.getFullYear(),
      currentWeekMon.getMonth(),
      currentWeekMon.getDate() - (w - 1) * 7 - 1,
      23,
      59,
      59,
      999,
    ).getTime();

    let weekSum = 0;
    for (const tx of transactions) {
      if (tx.deletedAt != null || tx.isExcludedFromReports || tx.type !== 'expense') continue;
      const ts = new Date(tx.occurredAt).getTime();
      if (ts < wStart || ts > wEnd) continue;
      const amt = getBaseAmount(tx, baseCurrency);
      if (amt !== null) weekSum += amt;
    }
    weeklyTotals.push(weekSum);
  }

  const recentThree = weeklyTotals.slice(-3);
  if (recentThree.every((v) => v > 0)) {
    const isDecreasingStreak = recentThree[2] < recentThree[1] && recentThree[1] < recentThree[0];
    const isIncreasingStreak = recentThree[2] > recentThree[1] && recentThree[1] > recentThree[0];

    if (isDecreasingStreak) {
      const dropPct = safeDivide(recentThree[0] - recentThree[2], recentThree[0]);
      insights.push({
        id: 'weekly_streak_down',
        kind: 'fact',
        severity: 'positive',
        priority: 66,
        title: '3-week spending decline streak',
        body: `Weekly spending fell for 3 consecutive weeks, moving from ${formatMoney(recentThree[0], baseCurrency)} down to ${formatMoney(recentThree[2], baseCurrency)}${dropPct !== null ? ` (−${formatPercentage(dropPct * 100, 0)})` : ''}.`,
        metricLabel: '3 wks ↓',
      });
    } else if (isIncreasingStreak) {
      const risePct = safeDivide(recentThree[2] - recentThree[0], recentThree[0]);
      insights.push({
        id: 'weekly_streak_up',
        kind: 'fact',
        severity: 'warning',
        priority: 66,
        title: '3-week spending rise streak',
        body: `Weekly spending climbed for 3 consecutive weeks, rising from ${formatMoney(recentThree[0], baseCurrency)} to ${formatMoney(recentThree[2], baseCurrency)}${risePct !== null ? ` (+${formatPercentage(risePct * 100, 0)})` : ''}.`,
        metricLabel: '3 wks ↑',
      });
    }
  }

  // 10. Largest single expense (non-repetitive: skip if already reported as anomaly)
  if (periodExpenses.length >= 3) {
    const largest = periodExpenses.reduce((max, item) =>
      item.amountMinor > max.amountMinor ? item : max,
    );
    if (largest.tx.id !== anomalyTransactionId) {
      const merchantLabel = largest.tx.merchant.trim() || 'Expense';
      const share = safeDivide(largest.amountMinor, summary.expenseMinor);
      insights.push({
        id: `largest_expense_${largest.tx.id}`,
        kind: 'fact',
        severity: 'neutral',
        priority: 60,
        title: `Largest expense: ${merchantLabel}`,
        body: `${formatMoney(largest.amountMinor, baseCurrency)} at ${merchantLabel}${share !== null ? ` (${formatPercentage(share * 100, 0)} of period spend)` : ''}.`,
        metricLabel: formatMoney(largest.amountMinor, baseCurrency, { compact: true }),
        categoryId: largest.tx.categoryId ?? undefined,
        relatedTransactionIds: [largest.tx.id],
      });
    }
  }

  // 11. Recurring transaction candidate suggestion (same merchant >= 2 distinct months, similar amount, no active rule)
  const existingRuleTitles = new Set(
    recurringRules
      .filter((r) => r.deletedAt == null)
      .map((r) => r.title.trim().toLowerCase()),
  );

  const merchantHistory = new Map<
    string,
    { displayName: string; months: Set<string>; amounts: number[]; ids: string[] }
  >();

  for (const tx of transactions) {
    if (
      tx.deletedAt != null ||
      tx.isExcludedFromReports ||
      tx.type !== 'expense' ||
      tx.recurringId != null
    ) {
      continue;
    }
    const displayName = tx.merchant.trim();
    if (!displayName) continue;
    const key = displayName.toLowerCase();
    if (existingRuleTitles.has(key)) continue;

    const amt = getBaseAmount(tx, baseCurrency);
    if (amt === null || amt <= 0) continue;

    const d = new Date(tx.occurredAt);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const entry = merchantHistory.get(key);
    if (entry) {
      entry.months.add(monthKey);
      entry.amounts.push(amt);
      entry.ids.push(tx.id);
    } else {
      merchantHistory.set(key, {
        displayName,
        months: new Set([monthKey]),
        amounts: [amt],
        ids: [tx.id],
      });
    }
  }

  let bestCandidate: {
    displayName: string;
    avgMinor: number;
    monthsCount: number;
    ids: string[];
  } | null = null;

  for (const entry of merchantHistory.values()) {
    if (entry.months.size < 2 || entry.amounts.length < 2) continue;
    const avg = entry.amounts.reduce((a, b) => a + b, 0) / entry.amounts.length;
    const allWithinTolerance = entry.amounts.every((a) => Math.abs(a - avg) <= avg * 0.15);
    if (!allWithinTolerance) continue;
    if (!bestCandidate || avg > bestCandidate.avgMinor) {
      bestCandidate = {
        displayName: entry.displayName,
        avgMinor: Math.round(avg),
        monthsCount: entry.months.size,
        ids: entry.ids,
      };
    }
  }

  if (bestCandidate) {
    insights.push({
      id: `recurring_candidate_${bestCandidate.displayName.toLowerCase()}`,
      kind: 'suggestion',
      severity: 'neutral',
      priority: 64,
      title: `Track ${bestCandidate.displayName} as recurring?`,
      body: `You paid ${bestCandidate.displayName} ~${formatMoney(bestCandidate.avgMinor, baseCurrency)} across ${bestCandidate.monthsCount} separate months. Adding a recurring rule keeps bills predictable.`,
      metricLabel: `${formatMoney(bestCandidate.avgMinor, baseCurrency, { compact: true })}/mo`,
      relatedTransactionIds: bestCandidate.ids,
    });
  }

  // 12. Savings goal suggestion (only if active incomplete goals exist & positive savings)
  const activeGoals = savingsGoals.filter((g) => {
    if (g.deletedAt != null || g.isArchived || g.isCompleted) return false;
    const current = getGoalCurrentMinor(g, params.accounts, exchangeRates);
    return g.targetAmountMinor > current;
  });
  if (activeGoals.length > 0 && summary.netSavingsMinor > 0) {
    const primaryGoal = activeGoals[0];
    const current = getGoalCurrentMinor(primaryGoal, params.accounts, exchangeRates);
    const remaining = Math.max(0, primaryGoal.targetAmountMinor - current);
    const remainingBase =
      primaryGoal.currencyCode.toUpperCase() === baseCurrency.toUpperCase()
        ? remaining
        : convertMinorAmount(
            remaining,
            primaryGoal.currencyCode,
            baseCurrency,
            resolveExchangeRate(primaryGoal.currencyCode, baseCurrency, exchangeRates)?.rate,
          );
    if (remainingBase !== null && remainingBase > 0) {
      const monthsEstimate = Math.ceil(remainingBase / summary.netSavingsMinor);
      if (monthsEstimate > 0 && monthsEstimate <= 120) {
        insights.push({
          id: `goal_pace_${primaryGoal.id}`,
          kind: 'suggestion',
          severity: 'positive',
          priority: 62,
          title: `${primaryGoal.name} goal outlook`,
          body: `You need ${formatMoney(remaining, primaryGoal.currencyCode)} more for ${primaryGoal.name}. Directing your current monthly surplus could reach it in ~${monthsEstimate} month${monthsEstimate === 1 ? '' : 's'}.`,
          metricLabel: `~${monthsEstimate} mo`,
        });
      }
    }
  }

  insights.sort((a, b) => b.priority - a.priority);
  return insights;
}
