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
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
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
  ChevronRight,
  Pause,
  Pencil,
  Play,
  SkipForward,
  Trash2,
} from 'lucide-react-native';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { RecurrenceFrequency, RecurringRule } from '@/types/domain';
import {
  AccentSwitch,
  BottomSheet,
  Button,
  CalendarDateField,
  Card,
  CloudPullToRefresh,
  Divider,
  EmptyState,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { matchSubscriptionBrand, SubscriptionBrandBadge } from '@/components/SubscriptionBrandBadge';
import {
  convertMinorAmount,
  formatMoney,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import {
  advanceRecurrenceDate,
  computeInitialNextDueDate,
  daysUntilDateKey,
  formatShortDate,
  toDateKey,
} from '@/utils/date';
import { normalizeRecurringToMonthlyMinor } from '@/services/insights/engine';
import { haptics } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';

const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };
const RECURRING_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

const SERVICE_CATALOG_GROUPS: readonly {
  title: string;
  items: readonly string[];
}[] = [
  {
    title: 'Most used',
    items: ['Netflix', 'Spotify', 'Anghami', 'ChatGPT', 'Shahid', 'YouTube', 'iCloud+', 'Apple Music', 'Gemini'],
  },
  {
    title: 'Streaming & Video',
    items: ['Amazon Prime', 'Disney+', 'Apple TV+', 'HBO / Max', 'OSN+', 'STARZPLAY', 'beIN Sports', 'Crunchyroll', 'Twitch'],
  },
  {
    title: 'Music & Audio',
    items: ['YouTube Music', 'SoundCloud', 'Audible', 'TIDAL'],
  },
  {
    title: 'AI & Productivity',
    items: ['Claude', 'Perplexity', 'Notion', 'GitHub', 'Figma', 'Canva', 'Adobe', 'Microsoft 365', 'Grammarly', 'Zoom', 'Slack', 'Todoist', 'Evernote', 'Vercel', 'Supabase'],
  },
  {
    title: 'Cloud & Security',
    items: ['Google One', 'Dropbox', '1Password', 'Bitwarden', 'NordVPN', 'Proton VPN', 'ExpressVPN'],
  },
  {
    title: 'Gaming, Social & Learning',
    items: ['PlayStation', 'Xbox Game Pass', 'Steam', 'EA Play', 'Discord', 'Telegram', 'X Premium', 'Snapchat+', 'LinkedIn', 'Patreon', 'Duolingo', 'Coursera', 'Udemy', 'Strava', 'Uber One', 'Toters'],
  },
];

const FREQUENCY_OPTIONS: readonly { value: RecurrenceFrequency; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Biweekly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'custom_days', label: 'Custom' },
];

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

function CollapsibleRuleRow({
  isCollapsing,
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
  const opacitySV = useSharedValue(1);
  const translateXSV = useSharedValue(0);

  useEffect(() => {
    if (isCollapsing) {
      const exitDuration = reducedMotion ? 120 : 300;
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
      heightSV.set(withTiming(0, { duration: exitDuration, easing: RECURRING_EASE_OUT }));
    } else {
      opacitySV.set(1);
      translateXSV.set(0);
      if (naturalHeight !== null) {
        heightSV.set(naturalHeight);
      }
    }
  }, [isCollapsing, reducedMotion, naturalHeight, heightSV, opacitySV, translateXSV]);

  const outerStyle = useAnimatedStyle(() => {
    if (naturalHeight === null) return {};
    return {
      height: heightSV.value,
      overflow: 'hidden' as const,
    };
  }, [naturalHeight]);

  const innerStyle = useAnimatedStyle(() => ({
    opacity: opacitySV.value,
    transform: [{ translateX: translateXSV.value }],
  }));

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(180)}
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

function CollapsibleSection({
  isCollapsing,
  reducedMotion,
  children,
}: {
  isCollapsing: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const [naturalHeight, setNaturalHeight] = useState<number | null>(null);
  const heightSV = useSharedValue(0);
  const opacitySV = useSharedValue(1);
  const translateXSV = useSharedValue(0);

  useEffect(() => {
    if (isCollapsing) {
      const exitDuration = reducedMotion ? 120 : 300;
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
      heightSV.set(withTiming(0, { duration: exitDuration, easing: RECURRING_EASE_OUT }));
    } else {
      opacitySV.set(1);
      translateXSV.set(0);
      if (naturalHeight !== null) {
        heightSV.set(naturalHeight);
      }
    }
  }, [isCollapsing, reducedMotion, naturalHeight, heightSV, opacitySV, translateXSV]);

  const outerStyle = useAnimatedStyle(() => {
    if (!isCollapsing || naturalHeight === null) return {};
    return {
      height: heightSV.value,
      overflow: 'hidden' as const,
    };
  }, [isCollapsing, naturalHeight]);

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
  isConfirmed: boolean;
  disabled: boolean;
  onPress: () => void;
}

function ConfirmRuleButton({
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
  const [serviceCatalogOpen, setServiceCatalogOpen] = useState(false);
  const [serviceQuery, setServiceQuery] = useState('');
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);

  // Reschedule & Action sheets
  const modalSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<{ rule: RecurringRule; dueDate: string } | null>(null);
  const [actionTarget, setActionTarget] = useState<{ key: string; rule: RecurringRule; dueDate: string; isOverdue: boolean } | null>(null);
  const [newDueDate, setNewDueDate] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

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
    setMoreOptionsOpen(false);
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
    setMoreOptionsOpen(Boolean(rule.endDate || rule.notes));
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
    if (busyItemKey) return;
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
      setCollapsingItemKey(null);
      setConfirmedItemKey(null);
      setBusyItemKey(null);
    }
  };

  const handleSkip = async (item: { key: string; rule: RecurringRule; dueDate: string }) => {
    if (busyItemKey) return;
    setBusyItemKey(item.key);
    try {
      haptics.selection();
      const exitDuration = reducedMotion ? 120 : 300;
      setCollapsingItemKey(item.key);
      await new Promise((resolve) => setTimeout(resolve, exitDuration + 10));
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
            const overdueCount = activeItems.filter((i) => i.isOverdue).length;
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
          options={[
            { value: 'active', label: `Active (${activeItems.length})` },
            { value: 'paused', label: `Paused (${pausedItems.length})` },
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
                            {(paneTab === 'paused'
                              ? [{ key: 'paused', title: 'Paused', accent: false, items }]
                              : [
                                  {
                                    key: 'due',
                                    title: 'Needs attention',
                                    accent: true,
                                    items: items.filter((i) => i.isOverdue),
                                  },
                                  {
                                    key: 'week',
                                    title: 'Due this week',
                                    accent: false,
                                    items: items.filter(
                                      (i) => !i.isOverdue && daysUntilDateKey(i.dueDate, todayKey) <= 7,
                                    ),
                                  },
                                  {
                                    key: 'later',
                                    title: 'Upcoming',
                                    accent: false,
                                    items: items.filter(
                                      (i) => !i.isOverdue && daysUntilDateKey(i.dueDate, todayKey) > 7,
                                    ),
                                  },
                                ].filter((section) => section.items.length > 0)
                            ).map((section) => {
                              const isSectionCollapsing =
                                section.items.length === 1 &&
                                collapsingItemKey === section.items[0].key;
                              return (
                              <CollapsibleSection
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
                                  {section.items.map((item, index) => {
                                    const { rule, dueDate, isOverdue } = item;
                                    const cat = rule.categoryId ? categoryMap.get(rule.categoryId) : null;
                                    const acc = accountMap.get(rule.accountId);
                                    const isConfirmed = confirmedItemKey === item.key;
                                    const isDisabled = busyItemKey !== null && busyItemKey !== item.key;
                                    const countdown = formatDueCountdown(dueDate, todayKey);
                                    const freqShort = formatFrequencyShort(rule.frequency, rule.customIntervalDays);

                                    return (
                                      <CollapsibleRuleRow
                                        key={item.key}
                                        isCollapsing={!isSectionCollapsing && collapsingItemKey === item.key}
                                        isLast={index === section.items.length - 1}
                                        reducedMotion={reducedMotion}
                                      >
                                        <Pressable
                                          onPress={() => {
                                            haptics.selection();
                                            setActionTarget(item);
                                          }}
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
                                            fallbackIcon={cat?.icon ?? 'repeat'}
                                            fallbackColor={cat?.color}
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
                                                ? `${freqShort}${acc ? `, ${acc.name}` : ''}`
                                                : `${countdown.label}, ${freqShort}${acc ? `, ${acc.name}` : ''}`}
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
                                                { showSign: rule.type === 'income', masked: settings.hideBalances },
                                              )}
                                            </Text>
                                            {!rule.isPaused ? (
                                              <View style={styles.inlineConfirmWrap}>
                                                <ConfirmRuleButton
                                                  title={rule.title}
                                                  isOverdue={isOverdue}
                                                  isConfirmed={isConfirmed}
                                                  disabled={isDisabled}
                                                  onPress={() => handleConfirm(item)}
                                                />
                                              </View>
                                            ) : (
                                              <ChevronRight size={16} color={colors.textTertiary} />
                                            )}
                                          </View>
                                        </Pressable>
                                        {index < section.items.length - 1 ? <Divider inset={70} /> : null}
                                      </CollapsibleRuleRow>
                                    );
                                  })}
                                </Card>
                              </View>
                              </CollapsibleSection>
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
        title={editing ? 'Edit recurring payment' : 'New recurring payment'}
        subtitle={
          editing
            ? 'Adjust amount, schedule, or account'
            : 'Track subscriptions, bills, or regular income'
        }
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save changes' : 'Save payment'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
              <View style={[styles.dangerFooterWrap, { borderTopColor: colors.hairline }]}>
                <Button
                  title="Delete payment"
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
              ? `Every ${customDays || '30'} days`
              : (FREQUENCY_OPTIONS.find((opt) => opt.value === frequency)?.label ?? 'Monthly');

          const freqSuffix =
            frequency === 'monthly'
              ? '/mo'
              : frequency === 'yearly'
                ? '/yr'
                : frequency === 'weekly'
                  ? '/wk'
                  : frequency === 'biweekly'
                    ? '/2w'
                    : frequency === 'quarterly'
                      ? '/qtr'
                      : `/${customDays || '30'}d`;
          const previewNextDue = /^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())
            ? computeInitialNextDueDate(
                startDate.trim(),
                frequency,
                frequency === 'custom_days' ? Math.max(1, Number.parseInt(customDays, 10) || 30) : null,
                todayKey,
              )
            : null;
          const emptyPlaceholderName =
            type === 'income'
              ? 'Recurring income'
              : type === 'transfer'
                ? 'Recurring transfer'
                : isSubscription
                  ? 'Subscription name'
                  : 'Recurring bill';
          const fallbackPreviewIcon =
            previewCat?.icon ??
            (type === 'income' ? 'arrow-down-left' : type === 'transfer' ? 'arrow-left-right' : 'credit-card');

          return (
            <View style={styles.sheetFields}>
              {/* Live Subscription / Bill Pass Preview */}
              <View
                style={[
                  styles.previewPass,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.previewPassTop}>
                  <SubscriptionBrandBadge
                    title={title}
                    isSubscription={type === 'expense' && isSubscription}
                    fallbackIcon={fallbackPreviewIcon}
                    fallbackColor={previewCat?.color}
                    size={46}
                  />
                  <View style={styles.previewCopy}>
                    <Text
                      style={[
                        TYPOGRAPHY.headline,
                        {
                          color: title.trim() ? colors.textPrimary : colors.textTertiary,
                          fontWeight: '700',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {title.trim() || emptyPlaceholderName}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                      {freqLabel}
                      {type === 'expense' && isSubscription ? ' subscription' : ''}
                    </Text>
                  </View>
                  <View style={styles.previewAmountRow}>
                    <Text
                      style={[
                        TYPOGRAPHY.amountLg,
                        TABULAR_NUMS,
                        {
                          color:
                            previewAmountMinor === 0
                              ? colors.textTertiary
                              : type === 'income'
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
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginBottom: 2 }]}>
                      {freqSuffix}
                    </Text>
                  </View>
                </View>

                <View style={[styles.previewPassFooter, { borderTopColor: colors.hairline }]}>
                  <View style={styles.previewMetaItem}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {type === 'transfer' ? 'From' : 'Account'}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]} numberOfLines={1}>
                      {selectedAcc?.name ?? 'Select account'}
                    </Text>
                  </View>
                  <View style={[styles.previewMetaItem, { alignItems: 'flex-end' }]}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Next due
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {previewNextDue ? formatShortDate(previewNextDue) : 'Not set'}
                    </Text>
                  </View>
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

              {/* Popular Service Catalog Launcher (new expenses) */}
              {!editing && type === 'expense' ? (
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setServiceCatalogOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Browse popular services"
                  style={({ pressed }) => [
                    styles.catalogLauncher,
                    {
                      backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.catalogPreviewIcons}>
                    {(['ChatGPT', 'Netflix', 'Spotify', 'Gemini'] as const).map((svc, idx) => (
                      <View
                        key={svc}
                        style={[
                          styles.catalogMiniIcon,
                          { marginLeft: idx === 0 ? 0 : -8, borderColor: colors.surfaceSubtle },
                        ]}
                      >
                        <SubscriptionBrandBadge title={svc} isSubscription size={26} />
                      </View>
                    ))}
                  </View>
                  <View style={styles.ruleCopy}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      Pick a popular service
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      60+ services grouped by type
                    </Text>
                  </View>
                  <ChevronRight size={17} color={colors.textTertiary} />
                </Pressable>
              ) : null}

              {/* Details */}
              <View style={styles.flatSection}>
                <InputField
                  label="Name"
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    setFormError(null);
                  }}
                  placeholder="ChatGPT, Rent, Internet, Salary"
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
                  placeholder="20.00"
                  returnKeyType="done"
                />
              </View>

              <Divider />

              {/* Account & Category */}
              <View style={styles.flatSection}>
                <View style={styles.fieldGroup}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    {type === 'transfer' ? 'From account' : 'Account'}
                  </Text>
                  <View style={[styles.groupedList, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                    {activeAccounts.map((acc, idx) => {
                      const selected = accountId === acc.id;
                      return (
                        <React.Fragment key={acc.id}>
                          <Pressable
                            onPress={() => {
                              haptics.selection();
                              setAccountId(acc.id);
                            }}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            style={({ pressed }) => [
                              styles.accountSelectRow,
                              pressed && { backgroundColor: colors.surfacePressed },
                            ]}
                          >
                            <Text
                              style={[
                                TYPOGRAPHY.callout,
                                {
                                  color: selected ? colors.accent : colors.textPrimary,
                                  fontWeight: selected ? '700' : '500',
                                  flex: 1,
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {acc.name}
                            </Text>
                            <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                              {acc.currencyCode}
                            </Text>
                            {selected ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                          </Pressable>
                          {idx < activeAccounts.length - 1 ? <Divider inset={14} /> : null}
                        </React.Fragment>
                      );
                    })}
                  </View>
                </View>

                {type === 'transfer' ? (
                  <View style={styles.fieldGroup}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                      Destination account
                    </Text>
                    <View style={[styles.groupedList, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                      {activeAccounts
                        .filter((a) => a.id !== accountId)
                        .map((acc, idx, arr) => {
                          const selected = toAccountId === acc.id;
                          return (
                            <React.Fragment key={acc.id}>
                              <Pressable
                                onPress={() => {
                                  haptics.selection();
                                  setToAccountId(acc.id);
                                }}
                                accessibilityRole="radio"
                                accessibilityState={{ selected }}
                                style={({ pressed }) => [
                                  styles.accountSelectRow,
                                  pressed && { backgroundColor: colors.surfacePressed },
                                ]}
                              >
                                <Text
                                  style={[
                                    TYPOGRAPHY.callout,
                                    {
                                      color: selected ? colors.accent : colors.textPrimary,
                                      fontWeight: selected ? '700' : '500',
                                      flex: 1,
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {acc.name}
                                </Text>
                                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                                  {acc.currencyCode}
                                </Text>
                                {selected ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                              </Pressable>
                              {idx < arr.length - 1 ? <Divider inset={14} /> : null}
                            </React.Fragment>
                          );
                        })}
                    </View>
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

              <Divider />

              {/* Schedule */}
              <View style={styles.flatSection}>
                <View style={styles.fieldGroup}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    Repeats
                  </Text>
                  <View style={styles.freqGrid}>
                    {FREQUENCY_OPTIONS.map((opt) => {
                      const selected = frequency === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => {
                            haptics.selection();
                            setFrequency(opt.value);
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          style={({ pressed }) => [
                            styles.freqCell,
                            {
                              backgroundColor: selected
                                ? colors.accentSoft
                                : pressed
                                  ? colors.surfacePressed
                                  : colors.surfaceSubtle,
                              borderColor: selected ? colors.accent : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              TYPOGRAPHY.caption,
                              {
                                color: selected ? colors.accent : colors.textPrimary,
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
                    label="Repeat every (days)"
                    value={customDays}
                    onChangeText={(t) => setCustomDays(t.replace(/\D/g, '').slice(0, 3))}
                    keyboardType="number-pad"
                    placeholder="30"
                    returnKeyType="done"
                  />
                ) : null}

                <CalendarDateField
                  label="Start date"
                  value={startDate}
                  onChange={(d) => {
                    setStartDate(d);
                    if (endDate && d > endDate) setEndDate('');
                    setFormError(null);
                  }}
                  maxToday={false}
                  showShortcuts={false}
                />
              </View>

              <Divider />

              {/* Optional settings expandable card */}
              <View style={[styles.groupedList, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setMoreOptionsOpen((prev) => !prev);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: moreOptionsOpen }}
                  style={({ pressed }) => [
                    styles.moreOptionsCardHeader,
                    pressed && { backgroundColor: colors.surfacePressed },
                  ]}
                >
                  <View style={styles.ruleCopy}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      Optional settings
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      End date, reminder days, notes
                    </Text>
                  </View>
                  <ChevronRight
                    size={16}
                    color={colors.textTertiary}
                    style={{ transform: [{ rotate: moreOptionsOpen ? '90deg' : '0deg' }] }}
                  />
                </Pressable>

                {moreOptionsOpen ? (
                  <View style={[styles.moreOptionsBody, { borderTopColor: colors.hairline }]}>
                    <CalendarDateField
                      label="End date (optional)"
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

                    <InputField
                      ref={reminderDaysRef}
                      label="Remind days before"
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
                        accessibilityLabel="Mark as subscription"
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
                            Mark as subscription
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            Include in subscription cost insights
                          </Text>
                        </View>
                        <AccentSwitch value={isSubscription} interactive={false} />
                      </Pressable>
                    ) : null}

                    <InputField
                      ref={notesRef}
                      label="Notes (optional)"
                      value={notes}
                      onChangeText={setNotes}
                      placeholder="Billing details or account note"
                      returnKeyType="done"
                    />
                  </View>
                ) : null}
              </View>
            </View>
          );
        })()}
      </BottomSheet>

      {/* Grouped Service Catalog Sheet */}
      <BottomSheet
        visible={serviceCatalogOpen}
        onClose={() => {
          setServiceCatalogOpen(false);
          setServiceQuery('');
        }}
        title="Popular services"
        subtitle="Select a service to pre-fill its name and icon"
      >
        <View style={styles.catalogGroups}>
          <InputField
            placeholder="Search Netflix, Anghami, Shahid, ChatGPT..."
            value={serviceQuery}
            onChangeText={setServiceQuery}
            autoCorrect={false}
          />
          {SERVICE_CATALOG_GROUPS.map((group) => {
            const q = serviceQuery.trim().toLowerCase();
            const filtered = q
              ? group.items.filter((item) => item.toLowerCase().includes(q))
              : group.items;
            if (filtered.length === 0) return null;
            return (
              <View key={group.title} style={styles.catalogGroup}>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, fontWeight: '600' }]}>
                  {group.title}
                </Text>
                <View style={styles.catalogGrid}>
                  {filtered.map((service) => {
                    const selected = title.trim().toLowerCase() === service.toLowerCase();
                    return (
                      <Pressable
                        key={service}
                        onPress={() => {
                          haptics.selection();
                          setTitle(service);
                          setIsSubscription(true);
                          const subCat = categories.find((c) => !c.deletedAt && c.id === 'cat_subscriptions');
                          if (subCat) setCategoryId(subCat.id);
                          setFormError(null);
                          setServiceCatalogOpen(false);
                          setServiceQuery('');
                          setTimeout(() => amountRef.current?.focus(), 180);
                        }}
                        style={({ pressed }) => [
                          styles.catalogTile,
                          {
                            backgroundColor: selected
                              ? colors.accentSoft
                              : pressed
                                ? colors.surfacePressed
                                : colors.surfaceSubtle,
                            borderColor: selected ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <SubscriptionBrandBadge title={service} isSubscription size={40} />
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            {
                              color: selected ? colors.accent : colors.textPrimary,
                              fontWeight: selected ? '700' : '500',
                              textAlign: 'center',
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {service}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      </BottomSheet>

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
                      setNewDueDate(target.dueDate);
                      setRescheduleError(null);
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

      {/* Reschedule Sheet */}
      <BottomSheet
        visible={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Payment"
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
  heroStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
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
  previewPass: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  previewPassTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  previewAmountRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 0,
  },
  previewPassFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  previewMetaItem: {
    flex: 1,
    gap: 1,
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
  flatSection: {
    gap: SPACING.sm,
  },
  catalogLauncher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  catalogPreviewIcons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  catalogMiniIcon: {
    borderRadius: 9,
    borderWidth: 2,
    overflow: 'hidden',
  },
  groupedList: {
    borderRadius: RADII.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  accountSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  freqGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  freqCell: {
    width: '31.5%',
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreOptionsCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  moreOptionsBody: {
    paddingHorizontal: 14,
    paddingTop: SPACING.sm,
    paddingBottom: 14,
    gap: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  catalogGroups: {
    gap: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  catalogGroup: {
    gap: SPACING.xs,
  },
  catalogGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catalogTile: {
    width: '31%',
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 7,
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
