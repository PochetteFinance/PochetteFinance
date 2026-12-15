import React, { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import type { GestureType } from 'react-native-gesture-handler';

export type MainTabName = 'index' | 'activity' | 'insights' | 'more';

const TabSwipeGestureContext = createContext<GestureType | null>(null);

export const TabSwipeGestureProvider = TabSwipeGestureContext.Provider;

export function useTabSwipeGesture(): GestureType | null {
  return useContext(TabSwipeGestureContext);
}

let webTabSwipeActiveLocks = 0;
let webTabSwipeLockedUntil = 0;
const webTabSwipeLockListeners = new Set<(locked: boolean) => void>();

function notifyWebTabSwipeLock(locked: boolean): void {
  webTabSwipeLockListeners.forEach((listener) => listener(locked));
}

/**
 * Prevents page-level horizontal tab swipes on web while a user interacts with
 * an inner horizontally scrollable region (e.g. the Overview accounts carousel).
 */
export function lockWebTabSwipe(): void {
  webTabSwipeActiveLocks += 1;
  webTabSwipeLockedUntil = Date.now() + 1500;
  notifyWebTabSwipeLock(true);
}

export function unlockWebTabSwipe(): void {
  webTabSwipeActiveLocks = Math.max(0, webTabSwipeActiveLocks - 1);
  // Keep locked briefly so the outer PanGesture's onEnd from the same touch cannot fire.
  webTabSwipeLockedUntil = Date.now() + 260;
  if (webTabSwipeActiveLocks === 0) {
    setTimeout(() => {
      if (webTabSwipeActiveLocks === 0 && Date.now() >= webTabSwipeLockedUntil) {
        notifyWebTabSwipeLock(false);
      }
    }, 280);
  }
}

export function isWebTabSwipeLocked(): boolean {
  return webTabSwipeActiveLocks > 0 || Date.now() < webTabSwipeLockedUntil;
}

export function subscribeWebTabSwipeLock(listener: (locked: boolean) => void): () => void {
  webTabSwipeLockListeners.add(listener);
  return () => {
    webTabSwipeLockListeners.delete(listener);
  };
}

export const USES_NATIVE_IOS_TABS =
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

interface NativeTabSwipeWrapperProps {
  currentTab: MainTabName;
  enablePan?: boolean;
  children: React.ReactNode;
}

/**
 * Pass-through wrapper. Side-by-side horizontal page swiping is handled
 * directly by SwipeableTabs in (tabs)/_layout.tsx on all platforms.
 */
export function NativeTabSwipeWrapper({ children }: NativeTabSwipeWrapperProps) {
  return <>{children}</>;
}
