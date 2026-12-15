import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Redirect, router } from 'expo-router';
import { useTabsWithTriggers } from 'expo-router/ui';
import { BlurTargetView } from 'expo-blur';
import { Tabs as NativeScreensTabs } from 'react-native-screens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '@/utils/haptics';
import { FloatingDock } from '@/components/ui';
import {
  TabSwipeGestureProvider,
  isWebTabSwipeLocked,
} from '@/components/ui/NativeTabSwipeWrapper';
import { useTheme } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';

const USES_NATIVE_IOS_TAB_BAR =
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;

const IOS_NATIVE_TABS = [
  {
    key: 'index',
    title: 'Home',
    icon: 'house',
    selectedIcon: 'house.fill',
    preventNativeSelection: false,
  },
  {
    key: 'activity',
    title: 'Activity',
    icon: 'list.bullet.rectangle',
    selectedIcon: 'list.bullet.rectangle.fill',
    preventNativeSelection: false,
  },
  {
    key: 'add',
    title: 'Add',
    icon: 'plus.circle.fill',
    selectedIcon: 'plus.circle.fill',
    accessibilityLabel: 'Add transaction',
    preventNativeSelection: true,
  },
  {
    key: 'insights',
    title: 'Insights',
    icon: 'chart.bar',
    selectedIcon: 'chart.bar.fill',
    preventNativeSelection: false,
  },
  {
    key: 'more',
    title: 'More',
    icon: 'ellipsis.circle',
    selectedIcon: 'ellipsis.circle.fill',
    preventNativeSelection: false,
  },
] as const;

const IOS_TAB_LABEL_STATE = {
  tabBarItemTitleFontFamily: 'DMSansSemibold',
  tabBarItemTitleFontSize: 10,
} as const;

const IOS_TAB_ITEM_APPEARANCE = {
  normal: IOS_TAB_LABEL_STATE,
  selected: IOS_TAB_LABEL_STATE,
  focused: IOS_TAB_LABEL_STATE,
  disabled: {},
};

const IOS_TAB_STANDARD_APPEARANCE = {
  stacked: IOS_TAB_ITEM_APPEARANCE,
  inline: IOS_TAB_ITEM_APPEARANCE,
  compactInline: IOS_TAB_ITEM_APPEARANCE,
};

const IOS_TAB_SCROLL_EDGE_APPEARANCE = {
  stacked: IOS_TAB_ITEM_APPEARANCE,
  inline: IOS_TAB_ITEM_APPEARANCE,
  compactInline: IOS_TAB_ITEM_APPEARANCE,
  tabBarBlurEffect: 'none' as const,
  tabBarShadowColor: 'transparent',
};

const TAB_ORDER = ['index', 'activity', 'insights', 'more'] as const;
const TAB_TRIGGERS = [
  { type: 'internal', name: 'index', href: '/(tabs)' },
  { type: 'internal', name: 'activity', href: '/(tabs)/activity' },
  { type: 'internal', name: 'insights', href: '/(tabs)/insights' },
  { type: 'internal', name: 'more', href: '/(tabs)/more' },
  { type: 'internal', name: 'add', href: '/(tabs)/add' },
] satisfies Parameters<typeof useTabsWithTriggers>[0]['triggers'];
const PAGE_SPRING = { damping: 25, stiffness: 245, mass: 0.85, overshootClamping: true };

function IOSNativeTabBarOverlay({
  activeTabName,
  tintColor,
}: {
  activeTabName: (typeof TAB_ORDER)[number];
  tintColor: string;
}) {
  const insets = useSafeAreaInsets();
  const [provenance, setProvenance] = useState(0);
  // Keep the native UITabBarController strip sized tightly to the floating iOS 26
  // Liquid Glass tab bar so all content above it receives touches and swipes directly.
  const barHeight = Math.max(insets.bottom, 12) + 66;

  return (
    <View style={[styles.iosNativeTabBar, { height: barHeight }]} pointerEvents="box-none">
      <NativeScreensTabs.Host
        navStateRequest={{
          selectedScreenKey: activeTabName,
          baseProvenance: provenance,
        }}
        nativeContainerStyle={styles.transparent}
        ios={{
          tabBarTintColor: tintColor,
          tabBarMinimizeBehavior: 'never',
          tabBarControllerMode: 'tabBar',
        }}
        onTabSelected={({ nativeEvent }) => {
          setProvenance(nativeEvent.provenance);
          const origin = nativeEvent.actionOrigin as string;
          const isNativeAction = origin !== 'programmatic-js' && origin !== 'programmaticJs';
          if (!isNativeAction) return;
          const trigger = TAB_TRIGGERS.find((item) => item.name === nativeEvent.selectedScreenKey);
          if (trigger && trigger.name !== 'add') {
            haptics.selection();
            router.navigate(trigger.href);
          }
        }}
        onTabSelectionPrevented={({ nativeEvent }) => {
          setProvenance(nativeEvent.provenance);
          if (nativeEvent.preventedScreenKey === 'add') {
            haptics.medium();
            openTransactionEditor('/transaction/new');
          }
        }}
      >
        {IOS_NATIVE_TABS.map((tab) => (
          <NativeScreensTabs.Screen
            key={tab.key}
            screenKey={tab.key}
            title={tab.title}
            tabBarItemAccessibilityLabel={
              'accessibilityLabel' in tab ? tab.accessibilityLabel : tab.title
            }
            preventNativeSelection={tab.preventNativeSelection}
            animation="none"
            style={styles.transparent}
            ios={{
              icon: { type: 'sfSymbol', name: tab.icon },
              selectedIcon: { type: 'sfSymbol', name: tab.selectedIcon },
              standardAppearance: IOS_TAB_STANDARD_APPEARANCE,
              scrollEdgeAppearance: IOS_TAB_SCROLL_EDGE_APPEARANCE,
              overrideScrollViewContentInsetAdjustmentBehavior: false,
            }}
          />
        ))}
      </NativeScreensTabs.Host>
    </View>
  );
}

let lastWebSwipeNavAt = 0;

function WebTabs() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const { state, descriptors, navigation, NavigationContent } = useTabsWithTriggers({
    triggers: TAB_TRIGGERS,
    backBehavior: 'firstRoute',
  });
  const routes = TAB_ORDER.flatMap(name => state.routes.filter(route => route.name === name));
  const activeRoute = state.routes[state.index];
  const index = Math.max(0, TAB_ORDER.findIndex(name => name === activeRoute?.name));
  const activeTabRoute = routes.find((item) => item.name === TAB_ORDER[index]) ?? activeRoute;

  const commit = useCallback((next: number) => {
    if (next === index || isWebTabSwipeLocked()) return;
    const now = Date.now();
    if (now - lastWebSwipeNavAt < 180) return;
    lastWebSwipeNavAt = now;
    router.navigate(TAB_TRIGGERS[next].href);
  }, [index]);

  const webSwipe = useMemo(() => Gesture.Pan()
    // Insights handles its own horizontal sub-tab swipes and outward edge swipes.
    .enabled(!isDesktop && TAB_ORDER[index] !== 'insights')
    .activeOffsetX([-28, 28])
    .failOffsetY([-10, 10])
    .onEnd(({ translationX, velocityX }) => {
      'worklet';
      const left = translationX < -56 || (translationX < -28 && velocityX < -350);
      const right = translationX > 56 || (translationX > 28 && velocityX > 350);
      if (!left && !right) return;
      const next = Math.max(0, Math.min(TAB_ORDER.length - 1, index + (left ? 1 : -1)));
      if (next !== index) scheduleOnRN(commit, next);
    }), [commit, index, isDesktop]);

  if (isDesktop) {
    return (
      <NavigationContent>
        {activeRoute?.name === 'add' ? <Redirect href="/transaction/new" /> : null}
        <View style={[styles.scene, { backgroundColor: colors.background }]}>
          {activeTabRoute ? descriptors[activeTabRoute.key]?.render() : null}
        </View>
      </NavigationContent>
    );
  }

  return (
    <NavigationContent>
      {activeRoute?.name === 'add' ? <Redirect href="/transaction/new" /> : null}
      <View style={[styles.scene, { backgroundColor: colors.background }]}>
        <TabSwipeGestureProvider value={webSwipe}>
          <GestureDetector gesture={webSwipe} touchAction="pan-y">
            <View style={styles.viewport}>
              {activeTabRoute ? descriptors[activeTabRoute.key]?.render() : null}
            </View>
          </GestureDetector>
        </TabSwipeGestureProvider>
        <FloatingDock
          state={state}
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

function SwipeableTabs() {
  const { colors, reducedMotion } = useTheme();
  const { isDesktop } = useResponsive();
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
    .activeOffsetX([-24, 24])
    .failOffsetY([-12, 12])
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
    <TabSwipeGestureProvider value={swipe}>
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
    </TabSwipeGestureProvider>
  );

  if (isDesktop) {
    const activeDesktopRoute = routes.find((item) => item.name === TAB_ORDER[index]) ?? activeRoute;
    return (
      <NavigationContent>
        {activeRoute?.name === 'add' ? <Redirect href="/transaction/new" /> : null}
        <View style={[styles.scene, { backgroundColor: colors.background }]}>
          {activeDesktopRoute ? descriptors[activeDesktopRoute.key]?.render() : null}
        </View>
      </NavigationContent>
    );
  }

  return (
    <NavigationContent>
      {activeRoute?.name === 'add' ? <Redirect href="/transaction/new" /> : null}
      <View style={[styles.scene, { backgroundColor: colors.background }]}>
        {Platform.OS === 'android'
          ? <BlurTargetView ref={blurTarget} style={styles.scene}>{pager}</BlurTargetView>
          : pager}
        {USES_NATIVE_IOS_TAB_BAR ? (
          <IOSNativeTabBarOverlay activeTabName={TAB_ORDER[index]} tintColor={colors.accent} />
        ) : (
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
        )}
      </View>
    </NavigationContent>
  );
}

export default function TabsLayout() {
  if (Platform.OS === 'web') {
    return <WebTabs />;
  }
  return <SwipeableTabs />;
}

const styles = StyleSheet.create({
  scene: { flex: 1, minHeight: 0 },
  viewport: { flex: 1, minHeight: 0, overflow: 'hidden' },
  track: { flex: 1, flexDirection: 'row' },
  iosNativeTabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'visible',
  },
  transparent: {
    backgroundColor: 'transparent',
  },
});
