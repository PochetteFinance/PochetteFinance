type Env = (key: string) => string | undefined;

export function membershipGate(env: Env, send = fetch) {
  return async (userId: string): Promise<200 | 403 | 503> => {
    // Roll out both functions before enabling the storefront.
    const mode = env('POCHETTE_REQUIRE_PLUS');
    if (!mode || mode === 'false') return 200;
    const project = env('RC_PROJECT_ID');
    const entitlement = env('RC_PRO_ENTITLEMENT_ID');
    const secret = env('RC_SECRET_KEY');
    if (mode !== 'true' || !project || !entitlement || !secret) return 503;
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
      return items.some(item => item?.entitlement_id === entitlement &&
        (item.expires_at === null || (typeof item.expires_at === 'number' && item.expires_at > Date.now()))) ? 200 : 403;
    } catch {
      return 503;
    }
  };
}