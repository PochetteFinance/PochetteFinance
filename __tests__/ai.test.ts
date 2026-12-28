/// <reference types="jest" />
import {
  answerFinancialQuestionOffline,
  askFinancialAssistant,
  buildSafeFinancialSummaryPayload,
  isCloudAiConfigured,
  SUGGESTED_ASSISTANT_PROMPTS,
  type AssistantContext,
} from '@/services/ai/assistant';
import { fetchOnlineExchangeRates } from '@/services/fx/exchangeRates';
import type {
  Account,
  Budget,
  Category,
  IouItem,
  IouPerson,
  RecurringRule,
  SavingsGoal,
  Transaction,
  Vehicle,
} from '@/types/domain';

const NOW = new Date('2026-06-18T12:00:00.000Z');

const ACCOUNTS: Account[] = [
  {
    id: 'acc_secret_iban_9988',
    name: 'Bank Checking',
    type: 'bank',
    currencyCode: 'USD',
    openingBalanceMinor: 500_000,
    currentBalanceMinor: 650_000,
    creditLimitMinor: null,
    icon: 'landmark',
    cardStyle: 'obsidian',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: 'PRIVATE ACCOUNT NOTE DO NOT SHARE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
];

const CATEGORIES: Category[] = [
  {
    id: 'cat_food',
    name: 'Food & Dining',
    kind: 'expense',
    icon: 'utensils',
    color: '#1F8A65',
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
    id: 'cat_fuel',
    name: 'Fuel',
    kind: 'expense',
    icon: 'fuel',
    color: '#2E6BC6',
    parentId: null,
    sortOrder: 1,
    isSystem: true,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
];

const VEHICLE: Vehicle = {
  id: 'veh_civic',
  name: '2022 Honda Civic',
  make: 'Honda',
  model: 'Civic',
  year: 2022,
  currentOdometerKm: 41_000,
  purchasePriceMinor: 2_200_000,
  currencyCode: 'USD',
  mileageUnit: 'km',
  nextServiceOdometerKm: 45_000,
  nextServiceDate: '2026-09-01',
  nextInsuranceDate: '2026-12-01',
  isArchived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
  version: 1,
  deletedAt: null,
};

const RULES: RecurringRule[] = [
  {
    id: 'rule_netflix',
    title: 'Netflix',
    type: 'expense',
    amountMinor: 1_599,
    currencyCode: 'USD',
    categoryId: 'cat_food',
    accountId: 'acc_secret_iban_9988',
    toAccountId: null,
    frequency: 'monthly',
    customIntervalDays: null,
    startDate: '2026-01-01',
    endDate: null,
    nextDueDate: '2026-07-01',
    reminderDaysBefore: 2,
    isPaused: false,
    isSubscription: true,
    notes: 'PRIVATE SUB NOTE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
];

const GOALS: SavingsGoal[] = [
  {
    id: 'goal_travel',
    name: 'Japan Trip',
    targetAmountMinor: 500_000,
    currentAmountMinor: 200_000,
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
  },
];

const BUDGETS: Budget[] = [
  {
    id: 'b_food',
    name: 'Food Budget',
    categoryIds: ['cat_food'],
    amountMinor: 20_000,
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
  },
];

const TRANSACTIONS: Transaction[] = [
  {
    id: 'tx_salary_jun',
    type: 'income',
    amountMinor: 300_000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 300_000,
    accountId: 'acc_secret_iban_9988',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: null,
    subcategoryId: null,
    merchant: 'Employer',
    notes: 'CONFIDENTIAL PAYROLL MEMO',
    tags: [],
    occurredAt: '2026-06-01T09:00:00.000Z',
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
    createdAt: '2026-06-01T09:00:00.000Z',
    updatedAt: '2026-06-01T09:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
  {
    id: 'tx_food_may',
    type: 'expense',
    amountMinor: 10_000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 10_000,
    accountId: 'acc_secret_iban_9988',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_food',
    subcategoryId: null,
    merchant: 'Bistro May',
    notes: 'PRIVATE DINNER NOTE',
    tags: [],
    occurredAt: '2026-05-12T12:00:00.000Z',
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
    createdAt: '2026-05-12T12:00:00.000Z',
    updatedAt: '2026-05-12T12:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
  {
    id: 'tx_food_jun',
    type: 'expense',
    amountMinor: 35_000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 35_000,
    accountId: 'acc_secret_iban_9988',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_food',
    subcategoryId: null,
    merchant: 'Em Sherif',
    notes: 'SUPER SECRET PRIVATE NOTE',
    tags: [],
    occurredAt: '2026-06-10T18:00:00.000Z',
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
    createdAt: '2026-06-10T18:00:00.000Z',
    updatedAt: '2026-06-10T18:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
  {
    id: 'tx_fuel_jun',
    type: 'expense',
    amountMinor: 5_000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 5_000,
    accountId: 'acc_secret_iban_9988',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_fuel',
    subcategoryId: null,
    merchant: 'TotalEnergies',
    notes: null,
    tags: [],
    occurredAt: '2026-06-14T11:00:00.000Z',
    recurringId: null,
    recurringOccurrenceDate: null,
    savingsGoalId: null,
    vehicleId: 'veh_civic',
    vehicleExpenseKind: 'fuel',
    fuelLiters: 45,
    fuelPricePerLiterMinor: 111,
    odometerKm: 40_800,
    isFullTank: true,
    isExcludedFromReports: false,
    createdAt: '2026-06-14T11:00:00.000Z',
    updatedAt: '2026-06-14T11:00:00.000Z',
    version: 1,
    deletedAt: null,
  },
];

const CTX: AssistantContext = {
  accounts: ACCOUNTS,
  categories: CATEGORIES,
  transactions: TRANSACTIONS,
  budgets: BUDGETS,
  recurringRules: RULES,
  savingsGoals: GOALS,
  vehicles: [VEHICLE],
  exchangeRates: [],
  baseCurrency: 'USD',
  now: NOW,
};

describe('AI Financial Assistant & Safe Proxy', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('exports suggested prompts and detects cloud endpoint configuration accurately', () => {
    expect(SUGGESTED_ASSISTANT_PROMPTS.length).toBeGreaterThanOrEqual(8);
    expect(isCloudAiConfigured(null)).toBe(false);
    expect(isCloudAiConfigured('not-a-url')).toBe(false);
    expect(isCloudAiConfigured('https://example.supabase.co/functions/v1/ai-assistant')).toBe(true);
  });

  test('buildSafeFinancialSummaryPayload strips account IDs and private notes', () => {
    const payload = buildSafeFinancialSummaryPayload(CTX);
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('acc_secret_iban_9988');
    expect(serialized).not.toContain('PRIVATE ACCOUNT NOTE');
    expect(serialized).not.toContain('SUPER SECRET PRIVATE NOTE');
    expect(serialized).not.toContain('CONFIDENTIAL PAYROLL MEMO');
    expect(payload.summary.expenseMinor).toBe(40_000);
    expect(payload.summary.incomeMinor).toBe(300_000);
  });

  test('offline engine answers all core financial questions with real calculations & supporting IDs', () => {
    const spend = answerFinancialQuestionOffline('How much did I spend this month?', CTX);
    expect(spend.source).toBe('offline_engine');
    expect(spend.content).toContain('$400.00');
    expect(spend.supportingTransactionIds).toEqual(expect.arrayContaining(['tx_food_jun', 'tx_fuel_jun']));

    const where = answerFinancialQuestionOffline('Where is most of my money going?', CTX);
    expect(where.content).toContain('Food & Dining');
    expect(where.content).toContain('$350.00');
    expect(where.supportingTransactionIds).toContain('tx_food_jun');

    const why = answerFinancialQuestionOffline('Why did my expenses increase?', CTX);
    expect(why.content).toContain('$300.00');
    expect(why.content).toContain('Food & Dining');

    const car = answerFinancialQuestionOffline('How much did I spend on my car this year?', CTX);
    expect(car.content).toContain('2022 Honda Civic');
    expect(car.content).toContain('$50.00');
    expect(car.supportingTransactionIds).toEqual(['tx_fuel_jun']);

    const saving = answerFinancialQuestionOffline('How much am I saving every month?', CTX);
    expect(saving.content).toContain('$2,600.00');

    const subs = answerFinancialQuestionOffline('Which subscriptions cost me the most?', CTX);
    expect(subs.content).toContain('Netflix');
    expect(subs.content).toContain('$15.99');

    const reduce = answerFinancialQuestionOffline('Can I reduce my monthly spending?', CTX);
    expect(reduce.content).toContain('Food Budget');

    const compare = answerFinancialQuestionOffline("Compare this month's expenses with last month", CTX);
    expect(compare.content).toContain('$400.00');
    expect(compare.content).toContain('$100.00');

    const goal = answerFinancialQuestionOffline('How long will it take to reach my savings goal?', CTX);
    expect(goal.content).toContain('Japan Trip');
    expect(goal.content).toContain('month');

    const summary = answerFinancialQuestionOffline('Summarize my financial situation', CTX);
    expect(summary.content).toContain('Net Worth');
    expect(summary.content).toContain('$6,500.00');

    const writeRefusal = answerFinancialQuestionOffline('Delete my last transaction', CTX);
    expect(writeRefusal.content.toLowerCase()).toContain('read-only');
  });

  test('askFinancialAssistant never calls cloud without consent, and falls back honestly on failure', async () => {
    const fetchMock = jest.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    // Consent not granted -> stays strictly offline
    const noConsent = await askFinancialAssistant({
      question: 'How much did I spend this month?',
      ctx: CTX,
      consentGranted: false,
      customEndpoint: 'https://proxy.example.com/ai',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(noConsent.source).toBe('offline_engine');

    // Consent granted + proxy succeeds -> returns cloud_ai with deterministic supportingTransactionIds
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ answer: 'You spent $400.00 this month.' }),
    });
    const cloudRes = await askFinancialAssistant({
      question: 'How much did I spend this month?',
      ctx: CTX,
      consentGranted: true,
      customEndpoint: 'https://proxy.example.com/ai',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sentBody = JSON.parse(
      (fetchMock.mock.calls[0][1] as { body: string }).body,
    ) as {
      responseStyle?: string;
      summary?: unknown;
      ledger?: {
        accounts?: unknown[];
        transactions?: { categoryName?: string | null; notes?: unknown }[];
        budgets?: unknown[];
        savingsGoals?: unknown[];
        vehicles?: unknown[];
        recurringRules?: unknown[];
      };
    };
    expect(sentBody.responseStyle).toBe('brief');
    expect(sentBody.summary).toBeDefined();
    expect(sentBody.ledger?.accounts?.length).toBe(1);
    expect(sentBody.ledger?.transactions?.length).toBe(4);
    expect(sentBody.ledger?.transactions?.some((t) => t.categoryName === 'Food & Dining')).toBe(true);
    expect(sentBody.ledger?.transactions?.every((t) => t.notes === undefined)).toBe(true);
    expect(sentBody.ledger?.budgets?.length).toBe(1);
    expect(sentBody.ledger?.savingsGoals?.length).toBe(1);
    expect(sentBody.ledger?.vehicles?.length).toBe(1);
    expect(sentBody.ledger?.recurringRules?.length).toBe(1);
    expect(cloudRes.source).toBe('cloud_ai');
    expect(cloudRes.content).toBe('You spent $400.00 this month.');
    expect(cloudRes.supportingTransactionIds).toContain('tx_food_jun');

    // Network failure -> graceful fallback to offline engine with honest disclaimer
    fetchMock.mockRejectedValueOnce(new Error('Network down'));
    const fallbackRes = await askFinancialAssistant({
      question: 'How much did I spend this month?',
      ctx: CTX,
      consentGranted: true,
      customEndpoint: 'https://proxy.example.com/ai',
    });
    expect(fallbackRes.source).toBe('offline_engine');
    expect(fallbackRes.content).toContain('$400.00');
    expect(fallbackRes.disclaimer?.toLowerCase()).toContain('unreachable');
  });

  test('fetchOnlineExchangeRates returns parsed rates or fails safely offline without fake rates', async () => {
    const fetchMock = jest.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        time_last_update_utc: 'Thu, 18 Jun 2026 00:00:01 +0000',
        rates: { EUR: 0.92, LBP: 89500, BAD: -5 },
      }),
    });

    const okRes = await fetchOnlineExchangeRates('USD');
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.rates.EUR).toBe(0.92);
      expect(okRes.rates.LBP).toBe(89500);
      expect(okRes.rates.BAD).toBeUndefined();
      expect(okRes.rateDate).toBe('2026-06-18');
    }

    fetchMock.mockRejectedValueOnce(new Error('Offline'));
    const failRes = await fetchOnlineExchangeRates('USD');
    expect(failRes.ok).toBe(false);
  });

  test('offline engine handles typo tolerance, specific category/merchant, budgets, accounts, income, biggest expenses, weekday habits, and explicit months', () => {
    // Typo tolerance
    const typoFood = answerFinancialQuestionOffline('How much spnding on food?', CTX);
    expect(typoFood.content).toContain('Food & Dining');
    expect(typoFood.content).toContain('$350.00');
    expect(typoFood.followUps?.length).toBeGreaterThan(0);

    const typoSubs = answerFinancialQuestionOffline('Which subscritpions cost the most?', CTX);
    expect(typoSubs.content).toContain('Netflix');
    expect(typoSubs.content).toContain('$15.99');

    // Category synonym ("restaurants" -> Food & Dining)
    const synFood = answerFinancialQuestionOffline('How much did I spend on restaurants?', CTX);
    expect(synFood.content).toContain('Food & Dining');
    expect(synFood.content).toContain('$350.00');

    // Specific merchant lookup
    const merchant = answerFinancialQuestionOffline('How much did I spend at Em Sherif?', CTX);
    expect(merchant.content).toContain('Em Sherif');
    expect(merchant.content).toContain('$350.00');
    expect(merchant.supportingTransactionIds).toEqual(['tx_food_jun']);

    // Budgets
    const budgets = answerFinancialQuestionOffline('How are my budgets doing?', CTX);
    expect(budgets.content).toContain('Food Budget');
    expect(budgets.content).toContain('$350.00');

    const foodBudget = answerFinancialQuestionOffline('How is my Food Budget?', CTX);
    expect(foodBudget.content).toContain('Food Budget');
    expect(foodBudget.content).toContain('Over limit');

    // Account balances
    const accounts = answerFinancialQuestionOffline('What are my account balances?', CTX);
    expect(accounts.content).toContain('Bank Checking');
    expect(accounts.content).toContain('$6,500.00');

    const specificAcc = answerFinancialQuestionOffline('How much is in Bank Checking?', CTX);
    expect(specificAcc.content).toContain('Bank Checking');
    expect(specificAcc.content).toContain('$6,500.00');

    // Income
    const income = answerFinancialQuestionOffline('How much did I earn this month?', CTX);
    expect(income.content).toContain('$3,000.00');
    expect(income.content).toContain('Employer');
    expect(income.supportingTransactionIds).toEqual(['tx_salary_jun']);

    // Biggest expenses
    const biggest = answerFinancialQuestionOffline('What were my biggest expenses this month?', CTX);
    expect(biggest.content).toContain('Em Sherif');
    expect(biggest.content).toContain('$350.00');
    expect(biggest.supportingTransactionIds?.[0]).toBe('tx_food_jun');

    // Weekday spending habits
    const weekday = answerFinancialQuestionOffline('Which day of the week do I spend the most?', CTX);
    expect(weekday.content).toContain('Highest spending day');
    expect(weekday.content).toContain('Weekdays');

    // Explicit month ("in May")
    const maySpend = answerFinancialQuestionOffline('How much did I spend in May?', CTX);
    expect(maySpend.content).toContain('$100.00');
    expect(maySpend.supportingTransactionIds).toEqual(['tx_food_may']);
  });

  test('offline engine carries conversational follow-up context across turns', () => {
    const history = [
      { role: 'user' as const, content: 'How much did I spend on Food & Dining?' },
      { role: 'assistant' as const, content: 'You spent $350.00 on Food & Dining in June 2026.' },
    ];
    const followUp = answerFinancialQuestionOffline('What about last month?', CTX, { history });
    expect(followUp.content).toContain('Food & Dining');
    expect(followUp.content).toContain('$100.00');
    expect(followUp.supportingTransactionIds).toEqual(['tx_food_may']);
  });

  test('offline engine answers Shared & Splits queries and enforces net-share accounting parity', () => {
    const people: IouPerson[] = [
      {
        id: 'person_sam',
        name: 'Sam',
        avatarColor: '#34A87E',
        notes: null,
        isArchived: false,
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-10T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];
    const iouItems: IouItem[] = [
      {
        id: 'iou_dinner_split',
        personId: 'person_sam',
        direction: 'owed_to_me',
        originalAmountMinor: 15_000,
        remainingAmountMinor: 15_000,
        currencyCode: 'USD',
        sourceTransactionId: 'tx_food_jun',
        note: 'Em Sherif dinner split',
        occurredAt: '2026-06-10T18:00:00.000Z',
        status: 'open',
        createdAt: '2026-06-10T18:00:00.000Z',
        updatedAt: '2026-06-10T18:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];
    const splitCtx: AssistantContext = {
      ...CTX,
      iouPeople: people,
      iouItems,
      includeIousInNetWorth: true,
    };

    // Global shared balances
    const whoOwes = answerFinancialQuestionOffline('Who owes me money?', splitCtx);
    expect(whoOwes.content).toContain('Owed to you: $150.00');
    expect(whoOwes.content).toContain('Sam');
    expect(whoOwes.supportingTransactionIds).toContain('tx_food_jun');

    // Person-specific shared balance
    const samBalance = answerFinancialQuestionOffline('How much does Sam owe me?', splitCtx);
    expect(samBalance.content).toContain('Sam owes you $150.00');
    expect(samBalance.content).toContain('Em Sherif dinner split');

    // Net-share accounting parity: $350 dinner - $150 Sam's share = $200 personal food + $50 fuel = $250 total!
    const netSpend = answerFinancialQuestionOffline('How much did I spend this month?', splitCtx);
    expect(netSpend.content).toContain('$250.00');

    const netFood = answerFinancialQuestionOffline('How much did I spend on food?', splitCtx);
    expect(netFood.content).toContain('$200.00');
  });

  test('offline engine answers Investment Portfolio and specific holding queries', () => {
    const invCtx: AssistantContext = {
      ...CTX,
      investmentSummary: {
        totalBaseMinor: 1_250_000,
        binanceBaseMinor: 250_000,
        manualBaseMinor: 1_000_000,
        totalGainBaseMinor: 150_000,
        totalGainPct: 13.6,
        holdings: [
          {
            name: 'Bitcoin',
            symbol: 'BTC',
            assetClass: 'Crypto',
            quantity: 0.12,
            valueBaseMinor: 1_000_000,
            gainBaseMinor: 150_000,
            gainPct: 17.6,
            source: 'manual',
          },
          {
            name: 'Ethereum',
            symbol: 'ETH',
            assetClass: 'Crypto',
            quantity: 0.8,
            valueBaseMinor: 250_000,
            gainBaseMinor: null,
            gainPct: null,
            source: 'binance',
          },
        ],
        allocation: [{ label: 'Crypto', valueBaseMinor: 1_250_000, sharePct: 100 }],
      },
    };

    const portfolio = answerFinancialQuestionOffline('How is my investment portfolio doing?', invCtx);
    expect(portfolio.content).toContain('$12,500.00');
    expect(portfolio.content).toContain('Bitcoin (BTC)');
    expect(portfolio.content).toContain('+$1,500.00');

    const btc = answerFinancialQuestionOffline('How much BTC do I have?', invCtx);
    expect(btc.content).toContain('Bitcoin (BTC)');
    expect(btc.content).toContain('0.12 BTC');
    expect(btc.content).toContain('$10,000.00');
  });
});
