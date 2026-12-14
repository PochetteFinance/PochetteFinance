import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeInUp,
  FadeOutUp,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AlertCircle, Check } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

const MIN_REFRESH_MS = 450;
const PULL_GLOW_DISTANCE = 84;
const GLOW_BELOW_SAFE_AREA = 92;

type FeedbackState = 'idle' | 'done' | 'error';

// Lightweight module-level bridge so the root-level edge-to-edge glow overlay
// responds smoothly to any screen's pull-to-refresh without extra re-renders.
type GlowListener = {
  onPull: (progress: number) => void;
  onRefreshing: (active: boolean) => void;
};
const glowListeners = new Set<GlowListener>();

function emitPullProgress(progress: number) {
  glowListeners.forEach((listener) => listener.onPull(progress));
}

function emitRefreshing(active: boolean) {
  glowListeners.forEach((listener) => listener.onRefreshing(active));
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  if (full.length !== 6) {
    return `rgba(52, 199, 150, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(52, 199, 150, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Root-level edge-to-edge accent glow that starts at y = 0 (behind the iOS status bar /
 * Dynamic Island and Android status bar) so there is never a hard cut-off seam.
 * Mount once inside `<SafeAreaProvider>` in `src/app/_layout.tsx`.
 */
export function CloudPullGlowOverlay({ voiceStrength = 0 }: { voiceStrength?: number }) {
  const { colors, isDark, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();

  const pullGlow = useSharedValue(0);
  const activeGlow = useSharedValue(0);
  const pulseGlow = useSharedValue(1);
  const voiceGlow = useSharedValue(0);
  const voicePulse = useSharedValue(1);

  useEffect(() => {
    voiceGlow.set(reducedMotion ? voiceStrength : withTiming(voiceStrength, { duration: 240 }));
    if (!reducedMotion && voiceStrength >= 1) {
      voicePulse.set(withRepeat(withSequence(
        withTiming(0.67, { duration: 700, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 700, easing: Easing.inOut(Easing.sin) }),
      ), -1));
    }
    return () => {
      cancelAnimation(voicePulse);
      voicePulse.set(1);
    };
  }, [reducedMotion, voiceGlow, voicePulse, voiceStrength]);

  useEffect(() => {
    const listener: GlowListener = {
      onPull: (progress) => {
        pullGlow.set(progress);
      },
      onRefreshing: (active) => {
        if (active) {
          activeGlow.set(
            reducedMotion
              ? 1
              : withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }),
          );
          if (!reducedMotion) {
            pulseGlow.set(
              withRepeat(
                withSequence(
                  withTiming(0.72, { duration: 750, easing: Easing.inOut(Easing.sin) }),
                  withTiming(1, { duration: 750, easing: Easing.inOut(Easing.sin) }),
                ),
                -1,
                false,
              ),
            );
          }
        } else {
          cancelAnimation(pulseGlow);
          pulseGlow.set(1);
          activeGlow.set(
            reducedMotion
              ? 0
              : withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }),
          );
          pullGlow.set(
            reducedMotion
              ? 0
              : withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }),
          );
        }
      },
    };

    glowListeners.add(listener);
    return () => {
      glowListeners.delete(listener);
      cancelAnimation(pullGlow);
      cancelAnimation(activeGlow);
      cancelAnimation(pulseGlow);
    };
  }, [activeGlow, pullGlow, pulseGlow, reducedMotion]);

  const glowColors = useMemo<[string, string, string, string]>(() => {
    const baseHex = colors.accent;
    if (isDark) {
      return [
        hexToRgba(baseHex, 0.36),
        hexToRgba(baseHex, 0.18),
        hexToRgba(baseHex, 0.05),
        hexToRgba(baseHex, 0),
      ];
    }
    return [
      hexToRgba(baseHex, 0.24),
      hexToRgba(baseHex, 0.12),
      hexToRgba(baseHex, 0.03),
      hexToRgba(baseHex, 0),
    ];
  }, [colors.accent, isDark]);

  const topBrightnessColors = useMemo<[string, string]>(() => {
    const baseHex = colors.accent;
    return [
      hexToRgba(baseHex, isDark ? 0.26 : 0.16),
      hexToRgba(baseHex, 0),
    ];
  }, [colors.accent, isDark]);

  const glowAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: Math.max(voiceGlow.value * voicePulse.value, Math.max(pullGlow.value, activeGlow.value) * pulseGlow.value),
    };
  });

  const totalHeight = insets.top + GLOW_BELOW_SAFE_AREA;
  const rimHeight = insets.top + 28;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.topGlowWrap, { height: totalHeight }, glowAnimatedStyle]}
    >
      <LinearGradient
        colors={glowColors}
        locations={[0, 0.42, 0.76, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.topGlowGradient}
      />
      <LinearGradient
        colors={topBrightnessColors}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.topBrightnessRim, { height: rimHeight }]}
      />
    </Animated.View>
  );
}

export interface CloudPullScrollProps {
  refreshControl?: React.ReactElement<RefreshControlProps>;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollEventThrottle?: number;
}

export interface CloudPullToRefreshProps {
  /** Render the scrollable view and spread `scrollProps` onto it. */
  children: (helpers: { scrollProps: CloudPullScrollProps; canCloudRefresh: boolean }) => React.ReactNode;
  /** Allow disabling pull-to-refresh on specific screens (e.g. onboarding/modals). Defaults to true. */
  enabled?: boolean;
  /** Optional external scroll callback to forward in `scrollProps`. */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Optional container style. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Native pull-to-refresh wrapper that syncs pending local changes and pulls all
 * data from the cloud when the user swipes down from the top of a scrollable screen.
 *
 * Uses native `RefreshControl` so gesture handling never fights vertical scrolling
 * or horizontal tab swiping, drives the root-level edge-to-edge theme accent glow,
 * and shows a brief confirmation pill on completion.
 */
export function CloudPullToRefresh({
  children,
  enabled = true,
  onScroll,
  style,
}: CloudPullToRefreshProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const isConfigured = useFinanceStore((s) => s.syncStatus.isConfigured);
  const userEmail = useFinanceStore((s) => s.syncStatus.userEmail);
  const triggerSync = useFinanceStore((s) => s.triggerSync);

  const canCloudRefresh =
    enabled &&
    isConfigured &&
    Boolean(userEmail);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>('idle');
  const mountedRef = useRef(true);
  const refreshingRef = useRef(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
      if (refreshingRef.current) {
        emitRefreshing(false);
      }
      emitPullProgress(0);
    };
  }, []);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (canCloudRefresh) {
        const y = event.nativeEvent.contentOffset.y;
        const progress = y < 0 ? Math.min(1, -y / PULL_GLOW_DISTANCE) : 0;
        emitPullProgress(progress);
      }
      onScroll?.(event);
    },
    [canCloudRefresh, onScroll],
  );

  const handleRefresh = useCallback(async () => {
    if (!canCloudRefresh || refreshingRef.current) return;

    refreshingRef.current = true;
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }

    haptics.light();
    setFeedback('idle');
    setIsRefreshing(true);
    emitRefreshing(true);

    const minBeat = new Promise<void>((resolve) => {
      setTimeout(resolve, reducedMotion ? 160 : MIN_REFRESH_MS);
    });

    try {
      await Promise.all([triggerSync({ fullPull: true }), minBeat]);
    } catch {
      await minBeat;
    }

    if (!mountedRef.current) return;

    const lastError = useFinanceStore.getState().syncStatus.lastError;
    refreshingRef.current = false;
    setIsRefreshing(false);
    emitRefreshing(false);

    if (lastError) {
      haptics.error();
      setFeedback('error');
    } else {
      haptics.success();
      setFeedback('done');
    }

    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      if (mountedRef.current) {
        setFeedback('idle');
      }
    }, lastError ? 1800 : 1200);
  }, [canCloudRefresh, reducedMotion, triggerSync]);

  const scrollProps = useMemo<CloudPullScrollProps>(() => {
    if (!canCloudRefresh) {
      return onScroll ? { onScroll, scrollEventThrottle: 16 } : {};
    }

    return {
      onScroll: handleScroll,
      scrollEventThrottle: 16,
      refreshControl: (
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={handleRefresh}
          tintColor={colors.accent}
          colors={[colors.accent]}
          progressBackgroundColor={colors.surfaceElevated}
          title={Platform.OS === 'ios' ? (isRefreshing ? 'Syncing cloud...' : 'Pull to sync') : undefined}
          titleColor={Platform.OS === 'ios' ? colors.textSecondary : undefined}
        />
      ),
    };
  }, [
    canCloudRefresh,
    colors.accent,
    colors.surfaceElevated,
    colors.textSecondary,
    handleRefresh,
    handleScroll,
    isRefreshing,
    onScroll,
  ]);

  return (
    <View style={[styles.root, style]}>
      {children({ scrollProps, canCloudRefresh })}

      {feedback !== 'idle' ? (
        <Animated.View
          pointerEvents="none"
          entering={reducedMotion ? undefined : FadeInUp.duration(180)}
          exiting={reducedMotion ? undefined : FadeOutUp.duration(180)}
          style={styles.pillOverlay}
          accessibilityLiveRegion="polite"
        >
          <View
            style={[
              styles.pill,
              getElevation(2, isDark),
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: feedback === 'error' ? colors.expense : colors.border,
              },
            ]}
          >
            {feedback === 'error' ? (
              <AlertCircle size={14} color={colors.expense} strokeWidth={2.2} />
            ) : (
              <Check size={14} color={colors.accent} strokeWidth={2.5} />
            )}
            <Text
              style={[
                TYPOGRAPHY.caption,
                { color: feedback === 'error' ? colors.expense : colors.textPrimary },
              ]}
            >
              {feedback === 'error' ? 'Sync failed' : 'Synced with cloud'}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
  },
  topGlowWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 50,
  },
  topGlowGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  topBrightnessRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  pillOverlay: {
    position: 'absolute',
    top: SPACING.xs,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
});
