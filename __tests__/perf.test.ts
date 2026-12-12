/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

import { buildDefaultCategories, createInMemoryRepository } from '@/db/database';
import { recalculateAllAccountBalances } from '@/db/ledger';
import type { Account, Transaction } from '@/types/domain';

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
