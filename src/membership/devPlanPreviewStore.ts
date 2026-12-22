/**
 * DEV-ONLY, in-memory plan preview override so we can visually inspect every
 * membership tier's UI & feature gates before RevenueCat is connected.
 *
 * Strictly guarded behind `__DEV__` — always returns `'real'` in release builds,
 * never writes to storage or Supabase, and never fabricates real purchases.
 *
 * EASY REMOVAL: delete this file + DevPlanPreviewBar.tsx, and remove the
 * single import in `src/membership/access.ts` and `src/app/settings/membership.tsx`.
 */
import { create } from 'zustand';
import type { VerifiedEntitlementRecord } from './billingAdapter';

export type DevPreviewMode =
  | 'real'
  | 'free'
  | 'plus'
  | 'plus_lifetime'
  | 'pro'
  | 'lifetime_pro';

const IS_DEV_RUNTIME = typeof __DEV__ !== 'undefined' && __DEV__;

interface DevPlanPreviewState {
  mode: DevPreviewMode;
  setMode: (mode: DevPreviewMode) => void;
}

export const useDevPlanPreviewStore = create<DevPlanPreviewState>((set) => ({
  mode: 'real',
  setMode: (mode) => set({ mode: IS_DEV_RUNTIME ? mode : 'real' }),
}));

export function getDevPlanPreviewMode(): DevPreviewMode {
  if (!IS_DEV_RUNTIME) return 'real';
  return useDevPlanPreviewStore.getState().mode;
}

function buildPreviewEntitlements(mode: Exclude<DevPreviewMode, 'real'>): readonly VerifiedEntitlementRecord[] {
  const futureIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  switch (mode) {
    case 'free':
      return [];
    case 'plus':
      return [
        {
          tier: 'plus',
          source: 'billing_provider',
          productId: 'pochette_plus_yearly',
          expiresAt: futureIso,
          willRenew: true,
        },
      ];
    case 'plus_lifetime':
      return [
        {
          tier: 'plus',
          source: 'billing_provider',
          productId: 'pochette_plus_lifetime',
          grantsLifetimePlus: true,
          expiresAt: null,
          willRenew: false,
        },
      ];
    case 'pro':
      return [
        {
          tier: 'pro',
          source: 'billing_provider',
          productId: 'pochette_pro_yearly',
          expiresAt: futureIso,
          willRenew: true,
        },
      ];
    case 'lifetime_pro':
      return [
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
          productId: 'pochette_pro_addon_yearly',
          expiresAt: futureIso,
          willRenew: true,
        },
      ];
  }
}

export function applyDevPlanPreview<
  T extends {
    verifiedEntitlements: readonly VerifiedEntitlementRecord[];
    info?: unknown;
  },
>(state: T, mode: DevPreviewMode = getDevPlanPreviewMode()): T {
  if (!IS_DEV_RUNTIME || mode === 'real') return state;
  return {
    ...state,
    info: undefined,
    verifiedEntitlements: buildPreviewEntitlements(mode),
  };
}
