/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

import {
  buildMonthlyReport,
  computeSyncedMonthlyReports,
  getEndOfMonthTriggerTarget,
  getPopupCandidateReport,
  isFixedExpense,
} from '@/services/reports/monthlyReportEngine';
import {
  buildMonthlyReportCsv,
  buildMonthlyReportHtml,
} from '@/services/reports/exportMonthlyReport';
import { buildDefaultCategories, createInMemoryRepository } from '@/db/database';
import type { Account, Budget, Transaction } from '@/types/domain';

const NOW_ISO = '2026-12-02T10:00:00.000Z';

const ACCOUNTS: Account[] = [
  {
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
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    version: 1,
    deletedAt: null,
  },
  {
    id: 'acc_savings',
    name: 'Savings',
    type: 'savings',
    currencyCode: 'USD',
    openingBalanceMinor: 200_000,
    currentBalanceMinor: 200_000,
    creditLimitMinor: null,
    icon: 'piggy-bank',
    cardStyle: 'jade',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 1,
    notes: null,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    version: 1,
    deletedAt: null,
  },
];

const CATEGORIES = buildDefaultCategories(NOW_ISO);

const BUDGETS: Budget[] = [
  {
    id: 'bud_dining',
    name: 'Dining Budget',
    categoryIds: ['cat_restaurants'],
    amountMinor: 20_000,
    currencyCode: 'USD',
    period: 'monthly',
    startDate: null,
    endDate: null,
    rolloverEnabled: false,
    alertThresholdPct: 80,
    isActive: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    version: 1,
    deletedAt: null,
  },
];

function makeTx(overrides: Partial<Transaction> & { id: string; occurredAt: string }): Transaction {
  return {
    type: 'expense',
    amountMinor: 10_000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: overrides.amountMinor ?? 10_000,
    accountId: 'acc_checking',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_restaurants',
    subcategoryId: null,
    merchant: 'Cafe Nero',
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

describe('End-of-Month Trigger Window', () => {
  test('does not trigger before 18:00 on the last day of the month', () => {
    expect(getEndOfMonthTriggerTarget(new Date(2026, 10, 30, 17, 59))).toBeNull();
  });

  test('triggers at/after 18:00 on the last day of the month (including leap years)', () => {
    expect(getEndOfMonthTriggerTarget(new Date(2026, 10, 30, 18, 0))).toEqual({
      monthYear: '2026-11',
      reason: 'last_day_evening',
    });
    expect(getEndOfMonthTriggerTarget(new Date(2028, 1, 29, 19, 30))).toEqual({
      monthYear: '2028-02',
      reason: 'last_day_evening',
    });
  });

  test('triggers during days 1-3 of the new month for the previous closed month', () => {
    expect(getEndOfMonthTriggerTarget(new Date(2026, 11, 1, 9, 0))).toEqual({
      monthYear: '2026-11',
      reason: 'new_month_grace',
    });
    expect(getEndOfMonthTriggerTarget(new Date(2026, 11, 3, 23, 59))).toEqual({
      monthYear: '2026-11',
      reason: 'new_month_grace',
    });
  });

  test('never triggers mid-month (day 4 through day before month end)', () => {
    expect(getEndOfMonthTriggerTarget(new Date(2026, 11, 4, 10, 0))).toBeNull();
    expect(getEndOfMonthTriggerTarget(new Date(2026, 11, 15, 20, 0))).toBeNull();
  });

  test('suppresses pop-up when report is seen or empty', () => {
    const nonEmptyUnseen = buildMonthlyReport({
      monthYear: '2026-11',
      transactions: [makeTx({ id: 'tx1', occurredAt: '2026-11-12T12:00:00' })],
      accounts: ACCOUNTS,
      categories: CATEGORIES,
      budgets: BUDGETS,
      baseCurrency: 'USD',
      isSeen: false,
    });
    const emptyUnseen = buildMonthlyReport({
      monthYear: '2026-11',
      transactions: [],
      accounts: ACCOUNTS,
      categories: CATEGORIES,
      budgets: BUDGETS,
      baseCurrency: 'USD',
      isSeen: false,
    });

    const dec2 = new Date(2026, 11, 2, 10, 0);
    expect(getPopupCandidateReport([nonEmptyUnseen], dec2)?.monthYear).toBe('2026-11');
    expect(getPopupCandidateReport([{ ...nonEmptyUnseen, isSeen: true }], dec2)).toBeNull();
    expect(getPopupCandidateReport([emptyUnseen], dec2)).toBeNull();
  });
});

describe('Monthly Report Aggregation & Highlights', () => {
  test('aggregates expenses, income, transfers, fixed vs discretionary, budgets, and >20% alerts', () => {
    const transactions: Transaction[] = [
      // Prior 3 months dining baseline: $100/mo
      makeTx({ id: 'aug_d', occurredAt: '2026-08-10T12:00:00', amountMinor: 10_000, categoryId: 'cat_restaurants' }),
      makeTx({ id: 'sep_d', occurredAt: '2026-09-10T12:00:00', amountMinor: 10_000, categoryId: 'cat_restaurants' }),
      makeTx({ id: 'oct_d', occurredAt: '2026-10-10T12:00:00', amountMinor: 10_000, categoryId: 'cat_restaurants' }),

      // November transactions: income, fixed expense, discretionary expenses, and transfer
      makeTx({
        id: 'nov_sal',
        type: 'income',
        amountMinor: 400_000,
        categoryId: 'cat_salary',
        merchant: 'Employer',
        occurredAt: '2026-11-01T09:00:00',
      }),
      makeTx({
        id: 'nov_rent',
        type: 'expense',
        amountMinor: 120_000,
        categoryId: 'cat_housing',
        merchant: 'Landlord',
        occurredAt: '2026-11-02T09:00:00',
      }),
      makeTx({
        id: 'nov_din1',
        type: 'expense',
        amountMinor: 15_000,
        categoryId: 'cat_restaurants',
        merchant: 'Bistro',
        occurredAt: '2026-11-10T20:00:00',
      }),
      makeTx({
        id: 'nov_din2',
        type: 'expense',
        amountMinor: 10_000,
        categoryId: 'cat_restaurants',
        merchant: 'Bistro',
        occurredAt: '2026-11-20T20:00:00',
      }),
      makeTx({
        id: 'nov_xfer',
        type: 'transfer',
        amountMinor: 50_000,
        accountId: 'acc_checking',
        toAccountId: 'acc_savings',
        categoryId: null,
        merchant: 'Move to Savings',
        occurredAt: '2026-11-15T12:00:00',
      }),
    ];

    const report = buildMonthlyReport({
      monthYear: '2026-11',
      transactions,
      accounts: ACCOUNTS,
      categories: CATEGORIES,
      budgets: BUDGETS,
      baseCurrency: 'USD',
      isSeen: false,
    });

    expect(report.isEmpty).toBe(false);
    expect(report.totalIncomeMinor).toBe(400_000);
    expect(report.totalExpensesMinor).toBe(145_000);
    expect(report.netSavingsMinor).toBe(255_000);
    expect(report.totalTransfersMinor).toBe(50_000);
    expect(report.transferCount).toBe(1);
    expect(report.transactionCount).toBe(5);
    expect(report.transactionsSnapshot).toHaveLength(5);

    // Fixed ($1200 housing) vs Discretionary ($250 dining)
    expect(report.fixedVsDiscretionary.fixedMinor).toBe(120_000);
    expect(report.fixedVsDiscretionary.discretionaryMinor).toBe(25_000);
    expect(isFixedExpense(transactions[4], CATEGORIES.find((c) => c.id === 'cat_housing'))).toBe(true);

    // Budget vs Actual on Dining ($250 spent / $200 budget = 125%)
    const dining = report.categoryBreakdown.find((c) => c.categoryId === 'cat_restaurants');
    expect(dining?.budgetLimitMinor).toBe(20_000);
    expect(dining?.budgetUtilizationPct).toBe(125);

    // Highlights
    expect(report.highlights.highestSingleExpense?.merchant).toBe('Landlord');
    expect(report.highlights.mostFrequentCategory?.categoryId).toBe('cat_restaurants');
    expect(report.highlights.topMerchant?.merchant).toBe('Landlord');
    // Dining $250 vs $100 3-month avg => +150% alert
    expect(report.highlights.overAverageCategories).toHaveLength(1);
    expect(report.highlights.overAverageCategories[0].categoryId).toBe('cat_restaurants');
    expect(report.highlights.overAverageCategories[0].exceedPct).toBe(150);

    // Exports include summary & ledger data
    const csv = buildMonthlyReportCsv(report);
    expect(csv).toContain('November 2026');
    expect(csv).toContain('Move to Savings');
    const html = buildMonthlyReportHtml(report);
    expect(html).toContain('November 2026');
    expect(html).toContain('Restaurants &amp; Cafés');
  });
});

describe('Idempotency, Backfill, Recalculation & Persistence', () => {
  test('backfills past months as seen, keeps trigger month unseen, and updates on retroactive edits', async () => {
    const txs: Transaction[] = [
      makeTx({ id: 'sep1', occurredAt: '2026-09-10T12:00:00', amountMinor: 5_000 }),
      makeTx({ id: 'nov1', occurredAt: '2026-11-10T12:00:00', amountMinor: 12_000 }),
    ];

    // Dec 2 -> within Days 1-3 trigger window for 2026-11
    const dec2 = new Date(2026, 11, 2, 10, 0);
    const firstPass = computeSyncedMonthlyReports({
      transactions: txs,
      accounts: ACCOUNTS,
      categories: CATEGORIES,
      budgets: BUDGETS,
      existingReports: [],
      baseCurrency: 'USD',
      now: dec2,
    });

    expect(firstPass.map((r) => r.monthYear)).toEqual(['2026-11', '2026-09']);
    expect(firstPass.find((r) => r.monthYear === '2026-11')?.isSeen).toBe(false);
    expect(firstPass.find((r) => r.monthYear === '2026-09')?.isSeen).toBe(true);

    // Persist to repository and verify idempotency + markSeen
    const repo = createInMemoryRepository();
    await repo.init();
    await repo.upsertMonthlyReports(firstPass);
    await repo.upsertMonthlyReports(firstPass);
    let snap = await repo.loadActiveSnapshot();
    expect(snap.monthlyReports).toHaveLength(2);

    await repo.markMonthlyReportSeen('2026-11', true);
    snap = await repo.loadActiveSnapshot();
    expect(snap.monthlyReports.find((r) => r.monthYear === '2026-11')?.isSeen).toBe(true);

    // User backdates a new transaction into September -> September report updates while staying seen
    const updatedTxs = [
      ...txs,
      makeTx({ id: 'sep2', occurredAt: '2026-09-22T15:00:00', amountMinor: 7_500 }),
    ];
    const secondPass = computeSyncedMonthlyReports({
      transactions: updatedTxs,
      accounts: ACCOUNTS,
      categories: CATEGORIES,
      budgets: BUDGETS,
      existingReports: snap.monthlyReports,
      baseCurrency: 'USD',
      now: dec2,
      affectedMonthYears: ['2026-09'],
    });

    const sepReport = secondPass.find((r) => r.monthYear === '2026-09');
    expect(sepReport?.totalExpensesMinor).toBe(12_500);
    expect(sepReport?.isSeen).toBe(true);
    expect(secondPass.find((r) => r.monthYear === '2026-11')?.isSeen).toBe(true);
  });
});
