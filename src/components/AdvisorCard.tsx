import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  OctagonAlert,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { RADII, TYPOGRAPHY, useTheme, type ThemeColors } from '@/theme';
import type {
  AdvisorPillarStatus,
  AdvisorReport,
  AdvisorVerdict,
} from '@/types/analytics';
import { formatMoney } from '@/utils/money';
import { haptics } from '@/utils/haptics';

interface AdvisorCardProps {
  report: AdvisorReport;
  masked?: boolean;
  disabled?: boolean;
  badgeLabel?: string;
  onSelectFollowUp: (prompt: string) => void;
}

function getToneColor(tone: AdvisorPillarStatus, colors: ThemeColors): string {
  switch (tone) {
    case 'good':
      return colors.income;
    case 'warning':
      return colors.warning;
    case 'danger':
      return colors.expense;
    default:
      return colors.textTertiary;
  }
}

function getVerdictMeta(verdict: AdvisorVerdict, colors: ThemeColors) {
  switch (verdict) {
    case 'safe':
      return {
        label: 'GO AHEAD',
        fg: colors.income,
        bg: colors.incomeSoft,
        Icon: CheckCircle2,
      };
    case 'caution':
      return {
        label: 'CAUTION',
        fg: colors.warning,
        bg: colors.warningSoft,
        Icon: AlertTriangle,
      };
    case 'high_risk':
      return {
        label: 'HOLD OFF',
        fg: colors.expense,
        bg: colors.expenseSoft,
        Icon: OctagonAlert,
      };
  }
}

/**
 * Only display the multi-month cash outlook when the user's question genuinely
 * involves a multi-month timeline (forecast, recurring bill, installments, delay)
 * or when a cash shortfall is projected. Avoids cluttering simple answers.
 */
function shouldShowHorizon(report: AdvisorReport): boolean {
  const horizon = report.horizon;
  if (!horizon || horizon.length < 2) return false;

  if (horizon.some((pt) => pt.shortfall)) return true;

  const sc = report.scenario;
  if (sc) {
    if (sc.kind === 'forecast' || sc.kind === 'recurring') return true;
    if ((sc.installments ?? 1) > 1 || (sc.delayMonths ?? 0) > 0) return true;
    if (sc.kind === 'income_what_if' && sc.frequency === 'monthly') return true;
    return false;
  }

  // Cloud advisor reports without a local scenario snapshot: show only when
  // the report is explicitly about a multi-month forecast/timeline/recurring plan.
  const combinedText = `${report.verdictTitle} ${report.verdictSubtitle} ${report.pillars.map((p) => p.label).join(' ')}`;
  return /\b(forecast|outlook|trajectory|horizon|next \d+ months?|multi-month|months? ahead|installments?|split into|recurring|\/mo|\/month|\/yr|\/year)\b/i.test(
    combinedText,
  );
}

export function AdvisorCard({
  report,
  masked = false,
  disabled = false,
  onSelectFollowUp,
}: AdvisorCardProps) {
  const { colors } = useTheme();
  const verdictMeta = getVerdictMeta(report.verdict, colors);
  const VerdictIcon = verdictMeta.Icon;
  const showHorizon = shouldShowHorizon(report);

  return (
    <View style={styles.outer}>
      <View
        style={[
          styles.brief,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {/* 1. Verdict Header Banner */}
        <View
          style={[
            styles.verdictBanner,
            {
              backgroundColor: colors.surfaceSubtle,
              borderBottomColor: colors.hairline,
            },
          ]}
        >
          <View style={styles.verdictTopRow}>
            <View style={[styles.statusPill, { backgroundColor: verdictMeta.bg }]}>
              <VerdictIcon size={13} color={verdictMeta.fg} strokeWidth={2.3} />
              <Text style={[styles.statusLabel, { color: verdictMeta.fg }]}>
                {verdictMeta.label}
              </Text>
            </View>
          </View>

          <Text style={[styles.heroTitle, { color: colors.textPrimary }]}>
            {report.verdictTitle}
          </Text>

          {report.verdictSubtitle ? (
            <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
              {report.verdictSubtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.body}>
          {/* 2. Key Numbers Grid */}
          {report.metrics.length > 0 ? (
            <View style={styles.metricsGrid}>
              {report.metrics.slice(0, 3).map((m) => {
                const fg =
                  m.tone === 'neutral' ? colors.textPrimary : getToneColor(m.tone, colors);
                return (
                  <View
                    key={m.label}
                    style={[
                      styles.metricTile,
                      {
                        backgroundColor: colors.surfaceSubtle,
                        borderColor: colors.hairline,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.metricLabel, { color: colors.textTertiary }]}
                    >
                      {m.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={[styles.metricValue, { color: fg }]}
                    >
                      {masked && !m.value.endsWith('d') ? '••••' : m.value}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* 3. Organized Key Breakdown */}
          {report.pillars.length > 0 ? (
            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionHeader, { color: colors.textTertiary }]}>
                KEY BREAKDOWN
              </Text>
              <View
                style={[
                  styles.pillarsCard,
                  {
                    borderColor: colors.hairline,
                    backgroundColor: colors.background,
                  },
                ]}
              >
                {report.pillars.map((pillar, idx) => {
                  const dotColor = getToneColor(pillar.status, colors);
                  return (
                    <View
                      key={`${pillar.id}-${pillar.label}-${idx}`}
                      style={[
                        styles.pillarItem,
                        idx > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.hairline,
                        },
                      ]}
                    >
                      <View style={styles.pillarMetaRow}>
                        <View style={styles.pillarLabelWrap}>
                          <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                          <Text
                            numberOfLines={1}
                            style={[styles.pillarLabel, { color: colors.textSecondary }]}
                          >
                            {pillar.label}
                          </Text>
                        </View>

                        {pillar.beforeValue && pillar.afterValue ? (
                          <View
                            style={[
                              styles.deltaBadge,
                              { backgroundColor: colors.surfaceSubtle },
                            ]}
                          >
                            <Text style={[styles.deltaText, { color: colors.textTertiary }]}>
                              {masked ? '••' : pillar.beforeValue}
                            </Text>
                            <ArrowRight size={10} color={colors.textTertiary} />
                            <Text
                              style={[
                                styles.deltaText,
                                {
                                  color:
                                    pillar.status === 'neutral' ? colors.textPrimary : dotColor,
                                  fontWeight: '700',
                                },
                              ]}
                            >
                              {masked ? '••' : pillar.afterValue}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text style={[styles.pillarHeadline, { color: colors.textPrimary }]}>
                        {pillar.headline}
                      </Text>

                      {typeof pillar.progressPct === 'number' ? (
                        <View
                          style={[
                            styles.progressTrack,
                            { backgroundColor: colors.hairline },
                          ]}
                        >
                          <View
                            style={[
                              styles.progressFill,
                              {
                                backgroundColor: dotColor,
                                width: `${Math.min(100, Math.max(4, pillar.progressPct))}%`,
                              },
                            ]}
                          />
                        </View>
                      ) : null}

                      {pillar.detail ? (
                        <Text style={[styles.pillarDetail, { color: colors.textSecondary }]}>
                          {pillar.detail}
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* 4. Clean Month-by-Month Outlook (only when multi-month/shortfall is relevant) */}
          {showHorizon && report.horizon ? (
            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionHeader, { color: colors.textTertiary }]}>
                CASH OUTLOOK
              </Text>
              <View
                style={[
                  styles.outlookTable,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.hairline,
                  },
                ]}
              >
                {report.horizon.map((pt, idx) => {
                  const netPositive = pt.projectedNetSavingsMinor >= 0;
                  return (
                    <View
                      key={`${pt.monthLabel}-${idx}`}
                      style={[
                        styles.outlookRow,
                        idx > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.hairline,
                        },
                      ]}
                    >
                      <View style={styles.outlookMonthCol}>
                        <View
                          style={[
                            styles.statusDot,
                            {
                              backgroundColor: pt.shortfall
                                ? colors.expense
                                : idx === 0
                                  ? colors.accent
                                  : colors.income,
                            },
                          ]}
                        />
                        <Text style={[styles.outlookMonth, { color: colors.textPrimary }]}>
                          {pt.monthLabel}
                        </Text>
                        {pt.shortfall ? (
                          <View
                            style={[
                              styles.shortfallPill,
                              { backgroundColor: colors.expenseSoft },
                            ]}
                          >
                            <Text style={[styles.shortfallText, { color: colors.expense }]}>
                              Shortfall
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.outlookValuesCol}>
                        <Text
                          style={[
                            styles.outlookNet,
                            { color: netPositive ? colors.income : colors.expense },
                          ]}
                        >
                          {masked
                            ? '••'
                            : formatMoney(pt.projectedNetSavingsMinor, report.currencyCode, {
                                showSign: true,
                                compact: true,
                              })}
                        </Text>
                        <Text
                          style={[
                            styles.outlookBalance,
                            { color: pt.shortfall ? colors.expense : colors.textPrimary },
                          ]}
                        >
                          {formatMoney(pt.projectedEndBalanceMinor, report.currencyCode, {
                            masked,
                          })}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* 5. Actionable Next Steps */}
          {report.recommendations.length > 0 ? (
            <View
              style={[
                styles.stepsBox,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.hairline,
                },
              ]}
            >
              <Text style={[styles.sectionHeader, { color: colors.textTertiary }]}>
                NEXT STEPS
              </Text>
              <View style={styles.stepsList}>
                {report.recommendations.map((rec, idx) => (
                  <View key={idx} style={styles.stepRow}>
                    <View
                      style={[
                        styles.stepBadge,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <Text style={[styles.stepNum, { color: colors.accent }]}>
                        {idx + 1}
                      </Text>
                    </View>
                    <Text style={[styles.stepText, { color: colors.textPrimary }]}>
                      {rec}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* 6. Subtle Assumption Note */}
          {report.assumptionNote ? (
            <Text style={[styles.assumptionNote, { color: colors.textTertiary }]}>
              {report.assumptionNote}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Follow-Up Chips */}
      {report.followUps.length > 0 ? (
        <View style={styles.followUpsWrap}>
          {report.followUps.map((chip) => (
            <Pressable
              key={chip.label}
              disabled={disabled}
              onPress={() => {
                haptics.selection();
                onSelectFollowUp(chip.prompt);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.followUpChip,
                {
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                  opacity: disabled ? 0.5 : 1,
                },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textPrimary, fontWeight: '600' },
                ]}
              >
                {chip.label}
              </Text>
              <ArrowUpRight size={13} color={colors.textTertiary} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: '100%',
    gap: 10,
  },
  brief: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  verdictBanner: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  verdictTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusLabel: {
    fontSize: 10.5,
    letterSpacing: 0.6,
    fontWeight: '700',
  },
  heroTitle: {
    fontSize: 17.5,
    lineHeight: 23,
    fontWeight: '700',
    letterSpacing: -0.25,
    marginTop: 2,
  },
  heroSubtitle: {
    fontSize: 14,
    lineHeight: 20.5,
    fontVariant: ['tabular-nums'],
  },
  body: {
    padding: 16,
    gap: 16,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  metricTile: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 4,
  },
  metricLabel: {
    fontSize: 10.5,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeader: {
    fontSize: 10.5,
    letterSpacing: 0.7,
    fontWeight: '700',
  },
  pillarsCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  pillarItem: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 5,
  },
  pillarMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pillarLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  pillarLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  deltaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  deltaText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  pillarHeadline: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  pillarDetail: {
    fontSize: 13.5,
    lineHeight: 19.5,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    marginVertical: 3,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  outlookTable: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  outlookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  outlookMonthCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  outlookMonth: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  shortfallPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  shortfallText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  outlookValuesCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  outlookNet: {
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  outlookBalance: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 72,
    textAlign: 'right',
  },
  stepsBox: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 10,
  },
  stepsList: {
    gap: 9,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  stepBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNum: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stepText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
  assumptionNote: {
    fontSize: 11.5,
    lineHeight: 16.5,
  },
  followUpsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  followUpChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
});
