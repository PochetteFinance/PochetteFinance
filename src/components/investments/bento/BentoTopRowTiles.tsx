import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { TimeSeriesPoint } from '@/types/analytics';
import { haptics } from '@/utils/haptics';
import { formatExactCurrencyAmount, formatSignedPct } from '../formatters';
import { BentoPills, BentoTile } from './BentoPrimitives';

/* -------------------------------------------------------------------------- */
/*  1. Hero Tile: Greeting, Exact Total, 30-day Daily PnL Bar Strip           */
/* -------------------------------------------------------------------------- */

export function BentoHeroTile({
  scopeLabel,
  subtitle,
  totalExact,
  currencyCode,
  deltaExact,
  deltaPct,
  deltaLabel,
  trendPoints,
  masked,
}: {
  scopeLabel: string;
  subtitle: string;
  totalExact: number;
  currencyCode: string;
  deltaExact: number | null;
  deltaPct: number | null;
  deltaLabel: string;
  trendPoints: readonly TimeSeriesPoint[];
  masked: boolean;
}) {
  const { colors } = useTheme();
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const dailyBars = useMemo(() => {
    if (trendPoints.length >= 2) {
      const slice = trendPoints.slice(-30);
      const bars: { label: string; pct: number }[] = [];
      for (let i = 1; i < slice.length; i += 1) {
        const prev = slice[i - 1].valueMinor;
        const curr = slice[i].valueMinor;
        const pct = prev > 0 ? ((curr - prev) / prev) * 100 : 0;
        bars.push({ label: slice[i].label, pct });
      }
      return bars;
    }
    // Subtle neutral baseline bars when history has < 2 snapshots yet
    return Array.from({ length: 18 }, (_, i) => ({
      label: `Day ${i + 1}`,
      pct: 0,
    }));
  }, [trendPoints]);

  const maxAbs = useMemo(
    () => Math.max(...dailyBars.map((b) => Math.abs(b.pct)), 0.5),
    [dailyBars],
  );

  const hasRealDeltas = dailyBars.some((b) => Math.abs(b.pct) > 0.0001);
  const activeBar = selectedIdx !== null ? dailyBars[selectedIdx] ?? null : null;
  const isDeltaUp = (deltaExact ?? 0) >= 0;

  return (
    <BentoTile style={styles.heroTile}>
      <View style={styles.heroTop}>
        <View style={styles.heroTitleCol}>
          <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary, lineHeight: 34 }]}>
            Investments,{' '}
            <Text style={[TYPOGRAPHY.pageTitle, { color: colors.accent }]}>{scopeLabel}</Text>
          </Text>
          <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary, marginTop: 4 }]}>
            {subtitle}
          </Text>
        </View>

        <View style={styles.heroValueCol}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Portfolio value</Text>
          <Text
            style={[
              TYPOGRAPHY.pageTitle,
              TABULAR_NUMS,
              { color: colors.textPrimary, fontSize: 30, lineHeight: 34, marginTop: 2 },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatExactCurrencyAmount(totalExact, currencyCode, { masked })}
          </Text>
          {deltaExact !== null && deltaPct !== null ? (
            <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { marginTop: 4 }]}>
              <Text
                style={{
                  color: isDeltaUp ? colors.accent : colors.expense,
                  fontWeight: '700',
                }}
              >
                {formatExactCurrencyAmount(deltaExact, currencyCode, { masked, showSign: true })} (
                {formatSignedPct(deltaPct)})
              </Text>
              <Text style={{ color: colors.textTertiary }}> · {deltaLabel}</Text>
            </Text>
          ) : (
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 4 }]}>
              {deltaLabel}
            </Text>
          )}
        </View>
      </View>

      {/* Daily PnL Bar Strip */}
      <View style={styles.pnlWrap}>
        <View style={styles.pnlBars}>
          {dailyBars.map((bar, idx) => {
            const up = bar.pct >= 0;
            const heightPct = hasRealDeltas
              ? 18 + (Math.abs(bar.pct) / maxAbs) * 82
              : 24 + ((idx % 4) * 10);
            const active = selectedIdx === idx;
            const opacity = !hasRealDeltas
              ? 0.2
              : selectedIdx === null
                ? 0.4 + (Math.abs(bar.pct) / maxAbs) * 0.6
                : active
                  ? 1
                  : 0.25;
            return (
              <Pressable
                key={`${bar.label}-${idx}`}
                onPress={() => {
                  haptics.selection();
                  setSelectedIdx((prev) => (prev === idx ? null : idx));
                }}
                accessibilityRole="button"
                accessibilityLabel={`${bar.label}: ${formatSignedPct(bar.pct)}`}
                style={styles.pnlBarHit}
              >
                <View
                  style={[
                    styles.pnlBar,
                    {
                      height: `${Math.round(heightPct)}%`,
                      backgroundColor: !hasRealDeltas
                        ? colors.textTertiary
                        : up
                          ? colors.accent
                          : colors.transfer,
                      opacity,
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
        <View style={styles.pnlFooter}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
            {dailyBars[0]?.label ?? 'Start'}
          </Text>
          <Text
            style={[
              TYPOGRAPHY.caption,
              TABULAR_NUMS,
              { color: activeBar ? colors.textPrimary : colors.textSecondary, fontWeight: '600', fontSize: 11 },
            ]}
          >
            {activeBar
              ? `${activeBar.label} · ${formatSignedPct(activeBar.pct)}`
              : hasRealDeltas
                ? 'Daily PnL · tap any bar'
                : 'Daily PnL builds as snapshots grow'}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
            Today
          </Text>
        </View>
      </View>
    </BentoTile>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. Fanned Investment Cards Stack Tile (Manual & Automated cards)          */
/* -------------------------------------------------------------------------- */

export interface BentoStackCard {
  id: string;
  mode: 'manual' | 'automated';
  label: string;
  subtitle: string;
  balanceExact: number;
  currencyCode: string;
  gradient: readonly [string, string];
  ink: string;
}

export function BentoCardsStackTile({
  cards,
  activeMode,
  masked,
  onSelectCard,
  onOpenCard,
}: {
  cards: readonly BentoStackCard[];
  activeMode: 'all' | 'manual' | 'automated';
  masked: boolean;
  onSelectCard: (mode: 'manual' | 'automated') => void;
  onOpenCard: (cardId: string) => void;
}) {
  const { colors } = useTheme();
  const [frontId, setFrontId] = useState<string>(() => cards[cards.length - 1]?.id ?? '');

  const orderedCards = useMemo(() => {
    if (cards.length <= 1) return cards;
    const preferred =
      activeMode !== 'all'
        ? cards.find((c) => c.mode === activeMode)?.id
        : cards.find((c) => c.id === frontId)?.id;
    const active = preferred ?? cards[cards.length - 1].id;
    return [...cards.filter((c) => c.id !== active), ...cards.filter((c) => c.id === active)];
  }, [cards, activeMode, frontId]);

  const front = orderedCards[orderedCards.length - 1] ?? null;

  return (
    <BentoTile
      title={`Investment Cards (${cards.length})`}
      style={styles.cardsTile}
    >
      {cards.length === 0 ? (
        <View style={styles.emptyCardStack}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, textAlign: 'center' }]}>
            Create a Manual or Automated Investment card from Accounts to see your stack here.
          </Text>
        </View>
      ) : (
        <View style={styles.cardStackWrap}>
          <View style={[styles.stackStage, { height: 96 + (orderedCards.length - 1) * 40 }]}>
            {orderedCards.map((card, pos) => {
              const fromFront = orderedCards.length - 1 - pos;
              const isFront = fromFront === 0;
              return (
                <Pressable
                  key={card.id}
                  onPress={() => {
                    haptics.selection();
                    if (isFront) {
                      onOpenCard(card.id);
                    } else {
                      setFrontId(card.id);
                      onSelectCard(card.mode);
                    }
                  }}
                  style={[
                    styles.miniCardWrap,
                    {
                      top: (orderedCards.length - 1 - fromFront) * 40,
                      zIndex: pos + 1,
                      transform: [{ scale: 1 - fromFront * 0.05 }],
                    },
                  ]}
                >
                  <LinearGradient
                    colors={[card.gradient[0], card.gradient[1]]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.miniCard}
                  >
                    <View style={styles.miniCardTop}>
                      <Text
                        style={[TYPOGRAPHY.callout, { color: card.ink, fontWeight: '700' }]}
                        numberOfLines={1}
                      >
                        {card.label}
                      </Text>
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          { color: card.ink, opacity: 0.85, fontWeight: '600' },
                        ]}
                      >
                        {card.mode === 'manual' ? 'MANUAL' : 'AUTO'}
                      </Text>
                    </View>
                  </LinearGradient>
                </Pressable>
              );
            })}
          </View>

          {front ? (
            <Pressable
              onPress={() => {
                haptics.selection();
                onOpenCard(front.id);
              }}
              style={[
                styles.frostedFooter,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderTopColor: colors.border,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}
                  numberOfLines={1}
                >
                  {front.label}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                  {front.subtitle}
                </Text>
              </View>
              <Text
                style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {formatExactCurrencyAmount(front.balanceExact, front.currencyCode, { masked })}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </BentoTile>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. Semicircle Gauge Tile (Portfolio Mix / Automated Share / Crypto Share) */
/* -------------------------------------------------------------------------- */

type GaugeMode = 'auto' | 'crypto' | 'winners';

const GAUGE_OPTIONS: readonly { value: GaugeMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'crypto', label: 'Crypto' },
  { value: 'winners', label: 'P/L' },
];

export function BentoGaugeTile({
  automatedPct,
  cryptoPct,
  profitablePct,
  isOnline,
}: {
  automatedPct: number;
  cryptoPct: number;
  profitablePct: number;
  isOnline: boolean;
}) {
  const { colors } = useTheme();
  const [mode, setMode] = useState<GaugeMode>('auto');

  const metric =
    mode === 'auto'
      ? { pct: automatedPct, subtitle: 'Automated via API' }
      : mode === 'crypto'
        ? { pct: cryptoPct, subtitle: 'Crypto exposure' }
        : { pct: profitablePct, subtitle: 'Holdings in profit' };

  const clamped = Math.max(0, Math.min(100, metric.pct));
  const t = clamped / 100;
  const R = 58;
  const arcLen = Math.PI * R;
  const angleRad = Math.PI - t * Math.PI;
  const needleLen = 42;
  const cx = 75;
  const cy = 74;
  const nx = cx + Math.cos(angleRad) * needleLen;
  const ny = cy - Math.sin(angleRad) * needleLen;

  return (
    <BentoTile
      title="Mix Gauge"
      action={
        <Text style={[TYPOGRAPHY.caption, { color: isOnline ? colors.income : colors.warning, fontWeight: '600' }]}>
          {isOnline ? 'live' : 'cached'}
        </Text>
      }
      style={styles.gaugeTile}
    >
      <View style={styles.gaugeCenter}>
        <Svg width={150} height={84} viewBox="0 0 150 84">
          <Path
            d="M 17 74 A 58 58 0 0 1 133 74"
            fill="none"
            stroke={colors.surfaceSubtle}
            strokeWidth={10}
            strokeLinecap="round"
          />
          <Path
            d="M 17 74 A 58 58 0 0 1 133 74"
            fill="none"
            stroke={colors.accent}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${arcLen}`}
            strokeDashoffset={arcLen * (1 - t)}
          />
          <Line
            x1={cx}
            y1={cy}
            x2={nx}
            y2={ny}
            stroke={colors.textPrimary}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <Circle cx={cx} cy={cy} r={5} fill={colors.textPrimary} />
        </Svg>
        <Text style={[TYPOGRAPHY.pageTitle, TABULAR_NUMS, { color: colors.textPrimary, fontSize: 24 }]}>
          {clamped.toFixed(1)}
          <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>%</Text>
        </Text>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: 2 }]}>
          {metric.subtitle}
        </Text>
      </View>

      <View style={styles.gaugePills}>
        <BentoPills value={mode} options={GAUGE_OPTIONS} onChange={setMode} />
      </View>
    </BentoTile>
  );
}

const styles = StyleSheet.create({
  heroTile: {
    flex: 1,
    justifyContent: 'space-between',
  },
  heroTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  heroTitleCol: {
    flex: 1,
    minWidth: 180,
  },
  heroValueCol: {
    alignItems: 'flex-end',
  },
  pnlWrap: {
    marginTop: SPACING.lg,
  },
  pnlBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 74,
  },
  pnlBarHit: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  pnlBar: {
    width: '100%',
    borderRadius: 4,
    minHeight: 8,
  },
  pnlFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs + 2,
  },
  cardsTile: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: 0,
  },
  emptyCardStack: {
    flex: 1,
    minHeight: 140,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: SPACING.md,
  },
  cardStackWrap: {
    marginHorizontal: -(SPACING.md + 2),
    marginTop: SPACING.xs,
  },
  stackStage: {
    position: 'relative',
    marginHorizontal: SPACING.md,
  },
  miniCardWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  miniCard: {
    height: 92,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm + 2,
  },
  miniCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  frostedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm + 4,
    borderTopWidth: 1,
    zIndex: 10,
  },
  gaugeTile: {
    flex: 1,
    justifyContent: 'space-between',
  },
  gaugeCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xs,
  },
  gaugePills: {
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
});
