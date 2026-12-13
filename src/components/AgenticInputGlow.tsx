import React, { useEffect, useId, useMemo, useState } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Path, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { AccentPreset } from '@/types/domain';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const TWO_PI = Math.PI * 2;
const WAVE_RAD_PER_MS = TWO_PI / 3200;
const REACH_RAD_PER_MS = TWO_PI / 5200;

interface AgenticInputGlowProps {
  active: boolean;
  isDark: boolean;
  accentPreset: AccentPreset;
  isFocused?: boolean;
  reducedMotion?: boolean;
  borderRadius?: number;
}

interface AccentRgb {
  light: string;
  dark: string;
}

const ACCENT_RGB: Record<AccentPreset, AccentRgb> = {
  jade: { light: '8, 118, 84', dark: '52, 199, 150' },
  slate: { light: '46, 107, 198', dark: '94, 158, 255' },
  bronze: { light: '158, 110, 51', dark: '212, 161, 94' },
  graphite: { light: '24, 24, 27', dark: '228, 228, 231' },
};

function buildWavePath(
  w: number,
  h: number,
  reachX: number,
  phase: number,
  isSecondary: boolean,
): string {
  'worklet';
  const steps = 24;
  let d = `M 0 ${h.toFixed(1)}`;
  const envExp = isSecondary ? 0.65 : 0.7;
  const baseFrac = isSecondary ? 0.5 : 0.44;
  const ampFrac = isSecondary ? 0.13 : 0.14;
  const freq = isSecondary ? 2.5 : 3.2;

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = t * reachX;
    const env = Math.pow(1 - t, envExp);
    const baseRise = h * baseFrac * env;
    const angle = isSecondary ? t * Math.PI * freq + phase + 1.6 : t * Math.PI * freq - phase;
    const crest = Math.sin(angle) * (h * ampFrac * env);
    const y = h - Math.max(0, baseRise + crest);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${reachX.toFixed(1)} ${h.toFixed(1)} Z`;
  return d;
}

/**
 * Seamless, infinite horizontal liquid wave rendered along the lower portion
 * of the chat input pill when Offline Advisor mode is active.
 * Uses unique per-instance SVG gradient IDs and a Reanimated UI-thread frame
 * callback so it never stalls, resets, or disappears across navigations.
 */
export function AgenticInputGlow({
  active,
  isDark,
  accentPreset,
  isFocused = true,
  reducedMotion = false,
  borderRadius = 29,
}: AgenticInputGlowProps) {
  const rawId = useId();
  const safeUid = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, ''), [rawId]);
  const backGradId = `advisorWaveBack_${safeUid}`;
  const frontGradId = `advisorWaveFront_${safeUid}`;

  const [size, setSize] = useState({ width: 320, height: 58 });

  const visibility = useSharedValue(active ? 1 : 0);
  const wavePhase = useSharedValue(0.7);
  const reachAngle = useSharedValue(0);

  const shouldAnimate = active && isFocused && !reducedMotion;

  const frameCallback = useFrameCallback((frameInfo) => {
    'worklet';
    // Cap delta to 64ms so returning from background/another screen never causes a jump
    const dt = Math.min(64, Math.max(0, frameInfo.timeSincePreviousFrame ?? 16));
    wavePhase.value = (wavePhase.value + dt * WAVE_RAD_PER_MS) % TWO_PI;
    reachAngle.value = (reachAngle.value + dt * REACH_RAD_PER_MS) % TWO_PI;
  }, false);

  useEffect(() => {
    visibility.value = withTiming(active ? 1 : 0, {
      duration: reducedMotion ? 120 : 260,
      easing: Easing.out(Easing.cubic),
    });
  }, [active, reducedMotion, visibility]);

  useEffect(() => {
    frameCallback.setActive(shouldAnimate);
    return () => {
      frameCallback.setActive(false);
    };
  }, [shouldAnimate, frameCallback]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: visibility.value,
  }));

  const width = size.width;
  const height = size.height;

  const initialFrontD = useMemo(
    () => buildWavePath(width, height, width * 0.65, 0.7, false),
    [width, height],
  );
  const initialBackD = useMemo(
    () => buildWavePath(width, height, width * 0.66, 0.7, true),
    [width, height],
  );

  // Primary horizontal wave along the lower half of the pill (reaches 60% <-> 70%)
  const primaryWaveProps = useAnimatedProps(() => {
    'worklet';
    const reachNorm = 0.5 + 0.5 * Math.sin(reachAngle.value);
    const reachX = width * (0.6 + reachNorm * 0.1);
    return {
      d: buildWavePath(width, height, reachX, wavePhase.value, false),
    };
  }, [width, height]);

  // Secondary counter-flowing soft wave behind the primary wave
  const secondaryWaveProps = useAnimatedProps(() => {
    'worklet';
    const reachNorm = 0.5 - 0.5 * Math.sin(reachAngle.value);
    const reachX = width * (0.62 + reachNorm * 0.09);
    return {
      d: buildWavePath(width, height, reachX, wavePhase.value, true),
    };
  }, [width, height]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0 && (Math.abs(w - size.width) > 2 || Math.abs(h - size.height) > 2)) {
      setSize({ width: w, height: h });
    }
  };

  const rgb = (ACCENT_RGB[accentPreset] ?? ACCENT_RGB.jade)[isDark ? 'dark' : 'light'];

  return (
    <Animated.View
      pointerEvents="none"
      onLayout={handleLayout}
      style={[
        StyleSheet.absoluteFill,
        styles.clip,
        { borderRadius },
        containerStyle,
      ]}
    >
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgLinearGradient id={backGradId} x1="0%" y1="50%" x2="100%" y2="50%">
            <Stop offset="0%" stopColor={`rgb(${rgb})`} stopOpacity={isDark ? 0.34 : 0.20} />
            <Stop offset="55%" stopColor={`rgb(${rgb})`} stopOpacity={isDark ? 0.16 : 0.10} />
            <Stop offset="100%" stopColor={isDark ? '#000000' : `rgb(${rgb})`} stopOpacity={0} />
          </SvgLinearGradient>

          <SvgLinearGradient id={frontGradId} x1="0%" y1="50%" x2="100%" y2="50%">
            <Stop offset="0%" stopColor={`rgb(${rgb})`} stopOpacity={isDark ? 0.62 : 0.36} />
            <Stop offset="50%" stopColor={`rgb(${rgb})`} stopOpacity={isDark ? 0.34 : 0.20} />
            <Stop offset="85%" stopColor={`rgb(${rgb})`} stopOpacity={isDark ? 0.12 : 0.06} />
            <Stop offset="100%" stopColor={isDark ? '#000000' : `rgb(${rgb})`} stopOpacity={0} />
          </SvgLinearGradient>
        </Defs>

        <AnimatedPath
          d={initialBackD}
          animatedProps={secondaryWaveProps}
          fill={`url(#${backGradId})`}
        />
        <AnimatedPath
          d={initialFrontD}
          animatedProps={primaryWaveProps}
          fill={`url(#${frontGradId})`}
        />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
});
