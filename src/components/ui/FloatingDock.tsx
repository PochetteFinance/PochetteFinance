import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withSequence,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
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
  blurTargetKey?: string;
  blurTarget?: React.RefObject<React.ComponentRef<typeof View> | null>;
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
  const bounce = useSharedValue(1);

  useEffect(() => {
    bounce.value = focused && !reducedMotion
      ? withSequence(withSpring(1.17, MOTION.springSnappy), withSpring(1, MOTION.springBouncy))
      : 1;
  }, [bounce, focused, reducedMotion]);

  const containerAnim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - bounce.value) * 17 }, { scale: bounce.value }],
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
        <Animated.View style={iconStyle}>
          <Icon
            size={23}
            strokeWidth={focused ? 2.5 : 1.8}
            color={focused ? colors.accent : colors.textSecondary}
          />
        </Animated.View>
        <Text
          style={[
            styles.tabLabel,
            {
              color: focused ? colors.accent : colors.textSecondary,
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

export function FloatingDock({ state, navigateToTab, emitter, navigation, blurTarget, blurTargetKey }: FloatingDockProps) {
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

  // The raised add action takes the middle of five equal slots.
  const slot = state.index < 2 ? state.index : state.index + 1;
  const swell = useSharedValue(1);
  const selection = useSharedValue(slot);
  const width = useSharedValue(0);
  useEffect(() => {
    selection.value = reducedMotion ? slot : withSpring(slot, MOTION.springBouncy);
    swell.value = reducedMotion ? 1 : withSequence(withSpring(1.08, MOTION.springSnappy), withSpring(1, MOTION.springBouncy));
  }, [reducedMotion, selection, slot, swell]);
  const highlight = useAnimatedStyle(() => {
    const cell = width.value / 5;
    const bubble = cell;
    return {
      width: bubble,
      transform: [
        { translateX: selection.value * cell + (cell - bubble) / 2 },
        { scaleY: swell.value },
        { scaleX: 2 - swell.value },
      ],
    };
  });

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
      <View style={styles.bar}>
        <View style={[styles.dock, getElevation(2, isDark)]}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glass, {
            backgroundColor: Platform.OS === 'android' && Number(Platform.Version) < 31 ? (isDark ? '#14181CF2' : '#FFFFFFF2') : 'transparent',
            borderColor: isDark ? '#FFFFFF33' : '#FFFFFFEA',
          }]}>
            <BlurView
              key={Platform.OS === 'android' ? blurTargetKey : undefined}
              blurTarget={blurTarget}
              blurMethod={blurTarget ? 'dimezisBlurViewSdk31Plus' : 'none'}
              intensity={65}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={isDark ? ['#66788050', '#101816AC'] : ['#FFFFFFB8', '#FFFFFF56']}
              style={StyleSheet.absoluteFill}
            />
          </View>
          <View style={styles.track} onLayout={e => width.set(e.nativeEvent.layout.width)}>
            <Animated.View pointerEvents="none" style={[styles.activePill, { backgroundColor: colors.accentSoft, borderColor: isDark ? '#FFFFFF20' : '#FFFFFFDA' }, highlight]} />
            <View style={styles.sideGroup}>{leftRoutes.map(renderRoute)}</View>

            {/* Central Elevated Quick-Add Action */}
            <Animated.View style={[styles.centerSlot, addAnimStyle]}>
              <Pressable
                onPress={() => {
                  haptics.medium();
                  router.push('/transaction/new');
                }}
                onLongPress={() => router.push('/assistant')}
                accessibilityHint="Hold to ask Pochette"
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
                  getElevation(3, isDark),
                ]}
              >
                <LinearGradient pointerEvents="none"
                  colors={['#FFFFFF49', '#FFFFFF00', '#001A162B']} style={[StyleSheet.absoluteFill, styles.addShine]} />
                <Plus size={29} color={colors.onAccent} strokeWidth={2.5} />
              </Pressable>
            </Animated.View>

            <View style={styles.sideGroup}>{rightRoutes.map(renderRoute)}</View>
          </View>
        </View>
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
  bar: {
    width: '100%', maxWidth: 460, flexDirection: 'row', alignItems: 'center',
  },
  glass: { overflow: 'hidden', borderRadius: 33, borderWidth: 1 },
  dock: {
    flex: 1,
    height: 66,
    borderRadius: 33,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    shadowColor: '#152F36',
    backgroundColor: 'rgba(128,160,155,0.09)',
  },
  track: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
  },
  sideGroup: {
    flex: 2,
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
    width: '100%',
    minHeight: 56,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 1,
    position: 'relative',
  },
  activePill: {
    borderWidth: 1,
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADII.pill,
  },
  tabLabel: {
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.1,
  },
  centerSlot: {
    flex: 1,
    marginTop: -8,
    alignItems: 'center',
  },
  addShine: { borderRadius: 28 },
  addButton: {
    width: 55,
    height: 55,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
