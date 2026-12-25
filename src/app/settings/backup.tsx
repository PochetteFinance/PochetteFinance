import React, { useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile } from 'expo-file-system';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Upload,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useEntitlements } from '@/membership/access';
import { openScreen } from '@/utils/openScreen';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import {
  exportBackupFile,
  exportCsvFile,
  previewBackup,
  restoreBackup,
  type BackupPreviewResult,
} from '@/db/backup';
import { getDatabase } from '@/db/database';
import { resetCloudLedger } from '@/services/sync/syncEngine';
import { formatMoney } from '@/utils/money';
import { haptics } from '@/utils/haptics';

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

export default function BackupSettingsScreen() {
  const { colors } = useTheme();
  const { canUseReportsAndExport } = useEntitlements();
  const desktopContentStyle = useDesktopContentStyle(860);
  const transactions = useFinanceStore((s) => s.transactions);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const hydrate = useFinanceStore((s) => s.hydrate);
  const syncing = useFinanceStore((s) => s.syncStatus.isSyncing);

  const [backupPassword, setBackupPassword] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Restore flow state
  const [rawImportText, setRawImportText] = useState<string | null>(null);
  const [importFilename, setImportFilename] = useState<string>('');
  const [importPassword, setImportPassword] = useState('');
  const [preview, setPreview] = useState<BackupPreviewResult | null>(null);
  const [restoreMode, setRestoreMode] = useState<'replace' | 'merge'>('replace');
  const [restoreSheetOpen, setRestoreSheetOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const activeTxCount = transactions.filter((t) => !t.deletedAt).length;

  const handleExportCsv = async () => {
    if (!canUseReportsAndExport) {
      haptics.warning();
      setStatusBanner({
        ok: false,
        text: 'CSV export is included in Pochette Plus. Local JSON backups remain available on Free.',
      });
      return;
    }
    setExportingCsv(true);
    setStatusBanner(null);
    try {
      const res = await exportCsvFile(transactions, accounts, categories);
      if (res.ok) {
        haptics.success();
        setStatusBanner({ ok: true, text: `Exported ${activeTxCount} transactions to ${res.filename}.` });
      } else {
        haptics.error();
        setStatusBanner({ ok: false, text: res.error ?? 'CSV export failed.' });
      }
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportBackup = async () => {
    setExportingJson(true);
    setStatusBanner(null);
    try {
      const snapshot = await getDatabase().loadFullSnapshot();
      const res = await exportBackupFile(snapshot, {
        password: backupPassword.trim() || undefined,
      });
      if (res.ok) {
        haptics.success();
        setStatusBanner({
          ok: true,
          text: backupPassword.trim()
            ? `Encrypted backup saved (${res.filename}). Store your password safely — it cannot be recovered.`
            : `Unencrypted backup saved (${res.filename}). Store it securely.`,
        });
      } else {
        haptics.error();
        setStatusBanner({ ok: false, text: res.error ?? 'Backup export failed.' });
      }
    } finally {
      setExportingJson(false);
    }
  };

  const handlePickBackupFile = async () => {
    setStatusBanner(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const text = await readPickedAssetText(asset);
      const existing = await getDatabase().loadFullSnapshot();
      const initialPreview = previewBackup(text, undefined, existing);

      setRawImportText(text);
      setImportFilename(asset.name);
      setImportPassword('');
      setPreview(initialPreview);
      setRestoreMode(initialPreview.wallet ? 'merge' : 'replace');
      setRestoreSheetOpen(true);
    } catch (err) {
      haptics.error();
      setStatusBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to read selected backup file.',
      });
    }
  };

  const handleDecryptPreview = async () => {
    if (!rawImportText) return;
    const existing = await getDatabase().loadFullSnapshot();
    const nextPreview = previewBackup(rawImportText, importPassword, existing);
    setPreview(nextPreview);
    if (nextPreview.valid) {
      haptics.success();
    } else {
      haptics.error();
    }
  };

  const handleConfirmRestore = async () => {
    if (!rawImportText || !preview?.valid || restoring || syncing) return;
    setRestoring(true);
    try {
      const preState = useFinanceStore.getState();
      const cloudActive = Boolean(
        preState.settings.cloudSyncEnabled &&
          preState.syncStatus.isConfigured &&
          preState.syncStatus.userEmail,
      );

      // In Replace mode with Cloud Sync active, atomically clear cloud data & bump ledger_epoch
      // first so old cloud records never merge back in and all other devices switch to the backup.
      if (restoreMode === 'replace' && !preview.wallet && cloudActive) {
        const cloudReset = await resetCloudLedger({
          baseCurrency: preview.data?.settings?.baseCurrency ?? null,
        });
        if (!cloudReset.ok) {
          haptics.error();
          setStatusBanner({
            ok: false,
            text: `Could not clear cloud data before replace: ${cloudReset.error ?? 'Try again.'}`,
          });
          setRestoreSheetOpen(false);
          return;
        }
        if (cloudReset.ledgerEpoch != null) {
          await preState.updateSettings({ syncEpoch: cloudReset.ledgerEpoch });
        }
      }

      const res = await restoreBackup(rawImportText, {
        password: importPassword || undefined,
        mode: restoreMode,
      });
      if (res.ok) {
        await hydrate();
        const state = useFinanceStore.getState();
        let syncError: string | null = null;
        if (state.settings.cloudSyncEnabled && state.syncStatus.isConfigured && state.syncStatus.userEmail) {
          await state.triggerSync();
          syncError = useFinanceStore.getState().syncStatus.lastError;
        }
        haptics.success();
        setRestoreSheetOpen(false);
        const baseText =
          restoreMode === 'replace'
            ? cloudActive
              ? `Replaced local and cloud data from backup (${importFilename}).`
              : `Restored backup (${importFilename}) cleanly.`
            : `Merged backup (${importFilename}) into your data.`;
        setStatusBanner(
          syncError
            ? { ok: false, text: `${baseText} Cloud sync failed: ${syncError}` }
            : { ok: true, text: baseText },
        );
      } else {
        haptics.error();
        setStatusBanner({ ok: false, text: res.error ?? 'Restore failed.' });
      }
    } catch (error) {
      haptics.error();
      setStatusBanner({ ok: false, text: error instanceof Error ? error.message : 'Import failed.' });
      setRestoreSheetOpen(false);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader title="Backup & Export" backFallback="/settings" hideBackOnDesktop maxWidth={860} />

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
          </Card>
        ) : null}

        {/* Complete JSON Backup */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Complete Data Backup (JSON)
        </Text>
        <Card style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
              <Download size={19} color={colors.accent} strokeWidth={1.9} />
            </View>
            <View style={styles.copyCol}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Export Full Backup</Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Includes accounts, transactions, budgets, goals, vehicles, recurring rules & exchange rates.
              </Text>
            </View>
          </View>

          <InputField
            label="Encryption Password (Recommended)"
            value={backupPassword}
            onChangeText={setBackupPassword}
            secureTextEntry
            placeholder="Leave blank for unencrypted JSON"
            leftElement={<Lock size={15} color={colors.textTertiary} />}
          />

          {!backupPassword.trim() ? (
            <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
              <AlertTriangle size={15} color={colors.warning} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                Without a password, the exported file will be readable plaintext JSON. Set a password if storing in cloud drives or email.
              </Text>
            </View>
          ) : null}

          <Button
            title={backupPassword.trim() ? 'Export Encrypted Backup' : 'Export Unencrypted Backup'}
            onPress={handleExportBackup}
            loading={exportingJson}
            fullWidth
          />
        </Card>

        {/* Restore Backup */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Import data
        </Text>
        <Card style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
              <FileSpreadsheet size={19} color={colors.accent} strokeWidth={1.9} />
            </View>
            <View style={styles.copyCol}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                Import from Another App
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Bring transactions from BudgetBakers Wallet (CSV or JSON), Money Manager, Monefy, YNAB, Cashew, Spendee, Mint, or any bank CSV.
              </Text>
            </View>
          </View>
          <Button
            title="Import CSV or App Export"
            onPress={() => {
              haptics.selection();
              openScreen('/settings/import' as never);
            }}
            fullWidth
          />
        </Card>

        <Card style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
              <Upload size={19} color={colors.textPrimary} strokeWidth={1.9} />
            </View>
            <View style={styles.copyCol}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                Restore Pochette Backup
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Preview and restore an encrypted or plain Pochette JSON backup archive.
              </Text>
            </View>
          </View>
          <Button
            title="Choose Backup File (.json)"
            variant="secondary"
            onPress={handlePickBackupFile}
            fullWidth
          />
        </Card>

        {/* CSV Export */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Spreadsheet Export (CSV)
        </Text>
        <Card style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
              <FileSpreadsheet size={19} color={colors.textPrimary} strokeWidth={1.9} />
            </View>
            <View style={styles.copyCol}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Export Transactions CSV</Text>
                {!canUseReportsAndExport ? <Badge label="Plus" tone="accent" /> : null}
              </View>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                RFC-4180 spreadsheet with {activeTxCount} transactions, currencies, historical FX rates, categories, and tags.
              </Text>
            </View>
          </View>
          {canUseReportsAndExport ? (
            <Button
              title="Export CSV File"
              variant="secondary"
              onPress={handleExportCsv}
              loading={exportingCsv}
              fullWidth
            />
          ) : (
            <Button
              title="View Plus to unlock CSV export"
              variant="secondary"
              onPress={() => openScreen('/settings/membership?plan=plus')}
              fullWidth
            />
          )}
        </Card>
      </ScrollView>

      {/* Restore Preview & Confirmation BottomSheet */}
      <BottomSheet
        visible={restoreSheetOpen}
        onClose={() => setRestoreSheetOpen(false)}
        title={preview?.wallet ? 'Import from Wallet' : 'Backup Import Preview'}
        subtitle={importFilename}
        footer={
          preview?.valid ? (
            <Button
              title={syncing ? 'Waiting for sync…' : restoreMode === 'replace' ? 'Replace Local Data' : 'Merge Into Local Data'}
              variant={restoreMode === 'replace' ? 'danger' : 'primary'}
              onPress={handleConfirmRestore}
              disabled={syncing}
              loading={restoring}
              fullWidth
            />
          ) : preview?.requiresPassword ? (
            <Button title="Decrypt & Inspect" onPress={handleDecryptPreview} fullWidth />
          ) : (
            <Button title="Close" variant="secondary" onPress={() => setRestoreSheetOpen(false)} fullWidth />
          )
        }
      >
        <View style={styles.sheetFields}>
          {preview?.requiresPassword ? (
            <>
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
                This backup is password-encrypted. Enter your password to verify integrity and preview its contents before importing.
              </Text>
              <InputField
                label="Backup Password"
                value={importPassword}
                onChangeText={setImportPassword}
                secureTextEntry
                placeholder="Enter password"
                error={preview.errors[0] ?? null}
              />
            </>
          ) : preview && !preview.valid ? (
            <View style={[styles.warnBox, { backgroundColor: colors.expenseSoft }]}>
              <AlertTriangle size={16} color={colors.expense} />
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.expense, flex: 1 }]}>
                {preview.errors.join('\n') || 'This file is not a valid Pochette backup.'}
              </Text>
            </View>
          ) : preview?.counts ? (
            <>
              <View style={styles.previewBadges}>
                <Badge label={`Format v${preview.formatVersion ?? 1}`} tone="neutral" />
                <Badge label={preview.encrypted ? 'Encrypted' : 'Plain JSON'} tone={preview.encrypted ? 'accent' : 'warning'} />
              </View>

              <View style={[styles.countsGrid, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <CountCell label="Accounts" value={preview.counts.accounts} />
                {preview.wallet && <CountCell label="Categories" value={preview.counts.categories} />}
                <CountCell label="Transactions" value={preview.counts.transactions} />
                {!preview.wallet && (
                  <>
                    <CountCell label="Budgets" value={preview.counts.budgets} />
                    <CountCell label="Goals" value={preview.counts.savingsGoals} />
                    <CountCell label="Recurring" value={preview.counts.recurringRules} />
                    <CountCell label="Vehicles" value={preview.counts.vehicles} />
                  </>
                )}
              </View>

              {preview.wallet && preview.data && (
                <View style={{ gap: SPACING.sm }}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Balances in this export</Text>
                  {preview.data.accounts.map(account => (
                    <View key={account.id} style={{ flexDirection: 'row', gap: SPACING.sm }}>
                      <Text style={[TYPOGRAPHY.subheadline, { flex: 1, color: colors.textPrimary }]}>{account.name}</Text>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                        {formatMoney(account.currentBalanceMinor, account.currencyCode)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {preview.dateRange?.earliest && preview.dateRange?.latest ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Transaction span: {preview.dateRange.earliest.slice(0, 10)} → {preview.dateRange.latest.slice(0, 10)}
                </Text>
              ) : null}

              {preview.warnings.length > 0 ? (
                <View style={[styles.warnBox, { backgroundColor: colors.warningSoft }]}>
                  <AlertTriangle size={15} color={colors.warning} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.warning, flex: 1 }]}>
                    {preview.warnings.join('\n')}
                  </Text>
                </View>
              ) : null}

              {preview.wallet ? null : <View>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginBottom: 6 }]}>
                  Restore Mode
                </Text>
                <SegmentedControl
                  options={[
                    { value: 'replace', label: 'Replace All' },
                    { value: 'merge', label: 'Merge (Keep Newer)' },
                  ]}
                  value={restoreMode}
                  onChange={setRestoreMode}
                  size="sm"
                />
              </View>}
            </>
          ) : null}
        </View>
      </BottomSheet>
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
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  navSpacer: { width: 44 },
  content: { padding: SPACING.md, paddingBottom: 56, gap: SPACING.sm },
  sectionLabel: { marginTop: SPACING.xs, marginLeft: SPACING.xxs },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardBody: { gap: SPACING.md },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyCol: { flex: 1, gap: 2 },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: SPACING.sm,
    borderRadius: RADII.md,
  },
  sheetFields: { gap: SPACING.md, paddingBottom: SPACING.sm },
  previewBadges: { flexDirection: 'row', gap: 8 },
  countsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
    rowGap: SPACING.sm,
  },
  countCell: {
    width: '33.33%',
    alignItems: 'center',
  },
});
