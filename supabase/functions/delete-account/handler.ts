const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

const CHILD_FIRST_TABLES = [
  'expense_split_participants',
  'expense_splits',
  'expense_settlements',
  'recurring_occurrences',
  'goal_contributions',
  'transactions',
  'budgets',
  'recurring_rules',
  'savings_goals',
  'vehicles',
  'exchange_rates',
  'accounts',
  'categories',
  'workspace_sync_state',
] as const;

const LEGACY_USER_TABLES = [
  'recurring_occurrences',
  'goal_contributions',
  'transactions',
  'budgets',
  'recurring_rules',
  'savings_goals',
  'vehicles',
  'exchange_rates',
  'accounts',
  'categories',
  'user_sync_state',
] as const;

function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

interface OwnedWorkspaceRow {
  id: string;
  name: string;
  is_personal: boolean;
  status: string;
}

export function createDeleteAccountHandler(
  env: (name: string) => string | undefined,
  send: typeof fetch = fetch,
) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method !== 'POST') {
      return reply(405, { error: 'POST required.' });
    }

    const authorization = req.headers.get('authorization');
    if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
      return reply(401, { error: 'Sign in first.' });
    }

    const url = env('SUPABASE_URL')?.replace(/\/+$/, '');
    const anonKey = env('SUPABASE_ANON_KEY');
    const serviceRoleKey = env('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !anonKey || !serviceRoleKey) {
      return reply(503, { error: 'Account deletion is not configured on the server.' });
    }

    let body: { forceDeleteOwnedSharedWorkspaces?: boolean } = {};
    try {
      body = (await req.json()) as { forceDeleteOwnedSharedWorkspaces?: boolean };
    } catch {
      body = {};
    }

    const signal = AbortSignal.timeout(25_000);
    try {
      // 1. Verify the caller's JWT with Supabase Auth
      const authRes = await send(`${url}/auth/v1/user`, {
        headers: { authorization, apikey: anonKey },
        signal,
        redirect: 'error',
      });
      if (!authRes.ok) {
        return reply(authRes.status >= 500 ? 503 : 401, { error: 'Could not verify session.' });
      }
      const user = (await authRes.json()) as { id?: string; is_anonymous?: boolean };
      if (!user?.id || user.is_anonymous) {
        return reply(401, { error: 'Sign in first.' });
      }

      const adminHeaders = {
        authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        'content-type': 'application/json',
      };

      // 2. Check owned workspaces (if 004_shared_pochettes migration is applied)
      const wsRes = await send(
        `${url}/rest/v1/workspaces?owner_user_id=eq.${encodeURIComponent(user.id)}&deleted_at=is.null&select=id,name,is_personal,status`,
        {
          headers: adminHeaders,
          signal,
          redirect: 'error',
        },
      );

      if (wsRes.ok) {
        const ownedWorkspaces = (await wsRes.json()) as OwnedWorkspaceRow[];
        const activeOwnedShared = ownedWorkspaces.filter(
          (w) => !w.is_personal && w.status !== 'archived',
        );

        // Require explicit handling of active owned shared workspaces so co-members'
        // collaborative records are never silently destroyed.
        if (activeOwnedShared.length > 0 && !body.forceDeleteOwnedSharedWorkspaces) {
          return reply(409, {
            error: 'Transfer ownership or archive your active shared Pochettes before deleting your account.',
            code: 'OWNED_SHARED_WORKSPACES_ACTIVE',
            ownedSharedWorkspaces: activeOwnedShared.map((w) => ({ id: w.id, name: w.name })),
          });
        }

        // Anonymize deleted-user attribution inside OTHER members' shared workspaces
        // while preserving legitimate collaborative financial history.
        await send(
          `${url}/rest/v1/transactions?created_by=eq.${encodeURIComponent(user.id)}`,
          {
            method: 'PATCH',
            headers: adminHeaders,
            body: JSON.stringify({ created_by_name: 'Former member' }),
            signal,
            redirect: 'error',
          },
        );
        await send(
          `${url}/rest/v1/workspace_activity?actor_user_id=eq.${encodeURIComponent(user.id)}`,
          {
            method: 'PATCH',
            headers: adminHeaders,
            body: JSON.stringify({ actor_name: 'Former member' }),
            signal,
            redirect: 'error',
          },
        );

        // Delete financial data for all workspaces owned by this user in strict FK order
        for (const ws of ownedWorkspaces) {
          for (const table of CHILD_FIRST_TABLES) {
            const delRes = await send(
              `${url}/rest/v1/${table}?workspace_id=eq.${encodeURIComponent(ws.id)}`,
              {
                method: 'DELETE',
                headers: adminHeaders,
                signal,
                redirect: 'error',
              },
            );
            if (!delRes.ok && delRes.status !== 404) {
              const text = await delRes.text().catch(() => '');
              return reply(500, { error: `Could not clear ${table}: ${text || delRes.status}` });
            }
          }
          await send(
            `${url}/rest/v1/workspaces?id=eq.${encodeURIComponent(ws.id)}`,
            {
              method: 'DELETE',
              headers: adminHeaders,
              signal,
              redirect: 'error',
            },
          );
        }

        // Remove membership rows from any joined shared workspaces
        await send(
          `${url}/rest/v1/workspace_members?user_id=eq.${encodeURIComponent(user.id)}`,
          {
            method: 'DELETE',
            headers: adminHeaders,
            signal,
            redirect: 'error',
          },
        );
        await send(
          `${url}/rest/v1/user_sync_state?user_id=eq.${encodeURIComponent(user.id)}`,
          {
            method: 'DELETE',
            headers: adminHeaders,
            signal,
            redirect: 'error',
          },
        );
      } else if (wsRes.status === 404) {
        // Pre-004 schema fallback: delete strictly by user_id in child-before-parent order
        for (const table of LEGACY_USER_TABLES) {
          const delRes = await send(
            `${url}/rest/v1/${table}?user_id=eq.${encodeURIComponent(user.id)}`,
            {
              method: 'DELETE',
              headers: adminHeaders,
              signal,
              redirect: 'error',
            },
          );
          if (!delRes.ok && !(table === 'user_sync_state' && delRes.status === 404)) {
            const text = await delRes.text().catch(() => '');
            return reply(500, { error: `Could not clear ${table}: ${text || delRes.status}` });
          }
        }
      } else {
        const text = await wsRes.text().catch(() => '');
        return reply(500, { error: `Could not inspect workspaces: ${text || wsRes.status}` });
      }

      // 3. Permanently delete the Supabase Auth user
      const deleteUserRes = await send(
        `${url}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
        {
          method: 'DELETE',
          headers: adminHeaders,
          signal,
          redirect: 'error',
        },
      );
      if (!deleteUserRes.ok) {
        const text = await deleteUserRes.text().catch(() => '');
        return reply(500, { error: `Could not delete auth account: ${text || deleteUserRes.status}` });
      }

      return reply(200, { ok: true, deletedUserId: user.id });
    } catch (err) {
      return reply(502, {
        error: err instanceof Error ? err.message : 'Account deletion failed.',
      });
    }
  };
}
