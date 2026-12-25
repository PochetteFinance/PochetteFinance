import { create } from 'zustand';
import {
  DEFAULT_EDITOR_PERMISSIONS,
  DEFAULT_OWNER_PERMISSIONS,
  DEFAULT_WORKSPACE_MEMBER_PREFS,
  PERSONAL_WORKSPACE_ID,
  WORKSPACE_TYPE_META,
  type ExpenseSettlement,
  type ExpenseSplit,
  type SplitMethod,
  type Workspace,
  type WorkspaceAccessCapabilities,
  type WorkspaceActivity,
  type WorkspaceActivityAction,
  type WorkspaceInvitation,
  type WorkspaceInvitationPreview,
  type WorkspaceMember,
  type WorkspaceMemberPreferences,
  type WorkspacePermissions,
  type WorkspaceRole,
  type WorkspaceType,
} from '@/types/workspaces';
import type { CreateAccountInput } from '@/types/store';
import { getEffectivePlanTier, PlanLimitError } from '@/membership/access';
import {
  canOwnerCreateSharedWorkspace,
  computeInitials,
  evaluateWorkspaceAccess,
  normalizePermissionsForRole,
} from '@/workspaces/permissions';
import {
  buildDefaultPersonalWorkspace,
  loadSharedWorkspaceBundle,
  loadWorkspaceMetadata,
  purgeSharedWorkspaceLocalData,
  saveSharedWorkspaceBundle,
  saveWorkspaceMetadata,
} from '@/db/workspaceDb';
import {
  evictSharedWorkspaceRepository,
  getPersonalDatabase,
  getWorkspaceDatabase,
  setActiveWorkspaceDatabase,
} from '@/db/database';
import {
  acceptRemoteWorkspaceInvitation,
  buildWorkspaceInviteUrl,
  createRemoteSharedWorkspace,
  createRemoteWorkspaceInvitation,
  fetchRemoteWorkspaces,
  invokeWorkspaceRpc,
  previewRemoteWorkspaceInvitation,
  pushSharedSplitsAndSettlements,
  subscribeToSharedWorkspaceRealtime,
} from '@/services/workspaces/workspaceSync';
import {
  buildExpenseSplit,
  reconcileSplitToTransactionAmount,
  type SplitParticipantInput,
} from '@/services/workspaces/splittingEngine';
import { registerWorkspaceAccessResolver } from '@/workspaces/guardRegistry';
import { useFinanceStore } from './useFinanceStore';
import { generateId } from '@/utils/id';

export interface CreateSharedWorkspaceInput {
  name: string;
  type: Exclude<WorkspaceType, 'personal'>;
  icon?: string;
  baseCurrency?: string;
  description?: string | null;
  initialAccount?: CreateAccountInput | null;
}

export interface WorkspaceStoreState {
  isHydrated: boolean;
  isSyncing: boolean;
  activeWorkspaceId: string;
  workspaces: Workspace[];
  membersByWorkspace: Record<string, WorkspaceMember[]>;
  invitationsByWorkspace: Record<string, WorkspaceInvitation[]>;
  activityByWorkspace: Record<string, WorkspaceActivity[]>;
  splitsByWorkspace: Record<string, ExpenseSplit[]>;
  settlementsByWorkspace: Record<string, ExpenseSettlement[]>;
  preferencesByWorkspace: Record<string, WorkspaceMemberPreferences>;
  pendingInviteToken: string | null;
  revocationNotice: string | null;
  lastError: string | null;

  hydrateWorkspaces: (opts?: { userId?: string | null; userEmail?: string | null; userName?: string | null }) => Promise<void>;
  refreshRemoteWorkspaces: () => Promise<void>;
  switchWorkspace: (workspaceId: string) => Promise<void>;

  getActiveWorkspace: () => Workspace;
  getWorkspaceAccess: (workspaceId: string, currentUserId?: string | null) => WorkspaceAccessCapabilities;
  getActiveWorkspaceAccess: () => WorkspaceAccessCapabilities;

  createSharedWorkspace: (input: CreateSharedWorkspaceInput) => Promise<Workspace>;
  updateWorkspace: (
    workspaceId: string,
    patch: Partial<Pick<Workspace, 'name' | 'description' | 'icon' | 'accentColor' | 'baseCurrency' | 'type'>>,
  ) => Promise<void>;
  archiveWorkspace: (workspaceId: string, archived: boolean) => Promise<void>;
  deleteWorkspace: (workspaceId: string) => Promise<void>;

  // Invitations & Membership
  setPendingInviteToken: (token: string | null) => void;
  createInvitation: (params: {
    workspaceId: string;
    invitedEmail?: string | null;
    role?: Exclude<WorkspaceRole, 'owner'>;
    permissions?: Partial<WorkspacePermissions>;
    expiresHours?: number;
  }) => Promise<WorkspaceInvitation>;
  previewInvitation: (rawToken: string) => Promise<{ ok: boolean; preview?: WorkspaceInvitationPreview; error?: string }>;
  acceptInvitation: (rawToken: string) => Promise<{ ok: boolean; code: string; message: string; workspaceId?: string }>;
  revokeInvitation: (workspaceId: string, invitationId: string) => Promise<void>;

  updateMemberPermissions: (
    workspaceId: string,
    memberUserId: string,
    role: Exclude<WorkspaceRole, 'owner'>,
    permissions?: Partial<WorkspacePermissions>,
  ) => Promise<void>;
  removeMember: (workspaceId: string, memberUserId: string) => Promise<void>;
  leaveWorkspace: (workspaceId: string) => Promise<void>;
  transferOwnership: (workspaceId: string, newOwnerUserId: string) => Promise<void>;
  selectActivePlusWorkspace: (workspaceId: string) => Promise<void>;
  handleWorkspaceRevoked: (workspaceId: string, reason?: string) => Promise<void>;
  dismissRevocationNotice: () => void;

  // Expense Splitting & Settlements
  upsertExpenseSplit: (params: {
    workspaceId?: string;
    splitId?: string;
    transactionId: string;
    paidByUserId: string;
    paidByName: string;
    payers?: { userId: string; displayName: string; paidAmountMinor: number }[];
    method: SplitMethod;
    totalAmountMinor: number;
    currencyCode: string;
    exchangeRateToBase?: number | null;
    notes?: string | null;
    participants: readonly SplitParticipantInput[];
  }) => Promise<ExpenseSplit>;
  deleteExpenseSplit: (workspaceId: string, splitId: string) => Promise<void>;
  reconcileSplitOnTransactionEdit: (transactionId: string, nextAmountMinor: number) => Promise<void>;
  recordSettlement: (params: {
    workspaceId?: string;
    fromUserId: string;
    fromName: string;
    toUserId: string;
    toName: string;
    amountMinor: number;
    currencyCode: string;
    exchangeRateToBase?: number | null;
    note?: string | null;
    linkedTransactionId?: string | null;
  }) => Promise<ExpenseSettlement>;
  deleteSettlement: (workspaceId: string, settlementId: string) => Promise<void>;

  // Personal -> Shared explicit contribution (never leaks private source account)
  recordPersonalToSharedContribution: (params: {
    sharedWorkspaceId: string;
    personalAccountId: string;
    sharedAccountId: string;
    amountMinor: number;
    currencyCode: string;
    note?: string | null;
  }) => Promise<{ personalTxId: string; sharedTxId: string }>;

  // Preferences, Activity & Export
  updateMemberPreferences: (
    workspaceId: string,
    patch: Partial<Omit<WorkspaceMemberPreferences, 'workspaceId' | 'userId' | 'updatedAt'>>,
  ) => Promise<void>;
  logActivity: (params: {
    workspaceId: string;
    actionType: WorkspaceActivityAction;
    summary: string;
    entityType?: string | null;
    entityId?: string | null;
    metadataJson?: string | null;
  }) => Promise<void>;
  exportSharedWorkspaceData: (workspaceId: string) => Promise<{ json: string; csv: string }>;
}

let activeRealtimeUnsub: (() => void) | null = null;

function getCurrentActor(): { userId: string; displayName: string; email: string | null } {
  const finance = useFinanceStore.getState();
  const email = finance.syncStatus.userEmail;
  const userId = finance.settings.syncOwnerId || email || 'local';
  const displayName = email ? email.split('@')[0] : 'You';
  return { userId, displayName, email };
}

function persistMetaFromState(state: WorkspaceStoreState): Promise<void> {
  return saveWorkspaceMetadata({
    workspaces: state.workspaces,
    membersByWorkspace: state.membersByWorkspace,
    invitationsByWorkspace: state.invitationsByWorkspace,
    activityByWorkspace: state.activityByWorkspace,
    preferencesByWorkspace: state.preferencesByWorkspace,
  });
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => ({
  isHydrated: false,
  isSyncing: false,
  activeWorkspaceId: PERSONAL_WORKSPACE_ID,
  workspaces: [buildDefaultPersonalWorkspace()],
  membersByWorkspace: {},
  invitationsByWorkspace: {},
  activityByWorkspace: {},
  splitsByWorkspace: {},
  settlementsByWorkspace: {},
  preferencesByWorkspace: {},
  pendingInviteToken: null,
  revocationNotice: null,
  lastError: null,

  hydrateWorkspaces: async (opts) => {
    const finance = useFinanceStore.getState();
    const ownerUserId = opts?.userId ?? finance.settings.syncOwnerId ?? null;
    const baseCurrency = finance.settings.baseCurrency || 'USD';

    const meta = await loadWorkspaceMetadata({ ownerUserId, baseCurrency });
    const savedActiveId = finance.settings.activeWorkspaceId ?? PERSONAL_WORKSPACE_ID;
    const validActiveId = meta.workspaces.some((w) => w.id === savedActiveId && !w.deletedAt)
      ? savedActiveId
      : PERSONAL_WORKSPACE_ID;

    // Load splits/settlements for any cached shared workspaces
    const splitsByWorkspace: Record<string, ExpenseSplit[]> = {};
    const settlementsByWorkspace: Record<string, ExpenseSettlement[]> = {};
    for (const ws of meta.workspaces) {
      if (!ws.isPersonal && !ws.deletedAt) {
        const bundle = await loadSharedWorkspaceBundle(ws.id, ws.baseCurrency);
        splitsByWorkspace[ws.id] = bundle.splits.filter((s) => !s.deletedAt);
        settlementsByWorkspace[ws.id] = bundle.settlements.filter((s) => !s.deletedAt);
      }
    }

    set({
      isHydrated: true,
      workspaces: meta.workspaces,
      membersByWorkspace: meta.membersByWorkspace,
      invitationsByWorkspace: meta.invitationsByWorkspace,
      activityByWorkspace: meta.activityByWorkspace,
      preferencesByWorkspace: meta.preferencesByWorkspace,
      splitsByWorkspace,
      settlementsByWorkspace,
      activeWorkspaceId: validActiveId,
    });

    if (validActiveId !== PERSONAL_WORKSPACE_ID) {
      await get().switchWorkspace(validActiveId);
    }

    void get().refreshRemoteWorkspaces();
  },

  refreshRemoteWorkspaces: async () => {
    set({ isSyncing: true, lastError: null });
    try {
      const res = await fetchRemoteWorkspaces();
      if (!res.ok || !res.cloudAvailable) {
        set({ isSyncing: false });
        return;
      }

      const prev = get();
      const actor = getCurrentActor();
      const personalLocal =
        prev.workspaces.find((w) => w.isPersonal) ??
        buildDefaultPersonalWorkspace({ ownerUserId: actor.userId });

      // Keep local 'personal' ID as the canonical local personal workspace while merging remote shared workspaces
      const remoteShared = res.workspaces.filter((w) => !w.isPersonal && !w.deletedAt);
      const localOnlyShared = prev.workspaces.filter(
        (w) =>
          !w.isPersonal &&
          !w.deletedAt &&
          w.id.startsWith('local_ws_') &&
          !remoteShared.some((r) => r.id === w.id),
      );

      // Detect if the user was revoked from a previously synced shared workspace
      const remoteSharedIds = new Set(remoteShared.map((w) => w.id));
      for (const existing of prev.workspaces) {
        if (!existing.isPersonal && !existing.id.startsWith('local_ws_') && !remoteSharedIds.has(existing.id)) {
          await get().handleWorkspaceRevoked(
            existing.id,
            `Your access to "${existing.name}" was revoked. Its cached data has been removed from this device while your personal Pochette remains untouched.`,
          );
        }
      }

      const mergedWorkspaces = [personalLocal, ...remoteShared, ...localOnlyShared];
      const mergedMembers = { ...prev.membersByWorkspace, ...res.membersByWorkspace };
      const mergedInvites = { ...prev.invitationsByWorkspace, ...res.invitationsByWorkspace };
      const mergedActivity = { ...prev.activityByWorkspace, ...res.activityByWorkspace };

      set({
        isSyncing: false,
        workspaces: mergedWorkspaces,
        membersByWorkspace: mergedMembers,
        invitationsByWorkspace: mergedInvites,
        activityByWorkspace: mergedActivity,
      });

      await persistMetaFromState(get());
    } catch (err) {
      set({
        isSyncing: false,
        lastError: err instanceof Error ? err.message : 'Unable to sync workspaces.',
      });
    }
  },

  switchWorkspace: async (workspaceId) => {
    const state = get();
    const target = state.workspaces.find((w) => w.id === workspaceId && !w.deletedAt);
    const resolvedId = target ? target.id : PERSONAL_WORKSPACE_ID;
    const resolvedBaseCurrency = target?.baseCurrency ?? 'USD';

    // Unsubscribe previous shared realtime listener to avoid duplicate subscriptions
    if (activeRealtimeUnsub) {
      activeRealtimeUnsub();
      activeRealtimeUnsub = null;
    }

    // Switch underlying database repository cleanly
    const repo = setActiveWorkspaceDatabase(resolvedId, resolvedBaseCurrency);
    await repo.init();

    // Load splits & settlements if shared
    if (resolvedId !== PERSONAL_WORKSPACE_ID) {
      const bundle = await loadSharedWorkspaceBundle(resolvedId, resolvedBaseCurrency);
      set((s) => ({
        activeWorkspaceId: resolvedId,
        splitsByWorkspace: {
          ...s.splitsByWorkspace,
          [resolvedId]: bundle.splits.filter((x) => !x.deletedAt),
        },
        settlementsByWorkspace: {
          ...s.settlementsByWorkspace,
          [resolvedId]: bundle.settlements.filter((x) => !x.deletedAt),
        },
      }));

      // Subscribe to live Realtime updates for this shared workspace
      const actor = getCurrentActor();
      if (!resolvedId.startsWith('local_ws_') && actor.userId !== 'local') {
        activeRealtimeUnsub = subscribeToSharedWorkspaceRealtime({
          workspaceId: resolvedId,
          userId: actor.userId,
          onDataChanged: () => {
            void get().refreshRemoteWorkspaces();
          },
          onMembershipRevoked: () => {
            void get().handleWorkspaceRevoked(
              resolvedId,
              `You were removed from "${target?.name ?? 'this shared Pochette'}". Local cached copies have been cleared.`,
            );
          },
        });
      }
    } else {
      set({ activeWorkspaceId: PERSONAL_WORKSPACE_ID });
    }

    // Swap active slices inside useFinanceStore cleanly without touching personal storage
    await useFinanceStore.getState().switchActiveWorkspace(resolvedId, resolvedBaseCurrency);
  },

  getActiveWorkspace: () => {
    const state = get();
    return (
      state.workspaces.find((w) => w.id === state.activeWorkspaceId && !w.deletedAt) ??
      state.workspaces.find((w) => w.isPersonal && !w.deletedAt) ??
      buildDefaultPersonalWorkspace()
    );
  },

  getWorkspaceAccess: (workspaceId, currentUserId) => {
    const state = get();
    const ws = state.workspaces.find((w) => w.id === workspaceId && !w.deletedAt) ?? null;
    const actor = getCurrentActor();
    const uid = currentUserId ?? actor.userId;
    const members = (state.membersByWorkspace[workspaceId] ?? []).filter((m) => !m.removedAt);
    const membership = members.find((m) => m.userId === uid) ?? null;

    const isOwner = Boolean(ws && (ws.isPersonal || ws.ownerUserId === uid || membership?.role === 'owner'));
    const ownerTier = isOwner ? getEffectivePlanTier() : (ws?.ownerTier ?? 'plus');
    const ownedActiveSharedCount = state.workspaces.filter(
      (w) =>
        !w.isPersonal &&
        !w.deletedAt &&
        w.status !== 'archived' &&
        (w.ownerUserId === (ws?.ownerUserId ?? uid)),
    ).length;

    return evaluateWorkspaceAccess({
      workspace: ws,
      membership,
      currentUserId: uid,
      ownerEffectiveTier: ownerTier,
      activeMemberCount: Math.max(1, members.length || ws?.memberCount || 1),
      ownedActiveSharedCount,
    });
  },

  getActiveWorkspaceAccess: () => {
    return get().getWorkspaceAccess(get().activeWorkspaceId);
  },

  createSharedWorkspace: async (input) => {
    const state = get();
    const actor = getCurrentActor();
    const ownerTier = getEffectivePlanTier();
    const ownedSharedCount = state.workspaces.filter(
      (w) =>
        !w.isPersonal &&
        !w.deletedAt &&
        w.status !== 'archived' &&
        (w.ownerUserId === actor.userId || w.ownerUserId === 'local'),
    ).length;

    const check = canOwnerCreateSharedWorkspace({
      ownerTier,
      currentOwnedSharedCount: ownedSharedCount,
    });
    if (!check.allowed) {
      throw new PlanLimitError(
        check.reason ?? 'Upgrade required to create a shared Pochette.',
        'shared_pochettes',
        check.requiredTier,
        check.maxAllowed,
      );
    }

    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Enter a name for your shared Pochette.');
    }

    const typeMeta = WORKSPACE_TYPE_META[input.type];
    const icon = input.icon || typeMeta.icon;
    const baseCurrency = (input.baseCurrency || useFinanceStore.getState().settings.baseCurrency || 'USD').toUpperCase();

    // Try server RPC first when signed in & configured; fall back cleanly to local-first workspace when offline/unconfigured
    const remote = await createRemoteSharedWorkspace({
      name: cleanName,
      type: input.type,
      icon,
      baseCurrency,
      description: input.description ?? null,
    });

    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }

    const nowIso = new Date().toISOString();
    const workspace: Workspace = remote.workspace ?? {
      id: `local_ws_${generateId()}`,
      name: cleanName,
      description: input.description?.trim() || null,
      type: input.type,
      icon,
      accentColor: null,
      ownerUserId: actor.userId,
      baseCurrency,
      isPersonal: false,
      status: 'active',
      restrictedReason: null,
      ownerTier,
      isPlusSelected: ownedSharedCount === 0,
      memberCount: 1,
      lastSyncedAt: null,
      syncEpoch: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    // Ensure ownerTier reflects current verified tier
    workspace.ownerTier = ownerTier;

    const ownerMember: WorkspaceMember = {
      id: `member_${workspace.id}_${actor.userId}`,
      workspaceId: workspace.id,
      userId: actor.userId,
      displayName: actor.displayName,
      email: actor.email,
      avatarInitials: computeInitials(actor.displayName, actor.email),
      role: 'owner',
      permissions: { ...DEFAULT_OWNER_PERMISSIONS },
      joinedAt: nowIso,
      removedAt: null,
      updatedAt: nowIso,
    };

    const initActivity: WorkspaceActivity = {
      id: generateId(),
      workspaceId: workspace.id,
      actorUserId: actor.userId,
      actorName: actor.displayName,
      actionType: 'workspace_created',
      entityType: 'workspace',
      entityId: workspace.id,
      summary: `Created ${workspace.name}`,
      metadataJson: null,
      createdAt: nowIso,
    };

    set((s) => ({
      workspaces: [...s.workspaces, workspace],
      membersByWorkspace: {
        ...s.membersByWorkspace,
        [workspace.id]: [ownerMember],
      },
      activityByWorkspace: {
        ...s.activityByWorkspace,
        [workspace.id]: [initActivity],
      },
      splitsByWorkspace: {
        ...s.splitsByWorkspace,
        [workspace.id]: [],
      },
      settlementsByWorkspace: {
        ...s.settlementsByWorkspace,
        [workspace.id]: [],
      },
      preferencesByWorkspace: {
        ...s.preferencesByWorkspace,
        [workspace.id]: {
          workspaceId: workspace.id,
          userId: actor.userId,
          ...DEFAULT_WORKSPACE_MEMBER_PREFS,
          updatedAt: nowIso,
        },
      },
    }));

    await persistMetaFromState(get());

    // Switch into the new shared workspace and optionally seed starter account
    await get().switchWorkspace(workspace.id);
    if (input.initialAccount) {
      await useFinanceStore.getState().addAccount(input.initialAccount);
    }

    return workspace;
  },

  updateWorkspace: async (workspaceId, patch) => {
    const access = get().getWorkspaceAccess(workspaceId);
    if (access.role !== 'owner' || access.isReadOnly) {
      throw new Error('Only the workspace owner can update workspace settings.');
    }

    const nowIso = new Date().toISOString();
    set((s) => ({
      workspaces: s.workspaces.map((w) =>
        w.id === workspaceId
          ? {
              ...w,
              ...patch,
              name: patch.name !== undefined ? patch.name.trim() || w.name : w.name,
              updatedAt: nowIso,
              version: w.version + 1,
            }
          : w,
      ),
    }));
    await persistMetaFromState(get());

    if (patch.baseCurrency && get().activeWorkspaceId === workspaceId) {
      await useFinanceStore.getState().updateSettings({ baseCurrency: patch.baseCurrency });
    }

    await get().logActivity({
      workspaceId,
      actionType: 'workspace_updated',
      summary: 'Updated workspace settings',
    });
  },

  archiveWorkspace: async (workspaceId, archived) => {
    const access = get().getWorkspaceAccess(workspaceId);
    if (access.role !== 'owner') {
      throw new Error('Only the workspace owner can archive this workspace.');
    }
    const nowIso = new Date().toISOString();
    set((s) => ({
      workspaces: s.workspaces.map((w) =>
        w.id === workspaceId
          ? {
              ...w,
              status: archived ? 'archived' : 'active',
              restrictedReason: archived ? 'archived' : null,
              updatedAt: nowIso,
              version: w.version + 1,
            }
          : w,
      ),
    }));
    await persistMetaFromState(get());
    await get().logActivity({
      workspaceId,
      actionType: 'workspace_archived',
      summary: archived ? 'Archived this workspace' : 'Restored this workspace',
    });
  },

  deleteWorkspace: async (workspaceId) => {
    if (workspaceId === PERSONAL_WORKSPACE_ID) {
      throw new Error('Your personal Pochette cannot be deleted.');
    }
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canDeleteWorkspace) {
      throw new Error('Only the workspace owner can delete this shared Pochette.');
    }

    const wasActive = get().activeWorkspaceId === workspaceId;
    if (wasActive) {
      await get().switchWorkspace(PERSONAL_WORKSPACE_ID);
    }

    evictSharedWorkspaceRepository(workspaceId);
    await purgeSharedWorkspaceLocalData(workspaceId);

    set((s) => ({
      workspaces: s.workspaces.filter((w) => w.id !== workspaceId),
    }));
    await persistMetaFromState(get());
  },

  setPendingInviteToken: (token) => set({ pendingInviteToken: token }),

  createInvitation: async ({ workspaceId, invitedEmail, role = 'editor', permissions, expiresHours = 168 }) => {
    const ws = get().workspaces.find((w) => w.id === workspaceId);
    const access = get().getWorkspaceAccess(workspaceId);
    if (!ws || ws.isPersonal) {
      throw new Error('Invitations are only available for shared Pochettes.');
    }
    if (!access.canInviteMembers) {
      throw new Error('You do not have permission to invite members or the member limit has been reached.');
    }

    const actor = getCurrentActor();
    const resolvedRole: Exclude<WorkspaceRole, 'owner'> =
      role === 'viewer' && !access.canConfigurePermissions ? 'editor' : role;
    const normalizedPerms = normalizePermissionsForRole(resolvedRole, permissions, ws.ownerTier);

    const remote = await createRemoteWorkspaceInvitation({
      workspaceId,
      workspaceName: ws.name,
      inviterName: actor.displayName,
      invitedEmail: invitedEmail?.trim().toLowerCase() || null,
      role: resolvedRole,
      permissions: normalizedPerms,
      expiresHours,
    });

    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }

    const nowIso = new Date().toISOString();
    const fallbackToken = `ws_${generateId().replace(/-/g, '')}`;
    const rawToken = remote.rawToken ?? fallbackToken;
    const inv: WorkspaceInvitation = {
      id: remote.invitationId ?? generateId(),
      workspaceId,
      workspaceName: ws.name,
      workspaceType: ws.type,
      workspaceIcon: ws.icon,
      inviterUserId: actor.userId,
      inviterName: actor.displayName,
      invitedEmail: invitedEmail?.trim().toLowerCase() || null,
      role: resolvedRole,
      permissions: normalizedPerms,
      shareToken: rawToken,
      shareUrl: remote.shareUrl ?? buildWorkspaceInviteUrl(rawToken),
      status: 'pending',
      expiresAt:
        remote.expiresAt ??
        new Date(Date.now() + expiresHours * 3600 * 1000).toISOString(),
      acceptedBy: null,
      acceptedAt: null,
      revokedAt: null,
      createdAt: nowIso,
    };

    set((s) => ({
      invitationsByWorkspace: {
        ...s.invitationsByWorkspace,
        [workspaceId]: [inv, ...(s.invitationsByWorkspace[workspaceId] ?? [])],
      },
    }));
    await persistMetaFromState(get());
    await get().logActivity({
      workspaceId,
      actionType: 'member_invited',
      entityType: 'invitation',
      entityId: inv.id,
      summary: inv.invitedEmail ? `Invited ${inv.invitedEmail}` : 'Created a shareable invite link',
    });

    return inv;
  },

  previewInvitation: async (rawToken) => {
    return previewRemoteWorkspaceInvitation(rawToken);
  },

  acceptInvitation: async (rawToken) => {
    const res = await acceptRemoteWorkspaceInvitation(rawToken);
    if (res.ok && res.workspaceId) {
      set({ pendingInviteToken: null });
      await get().refreshRemoteWorkspaces();
      await get().switchWorkspace(res.workspaceId);
    }
    return res;
  },

  revokeInvitation: async (workspaceId, invitationId) => {
    const remote = await invokeWorkspaceRpc('revoke_workspace_invitation', {
      p_invitation_id: invitationId,
    });
    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }
    const nowIso = new Date().toISOString();
    set((s) => ({
      invitationsByWorkspace: {
        ...s.invitationsByWorkspace,
        [workspaceId]: (s.invitationsByWorkspace[workspaceId] ?? []).map((inv) =>
          inv.id === invitationId ? { ...inv, status: 'revoked', revokedAt: nowIso } : inv,
        ),
      },
    }));
    await persistMetaFromState(get());
    await get().logActivity({
      workspaceId,
      actionType: 'invitation_revoked',
      entityType: 'invitation',
      entityId: invitationId,
      summary: 'Revoked a pending invitation',
    });
  },

  updateMemberPermissions: async (workspaceId, memberUserId, role, permissions) => {
    const ws = get().workspaces.find((w) => w.id === workspaceId);
    const access = get().getWorkspaceAccess(workspaceId);
    if (!ws || !access.canConfigurePermissions) {
      throw new PlanLimitError(
        'Pochette Pro is required to customize roles and granular member permissions.',
        'shared_advanced_permissions',
        'pro',
      );
    }
    const normalized = normalizePermissionsForRole(role, permissions, 'pro');
    const remote = await invokeWorkspaceRpc('update_workspace_member_permissions', {
      p_workspace_id: workspaceId,
      p_member_user_id: memberUserId,
      p_role: role,
      p_permissions_json: normalized,
    });
    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }

    const nowIso = new Date().toISOString();
    set((s) => ({
      membersByWorkspace: {
        ...s.membersByWorkspace,
        [workspaceId]: (s.membersByWorkspace[workspaceId] ?? []).map((m) =>
          m.userId === memberUserId
            ? { ...m, role, permissions: normalized, updatedAt: nowIso }
            : m,
        ),
      },
    }));
    await persistMetaFromState(get());
    await get().logActivity({
      workspaceId,
      actionType: 'permissions_updated',
      summary: `Updated member permissions (${role})`,
    });
  },

  removeMember: async (workspaceId, memberUserId) => {
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canManageMembers) {
      throw new Error('Only the workspace owner can remove members.');
    }
    const remote = await invokeWorkspaceRpc('remove_workspace_member', {
      p_workspace_id: workspaceId,
      p_member_user_id: memberUserId,
    });
    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }

    const nowIso = new Date().toISOString();
    const targetMember = (get().membersByWorkspace[workspaceId] ?? []).find(
      (m) => m.userId === memberUserId,
    );
    set((s) => {
      const updatedMembers = (s.membersByWorkspace[workspaceId] ?? []).map((m) =>
        m.userId === memberUserId ? { ...m, removedAt: nowIso, updatedAt: nowIso } : m,
      );
      const activeCount = updatedMembers.filter((m) => !m.removedAt).length;
      return {
        membersByWorkspace: {
          ...s.membersByWorkspace,
          [workspaceId]: updatedMembers,
        },
        workspaces: s.workspaces.map((w) =>
          w.id === workspaceId ? { ...w, memberCount: Math.max(1, activeCount), updatedAt: nowIso } : w,
        ),
      };
    });
    await persistMetaFromState(get());
    await get().logActivity({
      workspaceId,
      actionType: 'member_removed',
      summary: `Removed ${targetMember?.displayName ?? 'a member'} from the workspace`,
    });
  },

  leaveWorkspace: async (workspaceId) => {
    if (workspaceId === PERSONAL_WORKSPACE_ID) {
      throw new Error('Cannot leave your personal Pochette.');
    }
    const access = get().getWorkspaceAccess(workspaceId);
    if (access.role === 'owner') {
      throw new Error('Transfer ownership or archive/delete this workspace before leaving.');
    }
    const remote = await invokeWorkspaceRpc('leave_workspace', { p_workspace_id: workspaceId });
    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }

    if (get().activeWorkspaceId === workspaceId) {
      await get().switchWorkspace(PERSONAL_WORKSPACE_ID);
    }
    evictSharedWorkspaceRepository(workspaceId);
    await purgeSharedWorkspaceLocalData(workspaceId);
    set((s) => ({
      workspaces: s.workspaces.filter((w) => w.id !== workspaceId),
    }));
    await persistMetaFromState(get());
  },

  transferOwnership: async (workspaceId, newOwnerUserId) => {
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canTransferOwnership) {
      throw new Error('Only the current owner can transfer ownership.');
    }
    const remote = await invokeWorkspaceRpc('transfer_workspace_ownership', {
      p_workspace_id: workspaceId,
      p_new_owner_user_id: newOwnerUserId,
    });
    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }

    const nowIso = new Date().toISOString();
    const actor = getCurrentActor();
    const targetMember = (get().membersByWorkspace[workspaceId] ?? []).find(
      (m) => m.userId === newOwnerUserId,
    );
    set((s) => ({
      workspaces: s.workspaces.map((w) =>
        w.id === workspaceId ? { ...w, ownerUserId: newOwnerUserId, updatedAt: nowIso } : w,
      ),
      membersByWorkspace: {
        ...s.membersByWorkspace,
        [workspaceId]: (s.membersByWorkspace[workspaceId] ?? []).map((m) => {
          if (m.userId === newOwnerUserId) {
            return { ...m, role: 'owner', permissions: { ...DEFAULT_OWNER_PERMISSIONS }, updatedAt: nowIso };
          }
          if (m.userId === actor.userId) {
            return { ...m, role: 'editor', permissions: { ...DEFAULT_EDITOR_PERMISSIONS }, updatedAt: nowIso };
          }
          return m;
        }),
      },
    }));
    await persistMetaFromState(get());
    await get().logActivity({
      workspaceId,
      actionType: 'ownership_transferred',
      summary: `Transferred ownership to ${targetMember?.displayName ?? 'member'}`,
    });
  },

  selectActivePlusWorkspace: async (workspaceId) => {
    const remote = await invokeWorkspaceRpc('select_active_plus_workspace', {
      p_workspace_id: workspaceId,
    });
    if (!remote.ok && !remote.offline && remote.error) {
      throw new Error(remote.error);
    }
    const actor = getCurrentActor();
    set((s) => ({
      workspaces: s.workspaces.map((w) =>
        !w.isPersonal && (w.ownerUserId === actor.userId || w.ownerUserId === 'local')
          ? {
              ...w,
              isPlusSelected: w.id === workspaceId,
              status: w.id === workspaceId ? 'active' : 'read_only',
              restrictedReason: w.id === workspaceId ? null : 'owner_downgraded_plus_limit',
            }
          : w,
      ),
    }));
    await persistMetaFromState(get());
  },

  handleWorkspaceRevoked: async (workspaceId, reason) => {
    if (workspaceId === PERSONAL_WORKSPACE_ID) return;
    if (get().activeWorkspaceId === workspaceId) {
      await get().switchWorkspace(PERSONAL_WORKSPACE_ID);
    }
    evictSharedWorkspaceRepository(workspaceId);
    await purgeSharedWorkspaceLocalData(workspaceId);

    set((s) => ({
      workspaces: s.workspaces.filter((w) => w.id !== workspaceId),
      revocationNotice:
        reason ??
        'Your access to a shared Pochette was removed. Its cached records were cleared from this device, and your personal Pochette is unaffected.',
    }));
    await persistMetaFromState(get());
  },

  dismissRevocationNotice: () => set({ revocationNotice: null }),

  upsertExpenseSplit: async (params) => {
    const workspaceId = params.workspaceId ?? get().activeWorkspaceId;
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canUseBasicSplitting) {
      throw new Error('Splitting is unavailable in this workspace.');
    }
    if (params.method !== 'equal' && !access.canUseAdvancedSplitting) {
      throw new PlanLimitError(
        'Custom amounts, percentages, and shares splitting require Pochette Pro on this workspace.',
        'shared_advanced_splitting',
        'pro',
      );
    }
    if (params.payers && params.payers.length > 1 && !access.canUseAdvancedSplitting) {
      throw new PlanLimitError(
        'Multiple payers require Pochette Pro on this workspace.',
        'shared_advanced_splitting',
        'pro',
      );
    }

    const actor = getCurrentActor();
    const existingList = get().splitsByWorkspace[workspaceId] ?? [];
    const existing = params.splitId
      ? existingList.find((s) => s.id === params.splitId)
      : existingList.find((s) => s.transactionId === params.transactionId && !s.deletedAt);

    const built = buildExpenseSplit({
      ...params,
      splitId: existing?.id ?? params.splitId,
      workspaceId,
      createdByUserId: existing?.createdByUserId ?? actor.userId,
    });
    const nextSplit: ExpenseSplit = existing
      ? { ...built, createdAt: existing.createdAt, version: existing.version + 1 }
      : built;

    const nextSplits = existing
      ? existingList.map((s) => (s.id === existing.id ? nextSplit : s))
      : [nextSplit, ...existingList];

    const ws = get().workspaces.find((w) => w.id === workspaceId);
    const bundle = await loadSharedWorkspaceBundle(workspaceId, ws?.baseCurrency ?? 'USD');
    await saveSharedWorkspaceBundle(workspaceId, {
      ...bundle,
      splits: nextSplits,
    });

    set((s) => ({
      splitsByWorkspace: {
        ...s.splitsByWorkspace,
        [workspaceId]: nextSplits.filter((x) => !x.deletedAt),
      },
    }));

    await get().logActivity({
      workspaceId,
      actionType: existing ? 'split_updated' : 'split_created',
      entityType: 'expense_split',
      entityId: nextSplit.id,
      summary: `${existing ? 'Updated' : 'Split'} expense (${nextSplit.method})`,
    });

    if (!workspaceId.startsWith('local_ws_')) {
      void pushSharedSplitsAndSettlements({
        workspaceId,
        splits: [nextSplit],
        settlements: [],
      }).then((res) => {
        if (res.revoked) {
          void get().handleWorkspaceRevoked(workspaceId);
        }
      });
    }

    return nextSplit;
  },

  deleteExpenseSplit: async (workspaceId, splitId) => {
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canWrite) throw new Error('Workspace is read-only.');
    const nowIso = new Date().toISOString();
    const ws = get().workspaces.find((w) => w.id === workspaceId);
    const bundle = await loadSharedWorkspaceBundle(workspaceId, ws?.baseCurrency ?? 'USD');
    const updated = bundle.splits.map((s) =>
      s.id === splitId ? { ...s, deletedAt: nowIso, updatedAt: nowIso, version: s.version + 1 } : s,
    );
    await saveSharedWorkspaceBundle(workspaceId, { ...bundle, splits: updated });
    set((s) => ({
      splitsByWorkspace: {
        ...s.splitsByWorkspace,
        [workspaceId]: updated.filter((x) => !x.deletedAt),
      },
    }));
  },

  recordSettlement: async (params) => {
    const workspaceId = params.workspaceId ?? get().activeWorkspaceId;
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canUseBasicSplitting) {
      throw new Error('Settlements are unavailable in this workspace.');
    }
    if (params.fromUserId === params.toUserId) {
      throw new Error('Payer and recipient must be different members.');
    }
    const amt = Math.round(params.amountMinor);
    if (amt <= 0) {
      throw new Error('Settlement amount must be greater than zero.');
    }

    const actor = getCurrentActor();
    const nowIso = new Date().toISOString();
    const settlement: ExpenseSettlement = {
      id: generateId(),
      workspaceId,
      fromUserId: params.fromUserId,
      fromName: params.fromName,
      toUserId: params.toUserId,
      toName: params.toName,
      amountMinor: amt,
      currencyCode: params.currencyCode.toUpperCase(),
      exchangeRateToBase: params.exchangeRateToBase ?? null,
      note: params.note?.trim() || null,
      settledAt: nowIso,
      linkedTransactionId: params.linkedTransactionId ?? null,
      createdByUserId: actor.userId,
      createdAt: nowIso,
      updatedAt: nowIso,
      version: 1,
      deletedAt: null,
    };

    const ws = get().workspaces.find((w) => w.id === workspaceId);
    const bundle = await loadSharedWorkspaceBundle(workspaceId, ws?.baseCurrency ?? 'USD');
    const nextSettlements = [settlement, ...bundle.settlements];
    await saveSharedWorkspaceBundle(workspaceId, { ...bundle, settlements: nextSettlements });

    set((s) => ({
      settlementsByWorkspace: {
        ...s.settlementsByWorkspace,
        [workspaceId]: nextSettlements.filter((x) => !x.deletedAt),
      },
    }));

    await get().logActivity({
      workspaceId,
      actionType: 'settlement_recorded',
      entityType: 'expense_settlement',
      entityId: settlement.id,
      summary: `${settlement.fromName} settled up with ${settlement.toName}`,
    });

    if (!workspaceId.startsWith('local_ws_')) {
      void pushSharedSplitsAndSettlements({
        workspaceId,
        splits: [],
        settlements: [settlement],
      }).then((res) => {
        if (res.revoked) {
          void get().handleWorkspaceRevoked(workspaceId);
        }
      });
    }

    return settlement;
  },

  deleteSettlement: async (workspaceId, settlementId) => {
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canWrite) throw new Error('Workspace is read-only.');
    const nowIso = new Date().toISOString();
    const ws = get().workspaces.find((w) => w.id === workspaceId);
    const bundle = await loadSharedWorkspaceBundle(workspaceId, ws?.baseCurrency ?? 'USD');
    const updated = bundle.settlements.map((st) =>
      st.id === settlementId ? { ...st, deletedAt: nowIso, updatedAt: nowIso, version: st.version + 1 } : st,
    );
    await saveSharedWorkspaceBundle(workspaceId, { ...bundle, settlements: updated });
    set((s) => ({
      settlementsByWorkspace: {
        ...s.settlementsByWorkspace,
        [workspaceId]: updated.filter((x) => !x.deletedAt),
      },
    }));
  },

  /**
   * Explicitly links a personal contribution into a shared workspace as TWO
   * atomic workspace-isolated transactions:
   *  1. Personal Pochette: expense from private source account -> "Shared contribution (<Workspace>)"
   *  2. Shared Pochette: income into shared account -> "Contribution from <Member>" (NEVER includes private source account ID/name!)
   */
  recordPersonalToSharedContribution: async (params) => {
    const { sharedWorkspaceId, personalAccountId, sharedAccountId, amountMinor, currencyCode, note } = params;
    const access = get().getWorkspaceAccess(sharedWorkspaceId);
    if (!access.canAddTransactions) {
      throw new Error('You do not have permission to contribute to this shared Pochette.');
    }
    const ws = get().workspaces.find((w) => w.id === sharedWorkspaceId);
    if (!ws || ws.isPersonal) {
      throw new Error('Target shared Pochette not found.');
    }

    const prevWsId = get().activeWorkspaceId;
    const actor = getCurrentActor();

    // 1. Record outflow in Personal Pochette
    await get().switchWorkspace(PERSONAL_WORKSPACE_ID);
    const personalTx = await useFinanceStore.getState().addTransaction({
      type: 'expense',
      amountMinor,
      currencyCode,
      accountId: personalAccountId,
      merchant: `Contribution to ${ws.name}`,
      notes: note?.trim() || null,
      isExcludedFromReports: false,
    });

    // 2. Record inflow in Shared Pochette (zero private account details!)
    await get().switchWorkspace(sharedWorkspaceId);
    const sharedTx = await useFinanceStore.getState().addTransaction({
      type: 'income',
      amountMinor,
      currencyCode,
      accountId: sharedAccountId,
      merchant: `Contribution from ${actor.displayName}`,
      notes: note?.trim() || null,
    });

    // Link IDs locally for personal reconciliation
    const personalRepo = getPersonalDatabase();
    const personalSnap = await personalRepo.loadFullSnapshot();
    const linkedPersonal = personalSnap.transactions.find((t) => t.id === personalTx.id);
    if (linkedPersonal) {
      linkedPersonal.linkedPersonalTransactionId = sharedTx.id;
    }

    // Restore caller's original active workspace if different
    if (prevWsId !== sharedWorkspaceId) {
      await get().switchWorkspace(prevWsId);
    }

    return { personalTxId: personalTx.id, sharedTxId: sharedTx.id };
  },

  updateMemberPreferences: async (workspaceId, patch) => {
    const actor = getCurrentActor();
    const nowIso = new Date().toISOString();
    const current = get().preferencesByWorkspace[workspaceId] ?? {
      workspaceId,
      userId: actor.userId,
      ...DEFAULT_WORKSPACE_MEMBER_PREFS,
      updatedAt: nowIso,
    };
    const next: WorkspaceMemberPreferences = {
      ...current,
      ...patch,
      updatedAt: nowIso,
    };
    set((s) => ({
      preferencesByWorkspace: {
        ...s.preferencesByWorkspace,
        [workspaceId]: next,
      },
    }));
    await persistMetaFromState(get());
  },

  logActivity: async ({ workspaceId, actionType, summary, entityType = null, entityId = null, metadataJson = null }) => {
    if (workspaceId === PERSONAL_WORKSPACE_ID) return;
    const actor = getCurrentActor();
    const item: WorkspaceActivity = {
      id: generateId(),
      workspaceId,
      actorUserId: actor.userId,
      actorName: actor.displayName,
      actionType,
      entityType,
      entityId,
      summary,
      metadataJson,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({
      activityByWorkspace: {
        ...s.activityByWorkspace,
        [workspaceId]: [item, ...(s.activityByWorkspace[workspaceId] ?? [])].slice(0, 150),
      },
    }));
    await persistMetaFromState(get());
  },

  exportSharedWorkspaceData: async (workspaceId) => {
    const access = get().getWorkspaceAccess(workspaceId);
    if (!access.canExportData) {
      throw new Error('You do not have permission to export data from this workspace.');
    }
    const ws = get().workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new Error('Workspace not found.');

    const repo = getWorkspaceDatabase(workspaceId, ws.baseCurrency);
    await repo.init();
    const snap = await repo.loadActiveSnapshot();
    const splits = get().splitsByWorkspace[workspaceId] ?? [];
    const settlements = get().settlementsByWorkspace[workspaceId] ?? [];

    const json = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        workspace: {
          id: ws.id,
          name: ws.name,
          type: ws.type,
          baseCurrency: ws.baseCurrency,
        },
        accounts: snap.accounts,
        categories: snap.categories,
        transactions: snap.transactions,
        budgets: snap.budgets,
        savingsGoals: snap.savingsGoals,
        expenseSplits: splits,
        expenseSettlements: settlements,
      },
      null,
      2,
    );

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Date', 'Type', 'Merchant', 'Amount', 'Currency', 'Added By', 'Notes'].join(',');
    const rows = snap.transactions.map((t) =>
      [
        t.occurredAt,
        t.type,
        t.merchant,
        (t.amountMinor / 100).toFixed(2),
        t.currencyCode,
        t.createdByName ?? '',
        t.notes ?? '',
      ]
        .map(escapeCsv)
        .join(','),
    );
    const csv = [header, ...rows].join('\n');

    return { json, csv };
  },

  reconcileSplitOnTransactionEdit: async (transactionId, nextAmountMinor) => {
    const state = get();
    const wsId = state.activeWorkspaceId;
    if (wsId === PERSONAL_WORKSPACE_ID) return;
    const list = state.splitsByWorkspace[wsId] ?? [];
    const target = list.find((s) => !s.deletedAt && s.transactionId === transactionId);
    if (!target || target.totalAmountMinor === nextAmountMinor) return;
    const reconciled = reconcileSplitToTransactionAmount(target, nextAmountMinor);
    const nextList = list.map((s) => (s.id === target.id ? reconciled : s));
    set((s) => ({
      splitsByWorkspace: { ...s.splitsByWorkspace, [wsId]: nextList },
    }));
    await persistMetaFromState(get());
    await pushSharedSplitsAndSettlements({
      workspaceId: wsId,
      splits: [reconciled],
      settlements: [],
    }).catch(() => {});
  },
}));

registerWorkspaceAccessResolver((workspaceId) =>
  useWorkspaceStore.getState().getWorkspaceAccess(workspaceId),
);
