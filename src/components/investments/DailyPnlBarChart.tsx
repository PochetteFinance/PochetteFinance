import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/Typography';
import { SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { TimeSeriesPoint } from '@/types/analytics';
import { haptics } from '@/utils/haptics';
import { formatMoney } from '@/utils/money';
import { formatSignedPct } from './formatters';

export interface DailyPnlBarChartProps {
  points: readonly TimeSeriesPoint[];
  currencyCode: string;
  masked?: boolean;
  height?: number;
}

interface DailyDelta {
  key: string;
  label: string;
  diffMinor: number;
  pct: number;
}

export function DailyPnlBarChart({
  points,
  currencyCode,
  masked = false,
  height = 132,
}: DailyPnlBarChartProps) {
  const { colors } = useTheme();
  const seriesSignature = useMemo(
    () =>
      points.length === 0
        ? 'empty'
        : `${points.length}:${points[0].key}:${points[points.length - 1].key}`,
    [points],
  );

  const [selection, setSelection] = useState<{ sig: string; idx: number } | null>(null);
  const selectedIdx = selection && selection.sig === seriesSignature ? selection.idx : null;

  const deltas = useMemo<DailyDelta[]>(() => {
    if (points.length < 2) return [];
    const raw: DailyDelta[] = [];
    for (let i = 1; i < points.length; i += 1) {
      const prev = points[i - 1].valueMinor;
      const curr = points[i].valueMinor;
      const diffMinor = curr - prev;
      const pct = prev > 0 ? (diffMinor / prev) * 100 : 0;
      raw.push({
        key: `${points[i].key}-${i}`,
        label: points[i].label,
        diffMinor,
        pct,
      });
    }
    // Bucket long series (e.g. 1Y with 364 days) into <= 28 bars so iPhone widths never collapse.
    const MAX_BARS = 28;
    if (raw.length <= MAX_BARS) return raw;
    const bucketSize = Math.ceil(raw.length / MAX_BARS);
    const bucketed: DailyDelta[] = [];
    for (let start = 0; start < raw.length; start += bucketSize) {
      const end = Math.min(raw.length - 1, start + bucketSize - 1);
      const startVal = points[start].valueMinor;
      const endVal = points[end + 1].valueMinor;
      const diffMinor = endVal - startVal;
      const pct = startVal > 0 ? (diffMinor / startVal) * 100 : 0;
      const label =
        start === end ? raw[start].label : `${raw[start].label}–${raw[end].label}`;
      bucketed.push({
        key: `b-${start}-${end}`,
        label,
        diffMinor,
        pct,
      });
    }
    return bucketed;
  }, [points]);

  const stats = useMemo(() => {
    let maxAbs = 0;
    let upDays = 0;
    let downDays = 0;
    for (const d of deltas) {
      maxAbs = Math.max(maxAbs, Math.abs(d.diffMinor));
      if (d.diffMinor > 0) upDays += 1;
      else if (d.diffMinor < 0) downDays += 1;
    }
    return { maxAbs: maxAbs || 1, upDays, downDays };
  }, [deltas]);

  const active =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < deltas.length
      ? deltas[selectedIdx]
      : null;

  if (deltas.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center' }]}>
          Daily P&amp;L bars appear once at least 2 days of portfolio history are recorded.
        </Text>
      </View>
    );
  }

  const halfHeight = Math.floor((height - 20) / 2);

  return (
    <View style={{ gap: SPACING.sm }}>
      {/* Active bar readout or summary */}
      <View style={styles.metaRow}>
        {active ? (
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>{active.label}</Text>
            {' · '}
            <Text
              style={{
                color:
                  active.diffMinor > 0
                    ? colors.income
                    : active.diffMinor < 0
                      ? colors.expense
                      : colors.textSecondary,
                fontWeight: '700',
              }}
            >
              {formatMoney(active.diffMinor, currencyCode, { masked, showSign: true })} (
              {formatSignedPct(active.pct)})
            </Text>
          </Text>
        ) : (
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
            <Text style={{ color: colors.income, fontWeight: '600' }}>{stats.upDays} up</Text>
            {' · '}
            <Text style={{ color: colors.expense, fontWeight: '600' }}>{stats.downDays} down</Text>
            {' · Tap any bar to inspect'}
          </Text>
        )}
      </View>

      {/* Zero-centered diverging bar chart */}
      <View style={[styles.chartArea, { height }]}>
        <View
          pointerEvents="none"
          style={[
            styles.zeroLine,
            {
              top: halfHeight + 10,
              backgroundColor: colors.border,
            },
          ]}
        />
        <View style={styles.barsRow}>
          {deltas.map((d, idx) => {
            const isUp = d.diffMinor > 0;
            const isDown = d.diffMinor < 0;
            const ratio = Math.min(1, Math.abs(d.diffMinor) / stats.maxAbs);
            const barH = d.diffMinor === 0 ? 2 : Math.max(4, Math.round(ratio * halfHeight));
            const isSelected = selectedIdx === idx;
            const dimmed = selectedIdx !== null && !isSelected;

            return (
              <Pressable
                key={d.key}
                onPress={() => {
                  haptics.selection();
                  setSelection((prev) =>
                    prev && prev.sig === seriesSignature && prev.idx === idx
                      ? null
                      : { sig: seriesSignature, idx },
                  );
                }}
                accessibilityRole="button"
                accessibilityLabel={`${d.label}: ${formatSignedPct(d.pct)}`}
                style={styles.barHit}
              >
                <View style={[styles.barSlotTop, { height: halfHeight }]}>
                  {isUp ? (
                    <LinearGradient
                      colors={['#4ADE80', '#10B981', '#047857']}
                      locations={[0, 0.45, 1]}
                      start={{ x: 0.2, y: 0 }}
                      end={{ x: 0.8, y: 1 }}
                      style={[
                        styles.barPos,
                        {
                          height: barH,
                          opacity: dimmed ? 0.24 : isSelected ? 1 : 0.92,
                        },
                      ]}
                    />
                  ) : !isDown ? (
                    <View
                      style={[
                        styles.barPos,
                        {
                          height: 2,
                          backgroundColor: colors.border,
                          opacity: dimmed ? 0.24 : 0.8,
                        },
                      ]}
                    />
                  ) : null}
                </View>
                <View style={[styles.barSlotBottom, { height: halfHeight }]}>
                  {isDown ? (
                    <LinearGradient
                      colors={['#BE123C', '#F43F5E', '#FB7185']}
                      locations={[0, 0.55, 1]}
                      start={{ x: 0.2, y: 0 }}
                      end={{ x: 0.8, y: 1 }}
                      style={[
                        styles.barNeg,
                        {
                          height: barH,
                          opacity: dimmed ? 0.24 : isSelected ? 1 : 0.92,
                        },
                      ]}
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Start / end axis labels */}
      <View style={styles.axisRow}>
        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 10.5 }]}>
          {deltas[0]?.label}
        </Text>
        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 10.5 }]}>
          {deltas[deltas.length - 1]?.label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyWrap: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chartArea: {
    position: 'relative',
    justifyContent: 'center',
  },
  zeroLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: '100%',
    paddingVertical: 10,
  },
  barHit: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  barSlotTop: {
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barSlotBottom: {
    width: '100%',
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  barPos: {
    width: '72%',
    maxWidth: 14,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.36)',
    ...Platform.select({
      web: { boxShadow: '0 -2px 6px rgba(16, 185, 129, 0.22)' } as object,
      default: {
        shadowColor: '#10B981',
        shadowOffset: { width: 0, height: -1 },
        shadowOpacity: 0.24,
        shadowRadius: 3,
      },
    }),
  },
  barNeg: {
    width: '72%',
    maxWidth: 14,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.28)',
    ...Platform.select({
      web: { boxShadow: '0 2px 6px rgba(244, 63, 94, 0.22)' } as object,
      default: {
        shadowColor: '#F43F5E',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.24,
        shadowRadius: 3,
      },
    }),
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
