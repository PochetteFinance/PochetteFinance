// Server-side monetization, launch offer, promo-code validation, and referral handler.
// Runs in Supabase Edge Functions (Deno) and is pure-function testable in Node/Jest.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const MAX_BODY_BYTES = 16_384;
const PROMO_RATE_LIMIT_MAX = 10;
const PROMO_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const REFERRAL_PAID_ANNUAL_CAP = 6;
const PRO_LAUNCH_CAP = 1_000;

type Env = (name: string) => string | undefined;
type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: CORS_HEADERS });
}

function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function formatDiscountLabel(row: {
  discount_type: 'fixed_amount' | 'percentage';
  discount_amount_minor?: number | null;
  discount_percent?: number | null;
  currency_code?: string | null;
}): string {
  if (row.discount_type === 'fixed_amount') {
    const minor = row.discount_amount_minor ?? 0;
    const currency = row.currency_code || 'USD';
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).format(minor / 100);
    return `${formatted} off`;
  }
  const pct = Math.max(0, Math.min(100, Math.round(row.discount_percent ?? 0)));
  return `${pct}% off`;
}

export function createMonetizationHandler(env: Env, send: FetchLike = fetch) {
  const promoAttempts = new Map<string, { count: number; resetAt: number }>();

  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (req.method !== 'POST') return reply(405, { ok: false, error: 'POST required.' });

    const authorization = req.headers.get('authorization');
    if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
      return reply(401, { ok: false, code: 'unauthenticated', error: 'Sign in first.' });
    }

    const supabaseUrl = env('SUPABASE_URL')?.trim().replace(/\/+$/, '');
    const anonKey = env('SUPABASE_ANON_KEY')?.trim();
    const serviceRoleKey = env('SUPABASE_SERVICE_ROLE_KEY')?.trim();
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return reply(503, {
        ok: false,
        code: 'backend_unavailable',
        error: 'Monetization backend is not configured.',
      });
    }

    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return reply(413, { ok: false, error: 'Payload too large.' });
    }
    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return reply(400, { ok: false, error: 'Invalid JSON body.' });
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return reply(400, { ok: false, error: 'Invalid JSON body.' });
    }

    const signal = AbortSignal.timeout(12_000);
    const authRes = await send(`${supabaseUrl}/auth/v1/user`, {
      headers: { authorization, apikey: anonKey },
      signal,
    });
    if (!authRes.ok) {
      return reply(authRes.status >= 500 ? 503 : 401, {
        ok: false,
        code: 'unauthenticated',
        error: 'Could not verify session.',
      });
    }
    const user = (await authRes.json()) as { id?: string; is_anonymous?: boolean };
    if (!user?.id || user.is_anonymous) {
      return reply(401, { ok: false, code: 'unauthenticated', error: 'Sign in first.' });
    }

    const serviceHeaders = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    };
    const userHeaders = {
      apikey: anonKey,
      Authorization: authorization,
      'Content-Type': 'application/json',
    };

    const billingConfigured = Boolean(
      env('BILLING_PROVIDER')?.trim() === 'revenuecat' &&
        env('RC_PROJECT_ID')?.trim() &&
        env('RC_SECRET_KEY')?.trim(),
    );

    const action = typeof body.action === 'string' ? body.action : '';

    // ------------------------------------------------------------------------
    // 1. get_status — Authoritative entitlements, launch offer & promo status
    // ------------------------------------------------------------------------
    if (action === 'get_status') {
      const nowIso = new Date().toISOString();
      const [entRes, grantsRes, campaignRes, activePromoRes, activeAccessCodeRes] = await Promise.all([
        send(
          `${supabaseUrl}/rest/v1/user_entitlements?user_id=eq.${encodeURIComponent(user.id)}&select=tier,status,provider,product_id,provider_product_id,has_plus_lifetime,will_renew,starts_at,expires_at,management_url&limit=1`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/user_entitlement_grants?user_id=eq.${encodeURIComponent(user.id)}&status=eq.active&expires_at=gt.${encodeURIComponent(nowIso)}&select=tier,source,starts_at,expires_at`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/offer_campaigns?id=in.(pro_annual_launch,plus_lifetime_launch)&select=id,max_redemptions,completed_count,billing_enabled,status`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/promo_codes?status=eq.active&select=id&limit=1`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/access_promo_codes?status=eq.active&select=id&limit=1`,
          { headers: serviceHeaders, signal },
        ),
      ]);

      const verifiedEntitlements: Record<string, unknown>[] = [];
      let hadPriorPaidPurchase = false;

      if (entRes.ok) {
        const rows = (await entRes.json()) as {
          tier: string;
          status: string;
          product_id?: string | null;
          provider_product_id?: string | null;
          has_plus_lifetime?: boolean;
          will_renew?: boolean;
          starts_at?: string | null;
          expires_at?: string | null;
          management_url?: string | null;
        }[];
        const row = rows[0];
        if (row) {
          hadPriorPaidPurchase = row.tier !== 'free' || Boolean(row.has_plus_lifetime);
          if (row.status === 'active' && (row.tier === 'plus' || row.tier === 'pro')) {
            verifiedEntitlements.push({
              tier: row.tier,
              source: 'billing_provider',
              productId: row.product_id ?? undefined,
              providerProductId: row.provider_product_id ?? undefined,
              grantsLifetimePlus: Boolean(row.has_plus_lifetime),
              startsAt: row.starts_at ?? undefined,
              expiresAt: row.expires_at ?? null,
              willRenew: Boolean(row.will_renew),
              managementUrl: row.management_url ?? null,
            });
          }
        }
      }

      if (grantsRes.ok) {
        const grants = (await grantsRes.json()) as {
          tier: string;
          source: string;
          starts_at: string;
          expires_at: string;
        }[];
        for (const g of grants) {
          if (g.tier === 'plus' || g.tier === 'pro') {
            verifiedEntitlements.push({
              tier: g.tier,
              source: g.source,
              startsAt: g.starts_at,
              expiresAt: g.expires_at,
              willRenew: false,
            });
          }
        }
      }

      const resolveCampaignStatus = (
        campaignId: 'pro_annual_launch' | 'plus_lifetime_launch',
        campaigns: {
          id: string;
          max_redemptions: number;
          completed_count: number;
          billing_enabled: boolean;
          status: string;
        }[],
      ) => {
        const c = campaigns.find((item) => item.id === campaignId);
        let state:
          | 'configured_awaiting_billing'
          | 'eligible'
          | 'cap_reached'
          | 'ineligible'
          | 'unavailable' = 'configured_awaiting_billing';
        let completedCount: number | undefined;
        const cap = c?.max_redemptions ?? PRO_LAUNCH_CAP;

        if (c) {
          if (!billingConfigured || !c.billing_enabled) {
            state = 'configured_awaiting_billing';
          } else if (c.status === 'cap_reached' || c.completed_count >= c.max_redemptions) {
            state = 'cap_reached';
            completedCount = c.completed_count;
          } else if (c.status !== 'active') {
            state = 'unavailable';
          } else if (hadPriorPaidPurchase) {
            state = 'ineligible';
            completedCount = c.completed_count;
          } else {
            state = 'eligible';
            completedCount = c.completed_count;
          }
        }

        return {
          campaignId,
          state,
          cap,
          ...(completedCount !== undefined ? { completedCount } : {}),
          introPriceUsdFormatted: '$29.99',
          renewalPriceUsdFormatted: '$39.99',
          note:
            state === 'configured_awaiting_billing'
              ? 'Configured, awaiting billing integration.'
              : undefined,
        };
      };

      const campaigns = campaignRes.ok
        ? ((await campaignRes.json()) as {
            id: string;
            max_redemptions: number;
            completed_count: number;
            billing_enabled: boolean;
            status: string;
          }[])
        : [];

      const activePromos = activePromoRes.ok ? ((await activePromoRes.json()) as unknown[]) : [];
      const activeAccessCodes = activeAccessCodeRes.ok
        ? ((await activeAccessCodeRes.json()) as unknown[])
        : [];
      const promoCodesConfigured =
        activeAccessCodes.length > 0 || (billingConfigured && activePromos.length > 0);

      return reply(200, {
        ok: true,
        data: {
          billingConfigured,
          promoCodesConfigured,
          hadPriorPaidPurchase,
          verifiedEntitlements,
          launchOffer: resolveCampaignStatus('pro_annual_launch', campaigns),
          plusLifetimeLaunchOffer: resolveCampaignStatus('plus_lifetime_launch', campaigns),
        },
      });
    }

    // ------------------------------------------------------------------------
    // 1b. redeem_access_code — Rate-limited tester/family access promo code
    // ------------------------------------------------------------------------
    if (action === 'redeem_access_code') {
      const nowMs = Date.now();
      for (const [k, v] of promoAttempts) if (v.resetAt <= nowMs) promoAttempts.delete(k);
      const bucket = promoAttempts.get(user.id) ?? {
        count: 0,
        resetAt: nowMs + PROMO_RATE_LIMIT_WINDOW_MS,
      };
      if (bucket.count >= PROMO_RATE_LIMIT_MAX) {
        return reply(429, {
          ok: false,
          outcome: 'rate_limited',
          message: 'Too many promo attempts. Please try again later.',
        });
      }
      bucket.count += 1;
      promoAttempts.set(user.id, bucket);

      const code = normalizeCode(body.code);
      if (!code) {
        return reply(200, {
          ok: false,
          outcome: 'invalid',
          message: 'Enter a promo code.',
        });
      }

      const rpcRes = await send(`${supabaseUrl}/rest/v1/rpc/redeem_access_promo_code`, {
        method: 'POST',
        headers: serviceHeaders,
        body: JSON.stringify({ p_user_id: user.id, p_code: code }),
        signal,
      });

      if (!rpcRes.ok) {
        return reply(503, {
          ok: false,
          outcome: 'unavailable',
          message: 'Promo-code redemption is temporarily unavailable.',
        });
      }

      const result = (await rpcRes.json().catch(() => null)) as Record<string, unknown> | null;
      if (!result || typeof result.outcome !== 'string') {
        return reply(503, {
          ok: false,
          outcome: 'unavailable',
          message: 'Promo-code redemption is temporarily unavailable.',
        });
      }
      return reply(200, result);
    }

    // ------------------------------------------------------------------------
    // 2. validate_promo — Rate-limited, server-authoritative promo validation
    // ------------------------------------------------------------------------
    if (action === 'validate_promo') {
      const nowMs = Date.now();
      for (const [k, v] of promoAttempts) if (v.resetAt <= nowMs) promoAttempts.delete(k);
      const bucket = promoAttempts.get(user.id) ?? {
        count: 0,
        resetAt: nowMs + PROMO_RATE_LIMIT_WINDOW_MS,
      };
      if (bucket.count >= PROMO_RATE_LIMIT_MAX) {
        return reply(429, {
          outcome: 'rate_limited',
          code: normalizeCode(body.code),
          checkoutRedeemable: false,
          message: 'Too many promo attempts. Please try again later.',
        });
      }
      bucket.count += 1;
      promoAttempts.set(user.id, bucket);

      const code = normalizeCode(body.code);
      const targetPlan = body.targetPlan === 'pro' ? 'pro' : body.targetPlan === 'plus' ? 'plus' : null;
      const purchaseType =
        body.purchaseType === 'subscription_monthly' ||
        body.purchaseType === 'subscription_yearly' ||
        body.purchaseType === 'one_time'
          ? body.purchaseType
          : null;
      const launchOfferApplied = Boolean(body.launchOfferApplied);

      if (!code || !targetPlan || !purchaseType) {
        return reply(200, {
          outcome: 'invalid',
          code,
          checkoutRedeemable: false,
          message: 'This promo code is not valid.',
        });
      }

      const promoRes = await send(
        `${supabaseUrl}/rest/v1/promo_codes?code=eq.${encodeURIComponent(code)}&select=*&limit=1`,
        { headers: serviceHeaders, signal },
      );
      if (!promoRes.ok) {
        return reply(503, {
          outcome: 'unavailable',
          code,
          checkoutRedeemable: false,
          message: 'Promo validation is temporarily unavailable.',
        });
      }
      const rows = (await promoRes.json()) as {
        id: string;
        code: string;
        campaign_id: string;
        eligible_plans: string[];
        eligible_purchase_types: string[];
        discount_type: 'fixed_amount' | 'percentage';
        discount_amount_minor: number | null;
        discount_percent: number | null;
        currency_code: string;
        starts_at: string | null;
        expires_at: string | null;
        max_redemptions: number | null;
        current_redemptions: number;
        per_user_limit: number | null;
        new_customer_only: boolean;
        status: 'active' | 'paused' | 'expired';
        stackable: boolean;
        attribution_tag: string | null;
      }[];
      const promo = rows[0];
      if (!promo) {
        return reply(200, {
          outcome: 'invalid',
          code,
          checkoutRedeemable: false,
          message: 'This promo code is not valid.',
        });
      }

      if (promo.status === 'paused') {
        return reply(200, {
          outcome: 'ineligible',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'This promo code is currently paused.',
        });
      }

      if (promo.status === 'expired' || (promo.expires_at && Date.parse(promo.expires_at) <= nowMs)) {
        return reply(200, {
          outcome: 'expired',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'This promo code has expired.',
        });
      }

      if (promo.starts_at && Date.parse(promo.starts_at) > nowMs) {
        return reply(200, {
          outcome: 'ineligible',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'This promo code is not active yet.',
        });
      }

      if (promo.max_redemptions !== null && promo.current_redemptions >= promo.max_redemptions) {
        return reply(200, {
          outcome: 'exhausted',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'This promo code has reached its redemption limit.',
        });
      }

      // Check per-user usage & first-purchase eligibility strictly from server tables
      const [userRedRes, userEntRes] = await Promise.all([
        send(
          `${supabaseUrl}/rest/v1/promo_code_redemptions?promo_code_id=eq.${encodeURIComponent(promo.id)}&user_id=eq.${encodeURIComponent(user.id)}&status=eq.completed&select=id`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/user_entitlements?user_id=eq.${encodeURIComponent(user.id)}&select=tier,has_plus_lifetime&limit=1`,
          { headers: serviceHeaders, signal },
        ),
      ]);

      const userRedemptions = userRedRes.ok ? ((await userRedRes.json()) as unknown[]).length : 0;
      if (promo.per_user_limit !== null && userRedemptions >= promo.per_user_limit) {
        return reply(200, {
          outcome: 'already_used',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'You have already used this promo code.',
        });
      }

      const entRows = userEntRes.ok
        ? ((await userEntRes.json()) as { tier?: string; has_plus_lifetime?: boolean }[])
        : [];
      const isNewCustomer = !entRows[0] || (entRows[0].tier === 'free' && !entRows[0].has_plus_lifetime);
      if (promo.new_customer_only && !isNewCustomer) {
        return reply(200, {
          outcome: 'ineligible',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'This promo code is only available for first-time subscribers.',
        });
      }

      if (
        !promo.eligible_plans.includes(targetPlan) ||
        !promo.eligible_purchase_types.includes(purchaseType)
      ) {
        return reply(200, {
          outcome: 'ineligible',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'This promo code does not apply to the selected plan or billing period.',
        });
      }

      if (!promo.stackable && launchOfferApplied) {
        return reply(200, {
          outcome: 'not_stackable',
          code: promo.code,
          checkoutRedeemable: false,
          message: 'Promo codes cannot be combined with the Pro launch offer or other discounts.',
        });
      }

      const discountLabel = formatDiscountLabel(promo);

      if (!billingConfigured) {
        return reply(200, {
          outcome: 'billing_not_configured',
          code: promo.code,
          campaignId: promo.campaign_id,
          attributionTag: promo.attribution_tag,
          discountType: promo.discount_type,
          discountLabel,
          stackable: promo.stackable,
          eligiblePlans: promo.eligible_plans,
          checkoutRedeemable: false,
          message: `Code recognized (${discountLabel}), but store checkout is not connected yet. No discount or subscription has been applied.`,
        });
      }

      return reply(200, {
        outcome: 'valid',
        code: promo.code,
        campaignId: promo.campaign_id,
        attributionTag: promo.attribution_tag,
        discountType: promo.discount_type,
        discountLabel,
        stackable: promo.stackable,
        eligiblePlans: promo.eligible_plans,
        checkoutRedeemable: true,
        message: `Promo code valid: ${discountLabel}. Final total will be confirmed by your store.`,
      });
    }

    // ------------------------------------------------------------------------
    // 3. referral_summary — Personal code, referrals, earned rewards & 6/yr cap
    // ------------------------------------------------------------------------
    if (action === 'referral_summary') {
      const codeRpc = await send(`${supabaseUrl}/rest/v1/rpc/get_or_create_referral_code`, {
        method: 'POST',
        headers: userHeaders,
        body: '{}',
        signal,
      });
      if (!codeRpc.ok) {
        return reply(503, {
          ok: false,
          code: 'backend_unavailable',
          error: 'Could not load your referral profile.',
        });
      }
      const referralCode = (await codeRpc.json()) as string;

      const oneYearAgoIso = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
      const [invitedRes, myAttrRes, grantsRes, capEventsRes] = await Promise.all([
        send(
          `${supabaseUrl}/rest/v1/referral_attributions?inviter_user_id=eq.${encodeURIComponent(user.id)}&select=invitee_user_id,status,attributed_at,setup_reward_granted_at,paid_reward_granted_at&order=attributed_at.desc`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/referral_attributions?invitee_user_id=eq.${encodeURIComponent(user.id)}&select=referral_code,setup_reward_granted_at&limit=1`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/user_entitlement_grants?user_id=eq.${encodeURIComponent(user.id)}&source=in.(referral_setup,referral_paid_reward)&select=id,tier,source,status,starts_at,expires_at&order=created_at.desc`,
          { headers: serviceHeaders, signal },
        ),
        send(
          `${supabaseUrl}/rest/v1/referral_reward_events?inviter_user_id=eq.${encodeURIComponent(user.id)}&counts_toward_annual_cap=eq.true&status=eq.applied&created_at=gt.${encodeURIComponent(oneYearAgoIso)}&select=id`,
          { headers: serviceHeaders, signal },
        ),
      ]);

      const invitedRows = invitedRes.ok
        ? ((await invitedRes.json()) as {
            invitee_user_id: string;
            status: string;
            attributed_at: string;
            setup_reward_granted_at: string | null;
            paid_reward_granted_at: string | null;
          }[])
        : [];

      const referrals = invitedRows.map((row, idx) => ({
        id: row.invitee_user_id,
        label: `Friend #${invitedRows.length - idx}`,
        status:
          row.setup_reward_granted_at || row.paid_reward_granted_at
            ? 'reward_unlocked'
            : 'friend_joined',
        joinedAt: row.attributed_at,
        setupRewardUnlockedAt: row.setup_reward_granted_at,
        paidRewardUnlockedAt: row.paid_reward_granted_at,
      }));

      const myAttrRows = myAttrRes.ok
        ? ((await myAttrRes.json()) as { referral_code: string; setup_reward_granted_at: string | null }[])
        : [];
      const myAttr = myAttrRows[0];

      const grantRows = grantsRes.ok
        ? ((await grantsRes.json()) as {
            id: string;
            tier: 'plus' | 'pro';
            source: 'referral_setup' | 'referral_paid_reward';
            status: 'active' | 'expired' | 'revoked' | 'superseded';
            starts_at: string;
            expires_at: string;
          }[])
        : [];

      const nowMs = Date.now();
      const rewards = grantRows.map((g) => ({
        id: g.id,
        kind: g.source === 'referral_paid_reward' ? 'paid_conversion_month' : 'setup_plus_14d',
        tier: g.tier,
        startsAt: g.starts_at,
        expiresAt: g.expires_at,
        status:
          g.status === 'active' && Date.parse(g.expires_at) <= nowMs ? 'expired' : g.status,
        countsTowardAnnualCap: g.source === 'referral_paid_reward',
      }));

      const paidUsed = capEventsRes.ok ? ((await capEventsRes.json()) as unknown[]).length : 0;

      return reply(200, {
        ok: true,
        data: {
          referralCode,
          shareUrl: `https://pochette.dev/invite/${encodeURIComponent(referralCode)}`,
          referrals,
          rewards,
          paidRewardsUsedLast12Months: paidUsed,
          paidRewardsRemainingLast12Months: Math.max(0, REFERRAL_PAID_ANNUAL_CAP - paidUsed),
          paidRewardsAnnualCap: REFERRAL_PAID_ANNUAL_CAP,
          attributedInviterCode: myAttr?.referral_code ?? null,
          setupRewardClaimed: Boolean(myAttr?.setup_reward_granted_at),
          paidConversionBillingConfigured: billingConfigured,
        },
      });
    }

    // ------------------------------------------------------------------------
    // 4. claim_referral — Apply inviter code (atomic DB RPC)
    // ------------------------------------------------------------------------
    if (action === 'claim_referral') {
      const code = normalizeCode(body.code);
      const rpcRes = await send(`${supabaseUrl}/rest/v1/rpc/claim_referral_attribution`, {
        method: 'POST',
        headers: userHeaders,
        body: JSON.stringify({ p_code: code }),
        signal,
      });
      if (!rpcRes.ok) {
        return reply(503, {
          ok: false,
          code: 'backend_unavailable',
          error: 'Could not apply referral code right now.',
        });
      }
      const rows = (await rpcRes.json()) as {
        ok: boolean;
        code: string;
        message: string;
        attributed_code: string | null;
      }[];
      const result = rows[0];
      if (!result?.ok) {
        return reply(400, {
          ok: false,
          code: result?.code ?? 'invalid_code',
          error: result?.message ?? 'Invalid referral code.',
        });
      }
      return reply(200, {
        ok: true,
        data: { attributedCode: result.attributed_code ?? code },
      });
    }

    // ------------------------------------------------------------------------
    // 5. complete_referral_setup — Unlock 14-day Plus on first-wallet setup
    // ------------------------------------------------------------------------
    if (action === 'complete_referral_setup') {
      const walletId = typeof body.walletId === 'string' ? body.walletId.trim() : '';
      if (!walletId) {
        return reply(400, { ok: false, code: 'error', error: 'Wallet ID is required.' });
      }
      const rpcRes = await send(`${supabaseUrl}/rest/v1/rpc/complete_referral_first_wallet`, {
        method: 'POST',
        headers: userHeaders,
        body: JSON.stringify({ p_wallet_id: walletId }),
        signal,
      });
      if (!rpcRes.ok) {
        return reply(503, {
          ok: false,
          code: 'backend_unavailable',
          error: 'Could not verify referral reward right now.',
        });
      }
      const rows = (await rpcRes.json()) as {
        reward_granted: boolean;
        expires_at: string | null;
        reason: string;
      }[];
      const result = rows[0];
      return reply(200, {
        ok: true,
        data: {
          rewardGranted: Boolean(result?.reward_granted),
          expiresAt: result?.expires_at ?? null,
        },
      });
    }

    return reply(400, { ok: false, error: 'Unsupported action.' });
  };
}
