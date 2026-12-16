import { AppState, NativeModules, Platform } from 'react-native';
import { useEffect } from 'react';
import { getSupabaseClient } from '@/services/sync/supabaseClient';
import { billingIntervals, paidPlans, subscriptionOffer, type BillingInterval, type PaidPlan } from './offer';
import { hasProAccess, setMembershipBillingEnabled, useMembershipStore as useStore, type MembershipState, type Offer } from './access';

const apiKey = Platform.select({
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY,
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY,
})?.trim();
export const billingEnabled = !!apiKey;
setMembershipBillingEnabled(billingEnabled);

let observers = 0;
let running = false;
let refreshQueued = false;

function reset(owner?: string) {
  useStore.setState({ owner, busy: false, info: undefined, offers: {}, message: undefined });
}

export async function billing(action: 'refresh' | 'buy' | 'restore' = 'refresh', interval: BillingInterval = 'month', plan: PaidPlan = 'plus') {
  if (running) {
    if (action === 'refresh') refreshQueued = true;
    return;
  }
  const client = getSupabaseClient();
  if (!apiKey || !client) return;
  running = true;
  const before = useStore.getState();
  useStore.setState({ busy: true, message: undefined });
  try {
    const user = (await client.auth.getSession()).data.session?.user;
    if (!user || user.is_anonymous) return reset();
    if (user.id !== before.owner) {
      reset(user.id);
      useStore.setState({ busy: true });
      if (action !== 'refresh') return;
    }
    if (!NativeModules.RNPurchases) {
      useStore.setState({ message: 'Update Pochette to use store purchases.' });
      return;
    }
    const { default: sdk } = await import('react-native-purchases');
    if (!(await sdk.isConfigured())) sdk.configure({ apiKey, appUserID: user.id });
    else if (await sdk.getAppUserID() !== user.id) await sdk.logIn(user.id);
    const current = () => useStore.getState().owner === user.id;
    if (!current()) return;
    let info = await sdk.getCustomerInfo();
    if (!current()) return;
    if (action === 'restore') info = await sdk.restorePurchases();
    const selected = before.offers[plan]?.[interval];
    if (action === 'buy' && selected && !info.entitlements.active.plus && !info.entitlements.active.pro) {
      info = (await sdk.purchasePackage(selected.pkg)).customerInfo;
    }
    if (!current()) return;
    const paid = info.entitlements.active.pro ?? info.entitlements.active.plus;
    useStore.setState({ info, offers: {}, message: action === 'restore' && !paid
      ? 'No active membership found.' : action === 'buy' && !paid
        ? 'Membership is pending. Check your store before trying again.' : undefined });
    if (paid) return;
    const offering = (await sdk.getOfferings()).current;
    if (!offering) return;
    const packages = {
      plus: { month: offering.monthly, year: offering.annual },
      pro: {
        month: offering.availablePackages.find(pkg => pkg.identifier === 'pro_monthly'),
        year: offering.availablePackages.find(pkg => pkg.identifier === 'pro_yearly'),
      },
    };
    const ids = paidPlans.flatMap(tier => billingIntervals.flatMap(term => packages[tier][term]?.product.identifier ?? []));
    const eligibility = Platform.OS === 'ios' && ids.length
      ? await sdk.checkTrialOrIntroductoryPriceEligibility(ids)
      : {};
    const offers: MembershipState['offers'] = {};
    for (const tier of paidPlans) {
      const tierOffers: Partial<Record<BillingInterval, Offer>> = {};
      for (const term of billingIntervals) {
        const pkg = packages[tier][term];
        if (!pkg) continue;
        const eligible = eligibility[pkg.product.identifier]?.status ===
          sdk.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE;
        const offer = subscriptionOffer(term, pkg.product, eligible);
        if (offer) tierOffers[term] = { ...offer, pkg };
      }
      offers[tier] = tierOffers;
    }
    if (current()) useStore.setState({ offers });
  } catch (error) {
    if (!(error as { userCancelled?: boolean })?.userCancelled) {
      useStore.setState({ message: 'Couldn’t verify membership. Check your connection and try restoring purchases.' });
    }
  } finally {
    running = false;
    useStore.setState({ busy: false });
    if (refreshQueued) {
      refreshQueued = false;
      void billing();
    }
  }
}

export function useMembership() {
  const state = useStore();
  useEffect(() => {
    if (!billingEnabled) return;
    observers++;
    const auth = getSupabaseClient()?.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id;
      if (id !== useStore.getState().owner) reset(id);
      if (id && event !== 'TOKEN_REFRESHED') queueMicrotask(() => void billing());
    });
    const sub = AppState.addEventListener('change', status => {
      if (status === 'active') void billing();
    });
    return () => {
      auth?.data.subscription.unsubscribe();
      sub.remove();
      if (--observers === 0) reset();
    };
  }, []);
  const plus = state.info?.entitlements.active.plus;
  const pro = state.info?.entitlements.active.pro;
  return { ...state, plus, pro, canUseCloud: hasProAccess(state.info) };
}