import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Text } from '@/components/Typography';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Line, Rect } from 'react-native-svg';
import type { IncomeExpenseBarPoint } from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney } from '@/utils/money';
import { useChartReveal } from './useChartReveal';

export interface IncomeExpenseBarChartProps {
  data: readonly IncomeExpenseBarPoint[];
  currencyCode: string;
  height?: number;
  hideBalances?: boolean;
  onSelectPoint?: (point: IncomeExpenseBarPoint) => void;
}

export function IncomeExpenseBarChart({
  data,
  currencyCode,
  height = 176,
  hideBalances = false,
  onSelectPoint,
}: IncomeExpenseBarChartProps) {
  const { colors } = useTheme();
  const [chartWidth, setChartWidth] = useState(280);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const padH = 6;
  const padTop = 10;
  const padBottom = 6;
  const plotW = Math.max(1, chartWidth - padH * 2);
  const plotH = Math.max(1, height - padTop - padBottom);

  const maxValue = useMemo(() => {
    let max = 0;
    for (const pt of data) {
      if (pt.incomeMinor > max) max = pt.incomeMinor;
      if (pt.expenseMinor > max) max = pt.expenseMinor;
    }
    return max;
  }, [data]);
  const reveal = useChartReveal(`${data.length}:${maxValue}`, { duration: 560 });
  const barsAnimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, reveal.value * 1.4),
    transform: [
      { translateY: interpolate(reveal.value, [0, 1], [height * 0.45, 0]) },
      { scaleY: interpolate(reveal.value, [0, 1], [0.05, 1]) },
    ],
  }), [height]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - chartWidth) > 1) {
      setChartWidth(w);
    }
  };

  if (data.length === 0) {
    return (
      <View style={[styles.emptyWrap, { height }]}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
          No cash flow data in this range.
        </Text>
      </View>
    );
  }

  const activeIndex =
    selectedIndex !== null && selectedIndex < data.length ? selectedIndex : data.length - 1;
  const activePoint = data[activeIndex];

  const colW = plotW / data.length;
  const barGap = data.length > 8 ? 2 : 4;
  const barW = Math.max(4, Math.min(14, (colW - barGap - 8) / 2));

  const handlePressCol = (index: number) => {
    haptics.selection();
    setSelectedIndex(index);
    onSelectPoint?.(data[index]);
  };

  return (
    <View
      style={styles.wrapper}
      accessible
      accessibilityLabel={`Income vs expense bar chart across ${data.length} periods. Selected ${activePoint.label}: income ${formatMoney(activePoint.incomeMinor, currencyCode, { masked: hideBalances })}, expenses ${formatMoney(activePoint.expenseMinor, currencyCode, { masked: hideBalances })}.`}
    >
      {/* Active Period Tooltip Pill */}
      <View
        style={[
          styles.tooltipBar,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.hairline },
        ]}
      >
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
          {activePoint.label}
        </Text>
        <View style={styles.tooltipMetrics}>
          <View style={styles.metricItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.income }]} />
            <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
              {formatMoney(activePoint.incomeMinor, currencyCode, {
                masked: hideBalances,
                compact: activePoint.incomeMinor >= 100_000_00,
              })}
            </Text>
          </View>
          <View style={styles.metricItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.chartSecondary }]} />
            <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
              {formatMoney(activePoint.expenseMinor, currencyCode, {
                masked: hideBalances,
                compact: activePoint.expenseMinor >= 100_000_00,
              })}
            </Text>
          </View>
        </View>
      </View>

      {/* SVG Bars */}
      <View style={[styles.chartArea, { height }]} onLayout={handleLayout}>
        <Animated.View style={barsAnimStyle}>
          <Svg width={chartWidth} height={height}>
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

          {data.map((pt, idx) => {
            const colX = padH + idx * colW;
            const centerX = colX + colW / 2;
            const incH =
              maxValue > 0 ? Math.max(pt.incomeMinor > 0 ? 3 : 0, (pt.incomeMinor / maxValue) * plotH) : 0;
            const expH =
              maxValue > 0 ? Math.max(pt.expenseMinor > 0 ? 3 : 0, (pt.expenseMinor / maxValue) * plotH) : 0;
            const baselineY = padTop + plotH;
            const isSelected = idx === activeIndex;
            const opacity = selectedIndex !== null && !isSelected ? 0.45 : 1;

            return (
              <React.Fragment key={pt.key}>
                {isSelected ? (
                  <Rect
                    x={colX + 2}
                    y={padTop}
                    width={Math.max(4, colW - 4)}
                    height={plotH}
                    rx={6}
                    fill={colors.surfaceSubtle}
                  />
                ) : null}
                {incH > 0 ? (
                  <Rect
                    x={centerX - barGap / 2 - barW}
                    y={baselineY - incH}
                    width={barW}
                    height={incH}
                    rx={Math.min(4, barW / 2)}
                    fill={colors.income}
                    opacity={opacity}
                  />
                ) : null}
                {expH > 0 ? (
                  <Rect
                    x={centerX + barGap / 2}
                    y={baselineY - expH}
                    width={barW}
                    height={expH}
                    rx={Math.min(4, barW / 2)}
                    fill={colors.chartSecondary}
                    opacity={opacity}
                  />
                ) : null}
              </React.Fragment>
            );
          })}
          </Svg>
        </Animated.View>

        {/* Cross-platform tap columns overlaying SVG cleanly */}
        <View style={styles.hitOverlay} pointerEvents="box-none">
          {data.map((pt, idx) => (
            <Pressable
              key={pt.key}
              onPress={() => handlePressCol(idx)}
              style={styles.hitColumn}
              accessibilityRole="button"
              accessibilityLabel={`${pt.label}: income ${formatMoney(pt.incomeMinor, currencyCode, { masked: hideBalances })}, expenses ${formatMoney(pt.expenseMinor, currencyCode, { masked: hideBalances })}`}
            />
          ))}
        </View>
      </View>

      {/* X-Axis Labels */}
      <View style={styles.axisRow}>
        {data.map((pt, idx) => {
          const showLabel = data.length <= 7 || idx % 2 === 0 || idx === data.length - 1;
          const isSelected = idx === activeIndex;
          return (
            <Pressable
              key={pt.key}
              onPress={() => handlePressCol(idx)}
              style={styles.axisCell}
            >
              <SelectionLabel
                selected={isSelected}
                style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontWeight: '400', opacity: showLabel || isSelected ? 1 : 0 }]}
                selectedStyle={{ color: colors.textPrimary, fontWeight: '600' }}
                numberOfLines={1}
              >
                {pt.label}
              </SelectionLabel>
            </Pressable>
          );
        })}
      </View>

      {/* Minimal Legend */}
      <View style={styles.legendRow}>
        <View style={styles.metricItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.income }]} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Income</Text>
        </View>
        <View style={styles.metricItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.chartSecondary }]} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Expenses</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  tooltipBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 7,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: SPACING.sm,
  },
  tooltipMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  metricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.pill,
  },
  chartArea: {
    width: '100%',
    position: 'relative',
  },
  hitOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  hitColumn: {
    flex: 1,
    height: '100%',
  },
  axisRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  axisCell: {
    flex: 1,
    alignItems: 'center',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.lg,
    marginTop: SPACING.sm,
  },
  emptyWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
