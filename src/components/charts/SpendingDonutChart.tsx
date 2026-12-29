import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, G } from 'react-native-svg';
import type { CategoryBreakdownItem } from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney, formatPercentage } from '@/utils/money';
import { useChartReveal } from './useChartReveal';

export interface SpendingDonutChartProps {
  items: readonly CategoryBreakdownItem[];
  currencyCode: string;
  size?: number;
  strokeWidth?: number;
  hideBalances?: boolean;
  selectedCategoryId?: string | null;
  onSelectCategory?: (item: CategoryBreakdownItem | null) => void;
  onPressCategoryDetail?: (item: CategoryBreakdownItem) => void;
  maxLegendItems?: number;
}

export function SpendingDonutChart({
  items,
  currencyCode,
  size = 188,
  strokeWidth = 20,
  hideBalances = false,
  selectedCategoryId,
  onSelectCategory,
  onPressCategoryDetail,
  maxLegendItems = 6,
}: SpendingDonutChartProps) {
  const { colors } = useTheme();
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);

  const activeId =
    selectedCategoryId !== undefined ? selectedCategoryId : internalSelectedId;

  const totalMinor = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(0, item.amountMinor), 0),
    [items],
  );
  const reveal = useChartReveal(`${items.length}:${totalMinor}`, { duration: 620 });
  const ringAnimStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [
      { scale: interpolate(reveal.value, [0, 1], [0.86, 1]) },
      { rotate: `${interpolate(reveal.value, [0, 1], [-28, 0])}deg` },
    ],
  }));

  const center = size / 2;
  const radius = (size - strokeWidth - 8) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (totalMinor <= 0) return [];
    const gapLen = items.length > 1 ? 3.5 : 0;
    let cumulativeFraction = 0;

    return items.map((item, idx) => {
      const fraction = Math.max(0, item.amountMinor) / totalMinor;
      const startFraction = cumulativeFraction;
      const endFraction = cumulativeFraction + fraction;
      const rawLength = fraction * circumference;
      const dashLength = Math.max(2, rawLength - gapLen);
      const rotationDeg = startFraction * 360 - 90;
      cumulativeFraction = endFraction;

      const color = colors.chartSeries[idx % colors.chartSeries.length];
      return {
        item,
        color,
        dashLength,
        rotationDeg,
        startFraction,
        endFraction,
      };
    });
  }, [items, totalMinor, circumference, colors.chartSeries]);

  const selectedSegment = segments.find((s) => s.item.categoryId === activeId) ?? null;

  const handleToggleSelect = (item: CategoryBreakdownItem) => {
    haptics.selection();
    const next = activeId === item.categoryId ? null : item;
    if (selectedCategoryId === undefined) {
      setInternalSelectedId(next?.categoryId ?? null);
    }
    onSelectCategory?.(next);
  };

  // Hit-test the donut ring by polar angle instead of per-Circle onPress:
  // each SVG Circle spans 360° (masked only visually by strokeDasharray), so
  // native SVG hit-testing always routes taps to the last (smallest) circle.
  const handleRingPress = (event: GestureResponderEvent) => {
    if (segments.length === 0) return;
    const nativeEvent = event.nativeEvent as GestureResponderEvent['nativeEvent'] & {
      offsetX?: number;
      offsetY?: number;
    };
    const x = typeof nativeEvent.locationX === 'number' ? nativeEvent.locationX : nativeEvent.offsetX;
    const y = typeof nativeEvent.locationY === 'number' ? nativeEvent.locationY : nativeEvent.offsetY;
    if (typeof x !== 'number' || typeof y !== 'number') return;

    const dx = x - center;
    const dy = y - center;
    const dist = Math.hypot(dx, dy);
    const innerHit = Math.max(0, radius - strokeWidth / 2 - 10);
    const outerHit = radius + strokeWidth / 2 + 10;
    if (dist < innerHit || dist > outerHit) return;

    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const tapFraction = (deg % 360) / 360;

    const hit =
      segments.find(
        (seg) => tapFraction >= seg.startFraction && tapFraction < seg.endFraction,
      ) ?? segments[segments.length - 1];
    if (hit) {
      handleToggleSelect(hit.item);
    }
  };

  if (items.length === 0 || totalMinor <= 0) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
          No expenses recorded for this period.
        </Text>
      </View>
    );
  }

  const legendItems = segments.slice(0, maxLegendItems);

  return (
    <View style={styles.container}>
      <View
        style={[styles.ringContainer, { width: size, height: size }]}
        accessible
        accessibilityLabel={`Spending breakdown donut chart. Total ${formatMoney(totalMinor, currencyCode, { masked: hideBalances })}. Top category ${items[0].categoryName} at ${formatPercentage(items[0].sharePct, 0)}.`}
      >
        <Pressable
          onPress={handleRingPress}
          style={{ width: size, height: size }}
          accessibilityRole="button"
          accessibilityLabel="Select a spending category on the chart"
        >
          <Animated.View style={ringAnimStyle} pointerEvents="none">
            <Svg width={size} height={size}>
              <Circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={colors.surfaceSubtle}
                strokeWidth={strokeWidth}
              />
              <G>
                {segments.map((seg) => {
                  const isSelected = activeId === seg.item.categoryId;
                  const isDimmed = activeId !== null && !isSelected;
                  return (
                    <Circle
                      key={seg.item.categoryId}
                      cx={center}
                      cy={center}
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isSelected ? strokeWidth + 3.5 : strokeWidth}
                      strokeDasharray={`${seg.dashLength} ${circumference}`}
                      strokeLinecap="butt"
                      opacity={isDimmed ? 0.3 : 1}
                      transform={`rotate(${seg.rotationDeg} ${center} ${center})`}
                    />
                  );
                })}
              </G>
            </Svg>
          </Animated.View>
        </Pressable>

        <Pressable
          onPress={() => {
            if (selectedSegment) {
              if (onPressCategoryDetail) {
                haptics.light();
                onPressCategoryDetail(selectedSegment.item);
              } else {
                handleToggleSelect(selectedSegment.item);
              }
            }
          }}
          style={styles.centerOverlay}
          accessibilityRole="button"
          accessibilityLabel={
            selectedSegment
              ? `${selectedSegment.item.categoryName}: ${formatMoney(selectedSegment.item.amountMinor, currencyCode, { masked: hideBalances })}`
              : `Total spending: ${formatMoney(totalMinor, currencyCode, { masked: hideBalances })}`
          }
        >
          <Text
            style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {selectedSegment ? selectedSegment.item.categoryName : 'Total Spend'}
          </Text>
          <Text
            style={[TYPOGRAPHY.amountLg, TABULAR_NUMS, { color: colors.textPrimary }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatMoney(
              selectedSegment ? selectedSegment.item.amountMinor : totalMinor,
              currencyCode,
              { masked: hideBalances, compact: totalMinor >= 10_000_000 },
            )}
          </Text>
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
            {selectedSegment
              ? `${formatPercentage(selectedSegment.item.sharePct, 1)} (${selectedSegment.item.transactionCount} tx)`
              : `${items.length} ${items.length === 1 ? 'category' : 'categories'}`}
          </Text>
        </Pressable>
      </View>

      <View style={styles.legend}>
        {legendItems.map((seg) => {
          const isSelected = activeId === seg.item.categoryId;
          return (
            <Pressable
              key={seg.item.categoryId}
              onPress={() => isSelected && onPressCategoryDetail ? onPressCategoryDetail(seg.item) : handleToggleSelect(seg.item)}
              onLongPress={() => {
                if (onPressCategoryDetail) {
                  haptics.light();
                  onPressCategoryDetail(seg.item);
                }
              }}
              style={({ pressed }) => [
                styles.legendRow,
                {
                  backgroundColor: isSelected
                    ? colors.surfaceSubtle
                    : pressed
                      ? colors.surfacePressed
                      : 'transparent',
                  borderColor: isSelected ? colors.borderStrong : 'transparent',
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${seg.item.categoryName}, ${formatPercentage(seg.item.sharePct, 1)}, ${formatMoney(seg.item.amountMinor, currencyCode, { masked: hideBalances })}`}
            >
              <View style={styles.legendLeft}>
                <View style={[styles.dot, { backgroundColor: seg.color }]} />
                <SelectionLabel
                  selected={isSelected}
                  style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '500' }]}
                  selectedStyle={{ fontWeight: '600' }}
                  numberOfLines={1}
                >
                  {seg.item.categoryName}
                </SelectionLabel>
              </View>

              <View style={styles.legendRight}>
                <Text
                  style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}
                >
                  {formatPercentage(seg.item.sharePct, 0)}
                </Text>
                <Text
                  style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}
                >
                  {formatMoney(seg.item.amountMinor, currencyCode, { masked: hideBalances })}
                </Text>
                {onPressCategoryDetail && isSelected ? (
                  <View style={[styles.drillBadge, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.accent }]}>View</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: SPACING.md,
  },
  ringContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '66%',
    gap: 2,
  },
  legend: {
    width: '100%',
    gap: 4,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 40,
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flex: 1,
    paddingRight: SPACING.sm,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: RADII.pill,
  },
  legendRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  drillBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  emptyWrap: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
  },
});
