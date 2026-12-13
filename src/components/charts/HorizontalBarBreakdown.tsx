import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { ChevronRight } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { formatMoney, formatPercentage } from '@/utils/money';
import { useChartReveal } from './useChartReveal';

function AnimatedProgressFill({
  fillPct,
  color,
  index,
  triggerKey,
}: {
  fillPct: number;
  color: string;
  index: number;
  triggerKey: string;
}) {
  const reveal = useChartReveal(triggerKey, {
    duration: 520,
    delay: Math.min(index * 45, 280),
  });
  const animStyle = useAnimatedStyle(() => ({
    width: `${fillPct * reveal.value}%`,
  }), [fillPct]);

  return <Animated.View style={[styles.simpleFill, { backgroundColor: color }, animStyle]} />;
}

export interface HorizontalBarItem {
  id: string;
  label: string;
  sublabel?: string;
  amountMinor: number;
  /** Optional target / budget cap for Budget vs Actual ratio bars */
  secondaryAmountMinor?: number;
  sharePct?: number;
  color?: string;
  icon?: string;
  badgeText?: string;
}

export interface HorizontalBarBreakdownProps {
  items: readonly HorizontalBarItem[];
  currencyCode: string;
  hideBalances?: boolean;
  maxItems?: number;
  onPressItem?: (item: HorizontalBarItem) => void;
  emptyLabel?: string;
}

export function HorizontalBarBreakdown({
  items,
  currencyCode,
  hideBalances = false,
  maxItems = 8,
  onPressItem,
  emptyLabel = 'No items to display for this period.',
}: HorizontalBarBreakdownProps) {
  const { colors } = useTheme();
  const visible = maxItems > 0 ? items.slice(0, maxItems) : items;

  if (visible.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>{emptyLabel}</Text>
      </View>
    );
  }

  const maxAmount = visible.reduce((max, item) => Math.max(max, Math.abs(item.amountMinor)), 0);

  return (
    <View style={styles.list}>
      {visible.map((item, idx) => {
        let fillPct = 0;
        if (item.secondaryAmountMinor != null && item.secondaryAmountMinor > 0) {
          fillPct = Math.min(100, Math.max(2, (item.amountMinor / item.secondaryAmountMinor) * 100));
        } else if (maxAmount > 0) {
          fillPct = Math.min(100, Math.max(2, (Math.abs(item.amountMinor) / maxAmount) * 100));
        }

        const barColor = item.color ?? colors.chartSeries[idx % colors.chartSeries.length];
        const isInteractive = Boolean(onPressItem);

        const content = (
          <View style={styles.rowInner}>
            <View style={styles.topRow}>
              <View style={styles.labelGroup}>
                {item.icon ? (
                  <View style={[styles.iconWrap, { backgroundColor: colors.surfaceSubtle }]}>
                    <AppIcon name={item.icon} size={14} color={colors.textSecondary} />
                  </View>
                ) : (
                  <View style={[styles.dotIndicator, { backgroundColor: barColor }]} />
                )}
                <View style={styles.labelTextCol}>
                  <Text
                    style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                  {item.sublabel ? (
                    <Text
                      style={[styles.sublabel, { color: colors.textTertiary }]}
                      numberOfLines={1}
                    >
                      {item.sublabel}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={styles.rightCluster}>
                <View style={styles.valueGroup}>
                  <Text
                    style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}
                    numberOfLines={1}
                  >
                    {formatMoney(item.amountMinor, currencyCode, { masked: hideBalances })}
                  </Text>
                  {item.secondaryAmountMinor != null ? (
                    <Text
                      style={[styles.sublabel, TABULAR_NUMS, { color: colors.textTertiary }]}
                      numberOfLines={1}
                    >
                      of {formatMoney(item.secondaryAmountMinor, currencyCode, { masked: hideBalances })}
                    </Text>
                  ) : item.badgeText ? (
                    <Text
                      style={[styles.sublabel, TABULAR_NUMS, { color: colors.textSecondary, fontWeight: '600' }]}
                      numberOfLines={1}
                    >
                      {item.badgeText}
                    </Text>
                  ) : item.sharePct != null ? (
                    <Text
                      style={[styles.sublabel, TABULAR_NUMS, { color: colors.textTertiary }]}
                      numberOfLines={1}
                    >
                      {formatPercentage(item.sharePct, 0)}
                    </Text>
                  ) : null}
                </View>
                {isInteractive ? (
                  <ChevronRight size={14} color={colors.textTertiary} strokeWidth={2} />
                ) : null}
              </View>
            </View>

            <View style={[styles.simpleTrack, { backgroundColor: colors.hairline }]}>
              <AnimatedProgressFill
                fillPct={fillPct}
                color={barColor}
                index={idx}
                triggerKey={`${visible.length}:${maxAmount}:${item.id}:${item.amountMinor}`}
              />
            </View>
          </View>
        );

        const divider =
          idx < visible.length - 1 ? (
            <View style={[styles.rowDivider, { backgroundColor: colors.hairline }]} />
          ) : null;

        if (!isInteractive) {
          return (
            <React.Fragment key={item.id}>
              <View
                accessible
                accessibilityLabel={`${item.label}: ${formatMoney(item.amountMinor, currencyCode, { masked: hideBalances })}`}
                style={styles.rowStatic}
              >
                {content}
              </View>
              {divider}
            </React.Fragment>
          );
        }

        return (
          <React.Fragment key={item.id}>
            <Pressable
              onPress={() => {
                haptics.selection();
                onPressItem?.(item);
              }}
              style={({ pressed }) => [
                styles.rowPressable,
                {
                  backgroundColor: pressed ? colors.surfacePressed : 'transparent',
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${item.label}: ${formatMoney(item.amountMinor, currencyCode, { masked: hideBalances })}`}
            >
              {content}
            </Pressable>
            {divider}
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    width: '100%',
  },
  rowStatic: {
    paddingVertical: 10,
  },
  rowPressable: {
    paddingVertical: 10,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: RADII.sm,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  rowInner: {
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  labelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotIndicator: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginHorizontal: 3,
  },
  labelTextCol: {
    flex: 1,
    gap: 2,
  },
  sublabel: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '400',
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  valueGroup: {
    alignItems: 'flex-end',
    gap: 1,
  },
  simpleTrack: {
    width: '100%',
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  simpleFill: {
    height: '100%',
    borderRadius: 2,
    opacity: 0.85,
  },
  emptyWrap: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
  },
});
