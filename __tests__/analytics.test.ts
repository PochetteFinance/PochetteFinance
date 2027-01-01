/// <reference types="jest" />
import {
  spendingPatterns,
  computeAccountBalanceHistory,
  computeAnalyticsBundle,
  computeBudgetStatuses,
  computeCategoryBreakdown,
  computeMerchantBreakdown,
  computeNetWorthHistory,
  computePeriodSummary,
  computeSpendingHeatmap,
  computeVehicleAnalytics,
  computeYearlyMonthlyComparison,
  resolveSmartPeriodOffset,
} from '@/services/analytics/engine';
import type {
  Account,
  Budget,
  Category,
  ExchangeRate,
  Transaction,
  Vehicle,
} from '@/types/domain';
import { getPeriodRange, getPreviousPeriodRange } from '@/utils/date';

const NOW = new Date('2026-06-18T12:00:00.000Z');
const JUNE_RANGE = getPeriodRange('month', 0, undefined, undefined, NOW);

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc_checking',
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
    ...overrides,
  };
}

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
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
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx_1',
    type: 'expense',
    amountMinor: 5_000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 5_000,
    accountId: 'acc_checking',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_food',
    subcategoryId: null,
    merchant: 'Cafe Beirut',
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

describe('Analytics Engine — Financial Accuracy', () => {
  test('transfers and adjustments NEVER count toward income, expenses, or budgets', () => {
    const accounts = [
      makeAccount({ id: 'acc_checking', currentBalanceMinor: 400_000 }),
      makeAccount({
        id: 'acc_cc',
        name: 'Credit Card',
        type: 'credit_card',
        currentBalanceMinor: -40_000,
        creditLimitMinor: 200_000,
      }),
    ];
    const txs: Transaction[] = [
      makeTx({ id: 'inc_1', type: 'income', amountMinor: 300_000, convertedBaseAmountMinor: 300_000, categoryId: 'cat_salary' }),
      makeTx({ id: 'exp_1', type: 'expense', amountMinor: 25_000, convertedBaseAmountMinor: 25_000, categoryId: 'cat_food' }),
      // Transfer paying credit card
      makeTx({
        id: 'tr_1',
        type: 'transfer',
        amountMinor: 50_000,
        convertedBaseAmountMinor: 50_000,
        accountId: 'acc_checking',
        toAccountId: 'acc_cc',
        categoryId: null,
      }),
      // Reconciliation adjustment
      makeTx({
        id: 'adj_1',
        type: 'adjustment',
        adjustmentSign: -1,
        amountMinor: 15_000,
        convertedBaseAmountMinor: 15_000,
        categoryId: null,
      }),
      makeTx({
        id: 'adj_2',
        type: 'adjustment',
        adjustmentSign: 1,
        amountMinor: 20_000,
        convertedBaseAmountMinor: 20_000,
        categoryId: null,
      }),
    ];

    const summary = computePeriodSummary({
      accounts,
      transactions: txs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    expect(summary.incomeMinor).toBe(300_000);
    expect(summary.expenseMinor).toBe(25_000);
    expect(summary.netSavingsMinor).toBe(275_000);
    expect(summary.totalAssetsMinor).toBe(400_000);
    expect(summary.totalLiabilitiesMinor).toBe(40_000);
    expect(summary.netWorthMinor).toBe(360_000);
    expect(summary.availableBalanceMinor).toBe(400_000);

    const budget: Budget = {
      id: 'b_all',
      name: 'Monthly Cap',
      categoryIds: [],
      amountMinor: 100_000,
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

    const statuses = computeBudgetStatuses({
      budgets: [budget],
      transactions: txs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    expect(statuses[0].spentMinor).toBe(25_000);
    expect(statuses[0].remainingMinor).toBe(75_000);
    expect(statuses[0].health).toBe('healthy');
  });

  test('historical transactions preserve stored convertedBaseAmountMinor and count unconverted items explicitly', () => {
    const accounts = [
      makeAccount({ id: 'acc_usd', currencyCode: 'USD', currentBalanceMinor: 100_000 }),
      makeAccount({ id: 'acc_lbp', currencyCode: 'LBP', currentBalanceMinor: 8_950_000 }),
      makeAccount({ id: 'acc_eur', currencyCode: 'EUR', currentBalanceMinor: 50_000 }),
    ];

    // Live rate is now 90,000 LBP/USD, and EUR rate is missing!
    const rates: ExchangeRate[] = [
      {
        id: 'r1',
        fromCurrency: 'USD',
        toCurrency: 'LBP',
        rate: 90_000,
        rateDate: '2026-06-18',
        source: 'manual',
        updatedAt: '2026-06-18T00:00:00.000Z',
      },
    ];

    const txs: Transaction[] = [
      // Historical LBP tx converted at old 89,500 rate -> $10.00 (1000 cents). Must NOT be recalculated to $9.94!
      makeTx({
        id: 'tx_lbp_hist',
        amountMinor: 895_000,
        currencyCode: 'LBP',
        baseCurrencyCode: 'USD',
        exchangeRate: 1 / 89_500,
        convertedBaseAmountMinor: 1_000,
      }),
      // Foreign tx with missing exchange rate
      makeTx({
        id: 'tx_eur_unconv',
        amountMinor: 2_000,
        currencyCode: 'EUR',
        baseCurrencyCode: 'USD',
        exchangeRate: null,
        convertedBaseAmountMinor: null,
      }),
    ];

    const summary = computePeriodSummary({
      accounts,
      transactions: txs,
      exchangeRates: rates,
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    expect(summary.expenseMinor).toBe(1_000); // Historical stored value preserved!
    expect(summary.unconvertedTransactionCount).toBe(1);
    expect(summary.unconvertedAccountIds).toEqual(['acc_eur']);
    // USD 1000.00 + LBP 8,950,000 / 90,000 = $99.44 (9944 cents)
    expect(summary.netWorthMinor).toBe(100_000 + Math.round((8_950_000 * (1 / 90_000) * 100) / 1));
  });

  test('division-by-zero and empty-data return null ratios cleanly', () => {
    const summary = computePeriodSummary({
      accounts: [],
      transactions: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    expect(summary.incomeMinor).toBe(0);
    expect(summary.expenseMinor).toBe(0);
    expect(summary.savingsRatePct).toBeNull();
    expect(summary.expenseDeltaPct).toBeNull();
    expect(summary.incomeDeltaPct).toBeNull();
    expect(summary.averageDailyExpenseMinor).toBe(0);
  });

  test('budget rollover, approaching, and exceeded health calculation', () => {
    const budgets: Budget[] = [
      {
        id: 'b_roll',
        name: 'Groceries',
        categoryIds: ['cat_food'],
        amountMinor: 20_000,
        currencyCode: 'USD',
        period: 'monthly',
        startDate: null,
        endDate: null,
        rolloverEnabled: true,
        alertThresholdPct: 80,
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];

    const txs: Transaction[] = [
      // May spend: $150 of $200 => $50 rollover into June (effective limit = $250)
      makeTx({
        id: 'tx_may',
        amountMinor: 15_000,
        convertedBaseAmountMinor: 15_000,
        occurredAt: '2026-05-15T10:00:00.000Z',
      }),
      // June spend: $210 => 84% of $250 => approaching
      makeTx({
        id: 'tx_jun',
        amountMinor: 21_000,
        convertedBaseAmountMinor: 21_000,
        occurredAt: '2026-06-12T10:00:00.000Z',
      }),
    ];

    const [status] = computeBudgetStatuses({
      budgets,
      transactions: txs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    expect(status.rolloverMinor).toBe(5_000);
    expect(status.effectiveLimitMinor).toBe(25_000);
    expect(status.remainingMinor).toBe(4_000);
    expect(status.health).toBe('approaching');
    expect(status.daysRemaining).toBe(13); // June 18..June 30 inclusive
    expect(status.dailyAllowanceMinor).toBe(Math.floor(4_000 / 13));
  });

  test('account balance history & net worth history reconstruct exact trajectories', () => {
    const account = makeAccount({ id: 'acc_checking', currentBalanceMinor: 150_000 });
    const txs: Transaction[] = [
      makeTx({
        id: 'tx_a',
        type: 'income',
        amountMinor: 100_000,
        convertedBaseAmountMinor: 100_000,
        occurredAt: '2026-06-05T10:00:00.000Z',
      }),
      makeTx({
        id: 'tx_b',
        type: 'expense',
        amountMinor: 50_000,
        convertedBaseAmountMinor: 50_000,
        occurredAt: '2026-06-15T10:00:00.000Z',
      }),
    ];

    const accHistory = computeAccountBalanceHistory({
      account,
      transactions: txs,
      range: JUNE_RANGE,
      now: NOW,
    });

    const nwHistory = computeNetWorthHistory({
      accounts: [account],
      transactions: txs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });

    // Before June 5: balance was 150k + 50k - 100k = 100k
    expect(accHistory[0].valueMinor).toBe(100_000);
    // On June 10 (after +100k, before -50k): 200k
    const june10 = accHistory.find((p) => p.key === '2026-06-10');
    expect(june10?.valueMinor).toBe(200_000);
    // End of range is clamped to today (2026-06-18) and matches current balance 150k
    expect(accHistory).toHaveLength(18);
    expect(accHistory[accHistory.length - 1].key).toBe('2026-06-18');
    expect(accHistory[accHistory.length - 1].valueMinor).toBe(150_000);
    expect(nwHistory).toHaveLength(18);
    expect(nwHistory[nwHistory.length - 1].key).toBe('2026-06-18');
    expect(nwHistory[nwHistory.length - 1].valueMinor).toBe(150_000);

    // Past completed month (May 2026) retains all 31 days without truncation
    const mayRange = getPeriodRange('month', -1, undefined, undefined, NOW);
    const mayNw = computeNetWorthHistory({
      accounts: [account],
      transactions: txs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: mayRange,
      now: NOW,
    });
    expect(mayNw).toHaveLength(31);
    expect(mayNw[mayNw.length - 1].key).toBe('2026-05-31');
  });

  test('category breakdown, merchant breakdown, heatmap, and full bundle', () => {
    const cats = [
      makeCategory({ id: 'cat_food', name: 'Food & Dining' }),
      makeCategory({ id: 'cat_fuel', name: 'Fuel' }),
    ];
    const txs = [
      makeTx({ id: 't1', categoryId: 'cat_food', merchant: 'Spinneys', amountMinor: 10_000, convertedBaseAmountMinor: 10_000, occurredAt: '2026-06-05T09:00:00.000Z' }),
      makeTx({ id: 't2', categoryId: 'cat_food', merchant: 'spinneys ', amountMinor: 5_000, convertedBaseAmountMinor: 5_000, occurredAt: '2026-06-12T09:00:00.000Z' }),
      makeTx({ id: 't3', categoryId: 'cat_fuel', merchant: 'TotalEnergies', amountMinor: 5_000, convertedBaseAmountMinor: 5_000, occurredAt: '2026-06-12T15:00:00.000Z' }),
    ];

    const breakdown = computeCategoryBreakdown({
      transactions: txs,
      categories: cats,
      baseCurrency: 'USD',
      range: JUNE_RANGE,
    });
    expect(breakdown).toHaveLength(2);
    expect(breakdown[0].categoryId).toBe('cat_food');
    expect(breakdown[0].sharePct).toBeCloseTo(75, 2);

    const merchants = computeMerchantBreakdown({
      transactions: txs,
      baseCurrency: 'USD',
      range: JUNE_RANGE,
    });
    expect(merchants[0].merchant).toBe('Spinneys');
    expect(merchants[0].amountMinor).toBe(15_000);
    expect(merchants[0].transactionCount).toBe(2);

    const heatmap = computeSpendingHeatmap({
      transactions: txs,
      baseCurrency: 'USD',
      range: JUNE_RANGE,
    });
    expect(heatmap).toHaveLength(30); // June has 30 days
    const june12 = heatmap.find((d) => d.dateKey === '2026-06-12');
    expect(june12?.expenseMinor).toBe(10_000);
    expect(june12?.transactionCount).toBe(2);
    expect(june12?.intensity).toBe(4);

    const bundle = computeAnalyticsBundle({
      accounts: [makeAccount()],
      categories: cats,
      transactions: txs,
      budgets: [],
      recurringRules: [],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });
    expect(bundle.dailySpending).toHaveLength(18);
    expect(bundle.dailySpending[bundle.dailySpending.length - 1].key).toBe('2026-06-18');
    expect(bundle.cumulativeSpending).toHaveLength(18);
    expect(bundle.cumulativeSpending[bundle.cumulativeSpending.length - 1].valueMinor).toBe(20_000);
    expect(bundle.incomeVsExpense).toHaveLength(6);
  });

  test('vehicle fuel efficiency computes strictly from consecutive full-tank entries', () => {
    const vehicle: Vehicle = {
      id: 'veh_1',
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

    // Case 1: Only 1 full tank -> litersPer100Km MUST be null
    const singleFill = [
      makeTx({
        id: 'f1',
        vehicleId: 'veh_1',
        vehicleExpenseKind: 'fuel',
        amountMinor: 4_000,
        convertedBaseAmountMinor: 4_000,
        fuelLiters: 40,
        odometerKm: 40_000,
        isFullTank: true,
        occurredAt: '2026-06-01T10:00:00.000Z',
      }),
    ];
    expect(computeVehicleAnalytics(vehicle, singleFill, 'USD', [], NOW).litersPer100Km).toBeNull();

    // Case 2: Partial fill breaks consecutive full-tank pair -> MUST be null
    const brokenChain = [
      ...singleFill,
      makeTx({
        id: 'f_partial',
        vehicleId: 'veh_1',
        vehicleExpenseKind: 'fuel',
        amountMinor: 1_500,
        convertedBaseAmountMinor: 1_500,
        fuelLiters: 15,
        odometerKm: 40_250,
        isFullTank: false,
        occurredAt: '2026-06-05T10:00:00.000Z',
      }),
      makeTx({
        id: 'f2',
        vehicleId: 'veh_1',
        vehicleExpenseKind: 'fuel',
        amountMinor: 3_500,
        convertedBaseAmountMinor: 3_500,
        fuelLiters: 35,
        odometerKm: 40_600,
        isFullTank: true,
        occurredAt: '2026-06-10T10:00:00.000Z',
      }),
    ];
    expect(computeVehicleAnalytics(vehicle, brokenChain, 'USD', [], NOW).litersPer100Km).toBeNull();

    // Case 3: Two consecutive full-tank fills + maintenance entry
    const validChain = [
      ...singleFill,
      makeTx({
        id: 'f_full2',
        vehicleId: 'veh_1',
        vehicleExpenseKind: 'fuel',
        amountMinor: 4_000,
        convertedBaseAmountMinor: 4_000,
        fuelLiters: 40,
        odometerKm: 40_500, // 500 km driven on 40L -> 8.0 L/100km
        isFullTank: true,
        occurredAt: '2026-06-08T10:00:00.000Z',
      }),
      makeTx({
        id: 'm_oil',
        vehicleId: 'veh_1',
        vehicleExpenseKind: 'oil_change',
        amountMinor: 6_000,
        convertedBaseAmountMinor: 6_000,
        odometerKm: 40_500,
        occurredAt: '2026-06-09T10:00:00.000Z',
      }),
    ];

    const va = computeVehicleAnalytics(vehicle, validChain, 'USD', [], NOW);
    expect(va.litersPer100Km).toBe(8);
    expect(va.fuelSpentMinor).toBe(8_000);
    expect(va.maintenanceSpentMinor).toBe(6_000);
    expect(va.totalSpentMinor).toBe(14_000);
    expect(va.totalLiters).toBe(80);
    expect(va.averageFuelPricePerLiterMinor).toBe(100);
    expect(va.costPerKmMinor).toBe(14); // 14,000 / (41,000 - 40,000)
  });
});

test('weekday means include zero days and rolling averages cross month boundaries', () => {
  const expense = (day: number, extra: Partial<Transaction> = {}) => makeTx({
    occurredAt: new Date(2026, 5, day, 10).toISOString(), type: 'expense', amountMinor: 700, ...extra,
  });
  const result = spendingPatterns([
    expense(0), expense(1), expense(2, { type: 'transfer' }), expense(3, { isExcludedFromReports: true }),
    expense(4, { deletedAt: NOW.toISOString() }), expense(5, { currencyCode: 'EUR', convertedBaseAmountMinor: null }),
    expense(9),
  ], JUNE_RANGE, 'USD', new Date(2026, 5, 8, 12));
  expect(result.weekdays[0]).toMatchObject({ days: 2, average: 350 });
  expect(result.weekdays.slice(1).every(day => !day.total)).toBe(true);
  expect(result.rolling.map(p => p.valueMinor)).toEqual([200, 200, 200, 200, 200, 200, 100, 0]);
});

test('computeCategoryBreakdown rolls up child subcategory spend into the parent category only', () => {
  const parentCat: Category = {
    id: 'cat_dining',
    name: 'Dining',
    kind: 'expense',
    icon: 'utensils',
    color: '#D97757',
    parentId: null,
    sortOrder: 1,
    isSystem: false,
    isArchived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    version: 1,
    deletedAt: null,
  };
  const childCat: Category = {
    ...parentCat,
    id: 'cat_coffee',
    name: 'Coffee',
    parentId: 'cat_dining',
    sortOrder: 2,
  };

  const txs: Transaction[] = [
    makeTx({ id: 'tx_parent', categoryId: 'cat_dining', amountMinor: 4_000, convertedBaseAmountMinor: 4_000 }),
    makeTx({ id: 'tx_child', categoryId: 'cat_coffee', amountMinor: 1_500, convertedBaseAmountMinor: 1_500 }),
  ];

  const breakdown = computeCategoryBreakdown({
    transactions: txs,
    categories: [parentCat, childCat],
    baseCurrency: 'USD',
    range: JUNE_RANGE,
  });

  expect(breakdown).toHaveLength(1);
  expect(breakdown[0].categoryId).toBe('cat_dining');
  expect(breakdown[0].categoryName).toBe('Dining');
  expect(breakdown[0].amountMinor).toBe(5_500);
  expect(breakdown[0].transactionCount).toBe(2);
  expect(breakdown[0].transactionIds).toEqual(['tx_parent', 'tx_child']);
});

test('computeYearlyMonthlyComparison returns all 12 months with expenses, income, savings, and MoM deltas', () => {
  const txs: Transaction[] = [
    // Prior-year Dec to verify January MoM baseline
    makeTx({ id: 'dec_prev_exp', type: 'expense', amountMinor: 100_000, convertedBaseAmountMinor: 100_000, occurredAt: '2025-12-15T10:00:00.000Z' }),
    makeTx({ id: 'dec_prev_inc', type: 'income', amountMinor: 200_000, convertedBaseAmountMinor: 200_000, occurredAt: '2025-12-10T10:00:00.000Z' }),
    // Jan 2026: income 250k, expense 125k => savings +125k (exp +25%, inc +25%, sav +25%)
    makeTx({ id: 'jan_inc', type: 'income', amountMinor: 250_000, convertedBaseAmountMinor: 250_000, occurredAt: '2026-01-05T10:00:00.000Z' }),
    makeTx({ id: 'jan_exp', type: 'expense', amountMinor: 125_000, convertedBaseAmountMinor: 125_000, occurredAt: '2026-01-12T10:00:00.000Z' }),
    // Feb 2026: income 100k, expense 150k => savings -50k (deficit)
    makeTx({ id: 'feb_inc', type: 'income', amountMinor: 100_000, convertedBaseAmountMinor: 100_000, occurredAt: '2026-02-05T10:00:00.000Z' }),
    makeTx({ id: 'feb_exp', type: 'expense', amountMinor: 150_000, convertedBaseAmountMinor: 150_000, occurredAt: '2026-02-14T10:00:00.000Z' }),
    // Ignored: transfer, adjustment, excluded, deleted, unconverted foreign currency
    makeTx({ id: 'ign_tr', type: 'transfer', amountMinor: 99_000, convertedBaseAmountMinor: 99_000, occurredAt: '2026-02-15T10:00:00.000Z' }),
    makeTx({ id: 'ign_adj', type: 'adjustment', amountMinor: 88_000, convertedBaseAmountMinor: 88_000, occurredAt: '2026-02-15T10:00:00.000Z' }),
    makeTx({ id: 'ign_excl', type: 'expense', amountMinor: 77_000, convertedBaseAmountMinor: 77_000, isExcludedFromReports: true, occurredAt: '2026-02-16T10:00:00.000Z' }),
    makeTx({ id: 'ign_del', type: 'expense', amountMinor: 66_000, convertedBaseAmountMinor: 66_000, deletedAt: '2026-02-17T10:00:00.000Z', occurredAt: '2026-02-16T10:00:00.000Z' }),
    makeTx({ id: 'ign_fx', type: 'expense', currencyCode: 'EUR', amountMinor: 55_000, convertedBaseAmountMinor: null, occurredAt: '2026-02-16T10:00:00.000Z' }),
  ];

  const result = computeYearlyMonthlyComparison(txs, 'USD', 2026, NOW);
  expect(result.year).toBe(2026);
  expect(result.hasAnyData).toBe(true);
  expect(result.months).toHaveLength(12);

  const jan = result.months[0];
  expect(jan.shortLabel).toBe('Jan');
  expect(jan.previousMonthLabel).toBe('Dec 2025');
  expect(jan.incomeMinor).toBe(250_000);
  expect(jan.expenseMinor).toBe(125_000);
  expect(jan.savingsMinor).toBe(125_000);
  expect(jan.expenseDeltaMinor).toBe(25_000);
  expect(jan.expenseDeltaPct).toBeCloseTo(25, 2);
  expect(jan.savingsDeltaMinor).toBe(25_000);
  expect(jan.savingsDeltaPct).toBeCloseTo(25, 2);
  expect(jan.isFuture).toBe(false);

  const feb = result.months[1];
  expect(feb.shortLabel).toBe('Feb');
  expect(feb.previousMonthLabel).toBe('Jan');
  expect(feb.incomeMinor).toBe(100_000);
  expect(feb.expenseMinor).toBe(150_000);
  expect(feb.savingsMinor).toBe(-50_000);
  expect(feb.expenseDeltaMinor).toBe(25_000);
  expect(feb.expenseDeltaPct).toBeCloseTo(20, 2);
  expect(feb.savingsDeltaMinor).toBe(-175_000);
  expect(feb.savingsDeltaPct).toBeCloseTo(-140, 2);

  // July 2026 is after NOW (June 18, 2026)
  expect(result.months[6].isFuture).toBe(true);
  expect(result.months[5].isFuture).toBe(false);
});

describe('New-year & early-period KPI rollover (Jan 2, 2027)', () => {
  const JAN2_2027 = new Date(2027, 0, 2, 12, 0, 0, 0);

  test('getPreviousPeriodRange maps Q1 2027 cleanly to full Q4 2026', () => {
    const q1 = getPeriodRange('quarter', 0, undefined, undefined, JAN2_2027);
    const q4 = getPreviousPeriodRange(q1);
    expect(q1.label).toBe('Q1 2027');
    expect(q4.label).toBe('Q4 2026');
    const q4Start = new Date(q4.startIso);
    const q4End = new Date(q4.endIso);
    expect(q4Start.getFullYear()).toBe(2026);
    expect(q4Start.getMonth()).toBe(9); // October
    expect(q4Start.getDate()).toBe(1);
    expect(q4End.getFullYear()).toBe(2026);
    expect(q4End.getMonth()).toBe(11); // December
    expect(q4End.getDate()).toBe(31);
  });

  test('resolveSmartPeriodOffset falls back to Dec 2026 / Q4 2026 / 2026 until 2027 has activity', () => {
    const decOnlyTxs: Transaction[] = [
      makeTx({
        id: 'tx_dec',
        type: 'expense',
        amountMinor: 12_000,
        convertedBaseAmountMinor: 12_000,
        occurredAt: new Date(2026, 11, 20, 10, 0, 0).toISOString(),
      }),
    ];

    expect(resolveSmartPeriodOffset(decOnlyTxs, 'month', JAN2_2027)).toBe(-1);
    expect(resolveSmartPeriodOffset(decOnlyTxs, 'quarter', JAN2_2027)).toBe(-1);
    expect(resolveSmartPeriodOffset(decOnlyTxs, 'year', JAN2_2027)).toBe(-1);
    // No data anywhere stays at 0
    expect(resolveSmartPeriodOffset([], 'month', JAN2_2027)).toBe(0);

    // Once a Jan 2027 reportable transaction exists, snaps back to 0
    const withJanTx: Transaction[] = [
      ...decOnlyTxs,
      makeTx({
        id: 'tx_jan',
        type: 'expense',
        amountMinor: 2_500,
        convertedBaseAmountMinor: 2_500,
        occurredAt: new Date(2027, 0, 2, 9, 0, 0).toISOString(),
      }),
    ];
    expect(resolveSmartPeriodOffset(withJanTx, 'month', JAN2_2027)).toBe(0);
    expect(resolveSmartPeriodOffset(withJanTx, 'quarter', JAN2_2027)).toBe(0);
    expect(resolveSmartPeriodOffset(withJanTx, 'year', JAN2_2027)).toBe(0);
  });

  test('computePeriodSummary hides -100% delta on empty ongoing period and uses pace-matched prior days when active', () => {
    const janRange = getPeriodRange('month', 0, undefined, undefined, JAN2_2027);
    const decTxs: Transaction[] = [
      // Dec 1 expense ($50) — inside 2-day pace window (Dec 1–2)
      makeTx({
        id: 'dec_early',
        type: 'expense',
        amountMinor: 5_000,
        convertedBaseAmountMinor: 5_000,
        occurredAt: new Date(2026, 11, 1, 14, 0, 0).toISOString(),
      }),
      // Dec 20 expense ($200) — outside 2-day pace window
      makeTx({
        id: 'dec_late',
        type: 'expense',
        amountMinor: 20_000,
        convertedBaseAmountMinor: 20_000,
        occurredAt: new Date(2026, 11, 20, 14, 0, 0).toISOString(),
      }),
    ];

    // Empty Jan 2027: must NOT report -100% vs prior
    const emptyJan = computePeriodSummary({
      accounts: [makeAccount()],
      transactions: decTxs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: janRange,
      now: JAN2_2027,
    });
    expect(emptyJan.expenseMinor).toBe(0);
    expect(emptyJan.expenseDeltaPct).toBeNull();
    expect(emptyJan.incomeDeltaPct).toBeNull();

    // Active Jan 2027 ($75 spent on Jan 2): compares against Dec 1–2 ($50) => +50%
    const activeJan = computePeriodSummary({
      accounts: [makeAccount()],
      transactions: [
        ...decTxs,
        makeTx({
          id: 'jan_2',
          type: 'expense',
          amountMinor: 7_500,
          convertedBaseAmountMinor: 7_500,
          occurredAt: new Date(2027, 0, 2, 10, 0, 0).toISOString(),
        }),
      ],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: janRange,
      now: JAN2_2027,
    });
    expect(activeJan.expenseMinor).toBe(7_500);
    expect(activeJan.expenseDeltaPct).toBeCloseTo(50, 2);
    expect(activeJan.incomeDeltaPct).toBeNull();

    // Completed Dec 2026 compares full Dec ($250) vs full Nov ($100) => +150%
    const decRange = getPeriodRange('month', -1, undefined, undefined, JAN2_2027);
    const completedDec = computePeriodSummary({
      accounts: [makeAccount()],
      transactions: [
        ...decTxs,
        makeTx({
          id: 'nov_15',
          type: 'expense',
          amountMinor: 10_000,
          convertedBaseAmountMinor: 10_000,
          occurredAt: new Date(2026, 10, 15, 10, 0, 0).toISOString(),
        }),
      ],
      exchangeRates: [],
      baseCurrency: 'USD',
      range: decRange,
      now: JAN2_2027,
    });
    expect(completedDec.expenseMinor).toBe(25_000);
    expect(completedDec.expenseDeltaPct).toBeCloseTo(150, 2);
  });

  test('net worth and account balance histories look back across 2026 on Jan 2, 2027 instead of collapsing to 1–2 points', () => {
    const account = makeAccount({ id: 'acc_checking', currentBalanceMinor: 200_000 });
    const txs: Transaction[] = [
      makeTx({
        id: 'dec_spend',
        type: 'expense',
        amountMinor: 50_000,
        convertedBaseAmountMinor: 50_000,
        occurredAt: new Date(2026, 11, 20, 12, 0, 0).toISOString(),
      }),
    ];

    const janMonth = getPeriodRange('month', 0, undefined, undefined, JAN2_2027);
    const monthNw = computeNetWorthHistory({
      accounts: [account],
      transactions: txs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: janMonth,
      now: JAN2_2027,
    });
    expect(monthNw).toHaveLength(30);
    expect(monthNw[0].key).toBe('2026-12-04');
    expect(monthNw[0].valueMinor).toBe(250_000); // before Dec 20 -$500 spend
    expect(monthNw[monthNw.length - 1].key).toBe('2027-01-02');
    expect(monthNw[monthNw.length - 1].valueMinor).toBe(200_000);

    const janYear = getPeriodRange('year', 0, undefined, undefined, JAN2_2027);
    const yearNw = computeNetWorthHistory({
      accounts: [account],
      transactions: txs,
      exchangeRates: [],
      baseCurrency: 'USD',
      range: janYear,
      now: JAN2_2027,
    });
    expect(yearNw).toHaveLength(12);
    expect(yearNw[0].key).toBe('2026-02');
    expect(yearNw[yearNw.length - 1].key).toBe('2027-01');

    const accYear = computeAccountBalanceHistory({
      account,
      transactions: txs,
      range: janYear,
      now: JAN2_2027,
    });
    expect(accYear).toHaveLength(12);
  });
});
