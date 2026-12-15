import { WALLET_CARD_ASPECT_RATIO } from '@/theme';
import type React from 'react';
import type { View } from 'react-native';
import { router } from 'expo-router';

let accountDetailPreloaded = false;
let activeLiftSetter: ((id: string | null) => void) | null = null;
let pendingLift: { accountId: string; onLift: (id: string | null) => void } | null = null;
let lastOpenAt = 0;

/**
 * Pre-evaluates the Account Detail route module on idle so the very first tap
 * on any account card after app launch starts its morph transition immediately.
 */
export function preloadAccountDetailRoute(): void {
  if (accountDetailPreloaded) return;
  accountDetailPreloaded = true;
  void import('@/app/accounts/[id]').catch(() => {
    accountDetailPreloaded = false;
  });
}

/**
 * Hides the tapped card on the underlying screen on the exact frame the Account
 * Detail morph surface takes over, avoiding any blank-slot flicker on open.
 */
export function activateLiftedAccountCard(): void {
  if (!pendingLift) return;
  const { accountId, onLift } = pendingLift;
  pendingLift = null;
  activeLiftSetter = onLift;
  onLift(accountId);
}

/**
 * Restores the lifted card on the underlying screen before the close crossfade
 * finishes so the morph lands seamlessly onto the real card with zero lag.
 */
export function restoreLiftedAccountCard(): void {
  pendingLift = null;
  const restore = activeLiftSetter;
  activeLiftSetter = null;
  restore?.(null);
}

export function openAccountDetailFromNode(
  accountId: string,
  node: React.ComponentRef<typeof View> | null | undefined,
  onLift?: (id: string | null) => void,
): void {
  const now = Date.now();
  if (now - lastOpenAt < 320) return;
  lastOpenAt = now;

  if (node && typeof node.measureInWindow === 'function') {
    node.measureInWindow((x: number, y: number, width: number, height: number) => {
      if (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(width) &&
        Number.isFinite(height) &&
        width > 40 &&
        height > 40
      ) {
        // Match the exact visual WalletCard face (fullWidth clamps at 440, creditDetails sits below the card).
        const cardW = Math.min(width, 440);
        const cardX = width > 440 ? x + (width - cardW) / 2 : x;
        const cardH = Math.min(height, cardW / WALLET_CARD_ASPECT_RATIO + 3);
        pendingLift = onLift ? { accountId, onLift } : null;
        router.push({
          pathname: '/accounts/[id]',
          params: {
            id: accountId,
            originX: cardX.toFixed(1),
            originY: y.toFixed(1),
            originW: cardW.toFixed(1),
            originH: cardH.toFixed(1),
          },
        });
        return;
      }

      pendingLift = null;
      activeLiftSetter = null;
      router.push({
        pathname: '/accounts/[id]',
        params: { id: accountId },
      });
    });
    return;
  }

  pendingLift = null;
  activeLiftSetter = null;
  router.push({
    pathname: '/accounts/[id]',
    params: { id: accountId },
  });
}
