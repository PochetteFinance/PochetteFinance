import type { AppSettings } from '@/types/domain';
import type { DatabaseRepository, DatabaseSnapshot } from '@/db/database';

export type SignInIsolationReason =
  | 'different_account'
  | 'resign_in_after_offline_copy_cloud'
  | 'resign_in_same_offline_only_preserved'
  | 'forced_clean_onboarding_signin'
  | 'first_time_guest_link'
  | 'already_active_same_session';

export interface SignInIsolationDecision {
  shouldWipeLocal: boolean;
  reason: SignInIsolationReason;
  nextSyncOwnerId: string;
  nextSyncEpoch: number;
  nextLastSyncedAt: string | null;
}

/**
 * Pure decision function governing whether local ledger data must be wiped
 * before completing a cloud sign-in.
 *
 * Strict data-safety & anti-stale guarantees:
 * 1. Switching to a DIFFERENT account (`previousOwnerId !== nextUserId`) ALWAYS wipes
 *    all local data & outbox so Account A's records can never leak into Account B.
 * 2. Re-signing into the SAME account after signing out ("keep offline copy"):
 *    - When `enableCloudSync` is TRUE (cloud has the authoritative ledger): wipes the
 *      stale offline copy so fresh cloud data is pulled cleanly without stale records.
 *    - When `enableCloudSync` is FALSE (e.g. Free plan, data ONLY lives on this device):
 *      PRESERVES the local ledger so the user NEVER loses their only copy of their data.
 * 3. Signing in during Onboarding (`forceWipeLocal: true`): wipes leftover stale records
 *    only when there is no unsynced Free-user history to protect.
 * 4. Pure first-time guest (`!previousOwnerId`): preserves local guest setup (and
 *    syncEngine still wipes guest data if the cloud account already has real data).
 */
export function evaluateSignInIsolation(params: {
  previousOwnerId: string | null | undefined;
  nextUserId: string;
  wasSignedOut: boolean;
  enableCloudSync?: boolean;
  forceWipeLocal?: boolean;
}): SignInIsolationDecision {
  const prevOwner = (params.previousOwnerId ?? '').trim();
  const nextUser = params.nextUserId.trim();
  const cloudSync = params.enableCloudSync ?? true;

  if (!nextUser) {
    return {
      shouldWipeLocal: false,
      reason: 'first_time_guest_link',
      nextSyncOwnerId: prevOwner,
      nextSyncEpoch: 0,
      nextLastSyncedAt: null,
    };
  }

  // Case 1: Switching from Account A to Account B (also covers '__signed_out_offline_copy__')
  if (prevOwner && prevOwner !== nextUser) {
    return {
      shouldWipeLocal: true,
      reason: 'different_account',
      nextSyncOwnerId: nextUser,
      nextSyncEpoch: 0,
      nextLastSyncedAt: null,
    };
  }

  // Case 2: Re-signing into the SAME account after signing out ("keep offline copy")
  if (prevOwner && prevOwner === nextUser && params.wasSignedOut) {
    if (cloudSync) {
      return {
        shouldWipeLocal: true,
        reason: 'resign_in_after_offline_copy_cloud',
        nextSyncOwnerId: nextUser,
        nextSyncEpoch: 0,
        nextLastSyncedAt: null,
      };
    }
    // Same user, NO cloud sync (Free / sync off): local device is their ONLY copy — never destroy it!
    return {
      shouldWipeLocal: false,
      reason: 'resign_in_same_offline_only_preserved',
      nextSyncOwnerId: nextUser,
      nextSyncEpoch: 0,
      nextLastSyncedAt: null,
    };
  }

  // Case 3: Explicit clean sign-in (e.g. Onboarding Step 2 before wallet creation)
  if (params.forceWipeLocal) {
    return {
      shouldWipeLocal: true,
      reason: 'forced_clean_onboarding_signin',
      nextSyncOwnerId: nextUser,
      nextSyncEpoch: 0,
      nextLastSyncedAt: null,
    };
  }

  // Case 4: Pure guest linking for the first time (syncEngine handles cloud-has-data wipe)
  if (!prevOwner) {
    return {
      shouldWipeLocal: false,
      reason: 'first_time_guest_link',
      nextSyncOwnerId: '',
      nextSyncEpoch: 0,
      nextLastSyncedAt: null,
    };
  }

  // Case 5: Same user already signed in (e.g. token refresh) — do NOT wipe active session
  return {
    shouldWipeLocal: false,
    reason: 'already_active_same_session',
    nextSyncOwnerId: nextUser,
    nextSyncEpoch: 0,
    nextLastSyncedAt: null,
  };
}

export interface PrepareLedgerForSignInParams {
  db: DatabaseRepository;
  currentSettings: AppSettings;
  nextUserId: string;
  wasSignedOut: boolean;
  enableCloudSync: boolean;
  preserveOnboarding?: boolean;
  forceWipeLocal?: boolean;
}

export interface PrepareLedgerForSignInResult {
  wiped: boolean;
  decision: SignInIsolationDecision;
  snapshot: DatabaseSnapshot;
}

/**
 * Executes the sign-in isolation decision against the local database repository.
 * When a wipe is required, preserves non-sensitive UI preferences (appearance, accent,
 * card finish, hideBalances) while completely erasing all financial records, outbox,
 * monthly reports, and stale sync cursors.
 */
export async function prepareLedgerForSignIn(
  params: PrepareLedgerForSignInParams,
): Promise<PrepareLedgerForSignInResult> {
  const {
    db,
    currentSettings,
    nextUserId,
    wasSignedOut,
    enableCloudSync,
    preserveOnboarding = true,
    forceWipeLocal = false,
  } = params;

  const decision = evaluateSignInIsolation({
    previousOwnerId: currentSettings.syncOwnerId,
    nextUserId,
    wasSignedOut,
    enableCloudSync,
    forceWipeLocal,
  });

  if (decision.shouldWipeLocal) {
    const fresh = await db.wipeAllData({
      hasCompletedOnboarding: preserveOnboarding ? currentSettings.hasCompletedOnboarding : false,
      appearanceMode: currentSettings.appearanceMode,
      accentPreset: currentSettings.accentPreset,
      heroCardStyle: currentSettings.heroCardStyle,
      hideBalances: currentSettings.hideBalances,
      hideNotificationAmounts: currentSettings.hideNotificationAmounts,
      notifications: currentSettings.notifications,
      cloudSyncEnabled: enableCloudSync,
      syncOwnerId: decision.nextSyncOwnerId,
      syncEpoch: decision.nextSyncEpoch,
      lastSyncedAt: decision.nextLastSyncedAt,
      lastUsedAccountId: null,
      recentCategoryIds: [],
    });
    return { wiped: true, decision, snapshot: fresh };
  }

  // When cloud sync is disabled (e.g. Free account), syncEngine won't run bindOwner,
  // so stamp syncOwnerId immediately to track ownership for future sign-out/account switches.
  const nextOwnerId =
    !enableCloudSync && nextUserId.trim()
      ? nextUserId.trim()
      : currentSettings.syncOwnerId;

  const nextSettings: AppSettings = {
    ...currentSettings,
    cloudSyncEnabled: enableCloudSync,
    syncOwnerId: nextOwnerId,
  };
  await db.saveSettings(nextSettings);
  const snapshot = await db.loadActiveSnapshot();
  return {
    wiped: false,
    decision,
    snapshot: { ...snapshot, settings: nextSettings },
  };
}

export type SignInConflict =
  | { kind: 'none' }
  | {
      kind: 'unsynced_same_account';
      pendingCount: number;
      accountCount: number;
      transactionCount: number;
    }
  | {
      kind: 'different_account_local_data';
      accountCount: number;
      transactionCount: number;
      pendingCount: number;
    }
  | {
      kind: 'guest_and_cloud_conflict';
      accountCount: number;
      transactionCount: number;
    };

/**
 * Inspects whether completing a sign-in would risk losing real local user data
 * so the UI can ask the user explicitly ONLY when data is actually at risk.
 * Returns `{ kind: 'none' }` in all safe/empty cases (zero unnecessary popups).
 */
export function inspectSignInConflict(params: {
  previousOwnerId: string | null | undefined;
  nextUserId: string;
  wasSignedOut: boolean;
  enableCloudSync: boolean;
  localAccountCount: number;
  localTransactionCount: number;
  pendingOutboxCount: number;
  cloudHasUserData: boolean;
}): SignInConflict {
  const prevOwner = (params.previousOwnerId ?? '').trim();
  const nextUser = params.nextUserId.trim();
  const hasLocalData = params.localAccountCount > 0 || params.localTransactionCount > 0;

  if (!nextUser) return { kind: 'none' };

  // 1. Different account with existing local financial records (protects Free offline copies!)
  if (prevOwner && prevOwner !== nextUser && (hasLocalData || params.pendingOutboxCount > 0)) {
    return {
      kind: 'different_account_local_data',
      accountCount: params.localAccountCount,
      transactionCount: params.localTransactionCount,
      pendingCount: params.pendingOutboxCount,
    };
  }

  // 2. Re-signing into SAME account with Cloud Sync ON, but unsynced pending outbox exists
  if (
    prevOwner &&
    prevOwner === nextUser &&
    params.wasSignedOut &&
    params.enableCloudSync &&
    params.pendingOutboxCount > 0
  ) {
    return {
      kind: 'unsynced_same_account',
      pendingCount: params.pendingOutboxCount,
      accountCount: params.localAccountCount,
      transactionCount: params.localTransactionCount,
    };
  }

  // 3. Pure guest with local records signing into a cloud account that already has data
  if (!prevOwner && hasLocalData && params.enableCloudSync && params.cloudHasUserData) {
    return {
      kind: 'guest_and_cloud_conflict',
      accountCount: params.localAccountCount,
      transactionCount: params.localTransactionCount,
    };
  }

  return { kind: 'none' };
}
