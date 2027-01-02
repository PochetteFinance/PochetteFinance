/**
 * Promo-code domain model, formatting rules, non-stacking evaluation, and
 * trusted backend validation client.
 *
 * SECURITY INVARIANTS:
 * - Promo codes are validated strictly server-side (Supabase `monetization` Edge Function).
 * - Never trust client-supplied discount amounts, eligibility, or purchase state.
 * - Validating a code NEVER grants paid entitlements or simulates a completed purchase.
 * - Fixed dollar discounts are NEVER formatted as percentages (e.g. a $10 fixed discount
 *   must never be labeled "20% off").
 */

import { getSupabaseClient, getSupabaseEnvConfig } from '@/services/sync/supabaseClient';
import type { OfferCampaignId, PaidPlanTier, PurchaseType } from './catalog';

export type PromoDiscountType = 'fixed_amount' | 'percentage';

export type PromoStatus = 'active' | 'paused' | 'expired';

export type PromoValidationOutcome =
  | 'valid'
  | 'invalid'
  | 'expired'
  | 'exhausted'
  | 'already_used'
  | 'ineligible'
  | 'not_stackable'
  | 'billing_not_configured'
  | 'rate_limited'
  | 'unauthenticated'
  | 'unavailable';

export interface PromoCodeDefinition {
  readonly code: string;
  readonly campaignId: string;
  readonly eligiblePlans: readonly PaidPlanTier[];
  readonly eligiblePurchaseTypes: readonly PurchaseType[];
  readonly discountType: PromoDiscountType;
  /** Integer minor units (cents) when discountType === 'fixed_amount'. */
  readonly discountAmountMinor: number | null;
  /** Integer percentage 1..100 when discountType === 'percentage'. */
  readonly discountPercent: number | null;
  readonly currencyCode: string;
  readonly startsAt: string | null;
  readonly expiresAt: string | null;
  readonly maxRedemptions: number | null;
  readonly currentRedemptions: number;
  readonly perUserLimit: number | null;
  readonly newCustomerOnly: boolean;
  readonly status: PromoStatus;
  readonly stackable: boolean;
  readonly attributionTag: string | null;
}

export interface PromoValidationResult {
  readonly outcome: PromoValidationOutcome;
  readonly code: string;
  readonly message: string;
  /** True only when a real billing provider is connected and can apply this offer. */
  readonly checkoutRedeemable: boolean;
  readonly campaignId?: string;
  readonly attributionTag?: string | null;
  readonly discountType?: PromoDiscountType;
  readonly discountLabel?: string;
  readonly stackable?: boolean;
  readonly eligiblePlans?: readonly PaidPlanTier[];
}

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Formats a promo discount honestly:
 * - `fixed_amount` -> e.g. "$10.00 off" (NEVER converted into a misleading "% off" label)
 * - `percentage`   -> e.g. "20% off"
 */
export function formatPromoDiscountLabel(params: {
  discountType: PromoDiscountType;
  discountAmountMinor?: number | null;
  discountPercent?: number | null;
  currencyCode?: string;
}): string {
  if (params.discountType === 'fixed_amount') {
    const minor = params.discountAmountMinor ?? 0;
    const currency = params.currencyCode || 'USD';
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).format(minor / 100);
    return `${formatted} off`;
  }
  const pct = Math.max(0, Math.min(100, Math.round(params.discountPercent ?? 0)));
  return `${pct}% off`;
}

/**
 * Pure deterministic promo-code validation rule evaluator (mirrored in backend/tests).
 * Does NOT grant access or complete a purchase.
 */
export function evaluatePromoCode(params: {
  promo: PromoCodeDefinition | null;
  code: string;
  targetPlan: PaidPlanTier;
  purchaseType: PurchaseType;
  userRedemptionCount: number;
  isNewCustomer: boolean;
  launchOfferApplied: boolean;
  introOfferApplied?: boolean;
  activeOfferCampaignId?: OfferCampaignId | null;
  billingConfigured: boolean;
  nowMs?: number;
}): PromoValidationResult {
  const code = normalizePromoCode(params.code);
  const nowMs = params.nowMs ?? Date.now();
  const promo = params.promo;

  if (!code || !promo) {
    return {
      outcome: 'invalid',
      code,
      message: 'This promo code is not valid.',
      checkoutRedeemable: false,
    };
  }

  if (promo.status === 'paused') {
    return {
      outcome: 'ineligible',
      code: promo.code,
      message: 'This promo code is currently paused.',
      checkoutRedeemable: false,
    };
  }

  if (promo.status === 'expired' || (promo.expiresAt && Date.parse(promo.expiresAt) <= nowMs)) {
    return {
      outcome: 'expired',
      code: promo.code,
      message: 'This promo code has expired.',
      checkoutRedeemable: false,
    };
  }

  if (promo.startsAt && Date.parse(promo.startsAt) > nowMs) {
    return {
      outcome: 'ineligible',
      code: promo.code,
      message: 'This promo code is not active yet.',
      checkoutRedeemable: false,
    };
  }

  if (promo.maxRedemptions !== null && promo.currentRedemptions >= promo.maxRedemptions) {
    return {
      outcome: 'exhausted',
      code: promo.code,
      message: 'This promo code has reached its redemption limit.',
      checkoutRedeemable: false,
    };
  }

  if (promo.perUserLimit !== null && params.userRedemptionCount >= promo.perUserLimit) {
    return {
      outcome: 'already_used',
      code: promo.code,
      message: 'You have already used this promo code.',
      checkoutRedeemable: false,
    };
  }

  if (promo.newCustomerOnly && !params.isNewCustomer) {
    return {
      outcome: 'ineligible',
      code: promo.code,
      message: 'This promo code is only available for first-time subscribers.',
      checkoutRedeemable: false,
    };
  }

  if (
    !promo.eligiblePlans.includes(params.targetPlan) ||
    !promo.eligiblePurchaseTypes.includes(params.purchaseType)
  ) {
    return {
      outcome: 'ineligible',
      code: promo.code,
      message: 'This promo code does not apply to the selected plan or billing period.',
      checkoutRedeemable: false,
    };
  }

  // No stacking by default with introductory offers, launch offers, or other discounts.
  if (
    !promo.stackable &&
    (params.launchOfferApplied || Boolean(params.introOfferApplied) || Boolean(params.activeOfferCampaignId))
  ) {
    return {
      outcome: 'not_stackable',
      code: promo.code,
      message: 'Promo codes cannot be combined with introductory offers, launch offers, or other discounts.',
      checkoutRedeemable: false,
    };
  }

  const discountLabel = formatPromoDiscountLabel({
    discountType: promo.discountType,
    discountAmountMinor: promo.discountAmountMinor,
    discountPercent: promo.discountPercent,
    currencyCode: promo.currencyCode,
  });

  if (!params.billingConfigured) {
    return {
      outcome: 'billing_not_configured',
      code: promo.code,
      campaignId: promo.campaignId,
      attributionTag: promo.attributionTag,
      discountType: promo.discountType,
      discountLabel,
      stackable: promo.stackable,
      eligiblePlans: promo.eligiblePlans,
      checkoutRedeemable: false,
      message: `Code recognized (${discountLabel}), but store checkout is not connected yet. No discount or subscription has been applied.`,
    };
  }

  return {
    outcome: 'valid',
    code: promo.code,
    campaignId: promo.campaignId,
    attributionTag: promo.attributionTag,
    discountType: promo.discountType,
    discountLabel,
    stackable: promo.stackable,
    eligiblePlans: promo.eligiblePlans,
    checkoutRedeemable: true,
    message: `Promo code valid: ${discountLabel}. Final checkout total will be confirmed by your store.`,
  };
}

/**
 * Calls the trusted Supabase `monetization` Edge Function to validate a promo code.
 * Never validates secrets or grants paid entitlements client-side.
 */
export async function validatePromoCodeWithServer(params: {
  code: string;
  targetPlan: PaidPlanTier;
  purchaseType: PurchaseType;
  launchOfferApplied?: boolean;
  introOfferApplied?: boolean;
}): Promise<PromoValidationResult> {
  const normalized = normalizePromoCode(params.code);
  if (!normalized) {
    return {
      outcome: 'invalid',
      code: '',
      message: 'Enter a promo code to validate.',
      checkoutRedeemable: false,
    };
  }

  const client = getSupabaseClient();
  const { url, anonKey } = getSupabaseEnvConfig();
  if (!client || !url || !anonKey) {
    return {
      outcome: 'unavailable',
      code: normalized,
      message: 'Promo-code validation requires a connected Pochette backend.',
      checkoutRedeemable: false,
    };
  }

  const session = (await client.auth.getSession()).data.session;
  if (!session?.access_token) {
    return {
      outcome: 'unauthenticated',
      code: normalized,
      message: 'Sign in to validate a promo code.',
      checkoutRedeemable: false,
    };
  }

  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/functions/v1/monetization`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        action: 'validate_promo',
        code: normalized,
        targetPlan: params.targetPlan,
        purchaseType: params.purchaseType,
        launchOfferApplied: Boolean(params.launchOfferApplied || params.introOfferApplied),
      }),
    });

    if (res.status === 429) {
      return {
        outcome: 'rate_limited',
        code: normalized,
        message: 'Too many promo attempts. Please wait a few minutes and try again.',
        checkoutRedeemable: false,
      };
    }

    const data = (await res.json().catch(() => null)) as PromoValidationResult | null;
    if (!res.ok || !data?.outcome) {
      return {
        outcome: 'unavailable',
        code: normalized,
        message: 'Promo-code validation is temporarily unavailable.',
        checkoutRedeemable: false,
      };
    }
    return data;
  } catch {
    return {
      outcome: 'unavailable',
      code: normalized,
      message: 'Could not reach the server. Check your connection and try again.',
      checkoutRedeemable: false,
    };
  }
}

export interface AccessCodeRedemptionResult {
  readonly ok: boolean;
  readonly outcome:
    | 'redeemed'
    | 'not_found'
    | 'invalid'
    | 'expired'
    | 'exhausted'
    | 'already_used'
    | 'rate_limited'
    | 'unauthenticated'
    | 'unavailable';
  readonly tier?: PaidPlanTier;
  readonly expiresAt?: string | null;
  readonly message: string;
}

/**
 * Redeems a server-verified tester/family access promo code (Pro or Plus).
 * All verification and entitlement grants happen strictly server-side in Postgres.
 */
export async function redeemAccessCodeWithServer(rawCode: string): Promise<AccessCodeRedemptionResult> {
  const normalized = normalizePromoCode(rawCode);
  if (!normalized) {
    return { ok: false, outcome: 'invalid', message: 'Enter a promo code.' };
  }

  const client = getSupabaseClient();
  const { url, anonKey } = getSupabaseEnvConfig();
  if (!client || !url || !anonKey) {
    return {
      ok: false,
      outcome: 'unavailable',
      message: 'Promo-code redemption requires a connected Pochette backend.',
    };
  }

  const session = (await client.auth.getSession()).data.session;
  if (!session?.access_token) {
    return {
      ok: false,
      outcome: 'unauthenticated',
      message: 'Sign in first to redeem a promo code.',
    };
  }

  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/functions/v1/monetization`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        action: 'redeem_access_code',
        code: normalized,
      }),
    });

    if (res.status === 429) {
      return {
        ok: false,
        outcome: 'rate_limited',
        message: 'Too many promo attempts. Please wait a few minutes and try again.',
      };
    }

    const data = (await res.json().catch(() => null)) as AccessCodeRedemptionResult | null;
    if (!res.ok || !data?.outcome) {
      return {
        ok: false,
        outcome: 'unavailable',
        message: 'Promo-code redemption is temporarily unavailable.',
      };
    }
    return data;
  } catch {
    return {
      ok: false,
      outcome: 'unavailable',
      message: 'Could not reach the server. Check your connection and try again.',
    };
  }
}
