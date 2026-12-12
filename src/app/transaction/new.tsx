import { CategoryPicker } from '@/components/CategoryPicker';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/Typography';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Car,
  Check,
  Plus,
  Repeat,
  X,
} from 'lucide-react-native';
import type {
  RecurrenceFrequency,
  TransactionType,
  VehicleExpenseKind,
} from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { FEATURED_CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import {
  convertMinorAmount,
  formatMoney,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import { toDateKey } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  InputField,
  NumericKeypad,
  ScreenContainer,
  SegmentedControl,
} from '@/components/ui';

type EntryMode = 'quick' | 'detailed';

const MODE_OPTIONS: readonly { value: EntryMode; label: string }[] = [
  { value: 'quick', label: 'Quick' },
  { value: 'detailed', label: 'Detailed' },
];

const QUICK_TYPE_OPTIONS: readonly { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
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

export default function NewTransactionScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    vehicleId?: string;
    accountId?: string;
    type?: string;
    mode?: string;
    kind?: string;
  }>();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  const setExchangeRate = useFinanceStore((s) => s.setExchangeRate);
  const addRecurringRule = useFinanceStore((s) => s.addRecurringRule);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );
  const activeVehicles = useMemo(
    () => vehicles.filter((v) => !v.deletedAt && !v.isArchived),
    [vehicles],
  );

  const defaultAccountId =
    (params.accountId && activeAccounts.some((a) => a.id === params.accountId)
      ? params.accountId
      : settings.lastUsedAccountId &&
          activeAccounts.some((a) => a.id === settings.lastUsedAccountId)
        ? settings.lastUsedAccountId
        : activeAccounts[0]?.id) ?? '';

  const defaultAccount = activeAccounts.find((a) => a.id === defaultAccountId);

  const [mode, setMode] = useState<EntryMode>(
    params.mode === 'detailed' || params.vehicleId ? 'detailed' : 'quick',
  );
  const [txType, setTxType] = useState<TransactionType>(
    params.type === 'income' || params.type === 'transfer' || params.type === 'adjustment'
      ? params.type
      : 'expense',
  );
  const [amountInput, setAmountInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(
    defaultAccount?.currencyCode ?? settings.lastUsedCurrency ?? settings.baseCurrency,
  );
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [toAccountId, setToAccountId] = useState(
    activeAccounts.find((a) => a.id !== defaultAccountId)?.id ?? '',
  );
  const [toAmountInput, setToAmountInput] = useState('');
  const [adjustmentSign, setAdjustmentSign] = useState<1 | -1>(1);

  const [categoryId, setCategoryId] = useState<string | null>(
    params.vehicleId ? (params.kind === 'maintenance' ? 'cat_car_maint' : 'cat_fuel') : null,
  );
  const [subcategoryId, setSubcategoryId] = useState<string | null>(null);
  const [merchant, setMerchant] = useState('');
  const [notes, setNotes] = useState('');
  const [dateKey, setDateKey] = useState(toDateKey(new Date()));
  const [timeStr, setTimeStr] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');

  // Inline FX rate entry when missing
  const [customRateInput, setCustomRateInput] = useState('');
  const [saveCustomRate, setSaveCustomRate] = useState(true);

  // Vehicle / Fuel fields
  const [vehicleId, setVehicleId] = useState<string | null>(params.vehicleId ?? null);
  const [vehicleExpenseKind, setVehicleExpenseKind] = useState<VehicleExpenseKind>(
    params.kind === 'maintenance' ? 'maintenance' : 'fuel',
  );
  const [fuelLitersInput, setFuelLitersInput] = useState('');
  const [fuelPriceInput, setFuelPriceInput] = useState('');
  const [odometerInput, setOdometerInput] = useState('');
  const [isFullTank, setIsFullTank] = useState(true);

  // Save as recurring rule
  const [saveAsRecurring, setSaveAsRecurring] = useState(false);
  const [recurringFreq, setRecurringFreq] = useState<RecurrenceFrequency>('monthly');

  // Picker modals
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [accountPickerTarget, setAccountPickerTarget] = useState<'from' | 'to' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Keep currency aligned when switching source account in Quick mode
  const selectedAccount = activeAccounts.find((a) => a.id === accountId);
  const selectedToAccount = activeAccounts.find((a) => a.id === toAccountId);
  const isCrossCurrencyTransfer =
    txType === 'transfer' &&
    selectedAccount &&
    selectedToAccount &&
    selectedAccount.currencyCode.toUpperCase() !== selectedToAccount.currencyCode.toUpperCase();

  // Sort categories: matching kind, parent categories first, recently used first
  const visibleCategories = useMemo(() => {
    const kind = txType === 'income' ? 'income' : 'expense';
    const recentOrder = new Map<string, number>();
    settings.recentCategoryIds.forEach((id, idx) => recentOrder.set(id, idx));

    return categories
      .filter((c) => !c.deletedAt && !c.isArchived && !c.parentId && c.kind === kind)
      .sort((a, b) => {
        const ra = recentOrder.get(a.id);
        const rb = recentOrder.get(b.id);
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return a.sortOrder - b.sortOrder;
      });
  }, [categories, txType, settings.recentCategoryIds]);

  const effectiveCategoryId = useMemo(() => {
    if (txType === 'transfer' || txType === 'adjustment') return null;
    if (categoryId && visibleCategories.some((c) => c.id === categoryId)) {
      return categoryId;
    }
    return visibleCategories[0]?.id ?? null;
  }, [txType, visibleCategories, categoryId]);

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

  // FX rate resolution
  const baseCurrency = settings.baseCurrency;
  const isForeignCurrency = currencyCode.toUpperCase() !== baseCurrency.toUpperCase();
  const resolvedRateObj = useMemo(() => {
    if (!isForeignCurrency) return null;
    return resolveExchangeRate(currencyCode, baseCurrency, exchangeRates);
  }, [isForeignCurrency, currencyCode, baseCurrency, exchangeRates]);

  const parsedCustomRate = useMemo(() => {
    const n = Number.parseFloat(customRateInput.replace(/,/g, '').trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [customRateInput]);

  // If currency is LBP and base is USD, users naturally type "89500" meaning 1 USD = 89500 LBP
  const isInverseNaturalRate =
    currencyCode.toUpperCase() === 'LBP' && baseCurrency.toUpperCase() === 'USD';

  const effectiveRateToBase = useMemo(() => {
    if (!isForeignCurrency) return 1;
    if (resolvedRateObj) return resolvedRateObj.rate;
    if (parsedCustomRate !== null) {
      return isInverseNaturalRate ? 1 / parsedCustomRate : parsedCustomRate;
    }
    return null;
  }, [isForeignCurrency, resolvedRateObj, parsedCustomRate, isInverseNaturalRate]);

  const parsedAmountMinor = useMemo(
    () => parseAmountToMinor(amountInput, currencyCode) ?? 0,
    [amountInput, currencyCode],
  );

  const previewBaseMinor = useMemo(() => {
    if (!isForeignCurrency || parsedAmountMinor <= 0) return null;
    return convertMinorAmount(parsedAmountMinor, currencyCode, baseCurrency, effectiveRateToBase);
  }, [isForeignCurrency, parsedAmountMinor, currencyCode, baseCurrency, effectiveRateToBase]);

  // Auto-show vehicle section when a car/fuel category is selected or a vehicle is linked
  const isVehicleRelevant =
    activeVehicles.length > 0 &&
    (vehicleId !== null ||
      effectiveCategoryId === 'cat_fuel' ||
      effectiveCategoryId === 'cat_car_maint' ||
      effectiveCategoryId === 'cat_car_ins' ||
      effectiveCategoryId === 'cat_parking');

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

  const handleSave = async (addAnother: boolean) => {
    setErrorMsg(null);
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

    setSubmitting(true);
    try {
      // Save custom FX rate if user entered one and toggled persistence
      if (isForeignCurrency && !resolvedRateObj && parsedCustomRate !== null && saveCustomRate) {
        if (isInverseNaturalRate) {
          await setExchangeRate(baseCurrency, currencyCode, parsedCustomRate, 'manual');
        } else {
          await setExchangeRate(currencyCode, baseCurrency, parsedCustomRate, 'manual');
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
              exchangeRates,
            );
            toAmountMinor =
              convertMinorAmount(
                parsedAmountMinor,
                currencyCode,
                selectedToAccount.currencyCode,
                pairRate?.rate,
              ) ?? parsedAmountMinor;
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

      await addTransaction({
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
        vehicleId: vehicleId,
        vehicleExpenseKind: vehicleId ? vehicleExpenseKind : null,
        fuelLiters: vehicleId && Number.isFinite(fuelLiters) ? fuelLiters : null,
        fuelPricePerLiterMinor: vehicleId ? fuelPriceMinor : null,
        odometerKm: vehicleId && Number.isFinite(odometerKm) ? odometerKm : null,
        isFullTank: vehicleId && vehicleExpenseKind === 'fuel' ? isFullTank : null,
      });

      if (saveAsRecurring && txType !== 'adjustment') {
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
          isSubscription: effectiveCategoryId === 'cat_subscriptions',
          notes: notes.trim() || null,
        });
      }

      haptics.success();

      if (addAnother) {
        setAmountInput('');
        setMerchant('');
        setNotes('');
        setToAmountInput('');
        setFuelLitersInput('');
        setOdometerInput('');
        setSaveAsRecurring(false);
      } else {
        router.back();
      }
    } catch (err) {
      haptics.error();
      const msg = err instanceof Error ? err.message : 'Unable to save transaction.';
      setErrorMsg(msg);
      if (activeAccounts.length === 0) {
        Alert.alert('Account required', 'Please create an account first.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const quickCategories = visibleCategories.slice(0, 4);
  const selected = visibleCategories.find(cat => cat.id === effectiveCategoryId);
  if (selected && !quickCategories.includes(selected)) quickCategories[3] = selected;

  const renderCategory = (cat: (typeof visibleCategories)[number]) => {
    const active = cat.id === effectiveCategoryId;
    return (
      <Pressable
        key={cat.id}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={() => {
          haptics.selection();
          setCategoryId(cat.id);
          setSubcategoryId(null);
          setCategoryPickerOpen(false);
        }}
        style={[
          styles.quickCatChip,
          {
            backgroundColor: active ? colors.accentSoft : colors.surface,
            borderColor: active ? colors.accent : colors.border,
          },
        ]}
      >
        <AppIcon
          name={cat.icon}
          size={16}
          color={active ? colors.accent : cat.color}
        />
        <Text
          style={[
            TYPOGRAPHY.caption,
            { flexShrink: 1, color: active ? colors.accent : colors.textPrimary },
          ]}
          numberOfLines={1}
        >
          {cat.name}
        </Text>
      </Pressable>
    );
  };

  const dismissSwipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Platform.OS !== 'ios' && !submitting && gesture.dy > 14 && gesture.dy > Math.abs(gesture.dx) * 1.5,
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dy > 60 || (gesture.dy > 22 && gesture.vy > 0.6)) router.back();
    },
  }), [submitting]);

  return (
    <ScreenContainer keyboardAvoiding padded={false}>
      <View {...dismissSwipe.panHandlers} style={styles.dragHandleArea}>
        <View style={[styles.dragHandle, { backgroundColor: colors.borderStrong }]} />
      </View>
      <View style={[styles.topHeader, { borderBottomColor: colors.hairline }]}>
        <Pressable
          onPress={() => {
            haptics.selection();
            router.back();
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
        >
          <X size={18} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>

        <View style={{ width: 184 }}>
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

        <View style={{ width: 38 }} />
      </View>

      {/* Transaction Type Switcher */}
      <View style={styles.typeBar}>
        <SegmentedControl
          options={mode === 'quick' ? QUICK_TYPE_OPTIONS : DETAILED_TYPE_OPTIONS}
          value={txType}
          onChange={setTxType}
          size="sm"
        />
      </View>

      {mode === 'quick' ? (
        /* ========================== QUICK MODE (3-5s) ========================== */
        <View style={styles.quickRoot}>
          <ScrollView contentContainerStyle={styles.quickTopStage} keyboardShouldPersistTaps="handled">
            {/* Hero Amount + Currency Pill */}
            <View style={styles.heroAmountWrap}>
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

              {isForeignCurrency && previewBaseMinor !== null ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
                  ≈ {formatMoney(previewBaseMinor, baseCurrency)}
                </Text>
              ) : null}
            </View>

            {/* Inline missing exchange rate prompt — NEVER guesses! */}
            {isForeignCurrency && !resolvedRateObj ? (
              <View
                style={[
                  styles.fxAlertBox,
                  { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                ]}
              >
                <View style={styles.fxAlertTop}>
                  <AlertTriangle size={15} color={colors.warning} strokeWidth={2} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                    No {currencyCode}→{baseCurrency} rate saved. Enter rate to convert:
                  </Text>
                </View>
                <InputField
                  placeholder={
                    isInverseNaturalRate
                      ? `1 ${baseCurrency} in ${currencyCode} (e.g. 89500)`
                      : `1 ${currencyCode} in ${baseCurrency}`
                  }
                  keyboardType="decimal-pad"
                  value={customRateInput}
                  onChangeText={setCustomRateInput}
                />
              </View>
            ) : null}

            {errorMsg ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center', marginBottom: 4 }]}>
                {errorMsg}
              </Text>
            ) : null}

            {/* Account Pill Selector */}
            <View style={styles.quickAccountRow}>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setAccountPickerTarget('from');
                }}
                style={[
                  styles.accountChip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <AppIcon
                  name={selectedAccount?.icon ?? 'wallet'}
                  size={15}
                  color={colors.accent}
                />
                <Text
                  style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flexShrink: 1 }]}
                  numberOfLines={1}
                >
                  {selectedAccount?.name ?? 'Select Account'}
                </Text>
              </Pressable>

              {txType === 'transfer' ? (
                <>
                  <ArrowRight size={16} color={colors.textTertiary} />
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setAccountPickerTarget('to');
                    }}
                    style={[
                      styles.accountChip,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <AppIcon
                      name={selectedToAccount?.icon ?? 'landmark'}
                      size={15}
                      color={colors.transfer}
                    />
                    <Text
                      style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flexShrink: 1 }]}
                      numberOfLines={1}
                    >
                      {selectedToAccount?.name ?? 'To Account'}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </View>

            {/* Compact optional merchant/note pill */}
            <View style={styles.quickNoteWrap}>
              <TextInput
                value={merchant}
                onChangeText={setMerchant}
                placeholder={
                  txType === 'transfer'
                    ? 'Add transfer note (optional)'
                    : 'Add merchant or note (optional)'
                }
                placeholderTextColor={colors.textTertiary}
                selectionColor={colors.accent}
                returnKeyType="done"
                style={[
                  styles.quickNoteInput,
                  TYPOGRAPHY.subheadline,
                  {
                    color: colors.textPrimary,
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              />
            </View>

            {txType !== 'transfer' ? (
              <View style={styles.quickCatRow}>
                {quickCategories.map(renderCategory)}
                {visibleCategories.length > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="All categories"
                    onPress={() => setCategoryPickerOpen(true)}
                    style={[styles.quickCatChip, { borderColor: colors.borderStrong }]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: colors.accent }]}>All categories</Text>
                  </Pressable>
                )}
              </View>
            ) : null}
          </ScrollView>

          {/* Custom Fintech Numeric Keypad */}
          <NumericKeypad
            value={amountInput}
            currencyCode={currencyCode}
            onChange={setAmountInput}
            style={{ paddingHorizontal: SPACING.md }}
          />

          {/* Quick Save Buttons */}
          <View style={styles.quickFooter}>
            <Button
              title="Save & Add"
              variant="secondary"
              size="md"
              disabled={submitting}
              onPress={() => handleSave(true)}
              style={{ flex: 1 }}
            />
            <Button
              title="Save"
              variant="primary"
              size="md"
              loading={submitting}
              onPress={() => handleSave(false)}
              style={{ flex: 1.5 }}
            />
          </View>
        </View>
      ) : (
        /* =========================== DETAILED MODE =========================== */
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.detailedContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Amount & Currency */}
          <Card style={{ gap: SPACING.sm }}>
            <View style={styles.detailAmountRow}>
              <InputField
                label="Amount"
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={amountInput}
                onChangeText={setAmountInput}
                containerStyle={{ flex: 1 }}
                style={[TYPOGRAPHY.amountLg, { fontSize: 22 }]}
              />
              <View style={{ paddingTop: 22 }}>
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
            {isForeignCurrency ? (
              resolvedRateObj ? (
                <View style={styles.fxResolvedRow}>
                  <Badge
                    label={`1 ${currencyCode} = ${resolvedRateObj.rate.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')} ${baseCurrency}`}
                    tone="neutral"
                  />
                  {previewBaseMinor !== null ? (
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
                      Exchange rate needed ({currencyCode} → {baseCurrency}). Leave blank to record
                      without base conversion.
                    </Text>
                  </View>
                  <InputField
                    placeholder={
                      isInverseNaturalRate
                        ? `1 ${baseCurrency} in ${currencyCode} (e.g. 89500)`
                        : `1 ${currencyCode} in ${baseCurrency}`
                    }
                    keyboardType="decimal-pad"
                    value={customRateInput}
                    onChangeText={setCustomRateInput}
                  />
                  <View style={styles.switchRow}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Save rate for future transactions
                    </Text>
                    <Switch
                      value={saveCustomRate}
                      onValueChange={setSaveCustomRate}
                      trackColor={{ false: colors.borderStrong, true: colors.accent }}
                    />
                  </View>
                </View>
              )
            ) : null}
          </Card>

          {/* Merchant + Smart Suggestions */}
          <Card style={{ gap: SPACING.sm }}>
            <InputField
              label={txType === 'transfer' ? 'Description' : 'Merchant / Title'}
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
          </Card>

          {/* Accounts */}
          <Card style={{ gap: SPACING.sm }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              {txType === 'transfer' ? 'From Account' : 'Account'}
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
                      setCurrencyCode(acc.currencyCode);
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
              <View style={{ gap: SPACING.sm, marginTop: 4 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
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
          </Card>

          {/* Category & Subcategory */}
          {txType === 'expense' || txType === 'income' ? (
            <Card style={{ gap: SPACING.sm }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Category</Text>
              <Button title={selected?.name ?? 'Choose category'} variant="secondary"
                onPress={() => setCategoryPickerOpen(true)} />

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
            </Card>
          ) : null}

          {/* Date & Time */}
          <Card style={{ gap: SPACING.sm }}>
            <View style={styles.cardHeaderInline}>
              <Calendar size={15} color={colors.textSecondary} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Date & Time</Text>
            </View>
            <View style={styles.quickDateBtns}>
              {[
                { label: 'Today', daysAgo: 0 },
                { label: 'Yesterday', daysAgo: 1 },
              ].map((preset) => {
                const target = new Date();
                target.setDate(target.getDate() - preset.daysAgo);
                const key = toDateKey(target);
                const active = dateKey === key;
                return (
                  <Pressable
                    key={preset.label}
                    onPress={() => {
                      haptics.selection();
                      setDateKey(key);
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
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.dateInputsRow}>
              <InputField
                label="Date (YYYY-MM-DD)"
                value={dateKey}
                onChangeText={setDateKey}
                placeholder="YYYY-MM-DD"
                containerStyle={{ flex: 1.4 }}
              />
              <InputField
                label="Time (HH:MM)"
                value={timeStr}
                onChangeText={setTimeStr}
                placeholder="14:30"
                containerStyle={{ flex: 1 }}
              />
            </View>
          </Card>

          {/* Optional Vehicle & Fuel Logging */}
          {txType === 'expense' && activeVehicles.length > 0 ? (
            <Card style={{ gap: SPACING.sm }}>
              <View style={styles.cardHeaderInline}>
                <Car size={15} color={isVehicleRelevant ? colors.accent : colors.textSecondary} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Link to Vehicle (Optional)
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                <Pressable
                  onPress={() => setVehicleId(null)}
                  style={[
                    styles.suggestionChip,
                    {
                      backgroundColor: vehicleId === null ? colors.accentSoft : colors.surfaceSubtle,
                      borderColor: vehicleId === null ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.caption,
                      { color: vehicleId === null ? colors.accent : colors.textSecondary },
                    ]}
                  >
                    None
                  </Text>
                </Pressable>
                {activeVehicles.map((v) => {
                  const active = vehicleId === v.id;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => {
                        haptics.selection();
                        setVehicleId(v.id);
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

              {vehicleId ? (
                <View style={{ gap: SPACING.sm, marginTop: 4 }}>
                  <View style={styles.catGrid}>
                    {VEHICLE_KINDS.map((vk) => {
                      const active = vehicleExpenseKind === vk.value;
                      return (
                        <Pressable
                          key={vk.value}
                          onPress={() => setVehicleExpenseKind(vk.value)}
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
                      containerStyle={{ flex: 1 }}
                    />
                    {vehicleExpenseKind === 'fuel' ? (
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

                  {vehicleExpenseKind === 'fuel' ? (
                    <>
                      <InputField
                        label={`Price per Liter (${currencyCode})`}
                        placeholder="Optional"
                        keyboardType="decimal-pad"
                        value={fuelPriceInput}
                        onChangeText={setFuelPriceInput}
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
                        <Switch
                          value={isFullTank}
                          onValueChange={setIsFullTank}
                          trackColor={{ false: colors.borderStrong, true: colors.accent }}
                        />
                      </View>
                    </>
                  ) : null}
                </View>
              ) : null}
            </Card>
          ) : null}

          {/* Tags & Notes */}
          <Card style={{ gap: SPACING.sm }}>
            <InputField
              label="Notes"
              placeholder="Optional details..."
              multiline
              value={notes}
              onChangeText={setNotes}
            />

            <View style={{ gap: 8 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Tags</Text>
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

          {/* Optional Save as Recurring */}
          {txType !== 'adjustment' ? (
            <Card style={{ gap: SPACING.sm }}>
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
                <Switch
                  value={saveAsRecurring}
                  onValueChange={setSaveAsRecurring}
                  trackColor={{ false: colors.borderStrong, true: colors.accent }}
                />
              </View>

              {saveAsRecurring ? (
                <View style={styles.catGrid}>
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
              ) : null}
            </Card>
          ) : null}

          {errorMsg ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center' }]}>
              {errorMsg}
            </Text>
          ) : null}

          <View style={styles.detailedFooterBtns}>
            <Button
              title="Save & Add Another"
              variant="secondary"
              size="lg"
              disabled={submitting}
              onPress={() => handleSave(true)}
              style={{ flex: 1 }}
            />
            <Button
              title="Save Transaction"
              variant="primary"
              size="lg"
              loading={submitting}
              onPress={() => handleSave(false)}
              style={{ flex: 1.3 }}
            />
          </View>
        </ScrollView>
      )}

      <CategoryPicker visible={categoryPickerOpen} categories={visibleCategories} selectedId={effectiveCategoryId}
        onClose={() => setCategoryPickerOpen(false)}
        onSelect={id => {
          haptics.selection();
          setCategoryId(id);
          setSubcategoryId(null);
          setCategoryPickerOpen(false);
        }} />

      {/* Currency Picker Sheet */}
      <BottomSheet
        visible={currencyPickerOpen}
        onClose={() => setCurrencyPickerOpen(false)}
        title="Select Currency"
      >
        <View style={{ gap: 8 }}>
          {FEATURED_CURRENCIES.map((code) => {
            const info = getCurrencyInfo(code);
            const active = currencyCode.toUpperCase() === code;
            return (
              <Pressable
                key={code}
                onPress={() => {
                  haptics.selection();
                  setCurrencyCode(code);
                  setCurrencyPickerOpen(false);
                }}
                style={[
                  styles.pickerRow,
                  {
                    backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <View>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    {info.code} · {info.symbol}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {info.name}
                  </Text>
                </View>
                {active ? <Check size={18} color={colors.accent} strokeWidth={2.5} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      {/* Account Picker Sheet (Quick Mode) */}
      <BottomSheet
        visible={accountPickerTarget !== null}
        onClose={() => setAccountPickerTarget(null)}
        title={accountPickerTarget === 'to' ? 'Destination Account' : 'Select Account'}
      >
        <View style={{ gap: 8 }}>
          {activeAccounts
            .filter((a) => (accountPickerTarget === 'to' ? a.id !== accountId : true))
            .map((acc) => {
              const active =
                accountPickerTarget === 'to' ? acc.id === toAccountId : acc.id === accountId;
              return (
                <Pressable
                  key={acc.id}
                  onPress={() => {
                    haptics.selection();
                    if (accountPickerTarget === 'to') {
                      setToAccountId(acc.id);
                    } else {
                      setAccountId(acc.id);
                      setCurrencyCode(acc.currencyCode);
                    }
                    setAccountPickerTarget(null);
                  }}
                  style={[
                    styles.pickerRow,
                    {
                      backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <View style={styles.cardHeaderInline}>
                    <AppIcon name={acc.icon} size={18} color={colors.textPrimary} />
                    <View>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                        {acc.name}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {formatMoney(acc.currentBalanceMinor, acc.currencyCode, {
                          masked: settings.hideBalances,
                        })}
                      </Text>
                    </View>
                  </View>
                  {active ? <Check size={18} color={colors.accent} strokeWidth={2.5} /> : null}
                </Pressable>
              );
            })}
        </View>
      </BottomSheet>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
  currencyPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 6,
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
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
  },
  accountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
    maxWidth: '46%',
  },
  quickCatRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: SPACING.md,
    gap: 8,
  },
  quickCatChip: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  quickFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  detailedContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  detailAmountRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  detailCurrencyBtn: {
    height: 48,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
  quickDateBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  dateInputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tagInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
});
