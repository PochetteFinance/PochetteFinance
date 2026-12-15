import React, { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import type { GestureType } from 'react-native-gesture-handler';

export type MainTabName = 'index' | 'activity' | 'insights' | 'more';

const TabSwipeGestureContext = createContext<GestureType | null>(null);

export const TabSwipeGestureProvider = TabSwipeGestureContext.Provider;

export function useTabSwipeGesture(): GestureType | null {
  return useContext(TabSwipeGestureContext);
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
