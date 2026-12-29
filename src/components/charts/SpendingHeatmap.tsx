import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { ChevronRight } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import type { HeatmapDay } from '@/types/analytics';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { formatFullDate } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { formatMoney } from '@/utils/money';
import { useChartReveal } from './useChartReveal';

function AnimatedHeatmapRow({
  rowIdx,
  triggerKey,
  children,
}: {
  rowIdx: number;
  triggerKey: string;
  children: React.ReactNode;
}) {
  const reveal = useChartReveal(triggerKey, {
    duration: 420,
    delay: Math.min(rowIdx * 55, 260),
  });
  const animStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [{ translateY: interpolate(reveal.value, [0, 1], [8, 0]) }],
  }));
  return <Animated.View style={[styles.gridRow, animStyle]}>{children}</Animated.View>;
}

export interface SpendingHeatmapProps {
  days: readonly HeatmapDay[];
  currencyCode: string;
  hideBalances?: boolean;
  onSelectDay?: (day: HeatmapDay) => void;
  onPressDayDetail?: (day: HeatmapDay) => void;
}

const WEEKDAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  if (full.length !== 6) {
    return hex;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return hex;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function SpendingHeatmap({
  days,
  currencyCode,
  hideBalances = false,
  onSelectDay,
  onPressDayDetail,
}: SpendingHeatmapProps) {
  const { colors, isDark } = useTheme();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const intensityPalette = useMemo(
    () =>
      isDark
        ? [
            colors.surfaceSubtle,
            hexToRgba(colors.accent, 0.2),
            hexToRgba(colors.accent, 0.44),
            hexToRgba(colors.accent, 0.7),
            colors.accent,
          ]
        : [
            colors.surfaceSubtle,
            hexToRgba(colors.accent, 0.16),
            hexToRgba(colors.accent, 0.36),
            hexToRgba(colors.accent, 0.62),
            colors.accent,
          ],
    [colors.surfaceSubtle, colors.accent, isDark],
  );

  // Organize into 7-column rows aligned by Monday=0..Sunday=6
  const rows = useMemo(() => {
    if (days.length === 0) return [];
    const leadingBlanks = days[0].weekday;
    const flat: (HeatmapDay | null)[] = [
      ...Array.from({ length: leadingBlanks }, () => null),
      ...days,
    ];
    while (flat.length % 7 !== 0) {
      flat.push(null);
    }
    const grouped: (HeatmapDay | null)[][] = [];
    for (let i = 0; i < flat.length; i += 7) {
      grouped.push(flat.slice(i, i + 7));
    }
    return grouped;
  }, [days]);

  const activeDay = useMemo(() => {
    if (selectedKey) {
      const found = days.find((d) => d.dateKey === selectedKey);
      if (found) return found;
    }
    // Default to highest spend day if any, otherwise last day
    const highest = days.reduce<HeatmapDay | null>(
      (best, d) => (!best || d.expenseMinor > best.expenseMinor ? d : best),
      null,
    );
    return highest && highest.expenseMinor > 0 ? highest : days[days.length - 1] ?? null;
  }, [days, selectedKey]);

  const handlePressDay = (day: HeatmapDay) => {
    haptics.selection();
    setSelectedKey(day.dateKey);
    onSelectDay?.(day);
  };

  if (days.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
          No daily spending data to display.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      {/* Weekday header */}
      <View style={styles.gridRow}>
        {WEEKDAY_LABELS.map((label, idx) => (
          <View key={`${label}_${idx}`} style={styles.headerCell}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>{label}</Text>
          </View>
        ))}
      </View>

      {/* Matrix rows */}
      <View style={styles.matrix}>
        {rows.map((row, rowIdx) => (
          <AnimatedHeatmapRow
            key={`row_${rowIdx}`}
            rowIdx={rowIdx}
            triggerKey={`${days.length}:${days[0]?.dateKey ?? ''}:${days[days.length - 1]?.dateKey ?? ''}`}
          >
            {row.map((day, colIdx) => {
              if (!day) {
                return <View key={`blank_${rowIdx}_${colIdx}`} style={styles.cellSlot} />;
              }
              const isSelected = activeDay?.dateKey === day.dateKey;
              const bg = intensityPalette[day.intensity];
              const isHighContrast = day.intensity >= 3;

              return (
                <Pressable
                  key={day.dateKey}
                  onPress={() => handlePressDay(day)}
                  style={[
                    styles.cellSlot,
                    styles.dayCell,
                    {
                      backgroundColor: bg,
                      borderColor: isSelected ? colors.textPrimary : 'transparent',
                      borderWidth: isSelected ? 1.5 : 0,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${formatFullDate(day.dateKey)}: ${formatMoney(day.expenseMinor, currencyCode, { masked: hideBalances })}, ${day.transactionCount} transactions`}
                >
                  <SelectionLabel
                    selected={isSelected}
                    style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: isHighContrast ? colors.onAccent : colors.textSecondary, fontWeight: '500', fontSize: 11 }]}
                    selectedStyle={{ fontWeight: '700' }}
                  >
                    {day.dayOfMonth}
                  </SelectionLabel>
                </Pressable>
              );
            })}
          </AnimatedHeatmapRow>
        ))}
      </View>

      {/* Footer detail + scale legend */}
      <View style={styles.footer}>
        {activeDay ? (() => {
          const canOpenDetail = Boolean(onPressDayDetail && activeDay.transactionCount > 0);
          const dateLabel = formatFullDate(`${activeDay.dateKey}T12:00:00`);
          const txLabel = `${activeDay.transactionCount} ${activeDay.transactionCount === 1 ? 'tx' : 'txs'}`;
          const content = (
            <>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                {dateLabel}
              </Text>
              <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                {formatMoney(activeDay.expenseMinor, currencyCode, { masked: hideBalances })}
              </Text>
              <View style={styles.txActionRow}>
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: canOpenDetail ? colors.accent : colors.textTertiary,
                      fontWeight: canOpenDetail ? '600' : '400',
                    },
                  ]}
                >
                  {txLabel}
                </Text>
                {canOpenDetail ? (
                  <ChevronRight size={13} color={colors.accent} strokeWidth={2.3} />
                ) : null}
              </View>
            </>
          );

          return canOpenDetail ? (
            <Pressable
              onPress={() => {
                haptics.selection();
                onPressDayDetail?.(activeDay);
              }}
              accessibilityRole="button"
              accessibilityLabel={`View ${activeDay.transactionCount} ${activeDay.transactionCount === 1 ? 'transaction' : 'transactions'} on ${dateLabel}`}
              style={({ pressed }) => [
                styles.detailPill,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.hairline,
                },
              ]}
            >
              {content}
            </Pressable>
          ) : (
            <View
              style={[
                styles.detailPill,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.hairline },
              ]}
            >
              {content}
            </View>
          );
        })() : null}

        <View style={styles.scaleRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
            Less
          </Text>
          {intensityPalette.map((color, idx) => (
            <View
              key={`scale_${idx}`}
              style={[styles.scaleSwatch, { backgroundColor: color }]}
            />
          ))}
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
            More
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: SPACING.xs,
  },
  matrix: {
    gap: 6,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 6,
  },
  headerCell: {
    flex: 1,
    alignItems: 'center',
    paddingBottom: 2,
  },
  cellSlot: {
    flex: 1,
    aspectRatio: 1,
    maxHeight: 40,
  },
  dayCell: {
    borderRadius: RADII.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    marginTop: SPACING.xs,
    gap: SPACING.xs,
  },
  detailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  txActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  scaleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  scaleSwatch: {
    width: 11,
    height: 11,
    borderRadius: 3,
  },
  emptyWrap: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
  },
});
