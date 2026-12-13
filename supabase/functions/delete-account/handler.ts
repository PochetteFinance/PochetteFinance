const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

const CHILD_FIRST_TABLES = [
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

      // 2. Delete all user rows in strict child-before-parent FK order so ON DELETE RESTRICT
      // on transactions.account_id and recurring_rules.account_id never blocks auth user deletion.
      for (const table of CHILD_FIRST_TABLES) {
        const delRes = await send(
          `${url}/rest/v1/${table}?user_id=eq.${encodeURIComponent(user.id)}`,
          {
            method: 'DELETE',
            headers: adminHeaders,
            signal,
            redirect: 'error',
          },
        );
        // Ignore 404 for user_sync_state if 002_sync_v2 migration hasn't been applied yet
        if (!delRes.ok && !(table === 'user_sync_state' && delRes.status === 404)) {
          const text = await delRes.text().catch(() => '');
          return reply(500, { error: `Could not clear ${table}: ${text || delRes.status}` });
        }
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
