/// <reference types="jest" />
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => `uuid-${Math.random().toString(16).slice(2)}-${Date.now()}`,
}));
jest.mock('@/services/security/auth', () => ({
  clearAppPin: jest.fn(async () => undefined),
}));
jest.mock('@/membership/access', () => ({
  assertCanCreateWallet: jest.fn(),
  isCloudSyncAllowedForUser: () => false,
  PlanLimitError: Error,
}));
jest.mock('@/membership/referrals', () => ({
  notifyFirstWalletSetupForReferral: jest.fn(),
}));
jest.mock('@/services/sync/supabaseClient', () => ({
  getSupabaseUser: jest.fn(async () => null),
  isSupabaseConfigured: () => false,
  signOutSupabase: jest.fn(async () => ({ error: null })),
}));

import {
  applyNetShareToTransactions,
  computeEqualSplitShares,
  computeGlobalIouSummary,
  computePersonSummaries,
  formatPersonShareSummary,
} from '@/services/ious/engine';
import {
  computeAnalyticsBundle,
  computeBudgetStatuses,
  computePeriodSummary,
} from '@/services/analytics/engine';
import { createBackupPayload, previewBackup, restoreBackup, serializeBackup } from '@/db/backup';
import { createInMemoryRepository, getDatabase } from '@/db/database';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getPeriodRange } from '@/utils/date';

describe('Splits & IOUs Engine and Store', () => {
  beforeEach(async () => {
    const db = getDatabase();
    await db.wipeAllData({ baseCurrency: 'USD', hasCompletedOnboarding: true });
    await useFinanceStore.getState().hydrate();
  });

  test('computeEqualSplitShares distributes minor-unit remainder without drift', () => {
    const shares = computeEqualSplitShares(1000, 3);
    expect(shares).toEqual([334, 333, 333]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);
  });

  test('shared pizza split ($20 total: $10 mine + $10 Alex) keeps Cash at -$20, Food budget at $10, and zero fake income on partial multi-wallet settlement', async () => {
    const store = useFinanceStore.getState();
    const cash = await store.addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 10000, // $100
    });
    const whish = await store.addAccount({
      name: 'Whish USD',
      type: 'debit',
      currencyCode: 'USD',
      openingBalanceMinor: 5000, // $50
    });
    const budget = await store.addBudget({
      name: 'Food Budget',
      categoryIds: ['cat_restaurants'],
      amountMinor: 5000, // $50
      currencyCode: 'USD',
      period: 'monthly',
    });
    const alex = await store.addIouPerson('Alex');

    const { transaction, iouItems } = await useFinanceStore
      .getState()
      .addTransactionWithSplits(
        {
          type: 'expense',
          amountMinor: 2000, // $20 paid at restaurant
          currencyCode: 'USD',
          accountId: cash.id,
          categoryId: 'cat_restaurants',
          merchant: 'Pizza Place',
        },
        [{ personId: alex.id, amountMinor: 1000 }], // Alex owes $10
      );

    expect(transaction.amountMinor).toBe(2000);
    expect(iouItems).toHaveLength(1);
    expect(iouItems[0].remainingAmountMinor).toBe(1000);

    // Cash physically dropped by $20 ($100 -> $80)
    const afterSplit = useFinanceStore.getState();
    expect(afterSplit.accounts.find((a) => a.id === cash.id)?.currentBalanceMinor).toBe(8000);

    // Net-share analytics: spending & budget count only $10
    const range = getPeriodRange('month', 0);
    const summaryDefault = computePeriodSummary({
      accounts: afterSplit.accounts,
      transactions: afterSplit.transactions,
      exchangeRates: afterSplit.exchangeRates,
      baseCurrency: 'USD',
      range,
      iouItems: afterSplit.iouItems,
      includeIousInNetWorth: false,
    });
    expect(summaryDefault.expenseMinor).toBe(1000);
    expect(summaryDefault.incomeMinor).toBe(0);
    // Net worth excludes IOU by default: $80 Cash + $50 Whish = $130
    expect(summaryDefault.netWorthMinor).toBe(13000);

    // Optional Net Worth toggle includes the $10 receivable: $130 + $10 = $140
    const summaryWithIou = computePeriodSummary({
      accounts: afterSplit.accounts,
      transactions: afterSplit.transactions,
      exchangeRates: afterSplit.exchangeRates,
      baseCurrency: 'USD',
      range,
      iouItems: afterSplit.iouItems,
      includeIousInNetWorth: true,
    });
    expect(summaryWithIou.netWorthMinor).toBe(14000);

    const budgetStatuses = computeBudgetStatuses({
      budgets: [budget],
      transactions: afterSplit.transactions,
      exchangeRates: afterSplit.exchangeRates,
      baseCurrency: 'USD',
      range,
      iouItems: afterSplit.iouItems,
    });
    expect(budgetStatuses[0].spentMinor).toBe(1000);

    // Partial settlement #1: Alex pays $4 in Cash
    const s1 = await useFinanceStore.getState().settleIouItem({
      iouItemId: iouItems[0].id,
      amountMinor: 400,
      paymentCurrencyCode: 'USD',
      accountId: cash.id,
      note: 'Cash partial',
    });
    expect(s1.item.status).toBe('partial');
    expect(s1.item.remainingAmountMinor).toBe(600);

    // Partial settlement #2: Alex pays $6 on Whish
    const s2 = await useFinanceStore.getState().settleIouItem({
      iouItemId: iouItems[0].id,
      amountMinor: 600,
      paymentCurrencyCode: 'USD',
      accountId: whish.id,
      note: 'Whish transfer',
    });
    expect(s2.item.status).toBe('settled');
    expect(s2.item.remainingAmountMinor).toBe(0);

    const afterSettle = useFinanceStore.getState();
    // Cash: $80 + $4 = $84; Whish: $50 + $6 = $56
    expect(afterSettle.accounts.find((a) => a.id === cash.id)?.currentBalanceMinor).toBe(8400);
    expect(afterSettle.accounts.find((a) => a.id === whish.id)?.currentBalanceMinor).toBe(5600);

    // Still zero fake income and $10 Food expense
    const bundle = computeAnalyticsBundle({
      accounts: afterSettle.accounts,
      categories: afterSettle.categories,
      transactions: afterSettle.transactions,
      budgets: [budget],
      recurringRules: [],
      exchangeRates: afterSettle.exchangeRates,
      baseCurrency: 'USD',
      range,
      iouItems: afterSettle.iouItems,
    });
    expect(bundle.summary.incomeMinor).toBe(0);
    expect(bundle.summary.expenseMinor).toBe(1000);
  });

  test('100% paid for a friend counts $0 toward personal spending until written off', async () => {
    const store = useFinanceStore.getState();
    const cash = await store.addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 5000,
    });
    const maya = await store.addIouPerson('Maya');

    const { iouItems } = await useFinanceStore.getState().addTransactionWithSplits(
      {
        type: 'expense',
        amountMinor: 1000, // $10 coffee paid 100% for Maya
        currencyCode: 'USD',
        accountId: cash.id,
        categoryId: 'cat_coffee',
        merchant: 'Coffee Shop',
      },
      [{ personId: maya.id, amountMinor: 1000 }],
    );

    const beforeWriteOff = useFinanceStore.getState();
    const netBefore = applyNetShareToTransactions(
      beforeWriteOff.transactions,
      beforeWriteOff.iouItems,
    );
    expect(netBefore[0].amountMinor).toBe(0);

    // Write off -> user absorbs the $10 as personal expense
    await useFinanceStore.getState().writeOffIouItem(iouItems[0].id);
    const afterWriteOff = useFinanceStore.getState();
    const netAfter = applyNetShareToTransactions(
      afterWriteOff.transactions,
      afterWriteOff.iouItems,
    );
    expect(netAfter[0].amountMinor).toBe(1000);
  });

  test('cross-currency settlement (USD IOU settled in LBP) and mutual offsetting', async () => {
    const store = useFinanceStore.getState();
    const lbpWallet = await store.addAccount({
      name: 'Cash LBP',
      type: 'cash',
      currencyCode: 'LBP',
      openingBalanceMinor: 0,
    });
    const karim = await store.addIouPerson('Karim');

    // Karim owes me $10 USD
    const { item: usdIou } = await useFinanceStore.getState().addStandaloneIou({
      personId: karim.id,
      direction: 'owed_to_me',
      amountMinor: 1000, // $10.00
      currencyCode: 'USD',
      note: 'Concert ticket',
    });

    // Karim pays 895,000 LBP (rate 1 LBP = 1/89500 USD -> $10.00)
    const settled = await useFinanceStore.getState().settleIouItem({
      iouItemId: usdIou.id,
      amountMinor: 895000,
      paymentCurrencyCode: 'LBP',
      accountId: lbpWallet.id,
      exchangeRate: 1 / 89500,
    });
    expect(settled.item.status).toBe('settled');
    expect(settled.item.remainingAmountMinor).toBe(0);
    expect(
      useFinanceStore.getState().accounts.find((a) => a.id === lbpWallet.id)?.currentBalanceMinor,
    ).toBe(895000);

    // Mutual offset: Karim owes me $25, I owe Karim $10 -> offset cancels $10, leaves $15 owed to me
    await useFinanceStore.getState().addStandaloneIou({
      personId: karim.id,
      direction: 'owed_to_me',
      amountMinor: 2500,
      currencyCode: 'USD',
      note: 'Dinner',
    });
    await useFinanceStore.getState().addStandaloneIou({
      personId: karim.id,
      direction: 'i_owe',
      amountMinor: 1000,
      currencyCode: 'USD',
      note: 'Uber',
    });

    const summariesBefore = computePersonSummaries(
      useFinanceStore.getState().iouPeople,
      useFinanceStore.getState().iouItems,
    );
    expect(summariesBefore[0].offsettableCurrencies).toEqual(['USD']);

    const offsetRes = await useFinanceStore.getState().offsetPersonIous(karim.id, 'USD');
    expect(offsetRes.offsetMinor).toBe(1000);

    const globalAfter = computeGlobalIouSummary(
      useFinanceStore.getState().iouItems,
      'USD',
      [],
    );
    expect(globalAfter.owedToMeBaseMinor).toBe(1500);
    expect(globalAfter.iOweBaseMinor).toBe(0);

    // Shareable summary formatting
    const text = formatPersonShareSummary(karim, useFinanceStore.getState().iouItems);
    expect(text).toContain('Hey Karim');
    expect(text).toContain('$15.00');
    expect(text).toContain('Dinner');
  });

  test('backup round-trip preserves iouPeople, iouItems, and iouSettlements', async () => {
    const alex = await useFinanceStore.getState().addIouPerson('Alex');
    await useFinanceStore.getState().addStandaloneIou({
      personId: alex.id,
      direction: 'owed_to_me',
      amountMinor: 1500,
      currencyCode: 'USD',
      note: 'Snacks',
    });

    const full = await getDatabase().loadFullSnapshot();
    const json = serializeBackup(full);
    const parsed = previewBackup(json);
    expect(parsed.valid).toBe(true);

    const freshRepo = createInMemoryRepository();
    await freshRepo.init();
    const restored = await restoreBackup(json, { mode: 'replace', db: freshRepo });
    expect(restored.ok).toBe(true);
    const restoredSnapshot = await freshRepo.loadActiveSnapshot();
    expect(restoredSnapshot.iouPeople).toHaveLength(1);
    expect(restoredSnapshot.iouItems).toHaveLength(1);
    expect(restoredSnapshot.iouItems?.[0].originalAmountMinor).toBe(1500);
    // Keep createBackupPayload imported check
    expect(createBackupPayload(full).encrypted).toBe(false);
  });

  test('deleting a split parent transaction cascades soft-delete to linked IOUs and Undo restores both', async () => {
    const cash = await useFinanceStore.getState().addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 5000,
    });
    const alex = await useFinanceStore.getState().addIouPerson('Alex');

    const { transaction, iouItems } = await useFinanceStore
      .getState()
      .addTransactionWithSplits(
        {
          type: 'expense',
          amountMinor: 2000,
          currencyCode: 'USD',
          accountId: cash.id,
          categoryId: 'cat_restaurants',
          merchant: 'Burgers',
        },
        [{ personId: alex.id, amountMinor: 1000 }],
      );

    expect(useFinanceStore.getState().iouItems).toHaveLength(1);

    // Delete parent transaction -> linked IOU must be removed too
    await useFinanceStore.getState().deleteTransaction(transaction.id);
    expect(useFinanceStore.getState().transactions).toHaveLength(0);
    expect(useFinanceStore.getState().iouItems).toHaveLength(0);
    expect(
      useFinanceStore.getState().accounts.find((a) => a.id === cash.id)?.currentBalanceMinor,
    ).toBe(5000);

    // Undo / restore -> both transaction and linked IOU return
    await useFinanceStore.getState().restoreTransaction(transaction.id);
    expect(useFinanceStore.getState().transactions).toHaveLength(1);
    expect(useFinanceStore.getState().iouItems).toHaveLength(1);
    expect(useFinanceStore.getState().iouItems[0].id).toBe(iouItems[0].id);
    expect(
      useFinanceStore.getState().accounts.find((a) => a.id === cash.id)?.currentBalanceMinor,
    ).toBe(3000);
  });

  test('wipeAllData clears iouPeople, iouItems, and iouSettlements from store state', async () => {
    const alex = await useFinanceStore.getState().addIouPerson('Alex');
    await useFinanceStore.getState().addStandaloneIou({
      personId: alex.id,
      direction: 'owed_to_me',
      amountMinor: 1200,
      currencyCode: 'USD',
      note: 'Lunch',
    });

    expect(useFinanceStore.getState().iouPeople).toHaveLength(1);
    expect(useFinanceStore.getState().iouItems).toHaveLength(1);

    await useFinanceStore.getState().wipeAllData();
    expect(useFinanceStore.getState().iouPeople).toHaveLength(0);
    expect(useFinanceStore.getState().iouItems).toHaveLength(0);
    expect(useFinanceStore.getState().iouSettlements).toHaveLength(0);
  });

  test('partial repayment ($4) + write-off of remaining ($6) on $20 split absorbs only $6 into Food budget', async () => {
    const cash = await useFinanceStore.getState().addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 10000, // $100
    });
    const budget = await useFinanceStore.getState().addBudget({
      name: 'Dining',
      categoryIds: ['cat_restaurants'],
      amountMinor: 5000,
      currencyCode: 'USD',
      period: 'monthly',
    });
    const alex = await useFinanceStore.getState().addIouPerson('Alex');

    const { iouItems } = await useFinanceStore.getState().addTransactionWithSplits(
      {
        type: 'expense',
        amountMinor: 2000, // $20 pizza
        currencyCode: 'USD',
        accountId: cash.id,
        categoryId: 'cat_restaurants',
        merchant: 'Pizza Place',
      },
      [{ personId: alex.id, amountMinor: 1000 }], // Alex owes $10
    );

    // Alex pays back $4
    await useFinanceStore.getState().settleIouItem({
      iouItemId: iouItems[0].id,
      amountMinor: 400,
      paymentCurrencyCode: 'USD',
      accountId: cash.id,
      note: 'Partial cash',
    });

    // User writes off remaining $6
    const writtenOff = await useFinanceStore.getState().writeOffIouItem(iouItems[0].id);
    expect(writtenOff.status).toBe('written_off');
    expect(writtenOff.remainingAmountMinor).toBe(600);

    const state = useFinanceStore.getState();
    // Cash: $100 - $20 + $4 = $84
    expect(state.accounts.find((a) => a.id === cash.id)?.currentBalanceMinor).toBe(8400);
    // Open IOUs = 0
    expect(computeGlobalIouSummary(state.iouItems, 'USD', []).totalOpenItems).toBe(0);

    // Food budget & expense = $10 original share + $6 written off = $16 (and $0 fake income)
    const range = getPeriodRange('month', 0);
    const bundle = computeAnalyticsBundle({
      accounts: state.accounts,
      categories: state.categories,
      transactions: state.transactions,
      budgets: [budget],
      recurringRules: [],
      exchangeRates: state.exchangeRates,
      baseCurrency: 'USD',
      range,
      iouItems: state.iouItems,
    });
    expect(bundle.summary.expenseMinor).toBe(1600);
    expect(bundle.summary.incomeMinor).toBe(0);
    expect(bundle.budgetStatuses[0].spentMinor).toBe(1600);

    // Settlement history trail recorded both payment ($4) and write_off ($6)
    const trail = state.iouSettlements.filter((s) => s.iouItemId === iouItems[0].id);
    expect(trail.map((s) => s.kind).sort()).toEqual(['payment', 'write_off']);
  });

  test('deleteIouPerson with force: true removes person and open IOUs while preserving wallet balance', async () => {
    const cash = await useFinanceStore.getState().addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 5000,
    });
    const sam = await useFinanceStore.getState().addIouPerson('Sam');
    await useFinanceStore.getState().addStandaloneIou({
      personId: sam.id,
      direction: 'owed_to_me',
      amountMinor: 1500,
      currencyCode: 'USD',
      accountId: cash.id,
      note: 'Cash loan',
    });

    // Without force, throws
    await expect(useFinanceStore.getState().deleteIouPerson(sam.id)).rejects.toThrow();

    // With force, removes person + open IOU while keeping Cash at $35
    await useFinanceStore.getState().deleteIouPerson(sam.id, { force: true });
    expect(useFinanceStore.getState().iouPeople).toHaveLength(0);
    expect(useFinanceStore.getState().iouItems).toHaveLength(0);
    expect(
      useFinanceStore.getState().accounts.find((a) => a.id === cash.id)?.currentBalanceMinor,
    ).toBe(3500);
  });

  test('settleIouItem rejects same-currency overpayment and wallet currency mismatch, and bulk delete cascades linked IOUs', async () => {
    const usdCash = await useFinanceStore.getState().addAccount({
      name: 'Cash USD',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 10000,
    });
    const eurCash = await useFinanceStore.getState().addAccount({
      name: 'Cash EUR',
      type: 'cash',
      currencyCode: 'EUR',
      openingBalanceMinor: 5000,
    });
    const alex = await useFinanceStore.getState().addIouPerson('Alex');

    const { transaction: tx1, iouItems } = await useFinanceStore
      .getState()
      .addTransactionWithSplits(
        {
          type: 'expense',
          amountMinor: 2000,
          currencyCode: 'USD',
          accountId: usdCash.id,
          categoryId: 'cat_restaurants',
          merchant: 'Dinner',
        },
        [{ personId: alex.id, amountMinor: 1000 }],
      );
    const tx2 = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor: 500,
      currencyCode: 'USD',
      accountId: usdCash.id,
      categoryId: 'cat_coffee',
      merchant: 'Coffee',
    });

    // Reject same-currency overpayment ($15 on $10 IOU)
    await expect(
      useFinanceStore.getState().settleIouItem({
        iouItemId: iouItems[0].id,
        amountMinor: 1500,
        paymentCurrencyCode: 'USD',
        accountId: usdCash.id,
      }),
    ).rejects.toThrow('cannot exceed the remaining balance');

    // Reject wallet currency mismatch (USD repayment into EUR wallet)
    await expect(
      useFinanceStore.getState().settleIouItem({
        iouItemId: iouItems[0].id,
        amountMinor: 500,
        paymentCurrencyCode: 'USD',
        accountId: eurCash.id,
      }),
    ).rejects.toThrow('must match repayment currency');

    // Bulk delete cascades soft-delete to linked IOUs
    await useFinanceStore.getState().deleteTransactionsBulk([tx1.id, tx2.id]);
    expect(useFinanceStore.getState().transactions).toHaveLength(0);
    expect(useFinanceStore.getState().iouItems).toHaveLength(0);
  });
});
