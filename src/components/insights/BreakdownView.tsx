import { openScreen } from '@/utils/openScreen';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronRight, Repeat, ShoppingBag } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Card, Divider, EmptyState, StackedAllocationBar } from '@/components/ui';
import {
  ChartCard,
  HorizontalBarBreakdown,
  type HorizontalBarItem,
} from '@/components/charts';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import type {
  CategoryBreakdownItem,
  FinanceAnalyticsBundle,
  MerchantBreakdownItem,
} from '@/types/analytics';
import { formatMoney, formatPercentage } from '@/utils/money';
import { haptics } from '@/utils/haptics';

export interface BreakdownViewProps {
  bundle: FinanceAnalyticsBundle;
  baseCurrency: string;
  masked: boolean;
  onPressCategory: (item: CategoryBreakdownItem) => void;
  onPressMerchant: (merchant: MerchantBreakdownItem) => void;
}

export function BreakdownView({
  bundle,
  baseCurrency,
  masked,
  onPressCategory,
  onPressMerchant,
}: BreakdownViewProps) {
  const { colors } = useTheme();
  const { isWideLayout } = useResponsive();

  const { recurringMinor, oneTimeMinor, recurringPct } = bundle.recurringVsOneTime;
  const totalSplitMinor = recurringMinor + oneTimeMinor;
  const oneTimePct = Math.max(0, 100 - recurringPct);

  const categoryItems = useMemo<HorizontalBarItem[]>(
    () =>
      bundle.categoryBreakdown.map((c, idx) => ({
        id: c.categoryId,
        label: c.categoryName,
        sublabel:
          c.previousAmountMinor > 0
            ? `Prior: ${formatMoney(c.previousAmountMinor, baseCurrency, { compact: true, masked })}`
            : `${c.transactionCount} ${c.transactionCount === 1 ? 'entry' : 'entries'}`,
        amountMinor: c.amountMinor,
        sharePct: c.sharePct,
        icon: c.icon,
        color: colors.chartSeries[idx % colors.chartSeries.length],
        badgeText: c.deltaPct !== null ? formatPercentage(c.deltaPct, 0, true) : undefined,
      })),
    [bundle.categoryBreakdown, baseCurrency, colors.chartSeries, masked],
  );

  const topMerchants = useMemo(() => bundle.merchants.slice(0, 6), [bundle.merchants]);

  return (
    <View style={[styles.root, isWideLayout && styles.rootWide]}>
      <View style={isWideLayout ? styles.wideRow : styles.singleStack}>
      {/* 1. Spending Mix: Fixed vs Variable Split Card */}
      {totalSplitMinor > 0 ? (
        <View style={isWideLayout ? styles.wideCol : undefined}>
        <Card style={[styles.mixCard, isWideLayout && styles.stretchCard]}>
          <View
            style={[
              styles.sectionTop,
              isWideLayout && {
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.hairline,
                paddingBottom: SPACING.sm,
              },
            ]}
          >
            <View>
              <Text style={[TYPOGRAPHY.eyebrow, styles.eyebrow, { color: colors.textTertiary }]}>
                SPENDING MIX
              </Text>
              <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700' }]}>
                Fixed vs Variable
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
              {formatMoney(totalSplitMinor, baseCurrency, { compact: true, masked })} total
            </Text>
          </View>

          <StackedAllocationBar
            height={10}
            segments={[
              { key: 'fixed', sharePct: recurringPct, color: colors.accent },
              { key: 'variable', sharePct: oneTimePct, color: colors.chartSecondary },
            ]}
          />

          <View style={styles.mixGrid}>
            <View style={[styles.mixTile, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <View style={styles.mixTileTop}>
                <Repeat size={13} color={colors.accent} strokeWidth={2.2} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  Fixed
                </Text>
                <Text style={[styles.mixPct, TABULAR_NUMS, { color: colors.accent }]}>
                  {Math.round(recurringPct)}%
                </Text>
              </View>
              <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}>
                {formatMoney(recurringMinor, baseCurrency, { compact: true, masked })}
              </Text>
              <Text style={[styles.mixSub, { color: colors.textTertiary }]} numberOfLines={1}>
                Bills & subscriptions
              </Text>
            </View>

            <View style={[styles.mixTile, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
              <View style={styles.mixTileTop}>
                <ShoppingBag size={13} color={colors.textSecondary} strokeWidth={2.2} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  Variable
                </Text>
                <Text style={[styles.mixPct, TABULAR_NUMS, { color: colors.textSecondary }]}>
                  {Math.round(oneTimePct)}%
                </Text>
              </View>
              <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}>
                {formatMoney(oneTimeMinor, baseCurrency, { compact: true, masked })}
              </Text>
              <Text style={[styles.mixSub, { color: colors.textTertiary }]} numberOfLines={1}>
                Everyday spending
              </Text>
            </View>
          </View>
        </Card>
        </View>
      ) : null}

      {/* 2. Budgets 2-Column Tile Grid */}
      {isWideLayout ? (
        <View style={styles.wideCol}>
          <Card style={[styles.wideSectionCard, styles.stretchCard]}>
            <View
              style={[
                styles.sectionTop,
                {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: colors.hairline,
                  paddingBottom: SPACING.sm,
                },
              ]}
            >
              <View>
                <Text style={[TYPOGRAPHY.eyebrow, styles.eyebrow, { color: colors.textTertiary }]}>
                  BUDGETS
                </Text>
                <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700' }]}>
                  Budget Health
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  openScreen('/budgets');
                }}
                hitSlop={8}
              >
                <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                  Manage
                </Text>
              </Pressable>
            </View>

            {bundle.budgetStatuses.length === 0 ? (
              <EmptyState
                icon="target"
                title="No active budgets"
                description="Create a monthly or weekly cap to track how close you are to your limits."
                actionLabel="Create Budget"
                onAction={() => openScreen('/budgets')}
                style={{ paddingVertical: SPACING.sm }}
              />
            ) : (
              <View style={styles.budgetGrid}>
                {bundle.budgetStatuses.map((b) => {
                  const statusColor =
                    b.health === 'exceeded'
                      ? colors.expense
                      : b.health === 'approaching'
                        ? colors.warning
                        : colors.income;
                  const fillPct = Math.min(100, Math.max(2, b.utilizationPct));
                  return (
                    <Pressable
                      key={b.budgetId}
                      onPress={() => {
                        haptics.selection();
                        openScreen('/budgets');
                      }}
                      style={[
                        styles.budgetTile,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.budgetTileTop}>
                        <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                        <Text
                          style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}
                          numberOfLines={1}
                        >
                          {b.name}
                        </Text>
                      </View>

                      <Text style={[styles.budgetPctBig, TABULAR_NUMS, { color: statusColor }]}>
                        {Math.round(b.utilizationPct)}%
                      </Text>

                      <View style={[styles.thinTrack, { backgroundColor: colors.hairline }]}>
                        <View
                          style={[
                            styles.thinFill,
                            { width: `${fillPct}%`, backgroundColor: statusColor },
                          ]}
                        />
                      </View>

                      <Text
                        style={[styles.budgetTileFoot, TABULAR_NUMS, { color: colors.textTertiary }]}
                        numberOfLines={1}
                      >
                        {formatMoney(b.spentMinor, baseCurrency, { compact: true, masked })} /{' '}
                        {formatMoney(b.effectiveLimitMinor, baseCurrency, { compact: true, masked })}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Card>
        </View>
      ) : (
      <View style={styles.groupBlock}>
        <View style={styles.groupHeaderRow}>
          <View>
            <Text style={[TYPOGRAPHY.eyebrow, styles.eyebrow, { color: colors.textTertiary }]}>
              BUDGETS
            </Text>
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700' }]}>
              Budget Health
            </Text>
          </View>
          <Pressable
            onPress={() => {
              haptics.selection();
              openScreen('/budgets');
            }}
            hitSlop={8}
          >
            <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
              Manage
            </Text>
          </Pressable>
        </View>

        {bundle.budgetStatuses.length === 0 ? (
          <Card>
            <EmptyState
              icon="target"
              title="No active budgets"
              description="Create a monthly or weekly cap to track how close you are to your limits."
              actionLabel="Create Budget"
              onAction={() => openScreen('/budgets')}
              style={{ paddingVertical: SPACING.md }}
            />
          </Card>
        ) : (
          <View style={styles.budgetGrid}>
            {bundle.budgetStatuses.map((b) => {
              const statusColor =
                b.health === 'exceeded'
                  ? colors.expense
                  : b.health === 'approaching'
                    ? colors.warning
                    : colors.income;
              const fillPct = Math.min(100, Math.max(2, b.utilizationPct));
              return (
                <Pressable
                  key={b.budgetId}
                  onPress={() => {
                    haptics.selection();
                    openScreen('/budgets');
                  }}
                  style={[
                    styles.budgetTile,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.budgetTileTop}>
                    <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}
                      numberOfLines={1}
                    >
                      {b.name}
                    </Text>
                  </View>

                  <Text style={[styles.budgetPctBig, TABULAR_NUMS, { color: statusColor }]}>
                    {Math.round(b.utilizationPct)}%
                  </Text>

                  <View style={[styles.thinTrack, { backgroundColor: colors.hairline }]}>
                    <View
                      style={[
                        styles.thinFill,
                        { width: `${fillPct}%`, backgroundColor: statusColor },
                      ]}
                    />
                  </View>

                  <Text
                    style={[styles.budgetTileFoot, TABULAR_NUMS, { color: colors.textTertiary }]}
                    numberOfLines={1}
                  >
                    {formatMoney(b.spentMinor, baseCurrency, { compact: true, masked })} /{' '}
                    {formatMoney(b.effectiveLimitMinor, baseCurrency, { compact: true, masked })}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
      )}
      </View>

      <View style={isWideLayout ? styles.wideRow : styles.singleStack}>
      {/* 3. Category Breakdown (Ribbon + Clean Rows) */}
      <View style={isWideLayout ? styles.wideCol : undefined}>
      <ChartCard
        eyebrow="CATEGORIES"
        title="Category Comparison"
        subtitle="Tap any category to inspect transactions"
        isEmpty={categoryItems.length === 0}
        style={isWideLayout ? styles.stretchCard : undefined}
      >
        <View style={{ gap: SPACING.sm }}>
          <StackedAllocationBar
            height={7}
            segments={bundle.categoryBreakdown.slice(0, 6).map((c, idx) => ({
              key: c.categoryId,
              sharePct: c.sharePct,
              color: colors.chartSeries[idx % colors.chartSeries.length],
            }))}
          />
          <HorizontalBarBreakdown
            items={categoryItems}
            currencyCode={baseCurrency}
            hideBalances={masked}
            onPressItem={(item) => {
              const found = bundle.categoryBreakdown.find((c) => c.categoryId === item.id);
              if (found) onPressCategory(found);
            }}
          />
        </View>
      </ChartCard>
      </View>

      {/* 4. Top Merchants — Clean Ranked Leaderboard (No Bars) */}
      {isWideLayout ? (
        <View style={styles.wideCol}>
          <Card padding="none" style={[styles.wideMerchantsCard, styles.stretchCard]}>
            <View
              style={[
                styles.wideCardHeader,
                topMerchants.length > 0 && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: colors.hairline,
                },
              ]}
            >
              <Text style={[TYPOGRAPHY.eyebrow, styles.eyebrow, { color: colors.textTertiary }]}>
                MERCHANTS
              </Text>
              <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700' }]}>
                Top Places
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 3 }]}>
                Tap any place to inspect visits
              </Text>
            </View>

            {topMerchants.length === 0 ? (
              <View style={{ padding: SPACING.md }}>
                <EmptyState
                  icon="shopping-bag"
                  title="No merchants yet"
                  description="Merchant rankings appear here as you log expenses."
                  style={{ paddingVertical: SPACING.md }}
                />
              </View>
            ) : (
              topMerchants.map((m, idx) => (
                <React.Fragment key={m.merchant}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      onPressMerchant(m);
                    }}
                    style={({ pressed }) => [
                      styles.merchantRow,
                      pressed && { backgroundColor: colors.surfacePressed },
                    ]}
                  >
                    <View
                      style={[
                        styles.rankBadge,
                        {
                          backgroundColor: idx === 0 ? colors.accentSoft : colors.surfaceSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.rankText,
                          TABULAR_NUMS,
                          { color: idx === 0 ? colors.accent : colors.textSecondary },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </View>

                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                        numberOfLines={1}
                      >
                        {m.merchant}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        {m.transactionCount} {m.transactionCount === 1 ? 'visit' : 'visits'} ·{' '}
                        {formatPercentage(m.sharePct, 0)} of spend
                      </Text>
                    </View>

                    <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}>
                      {formatMoney(m.amountMinor, baseCurrency, { masked })}
                    </Text>
                    <ChevronRight size={15} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>
                  {idx < topMerchants.length - 1 ? <Divider inset={56} /> : null}
                </React.Fragment>
              ))
            )}
          </Card>
        </View>
      ) : (
      <View style={styles.groupBlock}>
        <View style={styles.groupHeaderRow}>
          <View>
            <Text style={[TYPOGRAPHY.eyebrow, styles.eyebrow, { color: colors.textTertiary }]}>
              MERCHANTS
            </Text>
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700' }]}>
              Top Places
            </Text>
          </View>
        </View>

        {topMerchants.length === 0 ? (
          <Card>
            <EmptyState
              icon="shopping-bag"
              title="No merchants yet"
              description="Merchant rankings appear here as you log expenses."
              style={{ paddingVertical: SPACING.md }}
            />
          </Card>
        ) : (
          <Card padding="none" style={{ overflow: 'hidden' }}>
            {topMerchants.map((m, idx) => (
              <React.Fragment key={m.merchant}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    onPressMerchant(m);
                  }}
                  style={({ pressed }) => [
                    styles.merchantRow,
                    pressed && { backgroundColor: colors.surfacePressed },
                  ]}
                >
                  <View
                    style={[
                      styles.rankBadge,
                      {
                        backgroundColor: idx === 0 ? colors.accentSoft : colors.surfaceSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.rankText,
                        TABULAR_NUMS,
                        { color: idx === 0 ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {idx + 1}
                    </Text>
                  </View>

                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                      numberOfLines={1}
                    >
                      {m.merchant}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {m.transactionCount} {m.transactionCount === 1 ? 'visit' : 'visits'} ·{' '}
                      {formatPercentage(m.sharePct, 0)} of spend
                    </Text>
                  </View>

                  <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}>
                    {formatMoney(m.amountMinor, baseCurrency, { masked })}
                  </Text>
                  <ChevronRight size={15} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
                {idx < topMerchants.length - 1 ? <Divider inset={56} /> : null}
              </React.Fragment>
            ))}
          </Card>
        )}
      </View>
      )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.lg },
  rootWide: { gap: SPACING.md },
  singleStack: { gap: SPACING.lg },
  wideRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SPACING.md,
  },
  wideCol: {
    flex: 1,
    minWidth: 0,
  },
  stretchCard: {
    flex: 1,
  },
  wideSectionCard: {
    gap: SPACING.sm,
  },
  wideMerchantsCard: {
    overflow: 'hidden',
  },
  wideCardHeader: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  eyebrow: {
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  mixCard: { gap: SPACING.sm },
  sectionTop: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  mixGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  mixTile: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 4,
  },
  mixTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  mixPct: {
    marginLeft: 'auto',
    fontSize: 12,
    fontWeight: '700',
  },
  mixSub: {
    fontSize: 11,
  },
  groupBlock: {
    gap: SPACING.sm,
  },
  groupHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  budgetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  budgetTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 13,
    gap: 7,
  },
  budgetTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  budgetPctBig: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '800',
  },
  thinTrack: {
    width: '100%',
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  thinFill: {
    height: '100%',
    borderRadius: 2,
  },
  budgetTileFoot: {
    fontSize: 11,
  },
  merchantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
