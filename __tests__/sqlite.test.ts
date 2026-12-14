/// <reference types="node" />
/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { buildDefaultCategories, SqliteRepository } from '@/db/database';
import { openNativeSqliteDatabase } from '@/db/sqliteLoader';
import { createOutboxItem } from '@/services/sync/syncEngine';
import type { Account, Transaction } from '@/types/domain';

jest.mock('@/db/sqliteLoader', () => ({ openNativeSqliteDatabase: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => randomUUID() }));
jest.mock('@/services/sync/supabaseClient', () => ({}));

// Use the production repository and migrations with a real SQLite file.
function connect(db: DatabaseSync) {
  const connection = {
    execAsync: async (sql: string) => db.exec(sql),
    runAsync: async (sql: string, args: SQLInputValue[] = []) => db.prepare(sql).run(...args),
    getFirstAsync: async (sql: string, args: SQLInputValue[] = []) => db.prepare(sql).get(...args),
    getAllAsync: async (sql: string, args: SQLInputValue[] = []) => db.prepare(sql).all(...args),
    withTransactionAsync: async (fn: () => Promise<void>) => {
      db.exec('BEGIN');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return {
    ...connection,
    withExclusiveTransactionAsync: (fn: (transaction: typeof connection) => Promise<void>) =>
      connection.withTransactionAsync(() => fn(connection)),
  };
}

test('account order and its sync records save atomically without changing balances', async () => {
  const db = new DatabaseSync(':memory:');
  (openNativeSqliteDatabase as jest.Mock).mockImplementation(async () => connect(db));
  const repo = new SqliteRepository();
  const stamp = '2026-12-12T12:00:00.000Z';
  const first: Account = {
    id: 'first', name: 'Cash', type: 'cash', currencyCode: 'USD', openingBalanceMinor: 1500,
    currentBalanceMinor: 1500, creditLimitMinor: null, icon: 'wallet', cardStyle: 'slate',
    includeInNetWorth: true, isArchived: false, sortOrder: 0, notes: null,
    createdAt: stamp, updatedAt: stamp, version: 1, deletedAt: null,
  };
  const second: Account = {
    ...first, id: 'second', name: 'Card', sortOrder: 1, currentBalanceMinor: 2000,
  };
  const updatedAt = '2026-12-12T12:05:00.000Z';
  const reordered = [
    { ...first, sortOrder: 1, updatedAt, version: 2 },
    { ...second, sortOrder: 0, updatedAt, version: 2 },
  ];
  const outbox = reordered.map((a) => createOutboxItem('accounts', a.id, 'upsert', a, updatedAt));
  try {
    await repo.init();
    await repo.upsertAccounts([first, second]);
    const before = await repo.loadFullSnapshot();
    await expect(repo.saveAccountOrder([reordered[0], { ...reordered[1], version: 3 }], outbox))
      .rejects.toThrow('Accounts changed');
    expect(await repo.loadFullSnapshot()).toEqual(before);

    db.exec("CREATE TRIGGER fail_order_sync BEFORE INSERT ON sync_outbox BEGIN SELECT RAISE(ABORT, 'order failure'); END;");
    await expect(repo.saveAccountOrder(reordered, outbox)).rejects.toThrow('order failure');
    expect(await repo.loadFullSnapshot()).toEqual(before);
    db.exec('DROP TRIGGER fail_order_sync');

    await repo.saveAccountOrder(reordered, outbox);
    const after = await repo.loadActiveSnapshot();
    expect(after.accounts).toMatchObject([
      { id: 'second', sortOrder: 0, currentBalanceMinor: 2000, version: 2 },
      { id: 'first', sortOrder: 1, currentBalanceMinor: 1500, version: 2 },
    ]);
    expect(after.syncOutbox).toHaveLength(2);
  } finally {
    db.close();
  }
});

test('transaction, balance and sync queue survive restart and roll back together', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pochette-test-'));
  const path = join(dir, 'test.db');
  let db = new DatabaseSync(path);
  (openNativeSqliteDatabase as jest.Mock).mockImplementation(async () => connect(db));
  try {
    let repo = new SqliteRepository();
    await repo.init();
    const nowIso = '2026-12-12T12:00:00.000Z';
    const category = buildDefaultCategories(nowIso).find((c) => c.kind === 'expense')!;
    const account: Account = {
      id: 'acc_sqlite_test',
      name: 'Checking',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 100_000,
      currentBalanceMinor: 100_000,
      creditLimitMinor: null,
      icon: 'landmark',
      cardStyle: 'slate',
      includeInNetWorth: true,
      isArchived: false,
      sortOrder: 0,
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };
    const tx: Transaction = {
      id: 'tx_sqlite_test',
      type: 'expense',
      amountMinor: 2_500,
      adjustmentSign: null,
      currencyCode: 'USD',
      baseCurrencyCode: 'USD',
      exchangeRate: 1,
      convertedBaseAmountMinor: 2_500,
      accountId: account.id,
      toAccountId: null,
      toAmountMinor: null,
      toCurrencyCode: null,
      categoryId: category.id,
      subcategoryId: null,
      merchant: 'Corner Cafe',
      notes: '',
      tags: [],
      occurredAt: nowIso,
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
    };
    const updated = { ...account, currentBalanceMinor: account.currentBalanceMinor - tx.amountMinor };
    const queue = [
      createOutboxItem('transactions', tx.id, 'upsert', tx),
      createOutboxItem('accounts', account.id, 'upsert', updated),
    ];
    await repo.upsertAccount(account);
    await repo.saveTransactionWithBalances(tx, [updated], queue);
    await repo.upsertCategory({ ...category, name: 'Renamed' });
    db.close();
    db = new DatabaseSync(path);
    repo = new SqliteRepository();
    await repo.init();
    const snapshot = await repo.loadFullSnapshot();
    expect(snapshot.transactions).toMatchObject([{ id: tx.id, categoryId: category.id }]);
    expect(snapshot.accounts[0].currentBalanceMinor).toBe(updated.currentBalanceMinor);
    expect(snapshot.syncOutbox).toHaveLength(2);
    db.exec("CREATE TRIGGER fail BEFORE INSERT ON sync_outbox BEGIN SELECT RAISE(ABORT, 'injected'); END;");
    await expect(repo.saveTransactionWithBalances({ ...tx, id: 'rollback' }, [account], queue))
      .rejects.toThrow('injected');
    const renamed = { ...updated, name: 'Renamed bank account' };
    await expect(repo.upsertAccount(renamed, [createOutboxItem('accounts', account.id, 'upsert', renamed)]))
      .rejects.toThrow('injected');
    expect(await repo.loadFullSnapshot()).toEqual(snapshot);
    db.exec('DROP TRIGGER fail');
    await repo.upsertAccount(renamed, [createOutboxItem('accounts', account.id, 'upsert', renamed)]);
    const committed = await repo.loadFullSnapshot();
    expect(committed.accounts[0].name).toBe(renamed.name);
    expect(committed.syncOutbox).toHaveLength(3);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
