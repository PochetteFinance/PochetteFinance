import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronRight,
  Globe,
  Info,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { HeaderAddButton, ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  AccentSwitch,
  Badge,
  BottomSheet,
  Button,
  Card,
  CurrencyPickerDialog,
  Divider,
  EmptyState,
  InputField,
} from '@/components/ui';
import { ALL_CURRENCY_LIST, FEATURED_CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { syncOnlineExchangeRatesIfNeeded } from '@/services/fx/exchangeRates';
import { haptics } from '@/utils/haptics';

export default function CurrenciesSettingsScreen() {
  const { colors } = useTheme();
  const desktopContentStyle = useDesktopContentStyle(860);
  const settings = useFinanceStore((s) => s.settings);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const setExchangeRate = useFinanceStore((s) => s.setExchangeRate);
  const deleteExchangeRate = useFinanceStore((s) => s.deleteExchangeRate);

  const accounts = useFinanceStore((s) => s.accounts);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const autoSyncEnabled = settings.autoSyncExchangeRates !== false;

  const [fetching, setFetching] = useState(false);
  const [fetchFeedback, setFetchFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [basePickerOpen, setBasePickerOpen] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickingSide, setPickingSide] = useState<'from' | 'to' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [fromCurrency, setFromCurrency] = useState('USD');
  const [toCurrency, setToCurrency] = useState('EUR');
  const [rateInput, setRateInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const usesLbp = useMemo(() => {
    if (settings.baseCurrency.toUpperCase() === 'LBP') return true;
    if (accounts.some((a) => !a.deletedAt && a.currencyCode.toUpperCase() === 'LBP')) return true;
    if (budgets.some((b) => !b.deletedAt && b.currencyCode.toUpperCase() === 'LBP')) return true;
    if (recurringRules.some((r) => !r.deletedAt && r.currencyCode.toUpperCase() === 'LBP')) return true;
    if (savingsGoals.some((g) => !g.deletedAt && g.currencyCode.toUpperCase() === 'LBP')) return true;
    if (
      exchangeRates.some(
        (r) => r.fromCurrency.toUpperCase() === 'LBP' || r.toCurrency.toUpperCase() === 'LBP',
      )
    ) {
      return true;
    }
    return false;
  }, [settings.baseCurrency, accounts, budgets, recurringRules, savingsGoals, exchangeRates]);

  const defaultPair = useMemo(() => {
    const base = settings.baseCurrency.toUpperCase();
    if (usesLbp) return { from: 'USD', to: 'LBP' };
    return { from: base, to: base === 'USD' ? 'EUR' : 'USD' };
  }, [settings.baseCurrency, usesLbp]);

  const baseIsFeatured = FEATURED_CURRENCIES.includes(settings.baseCurrency.toUpperCase());
  const activeBaseInfo = getCurrencyInfo(settings.baseCurrency);

  const sortedRates = useMemo(
    () =>
      [...exchangeRates].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    [exchangeRates],
  );

  const filteredSheetCurrencies = useMemo(() => {
    const featuredSet = new Set(FEATURED_CURRENCIES);
    const featuredList = FEATURED_CURRENCIES.map((c) => getCurrencyInfo(c));
    const otherList = ALL_CURRENCY_LIST.filter((c) => !featuredSet.has(c.code));
    const q = pickerQuery.trim().toLowerCase();
    if (!q) {
      return { featured: featuredList, others: otherList, filtered: null };
    }
    const allOrdered = [...featuredList, ...otherList];
    const matches = allOrdered.filter((c) => {
      if (c.code.toLowerCase().includes(q)) return true;
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.symbol.toLowerCase().includes(q)) return true;
      if (c.code === 'LBP' && (q === 'll' || q === 'l.l' || q === 'l.l.')) return true;
      return false;
    });
    return { featured: featuredList, others: otherList, filtered: matches };
  }, [pickerQuery]);

  const openRateModal = (presetFrom?: string, presetTo?: string, presetRate = '') => {
    setFromCurrency((presetFrom ?? defaultPair.from).toUpperCase());
    setToCurrency((presetTo ?? defaultPair.to).toUpperCase());
    setRateInput(presetRate);
    setFormError(null);
    setPickingSide(null);
    setPickerQuery('');
    setSheetOpen(true);
  };

  const closeRateModal = () => {
    setSheetOpen(false);
    setPickingSide(null);
    setPickerQuery('');
  };

  const handleSwapPair = () => {
    haptics.selection();
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
    setFormError(null);
  };

  const handleSelectSheetCurrency = (code: string) => {
    haptics.selection();
    if (pickingSide === 'from') {
      setFromCurrency(code);
    } else if (pickingSide === 'to') {
      setToCurrency(code);
    }
    setPickingSide(null);
    setPickerQuery('');
    setFormError(null);
  };

  const handleSaveRate = async () => {
    const from = fromCurrency.trim().toUpperCase();
    const to = toCurrency.trim().toUpperCase();
    if (!from || !to || from === to) {
      setFormError('Select two different currencies.');
      return;
    }
    const parsed = Number.parseFloat(rateInput.replace(/,/g, '').trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFormError('Enter a valid positive exchange rate.');
      return;
    }

    setSaving(true);
    try {
      await setExchangeRate(from, to, parsed, 'manual');
      haptics.success();
      closeRateModal();
    } finally {
      setSaving(false);
    }
  };

  const handleFetchOnline = async () => {
    setFetching(true);
    setFetchFeedback(null);
    try {
      const targets = [
        ...FEATURED_CURRENCIES,
        ...accounts.filter((a) => !a.deletedAt).map((a) => a.currencyCode),
        ...budgets.filter((b) => !b.deletedAt).map((b) => b.currencyCode),
        ...recurringRules.filter((r) => !r.deletedAt).map((r) => r.currencyCode),
        ...savingsGoals.filter((g) => !g.deletedAt).map((g) => g.currencyCode),
      ];
      const result = await syncOnlineExchangeRatesIfNeeded({
        baseCurrency: settings.baseCurrency,
        targetCurrencies: targets,
        existingRates: exchangeRates,
        saveRate: (from, to, rate, source) => setExchangeRate(from, to, rate, source),
        force: true,
      });
      if (!result.ok) {
        haptics.warning();
        setFetchFeedback({ ok: false, text: result.error ?? 'Could not fetch online exchange rates.' });
        return;
      }

      haptics.success();
      const manualNote =
        result.keptManualCount > 0
          ? ` Kept ${result.keptManualCount} manual ${result.keptManualCount === 1 ? 'override' : 'overrides'}.`
          : '';
      setFetchFeedback({
        ok: true,
        text: `Updated ${result.updatedCount} online ${result.updatedCount === 1 ? 'rate' : 'rates'} for ${settings.baseCurrency}${result.rateDate ? ` (${result.rateDate})` : ''}.${manualNote}`,
      });
    } finally {
      setFetching(false);
    }
  };

  const fromInfo = getCurrencyInfo(fromCurrency);
  const toInfo = getCurrencyInfo(toCurrency);
  const activePickingCode = pickingSide === 'from' ? fromCurrency : toCurrency;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Currencies & FX Rates"
        backFallback="/settings"
        hideBackOnDesktop
        maxWidth={860}
        right={<HeaderAddButton label="Add Rate" onPress={() => openRateModal()} />}
      />

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Base Reporting Currency */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Base Reporting Currency
        </Text>
        <Card style={styles.baseCard}>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
            Used for Net Worth totals, analytics charts, and consolidated summaries.
          </Text>

          {!baseIsFeatured ? (
            <Pressable
              onPress={() => {
                haptics.selection();
                setBasePickerOpen(true);
              }}
              style={[
                styles.selectedCustomBanner,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
              ]}
            >
              <View style={styles.selectedCustomLeft}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.accent }]}>
                  {activeBaseInfo.code}
                </Text>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textPrimary }]} numberOfLines={1}>
                  {activeBaseInfo.name} ({activeBaseInfo.symbol})
                </Text>
              </View>
              <Check size={16} color={colors.accent} strokeWidth={2.5} />
            </Pressable>
          ) : null}

          <View style={styles.currencyGrid}>
            {FEATURED_CURRENCIES.map((code) => {
              const info = getCurrencyInfo(code);
              const selected = settings.baseCurrency.toUpperCase() === code;
              return (
                <Pressable
                  key={code}
                  onPress={() => {
                    haptics.selection();
                    void updateSettings({ baseCurrency: code });
                  }}
                  style={[
                    styles.currencyTile,
                    {
                      backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <View style={styles.currencyTop}>
                    <Text style={[TYPOGRAPHY.headline, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {code}
                    </Text>
                    {selected ? <Check size={15} color={colors.accent} strokeWidth={2.4} /> : null}
                  </View>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                    {info.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              haptics.selection();
              setBasePickerOpen(true);
            }}
            style={({ pressed }) => [
              styles.browseAllRow,
              {
                backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Globe size={16} color={colors.accent} strokeWidth={2} />
            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, flex: 1, fontWeight: '500' }]}>
              Browse all {ALL_CURRENCY_LIST.length} currencies
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Search</Text>
            <ChevronRight size={15} color={colors.textTertiary} strokeWidth={2} />
          </Pressable>
        </Card>

        {/* Exchange Rate Manager */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Exchange Rate Manager
        </Text>
        <Card style={styles.actionsCard}>
          <View style={styles.autoSyncRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}>
                Auto-update exchange rates
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Fetches live rates automatically while keeping your manual overrides
              </Text>
            </View>
            <AccentSwitch
              value={autoSyncEnabled}
              accessibilityLabel="Auto-update exchange rates"
              onValueChange={(next) => {
                haptics.selection();
                void updateSettings({ autoSyncExchangeRates: next });
              }}
            />
          </View>
          <Divider />
          <View style={styles.actionBtnRow}>
            <Button
              title="Refresh Rates"
              size="sm"
              loading={fetching}
              leftElement={<RefreshCw size={14} color={colors.onAccent} />}
              onPress={handleFetchOnline}
              style={styles.flexBtn}
            />
            <Button
              title="Custom Rate"
              variant="secondary"
              size="sm"
              leftElement={<Plus size={14} color={colors.textPrimary} />}
              onPress={() => openRateModal()}
              style={styles.flexBtn}
            />
          </View>

          {usesLbp ? (
            <Pressable
              onPress={() => {
                const existing = exchangeRates.find(
                  (r) => r.fromCurrency === 'USD' && r.toCurrency === 'LBP',
                );
                openRateModal('USD', 'LBP', existing ? String(existing.rate) : '');
              }}
              style={({ pressed }) => [
                styles.contextualShortcut,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
                Quick override: 1 USD to LBP custom rate
              </Text>
              <ChevronRight size={14} color={colors.textTertiary} />
            </Pressable>
          ) : null}

          {fetchFeedback ? (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: fetchFeedback.ok ? colors.incomeSoft : colors.warningSoft,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: fetchFeedback.ok ? colors.income : colors.warning },
                ]}
              >
                {fetchFeedback.text}
              </Text>
            </View>
          ) : null}
        </Card>

        {/* Saved Exchange Rates List */}
        {sortedRates.length === 0 ? (
          <Card>
            <EmptyState
              icon="coins"
              title="No Exchange Rates Stored"
              description="Pochette syncs live rates automatically when online, or you can set a manual rate for any currency pair."
              actionLabel="Add Custom Rate"
              onAction={() => openRateModal()}
            />
          </Card>
        ) : (
          <Card padding="none">
            {sortedRates.map((rate, idx) => (
              <React.Fragment key={rate.id}>
                <Pressable
                  onPress={() => openRateModal(rate.fromCurrency, rate.toCurrency, String(rate.rate))}
                  style={({ pressed }) => [styles.rateRow, pressed && { backgroundColor: colors.surfacePressed }]}
                >
                  <View style={styles.rateCopy}>
                    <View style={styles.pairLine}>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, fontVariant: ['tabular-nums'] }]}>
                        1 {rate.fromCurrency}
                      </Text>
                      <ArrowRight size={14} color={colors.textTertiary} />
                      <Text style={[TYPOGRAPHY.amountMd, { color: colors.accent }]}>
                        {rate.rate.toLocaleString('en-US', { maximumFractionDigits: 6 })} {rate.toCurrency}
                      </Text>
                    </View>
                    <View style={styles.rateMeta}>
                      <Badge label={rate.source === 'manual' ? 'Manual' : 'Online'} tone={rate.source === 'manual' ? 'neutral' : 'accent'} />
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        Updated {rate.rateDate}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => {
                      haptics.warning();
                      deleteExchangeRate(rate.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${rate.fromCurrency} to ${rate.toCurrency} rate`}
                    style={[styles.deleteBtn, { backgroundColor: colors.surfaceSubtle }]}
                  >
                    <Trash2 size={15} color={colors.expense} />
                  </Pressable>
                </Pressable>
                {idx < sortedRates.length - 1 && <Divider inset={16} />}
              </React.Fragment>
            ))}
          </Card>
        )}

        {/* Accounting Accuracy Note */}
        <Card style={styles.noteCard}>
          <View style={styles.noteHeader}>
            <Info size={16} color={colors.accent} />
            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
              Historical vs Live Exchange Rates
            </Text>
          </View>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 6, lineHeight: 20 }]}>
            • Historical transactions preserve the exact exchange rate recorded at the time of entry so past spending reports never change retroactively.
            {'\n'}• Live Net Worth and account summaries always value current balances using your latest saved rate (including automatic inverse lookup, e.g., USD → EUR also converts EUR → USD).
          </Text>
        </Card>
      </ScrollView>

      <CurrencyPickerDialog
        visible={basePickerOpen}
        value={settings.baseCurrency}
        title="Base Reporting Currency"
        onSelect={(code) => {
          void updateSettings({ baseCurrency: code });
        }}
        onClose={() => setBasePickerOpen(false)}
      />

      <BottomSheet
        visible={sheetOpen}
        onClose={closeRateModal}
        title={
          pickingSide === 'from'
            ? 'Select From Currency'
            : pickingSide === 'to'
              ? 'Select To Currency'
              : 'Manual Exchange Rate'
        }
        subtitle={
          pickingSide
            ? 'Search by code, name, or symbol.'
            : 'Define 1 unit of source currency in destination currency.'
        }
        footer={
          pickingSide ? undefined : (
            <Button title="Save Exchange Rate" onPress={handleSaveRate} loading={saving} fullWidth />
          )
        }
      >
        {pickingSide ? (
          <View style={styles.inlinePickerWrap}>
            <Pressable
              onPress={() => {
                setPickingSide(null);
                setPickerQuery('');
              }}
              style={styles.inlineBackRow}
            >
              <ArrowLeft size={15} color={colors.accent} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '600' }]}>
                Back to rate
              </Text>
            </Pressable>

            <View
              style={[
                styles.searchBox,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Search size={15} color={colors.textTertiary} strokeWidth={2} />
              <TextInput
                value={pickerQuery}
                onChangeText={setPickerQuery}
                placeholder="Search USD, Euro, CAD, JPY…"
                placeholderTextColor={colors.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
                style={[TYPOGRAPHY.callout, styles.searchInput, { color: colors.textPrimary }]}
              />
              {pickerQuery.length > 0 ? (
                <Pressable
                  onPress={() => setPickerQuery('')}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                >
                  <X size={15} color={colors.textTertiary} strokeWidth={2} />
                </Pressable>
              ) : null}
            </View>

            {filteredSheetCurrencies.filtered ? (
              filteredSheetCurrencies.filtered.length === 0 ? (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: colors.textTertiary, textAlign: 'center', paddingVertical: SPACING.lg },
                  ]}
                >
                  No matching currencies
                </Text>
              ) : (
                filteredSheetCurrencies.filtered.map((info, idx) => {
                  const active = activePickingCode === info.code;
                  const isLast = idx === filteredSheetCurrencies.filtered!.length - 1;
                  return (
                    <React.Fragment key={info.code}>
                      <Pressable
                        onPress={() => handleSelectSheetCurrency(info.code)}
                        style={({ pressed }) => [
                          styles.pickerRow,
                          (active || pressed) && {
                            backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.symbolCol,
                            TYPOGRAPHY.callout,
                            { color: active ? colors.accent : colors.textSecondary, fontWeight: '700' },
                          ]}
                          numberOfLines={1}
                        >
                          {info.symbol}
                        </Text>
                        <View style={styles.copyCol}>
                          <Text
                            style={[
                              TYPOGRAPHY.callout,
                              { color: colors.textPrimary, fontWeight: active ? '600' : '500' },
                            ]}
                            numberOfLines={1}
                          >
                            {info.code}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                            {info.name}
                          </Text>
                        </View>
                        {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                      </Pressable>
                      {!isLast ? <Divider inset={12} /> : null}
                    </React.Fragment>
                  );
                })
              )
            ) : (
              <>
                <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, marginTop: 4 }]}>
                  POPULAR
                </Text>
                <View style={styles.popularGrid}>
                  {filteredSheetCurrencies.featured.map((info) => {
                    const active = activePickingCode === info.code;
                    return (
                      <Pressable
                        key={info.code}
                        onPress={() => handleSelectSheetCurrency(info.code)}
                        style={({ pressed }) => [
                          styles.popularChip,
                          {
                            backgroundColor: active
                              ? colors.accentSoft
                              : pressed
                                ? colors.surfacePressed
                                : colors.surfaceSubtle,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            TYPOGRAPHY.callout,
                            { color: active ? colors.accent : colors.textPrimary, fontWeight: '700' },
                          ]}
                          numberOfLines={1}
                        >
                          {info.code}
                        </Text>
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            { color: active ? colors.accent : colors.textTertiary },
                          ]}
                          numberOfLines={1}
                        >
                          {info.symbol}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, marginTop: SPACING.xs }]}>
                  ALL CURRENCIES
                </Text>
                {filteredSheetCurrencies.others.map((info, idx) => {
                  const active = activePickingCode === info.code;
                  const isLast = idx === filteredSheetCurrencies.others.length - 1;
                  return (
                    <React.Fragment key={info.code}>
                      <Pressable
                        onPress={() => handleSelectSheetCurrency(info.code)}
                        style={({ pressed }) => [
                          styles.pickerRow,
                          (active || pressed) && {
                            backgroundColor: active ? colors.surfaceSubtle : colors.surfacePressed,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.symbolCol,
                            TYPOGRAPHY.callout,
                            { color: active ? colors.accent : colors.textSecondary, fontWeight: '700' },
                          ]}
                          numberOfLines={1}
                        >
                          {info.symbol}
                        </Text>
                        <View style={styles.copyCol}>
                          <Text
                            style={[
                              TYPOGRAPHY.callout,
                              { color: colors.textPrimary, fontWeight: active ? '600' : '500' },
                            ]}
                            numberOfLines={1}
                          >
                            {info.code}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                            {info.name}
                          </Text>
                        </View>
                        {active ? <Check size={16} color={colors.accent} strokeWidth={2.5} /> : null}
                      </Pressable>
                      {!isLast ? <Divider inset={12} /> : null}
                    </React.Fragment>
                  );
                })}
              </>
            )}
          </View>
        ) : (
          <View style={styles.sheetFields}>
            <View style={styles.pairSelectorRow}>
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setPickerQuery('');
                  setPickingSide('from');
                }}
                style={({ pressed }) => [
                  styles.pairSelectorBox,
                  {
                    backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>From</Text>
                <View style={styles.pairSelectorValue}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    {fromInfo.code}
                  </Text>
                  <ChevronRight size={14} color={colors.textTertiary} />
                </View>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                  {fromInfo.name}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleSwapPair}
                accessibilityRole="button"
                accessibilityLabel="Swap currencies"
                style={({ pressed }) => [
                  styles.swapBtn,
                  {
                    backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <ArrowLeftRight size={16} color={colors.accent} strokeWidth={2} />
              </Pressable>

              <Pressable
                onPress={() => {
                  haptics.selection();
                  setPickerQuery('');
                  setPickingSide('to');
                }}
                style={({ pressed }) => [
                  styles.pairSelectorBox,
                  {
                    backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>To</Text>
                <View style={styles.pairSelectorValue}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                    {toInfo.code}
                  </Text>
                  <ChevronRight size={14} color={colors.textTertiary} />
                </View>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                  {toInfo.name}
                </Text>
              </Pressable>
            </View>

            <InputField
              label={`1 ${fromCurrency} equals how many ${toCurrency}?`}
              value={rateInput}
              onChangeText={(t) => {
                setRateInput(t);
                setFormError(null);
              }}
              keyboardType="decimal-pad"
              placeholder={fromCurrency === 'USD' && toCurrency === 'LBP' ? '89500' : '1.00'}
              error={formError}
            />
          </View>
        )}
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.sm },
  sectionLabel: { marginTop: SPACING.xs, marginLeft: SPACING.xxs },
  baseCard: { gap: SPACING.sm },
  selectedCustomBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    gap: SPACING.sm,
  },
  selectedCustomLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  currencyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  currencyTile: {
    width: '31%',
    minWidth: 96,
    flexGrow: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
    gap: 2,
  },
  currencyTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  browseAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionsCard: { gap: SPACING.sm },
  autoSyncRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  actionBtnRow: { flexDirection: 'row', gap: SPACING.xs },
  flexBtn: { flex: 1 },
  contextualShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 9,
    borderRadius: RADII.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  feedbackBox: { borderRadius: RADII.sm, padding: SPACING.sm },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: SPACING.sm,
  },
  rateCopy: { flex: 1, gap: 6 },
  pairLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rateMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  deleteBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteCard: { marginTop: SPACING.xs },
  noteHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  pairSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  pairSelectorBox: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
    gap: 2,
  },
  pairSelectorValue: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swapBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlinePickerWrap: {
    gap: SPACING.xs,
    paddingBottom: SPACING.md,
  },
  inlineBackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 2,
    marginBottom: 4,
  },
  searchBox: {
    height: 40,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 0,
  },
  popularGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  popularChip: {
    width: '31%',
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 11,
    borderRadius: RADII.md,
  },
  symbolCol: {
    width: 34,
    textAlign: 'center',
  },
  copyCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
});
