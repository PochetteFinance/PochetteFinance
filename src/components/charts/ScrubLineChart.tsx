import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Text } from '@/components/Typography';
import { useTabSwipeGesture } from '@/components/ui/NativeTabSwipeWrapper';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Mask,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import type { TimeSeriesPoint } from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney } from '@/utils/money';
import { useChartReveal } from './useChartReveal';

export interface ScrubLineChartProps {
  data: readonly TimeSeriesPoint[];
  currencyCode: string;
  height?: number;
  lineColor?: string;
  showArea?: boolean;
  showGrid?: boolean;
  showHeaderReadout?: boolean;
  compact?: boolean;
  hideBalances?: boolean;
  onDarkSurface?: boolean;
  onLightSurface?: boolean;
  /** Smoothly fades the line and area fill in at the left edge and out at the right edge */
  fadeEdges?: boolean;
  /** Duration in ms for the left-to-right clip reveal animation (default 480) */
  revealDuration?: number;
  /** Optional key controlling when the reveal animation replays (prevents live-refresh re-reveals) */
  revealKey?: string | number;
  emptyLabel?: string;
  /** Optional horizontal reference line (e.g., user's average entry/buy price) */
  referenceLine?: {
    valueMinor: number;
    label: string;
    color?: string;
  } | null;
  onActivePointChange?: (point: TimeSeriesPoint | null, index: number | null) => void;
}

interface Coord {
  x: number;
  y: number;
}

/**
 * Generates a smooth Catmull-Rom cubic Bezier SVG path with per-segment vertical
 * clamping so curves never overshoot above peaks or dip below baseline.
 */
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

export function ScrubLineChart({
  data,
  currencyCode,
  height = 176,
  lineColor,
  showArea = true,
  showGrid = true,
  showHeaderReadout = true,
  compact = false,
  hideBalances = false,
  onDarkSurface = false,
  onLightSurface = false,
  fadeEdges = false,
  revealDuration = 480,
  revealKey,
  emptyLabel = 'No trend data for this period',
  referenceLine = null,
  onActivePointChange,
}: ScrubLineChartProps) {
  const { colors, isDark, reducedMotion } = useTheme();
  const tabSwipeGesture = useTabSwipeGesture();
  const scrubBlockGesture = useMemo(() => {
    const horizontalLock = Gesture.Pan()
      .enabled(data.length > 0 && Boolean(tabSwipeGesture))
      .activeOffsetX([-3, 3])
      .failOffsetY([-24, 24])
      .cancelsTouchesInView(false);
    if (tabSwipeGesture) {
      horizontalLock.blocksExternalGesture(tabSwipeGesture);
    }
    return horizontalLock;
  }, [data.length, tabSwipeGesture]);
  const gradientId = useId().replace(/:/g, '');
  const strokeColor = lineColor ?? colors.chartPrimary;

  const [chartWidth, setChartWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [cachedCompactPoint, setCachedCompactPoint] = useState<TimeSeriesPoint | null>(null);
  const lastIndexRef = useRef<number | null>(null);
  const containerRef = useRef<React.ComponentRef<typeof View>>(null);
  const originXRef = useRef<number>(0);

  const compactPillProgress = useSharedValue(0);
  const isCompactActive = compact && activeIndex !== null && Boolean(data[activeIndex]);

  useEffect(() => {
    if (!compact) return;
    if (reducedMotion) {
      compactPillProgress.value = isCompactActive ? 1 : 0;
      return;
    }
    compactPillProgress.value = withTiming(isCompactActive ? 1 : 0, {
      duration: isCompactActive ? 220 : 190,
      easing: Easing.out(Easing.cubic),
    });
  }, [compact, isCompactActive, reducedMotion, compactPillProgress]);

  const compactPillAnimStyle = useAnimatedStyle(() => ({
    height: interpolate(compactPillProgress.value, [0, 1], [0, 34]),
    marginBottom: interpolate(compactPillProgress.value, [0, 1], [0, 4]),
    opacity: interpolate(compactPillProgress.value, [0, 0.3, 1], [0, 0.45, 1]),
    transform: [
      { translateY: interpolate(compactPillProgress.value, [0, 1], [-6, 0]) },
      { scale: interpolate(compactPillProgress.value, [0, 1], [0.96, 1]) },
    ],
    overflow: 'hidden',
  }));

  const hasMeasured = chartWidth > 0;
  const dataSignature = useMemo(() => {
    if (data.length === 0) return 'empty';
    if (revealKey !== undefined) return `key:${revealKey}`;
    return `${data.length}:${data[0].key}:${data[data.length - 1].key}:${data[data.length - 1].valueMinor}`;
  }, [data, revealKey]);
  const reveal = useChartReveal(dataSignature, {
    duration: revealDuration,
    enabled: hasMeasured,
  });
  const clipOuterStyle = useAnimatedStyle(() => {
    const shift = (1 - reveal.value) * chartWidth;
    return {
      width: chartWidth,
      height,
      overflow: 'hidden',
      opacity: interpolate(reveal.value, [0, 0.18, 1], [0, 1, 1]),
      transform: [{ translateX: -shift }],
    };
  }, [chartWidth, height]);
  const clipInnerStyle = useAnimatedStyle(() => {
    const shift = (1 - reveal.value) * chartWidth;
    return {
      width: chartWidth,
      height,
      transform: [{ translateX: shift }],
    };
  }, [chartWidth, height]);

  const padH = compact ? 6 : 10;
  const padTop = compact ? 10 : 16;
  const padBottom = compact ? 10 : 24;
  const plotW = Math.max(1, chartWidth - padH * 2);
  const plotH = Math.max(1, height - padTop - padBottom);

  const { coords, minVal, maxVal, linePath, areaPath, referenceY } = useMemo(() => {
    if (data.length === 0) {
      return {
        coords: [] as Coord[],
        minVal: 0,
        maxVal: 0,
        linePath: '',
        areaPath: '',
        referenceY: null as number | null,
      };
    }

    let min = data[0].valueMinor;
    let max = data[0].valueMinor;
    for (const pt of data) {
      if (pt.valueMinor < min) min = pt.valueMinor;
      if (pt.valueMinor > max) max = pt.valueMinor;
    }
    if (referenceLine && Number.isFinite(referenceLine.valueMinor)) {
      if (referenceLine.valueMinor < min) min = referenceLine.valueMinor;
      if (referenceLine.valueMinor > max) max = referenceLine.valueMinor;
    }

    const span = max - min;
    const computed: Coord[] = data.map((pt, idx) => {
      const x =
        data.length === 1
          ? padH + plotW / 2
          : padH + (idx / (data.length - 1)) * plotW;
      const ratio = span === 0 ? 0.5 : (pt.valueMinor - min) / span;
      const y = padTop + (1 - ratio) * plotH;
      return { x, y };
    });

    const refY =
      referenceLine && Number.isFinite(referenceLine.valueMinor)
        ? padTop + (1 - (span === 0 ? 0.5 : (referenceLine.valueMinor - min) / span)) * plotH
        : null;

    const path = buildSmoothPath(computed, padTop, padTop + plotH);
    const baselineY = padTop + plotH;
    const area =
      computed.length >= 2
        ? `${path} L ${computed[computed.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${computed[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`
        : '';

    return {
      coords: computed,
      minVal: min,
      maxVal: max,
      linePath: path,
      areaPath: area,
      referenceY: refY,
    };
  }, [data, padH, padTop, plotW, plotH, referenceLine]);

  const updateIndexFromLocalX = useCallback(
    (localX: number) => {
      if (data.length === 0) return;
      const clamped = Math.max(padH, Math.min(padH + plotW, localX));
      const ratio = data.length === 1 ? 0 : (clamped - padH) / plotW;
      const idx = Math.max(0, Math.min(data.length - 1, Math.round(ratio * (data.length - 1))));
      if (idx !== lastIndexRef.current) {
        lastIndexRef.current = idx;
        setActiveIndex(idx);
        setCachedCompactPoint(data[idx]);
        haptics.selection();
        onActivePointChange?.(data[idx], idx);
      }
    },
    [data, padH, plotW, onActivePointChange],
  );

  const clearActive = useCallback(() => {
    lastIndexRef.current = null;
    setActiveIndex(null);
    onActivePointChange?.(null, null);
  }, [onActivePointChange]);

  const measureOrigin = useCallback(() => {
    containerRef.current?.measureInWindow((x) => {
      if (Number.isFinite(x)) {
        originXRef.current = x;
      }
    });
  }, []);

  const handleResponderGrant = useCallback(
    (evt: GestureResponderEvent) => {
      measureOrigin();
      const lx = evt.nativeEvent.locationX;
      if (Number.isFinite(lx)) {
        updateIndexFromLocalX(lx);
      }
    },
    [measureOrigin, updateIndexFromLocalX],
  );

  const handleResponderMove = useCallback(
    (evt: GestureResponderEvent) => {
      if (originXRef.current > 0 && Number.isFinite(evt.nativeEvent.pageX)) {
        updateIndexFromLocalX(evt.nativeEvent.pageX - originXRef.current);
      } else if (Number.isFinite(evt.nativeEvent.locationX)) {
        updateIndexFromLocalX(evt.nativeEvent.locationX);
      }
    },
    [updateIndexFromLocalX],
  );

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - chartWidth) > 1) {
      setChartWidth(w);
    }
    measureOrigin();
  };

  if (data.length === 0) {
    return (
      <View style={[styles.emptyWrap, { height }]}>
        <Text
          style={[
            TYPOGRAPHY.caption,
            {
              color: onDarkSurface
                ? 'rgba(255, 255, 255, 0.56)'
                : onLightSurface
                  ? 'rgba(18, 20, 25, 0.58)'
                  : colors.textTertiary,
            },
          ]}
        >
          {emptyLabel}
        </Text>
      </View>
    );
  }

  const activePoint = activeIndex !== null ? data[activeIndex] : null;
  const activeCoord = activeIndex !== null ? coords[activeIndex] : null;
  const latestPoint = data[data.length - 1];
  const displayPoint = activePoint ?? latestPoint;

  const firstLabel = data[0]?.label ?? '';
  const midLabel = data.length >= 3 ? data[Math.floor(data.length / 2)]?.label ?? '' : '';
  const lastLabel = data.length >= 2 ? data[data.length - 1]?.label ?? '' : '';

  const gridLines = showGrid && !compact ? [0, 0.5, 1] : [];

  return (
    <View
      style={styles.wrapper}
      accessible
      accessibilityLabel={`Trend chart with ${data.length} points. Latest ${latestPoint.label}: ${formatMoney(latestPoint.valueMinor, currencyCode, { masked: hideBalances })}.`}
    >
      {showHeaderReadout && !compact ? (
        <View style={styles.readoutRow}>
          <View
            style={[
              styles.readoutPill,
              {
                backgroundColor: activePoint ? colors.accentSoft : colors.surfaceSubtle,
                borderColor: activePoint ? strokeColor : colors.hairline,
              },
            ]}
          >
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              {displayPoint.label}
            </Text>
            <Text
              style={[
                TYPOGRAPHY.amountSm,
                TABULAR_NUMS,
                { color: activePoint ? colors.textPrimary : colors.textPrimary },
              ]}
            >
              {formatMoney(displayPoint.valueMinor, currencyCode, { masked: hideBalances })}
            </Text>
          </View>

          {!hideBalances ? (
            <View style={styles.rangeLabels}>
              <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                {formatMoney(minVal, currencyCode, { compact: true })} –{' '}
                {formatMoney(maxVal, currencyCode, { compact: true })}
              </Text>
            </View>
          ) : null}
        </View>
      ) : compact ? (
        <Animated.View style={[styles.compactPillWrap, compactPillAnimStyle]}>
          {(() => {
            const pillPoint = activePoint ?? cachedCompactPoint;
            if (!pillPoint) return null;
            return (
              <View
                style={[
                  styles.readoutPill,
                  {
                    backgroundColor: onDarkSurface
                      ? 'rgba(18, 19, 24, 0.9)'
                      : onLightSurface
                        ? 'rgba(255, 255, 255, 0.88)'
                        : colors.surfaceElevated,
                    borderColor: onDarkSurface
                      ? 'rgba(255, 255, 255, 0.2)'
                      : onLightSurface
                        ? 'rgba(18, 20, 25, 0.16)'
                        : colors.borderStrong,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: onDarkSurface
                        ? 'rgba(255, 255, 255, 0.72)'
                        : onLightSurface
                          ? 'rgba(18, 20, 25, 0.68)'
                          : colors.textSecondary,
                    },
                  ]}
                >
                  {pillPoint.label}
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.amountSm,
                    TABULAR_NUMS,
                    {
                      color: onDarkSurface
                        ? '#FAFAFA'
                        : onLightSurface
                          ? '#121419'
                          : colors.textPrimary,
                    },
                  ]}
                >
                  {formatMoney(pillPoint.valueMinor, currencyCode, { masked: hideBalances })}
                </Text>
              </View>
            );
          })()}
        </Animated.View>
      ) : null}

      <GestureDetector gesture={scrubBlockGesture}>
        <View
          ref={containerRef}
          style={[styles.svgContainer, { height }]}
          onLayout={handleLayout}
          onStartShouldSetResponder={() => data.length > 0}
          onMoveShouldSetResponder={() => data.length > 0}
          onResponderGrant={handleResponderGrant}
          onResponderMove={handleResponderMove}
          onResponderRelease={clearActive}
          onResponderTerminate={clearActive}
        >
        {hasMeasured ? (
          <>
            {gridLines.length > 0 ? (
              <Svg
                width={chartWidth}
                height={height}
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              >
                {gridLines.map((ratio) => {
                  const y = padTop + ratio * plotH;
                  return (
                    <Line
                      key={String(ratio)}
                      x1={padH}
                      y1={y}
                      x2={padH + plotW}
                      y2={y}
                      stroke={colors.chartGrid}
                      strokeWidth={1}
                      strokeDasharray="3 4"
                    />
                  );
                })}
              </Svg>
            ) : null}
            <Animated.View style={clipOuterStyle}>
              <Animated.View style={clipInnerStyle}>
                <Svg width={chartWidth} height={height}>
          <Defs>
            <LinearGradient id={`area_${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <Stop
                offset="0%"
                stopColor={strokeColor}
                stopOpacity={onDarkSurface || isDark ? 0.26 : 0.15}
              />
              <Stop
                offset="60%"
                stopColor={strokeColor}
                stopOpacity={onDarkSurface || isDark ? 0.06 : 0.03}
              />
              <Stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
            </LinearGradient>

            {fadeEdges ? (
              <>
                <LinearGradient
                  id={`stroke_${gradientId}`}
                  gradientUnits="userSpaceOnUse"
                  x1={padH}
                  y1={0}
                  x2={padH + plotW}
                  y2={0}
                >
                  <Stop offset="0%" stopColor={strokeColor} stopOpacity={0} />
                  <Stop offset="11%" stopColor={strokeColor} stopOpacity={0.9} />
                  <Stop offset="20%" stopColor={strokeColor} stopOpacity={1} />
                  <Stop offset="80%" stopColor={strokeColor} stopOpacity={1} />
                  <Stop offset="89%" stopColor={strokeColor} stopOpacity={0.9} />
                  <Stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
                </LinearGradient>

                <LinearGradient
                  id={`maskGrad_${gradientId}`}
                  gradientUnits="userSpaceOnUse"
                  x1={padH}
                  y1={0}
                  x2={padH + plotW}
                  y2={0}
                >
                  <Stop offset="0%" stopColor="#000000" stopOpacity={1} />
                  <Stop offset="14%" stopColor="#FFFFFF" stopOpacity={1} />
                  <Stop offset="86%" stopColor="#FFFFFF" stopOpacity={1} />
                  <Stop offset="100%" stopColor="#000000" stopOpacity={1} />
                </LinearGradient>

                <Mask
                  id={`edgeMask_${gradientId}`}
                  maskUnits="userSpaceOnUse"
                  x={0}
                  y={0}
                  width={chartWidth}
                  height={height}
                >
                  <Rect
                    x={0}
                    y={0}
                    width={chartWidth}
                    height={height}
                    fill={`url(#maskGrad_${gradientId})`}
                  />
                </Mask>
              </>
            ) : null}
          </Defs>

          {showArea && areaPath ? (
            <Path
              d={areaPath}
              fill={`url(#area_${gradientId})`}
              mask={fadeEdges ? `url(#edgeMask_${gradientId})` : undefined}
            />
          ) : null}

          {referenceLine && referenceY !== null ? (
            <Line
              x1={padH}
              y1={referenceY}
              x2={padH + plotW}
              y2={referenceY}
              stroke={referenceLine.color ?? colors.accent}
              strokeWidth={1.5}
              strokeDasharray="5 4"
              strokeOpacity={0.9}
            />
          ) : null}

          {linePath ? (
            <Path
              d={linePath}
              fill="none"
              stroke={fadeEdges && onDarkSurface ? `url(#stroke_${gradientId})` : strokeColor}
              strokeOpacity={fadeEdges && onDarkSurface ? 0.22 : isDark ? 0.18 : 0.11}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {linePath ? (
            <Path
              d={linePath}
              fill="none"
              stroke={fadeEdges ? `url(#stroke_${gradientId})` : strokeColor}
              strokeWidth={compact ? 2.2 : 2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {coords.length === 1 ? (
            <Circle
              cx={coords[0].x}
              cy={coords[0].y}
              r={4}
              fill={strokeColor}
            />
          ) : null}

          {activeCoord ? (
            <>
              <Line
                x1={activeCoord.x}
                y1={padTop}
                x2={activeCoord.x}
                y2={padTop + plotH}
                stroke={
                  onDarkSurface
                    ? 'rgba(255, 255, 255, 0.28)'
                    : onLightSurface
                      ? 'rgba(18, 20, 25, 0.28)'
                      : colors.borderStrong
                }
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <Circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r={7}
                fill={strokeColor}
                fillOpacity={0.22}
              />
              <Circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r={4}
                fill={strokeColor}
                stroke={onDarkSurface ? '#0E0F12' : onLightSurface ? '#FFFFFF' : colors.surface}
                strokeWidth={2}
              />
            </>
          ) : null}
          </Svg>
              </Animated.View>
            </Animated.View>
          </>
        ) : null}
        {referenceLine && referenceY !== null && !hideBalances ? (
          <View
            pointerEvents="none"
            style={[
              styles.refTag,
              {
                top: Math.max(4, Math.min(height - 24, referenceY - 11)),
                right: padH,
                backgroundColor: colors.surfaceElevated,
                borderColor: referenceLine.color ?? colors.accent,
              },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                TABULAR_NUMS,
                {
                  color: referenceLine.color ?? colors.accent,
                  fontWeight: '700',
                  fontSize: 10,
                },
              ]}
            >
              {referenceLine.label}
            </Text>
          </View>
        ) : null}
        </View>
      </GestureDetector>

      {!compact ? (
        <View style={styles.axisRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
            {firstLabel}
          </Text>
          {midLabel ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
              {midLabel}
            </Text>
          ) : null}
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
            {lastLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
    minHeight: 30,
  },
  compactPillWrap: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  readoutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rangeLabels: {
    alignItems: 'flex-end',
  },
  refTag: {
    position: 'absolute',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.xs,
    borderWidth: 1,
  },
  svgContainer: {
    width: '100%',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    paddingHorizontal: 2,
  },
  emptyWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
