import { openScreen } from '@/utils/openScreen';
import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Lightbulb,
  PiggyBank,
  Repeat,
  RotateCcw,
  Target,
  TrendingUp,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Card, EmptyState } from '@/components/ui';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import type { FinanceAnalyticsBundle, FinancialInsight } from '@/types/analytics';
import { formatMoney, formatPercentage } from '@/utils/money';
import { haptics } from '@/utils/haptics';

type FindingFilter = 'all' | 'facts' | 'attention' | 'guidance';
type TrimPct = 10 | 20 | 30;

export interface FindingsViewProps {
  bundle: FinanceAnalyticsBundle;
  baseCurrency: string;
  masked: boolean;
  onInspectInsight: (insight: FinancialInsight) => void;
  onJumpToTab: (tab: 'overview' | 'trends' | 'breakdown') => void;
}

function computeHealthScore(bundle: FinanceAnalyticsBundle): {
  score: number;
  label: string;
  tone: 'income' | 'accent' | 'warning' | 'expense';
  budgetsHealthy: number;
  budgetsTotal: number;
} {
  const { summary, budgetStatuses } = bundle;
  let score = 68;

  if (summary.savingsRatePct !== null) {
    if (summary.savingsRatePct >= 25) score += 22;
    else if (summary.savingsRatePct >= 15) score += 15;
    else if (summary.savingsRatePct >= 5) score += 8;
    else if (summary.savingsRatePct < 0) score -= 22;
  }

  const budgetsTotal = budgetStatuses.length;
  const budgetsHealthy = budgetStatuses.filter((b) => b.health === 'healthy').length;
  const exceededCount = budgetStatuses.filter((b) => b.health === 'exceeded').length;
  if (budgetsTotal > 0) {
    score += Math.round((budgetsHealthy / budgetsTotal) * 12);
    score -= exceededCount * 10;
  }

  if (summary.expenseDeltaPct !== null) {
    if (summary.expenseDeltaPct <= -8) score += 6;
    else if (summary.expenseDeltaPct >= 20) score -= 10;
  }

  const clamped = Math.max(15, Math.min(100, Math.round(score)));
  if (clamped >= 80) return { score: clamped, label: 'Strong Momentum', tone: 'income', budgetsHealthy, budgetsTotal };
  if (clamped >= 62) return { score: clamped, label: 'Steady Pace', tone: 'accent', budgetsHealthy, budgetsTotal };
  if (clamped >= 42) return { score: clamped, label: 'Watch Closely', tone: 'warning', budgetsHealthy, budgetsTotal };
  return { score: clamped, label: 'Needs Attention', tone: 'expense', budgetsHealthy, budgetsTotal };
}

function resolveAction(insight: FinancialInsight): {
  label: string;
  route?: string;
  inspect?: boolean;
} | null {
  const txCount = insight.relatedTransactionIds?.length ?? 0;
  if (txCount > 0) {
    return {
      label: `Inspect ${txCount} ${txCount === 1 ? 'entry' : 'entries'}`,
      inspect: true,
    };
  }
  const haystack = `${insight.title} ${insight.body}`.toLowerCase();
  if (haystack.includes('budget')) return { label: 'Open Budgets', route: '/budgets' };
  if (haystack.includes('subscription') || haystack.includes('recurring')) {
    return { label: 'Review Subscriptions', route: '/recurring' };
  }
  if (haystack.includes('goal') || haystack.includes('saving')) {
    return { label: 'View Goals', route: '/goals' };
  }
  return null;
}

export function FindingsView({
  bundle,
  baseCurrency,
  masked,
  onInspectInsight,
  onJumpToTab,
}: FindingsViewProps) {
  const { colors, isDark } = useTheme();
  const { isWideLayout } = useResponsive();
  const [filter, setFilter] = useState<FindingFilter>('all');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [trimPct, setTrimPct] = useState<TrimPct>(10);

  // Refined warm amber-ochre shade for Findings attention states (replaces harsh yellow)
  const warmAmber = isDark ? '#E89B4C' : '#C26A1B';
  const warmAmberSoft = isDark ? 'rgba(232, 155, 76, 0.14)' : 'rgba(194, 106, 27, 0.11)';

  const health = useMemo(() => computeHealthScore(bundle), [bundle]);

  const activeInsights = useMemo(
    () => bundle.insights.filter((i) => !dismissedIds.includes(i.id)),
    [bundle.insights, dismissedIds],
  );

  const counts = useMemo(() => {
    let facts = 0;
    let attention = 0;
    let guidance = 0;
    for (const item of activeInsights) {
      if (item.kind === 'fact') facts += 1;
      if (item.severity === 'warning') attention += 1;
      if (item.kind === 'projection' || item.kind === 'suggestion') guidance += 1;
    }
    return { all: activeInsights.length, facts, attention, guidance };
  }, [activeInsights]);

  const visibleInsights = useMemo(() => {
    if (filter === 'facts') return activeInsights.filter((i) => i.kind === 'fact');
    if (filter === 'attention') return activeInsights.filter((i) => i.severity === 'warning');
    if (filter === 'guidance') {
      return activeInsights.filter((i) => i.kind === 'projection' || i.kind === 'suggestion');
    }
    return activeInsights;
  }, [activeInsights, filter]);

  const factInsights = useMemo(
    () => visibleInsights.filter((i) => i.kind === 'fact'),
    [visibleInsights],
  );
  const guidanceInsights = useMemo(
    () => visibleInsights.filter((i) => i.kind !== 'fact'),
    [visibleInsights],
  );

  const topDiscretionaryMinor = bundle.recurringVsOneTime.oneTimeMinor > 0
    ? bundle.recurringVsOneTime.oneTimeMinor
    : bundle.summary.expenseMinor;

  const monthlySavedGain = Math.round(topDiscretionaryMinor * (trimPct / 100));
  const yearlySavedGain = monthlySavedGain * 12;
  const projectedSavingsRate =
    bundle.summary.incomeMinor > 0
      ? ((bundle.summary.netSavingsMinor + monthlySavedGain) / bundle.summary.incomeMinor) * 100
      : null;

  const ringColor =
    health.tone === 'income'
      ? colors.income
      : health.tone === 'warning'
        ? warmAmber
        : health.tone === 'expense'
          ? colors.expense
          : colors.accent;

  const ringSize = 78;
  const strokeW = 7;
  const r = (ringSize - strokeW) / 2;
  const circumference = 2 * Math.PI * r;
  const strokeDashoffset = circumference * (1 - health.score / 100);

  const getToneStyle = (insight: FinancialInsight) => {
    if (insight.severity === 'warning') {
      return { color: warmAmber, soft: warmAmberSoft, Icon: AlertTriangle };
    }
    if (insight.severity === 'positive') {
      return { color: colors.income, soft: colors.incomeSoft, Icon: CheckCircle2 };
    }
    if (insight.kind === 'projection') {
      return { color: colors.accent, soft: colors.accentSoft, Icon: TrendingUp };
    }
    return { color: colors.textSecondary, soft: colors.surfaceSubtle, Icon: Lightbulb };
  };

  const getKindLabel = (insight: FinancialInsight) =>
    insight.kind === 'fact' ? 'FACT' : insight.kind === 'projection' ? 'PACE' : 'ACTION';

  const hasData = bundle.summary.incomeMinor > 0 || bundle.summary.expenseMinor > 0;

  return (
    <View style={styles.root}>
      {/* 1 & 2. Financial Pulse + Savings Simulator side-by-side on wide screens */}
      {hasData || topDiscretionaryMinor > 0 ? (
        <View style={isWideLayout ? styles.wideHeroRow : styles.singleStack}>
          {hasData ? (
            <View style={isWideLayout ? styles.wideHeroCol : undefined}>
              <Card elevated style={[styles.pulseCard, isWideLayout && styles.stretchCard]}>
          <View style={styles.pulseTop}>
            <View style={styles.ringWrap}>
              <Svg width={ringSize} height={ringSize}>
                <Circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={r}
                  stroke={colors.hairline}
                  strokeWidth={strokeW}
                  fill="none"
                />
                <Circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={r}
                  stroke={ringColor}
                  strokeWidth={strokeW}
                  strokeLinecap="round"
                  strokeDasharray={`${circumference} ${circumference}`}
                  strokeDashoffset={strokeDashoffset}
                  transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                  fill="none"
                />
              </Svg>
              <View style={styles.ringCenter}>
                <Text style={[styles.ringScore, TABULAR_NUMS, { color: colors.textPrimary }]}>
                  {health.score}
                </Text>
                <Text style={[styles.ringSub, { color: colors.textTertiary }]}>/100</Text>
              </View>
            </View>

            <View style={styles.pulseCopy}>
              <Text style={[TYPOGRAPHY.eyebrow, { color: ringColor, letterSpacing: 0.8 }]}>
                FINANCIAL PULSE
              </Text>
              <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary, fontWeight: '700' }]}>
                {health.label}
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 17 }]}>
                Based on your savings rate, spending pace, and active budget health.
              </Text>
            </View>
          </View>

          {/* 3 Interactive Quick-Jump Pillars */}
          <View style={styles.pillarRow}>
            <Pressable
              onPress={() => {
                haptics.selection();
                onJumpToTab('trends');
              }}
              style={[styles.pillarTile, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
            >
              <PiggyBank size={14} color={colors.income} strokeWidth={2} />
              <Text style={[styles.pillarVal, TABULAR_NUMS, { color: colors.textPrimary }]}>
                {masked
                  ? '••%'
                  : bundle.summary.savingsRatePct !== null
                    ? formatPercentage(bundle.summary.savingsRatePct, 0)
                    : '—'}
              </Text>
              <Text style={[styles.pillarLbl, { color: colors.textTertiary }]}>Saved</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                openScreen('/budgets');
              }}
              style={[styles.pillarTile, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
            >
              <Target size={14} color={colors.accent} strokeWidth={2} />
              <Text style={[styles.pillarVal, TABULAR_NUMS, { color: colors.textPrimary }]}>
                {health.budgetsTotal > 0 ? `${health.budgetsHealthy}/${health.budgetsTotal}` : 'Set'}
              </Text>
              <Text style={[styles.pillarLbl, { color: colors.textTertiary }]}>Budgets</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                openScreen('/recurring');
              }}
              style={[styles.pillarTile, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
            >
              <Repeat size={14} color={colors.transfer} strokeWidth={2} />
              <Text style={[styles.pillarVal, TABULAR_NUMS, { color: colors.textPrimary }]} numberOfLines={1}>
                {formatMoney(bundle.recurringVsOneTime.recurringMinor, baseCurrency, {
                  compact: true,
                  masked,
                })}
              </Text>
              <Text style={[styles.pillarLbl, { color: colors.textTertiary }]}>Fixed</Text>
            </Pressable>
          </View>
              </Card>
            </View>
          ) : null}

          {/* 2. Interactive What-If Savings Simulator */}
          {topDiscretionaryMinor > 0 ? (
            <View style={isWideLayout ? styles.wideHeroCol : undefined}>
              <Card style={[styles.simCard, isWideLayout && styles.stretchCard]}>
          <View style={styles.simHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, letterSpacing: 0.7 }]}>
                SAVINGS SIMULATOR
              </Text>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, fontWeight: '700', marginTop: 2 }]}>
                What if you trim discretionary spend?
              </Text>
            </View>
          </View>

          <View style={styles.simPresets}>
            {([10, 20, 30] as const).map((pct) => {
              const active = trimPct === pct;
              return (
                <Pressable
                  key={pct}
                  onPress={() => {
                    haptics.selection();
                    setTrimPct(pct);
                  }}
                  style={[
                    styles.simPill,
                    {
                      backgroundColor: active ? colors.textPrimary : colors.surfaceSubtle,
                      borderColor: active ? colors.textPrimary : colors.border,
                    },
                  ]}
                >
                  <SelectionLabel
                    selected={active}
                    style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '500' }]}
                    selectedStyle={{ color: colors.textInverse, fontWeight: '700' }}
                  >
                    −{pct}%
                  </SelectionLabel>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.simResultBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <View style={styles.simStat}>
              <Text style={[styles.simStatLbl, { color: colors.textTertiary }]}>Extra / month</Text>
              <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: colors.income, fontWeight: '700' }]}>
                +{formatMoney(monthlySavedGain, baseCurrency, { compact: true, masked })}
              </Text>
            </View>
            <View style={[styles.simDivider, { backgroundColor: colors.border }]} />
            <View style={styles.simStat}>
              <Text style={[styles.simStatLbl, { color: colors.textTertiary }]}>Extra / year</Text>
              <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}>
                +{formatMoney(yearlySavedGain, baseCurrency, { compact: true, masked })}
              </Text>
            </View>
            {projectedSavingsRate !== null ? (
              <>
                <View style={[styles.simDivider, { backgroundColor: colors.border }]} />
                <View style={styles.simStat}>
                  <Text style={[styles.simStatLbl, { color: colors.textTertiary }]}>New rate</Text>
                  <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: colors.accent, fontWeight: '700' }]}>
                    {masked ? '••%' : formatPercentage(projectedSavingsRate, 0)}
                  </Text>
                </View>
              </>
            ) : null}
          </View>
              </Card>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 3. Actionable Findings Feed */}
      {bundle.insights.length === 0 ? (
        <Card>
          <EmptyState
            icon="trending-up"
            title="Building Your Findings"
            description="Record a few transactions to unlock real-data findings, budget alerts, and savings projections."
          />
        </Card>
      ) : (
        <View style={styles.feedWrap}>
          <View style={styles.feedHeader}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, letterSpacing: 0.8 }]}>
              ACTIONABLE FINDINGS
            </Text>
            {dismissedIds.length > 0 ? (
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setDismissedIds([]);
                }}
                hitSlop={8}
                style={styles.restoreBtn}
              >
                <RotateCcw size={12} color={colors.accent} strokeWidth={2.2} />
                <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                  Restore ({dismissedIds.length})
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.filterRow, isWideLayout && styles.filterRowWide]}
            style={isWideLayout ? { flexGrow: 0 } : { flexGrow: 0, marginHorizontal: -SPACING.md }}
          >
            {(
              [
                { key: 'all', label: `All (${counts.all})` },
                ...(counts.facts > 0 ? [{ key: 'facts', label: `Facts (${counts.facts})` }] : []),
                ...(counts.attention > 0 ? [{ key: 'attention', label: `Attention (${counts.attention})` }] : []),
                ...(counts.guidance > 0 ? [{ key: 'guidance', label: `Pace & Ideas (${counts.guidance})` }] : []),
              ] as { key: FindingFilter; label: string }[]
            ).map((pill) => {
              const active = filter === pill.key;
              return (
                <Pressable
                  key={pill.key}
                  onPress={() => {
                    haptics.selection();
                    setFilter(pill.key);
                  }}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? colors.textPrimary : colors.surface,
                      borderColor: active ? colors.textPrimary : colors.border,
                    },
                  ]}
                >
                  <SelectionLabel
                    selected={active}
                    style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '500' }]}
                    selectedStyle={{ color: colors.textInverse, fontWeight: '600' }}
                  >
                    {pill.label}
                  </SelectionLabel>
                </Pressable>
              );
            })}
          </ScrollView>

          {visibleInsights.length === 0 ? (
            <Card>
              <EmptyState
                icon="check"
                title="All caught up"
                description="You’ve reviewed all findings in this filter."
              />
            </Card>
          ) : (
            <View style={{ gap: SPACING.md }}>
              {/* Designed Key Fact Cards (2-column grid) */}
              {factInsights.length > 0 ? (
                <View style={styles.subGroup}>
                  <Text style={[TYPOGRAPHY.eyebrow, styles.subGroupLabel, { color: colors.textTertiary }]}>
                    KEY FACTS
                  </Text>
                  <View style={styles.factGrid}>
                    {factInsights.map((fact) => {
                      const tone = getToneStyle(fact);
                      const Icon = tone.Icon;
                      const action = resolveAction(fact);
                      const isWide = factInsights.length === 1;

                      return (
                        <Pressable
                          key={fact.id}
                          onPress={() => {
                            if (!action) return;
                            haptics.selection();
                            if (action.inspect) onInspectInsight(fact);
                            else if (action.route) openScreen(action.route as never);
                          }}
                          style={({ pressed }) => [
                            styles.factCard,
                            isWide && styles.factCardWide,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              opacity: pressed && action ? 0.85 : 1,
                            },
                          ]}
                        >
                          <View style={styles.factCardTop}>
                            <View style={[styles.factIconBox, { backgroundColor: tone.soft }]}>
                              <Icon size={14} color={tone.color} strokeWidth={2.1} />
                            </View>
                            <Pressable
                              onPress={() => {
                                haptics.light();
                                setDismissedIds((prev) => [...prev, fact.id]);
                              }}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel="Dismiss fact"
                              style={[styles.checkBtn, { backgroundColor: colors.surfaceSubtle }]}
                            >
                              <Check size={12} color={colors.textTertiary} strokeWidth={2.4} />
                            </Pressable>
                          </View>

                          {fact.metricLabel ? (
                            <Text
                              style={[styles.factMetric, TABULAR_NUMS, { color: tone.color }]}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.75}
                            >
                              {fact.metricLabel}
                            </Text>
                          ) : null}

                          <Text
                            style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}
                            numberOfLines={2}
                          >
                            {fact.title}
                          </Text>

                          <Text
                            style={[styles.factBody, { color: colors.textSecondary }]}
                            numberOfLines={3}
                          >
                            {fact.body}
                          </Text>

                          {action ? (
                            <View style={styles.factFoot}>
                              <Text style={[styles.factFootText, { color: colors.accent }]} numberOfLines={1}>
                                {action.label}
                              </Text>
                              <ChevronRight size={12} color={colors.accent} strokeWidth={2.3} />
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* Pace & Recommendations (Clean Single Grouped Card) */}
              {guidanceInsights.length > 0 ? (
                <View style={styles.subGroup}>
                  <Text style={[TYPOGRAPHY.eyebrow, styles.subGroupLabel, { color: colors.textTertiary }]}>
                    PACE & RECOMMENDATIONS
                  </Text>
                  <Card padding="none" style={{ overflow: 'hidden' }}>
                    {guidanceInsights.map((insight, idx) => {
                      const tone = getToneStyle(insight);
                      const Icon = tone.Icon;
                      const action = resolveAction(insight);

                      return (
                        <React.Fragment key={insight.id}>
                          <View style={styles.guidanceRow}>
                            <View style={[styles.guidanceIcon, { backgroundColor: tone.soft }]}>
                              <Icon size={15} color={tone.color} strokeWidth={2} />
                            </View>

                            <View style={styles.guidanceBodyCol}>
                              <View style={styles.findingTop}>
                                <Text
                                  style={[TYPOGRAPHY.eyebrow, { color: tone.color, letterSpacing: 0.7 }]}
                                >
                                  {getKindLabel(insight)}
                                </Text>
                                <View style={styles.findingTopRight}>
                                  {insight.metricLabel ? (
                                    <Text
                                      style={[
                                        styles.metricBadgeText,
                                        TABULAR_NUMS,
                                        { color: tone.color },
                                      ]}
                                    >
                                      {insight.metricLabel}
                                    </Text>
                                  ) : null}
                                  <Pressable
                                    onPress={() => {
                                      haptics.light();
                                      setDismissedIds((prev) => [...prev, insight.id]);
                                    }}
                                    hitSlop={8}
                                    accessibilityRole="button"
                                    accessibilityLabel="Mark finding reviewed"
                                    style={[styles.checkBtn, { backgroundColor: colors.surfaceSubtle }]}
                                  >
                                    <Check size={12} color={colors.textTertiary} strokeWidth={2.4} />
                                  </Pressable>
                                </View>
                              </View>

                              <Text
                                style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}
                              >
                                {insight.title}
                              </Text>
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  { color: colors.textSecondary, lineHeight: 18, fontVariant: ['tabular-nums'] },
                                ]}
                              >
                                {insight.body}
                              </Text>

                              {action ? (
                                <Pressable
                                  onPress={() => {
                                    haptics.selection();
                                    if (action.inspect) onInspectInsight(insight);
                                    else if (action.route) openScreen(action.route as never);
                                  }}
                                  style={styles.guidanceActionLink}
                                >
                                  <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                                    {action.label}
                                  </Text>
                                  {action.inspect ? (
                                    <ChevronRight size={13} color={colors.accent} strokeWidth={2.2} />
                                  ) : (
                                    <ArrowUpRight size={13} color={colors.accent} strokeWidth={2.2} />
                                  )}
                                </Pressable>
                              ) : null}
                            </View>
                          </View>
                          {idx < guidanceInsights.length - 1 ? (
                            <View style={[styles.rowHairline, { backgroundColor: colors.hairline }]} />
                          ) : null}
                        </React.Fragment>
                      );
                    })}
                  </Card>
                </View>
              ) : null}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.md },
  singleStack: { gap: SPACING.md },
  wideHeroRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: SPACING.md,
  },
  wideHeroCol: {
    flex: 1,
    minWidth: 0,
  },
  stretchCard: {
    flex: 1,
  },
  filterRowWide: {
    paddingHorizontal: 0,
  },
  pulseCard: { gap: SPACING.md },
  pulseTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  ringWrap: {
    width: 78,
    height: 78,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringScore: {
    fontSize: 22,
    lineHeight: 24,
    fontWeight: '800',
  },
  ringSub: {
    fontSize: 10,
    fontWeight: '600',
  },
  pulseCopy: {
    flex: 1,
    gap: 3,
  },
  pillarRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pillarTile: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillarVal: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  pillarLbl: {
    fontSize: 11,
    fontWeight: '500',
  },
  simCard: {
    gap: SPACING.sm,
  },
  simHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  simPresets: {
    flexDirection: 'row',
    gap: 8,
  },
  simPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  simResultBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  simStat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  simStatLbl: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  simDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
  },
  feedWrap: {
    gap: SPACING.sm,
  },
  feedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 2,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  subGroup: {
    gap: 8,
  },
  subGroupLabel: {
    letterSpacing: 0.8,
    marginLeft: 2,
  },
  factGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  factCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 13,
    gap: 6,
  },
  factCardWide: {
    width: '100%',
  },
  factCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  factIconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  factMetric: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800',
    marginTop: 2,
  },
  factBody: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  factFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 'auto',
    paddingTop: 4,
  },
  factFootText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  guidanceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: SPACING.md,
  },
  guidanceIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  guidanceBodyCol: {
    flex: 1,
    gap: 5,
  },
  guidanceActionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
  },
  rowHairline: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 56,
  },
  findingTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  findingTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metricBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  checkBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
