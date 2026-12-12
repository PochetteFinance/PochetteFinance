/// <reference types="jest" />
import { createInMemoryRepository } from '@/db/database';
import { runSyncCycle } from '@/services/sync/syncEngine';
import { getSupabaseClient } from '@/services/sync/supabaseClient';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'test-id' }));
jest.mock('@/services/sync/supabaseClient', () => ({
  getSupabaseClient: jest.fn(),
  isSupabaseConfigured: () => true,
  getSupabaseUser: async () => ({ id: 'owner', email: 'owner@example.com' }),
}));

function mockCloud() {
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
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
