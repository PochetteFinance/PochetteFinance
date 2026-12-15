import React, { useId, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import Svg, {
  Defs,
  Line,
  LinearGradient as SvgGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { SegmentedControl, type SegmentOption } from '@/components/ui/Primitives';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import type {
  MonthlyComparisonMetric,
  MonthlyComparisonPoint,
  YearlyMonthlyComparison,
} from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney, formatPercentage } from '@/utils/money';
import { useChartReveal } from './useChartReveal';

export interface MonthlyComparisonChartProps {
  data: YearlyMonthlyComparison;
  currencyCode: string;
  height?: number;
  hideBalances?: boolean;
  /** Optional initial month index (0..11) to highlight, e.g. currently selected period month */
  initialMonthIndex?: number;
  /** Controlled or initial metric selection */
  metric?: MonthlyComparisonMetric;
  onMetricChange?: (metric: MonthlyComparisonMetric) => void;
  onSelectMonth?: (point: MonthlyComparisonPoint) => void;
}

const METRIC_OPTIONS: readonly SegmentOption<MonthlyComparisonMetric>[] = [
  { value: 'expense', label: 'Expenses' },
  { value: 'savings', label: 'Savings' },
  { value: 'income', label: 'Income' },
];

function getMetricValue(point: MonthlyComparisonPoint, metric: MonthlyComparisonMetric): number {
  if (metric === 'income') return point.incomeMinor;
  if (metric === 'savings') return point.savingsMinor;
  return point.expenseMinor;
}

function getMetricDelta(
  point: MonthlyComparisonPoint,
  metric: MonthlyComparisonMetric,
): { deltaMinor: number | null; deltaPct: number | null } {
  if (metric === 'income') {
    return { deltaMinor: point.incomeDeltaMinor, deltaPct: point.incomeDeltaPct };
  }
  if (metric === 'savings') {
    return { deltaMinor: point.savingsDeltaMinor, deltaPct: point.savingsDeltaPct };
  }
  return { deltaMinor: point.expenseDeltaMinor, deltaPct: point.expenseDeltaPct };
}

function resolveDefaultMonthIndex(
  months: readonly MonthlyComparisonPoint[],
  preferred?: number,
): number {
  if (preferred !== undefined && preferred >= 0 && preferred < months.length) {
    return preferred;
  }
  for (let i = months.length - 1; i >= 0; i--) {
    const m = months[i];
    if (!m.isFuture && (m.expenseMinor !== 0 || m.incomeMinor !== 0)) {
      return i;
    }
  }
  for (let i = months.length - 1; i >= 0; i--) {
    if (!months[i].isFuture) return i;
  }
  return 0;
}

/**
 * 12-month yearly comparison column chart with interactive Expenses / Savings / Income
 * switching, month-over-month delta readout, average benchmark line, and diverging
 * positive/negative bars for Savings.
 */
export function MonthlyComparisonChart({
  data,
  currencyCode,
  height = 188,
  hideBalances = false,
  initialMonthIndex,
  metric: controlledMetric,
  onMetricChange,
  onSelectMonth,
}: MonthlyComparisonChartProps) {
  const { colors, isDark } = useTheme();
  const uid = useId().replace(/:/g, '');

  const [internalMetric, setInternalMetric] = useState<MonthlyComparisonMetric>('expense');
  const metric = controlledMetric ?? internalMetric;

  const selectionKey = `${data.year}:${initialMonthIndex ?? 'auto'}`;
  const [selection, setSelection] = useState<{ key: string; index: number } | null>(null);
  const selectedIndex =
    selection && selection.key === selectionKey
      ? selection.index
      : resolveDefaultMonthIndex(data.months, initialMonthIndex);
  const [chartWidth, setChartWidth] = useState(300);

  const handleMetricChange = (next: MonthlyComparisonMetric) => {
    if (controlledMetric === undefined) {
      setInternalMetric(next);
    }
    onMetricChange?.(next);
  };

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - chartWidth) > 1) {
      setChartWidth(w);
    }
  };

  const stats = useMemo(() => {
    const values = data.months.map((m) => getMetricValue(m, metric));
    let totalMinor = 0;
    let maxVal = 0;
    let maxAbs = 0;
    let hasPositive = false;
    let hasNegative = false;
    let activeMonthCount = 0;
    let elapsedMonthCount = 0;
    let peakIndex = -1;
    let peakValue = -Infinity;

    for (let i = 0; i < data.months.length; i++) {
      const m = data.months[i];
      const v = values[i];
      totalMinor += v;
      if (v > 0) hasPositive = true;
      if (v < 0) hasNegative = true;
      if (v > maxVal) maxVal = v;
      const abs = Math.abs(v);
      if (abs > maxAbs) maxAbs = abs;

      if (!m.isFuture) elapsedMonthCount += 1;
      if (m.expenseMinor !== 0 || m.incomeMinor !== 0) {
        activeMonthCount += 1;
        if (v > peakValue) {
          peakValue = v;
          peakIndex = i;
        }
      }
    }

    const avgDivisor = activeMonthCount > 0 ? activeMonthCount : Math.max(1, elapsedMonthCount);
    const averageMinor = Math.round(totalMinor / avgDivisor);

    return {
      values,
      totalMinor,
      averageMinor,
      maxVal,
      maxAbs,
      hasPositive,
      hasNegative,
      peakIndex,
      peakPoint: peakIndex >= 0 ? data.months[peakIndex] : null,
      peakValue: peakIndex >= 0 ? peakValue : 0,
      hasMetricData: maxAbs > 0,
    };
  }, [data.months, metric]);

  const reveal = useChartReveal(`${data.year}:${metric}:${stats.totalMinor}:${stats.maxAbs}`, {
    duration: 500,
  });

  const barsAnimStyle = useAnimatedStyle(
    () => ({
      opacity: Math.min(1, reveal.value * 1.45),
      transform: [
        { translateY: interpolate(reveal.value, [0, 1], [metric === 'savings' ? 0 : height * 0.28, 0]) },
        { scaleY: interpolate(reveal.value, [0, 1], [0.08, 1]) },
      ],
    }),
    [height, metric],
  );

  const safeIndex = Math.max(0, Math.min(data.months.length - 1, selectedIndex));
  const activePoint = data.months[safeIndex];
  const activeValue = activePoint ? getMetricValue(activePoint, metric) : 0;
  const activeDelta = activePoint
    ? getMetricDelta(activePoint, metric)
    : { deltaMinor: null, deltaPct: null };

  // Semantic colors for the active metric
  const metricColor =
    metric === 'income'
      ? colors.income
      : metric === 'expense'
        ? colors.expense
        : activeValue >= 0
          ? colors.income
          : colors.expense;

  // Delta badge tone: for expenses, a decrease is positive (green) and increase is negative (red).
  // For income & savings, an increase is positive (green) and decrease is negative (red).
  const deltaTone = useMemo(() => {
    const d = activeDelta.deltaMinor;
    if (d === null || d === 0) {
      return {
        fg: colors.textTertiary,
        bg: colors.surfaceSubtle,
        direction: 'flat' as const,
      };
    }
    const isGood = metric === 'expense' ? d < 0 : d > 0;
    return {
      fg: isGood ? colors.income : colors.expense,
      bg: isGood ? colors.incomeSoft : colors.expenseSoft,
      direction: d > 0 ? ('up' as const) : ('down' as const),
    };
  }, [activeDelta.deltaMinor, colors, metric]);

  // Layout geometry
  const padH = 4;
  const padTop = 14;
  const padBottom = 10;
  const plotW = Math.max(1, chartWidth - padH * 2);
  const plotH = Math.max(1, height - padTop - padBottom);
  const slotW = plotW / 12;
  const barW = Math.max(8, Math.min(22, slotW * 0.58));
  const useCompactLabels = chartWidth < 360;

  // Diverging baseline for Savings; bottom baseline for Expenses & Income
  const isDiverging = metric === 'savings';
  const zeroRatio = isDiverging
    ? stats.hasPositive && stats.hasNegative
      ? 0.54
      : stats.hasNegative
        ? 0.14
        : 0.86
    : 1;
  const zeroY = padTop + plotH * zeroRatio;
  const maxUpH = Math.max(8, zeroY - padTop);
  const maxDownH = Math.max(8, padTop + plotH - zeroY);

  // Average benchmark line Y coordinate
  const avgY = useMemo(() => {
    if (!stats.hasMetricData || stats.maxAbs === 0) return null;
    if (!isDiverging) {
      if (stats.averageMinor <= 0) return null;
      const clamped = Math.min(1, Math.max(0, stats.averageMinor / stats.maxAbs));
      return zeroY - clamped * maxUpH;
    }
    if (stats.averageMinor === 0) return null;
    if (stats.averageMinor > 0) {
      const clamped = Math.min(1, stats.averageMinor / stats.maxAbs);
      return zeroY - clamped * maxUpH;
    }
    const clamped = Math.min(1, Math.abs(stats.averageMinor) / stats.maxAbs);
    return zeroY + clamped * maxDownH;
  }, [isDiverging, maxDownH, maxUpH, stats.averageMinor, stats.hasMetricData, stats.maxAbs, zeroY]);

  const handleSelectCol = (idx: number) => {
    haptics.selection();
    setSelection({ key: selectionKey, index: idx });
    if (data.months[idx]) {
      onSelectMonth?.(data.months[idx]);
    }
  };

  const primaryGradId = `mc_pri_${uid}`;
  const surplusGradId = `mc_sur_${uid}`;
  const deficitGradId = `mc_def_${uid}`;

  const peakLabelTitle = metric === 'expense' ? 'Highest Month' : 'Best Month';

  return (
    <View
      style={styles.root}
      accessible
      accessibilityLabel={`Yearly monthly ${metric} comparison for ${data.year}. Selected ${activePoint?.fullLabel}: ${formatMoney(activeValue, currencyCode, { showSign: metric === 'savings', masked: hideBalances })}.`}
    >
      {/* Metric Switcher: Expenses | Savings | Income */}
      <SegmentedControl
        options={METRIC_OPTIONS}
        value={metric}
        onChange={handleMetricChange}
        size="sm"
      />

      {/* Selected Month Readout + MoM Difference Pill */}
      {activePoint ? (
        <View style={styles.readoutRow}>
          <View style={styles.readoutLeft}>
            <View style={styles.monthTitleRow}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                {activePoint.fullLabel} {data.year}
              </Text>
              {stats.peakIndex === safeIndex && stats.hasMetricData ? (
                <View style={[styles.peakTag, { backgroundColor: colors.accentSoft }]}>
                  <Text style={[styles.peakTagText, { color: colors.accent }]}>
                    {metric === 'expense' ? 'Peak' : 'Best'}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[
                TYPOGRAPHY.amountLg,
                TABULAR_NUMS,
                { color: metric === 'expense' ? colors.textPrimary : metricColor },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatMoney(activeValue, currencyCode, {
                showSign: metric === 'savings',
                masked: hideBalances,
              })}
            </Text>
          </View>

          {/* Month-over-Month Difference Badge */}
          <View style={styles.deltaCol}>
            <View style={[styles.deltaBadge, { backgroundColor: deltaTone.bg }]}>
              {deltaTone.direction === 'up' ? (
                <TrendingUp size={12} color={deltaTone.fg} strokeWidth={2.3} />
              ) : deltaTone.direction === 'down' ? (
                <TrendingDown size={12} color={deltaTone.fg} strokeWidth={2.3} />
              ) : (
                <Minus size={12} color={deltaTone.fg} strokeWidth={2.3} />
              )}
              <Text style={[styles.deltaValueText, TABULAR_NUMS, { color: deltaTone.fg }]} numberOfLines={1}>
                {activeDelta.deltaMinor === null
                  ? 'No prior data'
                  : hideBalances
                    ? activeDelta.deltaPct !== null
                      ? formatPercentage(activeDelta.deltaPct, 0, true)
                      : '••'
                    : `${formatMoney(activeDelta.deltaMinor, currencyCode, {
                        compact: true,
                        showSign: true,
                      })}${
                        activeDelta.deltaPct !== null
                          ? ` (${formatPercentage(activeDelta.deltaPct, 0, true)})`
                          : ''
                      }`}
              </Text>
            </View>
            <Text style={[styles.deltaSubLabel, { color: colors.textTertiary }]} numberOfLines={1}>
              vs {activePoint.previousMonthLabel}
            </Text>
          </View>
        </View>
      ) : null}

      {/* 12-Month SVG Bar Chart */}
      <View style={[styles.chartArea, { height }]} onLayout={handleLayout}>
        <Animated.View style={barsAnimStyle}>
          <Svg width={chartWidth} height={height}>
            <Defs>
              <SvgGradient id={primaryGradId} x1="0" y1="0" x2="0" y2="1">
                <Stop
                  offset="0"
                  stopColor={metric === 'income' ? colors.income : colors.expense}
                  stopOpacity={1}
                />
                <Stop
                  offset="1"
                  stopColor={metric === 'income' ? colors.income : colors.expense}
                  stopOpacity={isDark ? 0.58 : 0.72}
                />
              </SvgGradient>
              <SvgGradient id={surplusGradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.income} stopOpacity={1} />
                <Stop offset="1" stopColor={colors.income} stopOpacity={isDark ? 0.55 : 0.72} />
              </SvgGradient>
              <SvgGradient id={deficitGradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.expense} stopOpacity={isDark ? 0.55 : 0.72} />
                <Stop offset="1" stopColor={colors.expense} stopOpacity={1} />
              </SvgGradient>
            </Defs>

            {/* Horizontal Gridlines */}
            {[0, 0.5, 1].map((ratio) => {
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

            {/* Diverging Zero Baseline for Savings */}
            {isDiverging ? (
              <Line
                x1={padH}
                y1={zeroY}
                x2={padH + plotW}
                y2={zeroY}
                stroke={colors.borderStrong}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ) : null}

            {/* Yearly Average Benchmark Line */}
            {avgY !== null ? (
              <Line
                x1={padH}
                y1={avgY}
                x2={padH + plotW}
                y2={avgY}
                stroke={colors.textTertiary}
                strokeWidth={1}
                strokeDasharray="4 4"
                opacity={0.65}
              />
            ) : null}

            {/* 12 Monthly Columns */}
            {data.months.map((pt, idx) => {
              const colX = padH + idx * slotW;
              const cx = colX + slotW / 2;
              const x = cx - barW / 2;
              const val = stats.values[idx];
              const isSelected = idx === safeIndex;
              const barOpacity = isSelected ? 1 : pt.isFuture && val === 0 ? 0.25 : 0.5;
              const radius = Math.min(5, barW / 2);

              return (
                <React.Fragment key={pt.key}>
                  {/* Selected Month Soft Column Backdrop */}
                  {isSelected ? (
                    <Rect
                      x={colX + 1.5}
                      y={padTop - 4}
                      width={Math.max(6, slotW - 3)}
                      height={plotH + 8}
                      rx={8}
                      fill={isDark ? 'rgba(255, 255, 255, 0.055)' : 'rgba(9, 9, 11, 0.045)'}
                    />
                  ) : null}

                  {/* Zero / Empty Placeholder Tick */}
                  {val === 0 || stats.maxAbs === 0 ? (
                    <Rect
                      x={x}
                      y={zeroY - 1.5}
                      width={barW}
                      height={3}
                      rx={1.5}
                      fill={colors.chartMuted}
                      opacity={isSelected ? 0.85 : pt.isFuture ? 0.25 : 0.5}
                    />
                  ) : val > 0 ? (
                    (() => {
                      const barH = Math.max(4, (val / stats.maxAbs) * maxUpH);
                      return (
                        <Rect
                          x={x}
                          y={zeroY - barH}
                          width={barW}
                          height={barH}
                          rx={radius}
                          fill={isDiverging ? `url(#${surplusGradId})` : `url(#${primaryGradId})`}
                          opacity={barOpacity}
                        />
                      );
                    })()
                  ) : (
                    (() => {
                      const barH = Math.max(4, (Math.abs(val) / stats.maxAbs) * maxDownH);
                      return (
                        <Rect
                          x={x}
                          y={zeroY}
                          width={barW}
                          height={barH}
                          rx={radius}
                          fill={`url(#${deficitGradId})`}
                          opacity={barOpacity}
                        />
                      );
                    })()
                  )}
                </React.Fragment>
              );
            })}
          </Svg>
        </Animated.View>

        {/* Floating Average Tag */}
        {avgY !== null && !hideBalances ? (
          <View
            pointerEvents="none"
            style={[
              styles.avgTag,
              {
                top: Math.max(2, Math.min(height - 20, avgY - 10)),
                backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.avgTagText, TABULAR_NUMS, { color: colors.textTertiary }]}>
              Avg {formatMoney(stats.averageMinor, currencyCode, { compact: true, showSign: isDiverging })}
            </Text>
          </View>
        ) : null}

        {/* Interactive Tap Columns */}
        <View style={[styles.hitOverlay, { paddingHorizontal: padH }]} pointerEvents="box-none">
          {data.months.map((pt, idx) => {
            const val = stats.values[idx];
            return (
              <Pressable
                key={pt.key}
                onPress={() => handleSelectCol(idx)}
                style={styles.hitCol}
                accessibilityRole="button"
                accessibilityState={{ selected: idx === safeIndex }}
                accessibilityLabel={`${pt.fullLabel} ${data.year}: ${formatMoney(val, currencyCode, { showSign: isDiverging, masked: hideBalances })}`}
              />
            );
          })}
        </View>
      </View>

      {/* 12-Month X-Axis Labels */}
      <View style={[styles.axisRow, { paddingHorizontal: padH }]}>
        {data.months.map((pt, idx) => {
          const isSelected = idx === safeIndex;
          const label = useCompactLabels ? pt.shortLabel.charAt(0) : pt.shortLabel;
          return (
            <Pressable
              key={pt.key}
              onPress={() => handleSelectCol(idx)}
              style={styles.axisCell}
              accessibilityRole="button"
              accessibilityLabel={`Select ${pt.fullLabel}`}
            >
              <SelectionLabel
                selected={isSelected}
                style={[
                  styles.axisText,
                  {
                    color: pt.isFuture && stats.values[idx] === 0 ? colors.textTertiary : colors.textSecondary,
                    opacity: pt.isFuture && stats.values[idx] === 0 && !isSelected ? 0.55 : 1,
                    fontWeight: '500',
                  },
                ]}
                selectedStyle={{ color: colors.textPrimary, fontWeight: '700', opacity: 1 }}
                numberOfLines={1}
              >
                {label}
              </SelectionLabel>
              <View
                style={[
                  styles.activeDot,
                  {
                    backgroundColor: isSelected ? metricColor : 'transparent',
                  },
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      {/* 3-Stat Yearly Summary Strip */}
      <View style={[styles.summaryStrip, { borderTopColor: colors.hairline }]}>
        <View style={styles.summaryCell}>
          <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>Year Total</Text>
          <Text
            style={[styles.summaryValue, TABULAR_NUMS, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {formatMoney(stats.totalMinor, currencyCode, {
              compact: true,
              showSign: isDiverging,
              masked: hideBalances,
            })}
          </Text>
        </View>

        <View style={[styles.summaryDivider, { backgroundColor: colors.hairline }]} />

        <View style={styles.summaryCell}>
          <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>Monthly Avg</Text>
          <Text
            style={[styles.summaryValue, TABULAR_NUMS, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {formatMoney(stats.averageMinor, currencyCode, {
              compact: true,
              showSign: isDiverging,
              masked: hideBalances,
            })}
          </Text>
        </View>

        <View style={[styles.summaryDivider, { backgroundColor: colors.hairline }]} />

        <View style={styles.summaryCell}>
          <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>{peakLabelTitle}</Text>
          <Text
            style={[styles.summaryValue, TABULAR_NUMS, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {stats.peakPoint
              ? `${stats.peakPoint.shortLabel} · ${formatMoney(stats.peakValue, currencyCode, {
                  compact: true,
                  showSign: isDiverging,
                  masked: hideBalances,
                })}`
              : '—'}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    gap: SPACING.sm,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingTop: 2,
  },
  readoutLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  monthTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  peakTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: RADII.pill,
  },
  peakTagText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
  },
  deltaCol: {
    alignItems: 'flex-end',
    gap: 3,
    flexShrink: 0,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  deltaValueText: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '700',
  },
  deltaSubLabel: {
    fontSize: 10.5,
    lineHeight: 13,
  },
  chartArea: {
    width: '100%',
    position: 'relative',
  },
  avgTag: {
    position: 'absolute',
    right: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.xs,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avgTagText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '600',
  },
  hitOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  hitCol: {
    flex: 1,
    height: '100%',
  },
  axisRow: {
    flexDirection: 'row',
    marginTop: -4,
  },
  axisCell: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  axisText: {
    fontSize: 11,
    lineHeight: 14,
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  summaryDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
  },
  summaryLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
  },
});
