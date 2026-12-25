import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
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
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { CategorySelectField } from '@/components/CategoryPicker';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CalendarClock,
  Check,
  Pause,
  Pencil,
  Play,
  SkipForward,
  Trash2,
} from 'lucide-react-native';
import { MOTION, RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { RecurrenceFrequency, RecurringRule } from '@/types/domain';
import {
  AccentSwitch,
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
import {
  convertMinorAmount,
  formatMoney,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import { advanceRecurrenceDate, toDateKey } from '@/utils/date';
import { normalizeRecurringToMonthlyMinor } from '@/services/insights/engine';
import { haptics } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';

const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

const FREQUENCY_OPTIONS: readonly { value: RecurrenceFrequency; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Biweekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom_days', label: 'Custom Days' },
];

function MinimalSpinner({ color }: { color: string }) {
  const rotation = useSharedValue(0);

  useEffect(() => {
    rotation.set(
      withRepeat(
        withTiming(360, { duration: 700, easing: Easing.linear }),
        -1,
        false,
      ),
    );
  }, [rotation]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View
      style={[
        styles.minimalSpinner,
        {
          borderColor: 'transparent',
          borderTopColor: color,
          borderRightColor: color,
        },
        animStyle,
      ]}
    />
  );
}

function CollapsibleRuleRow({
  isCollapsing,
  isLast,
  reducedMotion,
  children,
}: {
  isCollapsing: boolean;
  isLast: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const [naturalHeight, setNaturalHeight] = useState<number | null>(null);
  const heightSV = useSharedValue(0);
  const marginBottomSV = useSharedValue(isLast ? 0 : SPACING.md);
  const opacitySV = useSharedValue(1);
  const scaleSV = useSharedValue(1);

  useEffect(() => {
    if (!isCollapsing) {
      marginBottomSV.set(isLast ? 0 : SPACING.md);
    }
  }, [isLast, isCollapsing, marginBottomSV]);

  useEffect(() => {
    if (isCollapsing) {
      if (reducedMotion) {
        heightSV.set(0);
        marginBottomSV.set(0);
        opacitySV.set(0);
      } else {
        opacitySV.set(withTiming(0, { duration: 150, easing: Easing.out(Easing.quad) }));
        scaleSV.set(withTiming(0.97, { duration: 180, easing: Easing.out(Easing.quad) }));
        heightSV.set(withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }));
        marginBottomSV.set(withTiming(0, { duration: 260, easing: Easing.out(Easing.cubic) }));
      }
    } else {
      opacitySV.set(1);
      scaleSV.set(1);
      if (naturalHeight !== null) {
        heightSV.set(naturalHeight);
      }
      marginBottomSV.set(isLast ? 0 : SPACING.md);
    }
  }, [isCollapsing, reducedMotion, naturalHeight, isLast, heightSV, marginBottomSV, opacitySV, scaleSV]);

  const outerStyle = useAnimatedStyle(() => {
    if (naturalHeight === null) {
      return {
        marginBottom: marginBottomSV.value,
      };
    }
    return {
      height: heightSV.value,
      marginBottom: marginBottomSV.value,
      overflow: 'hidden' as const,
    };
  }, [naturalHeight]);

  const innerStyle = useAnimatedStyle(() => ({
    opacity: opacitySV.value,
    transform: [{ scale: scaleSV.value }],
  }));

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(200)}
      style={outerStyle}
    >
      <Animated.View
        style={innerStyle}
        onLayout={(e) => {
          if (!isCollapsing) {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 0 && h !== naturalHeight) {
              setNaturalHeight(h);
              heightSV.set(h);
            }
          }
        }}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

interface ConfirmRuleButtonProps {
  title: string;
  isOverdue: boolean;
  isBusy: boolean;
  onPress: () => void;
}

function ConfirmRuleButton({
  title,
  isOverdue,
  isBusy,
  onPress,
}: ConfirmRuleButtonProps) {
  const { colors, reducedMotion } = useTheme();
  const scale = useSharedValue(1);

  const btnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const fgColor = colors.onAccent;

  return (
    <Animated.View style={[styles.confirmWrap, btnAnimStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          if (!isBusy && !reducedMotion) {
            scale.set(withSpring(0.97, MOTION.springSnappy));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, MOTION.springSnappy));
          }
        }}
        disabled={isBusy}
        accessibilityRole="button"
        accessibilityLabel={`Confirm ${title}`}
        style={({ pressed, hovered }) => [
          styles.confirmBtn,
          {
            backgroundColor: (pressed || hovered) && !isBusy ? colors.accentPressed : colors.accent,
            borderColor: (pressed || hovered) && !isBusy ? colors.accentPressed : colors.accent,
            opacity: isBusy ? 0.65 : pressed ? 0.88 : 1,
          },
        ]}
      >
        {isBusy ? (
          <MinimalSpinner color={fgColor} />
        ) : (
          <>
            <View
              style={[
                styles.confirmIconWrap,
                {
                  backgroundColor: colors.isDark
                    ? 'rgba(0, 0, 0, 0.16)'
                    : 'rgba(255, 255, 255, 0.22)',
                },
              ]}
            >
              <Check size={11} color={fgColor} strokeWidth={2.8} />
            </View>
            <Text
              style={[
                TYPOGRAPHY.subheadline,
                {
                  color: fgColor,
                  fontWeight: '700',
                },
              ]}
            >
              {isOverdue ? 'Confirm Due' : 'Confirm'}
            </Text>
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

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
  const addRecurringRule = useFinanceStore((s) => s.addRecurringRule);
  const updateRecurringRule = useFinanceStore((s) => s.updateRecurringRule);
  const deleteRecurringRule = useFinanceStore((s) => s.deleteRecurringRule);
  const confirmRecurringOccurrence = useFinanceStore((s) => s.confirmRecurringOccurrence);
  const skipRecurringOccurrence = useFinanceStore((s) => s.skipRecurringOccurrence);
  const rescheduleRecurringOccurrence = useFinanceStore((s) => s.rescheduleRecurringOccurrence);

  const [tab, setTab] = useState<'active' | 'paused'>('active');
  const [busyItemKey, setBusyItemKey] = useState<string | null>(null);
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

  // Add / Edit Rule sheet
  const amountRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const customDaysRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const reminderDaysRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notesRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRule | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [accountId, setAccountId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('monthly');
  const [customDays, setCustomDays] = useState('30');
  const [startDate, setStartDate] = useState(toDateKey(new Date()));
  const [endDate, setEndDate] = useState('');
  const [reminderDays, setReminderDays] = useState('2');
  const [isSubscription, setIsSubscription] = useState(true);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reschedule sheet
  const [rescheduleTarget, setRescheduleTarget] = useState<{ rule: RecurringRule; dueDate: string } | null>(null);
  const [newDueDate, setNewDueDate] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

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

    const activeList: { key: string; rule: RecurringRule; dueDate: string; isOverdue: boolean }[] = [];
    const pausedList: { key: string; rule: RecurringRule; dueDate: string; isOverdue: boolean }[] = [];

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

    const sortItems = (
      list: { key: string; rule: RecurringRule; dueDate: string; isOverdue: boolean }[],
    ) => list.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.rule.title.localeCompare(b.rule.title));

    return {
      activeItems: sortItems(activeList),
      pausedItems: sortItems(pausedList),
    };
  }, [recurringRules, recurringOccurrences, todayKey]);

  const subscriptionSummary = useMemo(() => {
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
      if (rule.currencyCode === settings.baseCurrency) {
        monthlyBaseMinor += monthlyNative;
      } else {
        const rate = resolveExchangeRate(rule.currencyCode, settings.baseCurrency, exchangeRates);
        const conv = convertMinorAmount(monthlyNative, rule.currencyCode, settings.baseCurrency, rate?.rate);
        if (conv !== null) monthlyBaseMinor += conv;
      }
    }
    return {
      count,
      monthlyBaseMinor,
      yearlyBaseMinor: monthlyBaseMinor * 12,
    };
  }, [exchangeRates, recurringRules, settings.baseCurrency]);

  const openCreate = useCallback(() => {
    setEditing(null);
    setTitle('');
    setType('expense');
    setAmountInput('');
    setAccountId(settings.lastUsedAccountId ?? activeAccounts[0]?.id ?? '');
    setToAccountId(activeAccounts[1]?.id ?? null);
    setCategoryId(categories.find((c) => !c.deletedAt && c.id === 'cat_subscriptions')?.id ?? null);
    setFrequency('monthly');
    setCustomDays('30');
    setStartDate(toDateKey(new Date()));
    setEndDate('');
    setReminderDays('2');
    setIsSubscription(true);
    setNotes('');
    setFormError(null);
    setSheetOpen(true);
  }, [activeAccounts, categories, settings.lastUsedAccountId]);

  useEffect(() => {
    if (widgetAction !== 'new') return;
    const frame = requestAnimationFrame(() => {
      openCreate();
      router.setParams({ widgetAction: undefined });
    });
    return () => cancelAnimationFrame(frame);
  }, [widgetAction, openCreate]);

  const openEdit = (rule: RecurringRule) => {
    setEditing(rule);
    setTitle(rule.title);
    setType(rule.type);
    const digits = rule.currencyCode === 'LBP' || rule.currencyCode === 'JPY' ? 0 : 2;
    setAmountInput(String(rule.amountMinor / 10 ** digits));
    setAccountId(rule.accountId);
    setToAccountId(rule.toAccountId);
    setCategoryId(rule.categoryId);
    setFrequency(rule.frequency);
    setCustomDays(String(rule.customIntervalDays ?? 30));
    setStartDate(rule.startDate);
    setEndDate(rule.endDate ?? '');
    setReminderDays(String(rule.reminderDaysBefore));
    setIsSubscription(rule.isSubscription);
    setNotes(rule.notes ?? '');
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      setFormError('Enter a title for this recurring entry.');
      return;
    }
    const account = accountMap.get(accountId);
    if (!account) {
      setFormError('Create or select an account first.');
      return;
    }
    const minor = parseAmountToMinor(amountInput, account.currencyCode);
    if (!minor || minor <= 0) {
      setFormError('Enter a valid positive amount.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())) {
      setFormError('Start date must use YYYY-MM-DD format.');
      return;
    }
    const cleanEnd = endDate.trim() || null;
    if (cleanEnd && !/^\d{4}-\d{2}-\d{2}$/.test(cleanEnd)) {
      setFormError('End date must use YYYY-MM-DD format.');
      return;
    }
    const remDays = Math.max(0, Math.min(30, Number.parseInt(reminderDays, 10) || 0));
    const interval = frequency === 'custom_days' ? Math.max(1, Number.parseInt(customDays, 10) || 30) : null;

    setSaving(true);
    try {
      if (editing) {
        await updateRecurringRule(editing.id, {
          title: trimmed,
          type,
          amountMinor: minor,
          currencyCode: account.currencyCode,
          accountId: account.id,
          toAccountId: type === 'transfer' ? toAccountId : null,
          categoryId: type === 'transfer' ? null : categoryId,
          frequency,
          customIntervalDays: interval,
          startDate: startDate.trim(),
          endDate: cleanEnd,
          reminderDaysBefore: remDays,
          isSubscription: type === 'expense' ? isSubscription : false,
          notes: notes.trim() || null,
        });
      } else {
        await addRecurringRule({
          title: trimmed,
          type,
          amountMinor: minor,
          currencyCode: account.currencyCode,
          accountId: account.id,
          toAccountId: type === 'transfer' ? toAccountId : null,
          categoryId: type === 'transfer' ? null : categoryId,
          frequency,
          customIntervalDays: interval,
          startDate: startDate.trim(),
          endDate: cleanEnd,
          reminderDaysBefore: remDays,
          isSubscription: type === 'expense' ? isSubscription : false,
          notes: notes.trim() || null,
        });
      }
      haptics.success();
      setSheetOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async (item: { key: string; rule: RecurringRule; dueDate: string }) => {
    setBusyItemKey(item.key);
    try {
      haptics.success();
      if (!reducedMotion) {
        setCollapsingItemKey(item.key);
        await new Promise((resolve) => setTimeout(resolve, 280));
      }
      await confirmRecurringOccurrence(item.rule.id, item.dueDate);
    } catch (err) {
      haptics.error();
      showAlert('Unable to confirm', err instanceof Error ? err.message : 'Unable to confirm occurrence.');
    } finally {
      setCollapsingItemKey(null);
      setBusyItemKey(null);
    }
  };

  const handleSkip = async (item: { key: string; rule: RecurringRule; dueDate: string }) => {
    setBusyItemKey(item.key);
    try {
      haptics.selection();
      if (!reducedMotion) {
        setCollapsingItemKey(item.key);
        await new Promise((resolve) => setTimeout(resolve, 280));
      }
      await skipRecurringOccurrence(item.rule.id, item.dueDate);
    } finally {
      setCollapsingItemKey(null);
      setBusyItemKey(null);
    }
  };

  const handleRescheduleSubmit = async () => {
    if (!rescheduleTarget) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDueDate.trim())) {
      setRescheduleError('Enter a valid date in YYYY-MM-DD format.');
      return;
    }
    const targetKey = `${rescheduleTarget.rule.id}:${rescheduleTarget.dueDate}`;
    setBusyItemKey(targetKey);
    try {
      await rescheduleRecurringOccurrence(
        rescheduleTarget.rule.id,
        rescheduleTarget.dueDate,
        newDueDate.trim(),
      );
      haptics.success();
      setRescheduleTarget(null);
    } finally {
      setBusyItemKey(null);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Recurring & Subscriptions"
        backFallback="/(tabs)"
        hideBackOnDesktop
        right={<HeaderAddButton label="Add Rule" onPress={openCreate} />}
      />

      {/* Pinned Summary & Segmented Tab Bar */}
      <View style={[styles.topPinnedBlock, desktopContentStyle]}>
        <Card elevated style={styles.summaryCard}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            Recurring Outflow Estimate ({subscriptionSummary.count} active)
          </Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Estimated Monthly</Text>
              <Text style={[TYPOGRAPHY.amountLg, { color: colors.textPrimary, marginTop: 2 }]}>
                {formatMoney(subscriptionSummary.monthlyBaseMinor, settings.baseCurrency, { masked: settings.hideBalances })}
              </Text>
            </View>
            <View style={[styles.vDivider, { backgroundColor: colors.hairline }]} />
            <View style={styles.summaryCol}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Estimated Yearly</Text>
              <Text style={[TYPOGRAPHY.amountLg, { color: colors.textPrimary, marginTop: 2 }]}>
                {formatMoney(subscriptionSummary.yearlyBaseMinor, settings.baseCurrency, { masked: settings.hideBalances })}
              </Text>
            </View>
          </View>
        </Card>

        <SegmentedControl
          options={[
            { value: 'active', label: 'Upcoming & Active' },
            { value: 'paused', label: 'Paused' },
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
            {(['active', 'paused'] as const).map((paneTab) => {
              const items = paneTab === 'active' ? activeItems : pausedItems;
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
                        {items.length === 0 ? (
                          <Card>
                            <EmptyState
                              icon="repeat"
                              title={paneTab === 'paused' ? 'No Paused Rules' : 'No Recurring Items Yet'}
                              description={
                                paneTab === 'paused'
                                  ? 'Paused subscriptions and bills appear here.'
                                  : 'Track monthly bills, subscriptions, rent, or salary and confirm payments in one tap without duplicates.'
                              }
                              actionLabel={paneTab === 'active' ? 'Add Recurring Rule' : undefined}
                              onAction={paneTab === 'active' ? openCreate : undefined}
                            />
                          </Card>
                        ) : (
                          <View style={styles.rulesList}>
                            {items.map((item, index) => {
                              const { rule, dueDate, isOverdue } = item;
                              const cat = rule.categoryId ? categoryMap.get(rule.categoryId) : null;
                              const acc = accountMap.get(rule.accountId);
                              const isBusy = busyItemKey === item.key;

                              return (
                                <CollapsibleRuleRow
                                  key={item.key}
                                  isCollapsing={collapsingItemKey === item.key}
                                  isLast={index === items.length - 1}
                                  reducedMotion={reducedMotion}
                                >
                                  <Card style={styles.ruleCard}>
                                    <View style={styles.ruleHeader}>
                                      <IconBadge
                                        name={cat?.icon ?? 'repeat'}
                                        size={40}
                                        color={cat?.color ?? colors.accent}
                                        backgroundColor={cat?.color ? `${cat.color}1E` : colors.accentSoft}
                                      />
                                      <View style={styles.ruleCopy}>
                                        <View style={styles.titleLine}>
                                          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                                            {rule.title}
                                          </Text>
                                          {rule.isSubscription ? <Badge label="Sub" tone="accent" /> : null}
                                          {isOverdue ? <Badge label="Due" tone="warning" /> : null}
                                        </View>
                                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                          {acc?.name ?? 'Account'}, {rule.frequency.replace('_', ' ')}, {isOverdue ? 'Due' : 'Next'} {dueDate}
                                        </Text>
                                      </View>
                                      <View style={styles.amountCol}>
                                        <Text
                                          style={[
                                            TYPOGRAPHY.amountMd,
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
                                            { showSign: rule.type === 'income', masked: settings.hideBalances },
                                          )}
                                        </Text>
                                      </View>
                                    </View>

                                    <View style={styles.actionsBar}>
                                      {!rule.isPaused ? (
                                        <>
                                          <ConfirmRuleButton
                                            title={rule.title}
                                            isOverdue={isOverdue}
                                            isBusy={isBusy}
                                            onPress={() => handleConfirm(item)}
                                          />
                                          <Pressable
                                            onPress={() => handleSkip(item)}
                                            disabled={isBusy}
                                            accessibilityRole="button"
                                            accessibilityLabel={`Skip ${rule.title}`}
                                            style={({ pressed }) => [
                                              styles.iconPill,
                                              {
                                                backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                                                borderColor: colors.border,
                                              },
                                            ]}
                                          >
                                            <SkipForward size={15} color={colors.textSecondary} />
                                          </Pressable>
                                          <Pressable
                                            onPress={() => {
                                              setRescheduleTarget({ rule, dueDate });
                                              setNewDueDate(dueDate);
                                              setRescheduleError(null);
                                            }}
                                            disabled={isBusy}
                                            accessibilityRole="button"
                                            accessibilityLabel={`Reschedule ${rule.title}`}
                                            style={({ pressed }) => [
                                              styles.iconPill,
                                              {
                                                backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                                                borderColor: colors.border,
                                              },
                                            ]}
                                          >
                                            <CalendarClock size={15} color={colors.textSecondary} />
                                          </Pressable>
                                        </>
                                      ) : null}

                                      <Pressable
                                        onPress={() => {
                                          haptics.selection();
                                          updateRecurringRule(rule.id, { isPaused: !rule.isPaused });
                                        }}
                                        accessibilityRole="button"
                                        accessibilityLabel={rule.isPaused ? `Resume ${rule.title}` : `Pause ${rule.title}`}
                                        style={({ pressed }) => [
                                          styles.iconPill,
                                          {
                                            backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                                            borderColor: colors.border,
                                          },
                                        ]}
                                      >
                                        {rule.isPaused ? (
                                          <Play size={15} color={colors.accent} />
                                        ) : (
                                          <Pause size={15} color={colors.textSecondary} />
                                        )}
                                      </Pressable>
                                      <Pressable
                                        onPress={() => openEdit(rule)}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Edit ${rule.title}`}
                                        style={({ pressed }) => [
                                          styles.iconPill,
                                          {
                                            backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                                            borderColor: colors.border,
                                          },
                                        ]}
                                      >
                                        <Pencil size={15} color={colors.textSecondary} />
                                      </Pressable>
                                    </View>
                                  </Card>
                                </CollapsibleRuleRow>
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

      {/* Add / Edit Rule BottomSheet */}
      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit Recurring Rule' : 'New Recurring Rule'}
        subtitle={
          editing
            ? 'Update amount, schedule, or account details'
            : 'Track recurring bills, subscriptions, or income'
        }
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save Changes' : 'Create Rule'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
              <View style={[styles.dangerFooterWrap, { borderTopColor: colors.hairline }]}>
                <Button
                  title="Delete Rule"
                  variant="danger"
                  size="sm"
                  leftElement={<Trash2 size={14} color={colors.expense} />}
                  onPress={async () => {
                    const ruleId = editing.id;
                    haptics.warning();
                    setSheetOpen(false);
                    await deleteRecurringRule(ruleId);
                  }}
                  fullWidth
                />
              </View>
            ) : null}
          </View>
        }
      >
        {(() => {
          const selectedAcc = accountMap.get(accountId);
          const previewCurrency = selectedAcc?.currencyCode ?? settings.baseCurrency;
          const previewCat = categoryId ? categoryMap.get(categoryId) : null;
          const parsedMinor = parseAmountToMinor(amountInput, previewCurrency);
          const previewAmountMinor = parsedMinor && parsedMinor > 0 ? parsedMinor : 0;
          const freqLabel =
            frequency === 'custom_days'
              ? `Every ${customDays || '30'}d`
              : (FREQUENCY_OPTIONS.find((opt) => opt.value === frequency)?.label ?? 'Monthly');

          return (
            <View style={styles.sheetFields}>
              {/* Live Rule Preview */}
              <View
                style={[
                  styles.previewCard,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <IconBadge
                  name={previewCat?.icon ?? 'repeat'}
                  size={42}
                  color={previewCat?.color ?? colors.accent}
                  backgroundColor={previewCat?.color ? `${previewCat.color}1E` : colors.accentSoft}
                />
                <View style={styles.previewCopy}>
                  <View style={styles.titleLine}>
                    <Text
                      style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flexShrink: 1 }]}
                      numberOfLines={1}
                    >
                      {title.trim() || 'Untitled Recurring Rule'}
                    </Text>
                    {type === 'expense' && isSubscription ? (
                      <Badge label="Sub" tone="accent" />
                    ) : null}
                  </View>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                    {selectedAcc?.name ?? 'Account'}, {freqLabel}
                    {startDate ? `, ${startDate}` : ''}
                  </Text>
                </View>
                <View style={styles.amountCol}>
                  <Text
                    style={[
                      TYPOGRAPHY.amountMd,
                      {
                        color:
                          type === 'income'
                            ? colors.income
                            : type === 'transfer'
                              ? colors.transfer
                              : colors.textPrimary,
                      },
                    ]}
                  >
                    {previewAmountMinor > 0
                      ? formatMoney(
                          type === 'expense' ? -previewAmountMinor : previewAmountMinor,
                          previewCurrency,
                          { showSign: type === 'income', masked: settings.hideBalances },
                        )
                      : formatMoney(0, previewCurrency, { masked: settings.hideBalances })}
                  </Text>
                </View>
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

              {/* Section 1: Rule Details */}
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
                  Rule Details
                </Text>

                <SegmentedControl
                  options={[
                    { value: 'expense', label: 'Expense' },
                    { value: 'income', label: 'Income' },
                    { value: 'transfer', label: 'Transfer' },
                  ]}
                  value={type}
                  onChange={setType}
                  size="sm"
                />

                <InputField
                  label="Title"
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    setFormError(null);
                  }}
                  placeholder="e.g. Internet, Rent, Salary"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => amountRef.current?.focus()}
                />

                <InputField
                  ref={amountRef}
                  label={`Amount (${previewCurrency})`}
                  value={amountInput}
                  onChangeText={(t) => {
                    setAmountInput(t);
                    setFormError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="45.00"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() =>
                    (frequency === 'custom_days' ? customDaysRef.current : reminderDaysRef.current)?.focus()
                  }
                />
              </View>

              {/* Section 2: Account & Category */}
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
                  {type === 'transfer' ? 'Accounts' : 'Account & Category'}
                </Text>

                <View style={styles.fieldGroup}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    {type === 'transfer' ? 'From Account' : 'Account'}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipRow}
                  >
                    {activeAccounts.map((acc) => {
                      const selected = accountId === acc.id;
                      return (
                        <Pressable
                          key={acc.id}
                          onPress={() => setAccountId(acc.id)}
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
                            {acc.name} ({acc.currencyCode})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                {type === 'transfer' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                      Destination Account
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipRow}
                    >
                      {activeAccounts
                        .filter((a) => a.id !== accountId)
                        .map((acc) => {
                          const selected = toAccountId === acc.id;
                          return (
                            <Pressable
                              key={acc.id}
                              onPress={() => setToAccountId(acc.id)}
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
                  </View>
                ) : (
                  <CategorySelectField
                    label="Category"
                    kind={type === 'income' ? 'income' : 'expense'}
                    selectedId={categoryId}
                    onSelect={setCategoryId}
                  />
                )}
              </View>

              {/* Section 3: Schedule */}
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
                  Schedule
                </Text>

                <View style={styles.fieldGroup}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    Frequency
                  </Text>
                  <View style={styles.wrapRow}>
                    {FREQUENCY_OPTIONS.map((opt) => {
                      const selected = frequency === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => setFrequency(opt.value)}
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
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {frequency === 'custom_days' ? (
                  <InputField
                    ref={customDaysRef}
                    label="Repeat Every (Days)"
                    value={customDays}
                    onChangeText={(t) => setCustomDays(t.replace(/\D/g, '').slice(0, 3))}
                    keyboardType="number-pad"
                    placeholder="30"
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => reminderDaysRef.current?.focus()}
                  />
                ) : null}

                <CalendarDateField
                  label="Start Date"
                  value={startDate}
                  onChange={(d) => {
                    setStartDate(d);
                    if (endDate && d > endDate) setEndDate('');
                    setFormError(null);
                  }}
                  maxToday={false}
                  showShortcuts={false}
                />

                <CalendarDateField
                  label="End Date (Optional)"
                  value={endDate}
                  onChange={(d) => {
                    setEndDate(d);
                    setFormError(null);
                  }}
                  maxToday={false}
                  minDate={startDate}
                  placeholder="No end date"
                  clearable
                  showShortcuts={false}
                />
              </View>

              {/* Section 4: Preferences & Notes */}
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
                  Preferences & Notes
                </Text>

                <InputField
                  ref={reminderDaysRef}
                  label="Remind Days Before"
                  value={reminderDays}
                  onChangeText={(t) => setReminderDays(t.replace(/\D/g, '').slice(0, 2))}
                  keyboardType="number-pad"
                  placeholder="2"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => notesRef.current?.focus()}
                />

                {type === 'expense' ? (
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setIsSubscription((prev) => !prev);
                    }}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: isSubscription }}
                    accessibilityLabel="Mark as Subscription"
                    style={({ pressed }) => [
                      styles.toggleRow,
                      {
                        backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.toggleCopy}>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        Mark as Subscription
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Highlight in subscription cost insights
                      </Text>
                    </View>
                    <AccentSwitch value={isSubscription} interactive={false} />
                  </Pressable>
                ) : null}

                <InputField
                  ref={notesRef}
                  label="Notes (Optional)"
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Billing details or account note"
                  returnKeyType="done"
                />
              </View>
            </View>
          );
        })()}
      </BottomSheet>

      {/* Reschedule Sheet */}
      <BottomSheet
        visible={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Occurrence"
        subtitle={rescheduleTarget ? `Current due date: ${rescheduleTarget.dueDate}` : undefined}
        footer={
          <Button
            title="Update Due Date"
            onPress={handleRescheduleSubmit}
            loading={busyItemKey !== null}
            fullWidth
          />
        }
      >
        <View style={styles.sheetFields}>
          <CalendarDateField
            label="New Due Date"
            value={newDueDate}
            onChange={(d) => {
              setNewDueDate(d);
              setRescheduleError(null);
            }}
            maxToday={false}
            showShortcuts={false}
            defaultOpen
          />
          {rescheduleError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{rescheduleError}</Text>
          ) : null}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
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
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.md },
  rulesList: {},
  minimalSpinner: {
    width: 15,
    height: 15,
    borderRadius: 999,
    borderWidth: 2,
  },
  summaryCard: { gap: SPACING.sm },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  summaryCol: { flex: 1 },
  vDivider: { width: StyleSheet.hairlineWidth, height: 38 },
  ruleCard: { gap: SPACING.sm },
  ruleHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  ruleCopy: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  amountCol: { alignItems: 'flex-end', flexShrink: 0 },
  actionsBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACING.xs },
  confirmWrap: {
    flex: 1,
    minWidth: 118,
  },
  confirmBtn: {
    height: 38,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
  },
  confirmIconWrap: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerStack: { gap: SPACING.sm },
  dangerFooterWrap: {
    paddingTop: SPACING.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
  previewCopy: {
    flex: 1,
    gap: 2,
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
  chipRow: { gap: 8, paddingVertical: 2 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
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
