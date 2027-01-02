import { assertCanCreateWallet, isCloudSyncAllowedForUser, PlanLimitError } from '@/membership/access';
import { notifyFirstWalletSetupForReferral } from '@/membership/referrals';
import { create } from 'zustand';
import type {
  Account,
  AccountCardStyle,
  AccountType,
  AppSettings,
  Budget,
  Category,
  ExchangeRate,
  GoalContribution,
  IouItem,
  IouPerson,
  IouSettlement,
  RecurringOccurrence,
  RecurringRule,
  SavingsGoal,
  SyncEntityType,
  SyncOutboxItem,
  Transaction,
  Vehicle,
} from '@/types/domain';
import type {
  CreateAccountInput,
  CreateBudgetInput,
  CreateCategoryInput,
  CreateRecurringRuleInput,
  CreateSavingsGoalInput,
  CreateStandaloneIouInput,
  CreateTransactionInput,
  CreateVehicleInput,
  FinanceStoreState,
  SettleIouInput,
  SplitParticipantInput,
} from '@/types/store';
import {
  buildDefaultCategories,
  buildDefaultSettings,
  getDatabase,
} from '@/db/database';
import {
  applyBalanceDeltasToAccounts,
  applyGoalContributionToGoal,
  assertSafeMinorInteger,
  buildReconciliationInput,
  buildRestoredTransaction,
  buildSoftDeletedTransaction,
  buildTransactionRecord,
  buildUpdatedTransactionRecord,
  LedgerValidationError,
  mergeBalanceDeltas,
  recalculateAccountBalance,
  recalculateAllAccountBalances,
} from '@/db/ledger';
import { getSupabaseUser, isSupabaseConfigured, signOutSupabase } from '@/services/sync/supabaseClient';
import { clearAppPin } from '@/services/security/auth';
import {
  createOutboxItem,
  deleteCloudAccount,
  resetCloudLedger,
  runSyncCycle,
  subscribeToNetworkReconnect,
  syncBaseCurrencyToCloud,
} from '@/services/sync/syncEngine';
import { prepareLedgerForSignIn } from '@/services/sync/sessionIsolation';
import {
  computeSyncedMonthlyReports,
  toMonthYear,
} from '@/services/reports/monthlyReportEngine';
import { advanceRecurrenceDate, computeInitialNextDueDate, toDateKey } from '@/utils/date';
import { resolveLinkedAccountBalanceMinor } from '@/utils/goals';
import { generateId } from '@/utils/id';
import { convertMinorAmount, resolveExchangeRate } from '@/utils/money';
import { applyNetShareToTransactions, isIouOpen, pickAvatarColor } from '@/services/ious/engine';

const UNDO_TOAST_DURATION_MS = 6_000;
const recentDeletedAccounts = new Map<string, Account>();
const recentDeletedVehicles = new Map<string, Vehicle>();
const recentDeletedGoals = new Map<string, SavingsGoal>();
const recentDeletedSplitIous = new Map<string, IouItem[]>();
const MAX_RECENT_CATEGORIES = 8;

const DEFAULT_ACCOUNT_ICONS: Record<AccountType, string> = {
  cash: 'banknote',
  bank: 'landmark',
  debit: 'credit-card',
  credit_card: 'credit-card',
  savings: 'piggy-bank',
  investment: 'trending-up',
  asset: 'gem',
  loan: 'file-text',
  other: 'wallet',
};

const DEFAULT_ACCOUNT_STYLES: Record<AccountType, AccountCardStyle> = {
  cash: 'jade',
  bank: 'royal',
  debit: 'silver',
  credit_card: 'obsidian',
  savings: 'ocean',
  investment: 'amethyst',
  asset: 'champagne',
  loan: 'crimson',
  other: 'slate',
};

let reconnectUnsubscribe: (() => void) | null = null;

function sortTransactionsDesc(list: Transaction[]): Transaction[] {
  return [...list].sort(
    (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt),
  );
}

function makeOutboxIfEnabled(
  settings: AppSettings,
  items: { entityType: SyncEntityType; entityId: string; operation: 'upsert' | 'delete'; payload: unknown }[],
): SyncOutboxItem[] {
  // A linked ledger tracks edits locally even while automatic uploads are
  // paused. Otherwise a later manual sync would silently miss those edits.
  if (!settings.cloudSyncEnabled && !settings.syncOwnerId) return [];
  const nowIso = new Date().toISOString();
  return items.map((i) => createOutboxItem(i.entityType, i.entityId, i.operation, i.payload, nowIso));
}

function updateRecentCategories(current: string[], categoryId: string | null): string[] {
  if (!categoryId) return current;
  return [categoryId, ...current.filter((id) => id !== categoryId)].slice(0, MAX_RECENT_CATEGORIES);
}

export const useFinanceStore = create<FinanceStoreState>((set, get) => ({
  isHydrated: false,
  isLoading: false,
  accounts: [],
  categories: buildDefaultCategories(),
  transactions: [],
  budgets: [],
  savingsGoals: [],
  goalContributions: [],
  vehicles: [],
  recurringRules: [],
  recurringOccurrences: [],
  exchangeRates: [],
  monthlyReports: [],
  iouPeople: [],
  iouItems: [],
  iouSettlements: [],
  previewPopupMonthYear: null,
  settings: buildDefaultSettings(),
  undoToast: null,
  syncStatus: {
    isConfigured: isSupabaseConfigured(),
    isSyncing: false,
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
    userEmail: null,
  },

  // ==========================================================================
  // Lifecycle
  // ==========================================================================

  hydrate: async () => {
    set({ isLoading: true });
    try {
      const db = getDatabase();
      await db.init();
      const snapshot = await db.loadActiveSnapshot();
      const configured = isSupabaseConfigured();

      // Auto-heal any account balances that drifted (e.g. from prior cross-currency transactions).
      const reconciledAccounts = recalculateAllAccountBalances(
        snapshot.accounts,
        snapshot.transactions,
        snapshot.exchangeRates,
      );
      const nowIso = new Date().toISOString();
      const healedAccounts: Account[] = [];
      const finalAccounts = snapshot.accounts.map((acc, idx) => {
        const rec = reconciledAccounts[idx];
        if (rec && rec.currentBalanceMinor !== acc.currentBalanceMinor) {
          const healed: Account = {
            ...acc,
            currentBalanceMinor: rec.currentBalanceMinor,
            updatedAt: nowIso,
            version: acc.version + 1,
          };
          healedAccounts.push(healed);
          return healed;
        }
        return acc;
      });
      const healOutbox =
        healedAccounts.length > 0
          ? makeOutboxIfEnabled(
              snapshot.settings,
              healedAccounts.map((a) => ({
                entityType: 'accounts' as const,
                entityId: a.id,
                operation: 'upsert' as const,
                payload: a,
              })),
            )
          : [];
      if (healedAccounts.length > 0) {
        await db.upsertAccounts(healedAccounts);
        if (healOutbox.length > 0) {
          await db.enqueueOutbox(healOutbox);
        }
      }

      set({
        isHydrated: true,
        isLoading: false,
        accounts: finalAccounts,
        categories: snapshot.categories,
        transactions: snapshot.transactions,
        budgets: snapshot.budgets,
        savingsGoals: snapshot.savingsGoals,
        goalContributions: snapshot.goalContributions,
        vehicles: snapshot.vehicles,
        recurringRules: snapshot.recurringRules,
        recurringOccurrences: snapshot.recurringOccurrences,
        exchangeRates: snapshot.exchangeRates,
        monthlyReports: snapshot.monthlyReports,
        iouPeople: snapshot.iouPeople ?? [],
        iouItems: snapshot.iouItems ?? [],
        iouSettlements: snapshot.iouSettlements ?? [],
        settings: snapshot.settings,
        syncStatus: {
          isConfigured: configured,
          isSyncing: false,
          pendingCount: snapshot.syncOutbox.length + healOutbox.length,
          lastSyncedAt: snapshot.settings.lastSyncedAt,
          lastError: null,
          // RootLayout observes auth changes independently of local database startup.
          userEmail: get().syncStatus.userEmail,
        },
      });

      if (!reconnectUnsubscribe) {
        reconnectUnsubscribe = subscribeToNetworkReconnect(() => {
          const state = get();
          if (state.settings.cloudSyncEnabled && state.syncStatus.isConfigured) {
            void state.triggerSync();
          }
        });
      }

      await get().syncMonthlyReports();
    } catch {
      set({ isHydrated: true, isLoading: false });
    }
  },

  updateSettings: async (patch) => {
    const prev = get().settings;
    const next: AppSettings = buildDefaultSettings({
      ...prev,
      ...patch,
      notifications: {
        ...prev.notifications,
        ...(patch.notifications ?? {}),
      },
      recentCategoryIds: patch.recentCategoryIds ?? prev.recentCategoryIds,
    });
    set({ settings: next });
    await getDatabase().saveSettings(next);

    if (
      patch.baseCurrency &&
      patch.baseCurrency.toUpperCase() !== prev.baseCurrency.toUpperCase() &&
      next.cloudSyncEnabled &&
      isCloudSyncAllowedForUser() &&
      get().syncStatus.userEmail
    ) {
      void syncBaseCurrencyToCloud(next.baseCurrency);
    }
  },

  completeOnboarding: async ({
    baseCurrency,
    appearanceMode,
    accentPreset,
    heroCardStyle,
    hideBalances,
    cloudSyncEnabled,
    appLockEnabled,
    biometricsEnabled,
    acceptedTermsVersion,
    acceptedTermsAt,
    initialAccount,
    initialRates,
  }) => {
    const db = getDatabase();
    await db.init();

    const base = baseCurrency.toUpperCase();
    await get().updateSettings({
      baseCurrency: base,
      lastUsedCurrency: base,
      appearanceMode,
      ...(accentPreset !== undefined ? { accentPreset } : {}),
      ...(heroCardStyle !== undefined ? { heroCardStyle } : {}),
      ...(hideBalances !== undefined ? { hideBalances } : {}),
      ...(cloudSyncEnabled !== undefined ? { cloudSyncEnabled } : {}),
      ...(appLockEnabled !== undefined ? { appLockEnabled } : {}),
      ...(biometricsEnabled !== undefined ? { biometricsEnabled } : {}),
      ...(acceptedTermsVersion !== undefined ? { acceptedTermsVersion } : {}),
      ...(acceptedTermsAt !== undefined ? { acceptedTermsAt } : {}),
    });

    if (initialRates && initialRates.length > 0) {
      for (const r of initialRates) {
        if (Number.isFinite(r.rate) && r.rate > 0) {
          await get().setExchangeRate(r.fromCurrency, r.toCurrency, r.rate, 'manual');
        }
      }
    }

    let lastUsedAccountId: string | undefined;
    let lastUsedCurrency = base;
    if (initialAccount && initialAccount.name.trim()) {
      const cleanName = initialAccount.name.trim().toLowerCase();
      const existingMatch = get().accounts.find(
        (a) =>
          !a.deletedAt &&
          !a.isArchived &&
          a.name.trim().toLowerCase() === cleanName &&
          a.type === initialAccount.type &&
          a.currencyCode.toUpperCase() === initialAccount.currencyCode.toUpperCase(),
      );
      if (existingMatch) {
        lastUsedAccountId = existingMatch.id;
        lastUsedCurrency = existingMatch.currencyCode;
      } else {
        try {
          const acc = await get().addAccount(initialAccount);
          lastUsedAccountId = acc.id;
          lastUsedCurrency = acc.currencyCode;
        } catch (err) {
          if (err instanceof PlanLimitError) {
            // User already has active wallets (e.g. from importing data or re-entering onboarding on Free).
            const existingFirst = get().accounts.find((a) => !a.deletedAt && !a.isArchived);
            if (existingFirst) {
              lastUsedAccountId = existingFirst.id;
              lastUsedCurrency = existingFirst.currencyCode;
            }
          } else {
            throw err;
          }
        }
      }
    }

    await get().updateSettings({
      ...(lastUsedAccountId ? { lastUsedAccountId } : {}),
      lastUsedCurrency,
      hasCompletedOnboarding: true,
    });
    if (isCloudSyncAllowedForUser() && get().settings.cloudSyncEnabled && get().syncStatus.userEmail) {
      void syncBaseCurrencyToCloud(base);
    }
  },

  wipeAllData: async () => {
    set({ isLoading: true });
    recentDeletedAccounts.clear();
    recentDeletedVehicles.clear();
    // Sign out locally so an active cloud session does not immediately pull old data back.
    if (isSupabaseConfigured()) {
      await signOutSupabase().catch(() => {});
    }
    await clearAppPin().catch(() => {});
    const prevSettings = get().settings;
    const db = getDatabase();
    const fresh = await db.wipeAllData({
      hasCompletedOnboarding: false,
      cloudSyncEnabled: false,
      syncOwnerId: '',
      syncEpoch: 0,
      lastSyncedAt: null,
      ...(prevSettings.acceptedTermsVersion
        ? {
            acceptedTermsVersion: prevSettings.acceptedTermsVersion,
            acceptedTermsAt: prevSettings.acceptedTermsAt,
          }
        : {}),
      appearanceMode: prevSettings.appearanceMode,
      accentPreset: prevSettings.accentPreset,
    });

    set({
      isLoading: false,
      accounts: fresh.accounts,
      categories: fresh.categories,
      transactions: fresh.transactions,
      budgets: fresh.budgets,
      savingsGoals: fresh.savingsGoals,
      goalContributions: fresh.goalContributions,
      vehicles: fresh.vehicles,
      recurringRules: fresh.recurringRules,
      recurringOccurrences: fresh.recurringOccurrences,
      exchangeRates: fresh.exchangeRates,
      monthlyReports: fresh.monthlyReports,
      iouPeople: fresh.iouPeople ?? [],
      iouItems: fresh.iouItems ?? [],
      iouSettlements: fresh.iouSettlements ?? [],
      previewPopupMonthYear: null,
      settings: fresh.settings,
      undoToast: null,
      syncStatus: {
        ...get().syncStatus,
        isSyncing: false,
        pendingCount: 0,
        lastSyncedAt: null,
        lastError: null,
        userEmail: null,
      },
    });
  },

  resetCloudAndLocalData: async () => {
    set({ isLoading: true });
    try {
      const prevSettings = get().settings;
      const cloudRes = await resetCloudLedger({ baseCurrency: null });
      if (!cloudRes.ok) {
        set({ isLoading: false });
        return { ok: false, error: cloudRes.error ?? 'Could not reset cloud data.' };
      }

      const db = getDatabase();
      const fresh = await db.wipeAllData({
        hasCompletedOnboarding: false,
        appearanceMode: prevSettings.appearanceMode,
        accentPreset: prevSettings.accentPreset,
        heroCardStyle: prevSettings.heroCardStyle,
        hideBalances: prevSettings.hideBalances,
        appLockEnabled: prevSettings.appLockEnabled,
        biometricsEnabled: prevSettings.biometricsEnabled,
        autoLockTimeoutSec: prevSettings.autoLockTimeoutSec,
        hideNotificationAmounts: prevSettings.hideNotificationAmounts,
        notifications: prevSettings.notifications,
        cloudSyncEnabled: true,
        syncOwnerId: prevSettings.syncOwnerId,
        syncEpoch: cloudRes.ledgerEpoch ?? (prevSettings.syncEpoch ?? 1) + 1,
        lastSyncedAt: cloudRes.resetAt ?? new Date().toISOString(),
      });

      set({
        isLoading: false,
        accounts: fresh.accounts,
        categories: fresh.categories,
        transactions: fresh.transactions,
        budgets: fresh.budgets,
        savingsGoals: fresh.savingsGoals,
        goalContributions: fresh.goalContributions,
        vehicles: fresh.vehicles,
        recurringRules: fresh.recurringRules,
        recurringOccurrences: fresh.recurringOccurrences,
        exchangeRates: fresh.exchangeRates,
        monthlyReports: fresh.monthlyReports,
        previewPopupMonthYear: null,
        settings: fresh.settings,
        undoToast: null,
        syncStatus: {
          ...get().syncStatus,
          isSyncing: false,
          pendingCount: 0,
          lastSyncedAt: fresh.settings.lastSyncedAt,
          lastError: null,
        },
      });
      return { ok: true };
    } catch (err) {
      set({ isLoading: false });
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not reset cloud data.',
      };
    }
  },

  deleteAccountPermanently: async () => {
    set({ isLoading: true });
    try {
      const res = await deleteCloudAccount();
      if (!res.ok) {
        set({ isLoading: false });
        return { ok: false, error: res.error ?? 'Could not delete account.' };
      }

      await signOutSupabase().catch(() => {});
      await clearAppPin().catch(() => {});
      const db = getDatabase();
      const fresh = await db.wipeAllData({
        hasCompletedOnboarding: false,
        cloudSyncEnabled: false,
        syncOwnerId: '',
        syncEpoch: 0,
        lastSyncedAt: null,
      });

      set({
        isLoading: false,
        accounts: fresh.accounts,
        categories: fresh.categories,
        transactions: fresh.transactions,
        budgets: fresh.budgets,
        savingsGoals: fresh.savingsGoals,
        goalContributions: fresh.goalContributions,
        vehicles: fresh.vehicles,
        recurringRules: fresh.recurringRules,
        recurringOccurrences: fresh.recurringOccurrences,
        exchangeRates: fresh.exchangeRates,
        monthlyReports: fresh.monthlyReports,
        previewPopupMonthYear: null,
        settings: fresh.settings,
        undoToast: null,
        syncStatus: {
          ...get().syncStatus,
          isSyncing: false,
          pendingCount: 0,
          lastSyncedAt: null,
          lastError: null,
          userEmail: null,
        },
      });
      return { ok: true };
    } catch (err) {
      set({ isLoading: false });
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not delete account.',
      };
    }
  },

  signOutAccount: async (options) => {
    const keepOfflineCopy = Boolean(options?.keepOfflineCopy);
    const activeUser = keepOfflineCopy ? await getSupabaseUser().catch(() => null) : null;
    const signOutRes = await signOutSupabase();
    if (!signOutRes.ok) {
      return { ok: false, error: signOutRes.error ?? 'Unable to sign out.' };
    }

    recentDeletedAccounts.clear();
    recentDeletedVehicles.clear();

    if (keepOfflineCopy) {
      // Always stamp a non-empty owner marker (even for Free users who never synced)
      // so re-signing into the same or any other account ALWAYS removes this offline copy.
      const ownerMarker =
        get().settings.syncOwnerId || activeUser?.id || '__signed_out_offline_copy__';
      await get().updateSettings({
        cloudSyncEnabled: false,
        syncOwnerId: ownerMarker,
      });
      set((s) => ({
        undoToast: null,
        previewPopupMonthYear: null,
        syncStatus: {
          ...s.syncStatus,
          isSyncing: false,
          lastError: null,
          userEmail: null,
        },
      }));
      return { ok: true };
    }

    await clearAppPin().catch(() => {});
    const prevSettings = get().settings;
    const db = getDatabase();
    const fresh = await db.wipeAllData({
      hasCompletedOnboarding: false,
      cloudSyncEnabled: false,
      syncOwnerId: '',
      syncEpoch: 0,
      lastSyncedAt: null,
      ...(prevSettings.acceptedTermsVersion
        ? {
            acceptedTermsVersion: prevSettings.acceptedTermsVersion,
            acceptedTermsAt: prevSettings.acceptedTermsAt,
          }
        : {}),
      appearanceMode: prevSettings.appearanceMode,
      accentPreset: prevSettings.accentPreset,
    });

    set({
      accounts: fresh.accounts,
      categories: fresh.categories,
      transactions: fresh.transactions,
      budgets: fresh.budgets,
      savingsGoals: fresh.savingsGoals,
      goalContributions: fresh.goalContributions,
      vehicles: fresh.vehicles,
      recurringRules: fresh.recurringRules,
      recurringOccurrences: fresh.recurringOccurrences,
      exchangeRates: fresh.exchangeRates,
      monthlyReports: fresh.monthlyReports,
      iouPeople: fresh.iouPeople ?? [],
      iouItems: fresh.iouItems ?? [],
      iouSettlements: fresh.iouSettlements ?? [],
      previewPopupMonthYear: null,
      settings: fresh.settings,
      undoToast: null,
      syncStatus: {
        ...get().syncStatus,
        isSyncing: false,
        pendingCount: 0,
        lastSyncedAt: null,
        lastError: null,
        userEmail: null,
      },
    });
    return { ok: true };
  },

  prepareForAccountSignIn: async ({
    userId,
    userEmail,
    wasSignedOut,
    enableCloudSync,
    preserveOnboarding = true,
    forceWipeLocal = false,
  }) => {
    const db = getDatabase();
    const currentSettings = get().settings;
    const res = await prepareLedgerForSignIn({
      db,
      currentSettings,
      nextUserId: userId,
      wasSignedOut,
      enableCloudSync,
      preserveOnboarding,
      forceWipeLocal,
    });

    if (res.wiped) {
      recentDeletedAccounts.clear();
      recentDeletedVehicles.clear();
      set((s) => ({
        accounts: res.snapshot.accounts,
        categories: res.snapshot.categories,
        transactions: res.snapshot.transactions,
        budgets: res.snapshot.budgets,
        savingsGoals: res.snapshot.savingsGoals,
        goalContributions: res.snapshot.goalContributions,
        vehicles: res.snapshot.vehicles,
        recurringRules: res.snapshot.recurringRules,
        recurringOccurrences: res.snapshot.recurringOccurrences,
        exchangeRates: res.snapshot.exchangeRates,
        monthlyReports: res.snapshot.monthlyReports,
        previewPopupMonthYear: null,
        settings: res.snapshot.settings,
        undoToast: null,
        syncStatus: {
          ...s.syncStatus,
          isSyncing: false,
          pendingCount: 0,
          lastSyncedAt: null,
          lastError: null,
          userEmail: userEmail ?? s.syncStatus.userEmail,
        },
      }));
    } else {
      set((s) => ({
        settings: res.snapshot.settings,
        syncStatus: {
          ...s.syncStatus,
          userEmail: userEmail ?? s.syncStatus.userEmail,
        },
      }));
    }

    return { wiped: res.wiped, reason: res.decision.reason };
  },

  reloadFromStorage: async () => {
    try {
      const db = getDatabase();
      await db.reloadFromDisk();
      const snapshot = await db.loadActiveSnapshot();
      set((s) => ({
        accounts: snapshot.accounts,
        categories: snapshot.categories,
        transactions: snapshot.transactions,
        budgets: snapshot.budgets,
        savingsGoals: snapshot.savingsGoals,
        goalContributions: snapshot.goalContributions,
        vehicles: snapshot.vehicles,
        recurringRules: snapshot.recurringRules,
        recurringOccurrences: snapshot.recurringOccurrences,
        exchangeRates: snapshot.exchangeRates,
        monthlyReports: snapshot.monthlyReports,
        iouPeople: snapshot.iouPeople ?? [],
        iouItems: snapshot.iouItems ?? [],
        iouSettlements: snapshot.iouSettlements ?? [],
        settings: snapshot.settings,
        syncStatus: {
          ...s.syncStatus,
          pendingCount: snapshot.syncOutbox.length,
          lastSyncedAt: snapshot.settings.lastSyncedAt,
        },
      }));
    } catch {
      // Non-fatal cross-tab refresh error
    }
  },

  // ==========================================================================
  // Accounts
  // ==========================================================================

  addAccount: async (input: CreateAccountInput) => {
    const opening = assertSafeMinorInteger(input.openingBalanceMinor, 'openingBalanceMinor');
    const nowIso = new Date().toISOString();
    const state = get();
    const currencyCode = input.currencyCode.toUpperCase();

    const activeAccounts = state.accounts.filter((a) => !a.deletedAt && !a.isArchived);
    assertCanCreateWallet(activeAccounts.length);

    if (input.type === 'investment') {
      const activeInvestmentCount = activeAccounts.filter(
        (a) => a.type === 'investment',
      ).length;
      if (activeInvestmentCount >= 2) {
        throw new LedgerValidationError(
          'You can only have 2 investment accounts (1 Manual and 1 Automated).',
        );
      }
    }

    const account: Account = {
      id: generateId(),
      name: input.name.trim(),
      type: input.type,
      currencyCode,
      openingBalanceMinor: opening,
      currentBalanceMinor: opening,
      creditLimitMinor: input.creditLimitMinor ?? null,
      icon: input.icon ?? DEFAULT_ACCOUNT_ICONS[input.type],
      cardStyle: input.cardStyle ?? DEFAULT_ACCOUNT_STYLES[input.type],
      includeInNetWorth: input.includeInNetWorth ?? true,
      isArchived: false,
      sortOrder: state.accounts.reduce((last, item) => Math.max(last, item.sortOrder), -1) + 1,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'accounts', entityId: account.id, operation: 'upsert', payload: account },
    ]);
    await db.upsertAccount(account, outbox);

    set((s) => ({
      accounts: [...s.accounts, account],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    // Best-effort server check for referral first-wallet setup reward (idempotent server-side).
    if (activeAccounts.length === 0 && get().syncStatus.userEmail) {
      void notifyFirstWalletSetupForReferral(account.id)
        .then((res) => {
          if (res.ok && res.data.rewardGranted) {
            void import('@/membership/store').then((mod) => mod.billing('refresh')).catch(() => {});
          }
        })
        .catch(() => {});
    }

    return account;
  },

  updateAccount: async (id, patch) => {
    const state = get();
    const existing = state.accounts.find((a) => a.id === id);
    if (!existing) throw new LedgerValidationError(`Account not found: ${id}`);

    const nowIso = new Date().toISOString();
    const openingBalanceMinor =
      patch.openingBalanceMinor !== undefined
        ? assertSafeMinorInteger(patch.openingBalanceMinor, 'openingBalanceMinor')
        : existing.openingBalanceMinor;

    const nextType = existing.type === 'investment' ? 'investment' : (patch.type ?? existing.type);

    const draft: Account = {
      ...existing,
      ...patch,
      id: existing.id,
      type: nextType,
      currencyCode: (patch.currencyCode ?? existing.currencyCode).toUpperCase(),
      openingBalanceMinor,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    // If opening balance or currency changed, preserve ledger invariant by recomputing current balance
    if (patch.openingBalanceMinor !== undefined || patch.currencyCode !== undefined) {
      draft.currentBalanceMinor = recalculateAccountBalance(
        draft,
        state.transactions,
        state.exchangeRates,
      );
    }

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'accounts', entityId: draft.id, operation: 'upsert', payload: draft },
    ]);
    await db.upsertAccount(draft, outbox);

    set((s) => ({
      accounts: s.accounts.map((a) => (a.id === id ? draft : a)),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  reorderAccounts: async (orderedIds) => {
    const state = get();
    const active = new Map(
      state.accounts.filter((account) => !account.isArchived && !account.deletedAt)
        .map((account) => [account.id, account]),
    );
    if (orderedIds.length !== active.size || new Set(orderedIds).size !== active.size ||
      orderedIds.some((id) => !active.has(id))) {
      throw new LedgerValidationError('Accounts changed while reordering. Reopen the list and try again.');
    }

    const nowIso = new Date().toISOString();
    const changes = orderedIds.flatMap((id, sortOrder) => {
      const account = active.get(id)!;
      return account.sortOrder === sortOrder ? [] : [{
        ...account, sortOrder, updatedAt: nowIso, version: account.version + 1,
      }];
    });
    if (!changes.length) return;
    const outbox = makeOutboxIfEnabled(state.settings, changes.map((account) => ({
      entityType: 'accounts', operation: 'upsert', entityId: account.id, payload: account,
    })));
    await getDatabase().saveAccountOrder(changes, outbox);

    const byId = new Map(changes.map((account) => [account.id, account]));
    set((s) => ({
      accounts: s.accounts.map((account) => {
        const change = byId.get(account.id);
        return change && account.version === change.version - 1
          ? { ...account, sortOrder: change.sortOrder, updatedAt: change.updatedAt, version: change.version }
          : account;
      }),
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));
  },

  archiveAccount: async (id, archived) => {
    const state = get();
    const existing = state.accounts.find((a) => a.id === id && !a.deletedAt);
    if (!existing) return;
    if (!archived && existing.isArchived) {
      const activeCount = state.accounts.filter((a) => !a.deletedAt && !a.isArchived).length;
      assertCanCreateWallet(activeCount);
    }
    const previousArchived = existing.isArchived;
    await get().updateAccount(id, { isArchived: archived });
    if (previousArchived !== archived) {
      set({
        undoToast: {
          kind: 'account-archive',
          accountId: id,
          previousArchived,
          message: archived ? `Archived "${existing.name}"` : `Restored "${existing.name}"`,
          expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
        },
      });
    }
  },

  restoreAccount: async (id) => {
    const snapshot = recentDeletedAccounts.get(id);
    if (!snapshot) return;

    const state = get();
    if (!snapshot.isArchived) {
      const activeCount = state.accounts.filter((a) => !a.deletedAt && !a.isArchived).length;
      assertCanCreateWallet(activeCount);
    }

    const nowIso = new Date().toISOString();
    const restored: Account = {
      ...snapshot,
      deletedAt: null,
      updatedAt: nowIso,
      version: snapshot.version + 1,
    };

    const db = getDatabase();
    await db.upsertAccount(restored);

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'accounts', entityId: restored.id, operation: 'upsert', payload: restored },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    recentDeletedAccounts.delete(id);

    set((s) => ({
      accounts: [...s.accounts.filter((a) => a.id !== id), restored].sort(
        (a, b) => a.sortOrder - b.sortOrder,
      ),
      undoToast: s.undoToast?.accountId === id ? null : s.undoToast,
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  deleteAccount: async (id) => {
    const state = get();
    const existing = state.accounts.find((a) => a.id === id && !a.deletedAt);
    if (!existing) return;

    const linkedTxCount = state.transactions.filter(
      (t) => !t.deletedAt && (t.accountId === id || t.toAccountId === id),
    ).length;
    if (linkedTxCount > 0) {
      throw new LedgerValidationError(
        `Cannot delete "${existing.name}" because it still has ${linkedTxCount} recorded ${linkedTxCount === 1 ? 'transaction' : 'transactions'}. Delete ${linkedTxCount === 1 ? 'it' : 'them'} manually first.`,
      );
    }

    const nowIso = new Date().toISOString();
    const deleted: Account = {
      ...existing,
      deletedAt: nowIso,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    const db = getDatabase();
    await db.upsertAccount(deleted);

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'accounts', entityId: deleted.id, operation: 'delete', payload: deleted },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    const shouldClearLastUsed = state.settings.lastUsedAccountId === id;
    if (shouldClearLastUsed) {
      await db.saveSettings({ ...state.settings, lastUsedAccountId: null });
    }

    recentDeletedAccounts.set(deleted.id, deleted);

    set((s) => ({
      accounts: s.accounts.filter((a) => a.id !== id),
      settings:
        s.settings.lastUsedAccountId === id
          ? { ...s.settings, lastUsedAccountId: null }
          : s.settings,
      undoToast: {
        kind: 'account-delete',
        accountId: deleted.id,
        message: `Deleted "${existing.name}"`,
        expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
      },
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  reconcileAccountBalance: async (accountId, targetBalanceMinor, note) => {
    const account = get().accounts.find((a) => a.id === accountId);
    if (!account) throw new LedgerValidationError(`Account not found: ${accountId}`);
    const input = buildReconciliationInput(account, targetBalanceMinor, note);
    if (!input) return null;
    const created = await get().addTransaction(input);
    get().showToast('Balance updated');
    return created;
  },

  // ==========================================================================
  // Transactions
  // ==========================================================================

  addTransaction: async (input: CreateTransactionInput) => {
    const state = get();
    if (input.id && state.transactions.some(transaction => transaction.id === input.id)) {
      throw new Error('This transaction was already recorded. Check Activity.');
    }
    const nowIso = new Date().toISOString();

    const { transaction, deltas } = buildTransactionRecord({
      id: input.id,
      input,
      accounts: state.accounts,
      baseCurrency: state.settings.baseCurrency,
      exchangeRates: state.exchangeRates,
      existingTransactions: state.transactions,
      nowIso,
    });

    const { accounts: nextAccounts, updatedAccountIds } = applyBalanceDeltasToAccounts(
      state.accounts,
      deltas,
      nowIso,
    );
    const updatedAccounts = nextAccounts.filter((a) => updatedAccountIds.includes(a.id));

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'transactions', entityId: transaction.id, operation: 'upsert', payload: transaction },
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
    ]);

    const db = getDatabase();
    let updatedVehicle: Vehicle | undefined;

    // Update vehicle odometer if a higher odometer reading was recorded
    let nextVehicles = state.vehicles;
    if (transaction.vehicleId && transaction.odometerKm != null) {
      const vehicle = state.vehicles.find((v) => v.id === transaction.vehicleId);
      if (vehicle && transaction.odometerKm > vehicle.currentOdometerKm) {
        updatedVehicle = {
          ...vehicle,
          currentOdometerKm: transaction.odometerKm,
          updatedAt: nowIso,
          version: vehicle.version + 1,
        };
        const vehicleUpdate = updatedVehicle;
        outbox.push(...makeOutboxIfEnabled(state.settings, [{
          entityType: 'vehicles', entityId: vehicle.id, operation: 'upsert', payload: vehicleUpdate,
        }]));
        nextVehicles = state.vehicles.map((v) => (v.id === vehicle.id ? vehicleUpdate : v));
      }
    }

    // Update smart defaults (last used account, currency, recent categories)
    const nextSettings: AppSettings = {
      ...state.settings,
      lastUsedAccountId: transaction.accountId,
      lastUsedCurrency: transaction.currencyCode,
      recentCategoryIds: updateRecentCategories(
        state.settings.recentCategoryIds,
        transaction.categoryId,
      ),
    };
    await db.saveTransactionWithBalances(transaction, updatedAccounts, outbox, {
      settings: nextSettings, vehicle: updatedVehicle,
    });

    set((s) => ({
      accounts: nextAccounts,
      vehicles: nextVehicles,
      transactions: sortTransactionsDesc([transaction, ...s.transactions]),
      settings: nextSettings,
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    void get().syncMonthlyReports([toMonthYear(transaction.occurredAt)]);
    return transaction;
  },

  addTransactionWithSplits: async (
    input: CreateTransactionInput,
    splits: readonly SplitParticipantInput[],
  ) => {
    const validSplits = splits.filter((s) => Number.isSafeInteger(s.amountMinor) && s.amountMinor > 0);
    if (validSplits.length === 0) {
      const tx = await get().addTransaction(input);
      return { transaction: tx, iouItems: [] };
    }
    if (input.type !== 'expense') {
      throw new LedgerValidationError('Splits can only be attached to expense transactions.');
    }
    const splitSum = validSplits.reduce((sum, s) => sum + s.amountMinor, 0);
    if (splitSum > input.amountMinor) {
      throw new LedgerValidationError('Split amounts cannot exceed the total transaction amount.');
    }

    const state = get();
    if (input.id && state.transactions.some((transaction) => transaction.id === input.id)) {
      throw new Error('This transaction was already recorded. Check Activity.');
    }
    const nowIso = new Date().toISOString();

    const { transaction, deltas } = buildTransactionRecord({
      id: input.id,
      input,
      accounts: state.accounts,
      baseCurrency: state.settings.baseCurrency,
      exchangeRates: state.exchangeRates,
      existingTransactions: state.transactions,
      nowIso,
    });

    const { accounts: nextAccounts, updatedAccountIds } = applyBalanceDeltasToAccounts(
      state.accounts,
      deltas,
      nowIso,
    );
    const updatedAccounts = nextAccounts.filter((a) => updatedAccountIds.includes(a.id));

    const createdItems: IouItem[] = validSplits.map((s) => ({
      id: generateId(),
      personId: s.personId,
      direction: 'owed_to_me',
      sourceTransactionId: transaction.id,
      originalAmountMinor: s.amountMinor,
      remainingAmountMinor: s.amountMinor,
      currencyCode: transaction.currencyCode,
      status: 'open',
      occurredAt: transaction.occurredAt,
      note: s.note?.trim() || transaction.merchant || transaction.notes || null,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    }));

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'transactions', entityId: transaction.id, operation: 'upsert', payload: transaction },
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
      ...createdItems.map((item) => ({
        entityType: 'iou_items' as const,
        entityId: item.id,
        operation: 'upsert' as const,
        payload: item,
      })),
    ]);

    let updatedVehicle: Vehicle | undefined;
    let nextVehicles = state.vehicles;
    if (transaction.vehicleId && transaction.odometerKm != null) {
      const vehicle = state.vehicles.find((v) => v.id === transaction.vehicleId);
      if (vehicle && transaction.odometerKm > vehicle.currentOdometerKm) {
        updatedVehicle = {
          ...vehicle,
          currentOdometerKm: transaction.odometerKm,
          updatedAt: nowIso,
          version: vehicle.version + 1,
        };
        outbox.push(
          ...makeOutboxIfEnabled(state.settings, [
            { entityType: 'vehicles', entityId: vehicle.id, operation: 'upsert', payload: updatedVehicle },
          ]),
        );
        nextVehicles = state.vehicles.map((v) => (v.id === vehicle.id ? updatedVehicle! : v));
      }
    }

    const nextSettings: AppSettings = {
      ...state.settings,
      lastUsedAccountId: transaction.accountId,
      lastUsedCurrency: transaction.currencyCode,
      recentCategoryIds: updateRecentCategories(
        state.settings.recentCategoryIds,
        transaction.categoryId,
      ),
    };

    const db = getDatabase();
    await db.saveTransactionWithSplits({
      tx: transaction,
      updatedAccounts,
      iouItems: createdItems,
      outboxItems: outbox,
      extras: { settings: nextSettings, vehicle: updatedVehicle },
    });

    set((s) => ({
      accounts: nextAccounts,
      vehicles: nextVehicles,
      transactions: sortTransactionsDesc([transaction, ...s.transactions]),
      iouItems: [...createdItems, ...s.iouItems].sort(
        (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt),
      ),
      settings: nextSettings,
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    void get().syncMonthlyReports([toMonthYear(transaction.occurredAt)]);
    return { transaction, iouItems: createdItems };
  },

  addIouPerson: async (name, notes = null, avatarColor) => {
    const trimmed = name.trim();
    if (!trimmed) throw new LedgerValidationError('Person name is required.');
    const state = get();
    const nowIso = new Date().toISOString();
    const person: IouPerson = {
      id: generateId(),
      name: trimmed,
      avatarColor: avatarColor ?? pickAvatarColor(trimmed, state.iouPeople.length),
      notes: notes?.trim() || null,
      isArchived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'iou_people', entityId: person.id, operation: 'upsert', payload: person },
    ]);
    await getDatabase().upsertIouPerson(person, outbox);
    set((s) => ({
      iouPeople: [...s.iouPeople, person].sort((a, b) => a.name.localeCompare(b.name)),
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));
    return person;
  },

  updateIouPerson: async (id, patch) => {
    const state = get();
    const existing = state.iouPeople.find((p) => p.id === id);
    if (!existing) return;
    const nowIso = new Date().toISOString();
    const updated: IouPerson = {
      ...existing,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
      updatedAt: nowIso,
      version: existing.version + 1,
    };
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'iou_people', entityId: updated.id, operation: 'upsert', payload: updated },
    ]);
    await getDatabase().upsertIouPerson(updated, outbox);
    set((s) => ({
      iouPeople: s.iouPeople
        .map((p) => (p.id === id ? updated : p))
        .sort((a, b) => a.name.localeCompare(b.name)),
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));
  },

  deleteIouPerson: async (id, options) => {
    const state = get();
    const existing = state.iouPeople.find((p) => p.id === id);
    if (!existing) return;
    const personItems = state.iouItems.filter((i) => i.personId === id && i.deletedAt == null);
    const hasOpen = personItems.some((i) => isIouOpen(i));
    if (hasOpen && !options?.force) {
      throw new LedgerValidationError('Settle or close open shared balances before removing this person.');
    }
    const nowIso = new Date().toISOString();
    const deleted: IouPerson = {
      ...existing,
      updatedAt: nowIso,
      version: existing.version + 1,
      deletedAt: nowIso,
    };
    const deletedItems: IouItem[] = options?.force
      ? personItems.map((item) => ({
          ...item,
          updatedAt: nowIso,
          version: item.version + 1,
          deletedAt: nowIso,
        }))
      : [];

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'iou_people', entityId: deleted.id, operation: 'delete', payload: deleted },
      ...deletedItems.map((item) => ({
        entityType: 'iou_items' as const,
        entityId: item.id,
        operation: 'delete' as const,
        payload: item,
      })),
    ]);

    const db = getDatabase();
    await db.upsertIouPerson(deleted, deletedItems.length === 0 ? outbox : []);
    if (deletedItems.length > 0) {
      await db.saveIouSettlementBundle({
        updatedItems: deletedItems,
        settlements: [],
        outboxItems: outbox,
      });
    }

    const deletedItemIds = new Set(deletedItems.map((i) => i.id));
    set((s) => ({
      iouPeople: s.iouPeople.filter((p) => p.id !== id),
      iouItems:
        deletedItemIds.size > 0
          ? s.iouItems.filter((i) => !deletedItemIds.has(i.id))
          : s.iouItems,
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));

    if (deletedItems.length > 0) {
      const affected = Array.from(new Set(deletedItems.map((i) => toMonthYear(i.occurredAt))));
      void get().syncMonthlyReports(affected);
    }
  },

  addStandaloneIou: async (input: CreateStandaloneIouInput) => {
    const state = get();
    const amountMinor = assertSafeMinorInteger(input.amountMinor, 'amountMinor');
    if (amountMinor <= 0) throw new LedgerValidationError('IOU amount must be greater than zero.');
    const person = state.iouPeople.find((p) => p.id === input.personId);
    if (!person) throw new LedgerValidationError('Selected person was not found.');

    const nowIso = new Date().toISOString();
    const occurredAt = input.occurredAt ?? nowIso;
    const currencyCode = input.currencyCode.toUpperCase();

    let createdTx: Transaction | null = null;
    let nextAccounts = state.accounts;
    let updatedAccounts: Account[] = [];

    if (input.accountId) {
      const account = state.accounts.find((a) => a.id === input.accountId && !a.deletedAt);
      if (!account) throw new LedgerValidationError('Selected wallet was not found.');
      if (account.currencyCode.toUpperCase() !== currencyCode) {
        throw new LedgerValidationError(
          `Selected wallet currency (${account.currencyCode}) must match IOU currency (${currencyCode}).`,
        );
      }
      const adjSign: 1 | -1 = input.direction === 'owed_to_me' ? -1 : 1;
      const built = buildTransactionRecord({
        input: {
          type: 'adjustment',
          amountMinor,
          adjustmentSign: adjSign,
          currencyCode,
          accountId: account.id,
          merchant:
            input.direction === 'owed_to_me'
              ? `Lent to ${person.name}`
              : `Borrowed from ${person.name}`,
          notes: input.note?.trim() || null,
          occurredAt,
          isExcludedFromReports: true,
        },
        accounts: state.accounts,
        baseCurrency: state.settings.baseCurrency,
        exchangeRates: state.exchangeRates,
        existingTransactions: state.transactions,
        nowIso,
      });
      createdTx = built.transaction;
      const applied = applyBalanceDeltasToAccounts(state.accounts, built.deltas, nowIso);
      nextAccounts = applied.accounts;
      updatedAccounts = nextAccounts.filter((a) => applied.updatedAccountIds.includes(a.id));
    }

    const item: IouItem = {
      id: generateId(),
      personId: person.id,
      direction: input.direction,
      sourceTransactionId: createdTx?.id ?? null,
      originalAmountMinor: amountMinor,
      remainingAmountMinor: amountMinor,
      currencyCode,
      status: 'open',
      occurredAt,
      note:
        input.note?.trim() ||
        (input.direction === 'owed_to_me' ? `Lent to ${person.name}` : `Borrowed from ${person.name}`),
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'iou_items', entityId: item.id, operation: 'upsert', payload: item },
      ...(createdTx
        ? [{ entityType: 'transactions' as const, entityId: createdTx.id, operation: 'upsert' as const, payload: createdTx }]
        : []),
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
    ]);

    await getDatabase().saveIouSettlementBundle({
      updatedItems: [item],
      settlements: [],
      transaction: createdTx,
      updatedAccounts,
      outboxItems: outbox,
    });

    set((s) => ({
      accounts: nextAccounts,
      transactions: createdTx ? sortTransactionsDesc([createdTx, ...s.transactions]) : s.transactions,
      iouItems: [item, ...s.iouItems].sort(
        (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt),
      ),
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));

    return { item, transaction: createdTx };
  },

  settleIouItem: async (input: SettleIouInput) => {
    const state = get();
    const item = state.iouItems.find((i) => i.id === input.iouItemId && !i.deletedAt);
    if (!item || !isIouOpen(item)) {
      throw new LedgerValidationError('IOU item is already settled or not found.');
    }
    const person = state.iouPeople.find((p) => p.id === item.personId);
    const amountMinor = assertSafeMinorInteger(input.amountMinor, 'amountMinor');
    if (amountMinor <= 0) throw new LedgerValidationError('Settlement amount must be greater than zero.');

    const payCurrency = input.paymentCurrencyCode.toUpperCase();
    const iouCurrency = item.currencyCode.toUpperCase();
    let appliedMinor: number;
    let usedRate: number | null = null;

    if (input.appliedToIouMinor != null) {
      appliedMinor = assertSafeMinorInteger(input.appliedToIouMinor, 'appliedToIouMinor');
      usedRate = input.exchangeRate ?? null;
    } else if (payCurrency === iouCurrency) {
      if (amountMinor > item.remainingAmountMinor) {
        throw new LedgerValidationError('Repayment amount cannot exceed the remaining balance.');
      }
      appliedMinor = amountMinor;
    } else {
      const rateVal =
        input.exchangeRate ??
        resolveExchangeRate(payCurrency, iouCurrency, state.exchangeRates)?.rate ??
        null;
      if (!rateVal || rateVal <= 0) {
        throw new LedgerValidationError(`Exchange rate from ${payCurrency} to ${iouCurrency} is required.`);
      }
      const converted = convertMinorAmount(amountMinor, payCurrency, iouCurrency, rateVal);
      if (converted == null || converted <= 0) {
        throw new LedgerValidationError('Could not convert cross-currency settlement amount.');
      }
      appliedMinor = converted;
      usedRate = rateVal;
    }

    appliedMinor = Math.min(item.remainingAmountMinor, appliedMinor);
    if (appliedMinor <= 0) {
      throw new LedgerValidationError('Applied settlement amount must be greater than zero.');
    }

    const nowIso = new Date().toISOString();
    const occurredAt = input.occurredAt ?? nowIso;

    let settlementTx: Transaction | null = null;
    let nextAccounts = state.accounts;
    let updatedAccounts: Account[] = [];

    if (input.accountId) {
      const account = state.accounts.find((a) => a.id === input.accountId && !a.deletedAt);
      if (!account) throw new LedgerValidationError('Selected wallet was not found.');
      if (account.currencyCode.toUpperCase() !== payCurrency) {
        throw new LedgerValidationError(
          `Selected wallet currency (${account.currencyCode}) must match repayment currency (${payCurrency}).`,
        );
      }
      const adjSign: 1 | -1 = item.direction === 'owed_to_me' ? 1 : -1;
      const built = buildTransactionRecord({
        input: {
          type: 'adjustment',
          amountMinor,
          adjustmentSign: adjSign,
          currencyCode: payCurrency,
          accountId: account.id,
          merchant:
            item.direction === 'owed_to_me'
              ? `Repayment from ${person?.name ?? 'Friend'}`
              : `Repaid ${person?.name ?? 'Friend'}`,
          notes: input.note?.trim() || item.note || null,
          occurredAt,
          isExcludedFromReports: true,
        },
        accounts: state.accounts,
        baseCurrency: state.settings.baseCurrency,
        exchangeRates: state.exchangeRates,
        existingTransactions: state.transactions,
        nowIso,
      });
      settlementTx = built.transaction;
      const applied = applyBalanceDeltasToAccounts(state.accounts, built.deltas, nowIso);
      nextAccounts = applied.accounts;
      updatedAccounts = nextAccounts.filter((a) => applied.updatedAccountIds.includes(a.id));
    }

    const nextRemaining = Math.max(0, item.remainingAmountMinor - appliedMinor);
    const updatedItem: IouItem = {
      ...item,
      remainingAmountMinor: nextRemaining,
      status: nextRemaining === 0 ? 'settled' : 'partial',
      updatedAt: nowIso,
      version: item.version + 1,
    };

    const settlement: IouSettlement = {
      id: generateId(),
      iouItemId: item.id,
      settlementTransactionId: settlementTx?.id ?? null,
      amountMinor,
      currencyCode: payCurrency,
      appliedToIouMinor: appliedMinor,
      exchangeRate: usedRate,
      kind: 'payment',
      occurredAt,
      note: input.note?.trim() || null,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'iou_items', entityId: updatedItem.id, operation: 'upsert', payload: updatedItem },
      { entityType: 'iou_settlements', entityId: settlement.id, operation: 'upsert', payload: settlement },
      ...(settlementTx
        ? [{ entityType: 'transactions' as const, entityId: settlementTx.id, operation: 'upsert' as const, payload: settlementTx }]
        : []),
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
    ]);

    await getDatabase().saveIouSettlementBundle({
      updatedItems: [updatedItem],
      settlements: [settlement],
      transaction: settlementTx,
      updatedAccounts,
      outboxItems: outbox,
    });

    set((s) => ({
      accounts: nextAccounts,
      transactions: settlementTx ? sortTransactionsDesc([settlementTx, ...s.transactions]) : s.transactions,
      iouItems: s.iouItems.map((i) => (i.id === updatedItem.id ? updatedItem : i)),
      iouSettlements: [settlement, ...s.iouSettlements],
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));

    return { item: updatedItem, settlement, transaction: settlementTx };
  },

  offsetPersonIous: async (personId, currencyCode, note = null) => {
    const state = get();
    const code = currencyCode.toUpperCase();
    const owedToMe = state.iouItems
      .filter((i) => i.personId === personId && i.currencyCode.toUpperCase() === code && i.direction === 'owed_to_me' && isIouOpen(i))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    const iOwe = state.iouItems
      .filter((i) => i.personId === personId && i.currencyCode.toUpperCase() === code && i.direction === 'i_owe' && isIouOpen(i))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));

    const totalOwedToMe = owedToMe.reduce((s, i) => s + i.remainingAmountMinor, 0);
    const totalIOwe = iOwe.reduce((s, i) => s + i.remainingAmountMinor, 0);
    const offsetMinor = Math.min(totalOwedToMe, totalIOwe);
    if (offsetMinor <= 0) {
      return { offsetMinor: 0, updatedItems: [] };
    }

    const nowIso = new Date().toISOString();
    const updatedMap = new Map<string, IouItem>();
    const settlements: IouSettlement[] = [];

    const consumeList = (list: IouItem[], budget: number) => {
      let rem = budget;
      for (const item of list) {
        if (rem <= 0) break;
        const take = Math.min(rem, item.remainingAmountMinor);
        const nextRem = item.remainingAmountMinor - take;
        const updated: IouItem = {
          ...item,
          remainingAmountMinor: nextRem,
          status: nextRem === 0 ? 'settled' : 'partial',
          updatedAt: nowIso,
          version: item.version + 1,
        };
        updatedMap.set(updated.id, updated);
        settlements.push({
          id: generateId(),
          iouItemId: updated.id,
          settlementTransactionId: null,
          amountMinor: take,
          currencyCode: code,
          appliedToIouMinor: take,
          exchangeRate: null,
          kind: 'offset',
          occurredAt: nowIso,
          note: note?.trim() || 'Mutual offset',
          createdAt: nowIso,
          updatedAt: nowIso,
          version: 1,
          deletedAt: null,
        });
        rem -= take;
      }
    };

    consumeList(owedToMe, offsetMinor);
    consumeList(iOwe, offsetMinor);

    const updatedItems = Array.from(updatedMap.values());
    const outbox = makeOutboxIfEnabled(state.settings, [
      ...updatedItems.map((item) => ({
        entityType: 'iou_items' as const,
        entityId: item.id,
        operation: 'upsert' as const,
        payload: item,
      })),
      ...settlements.map((st) => ({
        entityType: 'iou_settlements' as const,
        entityId: st.id,
        operation: 'upsert' as const,
        payload: st,
      })),
    ]);

    await getDatabase().saveIouSettlementBundle({
      updatedItems,
      settlements,
      outboxItems: outbox,
    });

    set((s) => ({
      iouItems: s.iouItems.map((i) => updatedMap.get(i.id) ?? i),
      iouSettlements: [...settlements, ...s.iouSettlements],
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));

    return { offsetMinor, updatedItems };
  },

  writeOffIouItem: async (iouItemId, note = null) => {
    const state = get();
    const item = state.iouItems.find((i) => i.id === iouItemId && !i.deletedAt);
    if (!item || !isIouOpen(item)) {
      throw new LedgerValidationError('IOU item is already closed or not found.');
    }
    const nowIso = new Date().toISOString();
    const updatedItem: IouItem = {
      ...item,
      status: 'written_off',
      updatedAt: nowIso,
      version: item.version + 1,
    };
    const settlement: IouSettlement = {
      id: generateId(),
      iouItemId: item.id,
      settlementTransactionId: null,
      amountMinor: item.remainingAmountMinor,
      currencyCode: item.currencyCode,
      appliedToIouMinor: item.remainingAmountMinor,
      exchangeRate: null,
      kind: 'write_off',
      occurredAt: nowIso,
      note: note?.trim() || 'Written off as personal expense',
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'iou_items', entityId: updatedItem.id, operation: 'upsert', payload: updatedItem },
      { entityType: 'iou_settlements', entityId: settlement.id, operation: 'upsert', payload: settlement },
    ]);

    await getDatabase().saveIouSettlementBundle({
      updatedItems: [updatedItem],
      settlements: [settlement],
      outboxItems: outbox,
    });

    set((s) => ({
      iouItems: s.iouItems.map((i) => (i.id === updatedItem.id ? updatedItem : i)),
      iouSettlements: [settlement, ...s.iouSettlements],
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));

    void get().syncMonthlyReports([toMonthYear(item.occurredAt)]);
    return updatedItem;
  },

  deleteIouItem: async (iouItemId) => {
    const state = get();
    const item = state.iouItems.find((i) => i.id === iouItemId && !i.deletedAt);
    if (!item) return;
    const nowIso = new Date().toISOString();
    const deleted: IouItem = {
      ...item,
      updatedAt: nowIso,
      version: item.version + 1,
      deletedAt: nowIso,
    };
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'iou_items', entityId: deleted.id, operation: 'delete', payload: deleted },
    ]);
    await getDatabase().upsertIouItem(deleted, outbox);
    set((s) => ({
      iouItems: s.iouItems.filter((i) => i.id !== iouItemId),
      syncStatus: { ...s.syncStatus, pendingCount: s.syncStatus.pendingCount + outbox.length },
    }));
    void get().syncMonthlyReports([toMonthYear(item.occurredAt)]);
  },

  updateTransaction: async (id, patch) => {
    const state = get();
    const existing = state.transactions.find((t) => t.id === id);
    if (!existing) throw new LedgerValidationError(`Transaction not found: ${id}`);

    const nowIso = new Date().toISOString();
    const { transaction: updated, deltas } = buildUpdatedTransactionRecord({
      existing,
      patch,
      accounts: state.accounts,
      baseCurrency: state.settings.baseCurrency,
      exchangeRates: state.exchangeRates,
      existingTransactions: state.transactions,
      nowIso,
    });

    const { accounts: nextAccounts, updatedAccountIds } = applyBalanceDeltasToAccounts(
      state.accounts,
      deltas,
      nowIso,
    );
    const updatedAccounts = nextAccounts.filter((a) => updatedAccountIds.includes(a.id));

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'transactions', entityId: updated.id, operation: 'upsert', payload: updated },
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
    ]);

    const db = getDatabase();
    await db.saveTransactionWithBalances(updated, updatedAccounts, outbox);

    set((s) => ({
      accounts: nextAccounts,
      transactions: sortTransactionsDesc(
        s.transactions.map((t) => (t.id === id ? updated : t)),
      ),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    void get().syncMonthlyReports([
      toMonthYear(existing.occurredAt),
      toMonthYear(updated.occurredAt),
    ]);
    return updated;
  },

  deleteTransaction: async (id) => {
    const state = get();
    const existing = state.transactions.find((t) => t.id === id);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const { transaction: deleted, deltas } = buildSoftDeletedTransaction(
      existing,
      nowIso,
      state.accounts,
      state.exchangeRates,
    );
    const { accounts: nextAccounts, updatedAccountIds } = applyBalanceDeltasToAccounts(
      state.accounts,
      deltas,
      nowIso,
    );
    const updatedAccounts = nextAccounts.filter((a) => updatedAccountIds.includes(a.id));

    const linkedIous = state.iouItems.filter(
      (i) => i.sourceTransactionId === id && i.deletedAt == null,
    );
    const deletedIous: IouItem[] = linkedIous.map((i) => ({
      ...i,
      updatedAt: nowIso,
      version: i.version + 1,
      deletedAt: nowIso,
    }));
    if (linkedIous.length > 0) {
      recentDeletedSplitIous.set(id, linkedIous);
    }

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'transactions', entityId: deleted.id, operation: 'delete', payload: deleted },
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
      ...deletedIous.map((item) => ({
        entityType: 'iou_items' as const,
        entityId: item.id,
        operation: 'delete' as const,
        payload: item,
      })),
    ]);

    const db = getDatabase();
    if (deletedIous.length > 0) {
      await db.saveTransactionWithSplits({
        tx: deleted,
        updatedAccounts,
        iouItems: deletedIous,
        outboxItems: outbox,
      });
    } else {
      await db.saveTransactionWithBalances(deleted, updatedAccounts, outbox);
    }

    const deletedIouIds = new Set(deletedIous.map((i) => i.id));
    set((s) => ({
      accounts: nextAccounts,
      transactions: s.transactions.filter((t) => t.id !== id),
      iouItems:
        deletedIouIds.size > 0
          ? s.iouItems.filter((i) => !deletedIouIds.has(i.id))
          : s.iouItems,
      undoToast: {
        kind: 'transaction',
        transactionId: id,
        message: `Deleted "${existing.merchant}"`,
        expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
      },
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    void get().syncMonthlyReports([toMonthYear(existing.occurredAt)]);
  },

  deleteTransactionsBulk: async (ids) => {
    if (ids.length === 0) return;
    if (ids.length === 1) {
      await get().deleteTransaction(ids[0]);
      return;
    }
    const state = get();
    const idSet = new Set(ids);
    const targets = state.transactions.filter((t) => idSet.has(t.id));
    if (targets.length === 0) return;

    const nowIso = new Date().toISOString();
    const deletedTxs: Transaction[] = [];
    const allDeltas = [];

    for (const tx of targets) {
      const res = buildSoftDeletedTransaction(tx, nowIso, state.accounts, state.exchangeRates);
      deletedTxs.push(res.transaction);
      allDeltas.push(...res.deltas);
    }

    const mergedDeltas = mergeBalanceDeltas(allDeltas);
    const { accounts: nextAccounts, updatedAccountIds } = applyBalanceDeltasToAccounts(
      state.accounts,
      mergedDeltas,
      nowIso,
    );
    const updatedAccounts = nextAccounts.filter((a) => updatedAccountIds.includes(a.id));

    const linkedIous = state.iouItems.filter(
      (i) => i.sourceTransactionId != null && idSet.has(i.sourceTransactionId) && i.deletedAt == null,
    );
    const deletedIous: IouItem[] = linkedIous.map((i) => ({
      ...i,
      updatedAt: nowIso,
      version: i.version + 1,
      deletedAt: nowIso,
    }));

    const outbox = makeOutboxIfEnabled(state.settings, [
      ...deletedTxs.map((t) => ({
        entityType: 'transactions' as const,
        entityId: t.id,
        operation: 'delete' as const,
        payload: t,
      })),
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
      ...deletedIous.map((item) => ({
        entityType: 'iou_items' as const,
        entityId: item.id,
        operation: 'delete' as const,
        payload: item,
      })),
    ]);

    const db = getDatabase();
    await db.saveTransactionsBulkWithBalances(deletedTxs, updatedAccounts, outbox);
    if (deletedIous.length > 0) {
      await db.saveIouSettlementBundle({
        updatedItems: deletedIous,
        settlements: [],
      });
    }

    const deletedIouIds = new Set(deletedIous.map((i) => i.id));
    set((s) => ({
      accounts: nextAccounts,
      transactions: s.transactions.filter((t) => !idSet.has(t.id)),
      iouItems:
        deletedIouIds.size > 0
          ? s.iouItems.filter((i) => !deletedIouIds.has(i.id))
          : s.iouItems,
      undoToast: {
        kind: 'transaction-bulk',
        transactionIds: deletedTxs.map((t) => t.id),
        message: `Deleted ${deletedTxs.length} transactions`,
        expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
      },
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    const affected = Array.from(new Set(targets.map((t) => toMonthYear(t.occurredAt))));
    void get().syncMonthlyReports(affected);
  },

  restoreTransaction: async (id) => {
    const db = getDatabase();
    const existing = await db.getTransactionById(id);
    if (!existing || existing.deletedAt == null) return;

    const state = get();
    const nowIso = new Date().toISOString();
    const { transaction: restored, deltas } = buildRestoredTransaction(
      existing,
      state.transactions,
      nowIso,
      state.accounts,
      state.exchangeRates,
    );

    const { accounts: nextAccounts, updatedAccountIds } = applyBalanceDeltasToAccounts(
      state.accounts,
      deltas,
      nowIso,
    );
    const updatedAccounts = nextAccounts.filter((a) => updatedAccountIds.includes(a.id));

    const restoredSourceIous = recentDeletedSplitIous.get(id) ?? [];
    const restoredIous: IouItem[] = restoredSourceIous.map((i) => ({
      ...i,
      updatedAt: nowIso,
      version: i.version + 2,
      deletedAt: null,
    }));
    recentDeletedSplitIous.delete(id);

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'transactions', entityId: restored.id, operation: 'upsert', payload: restored },
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
      ...restoredIous.map((item) => ({
        entityType: 'iou_items' as const,
        entityId: item.id,
        operation: 'upsert' as const,
        payload: item,
      })),
    ]);

    if (restoredIous.length > 0) {
      await db.saveTransactionWithSplits({
        tx: restored,
        updatedAccounts,
        iouItems: restoredIous,
        outboxItems: outbox,
      });
    } else {
      await db.saveTransactionWithBalances(restored, updatedAccounts, outbox);
    }

    set((s) => ({
      accounts: nextAccounts,
      transactions: sortTransactionsDesc([restored, ...s.transactions.filter((t) => t.id !== id)]),
      iouItems:
        restoredIous.length > 0
          ? [...restoredIous, ...s.iouItems.filter((i) => !restoredIous.some((r) => r.id === i.id))].sort(
              (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.createdAt.localeCompare(a.createdAt),
            )
          : s.iouItems,
      undoToast: s.undoToast?.transactionId === id ? null : s.undoToast,
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    void get().syncMonthlyReports([toMonthYear(restored.occurredAt)]);
  },

  duplicateTransaction: async (id) => {
    const existing = get().transactions.find((t) => t.id === id);
    if (!existing) throw new LedgerValidationError(`Transaction not found: ${id}`);

    const copy = await get().addTransaction({
      type: existing.type,
      amountMinor: existing.amountMinor,
      adjustmentSign: existing.adjustmentSign,
      currencyCode: existing.currencyCode,
      exchangeRate: existing.exchangeRate,
      accountId: existing.accountId,
      toAccountId: existing.toAccountId,
      toAmountMinor: existing.toAmountMinor,
      toCurrencyCode: existing.toCurrencyCode,
      categoryId: existing.categoryId,
      subcategoryId: existing.subcategoryId,
      merchant: existing.merchant,
      notes: existing.notes,
      tags: [...existing.tags],
      occurredAt: new Date().toISOString(),
      recurringId: null,
      recurringOccurrenceDate: null,
      savingsGoalId: existing.savingsGoalId,
      vehicleId: existing.vehicleId,
      vehicleExpenseKind: existing.vehicleExpenseKind,
      fuelLiters: existing.fuelLiters,
      fuelPricePerLiterMinor: existing.fuelPricePerLiterMinor,
      odometerKm: existing.odometerKm,
      isFullTank: existing.isFullTank,
      isExcludedFromReports: existing.isExcludedFromReports,
    });
    get().showToast('Transaction duplicated');
    return copy;
  },

  showToast: (message, durationMs = 2600) =>
    set({
      undoToast: {
        kind: 'info',
        message,
        expiresAt: Date.now() + durationMs,
      },
    }),

  dismissUndoToast: () => set({ undoToast: null }),

  // ==========================================================================
  // Categories
  // ==========================================================================

  addCategory: async (input: CreateCategoryInput) => {
    const nowIso = new Date().toISOString();
    const state = get();
    const category: Category = {
      id: generateId(),
      name: input.name.trim(),
      kind: input.kind,
      icon: input.icon,
      color: input.color,
      parentId: input.parentId ?? null,
      sortOrder: state.categories.length + 1,
      isSystem: false,
      isArchived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const db = getDatabase();
    await db.upsertCategory(category);
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'categories', entityId: category.id, operation: 'upsert', payload: category },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    set((s) => ({
      categories: [...s.categories, category],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    return category;
  },

  updateCategory: async (id, patch) => {
    const state = get();
    const existing = state.categories.find((c) => c.id === id);
    if (!existing) throw new LedgerValidationError(`Category not found: ${id}`);

    const updated: Category = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    };

    const db = getDatabase();
    await db.upsertCategory(updated);
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'categories', entityId: updated.id, operation: 'upsert', payload: updated },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    set((s) => ({
      categories: s.categories.map((c) => (c.id === id ? updated : c)),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  archiveCategory: async (id, archived) => {
    await get().updateCategory(id, { isArchived: archived });
  },

  deleteCategory: async (id) => {
    const state = get();
    const existing = state.categories.find((c) => c.id === id && !c.deletedAt);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const deletedCategory: Category = {
      ...existing,
      deletedAt: nowIso,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    const promotedChildren: Category[] = state.categories
      .filter((c) => !c.deletedAt && c.parentId === id)
      .map((c) => ({
        ...c,
        parentId: null,
        updatedAt: nowIso,
        version: c.version + 1,
      }));

    const updatedTransactions: Transaction[] = state.transactions
      .filter((t) => !t.deletedAt && t.categoryId === id)
      .map((t) => ({
        ...t,
        categoryId: null,
        updatedAt: nowIso,
        version: t.version + 1,
      }));

    const deletedBudgets: Budget[] = state.budgets
      .filter((b) => !b.deletedAt && b.categoryIds.includes(id))
      .map((b) => {
        const nextCategoryIds = b.categoryIds.filter((cid) => cid !== id);
        if (nextCategoryIds.length === 0) {
          return {
            ...b,
            categoryIds: [],
            deletedAt: nowIso,
            updatedAt: nowIso,
            version: b.version + 1,
          };
        }
        return {
          ...b,
          categoryIds: nextCategoryIds,
          updatedAt: nowIso,
          version: b.version + 1,
        };
      });

    const updatedRecurringRules: RecurringRule[] = state.recurringRules
      .filter((r) => !r.deletedAt && r.categoryId === id)
      .map((r) => ({
        ...r,
        categoryId: null,
        updatedAt: nowIso,
        version: r.version + 1,
      }));

    const db = getDatabase();
    await db.upsertCategories([deletedCategory, ...promotedChildren]);
    if (updatedTransactions.length > 0) {
      await db.saveTransactionsBulkWithBalances(updatedTransactions, []);
    }
    for (const budget of deletedBudgets) {
      await db.upsertBudget(budget);
    }
    for (const rule of updatedRecurringRules) {
      await db.upsertRecurringRule(rule);
    }

    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'categories', entityId: deletedCategory.id, operation: 'delete', payload: deletedCategory },
      ...promotedChildren.map((c) => ({
        entityType: 'categories' as const,
        entityId: c.id,
        operation: 'upsert' as const,
        payload: c,
      })),
      ...updatedTransactions.map((t) => ({
        entityType: 'transactions' as const,
        entityId: t.id,
        operation: 'upsert' as const,
        payload: t,
      })),
      ...deletedBudgets.map((b) => ({
        entityType: 'budgets' as const,
        entityId: b.id,
        operation: 'delete' as const,
        payload: b,
      })),
      ...updatedRecurringRules.map((r) => ({
        entityType: 'recurring_rules' as const,
        entityId: r.id,
        operation: 'upsert' as const,
        payload: r,
      })),
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    const promotedMap = new Map(promotedChildren.map((c) => [c.id, c]));
    const updatedTxMap = new Map(updatedTransactions.map((t) => [t.id, t]));
    const deletedBudgetIds = new Set(deletedBudgets.map((b) => b.id));
    const updatedRuleMap = new Map(updatedRecurringRules.map((r) => [r.id, r]));

    set((s) => ({
      categories: s.categories
        .filter((c) => c.id !== id)
        .map((c) => promotedMap.get(c.id) ?? c),
      transactions: s.transactions.map((t) => updatedTxMap.get(t.id) ?? t),
      budgets: s.budgets.filter((b) => !deletedBudgetIds.has(b.id)),
      recurringRules: s.recurringRules.map((r) => updatedRuleMap.get(r.id) ?? r),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  // ==========================================================================
  // Exchange Rates
  // ==========================================================================

  setExchangeRate: async (fromCurrency, toCurrency, rate, source = 'manual') => {
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new LedgerValidationError('Exchange rate must be a positive number.');
    }
    const from = fromCurrency.toUpperCase();
    const to = toCurrency.toUpperCase();
    const nowIso = new Date().toISOString();
    const rateDate = toDateKey(nowIso);
    const state = get();

    // Update existing rate for same pair + same day if present, otherwise insert new historical entry
    const existingSameDay = state.exchangeRates.find(
      (r) =>
        r.fromCurrency.toUpperCase() === from &&
        r.toCurrency.toUpperCase() === to &&
        r.rateDate === rateDate,
    );

    const record: ExchangeRate = {
      id: existingSameDay?.id ?? generateId(),
      fromCurrency: from,
      toCurrency: to,
      rate,
      rateDate,
      source,
      updatedAt: nowIso,
    };

    const db = getDatabase();
    await db.upsertExchangeRate(record);
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'exchange_rates', entityId: record.id, operation: 'upsert', payload: record },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    set((s) => {
      const rest = s.exchangeRates.filter((r) => r.id !== record.id);
      return {
        exchangeRates: [record, ...rest].sort((a, b) =>
          b.rateDate !== a.rateDate
            ? b.rateDate.localeCompare(a.rateDate)
            : b.updatedAt.localeCompare(a.updatedAt),
        ),
        syncStatus: {
          ...s.syncStatus,
          pendingCount: s.syncStatus.pendingCount + outbox.length,
        },
      };
    });

    return record;
  },

  deleteExchangeRate: async (id) => {
    const state = get();
    const existing = state.exchangeRates.find((r) => r.id === id);
    const nowIso = new Date().toISOString();
    const db = getDatabase();
    await db.deleteExchangeRate(id);
    const payload = existing
      ? { ...existing, deletedAt: nowIso, updatedAt: nowIso }
      : { id };
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'exchange_rates', entityId: id, operation: 'delete', payload },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    set((s) => ({
      exchangeRates: s.exchangeRates.filter((r) => r.id !== id),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  // ==========================================================================
  // Budgets
  // ==========================================================================

  addBudget: async (input: CreateBudgetInput) => {
    const amountMinor = assertSafeMinorInteger(input.amountMinor, 'amountMinor');
    if (amountMinor < 0) throw new LedgerValidationError('Budget amount cannot be negative.');
    const nowIso = new Date().toISOString();
    const state = get();

    const budget: Budget = {
      id: generateId(),
      name: input.name.trim(),
      categoryIds: Array.from(new Set(input.categoryIds)),
      amountMinor,
      currencyCode: input.currencyCode.toUpperCase(),
      period: input.period,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      rolloverEnabled: input.rolloverEnabled ?? false,
      alertThresholdPct: input.alertThresholdPct ?? 80,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'budgets', entityId: budget.id, operation: 'upsert', payload: budget },
    ]);
    await db.upsertBudget(budget, outbox);

    set((s) => ({
      budgets: [...s.budgets, budget],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    return budget;
  },

  updateBudget: async (id, patch) => {
    const state = get();
    const existing = state.budgets.find((b) => b.id === id);
    if (!existing) throw new LedgerValidationError(`Budget not found: ${id}`);

    const updated: Budget = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'budgets', entityId: updated.id, operation: 'upsert', payload: updated },
    ]);
    await db.upsertBudget(updated, outbox);

    set((s) => ({
      budgets: s.budgets.map((b) => (b.id === id ? updated : b)),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  deleteBudget: async (id) => {
    const state = get();
    const existing = state.budgets.find((b) => b.id === id);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const deleted: Budget = {
      ...existing,
      deletedAt: nowIso,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'budgets', entityId: deleted.id, operation: 'delete', payload: deleted },
    ]);
    await db.upsertBudget(deleted, outbox);

    set((s) => ({
      budgets: s.budgets.filter((b) => b.id !== id),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  // ==========================================================================
  // Savings Goals & Contributions
  // ==========================================================================

  addSavingsGoal: async (input: CreateSavingsGoalInput) => {
    const state = get();
    const targetAmountMinor = assertSafeMinorInteger(input.targetAmountMinor, 'targetAmountMinor');
    const currencyCode = input.currencyCode.toUpperCase();
    const linkedInitialMinor =
      input.currentAmountMinor === undefined
        ? resolveLinkedAccountBalanceMinor(
            input.linkedAccountId,
            currencyCode,
            state.accounts,
            state.exchangeRates,
          )
        : null;
    const currentAmountMinor = assertSafeMinorInteger(
      input.currentAmountMinor ?? linkedInitialMinor ?? 0,
      'currentAmountMinor',
    );
    if (targetAmountMinor < 0 || currentAmountMinor < 0) {
      throw new LedgerValidationError('Savings goal amounts cannot be negative.');
    }

    const nowIso = new Date().toISOString();

    const goal: SavingsGoal = {
      id: generateId(),
      name: input.name.trim(),
      targetAmountMinor,
      currentAmountMinor,
      currencyCode,
      targetDate: input.targetDate ?? null,
      linkedAccountId: input.linkedAccountId ?? null,
      icon: input.icon ?? 'target',
      color: input.color ?? '#1F8A65',
      isCompleted: currentAmountMinor >= targetAmountMinor && targetAmountMinor > 0,
      isArchived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'savings_goals', entityId: goal.id, operation: 'upsert', payload: goal },
    ]);
    await db.upsertSavingsGoal(goal, outbox);

    set((s) => ({
      savingsGoals: [...s.savingsGoals, goal],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    return goal;
  },

  updateSavingsGoal: async (id, patch) => {
    const state = get();
    const existing = state.savingsGoals.find((g) => g.id === id);
    if (!existing) throw new LedgerValidationError(`Savings goal not found: ${id}`);

    const nextTarget = patch.targetAmountMinor ?? existing.targetAmountMinor;
    const nextCurrency = (patch.currencyCode ?? existing.currencyCode).toUpperCase();
    const nextLinkedAccountId =
      patch.linkedAccountId !== undefined ? patch.linkedAccountId : existing.linkedAccountId;
    const linkedBalanceMinor =
      patch.currentAmountMinor === undefined &&
      patch.linkedAccountId !== undefined &&
      patch.linkedAccountId !== existing.linkedAccountId
        ? resolveLinkedAccountBalanceMinor(
            nextLinkedAccountId,
            nextCurrency,
            state.accounts,
            state.exchangeRates,
          )
        : null;
    const nextCurrent =
      patch.currentAmountMinor ?? linkedBalanceMinor ?? existing.currentAmountMinor;

    const updated: SavingsGoal = {
      ...existing,
      ...patch,
      id: existing.id,
      currencyCode: nextCurrency,
      currentAmountMinor: nextCurrent,
      isCompleted: patch.isCompleted ?? (nextCurrent >= nextTarget && nextTarget > 0),
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'savings_goals', entityId: updated.id, operation: 'upsert', payload: updated },
    ]);
    await db.upsertSavingsGoal(updated, outbox);

    set((s) => ({
      savingsGoals: s.savingsGoals.map((g) => (g.id === id ? updated : g)),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  deleteSavingsGoal: async (id) => {
    const state = get();
    const existing = state.savingsGoals.find((g) => g.id === id);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const deleted: SavingsGoal = {
      ...existing,
      deletedAt: nowIso,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'savings_goals', entityId: deleted.id, operation: 'delete', payload: deleted },
    ]);
    await db.upsertSavingsGoal(deleted, outbox);

    recentDeletedGoals.set(deleted.id, deleted);

    set((s) => ({
      savingsGoals: s.savingsGoals.filter((g) => g.id !== id),
      undoToast: {
        kind: 'goal-delete',
        goalId: deleted.id,
        message: `Deleted "${existing.name}"`,
        expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
      },
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  restoreSavingsGoal: async (id) => {
    const deleted = recentDeletedGoals.get(id);
    if (!deleted) return;
    recentDeletedGoals.delete(id);

    const state = get();
    const nowIso = new Date().toISOString();
    const restored: SavingsGoal = {
      ...deleted,
      deletedAt: null,
      updatedAt: nowIso,
      version: deleted.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'savings_goals', entityId: restored.id, operation: 'upsert', payload: restored },
    ]);
    await db.upsertSavingsGoal(restored, outbox);

    set((s) => ({
      savingsGoals: [...s.savingsGoals.filter((g) => g.id !== id), restored],
      undoToast: s.undoToast?.goalId === id ? null : s.undoToast,
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  recordGoalContribution: async ({ goalId, amountMinor, accountId, note }) => {
    const state = get();
    const goal = state.savingsGoals.find((g) => g.id === goalId);
    if (!goal) throw new LedgerValidationError(`Savings goal not found: ${goalId}`);

    const nowIso = new Date().toISOString();
    const updatedGoal = applyGoalContributionToGoal(goal, amountMinor, nowIso);

    const contribution: GoalContribution = {
      id: generateId(),
      goalId: goal.id,
      amountMinor,
      currencyCode: goal.currencyCode,
      accountId: accountId ?? goal.linkedAccountId ?? null,
      note: note?.trim() ? note.trim() : null,
      occurredAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const outbox = makeOutboxIfEnabled(state.settings, [
      {
        entityType: 'savings_goals',
        entityId: updatedGoal.id,
        operation: 'upsert',
        payload: updatedGoal,
      },
      {
        entityType: 'goal_contributions',
        entityId: contribution.id,
        operation: 'upsert',
        payload: contribution,
      },
    ]);

    const db = getDatabase();
    await db.saveGoalContributionWithGoal(contribution, updatedGoal, outbox);

    set((s) => ({
      savingsGoals: s.savingsGoals.map((g) => (g.id === goalId ? updatedGoal : g)),
      goalContributions: [contribution, ...s.goalContributions],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    return contribution;
  },

  // ==========================================================================
  // Vehicles
  // ==========================================================================

  addVehicle: async (input: CreateVehicleInput) => {
    const nowIso = new Date().toISOString();
    const state = get();

    const vehicle: Vehicle = {
      id: generateId(),
      name: input.name.trim(),
      make: input.make.trim(),
      model: input.model.trim(),
      year: input.year ?? null,
      currentOdometerKm: Math.max(0, input.currentOdometerKm),
      purchasePriceMinor: input.purchasePriceMinor ?? null,
      currencyCode: input.currencyCode.toUpperCase(),
      mileageUnit: input.mileageUnit ?? 'km',
      nextServiceOdometerKm: input.nextServiceOdometerKm ?? null,
      nextServiceDate: input.nextServiceDate ?? null,
      nextInsuranceDate: input.nextInsuranceDate ?? null,
      isArchived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'vehicles', entityId: vehicle.id, operation: 'upsert', payload: vehicle },
    ]);
    await db.upsertVehicle(vehicle, outbox);

    set((s) => ({
      vehicles: [...s.vehicles, vehicle],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    return vehicle;
  },

  updateVehicle: async (id, patch) => {
    const state = get();
    const existing = state.vehicles.find((v) => v.id === id);
    if (!existing) throw new LedgerValidationError(`Vehicle not found: ${id}`);

    const updated: Vehicle = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'vehicles', entityId: updated.id, operation: 'upsert', payload: updated },
    ]);
    await db.upsertVehicle(updated, outbox);

    set((s) => ({
      vehicles: s.vehicles.map((v) => (v.id === id ? updated : v)),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  archiveVehicle: async (id, archived) => {
    await get().updateVehicle(id, { isArchived: archived });
  },

  deleteVehicle: async (id) => {
    const state = get();
    const existing = state.vehicles.find((v) => v.id === id && !v.deletedAt);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const deleted: Vehicle = {
      ...existing,
      deletedAt: nowIso,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'vehicles', entityId: deleted.id, operation: 'delete', payload: deleted },
    ]);
    await db.upsertVehicle(deleted, outbox);

    recentDeletedVehicles.set(deleted.id, deleted);

    set((s) => ({
      vehicles: s.vehicles.filter((v) => v.id !== id),
      undoToast: {
        kind: 'vehicle-delete',
        vehicleId: deleted.id,
        message: `Deleted "${existing.name}"`,
        expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
      },
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  restoreVehicle: async (id) => {
    const snapshot = recentDeletedVehicles.get(id);
    if (!snapshot) return;

    const state = get();
    const nowIso = new Date().toISOString();
    const restored: Vehicle = {
      ...snapshot,
      deletedAt: null,
      updatedAt: nowIso,
      version: snapshot.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'vehicles', entityId: restored.id, operation: 'upsert', payload: restored },
    ]);
    await db.upsertVehicle(restored, outbox);

    recentDeletedVehicles.delete(id);

    set((s) => ({
      vehicles: [...s.vehicles.filter((v) => v.id !== id), restored],
      undoToast: s.undoToast?.vehicleId === id ? null : s.undoToast,
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  // ==========================================================================
  // Recurring Rules & Occurrences
  // ==========================================================================

  addRecurringRule: async (input: CreateRecurringRuleInput) => {
    const amountMinor = assertSafeMinorInteger(input.amountMinor, 'amountMinor');
    if (amountMinor <= 0) throw new LedgerValidationError('Recurring amount must be positive.');

    const nowIso = new Date().toISOString();
    const state = get();

    const rule: RecurringRule = {
      id: generateId(),
      title: input.title.trim(),
      type: input.type,
      amountMinor,
      currencyCode: input.currencyCode.toUpperCase(),
      categoryId: input.categoryId ?? null,
      accountId: input.accountId,
      toAccountId: input.toAccountId ?? null,
      frequency: input.frequency,
      customIntervalDays: input.customIntervalDays ?? null,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      nextDueDate: computeInitialNextDueDate(
        input.startDate,
        input.frequency,
        input.customIntervalDays,
      ),
      reminderDaysBefore: input.reminderDaysBefore ?? 1,
      isPaused: false,
      isSubscription: input.isSubscription ?? false,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'recurring_rules', entityId: rule.id, operation: 'upsert', payload: rule },
    ]);
    await db.upsertRecurringRule(rule, outbox);

    set((s) => ({
      recurringRules: [...s.recurringRules, rule].sort((a, b) =>
        a.nextDueDate.localeCompare(b.nextDueDate),
      ),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    return rule;
  },

  updateRecurringRule: async (id, patch) => {
    const state = get();
    const existing = state.recurringRules.find((r) => r.id === id);
    if (!existing) throw new LedgerValidationError(`Recurring rule not found: ${id}`);

    const startDateChanged =
      patch.startDate !== undefined && patch.startDate !== existing.startDate;
    const nextFrequency = patch.frequency ?? existing.frequency;
    const nextCustomIntervalDays =
      patch.customIntervalDays !== undefined
        ? patch.customIntervalDays
        : existing.customIntervalDays;
    const nextStartDate = patch.startDate ?? existing.startDate;
    const computedNextDueDate =
      patch.nextDueDate !== undefined
        ? patch.nextDueDate
        : startDateChanged
          ? computeInitialNextDueDate(nextStartDate, nextFrequency, nextCustomIntervalDays)
          : existing.nextDueDate;

    const updated: RecurringRule = {
      ...existing,
      ...patch,
      nextDueDate: computedNextDueDate,
      id: existing.id,
      updatedAt: new Date().toISOString(),
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'recurring_rules', entityId: updated.id, operation: 'upsert', payload: updated },
    ]);
    await db.upsertRecurringRule(updated, outbox);

    set((s) => ({
      recurringRules: s.recurringRules
        .map((r) => (r.id === id ? updated : r))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  deleteRecurringRule: async (id) => {
    const state = get();
    const existing = state.recurringRules.find((r) => r.id === id);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const deleted: RecurringRule = {
      ...existing,
      deletedAt: nowIso,
      updatedAt: nowIso,
      version: existing.version + 1,
    };

    const db = getDatabase();
    const outbox = makeOutboxIfEnabled(state.settings, [
      { entityType: 'recurring_rules', entityId: deleted.id, operation: 'delete', payload: deleted },
    ]);
    await db.upsertRecurringRule(deleted, outbox);

    set((s) => ({
      recurringRules: s.recurringRules.filter((r) => r.id !== id),
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  confirmRecurringOccurrence: async (ruleId, dueDate, overrideAmountMinor) => {
    const state = get();
    const rule = state.recurringRules.find((r) => r.id === ruleId);
    if (!rule) throw new LedgerValidationError(`Recurring rule not found: ${ruleId}`);

    const nowIso = new Date().toISOString();
    const amountMinor = overrideAmountMinor ?? rule.amountMinor;

    const { transaction, deltas } = buildTransactionRecord({
      input: {
        type: rule.type,
        amountMinor,
        currencyCode: rule.currencyCode,
        accountId: rule.accountId,
        toAccountId: rule.toAccountId,
        categoryId: rule.categoryId,
        merchant: rule.title,
        notes: rule.notes,
        tags: rule.isSubscription ? ['subscription', 'recurring'] : ['recurring'],
        occurredAt: nowIso,
        recurringId: rule.id,
        recurringOccurrenceDate: dueDate,
      },
      accounts: state.accounts,
      baseCurrency: state.settings.baseCurrency,
      exchangeRates: state.exchangeRates,
      existingTransactions: state.transactions,
      nowIso,
    });

    const { accounts: nextAccounts, updatedAccountIds } = applyBalanceDeltasToAccounts(
      state.accounts,
      deltas,
      nowIso,
    );
    const updatedAccounts = nextAccounts.filter((a) => updatedAccountIds.includes(a.id));

    const handledDates = new Set(
      state.recurringOccurrences
        .filter(
          (o) =>
            o.recurringId === rule.id &&
            (o.status === 'confirmed' || o.status === 'skipped'),
        )
        .map((o) => o.dueDate),
    );
    handledDates.add(dueDate);

    let nextDue = rule.nextDueDate;
    if (dueDate === rule.nextDueDate) {
      let guard = 0;
      while (handledDates.has(nextDue) && guard < 120) {
        const advanced = advanceRecurrenceDate(nextDue, rule.frequency, rule.customIntervalDays);
        if (advanced <= nextDue) break;
        nextDue = advanced;
        guard += 1;
      }
    }

    const updatedRule: RecurringRule = {
      ...rule,
      nextDueDate: nextDue,
      updatedAt: nowIso,
      version: rule.version + 1,
    };

    const occurrence: RecurringOccurrence = {
      id: generateId(),
      recurringId: rule.id,
      dueDate,
      status: 'confirmed',
      rescheduledTo: null,
      transactionId: transaction.id,
      createdAt: nowIso,
    };

    const outbox = makeOutboxIfEnabled(state.settings, [
      {
        entityType: 'recurring_rules',
        entityId: updatedRule.id,
        operation: 'upsert',
        payload: updatedRule,
      },
      {
        entityType: 'transactions',
        entityId: transaction.id,
        operation: 'upsert',
        payload: transaction,
      },
      {
        entityType: 'recurring_occurrences',
        entityId: occurrence.id,
        operation: 'upsert',
        payload: occurrence,
      },
      ...updatedAccounts.map((a) => ({
        entityType: 'accounts' as const,
        entityId: a.id,
        operation: 'upsert' as const,
        payload: a,
      })),
    ]);

    const db = getDatabase();
    await db.confirmRecurringWithTransaction({
      rule: updatedRule,
      occurrence,
      transaction,
      updatedAccounts,
      outboxItems: outbox,
    });

    set((s) => ({
      accounts: nextAccounts,
      transactions: sortTransactionsDesc([transaction, ...s.transactions]),
      recurringRules: s.recurringRules
        .map((r) => (r.id === ruleId ? updatedRule : r))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      recurringOccurrences: [
        occurrence,
        ...s.recurringOccurrences.filter(
          (o) => !(o.recurringId === ruleId && o.dueDate === dueDate),
        ),
      ],
      undoToast: {
        kind: 'recurring-confirm',
        transactionId: transaction.id,
        recurringId: rule.id,
        recurringDueDate: dueDate,
        occurrenceId: occurrence.id,
        previousNextDueDate: rule.nextDueDate,
        message: `Confirmed "${rule.title}"`,
        expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
      },
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));

    void get().syncMonthlyReports([toMonthYear(transaction.occurredAt)]);
    return transaction;
  },

  markRecurringOccurrencePaidByTransaction: async (ruleId, dueDate, transactionId) => {
    const state = get();
    const rule = state.recurringRules.find((r) => r.id === ruleId);
    if (!rule) return;

    const nowIso = new Date().toISOString();
    const handledDates = new Set(
      state.recurringOccurrences
        .filter(
          (o) =>
            o.recurringId === rule.id &&
            (o.status === 'confirmed' || o.status === 'skipped'),
        )
        .map((o) => o.dueDate),
    );
    handledDates.add(dueDate);

    let nextDue = rule.nextDueDate;
    if (dueDate === rule.nextDueDate) {
      let guard = 0;
      while (handledDates.has(nextDue) && guard < 120) {
        const advanced = advanceRecurrenceDate(nextDue, rule.frequency, rule.customIntervalDays);
        if (advanced <= nextDue) break;
        nextDue = advanced;
        guard += 1;
      }
    }

    const updatedRule: RecurringRule = {
      ...rule,
      nextDueDate: nextDue,
      updatedAt: nowIso,
      version: rule.version + 1,
    };

    const occurrence: RecurringOccurrence = {
      id: generateId(),
      recurringId: rule.id,
      dueDate,
      status: 'confirmed',
      rescheduledTo: null,
      transactionId,
      createdAt: nowIso,
    };

    const outbox = makeOutboxIfEnabled(state.settings, [
      {
        entityType: 'recurring_rules',
        entityId: updatedRule.id,
        operation: 'upsert',
        payload: updatedRule,
      },
      {
        entityType: 'recurring_occurrences',
        entityId: occurrence.id,
        operation: 'upsert',
        payload: occurrence,
      },
    ]);

    const db = getDatabase();
    await db.upsertRecurringRule(updatedRule, outbox);
    await db.upsertRecurringOccurrence(occurrence);

    set((s) => ({
      recurringRules: s.recurringRules
        .map((r) => (r.id === ruleId ? updatedRule : r))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      recurringOccurrences: [
        occurrence,
        ...s.recurringOccurrences.filter(
          (o) => !(o.recurringId === ruleId && o.dueDate === dueDate),
        ),
      ],
      undoToast: {
        kind: 'recurring-confirm',
        transactionId,
        recurringId: rule.id,
        recurringDueDate: dueDate,
        occurrenceId: occurrence.id,
        previousNextDueDate: rule.nextDueDate,
        message: `Linked to "${rule.title}"`,
        expiresAt: Date.now() + UNDO_TOAST_DURATION_MS,
      },
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  undoRecurringConfirmation: async ({
    ruleId,
    dueDate,
    occurrenceId,
    previousNextDueDate,
    transactionId,
  }) => {
    const state = get();
    const nowIso = new Date().toISOString();
    const db = getDatabase();

    // 1. Soft-delete the created transaction and reverse account balance deltas
    const existingTx = state.transactions.find((t) => t.id === transactionId && t.deletedAt == null);
    let nextAccounts = state.accounts;
    let affectedMonth: string | null = null;
    const txOutbox: SyncOutboxItem[] = [];
    if (existingTx) {
      affectedMonth = toMonthYear(existingTx.occurredAt);
      const { transaction: deletedTx, deltas } = buildSoftDeletedTransaction(
        existingTx,
        nowIso,
        state.accounts,
        state.exchangeRates,
      );
      const applied = applyBalanceDeltasToAccounts(state.accounts, deltas, nowIso);
      nextAccounts = applied.accounts;
      const updatedAccounts = nextAccounts.filter((a) => applied.updatedAccountIds.includes(a.id));
      txOutbox.push(
        ...makeOutboxIfEnabled(state.settings, [
          {
            entityType: 'transactions',
            entityId: deletedTx.id,
            operation: 'delete',
            payload: deletedTx,
          },
          ...updatedAccounts.map((acc) => ({
            entityType: 'accounts' as SyncEntityType,
            entityId: acc.id,
            operation: 'upsert' as const,
            payload: acc,
          })),
        ]),
      );
      await db.saveTransactionWithBalances(deletedTx, updatedAccounts, txOutbox);
    }

    // 2. Restore recurring rule nextDueDate back to before confirmation
    const rule = state.recurringRules.find((r) => r.id === ruleId);
    let restoredRule: RecurringRule | null = null;
    const ruleOutbox: SyncOutboxItem[] = [];
    if (rule) {
      restoredRule = {
        ...rule,
        nextDueDate: previousNextDueDate < rule.nextDueDate ? previousNextDueDate : rule.nextDueDate,
        updatedAt: nowIso,
        version: rule.version + 1,
      };
      ruleOutbox.push(
        ...makeOutboxIfEnabled(state.settings, [
          {
            entityType: 'recurring_rules',
            entityId: restoredRule.id,
            operation: 'upsert',
            payload: restoredRule,
          },
        ]),
      );
      await db.upsertRecurringRule(restoredRule, ruleOutbox);
    }

    // 3. Remove the confirmed occurrence so it stays due and unpaid
    const occ = state.recurringOccurrences.find(
      (o) =>
        (occurrenceId && o.id === occurrenceId) ||
        (o.recurringId === ruleId && o.dueDate === dueDate),
    );
    const occIdToDelete = occ?.id ?? occurrenceId;
    const occOutbox: SyncOutboxItem[] = occIdToDelete
      ? makeOutboxIfEnabled(state.settings, [
          {
            entityType: 'recurring_occurrences',
            entityId: occIdToDelete,
            operation: 'delete',
            payload: { id: occIdToDelete },
          },
        ])
      : [];
    if (occIdToDelete) {
      await db.deleteRecurringOccurrence(occIdToDelete, occOutbox);
    }

    const totalOutbox = txOutbox.length + ruleOutbox.length + occOutbox.length;

    set((s) => ({
      accounts: nextAccounts,
      transactions: existingTx
        ? s.transactions.filter((t) => t.id !== transactionId)
        : s.transactions,
      recurringRules: restoredRule
        ? s.recurringRules
            .map((r) => (r.id === ruleId ? restoredRule! : r))
            .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
        : s.recurringRules,
      recurringOccurrences: s.recurringOccurrences.filter(
        (o) =>
          !(
            (occIdToDelete && o.id === occIdToDelete) ||
            (o.recurringId === ruleId && o.dueDate === dueDate)
          ),
      ),
      undoToast: s.undoToast?.transactionId === transactionId ? null : s.undoToast,
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + totalOutbox,
      },
    }));

    if (affectedMonth) {
      void get().syncMonthlyReports([affectedMonth]);
    }
  },

  skipRecurringOccurrence: async (ruleId, dueDate) => {
    const state = get();
    const rule = state.recurringRules.find((r) => r.id === ruleId);
    if (!rule) throw new LedgerValidationError(`Recurring rule not found: ${ruleId}`);

    const nowIso = new Date().toISOString();
    const occurrence: RecurringOccurrence = {
      id: generateId(),
      recurringId: rule.id,
      dueDate,
      status: 'skipped',
      rescheduledTo: null,
      transactionId: null,
      createdAt: nowIso,
    };

    const handledDates = new Set(
      state.recurringOccurrences
        .filter(
          (o) =>
            o.recurringId === rule.id &&
            (o.status === 'confirmed' || o.status === 'skipped'),
        )
        .map((o) => o.dueDate),
    );
    handledDates.add(dueDate);

    let nextDue = rule.nextDueDate;
    if (dueDate === rule.nextDueDate) {
      let guard = 0;
      while (handledDates.has(nextDue) && guard < 120) {
        const advanced = advanceRecurrenceDate(nextDue, rule.frequency, rule.customIntervalDays);
        if (advanced <= nextDue) break;
        nextDue = advanced;
        guard += 1;
      }
    }

    const updatedRule: RecurringRule = {
      ...rule,
      nextDueDate: nextDue,
      updatedAt: nowIso,
      version: rule.version + 1,
    };

    const db = getDatabase();
    await db.upsertRecurringRule(updatedRule);
    await db.upsertRecurringOccurrence(occurrence);

    const outbox = makeOutboxIfEnabled(state.settings, [
      {
        entityType: 'recurring_rules',
        entityId: updatedRule.id,
        operation: 'upsert',
        payload: updatedRule,
      },
      {
        entityType: 'recurring_occurrences',
        entityId: occurrence.id,
        operation: 'upsert',
        payload: occurrence,
      },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    set((s) => ({
      recurringRules: s.recurringRules
        .map((r) => (r.id === ruleId ? updatedRule : r))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      recurringOccurrences: [
        occurrence,
        ...s.recurringOccurrences.filter(
          (o) => !(o.recurringId === ruleId && o.dueDate === dueDate),
        ),
      ],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  rescheduleRecurringOccurrence: async (ruleId, dueDate, newDueDate) => {
    const state = get();
    const rule = state.recurringRules.find((r) => r.id === ruleId);
    if (!rule) throw new LedgerValidationError(`Recurring rule not found: ${ruleId}`);

    const nowIso = new Date().toISOString();
    const occurrence: RecurringOccurrence = {
      id: generateId(),
      recurringId: rule.id,
      dueDate,
      status: 'rescheduled',
      rescheduledTo: newDueDate,
      transactionId: null,
      createdAt: nowIso,
    };

    const updatedRule: RecurringRule = {
      ...rule,
      nextDueDate: newDueDate,
      updatedAt: nowIso,
      version: rule.version + 1,
    };

    const db = getDatabase();
    await db.upsertRecurringRule(updatedRule);
    await db.upsertRecurringOccurrence(occurrence);

    const outbox = makeOutboxIfEnabled(state.settings, [
      {
        entityType: 'recurring_rules',
        entityId: updatedRule.id,
        operation: 'upsert',
        payload: updatedRule,
      },
      {
        entityType: 'recurring_occurrences',
        entityId: occurrence.id,
        operation: 'upsert',
        payload: occurrence,
      },
    ]);
    if (outbox.length > 0) await db.enqueueOutbox(outbox);

    set((s) => ({
      recurringRules: s.recurringRules
        .map((r) => (r.id === ruleId ? updatedRule : r))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      recurringOccurrences: [
        occurrence,
        ...s.recurringOccurrences.filter(
          (o) => !(o.recurringId === ruleId && o.dueDate === dueDate),
        ),
      ],
      syncStatus: {
        ...s.syncStatus,
        pendingCount: s.syncStatus.pendingCount + outbox.length,
      },
    }));
  },

  // ==========================================================================
  // Monthly Reports
  // ==========================================================================

  syncMonthlyReports: async (affectedMonthYears = [], now = new Date()) => {
    const state = get();
    const netShareTransactions = applyNetShareToTransactions(state.transactions, state.iouItems);
    const nextReports = computeSyncedMonthlyReports({
      transactions: netShareTransactions,
      accounts: state.accounts,
      categories: state.categories,
      budgets: state.budgets,
      exchangeRates: state.exchangeRates,
      existingReports: state.monthlyReports,
      baseCurrency: state.settings.baseCurrency,
      now,
      affectedMonthYears,
    });

    set({ monthlyReports: nextReports });
    try {
      await getDatabase().upsertMonthlyReports(nextReports);
    } catch {
      // Non-fatal persistence error; keep in-memory reports available
    }
    return nextReports;
  },

  markMonthlyReportSeen: async (monthYear) => {
    set((s) => ({
      monthlyReports: s.monthlyReports.map((r) =>
        r.monthYear === monthYear ? { ...r, isSeen: true } : r,
      ),
      previewPopupMonthYear:
        s.previewPopupMonthYear === monthYear ? null : s.previewPopupMonthYear,
    }));
    await getDatabase().markMonthlyReportSeen(monthYear, true);
  },

  triggerPreviewMonthlyReportPopup: (monthYear) => {
    set({ previewPopupMonthYear: monthYear });
  },

  // ==========================================================================
  // Sync
  // ==========================================================================

  triggerSync: async (options?: {
    fullPull?: boolean;
    guestConflictResolution?: 'merge' | 'use_cloud';
  }) => {
    if (!isCloudSyncAllowedForUser()) return;

    // If a sync is already in flight, wait for it instead of returning early.
    // Callers like sign-in / onboarding rely on `await triggerSync({ fullPull: true })`
    // actually finishing before checking whether cloud data was pulled.
    if (activeSyncPromise) {
      const inFlightWasFullPull = activeSyncWasFullPull;
      await activeSyncPromise;
      if (!options?.fullPull || inFlightWasFullPull) {
        return;
      }
    }

    const state = get();
    if (state.syncStatus.isSyncing) return;

    const run = (async () => {
      set((s) => ({
        syncStatus: {
          ...s.syncStatus,
          isSyncing: true,
          lastError: null,
        },
      }));

      try {
        const db = getDatabase();
        const result = await runSyncCycle({
          db,
          lastSyncedAt: state.settings.lastSyncedAt,
          ownerId: state.settings.syncOwnerId,
          syncEpoch: state.settings.syncEpoch,
          bindOwner: (syncOwnerId) => get().updateSettings({ syncOwnerId }),
          fullPull: options?.fullPull,
          guestConflictResolution: options?.guestConflictResolution,
        });

        const needsRefresh =
          result.pulled > 0 ||
          result.removed > 0 ||
          result.remoteResetDetected ||
          Boolean(options?.fullPull);

        if (needsRefresh) {
          const refreshed = await db.loadActiveSnapshot();
          set({
            accounts: refreshed.accounts,
            categories: refreshed.categories,
            transactions: refreshed.transactions,
            budgets: refreshed.budgets,
            savingsGoals: refreshed.savingsGoals,
            goalContributions: refreshed.goalContributions,
            vehicles: refreshed.vehicles,
            recurringRules: refreshed.recurringRules,
            recurringOccurrences: refreshed.recurringOccurrences,
            exchangeRates: refreshed.exchangeRates,
            monthlyReports: refreshed.monthlyReports,
            settings: refreshed.settings,
            ...(result.remoteResetDetected ? { undoToast: null, previewPopupMonthYear: null } : {}),
          });
          void get().syncMonthlyReports();
        }

        const settingsPatch: Partial<AppSettings> = {};
        if (result.syncedAt && result.syncedAt !== get().settings.lastSyncedAt) {
          settingsPatch.lastSyncedAt = result.syncedAt;
        }
        if (result.syncEpoch != null && result.syncEpoch !== get().settings.syncEpoch) {
          settingsPatch.syncEpoch = result.syncEpoch;
        }
        if (
          result.remoteBaseCurrency &&
          result.remoteBaseCurrency.toUpperCase() !== get().settings.baseCurrency.toUpperCase()
        ) {
          settingsPatch.baseCurrency = result.remoteBaseCurrency.toUpperCase();
          settingsPatch.lastUsedCurrency = result.remoteBaseCurrency.toUpperCase();
        }
        if (result.remoteResetDetected && result.remoteLedgerEmpty) {
          settingsPatch.hasCompletedOnboarding = false;
        }
        if (Object.keys(settingsPatch).length > 0) {
          await get().updateSettings(settingsPatch);
        }

        set((s) => ({
          syncStatus: {
            isConfigured: result.isConfigured,
            isSyncing: false,
            pendingCount: result.pendingCount,
            lastSyncedAt: result.syncedAt ?? s.syncStatus.lastSyncedAt,
            lastError: result.error,
            userEmail: result.userEmail ?? s.syncStatus.userEmail,
          },
        }));
      } catch (error) {
        set((s) => ({
          syncStatus: {
            ...s.syncStatus,
            isSyncing: false,
            lastError: error instanceof Error ? error.message : 'Could not synchronize this ledger.',
          },
        }));
      }
    })();

    activeSyncWasFullPull = Boolean(options?.fullPull);
    activeSyncPromise = run;
    try {
      await run;
    } finally {
      if (activeSyncPromise === run) {
        activeSyncPromise = null;
        activeSyncWasFullPull = false;
      }
    }
  },
}));

let activeSyncPromise: Promise<void> | null = null;
let activeSyncWasFullPull = false;

// Upload after local commits, coalescing bursts. No polling while idle.
// Writes arriving during a sync get one follow-up, failures wait for another
// save, session restore, reconnect or explicit retry.
let uploadTimer: ReturnType<typeof setTimeout> | undefined;
let syncRequested = false;
useFinanceStore.subscribe((state, previous) => {
  const status = state.syncStatus;
  if (!state.isHydrated || !state.settings.cloudSyncEnabled ||
      !status.isConfigured || !status.userEmail) {
    clearTimeout(uploadTimer);
    syncRequested = false;
    return;
  }
  if (status.isSyncing && !previous.syncStatus.isSyncing) {
    clearTimeout(uploadTimer);
    syncRequested = false;
    return;
  }
  const restored = !previous.isHydrated || !previous.syncStatus.userEmail;
  const committed = status.pendingCount > previous.syncStatus.pendingCount &&
    !(previous.syncStatus.isSyncing && !status.isSyncing);
  if (restored || committed) syncRequested = true;
  if (!syncRequested) return;
  clearTimeout(uploadTimer);
  if (status.isSyncing) return;
  uploadTimer = setTimeout(() => {
    syncRequested = false;
    const current = useFinanceStore.getState();
    if (current.settings.cloudSyncEnabled && current.syncStatus.userEmail) {
      void current.triggerSync();
    }
  }, 1200);
});
