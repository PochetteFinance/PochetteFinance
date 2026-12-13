import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Defs, Line, LinearGradient as SvgGradient, Rect, Stop } from 'react-native-svg';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import type { IncomeExpenseBarPoint } from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney } from '@/utils/money';
import { useChartReveal } from './useChartReveal';

export interface NetSavingsBarChartProps {
  data: readonly IncomeExpenseBarPoint[];
  currencyCode: string;
  height?: number;
  hideBalances?: boolean;
}

/**
 * Diverging zero-baseline bar chart for Net Savings over time:
 * - Positive surplus bars rise upward from the zero line in green.
 * - Negative deficit bars extend downward from the zero line in red.
 * - Tap any period to inspect exact surplus/deficit + income/expense figures.
 */
export function NetSavingsBarChart({
  data,
  currencyCode,
  height = 176,
  hideBalances = false,
}: NetSavingsBarChartProps) {
  const { colors, isDark } = useTheme();
  const [chartWidth, setChartWidth] = useState(280);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const padH = 8;
  const padV = 12;
  const plotW = Math.max(1, chartWidth - padH * 2);
  const plotH = Math.max(1, height - padV * 2);

  const { maxAbs, totalNetMinor, hasNegative, hasPositive } = useMemo(() => {
    let maxVal = 0;
    let sum = 0;
    let neg = false;
    let pos = false;
    for (const pt of data) {
      sum += pt.netMinor;
      if (pt.netMinor > 0) pos = true;
      if (pt.netMinor < 0) neg = true;
      const abs = Math.abs(pt.netMinor);
      if (abs > maxVal) maxVal = abs;
    }
    return {
      maxAbs: maxVal,
      totalNetMinor: sum,
      hasNegative: neg,
      hasPositive: pos,
    };
  }, [data]);
  const reveal = useChartReveal(`${data.length}:${totalNetMinor}`, { duration: 560 });
  const plotAnimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, reveal.value * 1.4),
    transform: [{ scaleY: interpolate(reveal.value, [0, 1], [0.05, 1]) }],
  }));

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
          No savings data in this range.
        </Text>
      </View>
    );
  }

  // Position the zero line smartly: centered when both surplus & deficit exist,
  // near bottom when all surplus, near top when all deficit.
  const zeroRatio = hasPositive && hasNegative ? 0.55 : hasNegative ? 0.14 : 0.88;
  const zeroY = padV + plotH * zeroRatio;
  const maxUpH = Math.max(8, zeroY - padV);
  const maxDownH = Math.max(8, padV + plotH - zeroY);

  const activePoint =
    selectedIndex !== null && data[selectedIndex] ? data[selectedIndex] : null;
  const slotW = plotW / data.length;
  const barW = Math.min(28, Math.max(10, slotW * 0.56));

  return (
    <View style={styles.root}>
      {/* Interactive Top Readout */}
      <View style={styles.headerRow}>
        <View style={styles.readoutLeft}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            {activePoint ? activePoint.label : 'Period Net Savings'}
          </Text>
          <Text
            style={[
              TYPOGRAPHY.amountLg,
              TABULAR_NUMS,
              {
                color:
                  (activePoint ? activePoint.netMinor : totalNetMinor) >= 0
                    ? colors.income
                    : colors.expense,
              },
            ]}
          >
            {formatMoney(activePoint ? activePoint.netMinor : totalNetMinor, currencyCode, {
              showSign: true,
              masked: hideBalances,
            })}
          </Text>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.income }]} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Saved</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.expense }]} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Deficit</Text>
          </View>
        </View>
      </View>

      {/* SVG Diverging Column Plot */}
      <View onLayout={handleLayout} style={[styles.svgWrap, { height }]}>
        <Animated.View style={plotAnimStyle}>
          <Svg width={chartWidth} height={height}>
          <Defs>
            <SvgGradient id="surplusGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.income} stopOpacity={1} />
              <Stop offset="1" stopColor={colors.income} stopOpacity={isDark ? 0.55 : 0.72} />
            </SvgGradient>
            <SvgGradient id="deficitGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.expense} stopOpacity={isDark ? 0.55 : 0.72} />
              <Stop offset="1" stopColor={colors.expense} stopOpacity={1} />
            </SvgGradient>
          </Defs>

          {/* Subtle top & bottom guide lines */}
          <Line
            x1={padH}
            y1={padV}
            x2={chartWidth - padH}
            y2={padV}
            stroke={colors.chartGrid}
            strokeWidth={1}
          />
          <Line
            x1={padH}
            y1={padV + plotH}
            x2={chartWidth - padH}
            y2={padV + plotH}
            stroke={colors.chartGrid}
            strokeWidth={1}
          />

          {/* Zero Baseline */}
          <Line
            x1={padH}
            y1={zeroY}
            x2={chartWidth - padH}
            y2={zeroY}
            stroke={colors.borderStrong}
            strokeWidth={1}
            strokeDasharray="3,3"
          />

          {/* Diverging Bars */}
          {data.map((pt, idx) => {
            const cx = padH + slotW * idx + slotW / 2;
            const x = cx - barW / 2;
            const isSelected = selectedIndex === idx;
            const dimmed = selectedIndex !== null && !isSelected;

            if (pt.netMinor === 0 || maxAbs === 0) {
              return (
                <Rect
                  key={pt.key}
                  x={x}
                  y={zeroY - 1.5}
                  width={barW}
                  height={3}
                  rx={1.5}
                  fill={colors.chartMuted}
                  opacity={dimmed ? 0.35 : 0.7}
                />
              );
            }

            if (pt.netMinor > 0) {
              const barH = Math.max(4, (pt.netMinor / maxAbs) * maxUpH);
              return (
                <Rect
                  key={pt.key}
                  x={x}
                  y={zeroY - barH}
                  width={barW}
                  height={barH}
                  rx={Math.min(6, barW / 2)}
                  fill="url(#surplusGrad)"
                  opacity={dimmed ? 0.32 : 1}
                />
              );
            }

            const barH = Math.max(4, (Math.abs(pt.netMinor) / maxAbs) * maxDownH);
            return (
              <Rect
                key={pt.key}
                x={x}
                y={zeroY}
                width={barW}
                height={barH}
                rx={Math.min(6, barW / 2)}
                fill="url(#deficitGrad)"
                opacity={dimmed ? 0.32 : 1}
              />
            );
          })}
          </Svg>
        </Animated.View>

        {/* Transparent Tap Targets per Bar */}
        <View style={[StyleSheet.absoluteFill, styles.touchOverlay, { paddingHorizontal: padH }]}>
          {data.map((pt, idx) => (
            <Pressable
              key={pt.key}
              accessibilityRole="button"
              accessibilityLabel={`${pt.label}: ${formatMoney(pt.netMinor, currencyCode, { showSign: true, masked: hideBalances })}`}
              onPress={() => {
                haptics.selection();
                setSelectedIndex((prev) => (prev === idx ? null : idx));
              }}
              style={styles.touchSlot}
            />
          ))}
        </View>
      </View>

      {/* X-Axis Labels */}
      <View style={[styles.xAxisRow, { paddingHorizontal: padH }]}>
        {data.map((pt, idx) => {
          const active = selectedIndex === idx;
          return (
            <View key={pt.key} style={styles.xLabelSlot}>
              <SelectionLabel
                selected={active}
                style={[styles.xLabel, { color: colors.textTertiary, fontWeight: '500' }]}
                selectedStyle={{ color: colors.textPrimary, fontWeight: '700' }}
                numberOfLines={1}
              >
                {pt.label}
              </SelectionLabel>
            </View>
          );
        })}
      </View>

      {/* Selected Period Income / Expense Micro-Breakdown */}
      {activePoint ? (
        <View
          style={[
            styles.detailPill,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.income }]}>
            In +{formatMoney(activePoint.incomeMinor, currencyCode, { compact: true, masked: hideBalances })}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>·</Text>
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.expense }]}>
            Out −{formatMoney(activePoint.expenseMinor, currencyCode, { compact: true, masked: hideBalances })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: SPACING.xs,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  readoutLeft: {
    gap: 2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  svgWrap: {
    width: '100%',
    position: 'relative',
  },
  touchOverlay: {
    flexDirection: 'row',
  },
  touchSlot: {
    flex: 1,
    height: '100%',
  },
  xAxisRow: {
    flexDirection: 'row',
  },
  xLabelSlot: {
    flex: 1,
    alignItems: 'center',
  },
  xLabel: {
    fontSize: 10.5,
  },
  detailPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
});
