import React, { createRef, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router, Tabs } from 'expo-router';
import { BlurTargetView } from 'expo-blur';
import { NativeTabs } from 'expo-router/native-tabs';
import { haptics } from '@/utils/haptics';
import { FloatingDock } from '@/components/ui';
import { useTheme } from '@/theme';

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
      screenLayout={({ route, children }) => {
        const target = blurTargets[route.name as keyof typeof blurTargets];
        return Platform.OS === 'android' && target
          ? <BlurTargetView ref={target} style={styles.scene}>{children}</BlurTargetView>
          : <>{children}</>;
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
