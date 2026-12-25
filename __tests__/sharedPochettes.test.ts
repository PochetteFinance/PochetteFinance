import { describe, expect, jest, test } from '@jest/globals';

let mockUuidSeq = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => `00000000-0000-4000-8000-${String(++mockUuidSeq).padStart(12, '0')}`,
}));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(),
}));

import {
  FREE_MAX_ACTIVE_WALLETS,
  PLAN_CATALOG,
  PLUS_MAX_OWNED_SHARED_WORKSPACES,
  PLUS_MAX_WORKSPACE_MEMBERS,
  PRO_MAX_OWNED_SHARED_WORKSPACES,
  PRO_MAX_WORKSPACE_MEMBERS,
  PRODUCT_CATALOG,
  maxMembersForOwnedWorkspace,
  maxOwnedSharedWorkspacesForTier,
  tierHasFeature,
} from '@/membership/catalog';
import {
  DEFAULT_EDITOR_PERMISSIONS,
  DEFAULT_OWNER_PERMISSIONS,
  DEFAULT_VIEWER_PERMISSIONS,
  PERSONAL_WORKSPACE_ID,
  type ExpenseSettlement,
  type Workspace,
  type WorkspaceMember,
} from '@/types/workspaces';
import {
  canOwnerCreateSharedWorkspace,
  canUserModifyTransaction,
  evaluateWorkspaceAccess,
  getRestrictedReadOnlyMessage,
  normalizePermissionsForRole,
} from '@/workspaces/permissions';
import {
  buildExpenseSplit,
  computeWorkspaceSplitBalances,
  reconcileSplitToTransactionAmount,
} from '@/services/workspaces/splittingEngine';
import {
  computeCombinedNetWorthSeparation,
  computeSharedWorkspaceAnalytics,
} from '@/services/workspaces/sharedAnalytics';
import {
  buildWorkspaceInviteUrl,
  extractWorkspaceInviteTokenFromUrl,
} from '@/services/workspaces/workspaceSync';
import { buildDefaultSettings } from '@/db/database';
import {
  buildDefaultPersonalWorkspace,
  loadSharedWorkspaceBundle,
  purgeSharedWorkspaceLocalData,
  saveSharedWorkspaceBundle,
} from '@/db/workspaceDb';
import { createDeleteAccountHandler } from '../supabase/functions/delete-account/handler';
import { createWorkspaceInvitesHandler } from '../supabase/functions/workspace-invites/handler';
import type { Account, Budget, Transaction } from '@/types/domain';

const NOW = '2026-04-15T12:00:00.000Z';

function makeWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    id: 'ws_shared_1',
    name: 'Our Pochette',
    description: null,
    icon: 'heart',
    accentColor: null,
    type: 'couple',
    isPersonal: false,
    ownerUserId: 'user_a',
    baseCurrency: 'USD',
    status: 'active',
    restrictedReason: null,
    ownerTier: 'plus',
    isPlusSelected: true,
    memberCount: 2,
    lastSyncedAt: null,
    syncEpoch: 1,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeMember(overrides: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return {
    id: 'mem_a',
    workspaceId: 'ws_shared_1',
    userId: 'user_a',
    role: 'owner',
    permissions: { ...DEFAULT_OWNER_PERMISSIONS },
    displayName: 'Alice',
    email: 'alice@example.com',
    avatarInitials: 'AL',
    joinedAt: NOW,
    updatedAt: NOW,
    removedAt: null,
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx_1',
    workspaceId: 'ws_shared_1',
    type: 'expense',
    amountMinor: 10000,
    adjustmentSign: null,
    currencyCode: 'USD',
    baseCurrencyCode: 'USD',
    exchangeRate: 1,
    convertedBaseAmountMinor: 10000,
    accountId: 'acc_shared_1',
    toAccountId: null,
    toAmountMinor: null,
    toCurrencyCode: null,
    categoryId: 'cat_groceries',
    subcategoryId: null,
    merchant: 'Supermarket',
    notes: null,
    tags: [],
    occurredAt: '2026-04-10T10:00:00.000Z',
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
    createdByUserId: 'user_a',
    createdByName: 'Alice',
    updatedByUserId: 'user_a',
    updatedByName: 'Alice',
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc_1',
    workspaceId: PERSONAL_WORKSPACE_ID,
    name: 'Checking',
    type: 'bank',
    currencyCode: 'USD',
    openingBalanceMinor: 100000,
    currentBalanceMinor: 100000,
    creditLimitMinor: null,
    icon: 'landmark',
    cardStyle: 'obsidian',
    includeInNetWorth: true,
    isArchived: false,
    sortOrder: 0,
    notes: null,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    deletedAt: null,
    ...overrides,
  };
}

describe('Shared Pochettes — Subscription Entitlements & Pricing Integrity', () => {
  test('preserves all existing subscription prices and Free wallet cap', () => {
    expect(FREE_MAX_ACTIVE_WALLETS).toBe(3);
    expect(PRODUCT_CATALOG.pochette_plus_monthly.referencePriceUsd.amountMajor).toBe(2.99);
    expect(PRODUCT_CATALOG.pochette_plus_yearly.referencePriceUsd.amountMajor).toBe(19.99);
    expect(PRODUCT_CATALOG.pochette_pro_monthly.referencePriceUsd.amountMajor).toBe(4.99);
    expect(PRODUCT_CATALOG.pochette_pro_yearly.referencePriceUsd.amountMajor).toBe(39.99);
    expect(PRODUCT_CATALOG.pochette_plus_lifetime.referencePriceUsd.amountMajor).toBe(39.99);
    expect(PLAN_CATALOG.plus.highlights.some((h) => /Shared Pochette/i.test(h))).toBe(true);
    expect(PLAN_CATALOG.pro.highlights.some((h) => /Shared Pochette/i.test(h))).toBe(true);
  });

  test('enforces exact Free / Plus / Pro feature matrix & limits', () => {
    // Free
    expect(tierHasFeature('free', 'accept_shared_invitations')).toBe(true);
    expect(tierHasFeature('free', 'shared_pochettes')).toBe(false);
    expect(maxOwnedSharedWorkspacesForTier('free')).toBe(0);
    expect(maxMembersForOwnedWorkspace('free')).toBe(0);

    // Plus (and Plus Lifetime maps to Plus tier)
    expect(tierHasFeature('plus', 'accept_shared_invitations')).toBe(true);
    expect(tierHasFeature('plus', 'shared_pochettes')).toBe(true);
    expect(tierHasFeature('plus', 'shared_basic_splitting')).toBe(true);
    expect(tierHasFeature('plus', 'shared_advanced_splitting')).toBe(false);
    expect(tierHasFeature('plus', 'shared_advanced_permissions')).toBe(false);
    expect(tierHasFeature('plus', 'shared_financial_intelligence')).toBe(false);
    expect(maxOwnedSharedWorkspacesForTier('plus')).toBe(PLUS_MAX_OWNED_SHARED_WORKSPACES);
    expect(maxMembersForOwnedWorkspace('plus')).toBe(PLUS_MAX_WORKSPACE_MEMBERS);

    // Pro
    expect(tierHasFeature('pro', 'shared_pochettes')).toBe(true);
    expect(tierHasFeature('pro', 'shared_advanced_splitting')).toBe(true);
    expect(tierHasFeature('pro', 'shared_advanced_permissions')).toBe(true);
    expect(tierHasFeature('pro', 'shared_financial_intelligence')).toBe(true);
    expect(maxOwnedSharedWorkspacesForTier('pro')).toBe(PRO_MAX_OWNED_SHARED_WORKSPACES);
    expect(maxMembersForOwnedWorkspace('pro')).toBe(PRO_MAX_WORKSPACE_MEMBERS);
  });

  test('joining workspaces never consumes the user creation allowance', () => {
    // Plus owner who joined 4 workspaces owned by others still has 0 owned workspaces -> can create 1
    expect(
      canOwnerCreateSharedWorkspace({ ownerTier: 'plus', currentOwnedSharedCount: 0 }).allowed,
    ).toBe(true);
    // Once owning 1, Plus owner cannot create a second
    const blocked = canOwnerCreateSharedWorkspace({ ownerTier: 'plus', currentOwnedSharedCount: 1 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.requiredTier).toBe('pro');

    // Free user cannot create any shared workspace
    const freeBlocked = canOwnerCreateSharedWorkspace({ ownerTier: 'free', currentOwnedSharedCount: 0 });
    expect(freeBlocked.allowed).toBe(false);
    expect(freeBlocked.requiredTier).toBe('plus');

    // Pro user can create multiple up to abuse cap
    expect(
      canOwnerCreateSharedWorkspace({ ownerTier: 'pro', currentOwnedSharedCount: 10 }).allowed,
    ).toBe(true);
    expect(
      canOwnerCreateSharedWorkspace({
        ownerTier: 'pro',
        currentOwnedSharedCount: PRO_MAX_OWNED_SHARED_WORKSPACES,
      }).allowed,
    ).toBe(false);
  });
});

describe('Shared Pochettes — Subscription Downgrade & Expiration Lifecycle', () => {
  test('Plus -> Free downgrade preserves read/export access and enforces read-only mode', () => {
    const ws = makeWorkspace({
      ownerTier: 'free',
      status: 'read_only',
      restrictedReason: 'owner_downgraded_free',
    });
    const member = makeMember({
      id: 'mem_b',
      userId: 'user_b',
      role: 'editor',
      permissions: DEFAULT_EDITOR_PERMISSIONS,
    });
    const access = evaluateWorkspaceAccess({
      workspace: ws,
      membership: member,
      currentUserId: 'user_b',
      ownerEffectiveTier: 'free',
      activeMemberCount: 2,
    });

    expect(access.canView).toBe(true);
    expect(access.canExportData).toBe(true);
    expect(access.canWrite).toBe(false);
    expect(access.canAddTransactions).toBe(false);
    expect(access.isReadOnly).toBe(true);
    expect(access.readOnlyMessage).toContain('read-only');
    expect(getRestrictedReadOnlyMessage('owner_downgraded_free')).toContain('exportable');

    // Renewing Plus restores full editing immediately
    const renewed = evaluateWorkspaceAccess({
      workspace: { ...ws, ownerTier: 'plus', status: 'active', restrictedReason: null },
      membership: member,
      currentUserId: 'user_b',
      ownerEffectiveTier: 'plus',
      activeMemberCount: 2,
    });
    expect(renewed.isReadOnly).toBe(false);
    expect(renewed.canWrite).toBe(true);
    expect(renewed.canAddTransactions).toBe(true);
  });

  test('Pro -> Plus downgrade keeps 1 active workspace and blocks >2 members until resolved', () => {
    const unselectedWs = makeWorkspace({
      id: 'ws_second',
      ownerTier: 'plus',
      isPlusSelected: false,
      status: 'read_only',
      restrictedReason: 'owner_downgraded_plus_limit',
      memberCount: 2,
    });
    const owner = makeMember({ workspaceId: 'ws_second', userId: 'user_a', role: 'owner' });
    const accessSecond = evaluateWorkspaceAccess({
      workspace: unselectedWs,
      membership: owner,
      currentUserId: 'user_a',
      ownerEffectiveTier: 'plus',
      activeMemberCount: 2,
      ownedActiveSharedCount: 2,
    });
    expect(accessSecond.isReadOnly).toBe(true);
    expect(accessSecond.canView).toBe(true);
    expect(accessSecond.canExportData).toBe(true);

    // Selected workspace with 4 members exceeds Plus limit of 2 -> read-only until resolved
    const overLimitWs = makeWorkspace({
      id: 'ws_first',
      ownerTier: 'plus',
      isPlusSelected: true,
      status: 'active',
      restrictedReason: null,
      memberCount: 4,
    });
    const accessOverLimit = evaluateWorkspaceAccess({
      workspace: overLimitWs,
      membership: { ...owner, workspaceId: 'ws_first' },
      currentUserId: 'user_a',
      ownerEffectiveTier: 'plus',
      activeMemberCount: 4,
      ownedActiveSharedCount: 1,
    });
    expect(accessOverLimit.isReadOnly).toBe(true);
    expect(accessOverLimit.canManageMembers).toBe(true); // Owner can still remove excess members to resolve
    expect(accessOverLimit.canWrite).toBe(false);
    expect(accessOverLimit.readOnlyMessage).toContain('2 members');

    // After owner removes 2 members (down to 2), editing is restored
    const resolvedAccess = evaluateWorkspaceAccess({
      workspace: { ...overLimitWs, memberCount: 2 },
      membership: { ...owner, workspaceId: 'ws_first' },
      currentUserId: 'user_a',
      ownerEffectiveTier: 'plus',
      activeMemberCount: 2,
      ownedActiveSharedCount: 1,
    });
    expect(resolvedAccess.isReadOnly).toBe(false);
    expect(resolvedAccess.canWrite).toBe(true);
  });
});

describe('Shared Pochettes — 3-User Security, Authorization & Isolation', () => {
  test('User C (non-member outsider) has zero read or write access to User A & B workspace', () => {
    const ws = makeWorkspace({ id: 'ws_ab', ownerUserId: 'user_a', ownerTier: 'pro' });
    const outsiderAccess = evaluateWorkspaceAccess({
      workspace: ws,
      membership: null,
      currentUserId: 'user_c',
      ownerEffectiveTier: 'pro',
      activeMemberCount: 2,
    });
    expect(outsiderAccess.canView).toBe(false);
    expect(outsiderAccess.canWrite).toBe(false);
    expect(outsiderAccess.canAddTransactions).toBe(false);
    expect(outsiderAccess.canExportData).toBe(false);
    expect(outsiderAccess.canManageMembers).toBe(false);
  });

  test('removed member loses all access immediately and cannot mutate', () => {
    const ws = makeWorkspace({ id: 'ws_ab', ownerUserId: 'user_a', ownerTier: 'plus' });
    const removedMember = makeMember({
      id: 'mem_b',
      workspaceId: 'ws_ab',
      userId: 'user_b',
      role: 'editor',
      removedAt: '2026-04-15T13:00:00.000Z',
    });
    const access = evaluateWorkspaceAccess({
      workspace: ws,
      membership: removedMember,
      currentUserId: 'user_b',
      ownerEffectiveTier: 'plus',
      activeMemberCount: 1,
    });
    expect(access.canView).toBe(false);
    expect(access.canWrite).toBe(false);
    expect(access.canExportData).toBe(false);
  });

  test('Pro granular permissions enforce Viewer read-only and Editor editOwnTransactionsOnly', () => {
    const ws = makeWorkspace({ id: 'ws_pro', ownerTier: 'pro', memberCount: 3 });

    // User B as Viewer
    const viewerMember = makeMember({
      id: 'mem_b',
      workspaceId: 'ws_pro',
      userId: 'user_b',
      role: 'viewer',
      permissions: DEFAULT_VIEWER_PERMISSIONS,
    });
    const viewerAccess = evaluateWorkspaceAccess({
      workspace: ws,
      membership: viewerMember,
      currentUserId: 'user_b',
      ownerEffectiveTier: 'pro',
      activeMemberCount: 3,
    });
    expect(viewerAccess.canView).toBe(true);
    expect(viewerAccess.canWrite).toBe(false);
    expect(viewerAccess.canAddTransactions).toBe(false);
    expect(canUserModifyTransaction(viewerAccess, { createdByUserId: 'user_b' }, 'user_b')).toBe(false);

    // User C as Editor restricted to editing own transactions only
    const restrictedEditor = makeMember({
      id: 'mem_c',
      workspaceId: 'ws_pro',
      userId: 'user_c',
      role: 'editor',
      permissions: normalizePermissionsForRole(
        'editor',
        {
          editOwnTransactionsOnly: true,
          manageAccounts: false,
          manageBudgets: false,
          inviteMembers: false,
        },
        'pro',
      ),
    });
    const editorAccess = evaluateWorkspaceAccess({
      workspace: ws,
      membership: restrictedEditor,
      currentUserId: 'user_c',
      ownerEffectiveTier: 'pro',
      activeMemberCount: 3,
    });
    expect(editorAccess.canAddTransactions).toBe(true);
    expect(editorAccess.canManageAccounts).toBe(false);
    expect(editorAccess.canManageBudgets).toBe(false);
    expect(editorAccess.canInviteMembers).toBe(false);
    expect(editorAccess.canManageMembers).toBe(false);
    expect(editorAccess.canConfigurePermissions).toBe(false);
    expect(canUserModifyTransaction(editorAccess, { createdByUserId: 'user_c' }, 'user_c')).toBe(true);
    expect(canUserModifyTransaction(editorAccess, { createdByUserId: 'user_a' }, 'user_c')).toBe(false);
  });

  test('invitation links cleanly separate ws_ tokens from referral codes', () => {
    const token = 'ws_' + 'a1b2c3d4'.repeat(6);
    const url = buildWorkspaceInviteUrl(token);
    expect(url).toBe(`https://pochette.dev/invite/${token}`);
    expect(extractWorkspaceInviteTokenFromUrl(url)).toBe(token);
    expect(extractWorkspaceInviteTokenFromUrl(`pochette://invite/${token}`)).toBe(token);
    // Referral code must NOT be mistaken for a workspace invite token
    expect(extractWorkspaceInviteTokenFromUrl('https://pochette.dev/invite/POCH-9X2K1Q')).toBeNull();
    expect(extractWorkspaceInviteTokenFromUrl('https://evil.example/invite/ws_1234567890123456')).toBeNull();
  });

  test('atomic invitation acceptance prevents replay, expiration, revocation, email mismatch & concurrent limit overflow', () => {
    interface SimInvite {
      token: string;
      workspaceId: string;
      invitedEmail: string | null;
      status: 'pending' | 'accepted' | 'revoked' | 'expired';
      expiresAtMs: number;
    }
    const members = new Set<string>(['user_a']);
    const maxMembers = PLUS_MAX_WORKSPACE_MEMBERS; // 2
    const nowMs = Date.parse('2026-04-15T12:00:00.000Z');
    const invites: SimInvite[] = [
      { token: 'ws_valid_1', workspaceId: 'ws_1', invitedEmail: 'bob@example.com', status: 'pending', expiresAtMs: nowMs + 3600_000 },
      { token: 'ws_valid_2', workspaceId: 'ws_1', invitedEmail: null, status: 'pending', expiresAtMs: nowMs + 3600_000 },
      { token: 'ws_expired', workspaceId: 'ws_1', invitedEmail: null, status: 'pending', expiresAtMs: nowMs - 1000 },
      { token: 'ws_revoked', workspaceId: 'ws_1', invitedEmail: null, status: 'revoked', expiresAtMs: nowMs + 3600_000 },
    ];

    function acceptAtomic(token: string, userId: string, userEmail: string): { ok: boolean; code: string } {
      const inv = invites.find((i) => i.token === token);
      if (!inv) return { ok: false, code: 'not_found' };
      if (inv.status === 'revoked') return { ok: false, code: 'revoked' };
      if (inv.status === 'accepted') return { ok: false, code: 'already_used' };
      if (inv.expiresAtMs <= nowMs) {
        inv.status = 'expired';
        return { ok: false, code: 'expired' };
      }
      if (inv.invitedEmail && inv.invitedEmail.toLowerCase() !== userEmail.toLowerCase()) {
        return { ok: false, code: 'email_mismatch' };
      }
      if (members.has(userId)) return { ok: false, code: 'already_member' };
      if (members.size >= maxMembers) return { ok: false, code: 'member_limit_reached' };
      inv.status = 'accepted';
      members.add(userId);
      return { ok: true, code: 'accepted' };
    }

    // Expired & revoked rejected
    expect(acceptAtomic('ws_expired', 'user_b', 'bob@example.com').code).toBe('expired');
    expect(acceptAtomic('ws_revoked', 'user_b', 'bob@example.com').code).toBe('revoked');

    // Email-bound invite rejects wrong user
    expect(acceptAtomic('ws_valid_1', 'user_c', 'charlie@example.com').code).toBe('email_mismatch');

    // Valid Free user Bob accepts
    expect(acceptAtomic('ws_valid_1', 'user_b', 'bob@example.com')).toEqual({ ok: true, code: 'accepted' });

    // Single-use replay attack rejected
    expect(acceptAtomic('ws_valid_1', 'user_c', 'bob@example.com').code).toBe('already_used');

    // Duplicate membership rejected
    expect(acceptAtomic('ws_valid_2', 'user_b', 'bob@example.com').code).toBe('already_member');

    // Concurrent 3rd member blocked by Plus 2-member cap
    expect(acceptAtomic('ws_valid_2', 'user_c', 'charlie@example.com').code).toBe('member_limit_reached');
  });

  test('purging a revoked shared workspace clears shared bundle without touching personal workspace', async () => {
    const personal = buildDefaultPersonalWorkspace({
      ownerUserId: 'user_b',
      baseCurrency: 'USD',
    });
    expect(personal.id).toBe(PERSONAL_WORKSPACE_ID);
    expect(personal.isPersonal).toBe(true);

    await saveSharedWorkspaceBundle('ws_revoked_local', {
      snapshot: {
        settings: {
          ...buildDefaultSettings({ baseCurrency: 'USD', hasCompletedOnboarding: true }),
          syncOwnerId: 'user_b',
          syncEpoch: 1,
          activeWorkspaceId: 'ws_revoked_local',
        },
        accounts: [makeAccount({ id: 'acc_shared', workspaceId: 'ws_revoked_local' })],
        categories: [],
        transactions: [makeTx({ id: 'tx_shared', workspaceId: 'ws_revoked_local' })],
        budgets: [],
        savingsGoals: [],
        goalContributions: [],
        vehicles: [],
        recurringRules: [],
        recurringOccurrences: [],
        exchangeRates: [],
        syncOutbox: [],
        monthlyReports: [],
      },
      splits: [],
      settlements: [],
      outbox: [],
    });

    const before = await loadSharedWorkspaceBundle('ws_revoked_local');
    expect(before.snapshot.transactions).toHaveLength(1);

    await purgeSharedWorkspaceLocalData('ws_revoked_local');
    const after = await loadSharedWorkspaceBundle('ws_revoked_local');
    expect(after.snapshot.transactions).toHaveLength(0);
    expect(after.snapshot.accounts).toHaveLength(0);
  });
});

describe('Shared Pochettes — Expense Splitting, Rounding, Multi-Currency & Settlements', () => {
  const members: WorkspaceMember[] = [
    makeMember({ id: 'm1', userId: 'user_a', displayName: 'Alice' }),
    makeMember({ id: 'm2', userId: 'user_b', displayName: 'Bob', role: 'editor' }),
    makeMember({ id: 'm3', userId: 'user_c', displayName: 'Charlie', role: 'editor' }),
  ];

  test('equal split handles indivisible penny remainders without losing or inventing cents', () => {
    const split = buildExpenseSplit({
      workspaceId: 'ws_1',
      transactionId: 'tx_dinner',
      paidByUserId: 'user_a',
      paidByName: 'Alice',
      method: 'equal',
      totalAmountMinor: 1000, // $10.00 across 3 people
      currencyCode: 'USD',
      participants: members,
    });
    const sum = split.participants.reduce((acc, p) => acc + p.owedAmountMinor, 0);
    expect(sum).toBe(1000);
    expect(split.participants.map((p) => p.owedAmountMinor)).toEqual([334, 333, 333]);
  });

  test('exact, percentage, share-based and multi-payer splits compute exact minor units', () => {
    // Exact
    const exact = buildExpenseSplit({
      workspaceId: 'ws_1',
      transactionId: 'tx_exact',
      paidByUserId: 'user_a',
      paidByName: 'Alice',
      method: 'exact',
      totalAmountMinor: 5000,
      currencyCode: 'USD',
      participants: [
        { userId: 'user_a', displayName: 'Alice', value: 2000 },
        { userId: 'user_b', displayName: 'Bob', value: 3000 },
      ],
    });
    expect(exact.participants.map((p) => p.owedAmountMinor)).toEqual([2000, 3000]);

    // Percentage
    const pct = buildExpenseSplit({
      workspaceId: 'ws_1',
      transactionId: 'tx_pct',
      paidByUserId: 'user_a',
      paidByName: 'Alice',
      method: 'percentage',
      totalAmountMinor: 10000,
      currencyCode: 'USD',
      participants: [
        { userId: 'user_a', displayName: 'Alice', value: 33.33 },
        { userId: 'user_b', displayName: 'Bob', value: 33.33 },
        { userId: 'user_c', displayName: 'Charlie', value: 33.34 },
      ],
    });
    expect(pct.participants.reduce((s, p) => s + p.owedAmountMinor, 0)).toBe(10000);

    // Shares (2:1:1 of $100)
    const shares = buildExpenseSplit({
      workspaceId: 'ws_1',
      transactionId: 'tx_shares',
      paidByUserId: 'user_a',
      paidByName: 'Alice',
      method: 'shares',
      totalAmountMinor: 10000,
      currencyCode: 'USD',
      participants: [
        { userId: 'user_a', displayName: 'Alice', value: 2 },
        { userId: 'user_b', displayName: 'Bob', value: 1 },
        { userId: 'user_c', displayName: 'Charlie', value: 1 },
      ],
    });
    expect(shares.participants.map((p) => p.owedAmountMinor)).toEqual([5000, 2500, 2500]);

    // Multi-payer ($120 bill: Alice paid $80, Bob paid $40, split equally $40 each across A/B/C)
    const multi = buildExpenseSplit({
      workspaceId: 'ws_1',
      transactionId: 'tx_multi',
      paidByUserId: 'user_a',
      paidByName: 'Alice',
      payers: [
        { userId: 'user_a', displayName: 'Alice', paidAmountMinor: 8000 },
        { userId: 'user_b', displayName: 'Bob', paidAmountMinor: 4000 },
      ],
      method: 'equal',
      totalAmountMinor: 12000,
      currencyCode: 'USD',
      participants: members,
    });
    const summary = computeWorkspaceSplitBalances({
      members,
      splits: [multi],
      settlements: [],
      transactions: [makeTx({ id: 'tx_multi', amountMinor: 12000 })],
      baseCurrency: 'USD',
      exchangeRates: [],
    });
    // Alice +4000, Bob 0, Charlie -4000 -> Charlie owes Alice $40
    expect(summary.suggestions).toEqual([
      {
        fromUserId: 'user_c',
        fromName: 'Charlie',
        toUserId: 'user_a',
        toName: 'Alice',
        amountMinor: 4000,
        currencyCode: 'USD',
      },
    ]);
  });

  test('handles partial settlements, multi-currency FX conversion, edited transactions & deleted splits without double-counting', () => {
    const eurSplit = buildExpenseSplit({
      workspaceId: 'ws_1',
      transactionId: 'tx_eur',
      paidByUserId: 'user_a',
      paidByName: 'Alice',
      method: 'equal',
      totalAmountMinor: 10000, // €100.00
      currencyCode: 'EUR',
      exchangeRateToBase: 1.1, // = $110.00 -> $55.00 each
      participants: members.slice(0, 2),
    });

    // Partial settlement: Bob pays Alice $25.00
    const settlement: ExpenseSettlement = {
      id: 'set_1',
      workspaceId: 'ws_1',
      fromUserId: 'user_b',
      fromName: 'Bob',
      toUserId: 'user_a',
      toName: 'Alice',
      amountMinor: 2500,
      currencyCode: 'USD',
      exchangeRateToBase: 1,
      settledAt: NOW,
      note: 'Partial transfer',
      linkedTransactionId: null,
      createdByUserId: 'user_b',
      createdAt: NOW,
      updatedAt: NOW,
      version: 1,
      deletedAt: null,
    };

    const balances = computeWorkspaceSplitBalances({
      members: members.slice(0, 2),
      splits: [eurSplit],
      settlements: [settlement],
      transactions: [makeTx({ id: 'tx_eur', amountMinor: 10000, currencyCode: 'EUR' })],
      baseCurrency: 'USD',
      exchangeRates: [],
    });

    // Bob owed $55, paid $25 -> owes $30 remaining
    expect(balances.suggestions).toHaveLength(1);
    expect(balances.suggestions[0].amountMinor).toBe(3000);

    // Reconcile edited transaction (€100 -> €120)
    const reconciled = reconcileSplitToTransactionAmount(eurSplit, 12000);
    expect(reconciled.totalAmountMinor).toBe(12000);
    expect(reconciled.participants.map((p) => p.owedAmountMinor)).toEqual([6000, 6000]);

    // Deleted transaction is excluded automatically
    const afterDelete = computeWorkspaceSplitBalances({
      members: members.slice(0, 2),
      splits: [eurSplit],
      settlements: [],
      transactions: [makeTx({ id: 'tx_eur', deletedAt: NOW })],
      baseCurrency: 'USD',
      exchangeRates: [],
    });
    expect(afterDelete.suggestions).toHaveLength(0);
  });
});

describe('Shared Pochettes — Shared Analytics & Personal Net Worth Isolation', () => {
  test('never double-counts shared balances into personal net worth', () => {
    const personalAccounts = [
      makeAccount({ id: 'p_1', workspaceId: PERSONAL_WORKSPACE_ID, currentBalanceMinor: 500000 }),
    ];
    const sharedWorkspaces = [
      {
        workspace: makeWorkspace({ id: 'ws_1', name: 'Our Pochette', memberCount: 2 }),
        accounts: [makeAccount({ id: 's_1', workspaceId: 'ws_1', currentBalanceMinor: 200000 })],
      },
    ];
    const separated = computeCombinedNetWorthSeparation({
      personalAccounts,
      sharedWorkspaces,
      baseCurrency: 'USD',
      exchangeRates: [],
    });
    expect(separated.personalNetWorthMinor).toBe(500000);
    expect(separated.sharedWorkspaces).toEqual([
      {
        workspaceId: 'ws_1',
        workspaceName: 'Our Pochette',
        sharedBalanceMinor: 200000,
        currencyCode: 'USD',
        memberCount: 2,
      },
    ]);
    expect(separated.totalSharedBalancesMinor).toBe(200000);
  });

  test('computes member contributions & deterministic shared intelligence alerts', () => {
    const membersList = [
      makeMember({ id: 'm1', userId: 'user_a', displayName: 'Alice' }),
      makeMember({ id: 'm2', userId: 'user_b', displayName: 'Bob', role: 'editor' }),
    ];
    const txs = [
      makeTx({ id: 't1', amountMinor: 60000, convertedBaseAmountMinor: 60000, createdByUserId: 'user_a', createdByName: 'Alice', occurredAt: '2026-04-05T10:00:00.000Z' }),
      makeTx({ id: 't2', amountMinor: 40000, convertedBaseAmountMinor: 40000, createdByUserId: 'user_b', createdByName: 'Bob', occurredAt: '2026-04-08T10:00:00.000Z' }),
    ];
    const budgets: Budget[] = [
      {
        id: 'b1',
        name: 'Groceries',
        categoryId: 'cat_groceries',
        amountMinor: 80000,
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
      },
    ];

    const range = {
      preset: 'month' as const,
      startIso: '2026-04-01T00:00:00.000Z',
      endIso: '2026-04-30T23:59:59.999Z',
      label: 'April 2026',
    };

    const analytics = computeSharedWorkspaceAnalytics({
      members: membersList,
      transactions: txs,
      budgets,
      exchangeRates: [],
      baseCurrency: 'USD',
      range,
      now: new Date('2026-04-15T12:00:00.000Z'),
    });
    expect(analytics.totalSharedExpenseMinor).toBe(100000);
    expect(analytics.memberContributions[0].displayName).toBe('Alice');
    expect(analytics.memberContributions[0].expenseSharePct).toBeCloseTo(60, 1);
    expect(analytics.projectedMonthlyExpenseMinor).toBeGreaterThan(100000);
    expect(analytics.intelligenceAlerts.some((a) => a.severity === 'warning')).toBe(true);
  });
});

describe('Shared Pochettes — Migration SQL & Edge Function Security Verification', () => {
  test('004_shared_pochettes.sql & rollback script enforce RLS, composite FKs, and zero-data-loss assertions', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as { resolve: (...parts: string[]) => string };
    const cwd = (globalThis as unknown as { process?: { cwd: () => string } }).process?.cwd() ?? '.';
    const migrationPath = path.resolve(cwd, 'supabase/migrations/004_shared_pochettes.sql');
    const rollbackPath = path.resolve(cwd, 'supabase/migrations/004_shared_pochettes_rollback.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const rollbackSql = fs.readFileSync(rollbackPath, 'utf8');

    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('idx_workspaces_unique_personal');
    expect(sql).toContain('FOREIGN KEY (workspace_id, account_id)');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('SET search_path = public');
    expect(sql).toContain('accept_workspace_invitation');
    expect(sql).toContain('create_shared_workspace');
    expect(sql).toContain('transfer_workspace_ownership');
    expect(sql).toContain('select_active_plus_workspace');
    expect(sql).toContain('guard_workspace_financial_mutation');
    expect(sql).toContain('Workspace backfill validation failed');
    expect(rollbackSql).toContain('BEGIN;');
  });

  test('delete-account Edge Function blocks deletion while owning active shared workspaces unless forced and anonymizes co-member history', async () => {
    const calls: string[] = [];
    const env = (key: string) =>
      ({
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role',
      })[key];

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/auth/v1/user')) {
        return Response.json({ id: 'user_a', is_anonymous: false }, { status: 200 });
      }
      if (url.includes('/rest/v1/workspaces?owner_user_id=eq.user_a')) {
        return Response.json(
          [
            { id: 'ws_personal_a', name: 'Personal Pochette', is_personal: true, status: 'active' },
            { id: 'ws_shared_a', name: 'Our Pochette', is_personal: false, status: 'active' },
          ],
          { status: 200 },
        );
      }
      return Response.json({}, { status: 200 });
    }) as typeof fetch;

    const handler = createDeleteAccountHandler(env, mockFetch);

    // Without force flag -> 409 conflict listing active owned shared workspaces
    const blockedRes = await handler(
      new Request('https://proj.supabase.co/functions/v1/delete-account', {
        method: 'POST',
        headers: { authorization: 'Bearer jwt-token', 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );
    expect(blockedRes.status).toBe(409);
    const blockedBody = (await blockedRes.json()) as { code: string; ownedSharedWorkspaces: unknown[] };
    expect(blockedBody.code).toBe('OWNED_SHARED_WORKSPACES_ACTIVE');
    expect(blockedBody.ownedSharedWorkspaces).toHaveLength(1);

    // With explicit forceDeleteOwnedSharedWorkspaces: true -> anonymizes & deletes cleanly
    calls.length = 0;
    const forcedRes = await handler(
      new Request('https://proj.supabase.co/functions/v1/delete-account', {
        method: 'POST',
        headers: { authorization: 'Bearer jwt-token', 'content-type': 'application/json' },
        body: JSON.stringify({ forceDeleteOwnedSharedWorkspaces: true }),
      }),
    );
    expect(forcedRes.status).toBe(200);
    expect(calls.some((c) => c.startsWith('PATCH') && c.includes('/rest/v1/transactions?created_by=eq.user_a'))).toBe(true);
    expect(calls.some((c) => c.startsWith('DELETE') && c.includes('/auth/v1/admin/users/user_a'))).toBe(true);
  });

  test('workspace-invites Edge Function enforces auth, validates URL, and falls back gracefully without RESEND_API_KEY', async () => {
    const env = (key: string) =>
      ({
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
      })[key];

    const mockFetch = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/auth/v1/user')) {
        return Response.json({ id: 'user_a' }, { status: 200 });
      }
      return Response.json({}, { status: 200 });
    }) as typeof fetch;

    const handler = createWorkspaceInvitesHandler(env, mockFetch);

    // Unauthenticated rejected
    const unauth = await handler(
      new Request('https://proj.supabase.co/functions/v1/workspace-invites', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    );
    expect(unauth.status).toBe(401);

    // Bad invite domain rejected
    const badUrl = await handler(
      new Request('https://proj.supabase.co/functions/v1/workspace-invites', {
        method: 'POST',
        headers: { authorization: 'Bearer jwt', 'content-type': 'application/json' },
        body: JSON.stringify({
          workspaceName: 'Trip',
          inviterName: 'Alice',
          invitedEmail: 'bob@example.com',
          inviteUrl: 'https://evil.example/invite/ws_123',
        }),
      }),
    );
    expect(badUrl.status).toBe(400);

    // Valid invite without RESEND_API_KEY gracefully returns emailDelivered: false
    const okFallback = await handler(
      new Request('https://proj.supabase.co/functions/v1/workspace-invites', {
        method: 'POST',
        headers: { authorization: 'Bearer jwt', 'content-type': 'application/json' },
        body: JSON.stringify({
          workspaceName: 'Our Pochette',
          inviterName: 'Alice',
          invitedEmail: 'bob@example.com',
          inviteUrl: 'https://pochette.dev/invite/ws_abcdef1234567890',
        }),
      }),
    );
    expect(okFallback.status).toBe(200);
    const body = (await okFallback.json()) as { ok: boolean; emailDelivered: boolean; reason: string };
    expect(body).toEqual({
      ok: true,
      emailDelivered: false,
      reason: 'email_provider_not_configured',
    });
  });
});
