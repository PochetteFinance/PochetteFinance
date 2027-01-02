import { SelectionLabel } from '@/components/ui/SelectionLabel';
import { CategoryPicker, useVisibleCategories } from '@/components/CategoryPicker';
import { KeyboardAwareScrollView, useKeyboardHeight } from '@/components/KeyboardAwareScrollView';
import { MorphingNoteTab, type MorphingNoteHandle } from '@/components/MorphingNoteTab';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  AccessibilityInfo,
  Keyboard,
  Linking,
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/Typography';
import { useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Calendar,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Plus,
  Repeat,
  StickyNote,
  Users,
  X,
} from 'lucide-react-native';
import type {
  RecurrenceFrequency,
  TransactionType,
  VehicleExpenseKind,
} from '@/types/domain';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { showAlert, showConfirm } from '@/utils/alert';
import { getActiveVoiceScope, useVoicePreferences } from '@/voice/preferences';
import { VoiceAccess } from '@/voice/access';
import { canScanReceipts } from '@/receipt/native';
import { normalizeReceiptName, resolveReceiptCategory } from '@/receipt/categories';
import { useReceiptScan, type ReceiptReview } from '@/receipt/useReceiptScan';
import { ReceiptScanActions, ReceiptProcessingOverlay } from '@/receipt/ReceiptScanUI';
import { writeReceiptFeedback } from '@/receipt/feedback';
import { openScreen } from '@/utils/openScreen';
import { acquireCaptureReview, confirmCapture, releaseCaptureReview, useCaptureInbox } from '@/capture/inbox';
import { candidateMatches, formatCaptureAmount, hasCaptureCurrency, possibleCrossSourceDuplicate, suggestFields, type CaptureWalletUse, type ResolvedSuggestion } from '@/capture/detect';
import { CaptureCurrencyChoice } from '@/capture/CaptureCurrencyChoice';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  resolveSplitParticipantsForAmount,
  SplitTransactionSheet,
  type SplitDraftConfig,
} from '@/components/ious/SplitTransactionSheet';
import { getCurrencyInfo } from '@/utils/currencies';
import {
  convertMinorAmount,
  formatMoney,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import { toDateKey } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { registerEscapeHandler } from '@/utils/escapeStack';
import { AppIcon } from '@/utils/icons';
import { SubscriptionBrandBadge } from '@/components/SubscriptionBrandBadge';
import {
  detectNewSubscriptionSuggestion,
  findMatchingRecurringRule,
} from '@/utils/recurringMatch';
import {
  AccentSwitch,
  AppDialog,
  Badge,
  BottomSheet,
  Button,
  CalendarDateField,
  Card,
  CurrencyPickerDialog,
  Divider,
  IconBadge,
  InputField,
  NumericKeypad,
  ScreenContainer,
  SegmentedControl,
  TimeWheelField,
} from '@/components/ui';

const IS_IOS = Platform.OS === 'ios';

const DATE_SHORTCUTS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
] as const;

type EntryMode = 'quick' | 'detailed';

const ENTRY_PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

const MODE_OPTIONS: readonly { value: EntryMode; label: string }[] = [
  { value: 'quick', label: 'Quick' },
  { value: 'detailed', label: 'Detailed' },
];

const DETAILED_TYPE_OPTIONS: readonly { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'adjustment', label: 'Adjust' },
];

const VEHICLE_KINDS: readonly { value: VehicleExpenseKind; label: string }[] = [
  { value: 'fuel', label: 'Fuel' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'repair', label: 'Repair' },
  { value: 'oil_change', label: 'Oil Change' },
  { value: 'tires', label: 'Tires' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'registration', label: 'Registration' },
  { value: 'parking', label: 'Parking' },
  { value: 'wash', label: 'Wash' },
  { value: 'other', label: 'Other' },
];

const RECURRENCE_FREQUENCIES: readonly { value: RecurrenceFrequency; label: string }[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Biweekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
];

function CollapsibleSection({
  expanded,
  reducedMotion,
  children,
}: {
  expanded: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const contentHeight = useSharedValue(0);
  const progress = useSharedValue(expanded ? 1 : 0);
  const lastHeightRef = useRef(0);

  useEffect(() => {
    progress.set(
      reducedMotion
        ? expanded
          ? 1
          : 0
        : withTiming(expanded ? 1 : 0, {
            duration: expanded ? 220 : 180,
            easing: Easing.out(Easing.cubic),
          }),
    );
  }, [expanded, progress, reducedMotion]);

  const containerStyle = useAnimatedStyle(() => ({
    height: contentHeight.value > 0 ? progress.value * contentHeight.value : 0,
    opacity: interpolate(progress.value, [0, 0.35, 1], [0, 0.65, 1], Extrapolation.CLAMP),
    overflow: 'hidden',
  }));

  const innerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * -6 }],
  }));

  return (
    <Animated.View style={containerStyle} pointerEvents={expanded ? 'auto' : 'none'}>
      <Animated.View
        style={[styles.collapsibleMeasure, innerStyle]}
        onLayout={(e) => {
          const h = Math.ceil(e.nativeEvent.layout.height);
          if (h > 0 && h !== lastHeightRef.current) {
            const hadPrev = lastHeightRef.current > 0;
            lastHeightRef.current = h;
            contentHeight.set(
              hadPrev && !reducedMotion
                ? withTiming(h, { duration: 180, easing: Easing.out(Easing.cubic) })
                : h,
            );
          }
        }}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

function AnimatedChevron({
  expanded,
  color,
  reducedMotion,
}: {
  expanded: boolean;
  color: string;
  reducedMotion: boolean;
}) {
  const rot = useSharedValue(expanded ? 1 : 0);

  useEffect(() => {
    rot.set(
      reducedMotion
        ? expanded
          ? 1
          : 0
        : withTiming(expanded ? 1 : 0, {
            duration: 200,
            easing: Easing.out(Easing.cubic),
          }),
    );
  }, [expanded, reducedMotion, rot]);

  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value * 180}deg` }],
  }));

  return (
    <Animated.View style={style}>
      <ChevronDown size={15} color={color} />
    </Animated.View>
  );
}

export default function NewTransactionScreen() {
  const { capture } = useLocalSearchParams<{ capture?: string }>();
  if (!capture) return <TransactionForm />;
  return <CapturedTransaction key={capture} id={capture} />;
}

function CapturedTransaction({ id }: { id: string }) {
  const { colors } = useTheme();
  const profile = useVoicePreferences();
  const scope = profile.scope;
  const inbox = useCaptureInbox(state => scope ? state[scope] : undefined);
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  const item = inbox?.items.find(candidate => candidate.id === id);
  if (!scope || hidden || !inbox?.enabled || !item || item.status === 'ignored' || item.status === 'confirmed') {
    return <ScreenContainer><Text style={{ color: colors.textPrimary }}>This capture is unavailable.</Text>
      <Button title="Go back" onPress={() => safeGoBack('/(tabs)')} /></ScreenContainer>;
  }
  if (!hasCaptureCurrency(item)) {
    return (
      <ScreenContainer scroll>
        <View style={{ gap: SPACING.md }}>
          <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>Review payment</Text>
          <Text style={[TYPOGRAPHY.display, { color: colors.textPrimary }]}>{formatCaptureAmount(item)}</Text>
          <CaptureCurrencyChoice item={item} scope={scope}
            authorized={() => profile.authorized() && !useFinanceStore.getState().settings.hideBalances} />
          <Button title="Go back" variant="secondary" onPress={() => safeGoBack('/settings/smart-capture')} />
        </View>
      </ScreenContainer>
    );
  }
  return <TransactionForm key={scope} capture={item} captureScope={scope} captureAuthorized={profile.authorized}
    captureWallet={item.sourceApp ? inbox.wallets[item.sourceApp] : undefined} captureWalletHistory={inbox.walletHistory} />;
}

function TransactionForm({ capture, captureScope, captureAuthorized, captureWallet, captureWalletHistory }: {
  capture?: ResolvedSuggestion;
  captureScope?: string;
  captureAuthorized?: () => boolean;
  captureWallet?: string;
  captureWalletHistory?: CaptureWalletUse[];
}) {
  const { colors, reducedMotion } = useTheme();
  const { check: canAccessReceipt } = useContext(VoiceAccess);
  const { isWideLayout: wideViewport, contentWidth, width: windowWidth, height: windowHeight } = useResponsive();
  const keyboardHeight = useKeyboardHeight();
  const useRoomyKeypad = windowWidth >= 768;
  // Standard portrait phones (including iPhone 12/13/14/15/16 at 844-852pt) need
  // compact keypad & hero vertical rhythm so Split and Car pills always sit cleanly above the keypad.
  const compactMobileQuick = !useRoomyKeypad && windowHeight <= 860;
  const screen = Dimensions.get('screen');
  // The IME can make a portrait tablet's window wider than it is tall.
  // Keep its amount form in the same layout while the keyboard resizes it.
  const isWideLayout = Platform.OS !== 'web' && keyboardHeight > 0
    ? useRoomyKeypad && screen.width > screen.height
    : wideViewport;
  const isShortWide = isWideLayout && windowHeight < 580;
  const sheetHeight = Math.max(windowHeight, 640);
  const translateY = useSharedValue(reducedMotion ? 0 : sheetHeight);
  const backdropOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const isClosingSV = useSharedValue(false);
  const headerPanActiveSV = useSharedValue(false);
  const heroPanActiveSV = useSharedValue(false);
  const closingRef = useRef(false);
  const didFinishCloseRef = useRef(false);
  const closeFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishClose = useCallback(() => {
    if (IS_IOS) {
      if (didFinishCloseRef.current) return;
      didFinishCloseRef.current = true;
      if (closeFallbackTimerRef.current) {
        clearTimeout(closeFallbackTimerRef.current);
        closeFallbackTimerRef.current = null;
      }
    }
    safeGoBack('/(tabs)');
  }, []);

  useEffect(() => {
    return () => {
      if (closeFallbackTimerRef.current) {
        clearTimeout(closeFallbackTimerRef.current);
        closeFallbackTimerRef.current = null;
      }
    };
  }, []);

  const closeWithAnimation = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (IS_IOS) {
      isClosingSV.set(true);
      Keyboard.dismiss();
    }
    if (reducedMotion) {
      finishClose();
      return;
    }
    if (IS_IOS) {
      cancelAnimation(backdropOpacity);
      cancelAnimation(translateY);
      closeFallbackTimerRef.current = setTimeout(() => {
        finishClose();
      }, 320);
    }
    backdropOpacity.set(withTiming(0, { duration: 190 }));
    translateY.set(
      withTiming(
        sheetHeight,
        { duration: 220, easing: Easing.in(Easing.cubic) },
        (finished) => {
          'worklet';
          if (finished || IS_IOS) {
            scheduleOnRN(finishClose);
          }
        },
      ),
    );
  }, [backdropOpacity, finishClose, isClosingSV, reducedMotion, sheetHeight, translateY]);

  useEffect(() => {
    if (reducedMotion) {
      translateY.set(0);
      backdropOpacity.set(1);
      return;
    }
    backdropOpacity.set(withTiming(1, { duration: 200 }));
    translateY.set(
      withTiming(0, {
        duration: 280,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [backdropOpacity, reducedMotion, translateY]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeWithAnimation();
      return true;
    });
    return () => sub.remove();
  }, [closeWithAnimation]);

  const params = useLocalSearchParams<{
    vehicleId?: string;
    accountId?: string;
    type?: string;
    mode?: string;
    kind?: string;
    merchant?: string;
    categoryId?: string;
  }>();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const recurringOccurrences = useFinanceStore((s) => s.recurringOccurrences);
  const settings = useFinanceStore((s) => s.settings);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  const addTransactionWithSplits = useFinanceStore((s) => s.addTransactionWithSplits);
  const [splitConfig, setSplitConfig] = useState<SplitDraftConfig>({
    mode: 'equal',
    participants: [],
  });
  const [splitSheetOpen, setSplitSheetOpen] = useState(false);
  const setExchangeRate = useFinanceStore((s) => s.setExchangeRate);
  const addRecurringRule = useFinanceStore((s) => s.addRecurringRule);
  const markRecurringOccurrencePaidByTransaction = useFinanceStore(
    (s) => s.markRecurringOccurrencePaidByTransaction,
  );

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );
  const activeVehicles = useMemo(
    () => vehicles.filter((v) => !v.deletedAt && !v.isArchived),
    [vehicles],
  );

  const suggested = capture ? suggestFields(capture, accounts, categories, transactions, captureWallet, captureWalletHistory) : undefined;
  const defaultAccountId = capture ? suggested?.accountId ?? '' :
    (params.accountId && activeAccounts.some((a) => a.id === params.accountId)
      ? params.accountId
      : settings.lastUsedAccountId &&
          activeAccounts.some((a) => a.id === settings.lastUsedAccountId)
        ? settings.lastUsedAccountId
        : activeAccounts[0]?.id) ?? '';

  const defaultAccount = activeAccounts.find((a) => a.id === defaultAccountId);

  const [mode, setMode] = useState<EntryMode>(
    capture || params.mode === 'detailed' || params.vehicleId ? 'detailed' : 'quick',
  );
  const [txType, setTxType] = useState<TransactionType>(
    capture?.direction ?? (params.type === 'income' || params.type === 'transfer' || params.type === 'adjustment'
      ? params.type
      : 'expense'),
  );
  const [amountInput, setAmountInput] = useState(capture?.amount ?? '');
  const [currencyCode, setCurrencyCode] = useState(
    capture?.currency ?? defaultAccount?.currencyCode ?? settings.lastUsedCurrency ?? settings.baseCurrency,
  );
  const [currencyManuallyChosen, setCurrencyManuallyChosen] = useState(Boolean(capture));
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [toAccountId, setToAccountId] = useState(
    activeAccounts.find((a) => a.id !== defaultAccountId)?.id ?? '',
  );
  const [toAmountInput, setToAmountInput] = useState('');
  const [adjustmentSign, setAdjustmentSign] = useState<1 | -1>(1);

  const [categoryId, setCategoryId] = useState<string | null>(
    capture
      ? suggested?.categoryId ?? null
      : params.vehicleId
        ? (params.kind === 'maintenance' ? 'cat_car_maint' : 'cat_fuel')
        : params.categoryId ?? null,
  );
  const [subcategoryId, setSubcategoryId] = useState<string | null>(suggested?.subcategoryId ?? null);
  const [merchant, setMerchant] = useState(capture?.merchant ?? params.merchant ?? '');
  const [notes, setNotes] = useState('');
  const [dateKey, setDateKey] = useState(() => toDateKey(capture?.source === 'notification' ? new Date(capture.receivedAt) : new Date()));
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const todayKey = toDateKey(today);
  const yesterdayKey = toDateKey(yesterday);
  const dateShortcut = dateKey === todayKey ? 'today' : dateKey === yesterdayKey ? 'yesterday' : null;
  const isCustomDate = dateKey !== todayKey;
  const currentYear = today.getFullYear();
  const quickDateLabel = useMemo(() => {
    if (dateKey === todayKey) return 'Today';
    if (dateKey === yesterdayKey) return 'Yesterday';
    const [y, m, d] = dateKey.split('-').map(Number);
    if (!y || !m || !d) return 'Today';
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      ...(y !== currentYear ? { year: 'numeric' } : {}),
    });
  }, [currentYear, dateKey, todayKey, yesterdayKey]);
  const [timeStr, setTimeStr] = useState(() => {
    const now = capture?.source === 'notification' ? new Date(capture.receivedAt) : new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');

  // Inline FX rate entry when missing
  const [customRateInput, setCustomRateInput] = useState('');
  const [editingQuickRate, setEditingQuickRate] = useState(false);
  const hideKeypad = keyboardHeight > 0 && (Platform.OS !== 'android' || editingQuickRate);
  const hideMobileKeypad = hideKeypad;
  const [saveCustomRate, setSaveCustomRate] = useState(true);

  // Vehicle / Fuel fields
  const [vehicleId, setVehicleId] = useState<string | null>(params.vehicleId ?? null);
  const [vehicleChoiceManual, setVehicleChoiceManual] = useState<boolean>(Boolean(params.vehicleId));
  const [vehiclePickerOpen, setVehiclePickerOpen] = useState(false);
  const [vehicleExpenseKind, setVehicleExpenseKind] = useState<VehicleExpenseKind>(
    params.kind === 'maintenance' ? 'maintenance' : 'fuel',
  );
  const [fuelLitersInput, setFuelLitersInput] = useState('');
  const [fuelPriceInput, setFuelPriceInput] = useState('');
  const [odometerInput, setOdometerInput] = useState('');
  const [isFullTank, setIsFullTank] = useState(false);
  const [showVehicleExtras, setShowVehicleExtras] = useState(Boolean(params.vehicleId));

  // Save as recurring rule / smart recurring match
  const [saveAsRecurring, setSaveAsRecurring] = useState(false);
  const [recurringFreq, setRecurringFreq] = useState<RecurrenceFrequency>('monthly');
  const [dismissedLinkRuleId, setDismissedLinkRuleId] = useState<string | null>(null);
  const [explicitLinkRuleId, setExplicitLinkRuleId] = useState<string | null>(null);

  // Picker modals
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [accountPickerTarget, setAccountPickerTarget] = useState<'from' | 'to' | null>(
    capture && !defaultAccountId && activeAccounts.length ? 'from' : null,
  );
  const [recurringPickerOpen, setRecurringPickerOpen] = useState(false);
  const [wideNoteOpen, setWideNoteOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const noteRef = useRef<MorphingNoteHandle>(null);
  const detailNotesRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const fuelLitersRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const fuelPriceRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const lockedNoteTabTopRef = useRef<number | undefined>(undefined);
  const [noteTabTop, setNoteTabTop] = useState<number | undefined>(undefined);

  useEffect(() => {
    lockedNoteTabTopRef.current = undefined;
  }, [windowWidth]);
  const [submitting, setSubmitting] = useState(false);
  const captureSaving = useRef(false);
  const captureSaved = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptReview, setReceiptReview] = useState<ReceiptReview>();
  const [receiptCurrencyConfirmed, setReceiptCurrencyConfirmed] = useState(false);
  const receiptSaving = useRef(false);
  const receiptKind = txType === 'expense' || txType === 'income' ? txType : null;
  const applyReceipt = useCallback((review: ReceiptReview) => {
    if (closingRef.current) return;
    const { draft, category, kind } = review;
    const live = useFinanceStore.getState().categories;
    const selected = resolveReceiptCategory(live, kind, category?.subcategoryId ?? category?.categoryId ?? null);
    setAmountInput(draft.amount ?? '');
    if (draft.currency) {
      setCurrencyCode(draft.currency);
      setCurrencyManuallyChosen(true);
    }
    setMerchant(draft.merchant ?? '');
    setDateKey(draft.date ?? toDateKey(new Date()));
    setCategoryId(selected?.categoryId ?? null);
    setSubcategoryId(selected?.subcategoryId ?? null);
    setReceiptReview({ ...review, category: selected });
    setReceiptCurrencyConfirmed(false);
    setErrorMsg(null);
    setMode('detailed');
    AccessibilityInfo.announceForAccessibility(
      selected ? 'Receipt scanned. Review the transaction details before saving.'
        : 'Receipt scanned. Choose a category and review the transaction before saving.',
    );
  }, []);
  const receiptScan = useReceiptScan(capture ? null : receiptKind, currencyCode, applyReceipt);

  // Keep currency aligned when switching source account in Quick mode
  const selectedAccount = activeAccounts.find((a) => a.id === accountId);
  const selectedToAccount = activeAccounts.find((a) => a.id === toAccountId);
  const isCrossCurrencyTransfer =
    txType === 'transfer' &&
    selectedAccount &&
    selectedToAccount &&
    selectedAccount.currencyCode.toUpperCase() !== selectedToAccount.currencyCode.toUpperCase();

  // Single source of truth for active top-level categories
  const visibleCategories = useVisibleCategories(txType === 'income' ? 'income' : 'expense');
  const [mountNowMs] = useState(() => Date.now());

  // Rank Quick Entry categories by usage frequency + recency (last 90d, boosted for last 14d),
  // falling back to everyday defaults when a category hasn't been logged yet.
  const rankedQuickCategories = useMemo(() => {
    const FALLBACK_PRIORITY: readonly string[] = [
      'cat_restaurants',
      'cat_groceries',
      'cat_fuel',
      'cat_shopping',
      'cat_utilities',
      'cat_transport',
      'cat_subscriptions',
      'cat_entertainment',
    ];
    const DAY_MS = 86_400_000;
    const targetType = txType === 'income' ? 'income' : 'expense';
    const scores = new Map<string, number>();

    for (const tx of transactions) {
      if (tx.deletedAt || tx.type !== targetType || !tx.categoryId) continue;
      const ageDays = Math.max(0, (mountNowMs - Date.parse(tx.occurredAt)) / DAY_MS);
      if (!Number.isFinite(ageDays) || ageDays > 90) continue;
      // Recent logs (<=14d) get a gentle 1.5x boost; older logs within 90d decay smoothly.
      const weight = ageDays <= 14 ? 1.5 : 1 - (ageDays - 14) / 152;
      scores.set(tx.categoryId, (scores.get(tx.categoryId) ?? 0) + weight);
    }

    return [...visibleCategories].sort((a, b) => {
      const scoreDiff = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
      if (Math.abs(scoreDiff) > 0.001) return scoreDiff;
      const ai = FALLBACK_PRIORITY.indexOf(a.id);
      const bi = FALLBACK_PRIORITY.indexOf(b.id);
      if (ai !== -1 || bi !== -1) {
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      }
      return a.sortOrder - b.sortOrder;
    });
  }, [mountNowMs, transactions, txType, visibleCategories]);

  const effectiveCategoryId = useMemo(() => {
    if (txType === 'transfer' || txType === 'adjustment') return null;
    if (categoryId && visibleCategories.some((c) => c.id === categoryId)) {
      return categoryId;
    }
    if (receiptReview) return null;
    return rankedQuickCategories[0]?.id ?? visibleCategories[0]?.id ?? null;
  }, [txType, visibleCategories, rankedQuickCategories, categoryId, receiptReview]);

  const receiptSelection = receiptReview && receiptKind
    ? resolveReceiptCategory(categories, receiptKind, subcategoryId ?? effectiveCategoryId)
    : undefined;
  const receiptNeedsCategory = !!(receiptReview && receiptKind &&
    (!receiptSelection || receiptSelection.categoryId !== effectiveCategoryId));
  const receiptNeedsCurrency = !!(receiptReview?.draft.amountNeedsCurrency && !receiptCurrencyConfirmed);
  const receiptFieldsToCheck = receiptReview ? [
    !receiptReview.draft.amount && 'total',
    !receiptReview.draft.date && 'date',
    !receiptReview.draft.currency && !receiptCurrencyConfirmed && 'currency',
  ].filter(Boolean).join(', ') : '';

  const selectCategory = (id: string) => {
    if (receiptReview && receiptKind) {
      const selected = resolveReceiptCategory(useFinanceStore.getState().categories, receiptKind, id);
      setCategoryId(selected?.categoryId ?? null);
      setSubcategoryId(selected?.subcategoryId ?? null);
      setErrorMsg(null);
      return;
    }
    setCategoryId(id);
    setSubcategoryId(null);
  };

  const subcategories = useMemo(() => {
    if (!effectiveCategoryId) return [];
    return categories.filter(
      (c) => !c.deletedAt && !c.isArchived && c.parentId === effectiveCategoryId,
    );
  }, [categories, effectiveCategoryId]);

  // Past merchant suggestions
  const merchantSuggestions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.deletedAt || !tx.merchant.trim()) continue;
      if (tx.type !== txType) continue;
      const m = tx.merchant.trim();
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    const q = merchant.trim().toLowerCase();
    return Array.from(counts.entries())
      .filter(([name]) => (!q ? true : name.toLowerCase().includes(q) && name.toLowerCase() !== q))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
  }, [transactions, txType, merchant]);

  // FX rate resolution (both against baseCurrency for reporting and against selectedAccount for balance debit/credit)
  const baseCurrency = settings.baseCurrency;
  const accountCurrency = selectedAccount?.currencyCode ?? baseCurrency;
  const isForeignCurrency = currencyCode.toUpperCase() !== baseCurrency.toUpperCase();
  const isAccountCrossCurrency =
    Boolean(selectedAccount) &&
    currencyCode.toUpperCase() !== accountCurrency.toUpperCase();

  const resolvedRateObj = useMemo(() => {
    if (!isForeignCurrency) return null;
    return resolveExchangeRate(currencyCode, baseCurrency, exchangeRates);
  }, [isForeignCurrency, currencyCode, baseCurrency, exchangeRates]);

  const resolvedAccountRateObj = useMemo(() => {
    if (!isAccountCrossCurrency) return null;
    return resolveExchangeRate(currencyCode, accountCurrency, exchangeRates);
  }, [isAccountCrossCurrency, currencyCode, accountCurrency, exchangeRates]);

  const needsFxPrompt =
    (isAccountCrossCurrency && !resolvedAccountRateObj) ||
    (isForeignCurrency && !resolvedRateObj);
  const fxPromptTargetCurrency =
    isAccountCrossCurrency && !resolvedAccountRateObj ? accountCurrency : baseCurrency;

  const parsedCustomRate = useMemo(() => {
    const n = Number.parseFloat(customRateInput.replace(/,/g, '').trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [customRateInput]);

  // If currency is LBP and target is a major currency (e.g. USD, EUR), users naturally type "89500" meaning 1 USD = 89500 LBP
  const isInverseNaturalRate =
    currencyCode.toUpperCase() === 'LBP' &&
    ['USD', 'EUR', 'GBP', 'AED', 'SAR', 'CAD', 'CHF', 'AUD'].includes(
      fxPromptTargetCurrency.toUpperCase(),
    );

  const customRateNormalized = useMemo(() => {
    if (parsedCustomRate === null) return null;
    return isInverseNaturalRate ? 1 / parsedCustomRate : parsedCustomRate;
  }, [parsedCustomRate, isInverseNaturalRate]);

  const effectiveRateToBase = useMemo(() => {
    if (!isForeignCurrency) return 1;
    if (resolvedRateObj) return resolvedRateObj.rate;
    if (
      customRateNormalized !== null &&
      fxPromptTargetCurrency.toUpperCase() === baseCurrency.toUpperCase()
    ) {
      return customRateNormalized;
    }
    return null;
  }, [isForeignCurrency, resolvedRateObj, customRateNormalized, fxPromptTargetCurrency, baseCurrency]);

  const effectiveRateToAccount = useMemo(() => {
    if (!isAccountCrossCurrency) return 1;
    if (resolvedAccountRateObj) return resolvedAccountRateObj.rate;
    if (
      customRateNormalized !== null &&
      fxPromptTargetCurrency.toUpperCase() === accountCurrency.toUpperCase()
    ) {
      return customRateNormalized;
    }
    return null;
  }, [
    isAccountCrossCurrency,
    resolvedAccountRateObj,
    customRateNormalized,
    fxPromptTargetCurrency,
    accountCurrency,
  ]);

  const parsedAmountMinor = useMemo(
    () => parseAmountToMinor(amountInput, currencyCode) ?? 0,
    [amountInput, currencyCode],
  );

  const previewBaseMinor = useMemo(() => {
    if (!isForeignCurrency || parsedAmountMinor <= 0) return null;
    return convertMinorAmount(parsedAmountMinor, currencyCode, baseCurrency, effectiveRateToBase);
  }, [isForeignCurrency, parsedAmountMinor, currencyCode, baseCurrency, effectiveRateToBase]);

  const previewAccountMinor = useMemo(() => {
    if (!isAccountCrossCurrency || parsedAmountMinor <= 0) return null;
    return convertMinorAmount(
      parsedAmountMinor,
      currencyCode,
      accountCurrency,
      effectiveRateToAccount,
    );
  }, [
    isAccountCrossCurrency,
    parsedAmountMinor,
    currencyCode,
    accountCurrency,
    effectiveRateToAccount,
  ]);

  const VEHICLE_CATEGORY_IDS = new Set([
    'cat_fuel',
    'cat_car_maint',
    'cat_car_ins',
    'cat_parking',
  ]);
  const VEHICLE_CATEGORY_ICONS = new Set(['car', 'fuel', 'wrench', 'parking']);
  const activeCategoryObj = effectiveCategoryId
    ? categories.find((c) => c.id === effectiveCategoryId) ?? null
    : null;

  // Auto-show vehicle section when a car/fuel category (built-in or custom vehicle category) is selected
  const isCarCategory =
    Boolean(effectiveCategoryId && VEHICLE_CATEGORY_IDS.has(effectiveCategoryId)) ||
    Boolean(activeCategoryObj?.parentId && VEHICLE_CATEGORY_IDS.has(activeCategoryObj.parentId)) ||
    Boolean(
      activeCategoryObj &&
        activeCategoryObj.kind === 'expense' &&
        !activeCategoryObj.isSystem &&
        VEHICLE_CATEGORY_ICONS.has(activeCategoryObj.icon),
    );

  const autoVehicleId =
    txType === 'expense' && activeVehicles.length > 0 && isCarCategory
      ? activeVehicles[0].id
      : null;
  const effectiveVehicleId =
    txType === 'expense' ? (vehicleChoiceManual ? vehicleId : autoVehicleId) : null;

  const inferredVehicleKind: VehicleExpenseKind =
    effectiveCategoryId === 'cat_fuel'
      ? 'fuel'
      : effectiveCategoryId === 'cat_car_ins'
        ? 'insurance'
        : effectiveCategoryId === 'cat_parking'
          ? 'parking'
          : 'maintenance';
  const effectiveVehicleExpenseKind = vehicleChoiceManual
    ? vehicleExpenseKind
    : inferredVehicleKind;

  const isVehicleRelevant =
    activeVehicles.length > 0 && (effectiveVehicleId !== null || isCarCategory);
  const showQuickVehiclePill = txType === 'expense' && (isCarCategory || effectiveVehicleId !== null);

  const vehiclePillProgress = useSharedValue(showQuickVehiclePill ? 1 : 0);
  useEffect(() => {
    vehiclePillProgress.set(
      reducedMotion
        ? showQuickVehiclePill
          ? 1
          : 0
        : withTiming(showQuickVehiclePill ? 1 : 0, {
            duration: 180,
            easing: Easing.out(Easing.cubic),
          }),
    );
  }, [showQuickVehiclePill, reducedMotion, vehiclePillProgress]);

  const wideVehiclePillAnim = useAnimatedStyle(() => ({
    height: vehiclePillProgress.value * 44,
    opacity: vehiclePillProgress.value,
    overflow: 'hidden',
  }));

  const selectedVehicle = useMemo(
    () =>
      effectiveVehicleId
        ? activeVehicles.find((v) => v.id === effectiveVehicleId) ?? null
        : null,
    [activeVehicles, effectiveVehicleId],
  );

  const currencyInfo = getCurrencyInfo(currencyCode);

  const formattedHeroAmount = useMemo(() => {
    if (!amountInput) {
      return currencyInfo.symbolPosition === 'prefix'
        ? `${currencyInfo.symbol}0`
        : `0 ${currencyInfo.symbol}`;
    }
    const [intPartRaw, decPart] = amountInput.split('.');
    const intNum = Number.parseInt(intPartRaw || '0', 10);
    const formattedInt = Number.isFinite(intNum) ? intNum.toLocaleString('en-US') : '0';
    const joined = decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
    return currencyInfo.symbolPosition === 'prefix'
      ? `${currencyInfo.symbol}${joined}`
      : `${joined} ${currencyInfo.symbol}`;
  }, [amountInput, currencyInfo]);

  const handleAddTag = () => {
    const clean = tagDraft.trim().replace(/^#/, '');
    if (!clean) return;
    if (!tags.includes(clean)) {
      setTags([...tags, clean]);
    }
    setTagDraft('');
  };

  const liveAmountMinor = useMemo(
    () => parseAmountToMinor(amountInput, currencyCode),
    [amountInput, currencyCode],
  );

  const matchedRecurring = useMemo(
    () =>
      findMatchingRecurringRule({
        rules: recurringRules,
        occurrences: recurringOccurrences,
        txType,
        merchant,
        notes,
        amountMinor: liveAmountMinor,
        currencyCode,
        dateKey,
      }),
    [recurringRules, recurringOccurrences, txType, merchant, notes, liveAmountMinor, currencyCode, dateKey],
  );

  const isLinkingMatchedRecurring = Boolean(
    matchedRecurring &&
      dismissedLinkRuleId !== matchedRecurring.rule.id &&
      (matchedRecurring.isNearDeadline || explicitLinkRuleId === matchedRecurring.rule.id),
  );

  const newSubSuggestion = useMemo(
    () =>
      matchedRecurring
        ? null
        : detectNewSubscriptionSuggestion({
            merchant,
            notes,
            categoryId: effectiveCategoryId,
            txType,
            existingRules: recurringRules,
          }),
    [matchedRecurring, merchant, notes, effectiveCategoryId, txType, recurringRules],
  );

  const handleSave = async (addAnother: boolean, duplicateAccepted = false) => {
    if (closingRef.current || receiptScan.busy || receiptSaving.current) return;
    if (capture && (!captureScope || !captureAuthorized?.() || captureSaving.current || captureSaved.current)) return;
    if (capture && !duplicateAccepted && (useFinanceStore.getState().transactions.some(transaction => candidateMatches(capture, transaction)) ||
      (captureScope && useCaptureInbox.getState()[captureScope]?.items.some(item =>
        item.id !== capture.id && item.status !== 'ignored' && possibleCrossSourceDuplicate(capture, item))))) {
      showConfirm({ title: 'Possible duplicate', message: 'A similar payment is already in Activity or Smart Capture. Check it before saving.',
        confirmLabel: 'Save anyway', onConfirm: () => handleSave(false, true) });
      return;
    }
    setErrorMsg(null);
    if (receiptNeedsCurrency) {
      setErrorMsg('Choose the receipt currency before saving.');
      setCurrencyPickerOpen(true);
      return;
    }
    if (receiptNeedsCategory) {
      setErrorMsg('Choose an active category before saving this receipt.');
      setCategoryPickerOpen(true);
      return;
    }
    if (activeAccounts.length === 0) {
      setErrorMsg('Create an account first before logging transactions.');
      return;
    }
    if (parsedAmountMinor <= 0) {
      haptics.error();
      setErrorMsg('Enter an amount greater than zero.');
      return;
    }
    if (!accountId) {
      setErrorMsg('Please select an account.');
      return;
    }
    if (txType === 'transfer') {
      if (!toAccountId || toAccountId === accountId) {
        haptics.error();
        setErrorMsg('Select a different destination account for transfers.');
        return;
      }
    }
    if (isAccountCrossCurrency && effectiveRateToAccount === null) {
      haptics.error();
      setErrorMsg(
        `Enter an exchange rate (${currencyCode} → ${accountCurrency}) or choose a ${currencyCode} account.`,
      );
      return;
    }

    if (capture) {
      if (!acquireCaptureReview(capture.ledgerId)) return;
      captureSaving.current = true;
    }
    const receiptScope = receiptReview?.scope;
    if (receiptReview) receiptSaving.current = true;
    setSubmitting(true);
    try {
      // Save custom FX rate if user entered one and toggled persistence (or needed for non-base account conversion)
      const mustPersistForAccount =
        isAccountCrossCurrency &&
        !resolvedAccountRateObj &&
        fxPromptTargetCurrency.toUpperCase() !== baseCurrency.toUpperCase();
      if (needsFxPrompt && parsedCustomRate !== null && (saveCustomRate || mustPersistForAccount)) {
        if (isInverseNaturalRate) {
          await setExchangeRate(fxPromptTargetCurrency, currencyCode, parsedCustomRate, 'manual');
        } else {
          await setExchangeRate(currencyCode, fxPromptTargetCurrency, parsedCustomRate, 'manual');
        }
      }

      // Build ISO timestamp from selected date & time
      const [y, m, d] = dateKey.split('-').map(Number);
      const [hh, mm] = timeStr.split(':').map(Number);
      const occurredDate = new Date(
        y || new Date().getFullYear(),
        (m || 1) - 1,
        d || 1,
        Number.isFinite(hh) ? hh : 12,
        Number.isFinite(mm) ? mm : 0,
      );
      const occurredAt = Number.isNaN(occurredDate.getTime())
        ? new Date().toISOString()
        : occurredDate.toISOString();

      const chosenCat = categories.find((c) => c.id === effectiveCategoryId);
      const resolvedMerchant =
        merchant.trim() ||
        (txType === 'transfer'
          ? `Transfer to ${selectedToAccount?.name ?? 'Account'}`
          : txType === 'adjustment'
            ? 'Balance Adjustment'
            : chosenCat?.name ?? 'Transaction');

      let toAmountMinor: number | null = null;
      let toCurrencyCode: string | null = null;
      if (txType === 'transfer' && selectedToAccount) {
        toCurrencyCode = selectedToAccount.currencyCode;
        if (isCrossCurrencyTransfer) {
          const parsedTo = parseAmountToMinor(toAmountInput, selectedToAccount.currencyCode);
          if (parsedTo && parsedTo > 0) {
            toAmountMinor = parsedTo;
          } else {
            const pairRate = resolveExchangeRate(
              currencyCode,
              selectedToAccount.currencyCode,
              useFinanceStore.getState().exchangeRates,
            );
            const convertedDest = convertMinorAmount(
              parsedAmountMinor,
              currencyCode,
              selectedToAccount.currencyCode,
              pairRate?.rate,
            );
            if (convertedDest == null || convertedDest <= 0) {
              throw new Error(
                `Enter the destination amount in ${selectedToAccount.currencyCode} or save an exchange rate from ${currencyCode} to ${selectedToAccount.currencyCode}.`,
              );
            }
            toAmountMinor = convertedDest;
          }
        } else {
          toAmountMinor = parsedAmountMinor;
        }
      }

      const fuelLiters = fuelLitersInput.trim()
        ? Number.parseFloat(fuelLitersInput.replace(/,/g, ''))
        : null;
      const fuelPriceMinor = fuelPriceInput.trim()
        ? parseAmountToMinor(fuelPriceInput, currencyCode)
        : null;
      const odometerKm = odometerInput.trim()
        ? Number.parseInt(odometerInput.replace(/,/g, ''), 10)
        : null;

      if (capture && (!captureAuthorized?.() || useFinanceStore.getState().settings.hideBalances)) {
        throw new Error('Unlock Pochette to continue reviewing this capture.');
      }
      if (receiptReview && receiptScope !== getActiveVoiceScope()) {
        throw new Error('The active profile changed. Scan the receipt again.');
      }
      if (receiptReview && !canAccessReceipt()) {
        throw new Error('Unlock Pochette to continue reviewing this receipt.');
      }
      if (receiptReview && receiptKind) {
        const current = resolveReceiptCategory(
          useFinanceStore.getState().categories, receiptKind, subcategoryId ?? effectiveCategoryId,
        );
        if (!current || current.categoryId !== effectiveCategoryId) {
          throw new Error('This category has changed. Choose an active category before saving.');
        }
      }
      const linkedRuleMatch =
        isLinkingMatchedRecurring && matchedRecurring ? matchedRecurring : null;

      const txPayload = {
        id: capture?.ledgerId,
        type: txType,
        amountMinor: parsedAmountMinor,
        adjustmentSign: txType === 'adjustment' ? adjustmentSign : null,
        currencyCode,
        exchangeRate: isForeignCurrency ? effectiveRateToBase : 1,
        accountId,
        toAccountId: txType === 'transfer' ? toAccountId : null,
        toAmountMinor,
        toCurrencyCode,
        categoryId: txType === 'expense' || txType === 'income' ? effectiveCategoryId : null,
        subcategoryId: txType === 'expense' || txType === 'income' ? subcategoryId : null,
        merchant: resolvedMerchant,
        notes: notes.trim() || null,
        tags,
        occurredAt,
        recurringId: linkedRuleMatch?.rule.id ?? null,
        recurringOccurrenceDate: linkedRuleMatch?.dueDate ?? null,
        vehicleId: effectiveVehicleId,
        vehicleExpenseKind: effectiveVehicleId ? effectiveVehicleExpenseKind : null,
        fuelLiters: effectiveVehicleId && Number.isFinite(fuelLiters) ? fuelLiters : null,
        fuelPricePerLiterMinor: effectiveVehicleId ? fuelPriceMinor : null,
        odometerKm: effectiveVehicleId && Number.isFinite(odometerKm) ? odometerKm : null,
        isFullTank:
          effectiveVehicleId && effectiveVehicleExpenseKind === 'fuel' ? isFullTank : null,
      };
      const resolvedSplits =
        txType === 'expense' && splitConfig.participants.length > 0
          ? resolveSplitParticipantsForAmount(splitConfig, parsedAmountMinor).filter(
              (s) => s.amountMinor > 0,
            )
          : [];
      const splitSum = resolvedSplits.reduce((sum, s) => sum + s.amountMinor, 0);
      if (splitSum > parsedAmountMinor) {
        throw new Error('Split amounts exceed the total expense. Tap Split to adjust.');
      }
      const saved =
        resolvedSplits.length > 0
          ? (await addTransactionWithSplits(txPayload, resolvedSplits)).transaction
          : await addTransaction(txPayload);

      if (linkedRuleMatch) {
        await markRecurringOccurrencePaidByTransaction(
          linkedRuleMatch.rule.id,
          linkedRuleMatch.dueDate,
          saved.id,
        );
      } else if (saveAsRecurring && txType !== 'adjustment') {
        await addRecurringRule({
          title: resolvedMerchant,
          type: txType,
          amountMinor: parsedAmountMinor,
          currencyCode,
          categoryId: txType === 'expense' || txType === 'income' ? effectiveCategoryId : null,
          accountId,
          toAccountId: txType === 'transfer' ? toAccountId : null,
          frequency: recurringFreq,
          startDate: dateKey,
          reminderDaysBefore: 2,
          isSubscription:
            effectiveCategoryId === 'cat_subscriptions' || Boolean(newSubSuggestion),
          notes: notes.trim() || null,
        });
      }

      if (receiptReview?.feedbackKey && receiptKind === receiptReview.kind &&
          normalizeReceiptName(merchant.trim()) === normalizeReceiptName(receiptReview.draft.merchant ?? '') &&
          receiptScope === getActiveVoiceScope() &&
          resolveReceiptCategory(useFinanceStore.getState().categories, receiptKind, saved.subcategoryId ?? saved.categoryId)) {
        const corrected = saved.subcategoryId ?? saved.categoryId;
        const suggested = receiptReview.category?.subcategoryId ?? receiptReview.category?.categoryId;
        if (corrected && corrected !== suggested) void writeReceiptFeedback(receiptReview.feedbackKey, corrected);
      }

      if (capture && captureScope) {
        captureSaved.current = true;
        await confirmCapture(captureScope, capture, saved).catch(() => {
          showAlert('Transaction saved', 'The inbox status could not be updated. Check Activity before retrying.');
        });
        haptics.success();
        safeGoBack('/(tabs)');
        return;
      }

      haptics.success();

      if (addAnother) {
        if (receiptReview) {
          setReceiptReview(undefined);
          setReceiptCurrencyConfirmed(false);
          setDateKey(toDateKey(new Date()));
          setCurrencyCode(selectedAccount?.currencyCode ?? settings.lastUsedCurrency ?? settings.baseCurrency);
          setCurrencyManuallyChosen(false);
          setCategoryId(null);
          setSubcategoryId(null);
          receiptScan.clearError();
        }
        setAmountInput('');
        setCustomRateInput('');
        setCurrencyManuallyChosen(false);
        setMerchant('');
        setNotes('');
        setToAmountInput('');
        setFuelLitersInput('');
        setFuelPriceInput('');
        setOdometerInput('');
        setIsFullTank(false);
        setShowVehicleExtras(false);
        setVehicleChoiceManual(false);
        setSaveAsRecurring(false);
        setDismissedLinkRuleId(null);
        setExplicitLinkRuleId(null);
      } else {
        closeWithAnimation();
      }
    } catch (err) {
      haptics.error();
      const msg = err instanceof Error ? err.message : 'Unable to save transaction.';
      setErrorMsg(msg);
      if (activeAccounts.length === 0) {
        showAlert('Account required', 'Please create an account first.');
      }
    } finally {
      if (capture) releaseCaptureReview(capture.ledgerId);
      captureSaving.current = false;
      receiptSaving.current = false;
      setSubmitting(false);
    }
  };

  const quickCategories = rankedQuickCategories.slice(0, 5);
  const selectedCategoryObj = visibleCategories.find((cat) => cat.id === effectiveCategoryId);
  if (selectedCategoryObj && !quickCategories.includes(selectedCategoryObj) && quickCategories.length > 0) {
    quickCategories[quickCategories.length - 1] = selectedCategoryObj;
  }

  const [mobilePagerWidth, setMobilePagerWidth] = useState(windowWidth);
  const mobilePagerWidthSV = useSharedValue(windowWidth);
  const modePagerProgress = useSharedValue(mode === 'detailed' ? 1 : 0);
  const modeDragStartProgress = useSharedValue(mode === 'detailed' ? 1 : 0);
  const gestureCommittedIdxSV = useSharedValue(-1);

  useEffect(() => {
    mobilePagerWidthSV.set(mobilePagerWidth);
  }, [mobilePagerWidth, mobilePagerWidthSV]);

  useEffect(() => {
    const target = mode === 'detailed' ? 1 : 0;
    if (gestureCommittedIdxSV.value === target) {
      gestureCommittedIdxSV.set(-1);
      return;
    }
    gestureCommittedIdxSV.set(-1);
    if (reducedMotion) {
      modePagerProgress.set(target);
    } else {
      modePagerProgress.set(withSpring(target, ENTRY_PAGER_SPRING));
    }
  }, [gestureCommittedIdxSV, mode, modePagerProgress, reducedMotion]);

  const switchEntryMode = useCallback((next: EntryMode) => {
    setMode((prev) => {
      if (prev !== next) {
        haptics.selection();
      }
      return next;
    });
    if (next === 'quick') {
      setTxType((prev) => (prev === 'adjustment' ? 'expense' : prev));
    }
  }, []);

  const modeSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!isWideLayout && !submitting && !noteOpen && Platform.OS !== 'web')
        .activeOffsetX([-14, 14])
        .failOffsetY([-18, 18])
        .onStart(() => {
          'worklet';
          cancelAnimation(modePagerProgress);
          modeDragStartProgress.set(modePagerProgress.value);
        })
        .onUpdate((e) => {
          'worklet';
          const w = mobilePagerWidthSV.value;
          if (w <= 0 || reducedMotion) return;
          const raw = modeDragStartProgress.value - e.translationX / w;
          modePagerProgress.set(Math.max(0, Math.min(1, raw)));
        })
        .onEnd((e) => {
          'worklet';
          const w = mobilePagerWidthSV.value;
          const baseIdx = Math.round(modeDragStartProgress.value);
          const left = w > 0 && (e.translationX < -w * 0.2 || (e.translationX < -20 && e.velocityX < -320));
          const right = w > 0 && (e.translationX > w * 0.2 || (e.translationX > 20 && e.velocityX > 320));
          const targetIdx = Math.max(0, Math.min(1, baseIdx + (left ? 1 : right ? -1 : 0)));
          gestureCommittedIdxSV.set(targetIdx);
          if (reducedMotion) {
            modePagerProgress.set(targetIdx);
          } else {
            const rawVel = w > 0 ? -e.velocityX / w : 0;
            const velocity = Math.max(-4, Math.min(4, rawVel));
            modePagerProgress.set(withSpring(targetIdx, { ...ENTRY_PAGER_SPRING, velocity }));
          }
          scheduleOnRN(switchEntryMode, targetIdx === 1 ? 'detailed' : 'quick');
        })
        .onFinalize((_, success) => {
          'worklet';
          if (success) return;
          const snapIdx = Math.max(0, Math.min(1, Math.round(modePagerProgress.value)));
          gestureCommittedIdxSV.set(snapIdx);
          modePagerProgress.set(reducedMotion ? snapIdx : withSpring(snapIdx, ENTRY_PAGER_SPRING));
          scheduleOnRN(switchEntryMode, snapIdx === 1 ? 'detailed' : 'quick');
        }),
    [
      gestureCommittedIdxSV,
      isWideLayout,
      mobilePagerWidthSV,
      modeDragStartProgress,
      modePagerProgress,
      noteOpen,
      reducedMotion,
      submitting,
      switchEntryMode,
    ],
  );

  const mobilePagerTrackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -modePagerProgress.value * mobilePagerWidthSV.value }],
  }));

  const quickPaneAnimStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    const d = Math.abs(modePagerProgress.value - 0);
    return {
      opacity: interpolate(d, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(d, [0, 1], [1, 0.96], Extrapolation.CLAMP) },
        { translateY: interpolate(d, [0, 1], [0, 8], Extrapolation.CLAMP) },
      ],
    };
  }, [reducedMotion]);

  const detailedPaneAnimStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] };
    const d = Math.abs(modePagerProgress.value - 1);
    return {
      opacity: interpolate(d, [0, 0.65, 1], [1, 0.68, 0.42], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(d, [0, 1], [1, 0.96], Extrapolation.CLAMP) },
        { translateY: interpolate(d, [0, 1], [0, 8], Extrapolation.CLAMP) },
      ],
    };
  }, [reducedMotion]);

  const vehicleExtrasSummary = useMemo(() => {
    const parts: string[] = [];
    if (odometerInput.trim()) parts.push(`${odometerInput.trim()} km`);
    if (effectiveVehicleExpenseKind === 'fuel') {
      if (fuelLitersInput.trim()) parts.push(`${fuelLitersInput.trim()} L`);
      if (isFullTank) parts.push('Full tank');
    }
    return parts.join(', ');
  }, [effectiveVehicleExpenseKind, fuelLitersInput, isFullTank, odometerInput]);

  const openNoteSheet = useCallback(() => {
    if (isWideLayout) {
      setWideNoteOpen(true);
    } else {
      noteRef.current?.open();
    }
  }, [isWideLayout]);

  const renderCategory = (cat: (typeof visibleCategories)[number], fillWidth = false) => {
    const active = cat.id === effectiveCategoryId;
    return (
      <Pressable
        key={cat.id}
        accessibilityRole="button"
        accessibilityLabel={cat.name}
        accessibilityState={{ selected: active }}
        onPress={() => {
          haptics.selection();
          selectCategory(cat.id);
          setCategoryPickerOpen(false);
        }}
        style={[
          styles.quickCatIconBtn,
          fillWidth && styles.quickCatIconBtnFill,
          {
            backgroundColor: active ? `${cat.color}24` : colors.surface,
            borderColor: active ? cat.color : colors.border,
          },
        ]}
      >
        <AppIcon
          name={cat.icon}
          size={19}
          color={active ? cat.color : colors.textSecondary}
        />
      </Pressable>
    );
  };

  const finishSwipeDismiss = useCallback(() => {
    haptics.light();
    safeGoBack('/(tabs)');
  }, []);

  useEffect(() => {
    return registerEscapeHandler(closeWithAnimation);
  }, [closeWithAnimation]);

  const handleSaveRef = useRef(handleSave);
  useEffect(() => {
    handleSaveRef.current = handleSave;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const anySubModalOpen =
      currencyPickerOpen ||
      datePickerOpen ||
      categoryPickerOpen ||
      accountPickerTarget !== null ||
      recurringPickerOpen ||
      vehiclePickerOpen ||
      noteOpen ||
      wideNoteOpen ||
      editingQuickRate;

    const onKeyDown = (event: KeyboardEvent) => {
      if (submitting || anySubModalOpen || event.isComposing) return;
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      const tag = (target?.tagName ?? '').toUpperCase();

      if (event.key === 'Enter') {
        if (event.altKey || event.shiftKey) return;
        const isCmdOrCtrl = event.metaKey || event.ctrlKey;
        if (!isCmdOrCtrl) {
          // Let buttons, links, selects, and multiline textareas handle plain Enter natively
          if (
            tag === 'TEXTAREA' ||
            tag === 'SELECT' ||
            tag === 'BUTTON' ||
            tag === 'A' ||
            target?.isContentEditable
          ) {
            return;
          }
        }
        event.preventDefault();
        void handleSaveRef.current(false);
        return;
      }

      if (mode !== 'quick') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        setAmountInput((prev) => {
          if (prev === '0') return event.key;
          if (prev.length >= 12) return prev;
          return prev + event.key;
        });
      } else if (event.key === '.') {
        event.preventDefault();
        setAmountInput((prev) => (prev.includes('.') ? prev : `${prev || '0'}.`));
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        setAmountInput((prev) => (prev.length <= 1 ? '' : prev.slice(0, -1)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    accountPickerTarget,
    categoryPickerOpen,
    currencyPickerOpen,
    datePickerOpen,
    editingQuickRate,
    mode,
    noteOpen,
    recurringPickerOpen,
    submitting,
    vehiclePickerOpen,
    wideNoteOpen,
  ]);

  const headerDismissGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!submitting && !isWideLayout)
        .activeOffsetY(IS_IOS ? 18 : 10)
        .failOffsetX([-20, 20])
        .onStart(() => {
          'worklet';
          if (!IS_IOS) return;
          if (isClosingSV.value) return;
          headerPanActiveSV.set(true);
        })
        .onUpdate((e) => {
          'worklet';
          if (IS_IOS && (isClosingSV.value || !headerPanActiveSV.value)) return;
          if (e.translationY > 0) {
            translateY.set(e.translationY);
            backdropOpacity.set(Math.max(0, 1 - e.translationY / (sheetHeight * 0.7)));
          } else {
            translateY.set(e.translationY * 0.12);
          }
        })
        .onEnd((e) => {
          'worklet';
          if (IS_IOS) {
            if (isClosingSV.value || !headerPanActiveSV.value) return;
            headerPanActiveSV.set(false);
          }
          if (e.translationY > 96 || (e.translationY > 32 && e.velocityY > 550)) {
            if (IS_IOS) isClosingSV.set(true);
            backdropOpacity.set(withTiming(0, { duration: 180 }));
            translateY.set(
              withTiming(
                sheetHeight,
                { duration: 210, easing: Easing.in(Easing.cubic) },
                (finished) => {
                  'worklet';
                  if (finished || IS_IOS) scheduleOnRN(finishSwipeDismiss);
                },
              ),
            );
          } else {
            translateY.set(withSpring(0, MOTION.springSnappy));
            backdropOpacity.set(withTiming(1, { duration: 160 }));
          }
        })
        .onFinalize((_, success) => {
          'worklet';
          if (IS_IOS) {
            const wasActive = headerPanActiveSV.value;
            headerPanActiveSV.set(false);
            if (!wasActive || isClosingSV.value) return;
          }
          if (!success && translateY.value > 0) {
            translateY.set(withSpring(0, MOTION.springSnappy));
            backdropOpacity.set(withTiming(1, { duration: 160 }));
          }
        }),
    [backdropOpacity, finishSwipeDismiss, headerPanActiveSV, isClosingSV, isWideLayout, sheetHeight, submitting, translateY],
  );

  const heroDismissGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!submitting && !isWideLayout)
        .activeOffsetY(10)
        .failOffsetX([-20, 20])
        .onStart(() => {
          'worklet';
          if (!IS_IOS) return;
          if (isClosingSV.value) return;
          heroPanActiveSV.set(true);
        })
        .onUpdate((e) => {
          'worklet';
          if (IS_IOS && (isClosingSV.value || !heroPanActiveSV.value)) return;
          if (e.translationY > 0) {
            translateY.set(e.translationY);
            backdropOpacity.set(Math.max(0, 1 - e.translationY / (sheetHeight * 0.7)));
          } else {
            translateY.set(e.translationY * 0.12);
          }
        })
        .onEnd((e) => {
          'worklet';
          if (IS_IOS) {
            if (isClosingSV.value || !heroPanActiveSV.value) return;
            heroPanActiveSV.set(false);
          }
          if (e.translationY > 96 || (e.translationY > 32 && e.velocityY > 550)) {
            if (IS_IOS) isClosingSV.set(true);
            backdropOpacity.set(withTiming(0, { duration: 180 }));
            translateY.set(
              withTiming(
                sheetHeight,
                { duration: 210, easing: Easing.in(Easing.cubic) },
                (finished) => {
                  'worklet';
                  if (finished || IS_IOS) scheduleOnRN(finishSwipeDismiss);
                },
              ),
            );
          } else {
            translateY.set(withSpring(0, MOTION.springSnappy));
            backdropOpacity.set(withTiming(1, { duration: 160 }));
          }
        })
        .onFinalize((_, success) => {
          'worklet';
          if (IS_IOS) {
            const wasActive = heroPanActiveSV.value;
            heroPanActiveSV.set(false);
            if (!wasActive || isClosingSV.value) return;
          }
          if (!success && translateY.value > 0) {
            translateY.set(withSpring(0, MOTION.springSnappy));
            backdropOpacity.set(withTiming(1, { duration: 160 }));
          }
        }),
    [backdropOpacity, finishSwipeDismiss, heroPanActiveSV, isClosingSV, isWideLayout, sheetHeight, submitting, translateY],
  );

  const wideDialogWidth = Math.min(880, Math.max(600, contentWidth - (isShortWide ? 24 : 48)));
  const wideDialogHeight = Math.min(
    mode === 'quick' ? (isShortWide ? 470 : 548) : (isShortWide ? 520 : 640),
    Math.max(380, Math.round(windowHeight * 0.9)),
  );
  const dialogHeightSV = useSharedValue(wideDialogHeight);

  useEffect(() => {
    if (!isWideLayout) return;
    if (reducedMotion) {
      dialogHeightSV.set(wideDialogHeight);
    } else {
      dialogHeightSV.set(
        withTiming(wideDialogHeight, {
          duration: 240,
          easing: Easing.out(Easing.cubic),
        }),
      );
    }
  }, [dialogHeightSV, isWideLayout, reducedMotion, wideDialogHeight]);

  const sheetAnimStyle = useAnimatedStyle(() => {
    if (isWideLayout) {
      return {
        height: dialogHeightSV.value,
        transform: [{ translateY: Math.max(0, translateY.value) }],
      };
    }
    const radius = interpolate(translateY.value, [0, 40], [0, 24], 'clamp');
    return {
      transform: [{ translateY: Math.max(0, translateY.value) }],
      borderTopLeftRadius: radius,
      borderTopRightRadius: radius,
    };
  }, [isWideLayout]);

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const handleToggleLinkedRecurring = (next: boolean) => {
    if (!matchedRecurring) return;
    haptics.selection();
    if (next) {
      setDismissedLinkRuleId(null);
      setExplicitLinkRuleId(matchedRecurring.rule.id);
      setSaveAsRecurring(false);
    } else {
      setDismissedLinkRuleId(matchedRecurring.rule.id);
      setExplicitLinkRuleId(null);
    }
  };

  const handleToggleSuggestedSubscription = () => {
    if (!newSubSuggestion) return;
    haptics.selection();
    const next = !saveAsRecurring;
    setSaveAsRecurring(next);
    if (next) {
      setRecurringFreq(newSubSuggestion.suggestedFrequency);
      if (txType === 'expense' && categories.some((c) => c.id === 'cat_subscriptions' && !c.deletedAt)) {
        setCategoryId('cat_subscriptions');
        setSubcategoryId(null);
      }
    }
  };

  const smartRecurringBannerNode = matchedRecurring ? (
    <View
      style={[
        styles.smartRecurringBanner,
        {
          backgroundColor: isLinkingMatchedRecurring ? colors.accentSoft : colors.surfaceSubtle,
          borderColor: isLinkingMatchedRecurring ? colors.accent : colors.border,
        },
      ]}
    >
      <SubscriptionBrandBadge
        title={matchedRecurring.rule.title}
        isSubscription={matchedRecurring.rule.isSubscription}
        size={34}
      />
      <View style={styles.smartRecurringCopy}>
        <View style={styles.smartRecurringTitleRow}>
          <Text
            style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700', flexShrink: 1 }]}
            numberOfLines={1}
          >
            {matchedRecurring.rule.title}
          </Text>
          <Badge
            label={matchedRecurring.dueLabel}
            tone={matchedRecurring.daysFromDue > 0 ? 'warning' : 'accent'}
            size="sm"
          />
        </View>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {isLinkingMatchedRecurring
            ? 'Linked (marks this cycle paid on save)'
            : 'Tap switch to mark this recurring cycle paid'}
        </Text>
      </View>
      <AccentSwitch
        value={isLinkingMatchedRecurring}
        size="sm"
        onValueChange={handleToggleLinkedRecurring}
        accessibilityLabel={`Link payment to ${matchedRecurring.rule.title}`}
      />
    </View>
  ) : newSubSuggestion ? (
    <Pressable
      onPress={handleToggleSuggestedSubscription}
      style={({ pressed }) => [
        styles.smartRecurringBanner,
        {
          backgroundColor: saveAsRecurring
            ? colors.accentSoft
            : pressed
              ? colors.surfacePressed
              : colors.surfaceSubtle,
          borderColor: saveAsRecurring ? colors.accent : colors.border,
        },
      ]}
    >
      <SubscriptionBrandBadge title={newSubSuggestion.brandLabel} isSubscription size={34} />
      <View style={styles.smartRecurringCopy}>
        <Text
          style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}
          numberOfLines={1}
        >
          {newSubSuggestion.brandLabel} looks like a subscription
        </Text>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {saveAsRecurring
            ? `Will track ${newSubSuggestion.suggestedFrequency} in Recurring`
            : `Tap to track ${newSubSuggestion.suggestedFrequency} automatically`}
        </Text>
      </View>
      <View
        style={[
          styles.smartRecurringPill,
          {
            backgroundColor: saveAsRecurring ? colors.accent : colors.surface,
            borderColor: saveAsRecurring ? colors.accent : colors.borderStrong,
          },
        ]}
      >
        <Text
          style={[
            TYPOGRAPHY.caption,
            {
              color: saveAsRecurring ? colors.onAccent : colors.textPrimary,
              fontWeight: '600',
            },
          ]}
        >
          {saveAsRecurring ? 'Tracked' : 'Track'}
        </Text>
      </View>
    </Pressable>
  ) : null;

  const recurringBarNode =
    txType !== 'adjustment' ? (
      <View
        style={[
          styles.quickRecurringBar,
          isWideLayout && styles.quickRecurringBarWide,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}
      >
        <Pressable
          onPress={() => {
            haptics.selection();
            if (saveAsRecurring) {
              setRecurringPickerOpen(true);
            } else {
              setSaveAsRecurring(true);
              setRecurringPickerOpen(true);
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Configure recurring frequency"
          style={styles.quickRecurringLeft}
        >
          <Repeat
            size={15}
            color={saveAsRecurring ? colors.textPrimary : colors.textTertiary}
            strokeWidth={1.9}
          />
          <SelectionLabel
            selected={saveAsRecurring}
            style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '500' }]}
            selectedStyle={{ color: colors.textPrimary, fontWeight: '600' }}
          >
            Recurring
          </SelectionLabel>
          {saveAsRecurring ? (
            <View
              style={[
                styles.freqBadge,
                { backgroundColor: colors.surface, borderColor: colors.borderStrong },
              ]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                {RECURRENCE_FREQUENCIES.find((f) => f.value === recurringFreq)?.label}
              </Text>
              <ChevronDown size={12} color={colors.textTertiary} strokeWidth={2} />
            </View>
          ) : null}
        </Pressable>

        <AccentSwitch
          value={saveAsRecurring}
          size="sm"
          onValueChange={(next) => {
            haptics.selection();
            setSaveAsRecurring(next);
            if (next) setRecurringPickerOpen(true);
          }}
          accessibilityLabel="Toggle recurring payment"
        />
      </View>
    ) : null;

  const quickAttacherPillsNode = (
    <>
      {txType === 'expense'
        ? (() => {
            const activeSplits = resolveSplitParticipantsForAmount(
              splitConfig,
              parsedAmountMinor ?? 0,
            );
            const splitCount = activeSplits.length;
            const owedMinor = activeSplits.reduce((s, p) => s + p.amountMinor, 0);
            const overTotal =
              splitCount > 0 && (parsedAmountMinor ?? 0) > 0 && owedMinor > (parsedAmountMinor ?? 0);
            return (
              <Animated.View
                layout={
                  reducedMotion
                    ? undefined
                    : LinearTransition.duration(220).easing(Easing.out(Easing.cubic))
                }
              >
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setSplitSheetOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    splitCount > 0
                      ? `Split with ${splitCount} ${splitCount === 1 ? 'person' : 'people'}`
                      : 'Split expense'
                  }
                  style={({ pressed }) => [
                    styles.quickVehiclePill,
                    {
                      marginTop: 0,
                      backgroundColor: overTotal
                        ? colors.expenseSoft
                        : splitCount > 0
                          ? colors.accentSoft
                          : pressed
                            ? colors.surfacePressed
                            : colors.surfaceSubtle,
                      borderColor: overTotal
                        ? colors.expense
                        : splitCount > 0
                          ? colors.accent
                          : colors.border,
                    },
                  ]}
                >
                  <Users
                    size={12}
                    color={
                      overTotal
                        ? colors.expense
                        : splitCount > 0
                          ? colors.accent
                          : colors.textSecondary
                    }
                    strokeWidth={1.9}
                  />
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: overTotal
                          ? colors.expense
                          : splitCount > 0
                            ? colors.accent
                            : colors.textPrimary,
                        fontWeight: splitCount > 0 ? '600' : '500',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {overTotal
                      ? 'Split exceeds'
                      : splitCount > 0
                        ? `Split · ${splitCount}`
                        : 'Split'}
                  </Text>
                  <ChevronDown
                    size={12}
                    color={
                      overTotal
                        ? colors.expense
                        : splitCount > 0
                          ? colors.accent
                          : colors.textTertiary
                    }
                    strokeWidth={2}
                  />
                </Pressable>
              </Animated.View>
            );
          })()
        : null}

      {showQuickVehiclePill ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          exiting={reducedMotion ? undefined : FadeOut.duration(140)}
          layout={
            reducedMotion
              ? undefined
              : LinearTransition.duration(220).easing(Easing.out(Easing.cubic))
          }
        >
          <Pressable
            onPress={() => {
              haptics.selection();
              setVehiclePickerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={
              selectedVehicle ? `Vehicle, ${selectedVehicle.name}` : 'Link a vehicle'
            }
            style={({ pressed }) => [
              styles.quickVehiclePill,
              {
                marginTop: 0,
                maxWidth: 160,
                backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Car
              size={12}
              color={selectedVehicle ? colors.textSecondary : colors.textTertiary}
              strokeWidth={1.9}
            />
            <Text
              style={[
                TYPOGRAPHY.caption,
                {
                  color: selectedVehicle ? colors.textPrimary : colors.textTertiary,
                  fontWeight: '500',
                },
              ]}
              numberOfLines={1}
            >
              {selectedVehicle
                ? selectedVehicle.name
                : activeVehicles.length === 0
                  ? 'Link a vehicle'
                  : 'No vehicle'}
            </Text>
            <ChevronDown size={12} color={colors.textTertiary} strokeWidth={2} />
          </Pressable>
        </Animated.View>
      ) : null}
    </>
  );

  return (
    <GestureHandlerRootView
      style={[
        styles.modalRoot,
        isWideLayout && styles.desktopModalRoot,
        isShortWide && styles.shortWideModalRoot,
      ]}
    >
      <Animated.View
        pointerEvents={isWideLayout ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdropAnimStyle]}
      >
        {isWideLayout ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeWithAnimation}
            accessibilityRole="button"
            accessibilityLabel="Close dialog"
          />
        ) : null}
      </Animated.View>
      <Animated.View
        style={[
          isWideLayout ? styles.wideSheetContainer : styles.sheetContainer,
          isWideLayout && {
            width: wideDialogWidth,
            borderColor: colors.borderStrong,
          },
          { backgroundColor: colors.background },
          sheetAnimStyle,
        ]}
      >
        <ScreenContainer
          keyboardAvoiding={Platform.OS !== 'android'}
          padded={false}
          edges={isWideLayout ? [] : ['top', 'left', 'right']}
          maxWidth={isWideLayout ? 880 : undefined}
        >
          {isWideLayout ? (
            <View style={[styles.wideTopHeader, { borderBottomColor: colors.hairline }]}>
              <View style={styles.wideHeaderSide}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    closeWithAnimation();
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  style={({ pressed, hovered }) => [
                    styles.closeBtn,
                    {
                      backgroundColor: pressed
                        ? colors.surfacePressed
                        : hovered
                          ? colors.surfaceElevated
                          : colors.surfaceSubtle,
                    },
                  ]}
                >
                  <X size={18} color={colors.textPrimary} strokeWidth={2} />
                </Pressable>
                <Text
                  style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flexShrink: 1 }]}
                  numberOfLines={1}
                >
                  New Entry
                </Text>

                {canScanReceipts && !capture && receiptKind && (
                  <ReceiptScanActions disabled={submitting || receiptScan.busy} onScan={source => { void receiptScan.run(source); }} />
                )}
              </View>

              <View style={[styles.wideHeaderTypeWrap, { width: 296 }]}>
                <SegmentedControl
                  options={DETAILED_TYPE_OPTIONS}
                  value={txType}
                  onChange={setTxType}
                  trailingOptionProgress={modePagerProgress}
                  trailingOptionDisabled={mode === 'quick'}
                  size="sm"
                />
              </View>

              <View style={[styles.wideHeaderSide, styles.wideHeaderSideRight]}>
                <View style={styles.wideHeaderModeWrap}>
                  <SegmentedControl
                    options={MODE_OPTIONS}
                    value={mode}
                    onChange={(next) => {
                      setMode(next);
                      if (next === 'quick' && txType === 'adjustment') {
                        setTxType('expense');
                      }
                    }}
                    size="sm"
                  />
                </View>
              </View>
            </View>
          ) : (
            <GestureDetector gesture={headerDismissGesture}>
              <View>
                <View style={styles.dragHandleArea}>
                  <View style={[styles.dragHandle, { backgroundColor: colors.borderStrong }]} />
                </View>
                <View style={[styles.topHeader, { borderBottomColor: colors.hairline }]}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      closeWithAnimation();
                    }}
                    hitSlop={IS_IOS ? 14 : 10}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
                  >
                    <X size={18} color={colors.textPrimary} strokeWidth={2} />
                  </Pressable>

                  <View style={{ width: 184, flexShrink: 1 }}>
                    <SegmentedControl
                      options={MODE_OPTIONS}
                      value={mode}
                      onChange={(next) => {
                        setMode(next);
                        if (next === 'quick' && txType === 'adjustment') {
                          setTxType('expense');
                        }
                      }}
                      scrollProgress={modePagerProgress}
                      size="sm"
                    />
                  </View>

                  {canScanReceipts && !capture && receiptKind ? (
                    <ReceiptScanActions disabled={submitting || receiptScan.busy} onScan={source => { void receiptScan.run(source); }} />
                  ) : <View style={{ width: 38 }} />}
                </View>

                {/* Transaction Type Switcher — Adjust smoothly slides & fades in live with Quick <-> Detailed */}
                <View style={styles.typeBar}>
                  <SegmentedControl
                    options={DETAILED_TYPE_OPTIONS}
                    value={txType}
                    onChange={setTxType}
                    trailingOptionProgress={modePagerProgress}
                    trailingOptionDisabled={mode === 'quick'}
                    size="sm"
                  />
                </View>
              </View>
            </GestureDetector>
          )}

          {canScanReceipts && !capture && receiptKind && !receiptScan.busy && (receiptReview || receiptScan.error) && (
            <View style={[styles.receiptTools, { borderBottomColor: colors.hairline }]}>
              <Pressable accessibilityRole={!receiptScan.error && (receiptNeedsCurrency || receiptNeedsCategory) ? 'button' : undefined}
                disabled={!!receiptScan.error || (!receiptNeedsCurrency && !receiptNeedsCategory)}
                onPress={() => receiptNeedsCurrency ? setCurrencyPickerOpen(true) : setCategoryPickerOpen(true)}
                style={[styles.receiptNotice, { backgroundColor: receiptScan.error || receiptNeedsCategory || receiptNeedsCurrency ? colors.warningSoft : colors.accentSoft }]}>
                <View style={styles.receiptNoticeText}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    {receiptScan.error ? 'Receipt unavailable' : receiptNeedsCurrency ? 'Choose the receipt currency' : receiptNeedsCategory ? 'Choose a category' : 'Receipt ready to review'}
                  </Text>
                  <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {receiptScan.error ?? (receiptNeedsCurrency ? 'Select which currency was printed on the receipt.' : receiptNeedsCategory ? 'Select the category that best fits this purchase.' : receiptFieldsToCheck ? `Check ${receiptFieldsToCheck} before saving.` : 'Check the details before saving.')}
                  </Text>
                </View>
                {!receiptScan.error && (receiptNeedsCurrency || receiptNeedsCategory) ? (
                  <View style={[styles.receiptNoticeAction, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <ChevronRight size={20} color={colors.textPrimary} />
                  </View>
                ) : null}
              </Pressable>
              {receiptNeedsCategory && !receiptScan.error && (
                <Pressable accessibilityRole="button" onPress={() => openScreen({ pathname: '/settings/categories', params: { create: receiptKind } })}
                  style={styles.receiptCreateCategory}>
                  <Plus size={15} color={colors.accent} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent }]}>Create a category</Text>
                </Pressable>
              )}
              {receiptScan.cameraSettings && (
                <Button title="Open camera settings" size="sm" variant="secondary" onPress={() => { void Linking.openSettings().catch(() => {}); }} />
              )}
            </View>
          )}

      {isWideLayout ? (
        mode === 'quick' ? (
          /* ================ QUICK MODE — HORIZONTAL SPLIT (LAPTOP / TABLET) ================ */
          <Animated.View
            key="wide-quick"
            entering={reducedMotion ? undefined : FadeIn.duration(180)}
            style={styles.quickWideRoot}
          >
            {/* LEFT PANE: Structured Amount Card, Account, Categories, Details */}
            <ScrollView
              style={styles.quickWideLeft}
              contentContainerStyle={[
                styles.quickWideLeftContent,
                isShortWide && styles.quickWideLeftContentCompact,
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Structured Amount Stage Card */}
              <View
                style={[
                  styles.wideAmountCard,
                  isShortWide && styles.wideAmountCardCompact,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <View style={styles.wideAmountTopRow}>
                  <Text style={[TYPOGRAPHY.eyebrow, styles.wideFieldEyebrow, { color: colors.textTertiary }]}>
                    AMOUNT
                  </Text>
                  <View style={styles.wideAmountPills}>
                    {txType === 'transfer' ? (
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          setDatePickerOpen(true);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Date, ${quickDateLabel}`}
                        style={({ pressed, hovered }) => [
                          styles.wideCurrencyBtn,
                          {
                            backgroundColor: pressed
                              ? colors.surfacePressed
                              : hovered
                                ? colors.surfaceElevated
                                : isCustomDate
                                  ? colors.accentSoft
                                  : colors.surface,
                            borderColor: isCustomDate ? colors.accent : colors.borderStrong,
                          },
                        ]}
                      >
                        <Calendar
                          size={12}
                          color={isCustomDate ? colors.accent : colors.textSecondary}
                          strokeWidth={2}
                        />
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                          {quickDateLabel}
                        </Text>
                        <ChevronDown size={13} color={colors.textTertiary} strokeWidth={2} />
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setCurrencyPickerOpen(true);
                      }}
                      style={({ pressed, hovered }) => [
                        styles.wideCurrencyBtn,
                        {
                          backgroundColor: pressed
                            ? colors.surfacePressed
                            : hovered
                              ? colors.surfaceElevated
                              : colors.surface,
                          borderColor: colors.borderStrong,
                        },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
                        {currencyCode.toUpperCase()}
                      </Text>
                      <ChevronDown size={13} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>
                  </View>
                </View>

                <Text
                  style={[
                    styles.heroInputDisplay,
                    styles.heroInputDisplayWide,
                    isShortWide && styles.heroInputDisplayCompact,
                    {
                      color:
                        txType === 'income'
                          ? colors.income
                          : txType === 'transfer'
                            ? colors.transfer
                            : colors.textPrimary,
                    },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.55}
                >
                  {formattedHeroAmount}
                </Text>

                {isAccountCrossCurrency && previewAccountMinor !== null ? (
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
                    ≈ {formatMoney(previewAccountMinor, accountCurrency)} ({selectedAccount?.name})
                  </Text>
                ) : isForeignCurrency && previewBaseMinor !== null ? (
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
                    ≈ {formatMoney(previewBaseMinor, baseCurrency)}
                  </Text>
                ) : null}
              </View>

              {/* Inline missing exchange rate prompt — NEVER guesses! */}
              {needsFxPrompt ? (
                <View
                  style={[
                    styles.fxAlertBox,
                    styles.fxAlertBoxWide,
                    { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                  ]}
                >
                  <View style={styles.fxAlertTop}>
                    <AlertTriangle size={15} color={colors.warning} strokeWidth={2} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                      No {currencyCode}→{fxPromptTargetCurrency} rate saved. Enter rate to convert:
                    </Text>
                  </View>
                  <InputField
                    placeholder={
                      isInverseNaturalRate
                        ? `1 ${fxPromptTargetCurrency} in ${currencyCode} (e.g. 89500)`
                        : `1 ${currencyCode} in ${fxPromptTargetCurrency}`
                    }
                    keyboardType="decimal-pad"
                    value={customRateInput}
                    onFocus={() => setEditingQuickRate(true)}
                    onBlur={() => setEditingQuickRate(false)}
                    onChangeText={setCustomRateInput}
                  />
                </View>
              ) : null}

              {errorMsg ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>
                  {errorMsg}
                </Text>
              ) : null}

              {/* Account Selector (+ Date side-by-side for expense/income) */}
              {txType !== 'transfer' ? (
                <View style={styles.wideAccountDateRow}>
                  <View style={[styles.wideFieldGroup, styles.wideAccountCol]}>
                    <Text style={[TYPOGRAPHY.eyebrow, styles.wideFieldEyebrow, { color: colors.textTertiary }]}>
                      {txType === 'income' ? 'DEPOSIT TO' : 'PAY FROM'}
                    </Text>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setAccountPickerTarget('from');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={
                        txType === 'income'
                          ? 'Select deposit account'
                          : 'Select payment account'
                      }
                      style={({ pressed, hovered }) => [
                        styles.wideAccountField,
                        {
                          backgroundColor: pressed
                            ? colors.surfacePressed
                            : hovered
                              ? colors.surfaceElevated
                              : colors.surface,
                          borderColor: colors.borderStrong,
                        },
                      ]}
                    >
                      <AppIcon
                        name={selectedAccount?.icon ?? 'wallet'}
                        size={16}
                        color={colors.accent}
                      />
                      <View style={styles.wideAccountCopy}>
                        <Text
                          style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {selectedAccount?.name ?? 'Select Account'}
                        </Text>
                      </View>
                      <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>
                  </View>

                  <View style={[styles.wideFieldGroup, styles.wideQuickDateCol]}>
                    <Text style={[TYPOGRAPHY.eyebrow, styles.wideFieldEyebrow, { color: colors.textTertiary }]}>
                      DATE
                    </Text>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setDatePickerOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Date, ${quickDateLabel}`}
                      style={({ pressed, hovered }) => [
                        styles.wideAccountField,
                        {
                          backgroundColor: pressed
                            ? colors.surfacePressed
                            : hovered
                              ? colors.surfaceElevated
                              : isCustomDate
                                ? colors.accentSoft
                                : colors.surface,
                          borderColor: isCustomDate ? colors.accent : colors.borderStrong,
                        },
                      ]}
                    >
                      <Calendar
                        size={16}
                        color={isCustomDate ? colors.accent : colors.textSecondary}
                        strokeWidth={1.9}
                      />
                      <View style={styles.wideAccountCopy}>
                        <Text
                          style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {quickDateLabel}
                        </Text>
                      </View>
                      <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.wideFieldGroup}>
                  <Text style={[TYPOGRAPHY.eyebrow, styles.wideFieldEyebrow, { color: colors.textTertiary }]}>
                    TRANSFER ACCOUNTS
                  </Text>
                  <View style={styles.wideAccountRow}>
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setAccountPickerTarget('from');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Select source account"
                      style={({ pressed, hovered }) => [
                        styles.wideAccountField,
                        {
                          backgroundColor: pressed
                            ? colors.surfacePressed
                            : hovered
                              ? colors.surfaceElevated
                              : colors.surface,
                          borderColor: colors.borderStrong,
                        },
                      ]}
                    >
                      <AppIcon
                        name={selectedAccount?.icon ?? 'wallet'}
                        size={16}
                        color={colors.accent}
                      />
                      <View style={styles.wideAccountCopy}>
                        <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                          From
                        </Text>
                        <Text
                          style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {selectedAccount?.name ?? 'Select Account'}
                        </Text>
                      </View>
                      <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>

                    <ArrowRight size={15} color={colors.textTertiary} />
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setAccountPickerTarget('to');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Select destination account"
                      style={({ pressed, hovered }) => [
                        styles.wideAccountField,
                        {
                          backgroundColor: pressed
                            ? colors.surfacePressed
                            : hovered
                              ? colors.surfaceElevated
                              : colors.surface,
                          borderColor: colors.borderStrong,
                        },
                      ]}
                    >
                      <AppIcon
                        name={selectedToAccount?.icon ?? 'landmark'}
                        size={16}
                        color={colors.transfer}
                      />
                      <View style={styles.wideAccountCopy}>
                        <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                          To
                        </Text>
                        <Text
                          style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                          numberOfLines={1}
                        >
                          {selectedToAccount?.name ?? 'Select'}
                        </Text>
                      </View>
                      <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>
                  </View>
                </View>
              )}

              {/* Category Dock */}
              {txType !== 'transfer' && visibleCategories.length > 0 ? (
                <View style={styles.wideFieldGroup}>
                  <View style={styles.wideFieldHeaderRow}>
                    <Text style={[TYPOGRAPHY.eyebrow, styles.wideFieldEyebrow, { color: colors.textTertiary }]}>
                      CATEGORY
                    </Text>
                    <Text
                      style={[TYPOGRAPHY.caption, styles.wideCategoryName, { color: colors.textPrimary, fontWeight: '600' }]}
                    >
                      {selectedCategoryObj?.name ?? 'Choose'}
                    </Text>
                  </View>
                  <View style={styles.wideCatRow}>
                    {quickCategories.map((cat) => renderCategory(cat, true))}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="All categories"
                      onPress={() => {
                        haptics.selection();
                        setCategoryPickerOpen(true);
                      }}
                      style={[
                        styles.quickCatIconBtn,
                        styles.quickCatIconBtnFill,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong },
                      ]}
                    >
                      <LayoutGrid size={18} color={colors.accent} strokeWidth={1.9} />
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {/* Merchant / Note trigger + Recurring strip grouped cleanly */}
              <View style={styles.wideFieldGroup}>
                <Text style={[TYPOGRAPHY.eyebrow, styles.wideFieldEyebrow, { color: colors.textTertiary }]}>
                  DETAILS
                </Text>
                <View style={styles.wideExtrasStack}>
                  <Pressable
                    onPress={openNoteSheet}
                    accessibilityRole="button"
                    accessibilityLabel={
                      merchant.trim() || notes.trim() ? 'Edit merchant or note' : 'Add merchant or note'
                    }
                    style={({ pressed, hovered }) => [
                      styles.wideNoteBtn,
                      {
                        backgroundColor: pressed
                          ? colors.surfacePressed
                          : hovered
                            ? colors.surfaceElevated
                            : colors.surfaceSubtle,
                        borderColor:
                          merchant.trim() || notes.trim() ? colors.borderStrong : colors.border,
                      },
                    ]}
                  >
                    <StickyNote
                      size={15}
                      color={merchant.trim() || notes.trim() ? colors.accent : colors.textTertiary}
                      strokeWidth={1.9}
                    />
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color:
                            merchant.trim() || notes.trim()
                              ? colors.textPrimary
                              : colors.textTertiary,
                          flex: 1,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {merchant.trim() || notes.trim()
                        ? [merchant.trim(), notes.trim()].filter(Boolean).join(', ')
                        : txType === 'transfer'
                          ? 'Add title or note...'
                          : 'Add merchant or note...'}
                    </Text>
                    <ChevronRight size={14} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>

                  <Animated.View
                    pointerEvents={showQuickVehiclePill ? 'auto' : 'none'}
                    style={wideVehiclePillAnim}
                  >
                    <Pressable
                      disabled={!showQuickVehiclePill}
                      onPress={() => {
                        haptics.selection();
                        setVehiclePickerOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={
                        selectedVehicle ? `Vehicle, ${selectedVehicle.name}` : 'Link a vehicle'
                      }
                      style={({ pressed, hovered }) => [
                        styles.wideNoteBtn,
                        {
                          backgroundColor: pressed
                            ? colors.surfacePressed
                            : hovered
                              ? colors.surfaceElevated
                              : colors.surfaceSubtle,
                          borderColor: selectedVehicle ? colors.borderStrong : colors.border,
                        },
                      ]}
                    >
                      <Car
                        size={15}
                        color={selectedVehicle ? colors.textSecondary : colors.textTertiary}
                        strokeWidth={1.9}
                      />
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: selectedVehicle ? colors.textPrimary : colors.textTertiary,
                            fontWeight: selectedVehicle ? '600' : '400',
                            flex: 1,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {selectedVehicle
                          ? selectedVehicle.name
                          : activeVehicles.length === 0
                            ? 'Register a vehicle'
                            : 'No vehicle linked'}
                      </Text>
                      <ChevronRight size={14} color={colors.textTertiary} strokeWidth={2} />
                    </Pressable>
                  </Animated.View>

                  {smartRecurringBannerNode}
                  {!isLinkingMatchedRecurring ? recurringBarNode : null}
                </View>
              </View>
            </ScrollView>

            {/* CENTER DIVIDER connecting left info pane and right numpad pane */}
            <View style={[styles.quickWideDivider, { backgroundColor: colors.hairline }]} />

            {/* RIGHT PANE: Clean Tinted Keypad Panel + Save Actions */}
            <View
              style={[
                styles.quickWideRight,
                isShortWide && styles.quickWideRightCompact,
                { backgroundColor: colors.isDark ? '#0B0B0E' : '#F6F7F9' },
              ]}
            >
              <View style={styles.quickWideRightInner}>
                {!hideKeypad && (
                  <ScrollView style={styles.quickWideKeypadScroll} contentContainerStyle={styles.quickWideKeypadContent}
                    keyboardShouldPersistTaps="handled">
                    <NumericKeypad value={amountInput} currencyCode={currencyCode} onChange={setAmountInput}
                      compact={isShortWide} spacious={!isShortWide} showQuickChips={!isShortWide} />
                  </ScrollView>
                )}
                <View style={[styles.quickWideFooter, hideKeypad && styles.quickWideFooterAtBottom]}>
                  {!capture && (
                    <Button
                      title="Save & Add"
                      variant="secondary"
                      size="md"
                      disabled={submitting || receiptScan.busy}
                      onPress={() => handleSave(true)}
                      style={{ flex: 1 }}
                    />
                  )}
                  <Button
                    title="Save"
                    variant="primary"
                    size="md"
                    loading={submitting}
                    disabled={receiptScan.busy}
                    onPress={() => handleSave(false)}
                    style={{ flex: 1.5 }}
                  />
                </View>
              </View>
            </View>
          </Animated.View>
        ) : (
        /* =================== DETAILED MODE — CLEAN 2-PANE SPLIT (LAPTOP / TABLET) =================== */
        <Animated.View
          key="wide-detailed"
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          style={styles.flex}
        >
          <View style={styles.detailedWideSplitRoot}>
            {/* LEFT PANE: Core Transaction (Amount, Merchant, Account, Category) */}
            <ScrollView
              style={styles.detailedWideLeft}
              contentContainerStyle={styles.detailedWidePaneContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {txType === 'expense' ? (() => {
                const activeSplits = resolveSplitParticipantsForAmount(
                  splitConfig,
                  parsedAmountMinor ?? 0,
                );
                const hasSplit = activeSplits.length > 0;
                const owedMinor = activeSplits.reduce((s, p) => s + p.amountMinor, 0);
                const overTotal =
                  hasSplit && (parsedAmountMinor ?? 0) > 0 && owedMinor > (parsedAmountMinor ?? 0);
                return (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      haptics.selection();
                      setSplitSheetOpen(true);
                    }}
                    style={[
                      styles.splitBarPill,
                      {
                        backgroundColor: overTotal
                          ? colors.expenseSoft
                          : hasSplit
                            ? colors.accentSoft
                            : colors.surfaceSubtle,
                        borderColor: overTotal
                          ? colors.expense
                          : hasSplit
                            ? colors.accent
                            : colors.border,
                      },
                    ]}
                  >
                    <Users
                      size={15}
                      color={
                        overTotal
                          ? colors.expense
                          : hasSplit
                            ? colors.accent
                            : colors.textSecondary
                      }
                    />
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: overTotal
                            ? colors.expense
                            : hasSplit
                              ? colors.accent
                              : colors.textSecondary,
                          fontWeight: '600',
                          flex: 1,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {overTotal
                        ? 'Split exceeds total, tap to adjust'
                        : hasSplit
                          ? (parsedAmountMinor ?? 0) > 0
                            ? `Split with ${activeSplits.length} ${
                                activeSplits.length === 1 ? 'person' : 'people'
                              } · Owed ${formatMoney(owedMinor, currencyCode)}`
                            : `Split with ${activeSplits.length} ${
                                activeSplits.length === 1 ? 'person' : 'people'
                              } (${splitConfig.mode === 'full_for_them' ? '100% them' : splitConfig.mode})`
                          : 'Split bill or paid for a friend?'}
                    </Text>
                    <ChevronRight
                      size={15}
                      color={
                        overTotal
                          ? colors.expense
                          : hasSplit
                            ? colors.accent
                            : colors.textTertiary
                      }
                    />
                  </Pressable>
                );
              })() : null}
              {/* Amount + Currency */}
              <View style={styles.detailAmountRow}>
                <InputField
                  label="Amount"
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  value={amountInput}
                  onChangeText={setAmountInput}
                  containerStyle={{ flex: 1 }}
                  style={[
                    TYPOGRAPHY.amountLg,
                    {
                      fontSize: 26,
                      lineHeight: 34,
                      minHeight: 52,
                      paddingVertical: 6,
                      color:
                        txType === 'income'
                          ? colors.income
                          : txType === 'transfer'
                            ? colors.transfer
                            : colors.textPrimary,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setCurrencyPickerOpen(true);
                  }}
                  style={({ pressed, hovered }) => [
                    styles.detailCurrencyBtn,
                    {
                      height: 52,
                      backgroundColor: pressed
                        ? colors.surfacePressed
                        : hovered
                          ? colors.surfaceElevated
                          : colors.surfaceSubtle,
                      borderColor: colors.borderStrong,
                    },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    {currencyCode}
                  </Text>
                  <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
              </View>

              {txType === 'adjustment' ? (
                <SegmentedControl
                  options={[
                    { value: 'pos', label: '+ Increase Balance' },
                    { value: 'neg', label: '− Decrease Balance' },
                  ]}
                  value={adjustmentSign === 1 ? 'pos' : 'neg'}
                  onChange={(v) => setAdjustmentSign(v === 'pos' ? 1 : -1)}
                  size="sm"
                />
              ) : null}

              {/* FX Status / Missing Rate */}
              {isForeignCurrency || isAccountCrossCurrency ? (
                !needsFxPrompt ? (
                  <View style={styles.fxResolvedRow}>
                    {resolvedAccountRateObj ? (
                      <Badge
                        label={`1 ${currencyCode} = ${resolvedAccountRateObj.rate.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')} ${accountCurrency}`}
                        tone="neutral"
                      />
                    ) : resolvedRateObj ? (
                      <Badge
                        label={`1 ${currencyCode} = ${resolvedRateObj.rate.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')} ${baseCurrency}`}
                        tone="neutral"
                      />
                    ) : null}
                    {isAccountCrossCurrency && previewAccountMinor !== null ? (
                      <Text
                        style={[
                          TYPOGRAPHY.amountSm,
                          { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
                        ]}
                      >
                        ≈ {formatMoney(previewAccountMinor, accountCurrency)}
                      </Text>
                    ) : previewBaseMinor !== null ? (
                      <Text
                        style={[
                          TYPOGRAPHY.amountSm,
                          { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
                        ]}
                      >
                        ≈ {formatMoney(previewBaseMinor, baseCurrency)}
                      </Text>
                    ) : null}
                  </View>
                ) : (
                  <View
                    style={[
                      styles.fxAlertBox,
                      styles.fxAlertBoxWide,
                      { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                    ]}
                  >
                    <View style={styles.fxAlertTop}>
                      <AlertTriangle size={15} color={colors.warning} strokeWidth={2} />
                      <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                        Exchange rate needed ({currencyCode} → {fxPromptTargetCurrency}).
                      </Text>
                    </View>
                    <InputField
                      placeholder={
                        isInverseNaturalRate
                          ? `1 ${fxPromptTargetCurrency} in ${currencyCode} (e.g. 89500)`
                          : `1 ${currencyCode} in ${fxPromptTargetCurrency}`
                      }
                      keyboardType="decimal-pad"
                      value={customRateInput}
                      onChangeText={setCustomRateInput}
                    />
                    <View style={styles.switchRow}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Save rate for future transactions
                      </Text>
                      <AccentSwitch
                        value={saveCustomRate}
                        onValueChange={setSaveCustomRate}
                        accessibilityLabel="Save rate for future transactions"
                      />
                    </View>
                  </View>
                )
              ) : null}

              {/* Merchant + Suggestions */}
              <View style={{ gap: 6 }}>
                <InputField
                  label={txType === 'transfer' ? 'Description' : 'Merchant / Payee'}
                  placeholder={
                    txType === 'transfer'
                      ? 'e.g. Credit card payment'
                      : 'e.g. Spinneys, Starbucks, Monthly Salary'
                  }
                  value={merchant}
                  onChangeText={setMerchant}
                />
                {merchantSuggestions.length > 0 ? (
                  <View style={styles.catGrid}>
                    {merchantSuggestions.slice(0, 5).map((m) => (
                      <Pressable
                        key={m}
                        onPress={() => {
                          haptics.selection();
                          setMerchant(m);
                        }}
                        style={({ pressed, hovered }) => [
                          styles.suggestionChip,
                          {
                            backgroundColor: pressed
                              ? colors.surfacePressed
                              : hovered
                                ? colors.surfaceElevated
                                : colors.surfaceSubtle,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{m}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>

              {/* Account Selector (Clean Dropdown Row(s) matching Quick Mode & Category) */}
              <View style={{ gap: 6 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  {txType === 'income' ? 'Deposit to' : txType === 'transfer' ? 'Accounts' : 'Pay from'}
                </Text>
                <View style={styles.wideAccountRow}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setAccountPickerTarget('from');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Select source account"
                    style={({ pressed, hovered }) => [
                      styles.wideAccountField,
                      {
                        backgroundColor: pressed
                          ? colors.surfacePressed
                          : hovered
                            ? colors.surfaceElevated
                            : colors.surfaceSubtle,
                        borderColor: colors.borderStrong,
                      },
                    ]}
                  >
                    <AppIcon
                      name={selectedAccount?.icon ?? 'wallet'}
                      size={16}
                      color={colors.accent}
                    />
                    <View style={styles.wideAccountCopy}>
                      {txType === 'transfer' ? (
                        <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                          From
                        </Text>
                      ) : null}
                      <Text
                        style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                        numberOfLines={1}
                      >
                        {selectedAccount?.name ?? 'Select Account'}
                      </Text>
                    </View>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {selectedAccount?.currencyCode}
                    </Text>
                    <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>

                  {txType === 'transfer' ? (
                    <>
                      <ArrowRight size={15} color={colors.textTertiary} />
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          setAccountPickerTarget('to');
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Select destination account"
                        style={({ pressed, hovered }) => [
                          styles.wideAccountField,
                          {
                            backgroundColor: pressed
                              ? colors.surfacePressed
                              : hovered
                                ? colors.surfaceElevated
                                : colors.surfaceSubtle,
                            borderColor: colors.borderStrong,
                          },
                        ]}
                      >
                        <AppIcon
                          name={selectedToAccount?.icon ?? 'landmark'}
                          size={16}
                          color={colors.transfer}
                        />
                        <View style={styles.wideAccountCopy}>
                          <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                            To
                          </Text>
                          <Text
                            style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                            numberOfLines={1}
                          >
                            {selectedToAccount?.name ?? 'Select'}
                          </Text>
                        </View>
                        <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                      </Pressable>
                    </>
                  ) : null}
                </View>

                {isCrossCurrencyTransfer && selectedToAccount ? (
                  <InputField
                    label={`Received Amount (${selectedToAccount.currencyCode})`}
                    placeholder="Auto-converted if left empty"
                    keyboardType="decimal-pad"
                    value={toAmountInput}
                    onChangeText={setToAmountInput}
                  />
                ) : null}
              </View>

              {/* Category & Subcategory */}
              {txType === 'expense' || txType === 'income' ? (
                <View style={{ gap: 6 }}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    Category
                  </Text>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setCategoryPickerOpen(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Choose category"
                    style={({ pressed, hovered }) => [
                      styles.detailCategoryRow,
                      {
                        backgroundColor: pressed
                          ? colors.surfacePressed
                          : hovered
                            ? colors.surfaceElevated
                            : colors.surfaceSubtle,
                        borderColor: colors.borderStrong,
                      },
                    ]}
                  >
                    <IconBadge
                      name={selectedCategoryObj?.icon ?? 'tag'}
                      size={32}
                      iconSize={15}
                      color={selectedCategoryObj?.color ?? colors.accent}
                      backgroundColor={`${selectedCategoryObj?.color ?? colors.accent}1F`}
                    />
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                      {selectedCategoryObj?.name ?? 'Choose category'}
                    </Text>
                    <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>

                  {subcategories.length > 0 ? (
                    <View style={[styles.catGrid, { marginTop: 4 }]}>
                      {subcategories.map((sub) => {
                        const active = sub.id === subcategoryId;
                        return (
                          <Pressable
                            key={sub.id}
                            onPress={() => {
                              haptics.selection();
                              setSubcategoryId(active ? null : sub.id);
                            }}
                            style={[
                              styles.catChip,
                              {
                                backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                                borderColor: active ? colors.accent : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                TYPOGRAPHY.caption,
                                { color: active ? colors.accent : colors.textSecondary },
                              ]}
                            >
                              {sub.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>

            {/* CENTER HAIRLINE DIVIDER */}
            <View style={[styles.quickWideDivider, { backgroundColor: colors.hairline }]} />

            {/* RIGHT PANE: Schedule, Notes, Tags & Optional Rules */}
            <ScrollView
              style={[
                styles.detailedWideRight,
                { backgroundColor: colors.isDark ? '#0B0B0E' : '#F6F7F9' },
              ]}
              contentContainerStyle={styles.detailedWidePaneContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Date & Time */}
              <View style={styles.wideDateTimeRow}>
                <View style={styles.wideDateCol}>
                  <CalendarDateField
                    value={dateKey}
                    onChange={setDateKey}
                    maxToday={false}
                    showShortcuts
                  />
                </View>
                <TimeWheelField
                  label="Time"
                  value={timeStr}
                  onChange={setTimeStr}
                  containerStyle={styles.wideTimeCol}
                />
              </View>

              {/* Notes */}
              <InputField
                ref={detailNotesRef}
                label="Notes"
                placeholder="Optional details..."
                multiline
                value={notes}
                onChangeText={setNotes}
              />

              {/* Tags */}
              <View style={{ gap: 6 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  Tags
                </Text>
                <View style={styles.tagInputRow}>
                  <InputField
                    placeholder="Add tag (e.g. work, trip)"
                    value={tagDraft}
                    onChangeText={setTagDraft}
                    onSubmitEditing={handleAddTag}
                    returnKeyType="done"
                    containerStyle={{ flex: 1 }}
                  />
                  <Pressable
                    onPress={handleAddTag}
                    style={({ pressed, hovered }) => [
                      styles.addTagBtn,
                      {
                        backgroundColor: pressed
                          ? colors.surfacePressed
                          : hovered
                            ? colors.surfaceElevated
                            : colors.surface,
                        borderColor: colors.borderStrong,
                      },
                    ]}
                  >
                    <Plus size={18} color={colors.textPrimary} />
                  </Pressable>
                </View>
                {tags.length > 0 ? (
                  <View style={styles.catGrid}>
                    {tags.map((t) => (
                      <Pressable
                        key={t}
                        onPress={() => setTags(tags.filter((x) => x !== t))}
                      >
                        <Badge label={`#${t} ×`} tone="accent" size="md" />
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>

              {smartRecurringBannerNode ? (
                <>
                  <Divider />
                  {smartRecurringBannerNode}
                </>
              ) : null}

              {!capture && txType !== 'adjustment' && !isLinkingMatchedRecurring ? (
                <>
                  <Divider />

                  {/* Recurring Toggle */}
                  <View>
                    <View style={styles.switchRow}>
                      <View style={styles.cardHeaderInline}>
                        <Repeat size={15} color={saveAsRecurring ? colors.accent : colors.textSecondary} />
                        <View>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                            Recurring rule
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            Track future due dates automatically
                          </Text>
                        </View>
                      </View>
                      <AccentSwitch
                        value={saveAsRecurring}
                        onValueChange={setSaveAsRecurring}
                        accessibilityLabel="Save as recurring rule"
                      />
                    </View>

                    <CollapsibleSection expanded={saveAsRecurring} reducedMotion={reducedMotion}>
                      <View style={[styles.catGrid, { paddingTop: SPACING.xs }]}>
                        {RECURRENCE_FREQUENCIES.map((f) => {
                          const active = recurringFreq === f.value;
                          return (
                            <Pressable
                              key={f.value}
                              onPress={() => setRecurringFreq(f.value)}
                              style={[
                                styles.suggestionChip,
                                {
                                  backgroundColor: active ? colors.accentSoft : colors.surface,
                                  borderColor: active ? colors.accent : colors.borderStrong,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  { color: active ? colors.accent : colors.textPrimary, fontWeight: active ? '600' : '500' },
                                ]}
                              >
                                {f.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </CollapsibleSection>
                  </View>
                </>
              ) : null}

              {/* Optional Vehicle Link (only shown for car categories or pre-linked vehicles) */}
              {txType === 'expense' && isVehicleRelevant ? (
                <>
                  <Divider />
                  <View style={{ gap: SPACING.xs }}>
                    <View style={styles.cardHeaderInline}>
                      <Car size={15} color={isVehicleRelevant ? colors.accent : colors.textSecondary} />
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        Vehicle (Optional)
                      </Text>
                    </View>
                    <View style={styles.catGrid}>
                      <Pressable
                        onPress={() => {
                          setVehicleId(null);
                          setVehicleChoiceManual(true);
                        }}
                        style={[
                          styles.suggestionChip,
                          {
                            backgroundColor: effectiveVehicleId === null ? colors.accentSoft : colors.surface,
                            borderColor: effectiveVehicleId === null ? colors.accent : colors.borderStrong,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            { color: effectiveVehicleId === null ? colors.accent : colors.textSecondary },
                          ]}
                        >
                          None
                        </Text>
                      </Pressable>
                      {activeVehicles.map((v) => {
                        const active = effectiveVehicleId === v.id;
                        return (
                          <Pressable
                            key={v.id}
                            onPress={() => {
                              haptics.selection();
                              setVehicleId(v.id);
                              setVehicleChoiceManual(true);
                            }}
                            style={[
                              styles.suggestionChip,
                              {
                                backgroundColor: active ? colors.accentSoft : colors.surface,
                                borderColor: active ? colors.accent : colors.borderStrong,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                TYPOGRAPHY.caption,
                                { color: active ? colors.accent : colors.textPrimary },
                              ]}
                            >
                              {v.name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    {effectiveVehicleId ? (
                      <View style={{ marginTop: 4 }}>
                        <Pressable
                          onPress={() => {
                            haptics.selection();
                            setShowVehicleExtras((prev) => !prev);
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ expanded: showVehicleExtras }}
                          style={[
                            styles.vehicleExtrasToggle,
                            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                          ]}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                              {effectiveVehicleExpenseKind === 'fuel'
                                ? 'Fuel & odometer details'
                                : 'Odometer & log details'}
                            </Text>
                            {vehicleExtrasSummary ? (
                              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                                {vehicleExtrasSummary}
                              </Text>
                            ) : null}
                          </View>
                          <AnimatedChevron
                            expanded={showVehicleExtras}
                            color={colors.textTertiary}
                            reducedMotion={reducedMotion}
                          />
                        </Pressable>

                        <CollapsibleSection expanded={showVehicleExtras} reducedMotion={reducedMotion}>
                          <View style={{ gap: SPACING.sm, paddingTop: SPACING.sm }}>
                            <View style={styles.catGrid}>
                              {VEHICLE_KINDS.map((vk) => {
                                const active = effectiveVehicleExpenseKind === vk.value;
                                return (
                                  <Pressable
                                    key={vk.value}
                                    onPress={() => {
                                      setVehicleExpenseKind(vk.value);
                                      setVehicleChoiceManual(true);
                                    }}
                                    style={[
                                      styles.suggestionChip,
                                      {
                                        backgroundColor: active ? colors.accentSoft : colors.surface,
                                        borderColor: active ? colors.accent : colors.borderStrong,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        TYPOGRAPHY.caption,
                                        { color: active ? colors.accent : colors.textSecondary },
                                      ]}
                                    >
                                      {vk.label}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                            <View style={styles.dateInputsRow}>
                              <InputField
                                label="Odometer (km)"
                                placeholder="e.g. 64200"
                                keyboardType="number-pad"
                                value={odometerInput}
                                onChangeText={setOdometerInput}
                                containerStyle={{ flex: 1 }}
                              />
                              {effectiveVehicleExpenseKind === 'fuel' ? (
                                <InputField
                                  label="Fuel Liters"
                                  placeholder="e.g. 38.5"
                                  keyboardType="decimal-pad"
                                  value={fuelLitersInput}
                                  onChangeText={setFuelLitersInput}
                                  containerStyle={{ flex: 1 }}
                                />
                              ) : null}
                            </View>
                            {effectiveVehicleExpenseKind === 'fuel' ? (
                              <>
                                <InputField
                                  label={`Price per Liter (${currencyCode})`}
                                  placeholder="Optional"
                                  keyboardType="decimal-pad"
                                  value={fuelPriceInput}
                                  onChangeText={setFuelPriceInput}
                                />
                                <View style={styles.switchRow}>
                                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                                    Full tank fill-up
                                  </Text>
                                  <AccentSwitch
                                    value={isFullTank}
                                    onValueChange={setIsFullTank}
                                    accessibilityLabel="Full tank fill-up"
                                  />
                                </View>
                              </>
                            ) : null}
                          </View>
                        </CollapsibleSection>
                      </View>
                    ) : null}
                  </View>
                </>
              ) : null}
            </ScrollView>
          </View>

          {/* Pinned Sticky Action Footer */}
          <View
            style={[
              styles.detailedStickyFooter,
              styles.detailedStickyFooterWide,
              { backgroundColor: colors.background, borderTopColor: colors.hairline },
            ]}
          >
            <View style={styles.detailedStickyErrorWrap}>
              {errorMsg ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]} numberOfLines={2}>
                  {errorMsg}
                </Text>
              ) : null}
            </View>
            <View style={styles.detailedStickyActionsWide}>
              {!capture && (
                <Button
                  title="Save & Add"
                  variant="secondary"
                  size="md"
                  disabled={submitting || receiptScan.busy}
                  onPress={() => handleSave(true)}
                  style={{ flex: 1 }}
                />
              )}
              <Button
                title="Save Transaction"
                variant="primary"
                size="md"
                loading={submitting}
                disabled={receiptScan.busy}
                onPress={() => handleSave(false)}
                style={{ flex: 1.4 }}
              />
            </View>
          </View>
        </Animated.View>
        )
      ) : (
        /* =================== MOBILE LIVE PAGER (QUICK <-> DETAILED) =================== */
        <GestureDetector gesture={modeSwipeGesture}>
          <View
            style={styles.mobilePagerViewport}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 0 && w !== mobilePagerWidth) setMobilePagerWidth(w);
            }}
          >
            <Animated.View
              style={[
                styles.mobilePagerTrack,
                { width: mobilePagerWidth * 2 },
                mobilePagerTrackStyle,
              ]}
            >
              <Animated.View
                style={[styles.quickRoot, { width: mobilePagerWidth }, quickPaneAnimStyle]}
                pointerEvents={mode === 'quick' ? 'auto' : 'none'}
              >
          <KeyboardAwareScrollView
            style={styles.flex}
            contentContainerStyle={[
              styles.quickTopStage,
              compactMobileQuick && styles.quickTopStageCompactMobile,
              windowHeight < 640 && styles.quickTopStageCompact,
            ]}
            keyboardShouldPersistTaps="handled"
            padForKeyboard={false}
          >
            {/* Hero Amount + Currency & Date Pills */}
            <GestureDetector gesture={heroDismissGesture}>
              <View style={[styles.heroAmountWrap, compactMobileQuick && styles.heroAmountWrapCompact]}>
              <View style={styles.quickHeroPills}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setCurrencyPickerOpen(true);
                  }}
                  style={[
                    styles.currencyPill,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '700' }]}>
                    {currencyCode.toUpperCase()}
                  </Text>
                </Pressable>
              </View>

              <Text
                style={[
                  styles.heroInputDisplay,
                  {
                    color:
                      txType === 'income'
                        ? colors.income
                        : txType === 'transfer'
                          ? colors.transfer
                          : colors.textPrimary,
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.55}
              >
                {formattedHeroAmount}
              </Text>

              {isAccountCrossCurrency && previewAccountMinor !== null ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
                  ≈ {formatMoney(previewAccountMinor, accountCurrency)} ({selectedAccount?.name})
                </Text>
              ) : isForeignCurrency && previewBaseMinor !== null ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
                  ≈ {formatMoney(previewBaseMinor, baseCurrency)}
                </Text>
              ) : null}
              </View>
            </GestureDetector>

            {/* Inline missing exchange rate prompt — NEVER guesses! */}
            {needsFxPrompt ? (
              <View
                style={[
                  styles.fxAlertBox,
                  { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                ]}
              >
                <View style={styles.fxAlertTop}>
                  <AlertTriangle size={15} color={colors.warning} strokeWidth={2} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                    No {currencyCode}→{fxPromptTargetCurrency} rate saved. Enter rate to convert:
                  </Text>
                </View>
                <InputField
                  placeholder={
                    isInverseNaturalRate
                      ? `1 ${fxPromptTargetCurrency} in ${currencyCode} (e.g. 89500)`
                      : `1 ${currencyCode} in ${fxPromptTargetCurrency}`
                  }
                  keyboardType="decimal-pad"
                  value={customRateInput}
                  onFocus={() => setEditingQuickRate(true)}
                  onBlur={() => setEditingQuickRate(false)}
                  onChangeText={setCustomRateInput}
                />
              </View>
            ) : null}

            {errorMsg ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center', marginBottom: 4 }]}>
                {errorMsg}
              </Text>
            ) : null}

            {/* Account Selector ("Pay from" / "Deposit to") + Date Pill */}
            <View
              style={[styles.quickAccountRow, compactMobileQuick && styles.quickAccountRowCompact]}
              onLayout={(e) => {
                if (noteOpen || keyboardHeight > 0 || lockedNoteTabTopRef.current !== undefined) return;
                const { y, height } = e.nativeEvent.layout;
                const maxSafeTop = windowHeight < 640 ? 12 : Math.max(12, Math.round(y + height / 2 - 25));
                const alignedTop = Math.min(maxSafeTop, Math.max(12, Math.round(y + height / 2 - 25)));
                lockedNoteTabTopRef.current = alignedTop;
                setNoteTabTop((prev) => (prev === alignedTop ? prev : alignedTop));
              }}
            >
              {txType !== 'transfer' ? (
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setAccountPickerTarget('from');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    txType === 'income' ? 'Select deposit account' : 'Select payment account'
                  }
                  style={[
                    styles.accountChip,
                    { backgroundColor: colors.surface, borderColor: colors.borderStrong },
                  ]}
                >
                  <AppIcon
                    name={selectedAccount?.icon ?? 'wallet'}
                    size={15}
                    color={colors.accent}
                  />
                  <View style={styles.accountChipCopy}>
                    <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                      {txType === 'income' ? 'Deposit to' : 'Pay from'}
                    </Text>
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}
                      numberOfLines={1}
                    >
                      {selectedAccount?.name ?? 'Select Account'}
                    </Text>
                  </View>
                  <ChevronDown size={14} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => {
                  haptics.selection();
                  setDatePickerOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Date, ${quickDateLabel}`}
                style={[
                  styles.accountChip,
                  txType === 'transfer' && styles.transferDateChip,
                  {
                    backgroundColor: isCustomDate ? colors.accentSoft : colors.surface,
                    borderColor: isCustomDate ? colors.accent : colors.borderStrong,
                  },
                ]}
              >
                <Calendar
                  size={15}
                  color={isCustomDate ? colors.accent : colors.textSecondary}
                  strokeWidth={1.9}
                />
                <View style={styles.accountChipCopy}>
                  <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                    Date
                  </Text>
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}
                    numberOfLines={1}
                  >
                    {quickDateLabel}
                  </Text>
                </View>
                <ChevronDown size={14} color={colors.textTertiary} strokeWidth={2} />
              </Pressable>
            </View>

            {/* Compact preview pill when a merchant or note is attached */}
            {merchant.trim() || notes.trim() ? (
              <View style={styles.notePreviewWrap}>
                <Pressable
                  onPress={openNoteSheet}
                  accessibilityRole="button"
                  accessibilityLabel="Edit note"
                  style={[
                    styles.notePreviewPill,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong },
                  ]}
                >
                  <StickyNote size={13} color={colors.textSecondary} strokeWidth={2} />
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textPrimary, flexShrink: 1 }]}
                    numberOfLines={1}
                  >
                    {[merchant.trim(), notes.trim()].filter(Boolean).join(', ')}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {/* Transfer Route Card (occupies the Category Dock slot so Hero Amount stays anchored) */}
            {txType === 'transfer' ? (
              <View style={styles.transferRouteWrap}>
                <View
                  style={[
                    styles.transferRouteCard,
                    { backgroundColor: colors.surface, borderColor: colors.borderStrong },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setAccountPickerTarget('from');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Select source account"
                    style={({ pressed }) => [
                      styles.transferRouteRow,
                      pressed && { backgroundColor: colors.surfacePressed },
                    ]}
                  >
                    <View style={[styles.transferRouteIcon, { backgroundColor: colors.accentSoft }]}>
                      <AppIcon
                        name={selectedAccount?.icon ?? 'wallet'}
                        size={15}
                        color={colors.accent}
                      />
                    </View>
                    <View style={styles.transferRouteCopy}>
                      <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]}>
                        From
                      </Text>
                      <Text
                        style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                        numberOfLines={1}
                      >
                        {selectedAccount?.name ?? 'Select Account'}
                      </Text>
                    </View>
                    <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>

                  <View style={styles.transferRouteDividerWrap}>
                    <View style={[styles.transferRouteDivider, { backgroundColor: colors.border }]} />
                    {accountId && toAccountId && accountId !== toAccountId ? (
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          const nextFrom = selectedToAccount;
                          setAccountId(toAccountId);
                          setToAccountId(accountId);
                          if (nextFrom && !capture && !receiptReview) {
                            setCurrencyCode(nextFrom.currencyCode);
                          }
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Swap source and destination accounts"
                        style={({ pressed }) => [
                          styles.transferSwapBtn,
                          {
                            backgroundColor: pressed ? colors.surfacePressed : colors.surfaceElevated,
                            borderColor: colors.borderStrong,
                          },
                        ]}
                      >
                        <ArrowUpDown size={14} color={colors.transfer} strokeWidth={2.1} />
                      </Pressable>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setAccountPickerTarget('to');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Select destination account"
                    style={({ pressed }) => [
                      styles.transferRouteRow,
                      pressed && { backgroundColor: colors.surfacePressed },
                    ]}
                  >
                    <View style={[styles.transferRouteIcon, { backgroundColor: colors.transferSoft }]}>
                      <AppIcon
                        name={selectedToAccount?.icon ?? 'landmark'}
                        size={15}
                        color={colors.transfer}
                      />
                    </View>
                    <View style={styles.transferRouteCopy}>
                      <Text style={[styles.accountChipLabel, { color: colors.textTertiary }]}>
                        To
                      </Text>
                      <Text
                        style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}
                        numberOfLines={1}
                      >
                        {selectedToAccount?.name ?? 'Select Destination'}
                      </Text>
                    </View>
                    <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* Compact Icon-Only Recent Categories Dock */}
            {txType !== 'transfer' && visibleCategories.length > 0 ? (
              <View style={styles.quickCatSection}>
                <Text
                  style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600', textAlign: 'center' }]}
                >
                  {selectedCategoryObj?.name ?? 'Category'}
                </Text>
                <View style={styles.quickCatRow}>
                  {quickCategories.map((cat) => renderCategory(cat))}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="All categories"
                    onPress={() => {
                      haptics.selection();
                      setCategoryPickerOpen(true);
                    }}
                    style={[
                      styles.quickCatIconBtn,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong },
                    ]}
                  >
                    <LayoutGrid size={18} color={colors.accent} strokeWidth={1.9} />
                  </Pressable>
                </View>

                <View style={[styles.quickAttachersRow, compactMobileQuick && styles.quickAttachersRowCompact]}>
                  {quickAttacherPillsNode}
                </View>
              </View>
            ) : null}
          </KeyboardAwareScrollView>

          {/* Smart recurring match / subscription recommendation */}
          {!hideMobileKeypad && smartRecurringBannerNode ? (
            <View style={{ paddingHorizontal: SPACING.md, marginBottom: SPACING.xs }}>
              {smartRecurringBannerNode}
            </View>
          ) : null}

          {/* Clean Single-Row Recurring Strip (opens animated frequency popup when turned on) */}
          {!hideMobileKeypad && !isLinkingMatchedRecurring ? recurringBarNode : null}

          {/* Custom Fintech Numeric Keypad (stays mounted behind note scrim; only hides for inline FX input) */}
          {!hideMobileKeypad ? (
            <NumericKeypad
              value={amountInput}
              currencyCode={currencyCode}
              onChange={setAmountInput}
              compact={compactMobileQuick}
              spacious={useRoomyKeypad}
              style={[styles.mobileKeypad, useRoomyKeypad && styles.tabletKeypad]}
            />
          ) : null}

          {/* Quick Save Buttons */}
          <View style={styles.quickFooter}>
            {!capture && (
              <Button
                title="Save & Add"
                variant="secondary"
                size="md"
                disabled={submitting || receiptScan.busy}
                onPress={() => handleSave(true)}
                style={{ flex: 1.15 }}
              />
            )}
            <Button
              title="Save"
              variant="primary"
              size="md"
              loading={submitting}
              disabled={receiptScan.busy}
              onPress={() => handleSave(false)}
              style={{ flex: 1.15 }}
            />
          </View>

          {/* Edge-docked note button that morphs into the note card along a CCW quarter arc */}
          <MorphingNoteTab
            ref={noteRef}
            merchant={merchant}
            notes={notes}
            onChangeMerchant={setMerchant}
            onChangeNotes={setNotes}
            title={txType === 'transfer' ? 'Transfer Note' : 'Note'}
            merchantLabel={txType === 'transfer' ? 'Title' : 'Merchant / Payee'}
            merchantPlaceholder={txType === 'transfer' ? 'Title, e.g. Monthly savings' : 'Merchant, e.g. Starbucks'}
            suggestions={merchantSuggestions}
            tabTop={noteTabTop}
            onOpenChange={setNoteOpen}
          />
              </Animated.View>
              <Animated.View
                style={[styles.flex, { width: mobilePagerWidth }, detailedPaneAnimStyle]}
                pointerEvents={mode === 'detailed' ? 'auto' : 'none'}
              >
        <KeyboardAwareScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.detailedContent,
            isWideLayout && styles.detailedContentWide,
          ]}
          showsVerticalScrollIndicator={isWideLayout}
          keyboardShouldPersistTaps="handled"
        >
          <View style={isWideLayout ? styles.detailedWideColumns : styles.detailedSingleCol}>
          <View style={isWideLayout ? styles.detailedWideCol : styles.detailedSingleCol}>
          {/* Split Banner inside Detailed pane so swiping Quick -> Detailed never jumps or flickers */}
          {txType === 'expense' ? (() => {
            const activeSplits = resolveSplitParticipantsForAmount(
              splitConfig,
              parsedAmountMinor ?? 0,
            );
            const hasSplit = activeSplits.length > 0;
            const owedMinor = activeSplits.reduce((s, p) => s + p.amountMinor, 0);
            const overTotal =
              hasSplit && (parsedAmountMinor ?? 0) > 0 && owedMinor > (parsedAmountMinor ?? 0);
            return (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  haptics.selection();
                  setSplitSheetOpen(true);
                }}
                style={[
                  styles.splitBarPill,
                  {
                    backgroundColor: overTotal
                      ? colors.expenseSoft
                      : hasSplit
                        ? colors.accentSoft
                        : colors.surfaceSubtle,
                    borderColor: overTotal
                      ? colors.expense
                      : hasSplit
                        ? colors.accent
                        : colors.border,
                  },
                ]}
              >
                <Users
                  size={15}
                  color={
                    overTotal
                      ? colors.expense
                      : hasSplit
                        ? colors.accent
                        : colors.textSecondary
                  }
                />
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: overTotal
                        ? colors.expense
                        : hasSplit
                          ? colors.accent
                          : colors.textSecondary,
                      fontWeight: '600',
                      flex: 1,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {overTotal
                    ? 'Split exceeds total, tap to adjust'
                    : hasSplit
                      ? (parsedAmountMinor ?? 0) > 0
                        ? `Split with ${activeSplits.length} ${
                            activeSplits.length === 1 ? 'person' : 'people'
                          } · Owed ${formatMoney(owedMinor, currencyCode)}`
                        : `Split with ${activeSplits.length} ${
                            activeSplits.length === 1 ? 'person' : 'people'
                          } (${splitConfig.mode === 'full_for_them' ? '100% them' : splitConfig.mode})`
                      : 'Split bill or paid for a friend?'}
                </Text>
                <ChevronRight
                  size={15}
                  color={
                    overTotal
                      ? colors.expense
                      : hasSplit
                        ? colors.accent
                        : colors.textTertiary
                  }
                />
              </Pressable>
            );
          })() : null}

          {/* 1. HERO AMOUNT CARD */}
          <View style={styles.detailSectionGroup}>
          <Card elevated={!isWideLayout} style={{ gap: SPACING.md }}>
            <View style={styles.detailAmountRow}>
              <InputField
                label="Amount"
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={amountInput}
                onChangeText={setAmountInput}
                containerStyle={{ flex: 1 }}
                style={[
                  TYPOGRAPHY.amountLg,
                  {
                    fontSize: 26,
                    lineHeight: 34,
                    minHeight: 54,
                    paddingVertical: 8,
                    color:
                      txType === 'income'
                        ? colors.income
                        : txType === 'transfer'
                          ? colors.transfer
                          : colors.textPrimary,
                  },
                ]}
              />
              <View>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setCurrencyPickerOpen(true);
                  }}
                  style={[
                    styles.detailCurrencyBtn,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    {currencyCode}
                  </Text>
                  <ChevronDown size={15} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
              </View>
            </View>

            {txType === 'adjustment' ? (
              <SegmentedControl
                options={[
                  { value: 'pos', label: '+ Increase Balance' },
                  { value: 'neg', label: '− Decrease Balance' },
                ]}
                value={adjustmentSign === 1 ? 'pos' : 'neg'}
                onChange={(v) => setAdjustmentSign(v === 'pos' ? 1 : -1)}
                size="sm"
              />
            ) : null}

            {/* FX Conversion Status / Prompt */}
            {isForeignCurrency || isAccountCrossCurrency ? (
              !needsFxPrompt ? (
                <View style={styles.fxResolvedRow}>
                  {resolvedAccountRateObj ? (
                    <Badge
                      label={`1 ${currencyCode} = ${resolvedAccountRateObj.rate.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')} ${accountCurrency}`}
                      tone="neutral"
                    />
                  ) : resolvedRateObj ? (
                    <Badge
                      label={`1 ${currencyCode} = ${resolvedRateObj.rate.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')} ${baseCurrency}`}
                      tone="neutral"
                    />
                  ) : null}
                  {isAccountCrossCurrency && previewAccountMinor !== null ? (
                    <Text
                      style={[
                        TYPOGRAPHY.amountSm,
                        { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
                      ]}
                    >
                      ≈ {formatMoney(previewAccountMinor, accountCurrency)}
                    </Text>
                  ) : previewBaseMinor !== null ? (
                    <Text
                      style={[
                        TYPOGRAPHY.amountSm,
                        { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
                      ]}
                    >
                      ≈ {formatMoney(previewBaseMinor, baseCurrency)}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View
                  style={[
                    styles.fxAlertBox,
                    { backgroundColor: colors.warningSoft, borderColor: colors.warning, marginHorizontal: 0 },
                  ]}
                >
                  <View style={styles.fxAlertTop}>
                    <AlertTriangle size={15} color={colors.warning} strokeWidth={2} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                      {isAccountCrossCurrency
                        ? `Exchange rate required (${currencyCode} → ${fxPromptTargetCurrency}) to update ${selectedAccount?.name ?? 'account'}.`
                        : `Exchange rate needed (${currencyCode} → ${fxPromptTargetCurrency}). Leave blank to record without base conversion.`}
                    </Text>
                  </View>
                  <InputField
                    placeholder={
                      isInverseNaturalRate
                        ? `1 ${fxPromptTargetCurrency} in ${currencyCode} (e.g. 89500)`
                        : `1 ${currencyCode} in ${fxPromptTargetCurrency}`
                    }
                    keyboardType="decimal-pad"
                    value={customRateInput}
                    onChangeText={setCustomRateInput}
                  />
                  <View style={styles.switchRow}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Save rate for future transactions
                    </Text>
                    <AccentSwitch
                      value={saveCustomRate}
                      onValueChange={setSaveCustomRate}
                      accessibilityLabel="Save rate for future transactions"
                    />
                  </View>
                </View>
              )
            ) : null}
          </Card>
          </View>

          {/* 2. ESSENTIALS (Merchant, Account, Category grouped together) */}
          <View style={styles.detailSectionGroup}>
          {!isWideLayout ? (
            <Text
              style={[
                TYPOGRAPHY.eyebrow,
                styles.detailSectionEyebrow,
                { color: colors.textTertiary },
              ]}
            >
              ESSENTIALS
            </Text>
          ) : null}
          <Card style={{ gap: SPACING.md }}>
            {/* Merchant + Smart Suggestions */}
            <View style={{ gap: SPACING.xs }}>
              <InputField
                label={txType === 'transfer' ? 'Description' : 'Merchant / Payee'}
                placeholder={
                  txType === 'transfer'
                    ? 'e.g. Credit card payment'
                    : 'e.g. Spinneys, Starbucks, Monthly Salary'
                }
                value={merchant}
                onChangeText={setMerchant}
              />
              {merchantSuggestions.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {merchantSuggestions.map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => {
                        haptics.selection();
                        setMerchant(m);
                      }}
                      style={[
                        styles.suggestionChip,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{m}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </View>

            <Divider />

            {/* Accounts */}
            <View style={{ gap: SPACING.xs }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                {txType === 'income' ? 'Deposit to' : txType === 'transfer' ? 'From Account' : 'Pay from'}
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {activeAccounts.map((acc) => {
                  const active = acc.id === accountId;
                  return (
                    <Pressable
                      key={acc.id}
                      onPress={() => {
                        haptics.selection();
                        setAccountId(acc.id);
                        if (!capture && !receiptReview && !currencyManuallyChosen && !amountInput.trim()) {
                          setCurrencyCode(acc.currencyCode);
                        }
                      }}
                      style={[
                        styles.pillOption,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <AppIcon
                        name={acc.icon}
                        size={15}
                        color={active ? colors.accent : colors.textSecondary}
                      />
                      <Text
                        style={[
                          TYPOGRAPHY.callout,
                          { color: active ? colors.accent : colors.textPrimary },
                        ]}
                      >
                        {acc.name}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        {acc.currencyCode}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {txType === 'transfer' ? (
                <View style={{ gap: SPACING.xs, marginTop: SPACING.xs }}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    Destination Account
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {activeAccounts
                      .filter((a) => a.id !== accountId)
                      .map((acc) => {
                        const active = acc.id === toAccountId;
                        return (
                          <Pressable
                            key={acc.id}
                            onPress={() => {
                              haptics.selection();
                              setToAccountId(acc.id);
                            }}
                            style={[
                              styles.pillOption,
                              {
                                backgroundColor: active ? colors.transferSoft : colors.surfaceSubtle,
                                borderColor: active ? colors.transfer : colors.border,
                              },
                            ]}
                          >
                            <AppIcon
                              name={acc.icon}
                              size={15}
                              color={active ? colors.transfer : colors.textSecondary}
                            />
                            <Text
                              style={[
                                TYPOGRAPHY.callout,
                                { color: active ? colors.transfer : colors.textPrimary },
                              ]}
                            >
                              {acc.name}
                            </Text>
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                              {acc.currencyCode}
                            </Text>
                          </Pressable>
                        );
                      })}
                  </ScrollView>

                  {isCrossCurrencyTransfer && selectedToAccount ? (
                    <InputField
                      label={`Received Amount (${selectedToAccount.currencyCode})`}
                      placeholder="Auto-converted if left empty"
                      keyboardType="decimal-pad"
                      value={toAmountInput}
                      onChangeText={setToAmountInput}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>

            {/* Category & Subcategory */}
            {txType === 'expense' || txType === 'income' ? (
              <>
                <Divider />
                <View style={{ gap: SPACING.xs }}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                    Category
                  </Text>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setCategoryPickerOpen(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Choose category"
                    style={[
                      styles.detailCategoryRow,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <IconBadge
                      name={selectedCategoryObj?.icon ?? 'tag'}
                      size={34}
                      iconSize={16}
                      color={selectedCategoryObj?.color ?? colors.accent}
                      backgroundColor={`${selectedCategoryObj?.color ?? colors.accent}1F`}
                    />
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}>
                      {selectedCategoryObj?.name ?? 'Choose category'}
                    </Text>
                    <ChevronRight size={17} color={colors.textTertiary} strokeWidth={2} />
                  </Pressable>

                  {subcategories.length > 0 ? (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        Subcategory
                      </Text>
                      <View style={styles.catGrid}>
                        {subcategories.map((sub) => {
                          const active = sub.id === subcategoryId;
                          return (
                            <Pressable
                              key={sub.id}
                              onPress={() => {
                                haptics.selection();
                                setSubcategoryId(active ? null : sub.id);
                              }}
                              style={[
                                styles.catChip,
                                {
                                  backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                                  borderColor: active ? colors.accent : colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  { color: active ? colors.accent : colors.textSecondary },
                                ]}
                              >
                                {sub.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                </View>
              </>
            ) : null}
          </Card>
          </View>
          </View>

          <View style={isWideLayout ? styles.detailedWideCol : styles.detailedSingleCol}>
          {/* 3. SCHEDULE & DETAILS */}
          <View style={styles.detailSectionGroup}>
          {!isWideLayout ? (
            <Text
              style={[
                TYPOGRAPHY.eyebrow,
                styles.detailSectionEyebrow,
                { color: colors.textTertiary },
              ]}
            >
              SCHEDULE & DETAILS
            </Text>
          ) : null}
          <Card style={{ gap: SPACING.md }}>
            <View style={{ gap: SPACING.xs }}>
              {!isWideLayout ? (
                <SegmentedControl
                  options={DATE_SHORTCUTS}
                  value={dateShortcut}
                  onChange={(next) => setDateKey(next === 'today' ? todayKey : yesterdayKey)}
                  size="sm"
                />
              ) : null}
              <View style={isWideLayout ? styles.wideDateTimeRow : styles.singleDateTimeCol}>
                <View style={isWideLayout ? styles.wideDateCol : undefined}>
                  <CalendarDateField
                    value={dateKey}
                    onChange={setDateKey}
                    maxToday={false}
                    showShortcuts={isWideLayout}
                  />
                </View>
                <TimeWheelField
                  label="Time"
                  value={timeStr}
                  onChange={setTimeStr}
                  containerStyle={isWideLayout ? styles.wideTimeCol : undefined}
                />
              </View>
            </View>

            <Divider />

            <InputField
              ref={detailNotesRef}
              label="Notes"
              placeholder="Optional details..."
              multiline
              value={notes}
              onChangeText={setNotes}
            />

            <View style={{ gap: 8 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                Tags
              </Text>
              <View style={styles.tagInputRow}>
                <InputField
                  placeholder="Add tag (e.g. work, trip)"
                  value={tagDraft}
                  onChangeText={setTagDraft}
                  onSubmitEditing={handleAddTag}
                  returnKeyType="done"
                  containerStyle={{ flex: 1 }}
                />
                <Pressable
                  onPress={handleAddTag}
                  style={[styles.addTagBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                >
                  <Plus size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
              {tags.length > 0 ? (
                <View style={styles.catGrid}>
                  {tags.map((t) => (
                    <Pressable
                      key={t}
                      onPress={() => setTags(tags.filter((x) => x !== t))}
                    >
                      <Badge label={`#${t} ×`} tone="accent" size="md" />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </Card>
          </View>

          {/* 4. AUTOMATION & EXTRAS */}
          {txType !== 'adjustment' ? (
            <View style={styles.detailSectionGroup}>
              {!isWideLayout ? (
                <Text
                  style={[
                    TYPOGRAPHY.eyebrow,
                    styles.detailSectionEyebrow,
                    { color: colors.textTertiary },
                  ]}
                >
                  {txType === 'expense' && isVehicleRelevant ? 'VEHICLE & RECURRING' : 'RECURRING'}
                </Text>
              ) : null}

              {/* Optional Vehicle & Fuel Logging (only shown for car categories or pre-linked vehicles) */}
          {txType === 'expense' && isVehicleRelevant ? (
            <Card style={{ gap: SPACING.sm }}>
              <View style={styles.cardHeaderInline}>
                <Car size={15} color={isVehicleRelevant ? colors.accent : colors.textSecondary} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  Link to Vehicle (Optional)
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                <Pressable
                  onPress={() => {
                    setVehicleId(null);
                    setVehicleChoiceManual(true);
                  }}
                  style={[
                    styles.suggestionChip,
                    {
                      backgroundColor: effectiveVehicleId === null ? colors.accentSoft : colors.surfaceSubtle,
                      borderColor: effectiveVehicleId === null ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      { color: effectiveVehicleId === null ? colors.accent : colors.textSecondary },
                    ]}
                  >
                    None
                  </Text>
                </Pressable>
                {activeVehicles.map((v) => {
                  const active = effectiveVehicleId === v.id;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => {
                        haptics.selection();
                        setVehicleId(v.id);
                        setVehicleChoiceManual(true);
                      }}
                      style={[
                        styles.suggestionChip,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          { color: active ? colors.accent : colors.textPrimary },
                        ]}
                      >
                        {v.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {effectiveVehicleId ? (
                <View style={{ marginTop: 4 }}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setShowVehicleExtras((prev) => !prev);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showVehicleExtras }}
                    style={[
                      styles.vehicleExtrasToggle,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                        {effectiveVehicleExpenseKind === 'fuel'
                          ? 'Fuel & odometer details'
                          : 'Odometer & log details'}
                      </Text>
                      {vehicleExtrasSummary ? (
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                          {vehicleExtrasSummary}
                        </Text>
                      ) : null}
                    </View>
                    <AnimatedChevron
                      expanded={showVehicleExtras}
                      color={colors.textTertiary}
                      reducedMotion={reducedMotion}
                    />
                  </Pressable>

                  <CollapsibleSection expanded={showVehicleExtras} reducedMotion={reducedMotion}>
                    <View style={{ gap: SPACING.sm, paddingTop: SPACING.sm }}>
                      <View style={styles.catGrid}>
                        {VEHICLE_KINDS.map((vk) => {
                          const active = effectiveVehicleExpenseKind === vk.value;
                          return (
                            <Pressable
                              key={vk.value}
                              onPress={() => {
                                setVehicleExpenseKind(vk.value);
                                setVehicleChoiceManual(true);
                              }}
                              style={[
                                styles.suggestionChip,
                                {
                                  backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                                  borderColor: active ? colors.accent : colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  { color: active ? colors.accent : colors.textSecondary },
                                ]}
                              >
                                {vk.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      <View style={styles.dateInputsRow}>
                        <InputField
                          label="Odometer (km)"
                          placeholder="e.g. 64200"
                          keyboardType="number-pad"
                          value={odometerInput}
                          onChangeText={setOdometerInput}
                          returnKeyType={effectiveVehicleExpenseKind === 'fuel' ? 'next' : 'done'}
                          submitBehavior={effectiveVehicleExpenseKind === 'fuel' ? 'submit' : 'blurAndSubmit'}
                          onSubmitEditing={() => {
                            if (effectiveVehicleExpenseKind === 'fuel') fuelLitersRef.current?.focus();
                          }}
                          containerStyle={{ flex: 1 }}
                        />
                        {effectiveVehicleExpenseKind === 'fuel' ? (
                          <InputField
                            ref={fuelLitersRef}
                            label="Fuel Liters"
                            placeholder="e.g. 38.5"
                            keyboardType="decimal-pad"
                            value={fuelLitersInput}
                            onChangeText={setFuelLitersInput}
                            returnKeyType="next"
                            submitBehavior="submit"
                            onSubmitEditing={() => fuelPriceRef.current?.focus()}
                            containerStyle={{ flex: 1 }}
                          />
                        ) : null}
                      </View>

                      {effectiveVehicleExpenseKind === 'fuel' ? (
                        <>
                          <InputField
                            ref={fuelPriceRef}
                            label={`Price per Liter (${currencyCode})`}
                            placeholder="Optional"
                            keyboardType="decimal-pad"
                            value={fuelPriceInput}
                            onChangeText={setFuelPriceInput}
                            returnKeyType="done"
                          />
                          <View style={styles.switchRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                                Full tank fill-up
                              </Text>
                              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                Used to calculate accurate L/100km fuel efficiency.
                              </Text>
                            </View>
                            <AccentSwitch
                              value={isFullTank}
                              onValueChange={setIsFullTank}
                              accessibilityLabel="Full tank fill-up"
                            />
                          </View>
                        </>
                      ) : null}
                    </View>
                  </CollapsibleSection>
                </View>
              ) : null}
            </Card>
          ) : null}

          {/* Smart recurring match / subscription recommendation */}
          {smartRecurringBannerNode}

          {/* Optional Save as Recurring */}
            {!capture && !isLinkingMatchedRecurring && <Card>
              <View style={styles.switchRow}>
                <View style={styles.cardHeaderInline}>
                  <Repeat size={16} color={colors.textSecondary} />
                  <View>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                      Save as recurring rule
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Track future due dates automatically
                    </Text>
                  </View>
                </View>
                <AccentSwitch
                  value={saveAsRecurring}
                  onValueChange={setSaveAsRecurring}
                  accessibilityLabel="Save as recurring rule"
                />
              </View>

              <CollapsibleSection expanded={saveAsRecurring} reducedMotion={reducedMotion}>
                <View style={[styles.catGrid, { paddingTop: SPACING.sm }]}>
                  {RECURRENCE_FREQUENCIES.map((f) => {
                    const active = recurringFreq === f.value;
                    return (
                      <Pressable
                        key={f.value}
                        onPress={() => setRecurringFreq(f.value)}
                        style={[
                          styles.suggestionChip,
                          {
                            backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            { color: active ? colors.accent : colors.textPrimary },
                          ]}
                        >
                          {f.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </CollapsibleSection>
            </Card>}
            </View>
          ) : null}

          {!isWideLayout && errorMsg ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center' }]}>
              {errorMsg}
            </Text>
          ) : null}
          </View>
          </View>
        </KeyboardAwareScrollView>

        {/* Pinned Sticky Action Footer */}
        <View
          style={[
            styles.detailedStickyFooter,
            isWideLayout && styles.detailedStickyFooterWide,
            { backgroundColor: colors.background, borderTopColor: colors.hairline },
          ]}
        >
          {isWideLayout ? (
            <View style={styles.detailedStickyErrorWrap}>
              {errorMsg ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]} numberOfLines={2}>
                  {errorMsg}
                </Text>
              ) : null}
            </View>
          ) : null}
          <View style={isWideLayout ? styles.detailedStickyActionsWide : styles.detailedStickyActionsMobile}>
            {!capture && (
              <Button
                title="Save & Add"
                variant="secondary"
                size="md"
                disabled={submitting || receiptScan.busy}
                onPress={() => handleSave(true)}
                style={{ flex: 1 }}
              />
            )}
            <Button
              title="Save Transaction"
              variant="primary"
              size="md"
              loading={submitting}
              disabled={receiptScan.busy}
              onPress={() => handleSave(false)}
              style={{ flex: 1.4 }}
            />
          </View>
        </View>
              </Animated.View>
            </Animated.View>
          </View>
        </GestureDetector>
      )}

      <CategoryPicker visible={categoryPickerOpen} categories={visibleCategories} selectedId={effectiveCategoryId}
        onClose={() => setCategoryPickerOpen(false)}
        onSelect={id => {
          haptics.selection();
          selectCategory(id);
          setCategoryPickerOpen(false);
        }} />

      {/* Currency Picker Dialog */}
      <CurrencyPickerDialog
        visible={currencyPickerOpen}
        value={currencyCode}
        onSelect={(code) => {
          setCurrencyCode(code);
          setCurrencyManuallyChosen(true);
          setReceiptCurrencyConfirmed(true);
          if (getCurrencyInfo(code).minorUnitDigits === 0 && amountInput.includes('.')) {
            const parsed = Number.parseFloat(amountInput);
            setAmountInput(Number.isFinite(parsed) && parsed > 0 ? String(Math.round(parsed)) : '');
          }
        }}
        onClose={() => setCurrencyPickerOpen(false)}
      />

      {/* Recurring Frequency Dialog */}
      <AppDialog
        visible={recurringPickerOpen}
        onClose={() => setRecurringPickerOpen(false)}
        title="Repeat Frequency"
        message="How often should this entry repeat?"
      >
        <View style={styles.accountDialogList}>
          {RECURRENCE_FREQUENCIES.map((freq, idx) => {
            const active = recurringFreq === freq.value;
            const isLast = idx === RECURRENCE_FREQUENCIES.length - 1;
            return (
              <React.Fragment key={freq.value}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    setRecurringFreq(freq.value);
                    setSaveAsRecurring(true);
                    setRecurringPickerOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.accountDialogRow,
                    (active || pressed) && {
                      backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                    },
                  ]}
                >
                  <Repeat
                    size={17}
                    color={active ? colors.accent : colors.textSecondary}
                    strokeWidth={1.9}
                  />
                  <Text
                    style={[
                      TYPOGRAPHY.callout,
                      {
                        color: colors.textPrimary,
                        fontWeight: active ? '600' : '500',
                        flex: 1,
                      },
                    ]}
                  >
                    {freq.label}
                  </Text>
                  {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                </Pressable>
                {!isLast ? (
                  <View
                    style={[
                      styles.accountDialogDivider,
                      { backgroundColor: colors.hairline },
                    ]}
                  />
                ) : null}
              </React.Fragment>
            );
          })}
        </View>
      </AppDialog>

      {/* Wide Layout Merchant & Note Sheet */}
      <BottomSheet
        visible={wideNoteOpen}
        onClose={() => setWideNoteOpen(false)}
        title={txType === 'transfer' ? 'Transfer Note' : 'Merchant & Note'}
        footer={
          <Button
            title="Done"
            variant="primary"
            size="md"
            onPress={() => setWideNoteOpen(false)}
          />
        }
      >
        <View style={{ gap: SPACING.sm }}>
          <InputField
            label={txType === 'transfer' ? 'Title' : 'Merchant / Payee'}
            placeholder={
              txType === 'transfer' ? 'Title, e.g. Monthly savings' : 'Merchant, e.g. Starbucks'
            }
            value={merchant}
            onChangeText={setMerchant}
          />
          {merchantSuggestions.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {merchantSuggestions.map((m) => {
                const active = merchant.trim() === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => {
                      haptics.selection();
                      setMerchant(m);
                    }}
                    style={[
                      styles.suggestionChip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: active ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {m}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
          <InputField
            label="Notes"
            placeholder="Optional details..."
            multiline
            value={notes}
            onChangeText={setNotes}
          />
        </View>
      </BottomSheet>

      {/* Vehicle Picker Dialog (Quick Mode) */}
      <AppDialog
        visible={vehiclePickerOpen}
        onClose={() => setVehiclePickerOpen(false)}
        title="Vehicle"
        message={
          activeVehicles.length === 0
            ? 'Register your vehicle to track fuel, maintenance, and annual car costs automatically.'
            : undefined
        }
      >
        {activeVehicles.length === 0 ? (
          <View style={{ gap: SPACING.sm }}>
            <Button
              title="Register your vehicle"
              size="md"
              fullWidth
              leftElement={<Plus size={16} color={colors.onAccent} strokeWidth={2.2} />}
              onPress={() => {
                haptics.selection();
                setVehiclePickerOpen(false);
                openScreen('/vehicles');
              }}
            />
          </View>
        ) : (
          <ScrollView
            style={{ maxHeight: 320 }}
            contentContainerStyle={styles.accountDialogList}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {activeVehicles.map((v) => {
              const active = effectiveVehicleId === v.id;
              const vehicleSubtitle = [
                v.year,
                v.make && v.make !== v.name ? v.make : null,
                v.model,
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <React.Fragment key={v.id}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setVehicleId(v.id);
                      setVehicleChoiceManual(true);
                      setVehiclePickerOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.accountDialogRow,
                      (active || pressed) && {
                        backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                      },
                    ]}
                  >
                    <Car
                      size={17}
                      color={active ? colors.accent : colors.textSecondary}
                      strokeWidth={1.9}
                    />
                    <View style={styles.currencyCopyCol}>
                      <Text
                        style={[
                          TYPOGRAPHY.callout,
                          {
                            color: colors.textPrimary,
                            fontWeight: active ? '600' : '500',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {v.name}
                      </Text>
                      {vehicleSubtitle ? (
                        <Text
                          style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}
                          numberOfLines={1}
                        >
                          {vehicleSubtitle}
                        </Text>
                      ) : null}
                    </View>
                    {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                  </Pressable>
                  <View
                    style={[
                      styles.accountDialogDivider,
                      { backgroundColor: colors.hairline },
                    ]}
                  />
                </React.Fragment>
              );
            })}
            <Pressable
              onPress={() => {
                haptics.selection();
                setVehicleId(null);
                setVehicleChoiceManual(true);
                setVehiclePickerOpen(false);
              }}
              style={({ pressed }) => [
                styles.accountDialogRow,
                (effectiveVehicleId === null || pressed) && {
                  backgroundColor:
                    effectiveVehicleId === null ? colors.surfaceSubtle : colors.surfacePressed,
                },
              ]}
            >
              <X
                size={16}
                color={effectiveVehicleId === null ? colors.accent : colors.textTertiary}
                strokeWidth={2}
              />
              <Text
                style={[
                  TYPOGRAPHY.callout,
                  {
                    color: colors.textSecondary,
                    fontWeight: effectiveVehicleId === null ? '600' : '500',
                    flex: 1,
                  },
                ]}
              >
                No vehicle
              </Text>
              {effectiveVehicleId === null ? (
                <Check size={16} color={colors.accent} strokeWidth={2.5} />
              ) : null}
            </Pressable>
          </ScrollView>
        )}
      </AppDialog>

      {/* Date Picker Dialog (Quick Mode) */}
      <AppDialog
        visible={datePickerOpen}
        onClose={() => setDatePickerOpen(false)}
      >
        <CalendarDateField
          value={dateKey}
          onChange={(next) => {
            setDateKey(next);
            setDatePickerOpen(false);
          }}
          embedded
          maxToday
          showShortcuts
        />
      </AppDialog>

      {/* Account Picker Dialog (Quick Mode) */}
      <AppDialog
        visible={accountPickerTarget !== null}
        onClose={() => setAccountPickerTarget(null)}
        title={
          accountPickerTarget === 'to'
            ? 'Destination Account'
            : txType === 'income'
              ? 'Deposit to'
              : txType === 'transfer'
                ? 'Source Account'
                : 'Pay from'
        }
      >
        <ScrollView
          style={{ maxHeight: 340 }}
          contentContainerStyle={styles.accountDialogList}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {activeAccounts
            .filter((a) => (accountPickerTarget === 'to' ? a.id !== accountId : true))
            .map((acc, idx, list) => {
              const active =
                accountPickerTarget === 'to' ? acc.id === toAccountId : acc.id === accountId;
              const isLast = idx === list.length - 1;
              return (
                <React.Fragment key={acc.id}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      if (accountPickerTarget === 'to') {
                        setToAccountId(acc.id);
                      } else {
                        setAccountId(acc.id);
                        if (!capture && !receiptReview && !currencyManuallyChosen && !amountInput.trim()) {
                          setCurrencyCode(acc.currencyCode);
                        }
                      }
                      setAccountPickerTarget(null);
                    }}
                    style={({ pressed }) => [
                      styles.accountDialogRow,
                      (active || pressed) && {
                        backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                      },
                    ]}
                  >
                    <AppIcon
                      name={acc.icon}
                      size={18}
                      color={active ? colors.accent : colors.textSecondary}
                    />
                    <Text
                      style={[
                        TYPOGRAPHY.callout,
                        {
                          color: colors.textPrimary,
                          fontWeight: active ? '600' : '500',
                          flex: 1,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {acc.name}
                    </Text>
                    <Text
                      style={[
                        TYPOGRAPHY.subheadline,
                        {
                          color: colors.textSecondary,
                          fontVariant: ['tabular-nums'],
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {formatMoney(acc.currentBalanceMinor, acc.currencyCode, {
                        masked: settings.hideBalances,
                      })}
                    </Text>
                    {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                  </Pressable>
                  {!isLast ? (
                    <View
                      style={[
                        styles.accountDialogDivider,
                        { backgroundColor: colors.hairline },
                      ]}
                    />
                  ) : null}
                </React.Fragment>
              );
            })}
        </ScrollView>
      </AppDialog>
      <SplitTransactionSheet
        visible={splitSheetOpen}
        onClose={() => setSplitSheetOpen(false)}
        totalAmountMinor={parsedAmountMinor ?? 0}
        currencyCode={currencyCode}
        initialConfig={splitConfig}
        onApply={setSplitConfig}
      />
        </ScreenContainer>
        {receiptScan.processing && <ReceiptProcessingOverlay />}
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splitBarWrap: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  quickAttachersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  quickAttachersRowCompact: {
    marginTop: 2,
  },
  splitBarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  receiptTools: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: SPACING.xs,
  },
  accountDialogList: {
    gap: 2,
  },
  accountDialogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 10,
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  accountDialogDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 10,
  },
  currencyCopyCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  quickVehiclePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 6,
  },
  receiptNotice: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, borderRadius: RADII.lg, padding: SPACING.sm },
  receiptNoticeText: { flex: 1, gap: 3 },
  receiptNoticeAction: { width: 38, height: 38, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  receiptCreateCategory: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end', paddingVertical: SPACING.xs },
  modalRoot: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  sheetContainer: {
    flex: 1,
    overflow: 'hidden',
  },
  dragHandleArea: { height: 26, alignItems: 'center', justifyContent: 'center' },
  dragHandle: { width: 38, height: 4, borderRadius: 2 },
  flex: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBar: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
  },
  quickRoot: {
    flex: 1,
    paddingBottom: SPACING.md,
  },
  quickTopStage: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingBottom: SPACING.sm,
  },
  quickTopStageCompact: {
    justifyContent: 'flex-start',
    paddingTop: 2,
    paddingBottom: SPACING.xs,
  },
  quickTopStageCompactMobile: {
    gap: 4,
    paddingBottom: 6,
  },
  quickNoteWrap: {
    paddingHorizontal: SPACING.xl,
  },
  quickNoteInput: {
    height: 38,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md,
    textAlign: 'center',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  heroAmountWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
  },
  heroAmountWrapCompact: {
    paddingVertical: SPACING.xs,
  },
  quickHeroPills: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  currencyPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroInputDisplay: {
    fontSize: 44,
    lineHeight: 52,
    fontWeight: '700',
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  fxAlertBox: {
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.xs,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  fxAlertTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 56,
    marginBottom: SPACING.sm,
  },
  quickAccountRowCompact: {
    marginBottom: 4,
  },
  transferDateChip: {
    maxWidth: '100%',
  },
  transferRouteWrap: {
    paddingHorizontal: SPACING.md,
    marginTop: 2,
  },
  transferRouteCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  transferRouteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  transferRouteIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transferRouteCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  transferRouteDividerWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  transferRouteDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 55,
    marginRight: 14,
  },
  transferSwapBtn: {
    position: 'absolute',
    right: 40,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  accountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
    maxWidth: '47%',
  },
  accountChipCopy: {
    flexShrink: 1,
  },
  accountChipLabel: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  notePreviewWrap: {
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.xs,
  },
  notePreviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '88%',
  },
  quickCatSection: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    marginTop: 2,
  },
  quickCatRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  quickCatIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickNoteAnimatedWrap: {
    overflow: 'hidden',
    paddingHorizontal: SPACING.lg,
  },
  quickNoteField: {
    height: 42,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickNoteTextInput: {
    flex: 1,
    height: '100%',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  quickRecurringBar: {
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.xs,
    height: 42,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickRecurringLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  freqBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  suggestionPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  detailedContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
    gap: SPACING.sm,
  },
  detailSectionEyebrow: {
    marginTop: SPACING.sm,
    marginLeft: 4,
    letterSpacing: 0.8,
  },
  detailCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  detailedStickyFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  detailAmountRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  detailCurrencyBtn: {
    height: 56,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  fxResolvedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  suggestionChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  cardHeaderInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tagInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateInputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  addTagBtn: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailedFooterBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: SPACING.xs,
  },
  desktopModalRoot: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  shortWideModalRoot: {
    padding: SPACING.sm,
  },
  wideSheetContainer: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  wideTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: SPACING.sm,
  },
  wideHeaderSide: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  wideHeaderSideRight: {
    justifyContent: 'flex-end',
  },
  wideHeaderTypeWrap: {
    flexShrink: 0,
  },
  wideHeaderModeWrap: {
    width: 156,
  },
  quickWideRoot: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
  quickWideLeft: {
    flex: 1.08,
    minWidth: 0,
  },
  quickWideLeftContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.lg,
    gap: SPACING.md,
  },
  quickWideLeftContentCompact: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.xs,
  },
  wideAmountCard: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: 4,
  },
  wideAmountCardCompact: {
    paddingVertical: SPACING.xs,
  },
  wideAmountTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  wideAmountPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  wideCurrencyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroInputDisplayWide: {
    textAlign: 'left',
  },
  heroInputDisplayCompact: {
    fontSize: 34,
    lineHeight: 40,
  },
  fxAlertBoxWide: {
    marginHorizontal: 0,
    marginBottom: 0,
  },
  wideFieldGroup: {
    gap: 6,
  },
  wideFieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  wideFieldEyebrow: {
    letterSpacing: 0.8,
  },
  wideAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wideAccountDateRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  wideAccountCol: {
    flex: 1.3,
    minWidth: 0,
  },
  wideQuickDateCol: {
    flex: 0.9,
    minWidth: 0,
  },
  wideAccountField: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  wideAccountCopy: {
    flex: 1,
    minWidth: 0,
  },
  wideCatRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  quickCatIconBtnFill: {
    flexGrow: 1,
    flexBasis: 44,
    minWidth: 44,
  },
  wideCategoryName: { flexShrink: 1, textAlign: 'right' },
  wideExtrasStack: {
    gap: SPACING.xs,
  },
  wideNoteBtn: {
    height: 42,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickRecurringBarWide: {
    marginHorizontal: 0,
    marginBottom: 0,
    height: 42,
  },
  quickWideDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
  },
  quickWideRight: {
    flex: 1,
    minWidth: 300,
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.lg,
  },
  quickWideRightCompact: {
    minWidth: 270,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  quickWideRightInner: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    maxWidth: 400,
  },
  quickWideKeypadScroll: {
    flex: 1,
    minHeight: 0,
  },
  quickWideKeypadContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
  },
  quickWideFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: SPACING.xs,
  },
  quickWideFooterAtBottom: {
    marginTop: 'auto',
  },
  mobileKeypad: {
    paddingHorizontal: SPACING.md,
  },
  tabletKeypad: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  detailedWideSplitRoot: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
  detailedWideLeft: {
    flex: 1.05,
    minWidth: 0,
  },
  detailedWideRight: {
    flex: 0.95,
    minWidth: 0,
  },
  detailedWidePaneContent: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.lg,
    gap: SPACING.md,
  },
  detailedContentWide: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  detailedSingleCol: {
    gap: SPACING.sm,
  },
  detailedWideColumns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.lg,
  },
  detailedWideCol: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.md,
  },
  detailSectionGroup: {
    gap: 6,
  },
  detailSectionEyebrowFirst: {
    marginTop: 0,
  },
  detailSectionEyebrowWide: {
    marginTop: 0,
  },
  singleDateTimeCol: {
    gap: SPACING.xs,
  },
  wideDateTimeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  wideDateCol: {
    flex: 1.35,
    minWidth: 0,
  },
  wideTimeCol: {
    flex: 0.65,
    minWidth: 0,
  },
  detailedStickyFooterWide: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailedStickyErrorWrap: {
    flex: 1,
    minWidth: 0,
    paddingRight: SPACING.md,
  },
  detailedStickyActionsMobile: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  detailedStickyActionsWide: {
    width: 360,
    maxWidth: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 64,
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  mobilePagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  mobilePagerTrack: {
    flex: 1,
    flexDirection: 'row',
  },
  vehicleExtrasToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  collapsibleMeasure: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  smartRecurringBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  smartRecurringCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  smartRecurringTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smartRecurringPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
