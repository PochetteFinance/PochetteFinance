/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({}));

import { resetDatabaseForTests } from '@/db/database';
import {
  DuplicateRecurringOccurrenceError,
  isExpenseClassification,
  isIncomeClassification,
  LedgerValidationError,
  recalculateAccountBalance,
} from '@/db/ledger';
import { isSupabaseConfigured } from '@/services/sync/supabaseClient';
import { resolveSyncConflict } from '@/services/sync/syncEngine';
import { getGoalCurrentMinor, isGoalCompleted } from '@/utils/goals';
import { useFinanceStore } from '@/store/useFinanceStore';

// Mock expo-crypto so generateId works cleanly in pure Node Jest without native bindings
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

describe('Financial Ledger & Store Invariants', () => {
  beforeEach(async () => {
    resetDatabaseForTests();
    await useFinanceStore.getState().wipeAllData();
    await useFinanceStore.getState().hydrate();
  });

  test('enforces integer minor units and zero float balance drift over repeated additions', async () => {
    const store = useFinanceStore.getState();
    const cash = await store.addAccount({
      name: 'USD Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 0,
    });

    // 100 deposits of $0.10 + 100 deposits of $0.20 = exact $30.00 (3000 minor units)
    for (let i = 0; i < 100; i++) {
      await useFinanceStore.getState().addTransaction({
        type: 'income',
        amountMinor: 10,
        currencyCode: 'USD',
        accountId: cash.id,
        merchant: `Deposit A ${i}`,
      });
      await useFinanceStore.getState().addTransaction({
        type: 'income',
        amountMinor: 20,
        currencyCode: 'USD',
        accountId: cash.id,
        merchant: `Deposit B ${i}`,
      });
    }

    const updated = useFinanceStore.getState().accounts.find((a) => a.id === cash.id)!;
    expect(updated.currentBalanceMinor).toBe(3000);
    expect(Number.isSafeInteger(updated.currentBalanceMinor)).toBe(true);
    expect(recalculateAccountBalance(updated, useFinanceStore.getState().transactions)).toBe(3000);
  });

  test('liability accounts (credit_card) store debt as negative minor units and repayments do not double-count expenses', async () => {
    const bank = await useFinanceStore.getState().addAccount({
      name: 'Checking',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 100_000, // $1,000
    });
    const card = await useFinanceStore.getState().addAccount({
      name: 'Visa Card',
      type: 'credit_card',
      currencyCode: 'USD',
      openingBalanceMinor: -40_000, // -$400 debt
      creditLimitMinor: 200_000,
    });

    // Expense of $50 on credit card makes balance more negative (-$450)
    const exp = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor: 5_000,
      currencyCode: 'USD',
      accountId: card.id,
      categoryId: 'cat_restaurants',
      merchant: 'Dinner',
    });
    expect(isExpenseClassification(exp)).toBe(true);

    let cardState = useFinanceStore.getState().accounts.find((a) => a.id === card.id)!;
    expect(cardState.currentBalanceMinor).toBe(-45_000);

    // Repay $450 from Checking -> Credit Card via Transfer
    const repayment = await useFinanceStore.getState().addTransaction({
      type: 'transfer',
      amountMinor: 45_000,
      currencyCode: 'USD',
      accountId: bank.id,
      toAccountId: card.id,
      merchant: 'Visa Repayment',
    });
    expect(isExpenseClassification(repayment)).toBe(false);
    expect(isIncomeClassification(repayment)).toBe(false);

    const bankState = useFinanceStore.getState().accounts.find((a) => a.id === bank.id)!;
    cardState = useFinanceStore.getState().accounts.find((a) => a.id === card.id)!;
    expect(bankState.currentBalanceMinor).toBe(55_000); // $550
    expect(cardState.currentBalanceMinor).toBe(0); // Debt cleared!
  });

  test('cross-currency transfers move exact amounts between USD and LBP wallets', async () => {
    const usdBank = await useFinanceStore.getState().addAccount({
      name: 'USD Bank',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 50_000, // $500
    });
    const lbpWallet = await useFinanceStore.getState().addAccount({
      name: 'LBP Cash',
      type: 'cash',
      currencyCode: 'LBP',
      openingBalanceMinor: 1_000_000,
    });

    await useFinanceStore.getState().addTransaction({
      type: 'transfer',
      amountMinor: 10_000, // $100
      currencyCode: 'USD',
      accountId: usdBank.id,
      toAccountId: lbpWallet.id,
      toAmountMinor: 8_950_000, // 8,950,000 LBP
      toCurrencyCode: 'LBP',
      merchant: 'USD -> LBP Exchange',
    });

    const bankAfter = useFinanceStore.getState().accounts.find((a) => a.id === usdBank.id)!;
    const lbpAfter = useFinanceStore.getState().accounts.find((a) => a.id === lbpWallet.id)!;
    expect(bankAfter.currentBalanceMinor).toBe(40_000);
    expect(lbpAfter.currentBalanceMinor).toBe(9_950_000);
  });

  test('opening balances and reconciliation adjustments are never classified as income or expense', async () => {
    const wallet = await useFinanceStore.getState().addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 25_000,
    });
    // Opening balance creates zero income transactions
    expect(useFinanceStore.getState().transactions).toHaveLength(0);

    // Reconcile down from $250 -> $230 (-$20 adjustment)
    const adjDown = await useFinanceStore.getState().reconcileAccountBalance(wallet.id, 23_000, 'Cash count');
    expect(adjDown).not.toBeNull();
    expect(adjDown!.type).toBe('adjustment');
    expect(adjDown!.adjustmentSign).toBe(-1);
    expect(adjDown!.amountMinor).toBe(2_000);
    expect(isIncomeClassification(adjDown!)).toBe(false);
    expect(isExpenseClassification(adjDown!)).toBe(false);
    expect(useFinanceStore.getState().accounts.find((a) => a.id === wallet.id)!.currentBalanceMinor).toBe(23_000);

    // Reconcile up from $230 -> $265 (+$35 adjustment)
    const adjUp = await useFinanceStore.getState().reconcileAccountBalance(wallet.id, 26_500);
    expect(adjUp!.adjustmentSign).toBe(1);
    expect(adjUp!.amountMinor).toBe(3_500);
    expect(useFinanceStore.getState().accounts.find((a) => a.id === wallet.id)!.currentBalanceMinor).toBe(26_500);

    // Reconcile to same value returns null (no-op)
    const noop = await useFinanceStore.getState().reconcileAccountBalance(wallet.id, 26_500);
    expect(noop).toBeNull();
  });

  test('editing, soft-deleting, and restoring transactions atomically reconcile balances', async () => {
    const accA = await useFinanceStore.getState().addAccount({
      name: 'Wallet A',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 50_000,
    });
    const accB = await useFinanceStore.getState().addAccount({
      name: 'Wallet B',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 100_000,
    });

    const tx = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor: 10_000,
      currencyCode: 'USD',
      accountId: accA.id,
      merchant: 'Groceries',
    });
    expect(useFinanceStore.getState().accounts.find((a) => a.id === accA.id)!.currentBalanceMinor).toBe(40_000);

    // Edit: switch account from A to B and change amount to $150
    await useFinanceStore.getState().updateTransaction(tx.id, {
      accountId: accB.id,
      amountMinor: 15_000,
    });
    expect(useFinanceStore.getState().accounts.find((a) => a.id === accA.id)!.currentBalanceMinor).toBe(50_000);
    expect(useFinanceStore.getState().accounts.find((a) => a.id === accB.id)!.currentBalanceMinor).toBe(85_000);

    // Soft delete reverses delta on B and sets undoToast
    await useFinanceStore.getState().deleteTransaction(tx.id);
    expect(useFinanceStore.getState().accounts.find((a) => a.id === accB.id)!.currentBalanceMinor).toBe(100_000);
    expect(useFinanceStore.getState().transactions).toHaveLength(0);
    expect(useFinanceStore.getState().undoToast?.transactionId).toBe(tx.id);

    // Restore reapplies delta on B and clears undoToast
    await useFinanceStore.getState().restoreTransaction(tx.id);
    expect(useFinanceStore.getState().accounts.find((a) => a.id === accB.id)!.currentBalanceMinor).toBe(85_000);
    expect(useFinanceStore.getState().transactions).toHaveLength(1);
    expect(useFinanceStore.getState().undoToast).toBeNull();
  });

  test('historical exchange rates are never hardcoded when missing and never mutated retroactively', async () => {
    const lbpWallet = await useFinanceStore.getState().addAccount({
      name: 'LBP Cash',
      type: 'cash',
      currencyCode: 'LBP',
      openingBalanceMinor: 5_000_000,
    });

    // No USD/LBP rate configured -> must store null (NEVER assume 89,500!)
    const txNoRate = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor: 895_000,
      currencyCode: 'LBP',
      accountId: lbpWallet.id,
      merchant: 'Bakery',
    });
    expect(txNoRate.exchangeRate).toBeNull();
    expect(txNoRate.convertedBaseAmountMinor).toBeNull();

    // Now user sets explicit rate USD -> LBP = 90,000
    await useFinanceStore.getState().setExchangeRate('USD', 'LBP', 90_000, 'manual');

    const txWithRate = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor: 900_000,
      currencyCode: 'LBP',
      accountId: lbpWallet.id,
      merchant: 'Cafe',
    });
    expect(txWithRate.exchangeRate).toBeCloseTo(1 / 90_000, 10);
    expect(txWithRate.convertedBaseAmountMinor).toBe(1000); // $10.00

    // Later user changes rate to 100,000 -> historical tx stays $10.00!
    await useFinanceStore.getState().setExchangeRate('USD', 'LBP', 100_000, 'manual');
    const storedHistorical = useFinanceStore.getState().transactions.find((t) => t.id === txWithRate.id)!;
    expect(storedHistorical.convertedBaseAmountMinor).toBe(1000);
  });

  test('recurring confirmation creates real transaction and blocks duplicate confirmation for same dueDate', async () => {
    const bank = await useFinanceStore.getState().addAccount({
      name: 'Bank',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 200_000,
    });

    const rule = await useFinanceStore.getState().addRecurringRule({
      title: 'Rent',
      type: 'expense',
      amountMinor: 85_000,
      currencyCode: 'USD',
      categoryId: 'cat_housing',
      accountId: bank.id,
      frequency: 'monthly',
      startDate: '2026-12-01',
    });

    const confirmedTx = await useFinanceStore
      .getState()
      .confirmRecurringOccurrence(rule.id, '2026-12-01');
    expect(confirmedTx.recurringId).toBe(rule.id);
    expect(confirmedTx.recurringOccurrenceDate).toBe('2026-12-01');
    expect(useFinanceStore.getState().accounts.find((a) => a.id === bank.id)!.currentBalanceMinor).toBe(115_000);
    expect(useFinanceStore.getState().recurringRules.find((r) => r.id === rule.id)!.nextDueDate).toBe('2027-01-01');

    // Second confirmation for same (ruleId, dueDate) MUST fail!
    await expect(
      useFinanceStore.getState().confirmRecurringOccurrence(rule.id, '2026-12-01'),
    ).rejects.toThrow(DuplicateRecurringOccurrenceError);
  });

  test('recurring rule with a past startDate advances nextDueDate to the next upcoming cycle', async () => {
    const { computeInitialNextDueDate } = await import('@/utils/date');
    expect(computeInitialNextDueDate('2026-11-30', 'monthly', null, '2026-12-26')).toBe('2026-12-30');
    expect(computeInitialNextDueDate('2026-10-30', 'monthly', null, '2026-12-26')).toBe('2026-12-30');
    expect(computeInitialNextDueDate('2026-12-26', 'monthly', null, '2026-12-26')).toBe('2026-12-26');
    expect(computeInitialNextDueDate('2027-01-15', 'monthly', null, '2026-12-26')).toBe('2027-01-15');
    expect(computeInitialNextDueDate('2025-11-30', 'yearly', null, '2026-12-26')).toBe('2027-11-30');
    expect(computeInitialNextDueDate('2026-12-01', 'weekly', null, '2026-12-26')).toBe('2026-12-29');

    const card = await useFinanceStore.getState().addAccount({
      name: 'Card',
      type: 'credit_card',
      currencyCode: 'USD',
      openingBalanceMinor: 0,
    });

    const rule = await useFinanceStore.getState().addRecurringRule({
      title: 'ChatGPT',
      type: 'expense',
      amountMinor: 2_000,
      currencyCode: 'USD',
      categoryId: 'cat_subscriptions',
      accountId: card.id,
      frequency: 'monthly',
      startDate: '2026-11-30',
      isSubscription: true,
    });

    expect(rule.startDate).toBe('2026-11-30');
    expect(rule.nextDueDate).toBe('2026-12-30');
  });

  test('savings goal contributions update goal balance cleanly without creating fake expenses', async () => {
    const goal = await useFinanceStore.getState().addSavingsGoal({
      name: 'Emergency Fund',
      targetAmountMinor: 100_000,
      currentAmountMinor: 40_000,
      currencyCode: 'USD',
    });

    await useFinanceStore.getState().recordGoalContribution({
      goalId: goal.id,
      amountMinor: 60_000,
      note: 'Bonus allocation',
    });

    const updated = useFinanceStore.getState().savingsGoals.find((g) => g.id === goal.id)!;
    expect(updated.currentAmountMinor).toBe(100_000);
    expect(updated.isCompleted).toBe(true);
    // Does not double-count as an expense transaction
    expect(useFinanceStore.getState().transactions).toHaveLength(0);

    // Over-withdrawal is rejected
    await expect(
      useFinanceStore.getState().recordGoalContribution({
        goalId: goal.id,
        amountMinor: -120_000,
      }),
    ).rejects.toThrow(LedgerValidationError);
  });

  test('wipeAllData resets ledger cleanly while keeping default categories', async () => {
    await useFinanceStore.getState().addAccount({
      name: 'Main Wallet',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 50_000,
    });
    expect(useFinanceStore.getState().accounts).toHaveLength(1);

    await useFinanceStore.getState().wipeAllData();
    const afterWipe = useFinanceStore.getState();
    expect(afterWipe.settings.hasCompletedOnboarding).toBe(false);
    expect(afterWipe.accounts).toHaveLength(0);
    expect(afterWipe.transactions).toHaveLength(0);
    expect(afterWipe.categories.length).toBeGreaterThan(15);
  });

  test('sync engine reports unconfigured honestly and resolves conflicts deterministically', () => {
    expect(isSupabaseConfigured()).toBe(false);

    expect(
      resolveSyncConflict(
        { version: 2, updatedAt: '2026-12-10T10:00:00Z', deletedAt: null },
        { version: 3, updatedAt: '2026-12-10T09:00:00Z', deletedAt: null },
      ),
    ).toBe('remote');

    expect(
      resolveSyncConflict(
        { version: 3, updatedAt: '2026-12-10T10:00:00Z', deletedAt: null },
        { version: 3, updatedAt: '2026-12-10T10:00:00Z', deletedAt: '2026-12-10T10:00:00Z' },
      ),
    ).toBe('remote');
  });

  test('deleteAccount succeeds only when account has no active recorded transactions', async () => {
    const bank = await useFinanceStore.getState().addAccount({
      name: 'Bank Account',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 100_000,
    });
    const mistakenCard = await useFinanceStore.getState().addAccount({
      name: 'Mistaken Debt Card',
      type: 'credit_card',
      currencyCode: 'USD',
      openingBalanceMinor: 0,
    });

    // Empty account can be deleted immediately
    await useFinanceStore.getState().deleteAccount(mistakenCard.id);
    expect(useFinanceStore.getState().accounts.some((a) => a.id === mistakenCard.id)).toBe(false);

    // Account with an active transaction cannot be deleted until the transaction is deleted
    const debtCard = await useFinanceStore.getState().addAccount({
      name: 'Debt Card',
      type: 'credit_card',
      currencyCode: 'USD',
      openingBalanceMinor: 0,
    });
    const tx = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor: 5_000,
      currencyCode: 'USD',
      accountId: debtCard.id,
      merchant: 'Coffee',
    });
    expect(useFinanceStore.getState().settings.lastUsedAccountId).toBe(debtCard.id);

    await expect(useFinanceStore.getState().deleteAccount(debtCard.id)).rejects.toThrow(
      LedgerValidationError,
    );
    expect(useFinanceStore.getState().accounts.some((a) => a.id === debtCard.id)).toBe(true);

    // Transfer destination also blocks deletion
    const transfer = await useFinanceStore.getState().addTransaction({
      type: 'transfer',
      amountMinor: 2_000,
      currencyCode: 'USD',
      accountId: bank.id,
      toAccountId: debtCard.id,
      merchant: 'Card payment',
    });
    await useFinanceStore.getState().deleteTransaction(tx.id);
    await expect(useFinanceStore.getState().deleteAccount(debtCard.id)).rejects.toThrow(
      LedgerValidationError,
    );

    // Once all transactions referencing the account are manually deleted, account deletion succeeds
    await useFinanceStore.getState().deleteTransaction(transfer.id);
    await useFinanceStore.getState().deleteAccount(debtCard.id);
    expect(useFinanceStore.getState().accounts.some((a) => a.id === debtCard.id)).toBe(false);

    // Deleting the last-used account clears lastUsedAccountId
    await useFinanceStore.getState().deleteAccount(bank.id);
    expect(useFinanceStore.getState().accounts.some((a) => a.id === bank.id)).toBe(false);
    expect(useFinanceStore.getState().settings.lastUsedAccountId).toBeNull();
  });

  test('deleteCategory removes category, promotes subcategories, unlinks transactions/rules, and deletes linked budgets', async () => {
    const wallet = await useFinanceStore.getState().addAccount({
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 50_000,
    });
    const parent = await useFinanceStore.getState().addCategory({
      name: 'Dining',
      kind: 'expense',
      icon: 'utensils',
      color: '#D97757',
    });
    const child = await useFinanceStore.getState().addCategory({
      name: 'Coffee',
      kind: 'expense',
      icon: 'coffee',
      color: '#C98A3A',
      parentId: parent.id,
    });
    const tx = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor: 1_500,
      currencyCode: 'USD',
      accountId: wallet.id,
      categoryId: parent.id,
      merchant: 'Bistro',
    });
    const budget = await useFinanceStore.getState().addBudget({
      name: 'Dining Budget',
      categoryIds: [parent.id],
      amountMinor: 30_000,
      currencyCode: 'USD',
      period: 'monthly',
    });
    const rule = await useFinanceStore.getState().addRecurringRule({
      title: 'Lunch Club',
      type: 'expense',
      amountMinor: 2_000,
      currencyCode: 'USD',
      accountId: wallet.id,
      categoryId: parent.id,
      frequency: 'monthly',
      startDate: '2026-12-20',
    });

    await useFinanceStore.getState().deleteCategory(parent.id);

    const state = useFinanceStore.getState();
    expect(state.categories.some((c) => c.id === parent.id)).toBe(false);
    expect(state.categories.find((c) => c.id === child.id)?.parentId).toBeNull();
    expect(state.transactions.find((t) => t.id === tx.id)?.categoryId).toBeNull();
    expect(state.budgets.some((b) => b.id === budget.id)).toBe(false);
    expect(state.recurringRules.find((r) => r.id === rule.id)?.categoryId).toBeNull();
  });

  test('account-linked savings goals start from and track the linked account balance', async () => {
    const savingsAcc = await useFinanceStore.getState().addAccount({
      name: 'Savings Vault',
      type: 'savings',
      currencyCode: 'USD',
      openingBalanceMinor: 200_000, // $2,000 already inside
    });

    const goal = await useFinanceStore.getState().addSavingsGoal({
      name: 'Reach $5k',
      targetAmountMinor: 500_000, // $5,000 target
      currencyCode: 'USD',
      linkedAccountId: savingsAcc.id,
    });

    // Starts from the account's existing $2,000 balance, not $0
    expect(goal.currentAmountMinor).toBe(200_000);
    expect(
      getGoalCurrentMinor(
        goal,
        useFinanceStore.getState().accounts,
        useFinanceStore.getState().exchangeRates,
      ),
    ).toBe(200_000);
    expect(isGoalCompleted(goal, 200_000)).toBe(false);

    // Adding $3,000 income to the linked account updates live goal progress to $5,000 (completed)
    await useFinanceStore.getState().addTransaction({
      type: 'income',
      amountMinor: 300_000,
      currencyCode: 'USD',
      accountId: savingsAcc.id,
      merchant: 'Bonus',
    });

    const liveMinor = getGoalCurrentMinor(
      goal,
      useFinanceStore.getState().accounts,
      useFinanceStore.getState().exchangeRates,
    );
    expect(liveMinor).toBe(500_000);
    expect(isGoalCompleted(goal, liveMinor)).toBe(true);
  });
});
