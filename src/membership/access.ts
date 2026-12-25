import { create } from 'zustand';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import type { BillingInterval, PaidPlan, SubscriptionPrice } from './offer';
import {
  FREE_MAX_ACTIVE_WALLETS,
  PLAN_CATALOG,
  maxMembersForOwnedWorkspace,
  maxOwnedSharedWorkspacesForTier,
  tierHasFeature,
  type InternalProductId,
  type OfferCampaignId,
  type PlanFeatureKey,
  type PlanTier,
} from './catalog';
import {
  getBillingAdapter,
  type BillingConfigurationStatus,
  type LocalizedStoreOffer,
  type VerifiedEntitlementRecord,
} from './billingAdapter';
import {
  applyDevPlanPreview,
  useDevPlanPreviewStore,
} from './devPlanPreviewStore';

export type Offer = SubscriptionPrice & { pkg: PurchasesPackage; trial: boolean };

export type LaunchOfferAvailabilityState =
  | 'configured_awaiting_billing'
  | 'eligible'
  | 'cap_reached'
  | 'ineligible'
  | 'unavailable';

export interface LaunchOfferStatus {
  readonly campaignId: OfferCampaignId;
  readonly state: LaunchOfferAvailabilityState;
  readonly cap: number;
  /**
   * Authoritative completed count from the backend (only populated when live
   * billing is active and confirmed; never guessed or fabricated client-side).
   */
  readonly completedCount?: number;
  readonly introPriceUsdFormatted: string;
  readonly renewalPriceUsdFormatted: string;
  readonly note?: string;
}

export interface TemporaryGrantInfo {
  readonly tier: Exclude<PlanTier, 'free'>;
  readonly source: 'referral_setup' | 'referral_paid_reward' | 'promo';
  readonly startsAt?: string;
  readonly expiresAt: string;
  readonly remainingDays: number;
}

export type MembershipState = {
  owner?: string;
  busy: boolean;
  /** Billing provider configuration status — explicitly separated from entitlements. */
  billingStatus: BillingConfigurationStatus;
  /**
   * Verified entitlements from the billing adapter or authoritative Supabase backend
   * (e.g. verified billing subscription or server-granted 14-day referral Plus).
   * Empty when billing is unconfigured and no server grant is active.
   */
  verifiedEntitlements: readonly VerifiedEntitlementRecord[];
  /** Legacy RevenueCat CustomerInfo, populated ONLY by a configured billing provider. */
  info?: CustomerInfo;
  offers: Partial<Record<PaidPlan, Partial<Record<BillingInterval, Offer>>>>;
  /** Localized offers keyed by internal product ID (populated ONLY when billing is configured). */
  storeOffers: Partial<Record<InternalProductId, LocalizedStoreOffer>>;
  /** Authoritative Pro annual launch offer status fetched from backend / catalog. */
  launchOffer: LaunchOfferStatus;
  /** Authoritative Plus Lifetime launch offer status fetched from backend / catalog. */
  plusLifetimeLaunchOffer: LaunchOfferStatus;
  /** True when the backend or store confirms this user previously held a paid plan. */
  hadPriorPaidPurchase?: boolean;
  /** Whether server-side promo code validation & checkout redemption are active. */
  promoCodesConfigured: boolean;
  message?: string;
};

export const DEFAULT_LAUNCH_OFFER_STATUS: LaunchOfferStatus = {
  campaignId: 'pro_annual_launch',
  state: 'configured_awaiting_billing',
  cap: 1_000,
  introPriceUsdFormatted: '$29.99',
  renewalPriceUsdFormatted: '$39.99',
  note: 'Configured, awaiting billing integration.',
};

export const DEFAULT_PLUS_LIFETIME_LAUNCH_OFFER_STATUS: LaunchOfferStatus = {
  campaignId: 'plus_lifetime_launch',
  state: 'configured_awaiting_billing',
  cap: 1_000,
  introPriceUsdFormatted: '$29.99',
  renewalPriceUsdFormatted: '$39.99',
  note: 'Configured, awaiting billing integration.',
};

export class PlanLimitError extends Error {
  readonly code = 'PLAN_LIMIT_REACHED' as const;
  readonly feature: PlanFeatureKey;
  readonly requiredTier: Exclude<PlanTier, 'free'>;
  readonly limit?: number;

  constructor(
    message: string,
    feature: PlanFeatureKey,
    requiredTier: Exclude<PlanTier, 'free'> = 'plus',
    limit?: number,
  ) {
    super(message);
    this.name = 'PlanLimitError';
    this.feature = feature;
    this.requiredTier = requiredTier;
    this.limit = limit;
  }
}

export const useMembershipStore = create<MembershipState>(() => ({
  busy: false,
  billingStatus: getBillingAdapter().status,
  verifiedEntitlements: [],
  offers: {},
  storeOffers: {},
  launchOffer: DEFAULT_LAUNCH_OFFER_STATUS,
  plusLifetimeLaunchOffer: DEFAULT_PLUS_LIFETIME_LAUNCH_OFFER_STATUS,
  promoCodesConfigured: false,
}));

let billingEnabled = getBillingAdapter().status === 'configured';

export function setMembershipBillingEnabled(enabled: boolean) {
  billingEnabled = enabled;
  useMembershipStore.setState({
    billingStatus: enabled ? 'configured' : 'not_configured',
  });
}

export function isMembershipBillingEnabled(): boolean {
  return billingEnabled;
}

function isUnexpired(expiresAt: string | null | undefined, nowMs: number): boolean {
  if (!expiresAt) return true;
  const parsed = Date.parse(expiresAt);
  return Number.isFinite(parsed) && parsed > nowMs;
}

function activeCustomerInfoTier(info?: CustomerInfo, nowMs = Date.now()): PlanTier {
  if (!info?.entitlements?.active) return 'free';
  const pro = info.entitlements.active.pro;
  if (pro && isUnexpired(pro.expirationDate, nowMs)) return 'pro';
  const plusLifetime = info.entitlements.active.plus_lifetime;
  if (plusLifetime && isUnexpired(plusLifetime.expirationDate, nowMs)) return 'plus';
  const plus = info.entitlements.active.plus;
  if (plus && isUnexpired(plus.expirationDate, nowMs)) return 'plus';
  return 'free';
}

function activeVerifiedTier(
  records: readonly VerifiedEntitlementRecord[],
  nowMs = Date.now(),
): PlanTier {
  let tier: PlanTier = 'free';
  for (const record of records) {
    if (!isUnexpired(record.expiresAt, nowMs)) continue;
    // Plus Lifetime grants permanent Plus ONLY, never Pro or ongoing AI.
    if (record.grantsLifetimePlus || record.productId === 'pochette_plus_lifetime') {
      if (tier === 'free') tier = 'plus';
      continue;
    }
    if (record.tier === 'pro') return 'pro';
    if (record.tier === 'plus') tier = 'plus';
  }
  return tier;
}

/**
 * Returns true ONLY when the user owns a verified permanent Plus Lifetime
 * purchase. Never returns true from temporary referral Plus, monthly/annual
 * Plus, or unconfigured billing.
 */
export function hasVerifiedPlusLifetime(
  state: Pick<MembershipState, 'info' | 'verifiedEntitlements' | 'billingStatus'> = useMembershipStore.getState(),
  nowMs = Date.now(),
): boolean {
  for (const record of state.verifiedEntitlements) {
    if (
      record.source === 'billing_provider' &&
      (record.grantsLifetimePlus || record.productId === 'pochette_plus_lifetime') &&
      isUnexpired(record.expiresAt, nowMs)
    ) {
      return true;
    }
  }
  const providerActive = state.billingStatus === 'configured' || billingEnabled;
  if (providerActive) {
    const lifetime = state.info?.entitlements?.active?.plus_lifetime;
    if (lifetime && isUnexpired(lifetime.expirationDate, nowMs)) {
      return true;
    }
  }
  return false;
}

/**
 * Pro add-on ($1.69/mo or $18.48/yr) is visible ONLY to verified Plus Lifetime owners.
 */
export function isProAddonVisible(
  state: Pick<MembershipState, 'info' | 'verifiedEntitlements' | 'billingStatus'> = useMembershipStore.getState(),
  nowMs = Date.now(),
): boolean {
  return hasVerifiedPlusLifetime(state, nowMs);
}

/**
 * Returns true ONLY when the user is eligible for new-subscriber introductory
 * pricing (e.g. Plus Monthly $2.49 first month -> $2.99/month).
 *
 * Existing, active, expired, or prior paid subscribers are ineligible and see
 * standard recurring pricing ($2.99/month).
 */
export function isEligibleForPlusMonthlyIntro(
  state: Pick<
    MembershipState,
    'info' | 'verifiedEntitlements' | 'billingStatus' | 'hadPriorPaidPurchase' | 'storeOffers'
  > = useMembershipStore.getState(),
): boolean {
  if (state.hadPriorPaidPurchase) return false;
  if (state.verifiedEntitlements.some((r) => r.source === 'billing_provider')) {
    return false;
  }
  const providerActive = state.billingStatus === 'configured' || billingEnabled;
  if (providerActive) {
    if (
      state.info?.entitlements?.active?.plus ||
      state.info?.entitlements?.active?.pro ||
      state.info?.entitlements?.active?.plus_lifetime
    ) {
      return false;
    }
    const storeOffer = state.storeOffers?.pochette_plus_monthly;
    if (storeOffer) {
      return Boolean(storeOffer.introOffer?.eligible);
    }
  }
  return true;
}

/**
 * Returns true when the user has an active, unexpired verified Pro add-on subscription.
 */
export function hasActiveProAddon(
  state: Pick<MembershipState, 'verifiedEntitlements'> = useMembershipStore.getState(),
  nowMs = Date.now(),
): boolean {
  return state.verifiedEntitlements.some(
    (record) =>
      record.source === 'billing_provider' &&
      record.tier === 'pro' &&
      (record.productId === 'pochette_pro_addon_monthly' ||
        record.productId === 'pochette_pro_addon_yearly') &&
      isUnexpired(record.expiresAt, nowMs),
  );
}

/**
 * Resolves the user's effective authoritative plan tier.
 *
 * IMPORTANT:
 * - Unconfigured billing NEVER grants fake Plus or Pro access.
 * - Paid entitlements from `info` (provider CustomerInfo) are only honored when
 *   `billingEnabled` is true (verified provider active).
 * - Server-verified grants in `verifiedEntitlements` (e.g. a real 14-day referral
 *   Plus grant recorded in Postgres, or verified billing grants) are always honored
 *   until their authoritative `expiresAt` timestamp.
 */
export function resolveEffectivePlanTier(
  state: Pick<MembershipState, 'info' | 'verifiedEntitlements' | 'billingStatus'>,
  nowMs = Date.now(),
): PlanTier {
  const fromRecords = activeVerifiedTier(state.verifiedEntitlements, nowMs);
  if (fromRecords === 'pro') return 'pro';

  const providerActive = state.billingStatus === 'configured' || billingEnabled;
  const fromInfo = providerActive ? activeCustomerInfoTier(state.info, nowMs) : 'free';

  if (fromInfo === 'pro') return 'pro';
  if (fromRecords === 'plus' || fromInfo === 'plus') return 'plus';
  return 'free';
}

export function getActiveTemporaryGrant(
  records: readonly VerifiedEntitlementRecord[],
  nowMs = Date.now(),
): TemporaryGrantInfo | null {
  let best: TemporaryGrantInfo | null = null;
  for (const record of records) {
    if (record.source === 'billing_provider') continue;
    if (!record.expiresAt || !isUnexpired(record.expiresAt, nowMs)) continue;
    const msLeft = Date.parse(record.expiresAt) - nowMs;
    const remainingDays = Math.max(1, Math.ceil(msLeft / 86_400_000));
    if (!best || Date.parse(record.expiresAt) > Date.parse(best.expiresAt)) {
      best = {
        tier: record.tier,
        source: record.source,
        startsAt: record.startsAt,
        expiresAt: record.expiresAt,
        remainingDays,
      };
    }
  }
  return best;
}

export function getEffectivePlanTier(nowMs = Date.now()): PlanTier {
  return resolveEffectivePlanTier(
    applyDevPlanPreview(useMembershipStore.getState()),
    nowMs,
  );
}

export function hasFeatureAccess(feature: PlanFeatureKey, nowMs = Date.now()): boolean {
  return tierHasFeature(getEffectivePlanTier(nowMs), feature);
}

export function hasProAccess(info?: CustomerInfo, nowMs = Date.now()): boolean {
  const state = useMembershipStore.getState();
  return (
    resolveEffectivePlanTier(
      {
        info: info ?? state.info,
        verifiedEntitlements: state.verifiedEntitlements,
        billingStatus: state.billingStatus,
      },
      nowMs,
    ) === 'pro'
  );
}

export function hasPlusOrHigherAccess(info?: CustomerInfo, nowMs = Date.now()): boolean {
  const state = useMembershipStore.getState();
  const tier = resolveEffectivePlanTier(
    {
      info: info ?? state.info,
      verifiedEntitlements: state.verifiedEntitlements,
      billingStatus: state.billingStatus,
    },
    nowMs,
  );
  return tier === 'plus' || tier === 'pro';
}

export function canCreateWalletWithCount(
  activeWalletCount: number,
  tier: PlanTier = getEffectivePlanTier(),
): boolean {
  const maxWallets = PLAN_CATALOG[tier].maxActiveWallets;
  if (maxWallets === null) return true;
  return activeWalletCount < maxWallets;
}

export function assertCanCreateWallet(activeWalletCount: number): void {
  const tier = getEffectivePlanTier();
  if (!canCreateWalletWithCount(activeWalletCount, tier)) {
    throw new PlanLimitError(
      `Pochette Free includes up to ${FREE_MAX_ACTIVE_WALLETS} active wallets. Upgrade to Plus for unlimited wallets, or archive an existing wallet to add a new one.`,
      'unlimited_wallets',
      'plus',
      FREE_MAX_ACTIVE_WALLETS,
    );
  }
}

export function canSyncMembership(): boolean {
  return hasFeatureAccess('cloud_sync');
}

export function canScanReceiptsMembership(): boolean {
  return hasFeatureAccess('receipt_scanning');
}

export function canUseReportsAndExportMembership(): boolean {
  return hasFeatureAccess('reports_and_export');
}

export function canUseProMembership(): boolean {
  return hasFeatureAccess('cloud_ai');
}

export function canUseLiveInvestmentSyncMembership(): boolean {
  return hasFeatureAccess('live_investment_sync');
}

export function canCreateSharedWorkspaceWithCount(
  ownedSharedWorkspaceCount: number,
  tier: PlanTier = getEffectivePlanTier(),
): boolean {
  const maxOwned = maxOwnedSharedWorkspacesForTier(tier);
  return ownedSharedWorkspaceCount < maxOwned;
}

export function assertCanCreateSharedWorkspace(ownedSharedWorkspaceCount: number): void {
  const tier = getEffectivePlanTier();
  const maxOwned = maxOwnedSharedWorkspacesForTier(tier);
  if (tier === 'free') {
    throw new PlanLimitError(
      'Upgrade to Pochette Plus to create a shared Pochette and manage finances together.',
      'shared_pochettes',
      'plus',
      0,
    );
  }
  if (ownedSharedWorkspaceCount >= maxOwned) {
    throw new PlanLimitError(
      tier === 'plus'
        ? 'Pochette Plus includes 1 shared Pochette. Upgrade to Pro to create unlimited shared Pochettes with up to 10 members.'
        : `You have reached the maximum of ${maxOwned} owned shared Pochettes.`,
      'shared_pochettes',
      'pro',
      maxOwned,
    );
  }
}

export function canCreateSharedPochettesMembership(): boolean {
  return hasFeatureAccess('shared_pochettes');
}

export function canUseAdvancedSplittingMembership(): boolean {
  return hasFeatureAccess('shared_advanced_splitting');
}

export function canUseAdvancedPermissionsMembership(): boolean {
  return hasFeatureAccess('shared_advanced_permissions');
}

export function canUseSharedIntelligenceMembership(): boolean {
  return hasFeatureAccess('shared_financial_intelligence');
}

export function useEntitlements() {
  const rawState = useMembershipStore();
  const devPreviewMode = useDevPlanPreviewStore((s) => s.mode);
  const state = applyDevPlanPreview(rawState, devPreviewMode);
  const tier = resolveEffectivePlanTier(state);
  const hasPro = tier === 'pro';
  const hasPlus = tier === 'plus' || tier === 'pro';
  const hasPlusLifetime = hasVerifiedPlusLifetime(state);
  const canViewProAddon = isProAddonVisible(state);
  const proAddonActive = hasActiveProAddon(state);
  const eligibleForPlusMonthlyIntro = isEligibleForPlusMonthlyIntro(state);
  const maxActiveWallets = PLAN_CATALOG[tier].maxActiveWallets;
  const temporaryGrant = getActiveTemporaryGrant(state.verifiedEntitlements);
  const billingConfigured = state.billingStatus === 'configured';

  return {
    tier,
    isFree: tier === 'free',
    hasPlus,
    hasPro,
    hasPlusLifetime,
    canViewProAddon,
    proAddonActive,
    eligibleForPlusMonthlyIntro,
    maxActiveWallets,
    canCreateWallet: (activeWalletCount: number) =>
      canCreateWalletWithCount(activeWalletCount, tier),
    canSync: tierHasFeature(tier, 'cloud_sync'),
    canScanReceipts: tierHasFeature(tier, 'receipt_scanning'),
    canUseReportsAndExport: tierHasFeature(tier, 'reports_and_export'),
    canUseAi: tierHasFeature(tier, 'cloud_ai'),
    canUseSmartCapture: tierHasFeature(tier, 'smart_capture'),
    canUseVoice: tierHasFeature(tier, 'pochette_voice'),
    canUseLiveInvestmentSync: tierHasFeature(tier, 'live_investment_sync'),
    canAcceptSharedInvitations: tierHasFeature(tier, 'accept_shared_invitations'),
    canCreateSharedPochettes: tierHasFeature(tier, 'shared_pochettes'),
    canUseBasicSplitting: tierHasFeature(tier, 'shared_basic_splitting'),
    canUseAdvancedSplitting: tierHasFeature(tier, 'shared_advanced_splitting'),
    canUseAdvancedPermissions: tierHasFeature(tier, 'shared_advanced_permissions'),
    canUseSharedIntelligence: tierHasFeature(tier, 'shared_financial_intelligence'),
    maxOwnedSharedWorkspaces: maxOwnedSharedWorkspacesForTier(tier),
    maxMembersPerOwnedWorkspace: maxMembersForOwnedWorkspace(tier),
    canCreateSharedWorkspace: (ownedSharedCount: number) =>
      canCreateSharedWorkspaceWithCount(ownedSharedCount, tier),
    billingConfigured,
    launchOffer: state.launchOffer,
    plusLifetimeLaunchOffer: state.plusLifetimeLaunchOffer,
    storeOffers: state.storeOffers,
    promoCodesConfigured: state.promoCodesConfigured,
    temporaryGrant,
    verifiedEntitlements: state.verifiedEntitlements,
  };
}

export function useMembershipAccess() {
  const ent = useEntitlements();
  return {
    canSync: ent.canSync,
    canUsePro: ent.hasPro,
    canScanReceipts: ent.canScanReceipts,
    canUseReportsAndExport: ent.canUseReportsAndExport,
    canUseLiveInvestmentSync: ent.canUseLiveInvestmentSync,
    tier: ent.tier,
    maxActiveWallets: ent.maxActiveWallets,
    billingConfigured: ent.billingConfigured,
  };
}
