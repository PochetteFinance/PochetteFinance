/// <reference types="jest" />
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    const hex = '0123456789abcdef';
    let out = '';
    for (let i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
      else if (i === 14) out += '4';
      else if (i === 19) out += hex[(Math.floor(Math.random() * 16) & 0x3) | 0x8];
      else out += hex[Math.floor(Math.random() * 16)];
    }
    return out;
  },
}));

import {
  applyBalanceDeltasToAccounts,
  buildRestoredTransaction,
  buildSoftDeletedTransaction,
  buildTransactionRecord,
  buildUpdatedTransactionRecord,
  LedgerValidationError,
  recalculateAccountBalance,
  recalculateAllAccountBalances,
  resolveTransactionAccountAmountMinor,
} from '@/db/ledger';
import {
  computeAccountBalanceHistory,
  computeAnalyticsBundle,
  computeNetWorthHistory,
  computePeriodSummary,
} from '@/services/analytics/engine';
import { buildMonthlyReport } from '@/services/reports/monthlyReportEngine';
import type {
  Account,
  Budget,
  Category,
  ExchangeRate,
  RecurringRule,
  SavingsGoal,
  Transaction,
} from '@/types/domain';
import { getPeriodRange } from '@/utils/date';

const NOW = new Date('2026-06-18T12:00:00.000Z');
const JUNE_RANGE = getPeriodRange('month', 0, undefined, undefined, NOW);

const USD_TO_LBP_RATE: ExchangeRate = {
  id: 'fx_usd_lbp',
  fromCurrency: 'USD',
  toCurrency: 'LBP',
  rate: 89_500,
  rateDate: '2026-06-01',
  source: 'manual',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

const EUR_TO_USD_RATE: ExchangeRate = {
  id: 'fx_eur_usd',
  fromCurrency: 'EUR',
  toCurrency: 'USD',
  rate: 1.1,
  rateDate: '2026-06-01',
  source: 'manual',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc_usd',
    name: 'Cash USD',
    type: 'cash',
    currencyCode: 'USD',
    openingBalanceMinor: 100_000, // $1,000.00
    currentBalanceMinor: 100_000,
    creditLimitMinor: null,
    icon: 'banknote',
    cardStyle: 'jade',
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

const FOOD_CAT: Category = {
  id: 'cat_food',
  name: 'Food',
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
};

describe('Cross-Currency Ledger, Account Balance, Graph, Report & Insights Calculations', () => {
  test('paying 600,000 LBP from a USD account deducts ~$6.70 (670 cents), never $6,000 or $600,000', () => {
    const usdAccount = makeAccount({
      id: 'acc_usd',
      currencyCode: 'USD',
      openingBalanceMinor: 100_000, // $1,000.00
      currentBalanceMinor: 100_000,
    });
    const rates = [USD_TO_LBP_RATE];

    const built = buildTransactionRecord({
      input: {
        type: 'expense',
        amountMinor: 600_000, // 600,000 LBP
        currencyCode: 'LBP',
        accountId: usdAccount.id,
        categoryId: FOOD_CAT.id,
        merchant: 'Bakery',
        occurredAt: '2026-06-10T12:00:00.000Z',
      },
      accounts: [usdAccount],
      baseCurrency: 'USD',
      exchangeRates: rates,
      nowIso: '2026-06-10T12:00:00.000Z',
    });

    // 600,000 / 89,500 = 6.7039 USD -> 670 cents
    expect(built.transaction.convertedBaseAmountMinor).toBe(670);
    expect(built.deltas).toEqual([{ accountId: usdAccount.id, deltaMinor: -670 }]);

    const { accounts: afterAdd } = applyBalanceDeltasToAccounts([usdAccount], built.deltas);
    const updatedUsd = afterAdd[0];
    expect(updatedUsd.currentBalanceMinor).toBe(99_330); // $993.30

    // Recalculating reproduces the exact same balance even if FX rate later changes
    const laterRates: ExchangeRate[] = [
      { ...USD_TO_LBP_RATE, rate: 100_000, rateDate: '2026-06-15' },
    ];
    expect(recalculateAccountBalance(updatedUsd, [built.transaction], laterRates)).toBe(99_330);

    // Account Balance History Graph matches the exact $1,000 -> $993.30 drop (NOT -$6,000!)
    const accountGraph = computeAccountBalanceHistory({
      account: updatedUsd,
      transactions: [built.transaction],
      exchangeRates: rates,
      range: JUNE_RANGE,
      now: NOW,
    });
    const beforeDay = accountGraph.find((p) => p.key === '2026-06-09')!;
    const afterDay = accountGraph.find((p) => p.key === '2026-06-10')!;
    expect(beforeDay.valueMinor).toBe(100_000);
    expect(afterDay.valueMinor).toBe(99_330);

    // Home Net Worth History & Period Summary agree to the exact cent
    const summary = computePeriodSummary({
      accounts: afterAdd,
      transactions: [built.transaction],
      exchangeRates: rates,
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });
    expect(summary.availableBalanceMinor).toBe(99_330);
    expect(summary.netWorthMinor).toBe(99_330);
    expect(summary.expenseMinor).toBe(670);

    const nwHistory = computeNetWorthHistory({
      accounts: afterAdd,
      transactions: [built.transaction],
      exchangeRates: rates,
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      now: NOW,
    });
    expect(nwHistory.find((p) => p.key === '2026-06-09')!.valueMinor).toBe(100_000);
    expect(nwHistory.find((p) => p.key === '2026-06-10')!.valueMinor).toBe(99_330);
  });

  test('editing, soft-deleting, and restoring a 600,000 LBP expense on a USD account stays exact', () => {
    const usdAccount = makeAccount({ openingBalanceMinor: 100_000, currentBalanceMinor: 100_000 });
    const lbpAccount = makeAccount({
      id: 'acc_lbp',
      name: 'Cash LBP',
      currencyCode: 'LBP',
      openingBalanceMinor: 5_000_000,
      currentBalanceMinor: 5_000_000,
    });
    const rates = [USD_TO_LBP_RATE];

    const created = buildTransactionRecord({
      input: {
        type: 'expense',
        amountMinor: 600_000,
        currencyCode: 'LBP',
        accountId: usdAccount.id,
        merchant: 'Lunch',
      },
      accounts: [usdAccount, lbpAccount],
      baseCurrency: 'USD',
      exchangeRates: rates,
    });
    let accounts = applyBalanceDeltasToAccounts([usdAccount, lbpAccount], created.deltas).accounts;
    expect(accounts.find((a) => a.id === usdAccount.id)!.currentBalanceMinor).toBe(99_330);

    // Edit amount from 600,000 LBP to 895,000 LBP ($10.00)
    const edited = buildUpdatedTransactionRecord({
      existing: created.transaction,
      patch: { amountMinor: 895_000 },
      accounts,
      baseCurrency: 'USD',
      exchangeRates: rates,
    });
    accounts = applyBalanceDeltasToAccounts(accounts, edited.deltas).accounts;
    expect(accounts.find((a) => a.id === usdAccount.id)!.currentBalanceMinor).toBe(99_000); // $990.00

    // Move the 895,000 LBP expense from USD account to LBP account
    const moved = buildUpdatedTransactionRecord({
      existing: edited.transaction,
      patch: { accountId: lbpAccount.id },
      accounts,
      baseCurrency: 'USD',
      exchangeRates: rates,
    });
    accounts = applyBalanceDeltasToAccounts(accounts, moved.deltas).accounts;
    expect(accounts.find((a) => a.id === usdAccount.id)!.currentBalanceMinor).toBe(100_000); // Refunded $10.00
    expect(accounts.find((a) => a.id === lbpAccount.id)!.currentBalanceMinor).toBe(4_105_000); // Deducted 895,000 LBP

    // Soft-delete and restore back on USD account
    const deleted = buildSoftDeletedTransaction(moved.transaction, '2026-06-11T00:00:00.000Z', accounts, rates);
    accounts = applyBalanceDeltasToAccounts(accounts, deleted.deltas).accounts;
    expect(accounts.find((a) => a.id === lbpAccount.id)!.currentBalanceMinor).toBe(5_000_000);

    const restored = buildRestoredTransaction(deleted.transaction, [], '2026-06-11T00:01:00.000Z', accounts, rates);
    accounts = applyBalanceDeltasToAccounts(accounts, restored.deltas).accounts;
    expect(accounts.find((a) => a.id === lbpAccount.id)!.currentBalanceMinor).toBe(4_105_000);
  });

  test('paying USD from an LBP account deducts converted LBP, and paying LBP from a EUR account converts via USD', () => {
    const lbpAccount = makeAccount({
      id: 'acc_lbp',
      currencyCode: 'LBP',
      openingBalanceMinor: 10_000_000,
      currentBalanceMinor: 10_000_000,
    });
    const eurAccount = makeAccount({
      id: 'acc_eur',
      currencyCode: 'EUR',
      openingBalanceMinor: 50_000, // €500.00
      currentBalanceMinor: 50_000,
    });
    const rates = [USD_TO_LBP_RATE, EUR_TO_USD_RATE];

    // $10.00 paid from LBP account -> deducts 895,000 LBP
    const usdOnLbp = buildTransactionRecord({
      input: {
        type: 'expense',
        amountMinor: 1_000, // $10.00
        currencyCode: 'USD',
        accountId: lbpAccount.id,
        merchant: 'Taxi',
      },
      accounts: [lbpAccount, eurAccount],
      baseCurrency: 'USD',
      exchangeRates: rates,
    });
    expect(usdOnLbp.deltas).toEqual([{ accountId: lbpAccount.id, deltaMinor: -895_000 }]);

    // 895,000 LBP ($10.00) paid from EUR account (1 EUR = 1.1 USD -> €9.09 = 909 cents)
    const lbpOnEur = buildTransactionRecord({
      input: {
        type: 'expense',
        amountMinor: 895_000,
        currencyCode: 'LBP',
        accountId: eurAccount.id,
        merchant: 'Coffee',
      },
      accounts: [lbpAccount, eurAccount],
      baseCurrency: 'USD',
      exchangeRates: rates,
    });
    expect(lbpOnEur.deltas).toEqual([{ accountId: eurAccount.id, deltaMinor: -909 }]);
  });

  test('rejects cross-currency account transaction when no exchange rate exists', () => {
    const usdAccount = makeAccount({ currencyCode: 'USD' });

    expect(() =>
      buildTransactionRecord({
        input: {
          type: 'expense',
          amountMinor: 600_000,
          currencyCode: 'LBP',
          accountId: usdAccount.id,
          merchant: 'Bakery',
        },
        accounts: [usdAccount],
        baseCurrency: 'USD',
        exchangeRates: [],
      }),
    ).toThrow(LedgerValidationError);
  });

  test('recalculateAllAccountBalances auto-heals a previously corrupted USD account balance', () => {
    // Simulate a legacy account that had -600,000 cents wrongly deducted for a 600,000 LBP tx
    const corruptedUsdAccount = makeAccount({
      id: 'acc_usd',
      currencyCode: 'USD',
      openingBalanceMinor: 100_000,
      currentBalanceMinor: -500_000, // Corrupted (-$5,000 instead of $993.30)
    });
    const lbpTx: Transaction = {
      id: 'tx_legacy',
      type: 'expense',
      amountMinor: 600_000,
      adjustmentSign: null,
      currencyCode: 'LBP',
      baseCurrencyCode: 'USD',
      exchangeRate: 1 / 89_500,
      convertedBaseAmountMinor: 670,
      accountId: 'acc_usd',
      toAccountId: null,
      toAmountMinor: null,
      toCurrencyCode: null,
      categoryId: FOOD_CAT.id,
      subcategoryId: null,
      merchant: 'Bakery',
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
    };

    const healed = recalculateAllAccountBalances([corruptedUsdAccount], [lbpTx], [USD_TO_LBP_RATE]);
    expect(healed[0].currentBalanceMinor).toBe(99_330);
    expect(resolveTransactionAccountAmountMinor(lbpTx, 'USD', [USD_TO_LBP_RATE])).toBe(670);
  });

  test('monthlyReportEngine never falls back to raw LBP minor units for unconverted transactions and converts foreign budgets', () => {
    const lbpAccount = makeAccount({
      id: 'acc_lbp',
      currencyCode: 'LBP',
      openingBalanceMinor: 5_000_000,
      currentBalanceMinor: 4_400_000,
    });
    const unconvertedLbpTx: Transaction = {
      id: 'tx_unconv',
      type: 'expense',
      amountMinor: 600_000,
      adjustmentSign: null,
      currencyCode: 'LBP',
      baseCurrencyCode: 'USD',
      exchangeRate: null,
      convertedBaseAmountMinor: null,
      accountId: lbpAccount.id,
      toAccountId: null,
      toAmountMinor: null,
      toCurrencyCode: null,
      categoryId: FOOD_CAT.id,
      subcategoryId: null,
      merchant: 'No Rate Bakery',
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
    };
    const convertedLbpTx: Transaction = {
      ...unconvertedLbpTx,
      id: 'tx_conv',
      exchangeRate: 1 / 89_500,
      convertedBaseAmountMinor: 670,
      merchant: 'Converted Bakery',
    };
    const lbpBudget: Budget = {
      id: 'bud_lbp',
      name: 'Food LBP',
      categoryIds: [FOOD_CAT.id],
      amountMinor: 8_950_000, // 8,950,000 LBP = $100.00
      currencyCode: 'LBP',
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

    const report = buildMonthlyReport({
      monthYear: '2026-06',
      transactions: [unconvertedLbpTx, convertedLbpTx],
      accounts: [lbpAccount],
      categories: [FOOD_CAT],
      budgets: [lbpBudget],
      exchangeRates: [USD_TO_LBP_RATE],
      baseCurrency: 'USD',
      isSeen: false,
    });

    // Unconverted 600,000 LBP must NOT be added as $6,000! Only converted $6.70 counts.
    expect(report.totalExpensesMinor).toBe(670);
    expect(report.categoryBreakdown[0].amountMinor).toBe(670);
    // 8,950,000 LBP budget converts cleanly to $100.00 (10,000 cents), NOT $89,500!
    expect(report.categoryBreakdown[0].budgetLimitMinor).toBe(10_000);
  });

  test('analytics bundle converts LBP savings goals and LBP recurring commitments into base USD insights', () => {
    const usdAccount = makeAccount({ openingBalanceMinor: 500_000, currentBalanceMinor: 600_000 });
    const incomeTx: Transaction = {
      id: 'tx_inc',
      type: 'income',
      amountMinor: 100_000, // $1,000.00 net savings
      adjustmentSign: null,
      currencyCode: 'USD',
      baseCurrencyCode: 'USD',
      exchangeRate: 1,
      convertedBaseAmountMinor: 100_000,
      accountId: usdAccount.id,
      toAccountId: null,
      toAmountMinor: null,
      toCurrencyCode: null,
      categoryId: null,
      subcategoryId: null,
      merchant: 'Salary',
      notes: null,
      tags: [],
      occurredAt: '2026-06-05T10:00:00.000Z',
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
      createdAt: '2026-06-05T10:00:00.000Z',
      updatedAt: '2026-06-05T10:00:00.000Z',
      version: 1,
      deletedAt: null,
    };
    const lbpGoal: SavingsGoal = {
      id: 'goal_lbp',
      name: 'Generator Fund',
      targetAmountMinor: 179_000_000, // 179M LBP = $2,000.00
      currentAmountMinor: 0,
      currencyCode: 'LBP',
      targetDate: null,
      linkedAccountId: null,
      icon: 'target',
      color: '#1F8A65',
      isCompleted: false,
      isArchived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1,
      deletedAt: null,
    };
    const lbpRule: RecurringRule = {
      id: 'rule_lbp',
      title: 'Internet',
      type: 'expense',
      amountMinor: 4_475_000, // 4,475,000 LBP = $50.00/mo
      currencyCode: 'LBP',
      categoryId: FOOD_CAT.id,
      accountId: usdAccount.id,
      toAccountId: null,
      frequency: 'monthly',
      customIntervalDays: null,
      startDate: '2026-01-01',
      endDate: null,
      nextDueDate: '2026-07-01',
      reminderDaysBefore: 1,
      isPaused: false,
      isSubscription: true,
      notes: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1,
      deletedAt: null,
    };

    const bundle = computeAnalyticsBundle({
      accounts: [usdAccount],
      categories: [FOOD_CAT],
      transactions: [incomeTx],
      budgets: [],
      recurringRules: [lbpRule],
      exchangeRates: [USD_TO_LBP_RATE],
      baseCurrency: 'USD',
      range: JUNE_RANGE,
      savingsGoals: [lbpGoal],
      now: NOW,
    });

    // $2,000 goal / $1,000 monthly surplus = ~2 months (NOT 1,790 months!)
    const goalInsight = bundle.insights.find((i) => i.id === 'goal_pace_goal_lbp');
    expect(goalInsight).toBeDefined();
    expect(goalInsight!.metricLabel).toBe('~2 mo');

    // LBP recurring rule converts to $50.00/mo
    const recInsight = bundle.insights.find((i) => i.id === 'recurring_commitments_summary');
    expect(recInsight).toBeDefined();
    expect(recInsight!.metricLabel).toBe('$50.00/mo');
  });
});
