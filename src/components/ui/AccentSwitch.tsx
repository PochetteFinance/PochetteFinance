import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/theme';

const SWITCH_EASE = Easing.bezier(0.22, 1, 0.36, 1);

const SIZES = {
  md: {
    width: 48,
    height: 28,
    padding: 3,
  },
  sm: {
    width: 38,
    height: 22,
    padding: 2.5,
  },
} as const;

export interface AccentSwitchProps {
  value: boolean;
  onValueChange?: (next: boolean) => void;
  disabled?: boolean;
  size?: 'md' | 'sm';
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Set false when wrapped inside a parent Pressable row that owns press & switch semantics. */
  interactive?: boolean;
  /** Set false for gated/verified toggles so the thumb only moves after `value` updates. */
  optimistic?: boolean;
}

export function AccentSwitch({
  value,
  onValueChange,
  disabled = false,
  size = 'md',
  accessibilityLabel,
  accessibilityHint,
  interactive = true,
  optimistic = true,
}: AccentSwitchProps) {
  const { colors, reducedMotion } = useTheme();
  const dims = SIZES[size];
  const thumbSize = dims.height - dims.padding * 2;
  const travel = dims.width - thumbSize - dims.padding * 2;

  const progress = useSharedValue(value ? 1 : 0);
  const pressProgress = useSharedValue(0);
  const disabledOpacity = useSharedValue(disabled ? 0.55 : 1);

  useEffect(() => {
    const target = value ? 1 : 0;
    if (reducedMotion) {
      progress.set(target);
    } else {
      progress.set(withTiming(target, { duration: 220, easing: SWITCH_EASE }));
    }
  }, [value, reducedMotion, progress]);

  useEffect(() => {
    const target = disabled ? 0.55 : 1;
    if (reducedMotion) {
      disabledOpacity.set(target);
    } else {
      disabledOpacity.set(withTiming(target, { duration: 180, easing: Easing.out(Easing.cubic) }));
    }
  }, [disabled, reducedMotion, disabledOpacity]);

  const trackAnimStyle = useAnimatedStyle(() => ({
    opacity: disabledOpacity.value,
    transform: [{ scale: interpolate(pressProgress.value, [0, 1], [1, 0.965]) }],
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [colors.borderStrong, colors.accent],
    ),
  }));

  const thumbAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.value * travel },
      { scale: interpolate(pressProgress.value, [0, 1], [1, 0.92]) },
    ],
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      ['#FFFFFF', colors.onAccent],
    ),
  }));

  const track = (
    <Animated.View
      style={[
        styles.track,
        {
          width: dims.width,
          height: dims.height,
          borderRadius: dims.height / 2,
          padding: dims.padding,
        },
        trackAnimStyle,
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          {
            width: thumbSize,
            height: thumbSize,
            borderRadius: thumbSize / 2,
          },
          thumbAnimStyle,
        ]}
      />
    </Animated.View>
  );

  if (!interactive) {
    return track;
  }

  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        const next = !value;
        // Start the UI-thread glide immediately only for optimistic switches; gated
        // toggles (e.g. App Lock / Biometrics) wait for the controlled `value` prop.
        if (optimistic) {
          if (reducedMotion) {
            progress.set(next ? 1 : 0);
          } else {
            progress.set(withTiming(next ? 1 : 0, { duration: 220, easing: SWITCH_EASE }));
          }
        }
        onValueChange?.(next);
      }}
      onPressIn={() => {
        if (!disabled && !reducedMotion) {
          pressProgress.set(withTiming(1, { duration: 90, easing: Easing.out(Easing.cubic) }));
        }
      }}
      onPressOut={() => {
        if (!reducedMotion) {
          pressProgress.set(withTiming(0, { duration: 140, easing: Easing.out(Easing.cubic) }));
        }
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled }}
      hitSlop={8}
    >
      {track}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    justifyContent: 'center',
  },
  thumb: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.22,
    shadowRadius: 2,
    elevation: 2,
  },
});
