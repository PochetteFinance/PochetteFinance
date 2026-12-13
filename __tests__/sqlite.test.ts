/// <reference types="node" />
/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { SqliteRepository } from '@/db/database';
import { buildDemoDataset } from '@/db/demoSeed';
import { openNativeSqliteDatabase } from '@/db/sqliteLoader';
import { createOutboxItem } from '@/services/sync/syncEngine';

jest.mock('@/db/sqliteLoader', () => ({ openNativeSqliteDatabase: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => randomUUID() }));
jest.mock('@/services/sync/supabaseClient', () => ({}));

// Use the production repository and migrations with a real SQLite file.
function connect(db: DatabaseSync) {
  return {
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
}

test('transaction, balance and sync queue survive restart and roll back together', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pochette-test-'));
  const path = join(dir, 'test.db');
  let db = new DatabaseSync(path);
  (openNativeSqliteDatabase as jest.Mock).mockImplementation(async () => connect(db));
  try {
    let repo = new SqliteRepository();
    await repo.init();
    const demo = buildDemoDataset();
    const tx = demo.transactions.find(t => t.categoryId && !t.recurringId && !t.vehicleId &&
      !t.savingsGoalId && !t.toAccountId && t.type === 'expense')!;
    const account = demo.accounts.find(a => a.id === tx.accountId)!;
    const category = demo.categories.find(c => c.id === tx.categoryId)!;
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
    expect(await repo.loadFullSnapshot()).toEqual(snapshot);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally {
    if (db.isOpen) db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
