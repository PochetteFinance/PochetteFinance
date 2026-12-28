import type {
  AdvisorFollowUpChip,
  AdvisorHorizonPoint,
  AdvisorPillar,
  AdvisorPillarStatus,
  AdvisorReport,
  AdvisorScenarioSnapshot,
  AdvisorVerdict,
  AssistantMessage,
  BudgetStatus,
  FinanceAnalyticsBundle,
} from '@/types/analytics';
import type {
  Account,
  AccountType,
  Category,
  ExchangeRate,
  IouItem,
  IouPerson,
  RecurringOccurrence,
  RecurringRule,
  SavingsGoal,
  Transaction,
} from '@/types/domain';
import {
  advanceRecurrenceDate,
  formatShortDate,
  getPeriodRange,
  toDateKey,
} from '@/utils/date';
import {
  convertMinorAmount,
  formatMoney,
  formatPercentage,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import {
  computeAnalyticsBundle,
  computeVehicleAnalytics,
  getTransactionBaseAmountMinor,
} from '@/services/analytics/engine';
import { normalizeRecurringToMonthlyMinor } from '@/services/insights/engine';
import { applyNetShareToTransactions } from '@/services/ious/engine';

export interface AdvisorContext {
  accounts: readonly Account[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
  budgets: readonly import('@/types/domain').Budget[];
  recurringRules: readonly RecurringRule[];
  savingsGoals: readonly SavingsGoal[];
  vehicles: readonly import('@/types/domain').Vehicle[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  goalContributions?: readonly import('@/types/domain').GoalContribution[];
  recurringOccurrences?: readonly RecurringOccurrence[];
  iouPeople?: readonly IouPerson[];
  iouItems?: readonly IouItem[];
  includeIousInNetWorth?: boolean;
  now?: Date;
}

export const SUGGESTED_ADVISOR_PROMPTS: readonly string[] = [
  'I want to plan a trip to Italy — can I afford it?',
  'Can I buy a $1,200 laptop if I sell my old one for $400?',
  'Will I make it to the end of the month?',
  'Forecast my next 3 months',
  'Where is my money leaking?',
  'How much can I safely spend this month?',
];

const EVERYDAY_SPENDABLE_TYPES: ReadonlySet<AccountType> = new Set([
  'cash',
  'bank',
  'debit',
]);

const PROTECTED_SAVINGS_TYPES: ReadonlySet<AccountType> = new Set([
  'savings',
]);

interface ScheduledEvent {
  ruleId: string;
  title: string;
  type: 'expense' | 'income';
  amountMinor: number;
  dateKey: string;
}

export interface DayRunwaySimulation {
  startingCashMinor: number;
  endingCashMinor: number;
  lowestBalanceMinor: number;
  lowestBalanceDateKey: string;
  firstNegativeDateKey: string | null;
  /** The specific upcoming bill that pushes the balance negative (if any) */
  triggerBill: ScheduledEvent | null;
  upcomingBillsMinor: number;
  upcomingIncomeMinor: number;
  projectedVariableMinor: number;
  upcomingBills: ScheduledEvent[];
  upcomingIncome: ScheduledEvent[];
}

export interface AdvisorCategorySpike {
  categoryId: string;
  categoryName: string;
  amountMinor: number;
  previousAmountMinor: number;
  deltaMinor: number;
  deltaPct: number;
  sharePct: number;
}

export interface AdvisorMerchantDriver {
  merchant: string;
  amountMinor: number;
  transactionCount: number;
  sharePct: number;
}

export interface AdvisorSpendingAnomaly {
  transactionId: string;
  label: string;
  categoryName: string | null;
  amountMinor: number;
  dateKey: string;
  shareOfVariablePct: number;
  ratioToMedian: number;
}

export interface AdvisorBudgetPaceRisk {
  budgetId: string;
  name: string;
  currencyCode: string;
  utilizationPct: number;
  projectedUtilizationPct: number;
  paceGapPct: number;
  remainingMinor: number;
  daysRemaining: number;
  health: 'healthy' | 'approaching' | 'exceeded';
}

export interface AdvisorCreditAlert {
  accountId: string;
  accountName: string;
  currencyCode: string;
  balanceMinor: number;
  creditLimitMinor: number;
  utilizationPct: number;
}

export interface AdvisorUpcomingRenewal {
  kind: 'lumpy_bill' | 'vehicle_service' | 'vehicle_insurance';
  title: string;
  dateKey: string;
  daysUntil: number;
  amountMinor: number | null;
}

export interface AdvisorFinancialSignals {
  currentDailyVariableMinor: number;
  historicalDailyVariableMinor: number;
  /** % change of current daily variable spend vs prior 2-month daily pace; null if insufficient history */
  velocityDeltaPct: number | null;
  projectedMonthIncomeMinor: number;
  projectedMonthExpenseMinor: number;
  projectedMonthNetMinor: number;
  projectedSavingsRatePct: number | null;
  lastMonthExpenseMinor: number;
  /** % change of projected month-end total expense vs last month's full expense */
  projectedVsLastMonthPct: number | null;
  monthElapsedPct: number;
  fixedToIncomePct: number | null;
  goalFundingGapMinor: number;
  /** Months of expected expenses covered by spendable cash + protected savings; null if expense is 0 */
  emergencyFundMonths: number | null;
  /** Average monthly goal contributions over the past 90 days in base currency */
  recentGoalContributionMonthlyMinor: number;
  /** Total active credit card & loan liabilities in base currency */
  liabilitiesMinor: number;
  /** Total net worth (assets minus liabilities) in base currency */
  netWorthMinor: number;
  /** Credit cards at or above 30% utilization */
  creditAlerts: AdvisorCreditAlert[];
  /** Upcoming non-monthly lumpy bills and vehicle service/insurance renewals in the next 90 days */
  upcomingRenewals: AdvisorUpcomingRenewal[];
  /** Currencies that could not be converted to baseCurrency due to missing exchange rates */
  missingFxCurrencies: string[];
  categorySpikes: AdvisorCategorySpike[];
  topMerchants: AdvisorMerchantDriver[];
  anomalies: AdvisorSpendingAnomaly[];
  budgetPaceRisks: AdvisorBudgetPaceRisk[];
}

export interface AdvisorBaseline {
  asOf: Date;
  baseCurrency: string;
  monthLabel: string;
  monthEndDateKey: string;
  monthEndLabel: string;
  elapsedDays: number;
  totalDaysInMonth: number;
  daysLeftAfterToday: number;
  remainingDaysInclusive: number;
  spendableCashMinor: number;
  protectedSavingsMinor: number;
  otherLiquidMinor: number;
  usedOtherFallback: boolean;
  isEmptyLedger: boolean;
  projectedDailyVariableMinor: number;
  expectedMonthlyIncomeMinor: number;
  expectedMonthlyExpenseMinor: number;
  avgMonthlySavingsMinor: number;
  monthlyRecurringExpenseMinor: number;
  monthlyRecurringIncomeMinor: number;
  requiredGoalMonthlyMinor: number;
  safetyBufferMinor: number;
  runway: DayRunwaySimulation;
  cashSafeToSpendMinor: number;
  safeToSpendMinor: number;
  dailySafeAllowanceMinor: number;
  overallBudget: BudgetStatus | null;
  budgetStatuses: BudgetStatus[];
  thisMonthBundle: FinanceAnalyticsBundle;
  activeGoals: SavingsGoal[];
  baselineHorizon: AdvisorHorizonPoint[];
  signals: AdvisorFinancialSignals;
}

function createMessageId(): string {
  const randomUuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID;
  if (typeof randomUuid === 'function') {
    return randomUuid.call((globalThis as { crypto: { randomUUID: () => string } }).crypto);
  }
  return `adv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
}

function formatDateKeyShort(dateKey: string): string {
  return formatShortDate(parseDateKey(dateKey));
}

function formatMonthShort(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString('en-US', { month: 'short' });
}

function formatMonthLong(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

function formatActionPhrase(
  itemLabel: string | undefined,
  amountBaseMinor: number,
  cur: string,
): string {
  const amt = formatMoney(amountBaseMinor, cur);
  if (itemLabel) return `buying ${itemLabel} (${amt})`;
  return `spending ${amt}`;
}

function formatSubjectTitle(
  itemLabel: string | undefined,
  amountBaseMinor: number,
  cur: string,
): string {
  const amt = formatMoney(amountBaseMinor, cur);
  if (itemLabel) return `${itemLabel} (${amt})`;
  return `this ${amt} purchase`;
}

function convertToBase(
  amountMinor: number,
  fromCurrency: string,
  baseCurrency: string,
  exchangeRates: readonly ExchangeRate[],
): number | null {
  if (fromCurrency.toUpperCase() === baseCurrency.toUpperCase()) {
    return Math.round(amountMinor);
  }
  const rate = resolveExchangeRate(fromCurrency, baseCurrency, exchangeRates);
  return convertMinorAmount(amountMinor, fromCurrency, baseCurrency, rate?.rate);
}

function getScheduledOccurrencesInWindow(
  rules: readonly RecurringRule[],
  occurrences: readonly RecurringOccurrence[] | undefined,
  startDateKey: string,
  endDateKey: string,
  baseCurrency: string,
  exchangeRates: readonly ExchangeRate[],
): ScheduledEvent[] {
  const settledKeys = new Set<string>();
  const rescheduledByKey = new Map<string, string>();
  if (occurrences) {
    for (const occ of occurrences) {
      if (occ.status === 'confirmed' || occ.status === 'skipped') {
        settledKeys.add(`${occ.recurringId}::${occ.dueDate}`);
      } else if (
        occ.status === 'rescheduled' &&
        occ.rescheduledTo &&
        /^\d{4}-\d{2}-\d{2}$/.test(occ.rescheduledTo)
      ) {
        settledKeys.add(`${occ.recurringId}::${occ.dueDate}`);
        rescheduledByKey.set(`${occ.recurringId}::${occ.dueDate}`, occ.rescheduledTo);
      }
    }
  }

  const events: ScheduledEvent[] = [];

  for (const rule of rules) {
    if (rule.deletedAt != null || rule.isPaused) continue;
    if (rule.type !== 'expense' && rule.type !== 'income') continue;
    const baseAmt = convertToBase(rule.amountMinor, rule.currencyCode, baseCurrency, exchangeRates);
    if (baseAmt === null || baseAmt <= 0) continue;

    // Emit any occurrence explicitly rescheduled into this window
    for (const [key, targetDate] of rescheduledByKey.entries()) {
      if (!key.startsWith(`${rule.id}::`)) continue;
      if (targetDate >= startDateKey && targetDate <= endDateKey) {
        events.push({
          ruleId: rule.id,
          title: rule.title,
          type: rule.type,
          amountMinor: baseAmt,
          dateKey: targetDate,
        });
      }
    }

    let due = rule.nextDueDate;
    let safetyCounter = 0;

    while (due < startDateKey && safetyCounter < 120) {
      const next = advanceRecurrenceDate(due, rule.frequency, rule.customIntervalDays);
      if (next <= due) break;
      due = next;
      safetyCounter += 1;
    }

    while (due <= endDateKey && safetyCounter < 180) {
      if (rule.endDate && due > rule.endDate) break;
      if (due >= startDateKey && !settledKeys.has(`${rule.id}::${due}`)) {
        events.push({
          ruleId: rule.id,
          title: rule.title,
          type: rule.type,
          amountMinor: baseAmt,
          dateKey: due,
        });
      }
      const next = advanceRecurrenceDate(due, rule.frequency, rule.customIntervalDays);
      if (next <= due) break;
      due = next;
      safetyCounter += 1;
    }
  }

  return events.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function summarizeCashflowInRange(
  transactions: readonly Transaction[],
  startIso: string,
  endIso: string,
  baseCurrency: string,
): { incomeMinor: number; expenseMinor: number; variableExpenseMinor: number } {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  let incomeMinor = 0;
  let expenseMinor = 0;
  let variableExpenseMinor = 0;

  for (const tx of transactions) {
    if (tx.deletedAt != null || tx.isExcludedFromReports) continue;
    if (tx.type !== 'expense' && tx.type !== 'income') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;
    const amt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (amt === null) continue;
    if (tx.type === 'income') {
      incomeMinor += amt;
    } else {
      expenseMinor += amt;
      if (tx.recurringId == null) {
        variableExpenseMinor += amt;
      }
    }
  }

  return { incomeMinor, expenseMinor, variableExpenseMinor };
}

function simulateRestOfMonthRunway(params: {
  now: Date;
  startingCashMinor: number;
  extraPurchaseTodayMinor: number;
  extraIncomeTodayMinor?: number;
  projectedDailyVariableMinor: number;
  scheduledEvents: readonly ScheduledEvent[];
  monthEndDay: number;
}): DayRunwaySimulation {
  const {
    now,
    startingCashMinor,
    extraPurchaseTodayMinor,
    extraIncomeTodayMinor = 0,
    projectedDailyVariableMinor,
    scheduledEvents,
    monthEndDay,
  } = params;

  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDay = now.getDate();

  const eventsByDay = new Map<string, ScheduledEvent[]>();
  const upcomingBills: ScheduledEvent[] = [];
  const upcomingIncome: ScheduledEvent[] = [];
  let upcomingBillsMinor = 0;
  let upcomingIncomeMinor = 0;

  for (const ev of scheduledEvents) {
    const arr = eventsByDay.get(ev.dateKey) ?? [];
    arr.push(ev);
    eventsByDay.set(ev.dateKey, arr);
    if (ev.type === 'expense') {
      upcomingBillsMinor += ev.amountMinor;
      upcomingBills.push(ev);
    } else {
      upcomingIncomeMinor += ev.amountMinor;
      upcomingIncome.push(ev);
    }
  }

  let balance = startingCashMinor + extraIncomeTodayMinor - extraPurchaseTodayMinor;
  const todayKey = toDateKey(now);
  let lowestBalanceMinor = balance;
  let lowestBalanceDateKey = todayKey;
  let firstNegativeDateKey: string | null = balance < 0 ? todayKey : null;
  let triggerBill: ScheduledEvent | null = null;
  let projectedVariableMinor = 0;

  for (let day = todayDay; day <= monthEndDay; day += 1) {
    const dateKey = toDateKey(new Date(year, month, day));
    const dayEvents = eventsByDay.get(dateKey);

    if (dayEvents) {
      for (const ev of dayEvents) {
        if (ev.type === 'income') balance += ev.amountMinor;
      }
      for (const ev of dayEvents) {
        if (ev.type === 'expense') {
          const prev = balance;
          balance -= ev.amountMinor;
          if (firstNegativeDateKey === null && prev >= 0 && balance < 0) {
            firstNegativeDateKey = dateKey;
            triggerBill = ev;
          }
        }
      }
    }

    if (day > todayDay && projectedDailyVariableMinor > 0) {
      balance -= projectedDailyVariableMinor;
      projectedVariableMinor += projectedDailyVariableMinor;
    }

    if (balance < lowestBalanceMinor) {
      lowestBalanceMinor = balance;
      lowestBalanceDateKey = dateKey;
    }
    if (firstNegativeDateKey === null && balance < 0) {
      firstNegativeDateKey = dateKey;
    }
  }

  // If cash went negative due to combined bills + variable spend, find the biggest bill on or before the dip
  if (firstNegativeDateKey && !triggerBill && upcomingBills.length > 0) {
    const billsBeforeDip = upcomingBills
      .filter((b) => b.dateKey <= firstNegativeDateKey!)
      .sort((a, b) => b.amountMinor - a.amountMinor);
    triggerBill = billsBeforeDip[0] ?? null;
  }

  return {
    startingCashMinor,
    endingCashMinor: balance,
    lowestBalanceMinor,
    lowestBalanceDateKey,
    firstNegativeDateKey,
    triggerBill,
    upcomingBillsMinor,
    upcomingIncomeMinor,
    projectedVariableMinor,
    upcomingBills,
    upcomingIncome,
  };
}

function projectMultiMonthHorizon(params: {
  now: Date;
  startingCashMinor: number;
  currentMonthRunwayEndMinor: number;
  currentMonthNetSavingsMinor: number;
  expectedMonthlyIncomeMinor: number;
  expectedMonthlyExpenseMinor: number;
  scenarioExtraByMonthOffset?: Record<number, number>;
  monthsAhead?: number;
}): AdvisorHorizonPoint[] {
  const {
    now,
    currentMonthRunwayEndMinor,
    currentMonthNetSavingsMinor,
    expectedMonthlyIncomeMinor,
    expectedMonthlyExpenseMinor,
    scenarioExtraByMonthOffset = {},
    monthsAhead = 3,
  } = params;

  const points: AdvisorHorizonPoint[] = [];
  const baseMonthlyNet = expectedMonthlyIncomeMinor - expectedMonthlyExpenseMinor;

  const m0Extra = scenarioExtraByMonthOffset[0] ?? 0;
  const m0End = currentMonthRunwayEndMinor - m0Extra;
  const m0Net = currentMonthNetSavingsMinor - m0Extra;
  points.push({
    monthLabel: formatMonthShort(now.getFullYear(), now.getMonth()),
    projectedEndBalanceMinor: m0End,
    projectedNetSavingsMinor: m0Net,
    shortfall: m0End < 0,
  });

  let runningBalance = m0End;
  for (let offset = 1; offset <= monthsAhead; offset += 1) {
    const targetDate = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const extra = scenarioExtraByMonthOffset[offset] ?? 0;
    const net = baseMonthlyNet - extra;
    runningBalance += net;
    points.push({
      monthLabel: formatMonthShort(targetDate.getFullYear(), targetDate.getMonth()),
      projectedEndBalanceMinor: runningBalance,
      projectedNetSavingsMinor: net,
      shortfall: runningBalance < 0,
    });
  }

  return points;
}

function detectVariableSpendingAnomalies(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  startIso: string,
  endIso: string,
  baseCurrency: string,
): AdvisorSpendingAnomaly[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  const items: { tx: Transaction; amountMinor: number }[] = [];
  let totalVarMinor = 0;

  for (const tx of transactions) {
    if (tx.deletedAt != null || tx.isExcludedFromReports) continue;
    if (tx.type !== 'expense' || tx.recurringId != null) continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;
    const amt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (amt === null || amt <= 0) continue;
    items.push({ tx, amountMinor: amt });
    totalVarMinor += amt;
  }

  if (items.length < 3 || totalVarMinor <= 0) return [];

  const sortedAmounts = items.map((i) => i.amountMinor).sort((a, b) => a - b);
  const mid = Math.floor(sortedAmounts.length / 2);
  const median =
    sortedAmounts.length % 2 === 1
      ? sortedAmounts[mid]
      : Math.round((sortedAmounts[mid - 1] + sortedAmounts[mid]) / 2);

  if (median <= 0) return [];

  const anomalies: AdvisorSpendingAnomaly[] = [];
  for (const { tx, amountMinor } of items) {
    const ratio = amountMinor / median;
    const sharePct = (amountMinor / totalVarMinor) * 100;
    if ((ratio >= 2.5 && sharePct >= 15) || (ratio >= 4 && sharePct >= 12)) {
      const categoryName = tx.categoryId ? (categoryNameById.get(tx.categoryId) ?? null) : null;
      const merchant = tx.merchant?.trim();
      const label =
        merchant && merchant.toLowerCase() !== 'merchant'
          ? merchant
          : (categoryName ?? 'Large one-off expense');
      anomalies.push({
        transactionId: tx.id,
        label,
        categoryName,
        amountMinor,
        dateKey: toDateKey(new Date(tx.occurredAt)),
        shareOfVariablePct: Number(sharePct.toFixed(1)),
        ratioToMedian: Number(ratio.toFixed(1)),
      });
    }
  }

  return anomalies.sort((a, b) => b.amountMinor - a.amountMinor).slice(0, 2);
}

function formatAdvisorMessageContent(report: AdvisorReport): string {
  const lines: string[] = [`${report.verdictTitle} — ${report.verdictSubtitle}`];
  for (const pillar of report.pillars.slice(0, 4)) {
    lines.push(`• ${pillar.label}: ${pillar.headline}`);
  }
  if (report.recommendations.length > 0) {
    lines.push(`Next step: ${report.recommendations[0]}`);
  }
  return lines.join('\n');
}

function buildAssumptionNote(baseline: AdvisorBaseline): string | undefined {
  const notes: string[] = [];
  if (baseline.signals.missingFxCurrencies.length > 0) {
    notes.push(
      `Missing exchange rate for ${baseline.signals.missingFxCurrencies.join(', ')} → ${baseline.baseCurrency}; those balances or items were excluded.`,
    );
  }
  if (baseline.usedOtherFallback) {
    notes.push('No checking/cash account found — using other liquid balances.');
  }
  if (baseline.expectedMonthlyIncomeMinor === 0) {
    notes.push('No monthly income recorded yet, so multi-month projections assume $0 new income.');
  } else if (baseline.elapsedDays <= 3) {
    notes.push('Early in the month — daily pace blends your prior 2 months for accuracy.');
  }
  return notes.length > 0 ? notes[0] : undefined;
}

/**
 * Computes the complete live financial baseline for the Offline Advisor,
 * including liquid everyday cash, upcoming scheduled bills/income, smoothed
 * daily variable spending pace, safe-to-spend headroom, and 3-month forecast.
 */
export function computeAdvisorBaseline(ctx: AdvisorContext): AdvisorBaseline {
  const now = ctx.now ?? new Date();
  const cur = ctx.baseCurrency;
  const monthRange = getPeriodRange('month', 0, undefined, undefined, now);

  const netTransactions = applyNetShareToTransactions(ctx.transactions, ctx.iouItems);

  const thisMonthBundle = computeAnalyticsBundle({
    accounts: ctx.accounts,
    categories: ctx.categories,
    transactions: ctx.transactions,
    budgets: ctx.budgets,
    recurringRules: ctx.recurringRules,
    exchangeRates: ctx.exchangeRates,
    baseCurrency: cur,
    range: monthRange,
    savingsGoals: ctx.savingsGoals,
    iouItems: ctx.iouItems,
    includeIousInNetWorth: ctx.includeIousInNetWorth,
    now,
  });

  const activeAccounts = ctx.accounts.filter((a) => a.deletedAt == null && !a.isArchived);
  const isEmptyLedger =
    activeAccounts.length === 0 &&
    ctx.transactions.filter((t) => t.deletedAt == null).length === 0;

  let everydayCashMinor = 0;
  let protectedSavingsMinor = 0;
  let otherLiquidMinor = 0;
  let liabilitiesMinor = 0;
  let hasEverydayAccounts = false;
  const missingFxSet = new Set<string>();
  const creditAlerts: AdvisorCreditAlert[] = [];

  for (const acc of activeAccounts) {
    const converted = convertToBase(acc.currentBalanceMinor, acc.currencyCode, cur, ctx.exchangeRates);
    if (converted === null) {
      missingFxSet.add(acc.currencyCode.toUpperCase());
      continue;
    }
    if (EVERYDAY_SPENDABLE_TYPES.has(acc.type)) {
      everydayCashMinor += converted;
      hasEverydayAccounts = true;
    } else if (PROTECTED_SAVINGS_TYPES.has(acc.type)) {
      protectedSavingsMinor += converted;
    } else if (acc.type === 'credit_card' || acc.type === 'loan') {
      if (converted < 0) {
        liabilitiesMinor += Math.abs(converted);
      }
      if (
        acc.type === 'credit_card' &&
        typeof acc.creditLimitMinor === 'number' &&
        acc.creditLimitMinor > 0 &&
        acc.currentBalanceMinor < 0
      ) {
        const utilPct = Number(((Math.abs(acc.currentBalanceMinor) / acc.creditLimitMinor) * 100).toFixed(1));
        if (utilPct >= 30) {
          creditAlerts.push({
            accountId: acc.id,
            accountName: acc.name,
            currencyCode: acc.currencyCode,
            balanceMinor: Math.abs(acc.currentBalanceMinor),
            creditLimitMinor: acc.creditLimitMinor,
            utilizationPct: utilPct,
          });
        }
      }
    } else if (acc.type === 'other') {
      otherLiquidMinor += converted;
    }
  }
  creditAlerts.sort((a, b) => b.utilizationPct - a.utilizationPct);

  const usedOtherFallback = !hasEverydayAccounts && otherLiquidMinor > 0;
  const spendableCashMinor = usedOtherFallback ? otherLiquidMinor : everydayCashMinor;

  const year = now.getFullYear();
  const month = now.getMonth();
  const totalDaysInMonth = new Date(year, month + 1, 0).getDate();
  const elapsedDays = Math.max(1, Math.min(totalDaysInMonth, now.getDate()));
  const daysLeftAfterToday = Math.max(0, totalDaysInMonth - now.getDate());
  const remainingDaysInclusive = Math.max(1, totalDaysInMonth - now.getDate() + 1);
  const todayKey = toDateKey(now);
  const monthEndDateKey = toDateKey(new Date(year, month, totalDaysInMonth));
  const monthEndLabel = formatDateKeyShort(monthEndDateKey);

  const scheduledThisMonth = getScheduledOccurrencesInWindow(
    ctx.recurringRules,
    ctx.recurringOccurrences,
    todayKey,
    monthEndDateKey,
    cur,
    ctx.exchangeRates,
  );

  let monthlyRecurringExpenseMinor = 0;
  let monthlyRecurringIncomeMinor = 0;
  const lumpyRuleIds = new Set<string>();
  const lumpyMonthlySmoothedByRule = new Map<string, number>();
  for (const rule of ctx.recurringRules) {
    if (rule.deletedAt != null || rule.isPaused) continue;
    if (rule.type !== 'expense' && rule.type !== 'income') continue;
    const norm = normalizeRecurringToMonthlyMinor(
      rule.amountMinor,
      rule.frequency,
      rule.customIntervalDays,
    );
    const converted = convertToBase(norm, rule.currencyCode, cur, ctx.exchangeRates);
    if (converted === null) {
      missingFxSet.add(rule.currencyCode.toUpperCase());
      continue;
    }
    if (rule.type === 'expense') {
      monthlyRecurringExpenseMinor += converted;
      const isLumpy =
        rule.frequency === 'quarterly' ||
        rule.frequency === 'yearly' ||
        (rule.frequency === 'custom_days' && (rule.customIntervalDays ?? 30) > 45);
      if (isLumpy) {
        lumpyRuleIds.add(rule.id);
        lumpyMonthlySmoothedByRule.set(rule.id, converted);
      }
    } else {
      monthlyRecurringIncomeMinor += converted;
    }
  }

  const currentMonthCashflow = summarizeCashflowInRange(
    netTransactions,
    monthRange.startIso,
    monthRange.endIso,
    cur,
  );
  const currentMonthVarMinor = currentMonthCashflow.variableExpenseMinor;
  const currentDailyVar = currentMonthVarMinor / elapsedDays;

  let histVarDailySum = 0;
  let histVarMonths = 0;
  let completedIncomeSum = 0;
  let completedExpenseSum = 0;
  let completedNetSum = 0;
  let completedHistMonths = 0;
  let lastMonthExpenseMinor = 0;

  for (let offset = -1; offset >= -2; offset -= 1) {
    const r = getPeriodRange('month', offset, undefined, undefined, now);
    const cf = summarizeCashflowInRange(netTransactions, r.startIso, r.endIso, cur);

    if (offset === -1) {
      lastMonthExpenseMinor = cf.expenseMinor;
    }

    if (cf.incomeMinor > 0 || cf.expenseMinor > 0) {
      completedHistMonths += 1;
      completedIncomeSum += cf.incomeMinor;
      completedExpenseSum += cf.expenseMinor;
      completedNetSum += cf.incomeMinor - cf.expenseMinor;
    }

    const mDays = new Date(year, month + offset + 1, 0).getDate();
    if (cf.variableExpenseMinor > 0) {
      histVarDailySum += cf.variableExpenseMinor / mDays;
      histVarMonths += 1;
    }
  }

  // Only fall back to the partial current month if no completed prior months exist
  const activeHistMonths =
    completedHistMonths > 0
      ? completedHistMonths
      : thisMonthBundle.summary.incomeMinor > 0 || thisMonthBundle.summary.expenseMinor > 0
        ? 1
        : 0;
  const histIncomeSum =
    completedHistMonths > 0 ? completedIncomeSum : thisMonthBundle.summary.incomeMinor;
  const histExpenseSum =
    completedHistMonths > 0 ? completedExpenseSum : thisMonthBundle.summary.expenseMinor;
  const histNetSum =
    completedHistMonths > 0 ? completedNetSum : thisMonthBundle.summary.netSavingsMinor;

  const histDailyVar = histVarMonths > 0 ? histVarDailySum / histVarMonths : 0;
  let projectedDailyVariableMinor: number;
  if (elapsedDays <= 5 && histDailyVar > 0) {
    const curWeight = elapsedDays / 7;
    projectedDailyVariableMinor = Math.round(
      currentDailyVar * curWeight + histDailyVar * (1 - curWeight),
    );
  } else if (currentMonthVarMinor === 0 && histDailyVar > 0) {
    projectedDailyVariableMinor = Math.round(histDailyVar * 0.75);
  } else {
    projectedDailyVariableMinor = Math.round(currentDailyVar);
  }

  const avgHistoricalIncome = activeHistMonths > 0 ? Math.round(histIncomeSum / activeHistMonths) : 0;
  const avgHistoricalExpense = activeHistMonths > 0 ? Math.round(histExpenseSum / activeHistMonths) : 0;
  const avgMonthlySavingsMinor = activeHistMonths > 0 ? Math.round(histNetSum / activeHistMonths) : 0;

  // Avoid permanently baking one-off income windfalls into future months when recurring salary exists
  const expectedMonthlyIncomeMinor =
    monthlyRecurringIncomeMinor > 0
      ? Math.min(
          Math.max(monthlyRecurringIncomeMinor, avgHistoricalIncome),
          Math.round(monthlyRecurringIncomeMinor * 1.15),
        )
      : avgHistoricalIncome;
  const expectedMonthlyVarMinor = Math.round(projectedDailyVariableMinor * 30);
  const expectedMonthlyExpenseMinor =
    monthlyRecurringExpenseMinor > 0
      ? Math.max(monthlyRecurringExpenseMinor + expectedMonthlyVarMinor, Math.round(avgHistoricalExpense * 0.85))
      : Math.max(expectedMonthlyVarMinor, avgHistoricalExpense);

  const runway = simulateRestOfMonthRunway({
    now,
    startingCashMinor: spendableCashMinor,
    extraPurchaseTodayMinor: 0,
    projectedDailyVariableMinor,
    scheduledEvents: scheduledThisMonth,
    monthEndDay: totalDaysInMonth,
  });

  const threeDaysVar = Math.round(projectedDailyVariableMinor * 3);
  const tenPctCash = Math.max(0, Math.round(spendableCashMinor * 0.1));
  const safetyBufferMinor =
    spendableCashMinor > 0 ? Math.min(threeDaysVar, tenPctCash > 0 ? tenPctCash : threeDaysVar) : 0;

  const cashBottleneckMinor = Math.min(runway.endingCashMinor, runway.lowestBalanceMinor);
  const cashSafeToSpendMinor = Math.max(0, cashBottleneckMinor - safetyBufferMinor);

  const overallBudget =
    thisMonthBundle.budgetStatuses.find((b) => b.categoryIds.length === 0) ?? null;

  let overallBudgetRemainingBase: number | null = null;
  if (overallBudget) {
    const conv = convertToBase(
      overallBudget.remainingMinor,
      overallBudget.currencyCode,
      cur,
      ctx.exchangeRates,
    );
    if (conv !== null) overallBudgetRemainingBase = conv;
  }

  const projectedRemainingMonthSpend = runway.upcomingBillsMinor + runway.projectedVariableMinor;
  const budgetSafeToSpendMinor =
    overallBudgetRemainingBase !== null
      ? Math.max(0, overallBudgetRemainingBase - projectedRemainingMonthSpend)
      : null;

  const safeToSpendMinor =
    budgetSafeToSpendMinor !== null
      ? Math.min(cashSafeToSpendMinor, budgetSafeToSpendMinor)
      : cashSafeToSpendMinor;

  const dailySafeAllowanceMinor = Math.max(
    0,
    Math.floor(safeToSpendMinor / remainingDaysInclusive),
  );

  const activeGoals = ctx.savingsGoals.filter(
    (g) =>
      g.deletedAt == null &&
      !g.isArchived &&
      !g.isCompleted &&
      g.targetAmountMinor > g.currentAmountMinor,
  );

  let requiredGoalMonthlyMinor = 0;
  for (const goal of activeGoals) {
    if (!goal.targetDate) continue;
    const remainingNative = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
    const remainingBase = convertToBase(remainingNative, goal.currencyCode, cur, ctx.exchangeRates);
    if (remainingBase === null) continue;
    const target = parseDateKey(goal.targetDate);
    const monthsLeft = Math.max(
      1,
      (target.getFullYear() - now.getFullYear()) * 12 +
        (target.getMonth() - now.getMonth()) +
        (target.getDate() >= now.getDate() ? 0 : -1),
    );
    requiredGoalMonthlyMinor += Math.ceil(remainingBase / Math.max(1, monthsLeft));
  }

  const projectedCurrentMonthExpense =
    thisMonthBundle.summary.expenseMinor + runway.upcomingBillsMinor + runway.projectedVariableMinor;
  const projectedCurrentMonthIncome =
    thisMonthBundle.summary.incomeMinor + runway.upcomingIncomeMinor;
  const projectedCurrentMonthNet = projectedCurrentMonthIncome - projectedCurrentMonthExpense;

  // Calendar-aware lumpy renewals (quarterly/yearly bills & vehicle service/insurance) in next 90 days
  const ninetyDaysOutDate = new Date(year, month, now.getDate() + 90);
  const ninetyDaysOutKey = toDateKey(ninetyDaysOutDate);
  const upcomingRenewals: AdvisorUpcomingRenewal[] = [];
  const lumpyDeltaByMonthOffset: Record<number, number> = {};

  if (lumpyRuleIds.size > 0) {
    const lumpyRules = ctx.recurringRules.filter((r) => lumpyRuleIds.has(r.id));
    const lumpyEvents = getScheduledOccurrencesInWindow(
      lumpyRules,
      ctx.recurringOccurrences,
      todayKey,
      ninetyDaysOutKey,
      cur,
      ctx.exchangeRates,
    );
    for (const ev of lumpyEvents) {
      if (ev.type !== 'expense') continue;
      const evDate = parseDateKey(ev.dateKey);
      const daysUntil = Math.max(0, Math.round((evDate.getTime() - now.getTime()) / 86_400_000));
      upcomingRenewals.push({
        kind: 'lumpy_bill',
        title: ev.title,
        dateKey: ev.dateKey,
        daysUntil,
        amountMinor: ev.amountMinor,
      });
      const monthOffset = (evDate.getFullYear() - year) * 12 + (evDate.getMonth() - month);
      if (monthOffset >= 1 && monthOffset <= 6) {
        const smoothed = lumpyMonthlySmoothedByRule.get(ev.ruleId) ?? 0;
        lumpyDeltaByMonthOffset[monthOffset] =
          (lumpyDeltaByMonthOffset[monthOffset] ?? 0) + Math.max(0, ev.amountMinor - smoothed);
      }
    }
  }

  for (const vehicle of ctx.vehicles) {
    if (vehicle.deletedAt != null || vehicle.isArchived) continue;
    const checkDate = (dateStr: string | null, kind: 'vehicle_service' | 'vehicle_insurance', label: string) => {
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      if (dateStr < todayKey || dateStr > ninetyDaysOutKey) return;
      const d = parseDateKey(dateStr);
      const daysUntil = Math.max(0, Math.round((d.getTime() - now.getTime()) / 86_400_000));
      upcomingRenewals.push({
        kind,
        title: `${vehicle.name} ${label}`,
        dateKey: dateStr,
        daysUntil,
        amountMinor: null,
      });
    };
    checkDate(vehicle.nextServiceDate, 'vehicle_service', 'service');
    checkDate(vehicle.nextInsuranceDate, 'vehicle_insurance', 'insurance renewal');
  }
  upcomingRenewals.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  // Actual goal contribution velocity over the last 90 days
  let recentGoalContribTotalMinor = 0;
  if (ctx.goalContributions && ctx.goalContributions.length > 0) {
    const ninetyDaysAgoMs = now.getTime() - 90 * 86_400_000;
    for (const c of ctx.goalContributions) {
      if (c.deletedAt != null || c.amountMinor <= 0) continue;
      const ts = new Date(c.occurredAt).getTime();
      if (!Number.isFinite(ts) || ts < ninetyDaysAgoMs || ts > now.getTime()) continue;
      const conv = convertToBase(c.amountMinor, c.currencyCode, cur, ctx.exchangeRates);
      if (conv !== null) {
        recentGoalContribTotalMinor += conv;
      } else {
        missingFxSet.add(c.currencyCode.toUpperCase());
      }
    }
  }
  const recentGoalContributionMonthlyMinor = Math.round(recentGoalContribTotalMinor / 3);

  const baselineHorizon = projectMultiMonthHorizon({
    now,
    startingCashMinor: spendableCashMinor,
    currentMonthRunwayEndMinor: runway.endingCashMinor,
    currentMonthNetSavingsMinor: projectedCurrentMonthNet,
    expectedMonthlyIncomeMinor,
    expectedMonthlyExpenseMinor,
    scenarioExtraByMonthOffset: lumpyDeltaByMonthOffset,
    monthsAhead: 3,
  });

  const monthElapsedPct = Number(((elapsedDays / totalDaysInMonth) * 100).toFixed(1));
  const velocityDeltaPct =
    histDailyVar > 0 && elapsedDays >= 2
      ? Number((((currentDailyVar - histDailyVar) / histDailyVar) * 100).toFixed(1))
      : null;
  const projectedSavingsRatePct =
    projectedCurrentMonthIncome > 0
      ? Number(((projectedCurrentMonthNet / projectedCurrentMonthIncome) * 100).toFixed(1))
      : null;
  const projectedVsLastMonthPct =
    lastMonthExpenseMinor > 0
      ? Number(
          (((projectedCurrentMonthExpense - lastMonthExpenseMinor) / lastMonthExpenseMinor) * 100).toFixed(1),
        )
      : null;
  const fixedToIncomePct =
    expectedMonthlyIncomeMinor > 0
      ? Number(((monthlyRecurringExpenseMinor / expectedMonthlyIncomeMinor) * 100).toFixed(1))
      : null;
  const monthlyTrajectory = expectedMonthlyIncomeMinor - expectedMonthlyExpenseMinor;
  const goalFundingGapMinor = Math.max(
    0,
    requiredGoalMonthlyMinor - Math.max(0, monthlyTrajectory),
  );

  const categorySpikes: AdvisorCategorySpike[] = thisMonthBundle.categoryBreakdown
    .filter(
      (c) =>
        c.previousAmountMinor > 0 &&
        c.deltaPct !== null &&
        c.deltaPct >= 20 &&
        c.amountMinor - c.previousAmountMinor >= 2_500,
    )
    .map((c) => ({
      categoryId: c.categoryId,
      categoryName: c.categoryName,
      amountMinor: c.amountMinor,
      previousAmountMinor: c.previousAmountMinor,
      deltaMinor: c.amountMinor - c.previousAmountMinor,
      deltaPct: Number((c.deltaPct ?? 0).toFixed(1)),
      sharePct: Number(c.sharePct.toFixed(1)),
    }))
    .sort((a, b) => b.deltaMinor - a.deltaMinor)
    .slice(0, 3);

  const topMerchants: AdvisorMerchantDriver[] = thisMonthBundle.merchants
    .filter((m) => m.merchant.trim().length > 0 && m.merchant.trim().toLowerCase() !== 'merchant')
    .slice(0, 3)
    .map((m) => ({
      merchant: m.merchant.trim(),
      amountMinor: m.amountMinor,
      transactionCount: m.transactionCount,
      sharePct: Number(m.sharePct.toFixed(1)),
    }));

  const anomalies = detectVariableSpendingAnomalies(
    netTransactions,
    ctx.categories,
    monthRange.startIso,
    monthRange.endIso,
    cur,
  );

  const budgetById = new Map(ctx.budgets.map((b) => [b.id, b]));
  const budgetPaceRisks: AdvisorBudgetPaceRisk[] = thisMonthBundle.budgetStatuses
    .map((b) => {
      const rawBudget = budgetById.get(b.budgetId);
      let periodTotalDays = totalDaysInMonth;
      let periodElapsedDays = elapsedDays;
      if (rawBudget?.period === 'weekly') {
        periodTotalDays = 7;
        periodElapsedDays = Math.max(1, Math.min(7, 7 - b.daysRemaining + 1));
      } else if (rawBudget?.period === 'custom' && rawBudget.startDate && rawBudget.endDate) {
        const s = parseDateKey(rawBudget.startDate);
        const e = parseDateKey(rawBudget.endDate);
        periodTotalDays = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1);
        periodElapsedDays = Math.max(1, Math.min(periodTotalDays, periodTotalDays - b.daysRemaining + 1));
      }
      const periodElapsedPct = Number(((periodElapsedDays / periodTotalDays) * 100).toFixed(1));
      const projectedSpend =
        periodElapsedDays > 0 ? Math.round((b.spentMinor / periodElapsedDays) * periodTotalDays) : b.spentMinor;
      const projectedUtilizationPct =
        b.effectiveLimitMinor > 0
          ? Number(((projectedSpend / b.effectiveLimitMinor) * 100).toFixed(1))
          : 0;
      const paceGapPct = Number((b.utilizationPct - periodElapsedPct).toFixed(1));
      return {
        budgetId: b.budgetId,
        name: b.name,
        currencyCode: b.currencyCode,
        utilizationPct: Number(b.utilizationPct.toFixed(1)),
        projectedUtilizationPct,
        paceGapPct,
        remainingMinor: b.remainingMinor,
        daysRemaining: b.daysRemaining,
        health: b.health,
      };
    })
    .filter(
      (b) =>
        b.health === 'exceeded' ||
        b.health === 'approaching' ||
        (elapsedDays >= 5 && b.projectedUtilizationPct >= 105 && b.paceGapPct >= 12),
    )
    .sort((a, b) => b.projectedUtilizationPct - a.projectedUtilizationPct);

  const liquidReservesMinor = Math.max(0, spendableCashMinor + protectedSavingsMinor);
  const emergencyFundMonths =
    expectedMonthlyExpenseMinor > 0
      ? Number((liquidReservesMinor / expectedMonthlyExpenseMinor).toFixed(1))
      : null;

  const signals: AdvisorFinancialSignals = {
    currentDailyVariableMinor: Math.round(currentDailyVar),
    historicalDailyVariableMinor: Math.round(histDailyVar),
    velocityDeltaPct,
    projectedMonthIncomeMinor: projectedCurrentMonthIncome,
    projectedMonthExpenseMinor: projectedCurrentMonthExpense,
    projectedMonthNetMinor: projectedCurrentMonthNet,
    projectedSavingsRatePct,
    lastMonthExpenseMinor,
    projectedVsLastMonthPct,
    monthElapsedPct,
    fixedToIncomePct,
    goalFundingGapMinor,
    emergencyFundMonths,
    recentGoalContributionMonthlyMinor,
    liabilitiesMinor,
    netWorthMinor: thisMonthBundle.summary.netWorthMinor,
    creditAlerts,
    upcomingRenewals,
    missingFxCurrencies: [...missingFxSet],
    categorySpikes,
    topMerchants,
    anomalies,
    budgetPaceRisks,
  };

  return {
    asOf: now,
    baseCurrency: cur,
    monthLabel: monthRange.label,
    monthEndDateKey,
    monthEndLabel,
    elapsedDays,
    totalDaysInMonth,
    daysLeftAfterToday,
    remainingDaysInclusive,
    spendableCashMinor,
    protectedSavingsMinor,
    otherLiquidMinor,
    usedOtherFallback,
    isEmptyLedger,
    projectedDailyVariableMinor,
    expectedMonthlyIncomeMinor,
    expectedMonthlyExpenseMinor,
    avgMonthlySavingsMinor,
    monthlyRecurringExpenseMinor,
    monthlyRecurringIncomeMinor,
    requiredGoalMonthlyMinor,
    safetyBufferMinor,
    runway,
    cashSafeToSpendMinor,
    safeToSpendMinor,
    dailySafeAllowanceMinor,
    overallBudget,
    budgetStatuses: thisMonthBundle.budgetStatuses,
    thisMonthBundle,
    activeGoals,
    baselineHorizon,
    signals,
  };
}

// ============================================================================
// NLU & Intent Detection
// ============================================================================

interface CategoryKeywordRule {
  keywords: readonly string[];
  categoryMatchTokens: readonly string[];
}

const CATEGORY_SYNONYMS: readonly CategoryKeywordRule[] = [
  {
    keywords: [
      'phone', 'iphone', 'laptop', 'macbook', 'pc', 'computer', 'headphones', 'airpods',
      'watch', 'tv', 'monitor', 'keyboard', 'camera', 'console', 'ps5', 'xbox', 'nintendo',
      'shoes', 'sneakers', 'jacket', 'clothes', 'shirt', 'dress', 'bag', 'backpack',
      'furniture', 'chair', 'desk', 'gadget', 'appliance', 'item', 'product', 'shopping',
    ],
    categoryMatchTokens: ['shopping', 'electronics', 'clothing', 'retail', 'tech'],
  },
  {
    keywords: [
      'dinner', 'lunch', 'breakfast', 'coffee', 'cafe', 'restaurant', 'sushi', 'pizza',
      'burger', 'takeout', 'brunch', 'drinks', 'bar', 'meal', 'eat out', 'dining',
    ],
    categoryMatchTokens: ['restaurant', 'food', 'dining', 'cafe'],
  },
  {
    keywords: ['groceries', 'grocery', 'supermarket', 'produce', 'market'],
    categoryMatchTokens: ['grocer', 'food', 'supermarket'],
  },
  {
    keywords: ['flight', 'hotel', 'trip', 'vacation', 'airbnb', 'ticket', 'luggage', 'travel'],
    categoryMatchTokens: ['travel', 'vacation', 'flight'],
  },
  {
    keywords: ['fuel', 'gas', 'petrol', 'diesel', 'tank'],
    categoryMatchTokens: ['fuel', 'gas', 'transport'],
  },
  {
    keywords: ['tire', 'tires', 'mechanic', 'repair', 'oil change', 'brake', 'car service'],
    categoryMatchTokens: ['maintenance', 'car', 'auto'],
  },
  {
    keywords: ['gym', 'fitness', 'workout', 'pilates', 'yoga', 'crossfit', 'trainer'],
    categoryMatchTokens: ['gym', 'fitness', 'sport'],
  },
  {
    keywords: ['concert', 'movie', 'cinema', 'game', 'gaming', 'festival', 'show', 'bowling'],
    categoryMatchTokens: ['entertainment', 'fun', 'leisure'],
  },
  {
    keywords: ['netflix', 'spotify', 'icloud', 'chatgpt', 'subscription', 'membership', 'plan', 'saas'],
    categoryMatchTokens: ['subscription', 'recurring'],
  },
  {
    keywords: ['doctor', 'dentist', 'pharmacy', 'medicine', 'clinic', 'therapy', 'glasses'],
    categoryMatchTokens: ['health', 'medical'],
  },
  {
    keywords: ['gift', 'present', 'birthday', 'anniversary', 'wedding'],
    categoryMatchTokens: ['gift'],
  },
  {
    keywords: ['rent', 'furniture', 'mattress', 'sofa', 'decor', 'apartment'],
    categoryMatchTokens: ['housing', 'home', 'rent'],
  },
  {
    keywords: ['course', 'tuition', 'book', 'books', 'class', 'bootcamp', 'university'],
    categoryMatchTokens: ['education', 'university', 'learning'],
  },
];

const CURRENCY_TOKEN_MAP: Record<string, string> = {
  $: 'USD',
  usd: 'USD',
  dollar: 'USD',
  dollars: 'USD',
  buck: 'USD',
  bucks: 'USD',
  '€': 'EUR',
  eur: 'EUR',
  euro: 'EUR',
  euros: 'EUR',
  '£': 'GBP',
  gbp: 'GBP',
  pound: 'GBP',
  pounds: 'GBP',
  lbp: 'LBP',
  ll: 'LBP',
  'l.l': 'LBP',
  'l.l.': 'LBP',
  'lebanese pound': 'LBP',
  'lebanese pounds': 'LBP',
  'lebanese lira': 'LBP',
  'lebanese liras': 'LBP',
  lira: 'TRY',
  '₺': 'TRY',
  try: 'TRY',
  aed: 'AED',
  dirham: 'AED',
  dirhams: 'AED',
  sar: 'SAR',
  riyal: 'SAR',
  riyals: 'SAR',
  cad: 'CAD',
  aud: 'AUD',
  chf: 'CHF',
  '¥': 'JPY',
  jpy: 'JPY',
  yen: 'JPY',
  egp: 'EGP',
  jod: 'JOD',
  kwd: 'KWD',
};

interface ExtractedAmount {
  amountMinor: number;
  currencyCode: string;
  rawMatch: string;
}

function normalizeCurrencyToken(raw: string, defaultCurrency: string): string {
  const key = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return CURRENCY_TOKEN_MAP[key] ?? defaultCurrency;
}

function extractMoneyFromText(text: string, defaultCurrency: string): ExtractedAmount | null {
  const currencyPrefixRegex =
    /(\$|€|£|¥|₺|\b(?:USD|EUR|GBP|LBP|LL|L\.L\.?|AED|SAR|CAD|AUD|CHF|JPY|TRY|EGP|JOD|KWD)\b)\s*(\d[\d,]*(?:\.\d+)?)\s*(million|mil|thousand|m|k)?\b/i;
  const currencySuffixRegex =
    /\b(\d[\d,]*(?:\.\d+)?)\s*(million|mil|thousand|m|k)?\s*(\$|€|£|¥|₺|\b(?:lebanese\s+pounds?|lebanese\s+liras?|l\.l\.?|ll|lbp|dollars?|bucks?|usd|euros?|eur|pounds?|gbp|aed|dirhams?|sar|riyals?|cad|aud|chf|jpy|yen|try|lira|egp|jod|kwd)\b)/i;

  const normalizeNum = (numStr: string, multiplier?: string): string => {
    const clean = numStr.replace(/,/g, '');
    const mult = multiplier?.toLowerCase();
    if (mult === 'k' || mult === 'thousand') {
      const val = Number.parseFloat(clean) * 1_000;
      return Number.isFinite(val) ? String(val) : clean;
    }
    if (mult === 'm' || mult === 'mil' || mult === 'million') {
      const val = Number.parseFloat(clean) * 1_000_000;
      return Number.isFinite(val) ? String(val) : clean;
    }
    return clean;
  };

  const prefixMatch = text.match(currencyPrefixRegex);
  if (prefixMatch) {
    const cur = normalizeCurrencyToken(prefixMatch[1], defaultCurrency);
    const normalized = normalizeNum(prefixMatch[2], prefixMatch[3]);
    const minor = parseAmountToMinor(normalized, cur);
    if (minor !== null && minor > 0) {
      return { amountMinor: minor, currencyCode: cur, rawMatch: prefixMatch[0] };
    }
  }

  const suffixMatch = text.match(currencySuffixRegex);
  if (suffixMatch) {
    const cur = normalizeCurrencyToken(suffixMatch[3], defaultCurrency);
    const normalized = normalizeNum(suffixMatch[1], suffixMatch[2]);
    const minor = parseAmountToMinor(normalized, cur);
    if (minor !== null && minor > 0) {
      return { amountMinor: minor, currencyCode: cur, rawMatch: suffixMatch[0] };
    }
  }

  const contextualNumRegex =
    /\b(?:for|costs?|costing|priced at|worth|afford|spend|spending|buy|buying|purchase|save|saving|put|pay|paying|try|around|about|bonus|raise|earn|earning|make|making|getting)\s+(?:an?\s+[\w\s]{1,28}?\s+for\s+)?(\d[\d,]*(?:\.\d+)?)\s*(million|mil|thousand|m|k)?\b(?!\s*(?:months?|mos?|weeks?|days?|years?|payments?|installments?|x|times|%))/i;
  const ctxMatch = text.match(contextualNumRegex);
  if (ctxMatch) {
    const normalized = normalizeNum(ctxMatch[1], ctxMatch[2]);
    const minor = parseAmountToMinor(normalized, defaultCurrency);
    if (minor !== null && minor > 0) {
      return { amountMinor: minor, currencyCode: defaultCurrency, rawMatch: ctxMatch[0] };
    }
  }

  const standaloneRegex =
    /\b(\d[\d,]*(?:\.\d+)?)\s*(million|mil|thousand|m|k)?\b(?!\s*(?:months?|mos?|weeks?|days?|years?|payments?|installments?|x|times|%))/gi;
  let match: RegExpExecArray | null;
  while ((match = standaloneRegex.exec(text)) !== null) {
    const normalized = normalizeNum(match[1], match[2]);
    const minor = parseAmountToMinor(normalized, defaultCurrency);
    if (minor !== null && minor > 0) {
      return { amountMinor: minor, currencyCode: defaultCurrency, rawMatch: match[0] };
    }
  }

  return null;
}

interface ExtractedOffsetIncome {
  amountMinor: number;
  currencyCode: string;
  strippedText: string;
}

function extractOffsetIncomeFromText(
  text: string,
  defaultCurrency: string,
): ExtractedOffsetIncome | null {
  const offsetClauseRegex =
    /(?:,?\s*(?:if\s+i\s+|after\s+|by\s+|and\s+|with\s+(?:a\s+)?)?(?:sell(?:ing)?(?:\s+my)?(?:\s+old)?(?:\s+[\w'-]+){0,3}\s+for|trade[- ]?in(?:\s+(?:of|for|worth))?|rebate(?:\s+of)?|cashback(?:\s+of)?|offset(?:\s+by)?)\s+)([^?.!]+)/i;
  const match = text.match(offsetClauseRegex);
  if (!match || !match[1]) return null;

  const extracted = extractMoneyFromText(match[1], defaultCurrency);
  if (!extracted) return null;

  const strippedText = text.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
  return {
    amountMinor: extracted.amountMinor,
    currencyCode: extracted.currencyCode,
    strippedText,
  };
}

function detectFrequency(q: string): 'once' | 'weekly' | 'biweekly' | 'monthly' | 'yearly' {
  if (/\b(per week|a week|weekly|every week|\/wk|\/week)\b/i.test(q)) return 'weekly';
  if (/\b(biweekly|every 2 weeks|every two weeks)\b/i.test(q)) return 'biweekly';
  if (/\b(per year|a year|yearly|annual|annually|every year|\/yr|\/year)\b/i.test(q)) return 'yearly';
  if (
    /\b(per month|a month|monthly|every month|\/mo|\/month|subscription|subscribe|subscribing|membership)\b/i.test(
      q,
    )
  ) {
    return 'monthly';
  }
  return 'once';
}

function extractInstallments(q: string): number | undefined {
  const m1 = q.match(
    /\b(?:split(?:\s+it)?(?:\s+into)?|divide(?:\s+into)?|pay\s+in|in|over)\s+(\d{1,2})\s*(?:payments?|installments?|months?|parts?)\b/i,
  );
  if (m1) {
    const n = Number.parseInt(m1[1], 10);
    if (n >= 2 && n <= 24) return n;
  }
  const m2 = q.match(/\b(\d{1,2})\s*(?:monthly\s+)?(?:payments?|installments?)\b/i);
  if (m2) {
    const n = Number.parseInt(m2[1], 10);
    if (n >= 2 && n <= 24) return n;
  }
  return undefined;
}

function extractDelayMonths(q: string): number | undefined {
  if (
    /\b(next month|wait until next month|wait a month|postpone(?: it)?(?: to next month)?)\b/i.test(
      q,
    )
  ) {
    return 1;
  }
  const m = q.match(/\b(?:wait|in|delay(?:ed)?(?:\s+by)?)\s+(\d{1,2})\s+months?\b/i);
  if (m) {
    const n = Number.parseInt(m[1], 10);
    if (n >= 1 && n <= 12) return n;
  }
  return undefined;
}

function inferCategory(
  q: string,
  categories: readonly Category[],
): { categoryId: string; categoryName: string } | null {
  const expenseCats = categories.filter(
    (c) => c.deletedAt == null && !c.isArchived && c.kind === 'expense',
  );
  if (expenseCats.length === 0) return null;

  const lower = q.toLowerCase();

  const sortedByLen = [...expenseCats].sort((a, b) => b.name.length - a.name.length);
  for (const cat of sortedByLen) {
    const nameLower = cat.name.toLowerCase();
    if (lower.includes(nameLower)) {
      return { categoryId: cat.id, categoryName: cat.name };
    }
    const tokens = nameLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
    for (const token of tokens) {
      if (new RegExp(`\\b${token}\\b`, 'i').test(lower)) {
        return { categoryId: cat.id, categoryName: cat.name };
      }
    }
  }

  for (const rule of CATEGORY_SYNONYMS) {
    const hitKeyword = rule.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
    if (!hitKeyword) continue;

    for (const catToken of rule.categoryMatchTokens) {
      const matched = expenseCats.find((c) => c.name.toLowerCase().includes(catToken));
      if (matched) {
        return { categoryId: matched.id, categoryName: matched.name };
      }
    }
  }

  return null;
}

function extractItemLabel(question: string): string | undefined {
  const patterns = [
    /\b(?:buy|buying|purchase|purchasing|get|getting|afford)\s+(?:a|an|this|the|some|new)?\s*([a-z][a-z0-9\s'-]{1,28}?)(?:\s+(?:for|at|worth|costing|that costs|priced)|\s*[$€£¥₺\d]|$)/i,
    /\bfor\s+(?:a|an|this|the)?\s*([a-z][a-z0-9\s'-]{1,24}?)(?:\s+budget|\?|$)/i,
  ];
  const stopWords = new Set([
    'it', 'this', 'that', 'something', 'anything', 'item', 'this item', 'an item',
    'money', 'month', 'today', 'now', 'safely', 'much', 'more', 'every', 'to',
    'to buy', 'purchase', 'a purchase', 'an', 'a',
  ]);

  for (const pat of patterns) {
    const m = question.match(pat);
    if (m && m[1]) {
      const cleaned = m[1].trim().replace(/\s+/g, ' ');
      if (cleaned.length >= 2 && !stopWords.has(cleaned.toLowerCase())) {
        return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
      }
    }
  }
  return undefined;
}

export type ParsedAdvisorIntent =
  | {
      type: 'purchase';
      amountMinor: number;
      currencyCode: string;
      offsetIncomeMinor?: number;
      offsetCurrencyCode?: string;
      itemLabel?: string;
      categoryId: string | null;
      categoryName: string | null;
      installments?: number;
      delayMonths?: number;
      includeSavingsAccounts: boolean;
    }
  | {
      type: 'recurring';
      amountMinor: number;
      currencyCode: string;
      frequency: 'weekly' | 'biweekly' | 'monthly' | 'yearly';
      itemLabel?: string;
      categoryId: string | null;
      categoryName: string | null;
      includeSavingsAccounts: boolean;
    }
  | {
      type: 'safe_to_spend';
      includeSavingsAccounts: boolean;
    }
  | {
      type: 'forecast';
      monthsAhead: number;
      includeSavingsAccounts: boolean;
    }
  | {
      type: 'savings_what_if';
      extraMonthlyMinor: number;
      currencyCode: string;
    }
  | {
      type: 'income_what_if';
      amountMinor: number;
      currencyCode: string;
      isRecurringMonthly: boolean;
      direction: 'increase' | 'decrease';
      monthsAhead: number;
    }
  | {
      type: 'diagnostic';
    }
  | {
      type: 'goal_plan';
      goalNameQuery?: string;
    }
  | {
      type: 'debt_payoff';
      amountMinor?: number;
      currencyCode?: string;
      includeSavingsAccounts: boolean;
    }
  | {
      type: 'vehicle_costs';
      vehicleNameQuery?: string;
    }
  | {
      type: 'financial_health';
    }
  | {
      type: 'make_room';
      scenario: AdvisorScenarioSnapshot;
    };

export function isAdvisorQuestion(
  question: string,
  previousScenario?: AdvisorScenarioSnapshot | null,
  forceAdvisorMode = false,
): boolean {
  const q = question.trim().toLowerCase();
  if (!q) return false;

  const purchasePhrase =
    /\b(can i afford|could i afford|can i buy|could i buy|can i spend|could i spend|should i buy|should i get|thinking (?:about|of|ab\w*) (?:buying|getting|purchasing|spending)|want to buy|want to get|wanting to buy|planning to buy|plan to buy|if i buy|if i spend|would buying|will buying|buy(?:ing)? .* for|purchase .* for|is .* too much|will .* hurt my|damage my .* savings|affect my .* budget|afford to buy|afford (?:a |an |the |this )?\$?\d)\b/i;
  const safeToSpendPhrase =
    /\b(safe to spend|safely spend|how much can i spend|daily allowance|spending room|spending limit|discretionary|how much room)\b/i;
  const forecastPhrase =
    /\b(run out of money|running out of money|make it to the end|survive the month|end of the month|future cash\s?flow|forecast|predict|next \d+ months?|next few months?|where will i be|am i on track|month runway|cash runway|analyze (?:my )?future|financial outlook|project(?:ed)? balance)\b/i;
  const savingsWhatIfPhrase =
    /\b(what if i save|if i save|save .* more|put .* toward .* goal|extra .* toward .* savings)\b/i;
  const incomeWhatIfPhrase =
    /\b(getting a .* bonus|get a .* bonus|what if i earn|if i earn|if i make .* more|salary increase|raise of|extra income|freelance .* for|salary drops?|income drops?|pay cut|cut in (?:my )?(?:salary|pay|income)|earn .* less|make .* less|lose .* (?:a|per) month)\b/i;
  const diagnosticPhrase =
    /\b(money\s+(?:\w+\s+){0,2}leaking|spending\s+leak|why did my (?:spending|expenses?) (?:jump|spike)|where am i overspending|why is my safe|why am i broke|why am i short|what'?s hurting my|biggest drain|diagnose my|health check|audit my)\b/i;
  const goalPlanPhrase =
    !/\bhow long\b/i.test(q) &&
    /\b((?:hit|reach|fund|meet|make)\s+(?:my\s+)?[\w\s]{0,30}goal|how much (?:do i need to |should i )?(?:cut|save)[\w\s]{0,35}goal|goal\s+(?:by|deadline|plan))\b/i.test(q);
  const debtPayoffPhrase =
    /\b(pay off|pay down|pay(?:ing)?\s+(?:my\s+)?(?:\$[\d,.]+\s+)?(?:credit card|card|debt|loan)|credit card balance)\b/i;
  const vehiclePhrase =
    /\b(my\s+(?:car|vehicle|truck|bike|motorcycle|suv)|car\s+(?:cost|costs|expense|expenses|spending|service|insurance|maintenance|fuel)|vehicle\s+(?:cost|costs|expense|expenses|spending|service|insurance|maintenance|fuel)|fuel\s+(?:cost|costs|spending|efficiency)|next\s+(?:car\s+|vehicle\s+)?(?:service|oil change|insurance))\b/i;
  const healthPhrase =
    /\b(emergency\s+fund|how\s+long\s+(?:would|can|will)\s+my\s+(?:savings|cash|emergency|money)\s+last|financial\s+health|upcoming\s+(?:renewals?|annual\s+bills?|quarterly\s+bills?|big\s+bills?)|prepare\s+for\s+(?:upcoming|next)|credit\s+utilization|debt\s+to\s+income)\b/i;

  if (
    purchasePhrase.test(q) ||
    safeToSpendPhrase.test(q) ||
    forecastPhrase.test(q) ||
    savingsWhatIfPhrase.test(q) ||
    incomeWhatIfPhrase.test(q) ||
    diagnosticPhrase.test(q) ||
    goalPlanPhrase ||
    debtPayoffPhrase.test(q) ||
    vehiclePhrase.test(q) ||
    healthPhrase.test(q)
  ) {
    return true;
  }

  if (previousScenario) {
    const followUpPhrase =
      /\b(wait until next month|wait \d+ months?|next month|split(?: it)?|installments?|payments?|dip into savings|use(?: my)? savings|include savings|make room|how can i afford|check against|what if it'?s|try \$?\d+|instead)\b/i;
    if (followUpPhrase.test(q)) return true;
  }

  if (forceAdvisorMode) {
    return true;
  }

  return false;
}

export function parseAdvisorIntent(
  question: string,
  ctx: AdvisorContext,
  previousScenario?: AdvisorScenarioSnapshot | null,
  forceAdvisorMode = false,
): ParsedAdvisorIntent | null {
  const q = question.trim();
  if (!isAdvisorQuestion(q, previousScenario, forceAdvisorMode)) {
    return null;
  }

  const lower = q.toLowerCase();
  const includeSavingsAccounts =
    /\b(dip into savings|use(?: my)? savings|from savings|include savings|with savings)\b/i.test(
      lower,
    );

  // 1. Follow-up: "How can I make room for it?"
  if (
    previousScenario &&
    /\b(make room|how can i afford|how to afford|cut to afford|trim to afford|fit it in)\b/i.test(
      lower,
    )
  ) {
    return { type: 'make_room', scenario: previousScenario };
  }

  // 2. Debt / credit-card payoff analysis
  if (
    /\b(pay off|pay down|pay(?:ing)?\s+(?:my\s+)?(?:\$[\d,.]+\s+)?(?:credit card|card|debt|loan)|credit card balance)\b/i.test(
      lower,
    )
  ) {
    const extractedDebt = extractMoneyFromText(q, ctx.baseCurrency);
    return {
      type: 'debt_payoff',
      amountMinor: extractedDebt?.amountMinor,
      currencyCode: extractedDebt?.currencyCode,
      includeSavingsAccounts,
    };
  }

  // 2b. Vehicle costs, fuel, maintenance & upcoming service/insurance
  if (
    /\b(my\s+(?:car|vehicle|truck|bike|motorcycle|suv)|car\s+(?:cost|costs|expense|expenses|spending|service|insurance|maintenance|fuel)|vehicle\s+(?:cost|costs|expense|expenses|spending|service|insurance|maintenance|fuel)|fuel\s+(?:cost|costs|spending|efficiency)|next\s+(?:car\s+|vehicle\s+)?(?:service|oil change|insurance))\b/i.test(
      lower,
    )
  ) {
    const matchedVehicle = ctx.vehicles.find(
      (v) => v.deletedAt == null && !v.isArchived && lower.includes(v.name.toLowerCase()),
    );
    return {
      type: 'vehicle_costs',
      vehicleNameQuery: matchedVehicle?.name,
    };
  }

  // 2c. Emergency fund, upcoming renewals & overall financial health
  if (
    /\b(emergency\s+fund|how\s+long\s+(?:would|can|will)\s+my\s+(?:savings|cash|emergency|money)\s+last|financial\s+health|upcoming\s+(?:renewals?|annual\s+bills?|quarterly\s+bills?|big\s+bills?)|prepare\s+for\s+(?:upcoming|next)|credit\s+utilization|debt\s+to\s+income)\b/i.test(
      lower,
    )
  ) {
    return { type: 'financial_health' };
  }

  // 3. Goal deadline & cutting plan ("If I want to hit my Italy Trip goal by October 1st...")
  if (
    !/\bhow long\b/i.test(lower) &&
    /\b((?:hit|reach|fund|meet|make)\s+(?:my\s+)?[\w\s]{0,30}goal|how much (?:do i need to |should i )?(?:cut|save)[\w\s]{0,35}goal|goal\s+(?:by|deadline|plan))\b/i.test(
      lower,
    )
  ) {
    const matchedGoal = ctx.savingsGoals.find(
      (g) => g.deletedAt == null && !g.isArchived && lower.includes(g.name.toLowerCase()),
    );
    return {
      type: 'goal_plan',
      goalNameQuery: matchedGoal?.name,
    };
  }

  // 4. Diagnostic / leak / spending jump health check
  if (
    /\b(money\s+(?:\w+\s+){0,2}leaking|spending\s+leak|why did my (?:spending|expenses?) (?:jump|spike)|where am i overspending|why is my safe|why am i broke|why am i short|what'?s hurting my|biggest drain|diagnose my|health check|audit my)\b/i.test(
      lower,
    )
  ) {
    return { type: 'diagnostic' };
  }

  // 5. Income increase OR decrease what-if
  const isIncomeDrop =
    /\b(salary drops?|income drops?|pay cut|cut in (?:my )?(?:salary|pay|income)|earn .* less|make .* less|lose .* (?:a|per) month)\b/i.test(
      lower,
    );
  const isIncomeBoost =
    /\b(bonus|raise|salary increase|what if i earn|if i earn|if i make .* more|extra income|windfall)\b/i.test(
      lower,
    );
  if (isIncomeDrop || isIncomeBoost) {
    const extracted = extractMoneyFromText(q, ctx.baseCurrency);
    if (extracted) {
      const freq = detectFrequency(lower);
      const monthsMatch = lower.match(/\bnext\s+(\d{1,2})\s+months?\b/);
      const monthsAhead = monthsMatch
        ? Math.max(1, Math.min(6, Number.parseInt(monthsMatch[1], 10)))
        : 3;
      return {
        type: 'income_what_if',
        amountMinor: extracted.amountMinor,
        currencyCode: extracted.currencyCode,
        isRecurringMonthly: freq === 'monthly' || /\b(raise|salary|pay cut|income)\b/i.test(lower),
        direction: isIncomeDrop ? 'decrease' : 'increase',
        monthsAhead,
      };
    }
  }

  // 4. Savings what-if
  if (/\b(what if i save|if i save|save .* more|put .* toward .* goal)\b/i.test(lower)) {
    const extracted = extractMoneyFromText(q, ctx.baseCurrency);
    if (extracted) {
      return {
        type: 'savings_what_if',
        extraMonthlyMinor: extracted.amountMinor,
        currencyCode: extracted.currencyCode,
      };
    }
  }

  // 5. Safe-to-spend
  if (
    /\b(safe to spend|safely spend|how much can i spend|daily allowance|spending room|spending limit|discretionary|how much room)\b/i.test(
      lower,
    )
  ) {
    return { type: 'safe_to_spend', includeSavingsAccounts };
  }

  // 6. Future forecast
  const offsetIncome = extractOffsetIncomeFromText(q, ctx.baseCurrency);
  const purchaseSearchText = offsetIncome ? offsetIncome.strippedText : q;
  const extracted = extractMoneyFromText(purchaseSearchText, ctx.baseCurrency);
  const hasPurchaseVerb =
    /\b(buy|buying|purchase|afford|spend|spending|cost|item|subscription|subscribe|membership|split|installment|payment|get|getting)\b/i.test(
      lower,
    );

  if (
    !extracted &&
    /\b(run out of money|running out of money|make it to the end|survive the month|end of the month|future|forecast|predict|next \d+ months?|next few months?|where will i be|on track|runway|outlook)\b/i.test(
      lower,
    )
  ) {
    const monthsMatch = lower.match(/\bnext\s+(\d{1,2})\s+months?\b/);
    const monthsAhead = monthsMatch
      ? Math.max(1, Math.min(6, Number.parseInt(monthsMatch[1], 10)))
      : 3;
    return { type: 'forecast', monthsAhead, includeSavingsAccounts };
  }

  // 7. Stateful follow-up on previous purchase/recurring scenario
  const delayMonths = extractDelayMonths(lower);
  const installments = extractInstallments(lower);
  const matchedCat = inferCategory(lower, ctx.categories);

  if (
    previousScenario &&
    (previousScenario.kind === 'purchase' || previousScenario.kind === 'recurring') &&
    (delayMonths !== undefined ||
      installments !== undefined ||
      includeSavingsAccounts ||
      /\b(check against|put it in|what if it'?s|instead|try)\b/i.test(lower))
  ) {
    const updatedAmount = extracted?.amountMinor ?? previousScenario.amountMinor;
    const updatedCurrency = extracted?.currencyCode ?? previousScenario.currencyCode;
    return {
      type: 'purchase',
      amountMinor: updatedAmount,
      currencyCode: updatedCurrency,
      itemLabel: previousScenario.itemLabel,
      categoryId: matchedCat?.categoryId ?? previousScenario.categoryId ?? null,
      categoryName: matchedCat?.categoryName ?? previousScenario.categoryName ?? null,
      installments: installments ?? previousScenario.installments,
      delayMonths: delayMonths ?? previousScenario.delayMonths,
      includeSavingsAccounts:
        includeSavingsAccounts || Boolean(previousScenario.includeSavingsAccounts),
    };
  }

  // 8. Purchase or Recurring affordability check
  if (extracted && (hasPurchaseVerb || forceAdvisorMode)) {
    const frequency = detectFrequency(lower);
    const itemLabel = extractItemLabel(q);

    if (frequency !== 'once' && !installments) {
      return {
        type: 'recurring',
        amountMinor: extracted.amountMinor,
        currencyCode: extracted.currencyCode,
        frequency,
        itemLabel,
        categoryId: matchedCat?.categoryId ?? null,
        categoryName: matchedCat?.categoryName ?? null,
        includeSavingsAccounts,
      };
    }

    return {
      type: 'purchase',
      amountMinor: extracted.amountMinor,
      currencyCode: extracted.currencyCode,
      offsetIncomeMinor: offsetIncome?.amountMinor,
      offsetCurrencyCode: offsetIncome?.currencyCode,
      itemLabel,
      categoryId: matchedCat?.categoryId ?? null,
      categoryName: matchedCat?.categoryName ?? null,
      installments,
      delayMonths,
      includeSavingsAccounts,
    };
  }

  // 9. In forced Advisor mode with no amount, route to diagnostic or 3-month forecast
  if (forceAdvisorMode) {
    if (/\b(why|leak|cut|reduce|improve|save|better|problem|issue)\b/i.test(lower)) {
      return { type: 'diagnostic' };
    }
    return { type: 'forecast', monthsAhead: 3, includeSavingsAccounts };
  }

  return null;
}

// ============================================================================
// Scenario Evaluators
// ============================================================================

function computeGoalDelaySummary(
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
  oneTimeCostBaseMinor: number,
  monthlyDragBaseMinor: number,
  month0NetImpactBaseMinor?: number,
): {
  status: AdvisorPillarStatus;
  headline: string;
  detail: string;
  beforeValue?: string;
  afterValue?: string;
  maxDelayDays: number;
  deadlineAtRisk: boolean;
} {
  const cur = baseline.baseCurrency;
  const now = baseline.asOf;

  const projectedMonthIncome =
    baseline.thisMonthBundle.summary.incomeMinor + baseline.runway.upcomingIncomeMinor;
  const projectedMonthExpense =
    baseline.thisMonthBundle.summary.expenseMinor +
    baseline.runway.upcomingBillsMinor +
    baseline.runway.projectedVariableMinor;
  const netBefore = projectedMonthIncome - projectedMonthExpense;
  const month0Impact =
    month0NetImpactBaseMinor !== undefined
      ? month0NetImpactBaseMinor
      : oneTimeCostBaseMinor + monthlyDragBaseMinor;
  const netAfter = netBefore - month0Impact;

  const rateBefore =
    projectedMonthIncome > 0 ? (netBefore / projectedMonthIncome) * 100 : null;
  const rateAfter =
    projectedMonthIncome > 0 ? (netAfter / projectedMonthIncome) * 100 : null;

  const activeGoals = baseline.activeGoals;
  const monthlyTrajectory =
    baseline.expectedMonthlyIncomeMinor - baseline.expectedMonthlyExpenseMinor;
  // If both current projected month and ongoing monthly trajectory are in deficit, do not mask it with stale historical surplus
  const effectiveMonthlyPace =
    netBefore <= 0 && monthlyTrajectory <= 0
      ? netBefore
      : Math.max(baseline.avgMonthlySavingsMinor, netBefore);

  if (activeGoals.length === 0) {
    const status: AdvisorPillarStatus =
      netAfter < 0 && netBefore >= 0
        ? 'danger'
        : netAfter < 0
          ? 'warning'
          : rateBefore !== null && rateAfter !== null && rateBefore - rateAfter >= 10
            ? 'warning'
            : 'good';

    const headline =
      netAfter < 0
        ? `Pushes monthly savings into deficit (${formatMoney(netAfter, cur)})`
        : rateAfter !== null
          ? `Savings rate moves to ${formatPercentage(rateAfter, 0)} for ${baseline.monthLabel}`
          : `Projected monthly net stays ${formatMoney(netAfter, cur)}`;

    const detail =
      projectedMonthIncome > 0
        ? `Net savings for ${baseline.monthLabel} shifts from ${formatMoney(netBefore, cur)} to ${formatMoney(netAfter, cur)}.`
        : `No income logged in ${baseline.monthLabel} yet; savings rate updates once income is recorded.`;

    return {
      status,
      headline,
      detail,
      beforeValue: formatMoney(netBefore, cur),
      afterValue: formatMoney(netAfter, cur),
      maxDelayDays: 0,
      deadlineAtRisk: false,
    };
  }

  let worstGoalName = activeGoals[0].name;
  let maxDelayDays = 0;
  let deadlineAtRisk = false;
  const detailParts: string[] = [];

  for (const goal of activeGoals) {
    const remainingNative = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
    const remainingBase = convertToBase(remainingNative, goal.currencyCode, cur, ctx.exchangeRates);
    if (remainingBase === null || remainingBase <= 0) continue;

    if (monthlyDragBaseMinor > 0) {
      const paceBefore = effectiveMonthlyPace;
      const paceAfter = paceBefore - monthlyDragBaseMinor;
      if (paceBefore > 0 && paceAfter <= 0) {
        maxDelayDays = 999;
        worstGoalName = goal.name;
        deadlineAtRisk = true;
        detailParts.push(`Erases your positive monthly savings pace toward ${goal.name}.`);
      } else if (paceBefore > 0 && paceAfter > 0) {
        const monthsBefore = remainingBase / paceBefore;
        const monthsAfter = remainingBase / paceAfter;
        const delayDays = Math.round((monthsAfter - monthsBefore) * 30);
        if (delayDays > maxDelayDays) {
          maxDelayDays = delayDays;
          worstGoalName = goal.name;
        }
        if (goal.targetDate) {
          const target = parseDateKey(goal.targetDate);
          const etaAfter = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + Math.round(monthsAfter * 30),
          );
          if (etaAfter > target) deadlineAtRisk = true;
        }
        if (delayDays >= 7) {
          const monthsDiff = (delayDays / 30).toFixed(1).replace(/\.0$/, '');
          detailParts.push(
            `${goal.name} slips by ~${delayDays >= 45 ? `${monthsDiff} months` : `${delayDays} days`}.`,
          );
        }
      }
    } else if (oneTimeCostBaseMinor > 0) {
      if (effectiveMonthlyPace > 0) {
        const delayDays = Math.max(1, Math.round((oneTimeCostBaseMinor / effectiveMonthlyPace) * 30));
        if (delayDays > maxDelayDays) {
          maxDelayDays = delayDays;
          worstGoalName = goal.name;
        }
        if (goal.targetDate) {
          const target = parseDateKey(goal.targetDate);
          const monthsAfter = (remainingBase + oneTimeCostBaseMinor) / effectiveMonthlyPace;
          const etaAfter = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + Math.round(monthsAfter * 30),
          );
          if (etaAfter > target) deadlineAtRisk = true;
        }
      } else {
        maxDelayDays = Math.max(maxDelayDays, 30);
        worstGoalName = goal.name;
        if (goal.targetDate) deadlineAtRisk = true;
      }
    }
  }

  let status: AdvisorPillarStatus = 'good';
  if (netAfter < 0 || maxDelayDays >= 45 || (deadlineAtRisk && maxDelayDays >= 14)) {
    status = 'danger';
  } else if (
    maxDelayDays >= 14 ||
    deadlineAtRisk ||
    (rateBefore !== null && rateAfter !== null && rateBefore - rateAfter >= 8)
  ) {
    status = 'warning';
  }

  let headline: string;
  if (maxDelayDays >= 999) {
    headline = `Stalls ${worstGoalName} progress`;
  } else if (effectiveMonthlyPace <= 0 && (oneTimeCostBaseMinor > 0 || monthlyDragBaseMinor > 0)) {
    headline = `Deepens deficit & stalls ${worstGoalName}`;
  } else if (maxDelayDays >= 45) {
    const mos = (maxDelayDays / 30).toFixed(1).replace(/\.0$/, '');
    headline = `Delays ${worstGoalName} by ~${mos} months`;
  } else if (maxDelayDays >= 7) {
    headline = `Delays ${worstGoalName} by ~${maxDelayDays} days`;
  } else {
    headline = `Keeps ${worstGoalName} on track`;
  }

  const savingsShiftText =
    projectedMonthIncome > 0
      ? `Projected ${baseline.monthLabel} net savings shifts from ${formatMoney(netBefore, cur)} to ${formatMoney(netAfter, cur)}.`
      : `Recent savings pace is ${formatMoney(effectiveMonthlyPace, cur)}/mo.`;

  const extraDetail =
    detailParts.length > 0
      ? ` ${detailParts.slice(0, 2).join(' ')}`
      : deadlineAtRisk
        ? ` Puts your ${worstGoalName} target date at risk.`
        : '';

  return {
    status,
    headline,
    detail: `${savingsShiftText}${extraDetail}`.trim(),
    beforeValue: formatMoney(netBefore, cur),
    afterValue: formatMoney(netAfter, cur),
    maxDelayDays,
    deadlineAtRisk,
  };
}

function evaluateBudgetPillar(
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
  costBaseMinor: number,
  categoryId: string | null,
  categoryName: string | null,
  isMonthlyRecurring: boolean,
): {
  pillar: AdvisorPillar;
  exceedsOverall: boolean;
  exceedsCategory: boolean;
  approachingAny: boolean;
  excessOverallPct: number;
} {
  const cur = baseline.baseCurrency;
  const matchedCatBudget = categoryId
    ? baseline.budgetStatuses.find((b) => b.categoryIds.includes(categoryId)) ?? null
    : null;
  const targetBudget = matchedCatBudget ?? baseline.overallBudget;

  if (!targetBudget) {
    const hasOtherBudgets = baseline.budgetStatuses.length > 0;
    return {
      pillar: {
        id: 'budget',
        label: 'Monthly Budget',
        status: 'neutral',
        headline: categoryName
          ? `No dedicated ${categoryName} budget set`
          : 'No overall monthly budget configured',
        detail: hasOtherBudgets
          ? `You have ${baseline.budgetStatuses.length} category budget${baseline.budgetStatuses.length === 1 ? '' : 's'} active — tap one below to test against it.`
          : 'Add a monthly budget in More → Budgets for automated limit guardrails.',
      },
      exceedsOverall: false,
      exceedsCategory: false,
      approachingAny: false,
      excessOverallPct: 0,
    };
  }

  const costInBudgetCur =
    convertToBase(costBaseMinor, cur, targetBudget.currencyCode, ctx.exchangeRates) ?? costBaseMinor;
  const beforeSpent = targetBudget.spentMinor;
  const afterSpent = beforeSpent + costInBudgetCur;
  const limit = targetBudget.effectiveLimitMinor;
  const beforePct = limit > 0 ? (beforeSpent / limit) * 100 : 0;
  const afterPct = limit > 0 ? (afterSpent / limit) * 100 : 0;
  const overMinor = Math.max(0, afterSpent - limit);
  const remainingAfter = Math.max(0, limit - afterSpent);

  let overallNote = '';
  let exceedsOverall = false;
  let excessOverallPct = 0;

  if (baseline.overallBudget) {
    const b = baseline.overallBudget;
    const cInB = convertToBase(costBaseMinor, cur, b.currencyCode, ctx.exchangeRates) ?? costBaseMinor;
    const afterO = b.spentMinor + cInB;
    const pctO = b.effectiveLimitMinor > 0 ? (afterO / b.effectiveLimitMinor) * 100 : 0;
    if (afterO > b.effectiveLimitMinor) {
      exceedsOverall = true;
      excessOverallPct = pctO - 100;
    }
    if (matchedCatBudget && b.budgetId !== matchedCatBudget.budgetId) {
      const overO = Math.max(0, afterO - b.effectiveLimitMinor);
      overallNote =
        overO > 0
          ? ` Overall ${b.name} also goes ${formatMoney(overO, b.currencyCode)} over limit (${formatPercentage(pctO, 0)}).`
          : ` Overall ${b.name} moves to ${formatPercentage(pctO, 0)}.`;
    }
  }

  const exceedsTarget = afterSpent > limit;
  const exceedsCategory = Boolean(matchedCatBudget) && exceedsTarget;
  const approaching = !exceedsTarget && afterPct >= 80;

  let status: AdvisorPillarStatus = 'good';
  if (exceedsTarget || exceedsOverall) status = 'danger';
  else if (approaching) status = 'warning';

  const recurringSuffix = isMonthlyRecurring ? '/mo' : '';
  const headline = exceedsTarget
    ? `Exceeds ${targetBudget.name} by ${formatMoney(overMinor, targetBudget.currencyCode)}`
    : approaching
      ? `Pushes ${targetBudget.name} to ${formatPercentage(afterPct, 0)}`
      : `Stays within ${targetBudget.name} (${formatPercentage(afterPct, 0)} used)`;

  const detail = exceedsTarget
    ? `Moves from ${formatMoney(beforeSpent, targetBudget.currencyCode)} to ${formatMoney(afterSpent, targetBudget.currencyCode)} against your ${formatMoney(limit, targetBudget.currencyCode)} cap${recurringSuffix}.${overallNote}`
    : `Leaves ${formatMoney(remainingAfter, targetBudget.currencyCode)} remaining across the next ${targetBudget.daysRemaining} day${targetBudget.daysRemaining === 1 ? '' : 's'}.${overallNote}`;

  return {
    pillar: {
      id: 'budget',
      label: matchedCatBudget ? matchedCatBudget.name : 'Monthly Budget',
      status,
      headline,
      detail,
      beforeValue: formatPercentage(beforePct, 0),
      afterValue: formatPercentage(afterPct, 0),
      progressPct: Math.min(140, Math.round(afterPct)),
    },
    exceedsOverall,
    exceedsCategory,
    approachingAny: approaching,
    excessOverallPct,
  };
}

function findEarliestSafeMonth(
  baseline: AdvisorBaseline,
  costBaseMinor: number,
): { offset: number; label: string; projectedEndMinor: number } | null {
  const now = baseline.asOf;
  const monthlySurplus = baseline.expectedMonthlyIncomeMinor - baseline.expectedMonthlyExpenseMinor;
  if (monthlySurplus <= 0) return null;

  let runningBalance = baseline.runway.endingCashMinor;
  for (let offset = 1; offset <= 6; offset += 1) {
    runningBalance += monthlySurplus;
    const afterPurchase = runningBalance - costBaseMinor;
    if (afterPurchase >= baseline.safetyBufferMinor) {
      const target = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return {
        offset,
        label: formatMonthLong(target.getFullYear(), target.getMonth()),
        projectedEndMinor: afterPurchase,
      };
    }
  }
  return null;
}

function evaluatePurchaseScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'purchase' }>,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;

  const amountBaseMinor = convertToBase(
    intent.amountMinor,
    intent.currencyCode,
    cur,
    ctx.exchangeRates,
  );
  if (amountBaseMinor === null) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content: `No exchange rate is saved for ${intent.currencyCode} → ${cur}, so I can't convert ${formatMoney(intent.amountMinor, intent.currencyCode)}. Add a rate in Settings → Currencies or ask in ${cur}.`,
    };
  }

  let offsetBaseMinor = 0;
  if (intent.offsetIncomeMinor && intent.offsetIncomeMinor > 0) {
    const convertedOffset = convertToBase(
      intent.offsetIncomeMinor,
      intent.offsetCurrencyCode ?? intent.currencyCode,
      cur,
      ctx.exchangeRates,
    );
    if (convertedOffset === null) {
      return {
        id: createMessageId(),
        role: 'assistant',
        source: 'offline_advisor',
        createdAt: now.toISOString(),
        content: `No exchange rate is saved for ${intent.offsetCurrencyCode ?? intent.currencyCode} → ${cur}, so I can't convert the ${formatMoney(intent.offsetIncomeMinor, intent.offsetCurrencyCode ?? intent.currencyCode)} trade-in/sale offset. Add a rate in Settings → Currencies or ask in ${cur}.`,
      };
    }
    offsetBaseMinor = convertedOffset;
  }

  const netCostBaseMinor = Math.max(0, amountBaseMinor - offsetBaseMinor);
  const installments = intent.installments && intent.installments >= 2 ? intent.installments : 1;
  const delayMonths = intent.delayMonths && intent.delayMonths >= 1 ? intent.delayMonths : 0;
  const perInstallmentMinor = Math.ceil(netCostBaseMinor / installments);
  const immediateCashImpactMinor =
    delayMonths === 0 ? (installments === 1 ? amountBaseMinor : perInstallmentMinor) : 0;
  const immediateOffsetIncomeMinor =
    delayMonths === 0 && installments === 1 ? offsetBaseMinor : 0;

  const startingCash = intent.includeSavingsAccounts
    ? baseline.spendableCashMinor + baseline.protectedSavingsMinor
    : baseline.spendableCashMinor;

  const todayKey = toDateKey(now);
  const scheduledThisMonth = getScheduledOccurrencesInWindow(
    ctx.recurringRules,
    ctx.recurringOccurrences,
    todayKey,
    baseline.monthEndDateKey,
    cur,
    ctx.exchangeRates,
  );

  const afterRunway = simulateRestOfMonthRunway({
    now,
    startingCashMinor: startingCash,
    extraPurchaseTodayMinor: immediateCashImpactMinor,
    extraIncomeTodayMinor: immediateOffsetIncomeMinor,
    projectedDailyVariableMinor: baseline.projectedDailyVariableMinor,
    scheduledEvents: scheduledThisMonth,
    monthEndDay: baseline.totalDaysInMonth,
  });

  const extraByMonthOffset: Record<number, number> = {};
  for (let i = 0; i < installments; i += 1) {
    const offset = delayMonths + i;
    if (offset <= 3) {
      extraByMonthOffset[offset] = (extraByMonthOffset[offset] ?? 0) + perInstallmentMinor;
    }
  }

  const projectedMonthIncome =
    baseline.thisMonthBundle.summary.incomeMinor + baseline.runway.upcomingIncomeMinor;
  const projectedMonthExpense =
    baseline.thisMonthBundle.summary.expenseMinor +
    baseline.runway.upcomingBillsMinor +
    baseline.runway.projectedVariableMinor;
  const projectedMonthNetBase = projectedMonthIncome - projectedMonthExpense;

  const horizon = projectMultiMonthHorizon({
    now,
    startingCashMinor: startingCash,
    currentMonthRunwayEndMinor:
      baseline.runway.endingCashMinor +
      (intent.includeSavingsAccounts ? baseline.protectedSavingsMinor : 0),
    currentMonthNetSavingsMinor: projectedMonthNetBase,
    expectedMonthlyIncomeMinor: baseline.expectedMonthlyIncomeMinor,
    expectedMonthlyExpenseMinor: baseline.expectedMonthlyExpenseMinor,
    scenarioExtraByMonthOffset: extraByMonthOffset,
    monthsAhead: 3,
  });

  const targetHorizonPoint = horizon[Math.min(delayMonths, horizon.length - 1)];
  const anyFutureShortfall = horizon.some((p) => p.shortfall);
  const runsOutThisMonth = afterRunway.firstNegativeDateKey !== null;
  const bottleneckAfter = Math.min(afterRunway.endingCashMinor, afterRunway.lowestBalanceMinor);
  const belowBufferThisMonth = !runsOutThisMonth && bottleneckAfter < baseline.safetyBufferMinor;

  // Pillar 1: Month-End Cash Runway (with named bill attribution!)
  let runwayStatus: AdvisorPillarStatus = 'good';
  let runwayHeadline: string;
  let runwayDetail: string;

  const triggerBillText = afterRunway.triggerBill
    ? `${afterRunway.triggerBill.title} (${formatMoney(afterRunway.triggerBill.amountMinor, cur)} on ${formatDateKeyShort(afterRunway.triggerBill.dateKey)})`
    : null;

  if (delayMonths > 0) {
    const targetMonthName = formatMonthLong(now.getFullYear(), now.getMonth() + delayMonths);
    if (targetHorizonPoint.shortfall) {
      runwayStatus = 'danger';
      runwayHeadline = `Still runs short in ${targetMonthName} (${formatMoney(targetHorizonPoint.projectedEndBalanceMinor, cur)})`;
      runwayDetail = `Waiting until ${targetMonthName} still leaves projected liquid cash negative at your current monthly pace.`;
    } else if (targetHorizonPoint.projectedEndBalanceMinor < baseline.safetyBufferMinor) {
      runwayStatus = 'warning';
      runwayHeadline = `Tight cushion in ${targetMonthName} (${formatMoney(targetHorizonPoint.projectedEndBalanceMinor, cur)} left)`;
      runwayDetail = `Waiting keeps ${baseline.monthLabel} intact (${formatMoney(afterRunway.endingCashMinor, cur)}), though ${targetMonthName} stays below your ${formatMoney(baseline.safetyBufferMinor, cur)} cushion.`;
    } else {
      runwayStatus = 'good';
      runwayHeadline = `Comfortable in ${targetMonthName} (${formatMoney(targetHorizonPoint.projectedEndBalanceMinor, cur)} left)`;
      runwayDetail = `Keeps ${baseline.monthLabel} safe (${formatMoney(afterRunway.endingCashMinor, cur)} projected) and absorbs the cost in ${targetMonthName} with buffer to spare.`;
    }
  } else if (runsOutThisMonth) {
    runwayStatus = 'danger';
    const deficitMinor = Math.abs(afterRunway.lowestBalanceMinor);
    const outDateLabel = formatDateKeyShort(afterRunway.firstNegativeDateKey!);
    runwayHeadline = `Runs out of cash around ${outDateLabel} (${formatMoney(deficitMinor, cur)} short)`;
    runwayDetail = triggerBillText
      ? `Between ${triggerBillText} and your ~${formatMoney(baseline.projectedDailyVariableMinor, cur)}/day spending pace, everyday cash drops to ${formatMoney(afterRunway.lowestBalanceMinor, cur)} before ${baseline.monthEndLabel}.${
          baseline.protectedSavingsMinor > 0 && !intent.includeSavingsAccounts
            ? ` Savings (${formatMoney(baseline.protectedSavingsMinor, cur)}) is kept protected.`
            : ''
        }`
      : `Upcoming bills (${formatMoney(afterRunway.upcomingBillsMinor, cur)}) plus your ~${formatMoney(baseline.projectedDailyVariableMinor, cur)}/day pace leave you ${formatMoney(deficitMinor, cur)} short by ${baseline.monthEndLabel}.${
          baseline.protectedSavingsMinor > 0 && !intent.includeSavingsAccounts
            ? ` Savings (${formatMoney(baseline.protectedSavingsMinor, cur)}) is kept protected.`
            : ''
        }`;
  } else if (belowBufferThisMonth) {
    runwayStatus = 'warning';
    runwayHeadline = `Squeezes your safety buffer (${formatMoney(afterRunway.endingCashMinor, cur)} left)`;
    runwayDetail = `You stay cash-positive through ${baseline.monthEndLabel}, but your lowest balance (${formatMoney(bottleneckAfter, cur)} on ${formatDateKeyShort(afterRunway.lowestBalanceDateKey)}) dips below your ${formatMoney(baseline.safetyBufferMinor, cur)} cushion.`;
  } else if (anyFutureShortfall) {
    runwayStatus = 'warning';
    const shortfallPoint = horizon.find((p) => p.shortfall)!;
    runwayHeadline = `Survives ${baseline.monthLabel}, strains ${shortfallPoint.monthLabel}`;
    runwayDetail = `You end ${baseline.monthLabel} at ${formatMoney(afterRunway.endingCashMinor, cur)}, but continuing payments create a ${formatMoney(Math.abs(shortfallPoint.projectedEndBalanceMinor), cur)} shortfall in ${shortfallPoint.monthLabel}.`;
  } else {
    runwayStatus = 'good';
    runwayHeadline = `Covers ${baseline.monthLabel} with ${formatMoney(afterRunway.endingCashMinor, cur)} left`;
    runwayDetail = `After ${formatMoney(immediateCashImpactMinor, cur)}, scheduled bills (${formatMoney(afterRunway.upcomingBillsMinor, cur)}), and your ~${formatMoney(baseline.projectedDailyVariableMinor, cur)}/day pace, cash stays safely above your ${formatMoney(baseline.safetyBufferMinor, cur)} buffer.`;
  }

  const runwayPillar: AdvisorPillar = {
    id: 'runway',
    label: delayMonths > 0 ? 'Future Cash Runway' : 'Month-End Cash',
    status: runwayStatus,
    headline: runwayHeadline,
    detail: runwayDetail,
    beforeValue: formatMoney(baseline.runway.endingCashMinor, cur),
    afterValue: formatMoney(
      delayMonths > 0 ? targetHorizonPoint.projectedEndBalanceMinor : afterRunway.endingCashMinor,
      cur,
    ),
  };

  // Pillar 2: Budget Impact
  const budgetEval = evaluateBudgetPillar(
    baseline,
    ctx,
    perInstallmentMinor,
    intent.categoryId,
    intent.categoryName,
    false,
  );

  // Pillar 3: Savings Path & Goals Impact (use Month-0 installment impact so pillar matches horizon chart!)
  const month0SavingsImpact =
    delayMonths === 0 ? (installments > 1 ? perInstallmentMinor : netCostBaseMinor) : 0;
  const goalEval = computeGoalDelaySummary(
    baseline,
    ctx,
    netCostBaseMinor,
    0,
    month0SavingsImpact,
  );
  const savingsPillar: AdvisorPillar = {
    id: 'savings',
    label: 'Savings & Goals',
    status: goalEval.status,
    headline: goalEval.headline,
    detail: goalEval.detail,
    beforeValue: goalEval.beforeValue,
    afterValue: goalEval.afterValue,
  };

  // Overall Verdict
  let verdict: AdvisorVerdict = 'safe';
  if (
    runwayStatus === 'danger' ||
    (budgetEval.exceedsOverall && budgetEval.excessOverallPct >= 15 && goalEval.status === 'danger')
  ) {
    verdict = 'high_risk';
  } else if (
    runwayStatus === 'warning' ||
    budgetEval.exceedsOverall ||
    budgetEval.exceedsCategory ||
    budgetEval.approachingAny ||
    goalEval.status === 'danger' ||
    goalEval.status === 'warning' ||
    intent.includeSavingsAccounts
  ) {
    verdict = 'caution';
  }

  const actionPhrase = formatActionPhrase(intent.itemLabel, netCostBaseMinor, cur);
  const subjectTitle = formatSubjectTitle(intent.itemLabel, netCostBaseMinor, cur);
  const offsetDesc =
    offsetBaseMinor > 0
      ? ` (${formatMoney(amountBaseMinor, cur)} minus ${formatMoney(offsetBaseMinor, cur)} sale/trade-in)`
      : '';
  const modifierDesc =
    delayMonths > 0
      ? `${offsetDesc} in ${formatMonthLong(now.getFullYear(), now.getMonth() + delayMonths)}`
      : installments > 1
        ? `${offsetDesc} split into ${installments} × ${formatMoney(perInstallmentMinor, cur)}`
        : offsetDesc;

  const verdictTitle =
    verdict === 'high_risk'
      ? 'Hold off for now'
      : verdict === 'caution'
        ? 'Proceed with caution'
        : 'Go ahead — fits your plan';

  let verdictSubtitle: string;
  if (verdict === 'high_risk') {
    if (runsOutThisMonth && triggerBillText) {
      verdictSubtitle = `Right now, ${actionPhrase}${modifierDesc} leaves you ${formatMoney(Math.abs(afterRunway.lowestBalanceMinor), cur)} short around ${formatDateKeyShort(afterRunway.firstNegativeDateKey!)} when ${triggerBillText} hits.`;
    } else if (runsOutThisMonth) {
      verdictSubtitle = `Right now, ${actionPhrase}${modifierDesc} drains your everyday cash before ${baseline.monthEndLabel} (${formatMoney(afterRunway.endingCashMinor, cur)} projected).`;
    } else {
      verdictSubtitle = `Right now, ${actionPhrase}${modifierDesc} breaks your monthly budget and pulls your cash flow into a deficit.`;
    }
  } else if (verdict === 'caution') {
    if (intent.includeSavingsAccounts) {
      verdictSubtitle = `You can cover ${subjectTitle}${modifierDesc} by dipping into savings, though everyday cash alone wouldn't absorb it.`;
    } else if (budgetEval.exceedsCategory || budgetEval.exceedsOverall) {
      verdictSubtitle = `Your cash covers ${subjectTitle}${modifierDesc}, but it pushes your budget over limit${goalEval.maxDelayDays >= 7 ? ` and slows your savings pace` : ''}.`;
    } else {
      verdictSubtitle = `You can cover ${subjectTitle}${modifierDesc}, but it tightens your month-end cushion or delays your savings goals.`;
    }
  } else {
    verdictSubtitle = `${subjectTitle.charAt(0).toUpperCase() + subjectTitle.slice(1)}${modifierDesc} fits comfortably inside your cash runway, budget, and savings trajectory.`;
  }

  // Actionable CFO Next Steps
  const recommendations: string[] = [];
  if (offsetBaseMinor > 0) {
    recommendations.push(
      `Confirm the ${formatMoney(offsetBaseMinor, cur)} sale/trade-in before buying so you aren't temporarily short ${formatMoney(offsetBaseMinor, cur)} in cash.`,
    );
  }
  if (verdict !== 'safe' && delayMonths === 0) {
    const earliest = findEarliestSafeMonth(baseline, netCostBaseMinor);
    if (earliest) {
      recommendations.push(
        `Wait until ${earliest.label} — buy outright with ~${formatMoney(earliest.projectedEndMinor, cur)} projected left over.`,
      );
    } else if (netCostBaseMinor > baseline.safeToSpendMinor) {
      // Dedicated weekly savings plan
      const weeklyTarget = Math.max(
        1_000,
        Math.round(Math.max(baseline.avgMonthlySavingsMinor * 0.35, netCostBaseMinor / 8) / 4),
      );
      const weeksNeeded = Math.max(2, Math.ceil(netCostBaseMinor / weeklyTarget));
      recommendations.push(
        `Build a mini-fund: set aside ~${formatMoney(weeklyTarget, cur)}/week for ${weeksNeeded} weeks to buy it debt-free.`,
      );
    }
  }
  if (verdict === 'high_risk' && installments === 1 && netCostBaseMinor >= 5_000) {
    const threeSplit = Math.ceil(netCostBaseMinor / 3);
    if (threeSplit <= baseline.cashSafeToSpendMinor) {
      recommendations.push(
        `Split into 3 payments of ${formatMoney(threeSplit, cur)} to stay cash-positive through ${baseline.monthEndLabel}.`,
      );
    }
  }
  if (verdict !== 'safe') {
    const topSpike = baseline.signals.categorySpikes[0];
    if (topSpike) {
      recommendations.push(
        `Trim ${topSpike.categoryName} back toward last month's level (+${formatMoney(topSpike.deltaMinor, cur)} vs prior month) to fund this faster.`,
      );
    } else if (baseline.thisMonthBundle.categoryBreakdown.length > 0) {
      const topCat = baseline.thisMonthBundle.categoryBreakdown[0];
      const trim20 = Math.round(topCat.amountMinor * 0.2);
      if (trim20 > 0) {
        recommendations.push(
          `Offset the cost by trimming ${topCat.categoryName} by 20% (~${formatMoney(trim20, cur)}/mo freed).`,
        );
      }
    }
  }
  if (verdict === 'safe') {
    const effectiveImmediateOutflow = Math.max(0, immediateCashImpactMinor - immediateOffsetIncomeMinor);
    const newDailySafe = Math.max(
      0,
      Math.floor(
        Math.max(0, baseline.safeToSpendMinor - effectiveImmediateOutflow) /
          baseline.remainingDaysInclusive,
      ),
    );
    recommendations.push(
      `After this purchase, keep discretionary spending around ${formatMoney(newDailySafe, cur)}/day for the remaining ${baseline.remainingDaysInclusive} days.`,
    );
  }

  // Contextual Follow-Up Chips
  const followUps: AdvisorFollowUpChip[] = [];
  if (delayMonths === 0 && verdict !== 'safe') {
    followUps.push({ label: 'Wait until next month', prompt: 'What if I wait until next month?' });
  }
  if (installments === 1 && amountBaseMinor >= 3_000 && verdict !== 'safe') {
    followUps.push({ label: 'Split into 3 payments', prompt: 'What if I split it into 3 payments?' });
  }
  if (!intent.includeSavingsAccounts && baseline.protectedSavingsMinor > 0 && verdict === 'high_risk') {
    followUps.push({ label: 'Dip into savings?', prompt: 'What if I dip into savings?' });
  }
  if (verdict !== 'safe') {
    followUps.push({ label: 'How to make room', prompt: 'How can I make room for it?' });
  }
  if (!intent.categoryId) {
    const firstCatBudget = baseline.budgetStatuses.find((b) => b.categoryIds.length > 0);
    if (firstCatBudget) {
      followUps.push({
        label: `Check ${firstCatBudget.name}`,
        prompt: `Check against my ${firstCatBudget.name}`,
      });
    }
  }
  if (followUps.length < 3) {
    followUps.push({ label: '3-month forecast', prompt: 'Forecast my next 3 months' });
  }

  const scenario: AdvisorScenarioSnapshot = {
    kind: 'purchase',
    amountMinor: intent.amountMinor,
    currencyCode: intent.currencyCode,
    itemLabel: intent.itemLabel,
    categoryId: intent.categoryId,
    categoryName: intent.categoryName,
    frequency: 'once',
    installments,
    delayMonths,
    includeSavingsAccounts: intent.includeSavingsAccounts,
  };

  const report: AdvisorReport = {
    verdict,
    verdictTitle,
    verdictSubtitle,
    currencyCode: cur,
    metrics: [
      {
        label: delayMonths > 0 ? `${targetHorizonPoint.monthLabel} End` : `${baseline.monthEndLabel} Cash`,
        value: formatMoney(
          delayMonths > 0 ? targetHorizonPoint.projectedEndBalanceMinor : afterRunway.endingCashMinor,
          cur,
        ),
        tone: runwayStatus,
      },
      {
        label: 'Safe Limit',
        value: formatMoney(baseline.safeToSpendMinor, cur),
        tone: netCostBaseMinor <= baseline.safeToSpendMinor ? 'good' : 'warning',
      },
      offsetBaseMinor > 0
        ? {
            label: 'Net Cost',
            value: formatMoney(netCostBaseMinor, cur),
            tone: netCostBaseMinor <= baseline.safeToSpendMinor ? 'good' : 'warning',
          }
        : {
            label: 'Days Left',
            value: `${baseline.remainingDaysInclusive}d`,
            tone: 'neutral',
          },
    ],
    pillars: [runwayPillar, budgetEval.pillar, savingsPillar],
    ...(delayMonths > 0 || installments > 1 || anyFutureShortfall ? { horizon } : {}),
    recommendations: recommendations.slice(0, 3),
    followUps: followUps.slice(0, 4),
    assumptionNote: buildAssumptionNote(baseline),
    scenario,
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    content: formatAdvisorMessageContent(report),
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    advisorReport: report,
  };
}

function evaluateRecurringScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'recurring' }>,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;

  const baseAmt = convertToBase(intent.amountMinor, intent.currencyCode, cur, ctx.exchangeRates);
  if (baseAmt === null) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content: `No exchange rate is saved for ${intent.currencyCode} → ${cur}. Add a rate in Settings → Currencies or ask in ${cur}.`,
    };
  }

  const monthlyCostMinor = normalizeRecurringToMonthlyMinor(baseAmt, intent.frequency, null);
  const yearlyCostMinor = monthlyCostMinor * 12;

  const extraByMonthOffset: Record<number, number> = {
    0: monthlyCostMinor,
    1: monthlyCostMinor,
    2: monthlyCostMinor,
    3: monthlyCostMinor,
  };

  const projectedMonthIncome =
    baseline.thisMonthBundle.summary.incomeMinor + baseline.runway.upcomingIncomeMinor;
  const projectedMonthExpense =
    baseline.thisMonthBundle.summary.expenseMinor +
    baseline.runway.upcomingBillsMinor +
    baseline.runway.projectedVariableMinor;

  const horizon = projectMultiMonthHorizon({
    now,
    startingCashMinor: baseline.spendableCashMinor,
    currentMonthRunwayEndMinor: baseline.runway.endingCashMinor,
    currentMonthNetSavingsMinor: projectedMonthIncome - projectedMonthExpense,
    expectedMonthlyIncomeMinor: baseline.expectedMonthlyIncomeMinor,
    expectedMonthlyExpenseMinor: baseline.expectedMonthlyExpenseMinor,
    scenarioExtraByMonthOffset: extraByMonthOffset,
    monthsAhead: 3,
  });

  const monthlySurplusBefore =
    baseline.expectedMonthlyIncomeMinor - baseline.expectedMonthlyExpenseMinor;
  const monthlySurplusAfter = monthlySurplusBefore - monthlyCostMinor;
  const anyShortfall = horizon.some((h) => h.shortfall);

  const runwayStatus: AdvisorPillarStatus =
    anyShortfall || monthlySurplusAfter < 0
      ? 'danger'
      : horizon[0].projectedEndBalanceMinor < baseline.safetyBufferMinor
        ? 'warning'
        : 'good';

  const newRecurringTotalMinor = baseline.monthlyRecurringExpenseMinor + monthlyCostMinor;
  const fixedPctAfter =
    baseline.expectedMonthlyIncomeMinor > 0
      ? Number(((newRecurringTotalMinor / baseline.expectedMonthlyIncomeMinor) * 100).toFixed(0))
      : null;

  const runwayPillar: AdvisorPillar = {
    id: 'runway',
    label: 'Monthly Cash Flow',
    status: runwayStatus,
    headline:
      monthlySurplusAfter < 0
        ? `Creates a ${formatMoney(Math.abs(monthlySurplusAfter), cur)}/mo ongoing deficit`
        : anyShortfall
          ? `Triggers a cash shortfall by ${horizon.find((h) => h.shortfall)!.monthLabel}`
          : `Leaves ${formatMoney(monthlySurplusAfter, cur)}/mo in surplus`,
    detail: `Raises fixed recurring bills from ${formatMoney(baseline.monthlyRecurringExpenseMinor, cur)}/mo to ${formatMoney(newRecurringTotalMinor, cur)}/mo${
      fixedPctAfter !== null ? ` (${fixedPctAfter}% of expected income)` : ''
    }.`,
    beforeValue: `${formatMoney(monthlySurplusBefore, cur)}/mo`,
    afterValue: `${formatMoney(monthlySurplusAfter, cur)}/mo`,
  };

  const budgetEval = evaluateBudgetPillar(
    baseline,
    ctx,
    monthlyCostMinor,
    intent.categoryId,
    intent.categoryName ?? 'Subscriptions',
    true,
  );

  const goalEval = computeGoalDelaySummary(baseline, ctx, 0, monthlyCostMinor);
  const savingsPillar: AdvisorPillar = {
    id: 'savings',
    label: 'Long-Term Savings',
    status: goalEval.status,
    headline: goalEval.headline,
    detail: `${goalEval.detail} Over 12 months this adds up to ${formatMoney(yearlyCostMinor, cur)}.`,
    beforeValue: goalEval.beforeValue,
    afterValue: goalEval.afterValue,
  };

  const verdict: AdvisorVerdict =
    runwayStatus === 'danger' || goalEval.maxDelayDays >= 90
      ? 'high_risk'
      : runwayStatus === 'warning' ||
          budgetEval.exceedsOverall ||
          budgetEval.exceedsCategory ||
          goalEval.status !== 'good'
        ? 'caution'
        : 'safe';

  const label = intent.itemLabel ?? 'This recurring commitment';
  const verdictTitle =
    verdict === 'high_risk'
      ? 'Hold off — drains monthly surplus'
      : verdict === 'caution'
        ? 'Fits, with noticeable ongoing drag'
        : 'Sustainable monthly commitment';
  const verdictSubtitle = `${label} adds ${formatMoney(monthlyCostMinor, cur)}/mo (${formatMoney(yearlyCostMinor, cur)}/year) to your fixed bills.`;

  const topExistingSub = ctx.recurringRules
    .filter((r) => r.deletedAt == null && !r.isPaused && r.type === 'expense' && r.isSubscription)
    .map((r) => ({
      title: r.title,
      monthly:
        convertToBase(
          normalizeRecurringToMonthlyMinor(r.amountMinor, r.frequency, r.customIntervalDays),
          r.currencyCode,
          cur,
          ctx.exchangeRates,
        ) ?? 0,
    }))
    .filter((s) => s.monthly > 0)
    .sort((a, b) => b.monthly - a.monthly)[0];

  const recommendations: string[] = [];
  if (verdict !== 'safe') {
    recommendations.push(
      topExistingSub
        ? `Swap rather than stack: pausing ${topExistingSub.title} (${formatMoney(topExistingSub.monthly, cur)}/mo) offsets part or all of this ${formatMoney(monthlyCostMinor, cur)}/mo bill.`
        : `Swap rather than stack: pausing an existing subscription frees ${formatMoney(monthlyCostMinor, cur)}/mo cleanly.`,
    );
  }
  recommendations.push(
    `Fixed recurring commitments would reach ${formatMoney(newRecurringTotalMinor, cur)}/mo${
      fixedPctAfter !== null ? ` (${fixedPctAfter}% of expected income)` : ''
    }.`,
  );

  const report: AdvisorReport = {
    verdict,
    verdictTitle,
    verdictSubtitle,
    currencyCode: cur,
    metrics: [
      { label: 'Monthly Cost', value: `${formatMoney(monthlyCostMinor, cur)}/mo`, tone: verdict === 'safe' ? 'good' : 'warning' },
      { label: 'Annual Cost', value: `${formatMoney(yearlyCostMinor, cur)}/yr`, tone: 'neutral' },
      { label: 'New Surplus', value: `${formatMoney(monthlySurplusAfter, cur)}/mo`, tone: monthlySurplusAfter >= 0 ? 'good' : 'danger' },
    ],
    pillars: [runwayPillar, budgetEval.pillar, savingsPillar],
    horizon,
    recommendations,
    followUps: [
      { label: 'Top subscriptions', prompt: 'Which subscriptions cost me the most?' },
      { label: 'How to make room', prompt: 'How can I make room for it?' },
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'recurring',
      amountMinor: intent.amountMinor,
      currencyCode: intent.currencyCode,
      itemLabel: intent.itemLabel,
      categoryId: intent.categoryId,
      categoryName: intent.categoryName,
      frequency: intent.frequency,
      includeSavingsAccounts: intent.includeSavingsAccounts,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateSafeToSpendScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'safe_to_spend' }>,
  baseline: AdvisorBaseline,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const { signals } = baseline;

  const extraSavings = intent.includeSavingsAccounts ? baseline.protectedSavingsMinor : 0;
  const safeNow = Math.max(0, baseline.safeToSpendMinor + extraSavings);
  const dailySafe = Math.max(0, Math.floor(safeNow / baseline.remainingDaysInclusive));
  const budgetCapped =
    baseline.overallBudget !== null &&
    baseline.safeToSpendMinor < baseline.cashSafeToSpendMinor &&
    !intent.includeSavingsAccounts;

  const verdict: AdvisorVerdict =
    baseline.runway.firstNegativeDateKey !== null
      ? 'high_risk'
      : safeNow === 0 || dailySafe < Math.round(baseline.projectedDailyVariableMinor * 0.5)
        ? 'caution'
        : 'safe';

  const verdictTitle =
    verdict === 'high_risk'
      ? 'No safe discretionary room left'
      : verdict === 'caution'
        ? `Tight margin — ${formatMoney(safeNow, cur)} safe ceiling`
        : `${formatMoney(safeNow, cur)} safe to spend`;

  const velocityNote =
    signals.velocityDeltaPct !== null && Math.abs(signals.velocityDeltaPct) >= 15
      ? ` Current daily burn (${formatMoney(signals.currentDailyVariableMinor, cur)}/day) is ${
          signals.velocityDeltaPct > 0
            ? `${formatPercentage(signals.velocityDeltaPct, 0)} faster`
            : `${formatPercentage(Math.abs(signals.velocityDeltaPct), 0)} slower`
        } than your prior 2-month pace.`
      : '';

  const verdictSubtitle =
    verdict === 'high_risk'
      ? `Your current spending pace (~${formatMoney(baseline.projectedDailyVariableMinor, cur)}/day) and upcoming bills already push everyday cash negative before ${baseline.monthEndLabel}.${velocityNote}`
      : `You can spend up to ${formatMoney(safeNow, cur)} extra (~${formatMoney(dailySafe, cur)}/day over ${baseline.remainingDaysInclusive} days)${
          budgetCapped ? ', capped by your monthly budget,' : ''
        } without touching savings or missing bills.${velocityNote}`;

  const nextBill = baseline.runway.upcomingBills[0];
  const overallBudgetPaceRisk = baseline.overallBudget
    ? signals.budgetPaceRisks.find((r) => r.budgetId === baseline.overallBudget!.budgetId) ?? null
    : null;
  const pillars: AdvisorPillar[] = [
    {
      id: 'runway',
      label: 'Liquid Cash & Bills',
      status: baseline.runway.firstNegativeDateKey ? 'danger' : safeNow > 0 ? 'good' : 'warning',
      headline: `${formatMoney(baseline.spendableCashMinor + extraSavings, cur)} everyday cash on hand`,
      detail: `Reserves ${formatMoney(baseline.runway.upcomingBillsMinor, cur)} for upcoming bills${nextBill ? ` (next: ${nextBill.title} on ${formatDateKeyShort(nextBill.dateKey)})` : ''}, ~${formatMoney(baseline.runway.projectedVariableMinor, cur)} for daily spend, and a ${formatMoney(baseline.safetyBufferMinor, cur)} cushion.`,
    },
    {
      id: 'budget',
      label: 'Monthly Budget',
      status:
        baseline.overallBudget?.health === 'exceeded'
          ? 'danger'
          : baseline.overallBudget?.health === 'approaching' ||
              (overallBudgetPaceRisk !== null && overallBudgetPaceRisk.projectedUtilizationPct >= 105)
            ? 'warning'
            : baseline.overallBudget
              ? 'good'
              : 'neutral',
      headline: baseline.overallBudget
        ? `${formatMoney(Math.max(0, baseline.overallBudget.remainingMinor), baseline.overallBudget.currencyCode)} left in ${baseline.overallBudget.name}`
        : 'No overall monthly budget set',
      detail: baseline.overallBudget
        ? `At ${formatPercentage(baseline.overallBudget.utilizationPct, 0)} of your ${formatMoney(baseline.overallBudget.effectiveLimitMinor, baseline.overallBudget.currencyCode)} cap with ${formatPercentage(signals.monthElapsedPct, 0)} of ${baseline.monthLabel} elapsed${
            overallBudgetPaceRisk && overallBudgetPaceRisk.projectedUtilizationPct >= 105
              ? ` (pacing toward ${formatPercentage(overallBudgetPaceRisk.projectedUtilizationPct, 0)})`
              : ''
          }.`
        : 'Add an overall monthly budget in More → Budgets for tighter guardrails.',
      progressPct: baseline.overallBudget
        ? Math.min(140, Math.round(baseline.overallBudget.utilizationPct))
        : undefined,
    },
    {
      id: 'savings',
      label: 'Savings & Pace',
      status:
        signals.projectedSavingsRatePct !== null && signals.projectedSavingsRatePct < 0
          ? 'warning'
          : baseline.protectedSavingsMinor > 0 || (signals.projectedSavingsRatePct ?? 0) >= 15
            ? 'good'
            : 'neutral',
      headline:
        signals.projectedSavingsRatePct !== null
          ? `Projected ${formatPercentage(signals.projectedSavingsRatePct, 0)} savings rate (${formatMoney(signals.projectedMonthNetMinor, cur)} net)`
          : baseline.protectedSavingsMinor > 0
            ? `${formatMoney(baseline.protectedSavingsMinor, cur)} kept untouched in savings`
            : `Average monthly savings: ${formatMoney(baseline.avgMonthlySavingsMinor, cur)}/mo`,
      detail:
        baseline.protectedSavingsMinor > 0
          ? `${formatMoney(baseline.protectedSavingsMinor, cur)} in savings stays protected.${
              baseline.requiredGoalMonthlyMinor > 0
                ? ` Active goals need ~${formatMoney(baseline.requiredGoalMonthlyMinor, cur)}/mo to hit target dates.`
                : ''
            }`
          : baseline.requiredGoalMonthlyMinor > 0
            ? `Active savings goals need ~${formatMoney(baseline.requiredGoalMonthlyMinor, cur)}/mo to hit target dates.`
            : 'Savings accounts are excluded from everyday safe-to-spend by default.',
    },
  ];

  const recommendations: string[] = [];
  if (verdict === 'high_risk') {
    const neededDailyCut = Math.max(
      100,
      Math.ceil(Math.abs(baseline.runway.lowestBalanceMinor) / baseline.remainingDaysInclusive),
    );
    recommendations.push(
      `Cut discretionary spend by ~${formatMoney(neededDailyCut, cur)}/day over the next ${baseline.remainingDaysInclusive} days to avoid running short before ${baseline.monthEndLabel}.`,
    );
  } else {
    recommendations.push(
      `Cap extra discretionary spend at ${formatMoney(dailySafe, cur)}/day for the next ${baseline.remainingDaysInclusive} days to protect your ${formatMoney(baseline.runway.endingCashMinor, cur)} month-end balance.`,
    );
  }
  if (signals.categorySpikes.length > 0) {
    const spike = signals.categorySpikes[0];
    recommendations.push(
      `Watch ${spike.categoryName} (${formatMoney(spike.amountMinor, cur)}, +${formatPercentage(spike.deltaPct, 0)} vs last month) — it's your biggest pressure point.`,
    );
  } else if (safeNow >= 5_000) {
    recommendations.push(
      `Test a purchase right away: ask "Can I afford ${formatMoney(Math.round(safeNow * 0.5), cur)}?"`,
    );
  } else {
    recommendations.push('Stick to essentials until your next paycheck lands.');
  }

  const report: AdvisorReport = {
    verdict,
    verdictTitle,
    verdictSubtitle,
    currencyCode: cur,
    metrics: [
      { label: 'Safe Ceiling', value: formatMoney(safeNow, cur), tone: safeNow > 0 ? 'good' : 'danger' },
      { label: 'Daily Pace', value: `${formatMoney(dailySafe, cur)}/d`, tone: dailySafe > 0 ? 'good' : 'warning' },
      { label: `${baseline.monthEndLabel} Est.`, value: formatMoney(baseline.runway.endingCashMinor + extraSavings, cur), tone: baseline.runway.endingCashMinor >= 0 ? 'good' : 'danger' },
    ],
    pillars,
    recommendations: recommendations.slice(0, 3),
    followUps: [
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
      { label: 'Where is money leaking?', prompt: 'Where is my money leaking?' },
      { label: 'Test $200 purchase', prompt: 'Can I afford to buy an item for $200?' },
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'safe_to_spend',
      amountMinor: safeNow,
      currencyCode: cur,
      includeSavingsAccounts: intent.includeSavingsAccounts,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateForecastScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'forecast' }>,
  baseline: AdvisorBaseline,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const { signals } = baseline;

  const projectedMonthIncome = signals.projectedMonthIncomeMinor;
  const projectedMonthExpense = signals.projectedMonthExpenseMinor;

  const lumpyExtraByMonth: Record<number, number> = {};
  for (const renewal of signals.upcomingRenewals) {
    if (renewal.kind !== 'lumpy_bill' || !renewal.amountMinor) continue;
    const evDate = parseDateKey(renewal.dateKey);
    const offset = (evDate.getFullYear() - now.getFullYear()) * 12 + (evDate.getMonth() - now.getMonth());
    if (offset >= 1 && offset <= intent.monthsAhead) {
      lumpyExtraByMonth[offset] = (lumpyExtraByMonth[offset] ?? 0) + renewal.amountMinor;
    }
  }

  const horizon = projectMultiMonthHorizon({
    now,
    startingCashMinor:
      baseline.spendableCashMinor +
      (intent.includeSavingsAccounts ? baseline.protectedSavingsMinor : 0),
    currentMonthRunwayEndMinor:
      baseline.runway.endingCashMinor +
      (intent.includeSavingsAccounts ? baseline.protectedSavingsMinor : 0),
    currentMonthNetSavingsMinor: projectedMonthIncome - projectedMonthExpense,
    expectedMonthlyIncomeMinor: baseline.expectedMonthlyIncomeMinor,
    expectedMonthlyExpenseMinor: baseline.expectedMonthlyExpenseMinor,
    scenarioExtraByMonthOffset: lumpyExtraByMonth,
    monthsAhead: intent.monthsAhead,
  });

  const firstShortfall = horizon.find((h) => h.shortfall);
  const lastPoint = horizon[horizon.length - 1];
  const monthlyTrajectory =
    baseline.expectedMonthlyIncomeMinor - baseline.expectedMonthlyExpenseMinor;
  const trajectorySavingsRatePct =
    baseline.expectedMonthlyIncomeMinor > 0
      ? Number(((monthlyTrajectory / baseline.expectedMonthlyIncomeMinor) * 100).toFixed(0))
      : null;

  const verdict: AdvisorVerdict =
    baseline.runway.firstNegativeDateKey !== null || firstShortfall
      ? 'high_risk'
      : monthlyTrajectory < 0 || baseline.runway.endingCashMinor < baseline.safetyBufferMinor
        ? 'caution'
        : 'safe';

  const verdictTitle =
    verdict === 'high_risk'
      ? baseline.runway.firstNegativeDateKey
        ? `Cash shortfall projected around ${formatDateKeyShort(baseline.runway.firstNegativeDateKey)}`
        : `Cash shortfall projected in ${firstShortfall!.monthLabel}`
      : verdict === 'caution'
        ? 'Tight runway ahead — watch daily pace'
        : 'Healthy trajectory ahead';

  const triggerText = baseline.runway.triggerBill
    ? ` triggered by ${baseline.runway.triggerBill.title} (${formatMoney(baseline.runway.triggerBill.amountMinor, cur)} on ${formatDateKeyShort(baseline.runway.triggerBill.dateKey)})`
    : '';

  const verdictSubtitle =
    verdict === 'high_risk'
      ? `At ~${formatMoney(baseline.projectedDailyVariableMinor, cur)}/day plus scheduled bills${triggerText}, liquid cash dips negative unless spending slows.`
      : `Projected to finish ${baseline.monthLabel} at ${formatMoney(horizon[0].projectedEndBalanceMinor, cur)} and reach ${formatMoney(lastPoint.projectedEndBalanceMinor, cur)} by ${lastPoint.monthLabel}${
          trajectorySavingsRatePct !== null ? ` (~${trajectorySavingsRatePct}% monthly savings rate)` : ''
        }.`;

  const exceededBudgets = baseline.budgetStatuses.filter((b) => b.health === 'exceeded');
  const approachingBudgets = baseline.budgetStatuses.filter((b) => b.health === 'approaching');
  const earlyPaceRisk = signals.budgetPaceRisks.find((b) => b.health === 'healthy') ?? null;
  const nextBill = baseline.runway.upcomingBills[0];
  const largestBill =
    baseline.runway.upcomingBills.length > 0
      ? [...baseline.runway.upcomingBills].sort((a, b) => b.amountMinor - a.amountMinor)[0]
      : null;
  const tightBillNote =
    !baseline.runway.firstNegativeDateKey &&
    baseline.runway.endingCashMinor < baseline.safetyBufferMinor &&
    largestBill
      ? ` Largest upcoming bill: ${largestBill.title} (${formatMoney(largestBill.amountMinor, cur)} on ${formatDateKeyShort(largestBill.dateKey)}) — any extra ${formatMoney(Math.max(100, baseline.runway.endingCashMinor), cur)}+ spend pushes cash negative.`
      : '';

  const velocitySnippet =
    signals.velocityDeltaPct !== null && Math.abs(signals.velocityDeltaPct) >= 12
      ? ` Daily variable burn (${formatMoney(signals.currentDailyVariableMinor, cur)}/day) is ${
          signals.velocityDeltaPct > 0
            ? `+${formatPercentage(signals.velocityDeltaPct, 0)}`
            : `-${formatPercentage(Math.abs(signals.velocityDeltaPct), 0)}`
        } vs your 2-month average.`
      : '';

  const pillars: AdvisorPillar[] = [
    {
      id: 'runway',
      label: `Rest of ${baseline.monthLabel}`,
      status: baseline.runway.firstNegativeDateKey
        ? 'danger'
        : baseline.runway.endingCashMinor < baseline.safetyBufferMinor
          ? 'warning'
          : 'good',
      headline: baseline.runway.firstNegativeDateKey
        ? `Dips negative on ${formatDateKeyShort(baseline.runway.firstNegativeDateKey)} (${formatMoney(Math.abs(baseline.runway.lowestBalanceMinor), cur)} short)`
        : `Ends ${baseline.monthEndLabel} at ${formatMoney(baseline.runway.endingCashMinor, cur)}`,
      detail: `${baseline.runway.upcomingBills.length} bill${baseline.runway.upcomingBills.length === 1 ? '' : 's'} due (${formatMoney(baseline.runway.upcomingBillsMinor, cur)}${nextBill ? `, next: ${nextBill.title} on ${formatDateKeyShort(nextBill.dateKey)}` : ''}), ${formatMoney(baseline.runway.upcomingIncomeMinor, cur)} income due, and ~${formatMoney(baseline.runway.projectedVariableMinor, cur)} projected variable spend.${velocitySnippet}${tightBillNote}`,
    },
    {
      id: 'forecast',
      label: `${intent.monthsAhead}-Month Trajectory`,
      status: firstShortfall ? 'danger' : monthlyTrajectory < 0 ? 'warning' : 'good',
      headline:
        monthlyTrajectory >= 0
          ? `Growing ~${formatMoney(monthlyTrajectory, cur)}/month${trajectorySavingsRatePct !== null ? ` (${trajectorySavingsRatePct}% savings rate)` : ''}`
          : `Shrinking ~${formatMoney(Math.abs(monthlyTrajectory), cur)}/month`,
      detail: `Expected income (${formatMoney(baseline.expectedMonthlyIncomeMinor, cur)}/mo) vs recurring (${formatMoney(baseline.monthlyRecurringExpenseMinor, cur)}/mo) + variable spend (${formatMoney(Math.max(0, baseline.expectedMonthlyExpenseMinor - baseline.monthlyRecurringExpenseMinor), cur)}/mo).`,
      beforeValue: formatMoney(baseline.spendableCashMinor, cur),
      afterValue: formatMoney(lastPoint.projectedEndBalanceMinor, cur),
    },
    {
      id: 'budget',
      label: 'Budgets & Goals',
      status:
        exceededBudgets.length > 0 || signals.goalFundingGapMinor > 0
          ? exceededBudgets.length > 0
            ? 'danger'
            : 'warning'
          : approachingBudgets.length > 0 || earlyPaceRisk !== null
            ? 'warning'
            : 'good',
      headline:
        exceededBudgets.length > 0
          ? `${exceededBudgets.length} budget${exceededBudgets.length === 1 ? '' : 's'} over limit (${exceededBudgets[0].name})`
          : approachingBudgets.length > 0
            ? `${approachingBudgets.length} budget${approachingBudgets.length === 1 ? '' : 's'} near limit (${approachingBudgets[0].name})`
            : earlyPaceRisk
              ? `${earlyPaceRisk.name} pacing toward ${formatPercentage(earlyPaceRisk.projectedUtilizationPct, 0)}`
              : baseline.budgetStatuses.length > 0
                ? `All ${baseline.budgetStatuses.length} active budgets healthy`
                : `${baseline.activeGoals.length} active savings goal${baseline.activeGoals.length === 1 ? '' : 's'}`,
      detail:
        baseline.requiredGoalMonthlyMinor > 0
          ? `Goal deadlines need ~${formatMoney(baseline.requiredGoalMonthlyMinor, cur)}/mo vs ~${formatMoney(Math.max(0, monthlyTrajectory), cur)}/mo projected surplus${
              signals.goalFundingGapMinor > 0
                ? ` (${formatMoney(signals.goalFundingGapMinor, cur)}/mo gap).`
                : ' (on track).'
            }`
          : `Safe discretionary ceiling for the rest of ${baseline.monthLabel} is ${formatMoney(baseline.safeToSpendMinor, cur)}.`,
    },
  ];

  const recommendations: string[] = [];
  if (baseline.runway.firstNegativeDateKey !== null) {
    const dailyReduction = Math.max(
      100,
      Math.ceil(Math.abs(baseline.runway.lowestBalanceMinor) / baseline.remainingDaysInclusive),
    );
    recommendations.push(
      `Trim variable spending by ~${formatMoney(dailyReduction, cur)}/day over the next ${baseline.remainingDaysInclusive} days to clear ${baseline.monthEndLabel} cash-positive.`,
    );
  }
  if (monthlyTrajectory < 0) {
    const topDriver = signals.categorySpikes[0]?.categoryName ?? baseline.thisMonthBundle.categoryBreakdown[0]?.categoryName;
    recommendations.push(
      `Cut ~${formatMoney(Math.abs(monthlyTrajectory), cur)}/mo${topDriver ? ` (starting with ${topDriver})` : ''} to stop cash erosion and return to break-even.`,
    );
  } else if (signals.goalFundingGapMinor > 0) {
    recommendations.push(
      `Redirect an extra ${formatMoney(signals.goalFundingGapMinor, cur)}/mo toward savings to keep all goal deadlines on schedule.`,
    );
  } else if (recommendations.length === 0) {
    recommendations.push(
      `Stay under ${formatMoney(baseline.dailySafeAllowanceMinor, cur)}/day in extra discretionary spend (~${formatMoney(baseline.safeToSpendMinor, cur)} safe room left in ${baseline.monthLabel}).`,
    );
  }
  if (signals.upcomingRenewals.length > 0 && recommendations.length < 3) {
    const nextRenewal = signals.upcomingRenewals[0];
    recommendations.push(
      `Plan ahead for ${nextRenewal.title} on ${formatDateKeyShort(nextRenewal.dateKey)} (${nextRenewal.daysUntil}d away${
        nextRenewal.amountMinor ? `, ${formatMoney(nextRenewal.amountMinor, cur)}` : ''
      }).`,
    );
  }
  if (signals.anomalies.length > 0 && recommendations.length < 3) {
    const a = signals.anomalies[0];
    recommendations.push(
      `Note: one-off ${a.label} (${formatMoney(a.amountMinor, cur)} on ${formatDateKeyShort(a.dateKey)}) is inflating your current daily pace.`,
    );
  }

  const report: AdvisorReport = {
    verdict,
    verdictTitle,
    verdictSubtitle,
    currencyCode: cur,
    metrics: [
      {
        label: `${baseline.monthEndLabel} Est.`,
        value: formatMoney(horizon[0].projectedEndBalanceMinor, cur),
        tone: horizon[0].shortfall
          ? 'danger'
          : horizon[0].projectedEndBalanceMinor < baseline.safetyBufferMinor
            ? 'warning'
            : 'good',
      },
      {
        label: `${lastPoint.monthLabel} Est.`,
        value: formatMoney(lastPoint.projectedEndBalanceMinor, cur),
        tone: lastPoint.shortfall
          ? 'danger'
          : lastPoint.projectedEndBalanceMinor < baseline.safetyBufferMinor
            ? 'warning'
            : 'good',
      },
      { label: 'Monthly Net', value: formatMoney(monthlyTrajectory, cur, { showSign: true }), tone: monthlyTrajectory >= 0 ? 'good' : 'danger' },
    ],
    pillars,
    horizon,
    recommendations: recommendations.slice(0, 3),
    followUps: [
      { label: 'Safe to spend now', prompt: 'How much can I safely spend this month?' },
      { label: 'Where is money leaking?', prompt: 'Where is my money leaking?' },
      { label: 'Save $150/mo more', prompt: 'What if I save $150 more every month?' },
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'forecast',
      amountMinor: 0,
      currencyCode: cur,
      includeSavingsAccounts: intent.includeSavingsAccounts,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateIncomeWhatIfScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'income_what_if' }>,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const baseAmt = convertToBase(intent.amountMinor, intent.currencyCode, cur, ctx.exchangeRates);

  if (baseAmt === null) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content: `No exchange rate is saved for ${intent.currencyCode} → ${cur}. Add one in Settings → Currencies or ask in ${cur}.`,
    };
  }

  const isDrop = intent.direction === 'decrease';
  const monthsAhead = intent.monthsAhead || 3;

  if (isDrop) {
    const extraByMonthOffset: Record<number, number> = {};
    if (intent.isRecurringMonthly) {
      for (let m = 1; m <= monthsAhead; m += 1) {
        extraByMonthOffset[m] = baseAmt;
      }
    } else {
      extraByMonthOffset[0] = baseAmt;
    }

    const projectedMonthIncome =
      baseline.thisMonthBundle.summary.incomeMinor + baseline.runway.upcomingIncomeMinor;
    const projectedMonthExpense =
      baseline.thisMonthBundle.summary.expenseMinor +
      baseline.runway.upcomingBillsMinor +
      baseline.runway.projectedVariableMinor;

    const horizon = projectMultiMonthHorizon({
      now,
      startingCashMinor: baseline.spendableCashMinor,
      currentMonthRunwayEndMinor: baseline.runway.endingCashMinor,
      currentMonthNetSavingsMinor: projectedMonthIncome - projectedMonthExpense,
      expectedMonthlyIncomeMinor: baseline.expectedMonthlyIncomeMinor,
      expectedMonthlyExpenseMinor: baseline.expectedMonthlyExpenseMinor,
      scenarioExtraByMonthOffset: extraByMonthOffset,
      monthsAhead,
    });

    const newMonthlyIncome = Math.max(0, baseline.expectedMonthlyIncomeMinor - baseAmt);
    const newMonthlyNet = newMonthlyIncome - baseline.expectedMonthlyExpenseMinor;
    const firstShortfall = horizon.find((h) => h.shortfall);
    const lastPoint = horizon[horizon.length - 1];
    const monthlyCutNeeded = Math.max(0, -newMonthlyNet);
    const topSpike = baseline.signals.categorySpikes[0];
    const topVarCat = baseline.thisMonthBundle.categoryBreakdown.find(
      (c) => !/rent|housing|mortgage/i.test(c.categoryName),
    );
    const cutTargetName = topSpike?.categoryName ?? topVarCat?.categoryName;

    const verdict: AdvisorVerdict = firstShortfall
      ? 'high_risk'
      : newMonthlyNet < 0 || lastPoint.projectedEndBalanceMinor < baseline.safetyBufferMinor
        ? 'caution'
        : 'safe';

    const report: AdvisorReport = {
      verdict,
      verdictTitle: firstShortfall
        ? `Cash shortfall in ${firstShortfall.monthLabel} (−${formatMoney(baseAmt, cur)}/mo)`
        : newMonthlyNet < 0
          ? `Monthly deficit of ${formatMoney(Math.abs(newMonthlyNet), cur)}/mo`
          : `Absorbs −${formatMoney(baseAmt, cur)}/mo income drop`,
      verdictSubtitle: firstShortfall
        ? `A ${formatMoney(baseAmt, cur)}/mo income drop shifts your monthly net to ${formatMoney(newMonthlyNet, cur, { showSign: true })} and pulls liquid cash to ${formatMoney(lastPoint.projectedEndBalanceMinor, cur)} by ${lastPoint.monthLabel}.`
        : `Even with ${formatMoney(baseAmt, cur)}/mo less income, projected cash ends ${lastPoint.monthLabel} at ${formatMoney(lastPoint.projectedEndBalanceMinor, cur)}.`,
      currencyCode: cur,
      metrics: [
        {
          label: `${lastPoint.monthLabel} Est.`,
          value: formatMoney(lastPoint.projectedEndBalanceMinor, cur),
          tone: lastPoint.shortfall ? 'danger' : 'warning',
        },
        {
          label: 'New Monthly Net',
          value: formatMoney(newMonthlyNet, cur, { showSign: true }),
          tone: newMonthlyNet >= 0 ? 'good' : 'danger',
        },
        {
          label: '12-Mo Impact',
          value: `−${formatMoney(intent.isRecurringMonthly ? baseAmt * 12 : baseAmt, cur)}`,
          tone: 'danger',
        },
      ],
      pillars: [
        {
          id: 'forecast',
          label: `${monthsAhead}-Month Impact`,
          status: firstShortfall ? 'danger' : newMonthlyNet < 0 ? 'warning' : 'good',
          headline: firstShortfall
            ? `Hits negative in ${firstShortfall.monthLabel} (${formatMoney(firstShortfall.projectedEndBalanceMinor, cur)})`
            : `Monthly net shifts to ${formatMoney(newMonthlyNet, cur, { showSign: true })}`,
          detail: `Expected monthly income drops from ${formatMoney(baseline.expectedMonthlyIncomeMinor, cur)} to ${formatMoney(newMonthlyIncome, cur)} against ${formatMoney(baseline.expectedMonthlyExpenseMinor, cur)}/mo projected expenses.`,
          beforeValue: formatMoney(baseline.spendableCashMinor, cur),
          afterValue: formatMoney(lastPoint.projectedEndBalanceMinor, cur),
        },
        {
          id: 'budget',
          label: 'Adjustment Needed',
          status: monthlyCutNeeded > 0 ? 'danger' : 'good',
          headline:
            monthlyCutNeeded > 0
              ? `Need to trim ~${formatMoney(monthlyCutNeeded, cur)}/mo to break even`
              : 'Current expenses still fit lower income',
          detail:
            monthlyCutNeeded > 0
              ? `Fixed recurring bills take ${formatMoney(baseline.monthlyRecurringExpenseMinor, cur)}/mo; cutting variable spend${cutTargetName ? ` (starting with ${cutTargetName})` : ''} is required to protect your ${formatMoney(baseline.protectedSavingsMinor, cur)} savings.`
              : `Your savings buffer (${formatMoney(baseline.protectedSavingsMinor, cur)}) stays untouched.`,
        },
      ],
      horizon,
      recommendations:
        monthlyCutNeeded > 0
          ? [
              `Trim ~${formatMoney(monthlyCutNeeded, cur)}/mo${cutTargetName ? ` starting with ${cutTargetName}` : ''} to stay cash-positive without dipping into savings.`,
              ...(baseline.requiredGoalMonthlyMinor > 0
                ? [
                    `Temporarily pause non-urgent goal contributions (${formatMoney(baseline.requiredGoalMonthlyMinor, cur)}/mo) until income recovers.`,
                  ]
                : []),
            ]
          : [`Keep monthly discretionary spend below ${formatMoney(Math.max(0, newMonthlyIncome - baseline.monthlyRecurringExpenseMinor), cur)} to preserve positive savings.`],
      followUps: [
        { label: 'Where is money leaking?', prompt: 'Where is my money leaking?' },
        { label: 'Safe to spend now', prompt: 'How much can I safely spend this month?' },
      ],
      assumptionNote: buildAssumptionNote(baseline),
      scenario: {
        kind: 'income_what_if',
        amountMinor: intent.amountMinor,
        currencyCode: intent.currencyCode,
        frequency: intent.isRecurringMonthly ? 'monthly' : 'once',
      },
    };

    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content: formatAdvisorMessageContent(report),
      advisorReport: report,
    };
  }

  const newMonthEndCash = baseline.runway.endingCashMinor + baseAmt;
  const newSafeToSpend = baseline.cashSafeToSpendMinor + baseAmt;
  const yearlyBoost = intent.isRecurringMonthly ? baseAmt * 12 : baseAmt;

  const extraByMonthOffset: Record<number, number> = intent.isRecurringMonthly
    ? { 0: -baseAmt, 1: -baseAmt, 2: -baseAmt, 3: -baseAmt }
    : { 0: -baseAmt };

  const projectedMonthIncome =
    baseline.thisMonthBundle.summary.incomeMinor + baseline.runway.upcomingIncomeMinor;
  const projectedMonthExpense =
    baseline.thisMonthBundle.summary.expenseMinor +
    baseline.runway.upcomingBillsMinor +
    baseline.runway.projectedVariableMinor;

  const horizon = projectMultiMonthHorizon({
    now,
    startingCashMinor: baseline.spendableCashMinor,
    currentMonthRunwayEndMinor: baseline.runway.endingCashMinor,
    currentMonthNetSavingsMinor: projectedMonthIncome - projectedMonthExpense,
    expectedMonthlyIncomeMinor: baseline.expectedMonthlyIncomeMinor,
    expectedMonthlyExpenseMinor: baseline.expectedMonthlyExpenseMinor,
    scenarioExtraByMonthOffset: extraByMonthOffset,
    monthsAhead: 3,
  });

  const pillars: AdvisorPillar[] = [
    {
      id: 'runway',
      label: 'Cash Runway Boost',
      status: 'good',
      headline: `Month-end cash climbs to ${formatMoney(newMonthEndCash, cur)}`,
      detail: `Expands your safe cash ceiling from ${formatMoney(baseline.cashSafeToSpendMinor, cur)} to ${formatMoney(newSafeToSpend, cur)}.`,
      beforeValue: formatMoney(baseline.runway.endingCashMinor, cur),
      afterValue: formatMoney(newMonthEndCash, cur),
    },
  ];

  if (baseline.activeGoals.length > 0) {
    const goal = baseline.activeGoals[0];
    const rem = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
    const remBase = convertToBase(rem, goal.currencyCode, cur, ctx.exchangeRates) ?? rem;
    const pctCovered = remBase > 0 ? Math.min(100, Math.round((baseAmt / remBase) * 100)) : 100;
    pillars.push({
      id: 'savings',
      label: `Goal: ${goal.name}`,
      status: 'good',
      headline: `Covers ${pctCovered}% of what's left on ${goal.name}`,
      detail: `Allocating half (${formatMoney(Math.round(baseAmt * 0.5), cur)}) to ${goal.name} leaves ${formatMoney(Math.round(baseAmt * 0.5), cur)} for everyday flexibility.`,
    });
  }

  const report: AdvisorReport = {
    verdict: 'safe',
    verdictTitle: intent.isRecurringMonthly
      ? `+${formatMoney(yearlyBoost, cur)}/year income boost`
      : `+${formatMoney(baseAmt, cur)} cash-flow boost`,
    verdictSubtitle: intent.isRecurringMonthly
      ? `An extra ${formatMoney(baseAmt, cur)}/month strengthens your 3-month cash runway and accelerates savings.`
      : `Adding ${formatMoney(baseAmt, cur)} lifts your projected ${baseline.monthEndLabel} balance to ${formatMoney(newMonthEndCash, cur)}.`,
    currencyCode: cur,
    metrics: [
      { label: `${baseline.monthEndLabel} Est.`, value: formatMoney(newMonthEndCash, cur), tone: 'good' },
      { label: 'New Safe Limit', value: formatMoney(newSafeToSpend, cur), tone: 'good' },
      { label: '12-Mo Impact', value: `+${formatMoney(yearlyBoost, cur)}`, tone: 'good' },
    ],
    pillars,
    ...(intent.isRecurringMonthly ? { horizon } : {}),
    recommendations: [
      `Suggested split: move 50% (${formatMoney(Math.round(baseAmt * 0.5), cur)}) straight into savings/goals and keep 50% as liquid buffer.`,
    ],
    followUps: [
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
      { label: 'Safe to spend now', prompt: 'How much can I safely spend this month?' },
    ],
    scenario: {
      kind: 'income_what_if',
      amountMinor: intent.amountMinor,
      currencyCode: intent.currencyCode,
      frequency: intent.isRecurringMonthly ? 'monthly' : 'once',
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateDiagnosticScenario(
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const { categoryBreakdown, budgetStatuses, summary } = baseline.thisMonthBundle;
  const { signals } = baseline;

  const topCat = categoryBreakdown[0];
  const topSpike = signals.categorySpikes[0] ?? null;
  const topMerchant = signals.topMerchants[0] ?? null;
  const topAnomaly = signals.anomalies[0] ?? null;
  const exceeded = budgetStatuses.filter((b) => b.health === 'exceeded');
  const paceRisk = signals.budgetPaceRisks[0] ?? null;

  const activeSubs = ctx.recurringRules
    .filter((r) => r.deletedAt == null && !r.isPaused && r.type === 'expense' && r.isSubscription)
    .map((r) => ({
      title: r.title,
      monthly:
        convertToBase(
          normalizeRecurringToMonthlyMinor(r.amountMinor, r.frequency, r.customIntervalDays),
          r.currencyCode,
          cur,
          ctx.exchangeRates,
        ) ?? 0,
    }))
    .filter((s) => s.monthly > 0)
    .sort((a, b) => b.monthly - a.monthly);

  const subTotalMinor = activeSubs.reduce((sum, s) => sum + s.monthly, 0);

  const verdict: AdvisorVerdict =
    baseline.runway.firstNegativeDateKey !== null || exceeded.length > 0
      ? 'high_risk'
      : baseline.safeToSpendMinor < baseline.safetyBufferMinor ||
          topSpike !== null ||
          (signals.velocityDeltaPct !== null && signals.velocityDeltaPct >= 25) ||
          paceRisk !== null
        ? 'caution'
        : 'safe';

  const verdictTitle =
    verdict === 'high_risk'
      ? 'Key pressure points found'
      : verdict === 'caution'
        ? 'Spending is tight — clear leaks to trim'
        : 'Cash flow looks disciplined';

  const leadParts: string[] = [];
  if (topSpike) {
    leadParts.push(
      `${topSpike.categoryName} jumped +${formatPercentage(topSpike.deltaPct, 0)} (+${formatMoney(topSpike.deltaMinor, cur)}) to ${formatMoney(topSpike.amountMinor, cur)}`,
    );
  } else if (topCat) {
    leadParts.push(
      `${topCat.categoryName} leads ${baseline.monthLabel} at ${formatMoney(topCat.amountMinor, cur)} (${formatPercentage(topCat.sharePct, 0)})`,
    );
  }
  if (topMerchant && (topMerchant.sharePct >= 15 || topMerchant.transactionCount >= 3)) {
    leadParts.push(
      `with ${topMerchant.merchant} taking ${formatMoney(topMerchant.amountMinor, cur)} across ${topMerchant.transactionCount} transaction${topMerchant.transactionCount === 1 ? '' : 's'}`,
    );
  } else if (signals.projectedSavingsRatePct !== null) {
    leadParts.push(
      `leaving a projected ${formatPercentage(signals.projectedSavingsRatePct, 0)} savings rate`,
    );
  } else {
    leadParts.push(
      `with ${formatMoney(baseline.monthlyRecurringExpenseMinor, cur)}/mo in fixed commitments`,
    );
  }
  const verdictSubtitle =
    leadParts.length > 0
      ? `${leadParts.join(', ')}.`
      : `You have ${formatMoney(baseline.monthlyRecurringExpenseMinor, cur)}/mo in fixed recurring commitments and ${formatMoney(baseline.safeToSpendMinor, cur)} in safe spending room.`;

  const pillars: AdvisorPillar[] = [];

  // Pillar 1: Top Category & MoM Driver
  if (topCat) {
    const trim15 = Math.round(topCat.amountMinor * 0.15);
    const momNote =
      topCat.previousAmountMinor > 0 && topCat.deltaPct !== null
        ? ` (${topCat.deltaPct >= 0 ? '+' : ''}${formatPercentage(topCat.deltaPct, 0)} vs ${formatMoney(topCat.previousAmountMinor, cur)} last month)`
        : '';
    pillars.push({
      id: 'budget',
      label: topSpike && topSpike.categoryId === topCat.categoryId ? 'Biggest Spike & Driver' : 'Biggest Spending Driver',
      status:
        topCat.sharePct >= 35 || (topCat.deltaPct !== null && topCat.deltaPct >= 25)
          ? 'warning'
          : 'neutral',
      headline: `${topCat.categoryName}: ${formatMoney(topCat.amountMinor, cur)} (${formatPercentage(topCat.sharePct, 0)})`,
      detail: `${topCat.transactionCount} transaction${topCat.transactionCount === 1 ? '' : 's'}${momNote}. Trimming 15% frees ~${formatMoney(trim15, cur)}/mo (~${formatMoney(trim15 * 12, cur)}/yr).`,
      beforeValue:
        topCat.previousAmountMinor > 0 ? formatMoney(topCat.previousAmountMinor, cur) : undefined,
      afterValue: topCat.previousAmountMinor > 0 ? formatMoney(topCat.amountMinor, cur) : undefined,
    });
  }

  // Pillar 2: Spending Velocity, Merchant Concentration, or Anomaly
  if (topAnomaly) {
    pillars.push({
      id: 'forecast',
      label: 'Spending Anomaly',
      status: 'warning',
      headline: `${topAnomaly.label}: ${formatMoney(topAnomaly.amountMinor, cur)} on ${formatDateKeyShort(topAnomaly.dateKey)}`,
      detail: `One transaction is ${formatPercentage(topAnomaly.shareOfVariablePct, 0)} of variable spend (${topAnomaly.ratioToMedian}× your typical transaction).${
        signals.velocityDeltaPct !== null
          ? ` Daily burn is ${signals.velocityDeltaPct >= 0 ? '+' : ''}${formatPercentage(signals.velocityDeltaPct, 0)} vs prior 2-month pace.`
          : ''
      }`,
    });
  } else if (
    topMerchant &&
    (topMerchant.sharePct >= 15 || topMerchant.transactionCount >= 3)
  ) {
    pillars.push({
      id: 'forecast',
      label: 'Top Merchant Driver',
      status: topMerchant.sharePct >= 25 ? 'warning' : 'neutral',
      headline: `${topMerchant.merchant}: ${formatMoney(topMerchant.amountMinor, cur)} (${formatPercentage(topMerchant.sharePct, 0)})`,
      detail: `Across ${topMerchant.transactionCount} visit${topMerchant.transactionCount === 1 ? '' : 's'} (~${formatMoney(Math.round(topMerchant.amountMinor / Math.max(1, topMerchant.transactionCount)), cur)} avg).${
        signals.velocityDeltaPct !== null && Math.abs(signals.velocityDeltaPct) >= 15
          ? ` Overall daily burn is ${signals.velocityDeltaPct > 0 ? '+' : ''}${formatPercentage(signals.velocityDeltaPct, 0)} vs 2-month pace.`
          : ''
      }`,
    });
  } else if (signals.velocityDeltaPct !== null) {
    pillars.push({
      id: 'forecast',
      label: 'Spending Velocity',
      status:
        signals.velocityDeltaPct >= 20
          ? 'warning'
          : signals.velocityDeltaPct <= -10
            ? 'good'
            : 'neutral',
      headline: `${formatMoney(signals.currentDailyVariableMinor, cur)}/day (${signals.velocityDeltaPct >= 0 ? '+' : ''}${formatPercentage(signals.velocityDeltaPct, 0)} vs 2-mo avg)`,
      detail: `Prior 2-month variable pace was ${formatMoney(signals.historicalDailyVariableMinor, cur)}/day.${
        signals.projectedVsLastMonthPct !== null
          ? ` Projected month-end spend (${formatMoney(signals.projectedMonthExpenseMinor, cur)}) is ${signals.projectedVsLastMonthPct >= 0 ? '+' : ''}${formatPercentage(signals.projectedVsLastMonthPct, 0)} vs last month.`
          : ''
      }`,
      beforeValue: `${formatMoney(signals.historicalDailyVariableMinor, cur)}/d`,
      afterValue: `${formatMoney(signals.currentDailyVariableMinor, cur)}/d`,
    });
  }

  // Pillar 3: Fixed Commitments & Subscriptions
  pillars.push({
    id: 'runway',
    label: 'Fixed Commitments & Subscriptions',
    status:
      signals.fixedToIncomePct !== null && signals.fixedToIncomePct > 55
        ? 'warning'
        : 'good',
    headline: `${formatMoney(baseline.monthlyRecurringExpenseMinor, cur)}/mo in recurring bills${
      signals.fixedToIncomePct !== null ? ` (${formatPercentage(signals.fixedToIncomePct, 0)} of income)` : ''
    }`,
    detail:
      activeSubs.length > 0
        ? `Includes ${activeSubs.length} subscription${activeSubs.length === 1 ? '' : 's'} totaling ${formatMoney(subTotalMinor, cur)}/mo (${formatMoney(subTotalMinor * 12, cur)}/yr; largest: ${activeSubs[0].title} at ${formatMoney(activeSubs[0].monthly, cur)}/mo).`
        : 'No subscriptions logged yet; add recurring bills in More → Recurring for sharper forecasts.',
  });

  // Pillar 4: Budget Overrun or Pace Risk (if any)
  if (exceeded.length > 0) {
    const worst = exceeded[0];
    pillars.push({
      id: 'savings',
      label: 'Budget Overrun',
      status: 'danger',
      headline: `${worst.name} is ${formatMoney(worst.spentMinor - worst.effectiveLimitMinor, worst.currencyCode)} over limit`,
      detail: `At ${formatPercentage(worst.utilizationPct, 0)} with ${worst.daysRemaining} day${worst.daysRemaining === 1 ? '' : 's'} remaining in ${baseline.monthLabel}.`,
      progressPct: Math.min(140, Math.round(worst.utilizationPct)),
    });
  } else if (paceRisk) {
    pillars.push({
      id: 'savings',
      label: 'Budget Pace Alert',
      status: 'warning',
      headline: `${paceRisk.name} at ${formatPercentage(paceRisk.utilizationPct, 0)} (${formatPercentage(signals.monthElapsedPct, 0)} of month elapsed)`,
      detail: `At this rate it projects to ${formatPercentage(paceRisk.projectedUtilizationPct, 0)} by ${baseline.monthEndLabel} (${formatMoney(Math.max(0, paceRisk.remainingMinor), paceRisk.currencyCode)} left for ${paceRisk.daysRemaining}d).`,
      progressPct: Math.min(140, Math.round(paceRisk.utilizationPct)),
    });
  }

  const recommendations: string[] = [];
  if (topSpike) {
    recommendations.push(
      `Pull ${topSpike.categoryName} back by ${formatMoney(Math.round(topSpike.deltaMinor * 0.5), cur)} (half its +${formatMoney(topSpike.deltaMinor, cur)} jump vs last month).`,
    );
  } else if (topCat) {
    recommendations.push(
      `Cap ${topCat.categoryName} for the remaining ${baseline.remainingDaysInclusive} days of ${baseline.monthLabel} to widen your month-end cushion.`,
    );
  }
  if (topMerchant && topMerchant.transactionCount >= 3) {
    recommendations.push(
      `Cut ${topMerchant.merchant} visits by a third to save ~${formatMoney(Math.round(topMerchant.amountMinor / 3), cur)}/mo.`,
    );
  } else if (activeSubs.length > 0) {
    recommendations.push(
      `Audit ${activeSubs[0].title} (${formatMoney(activeSubs[0].monthly * 12, cur)}/yr) and your ${activeSubs.length} subscription${activeSubs.length === 1 ? '' : 's'} (${formatMoney(subTotalMinor * 12, cur)}/yr total).`,
    );
  }
  recommendations.push(
    `Keep extra discretionary spending under ${formatMoney(baseline.dailySafeAllowanceMinor, cur)}/day for the next ${baseline.remainingDaysInclusive} days.`,
  );

  const report: AdvisorReport = {
    verdict,
    verdictTitle,
    verdictSubtitle,
    currencyCode: cur,
    metrics: [
      { label: 'Month Spend', value: formatMoney(summary.expenseMinor, cur), tone: 'neutral' },
      signals.projectedSavingsRatePct !== null
        ? {
            label: 'Savings Rate',
            value: formatPercentage(signals.projectedSavingsRatePct, 0),
            tone:
              signals.projectedSavingsRatePct >= 15
                ? 'good'
                : signals.projectedSavingsRatePct >= 0
                  ? 'warning'
                  : 'danger',
          }
        : { label: 'Fixed Bills', value: `${formatMoney(baseline.monthlyRecurringExpenseMinor, cur)}/mo`, tone: 'neutral' },
      { label: 'Safe Ceiling', value: formatMoney(baseline.safeToSpendMinor, cur), tone: baseline.safeToSpendMinor > 0 ? 'good' : 'danger' },
    ],
    pillars: pillars.slice(0, 4),
    recommendations: recommendations.slice(0, 3),
    followUps: [
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
      { label: 'Save $150/mo more', prompt: 'What if I save $150 more every month?' },
      { label: 'Top subscriptions', prompt: 'Which subscriptions cost me the most?' },
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'diagnostic',
      amountMinor: summary.expenseMinor,
      currencyCode: cur,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateSavingsWhatIfScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'savings_what_if' }>,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const extraBase = convertToBase(
    intent.extraMonthlyMinor,
    intent.currencyCode,
    cur,
    ctx.exchangeRates,
  );

  if (extraBase === null) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content: `No exchange rate is saved for ${intent.currencyCode} → ${cur}. Add one in Settings → Currencies or ask in ${cur}.`,
    };
  }

  const currentPace = Math.max(0, baseline.avgMonthlySavingsMinor);
  const newPace = currentPace + extraBase;
  const yearlyGain = extraBase * 12;

  const pillars: AdvisorPillar[] = [
    {
      id: 'savings',
      label: 'New Savings Pace',
      status: 'good',
      headline: `${formatMoney(newPace, cur)}/mo (+${formatMoney(yearlyGain, cur)}/year)`,
      detail: `Raises your monthly savings from ${formatMoney(currentPace, cur)}/mo to ${formatMoney(newPace, cur)}/mo.`,
      beforeValue: `${formatMoney(currentPace, cur)}/mo`,
      afterValue: `${formatMoney(newPace, cur)}/mo`,
    },
  ];

  if (baseline.activeGoals.length > 0) {
    const goal = baseline.activeGoals[0];
    const remainingNative = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
    const remainingBase =
      convertToBase(remainingNative, goal.currencyCode, cur, ctx.exchangeRates) ?? remainingNative;
    const monthsBefore = currentPace > 0 ? Math.ceil(remainingBase / currentPace) : null;
    const monthsAfter = newPace > 0 ? Math.ceil(remainingBase / newPace) : null;
    const savedMonths =
      monthsBefore !== null && monthsAfter !== null ? Math.max(0, monthsBefore - monthsAfter) : null;

    pillars.push({
      id: 'forecast',
      label: `Goal: ${goal.name}`,
      status: 'good',
      headline:
        savedMonths && savedMonths > 0
          ? `Finishes ${goal.name} ${savedMonths} month${savedMonths === 1 ? '' : 's'} earlier`
          : monthsAfter !== null
            ? `Reaches ${goal.name} in ~${monthsAfter} month${monthsAfter === 1 ? '' : 's'}`
            : `Accelerates ${goal.name}`,
      detail:
        monthsBefore !== null && monthsAfter !== null
          ? `Cuts timeline from ~${monthsBefore} months to ~${monthsAfter} months (${formatMoney(remainingBase, cur)} left).`
          : `At ${formatMoney(newPace, cur)}/mo, you fund the remaining ${formatMoney(remainingBase, cur)} in ~${monthsAfter} months.`,
      beforeValue: monthsBefore !== null ? `${monthsBefore} mo` : 'Stalled',
      afterValue: monthsAfter !== null ? `${monthsAfter} mo` : '—',
    });
  }

  const topCat = baseline.thisMonthBundle.categoryBreakdown[0];
  pillars.push({
    id: 'budget',
    label: 'How to Fund It',
    status: extraBase <= baseline.safeToSpendMinor ? 'good' : 'warning',
    headline:
      extraBase <= baseline.safeToSpendMinor
        ? `Fits inside your ${formatMoney(baseline.safeToSpendMinor, cur)} safe room`
        : `Requires ~${formatMoney(Math.max(0, extraBase - baseline.safeToSpendMinor), cur)}/mo in trims`,
    detail: topCat
      ? `Your top category is ${topCat.categoryName} (${formatMoney(topCat.amountMinor, cur)}). Trimming it by ${Math.min(40, Math.max(10, Math.round((extraBase / Math.max(1, topCat.amountMinor)) * 100)))}% covers most or all of this boost.`
      : 'Track a few weeks of spending to identify the easiest categories to trim.',
  });

  const report: AdvisorReport = {
    verdict: 'safe',
    verdictTitle: `+${formatMoney(yearlyGain, cur)} extra saved in 12 months`,
    verdictSubtitle: `Setting aside ${formatMoney(extraBase, cur)}/month (~${formatMoney(Math.round(extraBase / 30), cur)}/day) meaningfully accelerates your goals.`,
    currencyCode: cur,
    metrics: [
      { label: 'New Pace', value: `${formatMoney(newPace, cur)}/mo`, tone: 'good' },
      { label: '12-Mo Gain', value: `+${formatMoney(yearlyGain, cur)}`, tone: 'good' },
      { label: 'Daily Target', value: `${formatMoney(Math.round(extraBase / 30), cur)}/d`, tone: 'neutral' },
    ],
    pillars,
    recommendations: [
      `Automate a ${formatMoney(Math.round(extraBase / 4), cur)} weekly transfer right after payday so it happens effortlessly.`,
    ],
    followUps: [
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
      { label: 'Where is money leaking?', prompt: 'Where is my money leaking?' },
      { label: 'Safe to spend now', prompt: 'How much can I safely spend this month?' },
    ],
    scenario: {
      kind: 'savings_what_if',
      amountMinor: intent.extraMonthlyMinor,
      currencyCode: intent.currencyCode,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateMakeRoomScenario(
  scenario: AdvisorScenarioSnapshot,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const targetCost =
    convertToBase(scenario.amountMinor, scenario.currencyCode, cur, ctx.exchangeRates) ??
    scenario.amountMinor;
  const shortfall = Math.max(0, targetCost - baseline.safeToSpendMinor);

  const suggestions: string[] = [];
  const usedCatIds = new Set<string>();
  let covered = 0;

  // Prioritize categories that actually spiked MoM first
  for (const spike of baseline.signals.categorySpikes.slice(0, 2)) {
    const trim = Math.max(Math.round(spike.deltaMinor * 0.6), Math.round(spike.amountMinor * 0.2));
    if (trim <= 0) continue;
    usedCatIds.add(spike.categoryId);
    covered += trim;
    suggestions.push(
      `Trim ${spike.categoryName} (up +${formatPercentage(spike.deltaPct, 0)} MoM) → frees ~${formatMoney(trim, cur)}/mo`,
    );
  }

  for (const cat of baseline.thisMonthBundle.categoryBreakdown) {
    if (suggestions.length >= 3) break;
    if (usedCatIds.has(cat.categoryId)) continue;
    const trim = Math.round(cat.amountMinor * 0.2);
    if (trim <= 0) continue;
    usedCatIds.add(cat.categoryId);
    covered += trim;
    suggestions.push(`Trim ${cat.categoryName} by 20% → frees ~${formatMoney(trim, cur)}/mo`);
  }

  const activeSubs = ctx.recurringRules
    .filter((r) => r.deletedAt == null && !r.isPaused && r.type === 'expense' && r.isSubscription)
    .map((r) => ({
      title: r.title,
      monthly:
        convertToBase(
          normalizeRecurringToMonthlyMinor(r.amountMinor, r.frequency, r.customIntervalDays),
          r.currencyCode,
          cur,
          ctx.exchangeRates,
        ) ?? 0,
    }))
    .filter((s) => s.monthly > 0)
    .sort((a, b) => b.monthly - a.monthly);

  if (activeSubs.length > 0) {
    covered += activeSubs[0].monthly;
    suggestions.push(
      `Pause ${activeSubs[0].title} → frees ${formatMoney(activeSubs[0].monthly, cur)}/mo (${formatMoney(activeSubs[0].monthly * 12, cur)}/yr)`,
    );
  }

  const earliest = findEarliestSafeMonth(baseline, targetCost);
  if (earliest) {
    suggestions.push(
      `Wait until ${earliest.label} → buy without cutting essentials (~${formatMoney(earliest.projectedEndMinor, cur)} left)`,
    );
  }

  const dailyCut = Math.ceil(shortfall / baseline.remainingDaysInclusive);

  const report: AdvisorReport = {
    verdict: shortfall === 0 ? 'safe' : 'caution',
    verdictTitle:
      shortfall === 0
        ? 'You already have enough room'
        : `Free up ${formatMoney(shortfall, cur)} to buy safely`,
    verdictSubtitle:
      shortfall === 0
        ? `Your safe ceiling (${formatMoney(baseline.safeToSpendMinor, cur)}) already covers ${formatMoney(targetCost, cur)}.`
        : `Closing a ${formatMoney(shortfall, cur)} gap (~${formatMoney(dailyCut, cur)}/day over ${baseline.remainingDaysInclusive} days) protects your month-end cushion.`,
    currencyCode: cur,
    metrics: [
      { label: 'Target Cost', value: formatMoney(targetCost, cur), tone: 'neutral' },
      { label: 'Gap to Close', value: formatMoney(shortfall, cur), tone: shortfall > 0 ? 'warning' : 'good' },
      { label: 'Can Free Up', value: `${formatMoney(covered, cur)}/mo`, tone: covered >= shortfall ? 'good' : 'warning' },
    ],
    pillars: [
      {
        id: 'budget',
        label: 'Action Plan',
        status: covered >= shortfall ? 'good' : 'warning',
        headline:
          suggestions.length > 0
            ? `${suggestions.length} concrete levers available`
            : 'Reduce daily discretionary spend',
        detail:
          suggestions.length > 0
            ? suggestions.join(' · ')
            : `Lower daily spend by ${formatMoney(dailyCut, cur)}/day for the next ${baseline.remainingDaysInclusive} days.`,
      },
    ],
    recommendations: suggestions.slice(0, 3),
    followUps: [
      { label: 'Wait until next month', prompt: 'What if I wait until next month?' },
      { label: 'Split into 3 payments', prompt: 'What if I split it into 3 payments?' },
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
    ],
    scenario,
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateGoalPlanScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'goal_plan' }>,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;

  if (baseline.activeGoals.length === 0) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content:
        'You do not have any active incomplete savings goals yet. Create a goal with a target amount and deadline so I can calculate the exact monthly savings and spending cuts needed.',
    };
  }

  const targetGoal =
    (intent.goalNameQuery
      ? baseline.activeGoals.find(
          (g) => g.name.toLowerCase() === intent.goalNameQuery!.toLowerCase(),
        )
      : null) ?? baseline.activeGoals[0];

  const remainingNative = Math.max(0, targetGoal.targetAmountMinor - targetGoal.currentAmountMinor);
  const remainingBase = convertToBase(
    remainingNative,
    targetGoal.currencyCode,
    cur,
    ctx.exchangeRates,
  );
  if (remainingBase === null) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content: `No exchange rate is saved for ${targetGoal.currencyCode} → ${cur} to plan ${targetGoal.name}. Add a rate in Settings → Currencies.`,
    };
  }

  let monthsLeft = 3;
  let deadlineLabel = 'your target date';
  if (targetGoal.targetDate) {
    const target = parseDateKey(targetGoal.targetDate);
    const rawMonths =
      (target.getFullYear() - now.getFullYear()) * 12 +
      (target.getMonth() - now.getMonth()) +
      (target.getDate() - now.getDate()) / 30;
    monthsLeft = Math.max(0.5, Number(rawMonths.toFixed(1)));
    deadlineLabel = formatDateKeyShort(targetGoal.targetDate);
  }

  const requiredForTargetGoalMinor = Math.ceil(remainingBase / Math.max(1, monthsLeft));
  const totalAllGoalsMonthlyMinor = Math.max(
    requiredForTargetGoalMinor,
    baseline.requiredGoalMonthlyMinor,
  );
  const monthlyTrajectory =
    baseline.expectedMonthlyIncomeMinor - baseline.expectedMonthlyExpenseMinor;
  const cutNeededForGoalMinor = Math.max(0, requiredForTargetGoalMinor - monthlyTrajectory);
  const cutNeededForAllGoalsMinor = Math.max(0, totalAllGoalsMonthlyMinor - monthlyTrajectory);

  // Rank concrete discretionary categories to cut (prioritizing spikes & over-budget categories, excluding Rent/Housing)
  const cutCandidates = baseline.thisMonthBundle.categoryBreakdown
    .filter((c) => !/rent|housing|mortgage|utilities|insurance/i.test(c.categoryName))
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .slice(0, 3);

  const cutPlanParts: string[] = [];
  let remainingToCut = cutNeededForGoalMinor;
  for (const cat of cutCandidates) {
    if (remainingToCut <= 0) break;
    const projectedCatMonthly = Math.round(
      (cat.amountMinor / Math.max(1, baseline.elapsedDays)) * baseline.totalDaysInMonth,
    );
    const suggestedCut = Math.min(remainingToCut, Math.round(projectedCatMonthly * 0.45));
    if (suggestedCut >= 1_000) {
      cutPlanParts.push(`${cat.categoryName} (−${formatMoney(suggestedCut, cur)}/mo)`);
      remainingToCut -= suggestedCut;
    }
  }

  const verdict: AdvisorVerdict =
    cutNeededForGoalMinor <= 0
      ? 'safe'
      : monthlyTrajectory < 0 || cutNeededForGoalMinor > baseline.expectedMonthlyIncomeMinor * 0.25
        ? 'high_risk'
        : 'caution';

  const pillars: AdvisorPillar[] = [
    {
      id: 'savings',
      label: `${targetGoal.name} Target`,
      status: verdict === 'safe' ? 'good' : verdict === 'caution' ? 'warning' : 'danger',
      headline: `Needs ~${formatMoney(requiredForTargetGoalMinor, cur)}/mo for ~${monthsLeft} months`,
      detail: `${formatMoney(remainingBase, cur)} left to reach ${formatMoney(convertToBase(targetGoal.targetAmountMinor, targetGoal.currencyCode, cur, ctx.exchangeRates) ?? targetGoal.targetAmountMinor, cur)} by ${deadlineLabel}.${
        baseline.signals.recentGoalContributionMonthlyMinor > 0
          ? ` Recent 90-day goal contributions average ${formatMoney(baseline.signals.recentGoalContributionMonthlyMinor, cur)}/mo.`
          : ''
      }${
        baseline.activeGoals.length > 1
          ? ` All ${baseline.activeGoals.length} active goals together require ~${formatMoney(totalAllGoalsMonthlyMinor, cur)}/mo.`
          : ''
      }`,
      beforeValue: formatMoney(Math.max(0, monthlyTrajectory), cur),
      afterValue: formatMoney(requiredForTargetGoalMinor, cur),
    },
    {
      id: 'budget',
      label: 'Monthly Gap & Where to Cut',
      status: cutNeededForGoalMinor > 0 ? 'danger' : 'good',
      headline:
        cutNeededForGoalMinor > 0
          ? `Cut ~${formatMoney(cutNeededForGoalMinor, cur)}/mo to stay on deadline`
          : 'Current surplus covers this goal',
      detail:
        cutNeededForGoalMinor > 0
          ? `Your projected monthly net is ${formatMoney(monthlyTrajectory, cur, { showSign: true })}. ${
              cutPlanParts.length > 0
                ? `Top places to trim: ${cutPlanParts.join(', ')}.`
                : 'Trim discretionary variable spending to close the gap.'
            }`
          : `Your projected surplus (${formatMoney(monthlyTrajectory, cur)}/mo) covers ${targetGoal.name} without cuts.`,
    },
  ];

  const recommendations: string[] = [];
  if (cutNeededForGoalMinor > 0) {
    const formattedCuts =
      cutPlanParts.length <= 1
        ? cutPlanParts[0] ?? ''
        : `${cutPlanParts.slice(0, -1).join(', ')} and ${cutPlanParts[cutPlanParts.length - 1]}`;
    recommendations.push(
      cutPlanParts.length > 0
        ? `Trim ~${formatMoney(cutNeededForGoalMinor, cur)}/mo starting with ${formattedCuts}.`
        : `Reduce variable spending by ~${formatMoney(cutNeededForGoalMinor, cur)}/mo to fund ${targetGoal.name} on time.`,
    );
  }
  if (baseline.activeGoals.length > 1 && cutNeededForAllGoalsMinor > cutNeededForGoalMinor) {
    recommendations.push(
      `Prioritize ${targetGoal.name} first — funding all ${baseline.activeGoals.length} goals simultaneously needs ~${formatMoney(totalAllGoalsMonthlyMinor, cur)}/mo (a ${formatMoney(cutNeededForAllGoalsMinor, cur)}/mo gap).`,
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      `Automate ${formatMoney(requiredForTargetGoalMinor, cur)}/mo right after payday to guarantee hitting ${targetGoal.name} by ${deadlineLabel}.`,
    );
  }

  const report: AdvisorReport = {
    verdict,
    verdictTitle:
      cutNeededForGoalMinor > 0
        ? `Cut ~${formatMoney(cutNeededForGoalMinor, cur)}/mo for ${targetGoal.name}`
        : `${targetGoal.name} is on track`,
    verdictSubtitle:
      cutNeededForGoalMinor > 0
        ? `Hitting ${targetGoal.name} (${formatMoney(remainingBase, cur)} left by ${deadlineLabel}) needs ${formatMoney(requiredForTargetGoalMinor, cur)}/mo vs ${formatMoney(monthlyTrajectory, cur, { showSign: true })}/mo projected net.`
        : `You need ${formatMoney(requiredForTargetGoalMinor, cur)}/mo to hit ${targetGoal.name} by ${deadlineLabel}, which fits your current surplus.`,
    currencyCode: cur,
    metrics: [
      { label: 'Needed / Mo', value: formatMoney(requiredForTargetGoalMinor, cur), tone: verdict === 'safe' ? 'good' : 'warning' },
      { label: 'Cut Needed', value: formatMoney(cutNeededForGoalMinor, cur), tone: cutNeededForGoalMinor > 0 ? 'danger' : 'good' },
      { label: 'Projected Net', value: formatMoney(monthlyTrajectory, cur, { showSign: true }), tone: monthlyTrajectory >= 0 ? 'good' : 'danger' },
    ],
    pillars,
    recommendations: recommendations.slice(0, 3),
    followUps: [
      { label: 'Where is money leaking?', prompt: 'Where is my money leaking?' },
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'goal_plan',
      amountMinor: remainingBase,
      currencyCode: cur,
      itemLabel: targetGoal.name,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateDebtPayoffScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'debt_payoff' }>,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;

  const liabilityAccounts = ctx.accounts.filter(
    (a) =>
      a.deletedAt == null &&
      !a.isArchived &&
      (a.type === 'credit_card' || a.type === 'loan'),
  );

  let totalDebtBaseMinor = 0;
  for (const acc of liabilityAccounts) {
    const conv = convertToBase(acc.currentBalanceMinor, acc.currencyCode, cur, ctx.exchangeRates);
    if (conv !== null && conv < 0) {
      totalDebtBaseMinor += Math.abs(conv);
    }
  }

  let payoffBaseMinor = totalDebtBaseMinor;
  if (intent.amountMinor && intent.amountMinor > 0) {
    const conv = convertToBase(
      intent.amountMinor,
      intent.currencyCode ?? cur,
      cur,
      ctx.exchangeRates,
    );
    if (conv === null) {
      return {
        id: createMessageId(),
        role: 'assistant',
        source: 'offline_advisor',
        createdAt: now.toISOString(),
        content: `No exchange rate is saved for ${intent.currencyCode ?? cur} → ${cur}. Add one in Settings → Currencies.`,
      };
    }
    payoffBaseMinor = conv;
  }

  if (payoffBaseMinor <= 0) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content: 'You have $0.00 in active credit card or loan balances to pay off right now.',
    };
  }

  const startingCash = intent.includeSavingsAccounts
    ? baseline.spendableCashMinor + baseline.protectedSavingsMinor
    : baseline.spendableCashMinor;

  const scheduledThisMonth = getScheduledOccurrencesInWindow(
    ctx.recurringRules,
    ctx.recurringOccurrences,
    toDateKey(now),
    baseline.monthEndDateKey,
    cur,
    ctx.exchangeRates,
  );

  const afterPayoff = simulateRestOfMonthRunway({
    now,
    startingCashMinor: startingCash,
    extraPurchaseTodayMinor: payoffBaseMinor,
    projectedDailyVariableMinor: baseline.projectedDailyVariableMinor,
    scheduledEvents: scheduledThisMonth,
    monthEndDay: baseline.totalDaysInMonth,
  });

  const runsOut = afterPayoff.firstNegativeDateKey !== null;
  const tightBuffer = !runsOut && afterPayoff.lowestBalanceMinor < baseline.safetyBufferMinor;
  const maxSafePayNowMinor = Math.min(payoffBaseMinor, baseline.cashSafeToSpendMinor);

  const primaryCard = liabilityAccounts.find((a) => a.currentBalanceMinor < 0) ?? liabilityAccounts[0];
  const cardLabel = primaryCard ? primaryCard.name : 'your credit card';
  const triggerText = afterPayoff.triggerBill
    ? `${afterPayoff.triggerBill.title} (${formatMoney(afterPayoff.triggerBill.amountMinor, cur)} on ${formatDateKeyShort(afterPayoff.triggerBill.dateKey)})`
    : null;

  const verdict: AdvisorVerdict = runsOut ? 'high_risk' : tightBuffer ? 'caution' : 'safe';

  const report: AdvisorReport = {
    verdict,
    verdictTitle: runsOut
      ? 'Wait or pay partial — full payoff overdrafts checking'
      : tightBuffer
        ? 'Payable now, but leaves a thin cash cushion'
        : `Pay off ${formatMoney(payoffBaseMinor, cur)} now`,
    verdictSubtitle: runsOut
      ? `Paying ${formatMoney(payoffBaseMinor, cur)} toward ${cardLabel} from checking right now leaves you ${formatMoney(Math.abs(afterPayoff.lowestBalanceMinor), cur)} short around ${formatDateKeyShort(afterPayoff.firstNegativeDateKey!)}${triggerText ? ` when ${triggerText} hits` : ''}.`
      : `Paying ${formatMoney(payoffBaseMinor, cur)} toward ${cardLabel} clears the debt and leaves ${formatMoney(afterPayoff.endingCashMinor, cur)} in everyday cash by ${baseline.monthEndLabel}.`,
    currencyCode: cur,
    metrics: [
      { label: 'Debt Payoff', value: formatMoney(payoffBaseMinor, cur), tone: 'neutral' },
      {
        label: `${baseline.monthEndLabel} Cash`,
        value: formatMoney(afterPayoff.endingCashMinor, cur),
        tone: runsOut ? 'danger' : tightBuffer ? 'warning' : 'good',
      },
      {
        label: 'Safe Pay Now',
        value: formatMoney(maxSafePayNowMinor, cur),
        tone: maxSafePayNowMinor >= payoffBaseMinor ? 'good' : 'warning',
      },
    ],
    pillars: [
      {
        id: 'runway',
        label: 'Checking Runway After Payoff',
        status: runsOut ? 'danger' : tightBuffer ? 'warning' : 'good',
        headline: runsOut
          ? `Overdrafts around ${formatDateKeyShort(afterPayoff.firstNegativeDateKey!)} (${formatMoney(Math.abs(afterPayoff.lowestBalanceMinor), cur)} short)`
          : `Ends ${baseline.monthEndLabel} at ${formatMoney(afterPayoff.endingCashMinor, cur)}`,
        detail: `Everyday cash starts at ${formatMoney(baseline.spendableCashMinor, cur)} with ${formatMoney(afterPayoff.upcomingBillsMinor, cur)} in remaining bills and ~${formatMoney(afterPayoff.projectedVariableMinor, cur)} projected variable spend.${
          baseline.protectedSavingsMinor > 0 && !intent.includeSavingsAccounts
            ? ` Savings (${formatMoney(baseline.protectedSavingsMinor, cur)}) stays protected.`
            : ''
        }`,
        beforeValue: formatMoney(baseline.runway.endingCashMinor, cur),
        afterValue: formatMoney(afterPayoff.endingCashMinor, cur),
      },
      {
        id: 'savings',
        label: 'Debt vs. Buffer Tradeoff',
        status: runsOut ? 'warning' : 'good',
        headline: runsOut
          ? 'Avoid overdrafting checking to pay the full balance'
          : 'Eliminates interest drag without breaking cashflow',
        detail:
          totalDebtBaseMinor > 0
            ? `Tracked credit/loan liabilities total ${formatMoney(totalDebtBaseMinor, cur)}. Paying minimum/safe amount now and clearing the rest right after next payday protects bill coverage.`
            : `No negative liability balance is recorded in accounts; simulated a ${formatMoney(payoffBaseMinor, cur)} lump-sum outflow from checking.`,
      },
    ],
    recommendations: runsOut
      ? [
          maxSafePayNowMinor > 0
            ? `Pay ${formatMoney(maxSafePayNowMinor, cur)} now and pay the remaining ${formatMoney(payoffBaseMinor - maxSafePayNowMinor, cur)} after next payday.`
            : `Pay at least the statement minimum to avoid late fees, wait until next payday for the full ${formatMoney(payoffBaseMinor, cur)} payoff, or trim daily spend first.`,
          ...(baseline.protectedSavingsMinor >= payoffBaseMinor
            ? [
                `If the card carries high APR (18%+), using ${formatMoney(payoffBaseMinor, cur)} from your ${formatMoney(baseline.protectedSavingsMinor, cur)} savings avoids both overdrafts and interest—then refill savings next month.`,
              ]
            : []),
        ]
      : [
          `Pay the full ${formatMoney(payoffBaseMinor, cur)} now to avoid interest charges while keeping ${formatMoney(afterPayoff.endingCashMinor, cur)} in checking through ${baseline.monthEndLabel}.`,
        ],
    followUps: [
      { label: 'Dip into savings?', prompt: 'What if I dip into savings to pay off my credit card?' },
      { label: 'Where is money leaking?', prompt: 'Where is my money leaking?' },
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'debt_payoff',
      amountMinor: payoffBaseMinor,
      currencyCode: cur,
      itemLabel: cardLabel,
      includeSavingsAccounts: intent.includeSavingsAccounts,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

function evaluateVehicleCostsScenario(
  intent: Extract<ParsedAdvisorIntent, { type: 'vehicle_costs' }>,
  baseline: AdvisorBaseline,
  ctx: AdvisorContext,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const activeVehicles = ctx.vehicles.filter((v) => v.deletedAt == null && !v.isArchived);

  if (activeVehicles.length === 0) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: now.toISOString(),
      content:
        'You do not have any active vehicles logged yet. Add a vehicle in More → Vehicles and tag fuel, service, or insurance expenses to track true ownership costs and upcoming renewals.',
    };
  }

  const targetVehicles = intent.vehicleNameQuery
    ? activeVehicles.filter((v) => v.name.toLowerCase() === intent.vehicleNameQuery!.toLowerCase())
    : activeVehicles;
  const netTransactions = applyNetShareToTransactions(ctx.transactions, ctx.iouItems);
  const summaries = targetVehicles.map((v) => ({
    vehicle: v,
    stats: computeVehicleAnalytics(v, netTransactions, cur, ctx.exchangeRates, now),
  }));

  const totalYearlyMinor = summaries.reduce((sum, s) => sum + s.stats.yearlyTotalMinor, 0);
  const totalMonthlyMinor = Math.round(totalYearlyMinor / 12);
  const totalFuelMinor = summaries.reduce((sum, s) => sum + s.stats.fuelSpentMinor, 0);
  const totalMaintMinor = summaries.reduce((sum, s) => sum + s.stats.maintenanceSpentMinor, 0);
  const totalInsMinor = summaries.reduce((sum, s) => sum + s.stats.insuranceSpentMinor, 0);

  const vehicleRenewals = baseline.signals.upcomingRenewals.filter(
    (r) => r.kind === 'vehicle_service' || r.kind === 'vehicle_insurance',
  );
  const urgentRenewal = vehicleRenewals.find((r) => r.daysUntil <= 30) ?? null;

  const verdict: AdvisorVerdict =
    urgentRenewal !== null
      ? 'caution'
      : baseline.expectedMonthlyIncomeMinor > 0 &&
          totalMonthlyMinor > baseline.expectedMonthlyIncomeMinor * 0.2
        ? 'caution'
        : 'safe';

  const primary = summaries[0];
  const titleSubject = summaries.length === 1 ? primary.vehicle.name : `${summaries.length} vehicles`;

  const pillars: AdvisorPillar[] = [
    {
      id: 'budget',
      label: 'Cost Breakdown',
      status: totalYearlyMinor > 0 ? 'neutral' : 'good',
      headline:
        totalYearlyMinor > 0
          ? `${formatMoney(totalYearlyMinor, cur)} over the past 12 months (~${formatMoney(totalMonthlyMinor, cur)}/mo)`
          : `No expenses logged for ${titleSubject} in the last 12 months`,
      detail: `Fuel: ${formatMoney(totalFuelMinor, cur)} · Maintenance: ${formatMoney(totalMaintMinor, cur)} · Insurance: ${formatMoney(totalInsMinor, cur)}.${
        primary.stats.costPerKmMinor !== null
          ? ` Running cost: ~${formatMoney(primary.stats.costPerKmMinor, cur)}/${primary.vehicle.mileageUnit}.`
          : ''
      }`,
    },
    {
      id: 'forecast',
      label: 'Upcoming Service & Insurance',
      status: urgentRenewal ? 'warning' : 'good',
      headline:
        vehicleRenewals.length > 0
          ? `${vehicleRenewals[0].title} on ${formatDateKeyShort(vehicleRenewals[0].dateKey)} (${vehicleRenewals[0].daysUntil}d)`
          : 'No service or insurance renewals due in the next 90 days',
      detail:
        vehicleRenewals.length > 0
          ? vehicleRenewals
              .slice(0, 3)
              .map((r) => `${r.title}: ${formatDateKeyShort(r.dateKey)} (${r.daysUntil}d)`)
              .join(' · ')
          : 'Set next service and insurance dates on your vehicle profile to get advance cashflow alerts.',
    },
  ];

  const recommendations: string[] = [];
  if (urgentRenewal) {
    recommendations.push(
      `Set aside funds ahead of ${urgentRenewal.title} on ${formatDateKeyShort(urgentRenewal.dateKey)} (${urgentRenewal.daysUntil} days away).`,
    );
  }
  if (totalMonthlyMinor > 0) {
    recommendations.push(
      `Budget ~${formatMoney(totalMonthlyMinor, cur)}/mo as a sinking fund so irregular maintenance and insurance bills never disrupt checking.`,
    );
  } else {
    recommendations.push(
      `Link fuel and service transactions to ${primary.vehicle.name} to track cost per ${primary.vehicle.mileageUnit} and fuel efficiency.`,
    );
  }

  const report: AdvisorReport = {
    verdict,
    verdictTitle: urgentRenewal
      ? `${urgentRenewal.title} due in ${urgentRenewal.daysUntil} days`
      : `${titleSubject}: ~${formatMoney(totalMonthlyMinor, cur)}/mo avg`,
    verdictSubtitle:
      totalYearlyMinor > 0
        ? `Tracked 12-month ownership cost for ${titleSubject} is ${formatMoney(totalYearlyMinor, cur)} (fuel ${formatMoney(totalFuelMinor, cur)}, maintenance ${formatMoney(totalMaintMinor, cur)}, insurance ${formatMoney(totalInsMinor, cur)}).`
        : `${titleSubject} is active with ${vehicleRenewals.length} upcoming renewal${vehicleRenewals.length === 1 ? '' : 's'} in the next 90 days.`,
    currencyCode: cur,
    metrics: [
      { label: '12-Mo Total', value: formatMoney(totalYearlyMinor, cur), tone: 'neutral' },
      { label: 'Monthly Avg', value: `${formatMoney(totalMonthlyMinor, cur)}/mo`, tone: 'neutral' },
      {
        label: 'Next Renewal',
        value: vehicleRenewals[0] ? `${vehicleRenewals[0].daysUntil}d` : 'None <90d',
        tone: urgentRenewal ? 'warning' : 'good',
      },
    ],
    pillars,
    recommendations,
    followUps: [
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
      { label: 'Financial health', prompt: 'How is my financial health and emergency fund?' },
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'vehicle_costs',
      amountMinor: totalYearlyMinor,
      currencyCode: cur,
      itemLabel: titleSubject,
    },
  };

  const targetVehicleIds = new Set(targetVehicles.map((v) => v.id));
  const twelveMonthsAgoMs = now.getTime() - 366 * 86_400_000;
  const supportingTransactionIds = ctx.transactions
    .filter(
      (tx) =>
        tx.deletedAt == null &&
        tx.type === 'expense' &&
        tx.vehicleId != null &&
        targetVehicleIds.has(tx.vehicleId) &&
        new Date(tx.occurredAt).getTime() >= twelveMonthsAgoMs,
    )
    .map((tx) => tx.id);

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
    ...(supportingTransactionIds.length > 0 ? { supportingTransactionIds } : {}),
  };
}

function evaluateFinancialHealthScenario(
  baseline: AdvisorBaseline,
): AssistantMessage {
  const now = baseline.asOf;
  const cur = baseline.baseCurrency;
  const { signals } = baseline;

  const liquidReservesMinor = Math.max(0, baseline.spendableCashMinor + baseline.protectedSavingsMinor);
  const efMonths = signals.emergencyFundMonths;
  const topCreditAlert = signals.creditAlerts[0] ?? null;
  const nextRenewal = signals.upcomingRenewals[0] ?? null;

  const efStatus: AdvisorPillarStatus =
    efMonths === null
      ? 'neutral'
      : efMonths >= 6
        ? 'good'
        : efMonths >= 3
          ? 'warning'
          : 'danger';

  const debtStatus: AdvisorPillarStatus =
    topCreditAlert && topCreditAlert.utilizationPct >= 50
      ? 'danger'
      : topCreditAlert || signals.liabilitiesMinor > liquidReservesMinor
        ? 'warning'
        : 'good';

  const verdict: AdvisorVerdict =
    efStatus === 'danger' || debtStatus === 'danger' || baseline.runway.firstNegativeDateKey !== null
      ? 'high_risk'
      : efStatus === 'warning' || debtStatus === 'warning' || signals.goalFundingGapMinor > 0
        ? 'caution'
        : 'safe';

  const pillars: AdvisorPillar[] = [
    {
      id: 'savings',
      label: 'Emergency Fund Runway',
      status: efStatus,
      headline:
        efMonths !== null
          ? `${efMonths} months of expenses covered (${formatMoney(liquidReservesMinor, cur)} liquid)`
          : `${formatMoney(liquidReservesMinor, cur)} in liquid reserves`,
      detail:
        efMonths !== null
          ? `Combines ${formatMoney(baseline.spendableCashMinor, cur)} everyday cash + ${formatMoney(baseline.protectedSavingsMinor, cur)} protected savings against ~${formatMoney(baseline.expectedMonthlyExpenseMinor, cur)}/mo expenses (target: 3–6 months).`
          : 'Log at least one month of expenses to calculate your emergency fund coverage in months.',
    },
    {
      id: 'runway',
      label: 'Net Worth & Debt Load',
      status: debtStatus,
      headline: `Net worth ${formatMoney(signals.netWorthMinor, cur)}${
        signals.liabilitiesMinor > 0 ? ` · ${formatMoney(signals.liabilitiesMinor, cur)} debt` : ' · debt-free'
      }`,
      detail: topCreditAlert
        ? `${topCreditAlert.accountName} is at ${formatPercentage(topCreditAlert.utilizationPct, 0)} utilization (${formatMoney(topCreditAlert.balanceMinor, topCreditAlert.currencyCode)} of ${formatMoney(topCreditAlert.creditLimitMinor, topCreditAlert.currencyCode)} limit). Keeping utilization below 30% protects your credit score.`
        : signals.liabilitiesMinor > 0
          ? `Tracked credit/loan balances total ${formatMoney(signals.liabilitiesMinor, cur)} against ${formatMoney(liquidReservesMinor, cur)} in liquid cash.`
          : 'No credit card or loan liabilities recorded.',
    },
    {
      id: 'forecast',
      label: 'Upcoming 90-Day Horizon',
      status: nextRenewal && nextRenewal.daysUntil <= 30 ? 'warning' : 'good',
      headline: nextRenewal
        ? `Next major event: ${nextRenewal.title} on ${formatDateKeyShort(nextRenewal.dateKey)}`
        : 'No irregular renewals or lumpy bills flagged in the next 90 days',
      detail:
        signals.upcomingRenewals.length > 0
          ? signals.upcomingRenewals
              .slice(0, 3)
              .map(
                (r) =>
                  `${r.title} (${formatDateKeyShort(r.dateKey)}${
                    r.amountMinor ? `, ${formatMoney(r.amountMinor, cur)}` : ''
                  })`,
              )
              .join(' · ')
          : `Projected ${baseline.monthLabel} net is ${formatMoney(signals.projectedMonthNetMinor, cur, { showSign: true })}${
              signals.projectedSavingsRatePct !== null
                ? ` (${formatPercentage(signals.projectedSavingsRatePct, 0)} savings rate)`
                : ''
            }.`,
    },
  ];

  const recommendations: string[] = [];
  if (efMonths !== null && efMonths < 3 && baseline.expectedMonthlyExpenseMinor > 0) {
    const target3Mo = baseline.expectedMonthlyExpenseMinor * 3;
    const gap = Math.max(0, target3Mo - liquidReservesMinor);
    recommendations.push(
      `Build ${formatMoney(gap, cur)} more in liquid reserves to reach a 3-month emergency buffer (${formatMoney(target3Mo, cur)}).`,
    );
  }
  if (topCreditAlert) {
    const targetBal = Math.floor(topCreditAlert.creditLimitMinor * 0.29);
    const paydown = Math.max(0, topCreditAlert.balanceMinor - targetBal);
    recommendations.push(
      `Pay down ~${formatMoney(paydown, topCreditAlert.currencyCode)} on ${topCreditAlert.accountName} to bring utilization under 30%.`,
    );
  }
  if (nextRenewal) {
    recommendations.push(
      `Ring-fence funds for ${nextRenewal.title} (${formatDateKeyShort(nextRenewal.dateKey)}, ${nextRenewal.daysUntil}d away${
        nextRenewal.amountMinor ? `, ${formatMoney(nextRenewal.amountMinor, cur)}` : ''
      }).`,
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      `Your reserves and cashflow look solid — keep automating savings toward your active goals.`,
    );
  }

  const report: AdvisorReport = {
    verdict,
    verdictTitle:
      verdict === 'high_risk'
        ? 'Financial resilience needs attention'
        : verdict === 'caution'
          ? 'Solid base with a few pressure points'
          : 'Strong financial health & reserves',
    verdictSubtitle: `Net worth is ${formatMoney(signals.netWorthMinor, cur)}${
      efMonths !== null ? ` with ${efMonths} months of emergency runway` : ''
    }${signals.liabilitiesMinor > 0 ? ` and ${formatMoney(signals.liabilitiesMinor, cur)} in tracked debt` : ''}.`,
    currencyCode: cur,
    metrics: [
      {
        label: 'Emergency Fund',
        value: efMonths !== null ? `${efMonths} mo` : '—',
        tone: efStatus,
      },
      {
        label: 'Net Worth',
        value: formatMoney(signals.netWorthMinor, cur),
        tone: signals.netWorthMinor >= 0 ? 'good' : 'danger',
      },
      {
        label: 'Debt Load',
        value: formatMoney(signals.liabilitiesMinor, cur),
        tone: debtStatus,
      },
    ],
    pillars,
    recommendations: recommendations.slice(0, 3),
    followUps: [
      { label: '3-month forecast', prompt: 'Forecast my next 3 months' },
      { label: 'Where is money leaking?', prompt: 'Where is my money leaking?' },
      ...(signals.liabilitiesMinor > 0
        ? [{ label: 'Pay off debt?', prompt: 'Should I pay off my credit card balance now?' }]
        : [{ label: 'Safe to spend now', prompt: 'How much can I safely spend this month?' }]),
    ],
    assumptionNote: buildAssumptionNote(baseline),
    scenario: {
      kind: 'financial_health',
      amountMinor: liquidReservesMinor,
      currencyCode: cur,
    },
  };

  return {
    id: createMessageId(),
    role: 'assistant',
    source: 'offline_advisor',
    createdAt: now.toISOString(),
    content: formatAdvisorMessageContent(report),
    advisorReport: report,
  };
}

/**
 * Main entry point for the 100% Offline Financial Agent Advisor.
 */
export function answerWithOfflineAdvisor(
  question: string,
  ctx: AdvisorContext,
  options: {
    previousScenario?: AdvisorScenarioSnapshot | null;
    forceAdvisorMode?: boolean;
  } = {},
): AssistantMessage | null {
  const intent = parseAdvisorIntent(
    question,
    ctx,
    options.previousScenario,
    options.forceAdvisorMode ?? false,
  );
  if (!intent) return null;

  const baseline = computeAdvisorBaseline(ctx);

  if (baseline.isEmptyLedger) {
    return {
      id: createMessageId(),
      role: 'assistant',
      source: 'offline_advisor',
      createdAt: baseline.asOf.toISOString(),
      content:
        'Your ledger is currently empty. Add at least one account balance and a few transactions (plus any budgets, recurring bills, or savings goals) so I can simulate your cash runway and advise on purchases.',
    };
  }

  switch (intent.type) {
    case 'purchase':
      return evaluatePurchaseScenario(intent, baseline, ctx);
    case 'recurring':
      return evaluateRecurringScenario(intent, baseline, ctx);
    case 'safe_to_spend':
      return evaluateSafeToSpendScenario(intent, baseline);
    case 'forecast':
      return evaluateForecastScenario(intent, baseline);
    case 'savings_what_if':
      return evaluateSavingsWhatIfScenario(intent, baseline, ctx);
    case 'income_what_if':
      return evaluateIncomeWhatIfScenario(intent, baseline, ctx);
    case 'diagnostic':
      return evaluateDiagnosticScenario(baseline, ctx);
    case 'goal_plan':
      return evaluateGoalPlanScenario(intent, baseline, ctx);
    case 'debt_payoff':
      return evaluateDebtPayoffScenario(intent, baseline, ctx);
    case 'vehicle_costs':
      return evaluateVehicleCostsScenario(intent, baseline, ctx);
    case 'financial_health':
      return evaluateFinancialHealthScenario(baseline);
    case 'make_room':
      return evaluateMakeRoomScenario(intent.scenario, baseline, ctx);
  }
}
