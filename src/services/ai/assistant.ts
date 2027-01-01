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
  IouItem,
  IouPerson,
  RecurringOccurrence,
  ExchangeRate,
  RecurringRule,
  SavingsGoal,
  Transaction,
  Vehicle,
} from '@/types/domain';
import { formatShortDate, getPeriodRange, getPreviousPeriodRange } from '@/utils/date';
import {
  convertMinorAmount,
  formatMoney,
  formatPercentage,
  resolveExchangeRate,
  safeDivide,
} from '@/utils/money';
import {
  computeAnalyticsBundle,
  computeVehicleAnalytics,
  getTransactionBaseAmountMinor,
} from '@/services/analytics/engine';
import { normalizeRecurringToMonthlyMinor } from '@/services/insights/engine';
import {
  applyNetShareToTransactions,
  computeGlobalIouSummary,
  computePersonSummaries,
  isIouOpen,
} from '@/services/ious/engine';
import {
  extractPeriodFromQuery,
  findMatchingAccount,
  findMatchingCategory,
  findMatchingMerchant,
  findMatchingPerson,
  normalizeOfflineQuery,
  resolveFollowUpQuestion,
} from '@/services/ai/offlineNlu';

export interface InvestmentAssistantHolding {
  name: string;
  symbol: string | null;
  assetClass: string;
  quantity: number | null;
  valueBaseMinor: number;
  gainBaseMinor: number | null;
  gainPct: number | null;
  source: 'manual' | 'binance';
}

export interface InvestmentAssistantSummary {
  totalBaseMinor: number;
  binanceBaseMinor: number;
  manualBaseMinor: number;
  totalGainBaseMinor: number | null;
  totalGainPct: number | null;
  holdings: InvestmentAssistantHolding[];
  allocation: { label: string; valueBaseMinor: number; sharePct: number }[];
}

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
  iouPeople?: readonly IouPerson[];
  iouItems?: readonly IouItem[];
  includeIousInNetWorth?: boolean;
  investmentSummary?: InvestmentAssistantSummary | null;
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
  const netTransactions = applyNetShareToTransactions(ctx.transactions, ctx.iouItems);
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
    iouItems: ctx.iouItems,
    includeIousInNetWorth: ctx.includeIousInNetWorth,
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
        netTransactions,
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

function getIncomeInRange(
  transactions: readonly Transaction[],
  startIso: string,
  endIso: string,
  baseCurrency: string,
): { tx: Transaction; amountMinor: number }[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  const list: { tx: Transaction; amountMinor: number }[] = [];
  for (const tx of transactions) {
    if (tx.deletedAt != null || tx.isExcludedFromReports || tx.type !== 'income') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;
    const amt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (amt !== null) {
      list.push({ tx, amountMinor: amt });
    }
  }
  return list.sort((a, b) => b.amountMinor - a.amountMinor);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
  options?: {
    disclaimer?: string;
    followUps?: readonly AdvisorFollowUpChip[];
  },
): AssistantMessage {
  return {
    id: createMessageId(),
    role: 'assistant',
    content,
    source: 'offline_engine',
    createdAt: now.toISOString(),
    supportingTransactionIds: dedupeIds(supportingTransactionIds),
    disclaimer: options?.disclaimer,
    followUps:
      options?.followUps && options.followUps.length > 0
        ? [...options.followUps]
        : undefined,
  };
}

export interface OfflineAnswerOptions {
  advisorMode?: boolean;
  previousScenario?: AdvisorScenarioSnapshot | null;
  history?: readonly AdvisorChatTurn[];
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
  const rawLower = question.trim().toLowerCase();
  const normalizedQ = normalizeOfflineQuery(question);
  const q = resolveFollowUpQuestion(normalizedQ, options.history);
  const cur = ctx.baseCurrency;
  const extractedPeriod = extractPeriodFromQuery(q, now);

  // 1. Refuse write / mutation actions honestly (always takes precedence)
  if (
    /\b(add|create|delete|remove|edit|update|transfer|pay)\b.*\b(transaction|expense|income|account|budget|goal)\b/i.test(
      normalizedQ,
    )
  ) {
    return buildOfflineMessage(
      'I operate in read-only financial analysis mode and cannot add, modify, or delete transactions or accounts. You can use the + button in the dock to log or edit entries directly.',
      [],
      now,
    );
  }

  // 1b. Route forward-looking advisor / affordability / forecast queries to the 100% offline Advisor
  const advisorReply =
    answerWithOfflineAdvisor(question, ctx, {
      forceAdvisorMode: options.advisorMode ?? false,
      previousScenario: options.previousScenario ?? null,
    }) ??
    (normalizedQ !== rawLower
      ? answerWithOfflineAdvisor(normalizedQ, ctx, {
          forceAdvisorMode: options.advisorMode ?? false,
          previousScenario: options.previousScenario ?? null,
        })
      : null);
  if (advisorReply) {
    return advisorReply;
  }

  const netTransactions = applyNetShareToTransactions(ctx.transactions, ctx.iouItems);
  const thisMonthRange = getPeriodRange('month', 0, undefined, undefined, now);
  const lastMonthRange = getPreviousPeriodRange(thisMonthRange);

  const computeBundleForRange = (range: import('@/types/domain').DateRange) =>
    computeAnalyticsBundle({
      accounts: ctx.accounts,
      categories: ctx.categories,
      transactions: ctx.transactions,
      budgets: ctx.budgets,
      recurringRules: ctx.recurringRules,
      exchangeRates: ctx.exchangeRates,
      baseCurrency: cur,
      range,
      savingsGoals: ctx.savingsGoals,
      iouItems: ctx.iouItems,
      includeIousInNetWorth: ctx.includeIousInNetWorth,
      now,
    });

  const thisMonthBundle = computeBundleForRange(thisMonthRange);

  // 2. Shared & Splits / People balances
  const matchedPerson = findMatchingPerson(q, ctx.iouPeople);
  const isSharedQuery =
    /\b(who owes|owes me|i owe|owe money|shared balance|shared balances|shared expense|shared expenses|splits|split bills?|friends owe|settle up|unsettled|ious?)\b/.test(
      q,
    );
  if (matchedPerson || isSharedQuery) {
    const people = ctx.iouPeople ?? [];
    const items = ctx.iouItems ?? [];
    const personSummaries = computePersonSummaries(people, items);

    if (matchedPerson) {
      const summary = personSummaries.find((p) => p.person.id === matchedPerson.id);
      const openItems = items
        .filter((i) => i.personId === matchedPerson.id && isIouOpen(i))
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
      const supportingIds = openItems
        .map((i) => i.sourceTransactionId)
        .filter((id): id is string => Boolean(id));

      if (!summary || openItems.length === 0) {
        return buildOfflineMessage(
          `You are all settled up with ${matchedPerson.name} — there are no open shared balances right now.`,
          [],
          now,
          {
            followUps: [
              { label: 'All shared balances', prompt: 'Who owes me money?' },
              { label: 'This month spending', prompt: 'How much did I spend this month?' },
            ],
          },
        );
      }

      const balanceLines = summary.balancesByCurrency.map((b) => {
        if (b.netMinor > 0) {
          return `${matchedPerson.name} owes you ${formatMoney(b.netMinor, b.currencyCode)}`;
        }
        if (b.netMinor < 0) {
          return `You owe ${matchedPerson.name} ${formatMoney(Math.abs(b.netMinor), b.currencyCode)}`;
        }
        return `Net ${b.currencyCode} balance is settled (${formatMoney(0, b.currencyCode)})`;
      });

      const itemLines = openItems.slice(0, 4).map((item) => {
        const who = item.direction === 'owed_to_me' ? 'owes you' : 'you owe';
        const label = item.note?.trim() || 'Shared expense';
        return `• ${formatMoney(item.remainingAmountMinor, item.currencyCode)} (${who}) — ${label} on ${formatShortDate(item.occurredAt)}`;
      });

      return buildOfflineMessage(
        `${balanceLines.join(' · ')} across ${openItems.length} open item${openItems.length === 1 ? '' : 's'}:\n${itemLines.join('\n')}`,
        supportingIds,
        now,
        {
          followUps: [
            { label: 'All shared balances', prompt: 'Who owes me money?' },
            { label: 'Financial snapshot', prompt: 'Summarize my financial situation' },
          ],
        },
      );
    }

    const globalIou = computeGlobalIouSummary(items, cur, ctx.exchangeRates);
    const activePeople = personSummaries.filter((p) => p.openItemCount > 0);
    if (globalIou.totalOpenItems === 0) {
      return buildOfflineMessage(
        'All your shared expenses and splits are settled up. Nobody owes you and you do not owe anyone right now.',
        [],
        now,
        {
          followUps: [
            { label: 'This month spending', prompt: 'How much did I spend this month?' },
            { label: 'Financial snapshot', prompt: 'Summarize my financial situation' },
          ],
        },
      );
    }

    const openSupportingIds = items
      .filter((i) => isIouOpen(i) && Boolean(i.sourceTransactionId))
      .map((i) => i.sourceTransactionId!);

    const headerLines = [
      `Shared & Splits Summary (${globalIou.totalOpenItems} open item${globalIou.totalOpenItems === 1 ? '' : 's'} across ${globalIou.activePeopleCount} ${globalIou.activePeopleCount === 1 ? 'person' : 'people'}):`,
      `• Owed to you: ${formatMoney(globalIou.owedToMeBaseMinor, cur)}`,
      `• You owe: ${formatMoney(globalIou.iOweBaseMinor, cur)}`,
      `• Net shared balance: ${formatMoney(globalIou.netBaseMinor, cur, { showSign: true })}`,
    ];

    if (activePeople.length > 0) {
      const peopleLines = activePeople.slice(0, 5).map((p) => {
        const parts = p.balancesByCurrency.map((b) =>
          b.netMinor > 0
            ? `owes you ${formatMoney(b.netMinor, b.currencyCode)}`
            : b.netMinor < 0
              ? `you owe ${formatMoney(Math.abs(b.netMinor), b.currencyCode)}`
              : `even (${b.currencyCode})`,
        );
        return `• ${p.person.name}: ${parts.join(', ')}`;
      });
      headerLines.push('\nBy person:\n' + peopleLines.join('\n'));
    }

    const followUps: AdvisorFollowUpChip[] = [];
    if (activePeople[0]) {
      followUps.push({
        label: `Details for ${activePeople[0].person.name}`,
        prompt: `What is my shared balance with ${activePeople[0].person.name}?`,
      });
    }
    followUps.push({ label: 'Financial snapshot', prompt: 'Summarize my financial situation' });

    return buildOfflineMessage(headerLines.join('\n'), openSupportingIds, now, { followUps });
  }

  // 3. Investments & Portfolio
  const invSummary = ctx.investmentSummary ?? null;
  const matchedHolding =
    invSummary?.holdings.find((h) => {
      const sym = h.symbol?.trim().toLowerCase();
      const name = h.name.trim().toLowerCase();
      if (sym && sym.length >= 2 && new RegExp(`\\b${escapeRegExp(sym)}\\b`, 'i').test(q)) {
        return true;
      }
      if (name.length >= 3 && new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i').test(q)) {
        return true;
      }
      return false;
    }) ?? null;

  const isInvestmentQuery =
    Boolean(matchedHolding) ||
    /\b(investment|investments|portfolio|crypto|cryptocurrency|bitcoin|btc|ethereum|eth|solana|sol|stocks?|etf|etfs|commodities|gold|holdings?|binance|asset allocation)\b/.test(
      q,
    );

  if (isInvestmentQuery) {
    if (!invSummary || (invSummary.holdings.length === 0 && invSummary.totalBaseMinor === 0)) {
      return buildOfflineMessage(
        'You do not have any investments tracked yet. Open the Investments screen to add holdings or connect your portfolio.',
        [],
        now,
        {
          followUps: [
            { label: 'Financial snapshot', prompt: 'Summarize my financial situation' },
            { label: 'Monthly savings', prompt: 'How much am I saving every month?' },
          ],
        },
      );
    }

    if (matchedHolding) {
      const sharePct =
        invSummary.totalBaseMinor > 0
          ? (matchedHolding.valueBaseMinor / invSummary.totalBaseMinor) * 100
          : 0;
      const qtyText =
        matchedHolding.quantity != null && matchedHolding.quantity > 0
          ? ` (${Number(matchedHolding.quantity.toFixed(6))} ${matchedHolding.symbol ?? 'units'})`
          : '';
      const gainText =
        matchedHolding.gainBaseMinor !== null
          ? `\n• Open P&L: ${formatMoney(matchedHolding.gainBaseMinor, cur, { showSign: true })}${matchedHolding.gainPct !== null ? ` (${formatPercentage(matchedHolding.gainPct, 1, true)})` : ''}`
          : '';
      const title = matchedHolding.symbol
        ? `${matchedHolding.name} (${matchedHolding.symbol})`
        : matchedHolding.name;

      return buildOfflineMessage(
        `${title}${qtyText}:\n• Current value: ${formatMoney(matchedHolding.valueBaseMinor, cur)} (${formatPercentage(sharePct, 1)} of your portfolio)${gainText}`,
        [],
        now,
        {
          followUps: [
            { label: 'Full portfolio', prompt: 'How is my investment portfolio doing?' },
            { label: 'Financial snapshot', prompt: 'Summarize my financial situation' },
          ],
        },
      );
    }

    const lines = [
      `Investment Portfolio Summary:`,
      `• Total value: ${formatMoney(invSummary.totalBaseMinor, cur)}`,
    ];

    if (invSummary.binanceBaseMinor > 0 && invSummary.manualBaseMinor > 0) {
      lines.push(
        `• Breakdown: ${formatMoney(invSummary.manualBaseMinor, cur)} manual holdings + ${formatMoney(invSummary.binanceBaseMinor, cur)} Binance`,
      );
    }

    if (invSummary.totalGainBaseMinor !== null) {
      lines.push(
        `• Open P&L: ${formatMoney(invSummary.totalGainBaseMinor, cur, { showSign: true })}${invSummary.totalGainPct !== null ? ` (${formatPercentage(invSummary.totalGainPct, 1, true)})` : ''}`,
      );
    }

    if (invSummary.allocation.length > 0) {
      lines.push(
        `• Allocation: ${invSummary.allocation
          .slice(0, 4)
          .map((a) => `${a.label} ${formatPercentage(a.sharePct, 0)}`)
          .join(', ')}`,
      );
    }

    const topHoldings = [...invSummary.holdings]
      .sort((a, b) => b.valueBaseMinor - a.valueBaseMinor)
      .slice(0, 4);
    if (topHoldings.length > 0) {
      lines.push(
        '\nTop holdings:\n' +
          topHoldings
            .map((h, idx) => {
              const label = h.symbol ? `${h.name} (${h.symbol})` : h.name;
              const pnl =
                h.gainPct !== null ? `, ${formatPercentage(h.gainPct, 1, true)}` : '';
              return `${idx + 1}. ${label}: ${formatMoney(h.valueBaseMinor, cur)}${pnl}`;
            })
            .join('\n'),
      );
    }

    return buildOfflineMessage(lines.join('\n'), [], now, {
      followUps: [
        { label: 'Financial snapshot', prompt: 'Summarize my financial situation' },
        { label: 'Monthly savings', prompt: 'How much am I saving every month?' },
      ],
    });
  }

  // 4. Vehicle / Car spending
  const activeVehicles = ctx.vehicles.filter((v) => v.deletedAt == null && !v.isArchived);
  const matchesVehicleName = activeVehicles.some((v) => {
    const tokens = [v.name, v.make, v.model].filter((t): t is string => Boolean(t && t.trim().length >= 3));
    return tokens.some((t) => new RegExp(`\\b${escapeRegExp(t.trim())}\\b`, 'i').test(q));
  });
  if (
    matchesVehicleName ||
    /\b(car|vehicle|vehicles|fuel|gas|petrol|maintenance|odometer|auto|civic|mileage)\b/.test(q)
  ) {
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
        netTransactions,
        cur,
        ctx.exchangeRates,
        now,
      );
      const vTxs = netTransactions.filter(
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

    return buildOfflineMessage(lines.join('\n\n'), supportingIds, now, {
      followUps: [
        { label: 'This month spending', prompt: 'How much did I spend this month?' },
        { label: 'Biggest expenses', prompt: 'What were my biggest expenses this month?' },
      ],
    });
  }

  // 5. Why did my expenses increase?
  if (
    (/\bwhy\b/.test(q) && /\b(expense|spend|spending|cost|bill|more|high|higher|increase|rose|jump|spike)\b/.test(q)) ||
    /\b(increase|spike|higher)\b.*\b(expense|spend|spending)\b/.test(q)
  ) {
    const lastMonthBundle = computeBundleForRange(lastMonthRange);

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

    const followUps: AdvisorFollowUpChip[] = [
      { label: 'Compare months', prompt: "Compare this month's expenses with last month" },
      { label: 'Biggest expenses', prompt: 'What were my biggest expenses this month?' },
      { label: 'Reduce spending', prompt: 'Can I reduce my monthly spending?' },
    ];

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
            { followUps },
          );
        }
      }

      const expDeltaRatio = safeDivide(currExp - prevExp, prevExp);
      const expDeltaPct = expDeltaRatio !== null ? expDeltaRatio * 100 : null;
      return buildOfflineMessage(
        `Your spending decreased this month: ${formatMoney(currExp, cur)} in ${thisMonthRange.label} vs ${formatMoney(prevExp, cur)} in ${lastMonthRange.label} (${formatMoney(decreaseMinor, cur)} less${expDeltaPct !== null ? `, ${formatPercentage(expDeltaPct, 1, true)}` : ''}).${
          increasingCats.length > 0
            ? ` The only notable category increase was ${increasingCats[0].categoryName} (+${formatMoney(increasingCats[0].amountMinor - increasingCats[0].previousAmountMinor, cur)}).`
            : ''
        }`,
        supportingIds,
        now,
        { followUps },
      );
    }

    const drivers = increasingCats.slice(0, 3).map((c) => {
      const cDiff = c.amountMinor - c.previousAmountMinor;
      const pctText = c.deltaPct !== null ? ` (${formatPercentage(c.deltaPct, 0, true)})` : ' (new this month)';
      return `• ${c.categoryName}: +${formatMoney(cDiff, cur)}${pctText} — now ${formatMoney(c.amountMinor, cur)}`;
    });

    const topExpenses = getExpensesInRange(
      netTransactions,
      thisMonthRange.startIso,
      thisMonthRange.endIso,
      cur,
    ).slice(0, 2);
    for (const item of topExpenses) supportingIds.push(item.tx.id);

    const riseDeltaRatio = safeDivide(currExp - prevExp, prevExp);
    const riseDeltaPct = riseDeltaRatio !== null ? riseDeltaRatio * 100 : 0;
    const header =
      prevExp > 0
        ? `Expenses rose by ${formatMoney(diff, cur)} (${formatPercentage(riseDeltaPct, 1, true)}) from ${formatMoney(prevExp, cur)} in ${lastMonthRange.label} to ${formatMoney(currExp, cur)} in ${thisMonthRange.label}.`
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

    return buildOfflineMessage(lines.join('\n\n'), supportingIds, now, { followUps });
  }

  // 6. Compare this month with last month
  if (/\b(compare|comparison|versus|vs|difference between)\b/.test(q)) {
    const lastMonthBundle = computeBundleForRange(lastMonthRange);

    const curS = thisMonthBundle.summary;
    const prevS = lastMonthBundle.summary;
    const expDiff = curS.expenseMinor - prevS.expenseMinor;
    const incDiff = curS.incomeMinor - prevS.incomeMinor;

    const currTxs = getExpensesInRange(
      netTransactions,
      thisMonthRange.startIso,
      thisMonthRange.endIso,
      cur,
    );
    const prevTxs = getExpensesInRange(
      netTransactions,
      lastMonthRange.startIso,
      lastMonthRange.endIso,
      cur,
    );
    const supportingIds = [
      ...currTxs.slice(0, 10).map((e) => e.tx.id),
      ...prevTxs.slice(0, 10).map((e) => e.tx.id),
    ];

    const fullExpRatio = safeDivide(expDiff, prevS.expenseMinor);
    const fullExpPct = fullExpRatio !== null ? fullExpRatio * 100 : null;
    const fullIncRatio = safeDivide(incDiff, prevS.incomeMinor);
    const fullIncPct = fullIncRatio !== null ? fullIncRatio * 100 : null;
    const lines = [
      `${thisMonthRange.label} vs ${lastMonthRange.label}:`,
      `• Expenses: ${formatMoney(curS.expenseMinor, cur)} vs ${formatMoney(prevS.expenseMinor, cur)} (${formatMoney(expDiff, cur, { showSign: true })}${fullExpPct !== null ? `, ${formatPercentage(fullExpPct, 1, true)}` : ''})`,
      `• Income: ${formatMoney(curS.incomeMinor, cur)} vs ${formatMoney(prevS.incomeMinor, cur)} (${formatMoney(incDiff, cur, { showSign: true })}${fullIncPct !== null ? `, ${formatPercentage(fullIncPct, 1, true)}` : ''})`,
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

    return buildOfflineMessage(lines.join('\n'), supportingIds, now, {
      followUps: [
        { label: 'Why expenses changed', prompt: 'Why did my expenses increase?' },
        { label: 'Top categories', prompt: 'Where is most of my money going?' },
      ],
    });
  }

  // 7. Subscriptions & Recurring bills
  if (/\b(subscription|subscriptions|recurring|membership|memberships|bills)\b/.test(q)) {
    const activeRules = ctx.recurringRules.filter(
      (r) => r.deletedAt == null && !r.isPaused && r.type === 'expense',
    );
    const recurringTxs = netTransactions.filter(
      (tx) =>
        tx.deletedAt == null &&
        !tx.isExcludedFromReports &&
        tx.type === 'expense' &&
        tx.recurringId != null,
    );
    const supportingIds = recurringTxs.slice(0, 20).map((tx) => tx.id);

    if (activeRules.length === 0) {
      return buildOfflineMessage(
        'You have no active recurring bills or subscriptions tracked yet. Add them in More → Recurring to monitor monthly and yearly commitments.',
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
        : `Your ${activeRules.length} active recurring bill${activeRules.length === 1 ? '' : 's'} total ~${formatMoney(totalMonthly, cur)}/month (${formatMoney(totalYearly, cur)}/year):`;

    return buildOfflineMessage(`${heading}\n${rows.join('\n')}`, supportingIds, now, {
      followUps: [
        { label: 'Reduce spending', prompt: 'Can I reduce my monthly spending?' },
        { label: 'Monthly savings', prompt: 'How much am I saving every month?' },
      ],
    });
  }

  // 8. Budgets status & remaining allowance
  if (/\b(budget|budgets)\b/.test(q) && !/\b(reduce|cut|lower|tips|advice)\b/.test(q)) {
    const statuses = thisMonthBundle.budgetStatuses;
    if (statuses.length === 0) {
      return buildOfflineMessage(
        'You have no active budgets set up yet. Create a monthly or category budget in the Budgets tab to track remaining limits.',
        [],
        now,
        {
          followUps: [
            { label: 'Top categories', prompt: 'Where is most of my money going?' },
            { label: 'This month spending', prompt: 'How much did I spend this month?' },
          ],
        },
      );
    }

    const matchedCatForBudget = findMatchingCategory(q, ctx.categories);
    const activeBudgetsMap = new Map(
      ctx.budgets.filter((b) => b.deletedAt == null && b.isActive).map((b) => [b.id, b]),
    );
    const specificBudget = statuses.find((st) => {
      if (new RegExp(`\\b${escapeRegExp(st.name.trim())}\\b`, 'i').test(q)) return true;
      if (matchedCatForBudget) {
        const raw = activeBudgetsMap.get(st.budgetId);
        if (raw?.categoryIds.includes(matchedCatForBudget.id)) return true;
      }
      return false;
    });

    if (specificBudget) {
      const raw = activeBudgetsMap.get(specificBudget.budgetId);
      const catIdSet = new Set(raw?.categoryIds ?? []);
      const matchingTxs = getExpensesInRange(
        netTransactions,
        thisMonthRange.startIso,
        thisMonthRange.endIso,
        cur,
      ).filter((e) => catIdSet.size === 0 || (e.tx.categoryId != null && catIdSet.has(e.tx.categoryId)));

      const overMinor = specificBudget.spentMinor - specificBudget.effectiveLimitMinor;
      const dailyLeft =
        specificBudget.remainingMinor > 0
          ? Math.floor(specificBudget.remainingMinor / Math.max(1, specificBudget.daysRemaining))
          : 0;
      const statusText =
        overMinor > 0
          ? `Over limit by ${formatMoney(overMinor, specificBudget.currencyCode)}`
          : `${formatMoney(specificBudget.remainingMinor, specificBudget.currencyCode)} left (${formatMoney(dailyLeft, specificBudget.currencyCode)}/day for ${specificBudget.daysRemaining}d)`;

      return buildOfflineMessage(
        `${specificBudget.name}: ${formatMoney(specificBudget.spentMinor, specificBudget.currencyCode)} spent of ${formatMoney(specificBudget.effectiveLimitMinor, specificBudget.currencyCode)} (${formatPercentage(specificBudget.utilizationPct, 0)}).\n• Status: ${statusText}.`,
        matchingTxs.map((e) => e.tx.id),
        now,
        {
          followUps: [
            { label: 'All budgets', prompt: 'How are my budgets doing?' },
            { label: 'Reduce spending', prompt: 'Can I reduce my monthly spending?' },
          ],
        },
      );
    }

    const sorted = [...statuses].sort((a, b) => b.utilizationPct - a.utilizationPct);
    const exceeded = sorted.filter((b) => b.health === 'exceeded').length;
    const approaching = sorted.filter((b) => b.health === 'approaching').length;
    const rows = sorted.slice(0, 6).map((b) => {
      const stateLabel =
        b.health === 'exceeded'
          ? `Over by ${formatMoney(b.spentMinor - b.effectiveLimitMinor, b.currencyCode)}`
          : `${formatMoney(b.remainingMinor, b.currencyCode)} left (${b.daysRemaining}d)`;
      return `• ${b.name}: ${formatMoney(b.spentMinor, b.currencyCode)} / ${formatMoney(b.effectiveLimitMinor, b.currencyCode)} (${formatPercentage(b.utilizationPct, 0)}) — ${stateLabel}`;
    });

    const summaryLine =
      exceeded > 0
        ? `${exceeded} over limit${approaching > 0 ? `, ${approaching} approaching limit` : ''}`
        : approaching > 0
          ? `${approaching} approaching limit`
          : 'all on track';

    return buildOfflineMessage(
      `Budget Status (${statuses.length} active, ${summaryLine}):\n${rows.join('\n')}`,
      thisMonthBundle.categoryBreakdown.flatMap((c) => c.transactionIds),
      now,
      {
        followUps: [
          { label: 'Reduce spending', prompt: 'Can I reduce my monthly spending?' },
          { label: 'Top categories', prompt: 'Where is most of my money going?' },
        ],
      },
    );
  }

  // 9. Account / Wallet balances
  const matchedAccount = findMatchingAccount(q, ctx.accounts);
  const isAccountBalanceQuery =
    Boolean(matchedAccount) ||
    (/\b(account|accounts|wallet|wallets|checking|bank balance|credit card|balances?)\b/.test(q) &&
      !/\b(net worth|summarize|overview|snapshot|shared|split|owe)\b/.test(q));

  if (isAccountBalanceQuery) {
    const activeAccounts = ctx.accounts.filter((a) => a.deletedAt == null && !a.isArchived);
    if (activeAccounts.length === 0) {
      return buildOfflineMessage(
        'You have no active accounts yet. Add an account in the Accounts tab to track balances and cash flow.',
        [],
        now,
      );
    }

    if (matchedAccount) {
      const rate = resolveExchangeRate(matchedAccount.currencyCode, cur, ctx.exchangeRates);
      const baseMinor =
        matchedAccount.currencyCode.toUpperCase() === cur.toUpperCase()
          ? matchedAccount.currentBalanceMinor
          : convertMinorAmount(
              matchedAccount.currentBalanceMinor,
              matchedAccount.currencyCode,
              cur,
              rate?.rate,
            );
      const baseSuffix =
        baseMinor !== null && matchedAccount.currencyCode.toUpperCase() !== cur.toUpperCase()
          ? ` (~${formatMoney(baseMinor, cur)})`
          : '';
      const monthTxs = netTransactions.filter((tx) => {
        if (tx.deletedAt != null) return false;
        if (tx.accountId !== matchedAccount.id && tx.toAccountId !== matchedAccount.id) return false;
        const ts = new Date(tx.occurredAt).getTime();
        return (
          ts >= new Date(thisMonthRange.startIso).getTime() &&
          ts <= new Date(thisMonthRange.endIso).getTime()
        );
      });
      const creditNote =
        matchedAccount.type === 'credit_card' &&
        matchedAccount.creditLimitMinor &&
        matchedAccount.creditLimitMinor > 0 &&
        matchedAccount.currentBalanceMinor < 0
          ? `\n• Credit utilization: ${formatPercentage((Math.abs(matchedAccount.currentBalanceMinor) / matchedAccount.creditLimitMinor) * 100, 1)} of ${formatMoney(matchedAccount.creditLimitMinor, matchedAccount.currencyCode)} limit.`
          : '';

      return buildOfflineMessage(
        `${matchedAccount.name} (${matchedAccount.type.replace('_', ' ')}): ${formatMoney(matchedAccount.currentBalanceMinor, matchedAccount.currencyCode)}${baseSuffix}.${creditNote}\n• Activity in ${thisMonthRange.label}: ${monthTxs.length} transaction${monthTxs.length === 1 ? '' : 's'}.`,
        monthTxs.map((t) => t.id),
        now,
        {
          followUps: [
            { label: 'All account balances', prompt: 'What are my account balances?' },
            { label: 'Financial snapshot', prompt: 'Summarize my financial situation' },
          ],
        },
      );
    }

    const lines = [
      `Account Balances (${activeAccounts.length} active):`,
      ...activeAccounts.slice(0, 8).map(
        (acc) =>
          `• ${acc.name}: ${formatMoney(acc.currentBalanceMinor, acc.currencyCode)}`,
      ),
      `\nAvailable balance: ${formatMoney(thisMonthBundle.summary.availableBalanceMinor, cur)} · Net worth: ${formatMoney(thisMonthBundle.summary.netWorthMinor, cur)}`,
    ];

    return buildOfflineMessage(lines.join('\n'), [], now, {
      followUps: [
        { label: 'Financial snapshot', prompt: 'Summarize my financial situation' },
        { label: 'This month spending', prompt: 'How much did I spend this month?' },
      ],
    });
  }

  // 10. Savings goal timeline ("How long will it take to reach my savings goal?")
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
        iouItems: ctx.iouItems,
        includeIousInNetWorth: ctx.includeIousInNetWorth,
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

    return buildOfflineMessage(lines.join('\n'), [], now, {
      followUps: [
        { label: 'Monthly savings', prompt: 'How much am I saving every month?' },
        { label: 'Reduce spending', prompt: 'Can I reduce my monthly spending?' },
      ],
    });
  }

  // 11. How much am I saving every month?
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
        iouItems: ctx.iouItems,
        includeIousInNetWorth: ctx.includeIousInNetWorth,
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
    const monthIds = netTransactions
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

    return buildOfflineMessage(lines.join('\n\n'), monthIds, now, {
      followUps: [
        { label: 'Savings goal ETA', prompt: 'How long will it take to reach my savings goal?' },
        { label: 'Reduce spending', prompt: 'Can I reduce my monthly spending?' },
      ],
    });
  }

  // 12. Can I reduce my monthly spending?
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
      {
        followUps: [
          { label: 'Review subscriptions', prompt: 'Which subscriptions cost me the most?' },
          { label: 'Check budgets', prompt: 'How are my budgets doing?' },
        ],
      },
    );
  }

  // 13. Biggest / largest individual expenses
  if (
    /\b(biggest|largest|highest|most expensive|priciest|top)\b/.test(q) &&
    /\b(expense|expenses|purchase|purchases|charge|charges|transaction|transactions|spend|spent|item|items)\b/.test(
      q,
    ) &&
    !/\b(categor|merchant|subscription)\b/.test(q)
  ) {
    const targetRange = extractedPeriod.range;
    const periodTxs = getExpensesInRange(
      netTransactions,
      targetRange.startIso,
      targetRange.endIso,
      cur,
    );
    if (periodTxs.length === 0) {
      return buildOfflineMessage(
        `No expenses were recorded for ${targetRange.label}.`,
        [],
        now,
      );
    }
    const categoryNameById = new Map(ctx.categories.map((c) => [c.id, c.name]));
    const topFive = periodTxs.slice(0, 5);
    const totalMinor = periodTxs.reduce((s, e) => s + e.amountMinor, 0);
    const lines = topFive.map((e, idx) => {
      const cat = e.tx.categoryId ? categoryNameById.get(e.tx.categoryId) : null;
      const label = e.tx.merchant?.trim() || cat || 'Expense';
      const catSuffix = e.tx.merchant?.trim() && cat ? ` (${cat})` : '';
      return `${idx + 1}. ${label}${catSuffix} — ${formatMoney(e.amountMinor, cur)} on ${formatShortDate(e.tx.occurredAt)}`;
    });

    return buildOfflineMessage(
      `Your largest expenses in ${targetRange.label} (out of ${formatMoney(totalMinor, cur)} total):\n${lines.join('\n')}`,
      topFive.map((e) => e.tx.id),
      now,
      {
        followUps: [
          { label: 'Last month', prompt: 'What about last month?' },
          { label: 'Top categories', prompt: 'Where is most of my money going?' },
        ],
      },
    );
  }

  // 14. Weekday vs Weekend spending habits
  if (/\b(weekday|weekdays|weekend|weekends|which day|what day|day of the week|days do i spend)\b/.test(q)) {
    const default90Start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89, 0, 0, 0, 0);
    const targetRange = extractedPeriod.explicit
      ? extractedPeriod.range
      : {
          preset: 'custom' as const,
          startIso: default90Start.toISOString(),
          endIso: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString(),
          label: 'Last 90 days',
        };
    const periodTxs = getExpensesInRange(
      netTransactions,
      targetRange.startIso,
      targetRange.endIso,
      cur,
    );
    if (periodTxs.length === 0) {
      return buildOfflineMessage(
        `No expenses were found for ${targetRange.label} to analyze your day-of-week spending habits.`,
        [],
        now,
      );
    }

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const totalsByDay = new Array<number>(7).fill(0);
    const countsByDay = new Array<number>(7).fill(0);
    for (const item of periodTxs) {
      const dow = new Date(item.tx.occurredAt).getDay();
      totalsByDay[dow] += item.amountMinor;
      countsByDay[dow] += 1;
    }

    const rankedDays = dayNames
      .map((name, idx) => ({ name, idx, total: totalsByDay[idx], count: countsByDay[idx] }))
      .sort((a, b) => b.total - a.total);
    const peak = rankedDays[0];
    const weekendTotal = totalsByDay[0] + totalsByDay[6];
    const weekdayTotal = totalsByDay[1] + totalsByDay[2] + totalsByDay[3] + totalsByDay[4] + totalsByDay[5];
    const grandTotal = weekendTotal + weekdayTotal;
    const weekendShare = grandTotal > 0 ? (weekendTotal / grandTotal) * 100 : 0;

    return buildOfflineMessage(
      `Day-of-week spending habits (${targetRange.label}):\n• Highest spending day: ${peak.name} at ${formatMoney(peak.total, cur)} across ${peak.count} expense${peak.count === 1 ? '' : 's'}.\n• Weekdays (Mon–Fri): ${formatMoney(weekdayTotal, cur)} (${formatPercentage(100 - weekendShare, 0)}) · Weekends (Sat–Sun): ${formatMoney(weekendTotal, cur)} (${formatPercentage(weekendShare, 0)}).`,
      periodTxs.slice(0, 20).map((e) => e.tx.id),
      now,
      {
        followUps: [
          { label: 'Top categories', prompt: 'Where is most of my money going?' },
          { label: 'Biggest expenses', prompt: 'What were my biggest expenses this month?' },
        ],
      },
    );
  }

  // 15. Income / Earnings summary
  if (
    /\b(income|earn|earned|earning|earnings|salary|paycheck|revenue)\b/.test(q) &&
    !/\b(saving|savings|compare|snapshot|summary|overview)\b/.test(q)
  ) {
    const targetRange = extractedPeriod.range;
    const bundle = computeBundleForRange(targetRange);
    const incomeTxs = getIncomeInRange(
      netTransactions,
      targetRange.startIso,
      targetRange.endIso,
      cur,
    );

    if (bundle.summary.incomeMinor === 0) {
      return buildOfflineMessage(
        `You have no recorded income for ${targetRange.label}.`,
        [],
        now,
        {
          followUps: [
            { label: 'Last month income', prompt: 'What about last month?' },
            { label: 'This year income', prompt: 'What about this year?' },
          ],
        },
      );
    }

    const bySource = new Map<string, number>();
    const categoryNameById = new Map(ctx.categories.map((c) => [c.id, c.name]));
    for (const item of incomeTxs) {
      const cat = item.tx.categoryId ? categoryNameById.get(item.tx.categoryId) : null;
      const key = item.tx.merchant?.trim() || cat || 'Income';
      bySource.set(key, (bySource.get(key) ?? 0) + item.amountMinor);
    }
    const topSources = Array.from(bySource.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    const deltaText =
      bundle.summary.incomeDeltaPct !== null
        ? ` (${formatPercentage(bundle.summary.incomeDeltaPct, 1, true)} vs the previous period)`
        : '';

    const sourceLines = topSources.map(
      ([label, amt]) => `• ${label}: ${formatMoney(amt, cur)}`,
    );

    return buildOfflineMessage(
      `You earned ${formatMoney(bundle.summary.incomeMinor, cur)} in ${targetRange.label} across ${incomeTxs.length} entr${incomeTxs.length === 1 ? 'y' : 'ies'}${deltaText}:\n${sourceLines.join('\n')}`,
      incomeTxs.map((e) => e.tx.id),
      now,
      {
        followUps: [
          { label: 'Last month', prompt: 'What about last month?' },
          { label: 'Monthly savings', prompt: 'How much am I saving every month?' },
        ],
      },
    );
  }

  // 16. Specific Merchant lookup
  const isBroadBreakdownQuery =
    /\b(where|most of my money|top categor|breakdown|going|all categor|summarize|overview|snapshot)\b/.test(q);
  const matchedMerchant = !isBroadBreakdownQuery
    ? findMatchingMerchant(q, netTransactions)
    : null;

  if (matchedMerchant) {
    let targetRange = extractedPeriod.range;
    let merchantTxs = getExpensesInRange(
      netTransactions,
      targetRange.startIso,
      targetRange.endIso,
      cur,
    ).filter((e) => e.tx.merchant?.trim().toLowerCase() === matchedMerchant.toLowerCase());

    // If the user didn't specify a period and there are no charges this month, check all-time automatically
    if (merchantTxs.length === 0 && !extractedPeriod.explicit) {
      targetRange = {
        preset: 'custom',
        startIso: new Date(2000, 0, 1, 0, 0, 0, 0).toISOString(),
        endIso: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString(),
        label: 'All time',
      };
      merchantTxs = getExpensesInRange(
        netTransactions,
        targetRange.startIso,
        targetRange.endIso,
        cur,
      ).filter((e) => e.tx.merchant?.trim().toLowerCase() === matchedMerchant.toLowerCase());
    }

    if (merchantTxs.length === 0) {
      return buildOfflineMessage(
        `You had no expenses at ${matchedMerchant} in ${targetRange.label}.`,
        [],
        now,
        {
          followUps: [
            { label: `All time at ${matchedMerchant}`, prompt: `How much did I spend at ${matchedMerchant} all time?` },
            { label: 'Top categories', prompt: 'Where is most of my money going?' },
          ],
        },
      );
    }

    const totalMinor = merchantTxs.reduce((s, e) => s + e.amountMinor, 0);
    const avgMinor = Math.round(totalMinor / merchantTxs.length);
    const latest = [...merchantTxs].sort((a, b) =>
      b.tx.occurredAt.localeCompare(a.tx.occurredAt),
    )[0];

    return buildOfflineMessage(
      `At ${matchedMerchant} (${targetRange.label}), you spent ${formatMoney(totalMinor, cur)} across ${merchantTxs.length} visit${merchantTxs.length === 1 ? '' : 's'} (avg ${formatMoney(avgMinor, cur)}/visit; most recent on ${formatShortDate(latest.tx.occurredAt)}).`,
      merchantTxs.map((e) => e.tx.id),
      now,
      {
        followUps: [
          { label: 'Last month', prompt: 'What about last month?' },
          { label: `All time at ${matchedMerchant}`, prompt: `How much did I spend at ${matchedMerchant} all time?` },
        ],
      },
    );
  }

  // 17. Specific Category lookup
  const matchedCategory = !isBroadBreakdownQuery
    ? findMatchingCategory(q, ctx.categories)
    : null;

  if (matchedCategory) {
    const targetRange = extractedPeriod.range;
    const bundle = computeBundleForRange(targetRange);
    const item = bundle.categoryBreakdown.find((c) => c.categoryId === matchedCategory.id);

    if (!item || item.amountMinor === 0) {
      return buildOfflineMessage(
        `You had no expenses in ${matchedCategory.name} for ${targetRange.label}.`,
        [],
        now,
        {
          followUps: [
            { label: 'Last month', prompt: 'What about last month?' },
            { label: 'This year', prompt: 'What about this year?' },
          ],
        },
      );
    }

    const deltaText =
      item.deltaPct !== null
        ? ` (${formatPercentage(item.deltaPct, 1, true)} vs ${formatMoney(item.previousAmountMinor, cur)} in the previous period)`
        : '';

    const catTxs = getExpensesInRange(
      netTransactions,
      targetRange.startIso,
      targetRange.endIso,
      cur,
    ).filter((e) => e.tx.categoryId === matchedCategory.id);

    const merchantTotals = new Map<string, number>();
    for (const e of catTxs) {
      const m = e.tx.merchant?.trim();
      if (m) merchantTotals.set(m, (merchantTotals.get(m) ?? 0) + e.amountMinor);
    }
    const topMerchants = Array.from(merchantTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    const lines = [
      `You spent ${formatMoney(item.amountMinor, cur)} on ${matchedCategory.name} in ${targetRange.label} — ${formatPercentage(item.sharePct, 1)} of your spending across ${item.transactionCount} expense${item.transactionCount === 1 ? '' : 's'}${deltaText}.`,
    ];

    if (topMerchants.length > 0) {
      lines.push(
        `Top places: ${topMerchants.map(([m, amt]) => `${m} (${formatMoney(amt, cur)})`).join(', ')}.`,
      );
    }

    const coveringBudget = ctx.budgets.find(
      (b) => b.deletedAt == null && b.isActive && b.categoryIds.includes(matchedCategory.id),
    );
    if (coveringBudget && targetRange.label === thisMonthRange.label) {
      const bStatus = thisMonthBundle.budgetStatuses.find((s) => s.budgetId === coveringBudget.id);
      if (bStatus) {
        lines.push(
          bStatus.health === 'exceeded'
            ? `${bStatus.name} is over limit by ${formatMoney(bStatus.spentMinor - bStatus.effectiveLimitMinor, bStatus.currencyCode)}.`
            : `${bStatus.name} has ${formatMoney(bStatus.remainingMinor, bStatus.currencyCode)} left (${formatPercentage(bStatus.utilizationPct, 0)} used).`,
        );
      }
    }

    return buildOfflineMessage(lines.join('\n'), item.transactionIds, now, {
      followUps: [
        { label: 'Last month', prompt: 'What about last month?' },
        { label: 'This year', prompt: 'What about this year?' },
        { label: 'All categories', prompt: 'Where is most of my money going?' },
      ],
    });
  }

  // 18. Where is most of my money going? / Top categories / Merchants
  if (/\b(where|most of my money|top categor|breakdown|going|merchant|merchants|spend most)\b/.test(q)) {
    const targetRange = extractedPeriod.range;
    const bundle = extractedPeriod.explicit ? computeBundleForRange(targetRange) : thisMonthBundle;
    const { categoryBreakdown, merchants, summary } = bundle;
    if (categoryBreakdown.length === 0) {
      return buildOfflineMessage(
        `No categorized expenses were found for ${targetRange.label}.`,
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

    const followUps: AdvisorFollowUpChip[] = [
      { label: 'Last month', prompt: 'What about last month?' },
      { label: 'Biggest expenses', prompt: 'What were my biggest expenses this month?' },
    ];
    if (topCats[0]) {
      followUps.unshift({
        label: `${topCats[0].categoryName} details`,
        prompt: `How much did I spend on ${topCats[0].categoryName}?`,
      });
    }

    return buildOfflineMessage(
      `Out of ${formatMoney(summary.expenseMinor, cur)} spent in ${targetRange.label}, most of your money went to:\n${catLines.join('\n')}${merchantLine}`,
      supportingIds,
      now,
      { followUps },
    );
  }

  // 19. How much did I spend (today / yesterday / this week / last week / month / explicit month / quarter / year / all time)?
  if (/\b(how much|spend|spent|spending|expenses|total spend)\b/.test(q) || extractedPeriod.explicit) {
    const targetRange = extractedPeriod.range;
    const bundle = computeBundleForRange(targetRange);

    const periodTxs = getExpensesInRange(
      netTransactions,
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
        {
          followUps: [
            { label: 'Last month', prompt: 'What about last month?' },
            { label: 'This year', prompt: 'What about this year?' },
          ],
        },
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
      {
        followUps: [
          { label: 'Last month', prompt: 'What about last month?' },
          { label: 'Top categories', prompt: 'Where is most of my money going?' },
          { label: 'Biggest expenses', prompt: 'What were my biggest expenses this month?' },
        ],
      },
    );
  }

  // 20. Default / Financial Summary / Net Worth / Overview
  const { summary, categoryBreakdown, budgetStatuses, insights } = thisMonthBundle;
  const monthExpenseIds = getExpensesInRange(
    netTransactions,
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

  if (ctx.iouItems && ctx.iouItems.length > 0) {
    const iouTotals = computeGlobalIouSummary(ctx.iouItems, cur, ctx.exchangeRates);
    if (iouTotals.totalOpenItems > 0) {
      lines.push(
        `• Shared Balances: ${formatMoney(iouTotals.owedToMeBaseMinor, cur)} owed to you · ${formatMoney(iouTotals.iOweBaseMinor, cur)} you owe`,
      );
    }
  }

  if (invSummary && invSummary.totalBaseMinor > 0) {
    lines.push(
      `• Investments: ${formatMoney(invSummary.totalBaseMinor, cur)}${invSummary.totalGainPct !== null ? ` (${formatPercentage(invSummary.totalGainPct, 1, true)} open P&L)` : ''}`,
    );
  }

  if (insights.length > 0) {
    lines.push(`Key takeaway: ${insights[0].title} — ${insights[0].body}`);
  }

  return buildOfflineMessage(lines.join('\n'), monthExpenseIds, now, {
    followUps: [
      { label: 'Top categories', prompt: 'Where is most of my money going?' },
      { label: 'Check budgets', prompt: 'How are my budgets doing?' },
      { label: 'Compare months', prompt: "Compare this month's expenses with last month" },
    ],
  });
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
      'Advisor mode uses Cloud AI with your synced finances to reason through complex plans. Enable Cloud AI in AI Privacy settings to continue.',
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
          : 'Analyzed live from your synced finances.',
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
    history,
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
