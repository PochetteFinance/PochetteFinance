import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Archive,
  ArrowLeft,
  Calendar,
  Car,
  Fuel,
  Gauge,
  Pencil,
  Plus,
  ShieldCheck,
  Wrench,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import type { Vehicle } from '@/types/domain';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Divider,
  EmptyState,
  InputField,
  MetricPill,
  SegmentedControl,
  TransactionRow,
} from '@/components/ui';
import {
  ChartCard,
  HorizontalBarBreakdown,
  ScrubLineChart,
  type HorizontalBarItem,
} from '@/components/charts';
import { computeVehicleAnalytics } from '@/services/analytics/engine';
import { formatMoney, parseAmountToMinor } from '@/utils/money';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { haptics } from '@/utils/haptics';

export default function VehiclesScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  const vehicles = useFinanceStore((s) => s.vehicles);
  const transactions = useFinanceStore((s) => s.transactions);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addVehicle = useFinanceStore((s) => s.addVehicle);
  const updateVehicle = useFinanceStore((s) => s.updateVehicle);
  const archiveVehicle = useFinanceStore((s) => s.archiveVehicle);

  const activeVehicles = useMemo(
    () => vehicles.filter((v) => !v.deletedAt && !v.isArchived),
    [vehicles],
  );

  const [selectedId, setSelectedId] = useState<string | null>(activeVehicles[0]?.id ?? null);

  const selectedVehicle = useMemo(
    () => activeVehicles.find((v) => v.id === selectedId) ?? activeVehicles[0] ?? null,
    [activeVehicles, selectedId],
  );

  // Add/Edit Vehicle sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [name, setName] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [yearInput, setYearInput] = useState('');
  const [odometerInput, setOdometerInput] = useState('');
  const [mileageUnit, setMileageUnit] = useState<'km' | 'mi'>('km');
  const [purchasePriceInput, setPurchasePriceInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState(settings.baseCurrency);
  const [nextServiceOdo, setNextServiceOdo] = useState('');
  const [nextServiceDate, setNextServiceDate] = useState('');
  const [nextInsuranceDate, setNextInsuranceDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
      .slice(0, 10);
  }, [selectedVehicle, transactions]);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const breakdownItems = useMemo<HorizontalBarItem[]>(() => {
    if (!analytics || analytics.totalSpentMinor <= 0) return [];
    const total = analytics.totalSpentMinor;
    const raw: HorizontalBarItem[] = [
      {
        id: 'fuel',
        label: 'Fuel',
        amountMinor: analytics.fuelSpentMinor,
        sharePct: (analytics.fuelSpentMinor / total) * 100,
        icon: 'fuel',
        color: colors.accent,
      },
      {
        id: 'maintenance',
        label: 'Maintenance & Repairs',
        amountMinor: analytics.maintenanceSpentMinor,
        sharePct: (analytics.maintenanceSpentMinor / total) * 100,
        icon: 'wrench',
        color: colors.chartSecondary,
      },
      {
        id: 'insurance',
        label: 'Insurance & Registration',
        amountMinor: analytics.insuranceSpentMinor,
        sharePct: (analytics.insuranceSpentMinor / total) * 100,
        icon: 'shield-check',
        color: colors.transfer,
      },
      {
        id: 'other',
        label: 'Parking, Wash & Other',
        amountMinor: analytics.otherSpentMinor,
        sharePct: (analytics.otherSpentMinor / total) * 100,
        icon: 'car',
        color: colors.chartMuted,
      },
    ];
    return raw.filter((item) => item.amountMinor > 0);
  }, [analytics, colors.accent, colors.chartMuted, colors.chartSecondary, colors.transfer]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setMake('');
    setModel('');
    setYearInput('');
    setOdometerInput('');
    setMileageUnit('km');
    setPurchasePriceInput('');
    setCurrencyCode(settings.baseCurrency);
    setNextServiceOdo('');
    setNextServiceDate('');
    setNextInsuranceDate('');
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setName(v.name);
    setMake(v.make);
    setModel(v.model);
    setYearInput(v.year ? String(v.year) : '');
    setOdometerInput(String(v.currentOdometerKm));
    setMileageUnit(v.mileageUnit);
    const digits = v.currencyCode === 'LBP' || v.currencyCode === 'JPY' ? 0 : 2;
    setPurchasePriceInput(v.purchasePriceMinor != null ? String(v.purchasePriceMinor / 10 ** digits) : '');
    setCurrencyCode(v.currencyCode);
    setNextServiceOdo(v.nextServiceOdometerKm != null ? String(v.nextServiceOdometerKm) : '');
    setNextServiceDate(v.nextServiceDate ?? '');
    setNextInsuranceDate(v.nextInsuranceDate ?? '');
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSave = async () => {
    const cleanMake = make.trim();
    const cleanModel = model.trim();
    const cleanName = name.trim() || [yearInput.trim(), cleanMake, cleanModel].filter(Boolean).join(' ');
    if (!cleanName || !cleanMake || !cleanModel) {
      setFormError('Please enter make and model.');
      return;
    }

    const odo = Number.parseFloat(odometerInput.replace(/,/g, '')) || 0;
    const yearNum = yearInput.trim() ? Number.parseInt(yearInput.trim(), 10) : null;
    const purchaseMinor = purchasePriceInput.trim()
      ? parseAmountToMinor(purchasePriceInput, currencyCode)
      : null;
    const nextSvcOdoNum = nextServiceOdo.trim()
      ? Number.parseFloat(nextServiceOdo.replace(/,/g, ''))
      : null;

    if (nextServiceDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(nextServiceDate.trim())) {
      setFormError('Next service date must be YYYY-MM-DD.');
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
          make: cleanMake,
          model: cleanModel,
          year: Number.isFinite(yearNum) ? yearNum : null,
          currentOdometerKm: Math.max(0, Math.round(odo)),
          mileageUnit,
          purchasePriceMinor: purchaseMinor,
          currencyCode,
          nextServiceOdometerKm: nextSvcOdoNum != null && Number.isFinite(nextSvcOdoNum) ? Math.round(nextSvcOdoNum) : null,
          nextServiceDate: nextServiceDate.trim() || null,
          nextInsuranceDate: nextInsuranceDate.trim() || null,
        });
      } else {
        const created = await addVehicle({
          name: cleanName,
          make: cleanMake,
          model: cleanModel,
          year: Number.isFinite(yearNum) ? yearNum : null,
          currentOdometerKm: Math.max(0, Math.round(odo)),
          mileageUnit,
          purchasePriceMinor: purchaseMinor,
          currencyCode,
          nextServiceOdometerKm: nextSvcOdoNum != null && Number.isFinite(nextSvcOdoNum) ? Math.round(nextSvcOdoNum) : null,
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
  const selectedVehicleSubtitle = selectedVehicle
    ? [selectedVehicle.year, selectedVehicle.make, selectedVehicle.model].filter(Boolean).join(' ')
    : '';
  const showVehicleSubtitle =
    Boolean(selectedVehicleSubtitle) &&
    selectedVehicleSubtitle.trim().toLowerCase() !== (selectedVehicle?.name.trim().toLowerCase() ?? '');

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeft size={18} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Vehicles</Text>
        <Pressable
          onPress={openCreate}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Add vehicle"
          style={[styles.headerActionBtn, { backgroundColor: colors.accent }]}
        >
          <Plus size={19} color={colors.onAccent} strokeWidth={2.4} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {activeVehicles.length === 0 ? (
          <Card>
            <EmptyState
              icon="car"
              title="Your Garage is Empty"
              description="Add a car or motorcycle to track fuel consumption, L/100km efficiency, cost per km, maintenance, and insurance renewals."
              actionLabel="Add Vehicle"
              onAction={openCreate}
            />
          </Card>
        ) : (
          <>
            {/* Garage Selector */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.garageRow}>
              {activeVehicles.map((v) => {
                const active = selectedVehicle?.id === v.id;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => {
                      haptics.selection();
                      setSelectedId(v.id);
                    }}
                    style={[
                      styles.garageChip,
                      {
                        backgroundColor: active ? colors.textPrimary : colors.surface,
                        borderColor: active ? colors.textPrimary : colors.border,
                      },
                    ]}
                  >
                    <Car size={15} color={active ? colors.textInverse : colors.textSecondary} />
                    <Text
                      style={[
                        TYPOGRAPHY.callout,
                        { color: active ? colors.textInverse : colors.textPrimary, fontWeight: '600' },
                      ]}
                    >
                      {v.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {selectedVehicle && analytics ? (
              <>
                {/* Vehicle Hero Card */}
                <Card elevated style={styles.heroCard}>
                  <View style={styles.heroTop}>
                    <View style={styles.heroTitleCol}>
                      <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
                        {selectedVehicle.name}
                      </Text>
                      {showVehicleSubtitle ? (
                        <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                          {selectedVehicleSubtitle}
                        </Text>
                      ) : null}
                    </View>
                    <Pressable
                      onPress={() => openEdit(selectedVehicle)}
                      accessibilityRole="button"
                      accessibilityLabel="Edit vehicle"
                      style={[styles.editBtn, { backgroundColor: colors.surfaceSubtle }]}
                    >
                      <Pencil size={15} color={colors.textSecondary} />
                    </Pressable>
                  </View>

                  <View style={styles.odoLine}>
                    <Gauge size={15} color={colors.accent} />
                    <Text style={[TYPOGRAPHY.amountMd, { color: colors.textPrimary }]}>
                      {selectedVehicle.currentOdometerKm.toLocaleString('en-US')} {selectedVehicle.mileageUnit}
                    </Text>
                    <Badge label={`${analytics.transactionCount} logs`} tone="neutral" />
                  </View>

                  {/* Quick Log Buttons */}
                  <View style={styles.quickLogRow}>
                    <Button
                      title="Log Fuel"
                      size="sm"
                      leftElement={<Fuel size={15} color={colors.onAccent} />}
                      onPress={() =>
                        router.push(
                          `/transaction/new?vehicleId=${selectedVehicle.id}&vehicleExpenseKind=fuel` as never,
                        )
                      }
                      style={styles.flexBtn}
                    />
                    <Button
                      title="Log Service"
                      variant="secondary"
                      size="sm"
                      leftElement={<Wrench size={15} color={colors.textPrimary} />}
                      onPress={() =>
                        router.push(
                          `/transaction/new?vehicleId=${selectedVehicle.id}&vehicleExpenseKind=maintenance` as never,
                        )
                      }
                      style={styles.flexBtn}
                    />
                  </View>
                </Card>

                {/* Ownership KPIs */}
                <View style={styles.metricsRow}>
                  <MetricPill
                    label="Yearly Cost"
                    value={formatMoney(analytics.yearlyTotalMinor, base, { compact: true, masked })}
                    delta={`Total ${formatMoney(analytics.totalSpentMinor, base, { compact: true, masked })}`}
                  />
                  <MetricPill
                    label="Monthly Avg"
                    value={formatMoney(analytics.monthlyAverageMinor, base, { compact: true, masked })}
                    tone="accent"
                  />
                </View>

                <View style={styles.metricsRow}>
                  <MetricPill
                    label="Fuel Efficiency"
                    value={analytics.litersPer100Km !== null ? `${analytics.litersPer100Km} L/100km` : '—'}
                    delta={
                      analytics.litersPer100Km !== null
                        ? `${analytics.totalLiters} L logged`
                        : 'Needs 2+ full tanks'
                    }
                  />
                  <MetricPill
                    label={`Cost / ${selectedVehicle.mileageUnit}`}
                    value={
                      analytics.costPerKmMinor !== null
                        ? formatMoney(analytics.costPerKmMinor, base, { masked })
                        : '—'
                    }
                    delta={
                      analytics.averageFuelPricePerLiterMinor !== null
                        ? `Avg ${formatMoney(analytics.averageFuelPricePerLiterMinor, base, { masked })}/L`
                        : 'Log odometer spans'
                    }
                  />
                </View>

                {/* Maintenance & Insurance Reminders */}
                {(selectedVehicle.nextServiceOdometerKm ||
                  selectedVehicle.nextServiceDate ||
                  selectedVehicle.nextInsuranceDate) && (
                  <Card style={styles.remindersCard}>
                    <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                      Service & Insurance Reminders
                    </Text>
                    {selectedVehicle.nextServiceOdometerKm || selectedVehicle.nextServiceDate ? (
                      <View style={styles.reminderRow}>
                        <Wrench size={16} color={colors.accent} />
                        <View style={styles.reminderCopy}>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                            Next Scheduled Service
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontVariant: ['tabular-nums'] }]}>
                            {[
                              selectedVehicle.nextServiceDate ? `Date: ${selectedVehicle.nextServiceDate}` : null,
                              selectedVehicle.nextServiceOdometerKm
                                ? `Odometer: ${selectedVehicle.nextServiceOdometerKm.toLocaleString('en-US')} ${selectedVehicle.mileageUnit}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </View>
                        {selectedVehicle.nextServiceOdometerKm &&
                        selectedVehicle.currentOdometerKm >= selectedVehicle.nextServiceOdometerKm - 500 ? (
                          <Badge label="Due Soon" tone="warning" />
                        ) : null}
                      </View>
                    ) : null}

                    {selectedVehicle.nextInsuranceDate ? (
                      <View style={styles.reminderRow}>
                        <ShieldCheck size={16} color={colors.transfer} />
                        <View style={styles.reminderCopy}>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                            Insurance Renewal
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            Renewal date: {selectedVehicle.nextInsuranceDate}
                          </Text>
                        </View>
                        <Calendar size={15} color={colors.textTertiary} />
                      </View>
                    ) : null}
                  </Card>
                )}

                {/* Cost Breakdown */}
                <ChartCard
                  title="Ownership Breakdown"
                  subtitle="Fuel, maintenance, insurance & other vehicle costs"
                  isEmpty={breakdownItems.length === 0}
                  emptyTitle="No vehicle expenses yet"
                  emptyMessage="Tap Log Fuel or Log Service above to record your first entry."
                  emptyIcon="car"
                >
                  <HorizontalBarBreakdown
                    items={breakdownItems}
                    currencyCode={base}
                    hideBalances={masked}
                  />
                </ChartCard>

                {/* Fuel Spending Trend */}
                <ChartCard
                  title="Monthly Fuel Spend Trend"
                  subtitle="Drag to inspect fuel cost over time"
                  isEmpty={analytics.fuelTrend.length === 0}
                  emptyTitle="No fuel logs yet"
                  emptyMessage="Record fuel fill-ups to visualize monthly fuel cost trends."
                  emptyIcon="fuel"
                >
                  <ScrubLineChart
                    data={analytics.fuelTrend}
                    currencyCode={base}
                    hideBalances={masked}
                    lineColor={colors.accent}
                  />
                </ChartCard>

                {/* Recent Vehicle Transactions */}
                {vehicleTransactions.length > 0 ? (
                  <View style={styles.recentWrap}>
                    <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, marginLeft: 4 }]}>
                      Recent Vehicle Logs
                    </Text>
                    <Card padding="none">
                      {vehicleTransactions.map((tx, idx) => (
                        <React.Fragment key={tx.id}>
                          <TransactionRow
                            transaction={tx}
                            category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                            account={accountMap.get(tx.accountId)}
                            toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                            baseCurrency={base}
                            masked={masked}
                            onPress={() => router.push(`/transaction/${tx.id}` as never)}
                          />
                          {idx < vehicleTransactions.length - 1 && <Divider inset={64} />}
                        </React.Fragment>
                      ))}
                    </Card>
                  </View>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Add / Edit Vehicle BottomSheet */}
      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit Vehicle' : 'Add Vehicle'}
        footer={
          <View style={styles.footerStack}>
            <Button
              title={editing ? 'Save Vehicle' : 'Add to Garage'}
              onPress={handleSave}
              loading={saving}
              fullWidth
            />
            {editing ? (
              <Button
                title="Archive Vehicle"
                variant="danger"
                size="sm"
                leftElement={<Archive size={14} color={colors.expense} />}
                onPress={async () => {
                  await archiveVehicle(editing.id, true);
                  haptics.warning();
                  setSheetOpen(false);
                }}
                fullWidth
              />
            ) : null}
          </View>
        }
      >
        <View style={styles.sheetFields}>
          <InputField
            label="Nickname (Optional)"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Daily Civic"
          />
          <View style={styles.twoCol}>
            <InputField
              label="Make"
              value={make}
              onChangeText={(t) => {
                setMake(t);
                setFormError(null);
              }}
              placeholder="Honda"
              containerStyle={styles.flexField}
            />
            <InputField
              label="Model"
              value={model}
              onChangeText={(t) => {
                setModel(t);
                setFormError(null);
              }}
              placeholder="Civic"
              containerStyle={styles.flexField}
            />
          </View>
          <View style={styles.twoCol}>
            <InputField
              label="Year"
              value={yearInput}
              onChangeText={(t) => setYearInput(t.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              placeholder="2022"
              containerStyle={styles.flexField}
            />
            <InputField
              label={`Odometer (${mileageUnit})`}
              value={odometerInput}
              onChangeText={(t) => setOdometerInput(t.replace(/[^\d.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="48500"
              containerStyle={styles.flexField}
            />
          </View>

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Distance Unit</Text>
            <SegmentedControl
              options={[
                { value: 'km', label: 'Kilometers (km)' },
                { value: 'mi', label: 'Miles (mi)' },
              ]}
              value={mileageUnit}
              onChange={setMileageUnit}
              size="sm"
            />
          </View>

          <InputField
            label={`Purchase Price (Optional, ${currencyCode})`}
            value={purchasePriceInput}
            onChangeText={setPurchasePriceInput}
            keyboardType="decimal-pad"
            placeholder="24000"
          />

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Currency</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {FEATURED_CURRENCIES.map((code) => {
                const selected = currencyCode === code;
                return (
                  <Pressable
                    key={code}
                    onPress={() => setCurrencyCode(code)}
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

          <InputField
            label={`Next Service Odometer (${mileageUnit}, Optional)`}
            value={nextServiceOdo}
            onChangeText={(t) => setNextServiceOdo(t.replace(/[^\d]/g, ''))}
            keyboardType="number-pad"
            placeholder="55000"
          />
          <View style={styles.twoCol}>
            <InputField
              label="Next Service Date"
              value={nextServiceDate}
              onChangeText={setNextServiceDate}
              placeholder="YYYY-MM-DD"
              containerStyle={styles.flexField}
            />
            <InputField
              label="Insurance Renewal"
              value={nextInsuranceDate}
              onChangeText={setNextInsuranceDate}
              placeholder="YYYY-MM-DD"
              containerStyle={styles.flexField}
            />
          </View>
          {formError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{formError}</Text>
          ) : null}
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
  garageRow: { gap: 8, paddingVertical: 2 },
  garageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  heroCard: { gap: SPACING.sm },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  heroTitleCol: { flex: 1, gap: 2 },
  editBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  odoLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quickLogRow: { flexDirection: 'row', gap: SPACING.xs, marginTop: 4 },
  flexBtn: { flex: 1 },
  metricsRow: { flexDirection: 'row', gap: SPACING.xs },
  remindersCard: { gap: SPACING.sm },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  reminderCopy: { flex: 1, gap: 2 },
  recentWrap: { gap: SPACING.xs },
  footerStack: { gap: SPACING.xs },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  twoCol: { flexDirection: 'row', gap: SPACING.xs },
  flexField: { flex: 1 },
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
});
