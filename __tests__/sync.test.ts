/// <reference types="jest" />
import { useFinanceStore } from '@/store/useFinanceStore';
import { createInMemoryRepository, resetDatabaseForTests } from '@/db/database';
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
