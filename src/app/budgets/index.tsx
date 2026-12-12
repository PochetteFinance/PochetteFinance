import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Pencil,
  PieChart,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { Budget, BudgetPeriod } from '@/types/domain';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  IconBadge,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { computeBudgetStatuses } from '@/services/analytics/engine';
import { formatMoney, parseAmountToMinor } from '@/utils/money';
import { getPeriodRange } from '@/utils/date';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';

const PERIOD_OPTIONS: readonly { value: BudgetPeriod; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'custom', label: 'Custom' },
];

export default function BudgetsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const budgets = useFinanceStore((s) => s.budgets);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addBudget = useFinanceStore((s) => s.addBudget);
  const updateBudget = useFinanceStore((s) => s.updateBudget);
  const deleteBudget = useFinanceStore((s) => s.deleteBudget);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.baseCurrency);
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rolloverEnabled, setRolloverEnabled] = useState(false);
  const [thresholdInput, setThresholdInput] = useState('80');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => !c.deletedAt && !c.isArchived && c.kind === 'expense'),
    [categories],
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const budgetMap = useMemo(
    () => new Map(budgets.map((b) => [b.id, b])),
    [budgets],
  );

  const currentRange = useMemo(() => getPeriodRange('month', 0), []);

  const statuses = useMemo(
    () =>
      computeBudgetStatuses({
        budgets,
        transactions,
        exchangeRates,
        baseCurrency: settings.baseCurrency,
        range: currentRange,
      }),
    [budgets, currentRange, exchangeRates, settings.baseCurrency, transactions],
  );

  const healthyCount = statuses.filter((s) => s.health === 'healthy').length;
  const approachingCount = statuses.filter((s) => s.health === 'approaching').length;
  const exceededCount = statuses.filter((s) => s.health === 'exceeded').length;

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategoryId(null);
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
    setCategoryId(budget.categoryId);
    const digits = budget.currencyCode === 'LBP' || budget.currencyCode === 'JPY' ? 0 : 2;
    setAmountInput(String(budget.amountMinor / 10 ** digits));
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
    const selectedCategory = categoryId ? categoryMap.get(categoryId) : null;
    const resolvedName =
      name.trim() || (selectedCategory ? `${selectedCategory.name} Budget` : 'Overall Monthly Budget');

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
          categoryId,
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
          categoryId,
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
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeft size={18} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Budgets</Text>
        <Pressable
          onPress={openCreate}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Add budget"
          style={[styles.headerActionBtn, { backgroundColor: colors.accent }]}
        >
          <Plus size={19} color={colors.onAccent} strokeWidth={2.4} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {statuses.length > 0 && (
          <Card elevated style={styles.overviewCard}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>Budget Health</Text>
            <View style={styles.healthRow}>
              <View style={styles.healthPill}>
                <Text style={[TYPOGRAPHY.amountLg, { color: colors.income }]}>{healthyCount}</Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Healthy</Text>
              </View>
              <View style={styles.healthPill}>
                <Text style={[TYPOGRAPHY.amountLg, { color: colors.warning }]}>{approachingCount}</Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Approaching</Text>
              </View>
              <View style={styles.healthPill}>
                <Text style={[TYPOGRAPHY.amountLg, { color: colors.expense }]}>{exceededCount}</Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Exceeded</Text>
              </View>
            </View>
          </Card>
        )}

        {statuses.length === 0 ? (
          <Card>
            <EmptyState
              icon="layers"
              title="No Active Budgets"
              description="Create an overall spending cap or per-category budget to track daily allowance and alerts."
              actionLabel="Create Budget"
              onAction={openCreate}
            />
          </Card>
        ) : (
          statuses.map((st) => {
            const budget = budgetMap.get(st.budgetId);
            const category = st.categoryId ? categoryMap.get(st.categoryId) : null;
            const barColor =
              st.health === 'exceeded'
                ? colors.expense
                : st.health === 'approaching'
                  ? colors.warning
                  : colors.income;
            const badgeTone =
              st.health === 'exceeded'
                ? 'expense'
                : st.health === 'approaching'
                  ? 'warning'
                  : 'income';
            const badgeLabel =
              st.health === 'exceeded'
                ? 'Exceeded'
                : st.health === 'approaching'
                  ? 'Approaching'
                  : 'Healthy';

            return (
              <Card key={st.budgetId} style={styles.budgetCard}>
                <View style={styles.cardHeader}>
                  {category ? (
                    <IconBadge
                      name={category.icon}
                      size={40}
                      color={category.color}
                      backgroundColor={`${category.color}1E`}
                    />
                  ) : (
                    <View style={[styles.overallIcon, { backgroundColor: colors.accentSoft }]}>
                      <PieChart size={19} color={colors.accent} strokeWidth={1.9} />
                    </View>
                  )}
                  <View style={styles.titleCol}>
                    <View style={styles.titleLine}>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                        {st.name}
                      </Text>
                      <Badge label={badgeLabel} tone={badgeTone} />
                    </View>
                    <View style={styles.subtitleLine}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {budget?.period ? `${budget.period.charAt(0).toUpperCase()}${budget.period.slice(1)}` : 'Monthly'}
                        {st.categoryId === null ? ' · Overall' : ''}
                      </Text>
                      {budget?.rolloverEnabled ? (
                        <View style={styles.rolloverTag}>
                          <RotateCw size={11} color={colors.accent} />
                          <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontSize: 11 }]}>
                            Rollover {st.rolloverMinor > 0 ? `+${formatMoney(st.rolloverMinor, st.currencyCode, { masked: settings.hideBalances })}` : 'On'}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  {budget ? (
                    <Pressable
                      onPress={() => openEdit(budget)}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${st.name}`}
                      style={[styles.editBtn, { backgroundColor: colors.surfaceSubtle }]}
                    >
                      <Pencil size={15} color={colors.textSecondary} />
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.numbersRow}>
                  <Text style={[TYPOGRAPHY.amountLg, { color: colors.textPrimary }]}>
                    {formatMoney(st.spentMinor, st.currencyCode, { masked: settings.hideBalances })}
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, fontVariant: ['tabular-nums'] }]}>
                    of {formatMoney(st.effectiveLimitMinor, st.currencyCode, { masked: settings.hideBalances })} · {Math.round(st.utilizationPct)}%
                  </Text>
                </View>

                <View style={[styles.track, { backgroundColor: colors.surfaceSubtle }]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${Math.min(100, Math.max(0, st.utilizationPct))}%`,
                        backgroundColor: barColor,
                      },
                    ]}
                  />
                </View>

                <View style={styles.statsStrip}>
                  <View style={[styles.statBox, { backgroundColor: colors.surfaceSubtle }]}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {st.remainingMinor >= 0 ? 'Remaining' : 'Over Budget'}
                    </Text>
                    <Text
                      style={[
                        TYPOGRAPHY.amountSm,
                        { color: st.remainingMinor >= 0 ? colors.textPrimary : colors.expense, marginTop: 2 },
                      ]}
                    >
                      {formatMoney(Math.abs(st.remainingMinor), st.currencyCode, { masked: settings.hideBalances })}
                    </Text>
                  </View>
                  <View style={[styles.statBox, { backgroundColor: colors.surfaceSubtle }]}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Daily Allowance ({st.daysRemaining}d left)
                    </Text>
                    <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary, marginTop: 2 }]}>
                      {formatMoney(Math.max(0, st.dailyAllowanceMinor), st.currencyCode, { masked: settings.hideBalances })}/day
                    </Text>
                  </View>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit Budget' : 'New Budget'}
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save Changes' : 'Create Budget'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
              <Button
                title="Delete Budget"
                variant="danger"
                size="sm"
                leftElement={<Trash2 size={14} color={colors.expense} />}
                onPress={async () => {
                  await deleteBudget(editing.id);
                  haptics.warning();
                  setSheetOpen(false);
                }}
                fullWidth
              />
            ) : null}
          </View>
        }
      >
        <View style={styles.sheetFields}>
          <InputField
            label="Budget Name (Optional)"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Monthly Living Expenses"
          />

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Scope</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              <Pressable
                onPress={() => setCategoryId(null)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: categoryId === null ? colors.accentSoft : colors.surfaceSubtle,
                    borderColor: categoryId === null ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.caption, { color: categoryId === null ? colors.accent : colors.textPrimary }]}>
                  Overall Budget
                </Text>
              </Pressable>
              {expenseCategories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setCategoryId(cat.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <InputField
            label={`Spending Limit (${currencyCode})`}
            value={amountInput}
            onChangeText={(t) => {
              setAmountInput(t);
              setFormError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="1000"
          />

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Currency</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {FEATURED_CURRENCIES.map((code) => {
                const selected = currencyCode === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => setCurrencyCode(code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {code}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Period</Text>
            <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={setPeriod} size="sm" />
          </View>

          {period === 'custom' ? (
            <View style={styles.customDatesRow}>
              <InputField
                label="Start (YYYY-MM-DD)"
                value={startDate}
                onChangeText={setStartDate}
                placeholder="2026-12-01"
                containerStyle={styles.flexField}
              />
              <InputField
                label="End (YYYY-MM-DD)"
                value={endDate}
                onChangeText={setEndDate}
                placeholder="2026-12-31"
                containerStyle={styles.flexField}
              />
            </View>
          ) : null}

          <InputField
            label="Alert Threshold (%)"
            value={thresholdInput}
            onChangeText={(t) => setThresholdInput(t.replace(/\D/g, '').slice(0, 3))}
            keyboardType="number-pad"
            placeholder="80"
            error={formError}
          />

          <View style={[styles.toggleRow, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <View style={styles.toggleCopy}>
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Unused Budget Rollover</Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Carry unspent allowance forward into the next period
              </Text>
            </View>
            <Switch
              value={rolloverEnabled}
              onValueChange={setRolloverEnabled}
              trackColor={{ false: colors.surfacePressed, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>
      </BottomSheet>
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
    height: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.md },
  overviewCard: { gap: SPACING.sm },
  healthRow: { flexDirection: 'row', gap: SPACING.sm },
  healthPill: { flex: 1, gap: 2 },
  budgetCard: { gap: SPACING.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  overallIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: { flex: 1, gap: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subtitleLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rolloverTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  editBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numbersRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  track: { height: 8, borderRadius: RADII.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: RADII.pill },
  statsStrip: { flexDirection: 'row', gap: SPACING.xs },
  statBox: {
    flex: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
  },
  footerStack: { gap: SPACING.xs },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  customDatesRow: { flexDirection: 'row', gap: SPACING.xs },
  flexField: { flex: 1 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  toggleCopy: { flex: 1, gap: 2 },
});
