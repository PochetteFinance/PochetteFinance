/// <reference types="jest" />
import { useFinanceStore } from '@/store/useFinanceStore';
import { createInMemoryRepository, resetDatabaseForTests } from '@/db/database';
import { restoreBackup, serializeBackup } from '@/db/backup';
import { createOutboxItem, runSyncCycle } from '@/services/sync/syncEngine';
import { getSupabaseClient } from '@/services/sync/supabaseClient';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual('node:crypto').randomUUID() }));
jest.mock('@/services/sync/supabaseClient', () => ({
  getSupabaseClient: jest.fn(),
  isSupabaseConfigured: () => true,
  getSupabaseUser: async () => ({ id: 'owner', email: 'owner@example.com' }),
}));

function mockCloud() {
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockResolvedValue({ data: [], error: null }),
    upsert: jest.fn().mockResolvedValue({ error: null }),
  };
  const from = jest.fn(() => query);
  (getSupabaseClient as jest.Mock).mockReturnValue({ from });
  return { query, from };
}

test('first sync seeds existing categories without replacing existing remote records', async () => {
  const db = createInMemoryRepository();
  await db.init();
  const { query, from } = mockCloud();
  const bindOwner = jest.fn().mockResolvedValue(undefined);
  const result = await runSyncCycle({ db, lastSyncedAt: null, bindOwner });
  expect(result.ok).toBe(true);
  expect(bindOwner).toHaveBeenCalledWith('owner');
  expect(from).toHaveBeenNthCalledWith(1, 'categories');
  expect(query.upsert).toHaveBeenCalledWith(
    expect.arrayContaining([expect.objectContaining({ user_id: 'owner', id: 'cat_groceries' })]),
    { onConflict: 'user_id,id', ignoreDuplicates: true },
  );
});

test('a different account cannot upload the existing ledger', async () => {
  const db = createInMemoryRepository();
  await db.init();
  const { from } = mockCloud();
  const result = await runSyncCycle({ db, lastSyncedAt: null, ownerId: 'other' });
  expect(result.ok).toBe(false);
  expect(from).not.toHaveBeenCalled();
});

test('failed uploads stay queued and do not advance the sync cursor', async () => {
  const db = createInMemoryRepository();
  await db.init();
  const category = (await db.loadFullSnapshot()).categories[0];
  await db.enqueueOutbox([createOutboxItem('categories', category.id, 'upsert', category)]);
  const { query } = mockCloud();
  query.upsert.mockResolvedValueOnce({ error: { message: 'offline' } });
  const params = { db, ownerId: 'owner', lastSyncedAt: '2025-01-01T00:00:00.000Z' };
  const failed = await runSyncCycle(params);
  expect(failed.ok).toBe(false);
  expect(failed.syncedAt).toBe(params.lastSyncedAt);
  expect(await db.getOutboxItems()).toMatchObject([{ retryCount: 1, lastError: 'offline' }]);
  const retried = await runSyncCycle(params);
  expect(retried.ok).toBe(true);
  expect(retried.pushed).toBe(1);
  expect(await db.getOutboxItems()).toHaveLength(0);
});

test('automatic uploads follow a local commit and stop when paused', async () => {
  jest.useFakeTimers();
  const db = resetDatabaseForTests();
  const { query } = mockCloud();
  const state = useFinanceStore.getState;
  try {
    await state().hydrate();
    await state().updateSettings({ syncOwnerId: 'owner', lastSyncedAt: '2025-01-01T00:00:00.000Z' });
    useFinanceStore.setState({ syncStatus: { ...state().syncStatus, userEmail: 'owner@example.com' } });
    await state().updateSettings({ cloudSyncEnabled: true });
    const account = await state().addAccount({
      name: 'Test', type: 'cash', currencyCode: 'USD', openingBalanceMinor: 10000,
    });
    await state().addTransaction({
      type: 'expense', merchant: 'Shop', accountId: account.id, currencyCode: 'USD', amountMinor: 1250,
    });
    expect((await db.loadFullSnapshot()).accounts[0].currentBalanceMinor).toBe(8750);
    expect(query.upsert).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1300);
    expect(query.upsert).toHaveBeenCalledTimes(2);
    expect(state().syncStatus.pendingCount).toBe(0);
    await state().updateSettings({ cloudSyncEnabled: false });
    await state().updateAccount(account.id, {name: 'Renamed'});
    await jest.advanceTimersByTimeAsync(5000);
    expect(query.upsert).toHaveBeenCalledTimes(2);
    expect((await db.getOutboxItems()).length).toBe(1);
    await state().triggerSync();
    expect(query.upsert).toHaveBeenCalledTimes(3);
    expect(state().syncStatus.pendingCount).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});

function createStatefulMockCloud() {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const getTable = (name: string) => {
    let t = tables.get(name);
    if (!t) {
      t = new Map();
      tables.set(name, t);
    }
    return t;
  };
  const from = jest.fn((tableName: string) => {
    const store = getTable(tableName);
    let userIdFilter: string | null = null;
    let gteCol: string | null = null;
    let gteVal: string | null = null;

    const builder: Record<string, jest.Mock> = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn((col: string, val: string) => {
        if (col === 'user_id') userIdFilter = val;
        return builder;
      }),
      gte: jest.fn((col: string, val: string) => {
        gteCol = col;
        gteVal = val;
        return builder;
      }),
      order: jest.fn().mockReturnThis(),
      range: jest.fn(async (start: number, end: number) => {
        let rows = Array.from(store.values());
        if (userIdFilter) rows = rows.filter((r) => r.user_id === userIdFilter);
        if (gteCol && gteVal) {
          rows = rows.filter((r) => String(r[gteCol!] ?? '') >= gteVal!);
        }
        rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
        return { data: rows.slice(start, end + 1), error: null };
      }),
      upsert: jest.fn(
        async (
          payload: Record<string, unknown> | Record<string, unknown>[],
          opts?: { ignoreDuplicates?: boolean },
        ) => {
          const list = Array.isArray(payload) ? payload : [payload];
          for (const row of list) {
            const key = `${String(row.user_id)}::${String(row.id)}`;
            if (opts?.ignoreDuplicates && store.has(key)) continue;
            store.set(key, { ...row });
          }
          return { error: null };
        },
      ),
      delete: jest.fn().mockReturnThis(),
    };
    return builder;
  });

  (getSupabaseClient as jest.Mock).mockReturnValue({ from });
  return { tables, from };
}

test('importing historical Wallet data on laptop syncs to an already-synced mobile device', async () => {
  createStatefulMockCloud();
  const laptopDb = createInMemoryRepository();
  const mobileDb = createInMemoryRepository();
  await laptopDb.init();
  await mobileDb.init();

  // Both devices complete initial sync BEFORE the import happens
  const initialLaptop = await runSyncCycle({ db: laptopDb, lastSyncedAt: null });
  expect(initialLaptop.ok).toBe(true);
  await laptopDb.saveSettings({
    ...(await laptopDb.loadFullSnapshot()).settings,
    syncOwnerId: 'owner',
    lastSyncedAt: initialLaptop.syncedAt,
  });

  const initialMobile = await runSyncCycle({ db: mobileDb, lastSyncedAt: null });
  expect(initialMobile.ok).toBe(true);
  const mobileLastSyncedAt = initialMobile.syncedAt!;

  // Laptop imports Wallet data with historical timestamps from 2024 (well before mobileLastSyncedAt)
  const oldTime = '2024-05-10T10:00:00.000Z';
  const walletExport = {
    source: 'Wallet by BudgetBakers',
    schemaVersion: 1,
    exportedAt: oldTime,
    summary: { currencies: 1, accounts: 1, categories: 1, transactions: 1 },
    currencies: [{ id: 'usd', code: 'USD' }],
    accounts: [
      {
        id: 'w_acc_1',
        name: 'Wallet Cash',
        initAmount: 10000,
        decimalInitAmount: '100.00',
        currencyId: 'usd',
        accountType: 1,
        reservedCreatedAt: oldTime,
        reservedUpdatedAt: oldTime,
      },
    ],
    categories: [
      {
        id: 'w_cat_1',
        name: 'Coffee',
        color: '#8B5CF6',
        reservedCreatedAt: oldTime,
        reservedUpdatedAt: oldTime,
      },
    ],
    transactions: [
      {
        id: 'w_tx_1',
        accountId: 'w_acc_1',
        categoryId: 'w_cat_1',
        categoryName: 'Coffee',
        payee: 'Blue Bottle',
        type: 1,
        recordState: 1,
        amount: 450,
        decimalAmount: '4.50',
        currencyId: 'usd',
        currencyCode: 'USD',
        recordDate: oldTime,
        reservedCreatedAt: oldTime,
        reservedUpdatedAt: oldTime,
      },
    ],
  };

  const restoreRes = await restoreBackup(JSON.stringify(walletExport), { db: laptopDb });
  expect(restoreRes.ok).toBe(true);

  // Laptop's lastSyncedAt was cleared so the next sync seeds the imported records
  const laptopSnapAfterImport = await laptopDb.loadFullSnapshot();
  expect(laptopSnapAfterImport.settings.lastSyncedAt).toBeNull();

  const laptopSync = await runSyncCycle({
    db: laptopDb,
    ownerId: 'owner',
    lastSyncedAt: laptopSnapAfterImport.settings.lastSyncedAt,
  });
  expect(laptopSync.ok).toBe(true);

  // Mobile performs a normal incremental sync (NOT fullPull) using its earlier cursor
  const mobileSync = await runSyncCycle({
    db: mobileDb,
    ownerId: 'owner',
    lastSyncedAt: mobileLastSyncedAt,
  });
  expect(mobileSync.ok).toBe(true);
  expect(mobileSync.pulled).toBeGreaterThan(0);

  const mobileActive = await mobileDb.loadActiveSnapshot();
  expect(mobileActive.accounts.map((a) => a.name)).toContain('Wallet Cash');
  expect(mobileActive.accounts.find((a) => a.name === 'Wallet Cash')?.currentBalanceMinor).toBe(9550);
  expect(mobileActive.transactions.map((t) => t.merchant)).toContain('Blue Bottle');
});

test('restoring a Pochette backup in replace mode preserves sync binding and syncs to another device', async () => {
  createStatefulMockCloud();
  const laptopDb = createInMemoryRepository();
  const mobileDb = createInMemoryRepository();
  await laptopDb.init();
  await mobileDb.init();

  const initialMobile = await runSyncCycle({ db: mobileDb, lastSyncedAt: null });
  expect(initialMobile.ok).toBe(true);

  // Create a backup with historical timestamps
  const sourceDb = createInMemoryRepository();
  await sourceDb.init();
  const oldTime = '2024-03-01T08:00:00.000Z';
  await sourceDb.upsertAccount({
    id: 'acc_imported',
    name: 'Imported Checking',
    type: 'bank',
    currencyCode: 'USD',
    openingBalanceMinor: 50000,
    currentBalanceMinor: 50000,
    creditLimitMinor: null,
    icon: 'landmark',
    cardStyle: 'slate',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: null,
    createdAt: oldTime,
    updatedAt: oldTime,
    version: 1,
    deletedAt: null,
  });
  const backupJson = serializeBackup(await sourceDb.loadFullSnapshot());

  // Laptop is already signed in and bound to 'owner'
  const laptopSettings = (await laptopDb.loadFullSnapshot()).settings;
  await laptopDb.saveSettings({
    ...laptopSettings,
    cloudSyncEnabled: true,
    syncOwnerId: 'owner',
    lastSyncedAt: initialMobile.syncedAt,
  });

  const restored = await restoreBackup(backupJson, { db: laptopDb, mode: 'replace' });
  expect(restored.ok).toBe(true);

  const afterRestore = await laptopDb.loadFullSnapshot();
  expect(afterRestore.settings.cloudSyncEnabled).toBe(true);
  expect(afterRestore.settings.syncOwnerId).toBe('owner');
  expect(afterRestore.settings.lastSyncedAt).toBeNull();

  const laptopSync = await runSyncCycle({
    db: laptopDb,
    ownerId: afterRestore.settings.syncOwnerId,
    lastSyncedAt: afterRestore.settings.lastSyncedAt,
  });
  expect(laptopSync.ok).toBe(true);

  // Mobile incremental sync picks up the restored account
  const mobileSync = await runSyncCycle({
    db: mobileDb,
    ownerId: 'owner',
    lastSyncedAt: initialMobile.syncedAt,
  });
  expect(mobileSync.ok).toBe(true);
  const mobileActive = await mobileDb.loadActiveSnapshot();
  expect(mobileActive.accounts.map((a) => a.name)).toContain('Imported Checking');
});
