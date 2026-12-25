import {
  getSupabaseClient,
  getSupabaseEnvConfig,
  getSupabaseUser,
  isSupabaseConfigured,
} from '@/services/sync/supabaseClient';
import {
  DEFAULT_EDITOR_PERMISSIONS,
  DEFAULT_OWNER_PERMISSIONS,
  DEFAULT_VIEWER_PERMISSIONS,
  type ExpenseSettlement,
  type ExpenseSplit,
  type Workspace,
  type WorkspaceActivity,
  type WorkspaceInvitation,
  type WorkspaceInvitationPreview,
  type WorkspaceMember,
  type WorkspacePermissions,
  type WorkspaceRole,
  type WorkspaceType,
} from '@/types/workspaces';
import { computeInitials } from '@/workspaces/permissions';
import type { PlanTier } from '@/membership/catalog';

const INVITE_BASE_URL = 'https://pochette.dev/invite/';

export function buildWorkspaceInviteUrl(rawToken: string): string {
  return `${INVITE_BASE_URL}${encodeURIComponent(rawToken.trim())}`;
}

export function extractWorkspaceInviteTokenFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match =
    trimmed.match(/(?:https?:\/\/(?:www\.)?pochette\.dev\/invite\/|pochette:\/\/invite\/)(ws_[a-f0-9]{16,96})/i) ??
    trimmed.match(/[?&]inviteToken=(ws_[a-f0-9]{16,96})/i);
  return match ? match[1] : null;
}

export interface RemoteWorkspacesResult {
  ok: boolean;
  cloudAvailable: boolean;
  workspaces: Workspace[];
  membersByWorkspace: Record<string, WorkspaceMember[]>;
  invitationsByWorkspace: Record<string, WorkspaceInvitation[]>;
  activityByWorkspace: Record<string, WorkspaceActivity[]>;
  error?: string;
}

export async function fetchRemoteWorkspaces(): Promise<RemoteWorkspacesResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      cloudAvailable: false,
      workspaces: [],
      membersByWorkspace: {},
      invitationsByWorkspace: {},
      activityByWorkspace: {},
    };
  }
  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) {
    return {
      ok: false,
      cloudAvailable: false,
      workspaces: [],
      membersByWorkspace: {},
      invitationsByWorkspace: {},
      activityByWorkspace: {},
    };
  }

  try {
    const { data: wsRows, error: wsErr } = await client
      .from('workspaces')
      .select('*')
      .is('deleted_at', null)
      .order('is_personal', { ascending: false })
      .order('created_at', { ascending: true });

    if (wsErr) {
      return {
        ok: false,
        cloudAvailable: wsErr.code !== '42P01',
        workspaces: [],
        membersByWorkspace: {},
        invitationsByWorkspace: {},
        activityByWorkspace: {},
        error: wsErr.message,
      };
    }

    const workspacesRaw = (wsRows ?? []) as Record<string, unknown>[];
    const wsIds = workspacesRaw.map((r) => String(r.id));

    const membersByWorkspace: Record<string, WorkspaceMember[]> = {};
    const invitationsByWorkspace: Record<string, WorkspaceInvitation[]> = {};
    const activityByWorkspace: Record<string, WorkspaceActivity[]> = {};

    if (wsIds.length > 0) {
      const [membersRes, invitesRes, activityRes] = await Promise.all([
        client
          .from('workspace_members')
          .select('*')
          .in('workspace_id', wsIds)
          .is('removed_at', null),
        client
          .from('workspace_invitations')
          .select('*')
          .in('workspace_id', wsIds)
          .eq('status', 'pending')
          .order('created_at', { ascending: false }),
        client
          .from('workspace_activity')
          .select('*')
          .in('workspace_id', wsIds)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      for (const row of (membersRes.data ?? []) as Record<string, unknown>[]) {
        const wsId = String(row.workspace_id);
        const role = (row.role as WorkspaceRole) ?? 'editor';
        const displayName = String(row.display_name ?? 'Member');
        const email = row.email ? String(row.email) : null;
        const member: WorkspaceMember = {
          id: String(row.id),
          workspaceId: wsId,
          userId: String(row.user_id),
          displayName,
          email,
          avatarInitials: computeInitials(displayName, email),
          role,
          permissions: (row.permissions_json as WorkspacePermissions) ??
            (role === 'owner'
              ? { ...DEFAULT_OWNER_PERMISSIONS }
              : role === 'viewer'
                ? { ...DEFAULT_VIEWER_PERMISSIONS }
                : { ...DEFAULT_EDITOR_PERMISSIONS }),
          joinedAt: String(row.joined_at),
          removedAt: row.removed_at ? String(row.removed_at) : null,
          updatedAt: String(row.updated_at),
        };
        (membersByWorkspace[wsId] ??= []).push(member);
      }

      const wsNameMap = new Map(workspacesRaw.map((r) => [String(r.id), r]));
      for (const row of (invitesRes.data ?? []) as Record<string, unknown>[]) {
        const wsId = String(row.workspace_id);
        const ws = wsNameMap.get(wsId);
        const inv: WorkspaceInvitation = {
          id: String(row.id),
          workspaceId: wsId,
          workspaceName: String(ws?.name ?? 'Shared Pochette'),
          workspaceType: (ws?.type as WorkspaceType) ?? 'custom',
          workspaceIcon: String(ws?.icon ?? 'layers'),
          inviterUserId: String(row.inviter_user_id),
          inviterName: String(row.inviter_name ?? 'Member'),
          invitedEmail: row.invited_email ? String(row.invited_email) : null,
          role: (row.role as Exclude<WorkspaceRole, 'owner'>) ?? 'editor',
          permissions: (row.permissions_json as WorkspacePermissions) ?? { ...DEFAULT_EDITOR_PERMISSIONS },
          status: (row.status as WorkspaceInvitation['status']) ?? 'pending',
          expiresAt: String(row.expires_at),
          acceptedBy: row.accepted_by ? String(row.accepted_by) : null,
          acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
          revokedAt: row.revoked_at ? String(row.revoked_at) : null,
          createdAt: String(row.created_at),
        };
        (invitationsByWorkspace[wsId] ??= []).push(inv);
      }

      for (const row of (activityRes.data ?? []) as Record<string, unknown>[]) {
        const wsId = String(row.workspace_id);
        const act: WorkspaceActivity = {
          id: String(row.id),
          workspaceId: wsId,
          actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
          actorName: String(row.actor_name ?? 'Member'),
          actionType: row.action_type as WorkspaceActivity['actionType'],
          entityType: row.entity_type ? String(row.entity_type) : null,
          entityId: row.entity_id ? String(row.entity_id) : null,
          summary: String(row.summary ?? ''),
          metadataJson: row.metadata_json ? JSON.stringify(row.metadata_json) : null,
          createdAt: String(row.created_at),
        };
        (activityByWorkspace[wsId] ??= []).push(act);
      }
    }

    const workspaces: Workspace[] = workspacesRaw.map((r) => {
      const wsId = String(r.id);
      const members = membersByWorkspace[wsId] ?? [];
      return {
        id: wsId,
        name: String(r.name),
        description: r.description ? String(r.description) : null,
        type: (r.type as WorkspaceType) ?? 'custom',
        icon: String(r.icon ?? 'layers'),
        accentColor: r.accent_color ? String(r.accent_color) : null,
        ownerUserId: r.owner_user_id ? String(r.owner_user_id) : null,
        baseCurrency: String(r.base_currency ?? 'USD'),
        isPersonal: Boolean(r.is_personal),
        status: (r.status as Workspace['status']) ?? 'active',
        restrictedReason: (r.restricted_reason as Workspace['restrictedReason']) ?? null,
        ownerTier: ((r.owner_tier as PlanTier) ?? 'plus'),
        isPlusSelected: Boolean(r.is_plus_selected),
        memberCount: Math.max(1, members.length),
        lastSyncedAt: null,
        syncEpoch: 1,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        version: Number(r.version ?? 1),
        deletedAt: r.deleted_at ? String(r.deleted_at) : null,
      };
    });

    return {
      ok: true,
      cloudAvailable: true,
      workspaces,
      membersByWorkspace,
      invitationsByWorkspace,
      activityByWorkspace,
    };
  } catch (err) {
    return {
      ok: false,
      cloudAvailable: false,
      workspaces: [],
      membersByWorkspace: {},
      invitationsByWorkspace: {},
      activityByWorkspace: {},
      error: err instanceof Error ? err.message : 'Unable to fetch workspaces.',
    };
  }
}

export async function createRemoteSharedWorkspace(params: {
  name: string;
  type: WorkspaceType;
  icon: string;
  baseCurrency: string;
  description?: string | null;
}): Promise<{ ok: boolean; workspace?: Workspace; error?: string; offline?: boolean }> {
  if (!isSupabaseConfigured()) return { ok: false, offline: true };
  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) return { ok: false, offline: true };

  try {
    const { data, error } = await client.rpc('create_shared_workspace', {
      p_name: params.name,
      p_type: params.type,
      p_icon: params.icon,
      p_base_currency: params.baseCurrency,
      p_description: params.description ?? null,
    });
    if (error || !data) {
      return { ok: false, error: error?.message ?? 'Could not create shared workspace.' };
    }
    const r = data as Record<string, unknown>;
    const ws: Workspace = {
      id: String(r.id),
      name: String(r.name),
      description: r.description ? String(r.description) : null,
      type: (r.type as WorkspaceType) ?? params.type,
      icon: String(r.icon ?? params.icon),
      accentColor: r.accent_color ? String(r.accent_color) : null,
      ownerUserId: String(r.owner_user_id ?? user.id),
      baseCurrency: String(r.base_currency ?? params.baseCurrency),
      isPersonal: false,
      status: 'active',
      restrictedReason: null,
      ownerTier: 'plus',
      isPlusSelected: Boolean(r.is_plus_selected),
      memberCount: 1,
      lastSyncedAt: new Date().toISOString(),
      syncEpoch: 1,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
      version: Number(r.version ?? 1),
      deletedAt: null,
    };
    return { ok: true, workspace: ws };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error creating shared workspace.',
    };
  }
}

export async function createRemoteWorkspaceInvitation(params: {
  workspaceId: string;
  workspaceName: string;
  inviterName: string;
  invitedEmail?: string | null;
  role: Exclude<WorkspaceRole, 'owner'>;
  permissions?: Partial<WorkspacePermissions>;
  expiresHours?: number;
}): Promise<{
  ok: boolean;
  invitationId?: string;
  rawToken?: string;
  shareUrl?: string;
  expiresAt?: string;
  emailDelivered?: boolean;
  error?: string;
  offline?: boolean;
}> {
  if (!isSupabaseConfigured()) return { ok: false, offline: true };
  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) return { ok: false, offline: true };

  try {
    const { data, error } = await client.rpc('create_workspace_invitation', {
      p_workspace_id: params.workspaceId,
      p_invited_email: params.invitedEmail ?? null,
      p_role: params.role,
      p_permissions_json: params.permissions ?? {},
      p_expires_hours: params.expiresHours ?? 168,
    });
    if (error || !data) {
      return { ok: false, error: error?.message ?? 'Could not create invitation.' };
    }
    const row = (Array.isArray(data) ? data[0] : data) as {
      invitation_id: string;
      raw_token: string;
      expires_at: string;
    };
    const shareUrl = buildWorkspaceInviteUrl(row.raw_token);

    let emailDelivered = false;
    if (params.invitedEmail) {
      emailDelivered = await sendInviteEmailIfConfigured({
        workspaceName: params.workspaceName,
        inviterName: params.inviterName,
        invitedEmail: params.invitedEmail,
        inviteUrl: shareUrl,
        role: params.role,
      });
    }

    return {
      ok: true,
      invitationId: row.invitation_id,
      rawToken: row.raw_token,
      shareUrl,
      expiresAt: row.expires_at,
      emailDelivered,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not create invitation.' };
  }
}

async function sendInviteEmailIfConfigured(payload: {
  workspaceName: string;
  inviterName: string;
  invitedEmail: string;
  inviteUrl: string;
  role: 'editor' | 'viewer';
}): Promise<boolean> {
  try {
    const client = getSupabaseClient();
    const env = getSupabaseEnvConfig();
    if (!client || !env.url || !env.anonKey) return false;
    const { data } = await client.auth.getSession();
    const accessToken = data.session?.access_token;
    if (!accessToken) return false;

    const res = await fetch(`${env.url.replace(/\/+$/, '')}/functions/v1/workspace-invites`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        apikey: env.anonKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { emailDelivered?: boolean };
    return Boolean(body.emailDelivered);
  } catch {
    return false;
  }
}

export async function previewRemoteWorkspaceInvitation(
  rawToken: string,
): Promise<{ ok: boolean; preview?: WorkspaceInvitationPreview; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'Cloud sync is not configured on this build.' };
  }
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Cloud client unavailable.' };

  try {
    const { data, error } = await client.rpc('preview_workspace_invitation', {
      p_token: rawToken.trim(),
    });
    if (error) return { ok: false, error: error.message };
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
    if (!row) return { ok: false, error: 'This invitation link is invalid or has expired.' };

    return {
      ok: true,
      preview: {
        invitationId: String(row.invitation_id),
        workspaceId: String(row.workspace_id),
        workspaceName: String(row.workspace_name),
        workspaceType: (row.workspace_type as WorkspaceType) ?? 'custom',
        workspaceIcon: String(row.workspace_icon ?? 'layers'),
        inviterName: String(row.inviter_name ?? 'A Pochette member'),
        role: (row.role as Exclude<WorkspaceRole, 'owner'>) ?? 'editor',
        invitedEmail: row.invited_email ? String(row.invited_email) : null,
        expiresAt: String(row.expires_at),
        status: (row.status as WorkspaceInvitationPreview['status']) ?? 'pending',
        memberCount: Number(row.member_count ?? 1),
        memberLimit: Number(row.member_limit ?? 2),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to load invitation.' };
  }
}

export async function acceptRemoteWorkspaceInvitation(
  rawToken: string,
): Promise<{ ok: boolean; code: string; message: string; workspaceId?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, code: 'offline', message: 'Connect to the internet to accept invitations.' };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, code: 'offline', message: 'Cloud client unavailable.' };
  }

  try {
    const { data, error } = await client.rpc('accept_workspace_invitation', {
      p_token: rawToken.trim(),
    });
    if (error) return { ok: false, code: 'rpc_error', message: error.message };
    const row = (Array.isArray(data) ? data[0] : data) as {
      ok: boolean;
      code: string;
      message: string;
      workspace_id: string | null;
    };
    return {
      ok: Boolean(row?.ok),
      code: row?.code ?? 'unknown',
      message: row?.message ?? 'Unable to accept invitation.',
      workspaceId: row?.workspace_id ?? undefined,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'network_error',
      message: err instanceof Error ? err.message : 'Network error accepting invitation.',
    };
  }
}

export async function invokeWorkspaceRpc(
  fn:
    | 'revoke_workspace_invitation'
    | 'update_workspace_member_permissions'
    | 'remove_workspace_member'
    | 'leave_workspace'
    | 'transfer_workspace_ownership'
    | 'select_active_plus_workspace',
  args: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  if (!isSupabaseConfigured()) return { ok: false, offline: true };
  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) return { ok: false, offline: true };

  try {
    const { error } = await client.rpc(fn, args);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'RPC failed.' };
  }
}

/**
 * Subscribes to Supabase Realtime for a specific shared workspace + membership
 * changes (so removals, new transactions, splits, and settlements propagate live).
 * Always returns a clean unsubscribe callback to avoid duplicate subscriptions.
 */
export function subscribeToSharedWorkspaceRealtime(params: {
  workspaceId: string;
  userId: string;
  onDataChanged: (table: string) => void;
  onMembershipRevoked: () => void;
}): () => void {
  if (!isSupabaseConfigured()) return () => {};
  const client = getSupabaseClient();
  if (!client) return () => {};

  const { workspaceId, userId, onDataChanged, onMembershipRevoked } = params;
  const channelName = `pochette-ws-${workspaceId}-${userId}`;
  const tables = [
    'transactions',
    'accounts',
    'categories',
    'budgets',
    'savings_goals',
    'goal_contributions',
    'recurring_rules',
    'recurring_occurrences',
    'expense_splits',
    'expense_settlements',
    'workspace_activity',
  ];

  let channel = client.channel(channelName);

  for (const tbl of tables) {
    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: tbl,
        filter: `workspace_id=eq.${workspaceId}`,
      },
      () => {
        onDataChanged(tbl);
      },
    );
  }

  // Watch membership changes for this user inside this workspace so revocation takes effect immediately
  channel = channel.on(
    'postgres_changes',
    {
      event: '*',
      schema: 'public',
      table: 'workspace_members',
      filter: `workspace_id=eq.${workspaceId}`,
    },
    (payload) => {
      const next = (payload.new ?? {}) as { user_id?: string; removed_at?: string | null };
      if (next.user_id === userId && next.removed_at) {
        onMembershipRevoked();
      } else {
        onDataChanged('workspace_members');
      }
    },
  );

  channel.subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function pushSharedSplitsAndSettlements(params: {
  workspaceId: string;
  splits: readonly ExpenseSplit[];
  settlements: readonly ExpenseSettlement[];
}): Promise<{ ok: boolean; revoked?: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false };
  const client = getSupabaseClient();
  const user = await getSupabaseUser();
  if (!client || !user) return { ok: false };

  try {
    for (const s of params.splits) {
      const { error } = await client.from('expense_splits').upsert(
        {
          id: s.id,
          workspace_id: params.workspaceId,
          transaction_id: s.transactionId,
          paid_by_user_id: s.paidByUserId,
          paid_by_name: s.paidByName,
          payers_json: s.payers ?? null,
          method: s.method,
          total_amount_minor: s.totalAmountMinor,
          currency_code: s.currencyCode,
          exchange_rate_to_base: s.exchangeRateToBase,
          notes: s.notes,
          created_by: s.createdByUserId ?? user.id,
          created_at: s.createdAt,
          updated_at: s.updatedAt,
          version: s.version,
          deleted_at: s.deletedAt,
        },
        { onConflict: 'workspace_id,id' },
      );
      if (error) {
        if (error.code === '42501') return { ok: false, revoked: true, error: error.message };
        return { ok: false, error: error.message };
      }

      if (!s.deletedAt) {
        await client
          .from('expense_split_participants')
          .delete()
          .eq('workspace_id', params.workspaceId)
          .eq('split_id', s.id);

        if (s.participants.length > 0) {
          await client.from('expense_split_participants').insert(
            s.participants.map((p) => ({
              id: p.id,
              workspace_id: params.workspaceId,
              split_id: s.id,
              user_id: p.userId,
              display_name: p.displayName,
              owed_amount_minor: p.owedAmountMinor,
              share_value: p.shareValue,
              is_payer: p.isPayer,
            })),
          );
        }
      }
    }

    for (const st of params.settlements) {
      const { error } = await client.from('expense_settlements').upsert(
        {
          id: st.id,
          workspace_id: params.workspaceId,
          from_user_id: st.fromUserId,
          from_name: st.fromName,
          to_user_id: st.toUserId,
          to_name: st.toName,
          amount_minor: st.amountMinor,
          currency_code: st.currencyCode,
          exchange_rate_to_base: st.exchangeRateToBase,
          note: st.note,
          settled_at: st.settledAt,
          linked_transaction_id: st.linkedTransactionId,
          created_by: st.createdByUserId ?? user.id,
          created_at: st.createdAt,
          updated_at: st.updatedAt,
          version: st.version,
          deleted_at: st.deletedAt,
        },
        { onConflict: 'workspace_id,id' },
      );
      if (error) {
        if (error.code === '42501') return { ok: false, revoked: true, error: error.message };
        return { ok: false, error: error.message };
      }
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Sync failed.' };
  }
}
