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
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { BarChart3, Layers, Minus, TrendingDown, TrendingUp } from 'lucide-react-native';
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

export type MonthlyComparisonViewMode = 'bar' | 'ribbon';

type RibbonSeriesKey = 'expense' | 'income' | 'savings';

interface RibbonBlock {
  key: RibbonSeriesKey;
  value: number;
  yTop: number;
  yBot: number;
  height: number;
}

const RIBBON_SERIES_ORDER: readonly RibbonSeriesKey[] = ['expense', 'income', 'savings'];
const RIBBON_STACK_ORDER: readonly RibbonSeriesKey[] = ['savings', 'income', 'expense'];
const RIBBON_SERIES_LABELS: Record<RibbonSeriesKey, string> = {
  expense: 'Expenses',
  income: 'Income',
  savings: 'Savings',
};

interface RibbonSeriesPalette {
  top: string;
  bottom: string;
  ribbon: string;
  soft: string;
  text: string;
}

const RIBBON_PALETTE_DARK: Record<RibbonSeriesKey, RibbonSeriesPalette> = {
  expense: {
    top: '#E87A72',
    bottom: '#C65952',
    ribbon: '#DF6E66',
    soft: 'rgba(232, 122, 114, 0.14)',
    text: '#F09089',
  },
  income: {
    top: '#32C796',
    bottom: '#1F9A72',
    ribbon: '#2AB889',
    soft: 'rgba(50, 199, 150, 0.14)',
    text: '#34C796',
  },
  savings: {
    top: '#62ACC8',
    bottom: '#3F809C',
    ribbon: '#529BB7',
    soft: 'rgba(98, 172, 200, 0.15)',
    text: '#74BDD8',
  },
};

const RIBBON_PALETTE_LIGHT: Record<RibbonSeriesKey, RibbonSeriesPalette> = {
  expense: {
    top: '#D85E56',
    bottom: '#B7463F',
    ribbon: '#CF5850',
    soft: 'rgba(216, 94, 86, 0.11)',
    text: '#C24941',
  },
  income: {
    top: '#128C65',
    bottom: '#0B6D4E',
    ribbon: '#158863',
    soft: 'rgba(18, 140, 101, 0.10)',
    text: '#0C7554',
  },
  savings: {
    top: '#347A94',
    bottom: '#245B70',
    ribbon: '#3B829C',
    soft: 'rgba(52, 122, 148, 0.11)',
    text: '#28647A',
  },
};

function buildTopRoundedRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): string {
  const rad = Math.max(0, Math.min(r, w / 2, h));
  const x2 = x + w;
  const y2 = y + h;
  if (rad <= 0.2) {
    return `M ${x.toFixed(2)} ${y.toFixed(2)} L ${x2.toFixed(2)} ${y.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)} L ${x.toFixed(2)} ${y2.toFixed(2)} Z`;
  }
  return (
    `M ${x.toFixed(2)} ${(y + rad).toFixed(2)} ` +
    `Q ${x.toFixed(2)} ${y.toFixed(2)}, ${(x + rad).toFixed(2)} ${y.toFixed(2)} ` +
    `L ${(x2 - rad).toFixed(2)} ${y.toFixed(2)} ` +
    `Q ${x2.toFixed(2)} ${y.toFixed(2)}, ${x2.toFixed(2)} ${(y + rad).toFixed(2)} ` +
    `L ${x2.toFixed(2)} ${y2.toFixed(2)} ` +
    `L ${x.toFixed(2)} ${y2.toFixed(2)} Z`
  );
}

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
  /** Controlled or initial visualization mode (bar columns or stacked ribbon area chart) */
  viewMode?: MonthlyComparisonViewMode;
  onViewModeChange?: (mode: MonthlyComparisonViewMode) => void;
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
  viewMode: controlledViewMode,
  onViewModeChange,
  onSelectMonth,
}: MonthlyComparisonChartProps) {
  const { colors, isDark } = useTheme();
  const uid = useId().replace(/:/g, '');

  const [internalMetric, setInternalMetric] = useState<MonthlyComparisonMetric>('expense');
  const metric = controlledMetric ?? internalMetric;

  const [internalViewMode, setInternalViewMode] = useState<MonthlyComparisonViewMode>('bar');
  const viewMode = controlledViewMode ?? internalViewMode;
  const [focusedSeries, setFocusedSeries] = useState<RibbonSeriesKey | null>(null);

  const ribbonPalette = isDark ? RIBBON_PALETTE_DARK : RIBBON_PALETTE_LIGHT;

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

  const handleViewModeChange = (next: MonthlyComparisonViewMode) => {
    if (next === viewMode) return;
    haptics.selection();
    if (controlledViewMode === undefined) {
      setInternalViewMode(next);
    }
    onViewModeChange?.(next);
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

  const reveal = useChartReveal(`${data.year}:${metric}:${viewMode}:${stats.totalMinor}:${stats.maxAbs}`, {
    duration: 500,
  });

  const barsAnimStyle = useAnimatedStyle(
    () => ({
      opacity: Math.min(1, reveal.value * 1.45),
      transform:
        viewMode === 'ribbon'
          ? [
              { translateY: interpolate(reveal.value, [0, 1], [height * 0.18, 0]) },
              { scaleY: interpolate(reveal.value, [0, 1], [0.25, 1]) },
            ]
          : [
              { translateY: interpolate(reveal.value, [0, 1], [metric === 'savings' ? 0 : height * 0.28, 0]) },
              { scaleY: interpolate(reveal.value, [0, 1], [0.08, 1]) },
            ],
    }),
    [height, metric, viewMode],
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
  const ribbonGradIds: Record<RibbonSeriesKey, string> = {
    expense: `mc_rb_exp_${uid}`,
    income: `mc_rb_inc_${uid}`,
    savings: `mc_rb_sav_${uid}`,
  };

  // Ribbon chart geometry: stacked ranked columns (Expenses, Income, Savings) + smooth flowing ribbons
  const ribbonBarW = Math.max(10, Math.min(46, slotW * 0.52));
  const ribbonGeometry = useMemo(() => {
    const bottomY = padTop + plotH;
    let maxStackTotal = 0;
    let yearExpenseMinor = 0;
    let yearIncomeMinor = 0;
    let yearSavingsMinor = 0;
    let lastActiveIdx = -1;

    const rawTotals: { exp: number; inc: number; sav: number; total: number }[] = [];
    for (let idx = 0; idx < data.months.length; idx++) {
      const m = data.months[idx];
      const exp = Math.max(0, m.expenseMinor);
      const inc = Math.max(0, m.incomeMinor);
      const sav = Math.max(0, m.savingsMinor);
      yearExpenseMinor += m.expenseMinor;
      yearIncomeMinor += m.incomeMinor;
      yearSavingsMinor += m.savingsMinor;
      const total = exp + inc + sav;
      if (total > maxStackTotal) maxStackTotal = total;
      if (!m.isFuture || m.expenseMinor !== 0 || m.incomeMinor !== 0) {
        lastActiveIdx = idx;
      }
      rawTotals.push({ exp, inc, sav, total });
    }

    const months = data.months.map((m, idx) => {
      const colX = padH + idx * slotW;
      const barLeft = colX + (slotW - ribbonBarW) / 2;
      const barRight = barLeft + ribbonBarW;
      const cx = colX + slotW / 2;
      const { exp, inc, sav, total } = rawTotals[idx];

      // Fixed bottom-to-top stack order (Savings -> Income -> Expenses) so series never swap positions
      const valuesByKey: Record<RibbonSeriesKey, number> = {
        expense: exp,
        income: inc,
        savings: sav,
      };

      let cursorY = bottomY;
      const blocks: RibbonBlock[] = [];
      const byKey: Record<RibbonSeriesKey, RibbonBlock> = {} as Record<RibbonSeriesKey, RibbonBlock>;

      for (const key of RIBBON_STACK_ORDER) {
        const value = valuesByKey[key];
        const blockH = maxStackTotal > 0 ? (value / maxStackTotal) * plotH : 0;
        const yBot = cursorY;
        const yTop = cursorY - blockH;
        cursorY = yTop;
        const block: RibbonBlock = {
          key,
          value,
          yTop,
          yBot,
          height: blockH,
        };
        blocks.push(block);
        byKey[key] = block;
      }

      return {
        idx,
        key: m.key,
        colX,
        cx,
        barLeft,
        barRight,
        total,
        isFutureEmpty: m.isFuture && total === 0,
        blocks,
        byKey,
      };
    });

    const ribbons: {
      id: string;
      key: RibbonSeriesKey;
      d: string;
      topEdgeD: string;
      fromIdx: number;
      toIdx: number;
    }[] = [];
    for (let i = 0; i < Math.min(months.length - 1, lastActiveIdx); i++) {
      const curr = months[i];
      const next = months[i + 1];
      const x1 = curr.barRight - 0.35;
      const x2 = next.barLeft + 0.35;
      const midX = (x1 + x2) / 2;

      for (const seriesKey of RIBBON_SERIES_ORDER) {
        const b1 = curr.byKey[seriesKey];
        const b2 = next.byKey[seriesKey];
        if (b1.height < 0.4 && b2.height < 0.4) continue;
        const topEdgeD =
          `M ${x1.toFixed(2)} ${b1.yTop.toFixed(2)} ` +
          `C ${midX.toFixed(2)} ${b1.yTop.toFixed(2)}, ${midX.toFixed(2)} ${b2.yTop.toFixed(2)}, ${x2.toFixed(2)} ${b2.yTop.toFixed(2)}`;
        const d =
          `${topEdgeD} ` +
          `L ${x2.toFixed(2)} ${b2.yBot.toFixed(2)} ` +
          `C ${midX.toFixed(2)} ${b2.yBot.toFixed(2)}, ${midX.toFixed(2)} ${b1.yBot.toFixed(2)}, ${x1.toFixed(2)} ${b1.yBot.toFixed(2)} Z`;
        ribbons.push({
          id: `${seriesKey}_${i}`,
          key: seriesKey,
          d,
          topEdgeD,
          fromIdx: i,
          toIdx: i + 1,
        });
      }
    }

    return {
      months,
      ribbons,
      bottomY,
      hasData: maxStackTotal > 0,
      yearExpenseMinor,
      yearIncomeMinor,
      yearSavingsMinor,
    };
  }, [data.months, padH, padTop, plotH, ribbonBarW, slotW]);

  const peakLabelTitle = metric === 'expense' ? 'Highest Month' : 'Best Month';

  return (
    <View
      style={styles.root}
      accessible
      accessibilityLabel={`Yearly monthly ${metric} comparison for ${data.year}. Selected ${activePoint?.fullLabel}: ${formatMoney(activeValue, currencyCode, { showSign: metric === 'savings', masked: hideBalances })}.`}
    >
      {/* Top Controls: Metric Switcher (Bar) or Interactive Legend (Ribbon) + View Mode Toggle */}
      <View style={styles.controlsRow}>
        {viewMode === 'bar' ? (
          <SegmentedControl
            options={METRIC_OPTIONS}
            value={metric}
            onChange={handleMetricChange}
            size="sm"
            style={styles.metricControl}
          />
        ) : (
          <View style={styles.legendRow}>
            {RIBBON_SERIES_ORDER.map((seriesKey) => {
              const isFocused = focusedSeries === seriesKey;
              const isDimmed = focusedSeries !== null && !isFocused;
              const pal = ribbonPalette[seriesKey];
              return (
                <Pressable
                  key={seriesKey}
                  onPress={() => {
                    haptics.selection();
                    setFocusedSeries((prev) => (prev === seriesKey ? null : seriesKey));
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isFocused }}
                  accessibilityLabel={`Highlight ${RIBBON_SERIES_LABELS[seriesKey]}`}
                  style={[
                    styles.legendPill,
                    {
                      backgroundColor: isFocused ? pal.soft : colors.surfaceSubtle,
                      borderColor: isFocused ? pal.top : colors.border,
                      opacity: isDimmed ? 0.42 : 1,
                    },
                  ]}
                >
                  <View style={[styles.legendDot, { backgroundColor: pal.top }]} />
                  <Text
                    style={[
                      styles.legendLabel,
                      { color: isFocused ? colors.textPrimary : colors.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {RIBBON_SERIES_LABELS[seriesKey]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View
          style={[
            styles.modeToggle,
            {
              backgroundColor: colors.surfaceSubtle,
              borderColor: colors.border,
            },
          ]}
          accessibilityRole="tablist"
          accessibilityLabel="Chart view mode"
        >
          <Pressable
            onPress={() => handleViewModeChange('bar')}
            accessibilityRole="tab"
            accessibilityState={{ selected: viewMode === 'bar' }}
            accessibilityLabel="Bar chart view"
            style={[
              styles.modeBtn,
              viewMode === 'bar' && {
                backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
                borderColor: colors.borderStrong,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <BarChart3
              size={15}
              color={viewMode === 'bar' ? colors.textPrimary : colors.textTertiary}
              strokeWidth={2.1}
            />
          </Pressable>
          <Pressable
            onPress={() => handleViewModeChange('ribbon')}
            accessibilityRole="tab"
            accessibilityState={{ selected: viewMode === 'ribbon' }}
            accessibilityLabel="Ribbon area chart view"
            style={[
              styles.modeBtn,
              viewMode === 'ribbon' && {
                backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
                borderColor: colors.borderStrong,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <Layers
              size={15}
              color={viewMode === 'ribbon' ? colors.textPrimary : colors.textTertiary}
              strokeWidth={2.1}
            />
          </Pressable>
        </View>
      </View>

      {/* Selected Month Readout */}
      {activePoint ? (
        viewMode === 'bar' ? (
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
        ) : (
          <View
            style={[
              styles.ribbonReadout,
              {
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.032)' : 'rgba(9, 9, 11, 0.024)',
                borderColor: colors.hairline,
              },
            ]}
          >
            <View style={styles.ribbonReadoutHeader}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                {activePoint.fullLabel} {data.year}
              </Text>
            </View>
            <View style={styles.ribbonMetricsRow}>
              <View style={styles.ribbonMetricItem}>
                <View style={styles.ribbonMetricHeader}>
                  <View style={[styles.legendDot, { backgroundColor: ribbonPalette.expense.top }]} />
                  <Text style={[styles.ribbonMetricLabel, { color: colors.textTertiary }]}>Expenses</Text>
                </View>
                <Text
                  style={[styles.ribbonMetricValue, TABULAR_NUMS, { color: ribbonPalette.expense.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatMoney(activePoint.expenseMinor, currencyCode, {
                    compact: true,
                    masked: hideBalances,
                  })}
                </Text>
              </View>

              <View style={[styles.summaryDivider, { backgroundColor: colors.hairline }]} />

              <View style={styles.ribbonMetricItem}>
                <View style={styles.ribbonMetricHeader}>
                  <View style={[styles.legendDot, { backgroundColor: ribbonPalette.income.top }]} />
                  <Text style={[styles.ribbonMetricLabel, { color: colors.textTertiary }]}>Income</Text>
                </View>
                <Text
                  style={[styles.ribbonMetricValue, TABULAR_NUMS, { color: ribbonPalette.income.text }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatMoney(activePoint.incomeMinor, currencyCode, {
                    compact: true,
                    masked: hideBalances,
                  })}
                </Text>
              </View>

              <View style={[styles.summaryDivider, { backgroundColor: colors.hairline }]} />

              <View style={styles.ribbonMetricItem}>
                <View style={styles.ribbonMetricHeader}>
                  <View style={[styles.legendDot, { backgroundColor: ribbonPalette.savings.top }]} />
                  <Text style={[styles.ribbonMetricLabel, { color: colors.textTertiary }]}>Savings</Text>
                </View>
                <Text
                  style={[
                    styles.ribbonMetricValue,
                    TABULAR_NUMS,
                    {
                      color:
                        activePoint.savingsMinor < 0
                          ? ribbonPalette.expense.text
                          : ribbonPalette.savings.text,
                    },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatMoney(activePoint.savingsMinor, currencyCode, {
                    compact: true,
                    showSign: true,
                    masked: hideBalances,
                  })}
                </Text>
              </View>
            </View>
          </View>
        )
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
              {RIBBON_SERIES_ORDER.map((seriesKey) => (
                <SvgGradient
                  key={seriesKey}
                  id={ribbonGradIds[seriesKey]}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <Stop offset="0" stopColor={ribbonPalette[seriesKey].top} stopOpacity={1} />
                  <Stop offset="1" stopColor={ribbonPalette[seriesKey].bottom} stopOpacity={0.92} />
                </SvgGradient>
              ))}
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

            {/* Diverging Zero Baseline for Savings (Bar Mode Only) */}
            {viewMode === 'bar' && isDiverging ? (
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

            {/* Yearly Average Benchmark Line (Bar Mode Only) */}
            {viewMode === 'bar' && avgY !== null ? (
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

            {/* 12 Monthly Columns OR Per-Month Colored Trend Line */}
            {viewMode === 'bar' ? (
              data.months.map((pt, idx) => {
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
              })
            ) : (
              <>
                {/* Selected Month Soft Column Backdrop */}
                {ribbonGeometry.months[safeIndex] ? (
                  <Rect
                    x={ribbonGeometry.months[safeIndex].colX + 1.5}
                    y={padTop - 4}
                    width={Math.max(6, slotW - 3)}
                    height={plotH + 8}
                    rx={8}
                    fill={isDark ? 'rgba(255, 255, 255, 0.055)' : 'rgba(9, 9, 11, 0.045)'}
                  />
                ) : null}

                {/* Smooth Flowing Ribbons Between Adjacent Months */}
                {ribbonGeometry.ribbons.map((ribbon) => {
                  const isFocused = focusedSeries === ribbon.key;
                  const isDimmed = focusedSeries !== null && !isFocused;
                  const touchesSelected = ribbon.fromIdx === safeIndex || ribbon.toIdx === safeIndex;
                  const fillOpacity = isDimmed
                    ? 0.08
                    : isFocused
                      ? isDark
                        ? 0.54
                        : 0.46
                      : touchesSelected
                        ? isDark
                          ? 0.46
                          : 0.38
                        : isDark
                          ? 0.3
                          : 0.25;
                  const edgeOpacity = isDimmed
                    ? 0.14
                    : isFocused || touchesSelected
                      ? 0.78
                      : 0.45;
                  const pal = ribbonPalette[ribbon.key];

                  return (
                    <React.Fragment key={ribbon.id}>
                      <Path
                        d={ribbon.d}
                        fill={pal.ribbon}
                        fillOpacity={fillOpacity}
                      />
                      <Path
                        d={ribbon.topEdgeD}
                        fill="none"
                        stroke={pal.top}
                        strokeWidth={1.1}
                        strokeOpacity={edgeOpacity}
                      />
                    </React.Fragment>
                  );
                })}

                {/* Stacked Column Blocks per Month (Fixed Order: Expenses -> Income -> Savings) */}
                {ribbonGeometry.months.map((m) => {
                  const isSelected = m.idx === safeIndex;
                  if (m.total === 0 || !ribbonGeometry.hasData) {
                    return (
                      <Rect
                        key={m.key}
                        x={m.barLeft}
                        y={ribbonGeometry.bottomY - 1.5}
                        width={ribbonBarW}
                        height={3}
                        rx={1.5}
                        fill={colors.chartMuted}
                        opacity={isSelected ? 0.85 : m.isFutureEmpty ? 0.25 : 0.5}
                      />
                    );
                  }

                  const visibleBlocks = m.blocks.filter((b) => b.height >= 0.4);
                  const topVisibleKey =
                    visibleBlocks.length > 0 ? visibleBlocks[visibleBlocks.length - 1].key : null;
                  const topCornerRadius = Math.min(4, ribbonBarW / 3.2);

                  return (
                    <React.Fragment key={m.key}>
                      {visibleBlocks.map((block, bIdx) => {
                        const isFocused = focusedSeries === block.key;
                        const isDimmed = focusedSeries !== null && !isFocused;
                        const blockOpacity = isDimmed
                          ? 0.22
                          : isSelected || isFocused
                            ? 1
                            : isDark
                              ? 0.84
                              : 0.88;
                        const isTopBlock = block.key === topVisibleKey;
                        const blockH = Math.max(1.5, block.height);
                        const showInlineLabel =
                          !hideBalances && !isDimmed && ribbonBarW >= 30 && block.height >= 14;

                        return (
                          <React.Fragment key={`${m.key}_${block.key}`}>
                            {isTopBlock ? (
                              <Path
                                d={buildTopRoundedRectPath(
                                  m.barLeft,
                                  block.yTop,
                                  ribbonBarW,
                                  blockH,
                                  topCornerRadius,
                                )}
                                fill={`url(#${ribbonGradIds[block.key]})`}
                                opacity={blockOpacity}
                              />
                            ) : (
                              <Rect
                                x={m.barLeft}
                                y={block.yTop}
                                width={ribbonBarW}
                                height={blockH}
                                fill={`url(#${ribbonGradIds[block.key]})`}
                                opacity={blockOpacity}
                              />
                            )}
                            {bIdx > 0 ? (
                              <Line
                                x1={m.barLeft}
                                y1={block.yBot}
                                x2={m.barRight}
                                y2={block.yBot}
                                stroke={colors.surface}
                                strokeWidth={1}
                                strokeOpacity={isDimmed ? 0.2 : 0.65}
                              />
                            ) : null}
                            {showInlineLabel ? (
                              <SvgText
                                x={m.cx}
                                y={block.yTop + block.height / 2 + 3.5}
                                textAnchor="middle"
                                fontSize={9.5}
                                fontWeight="700"
                                fill="#FFFFFF"
                              >
                                {formatMoney(block.value, currencyCode, { compact: true })}
                              </SvgText>
                            ) : null}
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </>
            )}
          </Svg>
        </Animated.View>

        {/* Floating Average Tag (Bar Mode Only) */}
        {viewMode === 'bar' && avgY !== null && !hideBalances ? (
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
                    backgroundColor: isSelected
                      ? viewMode === 'ribbon'
                        ? focusedSeries
                          ? ribbonPalette[focusedSeries].top
                          : colors.textPrimary
                        : metricColor
                      : 'transparent',
                  },
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      {/* 3-Stat Yearly Summary Strip */}
      {viewMode === 'bar' ? (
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
      ) : (
        <View style={[styles.summaryStrip, { borderTopColor: colors.hairline }]}>
          <View style={styles.summaryCell}>
            <View style={styles.summaryLabelRow}>
              <View style={[styles.summaryDot, { backgroundColor: ribbonPalette.expense.top }]} />
              <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>Year Expenses</Text>
            </View>
            <Text
              style={[styles.summaryValue, TABULAR_NUMS, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              {formatMoney(ribbonGeometry.yearExpenseMinor, currencyCode, {
                compact: true,
                masked: hideBalances,
              })}
            </Text>
          </View>

          <View style={[styles.summaryDivider, { backgroundColor: colors.hairline }]} />

          <View style={styles.summaryCell}>
            <View style={styles.summaryLabelRow}>
              <View style={[styles.summaryDot, { backgroundColor: ribbonPalette.income.top }]} />
              <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>Year Income</Text>
            </View>
            <Text
              style={[styles.summaryValue, TABULAR_NUMS, { color: ribbonPalette.income.text }]}
              numberOfLines={1}
            >
              {formatMoney(ribbonGeometry.yearIncomeMinor, currencyCode, {
                compact: true,
                masked: hideBalances,
              })}
            </Text>
          </View>

          <View style={[styles.summaryDivider, { backgroundColor: colors.hairline }]} />

          <View style={styles.summaryCell}>
            <View style={styles.summaryLabelRow}>
              <View style={[styles.summaryDot, { backgroundColor: ribbonPalette.savings.top }]} />
              <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>Year Savings</Text>
            </View>
            <Text
              style={[
                styles.summaryValue,
                TABULAR_NUMS,
                {
                  color:
                    ribbonGeometry.yearSavingsMinor < 0
                      ? ribbonPalette.expense.text
                      : ribbonPalette.savings.text,
                },
              ]}
              numberOfLines={1}
            >
              {formatMoney(ribbonGeometry.yearSavingsMinor, currencyCode, {
                compact: true,
                showSign: true,
                masked: hideBalances,
              })}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    gap: SPACING.sm,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  metricControl: {
    flex: 1,
  },
  modeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
    padding: 3,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  modeBtn: {
    width: 30,
    height: '100%',
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  legendPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 6,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 0,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    flexShrink: 0,
  },
  legendLabel: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '600',
  },
  ribbonReadout: {
    gap: 6,
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ribbonReadoutHeader: {
    paddingHorizontal: 4,
  },
  ribbonMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ribbonMetricItem: {
    flex: 1,
    gap: 2,
    paddingHorizontal: 4,
  },
  ribbonMetricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ribbonMetricLabel: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '500',
  },
  ribbonMetricValue: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
  },
  summaryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  summaryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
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
