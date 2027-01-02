import { Platform } from 'react-native';
import Purchases, {
  LOG_LEVEL,
  PRODUCT_CATEGORY,
  type CustomerInfo,
  type PurchasesStoreProduct,
} from 'react-native-purchases';
import {
  INTERNAL_PRODUCT_IDS,
  PRODUCT_CATALOG,
  type InternalProductId,
} from './catalog';
import {
  createProductIdMapper,
  setBillingAdapter,
  type BillingActionResult,
  type BillingAdapter,
  type BillingConfigurationStatus,
  type BillingProductMapping,
  type BillingProviderName,
  type LocalizedStoreOffer,
  type StartPurchaseRequest,
  type VerifiedEntitlementRecord,
} from './billingAdapter';
import { setMembershipBillingEnabled } from './access';

// RevenueCat public SDK keys are intentionally embedded in client apps.
// Env vars override defaults so staging/preview environments can swap keys cleanly.
const DEFAULT_IOS_API_KEY = 'appl_wKelgOlnAUFsoaJVsFwZOMPapCS';
const DEFAULT_ANDROID_API_KEY = 'goog_MwxRMDMKTLPRVfQAqMRIykqnWVr';

export const REVENUECAT_PRODUCT_MAPPING: BillingProductMapping = {
  pochette_plus_monthly: 'pochette_plus_monthly',
  pochette_plus_yearly: 'pochette_plus_yearly',
  pochette_plus_lifetime: 'pochette_plus_lifetime',
  pochette_pro_monthly: 'pochette_pro_monthly',
  pochette_pro_yearly: 'pochette_pro_yearly',
  pochette_pro_addon_monthly: 'pochette_pro_addon_monthly',
  pochette_pro_addon_yearly: 'pochette_pro_addon_yearly',
};

const productMapper = createProductIdMapper(REVENUECAT_PRODUCT_MAPPING);

function normalizeProviderProductId(providerProductId: string): string {
  // Google Play subscriptions in RevenueCat can include a base plan suffix (`productId:basePlanId`).
  const trimmed = providerProductId.trim();
  const colonIdx = trimmed.indexOf(':');
  return colonIdx > 0 ? trimmed.slice(0, colonIdx) : trimmed;
}

function toInternalProductId(providerProductId: string): InternalProductId | null {
  return (
    productMapper.toInternal(providerProductId) ??
    productMapper.toInternal(normalizeProviderProductId(providerProductId))
  );
}

function resolveApiKey(): string | null {
  if (Platform.OS === 'ios') {
    return process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim() || DEFAULT_IOS_API_KEY;
  }
  if (Platform.OS === 'android') {
    return process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim() || DEFAULT_ANDROID_API_KEY;
  }
  return null;
}

function getAllProviderProductIds(kind: 'subscription' | 'non_subscription'): string[] {
  return INTERNAL_PRODUCT_IDS.filter((id) => {
    const entry = PRODUCT_CATALOG[id];
    const isOneTime = entry.purchaseType === 'one_time';
    return kind === 'non_subscription' ? isOneTime : !isOneTime;
  })
    .map((id) => productMapper.toProvider(id))
    .filter((id): id is string => Boolean(id));
}

function mapCustomerInfoToEntitlements(info: CustomerInfo): VerifiedEntitlementRecord[] {
  const records: VerifiedEntitlementRecord[] = [];
  const active = info.entitlements?.active ?? {};

  const pro = active.pro;
  if (pro) {
    records.push({
      tier: 'pro',
      source: 'billing_provider',
      productId: toInternalProductId(pro.productIdentifier) ?? undefined,
      providerProductId: pro.productIdentifier,
      startsAt: pro.originalPurchaseDate ?? pro.latestPurchaseDate ?? undefined,
      expiresAt: pro.expirationDate ?? null,
      willRenew: Boolean(pro.willRenew),
      managementUrl: info.managementURL ?? null,
    });
  }

  const plusLifetime = active.plus_lifetime;
  if (plusLifetime) {
    records.push({
      tier: 'plus',
      source: 'billing_provider',
      productId: toInternalProductId(plusLifetime.productIdentifier) ?? 'pochette_plus_lifetime',
      providerProductId: plusLifetime.productIdentifier,
      grantsLifetimePlus: true,
      startsAt: plusLifetime.originalPurchaseDate ?? plusLifetime.latestPurchaseDate ?? undefined,
      expiresAt: null,
      willRenew: false,
      managementUrl: info.managementURL ?? null,
    });
  }

  const plus = active.plus;
  if (plus && !plusLifetime) {
    records.push({
      tier: 'plus',
      source: 'billing_provider',
      productId: toInternalProductId(plus.productIdentifier) ?? undefined,
      providerProductId: plus.productIdentifier,
      startsAt: plus.originalPurchaseDate ?? plus.latestPurchaseDate ?? undefined,
      expiresAt: plus.expirationDate ?? null,
      willRenew: Boolean(plus.willRenew),
      managementUrl: info.managementURL ?? null,
    });
  }

  return records;
}

function mapStoreProductToOffer(product: PurchasesStoreProduct): LocalizedStoreOffer | null {
  const internalId = toInternalProductId(product.identifier);
  if (!internalId) return null;
  const catalog = PRODUCT_CATALOG[internalId];

  const intro = product.introPrice;
  const introOffer = intro
    ? {
        campaignId: catalog.launchOfferId,
        introOfferId: catalog.introOfferId,
        priceString: intro.priceString,
        amountMicros: Math.round(intro.price * 1_000_000),
        billingPeriodLabel: intro.period || (catalog.interval === 'year' ? 'year' : 'month'),
        cycles: intro.cycles || 1,
        eligible: true,
      }
    : undefined;

  return {
    productId: internalId,
    providerProductId: product.identifier,
    plan: catalog.plan,
    purchaseType: catalog.purchaseType,
    interval: catalog.interval,
    requiresPlusLifetime: catalog.requiresEntitlement === 'plus_lifetime',
    priceString: product.priceString,
    amountMicros: Math.round(product.price * 1_000_000),
    currencyCode: product.currencyCode,
    introOffer,
  };
}

function formatError(err: unknown): { code: 'cancelled' | 'network_error' | 'provider_error'; message: string } {
  const anyErr = err as { userCancelled?: boolean; code?: string | number; message?: string } | null;
  if (anyErr?.userCancelled) {
    return { code: 'cancelled', message: 'Purchase cancelled.' };
  }
  const msg = anyErr?.message ?? 'Store billing request failed.';
  if (/network|offline|timed?\s*out/i.test(msg)) {
    return { code: 'network_error', message: msg };
  }
  return { code: 'provider_error', message: msg };
}

async function ensureUserLoggedIn(userId: string): Promise<void> {
  if (!userId) return;
  try {
    const currentAppUserId = await Purchases.getAppUserID();
    if (currentAppUserId !== userId) {
      await Purchases.logIn(userId);
    }
  } catch {
    // Non-fatal; Purchases will still operate with its current app user ID.
  }
}

async function fetchStoreProducts(): Promise<PurchasesStoreProduct[]> {
  const subIds = getAllProviderProductIds('subscription');
  const otpIds = getAllProviderProductIds('non_subscription');

  const [subs, otps] = await Promise.all([
    subIds.length > 0 ? Purchases.getProducts(subIds, PRODUCT_CATEGORY.SUBSCRIPTION) : Promise.resolve([]),
    otpIds.length > 0 ? Purchases.getProducts(otpIds, PRODUCT_CATEGORY.NON_SUBSCRIPTION) : Promise.resolve([]),
  ]);

  return [...subs, ...otps];
}

export class RevenueCatBillingAdapter implements BillingAdapter {
  readonly provider: BillingProviderName = 'revenuecat';
  readonly status: BillingConfigurationStatus = 'configured';
  readonly supportsRestore = true;

  async fetchCatalogOffers(
    userId: string,
  ): Promise<BillingActionResult<readonly LocalizedStoreOffer[]>> {
    try {
      await ensureUserLoggedIn(userId);
      const products = await fetchStoreProducts();
      const offers = products
        .map(mapStoreProductToOffer)
        .filter((offer): offer is LocalizedStoreOffer => offer !== null);
      return { ok: true, data: offers };
    } catch (err) {
      const { code, message } = formatError(err);
      return { ok: false, code, message };
    }
  }

  async startPurchase(
    request: StartPurchaseRequest,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>> {
    try {
      await ensureUserLoggedIn(request.userId);
      const providerId = productMapper.toProvider(request.productId);
      if (!providerId) {
        return {
          ok: false,
          code: 'unavailable',
          message: 'This plan is not available in the store yet.',
        };
      }
      const catalog = PRODUCT_CATALOG[request.productId];
      const category =
        catalog.purchaseType === 'one_time'
          ? PRODUCT_CATEGORY.NON_SUBSCRIPTION
          : PRODUCT_CATEGORY.SUBSCRIPTION;
      const products = await Purchases.getProducts([providerId], category);
      const target = products.find((p) => p.identifier === providerId);
      if (!target) {
        return {
          ok: false,
          code: 'unavailable',
          message: 'Could not load this product from the store. Please try again later.',
        };
      }
      const { customerInfo } = await Purchases.purchaseStoreProduct(target);
      return { ok: true, data: mapCustomerInfoToEntitlements(customerInfo) };
    } catch (err) {
      const { code, message } = formatError(err);
      return { ok: false, code, message };
    }
  }

  async restorePurchases(
    userId: string,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>> {
    try {
      await ensureUserLoggedIn(userId);
      const customerInfo = await Purchases.restorePurchases();
      return { ok: true, data: mapCustomerInfoToEntitlements(customerInfo) };
    } catch (err) {
      const { code, message } = formatError(err);
      return { ok: false, code, message };
    }
  }

  async readVerifiedEntitlements(
    userId: string,
  ): Promise<BillingActionResult<readonly VerifiedEntitlementRecord[]>> {
    try {
      await ensureUserLoggedIn(userId);
      const customerInfo = await Purchases.getCustomerInfo();
      return { ok: true, data: mapCustomerInfoToEntitlements(customerInfo) };
    } catch (err) {
      const { code, message } = formatError(err);
      return { ok: false, code, message };
    }
  }

  mapProviderProductToInternal(providerProductId: string): InternalProductId | null {
    return toInternalProductId(providerProductId);
  }
}

let initialized = false;

export function initRevenueCatBilling(): void {
  if (initialized) return;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;

  const apiKey = resolveApiKey();
  if (!apiKey) return;

  try {
    if (__DEV__) {
      void Purchases.setLogLevel(LOG_LEVEL.DEBUG).catch(() => {});
    }
    Purchases.configure({ apiKey });
    setBillingAdapter(new RevenueCatBillingAdapter());
    setMembershipBillingEnabled(true);
    initialized = true;
  } catch {
    // Keep UnconfiguredBillingAdapter so app startup never crashes if native module is unavailable.
  }
}
