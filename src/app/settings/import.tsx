import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile } from 'expo-file-system';
import { useLocalSearchParams, router } from 'expo-router';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  SlidersHorizontal,
  Upload,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import {
  AccentSwitch,
  Badge,
  BottomSheet,
  Button,
  Card,
  CurrencyPickerDialog,
  Divider,
  InputField,
} from '@/components/ui';
import {
  SUPPORTED_IMPORT_APPS,
  commitAppImport,
  previewAppImport,
  type CsvColumnMapping,
  type CsvImportOptions,
  type ImportSourceId,
} from '@/db/appImport';
import { getDatabase, type DatabaseSnapshot } from '@/db/database';
import { useFinanceStore } from '@/store/useFinanceStore';
import { formatMoney } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';

const IMPORT_APP_MONOGRAMS: Readonly<Record<ImportSourceId, string>> = {
  wallet_csv: 'BB',
  wallet_json: 'BB',
  money_manager_csv: 'MM',
  monefy_csv: 'MF',
  ynab_csv: 'YN',
  cashew_csv: 'CS',
  spendee_csv: 'SP',
  mint_bank_csv: 'MB',
  pochette_csv: 'P',
  custom_csv: 'CSV',
};

type MappableFieldKey =
  | 'date'
  | 'amount'
  | 'inflow'
  | 'outflow'
  | 'type'
  | 'merchant'
  | 'category'
  | 'account'
  | 'currency'
  | 'notes';

const MAPPABLE_FIELDS: readonly { key: MappableFieldKey; label: string; required?: boolean }[] = [
  { key: 'date', label: 'Date', required: true },
  { key: 'amount', label: 'Amount (single column)' },
  { key: 'outflow', label: 'Outflow / Debit' },
  { key: 'inflow', label: 'Inflow / Credit' },
  { key: 'type', label: 'Type (Income / Expense)' },
  { key: 'merchant', label: 'Merchant / Payee' },
  { key: 'category', label: 'Category' },
  { key: 'account', label: 'Account / Wallet' },
  { key: 'currency', label: 'Currency' },
  { key: 'notes', label: 'Notes / Memo' },
];

async function readPickedAssetText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if (Platform.OS === 'web') {
    if (asset.file) {
      return await asset.file.text();
    }
    const resp = await fetch(asset.uri);
    return await resp.text();
  }
  const file = new ExpoFile(asset.uri);
  return await file.text();
}

export default function ImportFromOtherAppsScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { colors } = useTheme();
  const desktopContentStyle = useDesktopContentStyle(860);
  const baseCurrency = useFinanceStore((s) => s.settings.baseCurrency || 'USD');
  const hydrate = useFinanceStore((s) => s.hydrate);
  const syncing = useFinanceStore((s) => s.syncStatus.isSyncing);

  const [selectedGuideId, setSelectedGuideId] = useState<ImportSourceId>('wallet_csv');
  const [rawText, setRawText] = useState<string | null>(null);
  const [filename, setFilename] = useState<string>('');
  const [existingSnapshot, setExistingSnapshot] = useState<DatabaseSnapshot | undefined>(undefined);

  // Mapping & options
  const [mappingOverride, setMappingOverride] = useState<Partial<CsvColumnMapping>>({});
  const [defaultCurrency, setDefaultCurrency] = useState<string>(baseCurrency);
  const [defaultAccountName, setDefaultAccountName] = useState<string>('Imported Account');
  const [invertAmountSign, setInvertAmountSign] = useState<boolean>(false);
  const [mappingExpanded, setMappingExpanded] = useState<boolean>(false);
  const [pickingField, setPickingField] = useState<MappableFieldKey | null>(null);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState<boolean>(false);

  const [importing, setImporting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [importDone, setImportDone] = useState(false);

  const importOptions: CsvImportOptions = useMemo(
    () => ({
      mappingOverride,
      defaultCurrency,
      defaultAccountName,
      invertAmountSign,
    }),
    [defaultAccountName, defaultCurrency, invertAmountSign, mappingOverride],
  );

  const preview = useMemo(() => {
    if (!rawText) return null;
    return previewAppImport(rawText, existingSnapshot, importOptions);
  }, [existingSnapshot, importOptions, rawText]);

  const selectedGuide = useMemo(
    () => SUPPORTED_IMPORT_APPS.find((a) => a.id === selectedGuideId) ?? SUPPORTED_IMPORT_APPS[0],
    [selectedGuideId],
  );

  const handlePickFile = async () => {
    setStatusBanner(null);
    setImportDone(false);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/tab-separated-values', 'application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const text = await readPickedAssetText(asset);
      const snap = await getDatabase().loadFullSnapshot();
      const initial = previewAppImport(text, snap, {
        defaultCurrency: snap.settings.baseCurrency || baseCurrency,
        defaultAccountName: 'Imported Account',
      });

      setExistingSnapshot(snap);
      setRawText(text);
      setFilename(asset.name);
      setMappingOverride({});
      setDefaultCurrency(snap.settings.baseCurrency || baseCurrency);
      setInvertAmountSign(false);
      // Auto-expand column mapper if generic CSV or missing required columns
      setMappingExpanded(!initial.isJson && (!initial.valid || initial.sourceId === 'custom_csv'));
      haptics.selection();
    } catch (err) {
      haptics.error();
      setStatusBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to read the selected file.',
      });
    }
  };

  const handleCommitImport = async () => {
    if (!rawText || !preview?.valid || importing || syncing) return;
    setImporting(true);
    setStatusBanner(null);
    try {
      const res = await commitAppImport(rawText, importOptions);
      if (!res.ok) {
        haptics.error();
        setStatusBanner({ ok: false, text: res.error ?? 'Import failed.' });
        return;
      }

      await hydrate();
      const state = useFinanceStore.getState();
      let syncWarning = '';
      if (
        state.settings.cloudSyncEnabled &&
        state.syncStatus.isConfigured &&
        state.syncStatus.userEmail
      ) {
        await state.triggerSync();
        if (useFinanceStore.getState().syncStatus.lastError) {
          syncWarning = ' Saved locally; cloud sync will retry automatically.';
        }
      }

      haptics.success();
      setImportDone(true);
      setStatusBanner({
        ok: true,
        text: `Imported ${res.importedTransactions} transactions from ${res.sourceName}${
          res.importedAccounts > 0 ? ` across ${res.importedAccounts} new account(s)` : ''
        }.${res.skippedDuplicates > 0 ? ` ${res.skippedDuplicates} duplicate(s) skipped.` : ''}${syncWarning}`,
      });
    } catch (err) {
      haptics.error();
      setStatusBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Import failed.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleSelectColumn = (colIndex: number | null) => {
    if (!pickingField) return;
    haptics.selection();
    setMappingOverride((prev) => ({
      ...prev,
      [pickingField]: colIndex,
    }));
    setPickingField(null);
  };

  const backFallback = from === 'onboarding' ? '/onboarding' : '/settings/backup';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Import from Another App"
        backFallback={backFallback}
        hideBackOnDesktop
        maxWidth={860}
      />

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {statusBanner ? (
          <Card
            padding="sm"
            style={{
              borderColor: statusBanner.ok ? colors.income : colors.expense,
            }}
          >
            <View style={styles.bannerRow}>
              {statusBanner.ok ? (
                <CheckCircle2 size={16} color={colors.income} />
              ) : (
                <AlertTriangle size={16} color={colors.expense} />
              )}
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textPrimary, flex: 1 }]}>
                {statusBanner.text}
              </Text>
            </View>
            {importDone ? (
              <View style={{ marginTop: SPACING.sm, flexDirection: 'row', gap: SPACING.sm }}>
                <Button
                  title={from === 'onboarding' ? 'Continue Setup' : 'View Activity'}
                  size="sm"
                  onPress={() => {
                    if (from === 'onboarding') {
                      router.back();
                    } else {
                      router.navigate('/(tabs)/activity');
                    }
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Import Another"
                  variant="secondary"
                  size="sm"
                  onPress={handlePickFile}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* Supported Apps Guide */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Supported Apps & Formats
        </Text>
        <Card style={styles.cardBody}>
          <View style={styles.appGrid}>
            {SUPPORTED_IMPORT_APPS.map((app) => {
              const active = app.id === selectedGuideId;
              const monogram = IMPORT_APP_MONOGRAMS[app.id] ?? 'CSV';
              return (
                <Pressable
                  key={app.id}
                  onPress={() => {
                    haptics.selection();
                    setSelectedGuideId(app.id);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [
                    styles.appTile,
                    {
                      backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                      borderColor: active ? colors.accent : colors.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.appTileIcon,
                      {
                        backgroundColor: active ? colors.accent : colors.surface,
                        borderColor: active ? colors.accent : colors.border,
                        borderWidth: StyleSheet.hairlineWidth,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? colors.onAccent : colors.textPrimary,
                        fontSize: monogram.length >= 3 ? 11 : 13,
                        fontWeight: '700',
                        letterSpacing: 0.4,
                      }}
                    >
                      {monogram}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      TYPOGRAPHY.caption,
                      {
                        color: active ? colors.accent : colors.textPrimary,
                        fontWeight: active ? '600' : '500',
                        fontSize: 11,
                        textAlign: 'center',
                      },
                    ]}
                  >
                    {app.shortName}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.guideBox}>
            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
              {selectedGuide.name}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              {selectedGuide.exportTip}
            </Text>
          </View>

          <Button
            title={rawText ? 'Choose a Different File' : 'Choose CSV or JSON File'}
            onPress={handlePickFile}
            leftElement={<Upload size={16} color={colors.onAccent} />}
            fullWidth
          />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center' }]}>
            Imports merge safely with your existing Pochette records and skip duplicates automatically.
          </Text>
        </Card>

        {/* Live Preview & Mapping */}
        {preview ? (
          <>
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Import Preview
            </Text>
            <Card style={styles.cardBody}>
              <View style={styles.previewHeader}>
                <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                  <FileSpreadsheet size={18} color={colors.accent} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}
                    numberOfLines={1}
                  >
                    {filename}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Detected: {preview.sourceName}
                  </Text>
                </View>
                <Badge
                  label={preview.valid ? 'Ready' : 'Needs mapping'}
                  tone={preview.valid ? 'accent' : 'warning'}
                />
              </View>

              {preview.errors.length > 0 ? (
                <View style={[styles.warnBox, { backgroundColor: colors.expenseSoft }]}>
                  <AlertTriangle size={15} color={colors.expense} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.expense, flex: 1 }]}>
                    {preview.errors.join('\n')}
                  </Text>
                </View>
              ) : null}

              {preview.valid && preview.snapshot ? (
                <>
                  <View
                    style={[
                      styles.countsGrid,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <CountCell
                      label="Transactions"
                      value={preview.snapshot.transactions.length}
                    />
                    <CountCell
                      label="Accounts"
                      value={preview.newAccountsCount + preview.matchedAccountsCount}
                    />
                    <CountCell label="New Categories" value={preview.newCategoriesCount} />
                  </View>

                  {preview.dateRange.earliest && preview.dateRange.latest ? (
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Date span: {preview.dateRange.earliest.slice(0, 10)} to{' '}
                      {preview.dateRange.latest.slice(0, 10)}
                    </Text>
                  ) : null}

                  {preview.sampleTransactions.length > 0 ? (
                    <View style={{ gap: 8 }}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        Sample parsed transactions (verify before importing)
                      </Text>
                      <View
                        style={[
                          styles.sampleCard,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                        ]}
                      >
                        {preview.sampleTransactions.map((sample, idx) => (
                          <React.Fragment key={`${sample.date}-${idx}`}>
                            <View style={styles.sampleRow}>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text
                                  style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}
                                  numberOfLines={1}
                                >
                                  {sample.merchant}
                                </Text>
                                <Text
                                  style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}
                                  numberOfLines={1}
                                >
                                  {sample.date}, {sample.accountName}
                                  {sample.categoryName ? `, ${sample.categoryName}` : ''}
                                </Text>
                              </View>
                              <Text
                                style={[
                                  TYPOGRAPHY.amountSm,
                                  {
                                    color:
                                      sample.type === 'income'
                                        ? colors.income
                                        : sample.type === 'transfer'
                                          ? colors.transfer
                                          : colors.textPrimary,
                                  },
                                ]}
                              >
                                {formatMoney(
                                  sample.type === 'expense' ? -sample.amountMinor : sample.amountMinor,
                                  sample.currencyCode,
                                  { showSign: sample.type === 'income' },
                                )}
                              </Text>
                            </View>
                            {idx < preview.sampleTransactions.length - 1 ? <Divider /> : null}
                          </React.Fragment>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </>
              ) : null}

              {preview.warnings.length > 0 ? (
                <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
                  <AlertTriangle size={15} color={colors.warning} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                    {preview.warnings.join('\n')}
                  </Text>
                </View>
              ) : null}

              {/* Expandable Column Mapper for CSV files */}
              {!preview.isJson && preview.headers.length > 0 ? (
                <View style={{ gap: SPACING.sm }}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setMappingExpanded((v) => !v);
                    }}
                    accessibilityRole="button"
                    style={[
                      styles.mapperToggle,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}
                  >
                    <SlidersHorizontal size={15} color={colors.textSecondary} />
                    <Text
                      style={[
                        TYPOGRAPHY.callout,
                        { color: colors.textPrimary, flex: 1, fontWeight: '500' },
                      ]}
                    >
                      Customize column mapping & options
                    </Text>
                    {mappingExpanded ? (
                      <ChevronUp size={16} color={colors.textTertiary} />
                    ) : (
                      <ChevronDown size={16} color={colors.textTertiary} />
                    )}
                  </Pressable>

                  {mappingExpanded ? (
                    <View style={{ gap: SPACING.sm }}>
                      {MAPPABLE_FIELDS.map((field) => {
                        const colIdx = preview.mapping[field.key];
                        const colLabel =
                          colIdx !== null && preview.headers[colIdx]
                            ? preview.headers[colIdx]
                            : 'Not mapped';
                        return (
                          <Pressable
                            key={field.key}
                            onPress={() => {
                              haptics.selection();
                              setPickingField(field.key);
                            }}
                            style={[
                              styles.mapRow,
                              { borderColor: colors.border, backgroundColor: colors.surface },
                            ]}
                          >
                            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                              {field.label}
                              {field.required ? ' *' : ''}
                            </Text>
                            <Text
                              style={[
                                TYPOGRAPHY.caption,
                                {
                                  color: colIdx !== null ? colors.accent : colors.textTertiary,
                                  fontWeight: colIdx !== null ? '600' : '400',
                                  maxWidth: '48%',
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {colLabel}
                            </Text>
                          </Pressable>
                        );
                      })}

                      <View style={styles.optionsRow}>
                        <View style={{ flex: 1 }}>
                          <InputField
                            label="Fallback Account Name"
                            value={defaultAccountName}
                            onChangeText={setDefaultAccountName}
                            placeholder="Imported Account"
                          />
                        </View>
                        <Pressable
                          onPress={() => {
                            haptics.selection();
                            setCurrencyPickerOpen(true);
                          }}
                          style={[
                            styles.currencyBox,
                            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                          ]}
                        >
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            Currency
                          </Text>
                          <Text
                            style={[
                              TYPOGRAPHY.callout,
                              { color: colors.textPrimary, fontWeight: '600' },
                            ]}
                          >
                            {defaultCurrency}
                          </Text>
                        </Pressable>
                      </View>

                      <View style={styles.switchRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                            Flip positive / negative amounts
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            Turn on if your bank statement lists expenses as positive numbers.
                          </Text>
                        </View>
                        <AccentSwitch
                          value={invertAmountSign}
                          onValueChange={(v) => {
                            haptics.selection();
                            setInvertAmountSign(v);
                          }}
                          accessibilityLabel="Flip positive and negative amounts"
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {preview.valid && preview.snapshot ? (
                <Button
                  title={
                    syncing
                      ? 'Waiting for sync…'
                      : `Import ${preview.snapshot.transactions.length} Transactions`
                  }
                  onPress={handleCommitImport}
                  loading={importing}
                  disabled={syncing || importDone}
                  fullWidth
                />
              ) : null}
            </Card>
          </>
        ) : null}
      </ScrollView>

      {/* Column Picker Sheet */}
      <BottomSheet
        visible={pickingField !== null}
        onClose={() => setPickingField(null)}
        title={`Map ${MAPPABLE_FIELDS.find((f) => f.key === pickingField)?.label ?? 'Column'}`}
        subtitle="Select the matching column from your CSV header"
      >
        <View style={{ gap: 6, paddingBottom: SPACING.md }}>
          <Pressable
            onPress={() => handleSelectColumn(null)}
            style={[
              styles.colOption,
              {
                backgroundColor:
                  pickingField && preview?.mapping[pickingField] === null
                    ? colors.accentSoft
                    : colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
              Not mapped (skip)
            </Text>
            {pickingField && preview?.mapping[pickingField] === null ? (
              <Check size={16} color={colors.accent} />
            ) : null}
          </Pressable>
          {(preview?.headers ?? []).map((header, idx) => {
            const selected = pickingField ? preview?.mapping[pickingField] === idx : false;
            return (
              <Pressable
                key={`${header}-${idx}`}
                onPress={() => handleSelectColumn(idx)}
                style={[
                  styles.colOption,
                  {
                    backgroundColor: selected ? colors.accentSoft : colors.surface,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    { color: colors.textPrimary, fontWeight: selected ? '600' : '400' },
                  ]}
                  numberOfLines={1}
                >
                  {header || `Column ${idx + 1}`}
                </Text>
                {selected ? <Check size={16} color={colors.accent} /> : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      <CurrencyPickerDialog
        visible={currencyPickerOpen}
        value={defaultCurrency}
        onSelect={(code) => {
          setDefaultCurrency(code);
          setCurrencyPickerOpen(false);
        }}
        onClose={() => setCurrencyPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

function CountCell({ label, value }: { label: string; value: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.countCell}>
      <Text style={[TYPOGRAPHY.amountMd, { color: colors.textPrimary }]}>{value}</Text>
      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.sm },
  sectionLabel: { marginTop: SPACING.xs, marginLeft: SPACING.xxs },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardBody: { gap: SPACING.md },
  appGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  appTile: {
    width: '31.5%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  appTileIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideBox: { gap: 3 },
  previewHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: SPACING.sm,
    borderRadius: RADII.md,
  },
  countsGrid: {
    flexDirection: 'row',
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm,
  },
  countCell: { flex: 1, alignItems: 'center', gap: 2 },
  sampleCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sampleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 10,
  },
  mapperToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  mapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  optionsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.sm },
  currencyBox: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingTop: 4,
  },
  colOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
