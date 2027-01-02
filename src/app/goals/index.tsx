import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  FadeOutUp,
  interpolate,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Landmark,
  Pencil,
  Target,
  Trash2,
} from 'lucide-react-native';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { SavingsGoal } from '@/types/domain';
import {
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
} from '@/components/ui';
import { formatMoney, minorToMajorNumber, parseAmountToMinor, convertMinorAmount, resolveExchangeRate } from '@/utils/money';
import { getGoalCurrentMinor, isGoalCompleted } from '@/utils/goals';
import { formatFullDate } from '@/utils/date';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';

const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

const GOAL_ICONS = [
  'target',
  'piggy-bank',
  'shield',
  'landmark',
  'trending-up',
  'coins',
  'home',
  'car',
  'bike',
  'plane',
  'graduation-cap',
  'briefcase',
  'laptop',
  'smartphone',
  'gift',
  'heart',
  'paw-print',
  'dumbbell',
  'music',
  'film',
  'shopping-bag',
  'book-open',
  'award',
  'heart-pulse',
] as const;

export default function SavingsGoalsScreen() {
  const { colors, reducedMotion } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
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
  const [menuGoal, setMenuGoal] = useState<SavingsGoal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavingsGoal | null>(null);

  const [pagerWidth, setPagerWidth] = useState(windowWidth);
  const pagerWidthSV = useSharedValue(windowWidth);
  const pagerProgress = useSharedValue(0);
  const dragStartProgress = useSharedValue(0);

  useEffect(() => {
    pagerWidthSV.set(pagerWidth);
  }, [pagerWidth, pagerWidthSV]);

  useEffect(() => {
    const target = tab === 'archived' ? 1 : 0;
    if (reducedMotion) {
      pagerProgress.set(target);
    } else {
      pagerProgress.set(withSpring(target, PAGER_SPRING));
    }
  }, [pagerProgress, reducedMotion, tab]);

  const commitTab = useCallback((next: 'active' | 'archived') => {
    setTab((prev) => {
      if (prev !== next) haptics.selection();
      return next;
    });
  }, []);

  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(Platform.OS !== 'web')
        .activeOffsetX([-10, 10])
        .failOffsetY([-18, 18])
        .onStart(() => {
          'worklet';
          cancelAnimation(pagerProgress);
          dragStartProgress.set(pagerProgress.value);
        })
        .onUpdate((e) => {
          'worklet';
          const w = pagerWidthSV.value;
          if (w <= 0 || reducedMotion) return;
          const raw = dragStartProgress.value - e.translationX / w;
          pagerProgress.set(Math.max(0, Math.min(1, raw)));
        })
        .onEnd((e) => {
          'worklet';
          const w = pagerWidthSV.value;
          const baseIdx = Math.round(dragStartProgress.value);
          const left = w > 0 && (e.translationX < -w * 0.2 || (e.translationX < -20 && e.velocityX < -320));
          const right = w > 0 && (e.translationX > w * 0.2 || (e.translationX > 20 && e.velocityX > 320));
          const targetIdx = Math.max(0, Math.min(1, baseIdx + (left ? 1 : right ? -1 : 0)));
          if (reducedMotion) {
            pagerProgress.set(targetIdx);
          } else {
            const rawVel = w > 0 ? -e.velocityX / w : 0;
            const velocity = Math.max(-4, Math.min(4, rawVel));
            pagerProgress.set(withSpring(targetIdx, { ...PAGER_SPRING, velocity }));
          }
          scheduleOnRN(commitTab, targetIdx === 1 ? 'archived' : 'active');
        })
        .onFinalize((_, success) => {
          'worklet';
          if (success) return;
          const snapIdx = Math.max(0, Math.min(1, Math.round(pagerProgress.value)));
          pagerProgress.set(reducedMotion ? snapIdx : withSpring(snapIdx, PAGER_SPRING));
          scheduleOnRN(commitTab, snapIdx === 1 ? 'archived' : 'active');
        }),
    [commitTab, dragStartProgress, pagerProgress, pagerWidthSV, reducedMotion],
  );

  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -pagerProgress.value * pagerWidthSV.value }],
  }));

  const activePaneStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    const d = Math.abs(pagerProgress.value - 0);
    return {
      opacity: interpolate(d, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(d, [0, 1], [1, 0.96], Extrapolation.CLAMP) },
        { translateY: interpolate(d, [0, 1], [0, 8], Extrapolation.CLAMP) },
      ],
    };
  }, [reducedMotion]);

  const archivedPaneStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    const d = Math.abs(pagerProgress.value - 1);
    return {
      opacity: interpolate(d, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(d, [0, 1], [1, 0.96], Extrapolation.CLAMP) },
        { translateY: interpolate(d, [0, 1], [0, 8], Extrapolation.CLAMP) },
      ],
    };
  }, [reducedMotion]);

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

  const activeGoalsList = useMemo(
    () =>
      savingsGoals
        .filter((g) => !g.deletedAt && !g.isArchived)
        .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted)),
    [savingsGoals],
  );

  const archivedGoalsList = useMemo(
    () =>
      savingsGoals
        .filter((g) => !g.deletedAt && g.isArchived)
        .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted)),
    [savingsGoals],
  );

  const savingsSummary = useMemo(() => {
    let savedBase = 0;
    let targetBase = 0;
    let completedCount = 0;
    for (const g of activeGoalsList) {
      const currentMinor = getGoalCurrentMinor(g, accounts, exchangeRates);
      if (isGoalCompleted(g, currentMinor)) completedCount += 1;
      if (g.currencyCode.toUpperCase() === settings.baseCurrency.toUpperCase()) {
        savedBase += currentMinor;
        targetBase += g.targetAmountMinor;
      } else {
        const rate = resolveExchangeRate(g.currencyCode, settings.baseCurrency, exchangeRates);
        const convSaved = convertMinorAmount(currentMinor, g.currencyCode, settings.baseCurrency, rate?.rate);
        const convTarget = convertMinorAmount(g.targetAmountMinor, g.currencyCode, settings.baseCurrency, rate?.rate);
        if (convSaved !== null) savedBase += convSaved;
        if (convTarget !== null) targetBase += convTarget;
      }
    }
    const overallPct = targetBase > 0 ? Math.min(100, (savedBase / targetBase) * 100) : 0;
    return {
      savedBase,
      targetBase,
      overallPct,
      activeCount: activeGoalsList.length,
      completedCount,
    };
  }, [accounts, activeGoalsList, exchangeRates, settings.baseCurrency]);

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
        const goalCur = goal.currencyCode.toUpperCase();
        for (const tx of transactions) {
          if (tx.deletedAt || new Date(tx.occurredAt).getTime() < ninetyDaysAgo) continue;
          let inflowMinor: number | null = null;
          let inflowCur: string | null = null;
          if (tx.type === 'income' && tx.accountId === goal.linkedAccountId) {
            inflowMinor = tx.amountMinor;
            inflowCur = tx.currencyCode;
          } else if (tx.type === 'transfer' && tx.toAccountId === goal.linkedAccountId) {
            inflowMinor = tx.toAmountMinor ?? tx.amountMinor;
            inflowCur = tx.toCurrencyCode ?? tx.currencyCode;
          }
          if (inflowMinor != null && inflowCur) {
            if (inflowCur.toUpperCase() === goalCur) {
              totalRecent += inflowMinor;
            } else {
              const rate = resolveExchangeRate(inflowCur, goalCur, exchangeRates);
              const conv = convertMinorAmount(inflowMinor, inflowCur, goalCur, rate?.rate);
              if (conv != null) totalRecent += conv;
            }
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
    setTargetInput(String(minorToMajorNumber(goal.targetAmountMinor, goal.currencyCode)));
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
      <ResponsiveHeader
        title="Savings Goals"
        backFallback="/(tabs)"
        hideBackOnDesktop
        right={<HeaderAddButton label="New Goal" onPress={openCreateGoal} />}
      />

      {/* Pinned Summary + Segmented Tab Bar */}
      <View style={[styles.topPinnedBlock, desktopContentStyle]}>
        <Card elevated style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, letterSpacing: 0.7 }]}>
              TOTAL SAVED
            </Text>
            {savingsSummary.targetBase > 0 ? (
              <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.accent, fontWeight: '600' }]}>
                {Math.round(savingsSummary.overallPct)}% of targets
              </Text>
            ) : null}
          </View>
          <Text style={[TYPOGRAPHY.display, TABULAR_NUMS, { color: colors.textPrimary }]}>
            {formatMoney(savingsSummary.savedBase, settings.baseCurrency, { masked: settings.hideBalances })}
          </Text>
          {savingsSummary.targetBase > 0 ? (
            <>
              <View style={[styles.progressTrack, { backgroundColor: colors.accentSoft }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, Math.max(0, savingsSummary.overallPct))}%`,
                      backgroundColor: savingsSummary.overallPct >= 100 ? colors.income : colors.accent,
                    },
                  ]}
                />
              </View>
              <View style={styles.summaryFootRow}>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                  of {formatMoney(savingsSummary.targetBase, settings.baseCurrency, { masked: settings.hideBalances })} total
                </Text>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                  {savingsSummary.completedCount > 0
                    ? `${savingsSummary.completedCount} of ${savingsSummary.activeCount} reached`
                    : `${savingsSummary.activeCount} ${savingsSummary.activeCount === 1 ? 'active goal' : 'active goals'}`}
                </Text>
              </View>
            </>
          ) : (
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Set targets for emergency funds, travel, or major purchases.
            </Text>
          )}
        </Card>

        <SegmentedControl
          options={[
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      <View
        style={styles.pagerViewport}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 0 && w !== pagerWidth) setPagerWidth(w);
        }}
      >
        <GestureDetector gesture={swipeGesture} touchAction="pan-y">
          <Animated.View
            style={[
              styles.pagerTrack,
              { width: pagerWidth * 2 },
              pagerTrackStyle,
            ]}
          >
            {(['active', 'archived'] as const).map((paneTab) => {
              const goals = paneTab === 'active' ? activeGoalsList : archivedGoalsList;
              const paneStyle = paneTab === 'active' ? activePaneStyle : archivedPaneStyle;
              return (
                <Animated.View
                  key={paneTab}
                  style={[styles.pagerPane, { width: pagerWidth }, paneStyle]}
                  pointerEvents={tab === paneTab ? 'auto' : 'none'}
                >
                  <CloudPullToRefresh>
                    {({ scrollProps }) => (
                      <ScrollView
                        contentContainerStyle={[styles.paneContent, desktopContentStyle]}
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled
                        {...scrollProps}
                      >
                        {goals.length === 0 ? (
                          <Card>
                            <EmptyState
                              icon="target"
                              title={paneTab === 'archived' ? 'No Archived Goals' : 'No Savings Goals Yet'}
                              description={
                                paneTab === 'archived'
                                  ? 'Archived savings goals appear here.'
                                  : 'Create a goal for an emergency fund, travel, or major purchase and track progress over time.'
                              }
                              actionLabel={paneTab === 'active' ? 'Create Goal' : undefined}
                              onAction={paneTab === 'active' ? openCreateGoal : undefined}
                            />
                          </Card>
                        ) : (
                          <View style={styles.goalsList}>
                            {goals.map((goal) => {
                              const { currentMinor, completed, remainingMinor, pct, requiredMonthlyMinor, estimatedDateLabel } =
                                computeGoalMetrics(goal);
                              const linkedAccount = goal.linkedAccountId ? accountMap.get(goal.linkedAccountId) : null;
                              const barColor = completed ? colors.income : colors.accent;

                              return (
                                <Animated.View
                                  key={goal.id}
                                  exiting={reducedMotion ? undefined : FadeOutUp.duration(220).easing(Easing.out(Easing.cubic))}
                                  layout={reducedMotion ? undefined : LinearTransition.duration(260).easing(Easing.out(Easing.cubic))}
                                >
                                  <Card
                                    style={styles.goalCard}
                                    onLongPress={() => {
                                      haptics.medium();
                                      setMenuGoal(goal);
                                    }}
                                  >
                                    <View style={styles.goalHeader}>
                                      <IconBadge
                                        name={goal.icon}
                                        size={40}
                                        iconSize={18}
                                        color={barColor}
                                        backgroundColor={completed ? colors.incomeSoft : colors.accentSoft}
                                      />
                                      <View style={styles.goalTitleWrap}>
                                        <View style={styles.titleLine}>
                                          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                                            {goal.name}
                                          </Text>
                                          {completed ? <Badge label="Reached" tone="income" /> : null}
                                        </View>
                                        {linkedAccount || goal.targetDate ? (
                                          <View style={styles.metaLine}>
                                            {linkedAccount ? (
                                              <View style={styles.inlineMeta}>
                                                <Landmark size={11} color={colors.textTertiary} />
                                                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                                  {linkedAccount.name}
                                                </Text>
                                              </View>
                                            ) : null}
                                            {goal.targetDate ? (
                                              <View style={styles.inlineMeta}>
                                                <Calendar size={11} color={colors.textTertiary} />
                                                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                                  By {goal.targetDate}
                                                </Text>
                                              </View>
                                            ) : null}
                                          </View>
                                        ) : null}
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
                                      <View style={styles.amountPrimaryGroup}>
                                        <Text style={[TYPOGRAPHY.title2, TABULAR_NUMS, { color: colors.textPrimary }]}>
                                          {formatMoney(currentMinor, goal.currencyCode, { masked: settings.hideBalances })}
                                        </Text>
                                        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                                          of {formatMoney(goal.targetAmountMinor, goal.currencyCode, { masked: settings.hideBalances })}
                                        </Text>
                                      </View>
                                      <Text style={[TYPOGRAPHY.callout, TABULAR_NUMS, { color: barColor, fontWeight: '700' }]}>
                                        {Math.round(pct)}%
                                      </Text>
                                    </View>

                                    <View style={[styles.progressTrack, { backgroundColor: completed ? colors.incomeSoft : colors.accentSoft }]}>
                                      <View
                                        style={[
                                          styles.progressFill,
                                          {
                                            width: `${Math.min(100, Math.max(0, pct))}%`,
                                            backgroundColor: barColor,
                                          },
                                        ]}
                                      />
                                    </View>

                                    <View style={[styles.metricsStrip, { borderTopColor: colors.hairline }]}>
                                      <View style={styles.metricCol}>
                                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                          Remaining
                                        </Text>
                                        <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                                          {formatMoney(remainingMinor, goal.currencyCode, { masked: settings.hideBalances })}
                                        </Text>
                                      </View>
                                      <View style={[styles.metricDivider, { backgroundColor: colors.hairline }]} />
                                      <View style={[styles.metricCol, styles.metricColRight]}>
                                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                          {requiredMonthlyMinor !== null ? 'Needed / mo' : 'Est. Completion'}
                                        </Text>
                                        <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]} numberOfLines={1}>
                                          {requiredMonthlyMinor !== null
                                            ? formatMoney(requiredMonthlyMinor, goal.currencyCode, { masked: settings.hideBalances })
                                            : estimatedDateLabel ?? (completed ? 'Reached' : linkedAccount ? 'Live account' : 'Log funds')}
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
                                        style={{ marginTop: 2 }}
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
                </Animated.View>
              );
            })}
          </Animated.View>
        </GestureDetector>
      </View>

      {/* Long-Press Goal Action Dialog */}
      <AppDialog
        visible={menuGoal !== null}
        onClose={() => setMenuGoal(null)}
        title={menuGoal?.name ?? 'Savings Goal'}
      >
        {menuGoal ? (
          <View style={styles.actionDialogList}>
            <Pressable
              onPress={() => {
                const target = menuGoal;
                setMenuGoal(null);
                openEditGoal(target);
              }}
              style={({ pressed }) => [styles.actionDialogRow, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Pencil size={17} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Edit goal</Text>
            </Pressable>
            <View style={[styles.actionDialogDivider, { backgroundColor: colors.hairline }]} />
            <Pressable
              onPress={async () => {
                const target = menuGoal;
                setMenuGoal(null);
                haptics.selection();
                await updateSavingsGoal(target.id, { isArchived: !target.isArchived });
              }}
              style={({ pressed }) => [styles.actionDialogRow, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Archive size={17} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                {menuGoal.isArchived ? 'Restore goal' : 'Archive goal'}
              </Text>
            </Pressable>
            <View style={[styles.actionDialogDivider, { backgroundColor: colors.hairline }]} />
            <Pressable
              onPress={() => {
                const target = menuGoal;
                setMenuGoal(null);
                haptics.warning();
                setDeleteTarget(target);
              }}
              style={({ pressed }) => [styles.actionDialogRow, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Trash2 size={17} color={colors.expense} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.expense }]}>Delete goal</Text>
            </Pressable>
          </View>
        ) : null}
      </AppDialog>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : 'Delete Goal?'}
        message="This removes the savings goal. Your account balances and transactions are not affected."
        confirmLabel="Delete Goal"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await deleteSavingsGoal(id);
          haptics.warning();
        }}
      />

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
                      {targetDate ? ` by ${targetDate}` : ''}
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
                        onPress={() => {
                          haptics.selection();
                          setIcon(ic);
                        }}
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
        subtitle={contribGoal ? `${contribGoal.name} (${contribGoal.currencyCode})` : undefined}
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
  topPinnedBlock: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
    gap: SPACING.md,
  },
  pagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
  pagerPane: {
    flex: 1,
    height: '100%',
  },
  paneContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: 56,
    gap: SPACING.md,
  },
  goalsList: { gap: SPACING.md },
  summaryCard: { gap: SPACING.xs + 2 },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  summaryFootRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginTop: 2,
  },
  goalCard: { gap: SPACING.sm },
  goalHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  goalTitleWrap: { flex: 1, gap: 3, minWidth: 0 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaLine: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  inlineMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  smallIconBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    marginTop: 2,
  },
  amountPrimaryGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexShrink: 1,
  },
  progressTrack: {
    height: 7,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: SPACING.sm,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  metricCol: {
    flex: 1,
    gap: 2,
  },
  metricColRight: {
    alignItems: 'flex-end',
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    marginHorizontal: SPACING.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginTop: 2,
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
