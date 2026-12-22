import { AppState } from 'react-native';
import { useEffect } from 'react';
import { getSupabaseClient, getSupabaseEnvConfig } from '@/services/sync/supabaseClient';
import { type BillingInterval, type PaidPlan } from './offer';
import { getSubscriptionProduct, type InternalProductId } from './catalog';
import {
  BILLING_NOT_CONFIGURED_MESSAGE,
  getBillingAdapter,
  type LocalizedStoreOffer,
  type VerifiedEntitlementRecord,
} from './billingAdapter';
import {
  DEFAULT_LAUNCH_OFFER_STATUS,
  DEFAULT_PLUS_LIFETIME_LAUNCH_OFFER_STATUS,
  hasPlusOrHigherAccess,
  hasProAccess,
  setMembershipBillingEnabled,
  useMembershipStore as useStore,
  type LaunchOfferStatus,
} from './access';

export const billingEnabled = getBillingAdapter().status === 'configured';
setMembershipBillingEnabled(billingEnabled);

let observers = 0;
let running = false;
let refreshQueued = false;

interface ServerMonetizationStatusPayload {
  billingConfigured?: boolean;
  promoCodesConfigured?: boolean;
  hadPriorPaidPurchase?: boolean;
  launchOffer?: LaunchOfferStatus;
  plusLifetimeLaunchOffer?: LaunchOfferStatus;
  verifiedEntitlements?: VerifiedEntitlementRecord[];
}

function reset(owner?: string) {
  const adapterStatus = getBillingAdapter().status;
  useStore.setState({
    owner,
    busy: false,
    billingStatus: adapterStatus,
    verifiedEntitlements: [],
    info: undefined,
    offers: {},
    storeOffers: {},
    launchOffer: DEFAULT_LAUNCH_OFFER_STATUS,
    plusLifetimeLaunchOffer: DEFAULT_PLUS_LIFETIME_LAUNCH_OFFER_STATUS,
    hadPriorPaidPurchase: false,
    promoCodesConfigured: false,
    message: undefined,
  });
}

async function fetchServerMonetizationStatus(
  accessToken: string,
): Promise<ServerMonetizationStatusPayload | null> {
  const { url, anonKey } = getSupabaseEnvConfig();
  if (!url || !anonKey) return null;
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/functions/v1/monetization`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ action: 'get_status' }),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      data?: ServerMonetizationStatusPayload;
    } | null;
    return body?.ok && body.data ? body.data : null;
  } catch {
    return null;
  }
}

export async function billing(
  action: 'refresh' | 'buy' | 'restore' = 'refresh',
  interval: BillingInterval | 'lifetime' = 'month',
  plan: PaidPlan = 'plus',
  explicitProductId?: InternalProductId,
) {
  if (running) {
    if (action === 'refresh') refreshQueued = true;
    return;
  }

  const adapter = getBillingAdapter();
  const isAdapterConfigured = adapter.status === 'configured';
  setMembershipBillingEnabled(isAdapterConfigured);

  const client = getSupabaseClient();
  if (!client) {
    if (action === 'buy' || action === 'restore') {
      useStore.setState({ message: BILLING_NOT_CONFIGURED_MESSAGE });
    }
    return;
  }

  running = true;
  const before = useStore.getState();
  useStore.setState({ busy: true, message: undefined });

  try {
    const session = (await client.auth.getSession()).data.session;
    const user = session?.user;
    if (!user || user.is_anonymous) {
      reset();
      if (action === 'buy' || action === 'restore') {
        useStore.setState({
          message: isAdapterConfigured
            ? 'Sign in first to manage your membership.'
            : BILLING_NOT_CONFIGURED_MESSAGE,
        });
      }
      return;
    }

    if (user.id !== before.owner) {
      reset(user.id);
      useStore.setState({ busy: true });
      if (action !== 'refresh') return;
    }

    // 1. Always fetch authoritative server entitlements (e.g. verified 14-day referral Plus
    //    grants and authoritative launch-offer/promo configuration state).
    const serverStatus = session.access_token
      ? await fetchServerMonetizationStatus(session.access_token)
      : null;

    if (useStore.getState().owner !== user.id) return;

    const serverEntitlements = serverStatus?.verifiedEntitlements ?? [];
    const hadPriorPaidPurchase = Boolean(serverStatus?.hadPriorPaidPurchase);
    const launchOffer = serverStatus?.launchOffer ?? DEFAULT_LAUNCH_OFFER_STATUS;
    const plusLifetimeLaunchOffer =
      serverStatus?.plusLifetimeLaunchOffer ?? DEFAULT_PLUS_LIFETIME_LAUNCH_OFFER_STATUS;
    const promoCodesConfigured = Boolean(serverStatus?.promoCodesConfigured);

    // 2. If billing adapter is NOT configured (RevenueCat not connected yet), return honestly.
    //    NEVER fabricate purchases, receipts, or paid entitlements.
    if (!isAdapterConfigured) {
      useStore.setState({
        billingStatus: 'not_configured',
        verifiedEntitlements: serverEntitlements,
        hadPriorPaidPurchase,
        launchOffer,
        plusLifetimeLaunchOffer,
        promoCodesConfigured,
        offers: {},
        storeOffers: {},
        message:
          action === 'buy' || action === 'restore' ? BILLING_NOT_CONFIGURED_MESSAGE : undefined,
      });
      return;
    }

    // 3. Configured billing adapter path (ready for future RevenueCatBillingAdapter).
    if (action === 'buy') {
      const productId =
        explicitProductId ??
        (interval === 'lifetime'
          ? 'pochette_plus_lifetime'
          : getSubscriptionProduct(plan, interval).id);
      const purchaseRes = await adapter.startPurchase({
        userId: user.id,
        productId,
        plan,
        interval,
      });
      if (!purchaseRes.ok) {
        useStore.setState({
          message: purchaseRes.code === 'cancelled' ? undefined : purchaseRes.message,
        });
        return;
      }
      useStore.setState({
        verifiedEntitlements: [...serverEntitlements, ...purchaseRes.data],
        launchOffer,
        plusLifetimeLaunchOffer,
        promoCodesConfigured,
      });
      return;
    }

    if (action === 'restore') {
      const restoreRes = await adapter.restorePurchases(user.id);
      if (!restoreRes.ok) {
        useStore.setState({ message: restoreRes.message });
        return;
      }
      const merged = [...serverEntitlements, ...restoreRes.data];
      useStore.setState({
        verifiedEntitlements: merged,
        launchOffer,
        plusLifetimeLaunchOffer,
        promoCodesConfigured,
        message: merged.length === 0 ? 'No active membership found.' : undefined,
      });
      return;
    }

    const [entRes, offersRes] = await Promise.all([
      adapter.readVerifiedEntitlements(user.id),
      adapter.fetchCatalogOffers(user.id),
    ]);
    const providerEntitlements = entRes.ok ? entRes.data : [];
    const storeOffers: Partial<Record<InternalProductId, LocalizedStoreOffer>> = {};
    if (offersRes.ok) {
      for (const item of offersRes.data) {
        storeOffers[item.productId] = item;
      }
    }
    useStore.setState({
      billingStatus: 'configured',
      verifiedEntitlements: [...serverEntitlements, ...providerEntitlements],
      hadPriorPaidPurchase,
      storeOffers,
      launchOffer,
      plusLifetimeLaunchOffer,
      promoCodesConfigured,
    });
  } catch {
    useStore.setState({
      message: 'Could not verify membership right now. Please check your connection and try again.',
    });
  } finally {
    running = false;
    useStore.setState({ busy: false });
    if (refreshQueued) {
      refreshQueued = false;
      void billing('refresh');
    }
  }
}

export function useMembership() {
  const state = useStore();
  useEffect(() => {
    observers++;
    const auth = getSupabaseClient()?.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id;
      if (id !== useStore.getState().owner) reset(id);
      if (id && event !== 'TOKEN_REFRESHED') queueMicrotask(() => void billing('refresh'));
    });
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'active') void billing('refresh');
    });
    if (observers === 1) {
      queueMicrotask(() => void billing('refresh'));
    }
    return () => {
      auth?.data.subscription.unsubscribe();
      sub.remove();
      if (--observers === 0) reset();
    };
  }, []);

  const plus = state.info?.entitlements.active.plus;
  const pro = state.info?.entitlements.active.pro;
  const hasPlus = hasPlusOrHigherAccess(state.info);
  const hasPro = hasProAccess(state.info);

  return {
    ...state,
    plus,
    pro,
    hasPlus,
    hasPro,
    billingConfigured: state.billingStatus === 'configured',
    canUseCloud: hasPro,
  };
}
