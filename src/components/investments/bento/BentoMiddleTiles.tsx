import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { CoinMarketQuote } from '@/types/investments';
import { haptics } from '@/utils/haptics';
import {
  formatExactCurrencyAmount,
  formatSignedPct,
  formatUsdPrice,
} from '../formatters';
import { CoinLogo } from '../CoinLogo';
import { BentoTile } from './BentoPrimitives';

/* -------------------------------------------------------------------------- */
/*  4. Allocation Tile (Thick segmented rounded bar + 2-col legend)           */
/* -------------------------------------------------------------------------- */

export interface BentoAllocationSlice {
  key: string;
  label: string;
  valueExact: number;
  sharePct: number;
  color: string;
}

export function BentoAllocationTile({
  totalExact,
  currencyCode,
  slices,
  masked,
}: {
  totalExact: number;
  currencyCode: string;
  slices: readonly BentoAllocationSlice[];
  masked: boolean;
}) {
  const { colors } = useTheme();
  const [activeKey, setActiveKey] = useState<string | null>(null);

  return (
    <BentoTile title="Allocation" style={{ flex: 1 }}>
      <Text
        style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: colors.textPrimary, fontSize: 22 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {formatExactCurrencyAmount(totalExact, currencyCode, { masked })}
      </Text>

      {slices.length === 0 ? (
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, marginTop: SPACING.md }]}>
          Add manual holdings or connect Binance to see your asset allocation.
        </Text>
      ) : (
        <>
          <View style={styles.segBar}>
            {slices.map((s) => {
              const dimmed = activeKey !== null && activeKey !== s.key;
              return (
                <Pressable
                  key={s.key}
                  onPress={() => {
                    haptics.selection();
                    setActiveKey((prev) => (prev === s.key ? null : s.key));
                  }}
                  style={[
                    styles.segPiece,
                    {
                      flex: Math.max(4, s.sharePct),
                      backgroundColor: s.color,
                      opacity: dimmed ? 0.3 : 1,
                    },
                  ]}
                />
              );
            })}
          </View>

          <View style={styles.legendGrid}>
            {slices.map((s) => (
              <Pressable
                key={s.key}
                onPress={() => {
                  haptics.selection();
                  setActiveKey((prev) => (prev === s.key ? null : s.key));
                }}
                style={styles.legendItem}
              >
                <View style={styles.legendLeft}>
                  <View style={[styles.legendDot, { backgroundColor: s.color }]} />
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '500' }]}
                    numberOfLines={1}
                  >
                    {s.label}
                  </Text>
                </View>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                  {s.sharePct.toFixed(1)}%
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </BentoTile>
  );
}

/* -------------------------------------------------------------------------- */
/*  5. 24h Range / Market Spotlight Tile (inspired by Liquidity Range tile)   */
/* -------------------------------------------------------------------------- */

export function BentoCoinRangeTile({
  quote,
  entryPriceUsd,
  onPress,
}: {
  quote: CoinMarketQuote | null;
  entryPriceUsd?: number | null;
  onPress?: () => void;
}) {
  const { colors } = useTheme();

  if (!quote) {
    return (
      <BentoTile title="24h Market Range" style={{ flex: 1 }}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
          Go online or star a coin in Watchlist to see live 24h price range positioning.
        </Text>
      </BentoTile>
    );
  }

  const low = quote.low24hUsd;
  const high = quote.high24hUsd;
  const span = Math.max(high - low, 0.000001);
  const pricePosPct = Math.max(4, Math.min(96, ((quote.priceUsd - low) / span) * 100));
  const isUp = quote.change24hPct >= 0;

  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flex: 1 }}>
      <BentoTile
        title={`${quote.symbol} / USD · 24h`}
        action={
          <View
            style={[
              styles.rangePill,
              { backgroundColor: isUp ? colors.incomeSoft : colors.expenseSoft },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.caption,
                TABULAR_NUMS,
                { color: isUp ? colors.income : colors.expense, fontWeight: '700', fontSize: 11 },
              ]}
            >
              {formatSignedPct(quote.change24hPct)}
            </Text>
          </View>
        }
        style={{ flex: 1, justifyContent: 'space-between' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
          <CoinLogo symbol={quote.symbol} size={32} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: colors.textPrimary, fontSize: 22 }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatUsdPrice(quote.priceUsd)}
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>current live price</Text>
          </View>
        </View>

        <View style={styles.rangeTrackWrap}>
          <View style={[styles.rangeBaseLine, { backgroundColor: colors.border }]} />
          <View
            style={[
              styles.rangeBand,
              {
                backgroundColor: colors.accentSoft,
                borderColor: colors.accent,
              },
            ]}
          />
          <View
            style={[
              styles.rangeNeedle,
              {
                left: `${pricePosPct}%`,
                backgroundColor: colors.textPrimary,
              },
            ]}
          />
        </View>

        <View style={styles.rangeEnds}>
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 11 }]}>
            L {formatUsdPrice(low)}
          </Text>
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 11 }]}>
            H {formatUsdPrice(high)}
          </Text>
        </View>

        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: SPACING.sm }]}>
          {entryPriceUsd
            ? `Your Entry: ${formatUsdPrice(entryPriceUsd)} · Tap for chart`
            : 'Tap to inspect 1D–1Y live trend chart'}
        </Text>
      </BentoTile>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/*  6. Signature Solid Accent Highlight Tile (matches Staking neon card)      */
/* -------------------------------------------------------------------------- */

export function BentoAccentHighlightTile({
  title,
  badgeLabel,
  bigMetric,
  bigSubtitle,
  progressLabel,
  progressValue,
  progressPct,
  rows,
  footerLabel,
  footerValue,
  footerSub,
  ctaLabel,
  onPressCta,
}: {
  title: string;
  badgeLabel: string;
  bigMetric: string;
  bigSubtitle: string;
  progressLabel: string;
  progressValue: string;
  progressPct: number;
  rows: readonly { label: string; value: string }[];
  footerLabel: string;
  footerValue: string;
  footerSub: string;
  ctaLabel: string;
  onPressCta: () => void;
}) {
  const { colors } = useTheme();
  const ink = colors.onAccent;
  const softInkBg =
    ink === '#FFFFFF' ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
  const miniBars = [0.45, 0.62, 0.54, 0.72, 0.66, 0.84, 0.78, 0.91, 0.86, 1];

  return (
    <View
      style={[
        styles.accentTile,
        { backgroundColor: colors.accent },
      ]}
    >
      <View style={styles.accentHeader}>
        <Text style={[TYPOGRAPHY.callout, { color: ink, opacity: 0.8, fontWeight: '700' }]}>
          {title}
        </Text>
        <View style={[styles.accentBadge, { backgroundColor: softInkBg }]}>
          <View style={[styles.accentBadgeDot, { backgroundColor: ink }]} />
          <Text style={[TYPOGRAPHY.caption, { color: ink, fontWeight: '700', fontSize: 11 }]}>
            {badgeLabel}
          </Text>
        </View>
      </View>

      <Text
        style={[
          TYPOGRAPHY.pageTitle,
          TABULAR_NUMS,
          { color: ink, fontSize: 42, lineHeight: 46, marginTop: SPACING.md },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {bigMetric}
      </Text>
      <Text style={[TYPOGRAPHY.caption, { color: ink, opacity: 0.78, fontWeight: '600', marginTop: 4 }]}>
        {bigSubtitle}
      </Text>

      {/* Progress Box */}
      <View style={[styles.accentBox, { backgroundColor: softInkBg }]}>
        <View style={styles.accentBoxRow}>
          <Text style={[TYPOGRAPHY.caption, { color: ink, opacity: 0.78, fontWeight: '600' }]}>
            {progressLabel}
          </Text>
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: ink, fontWeight: '700' }]}>
            {progressValue}
          </Text>
        </View>
        <View style={[styles.accentTrack, { backgroundColor: softInkBg }]}>
          <View
            style={[
              styles.accentFill,
              {
                width: `${Math.max(6, Math.min(100, Math.round(progressPct)))}%`,
                backgroundColor: ink,
              },
            ]}
          />
        </View>
      </View>

      {/* Key-value details */}
      <View style={styles.accentRows}>
        {rows.map((r) => (
          <View key={r.label} style={styles.accentBoxRow}>
            <Text style={[TYPOGRAPHY.caption, { color: ink, opacity: 0.75 }]}>{r.label}</Text>
            <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: ink, fontWeight: '700' }]}>
              {r.value}
            </Text>
          </View>
        ))}
      </View>

      {/* Bottom Metric + Spark Bars + Inverted CTA */}
      <View style={{ marginTop: 'auto', paddingTop: SPACING.md }}>
        <Text style={[TYPOGRAPHY.caption, { color: ink, opacity: 0.75, fontWeight: '600' }]}>
          {footerLabel}
        </Text>
        <Text
          style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: ink, fontSize: 20, marginTop: 2 }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {footerValue}
        </Text>
        <Text style={[TYPOGRAPHY.caption, { color: ink, opacity: 0.75 }]}>{footerSub}</Text>

        <View style={styles.miniBarsRow}>
          {miniBars.map((h, i) => (
            <View
              key={i}
              style={[
                styles.miniBar,
                {
                  height: `${Math.round(h * 100)}%`,
                  backgroundColor: ink,
                  opacity: 0.16 + (i / miniBars.length) * 0.5,
                },
              ]}
            />
          ))}
        </View>

        <Pressable
          onPress={() => {
            haptics.selection();
            onPressCta();
          }}
          style={({ pressed }) => [
            styles.accentCta,
            { backgroundColor: ink, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[TYPOGRAPHY.callout, { color: colors.accent, fontWeight: '700' }]}>
            {ctaLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  segBar: {
    flexDirection: 'row',
    gap: 4,
    height: 32,
    marginTop: SPACING.sm + 4,
  },
  segPiece: {
    borderRadius: 8,
    height: '100%',
  },
  legendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  legendItem: {
    width: '46%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rangePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  rangeTrackWrap: {
    position: 'relative',
    height: 36,
    justifyContent: 'center',
    marginTop: SPACING.md,
  },
  rangeBaseLine: {
    height: 2,
    borderRadius: 1,
    width: '100%',
  },
  rangeBand: {
    position: 'absolute',
    left: '14%',
    right: '14%',
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
  },
  rangeNeedle: {
    position: 'absolute',
    width: 3,
    height: 44,
    borderRadius: 2,
    marginLeft: -1.5,
  },
  rangeEnds: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
  },
  accentTile: {
    borderRadius: 24,
    padding: SPACING.md + 2,
    flex: 1,
  },
  accentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  accentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  accentBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  accentBox: {
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    marginTop: SPACING.md,
    gap: SPACING.xs + 2,
  },
  accentBoxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  accentTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  accentFill: {
    height: '100%',
    borderRadius: 3,
  },
  accentRows: {
    gap: 6,
    marginTop: SPACING.sm + 2,
  },
  miniBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    height: 38,
    marginTop: SPACING.sm + 4,
  },
  miniBar: {
    flex: 1,
    borderRadius: 4,
  },
  accentCta: {
    marginTop: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
