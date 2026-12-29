import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { useTabSwipeGesture } from '@/components/ui/NativeTabSwipeWrapper';
import type {
  PeriodComparisonData,
  PeriodComparisonMetric,
  PeriodComparisonPoint,
} from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney, minorFactor } from '@/utils/money';

export interface PeriodComparisonChartProps {
  data: PeriodComparisonData;
  currencyCode: string;
  hideBalances?: boolean;
  initialMetric?: PeriodComparisonMetric;
  metric?: PeriodComparisonMetric;
  onMetricChange?: (metric: PeriodComparisonMetric) => void;
  height?: number;
}

const METRIC_OPTIONS: readonly { value: PeriodComparisonMetric; label: string }[] = [
  { value: 'cash_flow', label: 'Cash Flow' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'income', label: 'Income' },
];

// Critically damped iOS-native springs (fast, tactile, zero toy-like bounce)
const PILL_SPRING = { damping: 28, stiffness: 360, mass: 0.78, overshootClamping: true };
const SCRUB_SPRING = { damping: 30, stiffness: 480, mass: 0.45, overshootClamping: true };
// Apple/Stripe-style quintic deceleration curve
const REVEAL_EASING = Easing.bezier(0.22, 1, 0.36, 1);

interface Coord {
  x: number;
  y: number;
}

function buildSmoothPath(coords: readonly Coord[], minY: number, maxY: number): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) {
    return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  }

  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const segMinY = Math.max(minY, Math.min(p1.y, p2.y));
    const segMaxY = Math.min(maxY, Math.max(p1.y, p2.y));
    const clampSegY = (y: number) => Math.max(segMinY, Math.min(segMaxY, y));

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampSegY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampSegY(p2.y - (p3.y - p1.y) / 6);

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function getSeriesValues(
  point: PeriodComparisonPoint,
  metric: PeriodComparisonMetric,
): { current: number | null; previous: number; lastYear: number } {
  if (metric === 'expenses') {
    return {
      current: point.currentExpensesMinor,
      previous: point.previousExpensesMinor,
      lastYear: point.lastYearExpensesMinor,
    };
  }
  if (metric === 'income') {
    return {
      current: point.currentIncomeMinor,
      previous: point.previousIncomeMinor,
      lastYear: point.lastYearIncomeMinor,
    };
  }
  return {
    current: point.currentCashFlowMinor,
    previous: point.previousCashFlowMinor,
    lastYear: point.lastYearCashFlowMinor,
  };
}

function computeNiceScale(
  rawMin: number,
  rawMax: number,
  tickCount = 5,
): { min: number; max: number; ticks: number[] } {
  const minVal = Math.min(0, rawMin);
  const maxVal = Math.max(0, rawMax);
  const span = maxVal - minVal;

  if (span <= 0) {
    const step = 10000;
    return {
      min: 0,
      max: step * (tickCount - 1),
      ticks: Array.from({ length: tickCount }, (_, i) => i * step),
    };
  }

  const rawStep = span / (tickCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  const niceFactor =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  const step = niceFactor * magnitude;

  const niceMin = Math.floor(minVal / step) * step;
  const niceMax = Math.ceil(maxVal / step) * step;

  const ticks: number[] = [];
  for (let v = niceMin; v <= niceMax + step * 0.01; v += step) {
    ticks.push(Math.round(v));
  }
  return { min: niceMin, max: niceMax, ticks };
}

function formatAxisTick(valueMinor: number, currencyCode: string, hideBalances: boolean): string {
  if (hideBalances) return '•••';
  const major = valueMinor / minorFactor(currencyCode);
  const abs = Math.abs(major);
  const sign = major < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(2)}K`;
  return `${sign}${abs.toFixed(abs === 0 ? 2 : 0)}`;
}

export function PeriodComparisonChart({
  data,
  currencyCode,
  hideBalances = false,
  initialMetric = 'cash_flow',
  metric: controlledMetric,
  onMetricChange,
  height = 196,
}: PeriodComparisonChartProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const tabSwipeGesture = useTabSwipeGesture();
  const gradientId = useId().replace(/:/g, '');

  const [internalMetric, setInternalMetric] = useState<PeriodComparisonMetric>(initialMetric);
  const metric = controlledMetric ?? internalMetric;
  const [segmentTrackWidth, setSegmentTrackWidth] = useState(0);
  const [chartWidth, setChartWidth] = useState(0);
  const [selectedPoint, setSelectedPoint] = useState<{
    metric: PeriodComparisonMetric;
    index: number;
  } | null>(null);
  const activeIndex = selectedPoint && selectedPoint.metric === metric ? selectedPoint.index : null;

  const activeIdxSV = useSharedValue(-1);
  const scrubXSV = useSharedValue(0);
  const scrubVisibleSV = useSharedValue(0);

  const setMetric = useCallback(
    (next: PeriodComparisonMetric) => {
      if (controlledMetric === undefined) {
        setInternalMetric(next);
      }
      onMetricChange?.(next);
    },
    [controlledMetric, onMetricChange],
  );

  // Reset scrub shared values if metric changes externally
  useEffect(() => {
    activeIdxSV.set(-1);
    scrubVisibleSV.set(0);
  }, [activeIdxSV, metric, scrubVisibleSV]);

  const metricIndex = METRIC_OPTIONS.findIndex((o) => o.value === metric);
  const pillIndexSV = useSharedValue(metricIndex);
  const pillScaleSV = useSharedValue(1);
  const revealSV = useSharedValue(reducedMotion ? 1 : 0);
  const areaRevealSV = useSharedValue(reducedMotion ? 1 : 0);
  const pulseSV = useSharedValue(0);

  // Smooth spring glide for the segmented pill
  useEffect(() => {
    if (reducedMotion) {
      pillIndexSV.set(metricIndex);
    } else {
      pillIndexSV.set(withSpring(metricIndex, PILL_SPRING));
    }
  }, [metricIndex, pillIndexSV, reducedMotion]);

  // Choreographed curve sweep + staggered translucent area bloom
  const revealKey = `${metric}:${data.periodBannerLabel}:${data.points.length}`;
  useEffect(() => {
    if (chartWidth <= 0) return;
    if (reducedMotion) {
      revealSV.set(1);
      areaRevealSV.set(1);
      return;
    }
    revealSV.set(0);
    areaRevealSV.set(0);
    revealSV.set(withTiming(1, { duration: 640, easing: REVEAL_EASING }));
    areaRevealSV.set(
      withDelay(140, withTiming(1, { duration: 480, easing: Easing.out(Easing.quad) })),
    );
  }, [areaRevealSV, chartWidth, reducedMotion, revealKey, revealSV]);

  // Calm, understated breathing halo on the current-period endpoint
  useEffect(() => {
    if (reducedMotion) {
      pulseSV.set(0);
      return;
    }
    pulseSV.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );
  }, [pulseSV, reducedMotion]);

  const currentColor = colors.accent;
  const previousColor = colors.expense;
  const lastYearColor = colors.warning;

  const yAxisWidth = 48;
  const padTop = 12;
  const padBottom = 12;
  const padRight = 10;
  const plotLeft = yAxisWidth;
  const plotWidth = Math.max(1, chartWidth - plotLeft - padRight);
  const plotHeight = Math.max(1, height - padTop - padBottom);

  const scale = useMemo(() => {
    let minVal = 0;
    let maxVal = 0;
    for (const pt of data.points) {
      const vals = getSeriesValues(pt, metric);
      if (vals.current !== null) {
        if (vals.current < minVal) minVal = vals.current;
        if (vals.current > maxVal) maxVal = vals.current;
      }
      if (vals.previous < minVal) minVal = vals.previous;
      if (vals.previous > maxVal) maxVal = vals.previous;
      if (vals.lastYear < minVal) minVal = vals.lastYear;
      if (vals.lastYear > maxVal) maxVal = vals.lastYear;
    }
    return computeNiceScale(minVal, maxVal, 5);
  }, [data.points, metric]);

  const toX = useCallback(
    (idx: number) => {
      const count = data.points.length;
      if (count <= 1) return plotLeft + plotWidth / 2;
      return plotLeft + (idx / (count - 1)) * plotWidth;
    },
    [data.points.length, plotLeft, plotWidth],
  );

  const toY = useCallback(
    (valueMinor: number) => {
      const span = scale.max - scale.min || 1;
      const ratio = (valueMinor - scale.min) / span;
      return padTop + plotHeight * (1 - ratio);
    },
    [padTop, plotHeight, scale.max, scale.min],
  );

  const {
    currentCoords,
    previousCoords,
    lastYearCoords,
    currentLinePath,
    currentAreaPath,
    previousLinePath,
    lastYearLinePath,
    zeroY,
  } = useMemo(() => {
    if (chartWidth <= 0 || data.points.length === 0) {
      return {
        currentCoords: [] as Coord[],
        previousCoords: [] as Coord[],
        lastYearCoords: [] as Coord[],
        currentLinePath: '',
        currentAreaPath: '',
        previousLinePath: '',
        lastYearLinePath: '',
        zeroY: padTop + plotHeight,
      };
    }

    const cur: Coord[] = [];
    const prev: Coord[] = [];
    const ly: Coord[] = [];

    for (let i = 0; i < data.points.length; i++) {
      const x = toX(i);
      const vals = getSeriesValues(data.points[i], metric);
      if (vals.current !== null) {
        cur.push({ x, y: toY(vals.current) });
      }
      prev.push({ x, y: toY(vals.previous) });
      ly.push({ x, y: toY(vals.lastYear) });
    }

    const minY = padTop;
    const maxY = padTop + plotHeight;
    const baseZeroY = Math.max(minY, Math.min(maxY, toY(0)));

    const curPath = buildSmoothPath(cur, minY, maxY);
    const curArea =
      cur.length >= 2
        ? `${curPath} L ${cur[cur.length - 1].x.toFixed(2)} ${baseZeroY.toFixed(2)} L ${cur[0].x.toFixed(2)} ${baseZeroY.toFixed(2)} Z`
        : '';

    return {
      currentCoords: cur,
      previousCoords: prev,
      lastYearCoords: ly,
      currentLinePath: curPath,
      currentAreaPath: curArea,
      previousLinePath: buildSmoothPath(prev, minY, maxY),
      lastYearLinePath: buildSmoothPath(ly, minY, maxY),
      zeroY: baseZeroY,
    };
  }, [chartWidth, data.points, metric, padTop, plotHeight, toX, toY]);

  const xTickIndices = useMemo(() => {
    const n = data.points.length;
    if (n <= 1) return [0];
    if (n <= 7) return Array.from({ length: n }, (_, i) => i);
    const targetTicks = 7;
    const result: number[] = [];
    for (let i = 0; i < targetTicks; i++) {
      const idx = Math.round((i / (targetTicks - 1)) * (n - 1));
      if (!result.includes(idx)) result.push(idx);
    }
    return result;
  }, [data.points.length]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== chartWidth) setChartWidth(w);
  };

  const selectIndexFromJS = useCallback(
    (idx: number | null) => {
      setSelectedPoint((prev) => {
        const prevIdx = prev && prev.metric === metric ? prev.index : null;
        if (idx !== null && idx !== prevIdx) {
          haptics.selection();
        }
        return idx === null ? null : { metric, index: idx };
      });
    },
    [metric],
  );

  const scrubGesture = useMemo(() => {
    const count = data.points.length;
    const updateFromX = (x: number, snapImmediate = false) => {
      'worklet';
      if (count <= 0 || plotWidth <= 0) return;
      const clampedX = Math.max(plotLeft, Math.min(plotLeft + plotWidth, x));
      const ratio = (clampedX - plotLeft) / plotWidth;
      const idx = Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
      const targetX = count <= 1 ? plotLeft + plotWidth / 2 : plotLeft + (idx / (count - 1)) * plotWidth;
      if (snapImmediate || reducedMotion) {
        scrubXSV.set(targetX);
      } else {
        scrubXSV.set(withSpring(targetX, SCRUB_SPRING));
      }
      scrubVisibleSV.set(reducedMotion ? 1 : withTiming(1, { duration: 130 }));
      if (idx !== activeIdxSV.value) {
        activeIdxSV.set(idx);
        scheduleOnRN(selectIndexFromJS, idx);
      }
    };

    const pan = Gesture.Pan()
      .activateAfterLongPress(70)
      .onStart((e) => {
        'worklet';
        updateFromX(e.x, true);
      })
      .onUpdate((e) => {
        'worklet';
        updateFromX(e.x, false);
      })
      .onFinalize(() => {
        'worklet';
        activeIdxSV.set(-1);
        scrubVisibleSV.set(reducedMotion ? 0 : withTiming(0, { duration: 160 }));
        scheduleOnRN(selectIndexFromJS, null);
      });

    if (tabSwipeGesture) {
      pan.blocksExternalGesture(tabSwipeGesture);
    }

    const tap = Gesture.Tap().onEnd((e) => {
      'worklet';
      if (count <= 0 || plotWidth <= 0) return;
      const clampedX = Math.max(plotLeft, Math.min(plotLeft + plotWidth, e.x));
      const ratio = (clampedX - plotLeft) / plotWidth;
      const idx = Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
      const next = activeIdxSV.value === idx ? -1 : idx;
      activeIdxSV.set(next);
      if (next === -1) {
        scrubVisibleSV.set(reducedMotion ? 0 : withTiming(0, { duration: 150 }));
      } else {
        const targetX = count <= 1 ? plotLeft + plotWidth / 2 : plotLeft + (next / (count - 1)) * plotWidth;
        scrubXSV.set(reducedMotion ? targetX : withSpring(targetX, SCRUB_SPRING));
        scrubVisibleSV.set(reducedMotion ? 1 : withTiming(1, { duration: 140 }));
      }
      scheduleOnRN(selectIndexFromJS, next === -1 ? null : next);
    });

    return Gesture.Race(pan, tap);
  }, [
    activeIdxSV,
    data.points.length,
    plotLeft,
    plotWidth,
    reducedMotion,
    scrubVisibleSV,
    scrubXSV,
    selectIndexFromJS,
    tabSwipeGesture,
  ]);

  const segmentSlotWidth =
    segmentTrackWidth > 6 ? (segmentTrackWidth - 6) / METRIC_OPTIONS.length : 0;

  const slidingPillStyle = useAnimatedStyle(() => ({
    width: segmentSlotWidth,
    transform: [
      { translateX: pillIndexSV.value * segmentSlotWidth },
      { scale: pillScaleSV.value },
    ],
    opacity: segmentSlotWidth > 0 ? 1 : 0,
  }));

  // Smooth curve sweep with subtle micro-lift & fade
  const lineRevealStyle = useAnimatedStyle(() => ({
    width: interpolate(revealSV.value, [0, 1], [plotLeft, chartWidth], Extrapolation.CLAMP),
    opacity: interpolate(revealSV.value, [0, 0.12, 1], [0, 1, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(revealSV.value, [0, 1], [4, 0], Extrapolation.CLAMP) },
    ],
  }));

  // Staggered translucent area bloom
  const areaRevealStyle = useAnimatedStyle(() => ({
    width: interpolate(revealSV.value, [0, 1], [plotLeft, chartWidth], Extrapolation.CLAMP),
    opacity: areaRevealSV.value,
  }));

  // Endpoint dot only emerges once the curve sweep reaches it
  const lastCurrentCoord =
    currentCoords.length > 0 ? currentCoords[currentCoords.length - 1] : null;
  const endpointRatio =
    lastCurrentCoord && plotWidth > 0
      ? Math.max(0.15, Math.min(0.95, (lastCurrentCoord.x - plotLeft) / plotWidth))
      : 0.85;

  const endpointEntranceStyle = useAnimatedStyle(() => {
    const start = Math.max(0.05, endpointRatio - 0.08);
    const end = Math.min(1, endpointRatio + 0.12);
    const progress = interpolate(revealSV.value, [start, end], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: progress,
      transform: [{ scale: interpolate(progress, [0, 1], [0.4, 1], Extrapolation.CLAMP) }],
    };
  });

  // Understated calm halo breath
  const pulseRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pulseSV.value, [0, 1], [1, 1.65]) }],
    opacity: interpolate(pulseSV.value, [0, 0.6, 1], [0.28, 0.1, 0]),
  }));

  // UI-thread 120fps scrubbing crosshair
  const scrubLineStyle = useAnimatedStyle(() => ({
    opacity: scrubVisibleSV.value,
    transform: [{ translateX: scrubXSV.value }],
  }));

  // Summary pace comparison (current cutoff day vs same day in previous period)
  const summaryStats = useMemo(() => {
    if (data.points.length === 0) return null;
    const cutoffIdx =
      data.currentCutoffIndex >= 0
        ? Math.min(data.currentCutoffIndex, data.points.length - 1)
        : data.points.length - 1;
    const cutoffPt = data.points[cutoffIdx];
    const endPt = data.points[data.points.length - 1];
    const cutoffVals = getSeriesValues(cutoffPt, metric);
    const endVals = getSeriesValues(endPt, metric);

    const currentVal = cutoffVals.current ?? 0;
    const sameDayPrevVal = cutoffVals.previous;
    const deltaMinor = currentVal - sameDayPrevVal;
    const pct =
      sameDayPrevVal !== 0 ? Math.round((deltaMinor / Math.abs(sameDayPrevVal)) * 100) : null;
    const isPositiveOutcome = metric === 'expenses' ? deltaMinor <= 0 : deltaMinor >= 0;

    return {
      currentVal,
      previousEndVal: endVals.previous,
      lastYearEndVal: endVals.lastYear,
      deltaMinor,
      pct,
      isPositiveOutcome,
    };
  }, [data.currentCutoffIndex, data.points, metric]);

  const activePoint = activeIndex !== null ? data.points[activeIndex] ?? null : null;
  const activeVals = activePoint ? getSeriesValues(activePoint, metric) : null;

  const formatAmount = (val: number | null, compact = false) => {
    if (val === null) return '—';
    if (hideBalances) return '••••';
    return formatMoney(val, currencyCode, {
      compact: compact || Math.abs(val) >= 1_000_000,
    });
  };

  const gridLineColor = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.10)';
  const verticalGridColor = isDark ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.04)';
  const plotBackdropColor = isDark ? 'rgba(0,0,0,0.26)' : 'rgba(15,23,42,0.028)';
  const plotBorderColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  const isMidPeriod =
    data.currentCutoffIndex >= 0 && data.currentCutoffIndex < data.points.length - 1;

  const legendCurrentVal = activeVals ? activeVals.current : (summaryStats?.currentVal ?? null);
  const legendPreviousVal = activeVals ? activeVals.previous : (summaryStats?.previousEndVal ?? 0);
  const legendLastYearVal = activeVals ? activeVals.lastYear : (summaryStats?.lastYearEndVal ?? 0);

  return (
    <View style={styles.container}>
      {/* Animated Sliding Pill Segmented Control */}
      <View
        onLayout={(e) => {
          const w = Math.floor(e.nativeEvent.layout.width);
          if (w > 0 && w !== segmentTrackWidth) setSegmentTrackWidth(w);
        }}
        style={[
          styles.segmentTrack,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor: colors.border,
          },
        ]}
        accessibilityRole="tablist"
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingPill,
            {
              backgroundColor: colors.accent,
              boxShadow: isDark
                ? '0 2px 8px rgba(0,0,0,0.35)'
                : '0 2px 6px rgba(15,23,42,0.16)',
            },
            slidingPillStyle,
          ]}
        />
        {METRIC_OPTIONS.map((opt) => {
          const selected = metric === opt.value;
          return (
            <Pressable
              key={opt.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPressIn={() => {
                if (!reducedMotion && selected) {
                  pillScaleSV.set(withTiming(0.97, { duration: 90 }));
                }
              }}
              onPressOut={() => {
                if (!reducedMotion) {
                  pillScaleSV.set(withSpring(1, PILL_SPRING));
                }
              }}
              onPress={() => {
                if (metric !== opt.value) {
                  haptics.selection();
                  setMetric(opt.value);
                  setSelectedPoint(null);
                  activeIdxSV.set(-1);
                  scrubVisibleSV.set(0);
                }
              }}
              style={styles.segmentPill}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  { color: selected ? colors.onAccent : colors.textSecondary },
                  selected && styles.segmentLabelActive,
                ]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Summary Pace Strip / Interactive Scrub Inspection Header */}
      <View style={styles.headerStrip}>
        {activePoint && activeVals ? (
          <Animated.View
            key="scrub-bar"
            entering={reducedMotion ? undefined : FadeIn.duration(150)}
            exiting={reducedMotion ? undefined : FadeOut.duration(120)}
            style={[
              styles.scrubPill,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.scrubDate, { color: colors.textPrimary }]}>
              {activePoint.fullLabel}
            </Text>
            <View style={styles.scrubValues}>
              <View style={styles.scrubChip}>
                <View style={[styles.scrubDot, { backgroundColor: currentColor }]} />
                <Text style={[styles.scrubVal, { color: colors.textPrimary }]}>
                  {formatAmount(activeVals.current, true)}
                </Text>
              </View>
              <View style={styles.scrubChip}>
                <View style={[styles.scrubDot, { backgroundColor: previousColor }]} />
                <Text style={[styles.scrubVal, { color: colors.textSecondary }]}>
                  {formatAmount(activeVals.previous, true)}
                </Text>
              </View>
              <View style={styles.scrubChip}>
                <View style={[styles.scrubDot, { backgroundColor: lastYearColor }]} />
                <Text style={[styles.scrubVal, { color: colors.textSecondary }]}>
                  {formatAmount(activeVals.lastYear, true)}
                </Text>
              </View>
            </View>
          </Animated.View>
        ) : (
          <Animated.View
            key={`summary-${metric}`}
            entering={
              reducedMotion
                ? undefined
                : FadeInDown.duration(260).easing(REVEAL_EASING)
            }
            style={styles.summaryRow}
          >
            <View style={styles.summaryLeft}>
              <Text style={[TYPOGRAPHY.eyebrow, styles.periodBanner, { color: colors.textTertiary }]}>
                {data.periodBannerLabel}
              </Text>
              <Text
                style={[styles.summaryPrimaryValue, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {formatAmount(summaryStats?.currentVal ?? 0)}
              </Text>
            </View>
            {summaryStats && !hideBalances && summaryStats.pct !== null ? (
              <View
                style={[
                  styles.deltaBadge,
                  {
                    backgroundColor: summaryStats.isPositiveOutcome
                      ? isDark
                        ? 'rgba(34, 197, 94, 0.14)'
                        : 'rgba(22, 163, 74, 0.10)'
                      : isDark
                        ? 'rgba(239, 68, 68, 0.15)'
                        : 'rgba(220, 38, 38, 0.10)',
                  },
                ]}
              >
                {summaryStats.deltaMinor >= 0 ? (
                  <ArrowUpRight
                    size={13}
                    color={summaryStats.isPositiveOutcome ? colors.income : colors.expense}
                    strokeWidth={2.4}
                  />
                ) : (
                  <ArrowDownRight
                    size={13}
                    color={summaryStats.isPositiveOutcome ? colors.income : colors.expense}
                    strokeWidth={2.4}
                  />
                )}
                <Text
                  style={[
                    styles.deltaText,
                    { color: summaryStats.isPositiveOutcome ? colors.income : colors.expense },
                  ]}
                >
                  {Math.abs(summaryStats.pct)}% vs prev
                </Text>
              </View>
            ) : null}
          </Animated.View>
        )}
      </View>

      {/* Multi-Series Cumulative Chart with Choreographed Reveal & 120fps Scrub */}
      <GestureDetector gesture={scrubGesture}>
        <View style={[styles.chartWrap, { height }]} onLayout={handleLayout}>
          {chartWidth > 0 ? (
            <>
              {/* Layer 1: Static Plot Surface & Grid */}
              <Svg width={chartWidth} height={height} style={StyleSheet.absoluteFill}>
                <Rect
                  x={plotLeft}
                  y={padTop}
                  width={plotWidth}
                  height={plotHeight}
                  rx={8}
                  fill={plotBackdropColor}
                  stroke={plotBorderColor}
                  strokeWidth={1}
                />

                {data.points.map((pt, i) => {
                  const x = toX(i);
                  return (
                    <Line
                      key={`v-${pt.index}`}
                      x1={x}
                      y1={padTop}
                      x2={x}
                      y2={padTop + plotHeight}
                      stroke={verticalGridColor}
                      strokeWidth={1}
                    />
                  );
                })}

                {scale.ticks.map((tick) => {
                  const y = toY(tick);
                  const isZero = tick === 0;
                  return (
                    <Line
                      key={`h-${tick}`}
                      x1={plotLeft}
                      y1={y}
                      x2={plotLeft + plotWidth}
                      y2={y}
                      stroke={isZero ? colors.border : gridLineColor}
                      strokeWidth={1}
                      strokeDasharray={isZero ? undefined : '4,4'}
                    />
                  );
                })}
              </Svg>

              {/* Layer 2A: Staggered Translucent Area Bloom */}
              {currentAreaPath ? (
                <Animated.View
                  pointerEvents="none"
                  style={[styles.revealClip, { height }, areaRevealStyle]}
                >
                  <Svg width={chartWidth} height={height}>
                    <Defs>
                      <LinearGradient id={`pcc-area-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                        <Stop
                          offset="0%"
                          stopColor={currentColor}
                          stopOpacity={isDark ? 0.34 : 0.25}
                        />
                        <Stop
                          offset="68%"
                          stopColor={currentColor}
                          stopOpacity={isDark ? 0.11 : 0.08}
                        />
                        <Stop offset="100%" stopColor={currentColor} stopOpacity={0.01} />
                      </LinearGradient>
                    </Defs>
                    <Path d={currentAreaPath} fill={`url(#pcc-area-${gradientId})`} />
                  </Svg>
                </Animated.View>
              ) : null}

              {/* Layer 2B: Quintic Ease-Out Left-to-Right Sweeping Curves */}
              <Animated.View
                pointerEvents="none"
                style={[styles.revealClip, { height }, lineRevealStyle]}
              >
                <Svg width={chartWidth} height={height}>
                  {isMidPeriod && lastCurrentCoord ? (
                    <Line
                      x1={lastCurrentCoord.x}
                      y1={lastCurrentCoord.y}
                      x2={lastCurrentCoord.x}
                      y2={zeroY}
                      stroke={currentColor}
                      strokeOpacity={0.32}
                      strokeWidth={1}
                      strokeDasharray="2.5,3"
                    />
                  ) : null}

                  {lastYearLinePath ? (
                    <Path
                      d={lastYearLinePath}
                      fill="none"
                      stroke={lastYearColor}
                      strokeOpacity={0.86}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}

                  {previousLinePath ? (
                    <Path
                      d={previousLinePath}
                      fill="none"
                      stroke={previousColor}
                      strokeOpacity={0.92}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}

                  {currentLinePath ? (
                    <Path
                      d={currentLinePath}
                      fill="none"
                      stroke={currentColor}
                      strokeWidth={2.75}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                </Svg>
              </Animated.View>

              {/* Layer 3: Synchronized Endpoint Beacon (pops in right as line arrives) */}
              {activeIndex === null && lastCurrentCoord ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.endpointAnchor,
                    {
                      left: lastCurrentCoord.x - 6,
                      top: lastCurrentCoord.y - 6,
                    },
                    endpointEntranceStyle,
                  ]}
                >
                  <Animated.View
                    style={[
                      styles.pulseRing,
                      { backgroundColor: currentColor },
                      pulseRingStyle,
                    ]}
                  />
                  <View
                    style={[
                      styles.endpointDot,
                      {
                        backgroundColor: currentColor,
                        borderColor: colors.surface,
                      },
                    ]}
                  />
                </Animated.View>
              ) : null}

              {/* Layer 4: 120fps UI-Thread Scrub Crosshair + Active Dots */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.scrubCrosshair,
                  {
                    top: padTop,
                    height: plotHeight,
                    backgroundColor: colors.textTertiary,
                  },
                  scrubLineStyle,
                ]}
              />

              {activeIndex !== null ? (
                <Svg
                  pointerEvents="none"
                  width={chartWidth}
                  height={height}
                  style={StyleSheet.absoluteFill}
                >
                  {lastYearCoords[activeIndex] ? (
                    <Circle
                      cx={lastYearCoords[activeIndex].x}
                      cy={lastYearCoords[activeIndex].y}
                      r={3.8}
                      fill={lastYearColor}
                      stroke={colors.surface}
                      strokeWidth={1.6}
                    />
                  ) : null}
                  {previousCoords[activeIndex] ? (
                    <Circle
                      cx={previousCoords[activeIndex].x}
                      cy={previousCoords[activeIndex].y}
                      r={4}
                      fill={previousColor}
                      stroke={colors.surface}
                      strokeWidth={1.6}
                    />
                  ) : null}
                  {currentCoords[activeIndex] ? (
                    <Circle
                      cx={currentCoords[activeIndex].x}
                      cy={currentCoords[activeIndex].y}
                      r={4.8}
                      fill={currentColor}
                      stroke={colors.surface}
                      strokeWidth={2}
                    />
                  ) : null}
                </Svg>
              ) : null}

              {/* Y-Axis Labels */}
              <View pointerEvents="none" style={[styles.yAxisColumn, { width: yAxisWidth - 7 }]}>
                {scale.ticks.map((tick) => {
                  const y = toY(tick);
                  return (
                    <Text
                      key={`yl-${tick}`}
                      numberOfLines={1}
                      style={[
                        styles.yTickLabel,
                        { color: colors.textTertiary, top: y - 7 },
                      ]}
                    >
                      {formatAxisTick(tick, currencyCode, hideBalances)}
                    </Text>
                  );
                })}
              </View>
            </>
          ) : null}
        </View>
      </GestureDetector>

      {/* X-Axis Labels */}
      <View style={[styles.xAxisRow, { paddingLeft: yAxisWidth, paddingRight: padRight }]}>
        {xTickIndices.map((idx) => (
          <Text
            key={`x-${idx}`}
            numberOfLines={1}
            style={[styles.xTickLabel, { color: colors.textTertiary }]}
          >
            {data.points[idx]?.label ?? ''}
          </Text>
        ))}
      </View>

      {/* Organized 3-Column Legend Strip with Live Values */}
      <View
        style={[
          styles.legendCard,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor: colors.hairline,
          },
        ]}
      >
        {[
          { key: 'current', label: 'Current', color: currentColor, value: legendCurrentVal },
          { key: 'previous', label: 'Previous', color: previousColor, value: legendPreviousVal },
          { key: 'lastYear', label: 'Last year', color: lastYearColor, value: legendLastYearVal },
        ].map((item, idx) => (
          <React.Fragment key={item.key}>
            {idx > 0 ? (
              <View style={[styles.legendDivider, { backgroundColor: colors.hairline }]} />
            ) : null}
            <View style={styles.legendCol}>
              <View style={styles.legendHead}>
                <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                <Text style={[styles.legendLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </View>
              <Text style={[styles.legendVal, { color: colors.textPrimary }]} numberOfLines={1}>
                {formatAmount(item.value, true)}
              </Text>
            </View>
          </React.Fragment>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  segmentTrack: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    marginBottom: SPACING.md,
  },
  slidingPill: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: RADII.pill,
  },
  segmentPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADII.pill,
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  segmentLabelActive: {
    fontWeight: '700',
  },
  headerStrip: {
    minHeight: 42,
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  summaryLeft: {
    gap: 2,
    flexShrink: 1,
  },
  periodBanner: {
    fontSize: 11,
    letterSpacing: 0.85,
    fontWeight: '700',
  },
  summaryPrimaryValue: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    ...TABULAR_NUMS,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  deltaText: {
    fontSize: 11.5,
    fontWeight: '700',
    ...TABULAR_NUMS,
  },
  scrubPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 7,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  scrubDate: {
    fontSize: 12,
    fontWeight: '700',
  },
  scrubValues: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  scrubChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  scrubDot: {
    width: 7,
    height: 7,
    borderRadius: 2,
  },
  scrubVal: {
    fontSize: 11.5,
    fontWeight: '700',
    ...TABULAR_NUMS,
  },
  chartWrap: {
    width: '100%',
    position: 'relative',
  },
  revealClip: {
    position: 'absolute',
    left: 0,
    top: 0,
    overflow: 'hidden',
  },
  scrubCrosshair: {
    position: 'absolute',
    left: 0,
    width: 1.25,
    opacity: 0.7,
  },
  endpointAnchor: {
    position: 'absolute',
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  endpointDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.8,
  },
  yAxisColumn: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  yTickLabel: {
    position: 'absolute',
    right: 0,
    fontSize: 10.5,
    lineHeight: 14,
    textAlign: 'right',
    ...TABULAR_NUMS,
  },
  xAxisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  xTickLabel: {
    fontSize: 10.5,
    ...TABULAR_NUMS,
  },
  legendCard: {
    marginTop: SPACING.sm + 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
  },
  legendCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
  },
  legendHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 2.5,
  },
  legendLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  legendVal: {
    fontSize: 13,
    fontWeight: '700',
    ...TABULAR_NUMS,
  },
});
