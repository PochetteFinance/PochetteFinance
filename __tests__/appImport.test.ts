import { describe, expect, jest, test } from '@jest/globals';
import {
  commitAppImport,
  detectCsvDelimiter,
  parseDelimitedTable,
  parseFlexibleAmountMajor,
  parseFlexibleDateIso,
  previewAppImport,
} from '@/db/appImport';
import { buildCsvExport } from '@/db/backup';
import {
  buildDefaultCategories,
  buildDefaultSettings,
  createInMemoryRepository,
  type DatabaseSnapshot,
} from '@/db/database';
import { readWallet } from '@/db/walletImport';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

function makeBaseSnapshot(): DatabaseSnapshot {
  const nowIso = '2026-04-01T00:00:00.000Z';
  return {
    settings: buildDefaultSettings({ baseCurrency: 'USD', hasCompletedOnboarding: true }),
    accounts: [],
    categories: buildDefaultCategories(nowIso),
    transactions: [],
    budgets: [],
    savingsGoals: [],
    goalContributions: [],
    vehicles: [],
    recurringRules: [],
    recurringOccurrences: [],
    exchangeRates: [],
    syncOutbox: [],
    monthlyReports: [],
  };
}

describe('App Import — Parsing Primitives (Delimiters, Numbers, Dates)', () => {
  test('auto-detects comma, semicolon, and tab delimiters and parses quoted values', () => {
    expect(detectCsvDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(detectCsvDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectCsvDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');

    const parsed = parseDelimitedTable('Date;Note;Amount\n2026-04-10;"Coffee, ""Large""";-4,50');
    expect(parsed.delimiter).toBe(';');
    expect(parsed.headers).toEqual(['Date', 'Note', 'Amount']);
    expect(parsed.rows).toEqual([['2026-04-10', 'Coffee, "Large"', '-4,50']]);
  });

  test('parses US, European, accounting negative, and currency-prefixed amounts', () => {
    expect(parseFlexibleAmountMajor('1,234.56')).toBeCloseTo(1234.56, 2);
    expect(parseFlexibleAmountMajor('1.234,56')).toBeCloseTo(1234.56, 2);
    expect(parseFlexibleAmountMajor('-45,90')).toBeCloseTo(-45.9, 2);
    expect(parseFlexibleAmountMajor('($120.00)')).toBeCloseTo(-120, 2);
    expect(parseFlexibleAmountMajor('€ 18,75')).toBeCloseTo(18.75, 2);
    expect(parseFlexibleAmountMajor('USD -19.99')).toBeCloseTo(-19.99, 2);
    expect(parseFlexibleAmountMajor('1.000.000')).toBe(1000000);
  });

  test('parses ISO, US MDY, European DMY, and dotted dates accurately', () => {
    expect(parseFlexibleDateIso('2026-04-15 14:30:00')?.slice(0, 16)).toBe('2026-04-15T14:30');
    expect(parseFlexibleDateIso('15/04/2026', null, 'DMY')?.slice(0, 10)).toBe('2026-04-15');
    expect(parseFlexibleDateIso('04/15/2026', null, 'MDY')?.slice(0, 10)).toBe('2026-04-15');
    expect(parseFlexibleDateIso('25.12.2026')?.slice(0, 10)).toBe('2026-12-25');
  });
});

describe('App Import — Multi-App Presets & Smart Category/Transfer Mapping', () => {
  test('imports BudgetBakers Wallet CSV (semicolon-delimited) with paired transfers and category matching', () => {
    const csv = [
      'account;category;currency;amount;ref_currency_amount;type;payment_type;note;date;transfer;payee;labels',
      'Cash;Groceries;USD;-42.50;-42.50;Expenses;CASH;Weekly shop;2026-04-10 10:15:00;false;Spinneys;home',
      'Bank;Salary;USD;2500.00;2500.00;Income;TRANSFER;April pay;2026-04-01 09:00:00;false;Employer;',
      'Bank;Transfer;USD;-300.00;-300.00;Expenses;TRANSFER;ATM;2026-04-05 11:00:00;true;;',
      'Cash;Transfer;USD;300.00;300.00;Income;TRANSFER;ATM;2026-04-05 11:00:00;true;;',
    ].join('\n');

    const preview = previewAppImport(csv, makeBaseSnapshot());
    expect(preview.valid).toBe(true);
    expect(preview.sourceId).toBe('wallet_csv');
    expect(preview.snapshot?.transactions).toHaveLength(3); // 2 regular + 1 paired transfer
    const transfer = preview.snapshot?.transactions.find((t) => t.type === 'transfer');
    expect(transfer).toBeDefined();
    expect(transfer?.amountMinor).toBe(30000);
    const grocery = preview.snapshot?.transactions.find((t) => t.merchant === 'Spinneys');
    expect(grocery?.categoryId).toBe('cat_groceries');
    expect(grocery?.tags).toEqual(['home']);
  });

  test('imports YNAB Register CSV with Outflow/Inflow columns and paired Transfer : Account rows', () => {
    const csv = [
      'Account,Flag,Date,Payee,Category Group/Category,Memo,Outflow,Inflow',
      'Checking,,04/12/2026,Whole Foods,Food: Groceries,Produce,$64.20,$0.00',
      'Checking,,04/01/2026,Acme Corp,Inflow: Ready to Assign,Salary,$0.00,$3000.00',
      'Checking,,04/03/2026,Transfer : Savings,,Move to savings,$500.00,$0.00',
      'Savings,,04/03/2026,Transfer : Checking,,Move to savings,$0.00,$500.00',
    ].join('\n');

    const preview = previewAppImport(csv, makeBaseSnapshot());
    expect(preview.valid).toBe(true);
    expect(preview.sourceId).toBe('ynab_csv');
    expect(preview.snapshot?.transactions).toHaveLength(3);
    const txTransfer = preview.snapshot?.transactions.find((t) => t.type === 'transfer');
    expect(txTransfer?.amountMinor).toBe(50000);
    const grocery = preview.snapshot?.transactions.find((t) => t.merchant === 'Whole Foods');
    expect(grocery?.categoryId).toBe('cat_groceries');
  });

  test('imports Money Manager, Monefy, Cashew, Spendee, and Mint/Bank CSVs accurately', () => {
    // Money Manager
    const mm = [
      'Date,Account,Category,Subcategory,Note,Amount,Income/Expense,Currency',
      '2026-04-10,Cash,Food,Lunch,Burger,15.50,Expense,USD',
      '2026-04-01,Bank,Salary,,Monthly,2000,Income,USD',
    ].join('\n');
    const mmRes = previewAppImport(mm, makeBaseSnapshot());
    expect(mmRes.valid).toBe(true);
    expect(mmRes.sourceId).toBe('money_manager_csv');
    expect(mmRes.snapshot?.transactions).toHaveLength(2);
    expect(mmRes.snapshot?.transactions[0].categoryId).toBe('cat_restaurants');

    // Monefy
    const monefy = [
      'date,account,category,amount,currency,converted amount,currency,description',
      '14/04/2026,Cash,Fuel,-35.00,USD,-35.00,USD,Total Station',
    ].join('\n');
    const monefyRes = previewAppImport(monefy, makeBaseSnapshot());
    expect(monefyRes.valid).toBe(true);
    expect(monefyRes.sourceId).toBe('monefy_csv');
    expect(monefyRes.snapshot?.transactions[0].categoryId).toBe('cat_fuel');

    // Cashew
    const cashew = [
      'account,amount,currency,title,note,date,income,type,category name,subcategory name',
      'Main Card,-12.00,USD,Spotify,Monthly,2026-04-09,false,expense,Subscriptions,',
      'Main Card,150.00,USD,Logo Design,,2026-04-08,true,income,Freelance,',
    ].join('\n');
    const cashewRes = previewAppImport(cashew, makeBaseSnapshot());
    expect(cashewRes.valid).toBe(true);
    expect(cashewRes.sourceId).toBe('cashew_csv');
    expect(cashewRes.snapshot?.transactions[0].type).toBe('expense');
    expect(cashewRes.snapshot?.transactions[1].type).toBe('income');

    // Spendee
    const spendee = [
      'Date,Wallet,Type,Category name,Amount,Currency,Note,Labels',
      '2026-04-11,Euro Wallet,Expense,Coffee,-4.50,EUR,Espresso,morning',
    ].join('\n');
    const spendeeRes = previewAppImport(spendee, makeBaseSnapshot());
    expect(spendeeRes.valid).toBe(true);
    expect(spendeeRes.sourceId).toBe('spendee_csv');
    expect(spendeeRes.snapshot?.transactions[0].currencyCode).toBe('EUR');
    expect(spendeeRes.snapshot?.transactions[0].categoryId).toBe('cat_coffee');

    // Mint / Bank CSV
    const mint = [
      'Date,Description,Original Description,Amount,Transaction Type,Category,Account Name,Labels,Notes',
      '04/14/2026,Starbucks,STARBUCKS #123,6.75,debit,Coffee Shops,Visa Card,,Latte',
      '04/01/2026,Payroll,ACME PAYROLL,3200.00,credit,Paycheck,Checking,,',
    ].join('\n');
    const mintRes = previewAppImport(mint, makeBaseSnapshot());
    expect(mintRes.valid).toBe(true);
    expect(mintRes.sourceId).toBe('mint_bank_csv');
    expect(mintRes.snapshot?.transactions[0].type).toBe('expense');
    expect(mintRes.snapshot?.transactions[1].type).toBe('income');
    expect(mintRes.snapshot?.transactions[1].categoryId).toBe('cat_salary');
  });

  test('round-trips Pochette exported CSV cleanly', () => {
    const base = makeBaseSnapshot();
    const acc = {
      id: 'acc_1',
      name: 'Cash',
      type: 'cash' as const,
      currencyCode: 'USD',
      openingBalanceMinor: 10000,
      currentBalanceMinor: 8500,
      creditLimitMinor: null,
      icon: 'banknote',
      cardStyle: 'graphite' as const,
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 0,
      notes: null,
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
      version: 1,
      deletedAt: null,
    };
    const tx = {
      id: 'tx_1',
      type: 'expense' as const,
      amountMinor: 1500,
      adjustmentSign: null,
      currencyCode: 'USD',
      baseCurrencyCode: 'USD',
      exchangeRate: 1,
      convertedBaseAmountMinor: 1500,
      accountId: 'acc_1',
      toAccountId: null,
      toAmountMinor: null,
      toCurrencyCode: null,
      categoryId: 'cat_groceries',
      subcategoryId: null,
      merchant: 'Local Market',
      notes: 'Fruit',
      tags: ['fresh'],
      occurredAt: '2026-04-12T10:30:00.000Z',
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
      createdAt: '2026-04-12T10:30:00.000Z',
      updatedAt: '2026-04-12T10:30:00.000Z',
      version: 1,
      deletedAt: null,
    };
    const exportedCsv = buildCsvExport([tx], [acc], base.categories);
    const reimported = previewAppImport(exportedCsv, base);
    expect(reimported.valid).toBe(true);
    expect(reimported.sourceId).toBe('pochette_csv');
    expect(reimported.snapshot?.transactions).toHaveLength(1);
    expect(reimported.snapshot?.transactions[0].amountMinor).toBe(1500);
    expect(reimported.snapshot?.transactions[0].merchant).toBe('Local Market');
  });

  test('supports custom CSV column mapping, sign inversion, duplicate protection, and balance recalculation', async () => {
    const customCsv = [
      'When;Shop;Cost',
      '2026-04-10;Bakery;12,50',
      '2026-04-11;Bookstore;27,50',
    ].join('\n');

    const db = createInMemoryRepository();
    await db.init();

    const opts = {
      mappingOverride: { date: 0, merchant: 1, amount: 2 },
      defaultCurrency: 'EUR',
      defaultAccountName: 'Euro Card',
      invertAmountSign: true,
      db,
    };

    const first = await commitAppImport(customCsv, opts);
    expect(first.ok).toBe(true);
    expect(first.importedTransactions).toBe(2);
    expect(first.importedAccounts).toBe(1);

    const afterFirst = await db.loadFullSnapshot();
    const euroCard = afterFirst.accounts.find((a) => a.name === 'Euro Card');
    expect(euroCard?.currencyCode).toBe('EUR');
    // 0 opening - 12.50 - 27.50 = -40.00 EUR (-4000 minor)
    expect(euroCard?.currentBalanceMinor).toBe(-4000);

    // Re-importing the exact same CSV skips duplicates cleanly
    const second = await commitAppImport(customCsv, opts);
    expect(second.ok).toBe(true);
    expect(second.skippedDuplicates).toBe(2);
    expect(second.importedTransactions).toBe(0);
    const afterSecond = await db.loadFullSnapshot();
    expect(afterSecond.transactions).toHaveLength(2);
  });

  test('upgraded BudgetBakers Wallet JSON importer supports multi-currency accounts', () => {
    const walletJson = {
      source: 'Wallet by BudgetBakers',
      schemaVersion: 1,
      summary: { currencies: 2, accounts: 2, categories: 1, transactions: 2 },
      currencies: [
        { id: 'c_usd', code: 'USD' },
        { id: 'c_eur', code: 'EUR' },
      ],
      accounts: [
        {
          id: 'a_usd',
          name: 'USD Cash',
          currencyId: 'c_usd',
          initAmount: 10000,
          decimalInitAmount: 100,
          accountType: 1,
          reservedCreatedAt: '2026-04-01T00:00:00.000Z',
          reservedUpdatedAt: '2026-04-01T00:00:00.000Z',
        },
        {
          id: 'a_eur',
          name: 'EUR Bank',
          currencyId: 'c_eur',
          initAmount: 20000,
          decimalInitAmount: 200,
          accountType: 2,
          reservedCreatedAt: '2026-04-01T00:00:00.000Z',
          reservedUpdatedAt: '2026-04-01T00:00:00.000Z',
        },
      ],
      categories: [
        {
          id: 'cat_1',
          name: 'Dining',
          color: '#D97757',
          reservedCreatedAt: '2026-04-01T00:00:00.000Z',
          reservedUpdatedAt: '2026-04-01T00:00:00.000Z',
        },
      ],
      transactions: [
        {
          id: 't_1',
          accountId: 'a_usd',
          categoryId: 'cat_1',
          categoryName: 'Dining',
          currencyId: 'c_usd',
          currencyCode: 'USD',
          amount: 2500,
          decimalAmount: 25,
          type: 1,
          recordState: 1,
          recordDate: '2026-04-10T12:00:00.000Z',
          reservedCreatedAt: '2026-04-10T12:00:00.000Z',
          reservedUpdatedAt: '2026-04-10T12:00:00.000Z',
        },
        {
          id: 't_2',
          accountId: 'a_eur',
          categoryId: 'cat_1',
          categoryName: 'Dining',
          currencyId: 'c_eur',
          currencyCode: 'EUR',
          amount: 1500,
          decimalAmount: 15,
          type: 1,
          recordState: 1,
          recordDate: '2026-04-11T12:00:00.000Z',
          reservedCreatedAt: '2026-04-11T12:00:00.000Z',
          reservedUpdatedAt: '2026-04-11T12:00:00.000Z',
        },
      ],
    };

    const { snapshot } = readWallet(walletJson, makeBaseSnapshot());
    expect(snapshot.accounts).toHaveLength(2);
    expect(snapshot.accounts.find((a) => a.name === 'USD Cash')?.currentBalanceMinor).toBe(7500);
    expect(snapshot.accounts.find((a) => a.name === 'EUR Bank')?.currentBalanceMinor).toBe(18500);
  });

  test('BudgetBakers Wallet JSON splits categories used for both income and expenses cleanly', () => {
    const walletJson = {
      source: 'Wallet by BudgetBakers',
      schemaVersion: 1,
      summary: { currencies: 1, accounts: 1, categories: 1, transactions: 2 },
      currencies: [{ id: 'c_usd', code: 'USD' }],
      accounts: [
        {
          id: 'a_1',
          name: 'Cash',
          currencyId: 'c_usd',
          initAmount: 10000,
          decimalInitAmount: 100,
          accountType: 1,
          reservedCreatedAt: '2026-04-01T00:00:00.000Z',
          reservedUpdatedAt: '2026-04-01T00:00:00.000Z',
        },
      ],
      categories: [
        {
          id: 'cat_gifts',
          name: 'Gifts',
          color: '#B36B7C',
          reservedCreatedAt: '2026-04-01T00:00:00.000Z',
          reservedUpdatedAt: '2026-04-01T00:00:00.000Z',
        },
      ],
      transactions: [
        {
          id: 't_exp',
          accountId: 'a_1',
          categoryId: 'cat_gifts',
          categoryName: 'Gifts',
          currencyId: 'c_usd',
          currencyCode: 'USD',
          amount: 2000,
          decimalAmount: 20,
          type: 1,
          recordState: 1,
          recordDate: '2026-04-10T12:00:00.000Z',
          reservedCreatedAt: '2026-04-10T12:00:00.000Z',
          reservedUpdatedAt: '2026-04-10T12:00:00.000Z',
        },
        {
          id: 't_inc',
          accountId: 'a_1',
          categoryId: 'cat_gifts',
          categoryName: 'Gifts',
          currencyId: 'c_usd',
          currencyCode: 'USD',
          amount: 5000,
          decimalAmount: 50,
          type: 0,
          recordState: 1,
          recordDate: '2026-04-11T12:00:00.000Z',
          reservedCreatedAt: '2026-04-11T12:00:00.000Z',
          reservedUpdatedAt: '2026-04-11T12:00:00.000Z',
        },
      ],
    };

    const { snapshot, warnings } = readWallet(walletJson, makeBaseSnapshot());
    expect(snapshot.categories).toHaveLength(2);
    expect(snapshot.categories.find((c) => c.id === 'wallet_cat_gifts')?.kind).toBe('expense');
    expect(snapshot.categories.find((c) => c.id === 'wallet_cat_gifts_inc')?.kind).toBe('income');
    expect(snapshot.transactions.find((t) => t.id === 'wallet_t_exp')?.categoryId).toBe('wallet_cat_gifts');
    expect(snapshot.transactions.find((t) => t.id === 'wallet_t_inc')?.categoryId).toBe('wallet_cat_gifts_inc');
    expect(warnings.some((w) => w.includes('split into matching income & expense categories'))).toBe(true);
  });
});

describe('App Import — Real-World Edge Cases & Safety Guarantees', () => {
  test('preserves two identical same-day purchases while still blocking duplicate file re-imports', async () => {
    const csv = [
      'Date,Merchant,Category,Account,Amount',
      '2026-04-14,Starbucks,Coffee,Cash,-4.50',
      '2026-04-14,Starbucks,Coffee,Cash,-4.50',
    ].join('\r\n');

    const db = createInMemoryRepository();
    await db.init();

    const first = await commitAppImport(csv, { db });
    expect(first.ok).toBe(true);
    expect(first.importedTransactions).toBe(2);

    const second = await commitAppImport(csv, { db });
    expect(second.ok).toBe(true);
    expect(second.importedTransactions).toBe(0);
    expect(second.skippedDuplicates).toBe(2);

    const snap = await db.loadFullSnapshot();
    expect(snap.transactions).toHaveLength(2);
  });

  test('handles UTF-8 BOM, CRLF line endings, quoted multi-line notes, and skips invalid rows gracefully', () => {
    const csv =
      '\uFEFFDate,Description,Amount,Transaction Type,Category,Account Name,Notes\r\n' +
      '2026-04-10,"Corner Deli",18.25,debit,Groceries,Checking,"Line 1\r\nLine 2"\r\n' +
      'not-a-date,"Bad Row",10.00,debit,Groceries,Checking,\r\n' +
      '2026-04-11,"Zero Row",0.00,debit,Groceries,Checking,\r\n';

    const preview = previewAppImport(csv, makeBaseSnapshot());
    expect(preview.valid).toBe(true);
    expect(preview.snapshot?.transactions).toHaveLength(1);
    expect(preview.snapshot?.transactions[0].notes).toBe('Line 1\r\nLine 2');
    expect(preview.skippedRows).toHaveLength(2);
    expect(preview.skippedRows[0].rowNumber).toBe(3);
    expect(preview.skippedRows[1].rowNumber).toBe(4);
  });

  test('pairs Money Manager Transfer-Out and Transfer-In rows into a single transfer', () => {
    const csv = [
      'Date,Account,Category,Subcategory,Note,Amount,Income/Expense,Currency',
      '2026-04-08,Bank,Transfer,,To cash,200.00,Transfer-Out,USD',
      '2026-04-08,Cash,Transfer,,From bank,200.00,Transfer-In,USD',
    ].join('\n');

    const preview = previewAppImport(csv, makeBaseSnapshot());
    expect(preview.valid).toBe(true);
    expect(preview.sourceId).toBe('money_manager_csv');
    expect(preview.snapshot?.transactions).toHaveLength(1);
    expect(preview.snapshot?.transactions[0].type).toBe('transfer');
    expect(preview.snapshot?.transactions[0].amountMinor).toBe(20000);
  });

  test('matches existing Pochette account by name & currency without overwriting opening balance', async () => {
    const db = createInMemoryRepository();
    await db.init();
    const nowIso = '2026-04-01T00:00:00.000Z';
    await db.upsertAccount({
      id: 'acc_existing_cash',
      name: 'Cash',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 50000, // $500.00 starting balance
      currentBalanceMinor: 50000,
      creditLimitMinor: null,
      icon: 'banknote',
      cardStyle: 'jade',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 0,
      notes: 'My existing cash',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    });

    const csv = [
      'Date,Account,Category,Amount,Description',
      '2026-04-12,Cash,Groceries,-25.00,Market',
    ].join('\n');

    const res = await commitAppImport(csv, { db });
    expect(res.ok).toBe(true);
    expect(res.importedAccounts).toBe(0); // matched existing Cash account

    const after = await db.loadFullSnapshot();
    const cash = after.accounts.find((a) => a.id === 'acc_existing_cash');
    expect(cash?.openingBalanceMinor).toBe(50000);
    expect(cash?.currentBalanceMinor).toBe(47500); // $500 - $25 = $475
    expect(cash?.cardStyle).toBe('jade');
  });

  test('supports localized non-English CSV via manual column mapping & rejects unmapped CSV cleanly', () => {
    const frenchCsv = [
      'Jour;Libelle;Montant;Categorie;Compte',
      '14/04/2026;Boulangerie;-8,50;Restaurants;Carte',
    ].join('\n');

    // Without mapping, unknown headers fail cleanly while returning headers so the UI can map them
    const unmapped = previewAppImport(frenchCsv, makeBaseSnapshot());
    expect(unmapped.valid).toBe(false);
    expect(unmapped.headers).toEqual(['Jour', 'Libelle', 'Montant', 'Categorie', 'Compte']);

    // With manual column override, parses accurately
    const mapped = previewAppImport(frenchCsv, makeBaseSnapshot(), {
      mappingOverride: { date: 0, merchant: 1, amount: 2, category: 3, account: 4 },
      defaultCurrency: 'EUR',
    });
    expect(mapped.valid).toBe(true);
    expect(mapped.snapshot?.transactions).toHaveLength(1);
    expect(mapped.snapshot?.transactions[0].amountMinor).toBe(850);
    expect(mapped.snapshot?.transactions[0].currencyCode).toBe('EUR');
    expect(mapped.snapshot?.transactions[0].occurredAt.slice(0, 10)).toBe('2026-04-14');
  });

  test('directs Pochette JSON backups to the dedicated Backup restore flow', () => {
    const pochetteJson = JSON.stringify({ app: 'mizan', formatVersion: 1, data: {} });
    const preview = previewAppImport(pochetteJson, makeBaseSnapshot());
    expect(preview.valid).toBe(false);
    expect(preview.errors[0]).toContain('Pochette JSON backup');
  });
});
