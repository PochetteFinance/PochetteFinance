// Future RevenueCat / Billing Provider Webhook Endpoint.
//
// IMPORTANT:
// - Stays explicitly disabled (HTTP 503) until BILLING_WEBHOOK_SECRET and
//   Supabase service-role credentials are configured server-side.
// - Never trusts client calls.
// - Handles duplicate, out-of-order, sandbox/test, refund, and chargeback
//   events idempotently via `public.process_verified_billing_event`.

const HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

type Env = (name: string) => string | undefined;
type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const PROVIDER_EVENT_MAP: Record<string, string> = {
  INITIAL_PURCHASE: 'initial_purchase',
  NON_RENEWING_PURCHASE: 'initial_purchase',
  RENEWAL: 'renewal',
  CANCELLATION: 'cancellation',
  EXPIRATION: 'expiration',
  REFUND: 'refund',
  CHARGEBACK: 'chargeback',
  BILLING_ISSUE: 'billing_issue',
};

export interface BillingEventProcessorInput {
  provider: string;
  providerEventId: string;
  eventType: string;
  userId: string;
  productId: string | null;
  providerProductId: string;
  transactionId: string;
  eventTimestampIso: string;
  expiresAtIso: string | null;
  isSandbox: boolean;
  offerCampaignId: string | null;
}

/**
 * Maps RevenueCat / store product identifiers configured via environment JSON
 * (e.g. `BILLING_PRODUCT_MAP_JSON`) into internal Pochette product IDs.
 * Never invents hardcoded store SKUs.
 */
export function mapProviderProductId(
  providerProductId: string,
  productMapJson?: string,
): string | null {
  if (!productMapJson) return null;
  try {
    const parsed = JSON.parse(productMapJson) as Record<string, unknown>;
    const mapped = parsed?.[providerProductId];
    return typeof mapped === 'string' && mapped.trim() ? mapped.trim() : null;
  } catch {
    return null;
  }
}

export function createBillingWebhookHandler(env: Env, send: FetchLike = fetch) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return reply(405, { error: 'POST required.' });

    const secret = env('BILLING_WEBHOOK_SECRET')?.trim();
    const supabaseUrl = env('SUPABASE_URL')?.trim().replace(/\/+$/, '');
    const serviceRoleKey = env('SUPABASE_SERVICE_ROLE_KEY')?.trim();

    if (!secret || !supabaseUrl || !serviceRoleKey) {
      return reply(503, {
        code: 'billing_webhook_not_configured',
        error: 'Billing webhook is not configured yet.',
      });
    }

    const authHeader = req.headers.get('authorization')?.trim() ?? '';
    const expectedBearer = `Bearer ${secret}`;
    if (!timingSafeEqual(authHeader, expectedBearer) && !timingSafeEqual(authHeader, secret)) {
      return reply(401, { error: 'Unauthorized webhook signature.' });
    }

    let raw: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return reply(400, { error: 'Invalid JSON payload.' });
      }
      raw = parsed as Record<string, unknown>;
    } catch {
      return reply(400, { error: 'Invalid JSON payload.' });
    }

    const event = (raw.event && typeof raw.event === 'object' ? raw.event : raw) as Record<
      string,
      unknown
    >;
    const rawType = typeof event.type === 'string' ? event.type.toUpperCase() : '';
    const eventType = PROVIDER_EVENT_MAP[rawType];
    const providerEventId = typeof event.id === 'string' ? event.id.trim() : '';
    const userId = typeof event.app_user_id === 'string' ? event.app_user_id.trim() : '';
    const providerProductId = typeof event.product_id === 'string' ? event.product_id.trim() : '';
    const transactionId =
      typeof event.transaction_id === 'string' ? event.transaction_id.trim() : providerEventId;
    const isSandbox =
      String(event.environment ?? '').toUpperCase() === 'SANDBOX' || Boolean(event.is_sandbox);

    if (!eventType || !providerEventId || !userId || !providerProductId) {
      return reply(400, { error: 'Missing required billing event fields.' });
    }

    const eventMs =
      typeof event.event_timestamp_ms === 'number' ? event.event_timestamp_ms : Date.now();
    const expiresMs =
      typeof event.expiration_at_ms === 'number' ? event.expiration_at_ms : null;

    const internalProductId = mapProviderProductId(
      providerProductId,
      env('BILLING_PRODUCT_MAP_JSON'),
    );
    const offerCampaignId =
      internalProductId === 'pochette_pro_yearly' && event.offer_code === 'pro_annual_launch'
        ? 'pro_annual_launch'
        : internalProductId === 'pochette_plus_lifetime' && event.offer_code === 'plus_lifetime_launch'
          ? 'plus_lifetime_launch'
          : null;

    // Sanitized audit metadata only — never log payment tokens or PII.
    const sanitized = {
      raw_type: rawType,
      store: typeof event.store === 'string' ? event.store : null,
      environment: isSandbox ? 'SANDBOX' : 'PRODUCTION',
      product_mapped: Boolean(internalProductId),
    };

    const rpcRes = await send(`${supabaseUrl}/rest/v1/rpc/process_verified_billing_event`, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_provider: env('BILLING_PROVIDER')?.trim() || 'revenuecat',
        p_provider_event_id: providerEventId,
        p_event_type: eventType,
        p_user_id: userId,
        p_product_id: internalProductId,
        p_provider_product_id: providerProductId,
        p_transaction_id: transactionId,
        p_event_timestamp: new Date(eventMs).toISOString(),
        p_expires_at: expiresMs ? new Date(expiresMs).toISOString() : null,
        p_is_sandbox: isSandbox,
        p_offer_campaign_id: offerCampaignId,
        p_payload_sanitized: sanitized,
      }),
    });

    if (!rpcRes.ok) {
      return reply(502, { error: 'Could not persist billing event.' });
    }

    const rows = (await rpcRes.json()) as { processed: boolean; outcome: string }[];
    const result = rows[0] ?? { processed: false, outcome: 'unknown' };
    return reply(200, { ok: true, ...result });
  };
}
