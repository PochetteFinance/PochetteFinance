import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Search,
  Sparkles,
} from 'lucide-react-native';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { computeAnalyticsBundle } from '@/services/analytics/engine';
import { formatMoney, formatPercentage } from '@/utils/money';
import { formatShortDate, getPeriodRange } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { BrandLogo } from '@/components/BrandLogo';
import { ScrubLineChart } from '@/components/charts';
import {
  AnimatedBalance,
  Badge,
  Card,
  Divider,
  EmptyState,
  IconBadge,
  MetricPill,
  PeriodSelector,
  ScreenContainer,
  SectionHeader,
  SegmentedControl,
  TransactionRow,
  UndoBanner,
  WalletCard,
  type SelectablePeriodPreset,
} from '@/components/ui';

type BalanceMode = 'available' | 'net_worth';

const BALANCE_MODE_OPTIONS: readonly { value: BalanceMode; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'net_worth', label: 'Net Worth' },
];

export default function HomeDashboardScreen() {
  const { colors } = useTheme();
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const budgets = useFinanceStore((s) => s.budgets);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const confirmRecurringOccurrence = useFinanceStore((s) => s.confirmRecurringOccurrence);

  const [balanceMode, setBalanceMode] = useState<BalanceMode>('available');
  const [periodPreset, setPeriodPreset] = useState<SelectablePeriodPreset>('month');
  const [periodOffset, setPeriodOffset] = useState(0);
  const [confirmingRuleId, setConfirmingRuleId] = useState<string | null>(null);

  const baseCurrency = settings.baseCurrency;
  const masked = settings.hideBalances;

  const range = useMemo(
    () => getPeriodRange(periodPreset, periodOffset),
    [periodPreset, periodOffset],
  );

  const bundle = useMemo(
    () =>
      computeAnalyticsBundle({
        accounts,
        categories,
        transactions,
        budgets,
        recurringRules,
        exchangeRates,
        baseCurrency,
        range,
        savingsGoals,
      }),
    [
      accounts,
      categories,
      transactions,
      budgets,
      recurringRules,
      exchangeRates,
      baseCurrency,
      range,
      savingsGoals,
    ],
  );

  const activeAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !a.deletedAt && !a.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [accounts],
  );

  const accountMap = useMemo(() => {
    const map = new Map(accounts.map((a) => [a.id, a]));
    return map;
  }, [accounts]);

  const categoryMap = useMemo(() => {
    const map = new Map(categories.map((c) => [c.id, c]));
    return map;
  }, [categories]);

  const recentTransactions = useMemo(
    () =>
      transactions
        .filter((t) => !t.deletedAt)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        .slice(0, 6),
    [transactions],
  );

  const primaryBudget = useMemo(() => {
    if (bundle.budgetStatuses.length === 0) return null;
    const overall = bundle.budgetStatuses.find((b) => b.categoryId === null);
    return overall ?? bundle.budgetStatuses[0];
  }, [bundle.budgetStatuses]);

  const topCategories = useMemo(
    () => bundle.categoryBreakdown.slice(0, 4),
    [bundle.categoryBreakdown],
  );

  const topInsight = bundle.insights[0] ?? null;

  const upcomingRecurring = useMemo(
    () =>
      recurringRules
        .filter((r) => !r.deletedAt && !r.isPaused)
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
        .slice(0, 3),
    [recurringRules],
  );

  const activeGoals = useMemo(
    () =>
      savingsGoals
        .filter((g) => !g.deletedAt && !g.isArchived)
        .slice(0, 2),
    [savingsGoals],
  );

  const { summary } = bundle;
  const heroMinor =
    balanceMode === 'net_worth' ? summary.netWorthMinor : summary.availableBalanceMinor;

  const missingRateCount =
    summary.unconvertedAccountIds.length + summary.unconvertedTransactionCount;

  const handleConfirmRecurring = async (ruleId: string, dueDate: string) => {
    setConfirmingRuleId(ruleId);
    try {
      await confirmRecurringOccurrence(ruleId, dueDate);
      haptics.success();
    } catch {
      haptics.error();
    } finally {
      setConfirmingRuleId(null);
    }
  };

  return (
    <ScreenContainer scroll hasTabBar>
      {/* Minimal Executive Header */}
      <View style={styles.header}>
        <View style={styles.brandGroup}>
          <BrandLogo size={28} />
          <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, letterSpacing: -0.4 }]}>
            Mizan
          </Text>
          {settings.isDemoMode ? (
            <Pressable
              onPress={() => router.push('/(tabs)/more')}
              accessibilityRole="button"
              accessibilityLabel="Demo mode active"
            >
              <Badge label="DEMO" tone="warning" />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              haptics.selection();
              router.push('/assistant');
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Open AI financial assistant"
            style={[
              styles.headerBtn,
              { backgroundColor: colors.accentSoft, borderColor: colors.border },
            ]}
          >
            <Sparkles size={17} color={colors.accent} strokeWidth={2} />
          </Pressable>

          <Pressable
            onPress={() => {
              haptics.selection();
              router.push('/(tabs)/activity');
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Search activity"
            style={[
              styles.headerBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Search size={17} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
        </View>
      </View>

      {/* Hero Balance & Sparkline Card */}
      <Card padding="lg" elevated style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={{ width: 176 }}>
            <SegmentedControl
              options={BALANCE_MODE_OPTIONS}
              value={balanceMode}
              onChange={setBalanceMode}
              size="sm"
            />
          </View>

          {summary.expenseDeltaPct !== null ? (
            <Badge
              label={`${formatPercentage(summary.expenseDeltaPct, 0, true)} spend`}
              tone={summary.expenseDeltaPct <= 0 ? 'income' : 'expense'}
            />
          ) : null}
        </View>

        <View style={{ marginTop: SPACING.md }}>
          <AnimatedBalance
            amountMinor={heroMinor}
            currencyCode={baseCurrency}
            masked={masked}
            onToggleMask={() => updateSettings({ hideBalances: !masked }).catch(() => {})}
            size="hero"
          />
        </View>

        {missingRateCount > 0 ? (
          <Pressable
            onPress={() => {
              haptics.selection();
              router.push('/settings/currencies');
            }}
            style={[
              styles.fxNotice,
              { backgroundColor: colors.warningSoft, borderColor: colors.warning },
            ]}
          >
            <AlertTriangle size={14} color={colors.warning} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
              {summary.unconvertedAccountIds.length > 0
                ? `${summary.unconvertedAccountIds.length} foreign account(s) need an exchange rate`
                : `${summary.unconvertedTransactionCount} transaction(s) missing FX conversion`}
            </Text>
            <ChevronRight size={14} color={colors.warning} />
          </Pressable>
        ) : null}

        {/* Interactive Net Worth / Spending Sparkline */}
        <View style={styles.sparklineWrap}>
          <ScrubLineChart
            data={
              balanceMode === 'net_worth'
                ? bundle.netWorthHistory
                : bundle.cumulativeSpending
            }
            currencyCode={baseCurrency}
            height={112}
            compact
            showGrid={false}
            showHeaderReadout
            hideBalances={masked}
            lineColor={balanceMode === 'net_worth' ? colors.accent : colors.chartSecondary}
            emptyLabel="Log activity to view your trend"
          />
        </View>
      </Card>

      {/* Period Selector */}
      <PeriodSelector
        preset={periodPreset}
        onPresetChange={setPeriodPreset}
        label={range.label}
        offset={periodOffset}
        onOffsetChange={setPeriodOffset}
        style={{ marginTop: SPACING.md }}
      />

      {/* 4-Metric Financial Strip */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiRow}>
          <MetricPill
            label="Income"
            value={formatMoney(summary.incomeMinor, baseCurrency, { masked, compact: true })}
            tone="income"
            delta={
              summary.incomeDeltaPct !== null
                ? `${formatPercentage(summary.incomeDeltaPct, 0, true)} vs prior`
                : null
            }
            onPress={() => router.push('/(tabs)/insights')}
          />
          <MetricPill
            label="Expenses"
            value={formatMoney(summary.expenseMinor, baseCurrency, { masked, compact: true })}
            tone="default"
            delta={
              summary.expenseDeltaPct !== null
                ? `${formatPercentage(summary.expenseDeltaPct, 0, true)} vs prior`
                : null
            }
            onPress={() => router.push('/(tabs)/insights')}
          />
        </View>
        <View style={styles.kpiRow}>
          <MetricPill
            label="Net Savings"
            value={formatMoney(summary.netSavingsMinor, baseCurrency, {
              masked,
              showSign: true,
              compact: true,
            })}
            tone={summary.netSavingsMinor >= 0 ? 'accent' : 'expense'}
            onPress={() => router.push('/(tabs)/insights')}
          />
          <MetricPill
            label="Savings Rate"
            value={
              masked
                ? '••%'
                : summary.savingsRatePct !== null
                  ? formatPercentage(summary.savingsRatePct, 1)
                  : '—'
            }
            tone={
              summary.savingsRatePct !== null && summary.savingsRatePct >= 20
                ? 'income'
                : 'default'
            }
            onPress={() => router.push('/(tabs)/insights')}
          />
        </View>
      </View>

      {/* Apple-Wallet Horizontal Carousel */}
      <View style={styles.section}>
        <SectionHeader
          title="Wallets"
          subtitle={`${activeAccounts.length} active`}
          actionLabel="Manage"
          onAction={() => router.push('/accounts')}
        />
        {activeAccounts.length === 0 ? (
          <Card onPress={() => router.push('/accounts')}>
            <EmptyState
              icon="wallet"
              title="Add your first wallet"
              description="Track cash, bank accounts, savings, and credit cards in one place."
              actionLabel="Add Account"
              onAction={() => router.push('/accounts')}
              style={{ paddingVertical: SPACING.lg }}
            />
          </Card>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.walletCarousel}
            style={styles.carouselEdgeBleed}
          >
            {activeAccounts.map((acc) => (
              <WalletCard
                key={acc.id}
                account={acc}
                masked={masked}
                compact
                onPress={() =>
                  router.push({ pathname: '/accounts/[id]', params: { id: acc.id } })
                }
              />
            ))}
          </ScrollView>
        )}
      </View>

      {/* Monthly Budget Status Preview */}
      {primaryBudget ? (
        <View style={styles.section}>
          <SectionHeader
            title="Monthly Budget"
            actionLabel="All Budgets"
            onAction={() => router.push('/budgets')}
          />
          <Card onPress={() => router.push('/budgets')}>
            <View style={styles.budgetTop}>
              <View style={{ flex: 1 }}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  {primaryBudget.name}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  {formatMoney(primaryBudget.spentMinor, primaryBudget.currencyCode, { masked })} of{' '}
                  {formatMoney(primaryBudget.effectiveLimitMinor, primaryBudget.currencyCode, {
                    masked,
                  })}
                </Text>
              </View>
              <Badge
                label={
                  primaryBudget.health === 'exceeded'
                    ? 'Over Budget'
                    : primaryBudget.health === 'approaching'
                      ? 'Approaching'
                      : 'On Track'
                }
                tone={
                  primaryBudget.health === 'exceeded'
                    ? 'expense'
                    : primaryBudget.health === 'approaching'
                      ? 'warning'
                      : 'income'
                }
              />
            </View>

            <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, Math.max(0, primaryBudget.utilizationPct))}%`,
                    backgroundColor:
                      primaryBudget.health === 'exceeded'
                        ? colors.expense
                        : primaryBudget.health === 'approaching'
                          ? colors.warning
                          : colors.accent,
                  },
                ]}
              />
            </View>

            <View style={styles.budgetMetaRow}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                {primaryBudget.daysRemaining}d remaining
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.amountSm,
                  { color: colors.textPrimary },
                ]}
              >
                {formatMoney(primaryBudget.dailyAllowanceMinor, primaryBudget.currencyCode, {
                  masked,
                })}
                /day allowance
              </Text>
            </View>
          </Card>
        </View>
      ) : null}

      {/* Top Spending Categories Compact Preview */}
      {topCategories.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title="Top Spending"
            subtitle={range.label}
            actionLabel="Insights"
            onAction={() => router.push('/(tabs)/insights')}
          />
          <Card onPress={() => router.push('/(tabs)/insights')} style={{ gap: 12 }}>
            {topCategories.map((item) => (
              <View key={item.categoryId} style={{ gap: 6 }}>
                <View style={styles.catRowTop}>
                  <View style={styles.catTitleGroup}>
                    <IconBadge
                      name={item.icon}
                      size={28}
                      iconSize={14}
                      color={item.color}
                      backgroundColor={`${item.color}1C`}
                    />
                    <Text
                      style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flexShrink: 1 }]}
                      numberOfLines={1}
                    >
                      {item.categoryName}
                    </Text>
                  </View>
                  <View style={styles.catAmountGroup}>
                    <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
                      {formatMoney(item.amountMinor, baseCurrency, { masked })}
                    </Text>
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.textTertiary, fontVariant: ['tabular-nums'] },
                      ]}
                    >
                      {Math.round(item.sharePct)}%
                    </Text>
                  </View>
                </View>
                <View style={[styles.miniBarTrack, { backgroundColor: colors.surfaceSubtle }]}>
                  <View
                    style={[
                      styles.miniBarFill,
                      {
                        width: `${Math.min(100, Math.max(4, item.sharePct))}%`,
                        backgroundColor: item.color,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {/* Top Offline Financial Insight */}
      {topInsight ? (
        <View style={styles.section}>
          <SectionHeader
            title="Financial Insight"
            actionLabel="All Insights"
            onAction={() => router.push('/(tabs)/insights')}
          />
          <Card onPress={() => router.push('/(tabs)/insights')} style={{ gap: 8 }}>
            <View style={styles.insightHeader}>
              <Badge
                label={topInsight.kind.toUpperCase()}
                tone={
                  topInsight.severity === 'positive'
                    ? 'income'
                    : topInsight.severity === 'warning'
                      ? 'warning'
                      : 'accent'
                }
              />
              {topInsight.metricLabel ? (
                <Text
                  style={[
                    TYPOGRAPHY.amountSm,
                    { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
                  ]}
                >
                  {topInsight.metricLabel}
                </Text>
              ) : null}
            </View>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
              {topInsight.title}
            </Text>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
              {topInsight.body}
            </Text>
          </Card>
        </View>
      ) : null}

      {/* Upcoming Recurring Payments */}
      {upcomingRecurring.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title="Upcoming Payments"
            actionLabel="Manage"
            onAction={() => router.push('/recurring')}
          />
          <Card padding="none">
            {upcomingRecurring.map((rule, idx) => (
              <View key={rule.id}>
                <View style={styles.recurringRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {rule.title}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
                      Due {formatShortDate(rule.nextDueDate)} ·{' '}
                      {formatMoney(rule.amountMinor, rule.currencyCode, { masked })}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => handleConfirmRecurring(rule.id, rule.nextDueDate)}
                    disabled={confirmingRuleId === rule.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Confirm ${rule.title}`}
                    style={[
                      styles.confirmPill,
                      {
                        backgroundColor: colors.accentSoft,
                        borderColor: colors.accent,
                        opacity: confirmingRuleId === rule.id ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Check size={13} color={colors.accent} strokeWidth={2.5} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                      Confirm
                    </Text>
                  </Pressable>
                </View>
                {idx < upcomingRecurring.length - 1 ? <Divider inset={SPACING.md} /> : null}
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {/* Savings Goals Preview */}
      {activeGoals.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title="Savings Goals"
            actionLabel="View Goals"
            onAction={() => router.push('/goals')}
          />
          <Card onPress={() => router.push('/goals')} style={{ gap: 14 }}>
            {activeGoals.map((goal) => {
              const pct =
                goal.targetAmountMinor > 0
                  ? Math.min(100, Math.round((goal.currentAmountMinor / goal.targetAmountMinor) * 100))
                  : 0;
              return (
                <View key={goal.id} style={{ gap: 6 }}>
                  <View style={styles.catRowTop}>
                    <View style={styles.catTitleGroup}>
                      <IconBadge
                        name={goal.icon || 'target'}
                        size={28}
                        iconSize={14}
                        color={colors.accent}
                        backgroundColor={colors.accentSoft}
                      />
                      <Text
                        style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {goal.name}
                      </Text>
                    </View>
                    <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
                      {masked ? '••%' : `${pct}%`}
                    </Text>
                  </View>
                  <View style={[styles.miniBarTrack, { backgroundColor: colors.surfaceSubtle }]}>
                    <View
                      style={[
                        styles.miniBarFill,
                        { width: `${pct}%`, backgroundColor: colors.accent },
                      ]}
                    />
                  </View>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    {formatMoney(goal.currentAmountMinor, goal.currencyCode, { masked })} of{' '}
                    {formatMoney(goal.targetAmountMinor, goal.currencyCode, { masked })}
                  </Text>
                </View>
              );
            })}
          </Card>
        </View>
      ) : null}

      {/* Recent Activity */}
      <View style={styles.section}>
        <SectionHeader
          title="Recent Activity"
          actionLabel="See All"
          onAction={() => router.push('/(tabs)/activity')}
        />
        {recentTransactions.length === 0 ? (
          <Card>
            <EmptyState
              icon="layers"
              title="No activity recorded yet"
              description="Tap + below to record your first transaction in seconds."
              actionLabel="Record Transaction"
              onAction={() => router.push('/transaction/new')}
              style={{ paddingVertical: SPACING.lg }}
            />
          </Card>
        ) : (
          <Card padding="none" style={{ overflow: 'hidden' }}>
            {recentTransactions.map((tx, idx) => (
              <TransactionRow
                key={tx.id}
                transaction={tx}
                category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                account={accountMap.get(tx.accountId)}
                toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                baseCurrency={baseCurrency}
                masked={masked}
                showDivider={idx < recentTransactions.length - 1}
                onPress={() =>
                  router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })
                }
                onEdit={() =>
                  router.push({
                    pathname: '/transaction/[id]',
                    params: { id: tx.id, edit: '1' },
                  })
                }
                onDelete={() => deleteTransaction(tx.id).catch(() => {})}
              />
            ))}
          </Card>
        )}
      </View>

      <UndoBanner aboveDock />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.md,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    overflow: 'hidden',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fxNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: SPACING.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sparklineWrap: {
    marginTop: SPACING.sm,
  },
  kpiGrid: {
    marginTop: SPACING.md,
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  section: {
    marginTop: SPACING.xl,
  },
  carouselEdgeBleed: {
    marginHorizontal: -SPACING.md,
  },
  walletCarousel: {
    paddingHorizontal: SPACING.md,
    gap: 12,
  },
  budgetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  budgetMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  catTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  catAmountGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniBarTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  miniBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  insightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recurringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    gap: 12,
  },
  confirmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
