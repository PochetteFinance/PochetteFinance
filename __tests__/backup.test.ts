/// <reference types="jest" />
jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

import {
  buildCsvExport,
  createBackupPayload,
  previewBackup,
  restoreBackup,
  serializeBackup,
  sha256Hex,
} from '@/db/backup';
import {
  buildDefaultCategories,
  buildDefaultSettings,
  createInMemoryRepository,
  type DatabaseSnapshot,
} from '@/db/database';
import type { Account, Category, Transaction } from '@/types/domain';

function buildTestSnapshot(): DatabaseSnapshot {
  const nowIso = '2026-12-12T12:00:00.000Z';
  const categories = buildDefaultCategories(nowIso);
  const accounts: Account[] = [
    {
      id: 'acc_usd_cash',
      name: 'USD Cash Wallet',
      type: 'cash',
      currencyCode: 'USD',
      openingBalanceMinor: 50_000,
      currentBalanceMinor: 42_500,
      creditLimitMinor: null,
      icon: 'banknote',
      cardStyle: 'slate',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 0,
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
    {
      id: 'acc_bank',
      name: 'Bank Checking',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 250_000,
      currentBalanceMinor: 250_000,
      creditLimitMinor: null,
      icon: 'landmark',
      cardStyle: 'slate',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 1,
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'tx_groceries_1',
      type: 'expense',
      amountMinor: 7_500,
      adjustmentSign: null,
      currencyCode: 'USD',
      baseCurrencyCode: 'USD',
      exchangeRate: 1,
      convertedBaseAmountMinor: 7_500,
      accountId: 'acc_usd_cash',
      toAccountId: null,
      toAmountMinor: null,
      toCurrencyCode: null,
      categoryId: 'cat_groceries',
      subcategoryId: null,
      merchant: 'Spinneys Beirut',
      notes: 'Weekly groceries',
      tags: ['groceries'],
      occurredAt: '2026-12-10T14:30:00.000Z',
      recurringId: null,
      recurringOccurrenceDate: null,
      savingsGoalId: null,
      vehicleId: null,
      vehicleExpenseKind: null,
      fuelLiters: null,
      fuelPricePerLiterMinor: null,
      odometerKm: null,
      isFullTank: false,
      isExcludedFromReports: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    },
  ];

  return {
    settings: buildDefaultSettings({ hasCompletedOnboarding: true }),
    accounts,
    categories,
    transactions,
    budgets: [],
    savingsGoals: [],
    goalContributions: [],
    vehicles: [
      {
        id: 'veh_1',
        name: '2022 Honda Civic',
        make: 'Honda',
        model: 'Civic',
        year: 2022,
        currentOdometerKm: 42_000,
        purchasePriceMinor: null,
        currencyCode: 'USD',
        mileageUnit: 'km',
        nextServiceOdometerKm: 50_000,
        nextServiceDate: null,
        nextInsuranceDate: null,
        isArchived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        version: 1,
        deletedAt: null,
      },
    ],
    recurringRules: [],
    recurringOccurrences: [],
    exchangeRates: [],
    syncOutbox: [],
    monthlyReports: [],
  };
}

describe('Backup, Encryption, Integrity Verification & CSV Export', () => {
  test('Wallet merges once, pairs transfers and preserves a one-sided debit outside spending', async () => {
    const time = '2026-11-01T12:00:00.000Z';
    const common = { reservedCreatedAt: time, reservedUpdatedAt: time, currencyId: 'usd' };
    const record = {
      ...common, recordDate: time, recordState: 1, type: 1, amount: 125, decimalAmount: '1.25',
      currencyCode: 'USD', categoryId: 'cat', categoryName: 'Transfer', accountId: 'a', transferId: 'pair',
    };
    const file = {
      source: 'Wallet by BudgetBakers', schemaVersion: 1, exportedAt: time,
      summary: { currencies: 1, accounts: 2, categories: 1, transactions: 3 },
      currencies: [{ id: 'usd', code: 'USD' }],
      accounts: ['a', 'b'].map(id => ({ ...common, id, name: id, initAmount: 500, decimalInitAmount: '5' })),
      categories: [{ ...common, id: 'cat', name: 'Transfer' }],
      transactions: [
        { ...record, id: 'one' },
        { ...record, id: 'two', type: 0, accountId: 'b' },
        { ...record, id: 'three', transferId: 'single' },
      ],
    };
    const db = createInMemoryRepository();
    await db.init();
    const raw = JSON.stringify(file);
    expect((await restoreBackup(raw, { db, mode: 'replace' })).mode).toBe('merge');
    expect((await restoreBackup(raw, { db })).mergeResult?.added).toBe(0);
    const data = await db.loadFullSnapshot();
    expect(data.accounts.map(a => a.currentBalanceMinor)).toEqual([250, 625]);
    expect(data.transactions.map(tx => tx.type)).toEqual(['transfer', 'adjustment']);
    file.transactions.pop();
    expect((await restoreBackup(JSON.stringify(file), { db })).ok).toBe(false);
    expect((await db.loadFullSnapshot()).transactions).toHaveLength(2);
  });

  test('pure-JS SHA-256 matches NIST test vectors', () => {
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  test('unencrypted backup passes integrity check and detects single-character tampering', () => {
    const sample = buildTestSnapshot();
    const raw = serializeBackup(sample);

    const preview = previewBackup(raw);
    expect(preview.valid).toBe(true);
    expect(preview.encrypted).toBe(false);
    expect(preview.counts?.accounts).toBe(2);
    expect(preview.counts?.transactions).toBe(sample.transactions.length);
    expect(preview.dateRange?.earliest).toBeTruthy();
    expect(preview.dateRange?.latest).toBeTruthy();

    // Tamper with one merchant name without updating checksum
    const tampered = raw.replace('Spinneys Beirut', 'Spinneys Hacked');
    const tamperedPreview = previewBackup(tampered);
    expect(tamperedPreview.valid).toBe(false);
    expect(tamperedPreview.errors[0]).toMatch(/integrity/i);
  });

  test('password-protected encrypted backup hides plaintext, rejects wrong password, detects tampering, and restores cleanly', async () => {
    const sample = buildTestSnapshot();
    const envelope = createBackupPayload(sample, {
      password: 'Pochette-Test-Pass-2026!',
      iterations: 2_000,
    });

    expect(envelope.encrypted).toBe(true);
    const raw = JSON.stringify(envelope);
    // Plaintext merchant names must NOT appear in ciphertext
    expect(raw).not.toContain('Spinneys Beirut');
    expect(raw).not.toContain('Honda Civic');

    // Missing password -> prompts for password
    const noPass = previewBackup(raw);
    expect(noPass.valid).toBe(false);
    expect(noPass.encrypted).toBe(true);
    expect(noPass.requiresPassword).toBe(true);

    // Wrong password -> fails cleanly
    const wrongPass = previewBackup(raw, 'wrong-password');
    expect(wrongPass.valid).toBe(false);
    expect(wrongPass.errors[0]).toMatch(/password|corrupted/i);

    // Tampered ciphertext -> fails HMAC authentication
    const tamperedObj = JSON.parse(raw);
    const ct: string = tamperedObj.ciphertext;
    tamperedObj.ciphertext = (ct[0] === 'A' ? 'B' : 'A') + ct.slice(1);
    const tamperedPreview = previewBackup(JSON.stringify(tamperedObj), 'Pochette-Test-Pass-2026!');
    expect(tamperedPreview.valid).toBe(false);

    // Correct password -> full valid preview & restore into fresh DB
    const validPreview = previewBackup(raw, 'Pochette-Test-Pass-2026!');
    expect(validPreview.valid).toBe(true);
    expect(validPreview.counts?.transactions).toBe(sample.transactions.length);

    const db = createInMemoryRepository();
    await db.init();
    const restoreRes = await restoreBackup(raw, {
      password: 'Pochette-Test-Pass-2026!',
      mode: 'replace',
      db,
    });
    expect(restoreRes.ok).toBe(true);
    const loaded = await db.loadActiveSnapshot();
    expect(loaded.accounts).toHaveLength(2);
    expect(loaded.transactions).toHaveLength(sample.transactions.length);
  });

  test('rejects corrupted JSON, foreign JSON, and unsupported future format versions', () => {
    expect(previewBackup('not json at all').valid).toBe(false);
    expect(previewBackup(JSON.stringify({ app: 'other_app', formatVersion: 1 })).valid).toBe(false);
    expect(
      previewBackup(JSON.stringify({ app: 'mizan', formatVersion: 99, encrypted: false })).valid,
    ).toBe(false);
  });

  test('merge restore detects duplicates and preserves newest versions', async () => {
    const sample = buildTestSnapshot();
    const db = createInMemoryRepository();
    await db.replaceAllData(sample);

    const raw = serializeBackup(sample);
    const existing = await db.loadFullSnapshot();
    const preview = previewBackup(raw, undefined, existing);
    expect(preview.valid).toBe(true);
    expect(preview.duplicateTransactionCount).toBe(sample.transactions.length);

    const mergeRes = await restoreBackup(raw, { mode: 'merge', db });
    expect(mergeRes.ok).toBe(true);
    expect(mergeRes.mergeResult?.added).toBe(0);
    expect(mergeRes.mergeResult?.skipped).toBeGreaterThan(0);
  });

  test('CSV export formats amounts accurately and applies strict RFC-4180 escaping', () => {
    const accounts: Account[] = [
      {
        id: 'a1',
        name: 'Cash, Main',
        type: 'cash',
        currencyCode: 'USD',
        openingBalanceMinor: 0,
        currentBalanceMinor: 0,
        creditLimitMinor: null,
        icon: 'banknote',
        cardStyle: 'obsidian',
        includeInNetWorth: true,
        isArchived: false,
        sortOrder: 0,
        notes: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];
    const categories: Category[] = [
      {
        id: 'c1',
        name: 'Restaurants & Cafés',
        kind: 'expense',
        icon: 'utensils',
        color: '#D97757',
        parentId: null,
        sortOrder: 1,
        isSystem: true,
        isArchived: false,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        version: 1,
        deletedAt: null,
      },
    ];
    const txs: Transaction[] = [
      {
        id: 't1',
        type: 'expense',
        amountMinor: 1250,
        adjustmentSign: null,
        currencyCode: 'USD',
        baseCurrencyCode: 'USD',
        exchangeRate: 1,
        convertedBaseAmountMinor: 1250,
        accountId: 'a1',
        toAccountId: null,
        toAmountMinor: null,
        toCurrencyCode: null,
        categoryId: 'c1',
        subcategoryId: null,
        merchant: 'Café "Levant", Beirut',
        notes: 'Line 1\nLine 2',
        tags: ['coffee', 'work'],
        occurredAt: '2026-12-10T14:30:00.000Z',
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
        createdAt: '2026-12-10T14:30:00.000Z',
        updatedAt: '2026-12-10T14:30:00.000Z',
        version: 1,
        deletedAt: null,
      },
      {
        id: 't_deleted',
        type: 'expense',
        amountMinor: 9999,
        adjustmentSign: null,
        currencyCode: 'USD',
        baseCurrencyCode: 'USD',
        exchangeRate: 1,
        convertedBaseAmountMinor: 9999,
        accountId: 'a1',
        toAccountId: null,
        toAmountMinor: null,
        toCurrencyCode: null,
        categoryId: 'c1',
        subcategoryId: null,
        merchant: 'Should Not Export',
        notes: null,
        tags: [],
        occurredAt: '2026-12-10T15:00:00.000Z',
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
        createdAt: '2026-12-10T15:00:00.000Z',
        updatedAt: '2026-12-10T15:00:00.000Z',
        version: 2,
        deletedAt: '2026-12-10T16:00:00.000Z',
      },
    ];

    const csv = buildCsvExport(txs, accounts, categories);
    expect(csv.startsWith('date,time,type,merchant,amount,currency,base_currency,')).toBe(true);
    expect(csv).toContain('"Café ""Levant"", Beirut"');
    expect(csv).toContain('12.50');
    expect(csv).toContain('"Cash, Main"');
    expect(csv).toContain('"Line 1\nLine 2"');
    expect(csv).not.toContain('Should Not Export');
  });
});
