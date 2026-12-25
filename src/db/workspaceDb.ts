import {
  buildDefaultCategories,
  createEmptySnapshot,
  type DatabaseSnapshot,
} from '@/db/database';
import { openNativeSqliteDatabase } from '@/db/sqliteLoader';
import {
  DEFAULT_OWNER_PERMISSIONS,
  DEFAULT_WORKSPACE_MEMBER_PREFS,
  PERSONAL_WORKSPACE_ID,
  type ExpenseSettlement,
  type ExpenseSplit,
  type Workspace,
  type WorkspaceActivity,
  type WorkspaceInvitation,
  type WorkspaceMember,
  type WorkspaceMemberPreferences,
} from '@/types/workspaces';
import type { SyncOutboxItem } from '@/types/domain';

const WORKSPACE_META_WEB_KEY = 'pochette_workspaces_meta_v1';
const SHARED_SNAPSHOT_WEB_PREFIX = 'pochette_shared_ws_v1:';
const SQLITE_DB_NAME = 'mizan.db';

export interface WorkspaceMetadataBundle {
  workspaces: Workspace[];
  membersByWorkspace: Record<string, WorkspaceMember[]>;
  invitationsByWorkspace: Record<string, WorkspaceInvitation[]>;
  activityByWorkspace: Record<string, WorkspaceActivity[]>;
  preferencesByWorkspace: Record<string, WorkspaceMemberPreferences>;
}

export interface SharedWorkspaceStorageBundle {
  snapshot: DatabaseSnapshot;
  splits: ExpenseSplit[];
  settlements: ExpenseSettlement[];
  outbox: SyncOutboxItem[];
}

export function buildDefaultPersonalWorkspace(params?: {
  ownerUserId?: string | null;
  baseCurrency?: string;
  nowIso?: string;
}): Workspace {
  const nowIso = params?.nowIso ?? new Date().toISOString();
  return {
    id: PERSONAL_WORKSPACE_ID,
    name: 'Personal Pochette',
    description: 'Your private finances, visible only to you.',
    type: 'personal',
    icon: 'wallet',
    accentColor: null,
    ownerUserId: params?.ownerUserId ?? null,
    baseCurrency: params?.baseCurrency ?? 'USD',
    isPersonal: true,
    status: 'active',
    restrictedReason: null,
    ownerTier: 'free',
    isPlusSelected: false,
    memberCount: 1,
    lastSyncedAt: null,
    syncEpoch: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
    deletedAt: null,
  };
}

export function createEmptySharedWorkspaceBundle(baseCurrency = 'USD'): SharedWorkspaceStorageBundle {
  const nowIso = new Date().toISOString();
  const snapshot = createEmptySnapshot({ baseCurrency, hasCompletedOnboarding: true }, nowIso);
  snapshot.categories = buildDefaultCategories(nowIso);
  return {
    snapshot,
    splits: [],
    settlements: [],
    outbox: [],
  };
}

// In-memory fallback for tests / SSR / environments without SQLite or localStorage
let memoryMeta: WorkspaceMetadataBundle | null = null;
const memorySharedBundles = new Map<string, SharedWorkspaceStorageBundle>();

function isNativeRuntime(): boolean {
  return typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
}

function hasWebStorage(): boolean {
  return !isNativeRuntime() && typeof window !== 'undefined' && Boolean(window.localStorage);
}

async function openSqliteIfNative() {
  if (!isNativeRuntime()) return null;
  try {
    const db = await openNativeSqliteDatabase(SQLITE_DB_NAME);
    // Ensure tables exist even if called before main DB init
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS workspace_meta_blob (
        key TEXT PRIMARY KEY NOT NULL,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS shared_workspace_snapshots (
        workspace_id TEXT PRIMARY KEY NOT NULL,
        snapshot_json TEXT NOT NULL,
        splits_json TEXT NOT NULL DEFAULT '[]',
        settlements_json TEXT NOT NULL DEFAULT '[]',
        outbox_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );
    `);
    return db;
  } catch {
    return null;
  }
}

export async function loadWorkspaceMetadata(defaults?: {
  ownerUserId?: string | null;
  baseCurrency?: string;
}): Promise<WorkspaceMetadataBundle> {
  const fallback = (): WorkspaceMetadataBundle => {
    const personal = buildDefaultPersonalWorkspace(defaults);
    const nowIso = personal.createdAt;
    const ownerMember: WorkspaceMember = {
      id: `member_${personal.id}_self`,
      workspaceId: personal.id,
      userId: defaults?.ownerUserId ?? 'local',
      displayName: 'You',
      email: null,
      avatarInitials: 'ME',
      role: 'owner',
      permissions: { ...DEFAULT_OWNER_PERMISSIONS },
      joinedAt: nowIso,
      removedAt: null,
      updatedAt: nowIso,
    };
    return {
      workspaces: [personal],
      membersByWorkspace: { [personal.id]: [ownerMember] },
      invitationsByWorkspace: {},
      activityByWorkspace: {},
      preferencesByWorkspace: {
        [personal.id]: {
          workspaceId: personal.id,
          userId: defaults?.ownerUserId ?? 'local',
          ...DEFAULT_WORKSPACE_MEMBER_PREFS,
          updatedAt: nowIso,
        },
      },
    };
  };

  let parsed: Partial<WorkspaceMetadataBundle> | null = null;

  if (hasWebStorage()) {
    try {
      const raw = window.localStorage.getItem(WORKSPACE_META_WEB_KEY);
      if (raw) parsed = JSON.parse(raw) as Partial<WorkspaceMetadataBundle>;
    } catch {
      parsed = null;
    }
  } else if (isNativeRuntime()) {
    const db = await openSqliteIfNative();
    if (db) {
      try {
        const row = await db.getFirstAsync<{ payload_json: string }>(
          'SELECT payload_json FROM workspace_meta_blob WHERE key = ?',
          ['meta_v1'],
        );
        if (row?.payload_json) {
          parsed = JSON.parse(row.payload_json) as Partial<WorkspaceMetadataBundle>;
        }
      } catch {
        parsed = null;
      }
    } else if (memoryMeta) {
      return memoryMeta;
    }
  } else if (memoryMeta) {
    return memoryMeta;
  }

  const base = fallback();
  if (!parsed) {
    memoryMeta = base;
    return base;
  }

  const workspaces = Array.isArray(parsed.workspaces) && parsed.workspaces.length > 0
    ? parsed.workspaces
    : base.workspaces;

  // Guarantee exactly one personal workspace always exists locally
  if (!workspaces.some((w) => w.isPersonal && !w.deletedAt)) {
    workspaces.unshift(buildDefaultPersonalWorkspace(defaults));
  }

  const merged: WorkspaceMetadataBundle = {
    workspaces,
    membersByWorkspace: parsed.membersByWorkspace ?? base.membersByWorkspace,
    invitationsByWorkspace: parsed.invitationsByWorkspace ?? {},
    activityByWorkspace: parsed.activityByWorkspace ?? {},
    preferencesByWorkspace: parsed.preferencesByWorkspace ?? base.preferencesByWorkspace,
  };
  memoryMeta = merged;
  return merged;
}

export async function saveWorkspaceMetadata(bundle: WorkspaceMetadataBundle): Promise<void> {
  memoryMeta = bundle;
  const serialized = JSON.stringify(bundle);
  const nowIso = new Date().toISOString();

  if (hasWebStorage()) {
    try {
      window.localStorage.setItem(WORKSPACE_META_WEB_KEY, serialized);
    } catch {
      // Ignore storage quota errors
    }
    return;
  }

  if (isNativeRuntime()) {
    const db = await openSqliteIfNative();
    if (db) {
      await db.runAsync(
        `INSERT INTO workspace_meta_blob (key, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
        ['meta_v1', serialized, nowIso],
      );
    }
  }
}

export async function loadSharedWorkspaceBundle(
  workspaceId: string,
  baseCurrency = 'USD',
): Promise<SharedWorkspaceStorageBundle> {
  if (hasWebStorage()) {
    try {
      const raw = window.localStorage.getItem(`${SHARED_SNAPSHOT_WEB_PREFIX}${workspaceId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as SharedWorkspaceStorageBundle;
        memorySharedBundles.set(workspaceId, parsed);
        return parsed;
      }
    } catch {
      // Fall through to empty bundle
    }
  } else if (isNativeRuntime()) {
    const db = await openSqliteIfNative();
    if (db) {
      try {
        const row = await db.getFirstAsync<{
          snapshot_json: string;
          splits_json: string;
          settlements_json: string;
          outbox_json: string;
        }>(
          'SELECT snapshot_json, splits_json, settlements_json, outbox_json FROM shared_workspace_snapshots WHERE workspace_id = ?',
          [workspaceId],
        );
        if (row) {
          const parsed: SharedWorkspaceStorageBundle = {
            snapshot: JSON.parse(row.snapshot_json) as DatabaseSnapshot,
            splits: JSON.parse(row.splits_json || '[]') as ExpenseSplit[],
            settlements: JSON.parse(row.settlements_json || '[]') as ExpenseSettlement[],
            outbox: JSON.parse(row.outbox_json || '[]') as SyncOutboxItem[],
          };
          memorySharedBundles.set(workspaceId, parsed);
          return parsed;
        }
      } catch {
        // Fall through
      }
    }
  }

  const cached = memorySharedBundles.get(workspaceId);
  if (cached) return cached;

  const empty = createEmptySharedWorkspaceBundle(baseCurrency);
  memorySharedBundles.set(workspaceId, empty);
  return empty;
}

export async function saveSharedWorkspaceBundle(
  workspaceId: string,
  bundle: SharedWorkspaceStorageBundle,
): Promise<void> {
  if (workspaceId === PERSONAL_WORKSPACE_ID) return;
  memorySharedBundles.set(workspaceId, bundle);
  const nowIso = new Date().toISOString();

  if (hasWebStorage()) {
    try {
      window.localStorage.setItem(
        `${SHARED_SNAPSHOT_WEB_PREFIX}${workspaceId}`,
        JSON.stringify(bundle),
      );
    } catch {
      // Ignore quota errors
    }
    return;
  }

  if (isNativeRuntime()) {
    const db = await openSqliteIfNative();
    if (db) {
      await db.runAsync(
        `INSERT INTO shared_workspace_snapshots (workspace_id, snapshot_json, splits_json, settlements_json, outbox_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           snapshot_json = excluded.snapshot_json,
           splits_json = excluded.splits_json,
           settlements_json = excluded.settlements_json,
           outbox_json = excluded.outbox_json,
           updated_at = excluded.updated_at`,
        [
          workspaceId,
          JSON.stringify(bundle.snapshot),
          JSON.stringify(bundle.splits),
          JSON.stringify(bundle.settlements),
          JSON.stringify(bundle.outbox),
          nowIso,
        ],
      );
    }
  }
}

/**
 * Permanently removes a revoked or deleted shared workspace's cached data from
 * local device storage without ever touching personal workspace records.
 */
export async function purgeSharedWorkspaceLocalData(workspaceId: string): Promise<void> {
  if (!workspaceId || workspaceId === PERSONAL_WORKSPACE_ID) return;
  memorySharedBundles.delete(workspaceId);

  if (hasWebStorage()) {
    try {
      window.localStorage.removeItem(`${SHARED_SNAPSHOT_WEB_PREFIX}${workspaceId}`);
    } catch {
      // Ignore
    }
    return;
  }

  if (isNativeRuntime()) {
    const db = await openSqliteIfNative();
    if (db) {
      await db.runAsync(
        'DELETE FROM shared_workspace_snapshots WHERE workspace_id = ?',
        [workspaceId],
      );
    }
  }
}

export function resetWorkspaceMemoryCacheForTests(): void {
  memoryMeta = null;
  memorySharedBundles.clear();
}
