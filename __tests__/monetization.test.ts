/// <reference types="jest" />
jest.mock('react-native', () => ({
  Platform: {
    OS: 'web',
    Version: 'test',
    select: (obj: Record<string, unknown>) => obj.web ?? obj.default,
  },
}));
jest.mock('expo-sqlite', () => ({}));
jest.mock('@/services/security/auth', () => ({
  clearAppPin: jest.fn(async () => undefined),
}));
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    const hex = '0123456789abcdef';
    let out = '';
    for (let i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
      else if (i === 14) out += '4';
      else if (i === 19) out += hex[(Math.floor(Math.random() * 16) & 0x3) | 0x8];
      else out += hex[Math.floor(Math.random() * 16)];
    }
    return out;
  },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

import { expect, jest, test, describe, beforeEach, afterEach } from '@jest/globals';
import { resetDatabaseForTests } from '@/db/database';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  FREE_MAX_ACTIVE_WALLETS,
  INTERNAL_PRODUCT_IDS,
  INTRODUCTORY_OFFERS,
  LAUNCH_OFFERS,
  PLAN_CATALOG,
  PRO_LAUNCH_CAP,
  PRODUCT_CATALOG,
  formatPlusLifetimeTerms,
  formatProAddonTerms,
  formatSubscriptionTerms,
  resolvePlusMonthlyOffer,
  tierHasFeature,
} from '@/membership/catalog';
import {
  createProductIdMapper,
  getBillingAdapter,
  resetBillingAdapter,
  UnconfiguredBillingAdapter,
  type VerifiedBillingEvent,
} from '@/membership/billingAdapter';
import {
  canCreateWalletWithCount,
  canScanReceiptsMembership,
  canSyncMembership,
  canUseLiveInvestmentSyncMembership,
  canUseProMembership,
  canUseReportsAndExportMembership,
  getEffectivePlanTier,
  hasActiveProAddon,
  hasVerifiedPlusLifetime,
  isEligibleForPlusMonthlyIntro,
  isProAddonVisible,
  PlanLimitError,
  setMembershipBillingEnabled,
  useMembershipStore,
} from '@/membership/access';
import {
  evaluatePromoCode,
  formatPromoDiscountLabel,
  type PromoCodeDefinition,
} from '@/membership/promo';
import {
  computeRollingPaidReferralCap,
  extractReferralCodeFromUrl,
} from '@/membership/referrals';
import { MonetizationLedgerEngine } from '@/membership/monetizationEngine';
import { createMonetizationHandler } from '../supabase/functions/monetization/handler';
import { createBillingWebhookHandler } from '../supabase/functions/billing-webhook/handler';

function resetMembership() {
  resetBillingAdapter();
  setMembershipBillingEnabled(false);
  useMembershipStore.setState({
    owner: undefined,
    busy: false,
    billingStatus: 'not_configured',
    verifiedEntitlements: [],
    info: undefined,
    offers: {},
    promoCodesConfigured: false,
    message: undefined,
  });
}

describe('Approved pricing catalog & disclosure copy', () => {
  test('encodes exact approved USD reference prices and optional non-customer-facing SKUs', () => {
    expect(PLAN_CATALOG.free.referencePricesUsd.month.formatted).toBe('$0');
    expect(PRODUCT_CATALOG.pochette_plus_monthly.referencePriceUsd.formatted).toBe('$2.99');
    expect(PRODUCT_CATALOG.pochette_plus_yearly.referencePriceUsd.formatted).toBe('$19.99');
    expect(PRODUCT_CATALOG.pochette_pro_monthly.referencePriceUsd.formatted).toBe('$4.99');
    expect(PRODUCT_CATALOG.pochette_pro_yearly.referencePriceUsd.formatted).toBe('$39.99');

    expect(LAUNCH_OFFERS.pro_annual_launch.introPriceUsd.formatted).toBe('$29.99');
    expect(LAUNCH_OFFERS.pro_annual_launch.renewalPriceUsd?.formatted).toBe('$39.99');
    expect(LAUNCH_OFFERS.pro_annual_launch.cap).toBe(1_000);
    expect(LAUNCH_OFFERS.pro_annual_launch.customerFacingCopy).toBe(
      'Pro for $29.99 for your first year, then $39.99/year. Limited to the first 1,000 eligible subscribers.',
    );

    // Plus Lifetime & Pro Add-on are customer-facing & prepared in catalog (checkout disabled until billing is configured)
    expect(PRODUCT_CATALOG.pochette_plus_lifetime.customerFacing).toBe(true);
    expect(PRODUCT_CATALOG.pochette_plus_lifetime.grantsEntitlement).toBe('plus');
    expect(PRODUCT_CATALOG.pochette_plus_lifetime.grantsLifetimePlus).toBe(true);
    expect(PRODUCT_CATALOG.pochette_plus_lifetime.referencePriceUsd.formatted).toBe('$39.99');
    expect(LAUNCH_OFFERS.plus_lifetime_launch.customerFacing).toBe(true);
    expect(LAUNCH_OFFERS.plus_lifetime_launch.introPriceUsd.formatted).toBe('$29.99');
    expect(LAUNCH_OFFERS.plus_lifetime_launch.cap).toBe(1_000);
    expect(PRODUCT_CATALOG.pochette_pro_addon_monthly.customerFacing).toBe(true);
    expect(PRODUCT_CATALOG.pochette_pro_addon_monthly.requiresEntitlement).toBe('plus_lifetime');
    expect(PRODUCT_CATALOG.pochette_pro_addon_monthly.referencePriceUsd.formatted).toBe('$1.69');
    expect(PRODUCT_CATALOG.pochette_pro_addon_yearly.customerFacing).toBe(true);
    expect(PRODUCT_CATALOG.pochette_pro_addon_yearly.requiresEntitlement).toBe('plus_lifetime');
    expect(PRODUCT_CATALOG.pochette_pro_addon_yearly.referencePriceUsd.formatted).toBe('$18.48');
    expect(INTERNAL_PRODUCT_IDS.length).toBe(7);

    // Product ID mapper resolves future RevenueCat / store IDs without hardcoding SKUs
    const mapper = createProductIdMapper({
      pochette_plus_lifetime: 'store_sku_plus_life',
      pochette_pro_addon_monthly: 'store_sku_pro_addon_m',
      pochette_pro_addon_yearly: 'store_sku_pro_addon_y',
    });
    expect(mapper.toInternal('store_sku_plus_life')).toBe('pochette_plus_lifetime');
    expect(mapper.toProvider('pochette_pro_addon_yearly')).toBe('store_sku_pro_addon_y');
    expect(mapper.isConfiguredForProduct('pochette_plus_lifetime')).toBe(true);
    expect(mapper.isConfiguredForProduct('pochette_plus_monthly')).toBe(false);
    expect(mapper.toInternal('unknown_sku')).toBeNull();
  });

  test('renders accurate Plus Lifetime and Pro Add-on terms disclosures', () => {
    const lifetimeUnconfigured = formatPlusLifetimeTerms({
      storeName: 'App Store',
      billingConfigured: false,
    });
    expect(lifetimeUnconfigured).toContain('$39.99 USD standard');
    expect(lifetimeUnconfigured).toContain('$29.99 USD launch reference');
    expect(lifetimeUnconfigured).toContain('permanent Plus features only');
    expect(lifetimeUnconfigured).toContain('never grants Pro or ongoing AI');

    const addonUnconfigured = formatProAddonTerms({
      interval: 'year',
      storeName: 'Google Play',
      billingConfigured: false,
    });
    expect(addonUnconfigured).toContain('$18.48/year USD reference');
    expect(addonUnconfigured).toContain('Plus Lifetime owners');
    expect(addonUnconfigured).toContain('permanent Plus Lifetime access remains');
  });

  test('models Plus Monthly $2.49 intro separately from standard $2.99 price and never applies it to Plus Annual', () => {
    // Standard Plus Monthly remains $2.99; $2.49 is modeled separately as 1-cycle intro offer
    expect(PRODUCT_CATALOG.pochette_plus_monthly.referencePriceUsd.formatted).toBe('$2.99');
    expect(PRODUCT_CATALOG.pochette_plus_monthly.introOfferId).toBe('plus_monthly_intro');
    expect(INTRODUCTORY_OFFERS.plus_monthly_intro.introPriceUsd.formatted).toBe('$2.49');
    expect(INTRODUCTORY_OFFERS.plus_monthly_intro.renewalPriceUsd.formatted).toBe('$2.99');
    expect(INTRODUCTORY_OFFERS.plus_monthly_intro.cycles).toBe(1);
    expect(INTRODUCTORY_OFFERS.plus_monthly_intro.customerFacingCopy).toBe(
      '$2.49 for the first month, then $2.99/month',
    );

    // Plus Annual remains $19.99/year with NO introductory discount
    expect(PRODUCT_CATALOG.pochette_plus_yearly.referencePriceUsd.formatted).toBe('$19.99');
    expect(PRODUCT_CATALOG.pochette_plus_yearly.introOfferId).toBeUndefined();

    // New eligible monthly subscriber sees $2.49 first month, then $2.99/month
    const eligible = resolvePlusMonthlyOffer({
      isEligibleNewSubscriber: true,
      billingConfigured: false,
    });
    expect(eligible.introApplied).toBe(true);
    expect(eligible.displayPrice).toBe('$2.49');
    expect(eligible.standardPrice).toBe('$2.99');
    expect(eligible.compareAtPrice).toBe('$2.99');
    expect(eligible.summaryCopy).toBe('$2.49 for the first month, then $2.99/month');
    expect(eligible.isUsdReference).toBe(true);

    // Ineligible / existing subscriber sees standard $2.99/month without intro discount
    const ineligible = resolvePlusMonthlyOffer({
      isEligibleNewSubscriber: false,
      billingConfigured: false,
    });
    expect(ineligible.introApplied).toBe(false);
    expect(ineligible.displayPrice).toBe('$2.99');
    expect(ineligible.compareAtPrice).toBeUndefined();
    expect(ineligible.discountBadge).toBeUndefined();
    expect(ineligible.summaryCopy).toBe('$2.99/month');

    // Configured billing replaces USD reference with store-provided localized prices
    const localized = resolvePlusMonthlyOffer({
      isEligibleNewSubscriber: true,
      billingConfigured: true,
      storeOffer: {
        priceString: '€3.49',
        amountMicros: 3_490_000,
        currencyCode: 'EUR',
        introOffer: {
          priceString: '€2.79',
          amountMicros: 2_790_000,
          eligible: true,
          cycles: 1,
        },
      },
    });
    expect(localized.introApplied).toBe(true);
    expect(localized.displayPrice).toBe('€2.79');
    expect(localized.standardPrice).toBe('€3.49');
    expect(localized.summaryCopy).toBe('€2.79 for the first month, then €3.49/month');
    expect(localized.isUsdReference).toBe(false);

    // Store-reported ineligibility overrides client assumption
    const storeIneligible = resolvePlusMonthlyOffer({
      isEligibleNewSubscriber: true,
      billingConfigured: true,
      storeOffer: {
        priceString: '€3.49',
        amountMicros: 3_490_000,
        currencyCode: 'EUR',
        introOffer: {
          priceString: '€2.79',
          amountMicros: 2_790_000,
          eligible: false,
          cycles: 1,
        },
      },
    });
    expect(storeIneligible.introApplied).toBe(false);
    expect(storeIneligible.displayPrice).toBe('€3.49');

    // Renewal disclosures are accurate for Plus Monthly (intro & unconfigured) and never applied to Plus Annual
    const monthlyIntroUnconfigured = formatSubscriptionTerms({
      plan: 'plus',
      interval: 'month',
      storeName: 'App Store',
      introOfferActive: true,
      billingConfigured: false,
    });
    expect(monthlyIntroUnconfigured).toContain('$2.49 for the first month, then $2.99/month');
    expect(monthlyIntroUnconfigured).toContain('Renews automatically at $2.99/month');

    const monthlyIntroConfigured = formatSubscriptionTerms({
      plan: 'plus',
      interval: 'month',
      storeName: 'Google Play',
      localizedPrice: '$2.99',
      localizedIntroPrice: '$2.49',
      introOfferActive: true,
      billingConfigured: true,
    });
    expect(monthlyIntroConfigured).toContain('$2.49 for the first month, then $2.99/month');
    expect(monthlyIntroConfigured).toContain('canceled at least 24 hours before renewal');

    // Passing introOfferActive on Plus Annual does NOT apply the monthly intro offer
    const annualTerms = formatSubscriptionTerms({
      plan: 'plus',
      interval: 'year',
      storeName: 'App Store',
      localizedPrice: '$19.99',
      introOfferActive: true,
      billingConfigured: true,
    });
    expect(annualTerms).toContain('$19.99 per year');
    expect(annualTerms).not.toContain('$2.49');
  });

  test('renders honest USD reference terms when billing is unconfigured and renewal terms when configured', () => {
    const unconfiguredCopy = formatSubscriptionTerms({
      plan: 'pro',
      interval: 'year',
      storeName: 'Google Play',
      billingConfigured: false,
    });
    expect(unconfiguredCopy).toContain('USD reference price ($39.99/year)');
    expect(unconfiguredCopy).toContain('once billing is connected');

    const launchCopy = formatSubscriptionTerms({
      plan: 'pro',
      interval: 'year',
      storeName: 'App Store',
      localizedPrice: '$39.99',
      localizedLaunchIntroPrice: '$29.99',
      launchOfferActive: true,
      billingConfigured: true,
    });
    expect(launchCopy).toContain('Pro for $29.99 for your first year, then $39.99/year.');
    expect(launchCopy).toContain('Limited to the first 1,000 eligible subscribers.');
    expect(launchCopy).toContain('Renews automatically at $39.99/year');
    expect(launchCopy).toContain('canceled at least 24 hours before renewal');
  });
});

describe('Free wallet limit & Plus/Pro entitlement enforcement', () => {
  beforeEach(async () => {
    resetMembership();
    resetDatabaseForTests();
    await useFinanceStore.getState().wipeAllData();
    await useFinanceStore.getState().hydrate();
  });

  afterEach(() => {
    resetMembership();
  });

  test('grants NO paid entitlements when billing is unconfigured', () => {
    expect(getEffectivePlanTier()).toBe('free');
    expect(canSyncMembership()).toBe(false);
    expect(canScanReceiptsMembership()).toBe(false);
    expect(canUseReportsAndExportMembership()).toBe(false);
    expect(canUseProMembership()).toBe(false);
    expect(canUseLiveInvestmentSyncMembership()).toBe(false);
    expect(canCreateWalletWithCount(2)).toBe(true);
    expect(canCreateWalletWithCount(3)).toBe(false);
  });

  test('enforces Free 3-wallet limit at create time without breaking existing wallets', async () => {
    const store = useFinanceStore.getState();
    for (let i = 1; i <= FREE_MAX_ACTIVE_WALLETS; i += 1) {
      await store.addAccount({
        name: `Wallet ${i}`,
        type: 'cash',
        currencyCode: 'USD',
        openingBalanceMinor: 1000,
      });
    }
    expect(useFinanceStore.getState().accounts.length).toBe(3);

    // 4th wallet creation must fail with PlanLimitError on Free
    await expect(
      useFinanceStore.getState().addAccount({
        name: 'Wallet 4',
        type: 'bank',
        currencyCode: 'USD',
        openingBalanceMinor: 0,
      }),
    ).rejects.toThrow(PlanLimitError);

    // Archiving one wallet allows creating a replacement; unarchiving back to 4 is blocked on Free
    const firstId = useFinanceStore.getState().accounts[0].id;
    await useFinanceStore.getState().archiveAccount(firstId, true);
    await useFinanceStore.getState().addAccount({
      name: 'Wallet 4',
      type: 'bank',
      currencyCode: 'USD',
      openingBalanceMinor: 0,
    });
    await expect(useFinanceStore.getState().archiveAccount(firstId, false)).rejects.toThrow(
      PlanLimitError,
    );

    // With verified Plus (e.g. 14-day referral Plus grant), unlimited wallets & Plus features unlock
    useMembershipStore.setState({
      verifiedEntitlements: [
        {
          tier: 'plus',
          source: 'referral_setup',
          expiresAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
          willRenew: false,
        },
      ],
    });
    expect(getEffectivePlanTier()).toBe('plus');
    expect(canSyncMembership()).toBe(true);
    expect(canScanReceiptsMembership()).toBe(true);
    expect(canUseReportsAndExportMembership()).toBe(true);
    expect(canUseProMembership()).toBe(false);
    expect(canUseLiveInvestmentSyncMembership()).toBe(false);

    await useFinanceStore.getState().archiveAccount(firstId, false);
    expect(useFinanceStore.getState().accounts.filter((a) => !a.isArchived).length).toBe(4);

    // If temporary Plus later expires, existing 4 wallets are NEVER deleted and stay editable
    useMembershipStore.setState({ verifiedEntitlements: [] });
    expect(getEffectivePlanTier()).toBe('free');
    expect(useFinanceStore.getState().accounts.filter((a) => !a.isArchived).length).toBe(4);
    await expect(
      useFinanceStore.getState().updateAccount(firstId, { name: 'Still Editable' }),
    ).resolves.toBeUndefined();
  });

  test('verifies feature matrix across Free, Plus, and Pro', () => {
    expect(tierHasFeature('free', 'budgets')).toBe(true);
    expect(tierHasFeature('free', 'multi_currency')).toBe(true);
    expect(tierHasFeature('free', 'local_backup_restore')).toBe(true);
    expect(tierHasFeature('free', 'cloud_sync')).toBe(false);
    expect(tierHasFeature('free', 'receipt_scanning')).toBe(false);
    expect(tierHasFeature('free', 'reports_and_export')).toBe(false);
    expect(tierHasFeature('plus', 'cloud_sync')).toBe(true);
    expect(tierHasFeature('plus', 'receipt_scanning')).toBe(true);
    expect(tierHasFeature('plus', 'reports_and_export')).toBe(true);
    expect(tierHasFeature('plus', 'cloud_ai')).toBe(false);
    expect(tierHasFeature('plus', 'live_investment_sync')).toBe(false);
    expect(tierHasFeature('pro', 'cloud_ai')).toBe(true);
    expect(tierHasFeature('pro', 'smart_capture')).toBe(true);
    expect(tierHasFeature('pro', 'pochette_voice')).toBe(true);
    expect(tierHasFeature('pro', 'live_investment_sync')).toBe(true);
  });
});

describe('Billing adapter unconfigured guarantees', () => {
  test('returns explicit billing_not_configured without fabricating purchases or entitlements', async () => {
    const adapter = new UnconfiguredBillingAdapter();
    expect(getBillingAdapter().status).toBe('not_configured');
    expect(adapter.supportsRestore).toBe(false);

    const offers = await adapter.fetchCatalogOffers('u1');
    expect(offers).toMatchObject({ ok: false, code: 'billing_not_configured' });

    const purchase = await adapter.startPurchase({
      userId: 'u1',
      productId: 'pochette_pro_yearly',
      plan: 'pro',
      interval: 'year',
    });
    expect(purchase).toMatchObject({ ok: false, code: 'billing_not_configured' });

    const restore = await adapter.restorePurchases('u1');
    expect(restore).toMatchObject({ ok: false, code: 'billing_not_configured' });

    const entitlements = await adapter.readVerifiedEntitlements('u1');
    expect(entitlements).toMatchObject({ ok: false, code: 'billing_not_configured' });

    // Plus Lifetime & Pro Add-on purchases also refuse cleanly when unconfigured
    const lifetimeAttempt = await adapter.startPurchase({
      userId: 'u1',
      productId: 'pochette_plus_lifetime',
      plan: 'plus',
      interval: 'lifetime',
    });
    expect(lifetimeAttempt).toMatchObject({ ok: false, code: 'billing_not_configured' });

    const addonAttempt = await adapter.startPurchase({
      userId: 'u1',
      productId: 'pochette_pro_addon_yearly',
      plan: 'pro',
      interval: 'year',
    });
    expect(addonAttempt).toMatchObject({ ok: false, code: 'billing_not_configured' });

    const plusMonthlyAttempt = await adapter.startPurchase({
      userId: 'u1',
      productId: 'pochette_plus_monthly',
      plan: 'plus',
      interval: 'month',
    });
    expect(plusMonthlyAttempt).toMatchObject({ ok: false, code: 'billing_not_configured' });
    expect(getEffectivePlanTier()).toBe('free');
    expect(hasVerifiedPlusLifetime()).toBe(false);
  });

  test('checks Plus Monthly intro eligibility for new vs existing/prior subscribers', () => {
    resetMembership();
    // Brand new Free user -> eligible
    expect(isEligibleForPlusMonthlyIntro()).toBe(true);

    // User with prior paid purchase recorded on server -> ineligible
    useMembershipStore.setState({ hadPriorPaidPurchase: true });
    expect(isEligibleForPlusMonthlyIntro()).toBe(false);

    // Active verified subscriber -> ineligible
    useMembershipStore.setState({
      hadPriorPaidPurchase: false,
      verifiedEntitlements: [
        {
          tier: 'plus',
          source: 'billing_provider',
          productId: 'pochette_plus_monthly',
          expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
          willRenew: true,
        },
      ],
    });
    expect(isEligibleForPlusMonthlyIntro()).toBe(false);
    resetMembership();
  });
});

describe('Plus Lifetime & Pro Add-on entitlements, visibility, and lifecycle', () => {
  beforeEach(() => {
    resetMembership();
  });

  afterEach(() => {
    resetMembership();
  });

  test('Lifetime grants permanent Plus features ONLY (never Pro or AI) and unlocks Pro add-on visibility exclusively for Lifetime owners', () => {
    // Free user: cannot see Pro add-on
    expect(isProAddonVisible()).toBe(false);

    // Regular monthly/annual Plus subscriber: cannot see Pro add-on
    useMembershipStore.setState({
      verifiedEntitlements: [
        {
          tier: 'plus',
          source: 'billing_provider',
          productId: 'pochette_plus_yearly',
          expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
          willRenew: true,
        },
      ],
    });
    expect(getEffectivePlanTier()).toBe('plus');
    expect(hasVerifiedPlusLifetime()).toBe(false);
    expect(isProAddonVisible()).toBe(false);

    // Temporary 14-day referral Plus recipient: cannot see Pro add-on
    useMembershipStore.setState({
      verifiedEntitlements: [
        {
          tier: 'plus',
          source: 'referral_setup',
          expiresAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
          willRenew: false,
        },
      ],
    });
    expect(hasVerifiedPlusLifetime()).toBe(false);
    expect(isProAddonVisible()).toBe(false);

    // Standard Pro subscriber without Plus Lifetime: cannot see Pro add-on
    useMembershipStore.setState({
      verifiedEntitlements: [
        {
          tier: 'pro',
          source: 'billing_provider',
          productId: 'pochette_pro_yearly',
          expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
          willRenew: true,
        },
      ],
    });
    expect(hasVerifiedPlusLifetime()).toBe(false);
    expect(isProAddonVisible()).toBe(false);

    // Verified Plus Lifetime owner: permanent Plus ONLY, NEVER Pro, and CAN see Pro add-on
    useMembershipStore.setState({
      verifiedEntitlements: [
        {
          tier: 'plus',
          source: 'billing_provider',
          productId: 'pochette_plus_lifetime',
          grantsLifetimePlus: true,
          expiresAt: null,
          willRenew: false,
        },
      ],
    });
    expect(getEffectivePlanTier()).toBe('plus');
    expect(hasVerifiedPlusLifetime()).toBe(true);
    expect(isProAddonVisible()).toBe(true);
    expect(hasActiveProAddon()).toBe(false);
    expect(canCreateWalletWithCount(10)).toBe(true);
    expect(canSyncMembership()).toBe(true);
    expect(canScanReceiptsMembership()).toBe(true);
    expect(canUseReportsAndExportMembership()).toBe(true);
    // Never grants Pro or ongoing AI
    expect(canUseProMembership()).toBe(false);
    expect(canUseLiveInvestmentSyncMembership()).toBe(false);

    // Adding an active verified Pro add-on grants Pro temporarily while active
    const futureExpiry = new Date(Date.now() + 30 * 86_400_000).toISOString();
    useMembershipStore.setState({
      verifiedEntitlements: [
        {
          tier: 'plus',
          source: 'billing_provider',
          productId: 'pochette_plus_lifetime',
          grantsLifetimePlus: true,
          expiresAt: null,
          willRenew: false,
        },
        {
          tier: 'pro',
          source: 'billing_provider',
          productId: 'pochette_pro_addon_monthly',
          expiresAt: futureExpiry,
          willRenew: true,
        },
      ],
    });
    expect(getEffectivePlanTier()).toBe('pro');
    expect(hasVerifiedPlusLifetime()).toBe(true);
    expect(hasActiveProAddon()).toBe(true);
    expect(canUseProMembership()).toBe(true);
    expect(canUseLiveInvestmentSyncMembership()).toBe(true);

    // Once Pro add-on expires, Pro access is removed while permanent Plus Lifetime remains!
    const afterAddonExpiry = Date.now() + 31 * 86_400_000;
    expect(getEffectivePlanTier(afterAddonExpiry)).toBe('plus');
    expect(hasVerifiedPlusLifetime(useMembershipStore.getState(), afterAddonExpiry)).toBe(true);
    expect(hasActiveProAddon(useMembershipStore.getState(), afterAddonExpiry)).toBe(false);
    expect(canSyncMembership()).toBe(true);
  });

  test('verified Lifetime purchase grants permanent Plus, enforces launch cap, and Pro add-on expiry/revocation keeps Lifetime Plus intact', async () => {
    const t0 = Date.UTC(2026, 11, 22, 10, 0, 0);
    const engine = new MonetizationLedgerEngine({ billingConfigured: true, launchCap: 2 });

    // Non-Lifetime owner cannot activate Pro add-on
    const rejectedAddon = await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_addon_no_life',
        eventType: 'initial_purchase',
        userId: 'no_life_user',
        providerProductId: 'rc_pro_addon_m',
        internalProductId: 'pochette_pro_addon_monthly',
        transactionId: 'tx_addon_no_life',
        eventTimestampIso: new Date(t0).toISOString(),
        expiresAtIso: new Date(t0 + 30 * 86_400_000).toISOString(),
        isSandbox: false,
      },
      t0,
    );
    expect(rejectedAddon).toEqual({ processed: false, outcome: 'ineligible_missing_plus_lifetime' });
    expect(engine.getEffectiveTier('no_life_user', t0)).toBe('free');

    // Verified Plus Lifetime purchase grants permanent Plus (never Pro) and increments plus_lifetime_launch cap
    await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_life_1',
        eventType: 'initial_purchase',
        userId: 'life_user',
        providerProductId: 'rc_plus_lifetime',
        internalProductId: 'pochette_plus_lifetime',
        transactionId: 'tx_life_1',
        eventTimestampIso: new Date(t0).toISOString(),
        expiresAtIso: null,
        isSandbox: false,
        offerCampaignId: 'plus_lifetime_launch',
      },
      t0,
    );
    expect(engine.hasPlusLifetime('life_user')).toBe(true);
    expect(engine.getEffectiveTier('life_user', t0)).toBe('plus');
    // Still permanent 10 years later
    expect(engine.getEffectiveTier('life_user', t0 + 10 * 365 * 86_400_000)).toBe('plus');
    expect(engine.getLaunchCompletedCount('plus_lifetime_launch')).toBe(1);

    // Verified Pro add-on grants Pro only while active
    const addonExpiresMs = t0 + 30 * 86_400_000;
    await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_addon_1',
        eventType: 'initial_purchase',
        userId: 'life_user',
        providerProductId: 'rc_pro_addon_m',
        internalProductId: 'pochette_pro_addon_monthly',
        transactionId: 'tx_addon_1',
        eventTimestampIso: new Date(t0 + 1000).toISOString(),
        expiresAtIso: new Date(addonExpiresMs).toISOString(),
        isSandbox: false,
      },
      t0 + 1000,
    );
    expect(engine.getEffectiveTier('life_user', t0 + 2000)).toBe('pro');
    // After expiry timestamp without renewal, Pro ends and permanent Plus Lifetime stays
    expect(engine.getEffectiveTier('life_user', addonExpiresMs + 1000)).toBe('plus');

    // Explicit expiration event removes Pro and preserves permanent Plus Lifetime
    await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_addon_exp',
        eventType: 'expiration',
        userId: 'life_user',
        providerProductId: 'rc_pro_addon_m',
        internalProductId: 'pochette_pro_addon_monthly',
        transactionId: 'tx_addon_1',
        eventTimestampIso: new Date(addonExpiresMs + 2000).toISOString(),
        expiresAtIso: new Date(addonExpiresMs).toISOString(),
        isSandbox: false,
      },
      addonExpiresMs + 2000,
    );
    expect(engine.getEffectiveTier('life_user', addonExpiresMs + 3000)).toBe('plus');
    expect(engine.hasPlusLifetime('life_user')).toBe(true);

    // Re-subscribe to annual Pro add-on, then refund/revoke -> Pro removed, Lifetime Plus intact
    await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_addon_2',
        eventType: 'initial_purchase',
        userId: 'life_user',
        providerProductId: 'rc_pro_addon_y',
        internalProductId: 'pochette_pro_addon_yearly',
        transactionId: 'tx_addon_2',
        eventTimestampIso: new Date(addonExpiresMs + 5000).toISOString(),
        expiresAtIso: new Date(addonExpiresMs + 365 * 86_400_000).toISOString(),
        isSandbox: false,
      },
      addonExpiresMs + 5000,
    );
    expect(engine.getEffectiveTier('life_user', addonExpiresMs + 6000)).toBe('pro');

    await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_addon_2_refund',
        eventType: 'refund',
        userId: 'life_user',
        providerProductId: 'rc_pro_addon_y',
        internalProductId: 'pochette_pro_addon_yearly',
        transactionId: 'tx_addon_2',
        eventTimestampIso: new Date(addonExpiresMs + 10_000).toISOString(),
        expiresAtIso: null,
        isSandbox: false,
      },
      addonExpiresMs + 10_000,
    );
    expect(engine.getEffectiveTier('life_user', addonExpiresMs + 11_000)).toBe('plus');
    expect(engine.hasPlusLifetime('life_user')).toBe(true);
  });
});

describe('Pro launch offer cap & concurrency', () => {
  const mkAnnualProEvent = (
    idx: number,
    overrides?: Partial<VerifiedBillingEvent>,
  ): VerifiedBillingEvent => ({
    provider: 'revenuecat',
    providerEventId: `evt_${idx}`,
    eventType: 'initial_purchase',
    userId: `user_${idx}`,
    providerProductId: 'rc_pro_yearly',
    internalProductId: 'pochette_pro_yearly',
    transactionId: `tx_${idx}`,
    eventTimestampIso: new Date(Date.UTC(2026, 11, 21, 12, 0, idx)).toISOString(),
    expiresAtIso: new Date(Date.UTC(2027, 11, 21, 12, 0, idx)).toISOString(),
    isSandbox: false,
    offerCampaignId: 'pro_annual_launch',
    ...overrides,
  });

  test('never increments cap or assigns entitlements when billing is unconfigured', async () => {
    const engine = new MonetizationLedgerEngine({ billingConfigured: false, launchCap: 3 });
    expect(engine.getLaunchOfferDisplayPrice('user_1')).toEqual({
      state: 'configured_awaiting_billing',
      annualPriceUsd: 39.99,
    });
    const res = await engine.processBillingEvent(mkAnnualProEvent(1));
    expect(res).toEqual({ processed: false, outcome: 'billing_not_configured' });
    expect(engine.getLaunchCompletedCount()).toBe(0);
    expect(engine.getEffectiveTier('user_1')).toBe('free');
  });

  test('protects launch cap against concurrent purchases, ignores sandbox/refunds, and switches to $39.99 at cap', async () => {
    const engine = new MonetizationLedgerEngine({ billingConfigured: true, launchCap: 3 });
    expect(engine.getLaunchOfferDisplayPrice('user_1')).toEqual({
      state: 'eligible',
      annualPriceUsd: 29.99,
    });

    // Sandbox test purchase must NEVER increment the cap
    await engine.processBillingEvent(mkAnnualProEvent(99, { isSandbox: true }));
    expect(engine.getLaunchCompletedCount()).toBe(0);

    // 5 concurrent completed eligible purchases against a cap of 3
    await Promise.all([1, 2, 3, 4, 5].map((i) => engine.processBillingEvent(mkAnnualProEvent(i))));
    expect(engine.getLaunchCompletedCount()).toBe(3);

    // Cap reached -> new eligible users see standard $39.99/year
    expect(engine.getLaunchOfferDisplayPrice('user_new')).toEqual({
      state: 'cap_reached',
      annualPriceUsd: 39.99,
    });

    // Refunding one launch purchase releases its slot and revokes that user's entitlement
    await engine.processBillingEvent(
      mkAnnualProEvent(1, {
        providerEventId: 'evt_refund_1',
        eventType: 'refund',
        eventTimestampIso: new Date(Date.UTC(2026, 11, 22, 0, 0, 0)).toISOString(),
      }),
    );
    expect(engine.getLaunchCompletedCount()).toBe(2);
    expect(engine.getEffectiveTier('user_1')).toBe('free');
    expect(engine.getLaunchOfferDisplayPrice('user_new')).toEqual({
      state: 'eligible',
      annualPriceUsd: 29.99,
    });
  });

  test('verifies production default launch cap is 1,000', () => {
    expect(PRO_LAUNCH_CAP).toBe(1_000);
  });
});

describe('Promo-code rules, formatting & non-stacking', () => {
  const basePromo: PromoCodeDefinition = {
    code: 'CREATOR10',
    campaignId: 'creator_q4',
    eligiblePlans: ['pro'],
    eligiblePurchaseTypes: ['subscription_yearly'],
    discountType: 'fixed_amount',
    discountAmountMinor: 1000, // $10.00 fixed
    discountPercent: null,
    currencyCode: 'USD',
    startsAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2027-01-01T00:00:00.000Z',
    maxRedemptions: 100,
    currentRedemptions: 10,
    perUserLimit: 1,
    newCustomerOnly: true,
    status: 'active',
    stackable: false,
    attributionTag: 'creator_alex',
  };

  const nowMs = Date.parse('2026-12-21T12:00:00.000Z');

  test('never labels a fixed $10 discount as a percentage', () => {
    const label = formatPromoDiscountLabel({
      discountType: 'fixed_amount',
      discountAmountMinor: 1000,
      currencyCode: 'USD',
    });
    expect(label).toBe('$10.00 off');
    expect(label).not.toContain('%');
  });

  test('enforces invalid, expired, exhausted, already_used, ineligible, non-stacking, and unconfigured billing states', () => {
    expect(
      evaluatePromoCode({
        promo: null,
        code: 'NOPE',
        targetPlan: 'pro',
        purchaseType: 'subscription_yearly',
        userRedemptionCount: 0,
        isNewCustomer: true,
        launchOfferApplied: false,
        billingConfigured: true,
        nowMs,
      }).outcome,
    ).toBe('invalid');

    expect(
      evaluatePromoCode({
        promo: { ...basePromo, expiresAt: '2026-12-01T00:00:00.000Z' },
        code: 'CREATOR10',
        targetPlan: 'pro',
        purchaseType: 'subscription_yearly',
        userRedemptionCount: 0,
        isNewCustomer: true,
        launchOfferApplied: false,
        billingConfigured: true,
        nowMs,
      }).outcome,
    ).toBe('expired');

    expect(
      evaluatePromoCode({
        promo: { ...basePromo, currentRedemptions: 100 },
        code: 'CREATOR10',
        targetPlan: 'pro',
        purchaseType: 'subscription_yearly',
        userRedemptionCount: 0,
        isNewCustomer: true,
        launchOfferApplied: false,
        billingConfigured: true,
        nowMs,
      }).outcome,
    ).toBe('exhausted');

    expect(
      evaluatePromoCode({
        promo: basePromo,
        code: 'CREATOR10',
        targetPlan: 'pro',
        purchaseType: 'subscription_yearly',
        userRedemptionCount: 1,
        isNewCustomer: true,
        launchOfferApplied: false,
        billingConfigured: true,
        nowMs,
      }).outcome,
    ).toBe('already_used');

    expect(
      evaluatePromoCode({
        promo: basePromo,
        code: 'CREATOR10',
        targetPlan: 'plus', // ineligible plan
        purchaseType: 'subscription_yearly',
        userRedemptionCount: 0,
        isNewCustomer: true,
        launchOfferApplied: false,
        billingConfigured: true,
        nowMs,
      }).outcome,
    ).toBe('ineligible');

    // Non-stacking with Pro launch offer AND Plus monthly introductory offer by default
    expect(
      evaluatePromoCode({
        promo: basePromo,
        code: 'CREATOR10',
        targetPlan: 'pro',
        purchaseType: 'subscription_yearly',
        userRedemptionCount: 0,
        isNewCustomer: true,
        launchOfferApplied: true,
        billingConfigured: true,
        nowMs,
      }).outcome,
    ).toBe('not_stackable');

    expect(
      evaluatePromoCode({
        promo: {
          ...basePromo,
          eligiblePlans: ['plus'],
          eligiblePurchaseTypes: ['subscription_monthly'],
        },
        code: 'CREATOR10',
        targetPlan: 'plus',
        purchaseType: 'subscription_monthly',
        userRedemptionCount: 0,
        isNewCustomer: true,
        launchOfferApplied: false,
        introOfferApplied: true,
        billingConfigured: true,
        nowMs,
      }).outcome,
    ).toBe('not_stackable');

    // Unconfigured billing: recognized code is NOT checkout-redeemable and grants nothing
    const unconfigured = evaluatePromoCode({
      promo: basePromo,
      code: 'CREATOR10',
      targetPlan: 'pro',
      purchaseType: 'subscription_yearly',
      userRedemptionCount: 0,
      isNewCustomer: true,
      launchOfferApplied: false,
      billingConfigured: false,
      nowMs,
    });
    expect(unconfigured.outcome).toBe('billing_not_configured');
    expect(unconfigured.checkoutRedeemable).toBe(false);
    expect(unconfigured.discountLabel).toBe('$10.00 off');
  });
});

describe('Referral attribution, setup reward uniqueness, 6/yr cap & billing webhooks', () => {
  const t0 = Date.UTC(2026, 11, 1, 10, 0, 0);

  test('extracts referral codes from deep links and web URLs', () => {
    expect(extractReferralCodeFromUrl('pochette://invite/POCH-AB12CD')).toBe('POCH-AB12CD');
    expect(extractReferralCodeFromUrl('https://pochette.dev/invite/poch-ab12cd')).toBe('POCH-AB12CD');
    expect(extractReferralCodeFromUrl('https://pochette.dev/app?ref=POCH-998877')).toBe('POCH-998877');
    expect(extractReferralCodeFromUrl('https://pochette.dev/invite/x')).toBeNull();
  });

  test('prevents self-referral, enforces single inviter attribution, and grants 14-day Plus setup reward once', async () => {
    const engine = new MonetizationLedgerEngine({ billingConfigured: false });
    engine.registerUser('inviter', 'POCH-INV1', t0);
    engine.registerUser('inviter2', 'POCH-INV2', t0);
    engine.registerUser('friend', 'POCH-FRND', t0);

    // Self-referral blocked
    const selfRes = await engine.claimReferral({
      inviteeUserId: 'inviter',
      code: 'POCH-INV1',
      nowMs: t0 + 1000,
    });
    expect(selfRes).toEqual({ ok: false, code: 'self_referral' });

    // Valid attribution
    const firstClaim = await engine.claimReferral({
      inviteeUserId: 'friend',
      code: 'POCH-INV1',
      nowMs: t0 + 1000,
    });
    expect(firstClaim).toEqual({ ok: true, code: 'attributed' });

    // Second different inviter rejected (at most one inviter per account)
    const secondInviter = await engine.claimReferral({
      inviteeUserId: 'friend',
      code: 'POCH-INV2',
      nowMs: t0 + 2000,
    });
    expect(secondInviter).toEqual({ ok: false, code: 'already_attributed' });

    // Concurrent first-wallet setup completion unlocks 14-day Plus ONCE for both users
    const [r1, r2, r3] = await Promise.all([
      engine.completeFirstWalletSetup({ inviteeUserId: 'friend', walletId: 'w1', nowMs: t0 + 5000 }),
      engine.completeFirstWalletSetup({ inviteeUserId: 'friend', walletId: 'w1', nowMs: t0 + 5001 }),
      engine.completeFirstWalletSetup({ inviteeUserId: 'friend', walletId: 'w2', nowMs: t0 + 5002 }),
    ]);
    expect([r1, r2, r3].filter((r) => r.rewardGranted).length).toBe(1);
    expect(engine.getEffectiveTier('friend', t0 + 6000)).toBe('plus');
    expect(engine.getEffectiveTier('inviter', t0 + 6000)).toBe('plus');

    // After 14 days, temporary Plus expires cleanly back to Free
    const after15Days = t0 + 15 * 86_400_000;
    expect(engine.getEffectiveTier('friend', after15Days)).toBe('free');
    expect(engine.getEffectiveTier('inviter', after15Days)).toBe('free');
  });

  test('enforces 6 paid referral rewards per rolling 12 months under concurrent purchases and revokes on refund/chargeback', async () => {
    const engine = new MonetizationLedgerEngine({ billingConfigured: true });
    engine.registerUser('inviter', 'POCH-BOSS', t0);

    // Inviter is an active Pro subscriber -> paid referral rewards should match inviter's current paid plan (Pro)
    await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_inviter_pro',
        eventType: 'initial_purchase',
        userId: 'inviter',
        providerProductId: 'rc_pro_monthly',
        internalProductId: 'pochette_pro_monthly',
        transactionId: 'tx_inviter_pro',
        eventTimestampIso: new Date(t0).toISOString(),
        expiresAtIso: new Date(t0 + 30 * 86_400_000).toISOString(),
        isSandbox: false,
      },
      t0,
    );

    // Register & attribute 8 friends
    for (let i = 1; i <= 8; i += 1) {
      engine.registerUser(`f${i}`, `POCH-F00${i}`, t0 + i * 1000);
      await engine.claimReferral({
        inviteeUserId: `f${i}`,
        code: 'POCH-BOSS',
        nowMs: t0 + i * 2000,
      });
    }

    // All 8 friends complete verified paid purchases concurrently
    await Promise.all(
      [1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
        engine.processBillingEvent(
          {
            provider: 'revenuecat',
            providerEventId: `evt_friend_${i}`,
            eventType: 'initial_purchase',
            userId: `f${i}`,
            providerProductId: 'rc_plus_yearly',
            internalProductId: 'pochette_plus_yearly',
            transactionId: `tx_friend_${i}`,
            eventTimestampIso: new Date(t0 + 100_000 + i * 1000).toISOString(),
            expiresAtIso: new Date(t0 + 365 * 86_400_000).toISOString(),
            isSandbox: false,
          },
          t0 + 100_000 + i * 1000,
        ),
      ),
    );

    const paidRewards = Array.from(engine.grants.values()).filter(
      (g) => g.userId === 'inviter' && g.source === 'referral_paid_reward' && g.status === 'active',
    );
    expect(paidRewards.length).toBe(6);
    expect(paidRewards.every((g) => g.tier === 'pro')).toBe(true);

    const cappedAudit = Array.from(engine.auditEvents.values()).filter(
      (e) => e.eventType === 'paid_reward_capped',
    );
    expect(cappedAudit.length).toBe(2);

    // Duplicate & out-of-order events are handled idempotently
    const dup = await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_friend_1',
        eventType: 'initial_purchase',
        userId: 'f1',
        providerProductId: 'rc_plus_yearly',
        internalProductId: 'pochette_plus_yearly',
        transactionId: 'tx_friend_1',
        eventTimestampIso: new Date(t0 + 101_000).toISOString(),
        expiresAtIso: new Date(t0 + 365 * 86_400_000).toISOString(),
        isSandbox: false,
      },
      t0 + 200_000,
    );
    expect(dup).toEqual({ processed: false, outcome: 'duplicate_event' });

    const outOfOrder = await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_friend_1_stale',
        eventType: 'expiration',
        userId: 'f1',
        providerProductId: 'rc_plus_yearly',
        internalProductId: 'pochette_plus_yearly',
        transactionId: 'tx_friend_1',
        eventTimestampIso: new Date(t0 + 50_000).toISOString(), // older than initial_purchase
        expiresAtIso: null,
        isSandbox: false,
      },
      t0 + 200_000,
    );
    expect(outOfOrder).toEqual({ processed: false, outcome: 'ignored_out_of_order' });
    expect(engine.getEffectiveTier('f1', t0 + 200_000)).toBe('plus');

    // Chargeback on friend 1 revokes both friend 1's entitlement and the inviter's paid reward for tx_friend_1
    await engine.processBillingEvent(
      {
        provider: 'revenuecat',
        providerEventId: 'evt_friend_1_chargeback',
        eventType: 'chargeback',
        userId: 'f1',
        providerProductId: 'rc_plus_yearly',
        internalProductId: 'pochette_plus_yearly',
        transactionId: 'tx_friend_1',
        eventTimestampIso: new Date(t0 + 300_000).toISOString(),
        expiresAtIso: null,
        isSandbox: false,
      },
      t0 + 300_000,
    );
    expect(engine.getEffectiveTier('f1', t0 + 300_000)).toBe('free');
    expect(engine.grants.get('referral_paid:tx_friend_1')?.status).toBe('revoked');

    // Rolling 12-month helper confirms older-than-365d rewards roll off
    const rolling = computeRollingPaidReferralCap(
      [
        new Date(t0 - 400 * 86_400_000).toISOString(),
        new Date(t0 - 10 * 86_400_000).toISOString(),
        new Date(t0 - 5 * 86_400_000).toISOString(),
      ],
      t0,
    );
    expect(rolling).toEqual({ used: 2, remaining: 4, capReached: false });
  });
});

describe('Edge Functions: monetization & billing-webhook', () => {
  test('billing-webhook rejects requests honestly with HTTP 503 when unconfigured', async () => {
    const handler = createBillingWebhookHandler(() => undefined, jest.fn() as unknown as typeof fetch);
    const res = await handler(
      new Request('https://example.supabase.co/functions/v1/billing-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: { id: 'e1', type: 'INITIAL_PURCHASE' } }),
      }),
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('billing_webhook_not_configured');
  });

  test('monetization handler returns configured_awaiting_billing and rate-limits promo attempts', async () => {
    const envMap: Record<string, string> = {
      SUPABASE_URL: 'https://proj.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    };
    const mockFetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/v1/user')) {
        return Response.json({ id: 'user-1', is_anonymous: false });
      }
      if (url.includes('/rest/v1/offer_campaigns')) {
        return Response.json([
          {
            id: 'pro_annual_launch',
            max_redemptions: 1000,
            completed_count: 0,
            billing_enabled: false,
            status: 'configured',
          },
        ]);
      }
      return Response.json([]);
    });

    const handler = createMonetizationHandler((k) => envMap[k], mockFetch);

    // Status reports billing not configured & launch offer awaiting billing
    const statusRes = await handler(
      new Request('https://proj.supabase.co/functions/v1/monetization', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer jwt-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'get_status' }),
      }),
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      ok: boolean;
      data: {
        billingConfigured: boolean;
        verifiedEntitlements: unknown[];
        launchOffer: { state: string };
      };
    };
    expect(statusJson.data.billingConfigured).toBe(false);
    expect(statusJson.data.verifiedEntitlements).toEqual([]);
    expect(statusJson.data.launchOffer.state).toBe('configured_awaiting_billing');

    // Rate limit kicks in after 10 promo validation attempts
    for (let i = 0; i < 10; i += 1) {
      const r = await handler(
        new Request('https://proj.supabase.co/functions/v1/monetization', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer jwt-token',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            action: 'validate_promo',
            code: 'UNKNOWN',
            targetPlan: 'pro',
            purchaseType: 'subscription_yearly',
          }),
        }),
      );
      expect(r.status).toBe(200);
    }
    const limited = await handler(
      new Request('https://proj.supabase.co/functions/v1/monetization', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer jwt-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'validate_promo',
          code: 'UNKNOWN',
          targetPlan: 'pro',
          purchaseType: 'subscription_yearly',
        }),
      }),
    );
    expect(limited.status).toBe(429);
  });
});
