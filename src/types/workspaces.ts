import type { PlanTier } from '@/membership/catalog';

export const PERSONAL_WORKSPACE_ID = 'personal';

export type WorkspaceType =
  | 'personal'
  | 'couple'
  | 'family'
  | 'trip'
  | 'household'
  | 'friends'
  | 'custom';

export type WorkspaceStatus = 'active' | 'read_only' | 'archived';

export type WorkspaceRestrictedReason =
  | 'owner_downgraded_free'
  | 'owner_downgraded_plus_limit'
  | 'owner_downgraded_plus_member_limit'
  | 'archived';

export type WorkspaceRole = 'owner' | 'editor' | 'viewer';

export interface WorkspacePermissions {
  editOwnTransactionsOnly: boolean;
  manageAccounts: boolean;
  manageBudgets: boolean;
  manageGoals: boolean;
  exportData: boolean;
  inviteMembers: boolean;
}

export const DEFAULT_OWNER_PERMISSIONS: WorkspacePermissions = {
  editOwnTransactionsOnly: false,
  manageAccounts: true,
  manageBudgets: true,
  manageGoals: true,
  exportData: true,
  inviteMembers: true,
};

export const DEFAULT_EDITOR_PERMISSIONS: WorkspacePermissions = {
  editOwnTransactionsOnly: false,
  manageAccounts: true,
  manageBudgets: true,
  manageGoals: true,
  exportData: true,
  inviteMembers: false,
};

export const DEFAULT_VIEWER_PERMISSIONS: WorkspacePermissions = {
  editOwnTransactionsOnly: true,
  manageAccounts: false,
  manageBudgets: false,
  manageGoals: false,
  exportData: false,
  inviteMembers: false,
};

export interface Workspace {
  id: string;
  name: string;
  description: string | null;
  type: WorkspaceType;
  icon: string;
  accentColor: string | null;
  ownerUserId: string | null;
  baseCurrency: string;
  isPersonal: boolean;
  status: WorkspaceStatus;
  restrictedReason: WorkspaceRestrictedReason | null;
  /** Owner's effective plan tier as last confirmed by backend/entitlements */
  ownerTier: PlanTier;
  /** Whether this workspace is selected as the owner's active Plus workspace after Pro -> Plus downgrade */
  isPlusSelected: boolean;
  memberCount: number;
  lastSyncedAt: string | null;
  syncEpoch: number;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  displayName: string;
  email: string | null;
  avatarInitials: string;
  role: WorkspaceRole;
  permissions: WorkspacePermissions;
  joinedAt: string;
  removedAt: string | null;
  updatedAt: string;
}

export type WorkspaceInvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface WorkspaceInvitation {
  id: string;
  workspaceId: string;
  workspaceName: string;
  workspaceType: WorkspaceType;
  workspaceIcon: string;
  inviterUserId: string;
  inviterName: string;
  invitedEmail: string | null;
  role: Exclude<WorkspaceRole, 'owner'>;
  permissions: WorkspacePermissions;
  /** Only populated transiently right after creation so the owner can copy/share; never persisted in cloud DB */
  shareToken?: string | null;
  /** Share URL using pochette.dev/invite/<token> */
  shareUrl?: string | null;
  status: WorkspaceInvitationStatus;
  expiresAt: string;
  acceptedBy: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface WorkspaceInvitationPreview {
  invitationId: string;
  workspaceId: string;
  workspaceName: string;
  workspaceType: WorkspaceType;
  workspaceIcon: string;
  inviterName: string;
  role: Exclude<WorkspaceRole, 'owner'>;
  invitedEmail: string | null;
  expiresAt: string;
  status: WorkspaceInvitationStatus;
  memberCount: number;
  memberLimit: number;
}

export type WorkspaceActivityAction =
  | 'workspace_created'
  | 'workspace_updated'
  | 'workspace_archived'
  | 'transaction_created'
  | 'transaction_updated'
  | 'transaction_deleted'
  | 'account_created'
  | 'account_updated'
  | 'budget_updated'
  | 'goal_updated'
  | 'member_invited'
  | 'invitation_revoked'
  | 'member_joined'
  | 'member_left'
  | 'member_removed'
  | 'permissions_updated'
  | 'ownership_transferred'
  | 'split_created'
  | 'split_updated'
  | 'settlement_recorded';

export interface WorkspaceActivity {
  id: string;
  workspaceId: string;
  actorUserId: string | null;
  actorName: string;
  actionType: WorkspaceActivityAction;
  entityType: string | null;
  entityId: string | null;
  summary: string;
  metadataJson: string | null;
  createdAt: string;
}

export interface WorkspaceMemberPreferences {
  workspaceId: string;
  userId: string;
  notifyInvites: boolean;
  notifyMemberJoined: boolean;
  notifyBudgetLimit: boolean;
  notifyLargeExpense: boolean;
  largeExpenseThresholdMinor: number;
  notifyRecurringDue: boolean;
  notifyGoalMilestone: boolean;
  notifySettlement: boolean;
  updatedAt: string;
}

export const DEFAULT_WORKSPACE_MEMBER_PREFS: Omit<
  WorkspaceMemberPreferences,
  'workspaceId' | 'userId' | 'updatedAt'
> = {
  notifyInvites: true,
  notifyMemberJoined: true,
  notifyBudgetLimit: true,
  notifyLargeExpense: true,
  largeExpenseThresholdMinor: 10000, // $100.00 default significant expense threshold
  notifyRecurringDue: true,
  notifyGoalMilestone: true,
  notifySettlement: true,
};

export type SplitMethod = 'equal' | 'exact' | 'percentage' | 'shares';

export interface ExpenseSplitParticipant {
  id: string;
  splitId: string;
  workspaceId: string;
  userId: string;
  displayName: string;
  /** Exact owed amount in integer minor units of split.currencyCode */
  owedAmountMinor: number;
  /** Original input value (shares count, basis points 0..10000 for percentage, or exact minor) */
  shareValue: number | null;
  isPayer: boolean;
}

export interface ExpenseSplit {
  id: string;
  workspaceId: string;
  transactionId: string;
  paidByUserId: string;
  paidByName: string;
  /** Optional multiple payers (Pro advanced splitting) */
  payers?: { userId: string; displayName: string; paidAmountMinor: number }[];
  method: SplitMethod;
  totalAmountMinor: number;
  currencyCode: string;
  exchangeRateToBase: number | null;
  notes: string | null;
  participants: ExpenseSplitParticipant[];
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface ExpenseSettlement {
  id: string;
  workspaceId: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amountMinor: number;
  currencyCode: string;
  exchangeRateToBase: number | null;
  note: string | null;
  settledAt: string;
  linkedTransactionId: string | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  deletedAt: string | null;
}

export interface WorkspaceAccessCapabilities {
  effectiveStatus: WorkspaceStatus;
  restrictedReason: WorkspaceRestrictedReason | null;
  isReadOnly: boolean;
  readOnlyMessage: string | null;
  role: WorkspaceRole | null;
  canView: boolean;
  canWrite: boolean;
  canAddTransactions: boolean;
  canEditOwnTransactions: boolean;
  canEditAllTransactions: boolean;
  canManageAccounts: boolean;
  canManageBudgets: boolean;
  canManageGoals: boolean;
  canExportData: boolean;
  canInviteMembers: boolean;
  canManageMembers: boolean;
  canConfigurePermissions: boolean;
  canUseBasicSplitting: boolean;
  canUseAdvancedSplitting: boolean;
  canUseSharedIntelligence: boolean;
  canTransferOwnership: boolean;
  canDeleteWorkspace: boolean;
  memberLimit: number;
}

export const WORKSPACE_TYPE_META: Readonly<
  Record<
    WorkspaceType,
    {
      label: string;
      icon: string;
      suggestedNames: readonly string[];
      description: string;
    }
  >
> = {
  personal: {
    label: 'Personal',
    icon: 'wallet',
    suggestedNames: ['Personal Pochette'],
    description: 'Your private finances, visible only to you.',
  },
  couple: {
    label: 'Couple',
    icon: 'heart',
    suggestedNames: ['Our Pochette', 'Together', 'Date & Home'],
    description: 'Shared expenses, bills, and savings for two.',
  },
  family: {
    label: 'Family',
    icon: 'home',
    suggestedNames: ['Family Pochette', 'Household Budget', 'Home & Family'],
    description: 'Groceries, bills, school, and family goals.',
  },
  trip: {
    label: 'Trip',
    icon: 'plane',
    suggestedNames: ['Summer Trip', 'Weekend Together', 'Euro Trip'],
    description: 'Flights, stays, dining, and easy group splits.',
  },
  household: {
    label: 'Household',
    icon: 'building',
    suggestedNames: ['Home Expenses', 'Apartment 4B', 'Rent & Bills'],
    description: 'Rent, utilities, and shared roommate costs.',
  },
  friends: {
    label: 'Friends',
    icon: 'gift',
    suggestedNames: ['Weekend Together', 'Dinner Crew', 'Group Fund'],
    description: 'Dinners, events, and shared outings with friends.',
  },
  custom: {
    label: 'Custom',
    icon: 'layers',
    suggestedNames: ['Shared Pochette', 'Project Fund', 'Joint Ledger'],
    description: 'A flexible shared workspace for any group.',
  },
};
