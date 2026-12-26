/// <reference types="jest" />
import { computeAnalyticsBundle } from '@/services/analytics/engine';
import { generateOfflineInsights } from '@/services/insights/engine';
import type {
  Account,
  Budget,
  Category,
  RecurringRule,
  SavingsGoal,
  Transaction,
} from '@/types/domain';
import { getPeriodRange } from '@/utils/date';

const NOW = new Date('2026-06-18T12:00:00.000Z');
const JUNE_RANGE = getPeriodRange('month', 0, undefined, undefined, NOW);

const ACC: Account = {
  id: 'acc_1',
  name: 'Checking',
  type: 'bank',
  currencyCode: 'USD',
  openingBalanceMinor: 500_000,
  currentBalanceMinor: 500_000,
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
};

const CATS: Category[] = [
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
    id: 'cat_shop',
    name: 'Shopping',
    kind: 'expense',
    icon: 'shopping-bag',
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

function makeTx(id: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id,
    type: 'expense',
    amountMinor: 2_000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 2_000,
    accountId: 'acc_1',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_food',
    subcategoryId: null,
    merchant: 'Local Cafe',
    notes: null,
    tags: [],
    occurredAt: '2026-06-10T10:00:00.000Z',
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
    createdAt: '2026-06-10T10:00:00.000Z',
    updatedAt: '2026-06-10T10:00:00.000Z',
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

describe('Offline Financial Insights Engine', () => {
  test('never generates fake or unsupported insights on empty data', () => {
    const bundle = computeAnalyticsBundle({
      accounts: [],
      categories: CATS,
      transactions: [],
      budgets: [],
      recurringRules: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    expect(bundle.insights).toEqual([]);
  });

  test('month-end projection obeys strict >= 5 days elapsed and >= 3 expenses guard', () => {
    const day3 = new Date('2026-06-03T12:00:00.000Z');
    const day3Range = getPeriodRange('month', 0, undefined, undefined, day3);
    const threeTxs = [
      makeTx('t1', { occurredAt: '2026-06-01T10:00:00.000Z' }),
      makeTx('t2', { occurredAt: '2026-06-02T10:00:00.000Z' }),
      makeTx('t3', { occurredAt: '2026-06-03T10:00:00.000Z' }),
    ];

    const earlyBundle = computeAnalyticsBundle({
      accounts: [ACC],
      categories: CATS,
      transactions: threeTxs,
      budgets: [],
      recurringRules: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: day3Range,
      now: day3,
    });
    expect(earlyBundle.insights.some((i) => i.kind === 'projection')).toBe(false);

    // Day 18 with only 2 expenses -> still no projection
    const twoTxBundle = computeAnalyticsBundle({
      accounts: [ACC],
      categories: CATS,
      transactions: threeTxs.slice(0, 2),
      budgets: [],
      recurringRules: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });
    expect(twoTxBundle.insights.some((i) => i.kind === 'projection')).toBe(false);

    // Day 18 with 3 expenses -> emits projection explicitly tagged 'projection'
    const validBundle = computeAnalyticsBundle({
      accounts: [ACC],
      categories: CATS,
      transactions: threeTxs,
      budgets: [],
      recurringRules: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });
    const proj = validBundle.insights.find((i) => i.kind === 'projection');
    expect(proj).toBeDefined();
    expect(proj?.title.toLowerCase()).toContain('projection');
  });

  test('detects budget overrun, MoM increase, anomaly, recurring candidate, and sorts by priority', () => {
    const budget: Budget = {
      id: 'b_food',
      name: 'Food Budget',
      categoryIds: ['cat_food'],
      amountMinor: 10_000,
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
    };

    const goal: SavingsGoal = {
      id: 'g1',
      name: 'Emergency Fund',
      targetAmountMinor: 1_000_000,
      currentAmountMinor: 400_000,
      currencyCode: 'USD',
      targetDate: null,
      linkedAccountId: null,
      icon: 'shield',
      color: '#1F8A65',
      isCompleted: false,
      isArchived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1,
      deletedAt: null,
    };

    const rule: RecurringRule = {
      id: 'r1',
      title: 'iCloud+',
      type: 'expense',
      amountMinor: 999,
      currencyCode: 'USD',
      categoryId: 'cat_shop',
      accountId: 'acc_1',
      toAccountId: null,
      frequency: 'monthly',
      customIntervalDays: null,
      startDate: '2026-01-01',
      endDate: null,
      nextDueDate: '2026-07-01',
      reminderDaysBefore: 2,
      isPaused: false,
      isSubscription: true,
      notes: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1,
      deletedAt: null,
    };

    const txs: Transaction[] = [
      // Income
      makeTx('inc_jun', {
        type: 'income',
        amountMinor: 300_000,
        convertedBaseAmountMinor: 300_000,
        categoryId: null,
        merchant: 'Salary',
        occurredAt: '2026-06-01T09:00:00.000Z',
      }),
      // Prior month food spend ($50) so MoM comparison is valid
      makeTx('may_food', {
        amountMinor: 5_000,
        convertedBaseAmountMinor: 5_000,
        merchant: 'Gym Club',
        occurredAt: '2026-05-10T10:00:00.000Z',
      }),
      // Same merchant in June -> recurring candidate suggestion!
      makeTx('jun_gym', {
        amountMinor: 5_000,
        convertedBaseAmountMinor: 5_000,
        merchant: 'Gym Club',
        occurredAt: '2026-06-10T10:00:00.000Z',
      }),
      // Small expenses + 1 large anomaly (> 2.5x median)
      makeTx('jun_1', { amountMinor: 2_000, convertedBaseAmountMinor: 2_000, occurredAt: '2026-06-04T10:00:00.000Z' }),
      makeTx('jun_2', { amountMinor: 2_000, convertedBaseAmountMinor: 2_000, occurredAt: '2026-06-07T10:00:00.000Z' }),
      makeTx('jun_3', { amountMinor: 2_500, convertedBaseAmountMinor: 2_500, occurredAt: '2026-06-12T10:00:00.000Z' }),
      makeTx('jun_big', {
        categoryId: 'cat_shop',
        merchant: 'Apple Store',
        amountMinor: 30_000,
        convertedBaseAmountMinor: 30_000,
        occurredAt: '2026-06-14T10:00:00.000Z',
      }),
    ];

    const bundle = computeAnalyticsBundle({
      accounts: [ACC],
      categories: CATS,
      transactions: txs,
      budgets: [budget],
      recurringRules: [rule],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      savingsGoals: [goal],
      now: NOW,
    });

    const insights = generateOfflineInsights({
      bundle,
      transactions: txs,
      accounts: [ACC],
      categories: CATS,
      recurringRules: [rule],
      savingsGoals: [goal],
      baseCurrency: 'USD',
      now: NOW,
    });

    // Sorted descending by priority
    for (let i = 1; i < insights.length; i++) {
      expect(insights[i - 1].priority).toBeGreaterThanOrEqual(insights[i].priority);
    }

    expect(insights.some((i) => i.id.startsWith('budget_exceeded_'))).toBe(true);
    expect(insights.some((i) => i.id.startsWith('category_mom_cat_food'))).toBe(true);
    expect(insights.some((i) => i.id === 'anomaly_jun_big')).toBe(true);
    // Largest expense should NOT duplicate anomaly_jun_big
    expect(insights.some((i) => i.id === 'largest_expense_jun_big')).toBe(false);
    // Recurring candidate suggestion for Gym Club
    const candidate = insights.find((i) => i.id === 'recurring_candidate_gym club');
    expect(candidate?.kind).toBe('suggestion');
    // Savings goal suggestion
    expect(insights.some((i) => i.id === 'goal_pace_g1')).toBe(true);
  });

  test('detects 3-week consecutive spending decrease streak only when >= 3 weeks have data', () => {
    // June 18, 2026 is a Thursday. Current week starts Mon June 15.
    // Last 3 completed weeks: May 25-31, June 1-7, June 8-14.
    const txs: Transaction[] = [
      makeTx('w1', { amountMinor: 30_000, convertedBaseAmountMinor: 30_000, occurredAt: '2026-05-27T10:00:00.000Z' }),
      makeTx('w2', { amountMinor: 20_000, convertedBaseAmountMinor: 20_000, occurredAt: '2026-06-03T10:00:00.000Z' }),
      makeTx('w3', { amountMinor: 10_000, convertedBaseAmountMinor: 10_000, occurredAt: '2026-06-10T10:00:00.000Z' }),
    ];

    const bundle = computeAnalyticsBundle({
      accounts: [ACC],
      categories: CATS,
      transactions: txs,
      budgets: [],
      recurringRules: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    const streak = bundle.insights.find((i) => i.id === 'weekly_streak_down');
    expect(streak).toBeDefined();
    expect(streak?.severity).toBe('positive');
  });
});
