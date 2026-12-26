/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

import { buildDefaultCategories, createInMemoryRepository } from '@/db/database';
import { recalculateAllAccountBalances } from '@/db/ledger';
import {
  computeAnalyticsBundle,
  computeVehicleAnalytics,
  computeYearlyMonthlyComparison,
} from '@/services/analytics/engine';
import {
  answerFinancialQuestionOffline,
  buildSafeFinancialSummaryPayload,
  computeAdvisorBaseline,
} from '@/services/ai/assistant';
import { formatRelativeDayHeader, getPeriodRange, toDateKey } from '@/utils/date';
import type {
  Account,
  Budget,
  ExchangeRate,
  RecurringRule,
  SavingsGoal,
  Transaction,
  Vehicle,
} from '@/types/domain';

describe('10,000-Transaction Scale & Performance Benchmark', () => {
  test('inserts, reconciles, filters, and aggregates 10,000 transactions accurately and rapidly', async () => {
    const db = createInMemoryRepository();
    await db.init();

    const now = Date.now();
    const categories = buildDefaultCategories();
    const expenseCatIds = categories.filter((c) => c.kind === 'expense').map((c) => c.id);

    const accounts: Account[] = [
      {
        id: 'acc_perf_1',
        name: 'Checking',
        type: 'bank',
        currencyCode: 'USD',
        openingBalanceMinor: 5_000_000,
        currentBalanceMinor: 5_000_000,
        creditLimitMinor: null,
        icon: 'landmark',
        cardStyle: 'slate',
        includeInNetWorth: true,
        isArchived: false,
        sortOrder: 0,
        notes: null,
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
      {
        id: 'acc_perf_2',
        name: 'Credit Card',
        type: 'credit_card',
        currencyCode: 'USD',
        openingBalanceMinor: 0,
        currentBalanceMinor: 0,
        creditLimitMinor: 1_000_000,
        icon: 'credit-card',
        cardStyle: 'graphite',
        includeInNetWorth: true,
        isArchived: false,
        sortOrder: 1,
        notes: null,
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];
    await db.upsertAccounts(accounts);

    const TOTAL = 10_000;
    const txs: Transaction[] = new Array(TOTAL);
    let expectedCheckingDelta = 0;
    let expectedCardDelta = 0;
    let expectedTotalExpenseMinor = 0;

    const genStart = performance.now();
    for (let i = 0; i < TOTAL; i++) {
      const isIncome = i % 25 === 0;
      const isTransfer = !isIncome && i % 20 === 0;
      const amountMinor = 500 + (i % 150) * 100;
      const occurredAt = new Date(now - i * 3_600_000).toISOString();

      if (isIncome) {
        expectedCheckingDelta += amountMinor;
        txs[i] = {
          id: `tx_perf_${i}`,
          type: 'income',
          amountMinor,
          adjustmentSign: null,
          currencyCode: 'USD',
          baseCurrencyCode: 'USD',
          exchangeRate: 1,
          convertedBaseAmountMinor: amountMinor,
          accountId: 'acc_perf_1',
          toAccountId: null,
          toAmountMinor: null,
          toCurrencyCode: null,
          categoryId: 'cat_salary',
          subcategoryId: null,
          merchant: `Employer Deposit ${i}`,
          notes: null,
          tags: ['income'],
          occurredAt,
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
          createdAt: occurredAt,
          updatedAt: occurredAt,
          version: 1,
          deletedAt: null,
        };
      } else if (isTransfer) {
        expectedCheckingDelta -= amountMinor;
        expectedCardDelta += amountMinor;
        txs[i] = {
          id: `tx_perf_${i}`,
          type: 'transfer',
          amountMinor,
          adjustmentSign: null,
          currencyCode: 'USD',
          baseCurrencyCode: 'USD',
          exchangeRate: 1,
          convertedBaseAmountMinor: amountMinor,
          accountId: 'acc_perf_1',
          toAccountId: 'acc_perf_2',
          toAmountMinor: amountMinor,
          toCurrencyCode: 'USD',
          categoryId: null,
          subcategoryId: null,
          merchant: 'Card Repayment',
          notes: null,
          tags: ['transfer'],
          occurredAt,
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
          createdAt: occurredAt,
          updatedAt: occurredAt,
          version: 1,
          deletedAt: null,
        };
      } else {
        const useCard = i % 2 === 0;
        if (useCard) expectedCardDelta -= amountMinor;
        else expectedCheckingDelta -= amountMinor;
        expectedTotalExpenseMinor += amountMinor;

        txs[i] = {
          id: `tx_perf_${i}`,
          type: 'expense',
          amountMinor,
          adjustmentSign: null,
          currencyCode: 'USD',
          baseCurrencyCode: 'USD',
          exchangeRate: 1,
          convertedBaseAmountMinor: amountMinor,
          accountId: useCard ? 'acc_perf_2' : 'acc_perf_1',
          toAccountId: null,
          toAmountMinor: null,
          toCurrencyCode: null,
          categoryId: expenseCatIds[i % expenseCatIds.length],
          subcategoryId: null,
          merchant: i % 7 === 0 ? 'Spinneys Market' : `Merchant ${i % 100}`,
          notes: i % 10 === 0 ? 'Routine purchase' : null,
          tags: i % 5 === 0 ? ['beirut'] : [],
          occurredAt,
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
          createdAt: occurredAt,
          updatedAt: occurredAt,
          version: 1,
          deletedAt: null,
        };
      }
    }

    const reconciled = recalculateAllAccountBalances(accounts, txs);
    await db.saveTransactionsBulkWithBalances(txs, reconciled);
    const insertMs = performance.now() - genStart;

    // Verify exact integer balances across 10,000 transactions
    const snapshot = await db.loadActiveSnapshot();
    expect(snapshot.transactions).toHaveLength(TOTAL);
    const checking = snapshot.accounts.find((a) => a.id === 'acc_perf_1')!;
    const card = snapshot.accounts.find((a) => a.id === 'acc_perf_2')!;
    expect(checking.currentBalanceMinor).toBe(5_000_000 + expectedCheckingDelta);
    expect(card.currentBalanceMinor).toBe(expectedCardDelta);

    // Filtered query + aggregation benchmark
    const queryStart = performance.now();
    const spinneys = await db.queryTransactions({
      search: 'spinneys',
      types: ['expense'],
      sortBy: 'amount_desc',
    });
    const expensesOnly = await db.queryTransactions({ types: ['expense'] });
    const summedExpenses = expensesOnly.reduce((acc, t) => acc + t.amountMinor, 0);
    const queryMs = performance.now() - queryStart;

    expect(spinneys.length).toBeGreaterThan(1000);
    expect(summedExpenses).toBe(expectedTotalExpenseMinor);
    // Performance assertions: 10,000 inserts + queries should complete comfortably fast
    expect(insertMs).toBeLessThan(3_000);
    expect(queryMs).toBeLessThan(1_000);
  });
});

describe('3,000-Transaction Real-World Multi-Currency Stress Test', () => {
  test('benchmarks Insights, Activity grouping, Vehicle analytics, Advisor, and Offline AI', () => {
    const refNow = new Date('2026-06-15T12:00:00.000Z');
    const categories = buildDefaultCategories();
    const expenseCatIds = categories.filter((c) => c.kind === 'expense').map((c) => c.id);
    const incomeCatIds = categories.filter((c) => c.kind === 'income').map((c) => c.id);

    const accounts: Account[] = [
      {
        id: 'acc_usd',
        name: 'Main Checking',
        type: 'bank',
        currencyCode: 'USD',
        openingBalanceMinor: 1_200_000,
        currentBalanceMinor: 1_200_000,
        creditLimitMinor: null,
        icon: 'landmark',
        cardStyle: 'obsidian',
        includeInNetWorth: true,
        isArchived: false,
        sortOrder: 0,
        notes: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
      {
        id: 'acc_eur',
        name: 'Euro Travel',
        type: 'debit',
        currencyCode: 'EUR',
        openingBalanceMinor: 350_000,
        currentBalanceMinor: 350_000,
        creditLimitMinor: null,
        icon: 'credit-card',
        cardStyle: 'slate',
        includeInNetWorth: true,
        isArchived: false,
        sortOrder: 1,
        notes: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
      {
        id: 'acc_lbp',
        name: 'Cash Wallet',
        type: 'cash',
        currencyCode: 'LBP',
        openingBalanceMinor: 45_000_000,
        currentBalanceMinor: 45_000_000,
        creditLimitMinor: null,
        icon: 'wallet',
        cardStyle: 'bronze',
        includeInNetWorth: true,
        isArchived: false,
        sortOrder: 2,
        notes: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
      {
        id: 'acc_sav',
        name: 'Emergency Fund',
        type: 'savings',
        currencyCode: 'USD',
        openingBalanceMinor: 2_500_000,
        currentBalanceMinor: 2_500_000,
        creditLimitMinor: null,
        icon: 'piggy-bank',
        cardStyle: 'graphite',
        includeInNetWorth: true,
        isArchived: false,
        sortOrder: 3,
        notes: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];

    const exchangeRates: ExchangeRate[] = [
      {
        id: 'fx_eur_usd',
        fromCurrency: 'EUR',
        toCurrency: 'USD',
        rate: 1.09,
        rateDate: '2026-06-15',
        source: 'manual',
        updatedAt: '2026-06-15T00:00:00.000Z',
        deletedAt: null,
      },
      {
        id: 'fx_usd_lbp',
        fromCurrency: 'USD',
        toCurrency: 'LBP',
        rate: 89_500,
        rateDate: '2026-06-15',
        source: 'manual',
        updatedAt: '2026-06-15T00:00:00.000Z',
        deletedAt: null,
      },
    ];

    const vehicles: Vehicle[] = [
      {
        id: 'veh_1',
        name: 'Daily Sedan',
        make: 'Toyota',
        model: 'Camry',
        year: 2022,
        currentOdometerKm: 48_200,
        purchasePriceMinor: 2_200_000,
        currencyCode: 'USD',
        mileageUnit: 'km',
        nextServiceDate: '2026-08-01',
        nextServiceOdometerKm: 55_000,
        nextInsuranceDate: '2026-11-01',
        isArchived: false,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];

    const budgets: Budget[] = expenseCatIds.slice(0, 6).map((catId, idx) => ({
      id: `bud_${idx}`,
      name: `Budget ${idx + 1}`,
      categoryIds: [catId],
      amountMinor: 40_000 + idx * 15_000,
      currencyCode: 'USD',
      period: 'monthly',
      startDate: '2026-01-01',
      endDate: null,
      rolloverEnabled: idx % 2 === 0,
      alertThresholdPct: 80,
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1,
      deletedAt: null,
    }));

    const recurringRules: RecurringRule[] = [
      {
        id: 'rec_rent',
        title: 'Apartment Rent',
        type: 'expense',
        amountMinor: 110_000,
        currencyCode: 'USD',
        accountId: 'acc_usd',
        toAccountId: null,
        categoryId: expenseCatIds[0],
        notes: null,
        frequency: 'monthly',
        customIntervalDays: null,
        startDate: '2024-01-01',
        nextDueDate: '2026-07-01',
        endDate: null,
        reminderDaysBefore: 3,
        isPaused: false,
        isSubscription: false,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
      {
        id: 'rec_salary',
        title: 'Monthly Salary',
        type: 'income',
        amountMinor: 450_000,
        currencyCode: 'USD',
        accountId: 'acc_usd',
        toAccountId: null,
        categoryId: incomeCatIds[0] ?? null,
        notes: null,
        frequency: 'monthly',
        customIntervalDays: null,
        startDate: '2024-01-01',
        nextDueDate: '2026-06-30',
        endDate: null,
        reminderDaysBefore: 0,
        isPaused: false,
        isSubscription: false,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];

    const savingsGoals: SavingsGoal[] = [
      {
        id: 'goal_1',
        name: 'Italy Trip',
        targetAmountMinor: 400_000,
        currentAmountMinor: 185_000,
        currencyCode: 'USD',
        targetDate: '2026-10-01',
        linkedAccountId: 'acc_sav',
        icon: 'plane',
        color: '#34C796',
        isCompleted: false,
        isArchived: false,
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];

    const TOTAL = 3_000;
    const txs: Transaction[] = new Array(TOTAL);
    const refMs = refNow.getTime();
    for (let i = 0; i < TOTAL; i++) {
      // Spread across ~730 days (2 years)
      const occurredAt = new Date(refMs - Math.floor((i * 730 * 86_400_000) / TOTAL)).toISOString();
      const isIncome = i % 30 === 0;
      const isFuel = !isIncome && i % 18 === 0;
      const currency = i % 7 === 0 ? 'EUR' : i % 11 === 0 ? 'LBP' : 'USD';
      const baseMinor = isIncome ? 320_000 : 400 + (i % 90) * 150;
      const amountMinor =
        currency === 'LBP' ? Math.round((baseMinor / 100) * 89_500) : baseMinor;
      const accountId =
        currency === 'EUR' ? 'acc_eur' : currency === 'LBP' ? 'acc_lbp' : 'acc_usd';

      txs[i] = {
        id: `tx_stress_${i}`,
        type: isIncome ? 'income' : 'expense',
        amountMinor,
        adjustmentSign: null,
        currencyCode: currency,
        baseCurrencyCode: 'USD',
        exchangeRate: currency === 'EUR' ? 1.09 : currency === 'LBP' ? 1 / 89_500 : 1,
        convertedBaseAmountMinor: baseMinor,
        accountId,
        toAccountId: null,
        toAmountMinor: null,
        toCurrencyCode: null,
        categoryId: isIncome
          ? (incomeCatIds[0] ?? null)
          : expenseCatIds[i % expenseCatIds.length],
        subcategoryId: null,
        merchant: isIncome ? 'Acme Corp' : isFuel ? 'TotalEnergies' : `Merchant ${i % 65}`,
        notes: i % 8 === 0 ? 'Stress test note' : null,
        tags: i % 4 === 0 ? ['daily', 'beirut'] : [],
        occurredAt,
        recurringId: null,
        recurringOccurrenceDate: null,
        savingsGoalId: null,
        vehicleId: isFuel ? 'veh_1' : null,
        vehicleExpenseKind: isFuel ? 'fuel' : null,
        fuelLiters: isFuel ? 42 : null,
        fuelPricePerLiterMinor: isFuel ? 120 : null,
        odometerKm: isFuel ? 48_200 - Math.floor(i / 2) : null,
        isFullTank: isFuel ? true : null,
        isExcludedFromReports: false,
        createdAt: occurredAt,
        updatedAt: occurredAt,
        version: 1,
        deletedAt: null,
      };
    }

    const reconciledAccounts = recalculateAllAccountBalances(accounts, txs);
    const monthRange = getPeriodRange('month', 0, undefined, undefined, refNow);
    const yearRange = getPeriodRange('year', 0, undefined, undefined, refNow);

    const t0 = performance.now();
    const monthBundle = computeAnalyticsBundle({
      accounts: reconciledAccounts,
      categories,
      transactions: txs,
      budgets,
      recurringRules,
      savingsGoals,
      exchangeRates,
      baseCurrency: 'USD',
      range: monthRange,
      now: refNow,
    });
    const monthBundleMs = performance.now() - t0;

    const t1 = performance.now();
    const yearBundle = computeAnalyticsBundle({
      accounts: reconciledAccounts,
      categories,
      transactions: txs,
      budgets,
      recurringRules,
      savingsGoals,
      exchangeRates,
      baseCurrency: 'USD',
      range: yearRange,
      now: refNow,
    });
    const yearBundleMs = performance.now() - t1;

    const t2 = performance.now();
    const yearlyComp = computeYearlyMonthlyComparison(txs, 'USD', 2026, refNow);
    const yearlyCompMs = performance.now() - t2;

    const t3 = performance.now();
    const vehicleStats = computeVehicleAnalytics(
      vehicles[0],
      txs,
      'USD',
      exchangeRates,
      refNow,
    );
    const vehicleMs = performance.now() - t3;

    const assistantCtx = {
      accounts: reconciledAccounts,
      categories,
      transactions: txs,
      budgets,
      recurringRules,
      savingsGoals,
      vehicles,
      exchangeRates,
      baseCurrency: 'USD',
      now: refNow,
    };

    const t4 = performance.now();
    const advisorBaseline = computeAdvisorBaseline(assistantCtx);
    const advisorBaselineMs = performance.now() - t4;

    const t5 = performance.now();
    const offlineAnswer = answerFinancialQuestionOffline(
      'Can I afford to buy a laptop for $1200?',
      assistantCtx,
    );
    const offlineAiMs = performance.now() - t5;

    const t6 = performance.now();
    const safeSummary = buildSafeFinancialSummaryPayload(assistantCtx);
    const safeSummaryMs = performance.now() - t6;

    // Activity screen grouping + sort simulation across all 3,000 rows
    const t7 = performance.now();
    const sorted = [...txs].sort((a, b) =>
      b.occurredAt > a.occurredAt ? 1 : b.occurredAt < a.occurredAt ? -1 : 0,
    );
    const grouped = new Map<string, { title: string; count: number }>();
    for (const tx of sorted) {
      const key = toDateKey(tx.occurredAt);
      const existing = grouped.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(key, { title: formatRelativeDayHeader(key, refNow), count: 1 });
      }
    }
    const activityGroupMs = performance.now() - t7;

    console.log(
      [
        `[STRESS 3,000 TXs]`,
        `monthBundle=${monthBundleMs.toFixed(1)}ms`,
        `yearBundle=${yearBundleMs.toFixed(1)}ms`,
        `yearlyComp=${yearlyCompMs.toFixed(1)}ms`,
        `vehicle=${vehicleMs.toFixed(1)}ms`,
        `advisorBaseline=${advisorBaselineMs.toFixed(1)}ms`,
        `offlineAI=${offlineAiMs.toFixed(1)}ms`,
        `safeSummary=${safeSummaryMs.toFixed(1)}ms`,
        `activityGroup=${activityGroupMs.toFixed(1)}ms`,
      ].join(' | '),
    );

    expect(monthBundle.summary.expenseMinor).toBeGreaterThan(0);
    expect(yearBundle.summary.expenseMinor).toBeGreaterThan(0);
    expect(yearlyComp.months).toHaveLength(12);
    expect(vehicleStats.totalSpentMinor).toBeGreaterThan(0);
    expect(advisorBaseline.spendableCashMinor).toBeDefined();
    expect(offlineAnswer.content.length).toBeGreaterThan(10);
    expect(safeSummary.topCategories.length).toBeGreaterThan(0);
    expect(grouped.size).toBeGreaterThan(300);

    // Every hot path should remain well under 250ms at 3,000 transactions
    expect(monthBundleMs).toBeLessThan(250);
    expect(yearBundleMs).toBeLessThan(400);
    expect(yearlyCompMs).toBeLessThan(150);
    expect(vehicleMs).toBeLessThan(150);
    expect(advisorBaselineMs).toBeLessThan(250);
    expect(offlineAiMs).toBeLessThan(250);
    expect(safeSummaryMs).toBeLessThan(250);
    expect(activityGroupMs).toBeLessThan(250);
  });
});
