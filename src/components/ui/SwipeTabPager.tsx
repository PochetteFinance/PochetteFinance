import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

const TAB_TRACK_INSET = 4;
const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

export interface SwipeTabOption<T extends string> {
  value: T;
  label: string;
}

export interface SwipeTabPagerProps<T extends string> {
  options: readonly SwipeTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  renderPage: (value: T, index: number) => React.ReactNode;
  swipeEnabled?: boolean;
  compactTabs?: boolean;
  tabBarStyle?: StyleProp<ViewStyle>;
  tabBarRight?: React.ReactNode;
  renderBelowTabBar?: React.ReactNode;
  gap?: number;
}

function SwipeTabItem({
  index,
  label,
  active,
  compact = false,
  progress,
  followsSwipe,
  swipeOrigin,
  activeColor,
  inactiveColor,
  onPress,
}: {
  index: number;
  label: string;
  active: boolean;
  compact?: boolean;
  progress: SharedValue<number>;
  followsSwipe: SharedValue<boolean>;
  swipeOrigin: SharedValue<number | null>;
  activeColor: string;
  inactiveColor: string;
  onPress: () => void;
}) {
  const interactiveEmphasis = useDerivedValue(() => {
    if (!followsSwipe.value) return null;
    if (index === swipeOrigin.value) return 0;
    return Math.max(0, 1 - Math.abs(progress.value - index));
  });

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      aria-selected={active}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.sectionTab, compact && styles.sectionTabCompact]}
    >
      <SelectionLabel
        selected={active}
        interactiveEmphasis={interactiveEmphasis}
        style={[
          compact ? TYPOGRAPHY.caption : TYPOGRAPHY.callout,
          styles.tabLabelText,
          { color: inactiveColor, fontWeight: '500' },
        ]}
        selectedStyle={{ color: activeColor, fontWeight: '700' }}
        numberOfLines={1}
      >
        {label}
      </SelectionLabel>
    </Pressable>
  );
}

function AnimatedSwipePage({
  index,
  pageWidth,
  progress,
  reducedMotion,
  children,
}: {
  index: number;
  pageWidth: number;
  progress: SharedValue<number>;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    }
    const distance = Math.abs(progress.value - index);
    const opacity = interpolate(distance, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP);
    const scale = interpolate(distance, [0, 1], [1, 0.96], Extrapolation.CLAMP);
    const translateY = interpolate(distance, [0, 1], [0, 8], Extrapolation.CLAMP);
    return {
      opacity,
      transform: [{ scale }, { translateY }],
    };
  });

  return (
    <Animated.View style={[{ width: pageWidth }, animatedStyle]}>
      {children}
    </Animated.View>
  );
}

export function SwipeTabPager<T extends string>({
  options,
  value,
  onChange,
  renderPage,
  swipeEnabled = true,
  compactTabs = false,
  tabBarStyle,
  tabBarRight,
  renderBelowTabBar,
  gap = SPACING.md,
}: SwipeTabPagerProps<T>) {
  const { colors, isDark, reducedMotion } = useTheme();
  const { width: windowWidth } = useWindowDimensions();

  const activeIdx = Math.max(0, options.findIndex((o) => o.value === value));
  const [pageWidth, setPageWidth] = useState(Math.max(280, windowWidth - SPACING.lg * 2));
  const pageWidthSV = useSharedValue(Math.max(280, windowWidth - SPACING.lg * 2));
  const tabBarWidth = useSharedValue(0);
  const progress = useSharedValue(activeIdx);
  const dragStartProgress = useSharedValue(activeIdx);
  const followsSwipe = useSharedValue(false);
  const swipeOrigin = useSharedValue<number | null>(null);
  const prevActiveIdx = useSharedValue(activeIdx);

  // Sync only when `value` changes externally (e.g. route param or form reset),
  // never interrupting a swipe spring that already targeted `activeIdx`.
  useEffect(() => {
    if (prevActiveIdx.value !== activeIdx) {
      prevActiveIdx.set(activeIdx);
      followsSwipe.set(false);
      if (reducedMotion) {
        progress.set(activeIdx);
      } else {
        progress.set(withSpring(activeIdx, PAGER_SPRING));
      }
    }
  }, [activeIdx, followsSwipe, prevActiveIdx, progress, reducedMotion]);

  useEffect(() => {
    pageWidthSV.set(pageWidth);
  }, [pageWidth, pageWidthSV]);

  const commitIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(options.length - 1, nextIdx));
      if (clamped !== activeIdx) {
        prevActiveIdx.set(clamped);
        haptics.selection();
        onChange(options[clamped].value);
      }
    },
    [activeIdx, onChange, options, prevActiveIdx],
  );

  const switchToIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(options.length - 1, nextIdx));
      followsSwipe.set(false);
      if (clamped !== activeIdx) {
        prevActiveIdx.set(clamped);
        haptics.selection();
        onChange(options[clamped].value);
      }
      if (reducedMotion) {
        progress.set(clamped);
      } else {
        progress.set(withSpring(clamped, PAGER_SPRING));
      }
    },
    [activeIdx, followsSwipe, onChange, options, prevActiveIdx, progress, reducedMotion],
  );

  const tabIndicatorStyle = useAnimatedStyle(() => {
    const innerW = tabBarWidth.value - TAB_TRACK_INSET * 2;
    const slotW = innerW / options.length;
    if (slotW <= 0) return { opacity: 0, width: 0 };

    const clamped = Math.max(0, Math.min(options.length - 1, progress.value));
    const frac = clamped - Math.floor(clamped);
    const midTransition = 1 - Math.abs(frac * 2 - 1);
    const stretch = reducedMotion ? 1 : 1 + midTransition * 0.07;

    return {
      opacity: 1,
      width: slotW,
      transform: [{ translateX: clamped * slotW }, { scaleX: stretch }],
    };
  });

  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * pageWidthSV.value }],
  }));

  const count = options.length;
  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(swipeEnabled && count > 1)
        .activeOffsetX([-12, 12])
        .failOffsetY([-18, 18])
        .onStart(() => {
          'worklet';
          cancelAnimation(progress);
          dragStartProgress.set(progress.value);
          swipeOrigin.set(null);
          followsSwipe.set(!reducedMotion);
        })
        .onUpdate((e) => {
          'worklet';
          const w = pageWidthSV.value;
          if (w <= 0 || reducedMotion) return;
          const raw = dragStartProgress.value - e.translationX / w;
          const maxIdx = count - 1;
          const next = Math.max(0, Math.min(maxIdx, raw));
          const origin = Math.round(dragStartProgress.value);
          if (swipeOrigin.value === null && next !== origin) swipeOrigin.set(origin);
          progress.set(next);
        })
        .onEnd((e) => {
          'worklet';
          const w = pageWidthSV.value;
          const maxIdx = count - 1;
          const baseIdx = Math.max(0, Math.min(maxIdx, Math.round(dragStartProgress.value)));
          const left = w > 0 && (e.translationX < -w * 0.2 || (e.translationX < -20 && e.velocityX < -320));
          const right = w > 0 && (e.translationX > w * 0.2 || (e.translationX > 20 && e.velocityX > 320));
          const targetIdx = Math.max(0, Math.min(maxIdx, baseIdx + (left ? 1 : right ? -1 : 0)));

          if (targetIdx === baseIdx) followsSwipe.set(false);
          if (reducedMotion) {
            progress.set(targetIdx);
          } else {
            const rawVel = w > 0 ? -e.velocityX / w : 0;
            const velocity = Math.max(-4, Math.min(4, rawVel));
            progress.set(withSpring(targetIdx, { ...PAGER_SPRING, velocity }));
          }
          scheduleOnRN(commitIndex, targetIdx);
        })
        .onFinalize((_, success) => {
          'worklet';
          if (success) return;
          const maxIdx = count - 1;
          const snapIdx = Math.max(0, Math.min(maxIdx, Math.round(progress.value)));
          followsSwipe.set(false);
          progress.set(reducedMotion ? snapIdx : withSpring(snapIdx, PAGER_SPRING));
          scheduleOnRN(commitIndex, snapIdx);
        }),
    [commitIndex, count, dragStartProgress, followsSwipe, pageWidthSV, progress, reducedMotion, swipeEnabled, swipeOrigin],
  );

  return (
    <View style={{ gap }}>
      <View style={styles.barHeaderRow}>
        <View
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0) tabBarWidth.set(w);
          }}
          style={[
            styles.tabTrack,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
              flex: tabBarRight ? undefined : 1,
            },
            tabBarStyle,
          ]}
        >
          <Animated.View
            style={[
              styles.tabPill,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
              },
              getElevation(1, isDark),
              tabIndicatorStyle,
            ]}
          />
          {options.map((opt, index) => (
            <SwipeTabItem
              key={opt.value}
              index={index}
              label={opt.label}
              active={opt.value === value}
              compact={compactTabs}
              progress={progress}
              followsSwipe={followsSwipe}
              swipeOrigin={swipeOrigin}
              activeColor={colors.textPrimary}
              inactiveColor={colors.textSecondary}
              onPress={() => switchToIndex(index)}
            />
          ))}
        </View>
        {tabBarRight}
      </View>

      {renderBelowTabBar}

      <GestureDetector gesture={swipeGesture}>
        <View
          style={styles.pagerViewport}
          onLayout={(e) => {
            const w = Math.round(e.nativeEvent.layout.width);
            if (w > 0 && w !== pageWidth) setPageWidth(w);
          }}
        >
          <Animated.View
            style={[
              styles.pagerTrack,
              { width: pageWidth * options.length },
              pagerTrackStyle,
            ]}
          >
            {options.map((opt, index) => (
              <AnimatedSwipePage
                key={opt.value}
                index={index}
                pageWidth={pageWidth}
                progress={progress}
                reducedMotion={reducedMotion}
              >
                {renderPage(opt.value, index)}
              </AnimatedSwipePage>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  barHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  tabTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: TAB_TRACK_INSET,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  tabPill: {
    position: 'absolute',
    top: TAB_TRACK_INSET,
    bottom: TAB_TRACK_INSET,
    left: TAB_TRACK_INSET,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sectionTab: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  sectionTabCompact: {
    minHeight: 30,
  },
  tabLabelText: {
    textAlign: 'center',
  },
  pagerViewport: {
    width: '100%',
    overflow: 'hidden',
  },
  pagerTrack: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
});
