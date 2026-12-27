import { openScreen } from '@/utils/openScreen';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { ScrollView as GestureHorizontalScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Download,
  FileText,
  Flame,
  Layers,
  Search,
  Store,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import { ChartCard, ScrubLineChart, SpendingDonutChart } from '@/components/charts';
import { IconBadge } from '@/components/ui/Primitives';
import { getElevation, RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { showAlert } from '@/utils/alert';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  formatMonthYearLabel,
  getPreviousMonthYear,
} from '@/services/reports/monthlyReportEngine';
import {
  exportMonthlyReportCsv,
  exportMonthlyReportPdf,
} from '@/services/reports/exportMonthlyReport';
import { formatMoney, formatPercentage } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import type { CategoryBreakdownItem, TimeSeriesPoint } from '@/types/analytics';
import type { TransactionType } from '@/types/domain';

type LedgerTypeFilter = 'all' | 'expense' | 'income' | 'transfer';

function computeMoMDelta(current: number, previous: number | null | undefined): number | null {
  if (previous == null || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export interface MonthlyReportContentProps {
  monthYear: string;
  isMorphPreview?: boolean;
  onBack?: () => void;
}

export function MonthlyReportContent({
  monthYear,
  isMorphPreview = false,
  onBack,
}: MonthlyReportContentProps) {
  const { colors, isDark, accentPreset } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle();
  const handleBack = onBack ?? (() => safeGoBack('/reports'));

  const monthlyReports = useFinanceStore((s) => s.monthlyReports);
  const activeTransactions = useFinanceStore((s) => s.transactions);
  const hideBalances = useFinanceStore((s) => s.settings.hideBalances);
  const markMonthlyReportSeen = useFinanceStore((s) => s.markMonthlyReportSeen);

  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<LedgerTypeFilter>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const report = useMemo(
    () => monthlyReports.find((r) => r.monthYear === monthYear) ?? null,
    [monthlyReports, monthYear],
  );

  const priorReport = useMemo(() => {
    if (!monthYear) return null;
    const prevKey = getPreviousMonthYear(monthYear, 1);
    return monthlyReports.find((r) => r.monthYear === prevKey && !r.isEmpty) ?? null;
  }, [monthlyReports, monthYear]);

  useEffect(() => {
    if (!isMorphPreview && report && !report.isSeen) {
      void markMonthlyReportSeen(report.monthYear);
    }
  }, [isMorphPreview, report, markMonthlyReportSeen]);

  const activeTxIds = useMemo(
    () => new Set(activeTransactions.map((t) => t.id)),
    [activeTransactions],
  );

  const donutItems: CategoryBreakdownItem[] = useMemo(() => {
    if (!report) return [];
    return report.categoryBreakdown.map((item) => ({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      icon: item.icon,
      color: item.color,
      amountMinor: item.amountMinor,
      sharePct: item.sharePct,
      transactionCount: item.transactionCount,
      previousAmountMinor: item.previousAmountMinor,
      deltaPct: item.deltaPct,
      transactionIds: [],
    }));
  }, [report]);

  const dailySeries: TimeSeriesPoint[] = useMemo(() => {
    if (!report) return [];
    return report.dailyTrend.map((d) => ({
      key: d.dateKey,
      label: `Day ${d.dayOfMonth}`,
      valueMinor: d.expenseMinor,
      secondaryMinor: d.incomeMinor,
      dateIso: `${d.dateKey}T00:00:00`,
    }));
  }, [report]);

  const ledgerCategories = useMemo(() => {
    if (!report) return [];
    const map = new Map<string, { id: string; name: string; color: string; icon: string }>();
    for (const c of report.categoryBreakdown) {
      map.set(c.categoryId, { id: c.categoryId, name: c.categoryName, color: c.color, icon: c.icon });
    }
    for (const c of report.incomeCategoryBreakdown) {
      if (!map.has(c.categoryId)) {
        map.set(c.categoryId, { id: c.categoryId, name: c.categoryName, color: c.color, icon: c.icon });
      }
    }
    return Array.from(map.values());
  }, [report]);

  const filteredLedger = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();
    return report.transactionsSnapshot.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (selectedCategoryId && tx.categoryId !== selectedCategoryId) return false;
      if (q) {
        const hay = [
          tx.merchant,
          tx.categoryName ?? '',
          tx.accountName,
          tx.toAccountName ?? '',
          tx.notes ?? '',
          tx.type,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report, searchQuery, typeFilter, selectedCategoryId]);

  const handleExportCsv = async () => {
    if (!report || exporting) return;
    haptics.selection();
    setExporting('csv');
    try {
      const res = await exportMonthlyReportCsv(report);
      if (!res.ok) {
        showAlert('Export Failed', res.error ?? 'Could not export CSV.');
      } else {
        haptics.success();
      }
    } finally {
      setExporting(null);
    }
  };

  const handleExportPdf = async () => {
    if (!report || exporting) return;
    haptics.selection();
    setExporting('pdf');
    try {
      const res = await exportMonthlyReportPdf(report, { isDark, accentPreset });
      if (!res.ok) {
        showAlert('Export Failed', res.error ?? 'Could not export PDF report.');
      } else {
        haptics.success();
      }
    } finally {
      setExporting(null);
    }
  };

  if (!report) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable onPress={handleBack} style={styles.backBtn}>
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Monthly Report</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.centerEmpty}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Report not found</Text>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 4 }]}>
            No archived report exists for {monthYear}.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const monthLabel = formatMonthYearLabel(report.monthYear);
  const cur = report.baseCurrency;
  const fmt = (minor: number, showSign = false) =>
    formatMoney(minor, cur, { showSign, masked: hideBalances });

  const incomeMoM = computeMoMDelta(report.totalIncomeMinor, priorReport?.totalIncomeMinor);
  const expenseMoM = computeMoMDelta(report.totalExpensesMinor, priorReport?.totalExpensesMinor);
  const netMoM = computeMoMDelta(report.netSavingsMinor, priorReport?.netSavingsMinor);
  const burnMoM = computeMoMDelta(report.dailyBurnRateMinor, priorReport?.dailyBurnRateMinor);
  const savingsRateDelta =
    report.savingsRatePct != null && priorReport?.savingsRatePct != null
      ? Math.round((report.savingsRatePct - priorReport.savingsRatePct) * 10) / 10
      : null;

  const renderDeltaBadge = (
    delta: number | null,
    invertColors = false,
    suffix = '% MoM',
  ) => {
    if (delta == null) return null;
    const isPositive = delta >= 0;
    const good = invertColors ? !isPositive : isPositive;
    const color = good ? colors.income : colors.expense;
    const bg = good ? colors.incomeSoft : colors.expenseSoft;
    const IconComp = isPositive ? TrendingUp : TrendingDown;
    return (
      <View style={[styles.deltaPill, { backgroundColor: bg }]}>
        <IconComp size={11} color={color} strokeWidth={2.2} />
        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color, fontWeight: '600', fontSize: 11 }]}>
          {isPositive ? '+' : ''}
          {delta.toFixed(1)}
          {suffix}
        </Text>
      </View>
    );
  };

  const renderTypeBadge = (type: TransactionType) => {
    if (type === 'income') {
      return { color: colors.income, bg: colors.incomeSoft, icon: ArrowDownLeft, label: 'Income' };
    }
    if (type === 'transfer') {
      return { color: colors.transfer, bg: colors.transferSoft, icon: ArrowLeftRight, label: 'Transfer' };
    }
    return { color: colors.expense, bg: colors.expenseSoft, icon: ArrowUpRight, label: 'Expense' };
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Header */}
      {isDesktop ? (
        <ResponsiveHeader
          title={monthLabel}
          subtitle="Full Financial Report"
          onBack={handleBack}
          right={(
            <View style={styles.exportRow}>
              <Pressable
                onPress={handleExportCsv}
                disabled={exporting !== null}
                accessibilityRole="button"
                accessibilityLabel="Export CSV"
                style={({ pressed }) => [
                  styles.exportChip,
                  {
                    backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                    borderColor: colors.border,
                  },
                ]}
              >
                {exporting === 'csv' ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <>
                    <Download size={13} color={colors.textPrimary} strokeWidth={2} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                      CSV
                    </Text>
                  </>
                )}
              </Pressable>
              <Pressable
                onPress={handleExportPdf}
                disabled={exporting !== null}
                accessibilityRole="button"
                accessibilityLabel="Export PDF or Printable Report"
                style={({ pressed }) => [
                  styles.exportChip,
                  {
                    backgroundColor: pressed ? colors.surfacePressed : colors.accentSoft,
                    borderColor: colors.accent,
                  },
                ]}
              >
                {exporting === 'pdf' ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <>
                    <FileText size={13} color={colors.accent} strokeWidth={2} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '700' }]}>
                      PDF
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          )}
        />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <View style={styles.navCenter}>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]} numberOfLines={1}>
              {monthLabel}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
              Full Financial Report
            </Text>
          </View>
          <View style={styles.exportRow}>
            <Pressable
              onPress={handleExportCsv}
              disabled={exporting !== null}
              accessibilityRole="button"
              accessibilityLabel="Export CSV"
              style={({ pressed }) => [
                styles.exportChip,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              {exporting === 'csv' ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <>
                  <Download size={13} color={colors.textPrimary} strokeWidth={2} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                    CSV
                  </Text>
                </>
              )}
            </Pressable>
            <Pressable
              onPress={handleExportPdf}
              disabled={exporting !== null}
              accessibilityRole="button"
              accessibilityLabel="Export monthly report as PDF"
              style={({ pressed }) => [
                styles.exportChip,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.accentSoft,
                  borderColor: colors.accent,
                },
              ]}
            >
              {exporting === 'pdf' ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <>
                  <FileText size={13} color={colors.accent} strokeWidth={2} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '700' }]}>
                    PDF
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {report.isEmpty ? (
          <View
            style={[
              styles.sectionCard,
              { backgroundColor: colors.surface, borderColor: colors.border, alignItems: 'center', paddingVertical: SPACING.xxl },
            ]}
          >
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
              No expenses logged in {monthLabel}
            </Text>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 6, textAlign: 'center' }]}>
              Add or backdate transactions into {monthLabel} and this report will automatically update.
            </Text>
          </View>
        ) : (
          <>
            {/* Executive KPI Cards */}
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Executive Summary
            </Text>
            <View style={styles.kpiGrid}>
              <View style={[styles.kpiCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Total Income</Text>
                <Text style={[TYPOGRAPHY.title2, TABULAR_NUMS, { color: colors.income, marginTop: 4 }]} numberOfLines={1}>
                  {fmt(report.totalIncomeMinor)}
                </Text>
                <View style={styles.kpiDeltaRow}>{renderDeltaBadge(incomeMoM)}</View>
              </View>

              <View style={[styles.kpiCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Total Expenses</Text>
                <Text style={[TYPOGRAPHY.title2, TABULAR_NUMS, { color: colors.expense, marginTop: 4 }]} numberOfLines={1}>
                  {fmt(report.totalExpensesMinor)}
                </Text>
                <View style={styles.kpiDeltaRow}>{renderDeltaBadge(expenseMoM, true)}</View>
              </View>

              <View style={[styles.kpiCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Net Cash Flow</Text>
                <Text
                  style={[
                    TYPOGRAPHY.title2,
                    TABULAR_NUMS,
                    { color: report.netSavingsMinor >= 0 ? colors.income : colors.expense, marginTop: 4 },
                  ]}
                  numberOfLines={1}
                >
                  {fmt(report.netSavingsMinor, true)}
                </Text>
                <View style={styles.kpiDeltaRow}>{renderDeltaBadge(netMoM)}</View>
              </View>

              <View style={[styles.kpiCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Daily Burn Rate</Text>
                <Text style={[TYPOGRAPHY.title2, TABULAR_NUMS, { color: colors.textPrimary, marginTop: 4 }]} numberOfLines={1}>
                  {fmt(report.dailyBurnRateMinor)}
                </Text>
                <View style={styles.kpiDeltaRow}>{renderDeltaBadge(burnMoM, true)}</View>
              </View>

              <View style={[styles.kpiCardWide, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={styles.kpiWideLeft}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Savings Rate</Text>
                  <Text
                    style={[
                      TYPOGRAPHY.title1,
                      TABULAR_NUMS,
                      {
                        color:
                          report.savingsRatePct == null
                            ? colors.textSecondary
                            : report.savingsRatePct >= 0
                              ? colors.income
                              : colors.expense,
                        marginTop: 2,
                      },
                    ]}
                  >
                    {report.savingsRatePct != null ? formatPercentage(report.savingsRatePct, 1) : '—'}
                  </Text>
                </View>
                <View style={styles.kpiWideRight}>
                  {renderDeltaBadge(savingsRateDelta, false, ' pts')}
                  {report.transferCount > 0 && (
                    <View style={[styles.transferPill, { backgroundColor: colors.transferSoft }]}>
                      <ArrowLeftRight size={12} color={colors.transfer} strokeWidth={2} />
                      <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.transfer, fontWeight: '600' }]}>
                        {report.transferCount} transfer{report.transferCount === 1 ? '' : 's'} · {fmt(report.totalTransfersMinor)}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </View>

            {/* Month vs. Previous Month Comparison */}
            {priorReport ? (() => {
              const currentShort = monthLabel.split(' ')[0] ?? monthLabel;
              const priorLabel = formatMonthYearLabel(priorReport.monthYear);
              const priorShort = priorLabel.split(' ')[0] ?? priorLabel;
              const rows = [
                {
                  key: 'income',
                  label: 'Income',
                  current: report.totalIncomeMinor,
                  previous: priorReport.totalIncomeMinor,
                  delta: incomeMoM,
                  color: colors.income,
                  invertColors: false,
                  signed: false,
                },
                {
                  key: 'expenses',
                  label: 'Expenses',
                  current: report.totalExpensesMinor,
                  previous: priorReport.totalExpensesMinor,
                  delta: expenseMoM,
                  color: colors.expense,
                  invertColors: true,
                  signed: false,
                },
                {
                  key: 'net',
                  label: 'Net Savings',
                  current: report.netSavingsMinor,
                  previous: priorReport.netSavingsMinor,
                  delta: netMoM,
                  color: report.netSavingsMinor >= 0 ? colors.accent : colors.expense,
                  invertColors: false,
                  signed: true,
                },
              ];
              const expenseDiff = report.totalExpensesMinor - priorReport.totalExpensesMinor;
              const summaryLine =
                expenseDiff < 0
                  ? `You spent ${fmt(Math.abs(expenseDiff))} less than ${priorShort}.`
                  : expenseDiff > 0
                    ? `You spent ${fmt(expenseDiff)} more than ${priorShort}.`
                    : `Your spending matched ${priorShort}.`;

              return (
                <>
                  <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
                    {currentShort} vs. {priorShort}
                  </Text>
                  <View
                    style={[
                      styles.sectionCard,
                      getElevation(1, isDark),
                      { backgroundColor: colors.surface, borderColor: colors.border, gap: SPACING.md },
                    ]}
                  >
                    <View style={styles.momLegendRow}>
                      <View style={styles.dotLabelRow}>
                        <View style={[styles.dot, { backgroundColor: colors.accent }]} />
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
                          {monthLabel}
                        </Text>
                      </View>
                      <View style={styles.dotLabelRow}>
                        <View style={[styles.dot, { backgroundColor: colors.borderStrong }]} />
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                          {priorLabel}
                        </Text>
                      </View>
                    </View>

                    {rows.map((row, idx) => {
                      const maxMag = Math.max(Math.abs(row.current), Math.abs(row.previous), 1);
                      const curPct = Math.max(4, Math.min(100, (Math.abs(row.current) / maxMag) * 100));
                      const prevPct = Math.max(4, Math.min(100, (Math.abs(row.previous) / maxMag) * 100));
                      const diff = row.current - row.previous;
                      const diffGood = row.invertColors ? diff <= 0 : diff >= 0;

                      return (
                        <View
                          key={row.key}
                          style={[
                            styles.momRowBlock,
                            idx > 0 && {
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: colors.hairline,
                              paddingTop: SPACING.sm,
                            },
                          ]}
                        >
                          <View style={styles.momHeaderRow}>
                            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                              {row.label}
                            </Text>
                            <View style={styles.momDeltaRight}>
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  TABULAR_NUMS,
                                  {
                                    color: diff === 0 ? colors.textTertiary : diffGood ? colors.income : colors.expense,
                                    fontWeight: '600',
                                  },
                                ]}
                              >
                                {diff === 0 ? 'No change' : fmt(diff, true)}
                              </Text>
                              {renderDeltaBadge(row.delta, row.invertColors, '%')}
                            </View>
                          </View>

                          <View style={styles.momBarsStack}>
                            <View style={styles.momBarLine}>
                              <Text style={[TYPOGRAPHY.caption, styles.momBarMonth, { color: colors.textSecondary }]}>
                                {currentShort}
                              </Text>
                              <View style={[styles.momBarTrack, { backgroundColor: colors.surfaceSubtle }]}>
                                <View
                                  style={[
                                    styles.momBarFill,
                                    { width: `${curPct}%`, backgroundColor: row.color },
                                  ]}
                                />
                              </View>
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  TABULAR_NUMS,
                                  styles.momBarVal,
                                  { color: colors.textPrimary, fontWeight: '700' },
                                ]}
                              >
                                {fmt(row.current, row.signed)}
                              </Text>
                            </View>

                            <View style={styles.momBarLine}>
                              <Text style={[TYPOGRAPHY.caption, styles.momBarMonth, { color: colors.textTertiary }]}>
                                {priorShort}
                              </Text>
                              <View style={[styles.momBarTrack, { backgroundColor: colors.surfaceSubtle }]}>
                                <View
                                  style={[
                                    styles.momBarFill,
                                    { width: `${prevPct}%`, backgroundColor: colors.borderStrong },
                                  ]}
                                />
                              </View>
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  TABULAR_NUMS,
                                  styles.momBarVal,
                                  { color: colors.textSecondary },
                                ]}
                              >
                                {fmt(row.previous, row.signed)}
                              </Text>
                            </View>
                          </View>
                        </View>
                      );
                    })}

                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: colors.textSecondary,
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.hairline,
                          paddingTop: SPACING.xs,
                        },
                      ]}
                    >
                      {summaryLine}
                    </Text>
                  </View>
                </>
              );
            })() : null}

            {/* Category Spending Chart + Ranked Table */}
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Category Breakdown
            </Text>
            <ChartCard
              title="All Paid Categories"
              subtitle={`${report.categoryBreakdown.length} expense categor${report.categoryBreakdown.length === 1 ? 'y' : 'ies'} recorded`}
            >
              <SpendingDonutChart
                items={donutItems}
                currencyCode={cur}
                hideBalances={hideBalances}
                selectedCategoryId={selectedCategoryId}
                onSelectCategory={(item) => setSelectedCategoryId(item?.categoryId ?? null)}
              />

              {report.categoryBreakdown.length > 0 && (
                <View style={styles.rankedTable}>
                  {report.categoryBreakdown.map((cat) => {
                    const overBudget =
                      cat.budgetUtilizationPct != null && cat.budgetUtilizationPct > 100;
                    const barPct =
                      cat.budgetUtilizationPct != null
                        ? Math.min(100, cat.budgetUtilizationPct)
                        : Math.min(100, cat.sharePct);
                    return (
                      <Pressable
                        key={cat.categoryId}
                        onPress={() => {
                          haptics.selection();
                          setSelectedCategoryId((prev) =>
                            prev === cat.categoryId ? null : cat.categoryId,
                          );
                        }}
                        style={[
                          styles.rankedRow,
                          {
                            borderTopColor: colors.hairline,
                            backgroundColor:
                              selectedCategoryId === cat.categoryId
                                ? colors.accentSoft
                                : 'transparent',
                          },
                        ]}
                      >
                        <View style={styles.rankedTop}>
                          <View style={styles.rankedLeft}>
                            <IconBadge name={cat.icon} color={cat.color} size={32} />
                            <View style={{ flex: 1 }}>
                              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]} numberOfLines={1}>
                                {cat.categoryName}
                              </Text>
                              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                                {cat.transactionCount} tx · {cat.sharePct.toFixed(1)}% of spend
                                {cat.budgetLimitMinor != null
                                  ? ` · Budget ${fmt(cat.budgetLimitMinor)} (${cat.budgetUtilizationPct?.toFixed(0)}%)`
                                  : ''}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.rankedRight}>
                            <Text style={[TYPOGRAPHY.callout, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}>
                              {fmt(cat.amountMinor)}
                            </Text>
                            {cat.deltaPct != null && (
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  TABULAR_NUMS,
                                  {
                                    color: cat.deltaPct > 0 ? colors.expense : colors.income,
                                    fontSize: 11,
                                  },
                                ]}
                              >
                                {cat.deltaPct > 0 ? '+' : ''}
                                {cat.deltaPct.toFixed(0)}% MoM
                              </Text>
                            )}
                          </View>
                        </View>
                        <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${barPct}%`,
                                backgroundColor: overBudget ? colors.expense : cat.color,
                              },
                            ]}
                          />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </ChartCard>

            {/* Income Sources (if any) */}
            {report.incomeCategoryBreakdown.length > 0 && (
              <View style={[styles.sectionCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border, marginTop: SPACING.md }]}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, marginBottom: SPACING.xs }]}>
                  Income Sources
                </Text>
                {report.incomeCategoryBreakdown.map((inc, idx) => (
                  <View
                    key={inc.categoryId}
                    style={[
                      styles.incomeRow,
                      idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                    ]}
                  >
                    <View style={styles.rankedLeft}>
                      <IconBadge name={inc.icon} color={inc.color} size={30} />
                      <View>
                        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                          {inc.categoryName}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                          {inc.transactionCount} deposit{inc.transactionCount === 1 ? '' : 's'} · {inc.sharePct.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                    <Text style={[TYPOGRAPHY.callout, TABULAR_NUMS, { color: colors.income, fontWeight: '700' }]}>
                      {fmt(inc.amountMinor, true)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* Daily Spending Trend */}
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Daily Spending Trend
            </Text>
            <ChartCard
              title="Day-by-Day Outflow"
              subtitle={`Touch or drag across ${monthLabel} to inspect daily spend`}
            >
              <ScrubLineChart
                data={dailySeries}
                currencyCode={cur}
                lineColor={colors.expense}
                hideBalances={hideBalances}
                height={180}
              />
            </ChartCard>

            {/* Fixed vs. Discretionary Split */}
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Fixed vs. Discretionary
            </Text>
            <View style={[styles.sectionCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.splitBarTrack, { backgroundColor: colors.surfaceSubtle }]}>
                <View
                  style={[
                    styles.splitBarSegment,
                    {
                      flex: Math.max(0.01, report.fixedVsDiscretionary.fixedPct),
                      backgroundColor: colors.accent,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.splitBarSegment,
                    {
                      flex: Math.max(0.01, report.fixedVsDiscretionary.discretionaryPct),
                      backgroundColor: colors.warning,
                    },
                  ]}
                />
              </View>

              <View style={styles.splitLegendRow}>
                <View style={styles.splitCol}>
                  <View style={styles.dotLabelRow}>
                    <View style={[styles.dot, { backgroundColor: colors.accent }]} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Fixed ({report.fixedVsDiscretionary.fixedPct.toFixed(1)}%)
                    </Text>
                  </View>
                  <Text style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: colors.textPrimary, marginTop: 2 }]}>
                    {fmt(report.fixedVsDiscretionary.fixedMinor)}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Recurring & essential bills
                  </Text>
                </View>

                <View style={[styles.splitCol, { alignItems: 'flex-end' }]}>
                  <View style={styles.dotLabelRow}>
                    <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Discretionary ({report.fixedVsDiscretionary.discretionaryPct.toFixed(1)}%)
                    </Text>
                  </View>
                  <Text style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: colors.textPrimary, marginTop: 2 }]}>
                    {fmt(report.fixedVsDiscretionary.discretionaryMinor)}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Flexible lifestyle spend
                  </Text>
                </View>
              </View>
            </View>

            {/* Automated Highlights */}
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Automated Highlights
            </Text>
            <View style={[styles.sectionCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border, gap: SPACING.sm }]}>
              {report.highlights.highestSingleExpense && (
                <View style={styles.highlightRow}>
                  <View style={[styles.hlIcon, { backgroundColor: colors.expenseSoft }]}>
                    <Flame size={16} color={colors.expense} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Highest Single Expense
                    </Text>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {report.highlights.highestSingleExpense.merchant} ·{' '}
                      {fmt(report.highlights.highestSingleExpense.amountMinor)}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {report.highlights.highestSingleExpense.categoryName} ·{' '}
                      {report.highlights.highestSingleExpense.occurredAt.slice(0, 10)}
                    </Text>
                  </View>
                </View>
              )}

              {report.highlights.mostFrequentCategory && (
                <View style={[styles.highlightRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline, paddingTop: SPACING.sm }]}>
                  <View style={[styles.hlIcon, { backgroundColor: colors.accentSoft }]}>
                    <Layers size={16} color={colors.accent} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Most Frequent Category
                    </Text>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {report.highlights.mostFrequentCategory.categoryName} ({report.highlights.mostFrequentCategory.count} transactions)
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Total {fmt(report.highlights.mostFrequentCategory.amountMinor)}
                    </Text>
                  </View>
                </View>
              )}

              {report.highlights.topMerchant && (
                <View style={[styles.highlightRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline, paddingTop: SPACING.sm }]}>
                  <View style={[styles.hlIcon, { backgroundColor: colors.surfaceSubtle }]}>
                    <Store size={16} color={colors.textPrimary} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Top Merchant / Payee
                    </Text>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {report.highlights.topMerchant.merchant} ·{' '}
                      {fmt(report.highlights.topMerchant.amountMinor)}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {report.highlights.topMerchant.transactionCount} visit
                      {report.highlights.topMerchant.transactionCount === 1 ? '' : 's'}
                    </Text>
                  </View>
                </View>
              )}

              {report.highlights.overAverageCategories.map((alert) => (
                <View
                  key={alert.categoryId}
                  style={[
                    styles.alertBox,
                    { backgroundColor: colors.warningSoft, borderColor: colors.warning },
                  ]}
                >
                  <AlertTriangle size={16} color={colors.warning} strokeWidth={2} />
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {alert.categoryName} +{alert.exceedPct.toFixed(0)}% above 3-month avg
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {fmt(alert.currentMinor)} this month vs. {fmt(alert.threeMonthAvgMinor)} avg
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            {/* Interactive Month Ledger */}
            <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
              Month Transactions ({filteredLedger.length} of {report.transactionsSnapshot.length})
            </Text>
            <View style={[styles.sectionCard, getElevation(1, isDark), { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {/* Search bar */}
              <View style={[styles.searchBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
                <Search size={16} color={colors.textTertiary} strokeWidth={2} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search merchant, category, account..."
                  placeholderTextColor={colors.textTertiary}
                  style={[styles.searchInput, { color: colors.textPrimary }]}
                />
                {searchQuery.length > 0 && (
                  <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                    <X size={15} color={colors.textTertiary} />
                  </Pressable>
                )}
              </View>

              {/* Type Filter Chips */}
              <GestureHorizontalScrollView
                horizontal
                nestedScrollEnabled
                directionalLockEnabled
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'expense', label: 'Expenses' },
                    { key: 'income', label: 'Income' },
                    { key: 'transfer', label: 'Transfers' },
                  ] as const
                ).map((opt) => {
                  const selected = typeFilter === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => {
                        haptics.selection();
                        setTypeFilter(opt.key);
                      }}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: selected ? colors.accent : colors.surfaceSubtle,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          {
                            color: selected ? colors.onAccent : colors.textPrimary,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </GestureHorizontalScrollView>

              {/* Category Filter Chips */}
              {ledgerCategories.length > 0 && (
                <GestureHorizontalScrollView
                  horizontal
                  nestedScrollEnabled
                  directionalLockEnabled
                  keyboardShouldPersistTaps="handled"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipRow}
                >
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      setSelectedCategoryId(null);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="All categories"
                    accessibilityState={{ selected: selectedCategoryId === null }}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor:
                          selectedCategoryId === null ? colors.accent : colors.surfaceSubtle,
                        borderColor:
                          selectedCategoryId === null ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color:
                            selectedCategoryId === null ? colors.onAccent : colors.textSecondary,
                          fontWeight: selectedCategoryId === null ? '700' : '500',
                        },
                      ]}
                    >
                      All
                    </Text>
                  </Pressable>
                  {ledgerCategories.map((cat) => {
                    const selected = selectedCategoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => {
                          haptics.selection();
                          setSelectedCategoryId(selected ? null : cat.id);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={cat.name}
                        accessibilityState={{ selected }}
                        style={[
                          styles.categoryIconChip,
                          {
                            backgroundColor: selected ? colors.accent : colors.surfaceSubtle,
                            borderColor: selected ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <AppIcon name={cat.icon} size={16} color={selected ? colors.onAccent : cat.color} />
                      </Pressable>
                    );
                  })}
                </GestureHorizontalScrollView>
              )}

              {/* Transactions list */}
              <View style={styles.ledgerList}>
                {filteredLedger.length === 0 ? (
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textTertiary, textAlign: 'center', paddingVertical: SPACING.lg }]}>
                    No transactions match your filter.
                  </Text>
                ) : (
                  filteredLedger.map((tx, idx) => {
                    const badge = renderTypeBadge(tx.type);
                    const BadgeIcon = badge.icon;
                    const canInspect = activeTxIds.has(tx.id);
                    const signedMinor =
                      tx.type === 'expense'
                        ? -tx.amountMinor
                        : tx.type === 'adjustment'
                          ? (tx.adjustmentSign ?? 1) * tx.amountMinor
                          : tx.amountMinor;

                    return (
                      <Pressable
                        key={tx.id}
                        onPress={() => {
                          if (!canInspect) return;
                          haptics.selection();
                          openScreen(`/transaction/${tx.id}` as never);
                        }}
                        style={({ pressed }) => [
                          styles.ledgerRow,
                          idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                          pressed && canInspect && { backgroundColor: colors.surfacePressed },
                        ]}
                      >
                        {tx.categoryIcon && tx.categoryColor ? (
                          <IconBadge name={tx.categoryIcon} color={tx.categoryColor} size={34} />
                        ) : (
                          <View style={[styles.typeIconBox, { backgroundColor: badge.bg }]}>
                            <BadgeIcon size={16} color={badge.color} strokeWidth={2} />
                          </View>
                        )}
                        <View style={styles.ledgerCopy}>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]} numberOfLines={1}>
                            {tx.merchant || tx.categoryName || badge.label}
                          </Text>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                            {tx.occurredAt.slice(0, 10)} ·{' '}
                            {tx.type === 'transfer' && tx.toAccountName
                              ? `${tx.accountName} → ${tx.toAccountName}`
                              : `${tx.categoryName ?? badge.label} · ${tx.accountName}`}
                          </Text>
                        </View>
                        <Text
                          style={[
                            TYPOGRAPHY.callout,
                            TABULAR_NUMS,
                            { color: badge.color, fontWeight: '700' },
                          ]}
                        >
                          {formatMoney(signedMinor, tx.currencyCode, {
                            showSign: tx.type === 'income' || tx.type === 'adjustment',
                            masked: hideBalances,
                          })}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>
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
    height: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navCenter: {
    flex: 1,
    alignItems: 'center',
  },
  exportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exportChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: 64,
  },
  centerEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  sectionLabel: {
    marginTop: SPACING.lg,
    marginBottom: SPACING.xs,
    marginLeft: SPACING.xxs,
  },
  sectionCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  kpiCard: {
    width: '48.5%',
    flexGrow: 1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
  },
  kpiCardWide: {
    width: '100%',
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  kpiWideLeft: {},
  kpiWideRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  kpiDeltaRow: {
    marginTop: 6,
    minHeight: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  deltaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  transferPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  rankedTable: {
    marginTop: SPACING.md,
  },
  rankedRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: RADII.sm,
    gap: 6,
  },
  rankedTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  rankedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  rankedRight: {
    alignItems: 'flex-end',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  incomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: SPACING.sm,
  },
  splitBarTrack: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    gap: 2,
  },
  splitBarSegment: {
    height: '100%',
    borderRadius: 4,
  },
  splitLegendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    gap: SPACING.md,
  },
  splitCol: {
    flex: 1,
  },
  dotLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  hlIcon: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingTop: SPACING.sm,
    paddingBottom: 2,
    paddingRight: SPACING.sm,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    minHeight: 34,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  categoryIconChip: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  ledgerList: {
    marginTop: SPACING.sm,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 10,
  },
  typeIconBox: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ledgerCopy: {
    flex: 1,
    gap: 2,
  },
  momLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  momRowBlock: {
    gap: 8,
  },
  momHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  momDeltaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  momBarsStack: {
    gap: 6,
  },
  momBarLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  momBarMonth: {
    width: 34,
  },
  momBarTrack: {
    flex: 1,
    height: 7,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  momBarFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  momBarVal: {
    minWidth: 76,
    textAlign: 'right',
  },
});
