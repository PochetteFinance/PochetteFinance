import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CalendarClock,
  Check,
  ChevronRight,
  Pause,
  Pencil,
  Play,
  SkipForward,
} from 'lucide-react-native';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { Account, Category, RecurrenceFrequency, RecurringRule } from '@/types/domain';
import {
  BottomSheet,
  Card,
  CloudPullToRefresh,
  Divider,
  EmptyState,
  SegmentedControl,
} from '@/components/ui';
import { matchSubscriptionBrand, SubscriptionBrandBadge } from '@/components/SubscriptionBrandBadge';
import { RecurringRuleEditorSheet } from '@/components/recurring/RecurringRuleEditorSheet';
import { ReschedulePaymentSheet } from '@/components/recurring/ReschedulePaymentSheet';
import {
  convertMinorAmount,
  formatMoney,
  resolveExchangeRate,
} from '@/utils/money';
import {
  advanceRecurrenceDate,
  daysUntilDateKey,
  formatShortDate,
  toDateKey,
} from '@/utils/date';
import { normalizeRecurringToMonthlyMinor } from '@/services/insights/engine';
import { haptics } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';

const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };
const RECURRING_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

interface RecurringListItem {
  key: string;
  rule: RecurringRule;
  dueDate: string;
  isOverdue: boolean;
}

function formatFrequencyShort(frequency: RecurrenceFrequency, customDays?: number | null): string {
  switch (frequency) {
    case 'weekly':
      return 'Weekly';
    case 'biweekly':
      return 'Every 2w';
    case 'monthly':
      return 'Monthly';
    case 'quarterly':
      return 'Quarterly';
    case 'yearly':
      return 'Yearly';
    case 'custom_days':
      return `Every ${customDays ?? 30}d`;
  }
}

function formatDueCountdown(dueDate: string, todayKey: string): { label: string; urgent: boolean } {
  const diff = daysUntilDateKey(dueDate, todayKey);
  if (diff < 0) {
    const days = Math.abs(diff);
    return { label: days === 1 ? 'Overdue 1d' : `Overdue ${days}d`, urgent: true };
  }
  if (diff === 0) return { label: 'Due today', urgent: true };
  if (diff === 1) return { label: 'Tomorrow', urgent: false };
  if (diff <= 7) return { label: `In ${diff} days`, urgent: false };
  return { label: formatShortDate(dueDate), urgent: false };
}

const CollapsibleBlock = React.memo(function CollapsibleBlock({
  isCollapsing,
  reducedMotion,
  children,
}: {
  isCollapsing: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const measuredHeightRef = useRef<number | null>(null);
  const collapsingSV = useSharedValue(0);
  const heightSV = useSharedValue(0);
  const opacitySV = useSharedValue(1);
  const translateXSV = useSharedValue(0);

  useEffect(() => {
    if (isCollapsing) {
      const startHeight = measuredHeightRef.current;
      const exitDuration = reducedMotion ? 120 : 300;
      if (startHeight !== null && startHeight > 0) {
        heightSV.set(startHeight);
        collapsingSV.set(1);
        heightSV.set(withTiming(0, { duration: exitDuration, easing: RECURRING_EASE_OUT }));
      }
      opacitySV.set(
        withTiming(0, {
          duration: Math.max(90, exitDuration - 70),
          easing: Easing.out(Easing.cubic),
        }),
      );
      if (!reducedMotion) {
        translateXSV.set(
          withTiming(14, { duration: exitDuration - 50, easing: Easing.out(Easing.cubic) }),
        );
      }
    } else {
      collapsingSV.set(0);
      opacitySV.set(1);
      translateXSV.set(0);
    }
  }, [isCollapsing, reducedMotion, collapsingSV, heightSV, opacitySV, translateXSV]);

  const outerStyle = useAnimatedStyle(() => {
    if (collapsingSV.value === 0) return {};
    return {
      height: heightSV.value,
      overflow: 'hidden' as const,
    };
  });

  const innerStyle = useAnimatedStyle(() => ({
    opacity: opacitySV.value,
    transform: [{ translateX: translateXSV.value }],
  }));

  return (
    <Animated.View style={outerStyle}>
      <Animated.View
        style={innerStyle}
        onLayout={(e) => {
          if (!isCollapsing) {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 0) {
              measuredHeightRef.current = h;
            }
          }
        }}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
});

interface ConfirmRuleButtonProps {
  title: string;
  isOverdue: boolean;
  isConfirmed: boolean;
  disabled: boolean;
  onPress: () => void;
}

const ConfirmRuleButton = React.memo(function ConfirmRuleButton({
  title,
  isOverdue,
  isConfirmed,
  disabled,
  onPress,
}: ConfirmRuleButtonProps) {
  const { colors, reducedMotion } = useTheme();
  const confirmProgress = useSharedValue(isConfirmed ? 1 : 0);
  const pillScale = useSharedValue(1);
  const checkScale = useSharedValue(1);

  useEffect(() => {
    if (isConfirmed) {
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
    } else {
      confirmProgress.set(0);
      pillScale.set(1);
      checkScale.set(1);
    }
  }, [isConfirmed, reducedMotion, confirmProgress, pillScale, checkScale]);

  const pillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pillScale.value }],
    backgroundColor: interpolateColor(
      confirmProgress.value,
      [0, 1],
      [colors.accentSoft, colors.accent],
    ),
    borderColor: interpolateColor(
      confirmProgress.value,
      [0, 1],
      [colors.accent, colors.accent],
    ),
  }));

  const checkAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: checkScale.value }],
  }));

  return (
    <Animated.View style={[styles.confirmWrap, styles.confirmBtn, pillAnimStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          if (!disabled && !isConfirmed && !reducedMotion) {
            pillScale.set(withTiming(0.96, { duration: 60 }));
          }
        }}
        onPressOut={() => {
          if (!disabled && !isConfirmed && !reducedMotion) {
            pillScale.set(withSpring(1, { damping: 20, stiffness: 300 }));
          }
        }}
        disabled={disabled || isConfirmed}
        accessibilityRole="button"
        accessibilityLabel={isConfirmed ? `${title} confirmed` : `Confirm ${title}`}
        style={styles.confirmBtnInner}
      >
        <Animated.View style={checkAnimStyle}>
          <Check
            size={13}
            color={isConfirmed ? colors.onAccent : colors.accent}
            strokeWidth={2.5}
          />
        </Animated.View>
        <Text
          style={[
            TYPOGRAPHY.caption,
            {
              color: isConfirmed ? colors.onAccent : colors.accent,
              fontWeight: '600',
            },
          ]}
        >
          {isConfirmed ? 'Confirmed' : isOverdue ? 'Confirm Due' : 'Confirm'}
        </Text>
      </Pressable>
    </Animated.View>
  );
});

interface RecurringLedgerRowProps {
  item: RecurringListItem;
  category: Category | null;
  account: Account | undefined;
  todayKey: string;
  hideBalances: boolean;
  isCollapsing: boolean;
  isConfirmed: boolean;
  isDisabled: boolean;
  showDivider: boolean;
  reducedMotion: boolean;
  onSelectItem: (item: RecurringListItem) => void;
  onConfirmItem: (item: RecurringListItem) => void;
}

const RecurringLedgerRow = React.memo(function RecurringLedgerRow({
  item,
  category,
  account,
  todayKey,
  hideBalances,
  isCollapsing,
  isConfirmed,
  isDisabled,
  showDivider,
  reducedMotion,
  onSelectItem,
  onConfirmItem,
}: RecurringLedgerRowProps) {
  const { colors } = useTheme();
  const { rule, dueDate, isOverdue } = item;
  const countdown = formatDueCountdown(dueDate, todayKey);
  const freqShort = formatFrequencyShort(rule.frequency, rule.customIntervalDays);

  const handlePressRow = useCallback(() => {
    haptics.selection();
    onSelectItem(item);
  }, [item, onSelectItem]);

  const handlePressConfirm = useCallback(() => {
    onConfirmItem(item);
  }, [item, onConfirmItem]);

  return (
    <CollapsibleBlock isCollapsing={isCollapsing} reducedMotion={reducedMotion}>
      <Pressable
        onPress={handlePressRow}
        accessibilityRole="button"
        accessibilityLabel={`${rule.title}, options`}
        style={({ pressed }) => [
          styles.ledgerRow,
          pressed && { backgroundColor: colors.surfacePressed },
        ]}
      >
        <SubscriptionBrandBadge
          title={rule.title}
          isSubscription={rule.isSubscription}
          fallbackIcon={category?.icon ?? 'repeat'}
          fallbackColor={category?.color}
          size={42}
        />

        <View style={styles.ruleCopy}>
          <View style={styles.titleLine}>
            <Text
              style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600', flexShrink: 1 }]}
              numberOfLines={1}
            >
              {rule.title}
            </Text>
          </View>
          <Text
            style={[
              TYPOGRAPHY.caption,
              { color: isOverdue ? colors.warning : colors.textSecondary },
            ]}
            numberOfLines={1}
          >
            {rule.isPaused
              ? `${freqShort}${account ? `, ${account.name}` : ''}`
              : `${countdown.label}, ${freqShort}${account ? `, ${account.name}` : ''}`}
          </Text>
        </View>

        <View style={styles.rowRightCol}>
          <Text
            style={[
              TYPOGRAPHY.amountMd,
              TABULAR_NUMS,
              {
                color:
                  rule.type === 'income'
                    ? colors.income
                    : rule.type === 'transfer'
                      ? colors.transfer
                      : colors.textPrimary,
              },
            ]}
          >
            {formatMoney(
              rule.type === 'expense' ? -rule.amountMinor : rule.amountMinor,
              rule.currencyCode,
              { showSign: rule.type === 'income', masked: hideBalances },
            )}
          </Text>
          {!rule.isPaused ? (
            <View style={styles.inlineConfirmWrap}>
              <ConfirmRuleButton
                title={rule.title}
                isOverdue={isOverdue}
                isConfirmed={isConfirmed}
                disabled={isDisabled}
                onPress={handlePressConfirm}
              />
            </View>
          ) : (
            <ChevronRight size={16} color={colors.textTertiary} />
          )}
        </View>
      </Pressable>
      {showDivider ? <Divider inset={70} /> : null}
    </CollapsibleBlock>
  );
});

export default function RecurringScreen() {
  const { widgetAction } = useLocalSearchParams<{ widgetAction?: string }>();
  const { colors, reducedMotion } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const desktopContentStyle = useDesktopContentStyle();
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const recurringOccurrences = useFinanceStore((s) => s.recurringOccurrences);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const updateRecurringRule = useFinanceStore((s) => s.updateRecurringRule);
  const confirmRecurringOccurrence = useFinanceStore((s) => s.confirmRecurringOccurrence);
  const skipRecurringOccurrence = useFinanceStore((s) => s.skipRecurringOccurrence);

  const [tab, setTab] = useState<'active' | 'paused'>('active');
  const [busyItemKey, setBusyItemKey] = useState<string | null>(null);
  const [confirmedItemKey, setConfirmedItemKey] = useState<string | null>(null);
  const [collapsingItemKey, setCollapsingItemKey] = useState<string | null>(null);

  const [pagerWidth, setPagerWidth] = useState(windowWidth);
  const pagerWidthSV = useSharedValue(windowWidth);
  const pagerProgress = useSharedValue(0);
  const dragStartProgress = useSharedValue(0);

  useEffect(() => {
    pagerWidthSV.set(pagerWidth);
  }, [pagerWidth, pagerWidthSV]);

  useEffect(() => {
    const target = tab === 'paused' ? 1 : 0;
    if (reducedMotion) {
      pagerProgress.set(target);
    } else {
      pagerProgress.set(withSpring(target, PAGER_SPRING));
    }
  }, [pagerProgress, reducedMotion, tab]);

  const commitTab = useCallback((next: 'active' | 'paused') => {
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
          scheduleOnRN(commitTab, targetIdx === 1 ? 'paused' : 'active');
        })
        .onFinalize((_, success) => {
          'worklet';
          if (success) return;
          const snapIdx = Math.max(0, Math.min(1, Math.round(pagerProgress.value)));
          pagerProgress.set(reducedMotion ? snapIdx : withSpring(snapIdx, PAGER_SPRING));
          scheduleOnRN(commitTab, snapIdx === 1 ? 'paused' : 'active');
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

  const pausedPaneStyle = useAnimatedStyle(() => {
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

  // Modal targets (all form state lives inside dedicated memoized sheet components)
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const modalSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<{ rule: RecurringRule; dueDate: string } | null>(null);
  const [actionTarget, setActionTarget] = useState<RecurringListItem | null>(null);

  useEffect(() => {
    return () => {
      if (modalSwapTimerRef.current) clearTimeout(modalSwapTimerRef.current);
    };
  }, []);

  const scheduleAfterActionSheetClose = useCallback(
    (openNext: () => void) => {
      if (modalSwapTimerRef.current) clearTimeout(modalSwapTimerRef.current);
      setActionTarget(null);
      const delay = Platform.OS === 'ios' ? (reducedMotion ? 50 : 280) : 0;
      if (delay === 0) {
        openNext();
      } else {
        modalSwapTimerRef.current = setTimeout(() => {
          modalSwapTimerRef.current = null;
          openNext();
        }, delay);
      }
    },
    [reducedMotion],
  );

  const todayKey = toDateKey(new Date());

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const { activeItems, pausedItems } = useMemo(() => {
    const handledByRule = new Map<string, Set<string>>();
    for (const occ of recurringOccurrences) {
      if (occ.status !== 'confirmed' && occ.status !== 'skipped') continue;
      let set = handledByRule.get(occ.recurringId);
      if (!set) {
        set = new Set<string>();
        handledByRule.set(occ.recurringId, set);
      }
      set.add(occ.dueDate);
    }

    const activeList: RecurringListItem[] = [];
    const pausedList: RecurringListItem[] = [];

    for (const rule of recurringRules) {
      if (rule.deletedAt) continue;
      if (rule.isPaused) {
        pausedList.push({
          key: `${rule.id}:${rule.nextDueDate}`,
          rule,
          dueDate: rule.nextDueDate,
          isOverdue: false,
        });
        continue;
      }

      const handled = handledByRule.get(rule.id);

      let cursor = rule.nextDueDate;
      let addedForRule = 0;
      let guard = 0;

      // Expand every unpaid occurrence due up to today so all unpaid bills appear in the list.
      while (cursor <= todayKey && (!rule.endDate || cursor <= rule.endDate) && guard < 60) {
        if (!handled?.has(cursor)) {
          activeList.push({
            key: `${rule.id}:${cursor}`,
            rule,
            dueDate: cursor,
            isOverdue: true,
          });
          addedForRule += 1;
        }
        const next = advanceRecurrenceDate(cursor, rule.frequency, rule.customIntervalDays);
        if (next <= cursor) break;
        cursor = next;
        guard += 1;
      }

      // If no past/today unpaid occurrences exist for this rule, still show its next upcoming occurrence.
      if (addedForRule === 0 && (!rule.endDate || cursor <= rule.endDate)) {
        let upcoming = cursor;
        let upcomingGuard = 0;
        while (handled?.has(upcoming) && upcomingGuard < 60) {
          const next = advanceRecurrenceDate(upcoming, rule.frequency, rule.customIntervalDays);
          if (next <= upcoming) break;
          upcoming = next;
          upcomingGuard += 1;
        }
        if (!rule.endDate || upcoming <= rule.endDate) {
          activeList.push({
            key: `${rule.id}:${upcoming}`,
            rule,
            dueDate: upcoming,
            isOverdue: upcoming <= todayKey,
          });
        }
      }
    }

    const sortItems = (list: RecurringListItem[]) =>
      list.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.rule.title.localeCompare(b.rule.title));

    return {
      activeItems: sortItems(activeList),
      pausedItems: sortItems(pausedList),
    };
  }, [recurringRules, recurringOccurrences, todayKey]);

  const activeSections = useMemo(() => {
    const due: RecurringListItem[] = [];
    const week: RecurringListItem[] = [];
    const later: RecurringListItem[] = [];
    for (const item of activeItems) {
      if (item.isOverdue) {
        due.push(item);
      } else if (daysUntilDateKey(item.dueDate, todayKey) <= 7) {
        week.push(item);
      } else {
        later.push(item);
      }
    }
    return [
      { key: 'due', title: 'Needs attention', accent: true, items: due },
      { key: 'week', title: 'Due this week', accent: false, items: week },
      { key: 'later', title: 'Upcoming', accent: false, items: later },
    ].filter((section) => section.items.length > 0);
  }, [activeItems, todayKey]);

  const pausedSections = useMemo(
    () => (pausedItems.length > 0 ? [{ key: 'paused', title: 'Paused', accent: false, items: pausedItems }] : []),
    [pausedItems],
  );

  const tabOptions = useMemo(
    () => [
      { value: 'active' as const, label: `Active (${activeItems.length})` },
      { value: 'paused' as const, label: `Paused (${pausedItems.length})` },
    ],
    [activeItems.length, pausedItems.length],
  );

  const overdueCount = useMemo(
    () => activeItems.reduce((acc, item) => acc + (item.isOverdue ? 1 : 0), 0),
    [activeItems],
  );

  const subscriptionSummary = useMemo(() => {
    const GROUP_COLORS: Record<string, string> = {
      'AI & Work': '#10A37F',
      Streaming: '#E50914',
      Music: '#8B2CF5',
      'Cloud & Security': '#3693F3',
      'Gaming & Social': '#5865F2',
      Lifestyle: '#F97316',
    };
    const byGroup = new Map<string, { label: string; color: string; monthlyMinor: number }>();
    let monthlyBaseMinor = 0;
    let count = 0;
    for (const rule of recurringRules) {
      if (rule.deletedAt || rule.isPaused || rule.type !== 'expense') continue;
      count += 1;
      const monthlyNative = normalizeRecurringToMonthlyMinor(
        rule.amountMinor,
        rule.frequency,
        rule.customIntervalDays,
      );
      let amountBase = 0;
      if (rule.currencyCode === settings.baseCurrency) {
        amountBase = monthlyNative;
      } else {
        const rate = resolveExchangeRate(rule.currencyCode, settings.baseCurrency, exchangeRates);
        const conv = convertMinorAmount(monthlyNative, rule.currencyCode, settings.baseCurrency, rate?.rate);
        if (conv !== null) amountBase = conv;
      }
      monthlyBaseMinor += amountBase;
      if (amountBase > 0) {
        const brand = matchSubscriptionBrand(rule.title);
        const cat = rule.categoryId ? categoryMap.get(rule.categoryId) : null;
        const label = brand?.group ?? cat?.name ?? (rule.isSubscription ? 'Subscriptions' : 'Other bills');
        const color = (brand?.group ? GROUP_COLORS[brand.group] : null) ?? cat?.color ?? colors.accent;
        const existing = byGroup.get(label);
        if (existing) {
          existing.monthlyMinor += amountBase;
        } else {
          byGroup.set(label, { label, color, monthlyMinor: amountBase });
        }
      }
    }
    const categoryMix = Array.from(byGroup.values())
      .sort((a, b) => b.monthlyMinor - a.monthlyMinor)
      .map((item) => ({
        ...item,
        sharePct: monthlyBaseMinor > 0 ? Math.round((item.monthlyMinor / monthlyBaseMinor) * 100) : 0,
      }));
    return {
      count,
      monthlyBaseMinor,
      yearlyBaseMinor: monthlyBaseMinor * 12,
      categoryMix,
    };
  }, [categoryMap, colors.accent, exchangeRates, recurringRules, settings.baseCurrency]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setSheetOpen(true);
  }, []);

  const openEdit = useCallback((rule: RecurringRule) => {
    setEditing(rule);
    setSheetOpen(true);
  }, []);

  const closeEditorSheet = useCallback(() => {
    setSheetOpen(false);
  }, []);

  const closeRescheduleSheet = useCallback(() => {
    setRescheduleTarget(null);
  }, []);

  useEffect(() => {
    if (widgetAction !== 'new') return;
    const frame = requestAnimationFrame(() => {
      openCreate();
      router.setParams({ widgetAction: undefined });
    });
    return () => cancelAnimationFrame(frame);
  }, [widgetAction, openCreate]);

  const busyItemKeyRef = useRef<string | null>(null);

  const handleConfirm = useCallback(
    async (item: RecurringListItem) => {
      if (busyItemKeyRef.current) return;
      busyItemKeyRef.current = item.key;
      setBusyItemKey(item.key);
      setConfirmedItemKey(item.key);
      try {
        haptics.success();
        const exitDelay = reducedMotion ? 180 : 260;
        const exitDuration = reducedMotion ? 120 : 300;
        await new Promise((resolve) => setTimeout(resolve, exitDelay));
        setCollapsingItemKey(item.key);
        await new Promise((resolve) => setTimeout(resolve, exitDuration + 10));
        await confirmRecurringOccurrence(item.rule.id, item.dueDate);
      } catch (err) {
        haptics.error();
        showAlert('Unable to confirm', err instanceof Error ? err.message : 'Unable to confirm payment.');
      } finally {
        busyItemKeyRef.current = null;
        setCollapsingItemKey(null);
        setConfirmedItemKey(null);
        setBusyItemKey(null);
      }
    },
    [confirmRecurringOccurrence, reducedMotion],
  );

  const handleSkip = useCallback(
    async (item: RecurringListItem) => {
      if (busyItemKeyRef.current) return;
      busyItemKeyRef.current = item.key;
      setBusyItemKey(item.key);
      try {
        haptics.selection();
        const exitDuration = reducedMotion ? 120 : 300;
        setCollapsingItemKey(item.key);
        await new Promise((resolve) => setTimeout(resolve, exitDuration + 10));
        await skipRecurringOccurrence(item.rule.id, item.dueDate);
      } finally {
        busyItemKeyRef.current = null;
        setCollapsingItemKey(null);
        setBusyItemKey(null);
      }
    },
    [reducedMotion, skipRecurringOccurrence],
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Recurring & Subscriptions"
        backFallback="/(tabs)"
        hideBackOnDesktop
        right={<HeaderAddButton label="Add Bill" onPress={openCreate} />}
      />

      {/* Editorial Monthly Commitment Hero + Segmented Tab Bar */}
      <View style={[styles.topPinnedBlock, desktopContentStyle]}>
        <View style={[styles.heroBlock, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Monthly commitment
              </Text>
              <View style={styles.heroAmountRow}>
                <Text style={[TYPOGRAPHY.heroBalance, TABULAR_NUMS, { color: colors.textPrimary, fontSize: 30, lineHeight: 36 }]}>
                  {formatMoney(subscriptionSummary.monthlyBaseMinor, settings.baseCurrency, { masked: settings.hideBalances })}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginBottom: 4 }]}>
                  /mo
                </Text>
              </View>
            </View>
            <View style={styles.heroMetaCol}>
              <Text style={[TYPOGRAPHY.callout, TABULAR_NUMS, { color: colors.textSecondary, fontWeight: '600' }]}>
                {formatMoney(subscriptionSummary.yearlyBaseMinor, settings.baseCurrency, { masked: settings.hideBalances })}/yr
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                {subscriptionSummary.count} {subscriptionSummary.count === 1 ? 'active bill' : 'active bills'}
              </Text>
            </View>
          </View>

          {subscriptionSummary.categoryMix.length >= 2 && subscriptionSummary.monthlyBaseMinor > 0 ? (
            <View style={styles.mixBlock}>
              <View style={[styles.mixBarTrack, { backgroundColor: colors.surfaceSubtle }]}>
                {subscriptionSummary.categoryMix.map((slice) => (
                  <View
                    key={slice.label}
                    style={[
                      styles.mixBarSegment,
                      {
                        flex: slice.monthlyMinor,
                        backgroundColor: slice.color,
                      },
                    ]}
                  />
                ))}
              </View>
              <View style={styles.mixLegend}>
                {subscriptionSummary.categoryMix.slice(0, 4).map((slice) => (
                  <View key={slice.label} style={styles.mixLegendItem}>
                    <View style={[styles.mixDot, { backgroundColor: slice.color }]} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                      {slice.label}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {slice.sharePct}%
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {activeItems.length > 0 ? (() => {
            const nextUp = activeItems[0];
            const countdown = formatDueCountdown(nextUp.dueDate, todayKey);
            return (
              <View style={[styles.heroNextStrip, { borderTopColor: colors.hairline }]}>
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: overdueCount > 0 ? colors.warning : colors.textSecondary, flex: 1 },
                  ]}
                  numberOfLines={1}
                >
                  {overdueCount > 0
                    ? `${overdueCount} ${overdueCount === 1 ? 'payment' : 'payments'} waiting for confirmation`
                    : `Next up: ${nextUp.rule.title} (${countdown.label.toLowerCase()})`}
                </Text>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '600' }]}>
                  {formatMoney(nextUp.rule.amountMinor, nextUp.rule.currencyCode, { masked: settings.hideBalances })}
                </Text>
              </View>
            );
          })() : null}
        </View>

        <SegmentedControl
          options={tabOptions}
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
            {(['active', 'paused'] as const).map((paneTab) => {
              const sections = paneTab === 'active' ? activeSections : pausedSections;
              const paneStyle = paneTab === 'active' ? activePaneStyle : pausedPaneStyle;
              return (
                <Animated.View
                  key={paneTab}
                  style={[styles.pagerPane, { width: pagerWidth }, paneStyle]}
                  pointerEvents={tab === paneTab ? 'auto' : 'none'}
                >
                  <CloudPullToRefresh>
                    {({ scrollProps }) => (
                      <ScrollView
                        style={styles.scroll}
                        contentContainerStyle={[styles.paneContent, desktopContentStyle]}
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled
                        {...scrollProps}
                      >
                        {sections.length === 0 ? (
                          <Card>
                            <EmptyState
                              icon="repeat"
                              title={paneTab === 'paused' ? 'No Paused Payments' : 'No Recurring Payments Yet'}
                              description={
                                paneTab === 'paused'
                                  ? 'Paused subscriptions and bills appear here.'
                                  : 'Track monthly bills, subscriptions, rent, or salary and confirm payments in one tap without duplicates.'
                              }
                              actionLabel={paneTab === 'active' ? 'Add Recurring Payment' : undefined}
                              onAction={paneTab === 'active' ? openCreate : undefined}
                            />
                          </Card>
                        ) : (
                          <View style={styles.sectionsStack}>
                            {sections.map((section) => {
                              const isSectionCollapsing =
                                section.items.length === 1 &&
                                collapsingItemKey === section.items[0].key;
                              return (
                                <CollapsibleBlock
                                  key={section.key}
                                  isCollapsing={isSectionCollapsing}
                                  reducedMotion={reducedMotion}
                                >
                                  <View style={styles.sectionBlock}>
                                    <View style={styles.sectionHeaderRow}>
                                      <Text style={[TYPOGRAPHY.subheadline, { color: section.accent ? colors.warning : colors.textSecondary, fontWeight: '600' }]}>
                                        {section.title}
                                      </Text>
                                      <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                                        {section.items.length}
                                      </Text>
                                    </View>

                                    <Card padding="none" style={styles.ledgerCard}>
                                      {section.items.map((item, index) => (
                                        <RecurringLedgerRow
                                          key={item.key}
                                          item={item}
                                          category={item.rule.categoryId ? (categoryMap.get(item.rule.categoryId) ?? null) : null}
                                          account={accountMap.get(item.rule.accountId)}
                                          todayKey={todayKey}
                                          hideBalances={settings.hideBalances}
                                          isCollapsing={!isSectionCollapsing && collapsingItemKey === item.key}
                                          isConfirmed={confirmedItemKey === item.key}
                                          isDisabled={busyItemKey !== null && busyItemKey !== item.key}
                                          showDivider={index < section.items.length - 1}
                                          reducedMotion={reducedMotion}
                                          onSelectItem={setActionTarget}
                                          onConfirmItem={handleConfirm}
                                        />
                                      ))}
                                    </Card>
                                  </View>
                                </CollapsibleBlock>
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

      {/* Add / Edit Rule + Service Catalog BottomSheet (isolated form state) */}
      <RecurringRuleEditorSheet
        visible={sheetOpen}
        editing={editing}
        activeAccounts={activeAccounts}
        accountMap={accountMap}
        categories={categories}
        categoryMap={categoryMap}
        baseCurrency={settings.baseCurrency}
        hideBalances={settings.hideBalances}
        lastUsedAccountId={settings.lastUsedAccountId}
        todayKey={todayKey}
        onClose={closeEditorSheet}
      />

      {/* Rule Quick Actions Sheet */}
      <BottomSheet
        visible={actionTarget !== null}
        onClose={() => setActionTarget(null)}
        title={actionTarget?.rule.title ?? 'Recurring payment'}
        subtitle={
          actionTarget
            ? `${formatFrequencyShort(actionTarget.rule.frequency, actionTarget.rule.customIntervalDays)}, ${formatShortDate(actionTarget.dueDate)}, ${formatMoney(actionTarget.rule.amountMinor, actionTarget.rule.currencyCode, { masked: settings.hideBalances })}`
            : undefined
        }
      >
        {actionTarget ? (
          <View style={styles.actionSheetList}>
            {!actionTarget.rule.isPaused ? (
              <>
                <Pressable
                  onPress={() => {
                    const target = actionTarget;
                    setActionTarget(null);
                    void handleConfirm(target);
                  }}
                  style={({ pressed }) => [
                    styles.actionSheetRow,
                    pressed && { backgroundColor: colors.surfacePressed },
                  ]}
                >
                  <View style={[styles.actionIconWrap, { backgroundColor: colors.accentSoft }]}>
                    <Check size={17} color={colors.accent} strokeWidth={2.4} />
                  </View>
                  <View style={styles.ruleCopy}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}>
                      Confirm payment
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Log transaction and advance to next cycle
                    </Text>
                  </View>
                </Pressable>
                <Divider inset={56} />
                <Pressable
                  onPress={() => {
                    const target = actionTarget;
                    setActionTarget(null);
                    void handleSkip(target);
                  }}
                  style={({ pressed }) => [
                    styles.actionSheetRow,
                    pressed && { backgroundColor: colors.surfacePressed },
                  ]}
                >
                  <View style={[styles.actionIconWrap, { backgroundColor: colors.surfaceSubtle }]}>
                    <SkipForward size={17} color={colors.textSecondary} strokeWidth={2} />
                  </View>
                  <View style={styles.ruleCopy}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                      Skip this payment
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Move to the next due date without recording a transaction
                    </Text>
                  </View>
                </Pressable>
                <Divider inset={56} />
                <Pressable
                  onPress={() => {
                    const target = actionTarget;
                    scheduleAfterActionSheetClose(() => {
                      setRescheduleTarget({ rule: target.rule, dueDate: target.dueDate });
                    });
                  }}
                  style={({ pressed }) => [
                    styles.actionSheetRow,
                    pressed && { backgroundColor: colors.surfacePressed },
                  ]}
                >
                  <View style={[styles.actionIconWrap, { backgroundColor: colors.surfaceSubtle }]}>
                    <CalendarClock size={17} color={colors.textSecondary} strokeWidth={2} />
                  </View>
                  <View style={styles.ruleCopy}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                      Reschedule due date
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Pick a different date for this billing cycle
                    </Text>
                  </View>
                </Pressable>
                <Divider inset={56} />
              </>
            ) : null}

            <Pressable
              onPress={() => {
                const target = actionTarget;
                setActionTarget(null);
                haptics.selection();
                void updateRecurringRule(target.rule.id, { isPaused: !target.rule.isPaused });
              }}
              style={({ pressed }) => [
                styles.actionSheetRow,
                pressed && { backgroundColor: colors.surfacePressed },
              ]}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: colors.surfaceSubtle }]}>
                {actionTarget.rule.isPaused ? (
                  <Play size={17} color={colors.accent} strokeWidth={2} />
                ) : (
                  <Pause size={17} color={colors.textSecondary} strokeWidth={2} />
                )}
              </View>
              <View style={styles.ruleCopy}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  {actionTarget.rule.isPaused ? 'Resume payment' : 'Pause payment'}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  {actionTarget.rule.isPaused ? 'Restore reminders and upcoming tracking' : 'Temporarily stop reminders without deleting'}
                </Text>
              </View>
            </Pressable>

            <Divider inset={56} />

            <Pressable
              onPress={() => {
                const target = actionTarget;
                scheduleAfterActionSheetClose(() => openEdit(target.rule));
              }}
              style={({ pressed }) => [
                styles.actionSheetRow,
                pressed && { backgroundColor: colors.surfacePressed },
              ]}
            >
              <View style={[styles.actionIconWrap, { backgroundColor: colors.surfaceSubtle }]}>
                <Pencil size={17} color={colors.textSecondary} strokeWidth={2} />
              </View>
              <View style={styles.ruleCopy}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  Edit details
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Change amount, account, category, or schedule
                </Text>
              </View>
            </Pressable>
          </View>
        ) : null}
      </BottomSheet>

      {/* Reschedule Sheet (isolated state) */}
      <ReschedulePaymentSheet
        target={rescheduleTarget}
        onClose={closeRescheduleSheet}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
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
  ruleCopy: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  heroBlock: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    marginTop: 2,
  },
  heroMetaCol: {
    alignItems: 'flex-end',
    gap: 2,
    paddingBottom: 3,
  },
  heroNextStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  mixBlock: {
    gap: 8,
    paddingTop: 2,
  },
  mixBarTrack: {
    height: 6,
    borderRadius: 3,
    flexDirection: 'row',
    overflow: 'hidden',
    gap: 2,
  },
  mixBarSegment: {
    height: '100%',
    borderRadius: 3,
  },
  mixLegend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 4,
  },
  mixLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  mixDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  sectionsStack: {
    gap: SPACING.lg,
  },
  sectionBlock: {
    gap: SPACING.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  ledgerCard: {
    overflow: 'hidden',
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    gap: SPACING.sm,
  },
  rowRightCol: {
    alignItems: 'flex-end',
    gap: 6,
    flexShrink: 0,
  },
  inlineConfirmWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionSheetList: {
    paddingBottom: SPACING.sm,
  },
  actionSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: RADII.md,
  },
  actionIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmWrap: {},
  confirmBtn: {
    minWidth: 96,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  confirmBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
});
