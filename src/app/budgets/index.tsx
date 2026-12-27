import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { BudgetCategoryPicker } from '@/components/BudgetCategoryPicker';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronRight,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { Budget, BudgetPeriod } from '@/types/domain';
import {
  AccentSwitch,
  AppDialog,
  BottomSheet,
  Button,
  CalendarDateField,
  CloudPullToRefresh,
  ConfirmDialog,
  EmptyState,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { computeBudgetStatuses } from '@/services/analytics/engine';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { formatShortDate, getPeriodRange } from '@/utils/date';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';
import { openScreen } from '@/utils/openScreen';

const PERIOD_OPTIONS: readonly { value: BudgetPeriod; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'custom', label: 'Custom' },
];

function ExpandableCustomDates({
  expanded,
  reducedMotion,
  children,
}: {
  expanded: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const contentHeightRef = useRef(0);
  const hasMeasuredRef = useRef(false);
  const heightSV = useSharedValue(0);
  const marginTopSV = useSharedValue(expanded ? SPACING.md : 0);
  const opacitySV = useSharedValue(expanded ? 1 : 0);
  const translateYSV = useSharedValue(expanded ? 0 : -6);

  useEffect(() => {
    if (!hasMeasuredRef.current) return;
    const targetHeight = expanded ? contentHeightRef.current : 0;
    const targetMargin = expanded ? SPACING.md : 0;
    if (reducedMotion) {
      heightSV.set(targetHeight);
      marginTopSV.set(targetMargin);
      opacitySV.set(expanded ? 1 : 0);
      translateYSV.set(expanded ? 0 : -6);
    } else {
      const duration = expanded ? 260 : 220;
      heightSV.set(withTiming(targetHeight, { duration, easing: Easing.out(Easing.cubic) }));
      marginTopSV.set(withTiming(targetMargin, { duration, easing: Easing.out(Easing.cubic) }));
      opacitySV.set(
        withTiming(expanded ? 1 : 0, {
          duration: expanded ? 220 : 150,
          easing: Easing.out(Easing.quad),
        }),
      );
      translateYSV.set(
        withTiming(expanded ? 0 : -6, {
          duration: expanded ? 260 : 180,
          easing: Easing.out(Easing.cubic),
        }),
      );
    }
  }, [expanded, reducedMotion, heightSV, marginTopSV, opacitySV, translateYSV]);

  const outerStyle = useAnimatedStyle(() => ({
    height: heightSV.value,
    marginTop: marginTopSV.value,
    overflow: 'hidden' as const,
  }));

  const innerStyle = useAnimatedStyle(() => ({
    opacity: opacitySV.value,
    transform: [{ translateY: translateYSV.value }],
  }));

  return (
    <Animated.View
      style={outerStyle}
      pointerEvents={expanded ? 'auto' : 'none'}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
    >
      <Animated.View
        style={[styles.expandableInner, innerStyle]}
        onLayout={(e) => {
          const h = Math.ceil(e.nativeEvent.layout.height);
          if (h <= 0) return;
          const prev = contentHeightRef.current;
          contentHeightRef.current = h;
          if (!hasMeasuredRef.current) {
            hasMeasuredRef.current = true;
            if (expanded) {
              heightSV.set(h);
              marginTopSV.set(SPACING.md);
              opacitySV.set(1);
              translateYSV.set(0);
            }
          } else if (expanded && h !== prev) {
            if (reducedMotion) {
              heightSV.set(h);
            } else {
              heightSV.set(withTiming(h, { duration: 220, easing: Easing.out(Easing.cubic) }));
            }
          }
        }}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export default function BudgetsScreen() {
  const { colors, reducedMotion } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle();
  const budgets = useFinanceStore((s) => s.budgets);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addBudget = useFinanceStore((s) => s.addBudget);
  const updateBudget = useFinanceStore((s) => s.updateBudget);
  const deleteBudget = useFinanceStore((s) => s.deleteBudget);

  const [actionTarget, setActionTarget] = useState<Budget | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const amountRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const thresholdRef = useRef<React.ComponentRef<typeof TextInput>>(null);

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

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const budgetMap = useMemo(
    () => new Map(budgets.map((b) => [b.id, b])),
    [budgets],
  );

  const iouItems = useFinanceStore((s) => s.iouItems);
  const currentRange = useMemo(() => getPeriodRange('month', 0), []);

  const statuses = useMemo(
    () =>
      computeBudgetStatuses({
        budgets,
        transactions,
        exchangeRates,
        baseCurrency: settings.baseCurrency,
        range: currentRange,
        iouItems,
      }),
    [budgets, currentRange, exchangeRates, iouItems, settings.baseCurrency, transactions],
  );

  const budgetHealth = [
    { label: 'On track', count: statuses.filter((status) => status.health === 'healthy').length, color: colors.accent },
    { label: 'Near limit', count: statuses.filter((status) => status.health === 'approaching').length, color: colors.warning },
    { label: 'At or over limit', count: statuses.filter((status) => status.health === 'exceeded').length, color: colors.expense },
  ];

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategoryIds([]);
    setAmountInput('');
    setCurrencyCode(settings.baseCurrency);
    setPeriod('monthly');
    setStartDate('');
    setEndDate('');
    setRolloverEnabled(false);
    setThresholdInput('80');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (budget: Budget) => {
    setEditing(budget);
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
    setSheetOpen(true);
  };

  const handleSave = async () => {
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
        setFormError('Custom period requires Start and End dates (YYYY-MM-DD).');
        return;
      }
      if (endDate.trim() < startDate.trim()) {
        setFormError('End date must be on or after start date.');
        return;
      }
    }

    setSaving(true);
    try {
      if (editing) {
        await updateBudget(editing.id, {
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
      } else {
        await addBudget({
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
      }
      haptics.success();
      setSheetOpen(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save this budget. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Budgets"
        backFallback="/(tabs)"
        hideBackOnDesktop
        right={<HeaderAddButton label="New Budget" onPress={openCreate} />}
      />

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <ScrollView
            contentContainerStyle={[styles.content, desktopContentStyle]}
            showsVerticalScrollIndicator={false}
            {...scrollProps}
          >
        {statuses.length > 0 && (
          <View style={[styles.summary, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            {budgetHealth.map(({ label, count, color }, index) => (
              <View
                key={label}
                style={[styles.summaryItem, index > 0 && styles.summaryDivider, { borderColor: colors.border }]}
              >
                <Text style={[TYPOGRAPHY.amountLg, { color: count > 0 ? color : colors.textSecondary }]}>{count}</Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{label}</Text>
              </View>
            ))}
          </View>
        )}

        {statuses.length === 0 ? (
          <EmptyState
            icon="layers"
            title="No active budgets"
            description="Set a spending limit for everything or for a single category."
          />
        ) : (
          [
            { title: 'Overall', overall: true, items: statuses.filter((status) => status.categoryIds.length === 0) },
            { title: 'Category budgets', overall: false, items: statuses.filter((status) => status.categoryIds.length > 0) },
          ].filter((group) => group.items.length > 0).map((group) => (
            <View key={group.title} style={styles.group}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]} accessibilityRole="header">
                {group.title}
              </Text>
              <View style={[styles.cards, isDesktop && !group.overall && styles.desktopGrid]}>
                {group.items.map((status) => {
                  const budget = budgetMap.get(status.budgetId);
                  if (!budget) return null;

                  const category = budget.categoryIds.length === 1 ? categoryMap.get(budget.categoryIds[0]) : null;
                  const formatAmount = (amount: number) =>
                    formatMoney(amount, status.currencyCode, { masked: settings.hideBalances });
                  const progressColor = status.remainingMinor < 0 ? colors.expense
                    : status.health !== 'healthy' ? colors.warning : colors.accent;
                  const balanceLabel = status.remainingMinor < 0 ? 'over limit'
                    : status.remainingMinor === 0 ? 'limit reached' : 'left';
                  const remaining = formatAmount(Math.abs(status.remainingMinor));
                  const spending = `${formatAmount(status.spentMinor)} of ${formatAmount(status.effectiveLimitMinor)} spent`;
                  const periodLabel =
                    budget.period === 'custom' && budget.startDate && budget.endDate
                      ? `${formatShortDate(budget.startDate + 'T00:00:00')} – ${formatShortDate(budget.endDate + 'T00:00:00')}`
                      : PERIOD_OPTIONS.find((option) => option.value === budget.period)?.label ?? 'Monthly';
                  const nameIncludesCategory = Boolean(
                    category && status.name.trim().toLowerCase().includes(category.name.toLowerCase()),
                  );
                  const subtitle =
                    category && !nameIncludesCategory ? category.name : periodLabel;
                  const rightPeriodTag =
                    category && !nameIncludesCategory ? periodLabel : null;
                  const dailyAllowanceLabel =
                    status.daysRemaining > 0 && status.dailyAllowanceMinor > 0
                      ? `${formatAmount(status.dailyAllowanceMinor)}/day`
                      : null;
                  const daysLeftLabel =
                    status.daysRemaining > 0
                      ? `${status.daysRemaining} ${status.daysRemaining === 1 ? 'day' : 'days'} left`
                      : null;
                  const rolloverLabel =
                    status.rolloverMinor > 0
                      ? `+${formatAmount(status.rolloverMinor)} rolled over`
                      : null;

                  return (
                    <Pressable
                      key={status.budgetId}
                      onPress={() => {
                        haptics.selection();
                        openScreen({
                          pathname: '/budgets/[id]',
                          params: { id: budget.id },
                        } as unknown as Parameters<typeof openScreen>[0]);
                      }}
                      onLongPress={() => {
                        haptics.selection();
                        setActionTarget(budget);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${status.name}, ${periodLabel}, ${remaining} ${balanceLabel}, ${spending}${dailyAllowanceLabel && daysLeftLabel ? `, ${dailyAllowanceLabel}, ${daysLeftLabel}` : ''}`}
                      accessibilityHint="View budget breakdown and insights"
                      style={({ pressed }) => [
                        styles.budgetRow,
                        group.overall && styles.overallRow,
                        isDesktop && !group.overall && styles.desktopGridItem,
                        {
                          backgroundColor: group.overall ? colors.surfaceElevated : colors.surface,
                          borderColor: colors.border,
                          opacity: pressed ? 0.74 : 1,
                        },
                      ]}
                    >
                      <View style={styles.rowHeader}>
                        <View style={styles.rowTitle}>
                          <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
                            {status.name}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                            {subtitle}
                          </Text>
                        </View>
                        <View style={styles.rowHeaderRight}>
                          {rightPeriodTag ? (
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                              {rightPeriodTag}
                            </Text>
                          ) : null}
                          <ChevronRight size={17} color={colors.textTertiary} />
                        </View>
                      </View>

                      <View style={styles.balanceRow}>
                        <Text style={[
                          group.overall ? TYPOGRAPHY.title1 : TYPOGRAPHY.amountLg,
                          TABULAR_NUMS,
                          { color: status.remainingMinor > 0 ? colors.textPrimary : progressColor },
                        ]}>{remaining}</Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{balanceLabel}</Text>
                      </View>
                      <View style={[
                        styles.track,
                        { backgroundColor: status.health === 'healthy' ? colors.accentSoft : colors.border },
                      ]}>
                        <View style={[
                          styles.fill,
                          {
                            backgroundColor: progressColor,
                            width: `${Math.min(100, Math.max(0, status.utilizationPct))}%`,
                          },
                        ]} />
                      </View>
                      <View style={styles.spendingRow}>
                        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary, flexShrink: 1 }]}>
                          {spending}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: progressColor, fontWeight: '600' }]}>
                          {Math.round(status.utilizationPct)}% used
                        </Text>
                      </View>
                      {dailyAllowanceLabel && daysLeftLabel ? (
                        <View style={[styles.paceRow, { borderTopColor: colors.hairline }]}>
                          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                            {dailyAllowanceLabel}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                            {daysLeftLabel}
                          </Text>
                        </View>
                      ) : null}
                      {rolloverLabel ? (
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                          {rolloverLabel}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))
        )}
          </ScrollView>
        )}
      </CloudPullToRefresh>

      {/* Long-Press Quick Action Menu */}
      <AppDialog
        visible={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        title={actionTarget?.name ?? 'Budget'}
      >
        <View style={styles.actionDialogList}>
          <Pressable
            onPress={() => {
              const target = actionTarget;
              setActionTarget(null);
              if (target) openEdit(target);
            }}
            style={({ pressed }) => [
              styles.actionDialogRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Pencil size={17} color={colors.textPrimary} strokeWidth={1.9} />
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
              Edit budget
            </Text>
          </Pressable>
          <View style={[styles.actionDialogDivider, { backgroundColor: colors.hairline }]} />
          <Pressable
            onPress={() => {
              const target = actionTarget;
              setActionTarget(null);
              if (target) {
                setEditing(target);
                haptics.warning();
                setConfirmDeleteOpen(true);
              }
            }}
            style={({ pressed }) => [
              styles.actionDialogRow,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Trash2 size={17} color={colors.expense} strokeWidth={1.9} />
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.expense }]}>
              Delete budget
            </Text>
          </Pressable>
        </View>
      </AppDialog>

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit budget' : 'New budget'}
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save changes' : 'Create budget'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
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
            ) : null}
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
            onSubmitEditing={() =>
              (period !== 'custom' ? thresholdRef.current : null)?.focus()
            }
          />

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Currency</Text>
            <View style={styles.chipRow}>
              {[...new Set([settings.baseCurrency, editing?.currencyCode ?? settings.baseCurrency, ...FEATURED_CURRENCIES])].map((code) => {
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
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Period</Text>
            <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={setPeriod} size="sm" />
            <ExpandableCustomDates expanded={period === 'custom'} reducedMotion={reducedMotion}>
              <View style={styles.customDatesRow}>
                <CalendarDateField
                  label="Start date"
                  value={startDate}
                  onChange={value => {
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
            </ExpandableCustomDates>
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
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Roll over unused funds</Text>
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
        visible={confirmDeleteOpen && Boolean(editing)}
        title="Delete budget?"
        message="This permanently removes this budget limit. Your recorded transactions will not be affected."
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          if (!editing) return;
          setConfirmDeleteOpen(false);
          await deleteBudget(editing.id);
          haptics.warning();
          setSheetOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    minHeight: 52,
  },
  headerBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: 56, paddingTop: SPACING.sm, gap: SPACING.lg },
  desktopGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  desktopGridItem: {
    width: '48.8%',
    minWidth: 280,
    flexGrow: 1,
  },
  createButton: { minHeight: 44, borderRadius: RADII.pill, paddingHorizontal: SPACING.sm, flexDirection: 'row', alignItems: 'center', gap: 6 },
  summary: { flexDirection: 'row', borderRadius: RADII.md, borderWidth: StyleSheet.hairlineWidth, paddingVertical: SPACING.sm },
  summaryItem: { flex: 1, paddingHorizontal: SPACING.sm, gap: 2 },
  summaryDivider: { borderLeftWidth: StyleSheet.hairlineWidth },
  group: { gap: SPACING.sm },
  cards: { gap: SPACING.xs },
  budgetRow: { borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.md, padding: SPACING.md, gap: 6 },
  overallRow: { padding: SPACING.lg, borderRadius: RADII.lg, gap: 8 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  rowTitle: { flex: 1, gap: 2, minWidth: 0 },
  rowHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  paceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingTop: 6,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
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
  balanceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 6, marginTop: SPACING.xs },
  track: {
    width: '100%',
    height: 8,
    minHeight: 8,
    flexShrink: 0,
    borderRadius: RADII.pill,
    overflow: 'hidden',
    marginVertical: 3,
  },
  spendingRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  fill: { height: 8, borderRadius: RADII.pill },
  footerStack: { gap: SPACING.xs },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  expandableInner: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  customDatesRow: { gap: SPACING.sm },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toggleCopy: { flex: 1, gap: 2 },
});
