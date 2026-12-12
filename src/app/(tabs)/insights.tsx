import { dockClearance } from '@/components/ui/dockGeometry';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SpendingPatterns } from '@/components/charts/SpendingPatterns';
import { AssistantMark } from '@/components/AssistantMark';
import { Text } from '@/components/Typography';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  Car,
  ChevronRight,
  Lightbulb,
  TrendingUp,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { CategoryBreakdownItem, FinancialInsight, MerchantBreakdownItem } from '@/types/analytics';
import {
  Badge,
  BottomSheet,
  Card,
  Divider,
  EmptyState,
  MetricPill,
  PeriodSelector,
  TransactionRow,
  type SelectablePeriodPreset,
} from '@/components/ui';
import {
  ChartCard,
  HorizontalBarBreakdown,
  IncomeExpenseBarChart,
  ScrubLineChart,
  SpendingDonutChart,
  SpendingHeatmap,
  type HorizontalBarItem,
} from '@/components/charts';
import {
  computeAnalyticsBundle,
  computeVehicleAnalytics,
} from '@/services/analytics/engine';
import { formatMoney, formatPercentage } from '@/utils/money';
import { getPeriodRange } from '@/utils/date';

type InsightsTab = 'overview' | 'trends' | 'breakdown' | 'insights';

interface DrilldownState {
  title: string;
  subtitle: string;
  transactionIds: string[];
}

export default function InsightsScreen() {
  const bottomInset = useSafeAreaInsets().bottom;
  const { colors } = useTheme();
  const router = useRouter();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);

  const [preset, setPreset] = useState<SelectablePeriodPreset>('month');
  const [offset, setOffset] = useState(0);
  const [activeTab, setActiveTab] = useState<InsightsTab>('overview');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);

  const range = useMemo(() => getPeriodRange(preset, offset), [preset, offset]);

  const bundle = useMemo(
    () =>
      computeAnalyticsBundle({
        accounts,
        categories,
        transactions,
        budgets,
        recurringRules,
        exchangeRates,
        baseCurrency: settings.baseCurrency,
        range,
        savingsGoals,
      }),
    [accounts, budgets, categories, exchangeRates, range, recurringRules, savingsGoals, settings.baseCurrency, transactions],
  );

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => !v.deletedAt && !v.isArchived),
    [vehicles],
  );

  const vehicleFleetSummary = useMemo(() => {
    if (activeVehicles.length === 0) return null;
    let totalYearly = 0;
    let totalMonthlyAvg = 0;
    let totalFuel = 0;
    for (const v of activeVehicles) {
      const stats = computeVehicleAnalytics(v, transactions, settings.baseCurrency, exchangeRates);
      totalYearly += stats.yearlyTotalMinor;
      totalMonthlyAvg += stats.monthlyAverageMinor;
      totalFuel += stats.fuelSpentMinor;
    }
    return {
      count: activeVehicles.length,
      totalYearly,
      totalMonthlyAvg,
      totalFuel,
    };
  }, [activeVehicles, exchangeRates, settings.baseCurrency, transactions]);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const drilldownTransactions = useMemo(() => {
    if (!drilldown) return [];
    const set = new Set(drilldown.transactionIds);
    return transactions
      .filter((t) => !t.deletedAt && set.has(t.id))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [drilldown, transactions]);

  const openCategoryDrilldown = (item: CategoryBreakdownItem) => {
    setDrilldown({
      title: item.categoryName,
      subtitle: `${item.transactionCount} transactions · ${formatMoney(item.amountMinor, settings.baseCurrency, { masked: settings.hideBalances })}`,
      transactionIds: item.transactionIds,
    });
  };

  const openMerchantDrilldown = (merchant: MerchantBreakdownItem) => {
    setDrilldown({
      title: merchant.merchant,
      subtitle: `${merchant.transactionCount} transactions · ${formatMoney(merchant.amountMinor, settings.baseCurrency, { masked: settings.hideBalances })}`,
      transactionIds: merchant.transactionIds,
    });
  };

  // Breakdown bar datasets
  const budgetBarItems = useMemo<HorizontalBarItem[]>(
    () =>
      bundle.budgetStatuses.map((b) => ({
        id: b.budgetId,
        label: b.name,
        sublabel: `${Math.round(b.utilizationPct)}% used · ${b.daysRemaining}d left`,
        amountMinor: b.spentMinor,
        secondaryAmountMinor: b.effectiveLimitMinor,
        color:
          b.health === 'exceeded'
            ? colors.expense
            : b.health === 'approaching'
              ? colors.warning
              : colors.income,
        badgeText: b.health === 'exceeded' ? 'Over' : b.health === 'approaching' ? 'Near' : undefined,
      })),
    [bundle.budgetStatuses, colors.expense, colors.income, colors.warning],
  );

  const categoryComparisonItems = useMemo<HorizontalBarItem[]>(
    () =>
      bundle.categoryBreakdown.map((c) => ({
        id: c.categoryId,
        label: c.categoryName,
        sublabel:
          c.previousAmountMinor > 0
            ? `Prior: ${formatMoney(c.previousAmountMinor, settings.baseCurrency, { masked: settings.hideBalances })}`
            : `${c.transactionCount} tx`,
        amountMinor: c.amountMinor,
        sharePct: c.sharePct,
        icon: c.icon,
        badgeText: c.deltaPct !== null ? formatPercentage(c.deltaPct, 0, true) : undefined,
      })),
    [bundle.categoryBreakdown, settings.baseCurrency, settings.hideBalances],
  );

  const recurringSplitItems = useMemo<HorizontalBarItem[]>(() => {
    const { recurringMinor, oneTimeMinor, recurringPct } = bundle.recurringVsOneTime;
    if (recurringMinor + oneTimeMinor <= 0) return [];
    return [
      {
        id: 'recurring',
        label: 'Recurring Commitments',
        sublabel: 'Confirmed bills & subscriptions',
        amountMinor: recurringMinor,
        sharePct: recurringPct,
        icon: 'repeat',
        color: colors.accent,
      },
      {
        id: 'one_time',
        label: 'Discretionary & One-Time',
        sublabel: 'Variable everyday spending',
        amountMinor: oneTimeMinor,
        sharePct: Math.max(0, 100 - recurringPct),
        icon: 'shopping-bag',
        color: colors.chartSecondary,
      },
    ];
  }, [bundle.recurringVsOneTime, colors.accent, colors.chartSecondary]);

  const merchantItems = useMemo<HorizontalBarItem[]>(
    () =>
      bundle.merchants.map((m) => ({
        id: m.merchant,
        label: m.merchant,
        sublabel: `${m.transactionCount} ${m.transactionCount === 1 ? 'visit' : 'visits'}`,
        amountMinor: m.amountMinor,
        sharePct: m.sharePct,
      })),
    [bundle.merchants],
  );

  const renderInsightBadge = (insight: FinancialInsight) => {
    const kindLabel =
      insight.kind === 'fact'
        ? 'Fact'
        : insight.kind === 'projection'
          ? 'Projection'
          : 'Suggestion';
    const tone =
      insight.severity === 'positive'
        ? 'income'
        : insight.severity === 'warning'
          ? 'warning'
          : 'neutral';
    return (
      <View style={styles.insightBadges}>
        <Badge label={kindLabel} tone={tone} />
        {insight.metricLabel ? (
          <Badge label={insight.metricLabel} tone="accent" />
        ) : null}
      </View>
    );
  };

  const base = settings.baseCurrency;
  const masked = settings.hideBalances;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: dockClearance(bottomInset) }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Header */}
        <View style={styles.headerRow}>
          <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>Insights</Text>
          <Pressable onPress={() => router.push('/assistant')} accessibilityRole="button" accessibilityLabel="Ask Pochette"
            style={[styles.askButton, { borderColor: colors.border }]}><AssistantMark size={20} /></Pressable>
        </View>

        {/* Period Selector */}
        <PeriodSelector
          variant="plain"
          preset={preset}
          onPresetChange={setPreset}
          label={range.label}
          offset={offset}
          onOffsetChange={setOffset}
        />

        {/* Unconverted FX Notice */}
        {bundle.summary.unconvertedTransactionCount > 0 ? (
          <Card padding="sm" style={{ borderColor: colors.warning }}>
            <View style={styles.warnRow}>
              <AlertTriangle size={15} color={colors.warning} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                {bundle.summary.unconvertedTransactionCount} foreign-currency{' '}
                {bundle.summary.unconvertedTransactionCount === 1 ? 'transaction lacks' : 'transactions lack'} a historical rate for {base} and are excluded from base totals.
              </Text>
            </View>
          </Card>
        ) : null}

        {/* Progressive Disclosure Tabs */}
        <View style={[styles.sections, { borderBottomColor: colors.border }]}>
          {(['overview', 'trends', 'breakdown', 'insights'] as const).map(tab => (
            <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected: activeTab === tab }}
              onPress={() => setActiveTab(tab)}
              style={[styles.sectionTab, { borderBottomColor: activeTab === tab ? colors.accent : 'transparent' }]}>
              <Text style={[TYPOGRAPHY.callout, { color: activeTab === tab ? colors.textPrimary : colors.textSecondary }]}>
                {tab === 'insights' ? 'Findings' : tab[0].toUpperCase() + tab.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <View style={styles.sectionStack}>
            <View style={styles.metricsRow}>
              <MetricPill
                label="Income"
                value={formatMoney(bundle.summary.incomeMinor, base, { compact: true, masked })}
                tone="income"
                delta={
                  bundle.summary.incomeDeltaPct !== null
                    ? `${formatPercentage(bundle.summary.incomeDeltaPct, 0, true)} vs prior`
                    : null
                }
              />
              <MetricPill
                label="Expenses"
                value={formatMoney(bundle.summary.expenseMinor, base, { compact: true, masked })}
                tone="default"
                delta={
                  bundle.summary.expenseDeltaPct !== null
                    ? `${formatPercentage(bundle.summary.expenseDeltaPct, 0, true)} vs prior`
                    : null
                }
              />
            </View>
            <View style={styles.metricsRow}>
              <MetricPill
                label="Net Savings"
                value={formatMoney(bundle.summary.netSavingsMinor, base, { compact: true, showSign: true, masked })}
                tone={bundle.summary.netSavingsMinor >= 0 ? 'accent' : 'expense'}
              />
              <MetricPill
                label="Savings Rate"
                value={
                  bundle.summary.savingsRatePct !== null
                    ? formatPercentage(bundle.summary.savingsRatePct, 1)
                    : '—'
                }
                delta={`Avg ${formatMoney(bundle.summary.averageDailyExpenseMinor, base, { compact: true, masked })}/day`}
              />
            </View>

            <ChartCard
              title="Spending by Category"
              subtitle="Tap a segment or legend row to inspect underlying transactions"
              isEmpty={bundle.categoryBreakdown.length === 0}
              emptyTitle="No spending recorded"
              emptyMessage={`No expense transactions logged during ${range.label}.`}
              emptyIcon="layers"
            >
              <SpendingDonutChart
                items={bundle.categoryBreakdown}
                currencyCode={base}
                hideBalances={masked}
                selectedCategoryId={selectedCategoryId}
                onSelectCategory={(item) => setSelectedCategoryId(item?.categoryId ?? null)}
                onPressCategoryDetail={openCategoryDrilldown}
              />
            </ChartCard>

            <ChartCard
              title="Income vs Expenses"
              subtitle="Tap any bar pair for exact cash-flow figures"
              isEmpty={bundle.incomeVsExpense.every((p) => p.incomeMinor === 0 && p.expenseMinor === 0)}
              emptyTitle="No cash flow yet"
              emptyMessage="Log income or expenses to compare cash flow across periods."
            >
              <IncomeExpenseBarChart
                data={bundle.incomeVsExpense}
                currencyCode={base}
                hideBalances={masked}
              />
            </ChartCard>

            {vehicleFleetSummary ? (
              <Card
                onPress={() => router.push('/vehicles' as never)}
                accessibilityLabel="Open Vehicle Finance Dashboard"
              >
                <View style={styles.vehicleCardRow}>
                  <View style={[styles.vehicleIconBox, { backgroundColor: colors.surfaceSubtle }]}>
                    <Car size={20} color={colors.accent} strokeWidth={1.9} />
                  </View>
                  <View style={styles.vehicleCopy}>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                      Vehicle Ownership ({vehicleFleetSummary.count})
                    </Text>
                    <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, fontVariant: ['tabular-nums'] }]}>
                      {formatMoney(vehicleFleetSummary.totalYearly, base, { masked })} this year · Avg{' '}
                      {formatMoney(vehicleFleetSummary.totalMonthlyAvg, base, { masked })}/mo
                    </Text>
                  </View>
                  <ChevronRight size={18} color={colors.textTertiary} />
                </View>
              </Card>
            ) : null}
          </View>
        )}

        {/* TAB 2: TRENDS */}
        {activeTab === 'trends' && (
          <View style={styles.sectionStack}>
            <SpendingPatterns key={range.startIso} transactions={transactions} range={range} base={base} masked={masked} />
            <ChartCard
              title="Spending over time"
              subtitle="Drag across the line to inspect exact dates"
              isEmpty={bundle.dailySpending.every((p) => p.valueMinor === 0)}
            >
              <ScrubLineChart
                data={bundle.dailySpending}
                currencyCode={base}
                hideBalances={masked}
                lineColor={colors.chartSecondary}
              />
            </ChartCard>

            <ChartCard
              title="Cumulative Spending"
              subtitle={`Total spent in ${range.label}`}
              isEmpty={bundle.cumulativeSpending.every((p) => p.valueMinor === 0)}
            >
              <ScrubLineChart
                data={bundle.cumulativeSpending}
                currencyCode={base}
                hideBalances={masked}
                lineColor={colors.accent}
              />
            </ChartCard>

            <ChartCard
              title="Net worth"
              subtitle="Historical assets minus liabilities across accounts"
              isEmpty={bundle.netWorthHistory.length < 2}
            >
              <ScrubLineChart
                data={bundle.netWorthHistory}
                currencyCode={base}
                hideBalances={masked}
                lineColor={colors.income}
              />
            </ChartCard>

            <ChartCard
              title="Savings over time"
              subtitle="Running total of income minus expenses"
              isEmpty={bundle.savingsGrowth.length === 0}
            >
              <ScrubLineChart
                data={bundle.savingsGrowth}
                currencyCode={base}
                hideBalances={masked}
                lineColor={colors.accent}
              />
            </ChartCard>

            <ChartCard
              title="Spending calendar"
              subtitle="Tap any day to see exact spend and transaction count"
              isEmpty={bundle.heatmap.length === 0}
            >
              <SpendingHeatmap
                days={bundle.heatmap}
                currencyCode={base}
                hideBalances={masked}
              />
            </ChartCard>
          </View>
        )}

        {/* TAB 3: BREAKDOWN */}
        {activeTab === 'breakdown' && (
          <View style={styles.sectionStack}>
            <ChartCard
              title="Budget vs Actual"
              subtitle="Progress against active period caps"
              headerRight={
                <Pressable onPress={() => router.push('/budgets' as never)} hitSlop={8}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>Manage</Text>
                </Pressable>
              }
              isEmpty={budgetBarItems.length === 0}
              emptyTitle="No active budgets"
              emptyMessage="Create a weekly or monthly budget to compare planned vs actual spending."
            >
              <HorizontalBarBreakdown
                items={budgetBarItems}
                currencyCode={base}
                hideBalances={masked}
                onPressItem={() => router.push('/budgets' as never)}
              />
            </ChartCard>

            <ChartCard
              title="Category Comparison"
              subtitle="Tap any category to view its transactions"
              isEmpty={categoryComparisonItems.length === 0}
            >
              <HorizontalBarBreakdown
                items={categoryComparisonItems}
                currencyCode={base}
                hideBalances={masked}
                onPressItem={(item) => {
                  const found = bundle.categoryBreakdown.find((c) => c.categoryId === item.id);
                  if (found) openCategoryDrilldown(found);
                }}
              />
            </ChartCard>

            <ChartCard
              title="Recurring vs One-Time"
              subtitle="Fixed commitments compared to variable spending"
              isEmpty={recurringSplitItems.length === 0}
            >
              <HorizontalBarBreakdown
                items={recurringSplitItems}
                currencyCode={base}
                hideBalances={masked}
              />
            </ChartCard>

            <ChartCard
              title="Top Merchants"
              subtitle="Tap a merchant to view matching transactions"
              isEmpty={merchantItems.length === 0}
              emptyTitle="No merchants logged"
              emptyMessage="Merchant totals appear here as you record expenses."
            >
              <HorizontalBarBreakdown
                items={merchantItems}
                currencyCode={base}
                hideBalances={masked}
                onPressItem={(item) => {
                  const found = bundle.merchants.find((m) => m.merchant === item.id);
                  if (found) openMerchantDrilldown(found);
                }}
              />
            </ChartCard>
          </View>
        )}

        {/* TAB 4: OFFLINE INSIGHTS FEED */}
        {activeTab === 'insights' && (
          <View style={styles.sectionStack}>
            <Card
              onPress={() => router.push('/assistant' as never)}
              style={{ borderColor: colors.accent }}
            >
              <View style={styles.aiPromptBanner}>
                <View style={[styles.aiIconBox, { backgroundColor: colors.accentSoft }]}>
                  <AssistantMark size={20} />
                </View>
                <View style={styles.vehicleCopy}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    Ask Pochette
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                    Speak or type a question about spending, subscriptions or goals.
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.accent} />
              </View>
            </Card>

            {bundle.insights.length === 0 ? (
              <Card>
                <EmptyState
                  icon="sparkles"
                  title="Building Your Financial Picture"
                  description="Pochette only surfaces insights backed by sufficient real data. Record a few transactions to see facts, projections, and suggestions."
                />
              </Card>
            ) : (
              bundle.insights.map((insight) => {
                const hasTx = (insight.relatedTransactionIds?.length ?? 0) > 0;
                return (
                  <Card
                    key={insight.id}
                    style={styles.insightCard}
                    onPress={
                      hasTx
                        ? () =>
                            setDrilldown({
                              title: insight.title,
                              subtitle: `${insight.relatedTransactionIds?.length ?? 0} related transactions`,
                              transactionIds: insight.relatedTransactionIds ?? [],
                            })
                        : undefined
                    }
                  >
                    <View style={styles.insightTop}>
                      {renderInsightBadge(insight)}
                      {insight.kind === 'projection' ? (
                        <TrendingUp size={15} color={colors.textTertiary} />
                      ) : (
                        <Lightbulb size={15} color={colors.textTertiary} />
                      )}
                    </View>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, marginTop: 8 }]}>
                      {insight.title}
                    </Text>
                    <Text
                      style={[
                        TYPOGRAPHY.body,
                        { color: colors.textSecondary, marginTop: 4, fontVariant: ['tabular-nums'] },
                      ]}
                    >
                      {insight.body}
                    </Text>
                    {hasTx ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.accent, marginTop: 8 }]}>
                        Tap to inspect {insight.relatedTransactionIds?.length} related transactions →
                      </Text>
                    ) : null}
                  </Card>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* Drill-down Transactions BottomSheet */}
      <BottomSheet
        visible={drilldown !== null}
        onClose={() => setDrilldown(null)}
        title={drilldown?.title}
        subtitle={drilldown?.subtitle}
      >
        {drilldownTransactions.length === 0 ? (
          <EmptyState
            icon="layers"
            title="No matching transactions"
            description="No active transactions found for this selection."
          />
        ) : (
          <Card padding="none">
            {drilldownTransactions.map((tx, idx) => (
              <React.Fragment key={tx.id}>
                <TransactionRow
                  transaction={tx}
                  category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                  account={accountMap.get(tx.accountId)}
                  toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                  baseCurrency={base}
                  masked={masked}
                  onPress={() => {
                    setDrilldown(null);
                    router.push(`/transaction/${tx.id}` as never);
                  }}
                />
                {idx < drilldownTransactions.length - 1 && <Divider inset={64} />}
              </React.Fragment>
            ))}
          </Card>
        )}
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  askButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  sections: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  sectionTab: { paddingHorizontal: 5, minHeight: 44, justifyContent: 'center', borderBottomWidth: 2 },
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  warnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionStack: { gap: SPACING.md },
  metricsRow: { flexDirection: 'row', gap: SPACING.xs },
  vehicleCardRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  vehicleIconBox: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleCopy: { flex: 1, gap: 2 },
  aiPromptBanner: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  aiIconBox: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightCard: {},
  insightTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  insightBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
});
