import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowRight,
  Check,
  Info,
  RefreshCw,
  Trash2,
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
  Divider,
  EmptyState,
  InputField,
} from '@/components/ui';
import { ALL_CURRENCY_LIST, FEATURED_CURRENCIES } from '@/utils/currencies';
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

  const [fetching, setFetching] = useState(false);
  const [fetchFeedback, setFetchFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [fromCurrency, setFromCurrency] = useState('USD');
  const [toCurrency, setToCurrency] = useState('LBP');
  const [rateInput, setRateInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sortedRates = useMemo(
    () =>
      [...exchangeRates].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
    [exchangeRates],
  );

  const openRateModal = (presetFrom = 'USD', presetTo = 'LBP', presetRate = '') => {
    setFromCurrency(presetFrom);
    setToCurrency(presetTo);
    setRateInput(presetRate);
    setFormError(null);
    setSheetOpen(true);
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
      setSheetOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const accounts = useFinanceStore((s) => s.accounts);
  const budgets = useFinanceStore((s) => s.budgets);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const autoSyncEnabled = settings.autoSyncExchangeRates !== false;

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

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Currencies & FX Rates"
        backFallback="/settings"
        hideBackOnDesktop
        maxWidth={860}
        right={<HeaderAddButton label="Add Rate" onPress={() => openRateModal('USD', 'LBP')} />}
      />

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Base Reporting Currency */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Base Reporting Currency
        </Text>
        <Card>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginBottom: SPACING.sm }]}>
            Used for Net Worth totals, analytics charts, and consolidated summaries.
          </Text>
          <View style={styles.currencyGrid}>
            {FEATURED_CURRENCIES.map((code) => {
              const info = ALL_CURRENCY_LIST.find((c) => c.code === code);
              const selected = settings.baseCurrency === code;
              return (
                <Pressable
                  key={code}
                  onPress={() => {
                    haptics.selection();
                    updateSettings({ baseCurrency: code });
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
                    {info?.name ?? code}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Quick USD/LBP & Online Fetch */}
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
              title="Set USD / LBP Rate"
              size="sm"
              onPress={() => {
                const existing = exchangeRates.find(
                  (r) => r.fromCurrency === 'USD' && r.toCurrency === 'LBP',
                );
                openRateModal('USD', 'LBP', existing ? String(existing.rate) : '');
              }}
              style={styles.flexBtn}
            />
            <Button
              title="Fetch Online Rates"
              variant="secondary"
              size="sm"
              loading={fetching}
              leftElement={<RefreshCw size={14} color={colors.textPrimary} />}
              onPress={handleFetchOnline}
              style={styles.flexBtn}
            />
          </View>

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
              description="Pochette never hardcodes or guesses exchange rates. Add manual rates (e.g. USD → LBP) or fetch live rates optionally."
              actionLabel="Add Exchange Rate"
              onAction={() => openRateModal('USD', 'LBP')}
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
            {'\n'}• Live Net Worth and account summaries always value current balances using your latest saved rate (including automatic inverse lookup, e.g., USD → LBP also converts LBP → USD).
          </Text>
        </Card>
      </ScrollView>

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Manual Exchange Rate"
        subtitle="Define 1 unit of source currency in destination currency."
        footer={
          <Button title="Save Exchange Rate" onPress={handleSaveRate} loading={saving} fullWidth />
        }
      >
        <View style={styles.sheetFields}>
          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>From Currency</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {ALL_CURRENCY_LIST.map((c) => {
                const selected = fromCurrency === c.code;
                return (
                  <Pressable
                    key={c.code}
                    onPress={() => setFromCurrency(c.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {c.code}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>To Currency</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {ALL_CURRENCY_LIST.map((c) => {
                const selected = toCurrency === c.code;
                return (
                  <Pressable
                    key={c.code}
                    onPress={() => setToCurrency(c.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: selected ? colors.accent : colors.textPrimary }]}>
                      {c.code}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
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
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.sm },
  sectionLabel: { marginTop: SPACING.xs, marginLeft: SPACING.xxs },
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
  actionsCard: { gap: SPACING.sm },
  autoSyncRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  actionBtnRow: { flexDirection: 'row', gap: SPACING.xs },
  flexBtn: { flex: 1 },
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
  chipRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
});
