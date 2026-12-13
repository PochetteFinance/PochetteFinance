import React, { createRef, useCallback, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { router, Tabs } from 'expo-router';
import { BlurTargetView } from 'expo-blur';
import { NativeTabs } from 'expo-router/native-tabs';
import { haptics } from '@/utils/haptics';
import { FloatingDock } from '@/components/ui';
import { MOTION, useTheme } from '@/theme';

const TAB_ORDER = ['index', 'activity', 'insights', 'more'] as const;
type TabRouteName = (typeof TAB_ORDER)[number];

function SwipeableTabScene({
  routeName,
  onNavigate,
  reducedMotion,
  backgroundColor,
  children,
}: {
  routeName: string;
  onNavigate: (target: TabRouteName) => void;
  reducedMotion: boolean;
  backgroundColor: string;
  children: React.ReactNode;
}) {
  const dragX = useSharedValue(0);
  const currentIdx = TAB_ORDER.indexOf(routeName as TabRouteName);

  const navigateByDelta = useCallback(
    (delta: -1 | 1) => {
      if (currentIdx < 0) return;
      const next = TAB_ORDER[currentIdx + delta];
      if (!next) return;
      haptics.selection();
      onNavigate(next);
    },
    [currentIdx, onNavigate],
  );

  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(currentIdx >= 0)
        .activeOffsetX([-32, 32])
        .failOffsetY([-16, 16])
        .onUpdate((e) => {
          'worklet';
          if (reducedMotion) return;
          const canGoRight = currentIdx > 0;
          const canGoLeft = currentIdx < TAB_ORDER.length - 1;
          const damped = e.translationX * 0.16;
          if (damped > 0 && !canGoRight) {
            dragX.set(Math.min(damped * 0.3, 10));
          } else if (damped < 0 && !canGoLeft) {
            dragX.set(Math.max(damped * 0.3, -10));
          } else {
            dragX.set(Math.max(-28, Math.min(28, damped)));
          }
        })
        .onEnd((e) => {
          'worklet';
          dragX.set(reducedMotion ? 0 : withSpring(0, MOTION.springSnappy));
          if (e.translationX < -64 || (e.translationX < -28 && e.velocityX < -520)) {
            scheduleOnRN(navigateByDelta, 1);
          } else if (e.translationX > 64 || (e.translationX > 28 && e.velocityX > 520)) {
            scheduleOnRN(navigateByDelta, -1);
          }
        })
        .onFinalize(() => {
          'worklet';
          dragX.set(reducedMotion ? 0 : withSpring(0, MOTION.springSnappy));
        }),
    [currentIdx, dragX, navigateByDelta, reducedMotion],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dragX.value }],
  }));

  return (
    <View style={[styles.scene, { backgroundColor }]}>
      <GestureDetector gesture={swipeGesture}>
        <Animated.View style={[styles.scene, { backgroundColor }, animatedStyle]}>
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function TabsLayout() {
  const { colors, reducedMotion } = useTheme();
  const blurTargets = useMemo(() => ({
    index: createRef<React.ComponentRef<typeof View>>(),
    activity: createRef<React.ComponentRef<typeof View>>(),
    insights: createRef<React.ComponentRef<typeof View>>(),
    more: createRef<React.ComponentRef<typeof View>>(),
  }), []);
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

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: reducedMotion ? 'none' : 'shift',
        sceneStyle: { backgroundColor: colors.background },
      }}
      screenLayout={({ route, navigation, children }) => {
        const target = blurTargets[route.name as keyof typeof blurTargets];
        const wrapped = (
          <SwipeableTabScene
            routeName={route.name}
            reducedMotion={reducedMotion}
            backgroundColor={colors.background}
            onNavigate={(nextTab) => navigation.navigate(nextTab)}
          >
            {children}
          </SwipeableTabScene>
        );
        return Platform.OS === 'android' && target
          ? <BlurTargetView ref={target} style={[styles.scene, { backgroundColor: colors.background }]}>{wrapped}</BlurTargetView>
          : wrapped;
      }}
      tabBar={(props) => {
        const name = props.state.routes[props.state.index]?.name as keyof typeof blurTargets;
        return <FloatingDock {...props} blurTargetKey={name} blurTarget={blurTargets[name]} />;
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights' }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
      <Tabs.Screen name="add" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({ scene: { flex: 1 } });
