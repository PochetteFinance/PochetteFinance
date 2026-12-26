/// <reference types="jest" />
import {
  answerFinancialQuestionOffline,
  askFinancialAssistant,
  computeAdvisorBaseline,
  type AssistantContext,
} from '@/services/ai/assistant';
import type {
  Account,
  Budget,
  Category,
  ExchangeRate,
  RecurringRule,
  SavingsGoal,
  Transaction,
} from '@/types/domain';

const NOW = new Date('2026-06-15T12:00:00.000Z');

const BASE_CATEGORIES: Category[] = [
  {
    id: 'cat_food',
    name: 'Restaurants & Cafés',
    kind: 'expense',
    icon: 'utensils',
    color: '#D97757',
    parentId: null,
    sortOrder: 0,
    isSystem: true,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
  {
    id: 'cat_shopping',
    name: 'Shopping',
    kind: 'expense',
    icon: 'shopping-bag',
    color: '#9D6EB8',
    parentId: null,
    sortOrder: 1,
    isSystem: true,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
  {
    id: 'cat_fitness',
    name: 'Gym & Fitness',
    kind: 'expense',
    icon: 'dumbbell',
    color: '#3E9A7A',
    parentId: null,
    sortOrder: 2,
    isSystem: true,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
];

function makeAccount(overrides: Partial<Account> & Pick<Account, 'id' | 'name' | 'type' | 'currentBalanceMinor'>): Account {
  return {
    currencyCode: 'USD',
    openingBalanceMinor: overrides.currentBalanceMinor,
    creditLimitMinor: null,
    icon: 'landmark',
    cardStyle: 'obsidian',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeTx(
  overrides: Partial<Transaction> &
    Pick<Transaction, 'id' | 'type' | 'amountMinor' | 'accountId' | 'occurredAt'>,
): Transaction {
  return {
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: overrides.amountMinor,
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: null,
    subcategoryId: null,
    merchant: 'Merchant',
    notes: null,
    tags: [],
    recurringId: null,
    recurringOccurrenceDate: null,
    savingsGoalId: null,
    vehicleId: null,
    vehicleExpenseKind: null,
    fuelLiters: null,
    fuelPricePerLiterMinor: null,
    odometerKm: null,
    isFullTank: null,
    isExcludedFromReports: false,
    createdAt: overrides.occurredAt,
    updatedAt: overrides.occurredAt,
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeBudget(overrides: Partial<Budget> & Pick<Budget, 'id' | 'name' | 'categoryIds' | 'amountMinor'>): Budget {
  return {
    currencyCode: 'USD',
    period: 'monthly',
    startDate: null,
    endDate: null,
    rolloverEnabled: false,
    alertThresholdPct: 80,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeRule(
  overrides: Partial<RecurringRule> &
    Pick<RecurringRule, 'id' | 'title' | 'type' | 'amountMinor' | 'accountId' | 'nextDueDate'>,
): RecurringRule {
  return {
    currencyCode: 'USD',
    categoryId: null,
    toAccountId: null,
    frequency: 'monthly',
    customIntervalDays: null,
    startDate: '2026-01-01',
    endDate: null,
    reminderDaysBefore: 2,
    isPaused: false,
    isSubscription: false,
    notes: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeGoal(
  overrides: Partial<SavingsGoal> &
    Pick<SavingsGoal, 'id' | 'name' | 'targetAmountMinor' | 'currentAmountMinor'>,
): SavingsGoal {
  return {
    currencyCode: 'USD',
    targetDate: '2026-12-01',
    linkedAccountId: null,
    icon: 'plane',
    color: '#1F8A65',
    isCompleted: false,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

function buildTightBudgetContext(): AssistantContext {
  // User has $350 in checking, $2,000 in protected savings,
  // an upcoming $180 electricity/internet bill on June 22,
  // and spent $300 over the first 15 days ($20/day pace -> ~$300 more expected over next 15 days).
  // Buying a $200 item will definitely cause them to run out of cash before June 30!
  return {
    accounts: [
      makeAccount({ id: 'acc_checking', name: 'Checking', type: 'bank', currentBalanceMinor: 35_000 }),
      makeAccount({ id: 'acc_savings', name: 'Emergency Savings', type: 'savings', currentBalanceMinor: 200_000 }),
    ],
    categories: BASE_CATEGORIES,
    transactions: [
      makeTx({ id: 'tx_inc_jun', type: 'income', amountMinor: 120_000, accountId: 'acc_checking', occurredAt: '2026-06-01T09:00:00.000Z' }),
      makeTx({ id: 'tx_exp_1', type: 'expense', amountMinor: 15_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-06-05T12:00:00.000Z' }),
      makeTx({ id: 'tx_exp_2', type: 'expense', amountMinor: 15_000, accountId: 'acc_checking', categoryId: 'cat_shopping', occurredAt: '2026-06-12T15:00:00.000Z' }),
      // May history for stable monthly income/savings pace
      makeTx({ id: 'tx_inc_may', type: 'income', amountMinor: 120_000, accountId: 'acc_checking', occurredAt: '2026-05-01T09:00:00.000Z' }),
      makeTx({ id: 'tx_exp_may', type: 'expense', amountMinor: 90_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-05-15T12:00:00.000Z' }),
    ],
    budgets: [
      makeBudget({ id: 'b_overall', name: 'Monthly Budget', categoryIds: [], amountMinor: 45_000 }),
      makeBudget({ id: 'b_shop', name: 'Shopping Budget', categoryIds: ['cat_shopping'], amountMinor: 20_000 }),
    ],
    recurringRules: [
      makeRule({
        id: 'rule_utilities',
        title: 'Electricity & Internet',
        type: 'expense',
        amountMinor: 18_000,
        accountId: 'acc_checking',
        nextDueDate: '2026-06-22',
      }),
      makeRule({
        id: 'rule_netflix',
        title: 'Netflix',
        type: 'expense',
        amountMinor: 1_599,
        accountId: 'acc_checking',
        nextDueDate: '2026-07-05',
        isSubscription: true,
      }),
    ],
    savingsGoals: [
      makeGoal({ id: 'goal_trip', name: 'Summer Trip', targetAmountMinor: 150_000, currentAmountMinor: 60_000, targetDate: '2026-10-01' }),
    ],
    vehicles: [],
    exchangeRates: [],
    baseCurrency: 'USD',
    now: NOW,
  };
}

function buildHealthyContext(): AssistantContext {
  return {
    accounts: [
      makeAccount({ id: 'acc_checking', name: 'Checking', type: 'bank', currentBalanceMinor: 500_000 }),
      makeAccount({ id: 'acc_savings', name: 'Savings', type: 'savings', currentBalanceMinor: 1_000_000 }),
    ],
    categories: BASE_CATEGORIES,
    transactions: [
      makeTx({ id: 'tx_inc_jun', type: 'income', amountMinor: 450_000, accountId: 'acc_checking', occurredAt: '2026-06-01T09:00:00.000Z' }),
      makeTx({ id: 'tx_exp_jun', type: 'expense', amountMinor: 30_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-06-10T12:00:00.000Z' }),
      makeTx({ id: 'tx_inc_may', type: 'income', amountMinor: 450_000, accountId: 'acc_checking', occurredAt: '2026-05-01T09:00:00.000Z' }),
      makeTx({ id: 'tx_exp_may', type: 'expense', amountMinor: 120_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-05-14T12:00:00.000Z' }),
    ],
    budgets: [
      makeBudget({ id: 'b_overall', name: 'Monthly Budget', categoryIds: [], amountMinor: 250_000 }),
      makeBudget({ id: 'b_food', name: 'Food Budget', categoryIds: ['cat_food'], amountMinor: 40_000 }),
    ],
    recurringRules: [
      makeRule({
        id: 'rule_rent',
        title: 'Rent',
        type: 'expense',
        amountMinor: 100_000,
        accountId: 'acc_checking',
        nextDueDate: '2026-07-01',
      }),
    ],
    savingsGoals: [
      makeGoal({ id: 'goal_house', name: 'Down Payment', targetAmountMinor: 2_000_000, currentAmountMinor: 500_000, targetDate: '2027-12-01' }),
    ],
    vehicles: [],
    exchangeRates: [],
    baseCurrency: 'USD',
    now: NOW,
  };
}

describe('Offline AI Financial Advisor', () => {
  it('warns HIGH RISK when a $200 purchase will exhaust cash, exceed monthly budget, and hurt savings path', () => {
    const ctx = buildTightBudgetContext();
    const reply = answerFinancialQuestionOffline(
      'i m thinking abote buying this item for 200 dollars',
      ctx,
    );

    expect(reply.source).toBe('offline_advisor');
    expect(reply.advisorReport).toBeDefined();
    expect(reply.advisorReport!.verdict).toBe('high_risk');

    const runway = reply.advisorReport!.pillars.find((p) => p.id === 'runway');
    expect(runway?.status).toBe('danger');
    expect(runway?.headline).toMatch(/Runs out of cash/i);

    // Budget exceeded (Shopping auto-inferred from "item" or overall budget)
    const budget = reply.advisorReport!.pillars.find((p) => p.id === 'budget');
    expect(budget?.status).toBe('danger');
    expect(budget?.progressPct).toBeGreaterThan(100);

    // Names the specific upcoming bill that triggers the shortfall!
    expect(reply.advisorReport!.verdictSubtitle).toContain('Electricity & Internet');

    // Savings protected by default
    expect(runway?.detail).toContain('kept protected');
    expect(reply.advisorReport!.horizon?.length).toBe(4);
    expect(reply.advisorReport!.followUps.some((f) => /next month/i.test(f.label))).toBe(true);
  });

  it('approves SAFE when a $200 purchase fits comfortably inside runway, budget, and savings', () => {
    const ctx = buildHealthyContext();
    const reply = answerFinancialQuestionOffline('Can I afford to buy headphones for $200?', ctx);

    expect(reply.source).toBe('offline_advisor');
    expect(reply.advisorReport?.verdict).toBe('safe');
    expect(reply.advisorReport?.pillars.find((p) => p.id === 'runway')?.status).toBe('good');
    expect(reply.advisorReport?.pillars.find((p) => p.id === 'budget')?.status).toBe('good');
  });

  it('flags CAUTION when cash is plenty but purchase blows a matched category budget', () => {
    const ctx = buildHealthyContext();
    // Food budget is $400 with $300 already spent; $180 dinner exceeds Food budget ($480 > $400)
    const reply = answerFinancialQuestionOffline('Should I buy a $180 dinner tonight?', ctx);

    expect(reply.source).toBe('offline_advisor');
    expect(reply.advisorReport?.verdict).toBe('caution');
    const budget = reply.advisorReport?.pillars.find((p) => p.id === 'budget');
    expect(budget?.label).toBe('Food Budget');
    expect(budget?.status).toBe('danger');
    expect(budget?.headline).toMatch(/Exceeds Food Budget/i);
  });

  it('catches mid-month cash crunch even when paycheck arrives later in the month', () => {
    const ctx: AssistantContext = {
      ...buildTightBudgetContext(),
      accounts: [
        makeAccount({ id: 'acc_checking', name: 'Checking', type: 'bank', currentBalanceMinor: 25_000 }),
      ],
      transactions: [],
      budgets: [],
      recurringRules: [
        // $150 bill hits June 18 BEFORE the $1,000 paycheck on June 28!
        makeRule({
          id: 'rule_bill',
          title: 'Phone & Fiber',
          type: 'expense',
          amountMinor: 15_000,
          accountId: 'acc_checking',
          nextDueDate: '2026-06-18',
        }),
        makeRule({
          id: 'rule_payday',
          title: 'Salary',
          type: 'income',
          amountMinor: 100_000,
          accountId: 'acc_checking',
          nextDueDate: '2026-06-28',
        }),
      ],
    };

    // Starting $250 - $200 today = $50 -> on June 18 bill ($150) pushes balance to -$100!
    // Even though June 28 salary makes month-end balance +$900, day-by-day simulator MUST catch the June 18 shortfall!
    const reply = answerFinancialQuestionOffline('Can I buy a $200 item today?', ctx);
    expect(reply.advisorReport?.verdict).toBe('high_risk');
    const runway = reply.advisorReport?.pillars.find((p) => p.id === 'runway');
    expect(runway?.status).toBe('danger');
    expect(runway?.headline).toContain('Jun 18');
  });

  it('supports stateful follow-ups: wait until next month, split payments, dip into savings, and make room', () => {
    const ctx = buildTightBudgetContext();
    const initial = answerFinancialQuestionOffline('Can I afford $200 for headphones?', ctx);
    const scenario = initial.advisorReport!.scenario!;
    expect(initial.advisorReport?.verdict).toBe('high_risk');

    // 1. Wait until next month
    const waitReply = answerFinancialQuestionOffline('What if I wait until next month?', ctx, {
      previousScenario: scenario,
    });
    expect(waitReply.source).toBe('offline_advisor');
    expect(waitReply.advisorReport?.scenario?.delayMonths).toBe(1);
    expect(waitReply.advisorReport?.verdictSubtitle).toContain('July 2026');

    // 2. Split into 3 payments
    const splitReply = answerFinancialQuestionOffline('What if I split it into 3 payments?', ctx, {
      previousScenario: scenario,
    });
    expect(splitReply.source).toBe('offline_advisor');
    expect(splitReply.advisorReport?.scenario?.installments).toBe(3);
    expect(splitReply.advisorReport?.verdictSubtitle).toMatch(/split into 3/i);

    // 3. Dip into savings ($2,000 savings covers the cash shortfall -> no longer high_risk, upgrades to caution)
    const dipReply = answerFinancialQuestionOffline('What if I dip into savings?', ctx, {
      previousScenario: scenario,
    });
    expect(dipReply.source).toBe('offline_advisor');
    expect(dipReply.advisorReport?.scenario?.includeSavingsAccounts).toBe(true);
    expect(dipReply.advisorReport?.verdict).toBe('caution');

    // 4. How can I make room?
    const roomReply = answerFinancialQuestionOffline('How can I make room for it?', ctx, {
      previousScenario: scenario,
    });
    expect(roomReply.source).toBe('offline_advisor');
    expect(roomReply.advisorReport?.recommendations.length).toBeGreaterThan(0);
    expect(roomReply.advisorReport?.recommendations.join(' ')).toMatch(/Trim|Pause|Wait/i);
  });

  it('evaluates recurring subscriptions with monthly and yearly impact', () => {
    const ctx = buildHealthyContext();
    const reply = answerFinancialQuestionOffline(
      'Can I afford a $35/month gym membership?',
      ctx,
    );
    expect(reply.source).toBe('offline_advisor');
    expect(reply.advisorReport?.scenario?.kind).toBe('recurring');
    expect(reply.advisorReport?.verdictSubtitle).toContain('$35.00/mo');
    expect(reply.advisorReport?.verdictSubtitle).toContain('$420.00/year');
    expect(reply.advisorReport?.horizon?.length).toBe(4);
  });

  it('answers safe-to-spend, 3-month future forecast, and savings what-if queries', () => {
    const ctx = buildHealthyContext();

    const safeReply = answerFinancialQuestionOffline('How much can I safely spend this month?', ctx);
    expect(safeReply.source).toBe('offline_advisor');
    expect(safeReply.advisorReport?.scenario?.kind).toBe('safe_to_spend');
    expect(safeReply.advisorReport?.verdict).toBe('safe');

    const forecastReply = answerFinancialQuestionOffline('Forecast my next 3 months', ctx);
    expect(forecastReply.source).toBe('offline_advisor');
    expect(forecastReply.advisorReport?.scenario?.kind).toBe('forecast');
    expect(forecastReply.advisorReport?.horizon?.length).toBe(4);

    const saveReply = answerFinancialQuestionOffline('What if I save $200 more every month?', ctx);
    expect(saveReply.source).toBe('offline_advisor');
    expect(saveReply.advisorReport?.scenario?.kind).toBe('savings_what_if');
    expect(saveReply.advisorReport?.verdictTitle).toContain('$2,400.00');

    const bonusReply = answerFinancialQuestionOffline('I am getting a $500 bonus', ctx);
    expect(bonusReply.source).toBe('offline_advisor');
    expect(bonusReply.advisorReport?.scenario?.kind).toBe('income_what_if');
    expect(bonusReply.advisorReport?.verdict).toBe('safe');

    const leakReply = answerFinancialQuestionOffline('Where is my money leaking?', ctx);
    expect(leakReply.source).toBe('offline_advisor');
    expect(leakReply.advisorReport?.scenario?.kind).toBe('diagnostic');
    expect(leakReply.advisorReport?.pillars.length).toBeGreaterThan(0);
  });

  it('computes live baseline accurately for the Advisor runway banner', () => {
    const ctx = buildTightBudgetContext();
    const baseline = computeAdvisorBaseline(ctx);
    expect(baseline.spendableCashMinor).toBe(35_000);
    expect(baseline.protectedSavingsMinor).toBe(200_000);
    expect(baseline.runway.upcomingBillsMinor).toBe(18_000);
    expect(baseline.baselineHorizon.length).toBe(4);
  });

  it('handles multi-currency conversion and reports missing FX rates honestly', () => {
    const rates: ExchangeRate[] = [
      {
        id: 'fx_eur_usd',
        fromCurrency: 'EUR',
        toCurrency: 'USD',
        rate: 1.1,
        rateDate: '2026-06-15',
        source: 'manual',
        updatedAt: '2026-06-15T00:00:00.000Z',
      },
    ];
    const ctx: AssistantContext = { ...buildHealthyContext(), exchangeRates: rates };

    const eurReply = answerFinancialQuestionOffline('Can I afford a €100 jacket?', ctx);
    expect(eurReply.source).toBe('offline_advisor');
    expect(eurReply.advisorReport?.verdict).toBe('safe');
    expect(eurReply.advisorReport?.verdictSubtitle).toContain('$110.00');

    const missingFxReply = answerFinancialQuestionOffline('Can I afford 50000 JPY camera?', ctx);
    expect(missingFxReply.source).toBe('offline_advisor');
    expect(missingFxReply.content).toMatch(/no exchange rate/i);
  });

  it('Online-only Advisor mode calls Supabase ai-advisor, runs quick-sync, and never falls back to offline advisor', async () => {
    const originalFetch = globalThis.fetch;
    const originalSupaUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const fetchSpy = jest.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://demo.supabase.co';

    try {
      const ctx = buildTightBudgetContext();

      // Without Cloud AI consent -> prompts user to enable Cloud AI (never uses offline advisor)
      const noConsent = await askFinancialAssistant({
        question: 'I want to go to Italy and sell my laptop',
        ctx,
        consentGranted: false,
        advisorMode: true,
      });
      expect(noConsent.source).toBe('cloud_advisor');
      expect(noConsent.actionPrompt).toBe('enable_cloud_ai');
      expect(fetchSpy).not.toHaveBeenCalled();

      // With consent + auth token -> triggers sync and calls /functions/v1/ai-advisor with history
      const syncMock = jest.fn().mockResolvedValue(undefined);
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          answer: 'That Italy trip works if you sell your laptop for $700.',
          followUps: [{ label: 'Skip camera', prompt: 'What if I skip the camera?' }],
          report: {
            verdict: 'caution',
            verdictTitle: 'Tight but doable with laptop sale',
            verdictSubtitle: 'Net trip cost is $800 after selling your laptop.',
            currencyCode: 'USD',
            metrics: [{ label: 'NET COST', value: '$800', tone: 'warning' }],
            pillars: [
              {
                id: 'runway',
                label: 'Cash Runway',
                status: 'warning',
                headline: 'Buffer dips briefly',
                detail: 'Stays positive once laptop proceeds arrive.',
              },
            ],
            recommendations: ['Sell the laptop before booking non-refundable tickets.'],
            followUps: [],
          },
        }),
      });

      const onlineReply = await askFinancialAssistant({
        question: 'I want to go to Italy for $1500 and sell my laptop for $700',
        ctx,
        consentGranted: true,
        authToken: 'test-jwt',
        advisorMode: true,
        history: [{ role: 'user', content: 'Planning summer travel' }],
        syncBeforeAdvisor: syncMock,
      });

      expect(syncMock).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toBe('https://demo.supabase.co/functions/v1/ai-advisor');
      const sent = JSON.parse((fetchSpy.mock.calls[0][1] as { body: string }).body) as {
        question: string;
        baseCurrency: string;
        history: { role: string; content: string }[];
      };
      expect(sent.baseCurrency).toBe('USD');
      expect(sent.history).toHaveLength(1);
      expect(onlineReply.source).toBe('cloud_advisor');
      expect(onlineReply.advisorReport?.verdict).toBe('caution');
      expect(onlineReply.followUps).toHaveLength(1);

      // Network failure -> returns honest online-only error (does NOT fall back to offline_advisor)
      fetchSpy.mockRejectedValueOnce(new Error('Offline'));
      const offlineErr = await askFinancialAssistant({
        question: 'Where will I be in 3 months?',
        ctx,
        consentGranted: true,
        authToken: 'test-jwt',
        advisorMode: true,
      });
      expect(offlineErr.source).toBe('cloud_advisor');
      expect(offlineErr.advisorReport).toBeUndefined();
      expect(offlineErr.content).toMatch(/internet connection/i);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalSupaUrl === undefined) {
        delete process.env.EXPO_PUBLIC_SUPABASE_URL;
      } else {
        process.env.EXPO_PUBLIC_SUPABASE_URL = originalSupaUrl;
      }
    }
  });

  it('still refuses write/mutation commands honestly and handles empty ledgers gracefully', () => {
    const ctx = buildHealthyContext();
    const mutationReply = answerFinancialQuestionOffline('Add an expense of $200', ctx, {
      advisorMode: true,
    });
    expect(mutationReply.content).toMatch(/read-only/i);

    const emptyCtx: AssistantContext = {
      accounts: [],
      categories: [],
      transactions: [],
      budgets: [],
      recurringRules: [],
      savingsGoals: [],
      vehicles: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      now: NOW,
    };
    const emptyReply = answerFinancialQuestionOffline('Can I afford $200?', emptyCtx);
    expect(emptyReply.source).toBe('offline_advisor');
    expect(emptyReply.content).toMatch(/ledger is currently empty/i);
  });

  it('surfaces spending velocity, MoM category spikes, merchant drivers, anomalies, and savings rate in diagnostics', () => {
    const ctx: AssistantContext = {
      ...buildHealthyContext(),
      transactions: [
        // June income
        makeTx({ id: 'inc_jun', type: 'income', amountMinor: 400_000, accountId: 'acc_checking', occurredAt: '2026-06-01T09:00:00.000Z' }),
        // Repeated Starbucks visits driving merchant concentration + Food MoM spike vs May
        makeTx({ id: 'sb_1', type: 'expense', amountMinor: 12_000, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Starbucks', occurredAt: '2026-06-02T09:00:00.000Z' }),
        makeTx({ id: 'sb_2', type: 'expense', amountMinor: 12_000, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Starbucks', occurredAt: '2026-06-05T09:00:00.000Z' }),
        makeTx({ id: 'sb_3', type: 'expense', amountMinor: 12_000, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Starbucks', occurredAt: '2026-06-09T09:00:00.000Z' }),
        // Large one-off outlier in Shopping (>2.5x median & >=25% of variable spend)
        makeTx({ id: 'outlier_1', type: 'expense', amountMinor: 65_000, accountId: 'acc_checking', categoryId: 'cat_shopping', merchant: 'Apple Store', occurredAt: '2026-06-11T16:00:00.000Z' }),
        // Prior month (May) history with lower spending pace
        makeTx({ id: 'inc_may', type: 'income', amountMinor: 400_000, accountId: 'acc_checking', occurredAt: '2026-05-01T09:00:00.000Z' }),
        makeTx({ id: 'exp_may_food', type: 'expense', amountMinor: 20_000, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Bistro', occurredAt: '2026-05-10T12:00:00.000Z' }),
        makeTx({ id: 'exp_may_shop', type: 'expense', amountMinor: 15_000, accountId: 'acc_checking', categoryId: 'cat_shopping', merchant: 'Target', occurredAt: '2026-05-18T12:00:00.000Z' }),
      ],
      budgets: [
        makeBudget({ id: 'b_overall', name: 'Monthly Budget', categoryIds: [], amountMinor: 150_000 }),
      ],
    };

    const baseline = computeAdvisorBaseline(ctx);
    expect(baseline.signals.velocityDeltaPct).not.toBeNull();
    expect(baseline.signals.velocityDeltaPct!).toBeGreaterThan(50);
    expect(baseline.signals.categorySpikes.length).toBeGreaterThan(0);
    expect(baseline.signals.categorySpikes[0].categoryName).toBe('Shopping');
    expect(baseline.signals.anomalies.length).toBe(1);
    expect(baseline.signals.anomalies[0].label).toBe('Apple Store');
    expect(baseline.signals.topMerchants[0].merchant).toBe('Apple Store');
    expect(baseline.signals.budgetPaceRisks.some((b) => b.name === 'Monthly Budget')).toBe(true);
    expect(baseline.signals.projectedSavingsRatePct).not.toBeNull();

    const diag = answerFinancialQuestionOffline('Where is my money leaking?', ctx);
    expect(diag.source).toBe('offline_advisor');
    expect(diag.advisorReport).toBeDefined();
    expect(diag.advisorReport!.pillars.some((p) => p.label === 'Spending Anomaly' && p.headline.includes('Apple Store'))).toBe(true);
    expect(diag.advisorReport!.pillars.some((p) => p.label === 'Budget Pace Alert')).toBe(true);
    expect(diag.advisorReport!.metrics.some((m) => m.label === 'Savings Rate')).toBe(true);
    // Structured output: direct answer first, data-backed bullets, and concrete Next step
    expect(diag.content).toContain('• ');
    expect(diag.content).toContain('Next step:');
  });

  it('evaluates trade-in / sale offset purchases using net cash cost and confirms sale timing', () => {
    const ctx = buildHealthyContext();
    const reply = answerFinancialQuestionOffline(
      'Can I buy a $1,200 laptop if I sell my old one for $400?',
      ctx,
    );

    expect(reply.source).toBe('offline_advisor');
    expect(reply.advisorReport).toBeDefined();
    expect(reply.advisorReport!.verdict).not.toBe('high_risk');
    expect(reply.advisorReport!.verdictSubtitle).toContain('$800.00');
    expect(reply.advisorReport!.verdictSubtitle).toContain('$1,200.00 minus $400.00');
    expect(reply.advisorReport!.metrics.some((m) => m.label === 'Net Cost' && m.value === '$800.00')).toBe(true);
    expect(reply.advisorReport!.recommendations.some((r) => /Confirm the \$400\.00 sale/i.test(r))).toBe(true);
    expect(reply.content).toContain('Next step:');
  });

  it('handles 22 million Lebanese pounds (LBP) accurately and never treats LBP as USD', () => {
    const lbpRates: ExchangeRate[] = [
      {
        id: 'fx_usd_lbp',
        fromCurrency: 'USD',
        toCurrency: 'LBP',
        rate: 89500,
        rateDate: '2026-06-15',
        source: 'manual',
        updatedAt: '2026-06-15T00:00:00.000Z',
      },
    ];
    const ctxWithRate: AssistantContext = {
      ...buildHealthyContext(),
      exchangeRates: lbpRates,
    };

    // 22,000,000 LBP / 89,500 = $245.81 USD -> easily safe on $5,000 checking!
    const lbpReply = answerFinancialQuestionOffline(
      'Can I buy a phone for 22 million Lebanese pounds?',
      ctxWithRate,
    );
    expect(lbpReply.source).toBe('offline_advisor');
    expect(lbpReply.advisorReport).toBeDefined();
    expect(lbpReply.advisorReport!.verdict).toBe('safe');
    expect(lbpReply.advisorReport!.verdictSubtitle).toContain('$245.81');
    expect(lbpReply.advisorReport!.verdictSubtitle).not.toContain('$22,000,000');
    // Comfortable one-off purchase should not attach a multi-month horizon chart
    expect(lbpReply.advisorReport!.horizon).toBeUndefined();

    // "22M LL" shorthand also converts as LBP
    const llReply = answerFinancialQuestionOffline('Can I afford 22M LL for headphones?', ctxWithRate);
    expect(llReply.advisorReport?.verdict).toBe('safe');
    expect(llReply.advisorReport?.verdictSubtitle).toContain('$245.81');

    // Without an LBP exchange rate, MUST report missing FX rate honestly (never treat as $22M!)
    const noRateReply = answerFinancialQuestionOffline(
      'Can I buy a phone for 22 million Lebanese pounds?',
      buildHealthyContext(),
    );
    expect(noRateReply.source).toBe('offline_advisor');
    expect(noRateReply.advisorReport).toBeUndefined();
    expect(noRateReply.content).toMatch(/no exchange rate.*LBP/i);
  });

  it('only attaches multi-month horizon when relevant (omits on safe_to_spend and simple safe purchases)', () => {
    const ctx = buildHealthyContext();
    const safeToSpend = answerFinancialQuestionOffline('How much can I safely spend this month?', ctx);
    expect(safeToSpend.advisorReport?.horizon).toBeUndefined();

    const simpleBuy = answerFinancialQuestionOffline('Can I afford headphones for $100?', ctx);
    expect(simpleBuy.advisorReport?.horizon).toBeUndefined();

    const forecast = answerFinancialQuestionOffline('Forecast my next 3 months', ctx);
    expect(forecast.advisorReport?.horizon?.length).toBe(4);
  });

  it('handles hard questions: spending leaks, goal deadlines, salary drops, missing FX, and credit card payoff', () => {
    const ctx: AssistantContext = {
      ...buildTightBudgetContext(),
      accounts: [
        makeAccount({ id: 'acc_checking', name: 'Checking', type: 'bank', currentBalanceMinor: 140_000 }),
        makeAccount({ id: 'acc_savings', name: 'Emergency Savings', type: 'savings', currentBalanceMinor: 800_000 }),
        makeAccount({ id: 'acc_cc', name: 'Travel Visa', type: 'credit_card', currentBalanceMinor: -65_000, creditLimitMinor: 300_000 }),
      ],
      transactions: [
        makeTx({ id: 'tx_may_inc', type: 'income', amountMinor: 320_000, accountId: 'acc_checking', occurredAt: '2026-05-01T09:00:00.000Z' }),
        makeTx({ id: 'tx_may_food', type: 'expense', amountMinor: 35_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-05-10T12:00:00.000Z' }),
        makeTx({ id: 'tx_may_shop', type: 'expense', amountMinor: 18_000, accountId: 'acc_checking', categoryId: 'cat_shopping', occurredAt: '2026-05-15T12:00:00.000Z' }),
        makeTx({ id: 'tx_jun_inc', type: 'income', amountMinor: 320_000, accountId: 'acc_checking', occurredAt: '2026-06-01T09:00:00.000Z' }),
        makeTx({ id: 'tx_jun_sbx1', type: 'expense', amountMinor: 1_200, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Starbucks', occurredAt: '2026-06-02T08:00:00.000Z' }),
        makeTx({ id: 'tx_jun_sbx2', type: 'expense', amountMinor: 1_200, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Starbucks', occurredAt: '2026-06-03T08:00:00.000Z' }),
        makeTx({ id: 'tx_jun_sbx3', type: 'expense', amountMinor: 1_200, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Starbucks', occurredAt: '2026-06-04T08:00:00.000Z' }),
        makeTx({ id: 'tx_jun_bday', type: 'expense', amountMinor: 18_000, accountId: 'acc_checking', categoryId: 'cat_food', merchant: 'Birthday Dinner', occurredAt: '2026-06-11T20:00:00.000Z' }),
        makeTx({ id: 'tx_jun_shop', type: 'expense', amountMinor: 31_000, accountId: 'acc_checking', categoryId: 'cat_shopping', merchant: 'Zara', occurredAt: '2026-06-12T15:00:00.000Z' }),
      ],
      recurringRules: [
        makeRule({ id: 'r_util', title: 'Electricity & Fiber', type: 'expense', amountMinor: 22_000, accountId: 'acc_checking', nextDueDate: '2026-06-22' }),
        makeRule({ id: 'r_ins', title: 'Car Insurance', type: 'expense', amountMinor: 18_000, accountId: 'acc_checking', nextDueDate: '2026-06-25' }),
        makeRule({ id: 'r_trainer', title: 'Personal Trainer', type: 'expense', amountMinor: 5_000, accountId: 'acc_checking', frequency: 'weekly', nextDueDate: '2026-06-18' }),
      ],
      savingsGoals: [
        makeGoal({ id: 'goal_italy', name: 'Italy Trip', targetAmountMinor: 300_000, currentAmountMinor: 120_000, targetDate: '2026-10-01' }),
        makeGoal({ id: 'goal_laptop', name: 'New Laptop', targetAmountMinor: 180_000, currentAmountMinor: 60_000, targetDate: '2026-12-01' }),
      ],
    };

    // Q4: Spending leak with natural phrasing ("money actually leaking") + anomaly caught
    const leakReply = answerFinancialQuestionOffline(
      'Why did my spending jump this month and where is my money actually leaking?',
      ctx,
    );
    expect(leakReply.source).toBe('offline_advisor');
    expect(leakReply.advisorReport?.scenario?.kind).toBe('diagnostic');
    expect(leakReply.content).toContain('Shopping');

    // Q5: Goal deadline cutting plan
    const goalReply = answerFinancialQuestionOffline(
      'If I want to hit my Italy Trip goal by October 1st, how much do I need to cut every month and from where?',
      ctx,
    );
    expect(goalReply.source).toBe('offline_advisor');
    expect(goalReply.advisorReport?.scenario?.kind).toBe('goal_plan');
    expect(goalReply.content).toContain('Italy Trip');
    expect(goalReply.content).toContain('$514.29');

    // Q6: Negative income shock ("salary drops by $500 a month")
    const dropReply = answerFinancialQuestionOffline(
      'What happens to my next 3 months if my salary drops by $500 a month?',
      ctx,
    );
    expect(dropReply.source).toBe('offline_advisor');
    expect(dropReply.advisorReport?.scenario?.kind).toBe('income_what_if');
    expect(dropReply.advisorReport?.horizon?.length).toBe(4);
    expect(dropReply.content).toContain('$500.00');

    // Q7: "Can I spend €500..." with missing EUR->USD FX rate refuses conversion cleanly
    const eurReply = answerFinancialQuestionOffline(
      'Can I spend €500 on a weekend trip next month?',
      ctx,
    );
    expect(eurReply.source).toBe('offline_advisor');
    expect(eurReply.advisorReport).toBeUndefined();
    expect(eurReply.content).toMatch(/no exchange rate.*EUR/i);

    // Q8: Credit card payoff evaluation from checking
    const debtReply = answerFinancialQuestionOffline(
      'Should I pay off my $650 credit card balance from checking right now, or wait until next month?',
      ctx,
    );
    expect(debtReply.source).toBe('offline_advisor');
    expect(debtReply.advisorReport?.scenario?.kind).toBe('debt_payoff');
    expect(debtReply.content).toContain('Travel Visa');
  });

  it('keeps installment Month-0 savings pillar consistent with horizon and warns on tight runway metric', () => {
    const tight = buildTightBudgetContext();
    const installmentReply = answerFinancialQuestionOffline(
      'Can I afford a $600 flight over 3 monthly installments without touching my emergency savings?',
      tight,
    );
    expect(installmentReply.advisorReport).toBeDefined();
    const savingsPillar = installmentReply.advisorReport!.pillars.find((p) => p.id === 'savings');
    const junPoint = installmentReply.advisorReport!.horizon?.[0];
    expect(savingsPillar).toBeDefined();
    expect(junPoint).toBeDefined();
    // Month-0 net savings after 1st installment ($200) must match Jun horizon net savings
    const expectedNetStr =
      junPoint!.projectedNetSavingsMinor < 0
        ? `−$${(Math.abs(junPoint!.projectedNetSavingsMinor) / 100).toFixed(2)}`
        : `$${(junPoint!.projectedNetSavingsMinor / 100).toFixed(2)}`;
    expect(savingsPillar!.afterValue).toBe(expectedNetStr);
  });

  it('does not falsely claim spending decreased mid-month when projected pace is higher', () => {
    const ctx: AssistantContext = {
      ...buildTightBudgetContext(),
      transactions: [
        // May full month: $1,000 total
        makeTx({ id: 'tx_may_1', type: 'expense', amountMinor: 100_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-05-15T12:00:00.000Z' }),
        // June first 15 days: $900 already ($60/day -> projects to $1,800, +80% vs May!)
        makeTx({ id: 'tx_jun_1', type: 'expense', amountMinor: 90_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-06-10T12:00:00.000Z' }),
      ],
    };
    const reply = answerFinancialQuestionOffline('Why did my expenses increase?', ctx);
    expect(reply.content).not.toMatch(/actually decreased/i);
    expect(reply.content).toMatch(/projects to/i);
  });

  it('respects rescheduled recurring occurrences so moved bills do not trigger false cash crunches', () => {
    const base = buildTightBudgetContext();
    // Checking has $500; Rent $700 normally due Jun 18 (before Jun 20 paycheck of $1,000),
    // but user rescheduled Rent to Jun 25 (after paycheck).
    const ctx: AssistantContext = {
      ...base,
      accounts: [
        makeAccount({ id: 'acc_checking', name: 'Checking', type: 'bank', currentBalanceMinor: 50_000 }),
      ],
      transactions: [
        makeTx({ id: 'tx_1', type: 'expense', amountMinor: 15_000, accountId: 'acc_checking', categoryId: 'cat_food', occurredAt: '2026-06-05T12:00:00.000Z' }),
      ],
      recurringRules: [
        makeRule({ id: 'r_rent', title: 'Rent', type: 'expense', amountMinor: 70_000, accountId: 'acc_checking', nextDueDate: '2026-06-18' }),
        makeRule({ id: 'r_pay', title: 'Paycheck', type: 'income', amountMinor: 100_000, accountId: 'acc_checking', nextDueDate: '2026-06-20' }),
      ],
      recurringOccurrences: [
        {
          id: 'occ_1',
          recurringId: 'r_rent',
          dueDate: '2026-06-18',
          status: 'rescheduled',
          rescheduledTo: '2026-06-25',
          transactionId: null,
          createdAt: '2026-06-10T00:00:00.000Z',
        },
      ],
    };

    const baseline = computeAdvisorBaseline(ctx);
    expect(baseline.runway.firstNegativeDateKey).toBeNull();
    const rentEvent = baseline.runway.upcomingBills.find((b) => b.ruleId === 'r_rent');
    expect(rentEvent?.dateKey).toBe('2026-06-25');
  });

  it('accounts for lumpy yearly/quarterly renewals in future horizon and surfaces vehicle costs & renewals', () => {
    const base = buildHealthyContext();
    const ctx: AssistantContext = {
      ...base,
      accounts: [
        makeAccount({ id: 'acc_checking', name: 'Checking', type: 'bank', currentBalanceMinor: 120_000 }),
        makeAccount({ id: 'acc_savings', name: 'Savings', type: 'savings', currentBalanceMinor: 600_000 }),
        makeAccount({
          id: 'acc_cc',
          name: 'Platinum Visa',
          type: 'credit_card',
          currentBalanceMinor: -80_000,
          creditLimitMinor: 100_000,
        }),
      ],
      recurringRules: [
        ...base.recurringRules,
        makeRule({
          id: 'r_annual_ins',
          title: 'Annual Car Insurance',
          type: 'expense',
          amountMinor: 180_000, // $1,800 yearly due next month (July 10)
          frequency: 'yearly',
          accountId: 'acc_checking',
          nextDueDate: '2026-07-10',
        }),
      ],
      vehicles: [
        {
          id: 'veh_1',
          name: 'Civic Hybrid',
          make: 'Honda',
          model: 'Civic',
          year: 2024,
          currentOdometerKm: 24_000,
          purchasePriceMinor: 2_800_000,
          currencyCode: 'USD',
          mileageUnit: 'km',
          nextServiceOdometerKm: 25_000,
          nextServiceDate: '2026-07-05',
          nextInsuranceDate: '2026-07-10',
          isArchived: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-06-01T00:00:00.000Z',
          version: 1,
          deletedAt: null,
        },
      ],
      transactions: [
        ...base.transactions,
        makeTx({
          id: 'tx_fuel',
          type: 'expense',
          amountMinor: 6_500,
          accountId: 'acc_checking',
          categoryId: 'cat_food',
          merchant: 'Shell',
          vehicleId: 'veh_1',
          vehicleExpenseKind: 'fuel',
          fuelLiters: 42,
          occurredAt: '2026-06-08T10:00:00.000Z',
        }),
        makeTx({
          id: 'tx_maint',
          type: 'expense',
          amountMinor: 18_000,
          accountId: 'acc_checking',
          categoryId: 'cat_food',
          merchant: 'Honda Service',
          vehicleId: 'veh_1',
          vehicleExpenseKind: 'maintenance',
          occurredAt: '2026-05-10T10:00:00.000Z',
        }),
      ],
      goalContributions: [
        {
          id: 'gc_1',
          goalId: 'g_1',
          amountMinor: 45_000,
          currencyCode: 'USD',
          accountId: 'acc_savings',
          note: null,
          occurredAt: '2026-05-25T10:00:00.000Z',
          createdAt: '2026-05-25T10:00:00.000Z',
          updatedAt: '2026-05-25T10:00:00.000Z',
          version: 1,
          deletedAt: null,
        },
      ],
    };

    const baseline = computeAdvisorBaseline(ctx);
    expect(baseline.signals.upcomingRenewals.some((r) => r.kind === 'lumpy_bill' && r.title === 'Annual Car Insurance')).toBe(true);
    expect(baseline.signals.upcomingRenewals.some((r) => r.kind === 'vehicle_service')).toBe(true);
    expect(baseline.signals.creditAlerts).toHaveLength(1);
    expect(baseline.signals.creditAlerts[0].utilizationPct).toBe(80);
    expect(baseline.signals.emergencyFundMonths).toBeGreaterThan(0);
    expect(baseline.signals.recentGoalContributionMonthlyMinor).toBe(15_000);

    // Vehicle costs intent returns exact tracked amounts without hallucinating
    const vehicleReply = answerFinancialQuestionOffline('How much am I spending on my car?', ctx);
    expect(vehicleReply.source).toBe('offline_advisor');
    expect(vehicleReply.advisorReport?.scenario?.kind).toBe('vehicle_costs');
    expect(vehicleReply.content).toContain('Civic Hybrid');
    expect(vehicleReply.content).toContain('$245.00');

    // Financial health intent reports emergency fund, credit utilization, and upcoming renewals
    const healthReply = answerFinancialQuestionOffline('How is my financial health and emergency fund?', ctx);
    expect(healthReply.source).toBe('offline_advisor');
    expect(healthReply.advisorReport?.scenario?.kind).toBe('financial_health');
    expect(healthReply.content).toContain('Emergency Fund');
    expect(healthReply.content).toContain('Platinum Visa');

    // Forecast reflects the lumpy July insurance bill
    const forecastReply = answerFinancialQuestionOffline('Forecast my next 3 months', ctx);
    expect(forecastReply.source).toBe('offline_advisor');
    const julPoint = forecastReply.advisorReport?.horizon?.[1];
    expect(julPoint?.monthLabel).toBe('Jul');
    expect(forecastReply.advisorReport?.recommendations.some((r) => r.includes('Civic Hybrid') || r.includes('Annual Car Insurance'))).toBe(true);
  });

  it('tracks missing FX currencies transparently in assumptionNote and never silently invents rates', () => {
    const base = buildHealthyContext();
    const ctx: AssistantContext = {
      ...base,
      accounts: [
        ...base.accounts,
        makeAccount({ id: 'acc_jpy', name: 'Tokyo Cash', type: 'cash', currencyCode: 'JPY', currentBalanceMinor: 50_000 }),
      ],
    };
    const baseline = computeAdvisorBaseline(ctx);
    expect(baseline.signals.missingFxCurrencies).toContain('JPY');

    const reply = answerFinancialQuestionOffline('How much can I safely spend this month?', ctx);
    expect(reply.advisorReport?.assumptionNote).toMatch(/JPY/);
  });

  it('reports honestly when no vehicles exist instead of hallucinating car costs', () => {
    const ctx = buildHealthyContext();
    const reply = answerFinancialQuestionOffline('What are my car expenses?', ctx);
    expect(reply.source).toBe('offline_advisor');
    expect(reply.content).toMatch(/do not have any active vehicles/i);
  });
});
