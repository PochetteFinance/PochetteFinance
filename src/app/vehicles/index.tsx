import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Archive,
  Calendar,
  Camera,
  Car,
  Fuel,
  ImagePlus,
  Pencil,
  Receipt,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react-native';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { Transaction, Vehicle, VehicleExpenseKind } from '@/types/domain';
import {
  AppDialog,
  BottomSheet,
  Button,
  CalendarDateField,
  Card,
  CloudPullToRefresh,
  ConfirmDialog,
  Divider,
  EmptyState,
  IconBadge,
  InputField,
  PremiumBar,
  StackedAllocationBar,
  TransactionRow,
} from '@/components/ui';
import { ChartCard, ScrubLineChart } from '@/components/charts';
import { computeVehicleAnalytics } from '@/services/analytics/engine';
import { formatMoney, parseAmountToMinor, resolveExchangeRate } from '@/utils/money';
import { formatRelativeDayHeader, toDateKey } from '@/utils/date';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { showAlert } from '@/utils/alert';
import {
  getVehiclePhotoUri,
  pickAndSaveVehiclePhoto,
  removeVehiclePhoto,
} from '@/utils/vehiclePhotos';

const MAINTENANCE_CATEGORIES: readonly {
  kind: VehicleExpenseKind;
  label: string;
  icon: string;
  categoryId: string;
}[] = [
  { kind: 'oil_change', label: 'Oil Change', icon: 'droplets', categoryId: 'cat_car_maint' },
  { kind: 'tires', label: 'Tires', icon: 'car', categoryId: 'cat_car_maint' },
  { kind: 'repair', label: 'Repair', icon: 'wrench', categoryId: 'cat_car_maint' },
  { kind: 'maintenance', label: 'Routine Service', icon: 'shield-check', categoryId: 'cat_car_maint' },
  { kind: 'insurance', label: 'Insurance', icon: 'shield', categoryId: 'cat_car_ins' },
  { kind: 'registration', label: 'Registration', icon: 'file-text', categoryId: 'cat_car_ins' },
  { kind: 'wash', label: 'Wash & Care', icon: 'bath', categoryId: 'cat_car_maint' },
  { kind: 'other', label: 'Other', icon: 'tag', categoryId: 'cat_car_maint' },
];

interface ExpenseBucket {
  id: string;
  label: string;
  amountMinor: number;
  sharePct: number;
  icon: string;
  color: string;
}

export default function VehiclesScreen() {
  const { colors } = useTheme();
  const desktopContentStyle = useDesktopContentStyle();

  const vehicles = useFinanceStore((s) => s.vehicles);
  const transactions = useFinanceStore((s) => s.transactions);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addVehicle = useFinanceStore((s) => s.addVehicle);
  const updateVehicle = useFinanceStore((s) => s.updateVehicle);
  const archiveVehicle = useFinanceStore((s) => s.archiveVehicle);
  const deleteVehicle = useFinanceStore((s) => s.deleteVehicle);
  const addTransaction = useFinanceStore((s) => s.addTransaction);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && !a.isArchived),
    [accounts],
  );
  const defaultAccountId =
    (settings.lastUsedAccountId && activeAccounts.some((a) => a.id === settings.lastUsedAccountId)
      ? settings.lastUsedAccountId
      : activeAccounts[0]?.id) ?? '';

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => !v.deletedAt && !v.isArchived),
    [vehicles],
  );

  const [selectedId, setSelectedId] = useState<string | null>(activeVehicles[0]?.id ?? null);

  const selectedVehicle = useMemo(
    () => activeVehicles.find((v) => v.id === selectedId) ?? activeVehicles[0] ?? null,
    [activeVehicles, selectedId],
  );

  // Streamlined Add/Edit Vehicle sheet (expense-focused, minimal fields)
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [menuVehicle, setMenuVehicle] = useState<Vehicle | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState(false);
  const [txActionTarget, setTxActionTarget] = useState<Transaction | null>(null);
  const [photoUriById, setPhotoUriById] = useState<Record<string, string | null>>({});
  const [photoPickerVehicle, setPhotoPickerVehicle] = useState<Vehicle | null>(null);

  const selectedVehicleId = selectedVehicle?.id ?? null;
  useEffect(() => {
    if (!selectedVehicleId) return;
    let cancelled = false;
    void getVehiclePhotoUri(selectedVehicleId).then((uri) => {
      if (cancelled) return;
      setPhotoUriById((prev) => (prev[selectedVehicleId] === uri ? prev : { ...prev, [selectedVehicleId]: uri }));
    });
    return () => {
      cancelled = true;
    };
  }, [selectedVehicleId]);

  const selectedPhotoUri = selectedVehicleId ? (photoUriById[selectedVehicleId] ?? null) : null;

  const handlePickVehiclePhoto = async (vehicle: Vehicle, source: 'library' | 'camera') => {
    setPhotoPickerVehicle(null);
    const res = await pickAndSaveVehiclePhoto(vehicle.id, source);
    if (res.status === 'saved') {
      haptics.success();
      setPhotoUriById((prev) => ({ ...prev, [vehicle.id]: res.uri }));
    } else if (res.status === 'permission') {
      showAlert(
        'Permission needed',
        source === 'camera'
          ? 'Allow camera access in your phone settings to take a photo of your vehicle.'
          : 'Allow photo library access in your phone settings to choose a photo of your vehicle.',
      );
    } else if (res.status === 'error') {
      haptics.error();
      showAlert('Could not save photo', res.message);
    }
  };

  const handleRemoveVehiclePhoto = async (vehicle: Vehicle) => {
    setPhotoPickerVehicle(null);
    await removeVehiclePhoto(vehicle.id);
    haptics.selection();
    setPhotoUriById((prev) => ({ ...prev, [vehicle.id]: null }));
  };
  const fixProblemRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [name, setName] = useState('');
  const [yearInput, setYearInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.baseCurrency);
  const [nextServiceDate, setNextServiceDate] = useState('');
  const [nextInsuranceDate, setNextInsuranceDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Streamlined Log Fuel / Log Maintenance sheets
  const [logMode, setLogMode] = useState<'fuel' | 'maintenance' | null>(null);
  const [fuelTrendGranularity, setFuelTrendGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [logAmount, setLogAmount] = useState('');
  const [logDate, setLogDate] = useState(() => toDateKey(new Date()));
  const [logAccountId, setLogAccountId] = useState(defaultAccountId);
  const [fixProblem, setFixProblem] = useState('');
  const [fixKind, setFixKind] = useState<VehicleExpenseKind>('repair');
  const [logError, setLogError] = useState<string | null>(null);
  const [logSaving, setLogSaving] = useState(false);

  const openLogSheet = (mode: 'fuel' | 'maintenance') => {
    haptics.selection();
    setLogMode(mode);
    setLogAmount('');
    setLogDate(toDateKey(new Date()));
    setLogAccountId(defaultAccountId);
    setFixProblem('');
    setFixKind('repair');
    setLogError(null);
  };

  const handleSaveVehicleExpense = async () => {
    if (!selectedVehicle || !logMode) return;
    setLogError(null);

    const chosenAccount = activeAccounts.find((a) => a.id === logAccountId) ?? activeAccounts[0];
    if (!chosenAccount) {
      setLogError('Create an account first before logging an expense.');
      return;
    }

    const currency = chosenAccount.currencyCode;
    const minor = parseAmountToMinor(logAmount, currency) ?? 0;
    if (minor <= 0) {
      haptics.error();
      setLogError('Enter an amount greater than zero.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate.trim())) {
      setLogError('Date must be in YYYY-MM-DD format.');
      return;
    }

    const [y, m, d] = logDate.trim().split('-').map(Number);
    const now = new Date();
    const occurredDate = new Date(
      y || now.getFullYear(),
      (m || 1) - 1,
      d || 1,
      now.getHours(),
      now.getMinutes(),
    );

    const isForeign = currency.toUpperCase() !== settings.baseCurrency.toUpperCase();
    const fxRate = isForeign
      ? resolveExchangeRate(currency, settings.baseCurrency, exchangeRates)?.rate ?? null
      : 1;

    const fixMeta = MAINTENANCE_CATEGORIES.find((c) => c.kind === fixKind) ?? MAINTENANCE_CATEGORIES[2];
    const resolvedCategoryId = logMode === 'fuel' ? 'cat_fuel' : fixMeta.categoryId;
    const resolvedKind: VehicleExpenseKind = logMode === 'fuel' ? 'fuel' : fixKind;
    const resolvedMerchant =
      logMode === 'fuel'
        ? `Fuel (${selectedVehicle.name})`
        : fixProblem.trim() || `${fixMeta.label} (${selectedVehicle.name})`;

    setLogSaving(true);
    try {
      await addTransaction({
        type: 'expense',
        amountMinor: minor,
        adjustmentSign: null,
        currencyCode: currency,
        exchangeRate: fxRate,
        accountId: chosenAccount.id,
        toAccountId: null,
        toAmountMinor: null,
        toCurrencyCode: null,
        categoryId: resolvedCategoryId,
        subcategoryId: null,
        merchant: resolvedMerchant,
        notes: logMode === 'maintenance' && fixProblem.trim() ? fixProblem.trim() : null,
        tags: [],
        occurredAt: occurredDate.toISOString(),
        vehicleId: selectedVehicle.id,
        vehicleExpenseKind: resolvedKind,
        fuelLiters: null,
        fuelPricePerLiterMinor: null,
        odometerKm: null,
        isFullTank: null,
      });
      haptics.success();
      setLogMode(null);
    } catch (err) {
      haptics.error();
      setLogError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setLogSaving(false);
    }
  };

  const analytics = useMemo(() => {
    if (!selectedVehicle) return null;
    return computeVehicleAnalytics(
      selectedVehicle,
      transactions,
      settings.baseCurrency,
      exchangeRates,
    );
  }, [exchangeRates, selectedVehicle, settings.baseCurrency, transactions]);

  const vehicleTransactions = useMemo(() => {
    if (!selectedVehicle) return [];
    return transactions
      .filter((t) => !t.deletedAt && t.vehicleId === selectedVehicle.id)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 20);
  }, [selectedVehicle, transactions]);

  const groupedVehicleTransactions = useMemo(() => {
    const groups = new Map<
      string,
      { dateKey: string; title: string; totalBaseMinor: number; items: Transaction[] }
    >();
    const orderedKeys: string[] = [];
    const now = new Date();
    for (const tx of vehicleTransactions) {
      const dateKey = toDateKey(tx.occurredAt);
      let group = groups.get(dateKey);
      if (!group) {
        group = {
          dateKey,
          title: formatRelativeDayHeader(dateKey, now),
          totalBaseMinor: 0,
          items: [],
        };
        groups.set(dateKey, group);
        orderedKeys.push(dateKey);
      }
      group.items.push(tx);
      if (tx.currencyCode === settings.baseCurrency) {
        group.totalBaseMinor += tx.amountMinor;
      } else if (tx.convertedBaseAmountMinor != null) {
        group.totalBaseMinor += tx.convertedBaseAmountMinor;
      }
    }
    return orderedKeys.map((k) => groups.get(k)!);
  }, [vehicleTransactions, settings.baseCurrency]);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const expenseBuckets = useMemo<ExpenseBucket[]>(() => {
    if (!analytics || analytics.totalSpentMinor <= 0) return [];
    const total = analytics.totalSpentMinor;
    const raw: ExpenseBucket[] = [
      {
        id: 'fuel',
        label: 'Fuel',
        amountMinor: analytics.fuelSpentMinor,
        sharePct: (analytics.fuelSpentMinor / total) * 100,
        icon: 'fuel',
        color: colors.chartSeries[0],
      },
      {
        id: 'maintenance',
        label: 'Maintenance & Repairs',
        amountMinor: analytics.maintenanceSpentMinor,
        sharePct: (analytics.maintenanceSpentMinor / total) * 100,
        icon: 'wrench',
        color: colors.chartSeries[2],
      },
      {
        id: 'insurance',
        label: 'Insurance & Registration',
        amountMinor: analytics.insuranceSpentMinor,
        sharePct: (analytics.insuranceSpentMinor / total) * 100,
        icon: 'shield-check',
        color: colors.chartSeries[4],
      },
      {
        id: 'other',
        label: 'Parking, Wash & Other',
        amountMinor: analytics.otherSpentMinor,
        sharePct: (analytics.otherSpentMinor / total) * 100,
        icon: 'car',
        color: colors.chartSeries[5],
      },
    ];
    return raw.filter((item) => item.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor);
  }, [analytics, colors.chartSeries]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setYearInput('');
    setCurrencyCode(settings.baseCurrency);
    setNextServiceDate('');
    setNextInsuranceDate('');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setName(v.name);
    setYearInput(v.year ? String(v.year) : '');
    setCurrencyCode(v.currencyCode);
    setNextServiceDate(v.nextServiceDate ?? '');
    setNextInsuranceDate(v.nextInsuranceDate ?? '');
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Please enter a vehicle name.');
      return;
    }
    const trimmedYear = yearInput.trim();
    let parsedYear: number | null = null;
    if (trimmedYear) {
      const y = Number.parseInt(trimmedYear, 10);
      if (!/^\d{4}$/.test(trimmedYear) || y < 1900 || y > 2100) {
        setFormError('Year must be a valid 4-digit year.');
        return;
      }
      parsedYear = y;
    }
    if (nextServiceDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(nextServiceDate.trim())) {
      setFormError('Service date must be YYYY-MM-DD.');
      return;
    }
    if (nextInsuranceDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(nextInsuranceDate.trim())) {
      setFormError('Insurance date must be YYYY-MM-DD.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateVehicle(editing.id, {
          name: cleanName,
          year: parsedYear,
          currencyCode,
          nextServiceDate: nextServiceDate.trim() || null,
          nextInsuranceDate: nextInsuranceDate.trim() || null,
        });
      } else {
        const created = await addVehicle({
          name: cleanName,
          make: cleanName,
          model: '',
          year: parsedYear,
          currentOdometerKm: 0,
          mileageUnit: 'km',
          purchasePriceMinor: null,
          currencyCode,
          nextServiceOdometerKm: null,
          nextServiceDate: nextServiceDate.trim() || null,
          nextInsuranceDate: nextInsuranceDate.trim() || null,
        });
        setSelectedId(created.id);
      }
      haptics.success();
      setSheetOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const base = settings.baseCurrency;
  const masked = settings.hideBalances;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Vehicle Expenses"
        backFallback="/(tabs)"
        hideBackOnDesktop
        right={<HeaderAddButton label="Add Vehicle" onPress={openCreate} />}
      />

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <ScrollView
            contentContainerStyle={[styles.content, desktopContentStyle]}
            showsVerticalScrollIndicator={false}
            {...scrollProps}
          >
        {activeVehicles.length === 0 ? (
          <Card>
            <EmptyState
              icon="car"
              title="No Vehicles Yet"
              description="Add a vehicle to group and track fuel, maintenance, insurance, and parking expenses in one place."
              actionLabel="Add Vehicle"
              onAction={openCreate}
            />
          </Card>
        ) : (
          <>
            {/* Vehicle Switcher (only shown when tracking multiple vehicles) */}
            {activeVehicles.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.garageRow}
              >
                {activeVehicles.map((v) => {
                  const active = selectedVehicle?.id === v.id;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => {
                        haptics.selection();
                        setSelectedId(v.id);
                      }}
                      onLongPress={() => {
                        haptics.medium();
                        setMenuVehicle(v);
                      }}
                      style={[
                        styles.garageChip,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.surface,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Car size={15} color={active ? colors.accent : colors.textSecondary} />
                      <Text
                        style={[
                          TYPOGRAPHY.callout,
                          { color: active ? colors.accent : colors.textPrimary, fontWeight: '600' },
                        ]}
                      >
                        {v.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {selectedVehicle && analytics ? (
              <>
                {/* Expense-First Hero Summary */}
                <Card elevated padding="none" style={styles.heroCard}>
                  {selectedPhotoUri ? (
                    <Pressable
                      onPress={() => {
                        haptics.selection();
                        setPhotoPickerVehicle(selectedVehicle);
                      }}
                      onLongPress={() => {
                        haptics.medium();
                        setMenuVehicle(selectedVehicle);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Change photo for ${selectedVehicle.name}`}
                      style={styles.heroPhotoBanner}
                    >
                      <Image
                        source={{ uri: selectedPhotoUri }}
                        style={styles.heroPhotoImage}
                        resizeMode="cover"
                      />
                      <LinearGradient
                        colors={['rgba(0,0,0,0.06)', 'rgba(0,0,0,0.22)', 'rgba(0,0,0,0.82)']}
                        locations={[0, 0.48, 1]}
                        style={StyleSheet.absoluteFill}
                      />
                      <View style={styles.heroPhotoActions}>
                        <Pressable
                          onPress={() => {
                            haptics.selection();
                            setPhotoPickerVehicle(selectedVehicle);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Change vehicle photo"
                          style={styles.heroPhotoActionBtn}
                        >
                          <Camera size={15} color="#FFFFFF" strokeWidth={2} />
                        </Pressable>
                        <Pressable
                          onPress={() => openEdit(selectedVehicle)}
                          accessibilityRole="button"
                          accessibilityLabel="Edit vehicle"
                          style={styles.heroPhotoActionBtn}
                        >
                          <Pencil size={14} color="#FFFFFF" strokeWidth={2} />
                        </Pressable>
                      </View>
                      <View style={styles.heroPhotoTitleOverlay}>
                        <Text style={[TYPOGRAPHY.title2, { color: '#FFFFFF' }]} numberOfLines={1}>
                          {selectedVehicle.name}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: 'rgba(255,255,255,0.8)' }]}>
                          {selectedVehicle.year ? `${selectedVehicle.year}  ` : ''}
                          {analytics.transactionCount}{' '}
                          {analytics.transactionCount === 1 ? 'expense logged' : 'expenses logged'}
                        </Text>
                      </View>
                    </Pressable>
                  ) : (
                    <View style={styles.heroHeaderPlain}>
                      <Pressable
                        onLongPress={() => {
                          haptics.medium();
                          setMenuVehicle(selectedVehicle);
                        }}
                        style={styles.heroTitlePlain}
                      >
                        <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]} numberOfLines={1}>
                          {selectedVehicle.name}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                          {selectedVehicle.year ? `${selectedVehicle.year}  ` : ''}
                          {analytics.transactionCount}{' '}
                          {analytics.transactionCount === 1 ? 'expense logged' : 'expenses logged'}
                        </Text>
                      </Pressable>
                      <View style={styles.heroPlainActions}>
                        <Pressable
                          onPress={() => {
                            haptics.selection();
                            setPhotoPickerVehicle(selectedVehicle);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Add vehicle photo"
                          style={({ pressed }) => [
                            styles.addPhotoPill,
                            {
                              backgroundColor: colors.surfaceSubtle,
                              borderColor: colors.border,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <Camera size={14} color={colors.textSecondary} strokeWidth={2} />
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                            Add photo
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => openEdit(selectedVehicle)}
                          accessibilityRole="button"
                          accessibilityLabel="Edit vehicle"
                          style={[styles.editBtn, { backgroundColor: colors.surfaceSubtle }]}
                        >
                          <Pencil size={15} color={colors.textSecondary} />
                        </Pressable>
                      </View>
                    </View>
                  )}

                  <View style={styles.heroBody}>
                    <View style={styles.heroAmountBlock}>
                      <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                        THIS YEAR
                      </Text>
                      <Text style={[TYPOGRAPHY.display, TABULAR_NUMS, { color: colors.textPrimary }]}>
                        {formatMoney(analytics.yearlyTotalMinor, base, { masked })}
                      </Text>
                      <View style={styles.heroSubMetrics}>
                        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                          Avg {formatMoney(analytics.monthlyAverageMinor, base, { compact: true, masked })}/mo
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                          All-time {formatMoney(analytics.totalSpentMinor, base, { compact: true, masked })}
                        </Text>
                      </View>
                    </View>

                    {/* Quick Log Actions */}
                    <View style={styles.quickLogRow}>
                      <Button
                        title="Fuel"
                        size="sm"
                        leftElement={<Fuel size={15} color={colors.onAccent} />}
                        onPress={() => openLogSheet('fuel')}
                        style={styles.flexBtn}
                      />
                      <Button
                        title="Maintenance"
                        variant="secondary"
                        size="sm"
                        leftElement={<Wrench size={15} color={colors.textPrimary} />}
                        onPress={() => openLogSheet('maintenance')}
                        style={styles.flexBtn}
                    />
                    <Pressable
                      onPress={() =>
                        openTransactionEditor(`/transaction/new?vehicleId=${selectedVehicle.id}` as never)
                      }
                      accessibilityRole="button"
                      accessibilityLabel="Log other vehicle expense"
                      style={[
                        styles.otherExpenseBtn,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}
                    >
                      <Receipt size={16} color={colors.textSecondary} strokeWidth={1.9} />
                    </Pressable>
                  </View>
                  </View>
                </Card>

                {/* Expense Breakdown (Fuel, Maintenance, Insurance, Other) */}
                <View style={styles.sectionWrap}>
                  <Text style={[TYPOGRAPHY.eyebrow, styles.sectionEyebrow, { color: colors.textTertiary }]}>
                    EXPENSE BREAKDOWN
                  </Text>
                  {expenseBuckets.length === 0 ? (
                    <Card>
                      <EmptyState
                        icon="fuel"
                        title="No expenses yet"
                        description="Tap Fuel or Maintenance above to log your first vehicle expense."
                        style={{ paddingVertical: SPACING.md }}
                      />
                    </Card>
                  ) : (
                    <Card style={{ gap: 14 }}>
                      <StackedAllocationBar
                        height={8}
                        segments={expenseBuckets.map((b) => ({
                          key: b.id,
                          sharePct: b.sharePct,
                          color: b.color,
                        }))}
                      />
                      {expenseBuckets.map((item) => (
                        <View key={item.id} style={{ gap: 7 }}>
                          <View style={styles.bucketRowTop}>
                            <View style={styles.bucketTitleGroup}>
                              <IconBadge
                                name={item.icon}
                                size={28}
                                iconSize={14}
                                color={item.color}
                                backgroundColor={`${item.color}1A`}
                              />
                              <Text
                                style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flexShrink: 1 }]}
                                numberOfLines={1}
                              >
                                {item.label}
                              </Text>
                            </View>
                            <View style={styles.bucketAmountGroup}>
                              <Text style={[TYPOGRAPHY.amountSm, { color: colors.textPrimary }]}>
                                {formatMoney(item.amountMinor, base, { masked })}
                              </Text>
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  {
                                    color: colors.textTertiary,
                                    fontVariant: ['tabular-nums'],
                                    minWidth: 30,
                                    textAlign: 'right',
                                  },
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
                            color={item.color}
                            minFillPct={4}
                          />
                        </View>
                      ))}
                    </Card>
                  )}
                </View>

                {/* Fuel Spend Trend — Weekly / Monthly toggle (only shown when fuel data exists) */}
                {analytics.fuelTrend.length > 0 || analytics.weeklyFuelTrend.length > 0 ? (
                  <ChartCard
                    title="Fuel Spend"
                    subtitle={
                      fuelTrendGranularity === 'weekly'
                        ? 'Drag to inspect weekly fuel cost'
                        : 'Drag to inspect monthly fuel cost'
                    }
                    headerRight={
                      <View
                        style={[
                          styles.trendToggle,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                        ]}
                      >
                        {(['weekly', 'monthly'] as const).map((granularity) => {
                          const active = fuelTrendGranularity === granularity;
                          return (
                            <Pressable
                              key={granularity}
                              onPress={() => {
                                if (!active) {
                                  haptics.selection();
                                  setFuelTrendGranularity(granularity);
                                }
                              }}
                              accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                              style={[
                                styles.trendToggleBtn,
                                active && { backgroundColor: colors.accent },
                              ]}
                            >
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  {
                                    color: active ? colors.onAccent : colors.textSecondary,
                                    fontWeight: active ? '600' : '500',
                                  },
                                ]}
                              >
                                {granularity === 'weekly' ? 'Weekly' : 'Monthly'}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    }
                    isEmpty={false}
                  >
                    <ScrubLineChart
                      key={fuelTrendGranularity}
                      data={
                        fuelTrendGranularity === 'weekly'
                          ? analytics.weeklyFuelTrend
                          : analytics.fuelTrend
                      }
                      currencyCode={base}
                      hideBalances={masked}
                      lineColor={colors.accent}
                    />
                  </ChartCard>
                ) : null}

                {/* Optional Renewal & Service Dates (only shown if configured) */}
                {(selectedVehicle.nextServiceDate || selectedVehicle.nextInsuranceDate) ? (
                  <View style={styles.sectionWrap}>
                    <Text style={[TYPOGRAPHY.eyebrow, styles.sectionEyebrow, { color: colors.textTertiary }]}>
                      UPCOMING DATES
                    </Text>
                    <Card style={{ gap: SPACING.sm }}>
                      {selectedVehicle.nextServiceDate ? (
                        <View style={styles.reminderRow}>
                          <IconBadge
                            name="wrench"
                            size={32}
                            iconSize={15}
                            color={colors.accent}
                            backgroundColor={colors.accentSoft}
                          />
                          <View style={styles.reminderCopy}>
                            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                              Next Service
                            </Text>
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                              {selectedVehicle.nextServiceDate}
                            </Text>
                          </View>
                          <Calendar size={15} color={colors.textTertiary} />
                        </View>
                      ) : null}
                      {selectedVehicle.nextServiceDate && selectedVehicle.nextInsuranceDate ? (
                        <Divider inset={44} />
                      ) : null}
                      {selectedVehicle.nextInsuranceDate ? (
                        <View style={styles.reminderRow}>
                          <IconBadge
                            name="shield-check"
                            size={32}
                            iconSize={15}
                            color={colors.transfer}
                            backgroundColor={colors.transferSoft}
                          />
                          <View style={styles.reminderCopy}>
                            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                              Insurance Renewal
                            </Text>
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                              {selectedVehicle.nextInsuranceDate}
                            </Text>
                          </View>
                          <ShieldCheck size={15} color={colors.textTertiary} />
                        </View>
                      ) : null}
                    </Card>
                  </View>
                ) : null}

                {/* Recent Vehicle Expenses (grouped by date) */}
                {groupedVehicleTransactions.length > 0 ? (
                  <View style={styles.sectionWrap}>
                    <Text style={[TYPOGRAPHY.eyebrow, styles.sectionEyebrow, { color: colors.textTertiary }]}>
                      RECENT EXPENSES
                    </Text>
                    <View style={styles.txGroupsStack}>
                      {groupedVehicleTransactions.map((group) => (
                        <View key={group.dateKey} style={styles.txGroupBlock}>
                          <View style={styles.txGroupHeader}>
                            <Text style={[styles.txGroupTitle, { color: colors.textSecondary }]}>
                              {group.title}
                            </Text>
                            <View style={[styles.txGroupRule, { backgroundColor: colors.hairline }]} />
                            {group.totalBaseMinor > 0 ? (
                              <Text
                                style={[
                                  styles.txGroupSubtotal,
                                  TABULAR_NUMS,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                {formatMoney(-group.totalBaseMinor, base, { masked })}
                              </Text>
                            ) : null}
                          </View>
                          <Card padding="none" style={{ overflow: 'hidden' }}>
                            {group.items.map((tx, idx) => (
                              <TransactionRow
                                key={tx.id}
                                transaction={tx}
                                category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                                account={accountMap.get(tx.accountId)}
                                toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                                baseCurrency={base}
                                masked={masked}
                                showDivider={idx < group.items.length - 1}
                                onPress={() => openScreen(`/transaction/${tx.id}` as never)}
                                onLongPress={() => {
                                  haptics.selection();
                                  setTxActionTarget(tx);
                                }}
                              />
                            ))}
                          </Card>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
              </>
            ) : null}
          </>
        )}
          </ScrollView>
        )}
      </CloudPullToRefresh>

      {/* Streamlined Log Fuel / Log Maintenance Sheet */}
      <BottomSheet
        visible={logMode !== null}
        onClose={() => setLogMode(null)}
        maxHeightPct={0.94}
        title={logMode === 'fuel' ? 'Log Fuel' : 'Log Maintenance'}
        subtitle={
          logMode === 'fuel'
            ? `Quick fuel entry for ${selectedVehicle?.name ?? 'vehicle'}`
            : `Service & repair for ${selectedVehicle?.name ?? 'vehicle'}`
        }
        footer={
          <Button
            title={logMode === 'fuel' ? 'Save Fuel Expense' : 'Save Maintenance'}
            onPress={handleSaveVehicleExpense}
            loading={logSaving}
            fullWidth
          />
        }
      >
        <View style={styles.logSheetFields}>
          {/* Amount */}
          <InputField
            label={`Amount (${(activeAccounts.find((a) => a.id === logAccountId) ?? activeAccounts[0])?.currencyCode ?? base})`}
            value={logAmount}
            onChangeText={(t) => {
              setLogAmount(t);
              setLogError(null);
            }}
            keyboardType="decimal-pad"
            placeholder="0.00"
            returnKeyType={logMode === 'maintenance' ? 'next' : 'done'}
            submitBehavior={logMode === 'maintenance' ? 'submit' : 'blurAndSubmit'}
            onSubmitEditing={() => {
              if (logMode === 'maintenance') fixProblemRef.current?.focus();
            }}
            style={[TYPOGRAPHY.amountLg, { fontSize: 22 }]}
          />

          {/* Interactive Calendar Date Picker (defaults to Today) */}
          <CalendarDateField
            label="Date"
            value={logDate}
            onChange={(nextKey) => {
              setLogDate(nextKey);
              setLogError(null);
            }}
          />

          {/* Maintenance-only structured fields */}
          {logMode === 'maintenance' ? (
            <>
              <InputField
                ref={fixProblemRef}
                label="What was fixed?"
                value={fixProblem}
                onChangeText={setFixProblem}
                placeholder="e.g. Replaced brake pads, front tire"
                returnKeyType="done"
              />

              <View style={{ gap: 6 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                  Fix Category
                </Text>
                <View style={styles.fixGrid}>
                  {MAINTENANCE_CATEGORIES.map((item) => {
                    const active = fixKind === item.kind;
                    return (
                      <Pressable
                        key={item.kind}
                        onPress={() => {
                          haptics.selection();
                          setFixKind(item.kind);
                        }}
                        style={[
                          styles.fixTile,
                          {
                            backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <AppIcon
                          name={item.icon}
                          size={14}
                          color={active ? colors.accent : colors.textSecondary}
                        />
                        <SelectionLabel
                          selected={active}
                          style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '500' }]}
                          selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                          containerStyle={{ flexShrink: 1 }}
                          numberOfLines={1}
                        >
                          {item.label}
                        </SelectionLabel>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          ) : null}

          {/* Pay from Account */}
          {activeAccounts.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                Pay from
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {activeAccounts.map((acc) => {
                  const active = acc.id === logAccountId;
                  return (
                    <Pressable
                      key={acc.id}
                      onPress={() => {
                        haptics.selection();
                        setLogAccountId(acc.id);
                      }}
                      style={[
                        styles.accountLogChip,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <AppIcon
                        name={acc.icon}
                        size={14}
                        color={active ? colors.accent : colors.textSecondary}
                      />
                      <SelectionLabel
                        selected={active}
                        style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '500' }]}
                        selectedStyle={{ color: colors.accent, fontWeight: '600' }}
                      >
                        {acc.name}
                      </SelectionLabel>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {logError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{logError}</Text>
          ) : null}
        </View>
      </BottomSheet>

      {/* Streamlined Add / Edit Vehicle Sheet */}
      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit Vehicle' : 'Add Vehicle'}
        subtitle="Track fuel, maintenance, and insurance costs"
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save Changes' : 'Add Vehicle'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm }}>
                <Button
                  title="Archive"
                  variant="secondary"
                  size="sm"
                  leftElement={<Archive size={14} color={colors.textPrimary} />}
                  onPress={async () => {
                    await archiveVehicle(editing.id, true);
                    haptics.warning();
                    setSheetOpen(false);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Delete"
                  variant="danger"
                  size="sm"
                  leftElement={<Trash2 size={14} color={colors.expense} />}
                  onPress={() => {
                    haptics.selection();
                    const target = editing;
                    setSheetOpen(false);
                    setDeleteTarget(target);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}
          </View>
        }
      >
        <View style={styles.sheetFields}>
          {editing ? (
            <View style={{ gap: 6 }}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Photo
              </Text>
              {photoUriById[editing.id] ? (
                <View
                  style={[
                    styles.editPhotoRow,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <Image
                    source={{ uri: photoUriById[editing.id] ?? undefined }}
                    style={styles.editPhotoThumb}
                    resizeMode="cover"
                  />
                  <View style={styles.editPhotoActions}>
                    <Button
                      title="Change"
                      variant="secondary"
                      size="sm"
                      leftElement={<Camera size={14} color={colors.textPrimary} />}
                      onPress={() => {
                        haptics.selection();
                        if (Platform.OS === 'web') {
                          void handlePickVehiclePhoto(editing, 'library');
                        } else {
                          setPhotoPickerVehicle(editing);
                        }
                      }}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Remove"
                      variant="danger"
                      size="sm"
                      leftElement={<Trash2 size={14} color={colors.expense} />}
                      onPress={() => {
                        haptics.warning();
                        void handleRemoveVehiclePhoto(editing);
                      }}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add vehicle photo"
                  onPress={() => {
                    haptics.selection();
                    if (Platform.OS === 'web') {
                      void handlePickVehiclePhoto(editing, 'library');
                    } else {
                      setPhotoPickerVehicle(editing);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.editPhotoEmpty,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <Camera size={16} color={colors.textSecondary} strokeWidth={1.9} />
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textPrimary, fontWeight: '600' }]}>
                    Add vehicle photo
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm }}>
            <InputField
              label="Vehicle Name"
              value={name}
              onChangeText={(t) => {
                setName(t);
                setFormError(null);
              }}
              placeholder="e.g. Honda Civic"
              returnKeyType="next"
              error={formError}
              containerStyle={{ flex: 1.7 }}
            />
            <InputField
              label="Year (optional)"
              value={yearInput}
              onChangeText={(t) => {
                setYearInput(t.replace(/\D/g, '').slice(0, 4));
                setFormError(null);
              }}
              placeholder="2022"
              keyboardType="number-pad"
              maxLength={4}
              returnKeyType="done"
              containerStyle={{ flex: 0.9 }}
            />
          </View>

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>
              Currency
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {FEATURED_CURRENCIES.map((code) => {
                const selected = currencyCode === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => {
                      haptics.selection();
                      setCurrencyCode(code);
                    }}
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

          <CalendarDateField
            label="Next Service (Optional)"
            value={nextServiceDate}
            onChange={(nextKey) => {
              setNextServiceDate(nextKey);
              setFormError(null);
            }}
            maxToday={false}
            placeholder="Select service date"
            clearable
            showShortcuts={false}
          />

          <CalendarDateField
            label="Insurance Renewal (Optional)"
            value={nextInsuranceDate}
            onChange={(nextKey) => {
              setNextInsuranceDate(nextKey);
              setFormError(null);
            }}
            maxToday={false}
            placeholder="Select insurance date"
            clearable
            showShortcuts={false}
          />
        </View>
      </BottomSheet>

      <AppDialog
        visible={menuVehicle !== null}
        onClose={() => setMenuVehicle(null)}
        title={menuVehicle?.name ?? ''}
        message={menuVehicle?.year ? `${menuVehicle.year}` : undefined}
      >
        {menuVehicle ? (
          <View style={styles.actionMenuList}>
            <Pressable
              onPress={() => {
                haptics.selection();
                const target = menuVehicle;
                setMenuVehicle(null);
                openEdit(target);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pencil size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Edit Vehicle
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                const target = menuVehicle;
                setMenuVehicle(null);
                void archiveVehicle(target.id, true);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Archive size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Archive Vehicle
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                const target = menuVehicle;
                setMenuVehicle(null);
                setDeleteTarget(target);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.expenseSoft : colors.expenseSoft,
                  borderColor: colors.expense,
                },
              ]}
            >
              <Trash2 size={18} color={colors.expense} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.expense, fontWeight: '600', flex: 1 }]}>
                Delete Vehicle
              </Text>
            </Pressable>
          </View>
        ) : null}
      </AppDialog>

      {/* Vehicle Photo Picker Dialog */}
      <AppDialog
        visible={photoPickerVehicle !== null}
        onClose={() => setPhotoPickerVehicle(null)}
        title={photoPickerVehicle ? `${photoPickerVehicle.name} Photo` : 'Vehicle Photo'}
        message="Saved locally on your device only."
      >
        {photoPickerVehicle ? (
          <View style={styles.actionMenuList}>
            <Pressable
              onPress={() => {
                void handlePickVehiclePhoto(photoPickerVehicle, 'library');
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <ImagePlus size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Choose from Photos
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void handlePickVehiclePhoto(photoPickerVehicle, 'camera');
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Camera size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Take Photo
              </Text>
            </Pressable>

            {photoUriById[photoPickerVehicle.id] ? (
              <Pressable
                onPress={() => {
                  void handleRemoveVehiclePhoto(photoPickerVehicle);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.actionMenuRow,
                  {
                    backgroundColor: pressed ? colors.expenseSoft : colors.expenseSoft,
                    borderColor: colors.expense,
                  },
                ]}
              >
                <Trash2 size={18} color={colors.expense} strokeWidth={1.9} />
                <Text style={[TYPOGRAPHY.callout, { color: colors.expense, fontWeight: '600', flex: 1 }]}>
                  Remove Photo
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </AppDialog>

      {/* Transaction Long-Press Action Menu */}
      <AppDialog
        visible={txActionTarget !== null}
        onClose={() => setTxActionTarget(null)}
        title={txActionTarget?.merchant.trim() || 'Transaction'}
      >
        {txActionTarget ? (
          <View style={styles.actionMenuList}>
            <Pressable
              onPress={() => {
                const target = txActionTarget;
                setTxActionTarget(null);
                openTransactionEditor({
                  pathname: '/transaction/[id]',
                  params: { id: target.id, edit: '1' },
                });
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pencil size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Edit Transaction
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                const target = txActionTarget;
                setTxActionTarget(null);
                haptics.warning();
                void deleteTransaction(target.id);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.expenseSoft : colors.expenseSoft,
                  borderColor: colors.expense,
                },
              ]}
            >
              <Trash2 size={18} color={colors.expense} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.expense, fontWeight: '600', flex: 1 }]}>
                Delete Transaction
              </Text>
            </Pressable>
          </View>
        ) : null}
      </AppDialog>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : 'Delete Vehicle?'}
        message="This removes the vehicle and its local photo from your garage. Existing transactions stay safe in Activity."
        confirmLabel="Delete Vehicle"
        destructive
        loading={deletingVehicle}
        onCancel={() => {
          if (!deletingVehicle) setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget || deletingVehicle) return;
          setDeletingVehicle(true);
          try {
            const targetId = deleteTarget.id;
            await deleteVehicle(targetId);
            await removeVehiclePhoto(targetId);
            setPhotoUriById((prev) => ({ ...prev, [targetId]: null }));
            haptics.warning();
            setDeleteTarget(null);
          } catch {
            haptics.error();
          } finally {
            setDeletingVehicle(false);
          }
        }}
      />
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
  garageRow: { gap: 8, paddingVertical: 2 },
  garageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  heroCard: { overflow: 'hidden' },
  heroPhotoBanner: {
    width: '100%',
    height: 188,
    position: 'relative',
    justifyContent: 'flex-end',
  },
  heroPhotoImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  heroPhotoActions: {
    position: 'absolute',
    top: SPACING.sm,
    right: SPACING.sm,
    flexDirection: 'row',
    gap: 8,
  },
  heroPhotoActionBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(12, 14, 18, 0.56)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPhotoTitleOverlay: {
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.sm + 2,
    gap: 2,
  },
  heroHeaderPlain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
  },
  heroTitlePlain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroPlainActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addPhotoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroBody: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  editBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAmountBlock: {
    gap: 3,
  },
  heroSubMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginTop: 2,
  },
  quickLogRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  flexBtn: { flex: 1 },
  otherExpenseBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionWrap: { gap: SPACING.xs },
  sectionEyebrow: { marginLeft: 4, letterSpacing: 0.8 },
  bucketRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bucketTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  bucketAmountGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  reminderCopy: { flex: 1, gap: 2 },
  footerStack: { gap: SPACING.xs },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  editPhotoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.xs,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  editPhotoThumb: {
    width: 68,
    height: 48,
    borderRadius: RADII.sm,
  },
  editPhotoActions: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  editPhotoEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
  },
  twoCol: { flexDirection: 'row', gap: SPACING.xs },
  flexField: { flex: 1 },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  logSheetFields: { gap: 11, paddingBottom: 4 },
  fixGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  fixTile: {
    width: '48.5%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADII.sm,
    borderWidth: 1,
  },
  accountLogChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  actionMenuList: {
    gap: SPACING.sm,
  },
  actionMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  trendToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 2,
    gap: 2,
  },
  trendToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  txGroupsStack: {
    gap: SPACING.md,
  },
  txGroupBlock: {
    gap: SPACING.xs,
  },
  txGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
  },
  txGroupTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    flexShrink: 1,
  },
  txGroupRule: {
    flex: 1,
    minWidth: 16,
    height: StyleSheet.hairlineWidth,
  },
  txGroupSubtotal: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
});
