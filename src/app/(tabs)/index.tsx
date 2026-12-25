import {
  openAccountDetailFromNode,
  preloadAccountDetailRoute,
} from '@/utils/openAccountDetail';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Search,
  Mic,
  Settings2,
  Users,
} from 'lucide-react-native';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { AnimatedPageTitle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { WorkspaceSwitcherSheet } from '@/components/workspaces/WorkspaceSwitcherSheet';
import { SharedContextBanner } from '@/components/workspaces/SharedContextBanner';
import type { RecurringRule } from '@/types/domain';
import { computeAnalyticsBundle, computeNetWorthHistory } from '@/services/analytics/engine';
import { formatMoney, formatPercentage } from '@/utils/money';
import { getGoalCurrentMinor } from '@/utils/goals';
import { formatShortDate, getPeriodRange, isRecurringDueSoon } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { AssistantMark } from '@/components/AssistantMark';
import { FirstExpensePrompt } from '@/components/FirstExpensePrompt';
import { useMembershipAccess } from '@/membership/access';
import { useOpenVoice } from '@/components/voice/VoiceDock';
import { ScrubLineChart } from '@/components/charts';
import {
  NativeTabSwipeWrapper,
  lockWebTabSwipe,
  unlockWebTabSwipe,
  useTabSwipeGesture,
} from '@/components/ui/NativeTabSwipeWrapper';
import {
  AnimatedBalance,
  Badge,
  Card,
  Divider,
  EmptyState,
  HeroCard,
  HeroCardStyleSheet,
  IconBadge,
  MetricPill,
  PeriodSelector,
  PremiumBar,
  ScreenContainer,
  SectionHeader,
  SegmentedControl,
  StackedAllocationBar,
  TransactionRow,
  WalletCard,
  getHeroCardPreset,
  resolveHeroCardTone,
  type SelectablePeriodPreset,
} from '@/components/ui';

type BalanceMode = 'available' | 'net_worth';

const BALANCE_MODE_OPTIONS: readonly { value: BalanceMode; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'net_worth', label: 'Net Worth' },
];

const RECURRING_ROW_HEIGHT = 64;
const RECURRING_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

interface UpcomingRecurringRowProps {
  rule: RecurringRule;
  masked: boolean;
  showDivider: boolean;
  animateEnter: boolean;
  isStaged?: boolean;
  onCommitConfirm: (rule: RecurringRule) => void;
}

const UpcomingRecurringRow = React.memo(function UpcomingRecurringRow({
  rule,
  masked,
  showDivider,
  animateEnter,
  isStaged = false,
  onCommitConfirm,
}: UpcomingRecurringRowProps) {
  const { colors, reducedMotion } = useTheme();
  const [confirmed, setConfirmed] = useState(false);
  const committedRef = useRef(false);
  const pendingCommitRef = useRef(false);
  const ruleRef = useRef(rule);
  const onCommitRef = useRef(onCommitConfirm);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const fullRowHeight = RECURRING_ROW_HEIGHT + (showDivider ? StyleSheet.hairlineWidth : 0);
  const confirmedFill = colors.accent;

  useEffect(() => {
    ruleRef.current = rule;
  }, [rule]);

  useEffect(() => {
    onCommitRef.current = onCommitConfirm;
  }, [onCommitConfirm]);

  const shouldAnimateMount = animateEnter && !isStaged && !reducedMotion;
  const confirmProgress = useSharedValue(0);
  const pillScale = useSharedValue(1);
  const checkScale = useSharedValue(1);
  const rowOpacity = useSharedValue(shouldAnimateMount ? 0 : 1);
  const rowTranslateX = useSharedValue(0);
  const rowTranslateY = useSharedValue(shouldAnimateMount ? 16 : 0);
  const rowScale = useSharedValue(shouldAnimateMount ? 0.985 : 1);
  const rowHeight = useSharedValue(fullRowHeight);

  useEffect(() => {
    if (!pendingCommitRef.current) {
      rowHeight.set(fullRowHeight);
    }
  }, [fullRowHeight, rowHeight]);

  useEffect(() => {
    if (shouldAnimateMount) {
      rowOpacity.set(withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) }));
      rowTranslateY.set(withTiming(0, { duration: 320, easing: RECURRING_EASE_OUT }));
      rowScale.set(withTiming(1, { duration: 280, easing: RECURRING_EASE_OUT }));
    }
  }, [shouldAnimateMount, rowOpacity, rowTranslateY, rowScale]);

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current) {
        clearTimeout(timer);
      }
      timersRef.current = [];
      if (pendingCommitRef.current && !committedRef.current) {
        committedRef.current = true;
        pendingCommitRef.current = false;
        onCommitRef.current(ruleRef.current);
      }
    };
  }, []);

  const handlePress = () => {
    if (confirmed || pendingCommitRef.current || isStaged) return;
    pendingCommitRef.current = true;
    haptics.success();
    setConfirmed(true);

    if (reducedMotion) {
      confirmProgress.set(1);
    } else {
      confirmProgress.set(withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) }));
      pillScale.set(
        withSequence(
          withTiming(0.95, { duration: 50, easing: Easing.out(Easing.quad) }),
          withTiming(1.02, { duration: 110, easing: Easing.out(Easing.cubic) }),
          withTiming(1, { duration: 100, easing: Easing.out(Easing.cubic) }),
        ),
      );
      checkScale.set(
        withSequence(
          withTiming(0.65, { duration: 40 }),
          withTiming(1, { duration: 150, easing: Easing.out(Easing.back(1.5)) }),
        ),
      );
    }

    const exitDelay = reducedMotion ? 180 : 260;
    const exitDuration = reducedMotion ? 120 : 300;

    const startExitTimer = setTimeout(() => {
      rowOpacity.set(
        withTiming(0, {
          duration: Math.max(90, exitDuration - 70),
          easing: Easing.out(Easing.cubic),
        }),
      );
      if (!reducedMotion) {
        rowTranslateX.set(
          withTiming(14, { duration: exitDuration - 50, easing: Easing.out(Easing.cubic) }),
        );
      }
      rowHeight.set(
        withTiming(0, { duration: exitDuration, easing: RECURRING_EASE_OUT }),
      );
    }, exitDelay);

    const finishTimer = setTimeout(() => {
      if (!committedRef.current) {
        committedRef.current = true;
        pendingCommitRef.current = false;
        onCommitRef.current(ruleRef.current);
      }
    }, exitDelay + exitDuration + 10);

    timersRef.current = [startExitTimer, finishTimer];
  };

  const pillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pillScale.value }],
    backgroundColor: interpolateColor(
      confirmProgress.value,
      [0, 1],
      [colors.accentSoft, confirmedFill],
    ),
    borderColor: interpolateColor(
      confirmProgress.value,
      [0, 1],
      [colors.accent, confirmedFill],
    ),
  }));

  const checkAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: checkScale.value }],
  }));

  const rowAnimStyle = useAnimatedStyle(() => ({
    height: rowHeight.value,
    overflow: 'hidden' as const,
    opacity: rowOpacity.value,
    transform: [
      { translateX: rowTranslateX.value },
      { translateY: rowTranslateY.value },
      { scale: rowScale.value },
    ],
  }));

  return (
    <Animated.View
      style={rowAnimStyle}
      pointerEvents={isStaged ? 'none' : 'auto'}
      accessibilityElementsHidden={isStaged}
      importantForAccessibility={isStaged ? 'no-hide-descendants' : 'auto'}
    >
      <View style={styles.recurringRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}
            numberOfLines={1}
          >
            {rule.title}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
            Due {formatShortDate(rule.nextDueDate)},{' '}
            {formatMoney(rule.amountMinor, rule.currencyCode, { masked })}
          </Text>
        </View>

        <Animated.View style={[styles.confirmPill, pillAnimStyle]}>
          <Pressable
            onPress={handlePress}
            onPressIn={() => {
              if (!reducedMotion && !confirmed) {
                pillScale.set(withTiming(0.96, { duration: 60 }));
              }
            }}
            onPressOut={() => {
              if (!reducedMotion && !confirmed) {
                pillScale.set(withSpring(1, { damping: 20, stiffness: 300 }));
              }
            }}
            disabled={confirmed}
            accessibilityRole="button"
            accessibilityLabel={confirmed ? `${rule.title} confirmed` : `Confirm ${rule.title}`}
            style={styles.confirmPillInner}
          >
            <Animated.View style={checkAnimStyle}>
              <Check
                size={13}
                color={confirmed ? colors.onAccent : colors.accent}
                strokeWidth={2.5}
              />
            </Animated.View>
            <Text
              style={[
                TYPOGRAPHY.caption,
                {
                  color: confirmed ? colors.onAccent : colors.accent,
                  fontWeight: '600',
                },
              ]}
            >
              {confirmed ? 'Confirmed' : 'Confirm'}
            </Text>
          </Pressable>
        </Animated.View>
      </View>
      {showDivider ? <Divider inset={SPACING.md} /> : null}
    </Animated.View>
  );
});

export default function HomeDashboardScreen() {
  const { canUsePro } = useMembershipAccess();
  const openVoice = useOpenVoice();
  const { colors, isDark } = useTheme();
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
  const [heroStyleSheetOpen, setHeroStyleSheetOpen] = useState(false);
  const [workspaceSwitcherOpen, setWorkspaceSwitcherOpen] = useState(false);
  const activeWorkspace = useWorkspaceStore((s) => s.getActiveWorkspace());
  const sharedWorkspaceCount = useWorkspaceStore(
    (s) => s.workspaces.filter((w) => !w.isPersonal && w.status !== 'archived').length,
  );
  const [periodPreset, setPeriodPreset] = useState<SelectablePeriodPreset>('month');
  const [periodOffset, setPeriodOffset] = useState(0);
  const { firstExpense } = useLocalSearchParams<{ firstExpense?: string }>();
  const [hasConfirmedOnce, setHasConfirmedOnce] = useState(false);
  const [firstExpenseOpen, setFirstExpenseOpen] = useState(false);
  const firstExpenseShownRef = useRef(false);
  const [liftedAccountId, setLiftedAccountId] = useState<string | null>(null);
  const accountCardRefs = useRef<Record<string, React.ComponentRef<typeof View> | null>>({});

  useFocusEffect(
    useCallback(() => {
      setLiftedAccountId(null);
    }, []),
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      preloadAccountDetailRoute();
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  const openAccountCard = (accountId: string) => {
    openAccountDetailFromNode(accountId, accountCardRefs.current[accountId], setLiftedAccountId);
  };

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

  const history = useMemo(() => balanceMode === 'net_worth'
    ? bundle.netWorthHistory
    : computeNetWorthHistory({ accounts, transactions, exchangeRates, baseCurrency, range, availableOnly: true }),
  [balanceMode, bundle.netWorthHistory, accounts, transactions, exchangeRates, baseCurrency, range]);

  const activeAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !a.deletedAt && !a.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [accounts],
  );

  const tabSwipeGesture = useTabSwipeGesture();
  const shouldLockAccountsSwipe = activeAccounts.length > 1;
  const accountsCarouselGesture = useMemo(() => {
    const nativeScroll = Gesture.Native();
    const horizontalLock = Gesture.Pan()
      .enabled(Platform.OS !== 'web' && shouldLockAccountsSwipe)
      .activeOffsetX([-4, 4])
      .failOffsetY([-20, 20])
      .cancelsTouchesInView(false);
    if (tabSwipeGesture) {
      horizontalLock.blocksExternalGesture(tabSwipeGesture);
    }
    return Gesture.Simultaneous(nativeScroll, horizontalLock);
  }, [shouldLockAccountsSwipe, tabSwipeGesture]);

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
        .filter((r) => isRecurringDueSoon(r))
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
        .slice(0, 4),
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

  const { width } = useWindowDimensions();
  const { isDesktop, isWideLayout } = useResponsive();
  const cardWidth = Math.min(width - (activeAccounts.length > 1 ? 56 : 32), 390);

  const handleCommitRecurringConfirm = React.useCallback(
    async (rule: RecurringRule) => {
      setHasConfirmedOnce(true);
      try {
        await confirmRecurringOccurrence(rule.id, rule.nextDueDate);
      } catch {
        haptics.error();
      }
    },
    [confirmRecurringOccurrence],
  );

  const heroCardStyle = settings.heroCardStyle ?? 'blank';
  const heroPreset = getHeroCardPreset(heroCardStyle);
  const heroTone = resolveHeroCardTone(heroCardStyle, isDark);
  const heroIsDark = heroTone === 'dark';
  const heroIsLightFixed = heroPreset.surfaceTone === 'light';
  const heroSparklineColor =
    balanceMode === 'net_worth'
      ? heroPreset.surfaceTone === 'theme'
        ? colors.income
        : heroPreset.netWorthLineColor
      : heroPreset.surfaceTone === 'theme'
        ? colors.textPrimary
        : heroPreset.spendingLineColor;

  const heroCard = (
      <HeroCard cardStyle={heroCardStyle} padding="lg">
        <Pressable
          onLongPress={() => {
            haptics.medium();
            setHeroStyleSheetOpen(true);
          }}
          delayLongPress={360}
          accessibilityHint="Long press to customize card style"
        >
          <View style={styles.heroTopRow}>
            <View style={{ width: 176, maxWidth: '100%' }}>
              <SegmentedControl
                options={BALANCE_MODE_OPTIONS}
                value={balanceMode}
                onChange={setBalanceMode}
                size="sm"
                onDarkSurface={heroIsDark}
                onLightSurface={heroIsLightFixed}
              />
            </View>

            <Text
              style={[
                TYPOGRAPHY.caption,
                {
                  color: heroIsDark
                    ? 'rgba(255, 255, 255, 0.72)'
                    : heroIsLightFixed
                      ? 'rgba(18, 20, 25, 0.72)'
                      : colors.textSecondary,
                },
              ]}
            >
              {range.label}
            </Text>
          </View>

          <View style={{ marginTop: SPACING.md }}>
            <AnimatedBalance
              amountMinor={heroMinor}
              currencyCode={baseCurrency}
              masked={masked}
              onToggleMask={() => updateSettings({ hideBalances: !masked }).catch(() => {})}
              size="hero"
              onDarkSurface={heroIsDark}
              onLightSurface={heroIsLightFixed}
            />
          </View>
        </Pressable>

        {missingRateCount > 0 ? (
          <Pressable
            onPress={() => {
              haptics.selection();
              router.push('/settings/currencies');
            }}
            style={[
              styles.fxNotice,
              heroIsDark
                ? {
                    backgroundColor: 'rgba(232, 173, 56, 0.14)',
                    borderColor: 'rgba(232, 173, 56, 0.45)',
                  }
                : {
                    backgroundColor: 'rgba(180, 110, 16, 0.14)',
                    borderColor: 'rgba(160, 96, 12, 0.42)',
                  },
            ]}
          >
            <AlertTriangle size={14} color={heroIsDark ? '#F2B84B' : '#925408'} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.caption, { color: heroIsDark ? '#F2B84B' : '#854B06', flex: 1 }]}>
              {summary.unconvertedAccountIds.length > 0
                ? `${summary.unconvertedAccountIds.length} foreign account(s) need an exchange rate`
                : `${summary.unconvertedTransactionCount} transaction(s) missing FX conversion`}
            </Text>
            <ChevronRight size={14} color={heroIsDark ? '#F2B84B' : '#925408'} />
          </Pressable>
        ) : null}

        {/* Interactive Net Worth / Spending Sparkline */}
        <View style={styles.sparklineWrap}>
          <ScrubLineChart
            data={history}
            currencyCode={baseCurrency}
            height={isDesktop ? 116 : 90}
            compact
            showGrid={false}
            showHeaderReadout
            hideBalances={masked}
            onDarkSurface={heroIsDark}
            onLightSurface={heroIsLightFixed}
            fadeEdges
            lineColor={heroSparklineColor}
            emptyLabel="Log activity to view your trend"
          />
        </View>
      </HeroCard>
  );

  const askCard = canUsePro && (
      <View style={[styles.ask, (isDesktop || isWideLayout) && { marginTop: 0 }, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}>
        <Pressable accessibilityRole="button"
          onPress={() => { haptics.selection(); router.push('/assistant'); }}
          style={({ pressed }) => [styles.askChat, pressed && { opacity: 0.65 }]}>
          <AssistantMark size={24} />
          <Text style={[TYPOGRAPHY.bodyMedium, { flex: 1, color: colors.textPrimary }]}>Ask Pochette</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Open Pochette Voice"
          onPress={() => openVoice()}
          style={({ pressed }) => [styles.askVoice, { backgroundColor: colors.accentSoft, opacity: pressed ? 0.65 : 1 }]}>
          <Mic size={17} strokeWidth={2} color={colors.accent} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>Voice</Text>
        </Pressable>
      </View>
  );

  const accountsSection = (
      <View style={isDesktop ? styles.desktopSection : styles.section}>
        <SectionHeader
          title="Accounts"
          actionLabel="Manage"
          onAction={() => router.push('/accounts')}
        />
        {activeAccounts.length === 0 ? (
          <Card>
            <EmptyState
              icon="wallet"
              title="Add your first wallet"
              description="Track cash, bank accounts, savings, and credit cards in one place."
              actionLabel="Add Account"
              onAction={() => router.push('/accounts')}
              style={{ paddingVertical: SPACING.lg }}
            />
          </Card>
        ) : isDesktop ? (
          <View style={styles.desktopAccountsGrid}>
            {activeAccounts.map((acc) => (
              <View
                key={acc.id}
                ref={(el) => {
                  accountCardRefs.current[acc.id] = el;
                }}
                collapsable={false}
                style={[
                  styles.desktopAccountCell,
                  liftedAccountId === acc.id && { opacity: 0 },
                ]}
              >
                <WalletCard
                  account={acc}
                  masked={masked}
                  fullWidth
                  onPress={() => openAccountCard(acc.id)}
                />
              </View>
            ))}
          </View>
        ) : (
          <View
            onTouchStart={Platform.OS === 'web' ? lockWebTabSwipe : undefined}
            onTouchEnd={Platform.OS === 'web' ? unlockWebTabSwipe : undefined}
            onTouchCancel={Platform.OS === 'web' ? unlockWebTabSwipe : undefined}
            {...(Platform.OS === 'web'
              ? ({
                  onPointerDown: lockWebTabSwipe,
                  onPointerUp: unlockWebTabSwipe,
                  onPointerCancel: unlockWebTabSwipe,
                } as object)
              : {})}
          >
            <GestureDetector gesture={accountsCarouselGesture} touchAction="manipulation">
              <ScrollView
                horizontal
                nestedScrollEnabled
                directionalLockEnabled
                snapToInterval={cardWidth + 12}
                decelerationRate="fast"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.walletCarousel}
                style={[
                  styles.carouselEdgeBleed,
                  Platform.OS === 'web'
                    ? ({
                        scrollSnapType: 'x mandatory',
                        scrollPaddingLeft: SPACING.md,
                        scrollPaddingInlineStart: SPACING.md,
                        overscrollBehaviorX: 'contain',
                        WebkitOverflowScrolling: 'touch',
                      } as object)
                    : undefined,
                ]}
              >
                {activeAccounts.map((acc) => (
                  <View
                    key={acc.id}
                    ref={(el) => {
                      accountCardRefs.current[acc.id] = el;
                    }}
                    collapsable={false}
                    style={[
                      { width: cardWidth },
                      Platform.OS === 'web'
                        ? ({ scrollSnapAlign: 'start', scrollSnapStop: 'always' } as object)
                        : undefined,
                      liftedAccountId === acc.id && { opacity: 0 },
                    ]}
                  >
                    <WalletCard
                      account={acc}
                      masked={masked}
                      fullWidth
                      onPress={() => openAccountCard(acc.id)}
                    />
                  </View>
                ))}
              </ScrollView>
            </GestureDetector>
          </View>
        )}
      </View>
  );

  const kpiCards = {
    income: (
      <MetricPill
        label="Income"
        value={formatMoney(summary.incomeMinor, baseCurrency, { masked, compact: true })}
        tone="income"
        delta={
          summary.incomeDeltaPct !== null
            ? `${formatPercentage(summary.incomeDeltaPct, 0, true)} vs prior`
            : null
        }
        onPress={() => router.navigate('/(tabs)/insights')}
      />
    ),
    expenses: (
      <MetricPill
        label="Expenses"
        value={formatMoney(summary.expenseMinor, baseCurrency, { masked, compact: true })}
        tone="default"
        delta={
          summary.expenseDeltaPct !== null
            ? `${formatPercentage(summary.expenseDeltaPct, 0, true)} vs prior`
            : null
        }
        onPress={() => router.navigate('/(tabs)/insights')}
      />
    ),
    netSavings: (
      <MetricPill
        label="Net Savings"
        value={formatMoney(summary.netSavingsMinor, baseCurrency, {
          masked,
          showSign: true,
          compact: true,
        })}
        tone={summary.netSavingsMinor >= 0 ? 'accent' : 'expense'}
        onPress={() => router.navigate('/(tabs)/insights')}
      />
    ),
    savingsRate: (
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
        onPress={() => router.navigate('/(tabs)/insights')}
      />
    ),
  };

  const budgetSection = primaryBudget ? (
        <View style={isDesktop ? styles.desktopSection : styles.section}>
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

            <PremiumBar
              progress={primaryBudget.utilizationPct}
              height={9}
              showTicks
              markerPct={(() => {
                const now = new Date();
                const totalDays = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                return Math.round((now.getDate() / totalDays) * 100);
              })()}
              tone={
                primaryBudget.health === 'exceeded'
                  ? 'expense'
                  : primaryBudget.health === 'approaching'
                    ? 'warning'
                    : 'accent'
              }
              style={styles.budgetBar}
            />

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
      ) : null;

  const topCategoriesSection = topCategories.length > 0 ? (
        <View style={isDesktop ? styles.desktopSection : styles.section}>
          <SectionHeader
            title="Top Spending"
            subtitle={range.label}
            actionLabel="Insights"
            onAction={() => router.navigate('/(tabs)/insights')}
          />
          <Card onPress={() => router.navigate('/(tabs)/insights')} style={{ gap: 14 }}>
            <StackedAllocationBar
              height={8}
              segments={topCategories.map((item, idx) => ({
                key: item.categoryId,
                sharePct: item.sharePct,
                color: colors.chartSeries[idx % colors.chartSeries.length],
              }))}
            />
            {topCategories.map((item, idx) => {
              const seriesColor = colors.chartSeries[idx % colors.chartSeries.length];
              return (
                <View key={item.categoryId} style={{ gap: 7 }}>
                  <View style={styles.catRowTop}>
                    <View style={styles.catTitleGroup}>
                      <IconBadge
                        name={item.icon}
                        size={28}
                        iconSize={14}
                        color={seriesColor}
                        backgroundColor={colors.hairline}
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
                          { color: colors.textTertiary, fontVariant: ['tabular-nums'], minWidth: 30, textAlign: 'right' },
                        ]}
                      >
                        {Math.round(item.sharePct)}%
                      </Text>
                    </View>
                  </View>
                  <PremiumBar
                    progress={item.sharePct}
                    height={6}
                    tone="custom"
                    color={seriesColor}
                    minFillPct={4}
                  />
                </View>
              );
            })}
          </Card>
        </View>
      ) : null;

  const insightSection = topInsight ? (() => {
    const toneColor =
      topInsight.severity === 'warning'
        ? colors.warning
        : topInsight.severity === 'positive'
          ? colors.income
          : colors.accent;
    const toneSoft =
      topInsight.severity === 'warning'
        ? colors.warningSoft
        : topInsight.severity === 'positive'
          ? colors.incomeSoft
          : colors.accentSoft;
    const insightIcon =
      topInsight.kind === 'projection'
        ? 'trending-up'
        : topInsight.kind === 'suggestion'
          ? 'zap'
          : 'target';
    const kindLabel =
      topInsight.kind === 'projection'
        ? 'PROJECTION'
        : topInsight.kind === 'suggestion'
          ? 'SUGGESTION'
          : 'INSIGHT';

    const compactBody = topInsight.body
      .replace(/\s*This is a pace estimate, not a guaranteed outcome\.?\s*/i, '')
      .trim();

    return (
      <View style={isDesktop ? styles.desktopSection : styles.section}>
        <SectionHeader
          title="Worth a look"
          actionLabel="All Insights"
          onAction={() => router.navigate('/(tabs)/insights')}
        />
        <Card
          onPress={() =>
            router.navigate({
              pathname: '/(tabs)/insights',
              params: { section: 'findings' },
            })
          }
          style={styles.insightCard}
        >
          <View style={styles.insightTopRow}>
            <View style={styles.insightBadgeGroup}>
              <IconBadge
                name={insightIcon}
                size={28}
                iconSize={14}
                color={toneColor}
                backgroundColor={toneSoft}
              />
              <Text style={[TYPOGRAPHY.eyebrow, { color: toneColor, letterSpacing: 0.8 }]}>
                {kindLabel}
              </Text>
            </View>
            <ChevronRight size={15} color={colors.textTertiary} strokeWidth={2} />
          </View>

          <View style={styles.insightHeader}>
            <Text
              style={[TYPOGRAPHY.headline, styles.insightTitle, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              {topInsight.title}
            </Text>
            {topInsight.metricLabel ? (
              <Text
                style={[
                  TYPOGRAPHY.amountMd,
                  { color: colors.textPrimary, fontVariant: ['tabular-nums'] },
                ]}
              >
                {topInsight.metricLabel}
              </Text>
            ) : null}
          </View>

          {compactBody ? (
            <Text
              style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}
              numberOfLines={2}
            >
              {compactBody}
            </Text>
          ) : null}
        </Card>
      </View>
    );
  })() : null;

  const visibleRecurringCount = Math.min(upcomingRecurring.length, 3);
  const recurringCardHeight =
    visibleRecurringCount * RECURRING_ROW_HEIGHT +
    Math.max(0, visibleRecurringCount - 1) * StyleSheet.hairlineWidth;

  const recurringSection = upcomingRecurring.length > 0 ? (
        <View style={isDesktop ? styles.desktopSection : styles.section}>
          <SectionHeader
            title="Upcoming Payments"
            actionLabel="Manage"
            onAction={() => router.push('/recurring')}
          />
          <Card padding="none" style={[styles.recurringCard, { height: recurringCardHeight }]}>
            {upcomingRecurring.map((rule, idx) => (
              <UpcomingRecurringRow
                key={`${rule.id}:${rule.nextDueDate}`}
                rule={rule}
                masked={masked}
                showDivider={idx < upcomingRecurring.length - 1}
                animateEnter={hasConfirmedOnce}
                isStaged={idx >= 3}
                onCommitConfirm={handleCommitRecurringConfirm}
              />
            ))}
          </Card>
        </View>
      ) : null;

  const goalsSection = activeGoals.length > 0 ? (
        <View style={isDesktop ? styles.desktopSection : styles.section}>
          <SectionHeader
            title="Savings Goals"
            actionLabel="View Goals"
            onAction={() => router.push('/goals')}
          />
          <Card onPress={() => router.push('/goals')} style={{ gap: 14 }}>
            {activeGoals.map((goal) => {
              const currentMinor = getGoalCurrentMinor(goal, accounts, exchangeRates);
              const pct =
                goal.targetAmountMinor > 0
                  ? Math.min(100, Math.round((currentMinor / goal.targetAmountMinor) * 100))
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
                  <PremiumBar
                    progress={pct}
                    height={7}
                    tone="accent"
                    showTicks
                    minFillPct={pct > 0 ? 3 : 0}
                  />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    {formatMoney(currentMinor, goal.currencyCode, { masked })} of{' '}
                    {formatMoney(goal.targetAmountMinor, goal.currencyCode, { masked })}
                  </Text>
                </View>
              );
            })}
          </Card>
        </View>
      ) : null;

  const recentActivitySection = (
      <View style={isDesktop ? styles.desktopSection : styles.section}>
        <SectionHeader
          title="Recent Activity"
          actionLabel="See All"
          onAction={() => router.navigate('/(tabs)/activity')}
        />
        {recentTransactions.length === 0 ? (
          <Card>
            <EmptyState
              icon="layers"
              title="No activity recorded yet"
              description={isDesktop ? 'Click New Transaction or press N to record your first entry.' : 'Tap + below to record your first transaction in seconds.'}
              actionLabel="Record Transaction"
              onAction={() => openTransactionEditor('/transaction/new')}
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
  );

  useEffect(() => {
    if (
      firstExpense === '1' &&
      !firstExpenseShownRef.current &&
      recentTransactions.length === 0
    ) {
      firstExpenseShownRef.current = true;
      const timer = setTimeout(() => {
        setFirstExpenseOpen(true);
      }, 350);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [firstExpense, recentTransactions.length]);

  return (
    <NativeTabSwipeWrapper currentTab="index">
    <ScreenContainer scroll hasTabBar>
      {isDesktop ? (
        <>
          <View style={styles.desktopHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.md }}>
              <View>
                <AnimatedPageTitle>{activeWorkspace.isPersonal ? 'Overview' : activeWorkspace.name}</AnimatedPageTitle>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  {range.label}, {activeAccounts.length} {activeAccounts.length === 1 ? 'account' : 'accounts'}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setWorkspaceSwitcherOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Switch Pochette workspace. Current: ${activeWorkspace.name}`}
                style={({ pressed }) => [
                  styles.workspacePill,
                  {
                    backgroundColor: activeWorkspace.isPersonal ? colors.surface : colors.accentSoft,
                    borderColor: activeWorkspace.isPersonal ? colors.border : colors.accent,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Users
                  size={14}
                  color={activeWorkspace.isPersonal ? colors.textSecondary : colors.accent}
                  strokeWidth={2}
                />
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: activeWorkspace.isPersonal ? colors.textPrimary : colors.accent,
                      fontWeight: '600',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {activeWorkspace.isPersonal
                    ? sharedWorkspaceCount > 0
                      ? 'Personal'
                      : 'Pochettes'
                    : activeWorkspace.name}
                </Text>
                <ChevronDown
                  size={13}
                  color={activeWorkspace.isPersonal ? colors.textTertiary : colors.accent}
                  strokeWidth={2}
                />
              </Pressable>
            </View>
            <View style={styles.desktopHeaderRight}>
              <PeriodSelector
                preset={periodPreset}
                onPresetChange={setPeriodPreset}
                label={range.label}
                offset={periodOffset}
                onOffsetChange={setPeriodOffset}
              />
            </View>
          </View>

          {!activeWorkspace.isPersonal ? (
            <View style={{ marginBottom: SPACING.md }}>
              <SharedContextBanner onPressSwitch={() => setWorkspaceSwitcherOpen(true)} />
            </View>
          ) : null}

          <View style={styles.desktopKpiRow}>
            {kpiCards.income}
            {kpiCards.expenses}
            {kpiCards.netSavings}
            {kpiCards.savingsRate}
          </View>

          <View style={styles.desktopColumns}>
            <View style={styles.desktopPrimaryCol}>
              {heroCard}
              {accountsSection}
              {recentActivitySection}
            </View>
            <View style={styles.desktopSecondaryCol}>
              {askCard}
              {budgetSection}
              {topCategoriesSection}
              {insightSection}
              {recurringSection}
              {goalsSection}
            </View>
          </View>
        </>
      ) : (
        <>
          <View style={styles.header}>
            <View style={styles.brandGroup}>
              <View
                style={styles.brandWordmark}
                accessible
                accessibilityRole="header"
                accessibilityLabel="Pochette"
              >
                <View style={{ marginRight: 0, marginTop: 1 }}>
                  <AssistantMark size={width < 365 ? 19 : 22} />
                </View>
                <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary, fontSize: width < 365 ? 24 : 30, letterSpacing: -1.3 }]}>
                  ochette
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setWorkspaceSwitcherOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Switch Pochette workspace. Current: ${activeWorkspace.name}`}
                style={({ pressed }) => [
                  styles.workspacePill,
                  {
                    backgroundColor: activeWorkspace.isPersonal ? colors.surface : colors.accentSoft,
                    borderColor: activeWorkspace.isPersonal ? colors.border : colors.accent,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Users
                  size={14}
                  color={activeWorkspace.isPersonal ? colors.textSecondary : colors.accent}
                  strokeWidth={2}
                />
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: activeWorkspace.isPersonal ? colors.textPrimary : colors.accent,
                      fontWeight: '600',
                      maxWidth: 88,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {activeWorkspace.isPersonal ? 'Personal' : activeWorkspace.name}
                </Text>
                <ChevronDown
                  size={13}
                  color={activeWorkspace.isPersonal ? colors.textTertiary : colors.accent}
                  strokeWidth={2}
                />
              </Pressable>

              <Pressable
                onPress={() => { haptics.selection(); router.push('/settings'); }}
                accessibilityRole="button"
                accessibilityLabel="Settings"
                style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Settings2 size={20} color={colors.textPrimary} strokeWidth={1.8} />
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.selection();
                  router.navigate({ pathname: '/(tabs)/activity', params: { focusSearch: String(Date.now()) } });
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Search activity"
                style={[
                  styles.headerBtn,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Search size={20} color={colors.textPrimary} strokeWidth={2} />
              </Pressable>
            </View>
          </View>

          {!activeWorkspace.isPersonal ? (
            <View style={{ marginBottom: SPACING.sm }}>
              <SharedContextBanner onPressSwitch={() => setWorkspaceSwitcherOpen(true)} />
            </View>
          ) : null}

          {isWideLayout && !isDesktop ? (
            <View style={styles.landscapeHeroRow}>
              <View style={styles.landscapeHeroCol}>{heroCard}</View>
              <View style={styles.landscapeAskCol}>{askCard}</View>
            </View>
          ) : (
            <>
              {heroCard}
              {askCard}
            </>
          )}
          {accountsSection}

          <PeriodSelector
            preset={periodPreset}
            onPresetChange={setPeriodPreset}
            label={range.label}
            offset={periodOffset}
            onOffsetChange={setPeriodOffset}
            style={{ marginTop: SPACING.md }}
          />

          <View style={styles.kpiGrid}>
            <View style={styles.kpiRow}>
              {kpiCards.income}
              {kpiCards.expenses}
            </View>
            <View style={styles.kpiRow}>
              {kpiCards.netSavings}
              {kpiCards.savingsRate}
            </View>
          </View>

          {budgetSection}
          {topCategoriesSection}
          {insightSection}
          {recurringSection}
          {goalsSection}
          {recentActivitySection}
        </>
      )}

    </ScreenContainer>
    <FirstExpensePrompt
      visible={firstExpenseOpen && recentTransactions.length === 0}
      canUsePro={canUsePro}
      onOpenVoice={() => openVoice({ listen: true })}
      onClose={() => setFirstExpenseOpen(false)}
    />
    <HeroCardStyleSheet
      visible={heroStyleSheetOpen}
      onClose={() => setHeroStyleSheetOpen(false)}
      value={heroCardStyle}
      onSelect={(next) => {
        void updateSettings({ heroCardStyle: next });
      }}
    />
    <WorkspaceSwitcherSheet
      visible={workspaceSwitcherOpen}
      onClose={() => setWorkspaceSwitcherOpen(false)}
    />
    </NativeTabSwipeWrapper>
  );
}

const styles = StyleSheet.create({
  ask: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 28, paddingRight: 5, marginTop: SPACING.md,
  },
  askChat: {
    flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16,
  },
  askVoice: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 22,
  },
  header: {
    flexWrap: 'wrap',
    gap: 6,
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
  brandWordmark: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  workspacePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTopRow: {
    flexWrap: 'wrap',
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
    marginTop: -6,
    marginBottom: -20,
  },
  walletCarousel: {
    paddingHorizontal: SPACING.md,
    paddingTop: 6,
    paddingBottom: 24,
    gap: 12,
  },
  budgetTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  budgetBar: {
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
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
  insightHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  insightCard: {
    gap: 8,
  },
  insightTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  insightBadgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  insightTitle: { flexShrink: 1 },
  recurringCard: {
    overflow: 'hidden',
  },
  recurringRow: {
    height: RECURRING_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    gap: 12,
  },
  confirmPill: {
    minWidth: 96,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  confirmPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  desktopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.md,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  desktopHeaderRight: {
    minWidth: 320,
    maxWidth: 460,
  },
  desktopKpiRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  desktopColumns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.lg,
  },
  landscapeHeroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  landscapeHeroCol: {
    flex: 1.5,
    minWidth: 0,
  },
  landscapeAskCol: {
    flex: 1,
    minWidth: 0,
  },
  desktopPrimaryCol: {
    flex: 1.35,
    minWidth: 0,
    gap: SPACING.lg,
  },
  desktopSecondaryCol: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.lg,
  },
  desktopSection: {
    marginTop: 0,
  },
  desktopAccountsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  desktopAccountCell: {
    width: '48.8%',
    minWidth: 240,
    flexGrow: 1,
  },
});
