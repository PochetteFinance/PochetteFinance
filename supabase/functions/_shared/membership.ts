type Env = (key: string) => string | undefined;

export type RequiredEntitlementTier = 'plus' | 'pro';

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 5_000;

interface EntitlementRow {
  tier?: string;
  status?: string;
  expires_at?: string | null;
}

interface GrantRow {
  tier?: string;
  status?: string;
  expires_at?: string;
}

function tierSatisfies(actual: string | undefined, required: RequiredEntitlementTier): boolean {
  if (required === 'pro') return actual === 'pro';
  return actual === 'plus' || actual === 'pro';
}

function isFutureIso(iso: string | null | undefined, nowMs: number): boolean {
  if (!iso) return true;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && ts > nowMs;
}

async function checkSupabaseEntitlement(
  env: Env,
  send: typeof fetch,
  userId: string,
  requiredTier: RequiredEntitlementTier,
  nowMs: number,
): Promise<{ ok: boolean; validUntil?: number }> {
  const supabaseUrl = env('SUPABASE_URL')?.trim().replace(/\/+$/, '');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!supabaseUrl || !serviceKey) return { ok: false };

  const headers = {
    apikey: serviceKey,
    Authorization: 'Bearer ' + serviceKey,
  };

  try {
    const [entRes, grantRes] = await Promise.all([
      send(
        `${supabaseUrl}/rest/v1/user_entitlements?user_id=eq.${encodeURIComponent(userId)}&select=tier,status,expires_at&limit=1`,
        { headers, signal: AbortSignal.timeout(4000) },
      ),
      send(
        `${supabaseUrl}/rest/v1/user_entitlement_grants?user_id=eq.${encodeURIComponent(userId)}&status=eq.active&select=tier,status,expires_at`,
        { headers, signal: AbortSignal.timeout(4000) },
      ),
    ]);

    let bestUntil: number | undefined;

    if (entRes.ok) {
      const rows = (await entRes.json()) as EntitlementRow[];
      const row = rows[0];
      if (row && row.status === 'active' && tierSatisfies(row.tier, requiredTier) && isFutureIso(row.expires_at, nowMs)) {
        const exp = row.expires_at ? Date.parse(row.expires_at) : nowMs + CACHE_TTL_MS;
        bestUntil = Math.min(nowMs + CACHE_TTL_MS, exp);
      }
    }

    if (grantRes.ok) {
      const grants = (await grantRes.json()) as GrantRow[];
      for (const g of grants) {
        if (g.status === 'active' && tierSatisfies(g.tier, requiredTier) && isFutureIso(g.expires_at, nowMs)) {
          const exp = g.expires_at ? Date.parse(g.expires_at) : nowMs + CACHE_TTL_MS;
          const candidate = Math.min(nowMs + CACHE_TTL_MS, exp);
          bestUntil = bestUntil === undefined ? candidate : Math.max(bestUntil, candidate);
        }
      }
    }

    return bestUntil !== undefined ? { ok: true, validUntil: bestUntil } : { ok: false };
  } catch {
    return { ok: false };
  }
}

export function entitlementGate(
  env: Env,
  requiredTier: RequiredEntitlementTier = 'pro',
  send = fetch,
) {
  const activeCache = new Map<string, number>();

  return async (userId: string): Promise<200 | 403 | 503> => {
    // Roll out both functions before enabling strict enforcement.
    const mode = env('POCHETTE_REQUIRE_PLUS');
    if (!mode || mode === 'false') return 200;
    if (mode !== 'true') return 503;

    const now = Date.now();
    const cacheKey = `${requiredTier}:${userId}`;
    const cachedUntil = activeCache.get(cacheKey);
    if (cachedUntil !== undefined) {
      if (cachedUntil > now) return 200;
      activeCache.delete(cacheKey);
    }

    // 1. Check authoritative Supabase entitlements + temporary referral grants first (if configured).
    const dbCheck = await checkSupabaseEntitlement(env, send, userId, requiredTier, now);
    if (dbCheck.ok && dbCheck.validUntil !== undefined) {
      if (activeCache.size >= MAX_CACHE_ENTRIES) {
        for (const [k, exp] of activeCache) if (exp <= now) activeCache.delete(k);
        if (activeCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = activeCache.keys().next().value;
          if (oldest !== undefined) activeCache.delete(oldest);
        }
      }
      activeCache.set(cacheKey, dbCheck.validUntil);
      return 200;
    }

    // 2. Check RevenueCat v2 active entitlements when configured.
    const project = env('RC_PROJECT_ID');
    const proEntitlement = env('RC_PRO_ENTITLEMENT_ID');
    const plusEntitlement = env('RC_PLUS_ENTITLEMENT_ID');
    const secret = env('RC_SECRET_KEY');
    if (!project || !proEntitlement || !secret) return 503;

    try {
      const url = 'https://api.revenuecat.com/v2/projects/' + encodeURIComponent(project)
        + '/customers/' + encodeURIComponent(userId) + '/active_entitlements';
      const response = await send(url, {
        headers: { Authorization: 'Bearer ' + secret },
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 404) return 403;
      if (!response.ok) return 503;
      const { items } = await response.json();
      if (!Array.isArray(items)) return 503;

      const acceptedIds = requiredTier === 'pro'
        ? [proEntitlement]
        : [proEntitlement, ...(plusEntitlement ? [plusEntitlement] : [])];

      const match = items.find(
        (item: { entitlement_id?: string; expires_at?: number | null }) =>
          item?.entitlement_id &&
          acceptedIds.includes(item.entitlement_id) &&
          (item.expires_at === null || (typeof item.expires_at === 'number' && item.expires_at > now)),
      );
      if (!match) return 403;

      const ttlUntil = now + CACHE_TTL_MS;
      const validUntil = typeof match.expires_at === 'number'
        ? Math.min(ttlUntil, match.expires_at)
        : ttlUntil;
      if (activeCache.size >= MAX_CACHE_ENTRIES) {
        for (const [k, exp] of activeCache) if (exp <= now) activeCache.delete(k);
        if (activeCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = activeCache.keys().next().value;
          if (oldest !== undefined) activeCache.delete(oldest);
        }
      }
      activeCache.set(cacheKey, validUntil);
      return 200;
    } catch {
      return 503;
    }
  };
}

/** Backwards-compatible Pro gate used by ai-assistant and ai-advisor. */
export function membershipGate(env: Env, send = fetch) {
  return entitlementGate(env, 'pro', send);
}
