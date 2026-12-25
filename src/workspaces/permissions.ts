import {
  maxMembersForOwnedWorkspace,
  maxOwnedSharedWorkspacesForTier,
  tierHasFeature,
  type PlanTier,
} from '@/membership/catalog';
import {
  DEFAULT_EDITOR_PERMISSIONS,
  DEFAULT_OWNER_PERMISSIONS,
  DEFAULT_VIEWER_PERMISSIONS,
  type Workspace,
  type WorkspaceAccessCapabilities,
  type WorkspaceMember,
  type WorkspacePermissions,
  type WorkspaceRestrictedReason,
  type WorkspaceRole,
  type WorkspaceStatus,
} from '@/types/workspaces';
import type { Transaction } from '@/types/domain';

export function normalizePermissionsForRole(
  role: WorkspaceRole,
  raw?: Partial<WorkspacePermissions> | null,
  ownerTier: PlanTier = 'plus',
): WorkspacePermissions {
  if (role === 'owner') return { ...DEFAULT_OWNER_PERMISSIONS };
  if (role === 'viewer') return { ...DEFAULT_VIEWER_PERMISSIONS };

  // Plus workspaces provide straightforward owner + editor collaboration.
  // Pro unlocks granular editor permission controls.
  if (!tierHasFeature(ownerTier, 'shared_advanced_permissions') || !raw) {
    return { ...DEFAULT_EDITOR_PERMISSIONS };
  }

  return {
    editOwnTransactionsOnly: Boolean(raw.editOwnTransactionsOnly),
    manageAccounts: raw.manageAccounts ?? DEFAULT_EDITOR_PERMISSIONS.manageAccounts,
    manageBudgets: raw.manageBudgets ?? DEFAULT_EDITOR_PERMISSIONS.manageBudgets,
    manageGoals: raw.manageGoals ?? DEFAULT_EDITOR_PERMISSIONS.manageGoals,
    exportData: raw.exportData ?? DEFAULT_EDITOR_PERMISSIONS.exportData,
    inviteMembers: Boolean(raw.inviteMembers),
  };
}

export function getRestrictedReadOnlyMessage(reason: WorkspaceRestrictedReason | null): string | null {
  switch (reason) {
    case 'owner_downgraded_free':
      return 'This shared Pochette is read-only because the owner’s Plus subscription ended. All records remain safe and exportable; editing resumes as soon as the owner renews.';
    case 'owner_downgraded_plus_limit':
      return 'This shared Pochette is read-only because Pochette Plus includes 1 active shared Pochette. The owner can select this workspace as their active Plus Pochette or upgrade to Pro.';
    case 'owner_downgraded_plus_member_limit':
      return 'This shared Pochette has more than 2 members (the Plus limit). Remove extra members or upgrade to Pro to restore editing.';
    case 'archived':
      return 'This workspace is archived and currently read-only.';
    default:
      return null;
  }
}

/**
 * Evaluates effective status, read-only restrictions, and fine-grained capabilities
 * for a given user inside a workspace.
 *
 * Rules enforced:
 * - Personal workspaces are always active and writable for their owner regardless of tier.
 * - Shared workspace capabilities are governed by the WORKSPACE OWNER's subscription tier
 *   and the caller's role/permissions — invited Free members participate without upgrading.
 * - Downgrading never deletes records: workspaces transition cleanly to read-only.
 */
export function evaluateWorkspaceAccess(params: {
  workspace: Workspace | null;
  membership: WorkspaceMember | null;
  currentUserId: string | null;
  ownerEffectiveTier?: PlanTier;
  activeMemberCount?: number;
  ownedActiveSharedCount?: number;
}): WorkspaceAccessCapabilities {
  const { workspace, membership, currentUserId } = params;

  if (!workspace || workspace.deletedAt) {
    return noAccessCapabilities();
  }

  // Personal workspace: always full access for the local/signed-in owner
  if (workspace.isPersonal) {
    return {
      effectiveStatus: 'active',
      restrictedReason: null,
      isReadOnly: false,
      readOnlyMessage: null,
      role: 'owner',
      canView: true,
      canWrite: true,
      canAddTransactions: true,
      canEditOwnTransactions: true,
      canEditAllTransactions: true,
      canManageAccounts: true,
      canManageBudgets: true,
      canManageGoals: true,
      canExportData: true,
      canInviteMembers: false,
      canManageMembers: false,
      canConfigurePermissions: false,
      canUseBasicSplitting: false,
      canUseAdvancedSplitting: false,
      canUseSharedIntelligence: false,
      canTransferOwnership: false,
      canDeleteWorkspace: false,
      memberLimit: 1,
    };
  }

  // Shared workspace: must be an active member (not removed)
  const isOwnerById = Boolean(currentUserId && workspace.ownerUserId === currentUserId);
  if (!membership || membership.removedAt != null) {
    if (!isOwnerById) {
      return noAccessCapabilities();
    }
  }

  const role: WorkspaceRole = membership?.role ?? (isOwnerById ? 'owner' : 'viewer');
  const ownerTier: PlanTier = params.ownerEffectiveTier ?? workspace.ownerTier ?? 'free';
  const memberCount = Math.max(1, params.activeMemberCount ?? workspace.memberCount ?? 1);
  const memberLimit = maxMembersForOwnedWorkspace(ownerTier);

  let effectiveStatus: WorkspaceStatus = workspace.status;
  let restrictedReason: WorkspaceRestrictedReason | null = workspace.restrictedReason;

  if (workspace.status === 'archived') {
    effectiveStatus = 'archived';
    restrictedReason = 'archived';
  } else if (ownerTier === 'free') {
    effectiveStatus = 'read_only';
    restrictedReason = 'owner_downgraded_free';
  } else if (ownerTier === 'plus') {
    const ownedMax = maxOwnedSharedWorkspacesForTier('plus'); // 1
    if (!workspace.isPlusSelected && (params.ownedActiveSharedCount ?? 1) > ownedMax) {
      effectiveStatus = 'read_only';
      restrictedReason = 'owner_downgraded_plus_limit';
    } else if (memberCount > memberLimit) {
      effectiveStatus = 'read_only';
      restrictedReason = 'owner_downgraded_plus_member_limit';
    } else if (workspace.status === 'read_only' && workspace.restrictedReason) {
      effectiveStatus = 'read_only';
      restrictedReason = workspace.restrictedReason;
    } else {
      effectiveStatus = 'active';
      restrictedReason = null;
    }
  } else {
    // Pro owner
    if (memberCount > memberLimit) {
      effectiveStatus = 'read_only';
      restrictedReason = 'owner_downgraded_plus_member_limit';
    } else {
      effectiveStatus = 'active';
      restrictedReason = null;
    }
  }

  const isReadOnly = effectiveStatus !== 'active';
  const perms = normalizePermissionsForRole(role, membership?.permissions, ownerTier);
  const isOwner = role === 'owner';
  const isViewer = role === 'viewer';
  const canWrite = !isReadOnly && !isViewer;

  const canUseBasicSplitting = tierHasFeature(ownerTier, 'shared_basic_splitting');
  const canUseAdvancedSplitting = tierHasFeature(ownerTier, 'shared_advanced_splitting');
  const canUseAdvancedPermissions = tierHasFeature(ownerTier, 'shared_advanced_permissions');
  const canUseSharedIntelligence = tierHasFeature(ownerTier, 'shared_financial_intelligence');

  return {
    effectiveStatus,
    restrictedReason,
    isReadOnly,
    readOnlyMessage: getRestrictedReadOnlyMessage(restrictedReason),
    role,
    canView: true,
    canWrite,
    canAddTransactions: canWrite,
    canEditOwnTransactions: canWrite,
    canEditAllTransactions: canWrite && (isOwner || !perms.editOwnTransactionsOnly),
    canManageAccounts: canWrite && (isOwner || perms.manageAccounts),
    canManageBudgets: canWrite && (isOwner || perms.manageBudgets),
    canManageGoals: canWrite && (isOwner || perms.manageGoals),
    // Export remains available even in read-only downgrade mode for authorized members
    canExportData: isOwner || perms.exportData,
    canInviteMembers:
      canWrite &&
      memberCount < memberLimit &&
      (isOwner || (canUseAdvancedPermissions && perms.inviteMembers)),
    // Owner can still remove excess members during Plus member-limit restriction to restore editing
    canManageMembers:
      isOwner &&
      workspace.status !== 'archived' &&
      (ownerTier === 'pro' || ownerTier === 'plus'),
    canConfigurePermissions: isOwner && !isReadOnly && canUseAdvancedPermissions,
    canUseBasicSplitting: canWrite && canUseBasicSplitting,
    canUseAdvancedSplitting: canWrite && canUseAdvancedSplitting,
    canUseSharedIntelligence,
    canTransferOwnership: isOwner && workspace.status !== 'archived',
    canDeleteWorkspace: isOwner,
    memberLimit,
  };
}

export function canUserModifyTransaction(
  access: WorkspaceAccessCapabilities,
  tx: Pick<Transaction, 'createdByUserId'>,
  currentUserId: string | null,
): boolean {
  if (!access.canWrite) return false;
  if (access.canEditAllTransactions) return true;
  if (!access.canEditOwnTransactions) return false;
  if (!currentUserId || !tx.createdByUserId) return false;
  return tx.createdByUserId === currentUserId;
}

export function canOwnerCreateSharedWorkspace(params: {
  ownerTier: PlanTier;
  currentOwnedSharedCount: number;
}): { allowed: boolean; maxAllowed: number; requiredTier: Exclude<PlanTier, 'free'>; reason?: string } {
  const maxAllowed = maxOwnedSharedWorkspacesForTier(params.ownerTier);
  if (params.ownerTier === 'free') {
    return {
      allowed: false,
      maxAllowed: 0,
      requiredTier: 'plus',
      reason: 'Upgrade to Pochette Plus to create a shared Pochette and manage money together.',
    };
  }
  if (params.currentOwnedSharedCount >= maxAllowed) {
    return {
      allowed: false,
      maxAllowed,
      requiredTier: 'pro',
      reason:
        params.ownerTier === 'plus'
          ? 'Pochette Plus includes 1 shared Pochette. Upgrade to Pro for unlimited shared Pochettes and up to 10 members.'
          : `You have reached the maximum of ${maxAllowed} owned shared Pochettes.`,
    };
  }
  return { allowed: true, maxAllowed, requiredTier: 'plus' };
}

export function computeInitials(name: string | null | undefined, email?: string | null): string {
  const clean = (name ?? '').trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }
  const cleanEmail = (email ?? '').trim();
  if (cleanEmail) {
    return cleanEmail.slice(0, 2).toUpperCase();
  }
  return 'ME';
}

function noAccessCapabilities(): WorkspaceAccessCapabilities {
  return {
    effectiveStatus: 'read_only',
    restrictedReason: null,
    isReadOnly: true,
    readOnlyMessage: 'You do not have access to this workspace.',
    role: null,
    canView: false,
    canWrite: false,
    canAddTransactions: false,
    canEditOwnTransactions: false,
    canEditAllTransactions: false,
    canManageAccounts: false,
    canManageBudgets: false,
    canManageGoals: false,
    canExportData: false,
    canInviteMembers: false,
    canManageMembers: false,
    canConfigurePermissions: false,
    canUseBasicSplitting: false,
    canUseAdvancedSplitting: false,
    canUseSharedIntelligence: false,
    canTransferOwnership: false,
    canDeleteWorkspace: false,
    memberLimit: 0,
  };
}
