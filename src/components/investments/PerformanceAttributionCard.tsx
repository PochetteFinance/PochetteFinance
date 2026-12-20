import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/Typography';
import { Card, Divider } from '@/components/ui';
import { formatExactCurrencyAmount, formatSignedPct } from '@/components/investments/formatters';
import { CoinLogo } from '@/components/investments/CoinLogo';
import { SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export interface AttributionPositionRow {
  key: string;
  label: string;
  subLabel: string;
  symbol: string | null;
  gainExact: number | null;
  pct: number | null;
}

export interface PerformanceAttributionCardProps {
  rows: readonly AttributionPositionRow[];
  maxAbsPct: number;
  headerBadge: string;
  baseCurrency: string;
  masked: boolean;
  isDesktop: boolean;
  onSelectSymbol: (symbol: string) => void;
}

export const PerformanceAttributionCard = React.memo(function PerformanceAttributionCard({
  rows,
  maxAbsPct,
  headerBadge,
  baseCurrency,
  masked,
  isDesktop,
  onSelectSymbol,
}: PerformanceAttributionCardProps) {
  const { colors } = useTheme();

  return (
    <Card style={[styles.panelCard, isDesktop && { flex: 1 }]}>
      <View style={styles.cardHeaderRow}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
          Performance Attribution
        </Text>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
          {headerBadge}
        </Text>
      </View>

      {rows.length === 0 ? (
        <View style={styles.emptyHint}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center' }]}>
            No return data in this scope yet.
          </Text>
        </View>
      ) : (
        <View style={{ gap: SPACING.sm }}>
          <View style={styles.attribTableHead}>
            <Text style={[styles.microHeader, { color: colors.textTertiary, flex: 1 }]}>ASSET</Text>
            <Text style={[styles.microHeader, { color: colors.textTertiary, textAlign: 'right' }]}>
              RETURN
            </Text>
          </View>
          <Divider />
          {rows.map((row) => {
            const pct = row.pct ?? 0;
            const isUp = pct >= 0;
            const barWidthPct = Math.max(
              5,
              Math.round((Math.abs(pct) / maxAbsPct) * 100),
            );
            return (
              <Pressable
                key={row.key}
                onPress={() => {
                  if (row.symbol) {
                    haptics.selection();
                    onSelectSymbol(row.symbol);
                  }
                }}
                style={({ pressed }) => [styles.attribRow, pressed && { opacity: 0.75 }]}
              >
                <View style={styles.attribHeader}>
                  <View style={styles.attribLeft}>
                    {row.symbol ? <CoinLogo symbol={row.symbol} size={22} /> : null}
                    <Text
                      style={[
                        TYPOGRAPHY.callout,
                        { color: colors.textPrimary, fontWeight: '600', flexShrink: 1 },
                      ]}
                      numberOfLines={1}
                    >
                      {row.label}
                    </Text>
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.textTertiary, flexShrink: 1 },
                      ]}
                      numberOfLines={1}
                    >
                      {row.subLabel}
                    </Text>
                  </View>
                  <View style={styles.attribRight}>
                    {row.gainExact !== null ? (
                      <Text
                        style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                      >
                        {formatExactCurrencyAmount(row.gainExact, baseCurrency, {
                          masked,
                          showSign: true,
                        })}
                      </Text>
                    ) : null}
                    <Text
                      style={[
                        TYPOGRAPHY.amountSm,
                        TABULAR_NUMS,
                        {
                          color: isUp ? colors.income : colors.expense,
                          minWidth: 56,
                          textAlign: 'right',
                        },
                      ]}
                    >
                      {formatSignedPct(pct)}
                    </Text>
                  </View>
                </View>
                <View
                  style={[
                    styles.attribTrack,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <LinearGradient
                    colors={
                      isUp
                        ? ['#059669', '#10B981', '#34D399']
                        : ['#BE123C', '#F43F5E', '#FB7185']
                    }
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={[styles.attribFill, { width: `${barWidthPct}%` }]}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  panelCard: {
    gap: SPACING.sm + 4,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  emptyHint: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attribTableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  microHeader: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  attribRow: {
    gap: 5,
  },
  attribHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  attribLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  attribRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  attribTrack: {
    height: 6,
    borderRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  attribFill: {
    height: '100%',
    borderRadius: 3,
  },
});
