import React, { useCallback, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLogo } from '@/components/BrandLogo';
import { Text } from '@/components/Typography';
import { en } from '@/i18n/en';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';

interface AppLoadingScreenProps {
  /** True once fonts and local database hydration have completed. */
  isReady: boolean;
  /** Called once the loading view has laid out so the native splash can hide seamlessly. */
  onReadyToDisplay?: () => void;
  /** Called right as the exit transition starts so the main app can mount underneath. */
  onExitStart?: () => void;
  /** Called after the exit transition finishes so the overlay can unmount. */
  onFinish?: () => void;
}

const MARK_SIZE = 30;
const LOCKUP_GAP = -2;
const ESTIMATED_TAIL_WIDTH = 136;

const MARK_ENTER_DURATION_MS = 320;
const REVEAL_DELAY_MS = 280;
const REVEAL_DURATION_MS = 540;
const MIN_DISPLAY_MS = 960;
const EXIT_DURATION_MS = 280;
const REDUCED_EXIT_DURATION_MS = 100;

const WORDMARK_TAIL = en.brand.name.slice(1);

export function AppLoadingScreen({
  isReady,
  onReadyToDisplay,
  onExitStart,
  onFinish,
}: AppLoadingScreenProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [isExiting, setIsExiting] = useState(false);

  const mountedAtRef = useRef<number | null>(null);
  const exitStartedRef = useRef(false);
  const finishedRef = useRef(false);
  const layoutNotifiedRef = useRef(false);
  const exitFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const containerOpacity = useSharedValue(1);
  const stageScale = useSharedValue(1);
  const stageY = useSharedValue(0);
  const stagePulse = useSharedValue(1);

  const markOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const markScale = useSharedValue(reducedMotion ? 1 : 0.86);
  const revealProgress = useSharedValue(reducedMotion ? 1 : 0);
  const tailWidth = useSharedValue(ESTIMATED_TAIL_WIDTH);

  const footerOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const footerY = useSharedValue(reducedMotion ? 0 : 6);

  useEffect(() => {
    mountedAtRef.current = Date.now();
    return () => {
      if (exitFallbackRef.current) {
        clearTimeout(exitFallbackRef.current);
      }
    };
  }, []);

  // Guarantee native splash handoff even on platforms where onLayout fires late
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!layoutNotifiedRef.current) {
        layoutNotifiedRef.current = true;
        onReadyToDisplay?.();
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [onReadyToDisplay]);

  // Choreography: "P" settles dead-center, then glides left as "ochette" reveals from its edge
  useEffect(() => {
    if (reducedMotion) {
      markOpacity.set(1);
      markScale.set(1);
      revealProgress.set(1);
      footerOpacity.set(1);
      footerY.set(0);
      stagePulse.set(1);
      return;
    }

    const settleEase = Easing.out(Easing.cubic);
    const glideEase = Easing.bezier(0.22, 1, 0.36, 1);

    markOpacity.set(withTiming(1, { duration: MARK_ENTER_DURATION_MS, easing: settleEase }));
    markScale.set(withTiming(1, { duration: MARK_ENTER_DURATION_MS + 60, easing: glideEase }));

    revealProgress.set(
      withDelay(
        REVEAL_DELAY_MS,
        withTiming(1, { duration: REVEAL_DURATION_MS, easing: glideEase }),
      ),
    );

    footerOpacity.set(
      withDelay(
        REVEAL_DELAY_MS + 260,
        withTiming(1, { duration: 420, easing: settleEase }),
      ),
    );
    footerY.set(
      withDelay(
        REVEAL_DELAY_MS + 260,
        withTiming(0, { duration: 420, easing: settleEase }),
      ),
    );

    // Subtle breathing glow only if cold-start hydration takes longer than the reveal
    stagePulse.set(
      withDelay(
        REVEAL_DELAY_MS + REVEAL_DURATION_MS + 180,
        withRepeat(
          withSequence(
            withTiming(0.76, { duration: 750, easing: Easing.inOut(Easing.sin) }),
            withTiming(1, { duration: 750, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          false,
        ),
      ),
    );

    return () => {
      cancelAnimation(markOpacity);
      cancelAnimation(markScale);
      cancelAnimation(revealProgress);
      cancelAnimation(footerOpacity);
      cancelAnimation(footerY);
      cancelAnimation(stagePulse);
      cancelAnimation(containerOpacity);
      cancelAnimation(stageScale);
      cancelAnimation(stageY);
    };
  }, [
    reducedMotion,
    markOpacity,
    markScale,
    revealProgress,
    footerOpacity,
    footerY,
    stagePulse,
    containerOpacity,
    stageScale,
    stageY,
  ]);

  // Dissolve cleanly into the app once ready and the reveal choreography has completed
  useEffect(() => {
    if (!isReady || exitStartedRef.current) return;

    const mountedAt = mountedAtRef.current ?? Date.now();
    const elapsed = Date.now() - mountedAt;
    const minHold = reducedMotion ? 0 : MIN_DISPLAY_MS;
    const remaining = Math.max(0, minHold - elapsed);

    const timer = setTimeout(() => {
      if (exitStartedRef.current) return;
      exitStartedRef.current = true;
      setIsExiting(true);
      onExitStart?.();

      cancelAnimation(stagePulse);
      stagePulse.set(1);

      const exitDuration = reducedMotion ? REDUCED_EXIT_DURATION_MS : EXIT_DURATION_MS;
      const notifyFinished = () => {
        if (finishedRef.current) return;
        finishedRef.current = true;
        if (exitFallbackRef.current) {
          clearTimeout(exitFallbackRef.current);
          exitFallbackRef.current = null;
        }
        onFinish?.();
      };

      exitFallbackRef.current = setTimeout(notifyFinished, exitDuration + 140);

      if (!reducedMotion) {
        stageScale.set(
          withTiming(1.04, { duration: exitDuration, easing: Easing.out(Easing.cubic) }),
        );
        stageY.set(
          withTiming(-4, { duration: exitDuration, easing: Easing.out(Easing.cubic) }),
        );
      }

      containerOpacity.set(
        withTiming(
          0,
          { duration: exitDuration, easing: Easing.out(Easing.cubic) },
          () => {
            scheduleOnRN(notifyFinished);
          },
        ),
      );
    }, remaining);

    return () => clearTimeout(timer);
  }, [isReady, reducedMotion, onExitStart, onFinish, containerOpacity, stageScale, stageY, stagePulse]);

  const handleLayout = useCallback(() => {
    if (!layoutNotifiedRef.current) {
      layoutNotifiedRef.current = true;
      onReadyToDisplay?.();
    }
  }, [onReadyToDisplay]);

  const handleTailLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const width = event.nativeEvent.layout.width;
      if (width > 0) {
        tailWidth.set(width);
      }
    },
    [tailWidth],
  );

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const stageStyle = useAnimatedStyle(() => ({
    opacity: stagePulse.value,
    transform: [{ translateY: stageY.value }, { scale: stageScale.value }],
  }));

  const markStyle = useAnimatedStyle(() => {
    const centerOffset = (1 - revealProgress.value) * ((tailWidth.value + LOCKUP_GAP) / 2);
    return {
      opacity: markOpacity.value,
      transform: [{ translateX: centerOffset }, { scale: markScale.value }],
    };
  });

  // Left-to-right GPU-only mask reveal locked to the right edge of the "P" mark
  const tailClipStyle = useAnimatedStyle(() => {
    const p = revealProgress.value;
    const centerOffset = (1 - p) * ((tailWidth.value + LOCKUP_GAP) / 2);
    return {
      transform: [{ translateX: centerOffset - (1 - p) * tailWidth.value }],
    };
  });

  const tailTextStyle = useAnimatedStyle(() => {
    const p = revealProgress.value;
    return {
      opacity: interpolate(p, [0, 0.2], [0, 1], Extrapolation.CLAMP),
      transform: [{ translateX: (1 - p) * tailWidth.value }],
    };
  });

  const footerStyle = useAnimatedStyle(() => ({
    opacity: footerOpacity.value,
    transform: [{ translateY: footerY.value }],
  }));

  return (
    <Animated.View
      onLayout={handleLayout}
      pointerEvents={isExiting ? 'none' : 'auto'}
      accessibilityRole="progressbar"
      accessibilityLabel={`Loading ${en.brand.name}`}
      style={[
        StyleSheet.absoluteFill,
        styles.container,
        { backgroundColor: colors.background },
        containerStyle,
      ]}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <Animated.View style={[styles.lockup, stageStyle]}>
        <Animated.View style={[styles.markWrap, markStyle]}>
          <BrandLogo size={MARK_SIZE} />
        </Animated.View>

        <Animated.View
          collapsable={false}
          onLayout={handleTailLayout}
          style={[styles.tailClip, tailClipStyle]}
        >
          <Animated.View style={tailTextStyle}>
            <Text style={[styles.wordmarkTail, { color: colors.textPrimary }]}>
              {WORDMARK_TAIL}
            </Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={[styles.footer, { bottom: Math.max(insets.bottom, 16) + SPACING.lg }, footerStyle]}
      >
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
          {en.brand.tagline}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10000,
    elevation: 10000,
  },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markWrap: {
    width: MARK_SIZE,
    height: MARK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
    zIndex: 2,
  },
  tailClip: {
    marginLeft: LOCKUP_GAP,
    overflow: 'hidden',
    zIndex: 1,
  },
  wordmarkTail: {
    fontFamily: 'MontserratExtraBold',
    fontSize: 34,
    lineHeight: 42,
    letterSpacing: -0.9,
    includeFontPadding: false,
  },
  footer: {
    position: 'absolute',
    alignItems: 'center',
  },
});
