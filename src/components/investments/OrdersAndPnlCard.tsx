import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { Card, Divider } from '@/components/ui';
import {
  formatCryptoQuantity,
  formatExactCurrencyAmount,
  formatUsdPrice,
} from '@/components/investments/formatters';
import { CoinLogo } from '@/components/investments/CoinLogo';
import { SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { BinanceOpenOrder } from '@/types/investments';

export interface OrdersAndPnlCardProps {
  hasUnrealized: boolean;
  unrealizedExact: number;
  realizedExact: number;
  yield30dExact: number;
  feesExact: number;
  netPnlExact: number;
  openOrders: readonly BinanceOpenOrder[];
  usdToBaseMultiplier: number;
  baseCurrency: string;
  masked: boolean;
  isDesktop: boolean;
}

export const OrdersAndPnlCard = React.memo(function OrdersAndPnlCard({
  hasUnrealized,
  unrealizedExact,
  realizedExact,
  yield30dExact,
  feesExact,
  netPnlExact,
  openOrders,
  usdToBaseMultiplier,
  baseCurrency,
  masked,
  isDesktop,
}: OrdersAndPnlCardProps) {
  const { colors } = useTheme();

  return (
    <Card style={[styles.panelCard, isDesktop && { flex: 1 }]}>
      <View style={styles.cardHeaderRow}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
          Net P&amp;L &amp; Open Orders
        </Text>
        <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
          {openOrders.length} open
        </Text>
      </View>

      {/* Gross vs Net P&L Breakdown */}
      <View style={{ gap: 8 }}>
        <View style={styles.kvRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Unrealized P&amp;L</Text>
          <Text
            style={[
              TYPOGRAPHY.amountSm,
              TABULAR_NUMS,
              {
                color: !hasUnrealized
                  ? colors.textSecondary
                  : unrealizedExact >= 0
                    ? colors.income
                    : colors.expense,
              },
            ]}
          >
            {hasUnrealized
              ? formatExactCurrencyAmount(unrealizedExact, baseCurrency, {
                  masked,
                  showSign: true,
                })
              : '—'}
          </Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Realized P&amp;L</Text>
          <Text
            style={[
              TYPOGRAPHY.amountSm,
              TABULAR_NUMS,
              {
                color:
                  realizedExact === 0
                    ? colors.textSecondary
                    : realizedExact > 0
                      ? colors.income
                      : colors.expense,
              },
            ]}
          >
            {realizedExact !== 0
              ? formatExactCurrencyAmount(realizedExact, baseCurrency, {
                  masked,
                  showSign: true,
                })
              : '—'}
          </Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
            Passive Yield (30D)
          </Text>
          <Text
            style={[
              TYPOGRAPHY.amountSm,
              TABULAR_NUMS,
              { color: yield30dExact > 0 ? colors.income : colors.textSecondary },
            ]}
          >
            {yield30dExact > 0
              ? formatExactCurrencyAmount(yield30dExact, baseCurrency, {
                  masked,
                  showSign: true,
                })
              : '—'}
          </Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Trading Fees</Text>
          <Text
            style={[
              TYPOGRAPHY.amountSm,
              TABULAR_NUMS,
              { color: feesExact > 0 ? colors.expense : colors.textSecondary },
            ]}
          >
            {feesExact > 0
              ? formatExactCurrencyAmount(-feesExact, baseCurrency, { masked, showSign: true })
              : '—'}
          </Text>
        </View>
        <Divider />
        <View style={styles.kvRow}>
          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
            Net P&amp;L
          </Text>
          <Text
            style={[
              TYPOGRAPHY.callout,
              TABULAR_NUMS,
              {
                fontWeight: '700',
                color: netPnlExact >= 0 ? colors.income : colors.expense,
              },
            ]}
          >
            {hasUnrealized || realizedExact !== 0 || yield30dExact > 0
              ? formatExactCurrencyAmount(netPnlExact, baseCurrency, {
                  masked,
                  showSign: true,
                })
              : '—'}
          </Text>
        </View>
      </View>

      <Divider />

      {/* Open Orders & Pending Limit / Stop Targets */}
      <View style={{ gap: SPACING.xs + 2 }}>
        <Text style={[styles.microHeader, { color: colors.textTertiary }]}>
          OPEN ORDERS ({openOrders.length})
        </Text>
        {openOrders.length === 0 ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            No active open limit or stop orders.
          </Text>
        ) : (
          openOrders.slice(0, 5).map((ord) => {
            const isBuy = ord.side === 'BUY';
            return (
              <View key={ord.id} style={styles.ledgerRow}>
                <CoinLogo symbol={ord.asset} size={26} />
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <View style={styles.ledgerTitleLine}>
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: isBuy ? colors.income : colors.expense,
                          fontWeight: '700',
                          minWidth: 30,
                        },
                      ]}
                    >
                      {ord.side}
                    </Text>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {ord.asset}
                    </Text>
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textTertiary, flexShrink: 1 }]}
                      numberOfLines={1}
                    >
                      {ord.orderType}
                    </Text>
                  </View>
                  <Text
                    style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary, fontSize: 11 }]}
                    numberOfLines={1}
                  >
                    Target {formatUsdPrice(ord.priceUsd)} ·{' '}
                    {masked ? '••••' : `${formatCryptoQuantity(ord.quantity)} ${ord.asset}`}
                  </Text>
                </View>
                <Text
                  style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary, flexShrink: 0 }]}
                >
                  {formatExactCurrencyAmount(ord.totalUsd * usdToBaseMultiplier, baseCurrency, {
                    masked,
                  })}
                </Text>
              </View>
            );
          })
        )}
      </View>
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
  microHeader: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  ledgerTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingVertical: 4,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
});
