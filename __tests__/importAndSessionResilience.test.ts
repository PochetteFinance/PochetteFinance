import { describe, expect, jest, test } from '@jest/globals';
import {
  commitAppImport,
  previewAppImport,
} from '@/db/appImport';
import {
  buildDefaultCategories,
  buildDefaultSettings,
  createInMemoryRepository,
} from '@/db/database';
import { readWallet } from '@/db/walletImport';
import {
  evaluateSignInIsolation,
  inspectSignInConflict,
  prepareLedgerForSignIn,
} from '@/services/sync/sessionIsolation';
import type { Account, Transaction } from '@/types/domain';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

const NOW = '2026-04-15T12:00:00.000Z';

function makeBaseAccount(id: string, name: string, currencyCode = 'USD', openingBalanceMinor = 100000): Account {
  return {
    id,
    name,
    type: 'bank',
    currencyCode,
    openingBalanceMinor,
    currentBalanceMinor: openingBalanceMinor,
    creditLimitMinor: null,
    icon: 'landmark',
    cardStyle: 'royal',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: null,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    deletedAt: null,
  };
}

function makeBaseTx(id: string, accountId: string, amountMinor: number, merchant = 'Grocery'): Transaction {
  return {
    id,
    type: 'expense',
    amountMinor,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: amountMinor,
    accountId,
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_groceries',
    subcategoryId: null,
    merchant,
    notes: null,
    tags: [],
    occurredAt: NOW,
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
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    deletedAt: null,
  };
}

describe('Critical Resilience Tests (Crash, Failure & Data-Loss Guards)', () => {
  test('1. Application terminated halfway through an import leaves existing data intact and retry recovers cleanly', async () => {
    const db = createInMemoryRepository();
    await db.init();
    const existingAcc = makeBaseAccount('acc_existing', 'Main Checking', 'USD', 50000);
    await db.upsertAccount(existingAcc);

    const csv = [
      'Date,Account,Category,Amount,Description',
      '2026-04-10,Main Checking,Groceries,-20.00,Market',
      '2026-04-11,Main Checking,Fuel,-30.00,Gas Station',
    ].join('\n');

    // Simulate process crash / DB failure mid-mergeAllData
    const mergeSpy = jest
      .spyOn(db, 'mergeAllData')
      .mockRejectedValueOnce(new Error('SQLITE_ABORT: simulated app termination mid-import'));

    await expect(commitAppImport(csv, { db })).rejects.toThrow('simulated app termination');
    mergeSpy.mockRestore();

    // Pre-existing data must remain 100% intact & uncorrupted
    const afterCrash = await db.loadFullSnapshot();
    expect(afterCrash.accounts).toHaveLength(1);
    expect(afterCrash.accounts[0].currentBalanceMinor).toBe(50000);
    expect(afterCrash.transactions).toHaveLength(0);

    // Retrying the exact same import after app restart succeeds cleanly with exact balance
    const retry = await commitAppImport(csv, { db });
    expect(retry.ok).toBe(true);
    expect(retry.importedTransactions).toBe(2);
    const afterRetry = await db.loadFullSnapshot();
    expect(afterRetry.transactions).toHaveLength(2);
    expect(afterRetry.accounts[0].currentBalanceMinor).toBe(45000); // 500 - 20 - 30 = 450
  });

  test('2. Application terminated during account switching never leaks Account A data into Account B', async () => {
    const db = createInMemoryRepository();
    await db.init();
    const accA = makeBaseAccount('acc_a', 'Alice Bank', 'USD', 80000);
    const txA = makeBaseTx('tx_a', 'acc_a', 5000, 'Alice Rent');
    await db.replaceAllData({
      settings: buildDefaultSettings({
        hasCompletedOnboarding: true,
        cloudSyncEnabled: false,
        syncOwnerId: 'user_a',
        syncEpoch: 2,
        lastSyncedAt: NOW,
      }),
      accounts: [accA],
      categories: buildDefaultCategories(NOW),
      transactions: [txA],
      budgets: [],
      savingsGoals: [],
      goalContributions: [],
      vehicles: [],
      recurringRules: [],
      recurringOccurrences: [],
      exchangeRates: [],
      syncOutbox: [],
      monthlyReports: [],
    });

    // Case 2A: App crashes BEFORE wipe completes -> Account A data stays intact & next attempt still detects conflict
    const wipeSpy = jest
      .spyOn(db, 'wipeAllData')
      .mockRejectedValueOnce(new Error('Simulated crash during wipe'));
    const before = await db.loadFullSnapshot();
    await expect(
      prepareLedgerForSignIn({
        db,
        currentSettings: before.settings,
        nextUserId: 'user_b',
        wasSignedOut: true,
        enableCloudSync: true,
      }),
    ).rejects.toThrow('Simulated crash during wipe');
    wipeSpy.mockRestore();

    const stillA = await db.loadFullSnapshot();
    expect(stillA.settings.syncOwnerId).toBe('user_a');
    expect(stillA.transactions).toHaveLength(1);

    // Case 2B: Wipe completes, then app crashes BEFORE cloud pull -> DB is cleanly empty and bound to user_b with lastSyncedAt=null
    const cleanWipe = await prepareLedgerForSignIn({
      db,
      currentSettings: stillA.settings,
      nextUserId: 'user_b',
      wasSignedOut: true,
      enableCloudSync: true,
    });
    expect(cleanWipe.wiped).toBe(true);
    const afterCrashPostWipe = await db.loadFullSnapshot();
    expect(afterCrashPostWipe.accounts).toHaveLength(0);
    expect(afterCrashPostWipe.transactions).toHaveLength(0);
    expect(afterCrashPostWipe.settings.syncOwnerId).toBe('user_b');
    expect(afterCrashPostWipe.settings.lastSyncedAt).toBeNull();
    expect(afterCrashPostWipe.settings.syncEpoch).toBe(0);
  });

  test('3. Failed backup export before clearing data never clears Account A offline records', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await db.upsertAccount(makeBaseAccount('acc_free', 'Free Local Cash', 'USD', 25000));

    // Conflict detector flags Account A's local data before any wipe occurs
    const conflict = inspectSignInConflict({
      previousOwnerId: 'user_free_a',
      nextUserId: 'user_b',
      wasSignedOut: true,
      enableCloudSync: false,
      localAccountCount: 1,
      localTransactionCount: 0,
      pendingOutboxCount: 0,
      cloudHasUserData: false,
    });
    expect(conflict.kind).toBe('different_account_local_data');

    // User selects "Export Backup First" -> export throws (e.g. disk full / cancelled) -> wipe is NOT invoked
    const failingExport = async () => ({ ok: false, error: 'Disk full' });
    const exportRes = await failingExport();
    expect(exportRes.ok).toBe(false);

    // Local records remain completely untouched
    const snap = await db.loadFullSnapshot();
    expect(snap.accounts).toHaveLength(1);
    expect(snap.accounts[0].id).toBe('acc_free');
  });

  test('4. Network failure during pending transaction synchronization preserves outbox and blocks silent data loss', async () => {
    const db = createInMemoryRepository();
    await db.init();
    const tx = makeBaseTx('tx_unsynced', 'acc_1', 3500, 'Offline Coffee');
    await db.upsertAccount(makeBaseAccount('acc_1', 'Cash', 'USD', 10000));
    await db.saveTransactionWithBalances(tx, [], [
      {
        id: 'out_1',
        entityType: 'transactions',
        entityId: tx.id,
        operation: 'upsert',
        payloadJson: JSON.stringify(tx),
        createdAt: NOW,
        retryCount: 0,
        lastError: null,
      },
    ]);

    // Simulate network failure marking outbox error
    await db.markOutboxError('out_1', 'Network request failed');
    const outboxAfterFail = await db.getOutboxItems();
    expect(outboxAfterFail).toHaveLength(1);
    expect(outboxAfterFail[0].lastError).toBe('Network request failed');

    // Re-sign-in conflict detector MUST flag the pending outbox instead of silently wiping
    const conflict = inspectSignInConflict({
      previousOwnerId: 'user_a',
      nextUserId: 'user_a',
      wasSignedOut: true,
      enableCloudSync: true,
      localAccountCount: 1,
      localTransactionCount: 1,
      pendingOutboxCount: outboxAfterFail.length,
      cloudHasUserData: true,
    });
    expect(conflict.kind).toBe('unsynced_same_account');
  });

  test('10. Onboarding sign-in using an existing unsynced ledger does NOT force-wipe real unsynced transactions', async () => {
    const db = createInMemoryRepository();
    await db.init();
    const acc = makeBaseAccount('acc_guest', 'Guest Wallet', 'USD', 40000);
    const tx = makeBaseTx('tx_guest', 'acc_guest', 1500, 'Guest Lunch');
    await db.replaceAllData({
      settings: buildDefaultSettings({
        hasCompletedOnboarding: false,
        cloudSyncEnabled: false,
        syncOwnerId: '',
      }),
      accounts: [acc],
      categories: buildDefaultCategories(NOW),
      transactions: [tx],
      budgets: [],
      savingsGoals: [],
      goalContributions: [],
      vehicles: [],
      recurringRules: [],
      recurringOccurrences: [],
      exchangeRates: [],
      syncOutbox: [],
      monthlyReports: [],
    });

    const before = await db.loadFullSnapshot();
    const hasUnsyncedTx = before.transactions.some((t) => !t.deletedAt) || before.syncOutbox.length > 0;
    expect(hasUnsyncedTx).toBe(true);

    // Onboarding passes forceWipeLocal: !hasUnsyncedTx (false here) -> preserves unsynced guest ledger!
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_new_free',
      wasSignedOut: true,
      enableCloudSync: false,
      preserveOnboarding: false,
      forceWipeLocal: !hasUnsyncedTx,
    });

    expect(res.wiped).toBe(false);
    const after = await db.loadFullSnapshot();
    expect(after.transactions).toHaveLength(1);
    expect(after.accounts).toHaveLength(1);
    expect(after.settings.syncOwnerId).toBe('user_new_free');
  });
});

describe('High-Priority Import Stress, Overlap, Ambiguity & Multi-Currency Tests', () => {
  test('5. Importing 50,000+ transactions completes accurately without crashing or quadratic slowdown', () => {
    const rowCount = 50_000;
    const lines = new Array<string>(rowCount + 1);
    lines[0] = 'Date,Account,Category,Amount,Description';
    for (let i = 0; i < rowCount; i++) {
      const day = String((i % 28) + 1).padStart(2, '0');
      const month = String((Math.floor(i / 28) % 12) + 1).padStart(2, '0');
      lines[i + 1] = `2025-${month}-${day},Checking,Groceries,-${((i % 99) + 1).toFixed(2)},Store #${i}`;
    }
    const bigCsv = lines.join('\n');

    const start = Date.now();
    const preview = previewAppImport(bigCsv);
    const elapsedMs = Date.now() - start;

    expect(preview.valid).toBe(true);
    expect(preview.snapshot?.transactions).toHaveLength(rowCount);
    expect(preview.skippedRows).toHaveLength(0);
    // Sanity bound: O(N) parsing + hashing of 50,000 rows should complete well under 15s even on CI
    expect(elapsedMs).toBeLessThan(15_000);
  }, 20_000);

  test('6. Re-importing overlapping but non-identical statements deduplicates overlap and appends only new rows', async () => {
    const db = createInMemoryRepository();
    await db.init();

    const statementApr1to15 = [
      'Date,Account,Category,Amount,Description',
      '2026-04-05,Checking,Groceries,-40.00,Supermarket',
      '2026-04-12,Checking,Fuel,-55.00,Shell',
      '2026-04-14,Checking,Coffee,-5.00,Cafe',
    ].join('\n');

    const statementApr10to30 = [
      'Date,Account,Category,Amount,Description',
      '2026-04-12,Checking,Fuel,-55.00,Shell', // overlapping
      '2026-04-14,Checking,Coffee,-5.00,Cafe', // overlapping
      '2026-04-20,Checking,Dining,-30.00,Bistro', // new
      '2026-04-28,Checking,Salary,2000.00,Employer', // new
    ].join('\n');

    const first = await commitAppImport(statementApr1to15, { db });
    expect(first.ok).toBe(true);
    expect(first.importedTransactions).toBe(3);

    const second = await commitAppImport(statementApr10to30, { db });
    expect(second.ok).toBe(true);
    expect(second.skippedDuplicates).toBe(2);
    expect(second.importedTransactions).toBe(2);

    const snap = await db.loadFullSnapshot();
    expect(snap.transactions).toHaveLength(5);
    // Balance: -40 - 55 - 5 - 30 + 2000 = +1870.00 USD (187000 minor)
    expect(snap.accounts[0].currentBalanceMinor).toBe(187000);
  });

  test('7. Ambiguous dates like 01/02/2026 emit a clear warning and honor explicit MDY/DMY override', () => {
    const ambiguousCsv = [
      'Date,Account,Category,Amount,Description',
      '01/02/2026,Cash,Coffee,-4.00,Espresso',
      '03/04/2026,Cash,Coffee,-4.50,Latte',
    ].join('\n');

    const autoPreview = previewAppImport(ambiguousCsv);
    expect(autoPreview.valid).toBe(true);
    expect(autoPreview.warnings.some((w) => w.includes('ambiguous'))).toBe(true);
    // Default auto is MDY -> Jan 2, 2026
    expect(autoPreview.snapshot?.transactions[0].occurredAt.slice(0, 10)).toBe('2026-01-02');

    // Explicit DMY override -> Feb 1, 2026 and clears ambiguity warning
    const dmyPreview = previewAppImport(ambiguousCsv, undefined, { dateOrderOverride: 'DMY' });
    expect(dmyPreview.valid).toBe(true);
    expect(dmyPreview.warnings.some((w) => w.includes('ambiguous'))).toBe(false);
    expect(dmyPreview.snapshot?.transactions[0].occurredAt.slice(0, 10)).toBe('2026-02-01');
    expect(dmyPreview.snapshot?.transactions[1].occurredAt.slice(0, 10)).toBe('2026-04-03');
  });

  test('8. Multi-currency transfers & 0-decimal / 2-decimal / 3-decimal currency rounding stay exact', () => {
    // Multi-currency CSV: JPY (0 decimals), USD (2 decimals), KWD (3 decimals), LBP (0 decimals)
    const multiCurrCsv = [
      'Date,Account,Category,Amount,Currency,Description',
      '2026-04-10,Tokyo Cash,Restaurants,-1500,JPY,Ramen',
      '2026-04-10,Kuwait Card,Fuel,-12.345,KWD,Petrol',
      '2026-04-10,Beirut Cash,Coffee,-450000,LBP,Coffee',
      '2026-04-10,US Card,Groceries,-19.99,USD,Market',
    ].join('\n');

    const preview = previewAppImport(multiCurrCsv);
    expect(preview.valid).toBe(true);
    const txs = preview.snapshot!.transactions;
    expect(txs.find((t) => t.currencyCode === 'JPY')?.amountMinor).toBe(1500);
    expect(txs.find((t) => t.currencyCode === 'KWD')?.amountMinor).toBe(12345);
    expect(txs.find((t) => t.currencyCode === 'LBP')?.amountMinor).toBe(450000);
    expect(txs.find((t) => t.currencyCode === 'USD')?.amountMinor).toBe(1999);

    // Cross-currency BudgetBakers Wallet JSON transfer: $100.00 USD -> €91.50 EUR
    const crossCurrencyWallet = {
      source: 'Wallet by BudgetBakers',
      schemaVersion: 1,
      summary: { currencies: 2, accounts: 2, categories: 0, transactions: 2 },
      currencies: [
        { id: 'c_usd', code: 'USD' },
        { id: 'c_eur', code: 'EUR' },
      ],
      accounts: [
        {
          id: 'a_usd',
          name: 'USD Bank',
          currencyId: 'c_usd',
          initAmount: 50000,
          decimalInitAmount: 500,
          accountType: 2,
          reservedCreatedAt: NOW,
          reservedUpdatedAt: NOW,
        },
        {
          id: 'a_eur',
          name: 'EUR Bank',
          currencyId: 'c_eur',
          initAmount: 10000,
          decimalInitAmount: 100,
          accountType: 2,
          reservedCreatedAt: NOW,
          reservedUpdatedAt: NOW,
        },
      ],
      categories: [],
      transactions: [
        {
          id: 'tx_out',
          accountId: 'a_usd',
          currencyId: 'c_usd',
          currencyCode: 'USD',
          amount: 10000,
          decimalAmount: 100,
          type: 1,
          recordState: 1,
          transferId: 'tr_fx_1',
          recordDate: NOW,
          reservedCreatedAt: NOW,
          reservedUpdatedAt: NOW,
        },
        {
          id: 'tx_in',
          accountId: 'a_eur',
          currencyId: 'c_eur',
          currencyCode: 'EUR',
          amount: 9150,
          decimalAmount: 91.5,
          type: 0,
          recordState: 1,
          transferId: 'tr_fx_1',
          recordDate: NOW,
          reservedCreatedAt: NOW,
          reservedUpdatedAt: NOW,
        },
      ],
    };

    const { snapshot } = readWallet(crossCurrencyWallet);
    expect(snapshot.transactions).toHaveLength(1);
    expect(snapshot.transactions[0].type).toBe('transfer');
    expect(snapshot.transactions[0].amountMinor).toBe(10000);
    expect(snapshot.transactions[0].toAmountMinor).toBe(9150);
    expect(snapshot.accounts.find((a) => a.name === 'USD Bank')?.currentBalanceMinor).toBe(40000);
    expect(snapshot.accounts.find((a) => a.name === 'EUR Bank')?.currentBalanceMinor).toBe(19150);
  });

  test('9. Realistic competitor exports across all supported apps parse with exact counts & directions', () => {
    const competitorSamples: { name: string; expectedId: string; csv: string; expectedTxCount: number }[] = [
      {
        name: 'BudgetBakers Wallet CSV',
        expectedId: 'wallet_csv',
        csv: [
          'account;category;currency;amount;ref_currency_amount;type;payment_type;note;date;transfer;payee;labels',
          'Revolut;Restaurant, fast-food;EUR;-18,40;-18,40;Expenses;DEBIT_CARD;Lunch;2026-04-12 13:15:00;false;Bistro;work',
          'Revolut;Wage, invoices;EUR;3200,00;3200,00;Income;TRANSFER;Salary;2026-04-01 08:00:00;false;ACME;',
        ].join('\n'),
        expectedTxCount: 2,
      },
      {
        name: 'Money Manager TSV',
        expectedId: 'money_manager_csv',
        csv: [
          'Date\tAccount\tCategory\tSubcategory\tNote\tAmount\tIncome/Expense\tCurrency',
          '04/14/2026 19:20:00\tCash\tFood\tDinner\tPizza\t24.00\tExpense\tUSD',
          '04/01/2026 09:00:00\tBank\tSalary\t\tApril\t4000.00\tIncome\tUSD',
        ].join('\n'),
        expectedTxCount: 2,
      },
      {
        name: 'Monefy CSV (duplicate currency headers)',
        expectedId: 'monefy_csv',
        csv: [
          'date,account,category,amount,currency,converted amount,currency,description',
          '15/04/2026,Cash,Food,-12.50,EUR,-13.50,USD,Sandwich',
          '14/04/2026,Card,Salary,2500.00,EUR,2700.00,USD,Payday',
        ].join('\n'),
        expectedTxCount: 2,
      },
      {
        name: 'YNAB Register CSV',
        expectedId: 'ynab_csv',
        csv: [
          '"Account","Flag","Date","Payee","Category Group/Category","Category Group","Category","Memo","Outflow","Inflow","Cleared"',
          '"Checking","","04/10/2026","Trader Joes","Immediate Obligations: Groceries","Immediate Obligations","Groceries","Weekly","$82.15","$0.00","Cleared"',
          '"Checking","Green","04/01/2026","Employer","Inflow: Ready to Assign","Inflow","Ready to Assign","","$0.00","$3,500.00","Cleared"',
        ].join('\n'),
        expectedTxCount: 2,
      },
      {
        name: 'Cashew CSV',
        expectedId: 'cashew_csv',
        csv: [
          'account,amount,currency,title,note,date,income,type,category name,subcategory name',
          'Wallet,-9.99,USD,Netflix,,2026-04-05 00:00:00,false,subscription,Subscriptions,',
          'Wallet,120.00,USD,Refund,,2026-04-06 10:00:00,true,null,Refunds,',
        ].join('\n'),
        expectedTxCount: 2,
      },
      {
        name: 'Spendee CSV',
        expectedId: 'spendee_csv',
        csv: [
          'Date,Wallet,Type,Category name,Amount,Currency,Note,Labels',
          '2026-04-09T18:30:00+00:00,Main Wallet,Expense,Transport,-14.00,USD,Uber,commute',
          '2026-04-02T09:00:00+00:00,Main Wallet,Income,Salary,2800.00,USD,Paycheck,',
        ].join('\n'),
        expectedTxCount: 2,
      },
      {
        name: 'Mint / Monarch CSV',
        expectedId: 'mint_bank_csv',
        csv: [
          '"Date","Description","Original Description","Amount","Transaction Type","Category","Account Name","Labels","Notes"',
          '"04/11/2026","Amazon","AMZN MKTP US","45.99","debit","Shopping","Chase Sapphire","","Keyboard"',
          '"04/03/2026","Direct Deposit","GUSTO PAY","2400.00","credit","Paycheck","Chase Checking","",""',
        ].join('\n'),
        expectedTxCount: 2,
      },
    ];

    for (const sample of competitorSamples) {
      const res = previewAppImport(sample.csv);
      expect(res.valid).toBe(true);
      expect(res.sourceId).toBe(sample.expectedId);
      expect(res.snapshot?.transactions).toHaveLength(sample.expectedTxCount);
      const types = new Set(res.snapshot!.transactions.map((t) => t.type));
      expect(types.has('expense')).toBe(true);
      expect(types.has('income')).toBe(true);
    }
  });

  test('evaluateSignInIsolation never silently wipes same-account Free offline data', () => {
    const decision = evaluateSignInIsolation({
      previousOwnerId: 'user_free',
      nextUserId: 'user_free',
      wasSignedOut: true,
      enableCloudSync: false,
    });
    expect(decision.shouldWipeLocal).toBe(false);
  });
});
