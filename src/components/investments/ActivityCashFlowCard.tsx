import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { Card, Divider } from '@/components/ui';
import {
  formatCryptoQuantity,
  formatExactCurrencyAmount,
  formatRelativeSyncTime,
  formatUsdPrice,
} from '@/components/investments/formatters';
import { CoinLogo } from '@/components/investments/CoinLogo';
import { SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type {
  BinanceTradeFill,
  BinanceTransferRecord,
  BinanceYieldRecord,
} from '@/types/investments';
import { haptics } from '@/utils/haptics';

type ActivityLedgerTab = 'trades' | 'transfers' | 'yield';

export interface ActivityCashFlowCardProps {
  scope: 'all' | 'manual' | 'automated';
  trades: readonly BinanceTradeFill[];
  transfers: readonly BinanceTransferRecord[];
  yieldRewards: readonly BinanceYieldRecord[];
  hasDepositsData: boolean;
  netDepositsExact: number;
  trueProfitExact: number | null;
  yield30dExact: number;
  feesExact: number;
  usdToBaseMultiplier: number;
  baseCurrency: string;
  masked: boolean;
  isDesktop: boolean;
}

export const ActivityCashFlowCard = React.memo(function ActivityCashFlowCard({
  scope,
  trades,
  transfers,
  yieldRewards,
  hasDepositsData,
  netDepositsExact,
  trueProfitExact,
  yield30dExact,
  feesExact,
  usdToBaseMultiplier,
  baseCurrency,
  masked,
  isDesktop,
}: ActivityCashFlowCardProps) {
  const { colors } = useTheme();
  const [activityTab, setActivityTab] = useState<ActivityLedgerTab>('trades');

  const trueProfitColor =
    trueProfitExact === null
      ? colors.textSecondary
      : trueProfitExact >= 0
        ? colors.income
        : colors.expense;

  const netDepositsText = hasDepositsData
    ? formatExactCurrencyAmount(netDepositsExact, baseCurrency, { masked })
    : '—';
  const trueProfitText =
    trueProfitExact !== null
      ? formatExactCurrencyAmount(trueProfitExact, baseCurrency, { masked, showSign: true })
      : '—';
  const yieldText =
    yield30dExact > 0
      ? formatExactCurrencyAmount(yield30dExact, baseCurrency, { masked, showSign: true })
      : '—';
  const feesText =
    feesExact > 0
      ? `-${formatExactCurrencyAmount(feesExact, baseCurrency, { masked })}`
      : '—';

  return (
    <Card style={[styles.panelCard, isDesktop && { flex: 1 }]}>
      <View style={[isDesktop ? styles.cardHeaderRow : styles.cardHeaderStacked]}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
          Activity &amp; Cash Flow
        </Text>
        <View
          style={[
            styles.rangeTabRow,
            !isDesktop && [styles.mobileSubTabBar, { borderBottomColor: colors.border }],
          ]}
        >
          {(
            [
              { key: 'trades', label: 'Trades' },
              { key: 'transfers', label: 'Transfers' },
              { key: 'yield', label: 'Yield' },
            ] as const
          ).map((t) => {
            const active = activityTab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => {
                  haptics.selection();
                  setActivityTab(t.key);
                }}
                style={[
                  styles.rangeTab,
                  active && { borderBottomColor: colors.textPrimary, borderBottomWidth: 2 },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    {
                      color: active ? colors.textPrimary : colors.textTertiary,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Cash Flow / Yield / Fees Summary: 4-col on desktop, 2x2 grid on phone/tablet */}
      {isDesktop ? (
        <View style={styles.miniMetricStrip}>
          <View style={styles.miniMetricCol}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
              Net Invested
            </Text>
            <Text
              style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {netDepositsText}
            </Text>
          </View>
          <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
          <View style={styles.miniMetricCol}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
              True Profit
            </Text>
            <Text
              style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: trueProfitColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {trueProfitText}
            </Text>
          </View>
          <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
          <View style={styles.miniMetricCol}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
              Yield (30D)
            </Text>
            <Text
              style={[
                TYPOGRAPHY.amountSm,
                TABULAR_NUMS,
                { color: yield30dExact > 0 ? colors.income : colors.textSecondary },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {yieldText}
            </Text>
          </View>
          <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
          <View style={styles.miniMetricCol}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
              Fees Paid
            </Text>
            <Text
              style={[
                TYPOGRAPHY.amountSm,
                TABULAR_NUMS,
                { color: feesExact > 0 ? colors.expense : colors.textSecondary },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {feesText}
            </Text>
          </View>
        </View>
      ) : (
        <View style={{ gap: SPACING.sm }}>
          <View style={styles.miniMetricStrip}>
            <View style={styles.miniMetricColMobile}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                Net Invested
              </Text>
              <Text
                style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {netDepositsText}
              </Text>
            </View>
            <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
            <View style={styles.miniMetricColMobileRight}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                True Profit
              </Text>
              <Text
                style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: trueProfitColor }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {trueProfitText}
              </Text>
            </View>
          </View>
          <Divider />
          <View style={styles.miniMetricStrip}>
            <View style={styles.miniMetricColMobile}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                Yield (30D)
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.amountSm,
                  TABULAR_NUMS,
                  { color: yield30dExact > 0 ? colors.income : colors.textSecondary },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {yieldText}
              </Text>
            </View>
            <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
            <View style={styles.miniMetricColMobileRight}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]} numberOfLines={1}>
                Fees Paid
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.amountSm,
                  TABULAR_NUMS,
                  { color: feesExact > 0 ? colors.expense : colors.textSecondary },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {feesText}
              </Text>
            </View>
          </View>
        </View>
      )}

      <Divider />

      {/* Ledger Rows */}
      {activityTab === 'trades' ? (
        trades.length === 0 ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, paddingVertical: SPACING.sm }]}>
            {scope === 'manual'
              ? 'Automated trade fills appear when Binance or a broker API is connected.'
              : 'No trade fills synced yet. Refresh Binance to load recent executions.'}
          </Text>
        ) : (
          <View style={{ gap: SPACING.xs + 2 }}>
            <View style={styles.attribTableHead}>
              <Text style={[styles.microHeader, { color: colors.textTertiary, flex: 1 }]}>
                EXECUTION
              </Text>
              <Text style={[styles.microHeader, { color: colors.textTertiary, textAlign: 'right' }]}>
                VALUE / FEE
              </Text>
            </View>
            {trades.slice(0, 6).map((tr) => {
              const isBuy = tr.side === 'BUY';
              return (
                <View key={tr.id} style={styles.ledgerRow}>
                  <CoinLogo symbol={tr.asset} size={26} />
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
                        {tr.side}
                      </Text>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        {tr.asset}
                      </Text>
                    </View>
                    <Text
                      style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 11 }]}
                      numberOfLines={1}
                    >
                      {masked ? '••••' : formatCryptoQuantity(tr.quantity)} @ {formatUsdPrice(tr.priceUsd)} ·{' '}
                      {formatRelativeSyncTime(new Date(tr.timestamp).toISOString())}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', flexShrink: 0, gap: 1 }}>
                    <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                      {formatExactCurrencyAmount(tr.quoteUsd * usdToBaseMultiplier, baseCurrency, {
                        masked,
                      })}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 11 }]}>
                      Fee {formatExactCurrencyAmount(tr.feeUsd * usdToBaseMultiplier, baseCurrency, { masked })}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )
      ) : activityTab === 'transfers' ? (
        transfers.length === 0 ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, paddingVertical: SPACING.sm }]}>
            No deposits or withdrawals recorded in the last 90 days.
          </Text>
        ) : (
          <View style={{ gap: SPACING.xs + 2 }}>
            <View style={styles.attribTableHead}>
              <Text style={[styles.microHeader, { color: colors.textTertiary, flex: 1 }]}>
                TRANSFER
              </Text>
              <Text style={[styles.microHeader, { color: colors.textTertiary, textAlign: 'right' }]}>
                AMOUNT
              </Text>
            </View>
            {transfers.slice(0, 6).map((tr) => {
              const isDeposit = tr.kind === 'deposit';
              return (
                <View key={tr.id} style={styles.ledgerRow}>
                  <CoinLogo symbol={tr.asset} size={26} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      {isDeposit ? 'Deposit' : 'Withdrawal'} · {tr.asset}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
                      {tr.status} · {formatRelativeSyncTime(new Date(tr.timestamp).toISOString())}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 1 }}>
                    <Text
                      style={[
                        TYPOGRAPHY.amountSm,
                        TABULAR_NUMS,
                        { color: isDeposit ? colors.income : colors.expense },
                      ]}
                    >
                      {formatExactCurrencyAmount(
                        (isDeposit ? 1 : -1) * tr.valueUsd * usdToBaseMultiplier,
                        baseCurrency,
                        { masked, showSign: true },
                      )}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 11 }]}>
                      {masked ? '••••' : `${formatCryptoQuantity(tr.amount)} ${tr.asset}`}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )
      ) : yieldRewards.length === 0 ? (
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, paddingVertical: SPACING.sm }]}>
          No Simple Earn or staking payouts recorded in the last 30 days.
        </Text>
      ) : (
        <View style={{ gap: SPACING.xs + 2 }}>
          <View style={styles.attribTableHead}>
            <Text style={[styles.microHeader, { color: colors.textTertiary, flex: 1 }]}>
              REWARD
            </Text>
            <Text style={[styles.microHeader, { color: colors.textTertiary, textAlign: 'right' }]}>
              EARNED
            </Text>
          </View>
          {yieldRewards.slice(0, 6).map((y) => (
            <View key={y.id} style={styles.ledgerRow}>
              <CoinLogo symbol={y.asset} size={26} />
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                  {y.asset} · Simple Earn
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, fontSize: 11 }]}>
                  {formatRelativeSyncTime(new Date(y.timestamp).toISOString())}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 1 }}>
                <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.income }]}>
                  {formatExactCurrencyAmount(y.valueUsd * usdToBaseMultiplier, baseCurrency, {
                    masked,
                    showSign: true,
                  })}
                </Text>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 11 }]}>
                  {masked ? '••••' : `${formatCryptoQuantity(y.amount)} ${y.asset}`}
                </Text>
              </View>
            </View>
          ))}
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
  cardHeaderStacked: {
    gap: SPACING.xs + 2,
  },
  rangeTabRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  rangeTab: {
    paddingBottom: 6,
  },
  mobileSubTabBar: {
    gap: SPACING.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  kpiVertDivider: {
    width: StyleSheet.hairlineWidth,
  },
  miniMetricStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  miniMetricCol: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: SPACING.xs + 2,
    gap: 2,
  },
  miniMetricColMobile: {
    flex: 1,
    minWidth: 0,
    paddingRight: SPACING.sm,
    gap: 2,
  },
  miniMetricColMobileRight: {
    flex: 1,
    minWidth: 0,
    paddingLeft: SPACING.sm,
    gap: 2,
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
});
