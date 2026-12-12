import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  BarChart3,
  Home,
  LayoutGrid,
  Plus,
  ReceiptText,
  type LucideProps,
} from 'lucide-react-native';
import { useTheme, MOTION, RADII, SPACING, getElevation } from '@/theme';
import { haptics } from '@/utils/haptics';

export interface FloatingDockRoute {
  key: string;
  name: string;
}

export interface FloatingDockProps {
  state: {
    index: number;
    routes: readonly FloatingDockRoute[];
  };
  navigateToTab?: (routeKey: string) => void;
  emitter?: {
    emit: (options: {
      type: 'tabPress' | 'tabLongPress';
      target: string;
      canPreventDefault?: boolean;
    }) => unknown;
  };
  navigation?: {
    emit: (event: {
      type: 'tabPress' | 'tabLongPress';
      target: string;
      canPreventDefault?: boolean;
    }) => unknown;
    navigate: (name: string) => void;
  };
}

interface TabMeta {
  name: string;
  label: string;
  Icon: React.ComponentType<LucideProps>;
}

const TAB_CONFIG: Record<string, TabMeta> = {
  index: { name: 'index', label: 'Home', Icon: Home },
  activity: { name: 'activity', label: 'Activity', Icon: ReceiptText },
  insights: { name: 'insights', label: 'Insights', Icon: BarChart3 },
  more: { name: 'more', label: 'More', Icon: LayoutGrid },
};

function DockTabButton({
  meta,
  focused,
  onPress,
  onLongPress,
}: {
  meta: TabMeta;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { colors, reducedMotion } = useTheme();
  const scale = useSharedValue(1);
  const pillScale = useSharedValue(focused ? 1 : 0.85);
  const pillOpacity = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      pillScale.value = focused ? 1 : 0.85;
      pillOpacity.value = focused ? 1 : 0;
    } else {
      pillScale.value = withSpring(focused ? 1 : 0.85, MOTION.springSnappy);
      pillOpacity.value = withTiming(focused ? 1 : 0, { duration: MOTION.durationFast });
    }
  }, [focused, reducedMotion, pillScale, pillOpacity]);

  const containerAnim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const pillAnim = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    transform: [{ scale: pillScale.value }],
  }));

  const { Icon } = meta;

  return (
    <Animated.View style={[styles.tabItemWrap, containerAnim]}>
      <Pressable
        onPress={() => {
          haptics.selection();
          onPress();
        }}
        onLongPress={onLongPress}
        onPressIn={() => {
          if (!reducedMotion) {
            scale.set(withSpring(0.92, MOTION.springSnappy));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, MOTION.springSnappy));
          }
        }}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={meta.label}
        style={styles.tabButton}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activePill,
            { backgroundColor: colors.accentSoft },
            pillAnim,
          ]}
        />
        <Icon
          size={20}
          strokeWidth={focused ? 2.2 : 1.8}
          color={focused ? colors.accent : colors.textTertiary}
        />
        <Text
          style={[
            styles.tabLabel,
            {
              color: focused ? colors.textPrimary : colors.textTertiary,
              fontWeight: focused ? '600' : '500',
            },
          ]}
          numberOfLines={1}
        >
          {meta.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function FloatingDock({ state, navigateToTab, emitter, navigation }: FloatingDockProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const addScale = useSharedValue(1);
  const dockTranslateY = useSharedValue(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const subHide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  useEffect(() => {
    const target = keyboardVisible ? 130 : 0;
    if (reducedMotion) {
      dockTranslateY.value = target;
    } else {
      dockTranslateY.value = withSpring(target, MOTION.springGentle);
    }
  }, [keyboardVisible, reducedMotion, dockTranslateY]);

  const dockAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dockTranslateY.value }],
    opacity: keyboardVisible ? 0 : 1,
  }));

  const addAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: addScale.value }],
  }));

  const routes = state.routes.filter((r) => Boolean(TAB_CONFIG[r.name]));
  const leftRoutes = routes.slice(0, 2);
  const rightRoutes = routes.slice(2, 4);

  const renderRoute = (route: (typeof routes)[number]) => {
    const routeIndex = state.routes.findIndex((r) => r.key === route.key);
    const focused = state.index === routeIndex;
    const meta = TAB_CONFIG[route.name];
    if (!meta) return null;

    const onPress = () => {
      const event =
        emitter?.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        }) ??
        navigation?.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        });
      const prevented =
        typeof event === 'object' &&
        event !== null &&
        'defaultPrevented' in event &&
        Boolean((event as { defaultPrevented?: boolean }).defaultPrevented);
      if (!focused && !prevented) {
        if (navigateToTab) {
          navigateToTab(route.key);
        } else {
          navigation?.navigate(route.name);
        }
      }
    };

    const onLongPress = () => {
      if (emitter) {
        emitter.emit({
          type: 'tabLongPress',
          target: route.key,
        });
      } else {
        navigation?.emit({
          type: 'tabLongPress',
          target: route.key,
        });
      }
    };

    return (
      <DockTabButton
        key={route.key}
        meta={meta}
        focused={focused}
        onPress={onPress}
        onLongPress={onLongPress}
      />
    );
  };

  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <Animated.View
      pointerEvents={keyboardVisible ? 'none' : 'box-none'}
      style={[
        styles.wrapper,
        { bottom: bottomOffset },
        dockAnimStyle,
      ]}
    >
      <View
        style={[
          styles.dock,
          {
            backgroundColor: colors.dockBackground,
            borderColor: colors.dockBorder,
          },
          getElevation(3, isDark),
          Platform.OS === 'web'
            ? ({ backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' } as object)
            : null,
        ]}
      >
        <View style={styles.sideGroup}>{leftRoutes.map(renderRoute)}</View>

        {/* Central Elevated Quick-Add Action */}
        <Animated.View style={[styles.centerSlot, addAnimStyle]}>
          <Pressable
            onPress={() => {
              haptics.medium();
              router.push('/transaction/new');
            }}
            onPressIn={() => {
              if (!reducedMotion) {
                addScale.set(withSpring(0.9, MOTION.springSnappy));
              }
            }}
            onPressOut={() => {
              if (!reducedMotion) {
                addScale.set(withSpring(1, MOTION.springBouncy));
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Add transaction"
            style={[
              styles.addButton,
              {
                backgroundColor: colors.accent,
                borderColor: colors.background,
              },
              getElevation(2, isDark),
            ]}
          >
            <Plus size={25} color={colors.onAccent} strokeWidth={2.5} />
          </Pressable>
        </Animated.View>

        <View style={styles.sideGroup}>{rightRoutes.map(renderRoute)}</View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: SPACING.md,
    right: SPACING.md,
    alignItems: 'center',
    zIndex: 40,
  },
  dock: {
    width: '100%',
    maxWidth: 460,
    height: 66,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  sideGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItemWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabButton: {
    minWidth: 56,
    minHeight: 48,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 8,
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.pill,
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 13,
    letterSpacing: 0.1,
  },
  centerSlot: {
    marginHorizontal: 4,
    marginTop: -18,
  },
  addButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
