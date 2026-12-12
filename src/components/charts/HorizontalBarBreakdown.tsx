import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { formatMoney, formatPercentage } from '@/utils/money';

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
                ) : null}
                <View style={styles.labelTextCol}>
                  <Text
                    style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                  {item.sublabel ? (
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}
                      numberOfLines={1}
                    >
                      {item.sublabel}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View style={styles.valueGroup}>
                <Text
                  style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {formatMoney(item.amountMinor, currencyCode, { masked: hideBalances })}
                </Text>
                {item.secondaryAmountMinor != null ? (
                  <Text
                    style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}
                    numberOfLines={1}
                  >
                    of {formatMoney(item.secondaryAmountMinor, currencyCode, { masked: hideBalances })}
                  </Text>
                ) : item.badgeText ? (
                  <Text
                    style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}
                    numberOfLines={1}
                  >
                    {item.badgeText}
                  </Text>
                ) : item.sharePct != null ? (
                  <Text
                    style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}
                    numberOfLines={1}
                  >
                    {formatPercentage(item.sharePct, 0)}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={[styles.track, { backgroundColor: colors.accentSoft }]}>
              <View
                style={[
                  styles.fill,
                  {
                    width: `${fillPct}%`,
                    backgroundColor: barColor,
                  },
                ]}
              />
            </View>
          </View>
        );

        if (!isInteractive) {
          return (
            <View
              key={item.id}
              accessible
              accessibilityLabel={`${item.label}: ${formatMoney(item.amountMinor, currencyCode, { masked: hideBalances })}`}
              style={styles.rowStatic}
            >
              {content}
            </View>
          );
        }

        return (
          <Pressable
            key={item.id}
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
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    width: '100%',
    gap: SPACING.sm,
  },
  rowStatic: {
    paddingVertical: 2,
  },
  rowPressable: {
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginHorizontal: -6,
    borderRadius: RADII.sm,
  },
  rowInner: {
    gap: 7,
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
    gap: SPACING.xs,
    flex: 1,
  },
  iconWrap: {
    width: 28,
    height: 28,
    borderRadius: RADII.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelTextCol: {
    flex: 1,
    gap: 1,
  },
  valueGroup: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  track: {
    width: '100%',
    height: 7,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  emptyWrap: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
  },
});
