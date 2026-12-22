/// <reference types="jest" />
import { useFinanceStore } from '@/store/useFinanceStore';
import { useMembershipStore } from '@/membership/access';
import { createInMemoryRepository, resetDatabaseForTests } from '@/db/database';
import { restoreBackup, serializeBackup } from '@/db/backup';
import { createOutboxItem, resetCloudLedger, runSyncCycle } from '@/services/sync/syncEngine';
import { getSupabaseClient, signOutSupabase } from '@/services/sync/supabaseClient';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual('node:crypto').randomUUID() }));
jest.mock('@/services/sync/supabaseClient', () => ({
  getSupabaseClient: jest.fn(),
  getSupabaseEnvConfig: () => ({ url: 'https://example.supabase.co', anonKey: 'anon-key-123456' }),
  isSupabaseConfigured: () => true,
  getSupabaseUser: async () => ({ id: 'owner', email: 'owner@example.com' }),
  signOutSupabase: jest.fn().mockResolvedValue({ ok: true }),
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
  expect(from).toHaveBeenNthCalledWith(1, 'user_sync_state');
  expect(from).toHaveBeenNthCalledWith(2, 'categories');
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
  const prevEntitlements = useMembershipStore.getState().verifiedEntitlements;
  useMembershipStore.setState({
    verifiedEntitlements: [
      {
        tier: 'plus',
        source: 'billing_provider',
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        willRenew: true,
      },
    ],
  });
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
    useMembershipStore.setState({ verifiedEntitlements: prevEntitlements });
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

function createSyncV2MockCloud() {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const syncStateByUser = new Map<
    string,
    { ledger_epoch: number; reset_at: string | null; base_currency: string | null; settings_updated_at: string }
  >();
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
    let idFilter: string | null = null;
    let gteCol: string | null = null;
    let gteVal: string | null = null;
    let isDelete = false;

    const builder: Record<string, unknown> = {
      select: jest.fn(() => builder),
      delete: jest.fn(() => {
        isDelete = true;
        return builder;
      }),
      eq: jest.fn((col: string, val: string) => {
        if (col === 'user_id') userIdFilter = val;
        if (col === 'id') idFilter = val;
        if (isDelete && userIdFilter) {
          for (const [key, row] of Array.from(store.entries())) {
            if (row.user_id === userIdFilter && (!idFilter || row.id === idFilter)) {
              store.delete(key);
            }
          }
          return Promise.resolve({ error: null });
        }
        return builder;
      }),
      gte: jest.fn((col: string, val: string) => {
        gteCol = col;
        gteVal = val;
        return builder;
      }),
      order: jest.fn(() => builder),
      maybeSingle: jest.fn(async () => {
        if (tableName === 'user_sync_state' && userIdFilter) {
          return { data: syncStateByUser.get(userIdFilter) ?? null, error: null };
        }
        return { data: null, error: null };
      }),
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
          const nowIso = new Date().toISOString();
          for (const row of list) {
            if (tableName === 'user_sync_state') {
              const uid = String(row.user_id);
              const prev = syncStateByUser.get(uid);
              syncStateByUser.set(uid, {
                ledger_epoch: Number(row.ledger_epoch ?? prev?.ledger_epoch ?? 1),
                reset_at: (row.reset_at as string | null) ?? prev?.reset_at ?? null,
                base_currency: (row.base_currency as string | null) ?? prev?.base_currency ?? null,
                settings_updated_at: String(row.settings_updated_at ?? nowIso),
              });
              continue;
            }
            const key = `${String(row.user_id)}::${String(row.id)}`;
            if (opts?.ignoreDuplicates && store.has(key)) continue;
            store.set(key, { ...row, server_updated_at: nowIso });
          }
          return { error: null };
        },
      ),
    };
    return builder;
  });

  const rpc = jest.fn(async (fnName: string, args?: { p_base_currency?: string | null }) => {
    if (fnName === 'reset_user_ledger') {
      const uid = 'owner';
      for (const t of tables.values()) {
        for (const [k, row] of Array.from(t.entries())) {
          if (row.user_id === uid) t.delete(k);
        }
      }
      const prev = syncStateByUser.get(uid);
      const nextEpoch = prev ? prev.ledger_epoch + 1 : 2;
      const nowIso = new Date().toISOString();
      syncStateByUser.set(uid, {
        ledger_epoch: nextEpoch,
        reset_at: nowIso,
        base_currency: args?.p_base_currency ?? null,
        settings_updated_at: nowIso,
      });
      return { data: [{ ledger_epoch: nextEpoch, reset_at: nowIso }], error: null };
    }
    return { data: null, error: { code: 'PGRST202', message: 'not found' } };
  });

  (getSupabaseClient as jest.Mock).mockReturnValue({ from, rpc });
  return { tables, syncStateByUser, from, rpc };
}

test('cloud reset propagates via ledger_epoch to other devices without re-uploading zombie data', async () => {
  const cloud = createSyncV2MockCloud();
  const laptopDb = createInMemoryRepository();
  const mobileDb = createInMemoryRepository();
  await laptopDb.init();
  await mobileDb.init();

  const nowIso = new Date().toISOString();
  await laptopDb.upsertAccount({
    id: 'acc_old',
    name: 'Old Bank',
    type: 'bank',
    currencyCode: 'USD',
    openingBalanceMinor: 100_000,
    currentBalanceMinor: 100_000,
    creditLimitMinor: null,
    icon: 'landmark',
    cardStyle: 'royal',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
    deletedAt: null,
  });

  // Both devices sync at epoch 1
  const l1 = await runSyncCycle({ db: laptopDb, lastSyncedAt: null });
  expect(l1.ok).toBe(true);
  expect(l1.syncEpoch).toBe(1);

  const m1 = await runSyncCycle({ db: mobileDb, lastSyncedAt: null });
  expect(m1.ok).toBe(true);
  expect((await mobileDb.loadActiveSnapshot()).accounts.map((a) => a.id)).toEqual(['acc_old']);

  // Mobile queues an offline edit from epoch 1 before learning about the cloud reset
  await mobileDb.enqueueOutbox([
    createOutboxItem('accounts', 'acc_old', 'upsert', {
      ...(await mobileDb.loadActiveSnapshot()).accounts[0],
      name: 'Stale Mobile Edit',
      version: 2,
    }),
  ]);

  // Laptop triggers a full cloud reset (bumps epoch -> 2 and wipes cloud tables)
  const resetRes = await resetCloudLedger();
  expect(resetRes.ok).toBe(true);
  expect(resetRes.ledgerEpoch).toBe(2);
  expect(cloud.tables.get('accounts')?.size ?? 0).toBe(0);

  // Mobile syncs (even with fullPull: true!) -> MUST detect epoch 2, wipe stale local rows & outbox, and NOT resurrect old data!
  const m2 = await runSyncCycle({
    db: mobileDb,
    ownerId: 'owner',
    syncEpoch: 1,
    lastSyncedAt: m1.syncedAt,
    fullPull: true,
  });
  expect(m2.ok).toBe(true);
  expect(m2.remoteResetDetected).toBe(true);
  expect(m2.remoteLedgerEmpty).toBe(true);
  expect(m2.syncEpoch).toBe(2);
  expect((await mobileDb.loadActiveSnapshot()).accounts).toHaveLength(0);
  expect(await mobileDb.getOutboxItems()).toHaveLength(0);
  // Cloud remains completely empty — zero zombie re-upload!
  expect(cloud.tables.get('accounts')?.size ?? 0).toBe(0);
});

test('fullPull removes stale local records deleted directly in cloud instead of re-uploading them', async () => {
  const cloud = createSyncV2MockCloud();
  const db = createInMemoryRepository();
  await db.init();
  const nowIso = new Date().toISOString();
  await db.upsertAccount({
    id: 'acc_manual_del',
    name: 'Legacy Cash',
    type: 'cash',
    currencyCode: 'USD',
    openingBalanceMinor: 5000,
    currentBalanceMinor: 5000,
    creditLimitMinor: null,
    icon: 'wallet',
    cardStyle: 'jade',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
    deletedAt: null,
  });

  const first = await runSyncCycle({ db, lastSyncedAt: null });
  expect(first.ok).toBe(true);
  expect(cloud.tables.get('accounts')?.size).toBe(1);

  // Simulate user wiping tables directly in Supabase Dashboard without bumping epoch
  cloud.tables.get('accounts')?.clear();

  // Explicit Sync Now (fullPull: true) on already-linked device must prune local copy, NOT re-upload!
  const after = await runSyncCycle({
    db,
    ownerId: 'owner',
    syncEpoch: 1,
    lastSyncedAt: first.syncedAt,
    fullPull: true,
  });
  expect(after.ok).toBe(true);
  expect(after.removed).toBeGreaterThanOrEqual(1);
  expect((await db.loadActiveSnapshot()).accounts).toHaveLength(0);
  expect(cloud.tables.get('accounts')?.size).toBe(0);
});

test('soft-deleted exchange rates propagate to other devices and stay hidden', async () => {
  createSyncV2MockCloud();
  const laptopDb = createInMemoryRepository();
  const mobileDb = createInMemoryRepository();
  await laptopDb.init();
  await mobileDb.init();

  const rate = {
    id: 'fx_1',
    fromCurrency: 'USD',
    toCurrency: 'LBP',
    rate: 89500,
    rateDate: '2026-12-13',
    source: 'manual' as const,
    updatedAt: '2026-12-13T10:00:00.000Z',
    deletedAt: null,
  };
  await laptopDb.upsertExchangeRate(rate);
  const s1 = await runSyncCycle({ db: laptopDb, lastSyncedAt: null });
  expect(s1.ok).toBe(true);

  const m1 = await runSyncCycle({ db: mobileDb, lastSyncedAt: null });
  expect(m1.ok).toBe(true);
  expect((await mobileDb.loadActiveSnapshot()).exchangeRates).toHaveLength(1);

  // Laptop deletes the exchange rate and enqueues tombstone
  await laptopDb.deleteExchangeRate(rate.id);
  const deletedRate = (await laptopDb.loadFullSnapshot()).exchangeRates.find((r) => r.id === rate.id)!;
  expect(deletedRate.deletedAt).not.toBeNull();
  await laptopDb.enqueueOutbox([createOutboxItem('exchange_rates', rate.id, 'delete', deletedRate)]);

  const s2 = await runSyncCycle({ db: laptopDb, ownerId: 'owner', syncEpoch: 1, lastSyncedAt: s1.syncedAt });
  expect(s2.ok).toBe(true);

  const m2 = await runSyncCycle({ db: mobileDb, ownerId: 'owner', syncEpoch: 1, lastSyncedAt: m1.syncedAt });
  expect(m2.ok).toBe(true);
  expect((await mobileDb.loadActiveSnapshot()).exchangeRates).toHaveLength(0);
});

test('store resetCloudAndLocalData keeps login and starts fresh; signOut clears by default or keeps locked offline copy', async () => {
  createSyncV2MockCloud();
  resetDatabaseForTests();
  const store = useFinanceStore.getState;
  await store().hydrate();
  await store().updateSettings({
    hasCompletedOnboarding: true,
    cloudSyncEnabled: true,
    syncOwnerId: 'owner',
    syncEpoch: 1,
  });
  useFinanceStore.setState((s) => ({
    syncStatus: { ...s.syncStatus, userEmail: 'owner@example.com' },
  }));
  await store().addAccount({
    name: 'Checking',
    type: 'bank',
    currencyCode: 'USD',
    openingBalanceMinor: 25_000,
  });
  expect(store().accounts).toHaveLength(1);

  // 1. Reset cloud + local keeps login and advances epoch
  const resetRes = await store().resetCloudAndLocalData();
  expect(resetRes.ok).toBe(true);
  expect(store().accounts).toHaveLength(0);
  expect(store().settings.hasCompletedOnboarding).toBe(false);
  expect(store().settings.syncEpoch).toBe(2);
  expect(store().syncStatus.userEmail).toBe('owner@example.com');

  // 2. Sign out with keepOfflineCopy preserves data and keeps syncOwnerId locked
  await store().addAccount({
    name: 'Fresh Wallet',
    type: 'cash',
    currencyCode: 'USD',
    openingBalanceMinor: 1000,
  });
  const keepRes = await store().signOutAccount({ keepOfflineCopy: true });
  expect(keepRes.ok).toBe(true);
  expect(signOutSupabase).toHaveBeenCalled();
  expect(store().accounts).toHaveLength(1);
  expect(store().settings.syncOwnerId).toBe('owner');
  expect(store().settings.cloudSyncEnabled).toBe(false);
  expect(store().syncStatus.userEmail).toBeNull();

  // 3. Default sign out clears local device completely
  useFinanceStore.setState((s) => ({
    syncStatus: { ...s.syncStatus, userEmail: 'owner@example.com' },
  }));
  const clearRes = await store().signOutAccount();
  expect(clearRes.ok).toBe(true);
  expect(store().accounts).toHaveLength(0);
  expect(store().settings.syncOwnerId).toBe('');
  expect(store().settings.hasCompletedOnboarding).toBe(false);
});
