import { openScreen } from '@/utils/openScreen';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SpendingPatterns } from '@/components/charts/SpendingPatterns';
import { BreakdownView } from '@/components/insights/BreakdownView';
import { FindingsView } from '@/components/insights/FindingsView';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import { dockClearance } from '@/components/ui/dockGeometry';
import { AssistantMark } from '@/components/AssistantMark';
import { Text } from '@/components/Typography';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertTriangle,
  Car,
  ChevronRight,
  Lock,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react-native';
import { getElevation, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { AnimatedPageTitle } from '@/components/web/DesktopPage';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { computeSharedWorkspaceAnalytics } from '@/services/workspaces/sharedAnalytics';
import type { CategoryBreakdownItem, MerchantBreakdownItem } from '@/types/analytics';
import {
  BottomSheet,
  Card,
  CloudPullToRefresh,
  Divider,
  EmptyState,
  IconBadge,
  MetricPill,
  PeriodSelector,
  SegmentedControl,
  StackedAllocationBar,
  TransactionRow,
  type SelectablePeriodPreset,
} from '@/components/ui';
import {
  ChartCard,
  IncomeExpenseBarChart,
  NetSavingsBarChart,
  PeriodComparisonChart,
  ScrubLineChart,
  SpendingDonutChart,
  SpendingHeatmap,
} from '@/components/charts';
import {
  computeAnalyticsBundle,
  computePeriodComparison,
  computeVehicleAnalytics,
  getTransactionBaseAmountMinor,
} from '@/services/analytics/engine';
import { formatMoney, formatPercentage } from '@/utils/money';
import { getPeriodRange } from '@/utils/date';

type InsightsTab = 'overview' | 'trends' | 'breakdown' | 'insights';
const INSIGHTS_TABS: readonly InsightsTab[] = ['overview', 'trends', 'breakdown', 'insights'];
const TAB_LABELS: Record<InsightsTab, string> = {
  overview: 'Overview',
  trends: 'Trends',
  breakdown: 'Breakdown',
  insights: 'Findings',
};
const TAB_TRACK_INSET = 4;
const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

function InsightsTabItem({
  index,
  label,
  active,
  compact = false,
  progress,
  followsSwipe,
  swipeOrigin,
  activeColor,
  inactiveColor,
  onPress,
}: {
  index: number;
  label: string;
  active: boolean;
  compact?: boolean;
  progress: SharedValue<number>;
  followsSwipe: SharedValue<boolean>;
  swipeOrigin: SharedValue<number | null>;
  activeColor: string;
  inactiveColor: string;
  onPress: () => void;
}) {
  const interactiveEmphasis = useDerivedValue(() => {
    if (!followsSwipe.value) return null;
    if (index === swipeOrigin.value) return 0;
    return Math.max(0, 1 - Math.abs(progress.value - index));
  });

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      aria-selected={active}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.sectionTab, compact && styles.sectionTabCompact]}
    >
      <SelectionLabel
        selected={active}
        interactiveEmphasis={interactiveEmphasis}
        style={[
          compact ? TYPOGRAPHY.caption : TYPOGRAPHY.callout,
          styles.tabLabelText,
          { color: inactiveColor, fontWeight: '500' },
        ]}
        selectedStyle={{ color: activeColor, fontWeight: '700' }}
        numberOfLines={1}
      >
        {label}
      </SelectionLabel>
    </Pressable>
  );
}

function AnimatedPagerPage({
  index,
  pageWidth,
  progress,
  reducedMotion,
  children,
}: {
  index: number;
  pageWidth: number;
  progress: SharedValue<number>;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    }
    const distance = Math.abs(progress.value - index);
    const opacity = interpolate(distance, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP);
    const scale = interpolate(distance, [0, 1], [1, 0.96], Extrapolation.CLAMP);
    const translateY = interpolate(distance, [0, 1], [0, 8], Extrapolation.CLAMP);
    return {
      opacity,
      transform: [{ scale }, { translateY }],
    };
  });

  return (
    <Animated.View style={[{ width: pageWidth, flex: 1, minHeight: 0 }, animatedStyle]}>
      {children}
    </Animated.View>
  );
}

interface DrilldownState {
  kind: 'category' | 'merchant' | 'insight';
  categoryId?: string;
  headerTitle: string;
  title: string;
  subtitle?: string;
  icon?: string;
  accentColor?: string;
  amountMinor?: number;
  previousAmountMinor?: number;
  deltaPct?: number | null;
  sharePct?: number;
  transactionCount: number;
  transactionIds: string[];
}

export default function InsightsScreen() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { bottom } = useSafeAreaInsets();
  const { isDesktop, isWideLayout, pageMaxWidth } = useResponsive();
  const pageContentStyle = [
    styles.pageScrollContent,
    isWideLayout && {
      width: '100%' as const,
      maxWidth: pageMaxWidth,
      alignSelf: 'center' as const,
      paddingHorizontal: isDesktop ? SPACING.xl : SPACING.lg,
      paddingTop: SPACING.sm,
    },
    { paddingBottom: isDesktop ? 56 : dockClearance(bottom) },
  ];
  const { colors, isDark, reducedMotion } = useTheme();
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const activeWorkspace = useWorkspaceStore((s) => s.getActiveWorkspace());
  const workspaceAccess = useWorkspaceStore((s) => s.getActiveWorkspaceAccess());
  const workspaceMembers = useWorkspaceStore(
    (s) => s.membersByWorkspace[activeWorkspace.id] ?? [],
  );

  const [preset, setPreset] = useState<SelectablePeriodPreset>('month');
  const [offset, setOffset] = useState(0);
  const [activeTab, setActiveTab] = useState<InsightsTab>('overview');
  const [visitedIndices, setVisitedIndices] = useState<Set<number>>(() => new Set([0, 1]));
  const [pageWidth, setPageWidth] = useState(windowWidth);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);
  const [drilldownTab, setDrilldownTab] = useState<'subcategories' | 'transactions'>('subcategories');
  const [drilldownSubFilterId, setDrilldownSubFilterId] = useState<string | null>(null);
  const [drilldownHeightMeasured, setDrilldownHeightMeasured] = useState(false);
  const drilldownContentHeight = useSharedValue(0);

  const drilldownTabAnimatedStyle = useAnimatedStyle(() => {
    if (!drilldownHeightMeasured) return {};
    return {
      height: drilldownContentHeight.value,
      overflow: 'hidden',
    };
  }, [drilldownHeightMeasured]);

  const tabBarWidth = useSharedValue(0);
  const pageWidthSV = useSharedValue(windowWidth);
  const activeTabIdx = INSIGHTS_TABS.indexOf(activeTab);
  const progress = useSharedValue(activeTabIdx);
  const followsSwipe = useSharedValue(false);
  const swipeOrigin = useSharedValue<number | null>(null);
  const dragStartProgress = useSharedValue(activeTabIdx);

  const commitTabIndex = useCallback((nextIdx: number) => {
    const clamped = Math.max(0, Math.min(INSIGHTS_TABS.length - 1, nextIdx));
    const nextTab = INSIGHTS_TABS[clamped];
    setActiveTab((prev) => {
      if (prev !== nextTab) {
        haptics.selection();
      }
      return nextTab;
    });
    setVisitedIndices((prev) => {
      if (prev.has(clamped)) return prev;
      const updated = new Set(prev);
      updated.add(clamped);
      return updated;
    });
  }, []);

  const switchTab = useCallback(
    (next: InsightsTab) => {
      const nextIdx = INSIGHTS_TABS.indexOf(next);
      if (nextIdx < 0) return;
      followsSwipe.set(false);
      if (next !== activeTab) {
        haptics.selection();
        setActiveTab(next);
        setVisitedIndices((prev) => {
          if (prev.has(nextIdx)) return prev;
          const updated = new Set(prev);
          updated.add(nextIdx);
          return updated;
        });
      }
      if (reducedMotion) {
        progress.set(nextIdx);
      } else {
        progress.set(withSpring(nextIdx, PAGER_SPRING));
      }
    },
    [activeTab, followsSwipe, progress, reducedMotion],
  );

  useFocusEffect(useCallback(() => {
    if (!section) return;
    const target = section === 'findings' ? 'insights' : INSIGHTS_TABS.find(tab => tab === section);
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      switchTab(target);
      router.setParams({ section: undefined });
    });
    return () => cancelAnimationFrame(frame);
  }, [router, section, switchTab]));

  const tabIndicatorStyle = useAnimatedStyle(() => {
    const innerW = tabBarWidth.value - TAB_TRACK_INSET * 2;
    const slotW = innerW / INSIGHTS_TABS.length;
    if (slotW <= 0) return { opacity: 0, width: 0 };

    const clamped = Math.max(0, Math.min(INSIGHTS_TABS.length - 1, progress.value));
    const frac = clamped - Math.floor(clamped);
    const midTransition = 1 - Math.abs(frac * 2 - 1);
    const stretch = reducedMotion ? 1 : 1 + midTransition * 0.07;

    return {
      opacity: 1,
      width: slotW,
      transform: [
        { translateX: clamped * slotW },
        { scaleX: stretch },
      ],
    };
  });

  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * pageWidthSV.value }],
  }));

  const leaveInsights = useCallback((direction: 'previous' | 'next') => {
    haptics.selection();
    const href = direction === 'previous' ? '/(tabs)/activity' : '/(tabs)/more';
    if (Platform.OS === 'web') {
      router.replace(href);
    } else {
      router.navigate(href);
    }
  }, [router]);

  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!isDesktop)
        .activeOffsetX([-12, 12])
        .failOffsetY([-18, 18])
        .onStart(() => {
          'worklet';
          cancelAnimation(progress);
          dragStartProgress.set(progress.value);
          swipeOrigin.set(null);
          followsSwipe.set(!reducedMotion);
        })
        .onUpdate((e) => {
          'worklet';
          const w = pageWidthSV.value;
          if (w <= 0 || reducedMotion) return;
          const raw = dragStartProgress.value - e.translationX / w;
          const maxIdx = INSIGHTS_TABS.length - 1;
          // Keep the edge page flush so the main pager can slide it away
          // without exposing an empty strip inside Insights.
          const next = Math.max(0, Math.min(maxIdx, raw));
          const origin = Math.round(dragStartProgress.value);
          if (swipeOrigin.value === null && next !== origin) swipeOrigin.set(origin);
          progress.set(next);
        })
        .onEnd((e) => {
          'worklet';
          const w = pageWidthSV.value;
          const maxIdx = INSIGHTS_TABS.length - 1;
          const baseIdx = Math.max(0, Math.min(maxIdx, Math.round(dragStartProgress.value)));
          const left = w > 0 && (e.translationX < -w * 0.2 || (e.translationX < -20 && e.velocityX < -320));
          const right = w > 0 && (e.translationX > w * 0.2 || (e.translationX > 20 && e.velocityX > 320));
          const targetIdx = baseIdx + (left ? 1 : right ? -1 : 0);
          if (targetIdx < 0 || targetIdx > maxIdx) {
            followsSwipe.set(false);
            progress.set(baseIdx);
            scheduleOnRN(leaveInsights, targetIdx < 0 ? 'previous' : 'next');
            return;
          }

          if (targetIdx === baseIdx) followsSwipe.set(false);
          if (reducedMotion) {
            progress.set(targetIdx);
          } else {
            const rawVel = w > 0 ? -e.velocityX / w : 0;
            const velocity = Math.max(-4, Math.min(4, rawVel));
            progress.set(withSpring(targetIdx, { ...PAGER_SPRING, velocity }));
          }
          scheduleOnRN(commitTabIndex, targetIdx);
        })
        .onFinalize((_, success) => {
          'worklet';
          if (success) return;
          const maxIdx = INSIGHTS_TABS.length - 1;
          const snapIdx = Math.max(0, Math.min(maxIdx, Math.round(progress.value)));
          followsSwipe.set(false);
          progress.set(reducedMotion ? snapIdx : withSpring(snapIdx, PAGER_SPRING));
          scheduleOnRN(commitTabIndex, snapIdx);
        }),
    [commitTabIndex, dragStartProgress, followsSwipe, isDesktop, leaveInsights, pageWidthSV, progress, reducedMotion, swipeOrigin],
  );

  const shouldRenderTab = (idx: number) =>
    visitedIndices.has(idx) || Math.abs(idx - activeTabIdx) <= 1;

  const range = useMemo(() => getPeriodRange(preset, offset), [preset, offset]);

  const periodComparison = useMemo(
    () => computePeriodComparison(transactions, settings.baseCurrency, range),
    [range, settings.baseCurrency, transactions],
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

  const drilldownSubcategories = useMemo(() => {
    if (!drilldown || drilldown.kind !== 'category') return [];
    const grouped = new Map<
      string,
      {
        id: string;
        name: string;
        icon: string;
        color: string;
        isDirectParent: boolean;
        amountMinor: number;
        transactionCount: number;
      }
    >();
    let totalMinor = 0;

    for (const tx of drilldownTransactions) {
      const amt = getTransactionBaseAmountMinor(tx, settings.baseCurrency);
      if (amt === null) continue;
      totalMinor += amt;

      const leafId = tx.subcategoryId ?? tx.categoryId ?? drilldown.categoryId ?? 'uncategorized';
      const isDirectParent = leafId === drilldown.categoryId;
      const cat = categoryMap.get(leafId);
      const existing = grouped.get(leafId);
      if (existing) {
        existing.amountMinor += amt;
        existing.transactionCount += 1;
      } else {
        grouped.set(leafId, {
          id: leafId,
          name: isDirectParent
            ? `${cat?.name ?? drilldown.title} (General)`
            : cat?.name ?? 'Subcategory',
          icon: cat?.icon ?? drilldown.icon ?? 'tag',
          color: cat?.color ?? drilldown.accentColor ?? colors.accent,
          isDirectParent,
          amountMinor: amt,
          transactionCount: 1,
        });
      }
    }

    return Array.from(grouped.values())
      .map((entry) => ({
        ...entry,
        sharePct: totalMinor > 0 ? (entry.amountMinor / totalMinor) * 100 : 0,
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor);
  }, [categoryMap, colors.accent, drilldown, drilldownTransactions, settings.baseCurrency]);

  const filteredDrilldownTransactions = useMemo(() => {
    if (!drilldown || drilldown.kind !== 'category' || !drilldownSubFilterId) {
      return drilldownTransactions;
    }
    return drilldownTransactions.filter((tx) => {
      const leafId = tx.subcategoryId ?? tx.categoryId ?? drilldown.categoryId ?? 'uncategorized';
      return leafId === drilldownSubFilterId;
    });
  }, [drilldown, drilldownSubFilterId, drilldownTransactions]);

  const closeDrilldown = useCallback(() => {
    setDrilldown(null);
    setDrilldownSubFilterId(null);
    setDrilldownHeightMeasured(false);
    drilldownContentHeight.set(0);
  }, [drilldownContentHeight]);

  const openCategoryDrilldown = (item: CategoryBreakdownItem) => {
    haptics.selection();
    setDrilldownTab('subcategories');
    setDrilldownSubFilterId(null);
    setDrilldownHeightMeasured(false);
    drilldownContentHeight.set(0);
    setDrilldown({
      kind: 'category',
      categoryId: item.categoryId,
      headerTitle: 'Category Breakdown',
      title: item.categoryName,
      icon: item.icon,
      accentColor: item.color,
      amountMinor: item.amountMinor,
      previousAmountMinor: item.previousAmountMinor,
      deltaPct: item.deltaPct,
      sharePct: item.sharePct,
      transactionCount: item.transactionCount,
      transactionIds: item.transactionIds,
    });
  };

  const openMerchantDrilldown = (merchant: MerchantBreakdownItem) => {
    haptics.selection();
    setDrilldown({
      kind: 'merchant',
      headerTitle: 'Merchant Breakdown',
      title: merchant.merchant,
      accentColor: colors.accent,
      amountMinor: merchant.amountMinor,
      sharePct: merchant.sharePct,
      transactionCount: merchant.transactionCount,
      transactionIds: merchant.transactionIds,
    });
  };

  const base = settings.baseCurrency;
  const masked = settings.hideBalances;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={isDesktop ? [] : ['top']}
    >
      {/* Fixed Header Chrome: Title, Period Selector, and Sliding Capsule Tab Bar */}
      <View
        style={[
          styles.headerChrome,
          isWideLayout && {
            width: '100%',
            maxWidth: pageMaxWidth,
            alignSelf: 'center',
            paddingHorizontal: isDesktop ? SPACING.xl : SPACING.lg,
            paddingTop: isDesktop ? SPACING.lg : SPACING.md,
            paddingBottom: SPACING.xs,
            gap: SPACING.xs,
          },
        ]}
      >
        {isWideLayout ? (
          <>
            {/* Compact Wide Header Row: Title on left, Ask button on right */}
            <View style={styles.wideHeaderRow}>
              <AnimatedPageTitle>Insights</AnimatedPageTitle>
              <Pressable
                onPress={() => openScreen('/assistant')}
                accessibilityRole="button"
                accessibilityLabel="Ask Pochette"
                style={({ pressed, hovered }) => [
                  styles.askButtonWide,
                  {
                    borderColor: colors.border,
                    backgroundColor: pressed
                      ? colors.surfacePressed
                      : hovered
                        ? colors.surfaceElevated
                        : colors.surface,
                  },
                ]}
              >
                <AssistantMark size={18} />
              </Pressable>
            </View>

            {/* Unified Horizontal Filter Toolbar: Tabs + Period Selector aligned next to each other */}
            <View style={styles.wideToolbarRow}>
              <View
                accessibilityRole="tablist"
                style={[
                  styles.tabTrack,
                  styles.tabTrackWide,
                  {
                    backgroundColor: isDark ? colors.surfaceSubtle : 'rgba(9, 9, 11, 0.045)',
                    borderColor: colors.border,
                  },
                ]}
                onLayout={(e) => tabBarWidth.set(e.nativeEvent.layout.width)}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.tabPill,
                    {
                      backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(9, 9, 11, 0.08)',
                    },
                    getElevation(1, isDark),
                    tabIndicatorStyle,
                  ]}
                />
                {INSIGHTS_TABS.map((tab, index) => (
                  <InsightsTabItem
                    key={tab}
                    index={index}
                    label={TAB_LABELS[tab]}
                    active={activeTab === tab}
                    compact
                    progress={progress}
                    followsSwipe={followsSwipe}
                    swipeOrigin={swipeOrigin}
                    activeColor={colors.textPrimary}
                    inactiveColor={colors.textSecondary}
                    onPress={() => switchTab(tab)}
                  />
                ))}
              </View>

              <PeriodSelector
                variant="plain"
                layout="inline"
                preset={preset}
                onPresetChange={setPreset}
                label={range.label}
                offset={offset}
                onOffsetChange={setOffset}
              />
            </View>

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
          </>
        ) : (
          <>
            {/* Top Header (Mobile Portrait) */}
            <View style={styles.headerRow}>
              <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>Insights</Text>
              <Pressable
                onPress={() => openScreen('/assistant')}
                accessibilityRole="button"
                accessibilityLabel="Ask Pochette"
                style={[styles.askButton, { borderColor: colors.border }]}
              >
                <AssistantMark size={20} />
              </Pressable>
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

            {/* Elevated Sliding Capsule Tab Bar (1:1 synced with swipe gesture) */}
            <View
              accessibilityRole="tablist"
              style={[
                styles.tabTrack,
                {
                  backgroundColor: isDark ? colors.surfaceSubtle : 'rgba(9, 9, 11, 0.045)',
                  borderColor: colors.border,
                },
              ]}
              onLayout={(e) => tabBarWidth.set(e.nativeEvent.layout.width)}
            >
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.tabPill,
                  {
                    backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(9, 9, 11, 0.08)',
                  },
                  getElevation(1, isDark),
                  tabIndicatorStyle,
                ]}
              />
              {INSIGHTS_TABS.map((tab, index) => (
                <InsightsTabItem
                  key={tab}
                  index={index}
                  label={TAB_LABELS[tab]}
                  active={activeTab === tab}
                  progress={progress}
                  followsSwipe={followsSwipe}
                  swipeOrigin={swipeOrigin}
                  activeColor={colors.textPrimary}
                  inactiveColor={colors.textSecondary}
                  onPress={() => switchTab(tab)}
                />
              ))}
            </View>
          </>
        )}
      </View>

      {/* Interactive Horizontal Swipe Pager */}
      <View
        style={styles.pagerViewport}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - pageWidth) > 0.5) {
            setPageWidth(w);
            pageWidthSV.set(w);
          }
        }}
      >
        <GestureDetector gesture={swipeGesture} touchAction="pan-y">
          <Animated.View
            style={[
              styles.pagerTrack,
              { width: pageWidth * INSIGHTS_TABS.length },
              pagerTrackStyle,
            ]}
          >
            {/* TAB 1: OVERVIEW */}
            <AnimatedPagerPage
              index={0}
              pageWidth={pageWidth}
              progress={progress}
              reducedMotion={reducedMotion}
            >
              {shouldRenderTab(0) ? (
                <CloudPullToRefresh>
                  {({ scrollProps }) => (
                    <ScrollView
                      contentContainerStyle={pageContentStyle}
                      showsVerticalScrollIndicator={false}
                      nestedScrollEnabled
                      {...scrollProps}
                    >
                  <View style={styles.sectionStack}>
                    {isWideLayout ? (
                      <View style={styles.desktopMetricsRow}>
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
                    ) : (
                      <>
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
                      </>
                    )}

                    <View style={isWideLayout ? styles.desktopTwoCol : styles.sectionStack}>
                      <View style={isWideLayout ? styles.desktopCol : undefined}>
                        <ChartCard
                          title="Spending by Category"
                          subtitle="Tap a segment or legend row to inspect underlying transactions"
                          isEmpty={bundle.categoryBreakdown.length === 0}
                          emptyTitle="No spending recorded"
                          emptyMessage={`No expense transactions logged during ${range.label}.`}
                          emptyIcon="layers"
                          style={isWideLayout ? styles.stretchCard : undefined}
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
                      </View>

                      <View style={isWideLayout ? styles.desktopCol : undefined}>
                        <ChartCard
                          title="Income vs Expenses"
                          subtitle="Tap any bar pair for exact cash-flow figures"
                          isEmpty={bundle.incomeVsExpense.every((p) => p.incomeMinor === 0 && p.expenseMinor === 0)}
                          emptyTitle="No cash flow yet"
                          emptyMessage="Log income or expenses to compare cash flow across periods."
                          style={isWideLayout ? styles.stretchCard : undefined}
                        >
                          <IncomeExpenseBarChart
                            data={bundle.incomeVsExpense}
                            currencyCode={base}
                            hideBalances={masked}
                          />
                        </ChartCard>
                      </View>
                    </View>

                    <ChartCard
                      title="Period to Period Comparison"
                      subtitle="How am I doing versus the previous period, and the same period from last year?"
                      isEmpty={!periodComparison.hasAnyData}
                      emptyTitle="No comparison data yet"
                      emptyMessage="Log income or expenses to compare this period against the previous period and last year."
                    >
                      <PeriodComparisonChart
                        data={periodComparison}
                        currencyCode={base}
                        hideBalances={masked}
                      />
                    </ChartCard>

                    {!activeWorkspace.isPersonal ? (() => {
                      const sharedAnalytics = computeSharedWorkspaceAnalytics({
                        members: workspaceMembers,
                        transactions,
                        budgets,
                        exchangeRates,
                        baseCurrency: base,
                        range,
                      });
                      return (
                        <View style={{ gap: SPACING.md }}>
                          <Card style={{ gap: SPACING.sm }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <Users size={16} color={colors.accent} />
                                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                                  Contributions by Member
                                </Text>
                              </View>
                              <Pressable
                                onPress={() => {
                                  haptics.selection();
                                  openScreen(`/workspaces/${activeWorkspace.id}/splits` as never);
                                }}
                                accessibilityRole="button"
                              >
                                <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                                  Splits
                                </Text>
                              </Pressable>
                            </View>
                            {sharedAnalytics.memberContributions.length === 0 ? (
                              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                No member contributions recorded in {range.label} yet.
                              </Text>
                            ) : (
                              sharedAnalytics.memberContributions.map((entry) => (
                                <View
                                  key={entry.userId}
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    paddingVertical: 4,
                                  }}
                                >
                                  <View style={{ flex: 1, minWidth: 0 }}>
                                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]} numberOfLines={1}>
                                      {entry.displayName}
                                    </Text>
                                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                      {entry.transactionCount} {entry.transactionCount === 1 ? 'entry' : 'entries'}, {Math.round(entry.expenseSharePct)}% of shared spend
                                    </Text>
                                  </View>
                                  <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
                                    {formatMoney(entry.expenseMinor, base, { masked })}
                                  </Text>
                                </View>
                              ))
                            )}
                          </Card>

                          <Card style={{ gap: SPACING.sm }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              {workspaceAccess.canUseSharedIntelligence ? (
                                <Sparkles size={16} color={colors.accent} />
                              ) : (
                                <Lock size={15} color={colors.textTertiary} />
                              )}
                              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                                Shared Financial Intelligence
                              </Text>
                            </View>
                            {workspaceAccess.canUseSharedIntelligence ? (
                              <>
                                {sharedAnalytics.projectedMonthlyExpenseMinor > 0 ? (
                                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                                    Projected shared spend this period: {formatMoney(sharedAnalytics.projectedMonthlyExpenseMinor, base, { masked })}
                                  </Text>
                                ) : null}
                                {sharedAnalytics.intelligenceAlerts.length === 0 ? (
                                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                    Shared spending looks steady with no unusual spikes or overrun warnings.
                                  </Text>
                                ) : (
                                  sharedAnalytics.intelligenceAlerts.map((insight) => (
                                    <View
                                      key={insight.id}
                                      style={{
                                        padding: SPACING.sm,
                                        borderRadius: RADII.md,
                                        backgroundColor:
                                          insight.severity === 'warning'
                                            ? colors.warningSoft
                                            : colors.surfaceSubtle,
                                        gap: 2,
                                      }}
                                    >
                                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                                        {insight.title}
                                      </Text>
                                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                        {insight.body}
                                      </Text>
                                    </View>
                                  ))
                                )}
                              </>
                            ) : (
                              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                Upgrade the workspace owner to Pro for shared spending predictions, budget overrun warnings, and unusual spend alerts.
                              </Text>
                            )}
                          </Card>
                        </View>
                      );
                    })() : null}

                    {vehicleFleetSummary ? (
                      <Card
                        onPress={() => openScreen('/vehicles' as never)}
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
                              {formatMoney(vehicleFleetSummary.totalYearly, base, { masked })} this year, Avg{' '}
                              {formatMoney(vehicleFleetSummary.totalMonthlyAvg, base, { masked })}/mo
                            </Text>
                          </View>
                          <ChevronRight size={18} color={colors.textTertiary} />
                        </View>
                      </Card>
                    ) : null}
                  </View>
                </ScrollView>
                  )}
                </CloudPullToRefresh>
              ) : null}
            </AnimatedPagerPage>

            {/* TAB 2: TRENDS */}
            <AnimatedPagerPage
              index={1}
              pageWidth={pageWidth}
              progress={progress}
              reducedMotion={reducedMotion}
            >
              {shouldRenderTab(1) ? (
                <CloudPullToRefresh>
                  {({ scrollProps }) => (
                    <ScrollView
                      contentContainerStyle={pageContentStyle}
                      showsVerticalScrollIndicator={false}
                      nestedScrollEnabled
                      {...scrollProps}
                    >
                  <View style={styles.sectionStack}>
                    <SpendingPatterns key={range.startIso} transactions={transactions} range={range} base={base} masked={masked} />
                    <View style={isWideLayout ? styles.desktopTwoCol : styles.sectionStack}>
                      <View style={isWideLayout ? styles.desktopCol : undefined}>
                        <ChartCard
                          title="Spending over time"
                          subtitle="Drag across the line to inspect exact dates"
                          isEmpty={bundle.dailySpending.every((p) => p.valueMinor === 0)}
                          style={isWideLayout ? styles.stretchCard : undefined}
                        >
                          <ScrubLineChart
                            data={bundle.dailySpending}
                            currencyCode={base}
                            hideBalances={masked}
                            lineColor={colors.chartSecondary}
                          />
                        </ChartCard>
                      </View>

                      <View style={isWideLayout ? styles.desktopCol : undefined}>
                        <ChartCard
                          title="Savings over time"
                          subtitle="Surplus vs deficit per period — tap any bar to inspect"
                          isEmpty={bundle.incomeVsExpense.every((p) => p.incomeMinor === 0 && p.expenseMinor === 0)}
                          emptyTitle="No savings history yet"
                          emptyMessage="Log income and expenses to see how much you save each period."
                          style={isWideLayout ? styles.stretchCard : undefined}
                        >
                          <NetSavingsBarChart
                            data={bundle.incomeVsExpense}
                            currencyCode={base}
                            hideBalances={masked}
                          />
                        </ChartCard>
                      </View>
                    </View>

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
                </ScrollView>
                  )}
                </CloudPullToRefresh>
              ) : null}
            </AnimatedPagerPage>

            {/* TAB 3: BREAKDOWN */}
            <AnimatedPagerPage
              index={2}
              pageWidth={pageWidth}
              progress={progress}
              reducedMotion={reducedMotion}
            >
              {shouldRenderTab(2) ? (
                <CloudPullToRefresh>
                  {({ scrollProps }) => (
                    <ScrollView
                      contentContainerStyle={pageContentStyle}
                      showsVerticalScrollIndicator={false}
                      nestedScrollEnabled
                      {...scrollProps}
                    >
                      <BreakdownView
                        bundle={bundle}
                        baseCurrency={base}
                        masked={masked}
                        onPressCategory={openCategoryDrilldown}
                        onPressMerchant={openMerchantDrilldown}
                      />
                    </ScrollView>
                  )}
                </CloudPullToRefresh>
              ) : null}
            </AnimatedPagerPage>

            {/* TAB 4: FINDINGS */}
            <AnimatedPagerPage
              index={3}
              pageWidth={pageWidth}
              progress={progress}
              reducedMotion={reducedMotion}
            >
              {shouldRenderTab(3) ? (
                <CloudPullToRefresh>
                  {({ scrollProps }) => (
                    <ScrollView
                      contentContainerStyle={pageContentStyle}
                      showsVerticalScrollIndicator={false}
                      nestedScrollEnabled
                      {...scrollProps}
                    >
                      <FindingsView
                        bundle={bundle}
                        baseCurrency={base}
                        masked={masked}
                        onJumpToTab={switchTab}
                        onInspectInsight={(insight) => {
                          haptics.selection();
                          const count = insight.relatedTransactionIds?.length ?? 0;
                          setDrilldown({
                            kind: 'insight',
                            headerTitle: 'Insight Details',
                            title: insight.title,
                            subtitle: `${count} related ${count === 1 ? 'transaction' : 'transactions'}`,
                            accentColor: colors.accent,
                            transactionCount: count,
                            transactionIds: insight.relatedTransactionIds ?? [],
                          });
                        }}
                      />
                    </ScrollView>
                  )}
                </CloudPullToRefresh>
              ) : null}
            </AnimatedPagerPage>
          </Animated.View>
        </GestureDetector>
      </View>

      {/* Upgraded Drill-down BottomSheet */}
      <BottomSheet
        visible={drilldown !== null}
        onClose={closeDrilldown}
        maxHeightPct={0.88}
        title={drilldown?.headerTitle}
        subtitle={drilldown?.kind === 'insight' ? drilldown.subtitle : range.label}
      >
        {drilldown ? (
          <View style={styles.drilldownBody}>
            {/* Rich Hero Summary Card */}
            {drilldown.amountMinor !== undefined ? (
              (() => {
                const tint = drilldown.accentColor ?? colors.accent;
                const avgMinor =
                  drilldown.transactionCount > 0
                    ? Math.round(drilldown.amountMinor / drilldown.transactionCount)
                    : 0;
                const hasDelta =
                  drilldown.deltaPct !== undefined && drilldown.deltaPct !== null;
                const deltaUp = (drilldown.deltaPct ?? 0) > 0;
                const deltaColor =
                  (drilldown.deltaPct ?? 0) === 0
                    ? colors.textTertiary
                    : deltaUp
                      ? colors.expense
                      : colors.income;
                const deltaBg =
                  (drilldown.deltaPct ?? 0) === 0
                    ? colors.surfaceSubtle
                    : deltaUp
                      ? colors.expenseSoft
                      : colors.incomeSoft;
                const softBg = isDark ? colors.surfaceSubtle : 'rgba(9, 9, 11, 0.032)';

                return (
                  <View
                    style={[
                      styles.drilldownHero,
                      { backgroundColor: softBg, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.drilldownHeroTop}>
                      <View
                        style={[
                          styles.drilldownIconBadge,
                          { backgroundColor: `${tint}1A`, borderColor: `${tint}33` },
                        ]}
                      >
                        {drilldown.icon ? (
                          <AppIcon name={drilldown.icon} size={20} color={tint} />
                        ) : (
                          <Store size={19} color={tint} strokeWidth={2} />
                        )}
                      </View>
                      <View style={styles.drilldownTitleCol}>
                        <Text
                          style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}
                          numberOfLines={1}
                        >
                          {drilldown.title}
                        </Text>
                        {drilldown.sharePct !== undefined ? (
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            {formatPercentage(drilldown.sharePct, 1)} of period spending
                          </Text>
                        ) : null}
                      </View>
                      {hasDelta ? (
                        <View style={[styles.deltaBadge, { backgroundColor: deltaBg }]}>
                          {deltaUp ? (
                            <TrendingUp size={12} color={deltaColor} strokeWidth={2.3} />
                          ) : (
                            <TrendingDown size={12} color={deltaColor} strokeWidth={2.3} />
                          )}
                          <Text
                            style={[
                              styles.deltaBadgeText,
                              { color: deltaColor },
                            ]}
                          >
                            {formatPercentage(drilldown.deltaPct!, 0, true)}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {/* Hero Amount */}
                    <Text
                      style={[
                        styles.drilldownAmount,
                        { color: colors.textPrimary },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {formatMoney(drilldown.amountMinor, base, { masked })}
                    </Text>

                    {/* Share Progress Bar */}
                    {drilldown.sharePct !== undefined ? (
                      <View
                        style={[
                          styles.shareTrack,
                          { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(9,9,11,0.07)' },
                        ]}
                      >
                        <View
                          style={[
                            styles.shareFill,
                            {
                              width: `${Math.min(100, Math.max(3, drilldown.sharePct))}%`,
                              backgroundColor: tint,
                            },
                          ]}
                        />
                      </View>
                    ) : null}

                    {/* Compact Stats Strip */}
                    <View
                      style={[
                        styles.drilldownStatsRow,
                        { borderTopColor: colors.hairline },
                      ]}
                    >
                      <View style={styles.drilldownStatCell}>
                        <Text style={[styles.drilldownStatLabel, { color: colors.textTertiary }]}>
                          Transactions
                        </Text>
                        <Text style={[styles.drilldownStatValue, { color: colors.textPrimary }]}>
                          {drilldown.transactionCount}
                        </Text>
                      </View>

                      <View style={[styles.drilldownStatSep, { backgroundColor: colors.hairline }]} />

                      <View style={styles.drilldownStatCell}>
                        <Text style={[styles.drilldownStatLabel, { color: colors.textTertiary }]}>
                          Average
                        </Text>
                        <Text
                          style={[styles.drilldownStatValue, { color: colors.textPrimary }]}
                          numberOfLines={1}
                        >
                          {formatMoney(avgMinor, base, { compact: true, masked })}
                        </Text>
                      </View>

                      {drilldown.previousAmountMinor !== undefined ? (
                        <>
                          <View style={[styles.drilldownStatSep, { backgroundColor: colors.hairline }]} />
                          <View style={styles.drilldownStatCell}>
                            <Text style={[styles.drilldownStatLabel, { color: colors.textTertiary }]}>
                              Prior Period
                            </Text>
                            <Text
                              style={[styles.drilldownStatValue, { color: colors.textSecondary }]}
                              numberOfLines={1}
                            >
                              {formatMoney(drilldown.previousAmountMinor, base, { compact: true, masked })}
                            </Text>
                          </View>
                        </>
                      ) : null}
                    </View>
                  </View>
                );
              })()
            ) : (
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                {drilldown.title}
              </Text>
            )}

            {/* Two-page switcher inside Category Breakdown popup */}
            {drilldown.kind === 'category' ? (
              <SegmentedControl
                options={[
                  { value: 'subcategories', label: 'Subcategories' },
                  { value: 'transactions', label: `Transactions (${drilldownTransactions.length})` },
                ]}
                value={drilldownTab}
                onChange={(nextTab) => {
                  setDrilldownTab(nextTab);
                  if (nextTab === 'subcategories') setDrilldownSubFilterId(null);
                }}
                size="sm"
              />
            ) : null}

            <Animated.View style={drilldown.kind === 'category' ? drilldownTabAnimatedStyle : undefined}>
              <View
                style={drilldown.kind === 'category' && drilldownHeightMeasured ? styles.drilldownMeasureAbs : undefined}
                onLayout={(e) => {
                  if (drilldown.kind !== 'category') return;
                  const h = Math.ceil(e.nativeEvent.layout.height);
                  if (h <= 0) return;
                  if (!drilldownHeightMeasured) {
                    drilldownContentHeight.set(h);
                    setDrilldownHeightMeasured(true);
                  } else {
                    drilldownContentHeight.set(
                      reducedMotion
                        ? h
                        : withTiming(h, {
                            duration: 240,
                            easing: Easing.out(Easing.cubic),
                          }),
                    );
                  }
                }}
              >
                {drilldown.kind === 'category' && drilldownTab === 'subcategories' ? (
                  <Animated.View
                    key="subcategories"
                    entering={reducedMotion ? undefined : FadeIn.duration(180)}
                  >
                    {drilldownSubcategories.length === 0 ? (
                      <EmptyState
                        icon="layers"
                        title="No subcategory spend"
                        description="No active transactions found for this category."
                      />
                    ) : (
                      <View style={styles.drilldownListSection}>
                        <View style={styles.drilldownListHeader}>
                          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, letterSpacing: 0.6 }]}>
                            SHARE BY SUBCATEGORY ({drilldownSubcategories.length})
                          </Text>
                          <View style={[styles.drilldownListRule, { backgroundColor: colors.border }]} />
                        </View>

                        <Card padding="none" style={styles.drilldownListCard}>
                          {drilldownSubcategories.length > 1 ? (
                            <View style={[styles.drilldownAllocWrap, { borderBottomColor: colors.hairline }]}>
                              <StackedAllocationBar
                                height={8}
                                segments={drilldownSubcategories.map((sub) => ({
                                  key: sub.id,
                                  sharePct: sub.sharePct,
                                  color: sub.color,
                                }))}
                              />
                            </View>
                          ) : null}

                          {drilldownSubcategories.map((sub, idx) => {
                            const avgSubMinor =
                              sub.transactionCount > 0 ? Math.round(sub.amountMinor / sub.transactionCount) : 0;
                            return (
                              <React.Fragment key={sub.id}>
                                <Pressable
                                  onPress={() => {
                                    haptics.selection();
                                    setDrilldownSubFilterId(sub.id);
                                    setDrilldownTab('transactions');
                                  }}
                                  accessibilityRole="button"
                                  accessibilityLabel={`View ${sub.name} transactions`}
                                  style={({ pressed }) => [
                                    styles.drilldownSubRow,
                                    pressed && { backgroundColor: colors.surfacePressed },
                                  ]}
                                >
                                  <View style={styles.drilldownSubTop}>
                                    <IconBadge
                                      name={sub.icon}
                                      size={38}
                                      iconSize={17}
                                      color={sub.color}
                                      backgroundColor={`${sub.color}1E`}
                                    />
                                    <View style={styles.drilldownSubCopy}>
                                      <Text
                                        style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
                                        numberOfLines={1}
                                      >
                                        {sub.name}
                                      </Text>
                                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                        {sub.transactionCount} {sub.transactionCount === 1 ? 'tx' : 'txs'}, avg{' '}
                                        {formatMoney(avgSubMinor, base, { compact: true, masked })}
                                      </Text>
                                    </View>
                                    <View style={styles.drilldownSubRight}>
                                      <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
                                        {formatMoney(sub.amountMinor, base, { masked })}
                                      </Text>
                                      <View style={[styles.drilldownSubPctPill, { backgroundColor: `${sub.color}1A` }]}>
                                        <Text
                                          style={[
                                            styles.drilldownSubPctText,
                                            { color: sub.color },
                                          ]}
                                        >
                                          {masked ? '••%' : formatPercentage(sub.sharePct, 1)}
                                        </Text>
                                      </View>
                                    </View>
                                    <ChevronRight size={15} color={colors.textTertiary} strokeWidth={2} />
                                  </View>
                                  <View style={[styles.drilldownSubBarTrack, { backgroundColor: colors.surfaceSubtle }]}>
                                    <View
                                      style={[
                                        styles.drilldownSubBarFill,
                                        {
                                          width: `${Math.min(100, Math.max(3, sub.sharePct))}%`,
                                          backgroundColor: sub.color,
                                        },
                                      ]}
                                    />
                                  </View>
                                </Pressable>
                                {idx < drilldownSubcategories.length - 1 && <Divider inset={66} />}
                              </React.Fragment>
                            );
                          })}
                        </Card>

                        {drilldownSubcategories.every((s) => s.isDirectParent) ? (
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center', marginTop: 4 }]}>
                            Add subcategories in Settings → Categories to break down spending further.
                          </Text>
                        ) : null}
                      </View>
                    )}
                  </Animated.View>
                ) : (
                  <Animated.View
                    key={`transactions-${drilldownSubFilterId ?? 'all'}`}
                    entering={reducedMotion ? undefined : FadeIn.duration(180)}
                  >
                    {filteredDrilldownTransactions.length === 0 ? (
                      <EmptyState
                        icon="layers"
                        title="No matching transactions"
                        description="No active transactions found for this selection."
                      />
                    ) : (
                      <View style={styles.drilldownListSection}>
                        <View style={styles.drilldownListHeader}>
                          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, letterSpacing: 0.6 }]}>
                            TRANSACTIONS ({filteredDrilldownTransactions.length})
                          </Text>
                          <View style={[styles.drilldownListRule, { backgroundColor: colors.border }]} />
                          {drilldownSubFilterId ? (
                            <Pressable
                              onPress={() => {
                                haptics.selection();
                                setDrilldownSubFilterId(null);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel="Clear subcategory filter"
                              style={[
                                styles.drilldownFilterChip,
                                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                              ]}
                            >
                              <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]} numberOfLines={1}>
                                {drilldownSubcategories.find((s) => s.id === drilldownSubFilterId)?.name ?? 'Filtered'}
                              </Text>
                              <X size={12} color={colors.accent} strokeWidth={2.4} />
                            </Pressable>
                          ) : null}
                        </View>

                        <Card padding="none" style={styles.drilldownListCard}>
                          {filteredDrilldownTransactions.map((tx, idx) => (
                            <React.Fragment key={tx.id}>
                              <TransactionRow
                                transaction={tx}
                                category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                                account={accountMap.get(tx.accountId)}
                                toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                                baseCurrency={base}
                                masked={masked}
                                onPress={() => {
                                  closeDrilldown();
                                  openScreen(`/transaction/${tx.id}` as never);
                                }}
                              />
                              {idx < filteredDrilldownTransactions.length - 1 && <Divider inset={64} />}
                            </React.Fragment>
                          ))}
                        </Card>
                      </View>
                    )}
                  </Animated.View>
                )}
              </View>
            </Animated.View>
          </View>
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  askButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  askButtonWide: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, minHeight: 0 },
  headerChrome: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  wideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  wideToolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    flexWrap: 'wrap',
  },
  tabTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: TAB_TRACK_INSET,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  tabTrackWide: {
    width: 344,
    maxWidth: '100%',
  },
  tabPill: {
    position: 'absolute',
    top: TAB_TRACK_INSET,
    bottom: TAB_TRACK_INSET,
    left: TAB_TRACK_INSET,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sectionTab: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  sectionTabCompact: {
    minHeight: 30,
  },
  tabLabelText: { textAlign: 'center' },
  pagerViewport: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  pagerTrack: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
  },
  pageScrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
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
  desktopMetricsRow: { flexDirection: 'row', alignItems: 'stretch', gap: SPACING.sm },
  desktopTwoCol: { flexDirection: 'row', alignItems: 'stretch', gap: SPACING.md },
  desktopCol: { flex: 1, minWidth: 0 },
  stretchCard: { flex: 1 },
  vehicleCardRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  vehicleIconBox: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleCopy: { flex: 1, gap: 2 },
  drilldownBody: {
    gap: SPACING.md,
  },
  drilldownHero: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  drilldownHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  drilldownIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drilldownTitleCol: {
    flex: 1,
    gap: 2,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  deltaBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  drilldownAmount: {
    fontFamily: 'DMSansBold',
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  shareTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  shareFill: {
    height: '100%',
    borderRadius: 3,
  },
  drilldownStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: SPACING.sm,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  drilldownStatCell: {
    flex: 1,
    gap: 2,
  },
  drilldownStatSep: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    marginHorizontal: 10,
  },
  drilldownStatLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  drilldownStatValue: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  drilldownListSection: {
    gap: SPACING.xs,
  },
  drilldownListHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  drilldownListRule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  drilldownListCard: {
    overflow: 'hidden',
  },
  drilldownMeasureAbs: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  drilldownAllocWrap: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  drilldownSubRow: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    gap: 10,
  },
  drilldownSubTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  drilldownSubCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  drilldownSubRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  drilldownSubPctPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  drilldownSubPctText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  drilldownSubBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  drilldownSubBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  drilldownFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 160,
  },
});
