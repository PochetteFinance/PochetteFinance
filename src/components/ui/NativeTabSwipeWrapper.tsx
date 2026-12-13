import React, { useCallback, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { router } from 'expo-router';
import { haptics } from '@/utils/haptics';

const TAB_ROUTES = [
  { name: 'index', href: '/(tabs)' },
  { name: 'activity', href: '/(tabs)/activity' },
  { name: 'insights', href: '/(tabs)/insights' },
  { name: 'more', href: '/(tabs)/more' },
] as const;

export type MainTabName = (typeof TAB_ROUTES)[number]['name'];

export const USES_NATIVE_IOS_TABS =
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

interface NativeTabSwipeWrapperProps {
  currentTab: MainTabName;
  children: React.ReactNode;
}

/**
 * Enables left/right swipe navigation between tabs when running inside iOS NativeTabs.
 * On Android (and iOS < 26 / web), SwipeableTabs in (tabs)/_layout.tsx already handles
 * horizontal swiping, so this renders children directly with zero overhead.
 */
export function NativeTabSwipeWrapper({ currentTab, children }: NativeTabSwipeWrapperProps) {
  const currentIndex = TAB_ROUTES.findIndex((t) => t.name === currentTab);

  const navigateAdjacent = useCallback(
    (delta: -1 | 1) => {
      const next = currentIndex + delta;
      if (next < 0 || next >= TAB_ROUTES.length) return;
      haptics.selection();
      router.navigate(TAB_ROUTES[next].href);
    },
    [currentIndex],
  );

  const swipe = useMemo(
    () =>
      Gesture.Pan()
        .enabled(USES_NATIVE_IOS_TABS)
        .activeOffsetX([-24, 24])
        .failOffsetY([-18, 18])
        .onEnd(({ translationX, velocityX }) => {
          'worklet';
          const goNext = translationX < -56 || (translationX < -24 && velocityX < -380);
          const goPrev = translationX > 56 || (translationX > 24 && velocityX > 380);
          if (goNext) {
            scheduleOnRN(navigateAdjacent, 1);
          } else if (goPrev) {
            scheduleOnRN(navigateAdjacent, -1);
          }
        }),
    [navigateAdjacent],
  );

  if (!USES_NATIVE_IOS_TABS) {
    return <>{children}</>;
  }

  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.flex}>{children}</View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
