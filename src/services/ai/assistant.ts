import { getSupabaseClient } from '@/services/sync/supabaseClient';
import {
  AI_DAILY_LIMIT,
  markDailyAiQuotaExhausted,
  recordCloudAiRequest,
} from '@/services/ai/quota';
import type {
  AdvisorFollowUpChip,
  AdvisorReport,
  AdvisorScenarioSnapshot,
  AssistantMessage,
} from '@/types/analytics';
import {
  answerWithOfflineAdvisor,
  computeAdvisorBaseline,
  isAdvisorQuestion,
  SUGGESTED_ADVISOR_PROMPTS,
  type AdvisorBaseline,
} from '@/services/ai/advisor';
import type {
  Account,
  Budget,
  Category,
  GoalContribution,
  RecurringOccurrence,
  ExchangeRate,
  RecurringRule,
  SavingsGoal,
  Transaction,
  Vehicle,
} from '@/types/domain';
import { getPeriodRange, getPreviousPeriodRange } from '@/utils/date';
import {
  convertMinorAmount,
  formatMoney,
  formatPercentage,
  resolveExchangeRate,
} from '@/utils/money';
import {
  computeAnalyticsBundle,
  computeVehicleAnalytics,
  getTransactionBaseAmountMinor,
} from '@/services/analytics/engine';
import { normalizeRecurringToMonthlyMinor } from '@/services/insights/engine';

export interface AssistantContext {
  accounts: readonly Account[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
  budgets: readonly Budget[];
  recurringRules: readonly RecurringRule[];
  savingsGoals: readonly SavingsGoal[];
  vehicles: readonly Vehicle[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  goalContributions?: readonly GoalContribution[];
  recurringOccurrences?: readonly RecurringOccurrence[];
  now?: Date;
}

export {
  computeAdvisorBaseline,
  isAdvisorQuestion,
  SUGGESTED_ADVISOR_PROMPTS,
  type AdvisorBaseline,
};

export const SUGGESTED_ASSISTANT_PROMPTS: readonly string[] = [
  'Can I afford to buy an item for $200?',
  'Will I make it to the end of the month?',
  'How much did I spend this month?',
  'Where is most of my money going?',
  'Why did my expenses increase?',
  'Compare this month\'s expenses with last month',
  'How much am I saving every month?',
  'Which subscriptions cost me the most?',
  'How much did I spend on my car this year?',
  'Can I reduce my monthly spending?',
  'How long will it take to reach my savings goal?',
  'Summarize my financial situation',
];

function supabaseProxyEndpoint(): string | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  return url?.startsWith('https://') ? url + '/functions/v1/ai-assistant' : null;
}

function supabaseAdvisorEndpoint(): string | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  return url?.startsWith('https://') ? url + '/functions/v1/ai-advisor' : null;
}

export function isCloudAdvisorConfigured(): boolean {
  return supabaseAdvisorEndpoint() !== null;
}

function resolveProxyEndpoint(customEndpoint?: string | null): string | null {
  const raw = (customEndpoint ?? process.env.EXPO_PUBLIC_AI_PROXY_URL ?? '').trim();
  if (!raw) return supabaseProxyEndpoint();
  if (!/^https?:\/\/.+/i.test(raw)) return null;
  return raw;
}

/**
 * Checks whether an external backend AI proxy endpoint is configured.
 * NEVER checks for or embeds any client-side LLM API key.
 */
export function isCloudAiConfigured(customEndpoint?: string | null): boolean {
  return resolveProxyEndpoint(customEndpoint) !== null;
}

export interface SafeFinancialSummaryPayload {
  baseCurrency: string;
  asOfDate: string;
  periodLabel: string;
  summary: {
    incomeMinor: number;
    expenseMinor: number;
    netSavingsMinor: number;
    savingsRatePct: number | null;
    availableBalanceMinor: number;
    netWorthMinor: number;
    totalAssetsMinor: number;
    totalLiabilitiesMinor: number;
    averageDailyExpenseMinor: number;
    expenseDeltaPct: number | null;
    incomeDeltaPct: number | null;
  };
  topCategories: {
    categoryName: string;
    amountMinor: number;
    sharePct: number;
    previousAmountMinor: number;
    deltaPct: number | null;
  }[];
  budgets: {
    name: string;
    currencyCode: string;
    spentMinor: number;
    effectiveLimitMinor: number;
    utilizationPct: number;
    health: 'healthy' | 'approaching' | 'exceeded';
  }[];
  recurringSummary: {
    activeCount: number;
    estimatedMonthlyMinor: number;
    topSubscriptions: {
      title: string;
      estimatedMonthlyMinor: number;
      frequency: string;
    }[];
  };
  savingsGoals: {
    name: string;
    currencyCode: string;
    currentAmountMinor: number;
    targetAmountMinor: number;
    progressPct: number;
    targetDate: string | null;
  }[];
  vehicles: {
    name: string;
    yearlyTotalMinor: number;
    fuelSpentMinor: number;
    maintenanceSpentMinor: number;
    insuranceSpentMinor: number;
    litersPer100Km: number | null;
  }[];
}

/**
 * Builds a privacy-minimized, strictly aggregated summary payload for optional cloud AI requests.
 * Excludes account IDs/numbers, raw transaction notes, tags, and individual ledger rows.
 */
export function buildSafeFinancialSummaryPayload(
  ctx: AssistantContext,
): SafeFinancialSummaryPayload {
  const now = ctx.now ?? new Date();
  const monthRange = getPeriodRange('month', 0, undefined, undefined, now);
  const bundle = computeAnalyticsBundle({
    accounts: ctx.accounts,
    categories: ctx.categories,
    transactions: ctx.transactions,
    budgets: ctx.budgets,
    recurringRules: ctx.recurringRules,
    exchangeRates: ctx.exchangeRates,
    baseCurrency: ctx.baseCurrency,
    range: monthRange,
    savingsGoals: ctx.savingsGoals,
    now,
  });

  const activeRules = ctx.recurringRules.filter(
    (r) => r.deletedAt == null && !r.isPaused && r.type === 'expense',
  );

  const normalizedRules = activeRules.map((rule) => {
    const monthlyNative = normalizeRecurringToMonthlyMinor(
      rule.amountMinor,
      rule.frequency,
      rule.customIntervalDays,
    );
    const rate = resolveExchangeRate(rule.currencyCode, ctx.baseCurrency, ctx.exchangeRates);
    const monthlyBase =
      convertMinorAmount(monthlyNative, rule.currencyCode, ctx.baseCurrency, rate?.rate) ??
      (rule.currencyCode.toUpperCase() === ctx.baseCurrency.toUpperCase() ? monthlyNative : 0);
    return {
      title: rule.title,
      estimatedMonthlyMinor: monthlyBase,
      frequency: rule.frequency,
      isSubscription: rule.isSubscription,
    };
  });

  const estimatedMonthlyMinor = normalizedRules.reduce(
    (sum, r) => sum + r.estimatedMonthlyMinor,
    0,
  );

  const topSubscriptions = [...normalizedRules]
    .sort((a, b) => b.estimatedMonthlyMinor - a.estimatedMonthlyMinor)
    .slice(0, 6)
    .map(({ title, estimatedMonthlyMinor: amt, frequency }) => ({
      title,
      estimatedMonthlyMinor: amt,
      frequency,
    }));

  const activeGoals = ctx.savingsGoals
    .filter((g) => g.deletedAt == null && !g.isArchived)
    .map((g) => ({
      name: g.name,
      currencyCode: g.currencyCode,
      currentAmountMinor: g.currentAmountMinor,
      targetAmountMinor: g.targetAmountMinor,
      progressPct:
        g.targetAmountMinor > 0
          ? Number(((g.currentAmountMinor / g.targetAmountMinor) * 100).toFixed(1))
          : 0,
      targetDate: g.targetDate,
    }));

  const activeVehicles = ctx.vehicles
    .filter((v) => v.deletedAt == null && !v.isArchived)
    .map((v) => {
      const va = computeVehicleAnalytics(
        v,
        ctx.transactions,
        ctx.baseCurrency,
        ctx.exchangeRates,
        now,
      );
      return {
        name: v.name,
        yearlyTotalMinor: va.yearlyTotalMinor,
        fuelSpentMinor: va.fuelSpentMinor,
        maintenanceSpentMinor: va.maintenanceSpentMinor,
        insuranceSpentMinor: va.insuranceSpentMinor,
        litersPer100Km: va.litersPer100Km,
      };
    });

  return {
    baseCurrency: ctx.baseCurrency,
    asOfDate: now.toISOString().slice(0, 10),
    periodLabel: monthRange.label,
    summary: {
      incomeMinor: bundle.summary.incomeMinor,
      expenseMinor: bundle.summary.expenseMinor,
      netSavingsMinor: bundle.summary.netSavingsMinor,
      savingsRatePct:
        bundle.summary.savingsRatePct !== null
          ? Number(bundle.summary.savingsRatePct.toFixed(1))
          : null,
      availableBalanceMinor: bundle.summary.availableBalanceMinor,
      netWorthMinor: bundle.summary.netWorthMinor,
      totalAssetsMinor: bundle.summary.totalAssetsMinor,
      totalLiabilitiesMinor: bundle.summary.totalLiabilitiesMinor,
      averageDailyExpenseMinor: bundle.summary.averageDailyExpenseMinor,
      expenseDeltaPct:
        bundle.summary.expenseDeltaPct !== null
          ? Number(bundle.summary.expenseDeltaPct.toFixed(1))
          : null,
      incomeDeltaPct:
        bundle.summary.incomeDeltaPct !== null
          ? Number(bundle.summary.incomeDeltaPct.toFixed(1))
          : null,
    },
    topCategories: bundle.categoryBreakdown.slice(0, 8).map((c) => ({
      categoryName: c.categoryName,
      amountMinor: c.amountMinor,
      sharePct: Number(c.sharePct.toFixed(1)),
      previousAmountMinor: c.previousAmountMinor,
      deltaPct: c.deltaPct !== null ? Number(c.deltaPct.toFixed(1)) : null,
    })),
    budgets: bundle.budgetStatuses.map((b) => ({
      name: b.name,
      currencyCode: b.currencyCode,
      spentMinor: b.spentMinor,
      effectiveLimitMinor: b.effectiveLimitMinor,
      utilizationPct: Number(b.utilizationPct.toFixed(1)),
      health: b.health,
    })),
    recurringSummary: {
      activeCount: activeRules.length,
      estimatedMonthlyMinor,
      topSubscriptions,
    },
    savingsGoals: activeGoals,
    vehicles: activeVehicles,
  };
}

function dedupeIds(ids: readonly string[], max = 50): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= max) break;
    }
  }
  return out;
}

function getExpensesInRange(
  transactions: readonly Transaction[],
  startIso: string,
  endIso: string,
  baseCurrency: string,
): { tx: Transaction; amountMinor: number }[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  const list: { tx: Transaction; amountMinor: number }[] = [];
  for (const tx of transactions) {
    if (tx.deletedAt != null || tx.isExcludedFromReports || tx.type !== 'expense') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;
    const amt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (amt !== null) {
      list.push({ tx, amountMinor: amt });
    }
  }
  return list.sort((a, b) => b.amountMinor - a.amountMinor);
}

function createMessageId(): string {
  const randomUuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID;
  if (typeof randomUuid === 'function') {
    return randomUuid.call((globalThis as { crypto: { randomUUID: () => string } }).crypto);
  }
  return `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildOfflineMessage(
  content: string,
  supportingTransactionIds: readonly string[],
  now: Date,
  disclaimer?: string,
): AssistantMessage {
  return {
    id: createMessageId(),
    role: 'assistant',
    content,
    source: 'offline_engine',
    createdAt: now.toISOString(),
    supportingTransactionIds: dedupeIds(supportingTransactionIds),
    disclaimer,
  };
}

export interface OfflineAnswerOptions {
  advisorMode?: boolean;
  previousScenario?: AdvisorScenarioSnapshot | null;
}

/**
 * Deterministic, 100% offline financial question answering engine grounded strictly
 * on real ledger transactions and analytics calculations.
 */
export function answerFinancialQuestionOffline(
  question: string,
  ctx: AssistantContext,
  options: OfflineAnswerOptions = {},
): AssistantMessage {
  const now = ctx.now ?? new Date();
  const q = question.trim().toLowerCase();
  const cur = ctx.baseCurrency;

  // 1. Refuse write / mutation actions honestly (always takes precedence)
  if (
    /\b(add|create|delete|remove|edit|update|transfer|pay)\b.*\b(transaction|expense|income|account|budget|goal)\b/i.test(
      q,
    )
  ) {
    return buildOfflineMessage(
      'I operate in read-only financial analysis mode and cannot add, modify, or delete transactions or accounts. You can use the + button in the dock to log or edit entries directly.',
      [],
      now,
    );
  }

  // 1b. Route forward-looking advisor / affordability / forecast queries to the 100% offline Advisor
  const advisorReply = answerWithOfflineAdvisor(question, ctx, {
    forceAdvisorMode: options.advisorMode ?? false,
    previousScenario: options.previousScenario ?? null,
  });
  if (advisorReply) {
    return advisorReply;
  }

  const thisMonthRange = getPeriodRange('month', 0, undefined, undefined, now);
  const lastMonthRange = getPreviousPeriodRange(thisMonthRange);

  const thisMonthBundle = computeAnalyticsBundle({
    accounts: ctx.accounts,
    categories: ctx.categories,
    transactions: ctx.transactions,
    budgets: ctx.budgets,
    recurringRules: ctx.recurringRules,
    exchangeRates: ctx.exchangeRates,
    baseCurrency: cur,
    range: thisMonthRange,
    savingsGoals: ctx.savingsGoals,
    now,
  });

  // 2. Vehicle / Car spending
  if (/\b(car|vehicle|fuel|gas|petrol|maintenance|odometer|auto|civic|mileage)\b/.test(q)) {
    const activeVehicles = ctx.vehicles.filter((v) => v.deletedAt == null && !v.isArchived);
    if (activeVehicles.length === 0) {
      return buildOfflineMessage(
        'You have not added any vehicles yet. Open the Vehicles module from the More tab to track fuel, maintenance, insurance, and ownership costs.',
        [],
        now,
      );
    }

    const lines: string[] = [];
    const supportingIds: string[] = [];
    const year = now.getFullYear();

    for (const v of activeVehicles) {
      const va = computeVehicleAnalytics(
        v,
        ctx.transactions,
        cur,
        ctx.exchangeRates,
        now,
      );
      const vTxs = ctx.transactions.filter(
        (tx) => tx.deletedAt == null && tx.type === 'expense' && tx.vehicleId === v.id,
      );
      for (const tx of vTxs) supportingIds.push(tx.id);

      const parts = [
        `${v.name}: ${formatMoney(va.yearlyTotalMinor, cur)} in ${year} (${formatMoney(va.totalSpentMinor, cur)} all-time across ${va.transactionCount} entries, avg ${formatMoney(va.monthlyAverageMinor, cur)}/mo).`,
      ];
      parts.push(
        `Breakdown: Fuel ${formatMoney(va.fuelSpentMinor, cur)}, Maintenance ${formatMoney(va.maintenanceSpentMinor, cur)}, Insurance/Reg ${formatMoney(va.insuranceSpentMinor, cur)}, Other ${formatMoney(va.otherSpentMinor, cur)}.`,
      );
      if (va.litersPer100Km !== null) {
        parts.push(`Fuel efficiency: ${va.litersPer100Km.toFixed(1)} L/100km.`);
      }
      if (va.costPerKmMinor !== null) {
        parts.push(`Cost per km: ${formatMoney(va.costPerKmMinor, cur)}/km.`);
      }
      lines.push(parts.join(' '));
    }

    return buildOfflineMessage(lines.join('\n\n'), supportingIds, now);
  }

  // 3. Why did my expenses increase?
  if (
    (/\bwhy\b/.test(q) && /\b(expense|spend|spending|cost|bill|more|high|higher|increase|rose|jump|spike)\b/.test(q)) ||
    /\b(increase|spike|higher)\b.*\b(expense|spend|spending)\b/.test(q)
  ) {
    const lastMonthBundle = computeAnalyticsBundle({
      accounts: ctx.accounts,
      categories: ctx.categories,
      transactions: ctx.transactions,
      budgets: ctx.budgets,
      recurringRules: ctx.recurringRules,
      exchangeRates: ctx.exchangeRates,
      baseCurrency: cur,
      range: lastMonthRange,
      savingsGoals: ctx.savingsGoals,
      now,
    });

    const currExp = thisMonthBundle.summary.expenseMinor;
    const prevExp = lastMonthBundle.summary.expenseMinor;

    if (currExp === 0 && prevExp === 0) {
      return buildOfflineMessage(
        'There are no expenses recorded for this month or last month yet, so there is no spending change to analyze.',
        [],
        now,
      );
    }

    const diff = currExp - prevExp;
    const increasingCats = thisMonthBundle.categoryBreakdown
      .filter((c) => c.amountMinor > c.previousAmountMinor)
      .sort((a, b) => (b.amountMinor - b.previousAmountMinor) - (a.amountMinor - a.previousAmountMinor));

    const supportingIds: string[] = [];
    for (const c of increasingCats.slice(0, 3)) {
      supportingIds.push(...c.transactionIds);
    }

    if (diff <= 0) {
      const decreaseMinor = Math.abs(diff);
      const totalDaysThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      const elapsedDays = Math.max(1, Math.min(totalDaysThisMonth, now.getDate()));
      const isMidMonth = elapsedDays < totalDaysThisMonth - 2;

      if (isMidMonth && prevExp > 0) {
        const advisorBase = computeAdvisorBaseline(ctx);
        const projectedExp = advisorBase.signals.projectedMonthExpenseMinor;
        const projDeltaPct = advisorBase.signals.projectedVsLastMonthPct;
        if (projectedExp > prevExp) {
          const drivers = increasingCats
            .slice(0, 2)
            .map(
              (c) =>
                `${c.categoryName} (+${formatMoney(c.amountMinor - c.previousAmountMinor, cur)})`,
            );
          return buildOfflineMessage(
            `Month-to-date spending is ${formatMoney(currExp, cur)} across ${elapsedDays} days of ${thisMonthRange.label} vs ${formatMoney(prevExp, cur)} across all of ${lastMonthRange.label} — however, your current pace projects to ${formatMoney(projectedExp, cur)} (${projDeltaPct !== null ? formatPercentage(projDeltaPct, 1, true) : 'higher'} vs last month).${
              drivers.length > 0 ? ` Top drivers already ahead of last month: ${drivers.join(', ')}.` : ''
            }`,
            supportingIds,
            now,
          );
        }
      }

      return buildOfflineMessage(
        `Your spending decreased this month: ${formatMoney(currExp, cur)} in ${thisMonthRange.label} vs ${formatMoney(prevExp, cur)} in ${lastMonthRange.label} (${formatMoney(decreaseMinor, cur)} less${thisMonthBundle.summary.expenseDeltaPct !== null ? `, ${formatPercentage(thisMonthBundle.summary.expenseDeltaPct, 1, true)}` : ''}).${
          increasingCats.length > 0
            ? ` The only notable category increase was ${increasingCats[0].categoryName} (+${formatMoney(increasingCats[0].amountMinor - increasingCats[0].previousAmountMinor, cur)}).`
            : ''
        }`,
        supportingIds,
        now,
      );
    }

    const drivers = increasingCats.slice(0, 3).map((c) => {
      const cDiff = c.amountMinor - c.previousAmountMinor;
      const pctText = c.deltaPct !== null ? ` (${formatPercentage(c.deltaPct, 0, true)})` : ' (new this month)';
      return `• ${c.categoryName}: +${formatMoney(cDiff, cur)}${pctText} — now ${formatMoney(c.amountMinor, cur)}`;
    });

    const topExpenses = getExpensesInRange(
      ctx.transactions,
      thisMonthRange.startIso,
      thisMonthRange.endIso,
      cur,
    ).slice(0, 2);
    for (const item of topExpenses) supportingIds.push(item.tx.id);

    const header =
      prevExp > 0
        ? `Expenses rose by ${formatMoney(diff, cur)} (${formatPercentage(thisMonthBundle.summary.expenseDeltaPct ?? 0, 1, true)}) from ${formatMoney(prevExp, cur)} in ${lastMonthRange.label} to ${formatMoney(currExp, cur)} in ${thisMonthRange.label}.`
        : `You have spent ${formatMoney(currExp, cur)} in ${thisMonthRange.label} (no expenses were recorded in ${lastMonthRange.label}).`;

    const lines = [header];
    if (drivers.length > 0) {
      lines.push('Main drivers:\n' + drivers.join('\n'));
    }
    if (topExpenses.length > 0) {
      lines.push(
        `Largest individual charges this month: ${topExpenses
          .map((e) => `${e.tx.merchant || 'Expense'} (${formatMoney(e.amountMinor, cur)})`)
          .join(', ')}.`,
      );
    }

    return buildOfflineMessage(lines.join('\n\n'), supportingIds, now);
  }

  // 4. Compare this month with last month
  if (/\b(compare|comparison|versus|vs|last month)\b/.test(q)) {
    const lastMonthBundle = computeAnalyticsBundle({
      accounts: ctx.accounts,
      categories: ctx.categories,
      transactions: ctx.transactions,
      budgets: ctx.budgets,
      recurringRules: ctx.recurringRules,
      exchangeRates: ctx.exchangeRates,
      baseCurrency: cur,
      range: lastMonthRange,
      savingsGoals: ctx.savingsGoals,
      now,
    });

    const curS = thisMonthBundle.summary;
    const prevS = lastMonthBundle.summary;
    const expDiff = curS.expenseMinor - prevS.expenseMinor;
    const incDiff = curS.incomeMinor - prevS.incomeMinor;

    const currTxs = getExpensesInRange(
      ctx.transactions,
      thisMonthRange.startIso,
      thisMonthRange.endIso,
      cur,
    );
    const prevTxs = getExpensesInRange(
      ctx.transactions,
      lastMonthRange.startIso,
      lastMonthRange.endIso,
      cur,
    );
    const supportingIds = [
      ...currTxs.slice(0, 10).map((e) => e.tx.id),
      ...prevTxs.slice(0, 10).map((e) => e.tx.id),
    ];

    const lines = [
      `${thisMonthRange.label} vs ${lastMonthRange.label}:`,
      `• Expenses: ${formatMoney(curS.expenseMinor, cur)} vs ${formatMoney(prevS.expenseMinor, cur)} (${formatMoney(expDiff, cur, { showSign: true })}${curS.expenseDeltaPct !== null ? `, ${formatPercentage(curS.expenseDeltaPct, 1, true)}` : ''})`,
      `• Income: ${formatMoney(curS.incomeMinor, cur)} vs ${formatMoney(prevS.incomeMinor, cur)} (${formatMoney(incDiff, cur, { showSign: true })}${curS.incomeDeltaPct !== null ? `, ${formatPercentage(curS.incomeDeltaPct, 1, true)}` : ''})`,
      `• Net Savings: ${formatMoney(curS.netSavingsMinor, cur)} vs ${formatMoney(prevS.netSavingsMinor, cur)}`,
    ];

    const topMover = [...thisMonthBundle.categoryBreakdown]
      .filter((c) => c.previousAmountMinor > 0)
      .sort(
        (a, b) =>
          Math.abs(b.amountMinor - b.previousAmountMinor) -
          Math.abs(a.amountMinor - a.previousAmountMinor),
      )[0];
    if (topMover) {
      const diff = topMover.amountMinor - topMover.previousAmountMinor;
      lines.push(
        `Biggest category shift: ${topMover.categoryName} changed by ${formatMoney(diff, cur, { showSign: true })}.`,
      );
    }

    return buildOfflineMessage(lines.join('\n'), supportingIds, now);
  }

  // 5. Subscriptions & Recurring bills
  if (/\b(subscription|subscriptions|recurring|membership|memberships|bills)\b/.test(q)) {
    const activeRules = ctx.recurringRules.filter(
      (r) => r.deletedAt == null && !r.isPaused && r.type === 'expense',
    );
    const recurringTxs = ctx.transactions.filter(
      (tx) =>
        tx.deletedAt == null &&
        !tx.isExcludedFromReports &&
        tx.type === 'expense' &&
        tx.recurringId != null,
    );
    const supportingIds = recurringTxs.slice(0, 20).map((tx) => tx.id);

    if (activeRules.length === 0) {
      return buildOfflineMessage(
        'You have no active recurring expense rules or subscriptions tracked yet. Add them in More → Recurring to monitor monthly and yearly commitments.',
        supportingIds,
        now,
      );
    }

    const subsOnly = activeRules.filter((r) => r.isSubscription);
    const targetRules = q.includes('subscription') && subsOnly.length > 0 ? subsOnly : activeRules;

    const ranked = targetRules
      .map((rule) => {
        const monthlyNative = normalizeRecurringToMonthlyMinor(
          rule.amountMinor,
          rule.frequency,
          rule.customIntervalDays,
        );
        const rate = resolveExchangeRate(rule.currencyCode, cur, ctx.exchangeRates);
        const monthlyBase =
          convertMinorAmount(monthlyNative, rule.currencyCode, cur, rate?.rate) ??
          (rule.currencyCode.toUpperCase() === cur.toUpperCase() ? monthlyNative : 0);
        return { rule, monthlyBase };
      })
      .sort((a, b) => b.monthlyBase - a.monthlyBase);

    const totalMonthly = ranked.reduce((sum, item) => sum + item.monthlyBase, 0);
    const totalYearly = totalMonthly * 12;

    const rows = ranked
      .slice(0, 5)
      .map(
        (item, idx) =>
          `${idx + 1}. ${item.rule.title} — ${formatMoney(item.monthlyBase, cur)}/mo (${formatMoney(item.rule.amountMinor, item.rule.currencyCode)} ${item.rule.frequency})`,
      );

    const heading =
      subsOnly.length > 0 && q.includes('subscription')
        ? `Your ${subsOnly.length} active subscription${subsOnly.length === 1 ? '' : 's'} total ~${formatMoney(totalMonthly, cur)}/month (${formatMoney(totalYearly, cur)}/year):`
        : `Your ${activeRules.length} active recurring expense${activeRules.length === 1 ? '' : 's'} total ~${formatMoney(totalMonthly, cur)}/month (${formatMoney(totalYearly, cur)}/year):`;

    return buildOfflineMessage(`${heading}\n${rows.join('\n')}`, supportingIds, now);
  }

  // 6. Savings goal timeline ("How long will it take to reach my savings goal?")
  if (/\b(goal|goals|target|how long|reach my)\b/.test(q)) {
    const activeGoals = ctx.savingsGoals.filter(
      (g) => g.deletedAt == null && !g.isArchived,
    );
    if (activeGoals.length === 0) {
      return buildOfflineMessage(
        'You have not set up any savings goals yet. Create one in More → Savings Goals to track your target and projected completion date.',
        [],
        now,
      );
    }

    // Compute average monthly net savings from completed prior months (fall back to current month only if no prior history)
    let completedSumSavings = 0;
    let completedMonths = 0;
    for (let offset = -1; offset >= -2; offset--) {
      const mRange = getPeriodRange('month', offset, undefined, undefined, now);
      const mBundle = computeAnalyticsBundle({
        accounts: ctx.accounts,
        categories: ctx.categories,
        transactions: ctx.transactions,
        budgets: [],
        recurringRules: [],
        exchangeRates: ctx.exchangeRates,
        baseCurrency: cur,
        range: mRange,
        now,
      });
      if (mBundle.summary.incomeMinor > 0 || mBundle.summary.expenseMinor > 0) {
        completedSumSavings += mBundle.summary.netSavingsMinor;
        completedMonths += 1;
      }
    }
    const avgMonthlySavings =
      completedMonths > 0
        ? Math.round(completedSumSavings / completedMonths)
        : thisMonthBundle.summary.netSavingsMinor;

    let totalRequiredMonthlyBase = 0;
    const lines = activeGoals.map((goal) => {
      const remaining = Math.max(0, goal.targetAmountMinor - goal.currentAmountMinor);
      const pct =
        goal.targetAmountMinor > 0
          ? (goal.currentAmountMinor / goal.targetAmountMinor) * 100
          : 100;
      if (remaining === 0 || goal.isCompleted) {
        return `• ${goal.name}: Completed (${formatMoney(goal.currentAmountMinor, goal.currencyCode)} / ${formatMoney(goal.targetAmountMinor, goal.currencyCode)}).`;
      }

      let deadlineNote = '';
      if (goal.targetDate) {
        const [ty, tm, td] = goal.targetDate.split('-').map(Number);
        const rawMonths =
          ((ty ?? now.getFullYear()) - now.getFullYear()) * 12 +
          ((tm ?? 1) - 1 - now.getMonth()) +
          ((td ?? 1) - now.getDate()) / 30;
        const monthsLeft = Math.max(1, Number(rawMonths.toFixed(1)));
        const reqPerMonth = Math.ceil(remaining / monthsLeft);
        const backRate = resolveExchangeRate(goal.currencyCode, cur, ctx.exchangeRates);
        const reqBase =
          convertMinorAmount(reqPerMonth, goal.currencyCode, cur, backRate?.rate) ??
          (goal.currencyCode.toUpperCase() === cur.toUpperCase() ? reqPerMonth : 0);
        totalRequiredMonthlyBase += reqBase;
        deadlineNote = ` Needs ~${formatMoney(reqPerMonth, goal.currencyCode)}/mo by ${goal.targetDate}.`;
      }

      const rate = resolveExchangeRate(cur, goal.currencyCode, ctx.exchangeRates);
      const avgSavingsInGoalCur =
        convertMinorAmount(avgMonthlySavings, cur, goal.currencyCode, rate?.rate) ??
        (goal.currencyCode.toUpperCase() === cur.toUpperCase() ? avgMonthlySavings : null);

      if (avgSavingsInGoalCur === null || avgSavingsInGoalCur <= 0) {
        return `• ${goal.name}: ${formatMoney(remaining, goal.currencyCode)} remaining (${formatPercentage(pct, 0)} funded).${deadlineNote} Your recent monthly net savings (${formatMoney(avgMonthlySavings, cur)}/mo) is not positive yet, so a completion timeline cannot be projected.`;
      }

      const monthsNeeded = Math.ceil(remaining / avgSavingsInGoalCur);
      const etaDate = new Date(now.getFullYear(), now.getMonth() + monthsNeeded, 1);
      const etaLabel = etaDate.toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      });
      return `• ${goal.name}: ${formatMoney(remaining, goal.currencyCode)} left (${formatPercentage(pct, 0)} funded).${deadlineNote} If 100% of your ${formatMoney(avgSavingsInGoalCur, goal.currencyCode)}/mo recent savings goes here, ETA is ~${monthsNeeded} month${monthsNeeded === 1 ? '' : 's'} (around ${etaLabel}).`;
    });

    if (activeGoals.length > 1 && totalRequiredMonthlyBase > 0) {
      lines.push(
        `Combined deadline requirement across active goals: ~${formatMoney(totalRequiredMonthlyBase, cur)}/mo vs ${formatMoney(avgMonthlySavings, cur)}/mo recent savings pace.`,
      );
    }

    return buildOfflineMessage(lines.join('\n'), [], now);
  }

  // 7. How much am I saving every month?
  if (/\b(saving|savings|save every month|savings rate)\b/.test(q) && !/\b(reduce|cut|tips)\b/.test(q)) {
    const monthlyResults: { label: string; netMinor: number; ratePct: number | null }[] = [];
    for (let offset = 0; offset >= -2; offset--) {
      const mRange = getPeriodRange('month', offset, undefined, undefined, now);
      const mBundle = computeAnalyticsBundle({
        accounts: ctx.accounts,
        categories: ctx.categories,
        transactions: ctx.transactions,
        budgets: [],
        recurringRules: [],
        exchangeRates: ctx.exchangeRates,
        baseCurrency: cur,
        range: mRange,
        now,
      });
      if (mBundle.summary.incomeMinor > 0 || mBundle.summary.expenseMinor > 0) {
        monthlyResults.push({
          label: mRange.label,
          netMinor: mBundle.summary.netSavingsMinor,
          ratePct: mBundle.summary.savingsRatePct,
        });
      }
    }

    if (monthlyResults.length === 0) {
      return buildOfflineMessage(
        'There is no income or expense history in the last 3 months to calculate your monthly savings yet.',
        [],
        now,
      );
    }

    const avgNet = Math.round(
      monthlyResults.reduce((sum, m) => sum + m.netMinor, 0) / monthlyResults.length,
    );
    const curS = thisMonthBundle.summary;
    const monthIds = ctx.transactions
      .filter((tx) => {
        if (tx.deletedAt != null || tx.isExcludedFromReports) return false;
        if (tx.type !== 'income' && tx.type !== 'expense') return false;
        const ts = new Date(tx.occurredAt).getTime();
        return (
          ts >= new Date(thisMonthRange.startIso).getTime() &&
          ts <= new Date(thisMonthRange.endIso).getTime()
        );
      })
      .map((tx) => tx.id);

    const lines = [
      `In ${thisMonthRange.label}, your net savings is ${formatMoney(curS.netSavingsMinor, cur)} (${formatMoney(curS.incomeMinor, cur)} income minus ${formatMoney(curS.expenseMinor, cur)} expenses)${curS.savingsRatePct !== null ? ` — a ${formatPercentage(curS.savingsRatePct, 1)} savings rate` : ''}.`,
    ];

    if (monthlyResults.length > 1) {
      lines.push(
        `Across the last ${monthlyResults.length} active months, you averaged ${formatMoney(avgNet, cur)}/month in net savings.`,
      );
    }

    return buildOfflineMessage(lines.join('\n\n'), monthIds, now);
  }

  // 8. Can I reduce my monthly spending?
  if (/\b(reduce|cut|lower|save more|trim|optimize|tips|advice)\b/.test(q)) {
    const { categoryBreakdown, budgetStatuses, summary } = thisMonthBundle;
    if (summary.expenseMinor === 0) {
      return buildOfflineMessage(
        'You have no expenses logged this month yet. Once you track a few weeks of spending, I can pinpoint your highest-leverage opportunities to save.',
        [],
        now,
      );
    }

    const suggestions: string[] = [];
    const supportingIds: string[] = [];

    const exceeded = budgetStatuses.filter((b) => b.health === 'exceeded');
    if (exceeded.length > 0) {
      const b = exceeded[0];
      suggestions.push(
        `• Bring ${b.name} back on track: currently ${formatMoney(b.spentMinor - b.effectiveLimitMinor, b.currencyCode)} over its ${formatMoney(b.effectiveLimitMinor, b.currencyCode)} limit.`,
      );
    }

    const topCats = categoryBreakdown.slice(0, 2);
    for (const c of topCats) {
      const target15 = Math.round(c.amountMinor * 0.15);
      supportingIds.push(...c.transactionIds);
      suggestions.push(
        `• Trim ${c.categoryName} by 15%: it is ${formatPercentage(c.sharePct, 0)} of spend (${formatMoney(c.amountMinor, cur)}); a 15% reduction would save ~${formatMoney(target15, cur)}/month.`,
      );
    }

    const activeSubs = ctx.recurringRules
      .filter((r) => r.deletedAt == null && !r.isPaused && r.type === 'expense' && r.isSubscription);
    if (activeSubs.length > 0) {
      const subTotal = activeSubs.reduce((sum, r) => {
        const m = normalizeRecurringToMonthlyMinor(r.amountMinor, r.frequency, r.customIntervalDays);
        const rate = resolveExchangeRate(r.currencyCode, cur, ctx.exchangeRates);
        const conv = convertMinorAmount(m, r.currencyCode, cur, rate?.rate);
        return sum + (conv ?? (r.currencyCode.toUpperCase() === cur.toUpperCase() ? m : 0));
      }, 0);
      if (subTotal > 0) {
        suggestions.push(
          `• Audit ${activeSubs.length} active subscription${activeSubs.length === 1 ? '' : 's'} costing ~${formatMoney(subTotal, cur)}/month (${formatMoney(subTotal * 12, cur)}/year).`,
        );
      }
    }

    return buildOfflineMessage(
      `Based on your ${thisMonthRange.label} numbers (${formatMoney(summary.expenseMinor, cur)} total spend), here are the clearest areas to reduce spending:\n${suggestions.join('\n')}`,
      supportingIds,
      now,
    );
  }

  // 9. Where is most of my money going? / Top categories / Merchants
  if (/\b(where|most of my money|top categor|breakdown|going|merchant|merchants|spend most)\b/.test(q)) {
    const { categoryBreakdown, merchants, summary } = thisMonthBundle;
    if (categoryBreakdown.length === 0) {
      return buildOfflineMessage(
        `No categorized expenses were found for ${thisMonthRange.label}.`,
        [],
        now,
      );
    }

    const topCats = categoryBreakdown.slice(0, 4);
    const supportingIds = topCats.flatMap((c) => c.transactionIds);

    const catLines = topCats.map(
      (c, idx) =>
        `${idx + 1}. ${c.categoryName}: ${formatMoney(c.amountMinor, cur)} (${formatPercentage(c.sharePct, 1)}, ${c.transactionCount} tx)`,
    );

    const merchantLine =
      merchants.length > 0
        ? `\nTop merchants: ${merchants
            .slice(0, 3)
            .map((m) => `${m.merchant} (${formatMoney(m.amountMinor, cur)})`)
            .join(', ')}.`
        : '';

    return buildOfflineMessage(
      `Out of ${formatMoney(summary.expenseMinor, cur)} spent in ${thisMonthRange.label}, most of your money went to:\n${catLines.join('\n')}${merchantLine}`,
      supportingIds,
      now,
    );
  }

  // 10. How much did I spend (this week / this month / last month / this year)?
  if (/\b(how much|spend|spent|expenses|total spend)\b/.test(q)) {
    let targetRange = thisMonthRange;
    if (/\b(this week|week)\b/.test(q)) {
      targetRange = getPeriodRange('week', 0, undefined, undefined, now);
    } else if (/\b(this year|year|ytd)\b/.test(q)) {
      targetRange = getPeriodRange('year', 0, undefined, undefined, now);
    } else if (/\b(last month)\b/.test(q)) {
      targetRange = lastMonthRange;
    }

    const bundle = computeAnalyticsBundle({
      accounts: ctx.accounts,
      categories: ctx.categories,
      transactions: ctx.transactions,
      budgets: ctx.budgets,
      recurringRules: ctx.recurringRules,
      exchangeRates: ctx.exchangeRates,
      baseCurrency: cur,
      range: targetRange,
      savingsGoals: ctx.savingsGoals,
      now,
    });

    const periodTxs = getExpensesInRange(
      ctx.transactions,
      targetRange.startIso,
      targetRange.endIso,
      cur,
    );
    const supportingIds = periodTxs.map((e) => e.tx.id);

    if (bundle.summary.expenseMinor === 0) {
      return buildOfflineMessage(
        `You have no recorded expenses for ${targetRange.label}.`,
        [],
        now,
      );
    }

    const topCat = bundle.categoryBreakdown[0];
    const deltaText =
      bundle.summary.expenseDeltaPct !== null
        ? ` That is ${formatPercentage(bundle.summary.expenseDeltaPct, 1, true)} compared to the previous period.`
        : '';
    const topCatText = topCat
      ? ` Your largest category is ${topCat.categoryName} at ${formatMoney(topCat.amountMinor, cur)} (${formatPercentage(topCat.sharePct, 0)}).`
      : '';
    const unconvertedText =
      bundle.summary.unconvertedTransactionCount > 0
        ? ` Note: ${bundle.summary.unconvertedTransactionCount} foreign-currency transaction${bundle.summary.unconvertedTransactionCount === 1 ? ' lacks' : 's lack'} an exchange rate and ${bundle.summary.unconvertedTransactionCount === 1 ? 'is' : 'are'} excluded from this total.`
        : '';

    return buildOfflineMessage(
      `You spent ${formatMoney(bundle.summary.expenseMinor, cur)} in ${targetRange.label} across ${periodTxs.length} expense${periodTxs.length === 1 ? '' : 's'} (averaging ${formatMoney(bundle.summary.averageDailyExpenseMinor, cur)}/day).${deltaText}${topCatText}${unconvertedText}`,
      supportingIds,
      now,
    );
  }

  // 11. Default / Financial Summary / Net Worth / Overview
  const { summary, categoryBreakdown, budgetStatuses, insights } = thisMonthBundle;
  const monthExpenseIds = getExpensesInRange(
    ctx.transactions,
    thisMonthRange.startIso,
    thisMonthRange.endIso,
    cur,
  ).map((e) => e.tx.id);

  if (ctx.accounts.filter((a) => a.deletedAt == null && !a.isArchived).length === 0 && ctx.transactions.length === 0) {
    return buildOfflineMessage(
      'Your ledger is currently empty. Add an account and log a few transactions so I can compute your balances, cash flow, and personalized insights.',
      [],
      now,
    );
  }

  const lines = [
    `Financial Snapshot (${thisMonthRange.label}):`,
    `• Net Worth: ${formatMoney(summary.netWorthMinor, cur)} (Assets ${formatMoney(summary.totalAssetsMinor, cur)}, Liabilities ${formatMoney(summary.totalLiabilitiesMinor, cur)})`,
    `• Available Balance: ${formatMoney(summary.availableBalanceMinor, cur)}`,
    `• Cash Flow: ${formatMoney(summary.incomeMinor, cur)} income − ${formatMoney(summary.expenseMinor, cur)} expenses = ${formatMoney(summary.netSavingsMinor, cur)} net${summary.savingsRatePct !== null ? ` (${formatPercentage(summary.savingsRatePct, 1)} savings rate)` : ''}`,
  ];

  if (categoryBreakdown.length > 0) {
    lines.push(
      `• Top Category: ${categoryBreakdown[0].categoryName} (${formatMoney(categoryBreakdown[0].amountMinor, cur)}, ${formatPercentage(categoryBreakdown[0].sharePct, 0)})`,
    );
  }

  if (budgetStatuses.length > 0) {
    const exceededCount = budgetStatuses.filter((b) => b.health === 'exceeded').length;
    lines.push(
      `• Budgets: ${budgetStatuses.length} active (${exceededCount > 0 ? `${exceededCount} exceeded` : 'all within limits'})`,
    );
  }

  if (insights.length > 0) {
    lines.push(`Key takeaway: ${insights[0].title} — ${insights[0].body}`);
  }

  return buildOfflineMessage(lines.join('\n'), monthExpenseIds, now);
}

function buildLedgerContext(ctx: AssistantContext) {
  const accountNames = new Map(ctx.accounts.map((a) => [a.id, a.name]));
  const categoryNames = new Map(ctx.categories.map((c) => [c.id, c.name]));

  const transactions = ctx.transactions
    .filter((item) => !item.deletedAt)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .map(({ notes: _notes, ...item }) => ({
      ...item,
      accountName: accountNames.get(item.accountId) ?? null,
      toAccountName: item.toAccountId ? (accountNames.get(item.toAccountId) ?? null) : null,
      categoryName: item.categoryId ? (categoryNames.get(item.categoryId) ?? null) : null,
      subcategoryName: item.subcategoryId ? (categoryNames.get(item.subcategoryId) ?? null) : null,
    }));

  return {
    baseCurrency: ctx.baseCurrency,
    asOf: (ctx.now ?? new Date()).toISOString(),
    accounts: ctx.accounts
      .filter((item) => !item.deletedAt)
      .map(({ notes: _notes, ...item }) => item),
    categories: ctx.categories.filter((item) => !item.deletedAt),
    transactions,
    budgets: ctx.budgets
      .filter((item) => !item.deletedAt)
      .map((item) => ({
        ...item,
        categoryName:
          item.categoryIds.length === 1
            ? (categoryNames.get(item.categoryIds[0]) ?? null)
            : item.categoryIds.length > 1
              ? item.categoryIds.map((cid) => categoryNames.get(cid)).filter(Boolean).join(', ')
              : null,
      })),
    savingsGoals: ctx.savingsGoals.filter((item) => !item.deletedAt),
    goalContributions:
      ctx.goalContributions
        ?.filter((item) => !item.deletedAt)
        .map(({ note: _note, ...item }) => item) ?? [],
    vehicles: ctx.vehicles.filter((item) => !item.deletedAt),
    recurringRules: ctx.recurringRules
      .filter((item) => !item.deletedAt)
      .map(({ notes: _notes, ...item }) => ({
        ...item,
        accountName: accountNames.get(item.accountId) ?? null,
        categoryName: item.categoryId ? (categoryNames.get(item.categoryId) ?? null) : null,
      })),
    recurringOccurrences: ctx.recurringOccurrences ?? [],
    exchangeRates: ctx.exchangeRates,
  };
}

export interface AdvisorChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AskFinancialAssistantParams {
  question: string;
  ctx: AssistantContext;
  consentGranted: boolean;
  ledgerConsentGranted?: boolean;
  customEndpoint?: string | null;
  authToken?: string | null;
  timeoutMs?: number;
  advisorMode?: boolean;
  previousScenario?: AdvisorScenarioSnapshot | null;
  history?: readonly AdvisorChatTurn[];
  syncBeforeAdvisor?: () => Promise<void>;
}

function buildAdvisorErrorMessage(
  content: string,
  now: Date,
  options?: { disclaimer?: string; actionPrompt?: AssistantMessage['actionPrompt'] },
): AssistantMessage {
  return {
    id: createMessageId(),
    role: 'assistant',
    content,
    source: 'cloud_advisor',
    createdAt: now.toISOString(),
    disclaimer: options?.disclaimer,
    actionPrompt: options?.actionPrompt,
  };
}

/**
 * Strictly online-only AI Advisor backed by Supabase (`ai-advisor` Edge Function + Gemini).
 * Never falls back to the offline deterministic advisor.
 */
export async function askOnlineAdvisor(params: {
  question: string;
  baseCurrency: string;
  consentGranted: boolean;
  authToken?: string | null;
  history?: readonly AdvisorChatTurn[];
  syncBeforeAdvisor?: () => Promise<void>;
  timeoutMs?: number;
  now?: Date;
}): Promise<AssistantMessage> {
  const {
    question,
    baseCurrency,
    consentGranted,
    authToken,
    history = [],
    syncBeforeAdvisor,
    timeoutMs = 26_000,
    now = new Date(),
  } = params;

  const endpoint = supabaseAdvisorEndpoint();
  if (!endpoint) {
    return buildAdvisorErrorMessage(
      'Online Advisor requires a Supabase connection. Configure your Supabase project to use Advisor mode.',
      now,
      { disclaimer: 'Advisor is online-only.' },
    );
  }

  if (!consentGranted) {
    return buildAdvisorErrorMessage(
      'Advisor mode uses Gemini with your synced finances to reason through complex plans. Enable Cloud AI in AI Privacy settings to continue.',
      now,
      {
        disclaimer: 'Advisor is online-only and requires Cloud AI consent.',
        actionPrompt: 'enable_cloud_ai',
      },
    );
  }

  const client = getSupabaseClient();
  let token = authToken ?? null;
  if (!token) {
    const session = await client?.auth.getSession().catch(() => null);
    token = session?.data.session?.access_token ?? null;
  }

  if (!token) {
    return buildAdvisorErrorMessage(
      'Sign in to your cloud account so Advisor can read your synced financial data.',
      now,
      {
        disclaimer: 'Advisor requires an active cloud session.',
        actionPrompt: 'sign_in',
      },
    );
  }

  if (syncBeforeAdvisor) {
    await Promise.race([
      syncBeforeAdvisor().catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  }

  const sanitizedHistory = history
    .slice(-16)
    .map((h) => ({
      role: h.role,
      content: h.content.trim().slice(0, 1000),
    }))
    .filter((h) => h.content.length > 0);

  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
      headers.apikey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        question: question.trim(),
        history: sanitizedHistory,
        baseCurrency,
        today,
      }),
      signal: controller.signal,
    });

    if (response.status === 401) {
      return buildAdvisorErrorMessage(
        'Your session expired. Sign in again so Advisor can access your synced finances.',
        now,
        { actionPrompt: 'sign_in' },
      );
    }

    if (response.status === 429) {
      const errBody = await response.json().catch(() => null) as { error?: unknown } | null;
      const errMsg = typeof errBody?.error === 'string' && errBody.error.trim().length > 0
        ? errBody.error.trim()
        : `Daily AI limit reached (${AI_DAILY_LIMIT}/day). Resets at midnight UTC.`;
      if (/daily/i.test(errMsg)) {
        await markDailyAiQuotaExhausted();
      }
      return buildAdvisorErrorMessage(errMsg, now);
    }

    if (!response.ok) {
      return buildAdvisorErrorMessage(
        `Online Advisor could not complete your request (HTTP ${response.status}). Check your connection and try again.`,
        now,
        { disclaimer: 'Advisor is online-only.' },
      );
    }

    const data = (await response.json()) as {
      answer?: unknown;
      report?: unknown;
      followUps?: unknown;
      disclaimer?: unknown;
    };

    const answer = typeof data.answer === 'string' ? data.answer.trim() : '';
    const report =
      data.report && typeof data.report === 'object' && !Array.isArray(data.report)
        ? (data.report as AdvisorReport)
        : undefined;
    const followUps = Array.isArray(data.followUps)
      ? (data.followUps as AdvisorFollowUpChip[]).filter(
          (f) => f && typeof f.label === 'string' && typeof f.prompt === 'string',
        )
      : undefined;

    if (!answer && !report) {
      return buildAdvisorErrorMessage(
        'Online Advisor returned an empty response. Please try asking again.',
        now,
      );
    }

    await recordCloudAiRequest();

    return {
      id: createMessageId(),
      role: 'assistant',
      content: answer || report?.verdictSubtitle || '',
      source: 'cloud_advisor',
      createdAt: now.toISOString(),
      advisorReport: report,
      followUps: followUps && followUps.length > 0 ? followUps : undefined,
      disclaimer:
        typeof data.disclaimer === 'string' && data.disclaimer.trim().length > 0
          ? data.disclaimer.trim()
          : 'Analyzed live from your synced finances using Gemini.',
    };
  } catch {
    return buildAdvisorErrorMessage(
      'Online Advisor requires an internet connection. Reconnect and try again.',
      now,
      { disclaimer: 'Advisor is online-only.' },
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Provider-independent AI financial assistant entry point.
 * - Normal Chat works offline by default, and uses `ai-assistant` Cloud AI when consent is granted.
 * - Advisor Mode is strictly online-only via Supabase (`ai-advisor`) + Gemini.
 */
export async function askFinancialAssistant(
  params: AskFinancialAssistantParams,
): Promise<AssistantMessage> {
  const {
    question,
    ctx,
    consentGranted,
    ledgerConsentGranted,
    customEndpoint,
    authToken,
    timeoutMs = 22000,
    advisorMode = false,
    previousScenario = null,
    history = [],
    syncBeforeAdvisor,
  } = params;

  if (advisorMode) {
    return askOnlineAdvisor({
      question,
      baseCurrency: ctx.baseCurrency,
      consentGranted,
      authToken,
      history,
      syncBeforeAdvisor,
      timeoutMs,
      now: ctx.now,
    });
  }

  const offlineReply = answerFinancialQuestionOffline(question, ctx, {
    advisorMode: false,
    previousScenario,
  });

  const endpoint = resolveProxyEndpoint(customEndpoint);

  if (!consentGranted || !endpoint) {
    return offlineReply;
  }

  const hostedProxy = endpoint === supabaseProxyEndpoint();
  const client = hostedProxy ? getSupabaseClient() : null;
  let token = authToken;
  if (hostedProxy && !token) {
    const session = await client?.auth.getSession().catch(() => null);
    token = session?.data.session?.access_token;
    if (!token) return { ...offlineReply, disclaimer: 'Sign in to use cloud AI. This answer was calculated on your device.' };
  }

  const includeLedger = ledgerConsentGranted !== false;
  const payload = {
    question: question.trim(),
    responseStyle: 'brief' as const,
    summary: buildSafeFinancialSummaryPayload(ctx),
    ...(includeLedger ? { ledger: buildLedgerContext(ctx) } : {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    if (hostedProxy && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
      headers.apikey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    }
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      if (response.status === 429) {
        const errBody = await response.json().catch(() => null) as { error?: unknown } | null;
        const errMsg = typeof errBody?.error === 'string' ? errBody.error : '';
        if (/daily/i.test(errMsg)) {
          await markDailyAiQuotaExhausted();
          return {
            ...offlineReply,
            disclaimer: `Daily Cloud AI limit reached (${AI_DAILY_LIMIT}/day). Answered on your device.`,
          };
        }
      }
      return {
        ...offlineReply,
        disclaimer: `Cloud AI proxy returned HTTP ${response.status}; answered locally using your offline financial engine.`,
      };
    }

    const data = (await response.json()) as {
      answer?: unknown;
      disclaimer?: unknown;
    };

    if (typeof data.answer !== 'string' || data.answer.trim().length === 0) {
      return {
        ...offlineReply,
        disclaimer:
          'Cloud AI proxy returned an empty response; answered locally using your offline financial engine.',
      };
    }

    await recordCloudAiRequest();

    return {
      id: createMessageId(),
      role: 'assistant',
      content: data.answer.trim(),
      source: 'cloud_ai',
      createdAt: (ctx.now ?? new Date()).toISOString(),
      supportingTransactionIds: offlineReply.supportingTransactionIds,
      disclaimer:
        typeof data.disclaimer === 'string' && data.disclaimer.trim().length > 0
          ? data.disclaimer.trim()
          : 'Generated via your configured Cloud AI proxy using the financial context you authorized.',
    };
  } catch {
    return {
      ...offlineReply,
      disclaimer:
        'Cloud AI proxy was unreachable; answered locally using your offline financial engine.',
    };
  } finally {
    clearTimeout(timer);
  }
}
