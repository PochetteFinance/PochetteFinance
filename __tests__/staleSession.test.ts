import { describe, expect, jest, test } from '@jest/globals';
import {
  buildDefaultCategories,
  buildDefaultSettings,
  createInMemoryRepository,
  type DatabaseRepository,
} from '@/db/database';
import {
  evaluateSignInIsolation,
  inspectSignInConflict,
  prepareLedgerForSignIn,
} from '@/services/sync/sessionIsolation';
import type { Account, Budget, Transaction } from '@/types/domain';

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => '00000000-0000-4000-8000-000000000000',
}));

const NOW = '2026-04-15T12:00:00.000Z';

async function seedAccountAData(db: DatabaseRepository, ownerId = 'user_a') {
  const categories = buildDefaultCategories(NOW);
  const accountA: Account = {
    id: 'acc_a_1',
    name: 'Alice Checking',
    type: 'bank',
    currencyCode: 'USD',
    openingBalanceMinor: 100000,
    currentBalanceMinor: 95000,
    creditLimitMinor: null,
    icon: 'landmark',
    cardStyle: 'royal',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: 'Private Alice account',
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    deletedAt: null,
  };
  const txA: Transaction = {
    id: 'tx_a_1',
    type: 'expense',
    amountMinor: 5000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 5000,
    accountId: 'acc_a_1',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_groceries',
    subcategoryId: null,
    merchant: 'Alice Secret Grocery',
    notes: 'Offline edit',
    tags: ['private'],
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
  const budgetA: Budget = {
    id: 'bud_a_1',
    name: 'Alice Groceries',
    categoryIds: ['cat_groceries'],
    amountMinor: 40000,
    currencyCode: 'USD',
    period: 'monthly',
    startDate: null,
    endDate: null,
    rolloverEnabled: false,
    alertThresholdPct: 80,
    isActive: true,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    deletedAt: null,
  };

  await db.replaceAllData({
    settings: buildDefaultSettings({
      hasCompletedOnboarding: true,
      appearanceMode: 'dark',
      accentPreset: 'bronze',
      heroCardStyle: 'carbon_twill',
      hideBalances: true,
      cloudSyncEnabled: false, // e.g. signed out with "keep offline copy"
      syncOwnerId: ownerId,
      syncEpoch: 3,
      lastSyncedAt: '2026-04-14T10:00:00.000Z',
      lastUsedAccountId: 'acc_a_1',
      recentCategoryIds: ['cat_groceries'],
    }),
    accounts: [accountA],
    categories,
    transactions: [txA],
    budgets: [budgetA],
    savingsGoals: [],
    goalContributions: [],
    vehicles: [],
    recurringRules: [],
    recurringOccurrences: [],
    exchangeRates: [],
    syncOutbox: [
      {
        id: 'out_stale_1',
        entityType: 'transactions',
        entityId: 'tx_a_1',
        operation: 'upsert',
        payloadJson: JSON.stringify(txA),
        createdAt: NOW,
        retryCount: 0,
        lastError: null,
      },
    ],
    monthlyReports: [],
  });
}

describe('Session Isolation — Pure Decision Matrix', () => {
  test('switching from Account A to Account B ALWAYS wipes local data', () => {
    const decision = evaluateSignInIsolation({
      previousOwnerId: 'user_a',
      nextUserId: 'user_b',
      wasSignedOut: true,
    });
    expect(decision.shouldWipeLocal).toBe(true);
    expect(decision.reason).toBe('different_account');
    expect(decision.nextSyncOwnerId).toBe('user_b');
    expect(decision.nextSyncEpoch).toBe(0);
    expect(decision.nextLastSyncedAt).toBeNull();
  });

  test('OAuth / deep-link session swap to a different user wipes even if wasSignedOut is false', () => {
    const decision = evaluateSignInIsolation({
      previousOwnerId: 'user_a',
      nextUserId: 'user_b',
      wasSignedOut: false,
    });
    expect(decision.shouldWipeLocal).toBe(true);
    expect(decision.reason).toBe('different_account');
  });

  test('re-signing into the SAME account after sign-out with Cloud Sync ON wipes stale offline copy', () => {
    const decision = evaluateSignInIsolation({
      previousOwnerId: 'user_a',
      nextUserId: 'user_a',
      wasSignedOut: true,
      enableCloudSync: true,
    });
    expect(decision.shouldWipeLocal).toBe(true);
    expect(decision.reason).toBe('resign_in_after_offline_copy_cloud');
    expect(decision.nextSyncOwnerId).toBe('user_a');
    expect(decision.nextSyncEpoch).toBe(0);
    expect(decision.nextLastSyncedAt).toBeNull();
  });

  test('re-signing into the SAME Free/offline account (enableCloudSync: false) PRESERVES local data so user never loses their only copy', () => {
    const decision = evaluateSignInIsolation({
      previousOwnerId: 'user_free_a',
      nextUserId: 'user_free_a',
      wasSignedOut: true,
      enableCloudSync: false,
    });
    expect(decision.shouldWipeLocal).toBe(false);
    expect(decision.reason).toBe('resign_in_same_offline_only_preserved');
  });

  test('background token refresh for an already-active same session does NOT wipe local data', () => {
    const decision = evaluateSignInIsolation({
      previousOwnerId: 'user_a',
      nextUserId: 'user_a',
      wasSignedOut: false,
    });
    expect(decision.shouldWipeLocal).toBe(false);
    expect(decision.reason).toBe('already_active_same_session');
  });

  test('first-time pure guest (no previousOwnerId) does NOT wipe before syncEngine checks cloud', () => {
    const decision = evaluateSignInIsolation({
      previousOwnerId: '',
      nextUserId: 'user_new',
      wasSignedOut: true,
    });
    expect(decision.shouldWipeLocal).toBe(false);
    expect(decision.reason).toBe('first_time_guest_link');
  });
});

describe('Session Isolation — Database & Stale-Data Wipe Verification', () => {
  test('Account A signs out keeping offline copy -> Account B signs in -> zero Account A data or outbox survives', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, 'user_a');

    const before = await db.loadFullSnapshot();
    expect(before.accounts).toHaveLength(1);
    expect(before.transactions).toHaveLength(1);
    expect(before.budgets).toHaveLength(1);
    expect(before.syncOutbox).toHaveLength(1);

    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_b',
      wasSignedOut: true,
      enableCloudSync: true,
      preserveOnboarding: true,
    });

    expect(res.wiped).toBe(true);
    expect(res.decision.reason).toBe('different_account');

    const after = await db.loadFullSnapshot();
    expect(after.accounts).toHaveLength(0);
    expect(after.transactions).toHaveLength(0);
    expect(after.budgets).toHaveLength(0);
    expect(after.syncOutbox).toHaveLength(0);
    expect(after.settings.syncOwnerId).toBe('user_b');
    expect(after.settings.syncEpoch).toBe(0);
    expect(after.settings.lastSyncedAt).toBeNull();
    expect(after.settings.lastUsedAccountId).toBeNull();
    expect(after.settings.recentCategoryIds).toEqual([]);
    expect(after.settings.cloudSyncEnabled).toBe(true);
    // UI preferences preserved cleanly
    expect(after.settings.appearanceMode).toBe('dark');
    expect(after.settings.accentPreset).toBe('bronze');
    expect(after.settings.heroCardStyle).toBe('carbon_twill');
    expect(after.settings.hideBalances).toBe(true);
  });

  test('Account A signs out keeping offline copy -> edits offline -> re-signs into Account A -> stale offline copy is removed', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, 'user_a');

    // Simulate user editing offline while signed out
    const before = await db.loadFullSnapshot();
    await db.saveTransactionWithBalances(
      {
        ...before.transactions[0],
        id: 'tx_offline_stale',
        merchant: 'Stale Offline Purchase',
        amountMinor: 9999,
      },
      [],
      [],
    );
    expect((await db.loadFullSnapshot()).transactions).toHaveLength(2);

    // Re-sign into Account A
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_a',
      wasSignedOut: true,
      enableCloudSync: true,
      preserveOnboarding: true,
    });

    expect(res.wiped).toBe(true);
    expect(res.decision.reason).toBe('resign_in_after_offline_copy_cloud');

    const after = await db.loadFullSnapshot();
    expect(after.transactions).toHaveLength(0);
    expect(after.accounts).toHaveLength(0);
    expect(after.syncOutbox).toHaveLength(0);
    expect(after.settings.syncOwnerId).toBe('user_a');
    expect(after.settings.lastSyncedAt).toBeNull();
    expect(after.settings.syncEpoch).toBe(0);
  });

  test('Free user (enableCloudSync: false) switching from Account A to Account B STILL wipes Account A offline copy', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, 'user_a');

    const before = await db.loadFullSnapshot();
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_free_b',
      wasSignedOut: true,
      enableCloudSync: false,
      preserveOnboarding: true,
    });

    expect(res.wiped).toBe(true);
    const after = await db.loadFullSnapshot();
    expect(after.accounts).toHaveLength(0);
    expect(after.transactions).toHaveLength(0);
    expect(after.settings.cloudSyncEnabled).toBe(false);
    expect(after.settings.syncOwnerId).toBe('user_free_b');
  });

  test('Onboarding sign-in with preserveOnboarding=false resets onboarding flag while wiping stale account', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, 'user_a');

    const before = await db.loadFullSnapshot();
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_b',
      wasSignedOut: true,
      enableCloudSync: true,
      preserveOnboarding: false,
    });

    expect(res.wiped).toBe(true);
    expect(res.snapshot.settings.hasCompletedOnboarding).toBe(false);
    expect(res.snapshot.transactions).toHaveLength(0);
  });

  test('Repeated rapid account switches (A -> B -> A -> C) never leak stale records or outbox items', async () => {
    const db = createInMemoryRepository();
    await db.init();

    // Start as A with data
    await seedAccountAData(db, 'user_a');

    // Switch A -> B
    let snap = await db.loadFullSnapshot();
    await prepareLedgerForSignIn({
      db,
      currentSettings: snap.settings,
      nextUserId: 'user_b',
      wasSignedOut: true,
      enableCloudSync: true,
    });
    expect((await db.loadFullSnapshot()).transactions).toHaveLength(0);

    // Add B's own data
    await seedAccountAData(db, 'user_b');
    expect((await db.loadFullSnapshot()).transactions).toHaveLength(1);

    // Switch B -> A
    snap = await db.loadFullSnapshot();
    await prepareLedgerForSignIn({
      db,
      currentSettings: snap.settings,
      nextUserId: 'user_a',
      wasSignedOut: true,
      enableCloudSync: true,
    });
    expect((await db.loadFullSnapshot()).transactions).toHaveLength(0);
    expect((await db.loadFullSnapshot()).syncOutbox).toHaveLength(0);

    // Switch A -> C
    snap = await db.loadFullSnapshot();
    await prepareLedgerForSignIn({
      db,
      currentSettings: snap.settings,
      nextUserId: 'user_c',
      wasSignedOut: true,
      enableCloudSync: true,
    });
    const finalSnap = await db.loadFullSnapshot();
    expect(finalSnap.transactions).toHaveLength(0);
    expect(finalSnap.accounts).toHaveLength(0);
    expect(finalSnap.settings.syncOwnerId).toBe('user_c');
  });

  test('Pure guest signing in for the first time preserves initial local wallet until cloud check runs', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, ''); // empty syncOwnerId = pure guest

    const before = await db.loadFullSnapshot();
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_brand_new',
      wasSignedOut: true,
      enableCloudSync: true,
    });

    expect(res.wiped).toBe(false);
    expect(res.decision.reason).toBe('first_time_guest_link');
    const after = await db.loadFullSnapshot();
    expect(after.accounts).toHaveLength(1);
    expect(after.transactions).toHaveLength(1);
    expect(after.settings.cloudSyncEnabled).toBe(true);
  });

  test('Free user (enableCloudSync: false) gets syncOwnerId stamped on first sign-in so later account switch wipes cleanly', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, ''); // guest starts offline with 1 account

    // Guest signs into Free Account A (cloudSync disabled)
    const before = await db.loadFullSnapshot();
    const firstSignIn = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_free_a',
      wasSignedOut: true,
      enableCloudSync: false,
    });
    expect(firstSignIn.wiped).toBe(false);
    expect((await db.loadFullSnapshot()).settings.syncOwnerId).toBe('user_free_a');

    // Now Free Account A signs out (keeping offline copy) and Free Account B signs in
    const beforeB = await db.loadFullSnapshot();
    const secondSignIn = await prepareLedgerForSignIn({
      db,
      currentSettings: beforeB.settings,
      nextUserId: 'user_free_b',
      wasSignedOut: true,
      enableCloudSync: false,
    });
    expect(secondSignIn.wiped).toBe(true);
    expect(secondSignIn.decision.reason).toBe('different_account');
    const afterB = await db.loadFullSnapshot();
    expect(afterB.accounts).toHaveLength(0);
    expect(afterB.transactions).toHaveLength(0);
    expect(afterB.settings.syncOwnerId).toBe('user_free_b');
  });

  test('Free user re-signing into their OWN Free account after keep-offline-copy NEVER loses their local transactions', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, 'user_free_a');

    const before = await db.loadFullSnapshot();
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_free_a',
      wasSignedOut: true,
      enableCloudSync: false, // Free plan — local device is the ONLY copy
    });
    expect(res.wiped).toBe(false);
    expect(res.decision.reason).toBe('resign_in_same_offline_only_preserved');
    const after = await db.loadFullSnapshot();
    expect(after.accounts).toHaveLength(1);
    expect(after.transactions).toHaveLength(1);
    expect(after.settings.syncOwnerId).toBe('user_free_a');
  });

  test('Signed-out offline copy marker (__signed_out_offline_copy__) wipes on ANY subsequent sign-in', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, '__signed_out_offline_copy__');

    const before = await db.loadFullSnapshot();
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_any',
      wasSignedOut: true,
      enableCloudSync: false,
    });
    expect(res.wiped).toBe(true);
    expect((await db.loadFullSnapshot()).accounts).toHaveLength(0);
    expect((await db.loadFullSnapshot()).transactions).toHaveLength(0);
  });

  test('Onboarding Step 2 sign-in (forceWipeLocal: true) wipes leftover stale wallets even if syncOwnerId was empty', async () => {
    const db = createInMemoryRepository();
    await db.init();
    await seedAccountAData(db, ''); // leftover stale wallets with empty owner

    const before = await db.loadFullSnapshot();
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings: before.settings,
      nextUserId: 'user_free_new',
      wasSignedOut: true,
      enableCloudSync: false,
      preserveOnboarding: false,
      forceWipeLocal: true,
    });
    expect(res.wiped).toBe(true);
    expect(res.decision.reason).toBe('forced_clean_onboarding_signin');
    const after = await db.loadFullSnapshot();
    expect(after.accounts).toHaveLength(0);
    expect(after.transactions).toHaveLength(0);
    expect(after.settings.syncOwnerId).toBe('user_free_new');
  });
});

describe('Session Isolation — Contextual Data-Safety Conflict Detection', () => {
  test('Scenario 1: detects unsynced pending outbox when re-signing into the SAME account', () => {
    const conflict = inspectSignInConflict({
      previousOwnerId: 'user_a',
      nextUserId: 'user_a',
      wasSignedOut: true,
      enableCloudSync: true,
      localAccountCount: 2,
      localTransactionCount: 15,
      pendingOutboxCount: 15,
      cloudHasUserData: true,
    });
    expect(conflict).toEqual({
      kind: 'unsynced_same_account',
      pendingCount: 15,
      accountCount: 2,
      transactionCount: 15,
    });

    // When pendingOutboxCount === 0, no popup needed
    const clean = inspectSignInConflict({
      previousOwnerId: 'user_a',
      nextUserId: 'user_a',
      wasSignedOut: true,
      enableCloudSync: true,
      localAccountCount: 2,
      localTransactionCount: 15,
      pendingOutboxCount: 0,
      cloudHasUserData: true,
    });
    expect(clean).toEqual({ kind: 'none' });
  });

  test('Scenario 2: protects Free user offline copy when switching to a different account', () => {
    const conflict = inspectSignInConflict({
      previousOwnerId: 'user_free_a',
      nextUserId: 'user_b',
      wasSignedOut: true,
      enableCloudSync: false,
      localAccountCount: 3,
      localTransactionCount: 450,
      pendingOutboxCount: 0,
      cloudHasUserData: false,
    });
    expect(conflict).toEqual({
      kind: 'different_account_local_data',
      accountCount: 3,
      transactionCount: 450,
      pendingCount: 0,
    });

    // Switching when previous account had 0 local data needs no popup
    const emptySwitch = inspectSignInConflict({
      previousOwnerId: 'user_free_a',
      nextUserId: 'user_b',
      wasSignedOut: true,
      enableCloudSync: true,
      localAccountCount: 0,
      localTransactionCount: 0,
      pendingOutboxCount: 0,
      cloudHasUserData: true,
    });
    expect(emptySwitch).toEqual({ kind: 'none' });
  });

  test('Scenario 3: detects guest local transactions signing into an existing cloud account with data', () => {
    const conflict = inspectSignInConflict({
      previousOwnerId: '',
      nextUserId: 'user_existing',
      wasSignedOut: true,
      enableCloudSync: true,
      localAccountCount: 1,
      localTransactionCount: 50,
      pendingOutboxCount: 0,
      cloudHasUserData: true,
    });
    expect(conflict).toEqual({
      kind: 'guest_and_cloud_conflict',
      accountCount: 1,
      transactionCount: 50,
    });

    // Guest signing into a BRAND-NEW empty cloud account needs no popup
    const newAccount = inspectSignInConflict({
      previousOwnerId: '',
      nextUserId: 'user_new',
      wasSignedOut: true,
      enableCloudSync: true,
      localAccountCount: 1,
      localTransactionCount: 50,
      pendingOutboxCount: 0,
      cloudHasUserData: false,
    });
    expect(newAccount).toEqual({ kind: 'none' });
  });
});
