import { openScreen } from '@/utils/openScreen';
import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  ChevronRight,
  FileBarChart2,
  Lock,
  Sparkles,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Button, CloudPullToRefresh } from '@/components/ui';
import { useEntitlements } from '@/membership/access';
import { getElevation, RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { formatMonthYearLabel } from '@/services/reports/monthlyReportEngine';
import { formatMoney, formatPercentage } from '@/utils/money';
import { haptics } from '@/utils/haptics';

export default function MonthlyReportsArchiveScreen() {
  const { colors, isDark } = useTheme();
  const { isDesktop } = useResponsive();
  const { canUseReportsAndExport } = useEntitlements();
  const desktopContentStyle = useDesktopContentStyle();
  const router = useRouter();
  const monthlyReports = useFinanceStore((s) => s.monthlyReports);
  const hideBalances = useFinanceStore((s) => s.settings.hideBalances);
  const syncMonthlyReports = useFinanceStore((s) => s.syncMonthlyReports);
  const triggerPreviewMonthlyReportPopup = useFinanceStore(
    (s) => s.triggerPreviewMonthlyReportPopup,
  );

  useEffect(() => {
    void syncMonthlyReports();
  }, [syncMonthlyReports]);

  const latestNonEmpty = monthlyReports.find((r) => !r.isEmpty) ?? null;

  const handleOpenReport = (monthYear: string) => {
    haptics.selection();
    openScreen(`/reports/${monthYear}` as never);
  };

  const handlePreviewPopup = () => {
    if (!latestNonEmpty) return;
    haptics.medium();
    triggerPreviewMonthlyReportPopup(latestNonEmpty.monthYear);
    if (router.canDismiss()) {
      router.dismissTo('/(tabs)' as never);
    } else {
      router.navigate('/(tabs)' as never);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader
          title="Monthly Reports"
          hideBackOnDesktop
          right={latestNonEmpty ? (
            <Pressable
              onPress={handlePreviewPopup}
              accessibilityRole="button"
              accessibilityLabel="Preview end-of-month pop-up"
              style={({ pressed }) => [
                styles.previewBtn,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.accentSoft,
                },
              ]}
            >
              <Sparkles size={14} color={colors.accent} strokeWidth={2} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                Preview
              </Text>
            </Pressable>
          ) : undefined}
        />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={() => safeGoBack('/(tabs)')}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Monthly Reports</Text>
          <View style={styles.navRight}>
            {latestNonEmpty ? (
              <Pressable
                onPress={handlePreviewPopup}
                accessibilityRole="button"
                accessibilityLabel="Preview end-of-month pop-up"
                style={({ pressed }) => [
                  styles.previewBtn,
                  {
                    backgroundColor: pressed ? colors.surfacePressed : colors.accentSoft,
                  },
                ]}
              >
                <Sparkles size={14} color={colors.accent} strokeWidth={2} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                  Preview
                </Text>
              </Pressable>
            ) : (
              <View style={styles.navSpacer} />
            )}
          </View>
        </View>
      )}

      <CloudPullToRefresh>
        {({ scrollProps }) => (
          <ScrollView
            contentContainerStyle={[styles.content, desktopContentStyle]}
            showsVerticalScrollIndicator={false}
            {...scrollProps}
          >
        <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginBottom: SPACING.md }]}>
          Archived month-end summaries are automatically generated and stay updated if you edit or backdate any transaction.
        </Text>

        {!canUseReportsAndExport ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border, gap: SPACING.sm },
            ]}
          >
            <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
              <Lock size={22} color={colors.accent} strokeWidth={1.9} />
            </View>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, textAlign: 'center' }]}>
              Monthly Reports are included in Plus
            </Text>
            <Text
              style={[
                TYPOGRAPHY.subheadline,
                { color: colors.textSecondary, textAlign: 'center', maxWidth: 340 },
              ]}
            >
              Unlock monthly financial reports, CSV spreadsheet exports, receipt scanning, cloud sync, and unlimited wallets with Pochette Plus.
            </Text>
            <Button
              title="View Plus"
              size="md"
              onPress={() => openScreen('/settings/membership?plan=plus')}
              style={{ marginTop: SPACING.xs }}
            />
          </View>
        ) : monthlyReports.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceSubtle }]}>
              <FileBarChart2 size={24} color={colors.textTertiary} strokeWidth={1.8} />
            </View>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, marginTop: SPACING.sm }]}>
              No Monthly Reports Yet
            </Text>
            <Text
              style={[
                TYPOGRAPHY.subheadline,
                { color: colors.textSecondary, textAlign: 'center', marginTop: 4 },
              ]}
            >
              Your first report will automatically appear at the close of the month.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {monthlyReports.map((report) => {
              const monthLabel = formatMonthYearLabel(report.monthYear);
              const isNew = !report.isSeen && !report.isEmpty;
              const netColor =
                report.netSavingsMinor >= 0 ? colors.income : colors.expense;

              return (
                <Pressable
                  key={report.id}
                  onPress={() => handleOpenReport(report.monthYear)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${monthLabel} report`}
                  style={({ pressed }) => [
                    styles.reportCard,
                    getElevation(1, isDark),
                    {
                      backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                      borderColor: isNew ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <View style={styles.cardHeader}>
                    <View style={styles.monthTitleRow}>
                      <View
                        style={[
                          styles.monthIcon,
                          { backgroundColor: isNew ? colors.accentSoft : colors.surfaceSubtle },
                        ]}
                      >
                        <Calendar
                          size={16}
                          color={isNew ? colors.accent : colors.textSecondary}
                          strokeWidth={1.9}
                        />
                      </View>
                      <View style={styles.monthCopy}>
                        <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                          {monthLabel}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 1 }]}>
                          {report.isEmpty
                            ? '0 transactions'
                            : `${report.transactionCount} transaction${report.transactionCount === 1 ? '' : 's'}${
                                report.savingsRatePct != null
                                  ? ` · ${formatPercentage(report.savingsRatePct, 0)} saved`
                                  : ''
                              }`}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.headerRight}>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: isNew ? colors.accentSoft : colors.surfaceSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            TYPOGRAPHY.caption,
                            {
                              color: isNew ? colors.accent : colors.textTertiary,
                              fontWeight: '700',
                            },
                          ]}
                        >
                          {isNew ? 'New' : 'Viewed'}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.8} />
                    </View>
                  </View>

                  {report.isEmpty ? (
                    <View
                      style={[
                        styles.emptyMonthNote,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.hairline },
                      ]}
                    >
                      <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                        No expenses logged in {monthLabel}
                      </Text>
                    </View>
                  ) : (
                    <>
                      <View
                        style={[
                          styles.snapshotRow,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.hairline },
                        ]}
                      >
                        <View style={styles.snapshotCol}>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            Income
                          </Text>
                          <Text
                            style={[
                              TYPOGRAPHY.callout,
                              TABULAR_NUMS,
                              { color: colors.income, fontWeight: '600', marginTop: 2 },
                            ]}
                            numberOfLines={1}
                          >
                            {formatMoney(report.totalIncomeMinor, report.baseCurrency, {
                              masked: hideBalances,
                            })}
                          </Text>
                        </View>

                        <View style={[styles.colDivider, { backgroundColor: colors.hairline }]} />

                        <View style={styles.snapshotCol}>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            Expenses
                          </Text>
                          <Text
                            style={[
                              TYPOGRAPHY.callout,
                              TABULAR_NUMS,
                              { color: colors.expense, fontWeight: '600', marginTop: 2 },
                            ]}
                            numberOfLines={1}
                          >
                            {formatMoney(report.totalExpensesMinor, report.baseCurrency, {
                              masked: hideBalances,
                            })}
                          </Text>
                        </View>

                        <View style={[styles.colDivider, { backgroundColor: colors.hairline }]} />

                        <View style={styles.snapshotCol}>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            Net Flow
                          </Text>
                          <Text
                            style={[
                              TYPOGRAPHY.callout,
                              TABULAR_NUMS,
                              { color: netColor, fontWeight: '700', marginTop: 2 },
                            ]}
                            numberOfLines={1}
                          >
                            {formatMoney(report.netSavingsMinor, report.baseCurrency, {
                              showSign: true,
                              masked: hideBalances,
                            })}
                          </Text>
                        </View>
                      </View>

                      {report.transferCount > 0 && (
                        <View style={styles.transferMeta}>
                          <ArrowLeftRight size={13} color={colors.transfer} strokeWidth={1.9} />
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            {report.transferCount} transfer{report.transferCount === 1 ? '' : 's'} ·{' '}
                            {formatMoney(report.totalTransfersMinor, report.baseCurrency, {
                              masked: hideBalances,
                            })}
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
          </ScrollView>
        )}
      </CloudPullToRefresh>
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
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navRight: {
    minWidth: 44,
    alignItems: 'flex-end',
    paddingRight: SPACING.xs,
  },
  navSpacer: { width: 44 },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: 56,
  },
  list: {
    gap: SPACING.sm,
  },
  emptyCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.xl,
    alignItems: 'center',
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  monthTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  monthIcon: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCopy: {
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  emptyMonthNote: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
  },
  snapshotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: SPACING.xs,
  },
  snapshotCol: {
    flex: 1,
    paddingHorizontal: SPACING.xs,
  },
  colDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  transferMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
});
