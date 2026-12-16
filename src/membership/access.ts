import { create } from 'zustand';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import type { BillingInterval, PaidPlan, SubscriptionPrice } from './offer';

export type Offer = SubscriptionPrice & { pkg: PurchasesPackage; trial: boolean };
export type MembershipState = {
  owner?: string;
  busy: boolean;
  info?: CustomerInfo;
  offers: Partial<Record<PaidPlan, Partial<Record<BillingInterval, Offer>>>>;
  message?: string;
};

export const useMembershipStore = create<MembershipState>(() => ({ busy: false, offers: {} }));
let billingEnabled = false;

export function setMembershipBillingEnabled(enabled: boolean) {
  billingEnabled = enabled;
}

export function hasProAccess(info?: CustomerInfo) {
  return !billingEnabled || Boolean(info?.entitlements.active.pro);
}

function hasSyncAccess(info?: CustomerInfo) {
  return !billingEnabled || Boolean(info?.entitlements.active.plus || info?.entitlements.active.pro);
}

export function canSyncMembership() {
  return hasSyncAccess(useMembershipStore.getState().info);
}

export function canUseProMembership() {
  return hasProAccess(useMembershipStore.getState().info);
}

export function useMembershipAccess() {
  const canSync = useMembershipStore(state => hasSyncAccess(state.info));
  const canUsePro = useMembershipStore(state => hasProAccess(state.info));
  return { canSync, canUsePro };
}