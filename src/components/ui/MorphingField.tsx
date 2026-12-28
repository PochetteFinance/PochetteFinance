import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';

export const MORPH_FIELD_COLLAPSED_HEIGHT = 42;
const MORPH_OPEN_EASING = Easing.bezier(0.25, 0.9, 0.3, 1);
const MORPH_CLOSE_EASING = Easing.bezier(0.4, 0, 0.2, 1);

export interface MorphingFieldProps {
  /** Optional field label displayed above the morphing container */
  label?: string;
  /** Controlled open state */
  open: boolean;
  /** Called when the user taps the top-right close/done text while expanded */
  onClose?: () => void;
  /** Label for the top-right action when expanded (defaults to "Close") */
  closeLabel?: string;
  /** Collapsed row height (defaults to 42) */
  collapsedHeight?: number;
  /** Initial height estimate for the expanded content before first measurement */
  estimatedExpandedHeight?: number;
  /** Compact trigger content shown when collapsed */
  trigger: React.ReactNode;
  /** Expanded content that the container morphs into */
  children: React.ReactNode;
  /** Optional outer container style */
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Standardized Pochette morphing form container.
 *
 * Smoothly expands a compact single-line form field directly into an interactive
 * inline picker (calendar, wheel roller, selector) with overlapping crossfade,
 * subtle scale settle, and border/radius morphing—eliminating jarring pop-ins
 * and dead trigger bars.
 */
export function MorphingField({
  label,
  open,
  onClose,
  closeLabel = 'Close',
  collapsedHeight = MORPH_FIELD_COLLAPSED_HEIGHT,
  estimatedExpandedHeight = 260,
  trigger,
  children,
  containerStyle,
}: MorphingFieldProps) {
  const { colors, reducedMotion } = useTheme();
  const [rendered, setRendered] = useState(open);
  const [measuredHeight, setMeasuredHeight] = useState(estimatedExpandedHeight);
  const hasMeasuredRef = useRef(false);

  const progress = useSharedValue(open ? 1 : 0);
  const targetHeightSV = useSharedValue(estimatedExpandedHeight);

  const finishClose = useCallback(() => {
    setRendered(false);
  }, []);

  if (open && !rendered) {
    setRendered(true);
  } else if (!open && rendered && reducedMotion) {
    setRendered(false);
  }

  useEffect(() => {
    if (open) {
      progress.set(
        withTiming(1, {
          duration: reducedMotion ? 100 : 440,
          easing: MORPH_OPEN_EASING,
        }),
      );
    } else if (rendered) {
      if (reducedMotion) {
        progress.set(0);
      } else {
        progress.set(
          withTiming(
            0,
            {
              duration: 380,
              easing: MORPH_CLOSE_EASING,
            },
            (finished) => {
              if (finished) scheduleOnRN(finishClose);
            },
          ),
        );
      }
    }
  }, [finishClose, open, progress, reducedMotion, rendered]);

  useEffect(() => {
    if (!hasMeasuredRef.current || reducedMotion) {
      targetHeightSV.set(measuredHeight);
    } else {
      targetHeightSV.set(
        withTiming(measuredHeight, {
          duration: 320,
          easing: MORPH_OPEN_EASING,
        }),
      );
    }
  }, [measuredHeight, reducedMotion, targetHeightSV]);

  const containerAnimStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      height: interpolate(
        p,
        [0, 1],
        [collapsedHeight, Math.max(collapsedHeight, targetHeightSV.value)],
        Extrapolation.CLAMP,
      ),
      borderRadius: interpolate(p, [0, 1], [RADII.md, 18], Extrapolation.CLAMP),
      borderColor: interpolateColor(p, [0, 1], [colors.border, colors.accent]),
      backgroundColor: interpolateColor(p, [0, 1], [colors.surfaceSubtle, colors.surface]),
    };
  }, [collapsedHeight, colors.accent, colors.border, colors.surface, colors.surfaceSubtle]);

  const triggerAnimStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: interpolate(p, [0, 0.48], [1, 0], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(p, [0, 0.5], [1, 0.94], Extrapolation.CLAMP) },
        { translateY: interpolate(p, [0, 0.5], [0, -6], Extrapolation.CLAMP) },
      ],
    };
  });

  const contentAnimStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: interpolate(p, [0.18, 0.88], [0, 1], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(p, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
        { translateY: interpolate(p, [0, 1], [14, 0], Extrapolation.CLAMP) },
      ],
    };
  });

  return (
    <View style={[styles.root, containerStyle]}>
      {label || (open && onClose) ? (
        <View style={styles.labelRow}>
          {label ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              {label}
            </Text>
          ) : (
            <View />
          )}
          {open && onClose ? (
            <Animated.View
              entering={reducedMotion ? undefined : FadeIn.duration(150)}
              exiting={reducedMotion ? undefined : FadeOut.duration(120)}
            >
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${closeLabel} ${label ?? 'picker'}`}
              >
                <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                  {closeLabel}
                </Text>
              </Pressable>
            </Animated.View>
          ) : null}
        </View>
      ) : null}

      <Animated.View style={[styles.morphBox, containerAnimStyle]}>
        <Animated.View
          style={[styles.triggerLayer, { height: collapsedHeight }, triggerAnimStyle]}
          pointerEvents={open ? 'none' : 'auto'}
        >
          {trigger}
        </Animated.View>

        {rendered ? (
          <Animated.View
            style={[styles.contentLayer, contentAnimStyle]}
            pointerEvents={open ? 'auto' : 'none'}
            onLayout={(e) => {
              const h = Math.ceil(e.nativeEvent.layout.height);
              if (h > 0 && Math.abs(h - measuredHeight) > 1) {
                if (!hasMeasuredRef.current) {
                  targetHeightSV.set(h);
                }
                hasMeasuredRef.current = true;
                setMeasuredHeight(h);
              }
            }}
          >
            {children}
          </Animated.View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 5,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  morphBox: {
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  triggerLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    justifyContent: 'center',
  },
  contentLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
