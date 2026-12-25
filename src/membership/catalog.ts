/**
 * Single authoritative product, pricing, offer, and entitlement catalog for Pochette.
 *
 * IMPORTANT:
 * - USD amounts here are reference prices ONLY. When store billing (RevenueCat /
 *   App Store / Google Play) is connected, customer checkout MUST display localized
 *   store-provided prices from the billing adapter.
 * - Do not scatter hardcoded prices, plan limits, or feature matrices across UI
 *   screens or backend handlers — import from this module.
 */

export const PLAN_TIERS = ['free', 'plus', 'pro'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const PAID_PLANS = ['plus', 'pro'] as const;
export type PaidPlanTier = (typeof PAID_PLANS)[number];

export const BILLING_INTERVALS = ['month', 'year'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export type PurchaseType = 'subscription_monthly' | 'subscription_yearly' | 'one_time';

export const INTERNAL_PRODUCT_IDS = [
  'pochette_plus_monthly',
  'pochette_plus_yearly',
  'pochette_plus_lifetime',
  'pochette_pro_monthly',
  'pochette_pro_yearly',
  'pochette_pro_addon_monthly',
  'pochette_pro_addon_yearly',
] as const;

export type InternalProductId = (typeof INTERNAL_PRODUCT_IDS)[number];

export type OfferCampaignId = 'pro_annual_launch' | 'plus_lifetime_launch';
export type IntroOfferId = 'plus_monthly_intro';

export type PlanFeatureKey =
  | 'manual_tracking'
  | 'budgets'
  | 'savings_goals'
  | 'recurring_payments'
  | 'multi_currency'
  | 'local_backup_restore'
  | 'accept_shared_invitations'
  | 'unlimited_wallets'
  | 'cloud_sync'
  | 'receipt_scanning'
  | 'reports_and_export'
  | 'shared_pochettes'
  | 'shared_basic_splitting'
  | 'cloud_ai'
  | 'smart_capture'
  | 'pochette_voice'
  | 'live_investment_sync'
  | 'shared_advanced_splitting'
  | 'shared_advanced_permissions'
  | 'shared_financial_intelligence';

export const FREE_MAX_ACTIVE_WALLETS = 3;
export const PLUS_MAX_OWNED_SHARED_WORKSPACES = 1;
export const PRO_MAX_OWNED_SHARED_WORKSPACES = 25; // Unlimited in product UX; technical abuse-prevention cap
export const PLUS_MAX_WORKSPACE_MEMBERS = 2;
export const PRO_MAX_WORKSPACE_MEMBERS = 10;
export const PRO_LAUNCH_CAP = 1_000;
export const PLUS_LIFETIME_LAUNCH_CAP = 1_000;
export const REFERRAL_SETUP_REWARD_DAYS = 14;
export const REFERRAL_PAID_REWARD_MONTHS = 1;
export const REFERRAL_PAID_REWARD_ANNUAL_CAP = 6;
export const REFERRAL_SIGNUP_ATTRIBUTION_WINDOW_HOURS = 168; // 7 days
export const PRO_CLOUD_AI_DAILY_LIMIT = 15;

export interface ReferencePriceUsd {
  readonly amountMinor: number;
  readonly amountMajor: number;
  readonly currency: 'USD';
  readonly formatted: string;
}

function usd(amountMajor: number): ReferencePriceUsd {
  return {
    amountMinor: Math.round(amountMajor * 100),
    amountMajor,
    currency: 'USD',
    formatted: `$${amountMajor.toFixed(amountMajor === 0 ? 0 : 2)}`,
  };
}

export interface ProductCatalogEntry {
  readonly id: InternalProductId;
  readonly plan: PaidPlanTier;
  readonly purchaseType: PurchaseType;
  readonly interval: BillingInterval | 'lifetime';
  readonly grantsEntitlement: 'plus' | 'pro';
  readonly grantsLifetimePlus?: boolean;
  readonly requiresEntitlement?: 'plus_lifetime';
  readonly referencePriceUsd: ReferencePriceUsd;
  readonly introOfferId?: IntroOfferId;
  readonly launchOfferId?: OfferCampaignId;
  /**
   * Whether this SKU is currently eligible to appear in customer-facing checkout.
   * Optional Plus Lifetime and Pro add-on SKUs stay `false` until non-consumable
   * store products and conditional add-on eligibility are configured in RevenueCat
   * and App Store / Google Play.
   */
  readonly customerFacing: boolean;
  readonly availabilityNote?: string;
}

export interface IntroductoryOfferDefinition {
  readonly id: IntroOfferId;
  readonly productId: InternalProductId;
  readonly plan: PaidPlanTier;
  readonly interval: BillingInterval;
  readonly cycles: number;
  readonly introPriceUsd: ReferencePriceUsd;
  readonly renewalPriceUsd: ReferencePriceUsd;
  readonly billingPeriodLabel: string;
  readonly eligibleNewSubscribersOnly: true;
  readonly stackableWithPromoCodes: false;
  readonly customerFacingCopy: string;
}

export interface LaunchOfferDefinition {
  readonly id: OfferCampaignId;
  readonly productId: InternalProductId;
  readonly plan: PaidPlanTier;
  readonly cap: number;
  readonly introPriceUsd: ReferencePriceUsd;
  readonly renewalPriceUsd: ReferencePriceUsd | null;
  readonly billingPeriodLabel: string;
  readonly customerFacingCopy: string;
  readonly customerFacing: boolean;
  readonly stackableWithPromoCodes: false;
}

export const PRODUCT_CATALOG: Readonly<Record<InternalProductId, ProductCatalogEntry>> = {
  pochette_plus_monthly: {
    id: 'pochette_plus_monthly',
    plan: 'plus',
    purchaseType: 'subscription_monthly',
    interval: 'month',
    grantsEntitlement: 'plus',
    referencePriceUsd: usd(2.99),
    introOfferId: 'plus_monthly_intro',
    customerFacing: true,
  },
  pochette_plus_yearly: {
    id: 'pochette_plus_yearly',
    plan: 'plus',
    purchaseType: 'subscription_yearly',
    interval: 'year',
    grantsEntitlement: 'plus',
    referencePriceUsd: usd(19.99),
    customerFacing: true,
  },
  pochette_pro_monthly: {
    id: 'pochette_pro_monthly',
    plan: 'pro',
    purchaseType: 'subscription_monthly',
    interval: 'month',
    grantsEntitlement: 'pro',
    referencePriceUsd: usd(4.99),
    customerFacing: true,
  },
  pochette_pro_yearly: {
    id: 'pochette_pro_yearly',
    plan: 'pro',
    purchaseType: 'subscription_yearly',
    interval: 'year',
    grantsEntitlement: 'pro',
    referencePriceUsd: usd(39.99),
    launchOfferId: 'pro_annual_launch',
    customerFacing: true,
  },
  pochette_plus_lifetime: {
    id: 'pochette_plus_lifetime',
    plan: 'plus',
    purchaseType: 'one_time',
    interval: 'lifetime',
    grantsEntitlement: 'plus',
    grantsLifetimePlus: true,
    referencePriceUsd: usd(39.99),
    launchOfferId: 'plus_lifetime_launch',
    customerFacing: true,
    availabilityNote:
      'One-time purchase granting permanent Plus features only (never grants Pro or ongoing AI services). Purchase stays disabled until store billing is connected.',
  },
  pochette_pro_addon_monthly: {
    id: 'pochette_pro_addon_monthly',
    plan: 'pro',
    purchaseType: 'subscription_monthly',
    interval: 'month',
    grantsEntitlement: 'pro',
    requiresEntitlement: 'plus_lifetime',
    referencePriceUsd: usd(1.69),
    customerFacing: true,
    availabilityNote:
      'Monthly Pro add-on visible and eligible exclusively for verified Plus Lifetime owners. Expires or revokes independently of Plus Lifetime.',
  },
  pochette_pro_addon_yearly: {
    id: 'pochette_pro_addon_yearly',
    plan: 'pro',
    purchaseType: 'subscription_yearly',
    interval: 'year',
    grantsEntitlement: 'pro',
    requiresEntitlement: 'plus_lifetime',
    referencePriceUsd: usd(18.48),
    customerFacing: true,
    availabilityNote:
      'Annual Pro add-on visible and eligible exclusively for verified Plus Lifetime owners. Expires or revokes independently of Plus Lifetime.',
  },
} as const;

export const INTRODUCTORY_OFFERS: Readonly<Record<IntroOfferId, IntroductoryOfferDefinition>> = {
  plus_monthly_intro: {
    id: 'plus_monthly_intro',
    productId: 'pochette_plus_monthly',
    plan: 'plus',
    interval: 'month',
    cycles: 1,
    introPriceUsd: usd(2.49),
    renewalPriceUsd: usd(2.99),
    billingPeriodLabel: 'first month',
    eligibleNewSubscribersOnly: true,
    stackableWithPromoCodes: false,
    customerFacingCopy: '$2.49 for the first month, then $2.99/month',
  },
} as const;

export const LAUNCH_OFFERS: Readonly<Record<OfferCampaignId, LaunchOfferDefinition>> = {
  pro_annual_launch: {
    id: 'pro_annual_launch',
    productId: 'pochette_pro_yearly',
    plan: 'pro',
    cap: PRO_LAUNCH_CAP,
    introPriceUsd: usd(29.99),
    renewalPriceUsd: usd(39.99),
    billingPeriodLabel: 'first 12 months',
    customerFacingCopy:
      'Pro for $29.99 for your first year, then $39.99/year. Limited to the first 1,000 eligible subscribers.',
    customerFacing: true,
    stackableWithPromoCodes: false,
  },
  plus_lifetime_launch: {
    id: 'plus_lifetime_launch',
    productId: 'pochette_plus_lifetime',
    plan: 'plus',
    cap: PLUS_LIFETIME_LAUNCH_CAP,
    introPriceUsd: usd(29.99),
    renewalPriceUsd: null,
    billingPeriodLabel: 'one-time purchase',
    customerFacingCopy:
      'Plus Lifetime for $29.99 one-time (standard $39.99), limited to the first 1,000 eligible purchases. Permanent Plus features only — never includes Pro or ongoing AI.',
    customerFacing: true,
    stackableWithPromoCodes: false,
  },
} as const;

export const PLAN_FEATURES: Readonly<Record<PlanTier, readonly PlanFeatureKey[]>> = {
  free: [
    'manual_tracking',
    'budgets',
    'savings_goals',
    'recurring_payments',
    'multi_currency',
    'local_backup_restore',
    'accept_shared_invitations',
  ],
  plus: [
    'manual_tracking',
    'budgets',
    'savings_goals',
    'recurring_payments',
    'multi_currency',
    'local_backup_restore',
    'accept_shared_invitations',
    'unlimited_wallets',
    'cloud_sync',
    'receipt_scanning',
    'reports_and_export',
    'shared_pochettes',
    'shared_basic_splitting',
  ],
  pro: [
    'manual_tracking',
    'budgets',
    'savings_goals',
    'recurring_payments',
    'multi_currency',
    'local_backup_restore',
    'accept_shared_invitations',
    'unlimited_wallets',
    'cloud_sync',
    'receipt_scanning',
    'reports_and_export',
    'shared_pochettes',
    'shared_basic_splitting',
    'cloud_ai',
    'smart_capture',
    'pochette_voice',
    'live_investment_sync',
    'shared_advanced_splitting',
    'shared_advanced_permissions',
    'shared_financial_intelligence',
  ],
} as const;

export interface PlanMetadata {
  readonly tier: PlanTier;
  readonly name: string;
  readonly shortLabel: string;
  readonly maxActiveWallets: number | null;
  readonly referencePricesUsd: {
    readonly month: ReferencePriceUsd;
    readonly year: ReferencePriceUsd;
  };
  readonly highlights: readonly string[];
}

export const PLAN_CATALOG: Readonly<Record<PlanTier, PlanMetadata>> = {
  free: {
    tier: 'free',
    name: 'Pochette Free',
    shortLabel: 'Free',
    maxActiveWallets: FREE_MAX_ACTIVE_WALLETS,
    referencePricesUsd: {
      month: usd(0),
      year: usd(0),
    },
    highlights: [
      `Up to ${FREE_MAX_ACTIVE_WALLETS} active accounts & wallets`,
      'Manual tracking, budgets, goals & recurring bills',
      'Multi-currency & local JSON backup/restore',
    ],
  },
  plus: {
    tier: 'plus',
    name: 'Pochette Plus',
    shortLabel: 'Plus',
    maxActiveWallets: null,
    referencePricesUsd: {
      month: PRODUCT_CATALOG.pochette_plus_monthly.referencePriceUsd,
      year: PRODUCT_CATALOG.pochette_plus_yearly.referencePriceUsd,
    },
    highlights: [
      'Unlimited accounts & wallets',
      '1 Shared Pochette for 2 members & equal expense splitting',
      'Cloud sync, receipt scanning, reports & CSV export',
    ],
  },
  pro: {
    tier: 'pro',
    name: 'Pochette Pro',
    shortLabel: 'Pro',
    maxActiveWallets: null,
    referencePricesUsd: {
      month: PRODUCT_CATALOG.pochette_pro_monthly.referencePriceUsd,
      year: PRODUCT_CATALOG.pochette_pro_yearly.referencePriceUsd,
    },
    highlights: [
      'Everything in Plus',
      'Unlimited Shared Pochettes (up to 10 members), advanced splits & permissions',
      `Online AI chat & Advisor (${PRO_CLOUD_AI_DAILY_LIMIT}/day), Smart Capture & Pochette Voice`,
    ],
  },
} as const;

export function getSubscriptionProduct(
  plan: PaidPlanTier,
  interval: BillingInterval,
): ProductCatalogEntry {
  if (plan === 'plus') {
    return interval === 'year'
      ? PRODUCT_CATALOG.pochette_plus_yearly
      : PRODUCT_CATALOG.pochette_plus_monthly;
  }
  return interval === 'year'
    ? PRODUCT_CATALOG.pochette_pro_yearly
    : PRODUCT_CATALOG.pochette_pro_monthly;
}

export function getPlusLifetimeProduct(): ProductCatalogEntry {
  return PRODUCT_CATALOG.pochette_plus_lifetime;
}

export function getProAddonProduct(interval: BillingInterval): ProductCatalogEntry {
  return interval === 'year'
    ? PRODUCT_CATALOG.pochette_pro_addon_yearly
    : PRODUCT_CATALOG.pochette_pro_addon_monthly;
}

export function tierHasFeature(tier: PlanTier, feature: PlanFeatureKey): boolean {
  return PLAN_FEATURES[tier].includes(feature);
}

export function requiredTierForFeature(feature: PlanFeatureKey): PlanTier {
  if (PLAN_FEATURES.free.includes(feature)) return 'free';
  if (PLAN_FEATURES.plus.includes(feature)) return 'plus';
  return 'pro';
}

export function maxActiveWalletsForTier(tier: PlanTier): number | null {
  return PLAN_CATALOG[tier].maxActiveWallets;
}

export function maxOwnedSharedWorkspacesForTier(tier: PlanTier): number {
  if (tier === 'pro') return PRO_MAX_OWNED_SHARED_WORKSPACES;
  if (tier === 'plus') return PLUS_MAX_OWNED_SHARED_WORKSPACES;
  return 0;
}

export function maxMembersForOwnedWorkspace(tier: PlanTier): number {
  if (tier === 'pro') return PRO_MAX_WORKSPACE_MEMBERS;
  if (tier === 'plus') return PLUS_MAX_WORKSPACE_MEMBERS;
  return 0;
}

export interface ResolvedPlusMonthlyOffer {
  readonly introApplied: boolean;
  readonly displayPrice: string;
  readonly displayAmountMicros: number;
  readonly standardPrice: string;
  readonly standardAmountMicros: number;
  readonly currencyCode: string;
  readonly compareAtPrice?: string;
  readonly discountBadge?: string;
  readonly summaryCopy: string;
  readonly isUsdReference: boolean;
}

/**
 * Resolves Plus Monthly display pricing from the single authoritative catalog
 * and (when billing is connected) the verified store offer.
 *
 * - Standard Plus Monthly price stays $2.99/month.
 * - Introductory price ($2.49 for the first month, then $2.99/month) applies
 *   ONLY to eligible new Plus Monthly subscribers and ONLY for billing cycle 1.
 * - Never applies to Plus Annual ($19.99/year).
 */
export function resolvePlusMonthlyOffer(params: {
  isEligibleNewSubscriber: boolean;
  billingConfigured: boolean;
  storeOffer?: {
    priceString: string;
    amountMicros: number;
    currencyCode: string;
    introOffer?: {
      priceString: string;
      amountMicros: number;
      eligible: boolean;
      cycles?: number;
    };
  };
}): ResolvedPlusMonthlyOffer {
  const { isEligibleNewSubscriber, billingConfigured, storeOffer } = params;
  const standardRef = PRODUCT_CATALOG.pochette_plus_monthly.referencePriceUsd;
  const introDef = INTRODUCTORY_OFFERS.plus_monthly_intro;

  if (billingConfigured && storeOffer) {
    const storeIntro = storeOffer.introOffer;
    const introApplied = Boolean(
      isEligibleNewSubscriber && storeIntro?.eligible && storeIntro.amountMicros < storeOffer.amountMicros,
    );
    const pct =
      introApplied && storeOffer.amountMicros > 0
        ? Math.round(((storeOffer.amountMicros - storeIntro!.amountMicros) / storeOffer.amountMicros) * 100)
        : undefined;
    return {
      introApplied,
      displayPrice: introApplied ? storeIntro!.priceString : storeOffer.priceString,
      displayAmountMicros: introApplied ? storeIntro!.amountMicros : storeOffer.amountMicros,
      standardPrice: storeOffer.priceString,
      standardAmountMicros: storeOffer.amountMicros,
      currencyCode: storeOffer.currencyCode,
      compareAtPrice: introApplied ? storeOffer.priceString : undefined,
      discountBadge: introApplied && pct && pct >= 1 ? `-${pct}%` : undefined,
      summaryCopy: introApplied
        ? `${storeIntro!.priceString} for the first month, then ${storeOffer.priceString}/month`
        : `${storeOffer.priceString}/month`,
      isUsdReference: false,
    };
  }

  const standardMicros = Math.round(standardRef.amountMajor * 1_000_000);
  const introMicros = Math.round(introDef.introPriceUsd.amountMajor * 1_000_000);
  const introApplied = isEligibleNewSubscriber;
  const pct = Math.round(((standardMicros - introMicros) / standardMicros) * 100);

  return {
    introApplied,
    displayPrice: introApplied ? introDef.introPriceUsd.formatted : standardRef.formatted,
    displayAmountMicros: introApplied ? introMicros : standardMicros,
    standardPrice: standardRef.formatted,
    standardAmountMicros: standardMicros,
    currencyCode: 'USD',
    compareAtPrice: introApplied ? standardRef.formatted : undefined,
    discountBadge: introApplied ? `-${pct}%` : undefined,
    summaryCopy: introApplied
      ? introDef.customerFacingCopy
      : `${standardRef.formatted}/month`,
    isUsdReference: true,
  };
}

export function formatSubscriptionTerms(params: {
  plan: PaidPlanTier;
  interval: BillingInterval;
  storeName: string;
  localizedPrice?: string;
  introOfferActive?: boolean;
  localizedIntroPrice?: string;
  launchOfferActive?: boolean;
  localizedLaunchIntroPrice?: string;
  billingConfigured: boolean;
}): string {
  const {
    plan,
    interval,
    storeName,
    localizedPrice,
    introOfferActive = false,
    localizedIntroPrice,
    launchOfferActive = false,
    localizedLaunchIntroPrice,
    billingConfigured,
  } = params;
  const standardRef = getSubscriptionProduct(plan, interval).referencePriceUsd.formatted;
  const periodWord = interval === 'year' ? 'year' : 'month';
  const aiClause =
    plan === 'pro'
      ? ` Pro includes up to ${PRO_CLOUD_AI_DAILY_LIMIT} Cloud AI requests per day (requires internet and your permission).`
      : '';

  if (!billingConfigured) {
    if (plan === 'plus' && interval === 'month' && introOfferActive) {
      const introRef = INTRODUCTORY_OFFERS.plus_monthly_intro.introPriceUsd.formatted;
      return `${introRef} for the first month, then ${standardRef}/month (USD reference for eligible new monthly subscribers). Final local checkout prices will be provided by ${storeName} once billing is connected. Renews automatically at ${standardRef}/month until canceled in ${storeName} settings.`;
    }
    return `USD reference price (${standardRef}/${periodWord}). Final local checkout prices will be provided by ${storeName} once billing is connected. Subscriptions renew automatically until canceled in ${storeName} settings.${aiClause}`;
  }

  const displayPrice = localizedPrice ?? standardRef;
  if (plan === 'plus' && interval === 'month' && introOfferActive) {
    const intro = localizedIntroPrice ?? INTRODUCTORY_OFFERS.plus_monthly_intro.introPriceUsd.formatted;
    return `${intro} for the first month, then ${displayPrice}/month for eligible new monthly subscribers. Renews automatically at ${displayPrice}/month unless canceled at least 24 hours before renewal in ${storeName}.`;
  }

  if (plan === 'pro' && interval === 'year' && launchOfferActive) {
    const intro = localizedLaunchIntroPrice ?? LAUNCH_OFFERS.pro_annual_launch.introPriceUsd.formatted;
    return `Pro for ${intro} for your first year, then ${displayPrice}/year. Limited to the first ${PRO_LAUNCH_CAP.toLocaleString('en-US')} eligible subscribers. Renews automatically at ${displayPrice}/year unless canceled at least 24 hours before renewal in ${storeName}.${aiClause}`;
  }

  return `${displayPrice} per ${periodWord}. Renews automatically until canceled at least 24 hours before renewal in ${storeName}.${aiClause}`;
}

export function formatPlusLifetimeTerms(params: {
  storeName: string;
  localizedPrice?: string;
  launchOfferActive?: boolean;
  localizedLaunchPrice?: string;
  billingConfigured: boolean;
}): string {
  const {
    storeName,
    localizedPrice,
    launchOfferActive = false,
    localizedLaunchPrice,
    billingConfigured,
  } = params;
  const standardRef = PRODUCT_CATALOG.pochette_plus_lifetime.referencePriceUsd.formatted;
  const launchRef = LAUNCH_OFFERS.plus_lifetime_launch.introPriceUsd.formatted;

  if (!billingConfigured) {
    return `One-time purchase (${standardRef} USD standard; ${launchRef} USD launch reference for the first ${PLUS_LIFETIME_LAUNCH_CAP.toLocaleString('en-US')} eligible purchases). Grants permanent Plus features only — never grants Pro or ongoing AI services. Final local checkout price will be provided by ${storeName} once billing is connected.`;
  }

  const price = launchOfferActive
    ? (localizedLaunchPrice ?? launchRef)
    : (localizedPrice ?? standardRef);
  const launchNote = launchOfferActive
    ? ` Limited to the first ${PLUS_LIFETIME_LAUNCH_CAP.toLocaleString('en-US')} eligible purchases (standard ${localizedPrice ?? standardRef}).`
    : '';
  return `${price} one-time purchase through ${storeName}.${launchNote} Grants permanent Plus features only (unlimited wallets, Cloud Sync, receipt scanning, reports & export). Never includes Pro or ongoing AI services.`;
}

export function formatProAddonTerms(params: {
  interval: BillingInterval;
  storeName: string;
  localizedPrice?: string;
  billingConfigured: boolean;
}): string {
  const { interval, storeName, localizedPrice, billingConfigured } = params;
  const standardRef = getProAddonProduct(interval).referencePriceUsd.formatted;
  const periodWord = interval === 'year' ? 'year' : 'month';

  if (!billingConfigured) {
    return `Pro add-on for Plus Lifetime owners (${standardRef}/${periodWord} USD reference). Adds Online AI (${PRO_CLOUD_AI_DAILY_LIMIT}/day), Smart Capture, Pochette Voice, and live investment sync. Final local checkout price will be provided by ${storeName} once billing is connected. If this add-on ends or is canceled, your permanent Plus Lifetime access remains.`;
  }

  const displayPrice = localizedPrice ?? standardRef;
  return `${displayPrice} per ${periodWord} for Plus Lifetime owners. Renews automatically until canceled at least 24 hours before renewal in ${storeName}. Includes up to ${PRO_CLOUD_AI_DAILY_LIMIT} Cloud AI requests/day, Smart Capture, Voice, and live investment sync. Canceling or expiring removes Pro features while keeping your permanent Plus Lifetime access.`;
}
