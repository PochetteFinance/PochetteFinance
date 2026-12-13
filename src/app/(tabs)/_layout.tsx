import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Redirect, router } from 'expo-router';
import { useTabsWithTriggers } from 'expo-router/ui';
import { BlurTargetView } from 'expo-blur';
import { NativeTabs } from 'expo-router/native-tabs';
import { haptics } from '@/utils/haptics';
import { FloatingDock } from '@/components/ui';
import { useTheme } from '@/theme';

const TAB_ORDER = ['index', 'activity', 'insights', 'more'] as const;
const TAB_TRIGGERS = [
  { type: 'internal', name: 'index', href: '/(tabs)' },
  { type: 'internal', name: 'activity', href: '/(tabs)/activity' },
  { type: 'internal', name: 'insights', href: '/(tabs)/insights' },
  { type: 'internal', name: 'more', href: '/(tabs)/more' },
  { type: 'internal', name: 'add', href: '/(tabs)/add' },
] satisfies Parameters<typeof useTabsWithTriggers>[0]['triggers'];
const PAGE_SPRING = { damping: 25, stiffness: 245, mass: 0.85, overshootClamping: true };

function SwipeableTabs() {
  const { colors, reducedMotion } = useTheme();
  const { state, descriptors, navigation, NavigationContent } = useTabsWithTriggers({
    triggers: TAB_TRIGGERS,
    backBehavior: 'firstRoute',
  });
  const routes = TAB_ORDER.flatMap(name => state.routes.filter(route => route.name === name));
  const activeRoute = state.routes[state.index];
  const index = Math.max(0, TAB_ORDER.findIndex(name => name === activeRoute?.name));
  const { width: windowWidth } = useWindowDimensions();
  const [pageWidth, setPageWidth] = useState(windowWidth);
  const [loaded, setLoaded] = useState(() => ({
    index,
    first: Math.max(0, index - 1),
    last: Math.min(TAB_ORDER.length - 1, index + 1),
  }));
  // Mount neighbors before a gesture and keep any page we can travel across mounted.
  if (loaded.index !== index) {
    setLoaded({
      index,
      first: Math.max(0, Math.min(loaded.first, index - 1)),
      last: Math.min(TAB_ORDER.length - 1, Math.max(loaded.last, index + 1)),
    });
  }
  const progress = useSharedValue(index);
  const dragStart = useSharedValue(index);
  const dragActivationX = useSharedValue(0);
  const destination = useSharedValue(index);
  const blurTarget = useRef<React.ComponentRef<typeof View>>(null);

  useEffect(() => {
    // Expo Router creates tab routes on demand. Preload them so a swipe can
    // reveal the next screen before it becomes focused.
    for (const name of TAB_ORDER) {
      if (!state.routes.some(route => route.name === name)) navigation.preload(name);
    }
  }, [navigation, state.routes]);

  useLayoutEffect(() => {
    if (reducedMotion) progress.set(index);
    else if (destination.get() !== index) progress.set(withSpring(index, PAGE_SPRING));
    destination.set(index);
  }, [destination, index, progress, reducedMotion]);

  const commit = useCallback((next: number) => {
    if (next === index) return;
    haptics.selection();
    router.navigate(TAB_TRIGGERS[next].href);
  }, [index]);

  const swipe = useMemo(() => Gesture.Pan()
    // Insights handles its own swipes, including outward swipes at its ends.
    .enabled(TAB_ORDER[index] !== 'insights')
    .activeOffsetX([-20, 20])
    .failOffsetY([-20, 20])
    .onStart(({ translationX }) => {
      'worklet';
      dragStart.set(progress.value);
      dragActivationX.set(translationX);
      cancelAnimation(progress);
    })
    .onUpdate(({ translationX }) => {
      'worklet';
      if (reducedMotion || pageWidth <= 0) return;
      const next = dragStart.value - (translationX - dragActivationX.value) / pageWidth;
      const first = Math.max(0, index - 1);
      const last = Math.min(TAB_ORDER.length - 1, index + 1);
      progress.set(Math.max(first, Math.min(last, next)));
    })
    .onEnd(({ translationX, velocityX }) => {
      'worklet';
      const left = translationX < -pageWidth * 0.18 || (translationX < -32 && velocityX < -400);
      const right = translationX > pageWidth * 0.18 || (translationX > 32 && velocityX > 400);
      const next = Math.max(0, Math.min(TAB_ORDER.length - 1, index + (left ? 1 : right ? -1 : 0)));
      destination.set(next);
      progress.set(reducedMotion ? next : withSpring(next, PAGE_SPRING));
      if (next !== index) scheduleOnRN(commit, next);
    })
    .onFinalize((_, success) => {
      'worklet';
      if (!success) progress.set(reducedMotion ? index : withSpring(index, PAGE_SPRING));
    }), [commit, destination, dragActivationX, dragStart, index, pageWidth, progress, reducedMotion]);

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -pageWidth * progress.value }],
  }));

  const pager = (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View
        style={styles.viewport}
        onLayout={({ nativeEvent }) => {
          const width = nativeEvent.layout.width;
          if (width > 0) setPageWidth(width);
        }}
      >
        <Animated.View style={[styles.track, { width: pageWidth * TAB_ORDER.length }, trackStyle]}>
          {TAB_ORDER.map((name, page) => {
            const route = routes.find(item => item.name === name);
            const focused = index === page;
            return (
              <View
                key={name}
                style={{ width: pageWidth, height: '100%', backgroundColor: colors.background }}
                pointerEvents={focused ? 'auto' : 'none'}
                aria-hidden={!focused}
                accessibilityElementsHidden={!focused}
                importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}
              >
                {route && page >= loaded.first && page <= loaded.last
                  ? descriptors[route.key]?.render()
                  : null}
              </View>
            );
          })}
        </Animated.View>
      </View>
    </GestureDetector>
  );

  return (
    <NavigationContent>
      {activeRoute?.name === 'add' ? <Redirect href="/transaction/new" /> : null}
      <View style={[styles.scene, { backgroundColor: colors.background }]}>
        {Platform.OS === 'android'
          ? <BlurTargetView ref={blurTarget} style={styles.scene}>{pager}</BlurTargetView>
          : pager}
        <FloatingDock
          state={state}
          blurTarget={Platform.OS === 'android' ? blurTarget : undefined}
          navigation={navigation}
          navigateToTab={(key) => {
            const route = state.routes.find(item => item.key === key);
            const trigger = TAB_TRIGGERS.find(item => item.name === route?.name);
            if (trigger) router.navigate(trigger.href);
          }}
        />
      </View>
    </NavigationContent>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  if (Platform.OS === 'ios' && parseInt(Platform.Version, 10) >= 26) {
    return (
      <NativeTabs tintColor={colors.accent} minimizeBehavior="never" labelStyle={{ fontFamily: 'DMSansSemibold', fontSize: 10 }}>
        <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="activity" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={{ default: 'list.bullet.rectangle', selected: 'list.bullet.rectangle.fill' }} />
          <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        {/* SDK 58 emits tabPress for a disabled trigger without selecting it. */}
        <NativeTabs.Trigger name="add" disabled accessibilityLabel="Add transaction"
          listeners={{ tabPress: () => { haptics.medium(); router.push('/transaction/new'); } }}>
          <NativeTabs.Trigger.Icon sf="plus.circle.fill" />
          <NativeTabs.Trigger.Label>Add</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="insights" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }} />
          <NativeTabs.Trigger.Label>Insights</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="more" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={{ default: 'ellipsis.circle', selected: 'ellipsis.circle.fill' }} />
          <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  return <SwipeableTabs />;
}

const styles = StyleSheet.create({
  scene: { flex: 1 },
  viewport: { flex: 1, overflow: 'hidden' },
  track: { flex: 1, flexDirection: 'row' },
});
