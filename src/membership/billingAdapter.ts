/**
 * Provider-agnostic billing adapter boundary.
 *
 * RevenueCat is NOT connected yet. By default, Pochette uses
 * `UnconfiguredBillingAdapter`, which honestly reports `status: 'not_configured'`
 * and NEVER fabricates purchases, receipts, restore confirmations, or paid entitlements.
 *
 * When RevenueCat is integrated later, implement `BillingAdapter` in a dedicated
 * `RevenueCatBillingAdapter` module and register it via `setBillingAdapter(...)`
 * without rewriting feature gates, paywalls, or referral logic.
 */

import {
  INTERNAL_PRODUCT_IDS,
  type BillingInterval,
  type InternalProductId,
  type IntroOfferId,
  type OfferCampaignId,
  type PaidPlanTier,
  type PlanTier,
  type PurchaseType,
} from './catalog';

export type BillingProviderName = 'none' | 'revenuecat';

export type BillingConfigurationStatus = 'not_configured' | 'configured';

/**
 * Documented configuration contract for mapping stable internal Pochette
 * product IDs to future App Store / Google Play / RevenueCat product IDs.
 *
 * Leave values empty/omitted until real store SKUs are created in App Store
 * Connect, Google Play Console, and RevenueCat. Never invent fake store IDs.
 */
export type BillingProductMapping = Partial<Record<InternalProductId, string>>;

export interface ProductIdMapper {
  toInternal(providerProductId: string): InternalProductId | null;
  toProvider(internalProductId: InternalProductId): string | null;
  isConfiguredForProduct(internalProductId: InternalProductId): boolean;
}

export function createProductIdMapper(mapping: BillingProductMapping): ProductIdMapper {
  const reverse = new Map<string, InternalProductId>();
  const forward = new Map<InternalProductId, string>();

  for (const internalId of INTERNAL_PRODUCT_IDS) {
    const providerId = mapping[internalId]?.trim();
    if (providerId) {
      forward.set(internalId, providerId);
      reverse.set(providerId, internalId);
    }
  }

  return {
    toInternal: (providerProductId: string) => reverse.get(providerProductId.trim()) ?? null,
    toProvider: (internalProductId: InternalProductId) => forward.get(internalProductId) ?? null,
    isConfiguredForProduct: (internalProductId: InternalProductId) => forward.has(internalProductId),
  };
}

export interface LocalizedStoreOffer {
  readonly productId: InternalProductId;
  readonly providerProductId: string;
  readonly plan: PaidPlanTier;
  readonly purchaseType: PurchaseType;
  readonly interval: BillingInterval | 'lifetime';
  /** True for Pro add-on products exclusively eligible for verified Plus Lifetime owners. */
  readonly requiresPlusLifetime?: boolean;
  /** Store-provided localized recurring or one-time price string (never fabricated). */
  readonly priceString: string;
  readonly amountMicros: number;
  readonly currencyCode: string;
  /** Optional introductory/launch offer phase verified by the store & backend. */
  readonly introOffer?: {
    readonly campaignId?: OfferCampaignId;
    readonly introOfferId?: IntroOfferId;
    readonly priceString: string;
    readonly amountMicros: number;
    readonly billingPeriodLabel: string;
    readonly cycles?: number;
    readonly eligible: boolean;
  };
  readonly freeTrialDays?: number;
}

export interface VerifiedEntitlementRecord {
  readonly tier: Exclude<PlanTier, 'free'>;
  readonly source: 'billing_provider' | 'referral_setup' | 'referral_paid_reward' | 'promo';
  readonly productId?: InternalProductId;
  readonly providerProductId?: string;
  readonly grantsLifetimePlus?: boolean;
  readonly startsAt?: string;
  readonly expiresAt: string | null;
  readonly willRenew: boolean;
  readonly managementUrl?: string | null;
}

export type BillingActionResult<T = void> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly code:
        | 'billing_not_configured'
        | 'unauthenticated'
        | 'cancelled'
        | 'unavailable'
        | 'network_error'
        | 'provider_error';
      readonly message: string;
    };

export interface StartPurchaseRequest {
  readonly userId: string;
  readonly productId: InternalProductId;
  readonly plan: PaidPlanTier;
  readonly interval: BillingInterval | 'lifetime';
  readonly promoCode?: string;
}

export type BillingWebhookEventType =
  | 'initial_purchase'
  | 'renewal'
  | 'cancellation'
  | 'expiration'
  | 'refund'
  | 'chargeback'
  | 'billing_issue';

export interface VerifiedBillingEvent {
  readonly provider: BillingProviderName;
  readonly providerEventId: string;
  readonly eventType: BillingWebhookEventType;
  readonly userId: string;
  readonly providerProductId: string;
  readonly internalProductId: InternalProductId | null;
  readonly transactionId: string;
  readonly originalTransactionId?: string;
  readonly eventTimestampIso: string;
  readonly expiresAtIso: string | null;
  readonly isSandbox: boolean;
  readonly offerCampaignId?: OfferCampaignId | null;
  readonly promoCode?: string | null;
}

export interface BillingAdapter {
  readonly provider: BillingProviderName;
  readonly status: BillingConfigurationStatus;
  readonly supportsRestore: boolean;

  fetchCatalogOffers(userId: string): Promise<BillingActionResult<readonly LocalizedStoreOffer[]>>;
  startPurchase(
    request: StartPurchaseRequest,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>>;
  restorePurchases(
    userId: string,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>>;
  readVerifiedEntitlements(
    userId: string,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>>;
  mapProviderProductToInternal(providerProductId: string): InternalProductId | null;
}

export const BILLING_NOT_CONFIGURED_MESSAGE =
  'Store billing is not connected yet. Real purchases and renewals will be available once RevenueCat and store products are configured.';

export class UnconfiguredBillingAdapter implements BillingAdapter {
  readonly provider: BillingProviderName = 'none';
  readonly status: BillingConfigurationStatus = 'not_configured';
  readonly supportsRestore = false;

  async fetchCatalogOffers(
    _userId: string,
  ): Promise<BillingActionResult<readonly LocalizedStoreOffer[]>> {
    return {
      ok: false,
      code: 'billing_not_configured',
      message: BILLING_NOT_CONFIGURED_MESSAGE,
    };
  }

  async startPurchase(
    _request: StartPurchaseRequest,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>> {
    return {
      ok: false,
      code: 'billing_not_configured',
      message: BILLING_NOT_CONFIGURED_MESSAGE,
    };
  }

  async restorePurchases(
    _userId: string,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>> {
    return {
      ok: false,
      code: 'billing_not_configured',
      message: BILLING_NOT_CONFIGURED_MESSAGE,
    };
  }

  async readVerifiedEntitlements(
    _userId: string,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>> {
    return {
      ok: false,
      code: 'billing_not_configured',
      message: BILLING_NOT_CONFIGURED_MESSAGE,
    };
  }

  mapProviderProductToInternal(_providerProductId: string): InternalProductId | null {
    return null;
  }
}

let activeBillingAdapter: BillingAdapter = new UnconfiguredBillingAdapter();

export function getBillingAdapter(): BillingAdapter {
  return activeBillingAdapter;
}

export function setBillingAdapter(adapter: BillingAdapter): void {
  activeBillingAdapter = adapter;
}

export function resetBillingAdapter(): void {
  activeBillingAdapter = new UnconfiguredBillingAdapter();
}

export function isBillingConfigured(): boolean {
  return activeBillingAdapter.status === 'configured';
}
