import { useEffect } from 'react';
import {
  Easing,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '@/theme';

export interface ChartRevealOptions {
  duration?: number;
  delay?: number;
  /** When false, holds progress at 0 (or 1 for reduced motion) until ready (e.g., after layout measurement) */
  enabled?: boolean;
}

/**
 * Drives a smooth 0 -> 1 Reanimated progress value whenever a chart appears on
 * screen (including after login/hydration) or when its data signature changes.
 * Immediately snaps to 1 when the user has Reduced Motion enabled.
 */
export function useChartReveal(
  triggerKey?: string | number,
  options?: ChartRevealOptions,
): SharedValue<number> {
  const { reducedMotion } = useTheme();
  const duration = options?.duration ?? 520;
  const delay = options?.delay ?? 0;
  const enabled = options?.enabled ?? true;
  const progress = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      progress.value = 1;
      return;
    }
    if (!enabled) {
      progress.value = 0;
      return;
    }
    progress.value = 0;
    const anim = withTiming(1, {
      duration,
      easing: Easing.out(Easing.cubic),
    });
    progress.value = delay > 0 ? withDelay(delay, anim) : anim;
  }, [triggerKey, enabled, reducedMotion, duration, delay, progress]);

  return progress;
}
