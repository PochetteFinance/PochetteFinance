import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeOutUp,
  LinearTransition,
} from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Archive,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Landmark,
  Pencil,
  Plus,
  Target,
  Trash2,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { SavingsGoal } from '@/types/domain';
import {
  Badge,
  BottomSheet,
  Button,
  CalendarDateField,
  Card,
  CloudPullToRefresh,
  EmptyState,
  IconBadge,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { formatMoney, parseAmountToMinor, convertMinorAmount, resolveExchangeRate } from '@/utils/money';
import { getGoalCurrentMinor, isGoalCompleted } from '@/utils/goals';
import { formatFullDate } from '@/utils/date';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';

const GOAL_ICONS = ['target', 'piggy-bank', 'plane', 'car', 'home', 'graduation-cap', 'shield', 'award'] as const;

export default function SavingsGoalsScreen() {
  const { colors, reducedMotion } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle();
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const goalContributions = useFinanceStore((s) => s.goalContributions);
  const accounts = useFinanceStore((s) => s.accounts);
  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addSavingsGoal = useFinanceStore((s) => s.addSavingsGoal);
  const updateSavingsGoal = useFinanceStore((s) => s.updateSavingsGoal);
  const deleteSavingsGoal = useFinanceStore((s) => s.deleteSavingsGoal);
  const recordGoalContribution = useFinanceStore((s) => s.recordGoalContribution);

  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [referenceNowMs] = useState(() => Date.now());

  // Add/Edit Goal sheet
  const [goalSheetOpen, setGoalSheetOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const targetAmountRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const contribNoteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [name, setName] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.baseCurrency);
  const [targetDate, setTargetDate] = useState('');
  const [linkedAccountId, setLinkedAccountId] = useState<string | null>(null);
  const [icon, setIcon] = useState<string>('target');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Contribute / Withdraw sheet
  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribType, setContribType] = useState<'contribute' | 'withdraw'>('contribute');
  const [contribAmount, setContribAmount] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [contribError, setContribError] = useState<string | null>(null);
  const [contribSaving, setContribSaving] = useState(false);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );

  const visibleGoals = useMemo(
    () =>
      savingsGoals
        .filter((g) => !g.deletedAt && (tab === 'archived' ? g.isArchived : !g.isArchived))
        .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted)),
    [savingsGoals, tab],
  );

  const totalSavedBase = useMemo(() => {
    let sum = 0;
    for (const g of savingsGoals) {
      if (g.deletedAt || g.isArchived) continue;
      const currentMinor = getGoalCurrentMinor(g, accounts, exchangeRates);
      if (g.currencyCode === settings.baseCurrency) {
        sum += currentMinor;
      } else {
        const rate = resolveExchangeRate(g.currencyCode, settings.baseCurrency, exchangeRates);
        const conv = convertMinorAmount(currentMinor, g.currencyCode, settings.baseCurrency, rate?.rate);
        if (conv !== null) sum += conv;
      }
    }
    return sum;
  }, [accounts, exchangeRates, savingsGoals, settings.baseCurrency]);

  const computeGoalMetrics = (goal: SavingsGoal) => {
    const currentMinor = getGoalCurrentMinor(goal, accounts, exchangeRates);
    const completed = isGoalCompleted(goal, currentMinor);
    const remainingMinor = Math.max(0, goal.targetAmountMinor - currentMinor);
    const pct =
      goal.targetAmountMinor > 0
        ? Math.min(100, (currentMinor / goal.targetAmountMinor) * 100)
        : 0;

    let requiredMonthlyMinor: number | null = null;
    if (goal.targetDate && remainingMinor > 0) {
      const targetMs = new Date(goal.targetDate).getTime();
      const monthsLeft = Math.max(1, (targetMs - referenceNowMs) / (30.4375 * 24 * 60 * 60 * 1000));
      if (Number.isFinite(monthsLeft)) {
        requiredMonthlyMinor = Math.ceil(remainingMinor / monthsLeft);
      }
    }

    // Estimated completion date based on last 90 days of inflows (or manual contributions)
    let estimatedDateLabel: string | null = null;
    if (remainingMinor > 0) {
      const ninetyDaysAgo = referenceNowMs - 90 * 24 * 60 * 60 * 1000;
      let totalRecent = 0;
      if (goal.linkedAccountId) {
        for (const tx of transactions) {
          if (tx.deletedAt || new Date(tx.occurredAt).getTime() < ninetyDaysAgo) continue;
          if (tx.type === 'income' && tx.accountId === goal.linkedAccountId) {
            totalRecent += tx.amountMinor;
          } else if (tx.type === 'transfer' && tx.toAccountId === goal.linkedAccountId) {
            totalRecent += tx.toAmountMinor ?? tx.amountMinor;
          }
        }
      }
      if (totalRecent <= 0) {
        const recentPositive = goalContributions.filter(
          (c) => !c.deletedAt && c.goalId === goal.id && c.amountMinor > 0 && new Date(c.occurredAt).getTime() >= ninetyDaysAgo,
        );
        totalRecent = recentPositive.reduce((acc, c) => acc + c.amountMinor, 0);
      }
      if (totalRecent > 0) {
        const monthlyPace = totalRecent / 3;
        const monthsNeeded = remainingMinor / monthlyPace;
        if (monthsNeeded <= 240) {
          const est = new Date(referenceNowMs + monthsNeeded * 30.4375 * 24 * 60 * 60 * 1000);
          estimatedDateLabel = formatFullDate(est);
        }
      }
    }

    return { currentMinor, completed, remainingMinor, pct, requiredMonthlyMinor, estimatedDateLabel };
  };

  const openCreateGoal = () => {
    setEditingGoal(null);
    setName('');
    setTargetInput('');
    setCurrencyCode(settings.baseCurrency);
    setTargetDate('');
    setLinkedAccountId(activeAccounts.find((a) => a.type === 'savings')?.id ?? null);
    setIcon('target');
    setFormError(null);
    setGoalSheetOpen(true);
  };

  const openEditGoal = (goal: SavingsGoal) => {
    setEditingGoal(goal);
    setName(goal.name);
    const digits = goal.currencyCode === 'LBP' || goal.currencyCode === 'JPY' ? 0 : 2;
    setTargetInput(String(goal.targetAmountMinor / 10 ** digits));
    setCurrencyCode(goal.currencyCode);
    setTargetDate(goal.targetDate ?? '');
    setLinkedAccountId(goal.linkedAccountId);
    setIcon(goal.icon);
    setFormError(null);
    setGoalSheetOpen(true);
  };

  const handleSaveGoal = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Please enter a goal name.');
      return;
    }
    const targetMinor = parseAmountToMinor(targetInput, currencyCode);
    if (!targetMinor || targetMinor <= 0) {
      setFormError('Enter a valid positive target amount.');
      return;
    }
    const cleanDate = targetDate.trim() || null;
    if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setFormError('Target date must use YYYY-MM-DD format.');
      return;
    }

    setSaving(true);
    try {
      if (editingGoal) {
        await updateSavingsGoal(editingGoal.id, {
          name: trimmed,
          targetAmountMinor: targetMinor,
          currencyCode,
          targetDate: cleanDate,
          linkedAccountId,
          icon,
          isCompleted: editingGoal.currentAmountMinor >= targetMinor,
        });
      } else {
        await addSavingsGoal({
          name: trimmed,
          targetAmountMinor: targetMinor,
          currencyCode,
          targetDate: cleanDate,
          linkedAccountId,
          icon,
          color: colors.accent,
        });
      }
      haptics.success();
      setGoalSheetOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const openContributionSheet = (goal: SavingsGoal, mode: 'contribute' | 'withdraw') => {
    setContribGoal(goal);
    setContribType(mode);
    setContribAmount('');
    setContribNote('');
    setContribError(null);
  };

  const handleRecordContribution = async () => {
    if (!contribGoal) return;
    const minor = parseAmountToMinor(contribAmount, contribGoal.currencyCode);
    if (!minor || minor <= 0) {
      setContribError('Enter a valid positive amount.');
      return;
    }
    if (contribType === 'withdraw' && minor > contribGoal.currentAmountMinor) {
      setContribError('Withdrawal exceeds current allocated savings.');
      return;
    }
    setContribSaving(true);
    try {
      await recordGoalContribution({
        goalId: contribGoal.id,
        amountMinor: contribType === 'contribute' ? minor : -minor,
        accountId: contribGoal.linkedAccountId,
        note: contribNote.trim() || null,
      });
      haptics.success();
      setContribGoal(null);
    } finally {
      setContribSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader
          title="Savings Goals"
          hideBackOnDesktop
          right={(
            <Button
              title="New Goal"
              size="sm"
              onPress={openCreateGoal}
              leftElement={<Plus size={16} color={colors.onAccent} strokeWidth={2.4} />}
            />
          )}
        />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={() => safeGoBack('/(tabs)')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <ArrowLeft size={18} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Savings Goals</Text>
          <Pressable
            onPress={openCreateGoal}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Add goal"
            style={[styles.headerActionBtn, { backgroundColor: colors.accent }]}
          >
            <Plus size={19} color={colors.onAccent} strokeWidth={2.4} />
          </Pressable>
        </View>
      )}

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <ScrollView
            contentContainerStyle={[styles.content, desktopContentStyle]}
            showsVerticalScrollIndicator={false}
            {...scrollProps}
          >
        <Card elevated style={styles.summaryCard}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>Total Allocated Savings</Text>
          <Text style={[TYPOGRAPHY.display, { color: colors.textPrimary, marginTop: 4 }]}>
            {formatMoney(totalSavedBase, settings.baseCurrency, { masked: settings.hideBalances })}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 6 }]}>
            Goal allocations track earmarked savings cleanly without double-counting as expenses.
          </Text>
        </Card>

        <SegmentedControl
          options={[
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {visibleGoals.length === 0 ? (
          <Card>
            <EmptyState
              icon="target"
              title={tab === 'archived' ? 'No Archived Goals' : 'No Savings Goals Yet'}
              description={
                tab === 'archived'
                  ? 'Archived savings goals appear here.'
                  : 'Create a goal for an emergency fund, travel, or major purchase and track progress over time.'
              }
              actionLabel={tab === 'active' ? 'Create Goal' : undefined}
              onAction={tab === 'active' ? openCreateGoal : undefined}
            />
          </Card>
        ) : (
          <View style={styles.goalsList}>
            {visibleGoals.map((goal) => {
              const { currentMinor, completed, remainingMinor, pct, requiredMonthlyMinor, estimatedDateLabel } =
                computeGoalMetrics(goal);
              const linkedAccount = goal.linkedAccountId ? accountMap.get(goal.linkedAccountId) : null;
              return (
                <Animated.View
                  key={goal.id}
                  exiting={reducedMotion ? undefined : FadeOutUp.duration(220).easing(Easing.out(Easing.cubic))}
                  layout={reducedMotion ? undefined : LinearTransition.duration(260).easing(Easing.out(Easing.cubic))}
                >
                  <Card style={styles.goalCard}>
                <View style={styles.goalHeader}>
                  <IconBadge
                    name={goal.icon}
                    size={42}
                    color={colors.accent}
                    backgroundColor={colors.accentSoft}
                  />
                  <View style={styles.goalTitleWrap}>
                    <View style={styles.titleLine}>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]} numberOfLines={1}>
                        {goal.name}
                      </Text>
                      {completed ? <Badge label="Completed" tone="income" /> : null}
                    </View>
                    <View style={styles.metaLine}>
                      {linkedAccount ? (
                        <View style={styles.inlineMeta}>
                          <Landmark size={12} color={colors.textTertiary} />
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            {linkedAccount.name} · Live balance
                          </Text>
                        </View>
                      ) : null}
                      {goal.targetDate ? (
                        <View style={styles.inlineMeta}>
                          <Calendar size={12} color={colors.textTertiary} />
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            Target {goal.targetDate}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <Pressable
                    onPress={() => openEditGoal(goal)}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${goal.name}`}
                    style={[styles.smallIconBtn, { backgroundColor: colors.surfaceSubtle }]}
                  >
                    <Pencil size={15} color={colors.textSecondary} />
                  </Pressable>
                </View>

                <View style={styles.amountRow}>
                  <Text style={[TYPOGRAPHY.amountLg, { color: colors.textPrimary }]}>
                    {formatMoney(currentMinor, goal.currencyCode, { masked: settings.hideBalances })}
                  </Text>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, fontVariant: ['tabular-nums'] }]}>
                    of {formatMoney(goal.targetAmountMinor, goal.currencyCode, { masked: settings.hideBalances })} · {Math.round(pct)}%
                  </Text>
                </View>

                <View style={[styles.progressTrack, { backgroundColor: colors.accentSoft }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min(100, Math.max(0, pct))}%`,
                        backgroundColor: completed ? colors.income : colors.accent,
                      },
                    ]}
                  />
                </View>

                <View style={styles.insightsGrid}>
                  <View style={[styles.miniStat, { backgroundColor: colors.surfaceSubtle }]}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Remaining</Text>
                    <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary, marginTop: 2 }]}>
                      {formatMoney(remainingMinor, goal.currencyCode, { masked: settings.hideBalances })}
                    </Text>
                  </View>
                  <View style={[styles.miniStat, { backgroundColor: colors.surfaceSubtle }]}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {requiredMonthlyMinor !== null ? 'Required / mo' : 'Est. Completion'}
                    </Text>
                    <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary, marginTop: 2 }]} numberOfLines={1}>
                      {requiredMonthlyMinor !== null
                        ? formatMoney(requiredMonthlyMinor, goal.currencyCode, { masked: settings.hideBalances })
                        : estimatedDateLabel ?? (completed ? 'Reached' : linkedAccount ? 'Tracks account' : 'Log contributions')}
                    </Text>
                  </View>
                </View>

                {!goal.isArchived ? (
                  (() => {
                    const reachedBg = completed ? colors.accentDarker : undefined;
                    const reachedPressedBg = completed ? colors.accentDarkerPressed : undefined;
                    const reachedFg = completed ? '#FFFFFF' : colors.onAccent;

                    return linkedAccount ? (
                      <View style={styles.actionRow}>
                        <Button
                          title="Add Funds"
                          variant="primary"
                          size="sm"
                          backgroundColor={reachedBg}
                          pressedBackgroundColor={reachedPressedBg}
                          textColor={completed ? reachedFg : undefined}
                          leftElement={<ArrowUpRight size={15} color={reachedFg} />}
                          onPress={() =>
                            openTransactionEditor({
                              pathname: '/transaction/new',
                              params: { accountId: linkedAccount.id, type: 'income' },
                            })
                          }
                          style={styles.flexBtn}
                        />
                        <Button
                          title="View Account"
                          variant="secondary"
                          size="sm"
                          leftElement={<Landmark size={15} color={colors.textPrimary} />}
                          onPress={() =>
                            openScreen({
                              pathname: '/accounts/[id]',
                              params: { id: linkedAccount.id },
                            })
                          }
                          style={styles.flexBtn}
                        />
                      </View>
                    ) : (
                      <View style={styles.actionRow}>
                        <Button
                          title="Contribute"
                          variant="primary"
                          size="sm"
                          backgroundColor={reachedBg}
                          pressedBackgroundColor={reachedPressedBg}
                          textColor={completed ? reachedFg : undefined}
                          leftElement={<ArrowUpRight size={15} color={reachedFg} />}
                          onPress={() => openContributionSheet(goal, 'contribute')}
                          style={styles.flexBtn}
                        />
                        <Button
                          title="Withdraw"
                          variant="secondary"
                          size="sm"
                          leftElement={<ArrowDownLeft size={15} color={colors.textPrimary} />}
                          onPress={() => openContributionSheet(goal, 'withdraw')}
                          disabled={currentMinor <= 0}
                          style={styles.flexBtn}
                        />
                      </View>
                    );
                  })()
                ) : (
                  <Button
                    title="Restore Goal"
                    variant="secondary"
                    size="sm"
                    onPress={() => updateSavingsGoal(goal.id, { isArchived: false })}
                    style={{ marginTop: SPACING.sm }}
                  />
                )}
                  </Card>
                </Animated.View>
              );
            })}
          </View>
        )}
          </ScrollView>
        )}
      </CloudPullToRefresh>

      {/* Add / Edit Goal Sheet */}
      <BottomSheet
        visible={goalSheetOpen}
        onClose={() => setGoalSheetOpen(false)}
        title={editingGoal ? 'Edit Savings Goal' : 'New Savings Goal'}
        subtitle={
          editingGoal
            ? 'Adjust your target, timeline, or linked account'
            : 'Set a target and track your savings progress'
        }
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editingGoal ? 'Save Changes' : 'Create Goal'}
              onPress={handleSaveGoal}
              loading={saving}
              fullWidth
            />
            {editingGoal ? (
              <View style={[styles.secondaryFooterRow, { borderTopColor: colors.hairline }]}>
                <Button
                  title={editingGoal.isArchived ? 'Unarchive' : 'Archive'}
                  variant="secondary"
                  size="sm"
                  leftElement={<Archive size={14} color={colors.textPrimary} />}
                  onPress={async () => {
                    const goalId = editingGoal.id;
                    const nextArchived = !editingGoal.isArchived;
                    haptics.selection();
                    setGoalSheetOpen(false);
                    await updateSavingsGoal(goalId, { isArchived: nextArchived });
                  }}
                  style={styles.flexBtn}
                />
                <Button
                  title="Delete"
                  variant="danger"
                  size="sm"
                  leftElement={<Trash2 size={14} color={colors.expense} />}
                  onPress={async () => {
                    const goalId = editingGoal.id;
                    haptics.warning();
                    setGoalSheetOpen(false);
                    await deleteSavingsGoal(goalId);
                  }}
                  style={styles.flexBtn}
                />
              </View>
            ) : null}
          </View>
        }
      >
        {(() => {
          const parsedTargetMinor = parseAmountToMinor(targetInput, currencyCode);
          const previewTargetMinor =
            parsedTargetMinor && parsedTargetMinor > 0
              ? parsedTargetMinor
              : (editingGoal?.targetAmountMinor ?? 0);
          const previewCurrentMinor = editingGoal
            ? getGoalCurrentMinor(editingGoal, accounts, exchangeRates)
            : 0;
          const previewPct =
            previewTargetMinor > 0
              ? Math.min(100, (previewCurrentMinor / previewTargetMinor) * 100)
              : 0;
          const selectedLinkedAccount = linkedAccountId ? accountMap.get(linkedAccountId) : null;

          return (
            <View style={styles.sheetFields}>
              {/* Live Goal Preview */}
              <View
                style={[
                  styles.previewCard,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.previewTopRow}>
                  <IconBadge
                    name={icon}
                    size={44}
                    color={colors.accent}
                    backgroundColor={colors.accentSoft}
                  />
                  <View style={styles.previewCopy}>
                    <Text
                      style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {name.trim() || 'Untitled Savings Goal'}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {previewTargetMinor > 0
                        ? `Target: ${formatMoney(previewTargetMinor, currencyCode, { masked: settings.hideBalances })}`
                        : `Target in ${currencyCode}`}
                      {targetDate ? ` · By ${targetDate}` : ''}
                    </Text>
                  </View>
                  {editingGoal ? (
                    <Badge
                      label={`${Math.round(previewPct)}%`}
                      tone={previewPct >= 100 ? 'income' : 'accent'}
                    />
                  ) : null}
                </View>

                {editingGoal ? (
                  <View style={styles.previewProgressWrap}>
                    <View style={[styles.progressTrack, { backgroundColor: colors.accentSoft }]}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${Math.min(100, Math.max(0, previewPct))}%`,
                            backgroundColor: previewPct >= 100 ? colors.income : colors.accent,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Saved {formatMoney(previewCurrentMinor, currencyCode, { masked: settings.hideBalances })} of{' '}
                      {formatMoney(previewTargetMinor, currencyCode, { masked: settings.hideBalances })}
                    </Text>
                  </View>
                ) : null}
              </View>

              {formError ? (
                <View
                  style={[
                    styles.errorBanner,
                    {
                      backgroundColor: colors.expenseSoft,
                      borderColor: colors.expense,
                    },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.expense, fontWeight: '600' }]}>
                    {formError}
                  </Text>
                </View>
              ) : null}

              {/* Section 1: Goal Details */}
              <View
                style={[
                  styles.formSection,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                  Goal Details
                </Text>

                <InputField
                  label="Goal Name"
                  value={name}
                  onChangeText={(t) => {
                    setName(t);
                    setFormError(null);
                  }}
                  placeholder="e.g. Emergency Reserve"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => targetAmountRef.current?.focus()}
                />

                <InputField
                  ref={targetAmountRef}
                  label={`Target Amount (${currencyCode})`}
                  value={targetInput}
                  onChangeText={(t) => {
                    setTargetInput(t);
                    setFormError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="5000"
                  returnKeyType="done"
                />

                <View style={styles.fieldGroup}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    Currency
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalChipRow}
                  >
                    {FEATURED_CURRENCIES.map((code) => {
                      const selected = currencyCode === code;
                      return (
                        <Pressable
                          key={code}
                          onPress={() => setCurrencyCode(code)}
                          style={({ pressed }) => [
                            styles.chip,
                            {
                              backgroundColor: selected
                                ? colors.accent
                                : pressed
                                  ? colors.surfacePressed
                                  : colors.surface,
                              borderColor: selected ? colors.accent : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              TYPOGRAPHY.caption,
                              {
                                color: selected ? colors.onAccent : colors.textPrimary,
                                fontWeight: selected ? '700' : '500',
                              },
                            ]}
                          >
                            {code}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              </View>

              {/* Section 2: Timeline & Funding Source */}
              <View
                style={[
                  styles.formSection,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                  Timeline & Tracking
                </Text>

                <CalendarDateField
                  label="Target Date (Optional)"
                  value={targetDate}
                  onChange={(nextKey) => {
                    setTargetDate(nextKey);
                    setFormError(null);
                  }}
                  maxToday={false}
                  placeholder="Select target date"
                  clearable
                  showShortcuts={false}
                />

                <View style={styles.fieldGroup}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    Linked Account (Optional)
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalChipRow}
                  >
                    <Pressable
                      onPress={() => setLinkedAccountId(null)}
                      style={({ pressed }) => [
                        styles.chip,
                        {
                          backgroundColor:
                            linkedAccountId === null
                              ? colors.accent
                              : pressed
                                ? colors.surfacePressed
                                : colors.surface,
                          borderColor: linkedAccountId === null ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: linkedAccountId === null ? colors.onAccent : colors.textPrimary,
                            fontWeight: linkedAccountId === null ? '700' : '500',
                          },
                        ]}
                      >
                        Manual
                      </Text>
                    </Pressable>
                    {activeAccounts.map((acc) => {
                      const selected = linkedAccountId === acc.id;
                      return (
                        <Pressable
                          key={acc.id}
                          onPress={() => {
                            setLinkedAccountId(acc.id);
                            if (!editingGoal) setCurrencyCode(acc.currencyCode);
                          }}
                          style={({ pressed }) => [
                            styles.chip,
                            {
                              backgroundColor: selected
                                ? colors.accent
                                : pressed
                                  ? colors.surfacePressed
                                  : colors.surface,
                              borderColor: selected ? colors.accent : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              TYPOGRAPHY.caption,
                              {
                                color: selected ? colors.onAccent : colors.textPrimary,
                                fontWeight: selected ? '700' : '500',
                              },
                            ]}
                          >
                            {acc.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <View
                    style={[
                      styles.helperBox,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Landmark
                      size={14}
                      color={selectedLinkedAccount ? colors.accent : colors.textTertiary}
                    />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
                      {selectedLinkedAccount
                        ? `Tracks ${selectedLinkedAccount.name}'s live balance (${formatMoney(
                            selectedLinkedAccount.currentBalanceMinor,
                            selectedLinkedAccount.currencyCode,
                            { masked: settings.hideBalances },
                          )}).`
                        : 'Log contributions and withdrawals manually without linking an account.'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Section 3: Appearance */}
              <View
                style={[
                  styles.formSection,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                  Appearance
                </Text>
                <View style={styles.iconGrid}>
                  {GOAL_ICONS.map((ic) => {
                    const selected = icon === ic;
                    return (
                      <Pressable
                        key={ic}
                        onPress={() => setIcon(ic)}
                        accessibilityRole="button"
                        accessibilityLabel={`Select ${ic} icon`}
                        style={({ pressed }) => [
                          styles.iconSelect,
                          {
                            backgroundColor: selected
                              ? colors.accentSoft
                              : pressed
                                ? colors.surfacePressed
                                : colors.surface,
                            borderColor: selected ? colors.accent : colors.border,
                            borderWidth: selected ? 1.5 : 1,
                          },
                        ]}
                      >
                        <IconBadge
                          name={ic}
                          size={30}
                          color={selected ? colors.accent : colors.textSecondary}
                          backgroundColor="transparent"
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          );
        })()}
      </BottomSheet>

      {/* Contribute / Withdraw Sheet */}
      <BottomSheet
        visible={contribGoal !== null}
        onClose={() => setContribGoal(null)}
        title={contribType === 'contribute' ? 'Add to Savings Goal' : 'Withdraw from Goal'}
        subtitle={contribGoal ? `${contribGoal.name} · ${contribGoal.currencyCode}` : undefined}
        footer={
          <Button
            title={contribType === 'contribute' ? 'Record Contribution' : 'Record Withdrawal'}
            variant={contribType === 'contribute' ? 'primary' : 'secondary'}
            onPress={handleRecordContribution}
            loading={contribSaving}
            fullWidth
          />
        }
      >
        <View style={styles.sheetFields}>
          <InputField
            label={`Amount (${contribGoal?.currencyCode ?? settings.baseCurrency})`}
            value={contribAmount}
            onChangeText={(t) => {
              setContribAmount(t);
              setContribError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="250"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => contribNoteRef.current?.focus()}
            error={contribError}
          />
          <InputField
            ref={contribNoteRef}
            label="Note (Optional)"
            value={contribNote}
            onChangeText={setContribNote}
            placeholder="Monthly savings transfer"
            returnKeyType="done"
          />
          <View style={[styles.noteBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <Target size={15} color={colors.accent} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
              Allocations update your goal progress cleanly without double-counting as an expense in your spending charts.
            </Text>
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
  goalsList: { gap: SPACING.md },
  summaryCard: { paddingVertical: SPACING.lg },
  goalCard: { gap: SPACING.sm },
  goalHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  goalTitleWrap: { flex: 1, gap: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaLine: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  inlineMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  smallIconBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  progressTrack: {
    height: 8,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  insightsGrid: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  miniStat: {
    flex: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginTop: 4,
  },
  flexBtn: { flex: 1 },
  footerStack: { gap: SPACING.sm },
  secondaryFooterRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    paddingTop: SPACING.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  previewCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  previewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  previewCopy: {
    flex: 1,
    gap: 2,
  },
  previewProgressWrap: {
    gap: 6,
  },
  errorBanner: {
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
  },
  formSection: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  fieldGroup: {
    gap: 8,
  },
  horizontalChipRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  helperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  iconSelect: {
    width: '22%',
    minWidth: 56,
    height: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
});
