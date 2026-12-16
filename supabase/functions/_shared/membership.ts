type Env = (key: string) => string | undefined;

const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 5_000;

export function membershipGate(env: Env, send = fetch) {
  const activeCache = new Map<string, number>();

  return async (userId: string): Promise<200 | 403 | 503> => {
    // Roll out both functions before enabling the storefront.
    const mode = env('POCHETTE_REQUIRE_PLUS');
    if (!mode || mode === 'false') return 200;
    const project = env('RC_PROJECT_ID');
    const entitlement = env('RC_PRO_ENTITLEMENT_ID');
    const secret = env('RC_SECRET_KEY');
    if (mode !== 'true' || !project || !entitlement || !secret) return 503;

    const now = Date.now();
    const cachedUntil = activeCache.get(userId);
    if (cachedUntil !== undefined) {
      if (cachedUntil > now) return 200;
      activeCache.delete(userId);
    }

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
      const match = items.find(item => item?.entitlement_id === entitlement &&
        (item.expires_at === null || (typeof item.expires_at === 'number' && item.expires_at > now)));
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
      activeCache.set(userId, validUntil);
      return 200;
    } catch {
      return 503;
    }
  };
}