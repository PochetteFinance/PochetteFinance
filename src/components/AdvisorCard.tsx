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

export function AdvisorCard({
  report,
  masked = false,
  disabled = false,
  badgeLabel = 'On-device analysis',
  onSelectFollowUp,
}: AdvisorCardProps) {
  const { colors } = useTheme();
  const verdictMeta = getVerdictMeta(report.verdict, colors);
  const VerdictIcon = verdictMeta.Icon;

  const maxAbsHorizon = report.horizon
    ? Math.max(
        1,
        ...report.horizon.map((h) => Math.abs(h.projectedEndBalanceMinor)),
      )
    : 1;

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
        {/* Executive Verdict Header with subtle left accent bar */}
        <View style={styles.heroWrap}>
          <View style={[styles.heroAccentBar, { backgroundColor: verdictMeta.fg }]} />
          <View style={styles.heroContent}>
            <View style={styles.heroTopRow}>
              <View style={[styles.statusPill, { backgroundColor: verdictMeta.bg }]}>
                <VerdictIcon size={12} color={verdictMeta.fg} strokeWidth={2.3} />
                <Text
                  style={[
                    styles.microCaps,
                    { color: verdictMeta.fg, fontWeight: '700' },
                  ]}
                >
                  {verdictMeta.label}
                </Text>
              </View>
              <Text style={[styles.microLabel, { color: colors.textTertiary }]}>
                {badgeLabel}
              </Text>
            </View>

            <Text
              style={[
                styles.heroTitle,
                { color: colors.textPrimary },
              ]}
            >
              {report.verdictTitle}
            </Text>

            <Text
              style={[
                TYPOGRAPHY.subheadline,
                {
                  color: colors.textSecondary,
                  lineHeight: 20.5,
                  marginTop: 4,
                  fontVariant: ['tabular-nums'],
                },
              ]}
            >
              {report.verdictSubtitle}
            </Text>
          </View>
        </View>

        {/* Key Numbers Strip — borderless, hairline-separated */}
        {report.metrics.length > 0 ? (
          <View
            style={[
              styles.metricsRow,
              { borderTopColor: colors.hairline, borderBottomColor: colors.hairline },
            ]}
          >
            {report.metrics.map((m, idx) => {
              const fg =
                m.tone === 'neutral' ? colors.textPrimary : getToneColor(m.tone, colors);
              return (
                <View
                  key={m.label}
                  style={[
                    styles.metricCol,
                    idx > 0 && {
                      borderLeftWidth: StyleSheet.hairlineWidth,
                      borderLeftColor: colors.hairline,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.microCaps, { color: colors.textTertiary }]}
                  >
                    {m.label}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.metricValue,
                      { color: fg },
                    ]}
                  >
                    {masked && !m.value.endsWith('d') ? '••••' : m.value}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Editorial Impact Breakdown — clean hairline rows */}
        <View style={styles.section}>
          {report.pillars.map((pillar, idx) => {
            const dotColor = getToneColor(pillar.status, colors);
            return (
              <View
                key={`${pillar.id}-${pillar.label}`}
                style={[
                  styles.pillarItem,
                  idx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.hairline,
                    paddingTop: 12,
                  },
                ]}
              >
                <View style={styles.pillarMetaRow}>
                  <View style={styles.pillarLabelWrap}>
                    <View style={[styles.statusDot, { backgroundColor: dotColor }]} />
                    <Text
                      style={[
                        styles.microCaps,
                        { color: colors.textSecondary, fontWeight: '600' },
                      ]}
                    >
                      {pillar.label}
                    </Text>
                  </View>

                  {pillar.beforeValue && pillar.afterValue ? (
                    <View style={styles.deltaWrap}>
                      <Text
                        style={[
                          styles.deltaText,
                          { color: colors.textTertiary },
                        ]}
                      >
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

                <Text
                  style={[
                    styles.pillarHeadline,
                    { color: colors.textPrimary },
                  ]}
                >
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

                <Text
                  style={[
                    styles.pillarDetail,
                    { color: colors.textSecondary },
                  ]}
                >
                  {pillar.detail}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Visual Multi-Month Cash Horizon Mini Bar Chart */}
        {report.horizon && report.horizon.length > 0 ? (
          <View
            style={[
              styles.horizonSection,
              { borderTopColor: colors.hairline },
            ]}
          >
            <Text style={[styles.microCaps, { color: colors.textTertiary }]}>
              PROJECTED CASH HORIZON
            </Text>
            <View style={styles.barsRow}>
              {report.horizon.map((pt, idx) => {
                const ratio = Math.abs(pt.projectedEndBalanceMinor) / maxAbsHorizon;
                const barHeight = Math.max(6, Math.round(ratio * 34));
                const barColor = pt.shortfall
                  ? colors.expense
                  : idx === 0
                    ? colors.accent
                    : colors.income;
                return (
                  <View key={`${pt.monthLabel}-${idx}`} style={styles.barCol}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.barAmount,
                        { color: pt.shortfall ? colors.expense : colors.textPrimary },
                      ]}
                    >
                      {formatMoney(pt.projectedEndBalanceMinor, report.currencyCode, {
                        compact: true,
                        masked,
                      })}
                    </Text>
                    <View style={styles.barTrackArea}>
                      <View
                        style={[
                          styles.barVisual,
                          {
                            height: barHeight,
                            backgroundColor: barColor,
                            opacity: pt.shortfall ? 0.9 : idx === 0 ? 0.95 : 0.65,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.microLabel, { color: colors.textTertiary }]}>
                      {pt.monthLabel}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Numbered Next Steps */}
        {report.recommendations.length > 0 ? (
          <View
            style={[
              styles.stepsSection,
              { borderTopColor: colors.hairline },
            ]}
          >
            <Text style={[styles.microCaps, { color: colors.textTertiary, marginBottom: 6 }]}>
              RECOMMENDED NEXT STEPS
            </Text>
            {report.recommendations.map((rec, idx) => (
              <View key={idx} style={styles.stepRow}>
                <Text style={[styles.stepNum, { color: colors.textTertiary }]}>
                  {idx + 1}.
                </Text>
                <Text style={[styles.stepText, { color: colors.textPrimary }]}>
                  {rec}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Subtle Transparency Note when data is sparse */}
        {report.assumptionNote ? (
          <Text style={[styles.assumptionNote, { color: colors.textTertiary }]}>
            {report.assumptionNote}
          </Text>
        ) : null}
      </View>

      {/* Clean Follow-Up Chips — outside the card so the brief stays pure */}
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
              <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}>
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
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  heroWrap: {
    flexDirection: 'row',
    gap: 12,
  },
  heroAccentBar: {
    width: 3.5,
    borderRadius: 2,
    marginVertical: 2,
  },
  heroContent: {
    flex: 1,
    minWidth: 0,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  microCaps: {
    fontSize: 10.5,
    letterSpacing: 0.55,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  heroTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.25,
    marginTop: 8,
  },
  metricsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 14,
    paddingVertical: 12,
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 6,
    gap: 3,
  },
  metricValue: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  section: {
    marginTop: 14,
    gap: 12,
  },
  pillarItem: {
    gap: 4,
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
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  deltaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  deltaText: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  pillarHeadline: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  pillarDetail: {
    fontSize: 13,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginVertical: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  horizonSection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  barAmount: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  barTrackArea: {
    height: 36,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barVisual: {
    width: '56%',
    maxWidth: 34,
    borderRadius: 5,
  },
  stepsSection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  stepNum: {
    fontSize: 12.5,
    lineHeight: 19,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    width: 14,
  },
  stepText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  assumptionNote: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 12,
  },
  followUpsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  followUpChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
});
