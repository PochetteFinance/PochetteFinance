import React from 'react';
import { Platform } from 'react-native';

export type MainTabName = 'index' | 'activity' | 'insights' | 'more';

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
