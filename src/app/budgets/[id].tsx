import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import {
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BudgetCategoryPicker } from '@/components/BudgetCategoryPicker';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { ChartCard, HorizontalBarBreakdown, ScrubLineChart } from '@/components/charts';
import {
  AccentSwitch,
  AppDialog,
  Badge,
  BottomSheet,
  Button,
  CalendarDateField,
  Card,
  CloudPullToRefresh,
  ConfirmDialog,
  EmptyState,
  IconBadge,
  InputField,
  SegmentedControl,
  TransactionRow,
} from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  computeBudgetDetailAnalytics,
  computeBudgetStatuses,
  getBudgetTransactions,
} from '@/services/analytics/engine';
import { applyNetShareToTransactions } from '@/services/ious/engine';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { safeGoBack } from '@/hooks/useResponsive';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { formatShortDate, getPeriodRange } from '@/utils/date';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';
import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import type { BudgetPeriod, Transaction } from '@/types/domain';

const PERIOD_OPTIONS: readonly { value: BudgetPeriod; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'custom', label: 'Custom' },
];

export default function BudgetDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const desktopContentStyle = useDesktopContentStyle();

  const budgets = useFinanceStore((s) => s.budgets);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const updateBudget = useFinanceStore((s) => s.updateBudget);
  const deleteBudget = useFinanceStore((s) => s.deleteBudget);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);

  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [txActionTarget, setTxActionTarget] = useState<Transaction | null>(null);
  const amountRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const thresholdRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Edit form state
  const [name, setName] = useState('');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [amountInput, setAmountInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.baseCurrency);
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rolloverEnabled, setRolloverEnabled] = useState(false);
  const [thresholdInput, setThresholdInput] = useState('80');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const budget = useMemo(
    () => budgets.find((b) => b.id === id && !b.deletedAt) ?? null,
    [budgets, id],
  );

  const iouItems = useFinanceStore((s) => s.iouItems);
  const currentRange = useMemo(() => getPeriodRange('month', 0), []);

  const status = useMemo(() => {
    if (!budget) return null;
    return (
      computeBudgetStatuses({
        budgets: [budget],
        transactions,
        exchangeRates,
        baseCurrency: settings.baseCurrency,
        range: currentRange,
        iouItems,
      })[0] ?? null
    );
  }, [budget, currentRange, exchangeRates, iouItems, settings.baseCurrency, transactions]);

  const netShareTransactions = useMemo(
    () => applyNetShareToTransactions(transactions, iouItems),
    [transactions, iouItems],
  );

  const detail = useMemo(() => {
    if (!budget || !status) return null;
    return computeBudgetDetailAnalytics({
      budget,
      status,
      transactions: netShareTransactions,
      categories,
      exchangeRates,
      baseCurrency: settings.baseCurrency,
      range: currentRange,
    });
  }, [budget, categories, currentRange, exchangeRates, netShareTransactions, settings.baseCurrency, status]);

  const budgetTransactions = useMemo(() => {
    if (!budget) return [];
    return getBudgetTransactions({
      budget,
      transactions,
      range: currentRange,
    });
  }, [budget, currentRange, transactions]);

  const openEdit = () => {
    if (!budget) return;
    haptics.selection();
    setName(budget.name);
    setCategoryIds(budget.categoryIds);
    setAmountInput(String(minorToMajorNumber(budget.amountMinor, budget.currencyCode)));
    setCurrencyCode(budget.currencyCode);
    setPeriod(budget.period);
    setStartDate(budget.startDate ?? '');
    setEndDate(budget.endDate ?? '');
    setRolloverEnabled(budget.rolloverEnabled);
    setThresholdInput(String(budget.alertThresholdPct));
    setFormError(null);
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!budget) return;
    const selectedCategories = categoryIds
      .map((cid) => categoryMap.get(cid))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    const resolvedName =
      name.trim() ||
      (selectedCategories.length === 0
        ? 'Overall budget'
        : selectedCategories.length === 1
          ? `${selectedCategories[0].name} budget`
          : `${selectedCategories[0].name} +${selectedCategories.length - 1} budget`);

    const minor = parseAmountToMinor(amountInput, currencyCode);
    if (!minor || minor <= 0) {
      setFormError('Enter a valid positive budget limit.');
      return;
    }

    const threshold = Number.parseInt(thresholdInput, 10);
    const cleanThreshold = Number.isFinite(threshold) ? Math.max(10, Math.min(100, threshold)) : 80;

    if (period === 'custom') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim()) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate.trim())) {
        setFormError('Custom period requires Start and End dates.');
        return;
      }
      if (endDate.trim() < startDate.trim()) {
        setFormError('End date must be on or after start date.');
        return;
      }
    }

    setSaving(true);
    try {
      await updateBudget(budget.id, {
        name: resolvedName,
        categoryIds,
        amountMinor: minor,
        currencyCode,
        period,
        startDate: period === 'custom' ? startDate.trim() : null,
        endDate: period === 'custom' ? endDate.trim() : null,
        rolloverEnabled,
        alertThresholdPct: cleanThreshold,
      });
      haptics.success();
      setEditOpen(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not update budget.');
    } finally {
      setSaving(false);
    }
  };

  if (!budget || !status || !detail) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <ResponsiveHeader title="Budget" backFallback="/budgets" />
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="layers"
            title="Budget not found"
            description="This budget may have been deleted."
            actionLabel="Back to Budgets"
            onAction={() => safeGoBack('/budgets')}
          />
        </View>
      </SafeAreaView>
    );
  }

  const category = budget.categoryIds.length === 1 ? (categoryMap.get(budget.categoryIds[0]) ?? null) : null;
  const fmt = (amount: number) =>
    formatMoney(amount, status.currencyCode, { masked: settings.hideBalances });

  const progressColor =
    status.remainingMinor < 0
      ? colors.expense
      : status.health !== 'healthy'
        ? colors.warning
        : colors.accent;

  const healthLabel =
    status.health === 'exceeded'
      ? 'Over limit'
      : status.health === 'approaching'
        ? 'Near limit'
        : 'On track';

  const healthTone =
    status.health === 'exceeded'
      ? 'expense'
      : status.health === 'approaching'
        ? 'warning'
        : 'accent';

  const balanceLabel =
    status.remainingMinor < 0
      ? 'over limit'
      : status.remainingMinor === 0
        ? 'limit reached'
        : 'left';

  const periodLabel =
    budget.period === 'custom' && budget.startDate && budget.endDate
      ? `${formatShortDate(budget.startDate + 'T00:00:00')} – ${formatShortDate(budget.endDate + 'T00:00:00')}`
      : PERIOD_OPTIONS.find((o) => o.value === budget.period)?.label ?? 'Monthly';

  const windowRangeLabel = `${formatShortDate(detail.windowStart.toISOString())} – ${formatShortDate(detail.windowEnd.toISOString())}`;

  const projectedOver = detail.projectedDeltaMinor > 0;
  const hasHistoryData = detail.periodHistory.some((p) => !p.isCurrent && p.spentMinor > 0);
  const maxHistoryVal = Math.max(
    status.effectiveLimitMinor,
    ...detail.periodHistory.map((p) => p.spentMinor),
    1,
  );

  const showThresholdMarker = budget.alertThresholdPct > 10 && budget.alertThresholdPct < 100;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title={status.name}
        backFallback="/budgets"
        right={
          <Pressable
            onPress={openEdit}
            accessibilityRole="button"
            accessibilityLabel="Edit budget"
            style={({ pressed }) => [
              styles.headerIconBtn,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Pencil size={16} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
        }
      />

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <ScrollView
            contentContainerStyle={[styles.content, desktopContentStyle]}
            showsVerticalScrollIndicator={false}
            {...scrollProps}
          >
            {/* 1. HERO PROGRESS CARD */}
            <Card elevated style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroIdentity}>
                  <IconBadge
                    name={category?.icon ?? 'layers'}
                    size={36}
                    iconSize={17}
                    color={category?.color ?? colors.accent}
                    backgroundColor={`${category?.color ?? colors.accent}1C`}
                  />
                  <View style={styles.heroMeta}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                      {periodLabel}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {windowRangeLabel}
                    </Text>
                  </View>
                </View>
                <Badge label={healthLabel} tone={healthTone} />
              </View>

              <View style={styles.balanceRow}>
                <Text
                  style={[
                    TYPOGRAPHY.title1,
                    TABULAR_NUMS,
                    { color: status.remainingMinor > 0 ? colors.textPrimary : progressColor },
                  ]}
                >
                  {fmt(Math.abs(status.remainingMinor))}
                </Text>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
                  {balanceLabel}
                </Text>
              </View>

              <View style={styles.trackWrap}>
                <View
                  style={[
                    styles.track,
                    { backgroundColor: status.health === 'healthy' ? colors.accentSoft : colors.border },
                  ]}
                >
                  <View
                    style={[
                      styles.fill,
                      {
                        backgroundColor: progressColor,
                        width: `${Math.min(100, Math.max(0, status.utilizationPct))}%`,
                      },
                    ]}
                  />
                </View>
                {showThresholdMarker ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.thresholdTick,
                      {
                        left: `${budget.alertThresholdPct}%`,
                        backgroundColor: colors.textTertiary,
                      },
                    ]}
                  />
                ) : null}
              </View>

              <View style={styles.splitRow}>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                  {fmt(status.spentMinor)} of {fmt(status.effectiveLimitMinor)} spent
                </Text>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: progressColor, fontWeight: '600' }]}>
                  {Math.round(status.utilizationPct)}% used
                </Text>
              </View>

              {status.rolloverMinor > 0 ? (
                <View style={[styles.rolloverPill, { backgroundColor: colors.surfaceSubtle, borderColor: colors.hairline }]}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Includes {fmt(status.rolloverMinor)} rolled over from last period
                  </Text>
                </View>
              ) : null}
            </Card>

            {/* 2. QUICK ACTIONS */}
            <View style={styles.actionRow}>
              <Button
                title="Log expense"
                variant="primary"
                size="md"
                leftElement={<Plus size={16} color={colors.textInverse} strokeWidth={2.2} />}
                onPress={() => {
                  haptics.selection();
                  openScreen({
                    pathname: '/transaction/new',
                    params: {
                      type: 'expense',
                      ...(budget.categoryIds.length === 1 ? { categoryId: budget.categoryIds[0] } : {}),
                    },
                  });
                }}
                style={{ flex: 1 }}
              />
              <Button
                title="Edit budget"
                variant="secondary"
                size="md"
                leftElement={<Pencil size={15} color={colors.textPrimary} strokeWidth={2} />}
                onPress={openEdit}
                style={{ flex: 1 }}
              />
            </View>

            {/* 3. PACE & FORECAST METRICS (2x2 GRID) */}
            <Card style={styles.metricsCard}>
              <View style={styles.metricsRow}>
                <View style={styles.metricCell}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Safe daily pace
                  </Text>
                  <Text style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: colors.textPrimary }]}>
                    {status.daysRemaining > 0 && status.dailyAllowanceMinor > 0
                      ? `${fmt(status.dailyAllowanceMinor)}/day`
                      : status.remainingMinor <= 0
                        ? fmt(0)
                        : 'Ended'}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {status.daysRemaining > 0
                      ? `${status.daysRemaining} ${status.daysRemaining === 1 ? 'day' : 'days'} left`
                      : 'Period complete'}
                  </Text>
                </View>

                <View style={[styles.metricDividerV, { backgroundColor: colors.hairline }]} />

                <View style={styles.metricCell}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Avg daily spend
                  </Text>
                  <Text style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: colors.textPrimary }]}>
                    {fmt(detail.avgDailySpentMinor)}/day
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Day {detail.elapsedDays} of {detail.totalDays}
                  </Text>
                </View>
              </View>

              <View style={[styles.metricDividerH, { backgroundColor: colors.hairline }]} />

              <View style={styles.metricsRow}>
                <View style={styles.metricCell}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Projected finish
                  </Text>
                  <Text
                    style={[
                      TYPOGRAPHY.headline,
                      TABULAR_NUMS,
                      { color: projectedOver ? colors.expense : colors.textPrimary },
                    ]}
                  >
                    {fmt(detail.projectedEndMinor)}
                  </Text>
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      { color: projectedOver ? colors.expense : colors.income },
                    ]}
                  >
                    {detail.elapsedDays === 0
                      ? 'Not started'
                      : projectedOver
                        ? `${fmt(detail.projectedDeltaMinor)} over`
                        : `${fmt(Math.abs(detail.projectedDeltaMinor))} under`}
                  </Text>
                </View>

                <View style={[styles.metricDividerV, { backgroundColor: colors.hairline }]} />

                <View style={styles.metricCell}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    vs Last period
                  </Text>
                  <Text
                    style={[
                      TYPOGRAPHY.headline,
                      TABULAR_NUMS,
                      {
                        color:
                          detail.previousPeriodDeltaPct === null
                            ? colors.textPrimary
                            : detail.previousPeriodDeltaPct > 5
                              ? colors.expense
                              : detail.previousPeriodDeltaPct < -5
                                ? colors.income
                                : colors.textPrimary,
                      },
                    ]}
                  >
                    {detail.previousPeriodDeltaPct === null
                      ? '—'
                      : `${detail.previousPeriodDeltaPct > 0 ? '+' : ''}${Math.round(detail.previousPeriodDeltaPct)}%`}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {detail.previousPeriodSpentMinor === null
                      ? 'Custom range'
                      : detail.previousPeriodSpentMinor === 0
                        ? 'No prior spend'
                        : `Was ${fmt(detail.previousPeriodSpentMinor)}`}
                  </Text>
                </View>
              </View>
            </Card>

            {/* 4. CUMULATIVE SPEND PACE CHART */}
            <ChartCard
              title="Spending pace"
              subtitle="Cumulative spend vs budget limit"
            >
              <ScrubLineChart
                data={detail.cumulativeSeries}
                currencyCode={status.currencyCode}
                height={180}
                lineColor={progressColor}
                hideBalances={settings.hideBalances}
                revealKey={`budget-${budget.id}-${status.spentMinor}`}
                referenceLine={
                  status.effectiveLimitMinor > 0
                    ? {
                        valueMinor: status.effectiveLimitMinor,
                        label: `Limit ${fmt(status.effectiveLimitMinor)}`,
                        color: colors.textTertiary,
                      }
                    : null
                }
                emptyLabel="No spending recorded in this period yet."
              />
            </ChartCard>

            {/* 5. RECENT PERIODS HISTORY */}
            {hasHistoryData && detail.periodHistory.length > 0 ? (
              <Card style={styles.sectionCard}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    Recent periods
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Limit {fmt(status.limitMinor)}
                  </Text>
                </View>
                <View style={styles.historyBarsRow}>
                  {detail.periodHistory.map((item) => {
                    const heightPct = Math.max(6, Math.min(100, (item.spentMinor / maxHistoryVal) * 100));
                    const barColor =
                      item.utilizationPct >= 100
                        ? colors.expense
                        : item.isCurrent
                          ? colors.accent
                          : colors.borderStrong;
                    return (
                      <View key={item.key} style={styles.historyCol}>
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            TABULAR_NUMS,
                            {
                              color: item.isCurrent ? colors.textPrimary : colors.textTertiary,
                              fontWeight: item.isCurrent ? '600' : '500',
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {item.spentMinor > 0 ? fmt(item.spentMinor) : '0'}
                        </Text>
                        <View style={[styles.historyTrack, { backgroundColor: colors.surfaceSubtle }]}>
                          <View
                            style={[
                              styles.historyFill,
                              {
                                height: `${heightPct}%`,
                                backgroundColor: barColor,
                              },
                            ]}
                          />
                        </View>
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            {
                              color: item.isCurrent ? colors.textPrimary : colors.textSecondary,
                              fontWeight: item.isCurrent ? '600' : '500',
                            },
                          ]}
                        >
                          {item.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </Card>
            ) : null}

            {/* 6. TOP BREAKDOWN (CATEGORIES FOR OVERALL / MERCHANTS FOR CATEGORY) */}
            {detail.breakdown.length > 0 ? (
              <Card style={styles.sectionCard}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  {detail.breakdownMode === 'category' ? 'Top categories' : 'Top merchants'}
                </Text>
                <HorizontalBarBreakdown
                  items={detail.breakdown.map((b) => ({
                    id: b.id,
                    label: b.label,
                    sublabel: `${b.txCount} ${b.txCount === 1 ? 'transaction' : 'transactions'}`,
                    amountMinor: b.amountMinor,
                    sharePct: b.sharePct,
                    icon: b.icon,
                    color: b.color ?? progressColor,
                  }))}
                  currencyCode={status.currencyCode}
                  hideBalances={settings.hideBalances}
                  maxItems={6}
                />
              </Card>
            ) : null}

            {/* 7. TRANSACTIONS */}
            <View style={styles.txSection}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  Transactions
                </Text>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                  {budgetTransactions.length}
                </Text>
              </View>

              {budgetTransactions.length === 0 ? (
                <Card style={styles.emptyTxCard}>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, textAlign: 'center' }]}>
                    No expenses recorded for this budget period yet.
                  </Text>
                </Card>
              ) : (
                <View style={[styles.txListCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  {budgetTransactions.map((tx, idx) => (
                    <TransactionRow
                      key={tx.id}
                      transaction={tx}
                      category={tx.categoryId ? (categoryMap.get(tx.categoryId) ?? null) : null}
                      account={accountMap.get(tx.accountId) ?? null}
                      baseCurrency={settings.baseCurrency}
                      masked={settings.hideBalances}
                      showDivider={idx < budgetTransactions.length - 1}
                      onPress={() => openScreen(`/transaction/${tx.id}`)}
                      onLongPress={() => {
                        haptics.selection();
                        setTxActionTarget(tx);
                      }}
                    />
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        )}
      </CloudPullToRefresh>

      {/* Transaction Long-Press Action Menu */}
      <AppDialog
        visible={Boolean(txActionTarget)}
        onClose={() => setTxActionTarget(null)}
        title={txActionTarget?.merchant.trim() || 'Transaction'}
      >
        <View style={styles.actionDialogList}>
          <Pressable
            onPress={() => {
              const target = txActionTarget;
              setTxActionTarget(null);
              if (target) {
                openTransactionEditor({
                  pathname: '/transaction/[id]',
                  params: { id: target.id, edit: '1' },
                });
              }
            }}
            style={({ pressed }) => [
              styles.actionDialogRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Pencil size={17} color={colors.textPrimary} strokeWidth={1.9} />
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
              Edit transaction
            </Text>
          </Pressable>
          <View style={[styles.actionDialogDivider, { backgroundColor: colors.hairline }]} />
          <Pressable
            onPress={() => {
              const target = txActionTarget;
              setTxActionTarget(null);
              if (target) {
                haptics.warning();
                void deleteTransaction(target.id);
              }
            }}
            style={({ pressed }) => [
              styles.actionDialogRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Trash2 size={17} color={colors.expense} strokeWidth={1.9} />
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.expense }]}>
              Delete transaction
            </Text>
          </Pressable>
        </View>
      </AppDialog>

      {/* Edit Budget Sheet */}
      <BottomSheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit budget"
        footer={
          <View style={styles.footerStack}>
            <Button
              title="Save changes"
              onPress={handleSaveEdit}
              loading={saving}
              fullWidth
            />
            <Button
              title="Delete budget"
              variant="danger"
              size="sm"
              leftElement={<Trash2 size={14} color={colors.expense} />}
              onPress={() => {
                haptics.warning();
                setConfirmDeleteOpen(true);
              }}
              fullWidth
            />
          </View>
        }
      >
        <View style={styles.sheetFields}>
          <InputField
            label="Name (optional)"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Monthly groceries"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => amountRef.current?.focus()}
          />

          <BudgetCategoryPicker
            label="Categories"
            selectedIds={categoryIds}
            onChange={setCategoryIds}
          />

          <InputField
            ref={amountRef}
            label={`Spending limit (${currencyCode})`}
            value={amountInput}
            onChangeText={(t) => {
              setAmountInput(t);
              setFormError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="1000"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => (period !== 'custom' ? thresholdRef.current : null)?.focus()}
          />

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>
              Currency
            </Text>
            <View style={styles.chipRow}>
              {[...new Set([settings.baseCurrency, budget.currencyCode, ...FEATURED_CURRENCIES])].map((code) => {
                const selected = currencyCode === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => setCurrencyCode(code)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.textPrimary : colors.surface,
                        borderColor: selected ? colors.textPrimary : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.background : colors.textPrimary }]}>
                      {code}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>
              Period
            </Text>
            <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={setPeriod} size="sm" />
            {period === 'custom' ? (
              <View style={styles.customDatesRow}>
                <CalendarDateField
                  label="Start date"
                  value={startDate}
                  onChange={(value) => {
                    setStartDate(value);
                    if (endDate && value > endDate) setEndDate('');
                  }}
                  maxToday={false}
                  placeholder="Select start date"
                />
                <CalendarDateField
                  label="End date"
                  value={endDate}
                  onChange={setEndDate}
                  minDate={startDate || undefined}
                  maxToday={false}
                  placeholder="Select end date"
                />
              </View>
            ) : null}
          </View>

          <InputField
            ref={thresholdRef}
            label="Alert threshold (%)"
            value={thresholdInput}
            onChangeText={(t) => setThresholdInput(t.replace(/\D/g, '').slice(0, 3))}
            keyboardType="number-pad"
            placeholder="80"
            returnKeyType="done"
            error={formError}
          />

          <View style={[styles.toggleRow, { borderTopColor: colors.hairline }]}>
            <View style={styles.toggleCopy}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                Roll over unused funds
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Add unspent funds to the next period.
              </Text>
            </View>
            <AccentSwitch
              value={rolloverEnabled}
              onValueChange={setRolloverEnabled}
              accessibilityLabel="Roll over unused funds"
            />
          </View>
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Delete budget?"
        message="This permanently removes this budget limit. Your recorded transactions will not be affected."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          setConfirmDeleteOpen(false);
          setEditOpen(false);
          await deleteBudget(budget.id);
          haptics.warning();
          safeGoBack('/budgets');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emptyWrap: { flex: 1, justifyContent: 'center', padding: SPACING.lg },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: 56,
    gap: SPACING.md,
  },
  heroCard: {
    gap: SPACING.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  heroIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
    minWidth: 0,
  },
  heroMeta: {
    gap: 1,
    flex: 1,
    minWidth: 0,
  },
  balanceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  trackWrap: {
    position: 'relative',
    justifyContent: 'center',
    marginVertical: 2,
  },
  track: {
    width: '100%',
    height: 9,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  fill: {
    height: 9,
    borderRadius: RADII.pill,
  },
  thresholdTick: {
    position: 'absolute',
    width: 2,
    height: 15,
    borderRadius: 1,
    marginLeft: -1,
    opacity: 0.65,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  rolloverPill: {
    marginTop: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  metricsCard: {
    padding: 0,
    overflow: 'hidden',
  },
  metricsRow: {
    flexDirection: 'row',
  },
  metricCell: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    gap: 3,
  },
  metricDividerV: {
    width: StyleSheet.hairlineWidth,
  },
  metricDividerH: {
    height: StyleSheet.hairlineWidth,
  },
  sectionCard: {
    gap: SPACING.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  historyBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
    paddingTop: 4,
  },
  historyCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  historyTrack: {
    width: '100%',
    height: 76,
    borderRadius: RADII.sm,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  historyFill: {
    width: '100%',
    borderRadius: RADII.sm,
  },
  txSection: {
    gap: SPACING.xs,
  },
  emptyTxCard: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
  },
  txListCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  actionDialogList: {
    paddingVertical: 2,
  },
  actionDialogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  actionDialogDivider: {
    height: StyleSheet.hairlineWidth,
  },
  footerStack: { gap: SPACING.xs },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  customDatesRow: { gap: SPACING.sm, marginTop: SPACING.sm },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toggleCopy: { flex: 1, gap: 2 },
});
