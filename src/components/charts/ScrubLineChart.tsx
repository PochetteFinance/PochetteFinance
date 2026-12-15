import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { Text } from '@/components/Typography';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import type { TimeSeriesPoint } from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney, formatPercentage } from '@/utils/money';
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
  emptyLabel?: string;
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
  emptyLabel = 'No trend data for this period',
  onActivePointChange,
}: ScrubLineChartProps) {
  const { colors, isDark } = useTheme();
  const gradientId = useId().replace(/:/g, '');
  const strokeColor = lineColor ?? colors.chartPrimary;

  const [chartWidth, setChartWidth] = useState(280);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const lastIndexRef = useRef<number | null>(null);
  const containerRef = useRef<React.ComponentRef<typeof View>>(null);
  const originXRef = useRef<number>(0);

  const dataSignature = useMemo(
    () =>
      data.length === 0
        ? 'empty'
        : `${data.length}:${data[0].key}:${data[data.length - 1].key}:${data[data.length - 1].valueMinor}`,
    [data],
  );
  const reveal = useChartReveal(dataSignature, { duration: 640 });
  const clipRevealStyle = useAnimatedStyle(() => ({
    width: `${Math.max(0.01, reveal.value) * 100}%`,
    opacity: Math.min(1, reveal.value * 1.6),
    overflow: 'hidden',
  }));

  const padH = compact ? 8 : 10;
  const padTop = compact ? 10 : 16;
  const padBottom = compact ? 8 : 24;
  const plotW = Math.max(1, chartWidth - padH * 2);
  const plotH = Math.max(1, height - padTop - padBottom);

  const { coords, minVal, maxVal, linePath, areaPath } = useMemo(() => {
    if (data.length === 0) {
      return { coords: [] as Coord[], minVal: 0, maxVal: 0, linePath: '', areaPath: '' };
    }

    let min = data[0].valueMinor;
    let max = data[0].valueMinor;
    for (const pt of data) {
      if (pt.valueMinor < min) min = pt.valueMinor;
      if (pt.valueMinor > max) max = pt.valueMinor;
    }

    const rawSpan = max - min;
    // Add subtle vertical headroom so peaks and troughs never clip against edges
    const domainPad = rawSpan > 0 ? rawSpan * 0.1 : 0;
    const domainMin = min - domainPad;
    const domainSpan = rawSpan + domainPad * 2;

    const computed: Coord[] = data.map((pt, idx) => {
      const x =
        data.length === 1
          ? padH + plotW / 2
          : padH + (idx / (data.length - 1)) * plotW;
      const ratio = domainSpan === 0 ? 0.5 : (pt.valueMinor - domainMin) / domainSpan;
      const y = padTop + (1 - ratio) * plotH;
      return { x, y };
    });

    const path = buildSmoothPath(computed, padTop, padTop + plotH);
    const baselineY = padTop + plotH;
    const area =
      computed.length >= 2
        ? `${path} L ${computed[computed.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${computed[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`
        : '';

    return { coords: computed, minVal: min, maxVal: max, linePath: path, areaPath: area };
  }, [data, padH, padTop, plotW, plotH]);

  const updateIndexFromLocalX = useCallback(
    (localX: number) => {
      if (data.length === 0) return;
      const clamped = Math.max(padH, Math.min(padH + plotW, localX));
      const ratio = data.length === 1 ? 0 : (clamped - padH) / plotW;
      const idx = Math.max(0, Math.min(data.length - 1, Math.round(ratio * (data.length - 1))));
      if (idx !== lastIndexRef.current) {
        lastIndexRef.current = idx;
        setActiveIndex(idx);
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
            { color: onDarkSurface ? 'rgba(255, 255, 255, 0.56)' : colors.textTertiary },
          ]}
        >
          {emptyLabel}
        </Text>
      </View>
    );
  }

  const activePoint = activeIndex !== null ? data[activeIndex] : null;
  const activeCoord = activeIndex !== null ? coords[activeIndex] : null;
  const firstPoint = data[0];
  const latestPoint = data[data.length - 1];
  const latestCoord = coords[coords.length - 1] ?? null;
  const displayPoint = activePoint ?? latestPoint;

  const periodDeltaMinor = latestPoint.valueMinor - firstPoint.valueMinor;
  const periodDeltaPct =
    firstPoint.valueMinor !== 0
      ? (periodDeltaMinor / Math.abs(firstPoint.valueMinor)) * 100
      : null;

  const firstLabel = data[0]?.label ?? '';
  const midLabel = data.length >= 3 ? data[Math.floor(data.length / 2)]?.label ?? '' : '';
  const lastLabel = data.length >= 2 ? data[data.length - 1]?.label ?? '' : '';

  const gridLines = showGrid ? [0, 0.5, 1] : compact && onDarkSurface ? [0, 1] : [];

  const compactDeltaColor =
    periodDeltaMinor > 0
      ? onDarkSurface
        ? '#34D399'
        : colors.income
      : periodDeltaMinor < 0
        ? onDarkSurface
          ? '#F87171'
          : colors.expense
        : onDarkSurface
          ? 'rgba(255, 255, 255, 0.56)'
          : colors.textTertiary;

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
      ) : showHeaderReadout && compact ? (
        <View style={styles.compactHeaderRow}>
          {activePoint ? (
            <View style={styles.compactActiveGroup}>
              <View style={[styles.compactDot, { backgroundColor: strokeColor }]} />
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: onDarkSurface ? 'rgba(255, 255, 255, 0.68)' : colors.textSecondary },
                ]}
                numberOfLines={1}
              >
                {activePoint.label}
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.amountSm,
                  TABULAR_NUMS,
                  { color: onDarkSurface ? '#FAFAFA' : colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {formatMoney(activePoint.valueMinor, currencyCode, { masked: hideBalances })}
              </Text>
            </View>
          ) : (
            <View style={styles.compactActiveGroup}>
              <View style={[styles.compactDot, { backgroundColor: compactDeltaColor }]} />
              <Text
                style={[styles.compactDeltaText, TABULAR_NUMS, { color: compactDeltaColor }]}
                numberOfLines={1}
              >
                {periodDeltaMinor === 0
                  ? 'No change'
                  : hideBalances
                    ? periodDeltaPct !== null
                      ? formatPercentage(periodDeltaPct, 1, true)
                      : '••'
                    : `${formatMoney(periodDeltaMinor, currencyCode, {
                        compact: true,
                        showSign: true,
                      })}${
                        periodDeltaPct !== null
                          ? ` (${formatPercentage(periodDeltaPct, 1, true)})`
                          : ''
                      }`}
              </Text>
            </View>
          )}

          {firstLabel && lastLabel && firstLabel !== lastLabel ? (
            <Text
              style={[
                styles.compactRangeText,
                { color: onDarkSurface ? 'rgba(255, 255, 255, 0.44)' : colors.textTertiary },
              ]}
              numberOfLines={1}
            >
              {firstLabel} – {lastLabel}
            </Text>
          ) : null}
        </View>
      ) : null}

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
        <Animated.View style={clipRevealStyle}>
          <Svg width={chartWidth} height={height}>
          <Defs>
            <LinearGradient id={`area_${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <Stop
                offset="0%"
                stopColor={strokeColor}
                stopOpacity={onDarkSurface ? 0.28 : isDark ? 0.22 : 0.14}
              />
              <Stop
                offset="58%"
                stopColor={strokeColor}
                stopOpacity={onDarkSurface ? 0.07 : isDark ? 0.05 : 0.03}
              />
              <Stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
            </LinearGradient>
          </Defs>

          {gridLines.map((ratio) => {
            const y = padTop + ratio * plotH;
            return (
              <Line
                key={String(ratio)}
                x1={padH}
                y1={y}
                x2={padH + plotW}
                y2={y}
                stroke={onDarkSurface ? 'rgba(255, 255, 255, 0.07)' : colors.chartGrid}
                strokeWidth={1}
                strokeDasharray="3 4"
              />
            );
          })}

          {showArea && areaPath ? (
            <Path d={areaPath} fill={`url(#area_${gradientId})`} />
          ) : null}

          {linePath && onDarkSurface ? (
            <Path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={0.22}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {linePath ? (
            <Path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {!activeCoord && latestCoord && (coords.length === 1 || onDarkSurface) ? (
            <>
              <Circle
                cx={latestCoord.x}
                cy={latestCoord.y}
                r={6.5}
                fill={strokeColor}
                fillOpacity={0.22}
              />
              <Circle
                cx={latestCoord.x}
                cy={latestCoord.y}
                r={3.25}
                fill={strokeColor}
                stroke={onDarkSurface ? '#0A0B0E' : colors.surface}
                strokeWidth={1.75}
              />
            </>
          ) : null}

          {activeCoord ? (
            <>
              <Line
                x1={activeCoord.x}
                y1={padTop}
                x2={activeCoord.x}
                y2={padTop + plotH}
                stroke={onDarkSurface ? 'rgba(255, 255, 255, 0.28)' : colors.borderStrong}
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
                stroke={onDarkSurface ? '#0E0F12' : colors.surface}
                strokeWidth={2}
              />
            </>
          ) : null}
          </Svg>
        </Animated.View>
      </View>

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
  compactHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    minHeight: 22,
    marginBottom: 4,
    paddingHorizontal: 2,
  },
  compactActiveGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  compactDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  compactDeltaText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  compactRangeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    flexShrink: 0,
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
  svgContainer: {
    width: '100%',
    justifyContent: 'center',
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
