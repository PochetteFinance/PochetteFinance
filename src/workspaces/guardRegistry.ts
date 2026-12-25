import type { WorkspaceAccessCapabilities } from '@/types/workspaces';

export type WorkspaceAccessResolver = (workspaceId: string) => WorkspaceAccessCapabilities | null;

let accessResolver: WorkspaceAccessResolver | null = null;

/**
 * Registers the workspace store's access evaluator so the finance ledger store
 * can synchronously enforce workspace roles, permissions, and read-only states
 * without creating a circular module import.
 */
export function registerWorkspaceAccessResolver(resolver: WorkspaceAccessResolver): void {
  accessResolver = resolver;
}

export function resolveRegisteredWorkspaceAccess(
  workspaceId: string,
): WorkspaceAccessCapabilities | null {
  return accessResolver ? accessResolver(workspaceId) : null;
}
