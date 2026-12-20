import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  subscribeWebTabSwipeLock,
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
const INSIGHTS_INDEX = TAB_ORDER.indexOf('insights');
const TAB_TRIGGERS = [
  { type: 'internal', name: 'index', href: '/(tabs)' },
  { type: 'internal', name: 'activity', href: '/(tabs)/activity' },
  { type: 'internal', name: 'insights', href: '/(tabs)/insights' },
  { type: 'internal', name: 'more', href: '/(tabs)/more' },
  { type: 'internal', name: 'add', href: '/(tabs)/add' },
] satisfies Parameters<typeof useTabsWithTriggers>[0]['triggers'];
const PAGE_SPRING = { damping: 25, stiffness: 245, mass: 0.85, overshootClamping: true };

const IOSNativeTabBarOverlay = React.memo(function IOSNativeTabBarOverlay({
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
});

function navigateTab(href: (typeof TAB_TRIGGERS)[number]['href']) {
  // On web, replace top-level tab URLs in-place so browser swipe-back never
  // jumps directly back to the Home tab from Activity/Insights/More.
  if (Platform.OS === 'web') {
    router.replace(href);
  } else {
    router.navigate(href);
  }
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
  const [mountedPages, setMountedPages] = useState<number[]>(() => [index]);
  const [visitedWebTabs, setVisitedWebTabs] = useState<string[]>(() => [TAB_ORDER[index]]);
  const activeTabName = TAB_ORDER[index];
  if (isDesktop && !visitedWebTabs.includes(activeTabName)) {
    setVisitedWebTabs((prev) =>
      prev.includes(activeTabName) ? prev : [...prev, activeTabName],
    );
  }
  const progress = useSharedValue(index);
  const activeIndex = useSharedValue(index);
  const pageWidthSV = useSharedValue(pageWidth);
  const dragStart = useSharedValue(index);
  const dragActivationX = useSharedValue(0);
  const destination = useSharedValue(index);
  const webSwipeLocked = useSharedValue(false);
  const reducedMotionSV = useSharedValue(reducedMotion);
  const blurTarget = useRef<React.ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    return subscribeWebTabSwipeLock((locked) => {
      webSwipeLocked.set(locked);
    });
  }, [webSwipeLocked]);

  useEffect(() => {
    // Expo Router creates tab routes on demand. Preload them so a swipe can
    // reveal the next screen before it becomes focused.
    for (const name of TAB_ORDER) {
      if (!state.routes.some(route => route.name === name)) navigation.preload(name);
    }
  }, [navigation, state.routes]);

  useEffect(() => {
    if (isDesktop || mountedPages.includes(index)) return;
    // Defer mounting an unmounted target tab by one frame so the tab bar pill
    // and pager spring start immediately without blocking the tap commit.
    const frame = requestAnimationFrame(() => {
      startTransition(() => {
        setMountedPages((prev) => (prev.includes(index) ? prev : [...prev, index]));
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [index, isDesktop, mountedPages]);

  useEffect(() => {
    if (isDesktop || mountedPages.length >= TAB_ORDER.length) return;
    // Warm-mount remaining tabs one at a time while idle so first-time tab taps
    // never block the iOS Main Thread during the tab bar indicator animation.
    const nextPage = TAB_ORDER
      .map((name, page) => ({ name, page }))
      .filter(({ name, page }) => !mountedPages.includes(page) && routes.some((r) => r.name === name))
      .sort((a, b) => Math.abs(a.page - index) - Math.abs(b.page - index))[0]?.page;
    if (nextPage === undefined) return;
    const timer = setTimeout(() => {
      startTransition(() => {
        setMountedPages((prev) => (prev.includes(nextPage) ? prev : [...prev, nextPage]));
      });
    }, 380);
    return () => clearTimeout(timer);
  }, [index, isDesktop, mountedPages, routes]);

  useLayoutEffect(() => {
    activeIndex.set(index);
    reducedMotionSV.set(reducedMotion);
    if (reducedMotion) progress.set(index);
    else if (destination.get() !== index) progress.set(withSpring(index, PAGE_SPRING));
    destination.set(index);
  }, [activeIndex, destination, index, progress, reducedMotion, reducedMotionSV]);

  useLayoutEffect(() => {
    pageWidthSV.set(pageWidth);
  }, [pageWidth, pageWidthSV]);

  const ensureNeighborsMounted = useCallback((current: number) => {
    const candidates = [current - 1, current + 1].filter(
      (page) => page >= 0 && page < TAB_ORDER.length,
    );
    if (candidates.length === 0) return;
    startTransition(() => {
      setMountedPages((prev) => {
        const missing = candidates.filter((page) => !prev.includes(page));
        return missing.length > 0 ? [...prev, ...missing] : prev;
      });
    });
  }, []);

  const commit = useCallback((next: number) => {
    if (Platform.OS === 'web' && isWebTabSwipeLocked()) return;
    haptics.selection();
    navigateTab(TAB_TRIGGERS[next].href);
  }, []);

  const swipe = useMemo(() => Gesture.Pan()
    .activeOffsetX([-24, 24])
    .failOffsetY([-12, 12])
    .onTouchesDown((_, stateManager) => {
      'worklet';
      // Insights handles its own swipes, including outward swipes at its ends.
      if (activeIndex.value === INSIGHTS_INDEX) {
        stateManager.fail();
      }
    })
    .onStart(({ translationX }) => {
      'worklet';
      if (webSwipeLocked.value) return;
      dragStart.set(progress.value);
      dragActivationX.set(translationX);
      cancelAnimation(progress);
      scheduleOnRN(ensureNeighborsMounted, activeIndex.value);
    })
    .onUpdate(({ translationX }) => {
      'worklet';
      const width = pageWidthSV.value;
      if (reducedMotionSV.value || width <= 0 || webSwipeLocked.value) return;
      const current = activeIndex.value;
      const next = dragStart.value - (translationX - dragActivationX.value) / width;
      const first = Math.max(0, current - 1);
      const last = Math.min(TAB_ORDER.length - 1, current + 1);
      progress.set(Math.max(first, Math.min(last, next)));
    })
    .onEnd(({ translationX, velocityX }) => {
      'worklet';
      const current = activeIndex.value;
      if (webSwipeLocked.value) {
        progress.set(reducedMotionSV.value ? current : withSpring(current, PAGE_SPRING));
        return;
      }
      const width = pageWidthSV.value;
      const left = translationX < -width * 0.18 || (translationX < -32 && velocityX < -400);
      const right = translationX > width * 0.18 || (translationX > 32 && velocityX > 400);
      const next = Math.max(0, Math.min(TAB_ORDER.length - 1, current + (left ? 1 : right ? -1 : 0)));
      destination.set(next);
      progress.set(reducedMotionSV.value ? next : withSpring(next, PAGE_SPRING));
      if (next !== current) scheduleOnRN(commit, next);
    })
    .onFinalize((_, success) => {
      'worklet';
      const current = activeIndex.value;
      if (!success && current !== INSIGHTS_INDEX) {
        progress.set(reducedMotionSV.value ? current : withSpring(current, PAGE_SPRING));
      }
    }), [activeIndex, commit, destination, dragActivationX, dragStart, ensureNeighborsMounted, pageWidthSV, progress, reducedMotionSV, webSwipeLocked]);

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -pageWidthSV.value * progress.value }],
  }));

  if (isDesktop) {
    return (
      <NavigationContent>
        {activeRoute?.name === 'add' ? <Redirect href="/transaction/new" /> : null}
        <View style={[styles.scene, { backgroundColor: colors.background }]}>
          {TAB_ORDER.map((name, page) => {
            if (!visitedWebTabs.includes(name)) return null;
            const route = routes.find((item) => item.name === name);
            if (!route) return null;
            const focused = index === page;
            return (
              <View
                key={name}
                style={[styles.desktopScene, !focused && styles.desktopSceneHidden]}
                pointerEvents={focused ? 'auto' : 'none'}
                aria-hidden={!focused}
                accessibilityElementsHidden={!focused}
                importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}
              >
                {descriptors[route.key]?.render()}
              </View>
            );
          })}
          {!isDesktop && (
            <FloatingDock
              state={state}
              navigation={navigation}
              navigateToTab={(key) => {
                const route = state.routes.find(item => item.key === key);
                const trigger = TAB_TRIGGERS.find(item => item.name === route?.name);
                if (trigger) router.replace(trigger.href);
              }}
            />
          )}
        </View>
      </NavigationContent>
    );
  }

  const pager = (
    <TabSwipeGestureProvider value={swipe}>
      <GestureDetector gesture={swipe} touchAction="pan-y">
        <View
          style={styles.viewport}
          onLayout={({ nativeEvent }) => {
            const width = nativeEvent.layout.width;
            if (width > 0) {
              pageWidthSV.set(width);
              setPageWidth(width);
            }
          }}
        >
          <Animated.View
            style={[
              styles.track,
              { width: pageWidth * TAB_ORDER.length },
              Platform.OS === 'web' ? ({ willChange: 'transform' } as object) : undefined,
              trackStyle,
            ]}
          >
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
                  {route && mountedPages.includes(page)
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
              if (trigger) navigateTab(trigger.href);
            }}
          />
        )}
      </View>
    </NavigationContent>
  );
}

export default function TabsLayout() {
  return <SwipeableTabs />;
}

const styles = StyleSheet.create({
  scene: { flex: 1, minHeight: 0 },
  desktopScene: { flex: 1, minHeight: 0 },
  desktopSceneHidden: { display: 'none' },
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
