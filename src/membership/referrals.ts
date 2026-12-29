/**
 * Referral system client types, link/code helpers, pending-code storage,
 * and trusted backend client for the Supabase `monetization` Edge Function.
 *
 * TRUST MODEL:
 * - Personal referral codes, attributions, 14-day Plus setup rewards, and
 *   1-month paid-conversion rewards (capped at 6 per rolling 12 months) are
 *   computed and stored authoritatively on the Supabase backend.
 * - The client NEVER self-grants referral rewards or displays "Reward unlocked"
 *   unless confirmed by the backend.
 */

import { getSupabaseClient, getSupabaseEnvConfig } from '@/services/sync/supabaseClient';
import {
  REFERRAL_PAID_REWARD_ANNUAL_CAP,
  REFERRAL_SETUP_REWARD_DAYS,
  type PaidPlanTier,
} from './catalog';

declare const require: ((id: string) => unknown) | undefined;

const PENDING_REFERRAL_STORAGE_KEY = 'pochette.pending_referral_code.v1';
const REFERRAL_CODE_REGEX = /^[A-Z0-9-]{4,24}$/;

function getNativeAsyncStorage(): {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
} | null {
  if (typeof navigator !== 'undefined' && navigator.product === 'ReactNative' && typeof require === 'function') {
    try {
      const mod = require('@react-native-async-storage/async-storage') as {
        default?: {
          getItem?: (k: string) => Promise<string | null>;
          setItem?: (k: string, v: string) => Promise<void>;
          removeItem?: (k: string) => Promise<void>;
        };
        getItem?: (k: string) => Promise<string | null>;
        setItem?: (k: string, v: string) => Promise<void>;
        removeItem?: (k: string) => Promise<void>;
      };
      const storage = mod?.default ?? mod;
      if (
        typeof storage?.getItem === 'function' &&
        typeof storage?.setItem === 'function' &&
        typeof storage?.removeItem === 'function'
      ) {
        return {
          getItem: (k) => storage.getItem!(k),
          setItem: (k, v) => storage.setItem!(k, v),
          removeItem: (k) => storage.removeItem!(k),
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export type ReferralDisplayStatus = 'invite_sent' | 'friend_joined' | 'reward_unlocked';

export interface ReferralActivityItem {
  readonly id: string;
  /** Masked or generic label so personal data of referred friends isn't leaked. */
  readonly label: string;
  readonly status: ReferralDisplayStatus;
  readonly joinedAt: string | null;
  readonly setupRewardUnlockedAt: string | null;
  readonly paidRewardUnlockedAt: string | null;
}

export interface ReferralRewardItem {
  readonly id: string;
  readonly kind: 'setup_plus_14d' | 'paid_conversion_month';
  readonly tier: PaidPlanTier;
  readonly startsAt: string;
  readonly expiresAt: string;
  readonly status: 'active' | 'expired' | 'revoked' | 'superseded';
  readonly countsTowardAnnualCap: boolean;
}

export interface ReferralSummary {
  readonly referralCode: string;
  readonly shareUrl: string;
  readonly referrals: readonly ReferralActivityItem[];
  readonly rewards: readonly ReferralRewardItem[];
  readonly paidRewardsUsedLast12Months: number;
  readonly paidRewardsRemainingLast12Months: number;
  readonly paidRewardsAnnualCap: number;
  /** Whether the current user was attributed to an inviter. */
  readonly attributedInviterCode: string | null;
  readonly setupRewardClaimed: boolean;
  /** True only when real billing webhooks can verify paid conversions. */
  readonly paidConversionBillingConfigured: boolean;
}

export type ReferralClientResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly code:
        | 'unauthenticated'
        | 'offline'
        | 'backend_unavailable'
        | 'invalid_code'
        | 'self_referral'
        | 'already_attributed'
        | 'window_expired'
        | 'already_claimed'
        | 'error';
      readonly message: string;
    };

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function isValidReferralCodeFormat(raw: string): boolean {
  return REFERRAL_CODE_REGEX.test(normalizeReferralCode(raw));
}

export function buildReferralShareUrl(code: string): string {
  const normalized = normalizeReferralCode(code);
  return `https://pochette.dev/invite/${encodeURIComponent(normalized)}`;
}

export function extractReferralCodeFromUrl(urlString: string): string | null {
  try {
    const parsed = new URL(urlString);
    // Support pochette://invite/CODE, https://pochette.dev/invite/CODE, or ?ref=CODE
    const fromQuery = parsed.searchParams.get('ref') ?? parsed.searchParams.get('invite');
    if (fromQuery && isValidReferralCodeFormat(fromQuery)) {
      return normalizeReferralCode(fromQuery);
    }
    if (parsed.protocol === 'pochette:' && parsed.hostname === 'invite') {
      const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      if (isValidReferralCodeFormat(seg)) return normalizeReferralCode(seg);
    }
    const match = parsed.pathname.match(/\/invite\/([A-Za-z0-9-]{4,24})(?:\/|$)/i);
    if (match?.[1] && isValidReferralCodeFormat(match[1])) {
      return normalizeReferralCode(match[1]);
    }
    return null;
  } catch {
    return null;
  }
}

export async function savePendingReferralCode(code: string): Promise<void> {
  const normalized = normalizeReferralCode(code);
  if (!isValidReferralCodeFormat(normalized)) return;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, normalized);
      return;
    }
    const storage = getNativeAsyncStorage();
    if (storage) await storage.setItem(PENDING_REFERRAL_STORAGE_KEY, normalized);
  } catch {
    // Non-fatal storage error
  }
}

export async function getPendingReferralCode(): Promise<string | null> {
  try {
    const storage = getNativeAsyncStorage();
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY)
        : storage
          ? await storage.getItem(PENDING_REFERRAL_STORAGE_KEY)
          : null;
    if (!raw) return null;
    return isValidReferralCodeFormat(raw) ? normalizeReferralCode(raw) : null;
  } catch {
    return null;
  }
}

export async function clearPendingReferralCode(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
      return;
    }
    const storage = getNativeAsyncStorage();
    if (storage) await storage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
}

export function referralStatusLabel(status: ReferralDisplayStatus): string {
  switch (status) {
    case 'invite_sent':
      return 'Invite sent';
    case 'friend_joined':
      return 'Friend joined';
    case 'reward_unlocked':
      return 'Reward unlocked';
  }
}

/**
 * Plain-language explanation of how temporary 14-day referral Plus works and
 * how it interacts with a paid subscription started during the reward window.
 */
export const REFERRAL_TERMS_SUMMARY = {
  setupReward: `Invite a friend to Pochette. When they join with your link and set up their first wallet, you both get ${REFERRAL_SETUP_REWARD_DAYS} days of Pochette Plus, with no payment method required.`,
  temporaryExpiry: `The ${REFERRAL_SETUP_REWARD_DAYS}-day Plus reward is a temporary entitlement. When it expires, your account returns to Free unless you have an active subscription. Your wallets and data are never deleted.`,
  subscriptionInteraction:
    'If you subscribe to Plus or Pro during your 14-day reward, your paid store subscription begins through the App Store or Google Play without double-charging you, and your remaining temporary grant is never misrepresented as an extended store billing period.',
  paidConversionReward: `If your invited friend later completes an eligible paid Plus or Pro purchase (once store billing is live), you earn 1 month of your current paid plan, up to ${REFERRAL_PAID_REWARD_ANNUAL_CAP} paid rewards per rolling 12 months.`,
} as const;

async function callMonetizationFunction<T>(
  payload: Record<string, unknown>,
): Promise<ReferralClientResult<T>> {
  const client = getSupabaseClient();
  const { url, anonKey } = getSupabaseEnvConfig();
  if (!client || !url || !anonKey) {
    return {
      ok: false,
      code: 'backend_unavailable',
      message: 'Referrals require a connected Pochette cloud backend.',
    };
  }

  const session = (await client.auth.getSession()).data.session;
  if (!session?.access_token) {
    return {
      ok: false,
      code: 'unauthenticated',
      message: 'Sign in to view your referral code and track invite rewards.',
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
      body: JSON.stringify(payload),
    });

    const body = (await res.json().catch(() => null)) as
      | { ok?: boolean; data?: T; code?: string; error?: string }
      | null;

    if (!res.ok || !body?.ok || !body.data) {
      const code = (body?.code as ReferralClientResult<T> extends { ok: false; code: infer C } ? C : never) || 'error';
      return {
        ok: false,
        code: res.status === 401 ? 'unauthenticated' : res.status === 503 ? 'backend_unavailable' : code,
        message: body?.error || 'Could not load referral status right now. Please try again.',
      };
    }

    return { ok: true, data: body.data };
  } catch {
    return {
      ok: false,
      code: 'offline',
      message: 'Unable to reach Pochette servers. Check your internet connection and retry.',
    };
  }
}

export async function fetchReferralSummary(): Promise<ReferralClientResult<ReferralSummary>> {
  return callMonetizationFunction<ReferralSummary>({ action: 'referral_summary' });
}

export async function claimReferralCodeOnServer(
  code: string,
): Promise<ReferralClientResult<{ attributedCode: string }>> {
  const normalized = normalizeReferralCode(code);
  if (!isValidReferralCodeFormat(normalized)) {
    return {
      ok: false,
      code: 'invalid_code',
      message: 'Enter a valid referral code.',
    };
  }
  const result = await callMonetizationFunction<{ attributedCode: string }>({
    action: 'claim_referral',
    code: normalized,
  });
  if (result.ok) {
    await clearPendingReferralCode();
  }
  return result;
}

export async function notifyFirstWalletSetupForReferral(
  walletId: string,
): Promise<
  ReferralClientResult<{
    rewardGranted: boolean;
    expiresAt: string | null;
  }>
> {
  return callMonetizationFunction({
    action: 'complete_referral_setup',
    walletId,
  });
}

/**
 * Pure helper: computes rolling 12-month paid referral reward usage & remaining cap.
 * Mirrors the server-side Postgres enforcement logic.
 */
export function computeRollingPaidReferralCap(
  rewardTimestampsIso: readonly string[],
  nowMs = Date.now(),
  annualCap = REFERRAL_PAID_REWARD_ANNUAL_CAP,
): { used: number; remaining: number; capReached: boolean } {
  const windowStartMs = nowMs - 365 * 24 * 60 * 60 * 1000;
  let used = 0;
  for (const iso of rewardTimestampsIso) {
    const ts = Date.parse(iso);
    if (Number.isFinite(ts) && ts > windowStartMs && ts <= nowMs) {
      used += 1;
    }
  }
  const remaining = Math.max(0, annualCap - used);
  return { used, remaining, capReached: used >= annualCap };
}
