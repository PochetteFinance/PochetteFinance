import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle } from 'react-native-svg';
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

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const RING_SIZE = 104;
const RING_STROKE = 2;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const ARC_FRACTION = 0.26;

const MIN_DISPLAY_MS = 600;
const EXIT_DURATION_MS = 280;
const REDUCED_EXIT_DURATION_MS = 100;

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
  const logoOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const logoScale = useSharedValue(reducedMotion ? 1 : 0.9);
  const ringOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const ringRotation = useSharedValue(0);
  const arcFraction = useSharedValue(reducedMotion ? 1 : ARC_FRACTION);
  const wordmarkOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const wordmarkY = useSharedValue(reducedMotion ? 0 : 8);
  const footerOpacity = useSharedValue(reducedMotion ? 1 : 0);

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

  // Entrance choreography: logo settles, ring fades in and orbits, text follows
  useEffect(() => {
    if (reducedMotion) {
      logoOpacity.set(1);
      logoScale.set(1);
      ringOpacity.set(1);
      wordmarkOpacity.set(1);
      wordmarkY.set(0);
      footerOpacity.set(1);
      return;
    }

    const ease = Easing.out(Easing.cubic);
    logoOpacity.set(withTiming(1, { duration: 380, easing: ease }));
    logoScale.set(withTiming(1, { duration: 460, easing: ease }));
    ringOpacity.set(withDelay(120, withTiming(1, { duration: 360, easing: ease })));
    wordmarkOpacity.set(withDelay(180, withTiming(1, { duration: 380, easing: ease })));
    wordmarkY.set(withDelay(180, withTiming(0, { duration: 420, easing: ease })));
    footerOpacity.set(withDelay(420, withTiming(1, { duration: 500, easing: ease })));

    ringRotation.set(
      withRepeat(withTiming(360, { duration: 1300, easing: Easing.linear }), -1, false),
    );

    // Arc gently breathes while orbiting so the motion feels alive, not mechanical
    arcFraction.set(
      withRepeat(
        withSequence(
          withTiming(0.38, { duration: 900, easing: Easing.inOut(Easing.sin) }),
          withTiming(ARC_FRACTION, { duration: 900, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    );

    return () => {
      cancelAnimation(logoOpacity);
      cancelAnimation(logoScale);
      cancelAnimation(ringOpacity);
      cancelAnimation(ringRotation);
      cancelAnimation(arcFraction);
      cancelAnimation(wordmarkOpacity);
      cancelAnimation(wordmarkY);
      cancelAnimation(footerOpacity);
      cancelAnimation(containerOpacity);
      cancelAnimation(stageScale);
    };
  }, [
    reducedMotion,
    logoOpacity,
    logoScale,
    ringOpacity,
    ringRotation,
    arcFraction,
    wordmarkOpacity,
    wordmarkY,
    footerOpacity,
    containerOpacity,
    stageScale,
  ]);

  // Ring closes into a full circle once ready, then the screen dissolves into the app
  useEffect(() => {
    if (!isReady || exitStartedRef.current) return;

    cancelAnimation(arcFraction);
    arcFraction.set(
      withTiming(1, {
        duration: reducedMotion ? 80 : 360,
        easing: Easing.out(Easing.cubic),
      }),
    );

    const mountedAt = mountedAtRef.current ?? Date.now();
    const elapsed = Date.now() - mountedAt;
    const minHold = reducedMotion ? 0 : MIN_DISPLAY_MS;
    const remaining = Math.max(0, minHold - elapsed) + (reducedMotion ? 0 : 220);

    const timer = setTimeout(() => {
      if (exitStartedRef.current) return;
      exitStartedRef.current = true;
      setIsExiting(true);
      onExitStart?.();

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
          withTiming(1.06, { duration: exitDuration, easing: Easing.out(Easing.cubic) }),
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
  }, [isReady, reducedMotion, onExitStart, onFinish, arcFraction, containerOpacity, stageScale]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const stageStyle = useAnimatedStyle(() => ({
    transform: [{ scale: stageScale.value }],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ rotate: `${ringRotation.value}deg` }],
  }));

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_CIRCUMFERENCE * (1 - arcFraction.value),
  }));

  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmarkOpacity.value,
    transform: [{ translateY: wordmarkY.value }],
  }));

  const footerStyle = useAnimatedStyle(() => ({
    opacity: footerOpacity.value,
  }));

  const handleLayout = () => {
    if (!layoutNotifiedRef.current) {
      layoutNotifiedRef.current = true;
      onReadyToDisplay?.();
    }
  };

  const trackColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(9, 9, 11, 0.07)';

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

      <Animated.View style={[styles.stack, stageStyle]}>
        <View style={styles.emblem}>
          {/* Faint static track */}
          <Svg
            width={RING_SIZE}
            height={RING_SIZE}
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            style={StyleSheet.absoluteFill}
          >
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={trackColor}
              strokeWidth={RING_STROKE}
              fill="none"
            />
          </Svg>

          {/* Orbiting accent arc that closes into a full ring on completion */}
          <Animated.View style={[StyleSheet.absoluteFill, ringStyle]}>
            <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
              <AnimatedCircle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                stroke={colors.accent}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                animatedProps={ringProps}
                fill="none"
              />
            </Svg>
          </Animated.View>

          <Animated.View style={logoStyle}>
            <BrandLogo size={46} />
          </Animated.View>
        </View>

        <Animated.View style={wordmarkStyle}>
          <Text style={[styles.wordmark, { color: colors.textPrimary }]}>{en.brand.name}</Text>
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
  stack: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblem: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    fontFamily: 'MontserratExtraBold',
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.6,
    marginTop: SPACING.xl,
  },
  footer: {
    position: 'absolute',
    alignItems: 'center',
  },
});
