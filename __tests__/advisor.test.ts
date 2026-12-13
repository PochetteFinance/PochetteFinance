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

function makeBudget(overrides: Partial<Budget> & Pick<Budget, 'id' | 'name' | 'categoryId' | 'amountMinor'>): Budget {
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
      makeBudget({ id: 'b_overall', name: 'Monthly Budget', categoryId: null, amountMinor: 45_000 }),
      makeBudget({ id: 'b_shop', name: 'Shopping Budget', categoryId: 'cat_shopping', amountMinor: 20_000 }),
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
      makeBudget({ id: 'b_overall', name: 'Monthly Budget', categoryId: null, amountMinor: 250_000 }),
      makeBudget({ id: 'b_food', name: 'Food Budget', categoryId: 'cat_food', amountMinor: 40_000 }),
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

  it('STRICT OFFLINE GUARANTEE: never calls cloud proxy for advisor queries or advisorMode even when Cloud AI is enabled', async () => {
    const originalFetch = globalThis.fetch;
    const fetchSpy = jest.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      const ctx = buildTightBudgetContext();

      // Auto-detected advisor query with Cloud AI enabled
      const autoReply = await askFinancialAssistant({
        question: 'Can I afford to buy an item for $200?',
        ctx,
        consentGranted: true,
        customEndpoint: 'https://example.com/ai-proxy',
      });
      expect(autoReply.source).toBe('offline_advisor');
      expect(fetchSpy).not.toHaveBeenCalled();

      // Explicit advisorMode with Cloud AI enabled
      const modeReply = await askFinancialAssistant({
        question: 'Where will I be in 3 months?',
        ctx,
        consentGranted: true,
        customEndpoint: 'https://example.com/ai-proxy',
        advisorMode: true,
      });
      expect(modeReply.source).toBe('offline_advisor');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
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
});
