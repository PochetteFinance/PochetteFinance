import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import {
  ArrowDownLeft,
  Plus,
  RefreshCw,
  Star,
  WifiOff,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button, Card, Divider } from '@/components/ui';
import { ScrubLineChart } from '@/components/charts';
import { getCoinDisplayName } from '@/services/investments/cryptoCatalog';
import { CoinLogo } from './CoinLogo';
import { fetchCoinChart } from '@/services/investments/marketApi';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { TimeSeriesPoint } from '@/types/analytics';
import type {
  BinanceAssetCostBasis,
  BinanceHolding,
  BinanceOpenOrder,
  BinanceTradeFill,
  CoinChartInterval,
  CoinChartPoint,
  CoinMarketQuote,
  ManualInvestment,
} from '@/types/investments';
import { haptics } from '@/utils/haptics';
import {
  formatCompactUsd,
  formatCryptoQuantity,
  formatRelativeSyncTime,
  formatSignedPct,
  formatUsdPrice,
} from './formatters';

const INTERVAL_OPTIONS: readonly { value: CoinChartInterval; label: string }[] = [
  { value: '1D', label: '1D' },
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: '3M', label: '3M' },
  { value: '1Y', label: '1Y' },
];

export interface CoinDetailSheetProps {
  visible: boolean;
  symbol: string | null;
  quote: CoinMarketQuote | null;
  /** Optional manual holding for this coin — shows Entry Price line & Position P/L */
  holding?: ManualInvestment | null;
  /** Optional read-only Binance holdings for this coin */
  binanceHoldings?: readonly BinanceHolding[];
  /** Total Binance portfolio USD value (used to compute share %) */
  binanceTotalUsd?: number;
  /** Optional Binance cost basis / realized P&L / fees for this coin */
  costBasis?: BinanceAssetCostBasis | null;
  /** Optional recent trade fills (automatically filtered to this symbol) */
  trades?: readonly BinanceTradeFill[];
  /** Optional open orders (automatically filtered to this symbol) */
  openOrders?: readonly BinanceOpenOrder[];
  /** When true, strictly hides all Buy/Add/Sell actions (read-only mode) */
  readOnly?: boolean;
  isStarred: boolean;
  isOnline: boolean;
  masked?: boolean;
  onClose: () => void;
  onToggleStar: (symbol: string) => void;
  onAddHolding?: (symbol: string) => void;
  onBuyMore?: (holding: ManualInvestment) => void;
  onSell?: (holding: ManualInvestment) => void;
}

export function CoinDetailSheet({
  visible,
  symbol,
  quote,
  holding = null,
  binanceHoldings = [],
  binanceTotalUsd = 0,
  costBasis = null,
  trades = [],
  openOrders = [],
  readOnly = false,
  isStarred,
  isOnline,
  masked = false,
  onClose,
  onToggleStar,
  onAddHolding,
  onBuyMore,
  onSell,
}: CoinDetailSheetProps) {
  const { colors } = useTheme();
  const [interval, setInterval] = useState<CoinChartInterval>('1M');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [chartState, setChartState] = useState<{
    key: string;
    points: CoinChartPoint[];
    error: string | null;
  }>({ key: '', points: [], error: null });

  const requestKey = visible && symbol ? `${symbol}:${interval}:${reloadNonce}` : '';

  useEffect(() => {
    if (!requestKey || !symbol || !isOnline) return;
    let active = true;
    fetchCoinChart(symbol, interval)
      .then((next) => {
        if (active) {
          setChartState({ key: requestKey, points: next, error: null });
        }
      })
      .catch((err) => {
        if (active) {
          setChartState({
            key: requestKey,
            points: [],
            error: err instanceof Error ? err.message : 'Unable to load chart right now.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [requestKey, symbol, interval, isOnline]);

  const points = useMemo(
    () => (chartState.key === requestKey ? chartState.points : []),
    [chartState, requestKey],
  );
  const error = !isOnline
    ? 'Connect to the internet to load live historical trend charts.'
    : chartState.key === requestKey
      ? chartState.error
      : null;
  const loading = Boolean(requestKey && isOnline && chartState.key !== requestKey);

  // Dynamic precision multiplier so sub-cent coins (SHIB, PEPE, BONK) and sub-$1
  // coins (DOGE, XRP, ADA) render smooth charts instead of flattening to $0.00.
  const chartScale = useMemo(() => {
    const maxPrice = points.reduce((m, p) => Math.max(m, p.priceUsd), 0);
    if (maxPrice > 0 && maxPrice < 0.01) return 1_000_000_000;
    if (maxPrice > 0 && maxPrice < 1) return 1_000_000;
    if (maxPrice > 0 && maxPrice < 100) return 10_000;
    return 100;
  }, [points]);

  const series: TimeSeriesPoint[] = useMemo(() => {
    return points.map((p, idx) => ({
      key: `${p.timestamp}-${idx}`,
      dateIso: new Date(p.timestamp).toISOString(),
      label: p.label,
      valueMinor: Math.round(p.priceUsd * chartScale),
    }));
  }, [points, chartScale]);

  const formatScaledUsd = useCallback(
    (scaledValue: number) => formatUsdPrice(scaledValue / chartScale),
    [chartScale],
  );

  const intervalChangePct = useMemo(() => {
    if (points.length < 2) return null;
    const first = points[0].priceUsd;
    const last = points[points.length - 1].priceUsd;
    if (!first || first <= 0) return null;
    return ((last - first) / first) * 100;
  }, [points]);

  const effectiveEntryUsd = useMemo(() => {
    if (holding?.avgBuyPriceUsd && holding.avgBuyPriceUsd > 0) {
      return holding.avgBuyPriceUsd;
    }
    if (costBasis?.avgEntryPriceUsd && costBasis.avgEntryPriceUsd > 0) {
      return costBasis.avgEntryPriceUsd;
    }
    return null;
  }, [holding, costBasis]);

  const entryReferenceLine = useMemo(() => {
    if (!effectiveEntryUsd) return null;
    return {
      valueMinor: Math.round(effectiveEntryUsd * chartScale),
      label: `Entry ${formatUsdPrice(effectiveEntryUsd)}`,
      color: colors.accent,
    };
  }, [effectiveEntryUsd, chartScale, colors.accent]);

  const binancePositionStats = useMemo(() => {
    if (!symbol || binanceHoldings.length === 0) return null;
    const sym = symbol.toUpperCase();
    const matching = binanceHoldings.filter((h) => h.asset.toUpperCase() === sym && h.total > 0);
    if (matching.length === 0) return null;
    const totalQty = matching.reduce((s, h) => s + h.total, 0);
    const totalValueUsd = matching.reduce((s, h) => s + h.valueUsd, 0);
    const wallets = Array.from(new Set(matching.map((h) => h.wallet))).map((w) =>
      w === 'spot' ? 'Spot' : w === 'funding' ? 'Funding' : 'Earn',
    );
    const sharePct = binanceTotalUsd > 0 ? (totalValueUsd / binanceTotalUsd) * 100 : 0;
    const livePrice = quote?.priceUsd ?? matching[0]?.priceUsd ?? null;
    const avgEntryUsd = costBasis?.avgEntryPriceUsd ?? null;
    const unrealizedUsd =
      avgEntryUsd && avgEntryUsd > 0 && livePrice != null
        ? (livePrice - avgEntryUsd) * totalQty
        : null;
    const unrealizedPct =
      avgEntryUsd && avgEntryUsd > 0 && livePrice != null
        ? ((livePrice - avgEntryUsd) / avgEntryUsd) * 100
        : null;
    return {
      totalQty,
      totalValueUsd,
      wallets,
      sharePct,
      avgEntryUsd,
      unrealizedUsd,
      unrealizedPct,
      realizedPnlUsd: costBasis?.realizedPnlUsd ?? 0,
      feesPaidUsd: costBasis?.feesPaidUsd ?? 0,
    };
  }, [symbol, binanceHoldings, binanceTotalUsd, quote, costBasis]);

  const positionStats = useMemo(() => {
    if (!holding || holding.quantity == null || holding.quantity <= 0) return null;
    const livePrice = quote?.priceUsd ?? null;
    const currentValueUsd = livePrice != null ? holding.quantity * livePrice : null;
    const investedUsd =
      holding.avgBuyPriceUsd != null && holding.avgBuyPriceUsd > 0
        ? holding.quantity * holding.avgBuyPriceUsd
        : null;
    const pnlUsd =
      currentValueUsd != null && investedUsd != null ? currentValueUsd - investedUsd : null;
    const pnlPct =
      pnlUsd != null && investedUsd != null && investedUsd > 0
        ? (pnlUsd / investedUsd) * 100
        : null;
    return {
      qty: holding.quantity,
      avgEntryUsd: holding.avgBuyPriceUsd,
      currentValueUsd,
      investedUsd,
      pnlUsd,
      pnlPct,
    };
  }, [holding, quote]);

  const coinTrades = useMemo(() => {
    if (!symbol) return [];
    const sym = symbol.toUpperCase();
    return trades.filter((t) => t.asset.toUpperCase() === sym).slice(0, 5);
  }, [symbol, trades]);

  const coinOrders = useMemo(() => {
    if (!symbol) return [];
    const sym = symbol.toUpperCase();
    return openOrders.filter((o) => o.asset.toUpperCase() === sym).slice(0, 4);
  }, [symbol, openOrders]);

  if (!symbol) return null;

  const upperSymbol = symbol.toUpperCase();
  const coinName = quote?.name || getCoinDisplayName(upperSymbol);
  const displayPct = intervalChangePct ?? quote?.change24hPct ?? 0;
  const isUp = displayPct >= 0;
  const rangePct =
    quote && quote.high24hUsd > quote.low24hUsd
      ? Math.max(
          0,
          Math.min(100, ((quote.priceUsd - quote.low24hUsd) / (quote.high24hUsd - quote.low24hUsd)) * 100),
        )
      : 50;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={`${coinName} · ${upperSymbol}`}
      subtitle={
        quote
          ? `${isOnline ? 'Live' : 'Cached'} · Updated ${formatRelativeSyncTime(quote.fetchedAt)}`
          : isOnline
            ? 'Market data'
            : 'Offline · cached'
      }
      maxHeightPct={0.92}
    >
      <View style={styles.content}>
        {/* Hero Price Row */}
        <View style={styles.priceRow}>
          <View style={styles.priceLeft}>
            <CoinLogo symbol={upperSymbol} size={42} />
            <View style={{ gap: 2 }}>
              <Text style={[TYPOGRAPHY.pageTitle, TABULAR_NUMS, { color: colors.textPrimary }]}>
                {quote ? formatUsdPrice(quote.priceUsd) : '—'}
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  TABULAR_NUMS,
                  { color: isUp ? colors.income : colors.expense, fontWeight: '600' },
                ]}
              >
                {formatSignedPct(displayPct)}
                <Text style={{ color: colors.textTertiary, fontWeight: '400' }}>
                  {` · ${interval}`}
                </Text>
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => {
              haptics.selection();
              onToggleStar(upperSymbol);
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isStarred ? `Remove ${upperSymbol} from watchlist` : `Add ${upperSymbol} to watchlist`
            }
            style={[
              styles.starBtn,
              {
                backgroundColor: isStarred ? colors.accentSoft : colors.surfaceSubtle,
                borderColor: isStarred ? colors.accent : colors.border,
              },
            ]}
          >
            <Star
              size={17}
              color={isStarred ? colors.accent : colors.textSecondary}
              fill={isStarred ? colors.accent : 'transparent'}
              strokeWidth={2}
            />
          </Pressable>
        </View>

        {/* Chart Section with Minimal Underline Interval Tabs */}
        <Card style={styles.sectionCard}>
          <View style={[styles.intervalBar, { borderBottomColor: colors.border }]}>
            {INTERVAL_OPTIONS.map((opt) => {
              const active = interval === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    haptics.selection();
                    setInterval(opt.value);
                  }}
                  style={[
                    styles.intervalTab,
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
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {!isOnline && points.length === 0 ? (
            <View style={styles.stateBox}>
              <WifiOff size={20} color={colors.textTertiary} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, textAlign: 'center' }]}>
                Offline — live charts require an internet connection.
              </Text>
            </View>
          ) : loading && points.length === 0 ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color={colors.accent} />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                Loading {interval} price history…
              </Text>
            </View>
          ) : error && points.length === 0 ? (
            <View style={styles.stateBox}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, textAlign: 'center' }]}>
                {error}
              </Text>
              <Button
                title="Retry"
                size="sm"
                variant="secondary"
                leftElement={<RefreshCw size={14} color={colors.textPrimary} />}
                onPress={() => setReloadNonce((n) => n + 1)}
              />
            </View>
          ) : (
            <ScrubLineChart
              data={series}
              currencyCode="USD"
              height={186}
              hideBalances={false}
              formatValue={formatScaledUsd}
              lineColor={isUp ? colors.income : colors.expense}
              referenceLine={masked ? null : entryReferenceLine}
              emptyLabel="No chart points available"
            />
          )}

          {/* 24h Range Meter */}
          {quote && quote.high24hUsd > quote.low24hUsd ? (
            <View style={styles.rangeWrap}>
              <View style={styles.rangeLabels}>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                  24h L {formatUsdPrice(quote.low24hUsd)}
                </Text>
                <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                  24h H {formatUsdPrice(quote.high24hUsd)}
                </Text>
              </View>
              <View style={[styles.rangeTrack, { backgroundColor: colors.surfaceSubtle }]}>
                <View
                  style={[
                    styles.rangeFill,
                    {
                      width: `${rangePct}%`,
                      backgroundColor: isUp ? colors.income : colors.expense,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.rangeThumb,
                    {
                      left: `${rangePct}%`,
                      backgroundColor: colors.textPrimary,
                      borderColor: colors.surface,
                    },
                  ]}
                />
              </View>
            </View>
          ) : null}
        </Card>

        {/* Manual Position Table */}
        {positionStats && holding ? (
          <Card padding="none" style={styles.tableCard}>
            <View style={styles.tableHeader}>
              <Text style={[styles.sectionEyebrow, { color: colors.textTertiary }]}>
                YOUR POSITION · MANUAL
              </Text>
              {positionStats.pnlPct !== null ? (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    TABULAR_NUMS,
                    {
                      color: positionStats.pnlPct >= 0 ? colors.income : colors.expense,
                      fontWeight: '700',
                    },
                  ]}
                >
                  {formatSignedPct(positionStats.pnlPct)}
                </Text>
              ) : null}
            </View>
            <Divider />
            <View style={styles.twoColRow}>
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Quantity</Text>
                <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                  {masked ? '••••' : `${formatCryptoQuantity(positionStats.qty)} ${upperSymbol}`}
                </Text>
              </View>
              <View style={[styles.vertDivider, { backgroundColor: colors.border }]} />
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Avg Entry</Text>
                <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.accent }]}>
                  {positionStats.avgEntryUsd ? formatUsdPrice(positionStats.avgEntryUsd) : '—'}
                </Text>
              </View>
            </View>
            <Divider />
            <View style={styles.twoColRow}>
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Market Value</Text>
                <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                  {masked
                    ? '••••'
                    : positionStats.currentValueUsd != null
                      ? formatUsdPrice(positionStats.currentValueUsd)
                      : '—'}
                </Text>
              </View>
              <View style={[styles.vertDivider, { backgroundColor: colors.border }]} />
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Unrealized P&amp;L</Text>
                <Text
                  style={[
                    TYPOGRAPHY.amountSm,
                    TABULAR_NUMS,
                    {
                      color:
                        positionStats.pnlUsd == null
                          ? colors.textSecondary
                          : positionStats.pnlUsd >= 0
                            ? colors.income
                            : colors.expense,
                    },
                  ]}
                >
                  {masked
                    ? '••••'
                    : positionStats.pnlUsd != null
                      ? `${positionStats.pnlUsd >= 0 ? '+' : '-'}${formatUsdPrice(
                          Math.abs(positionStats.pnlUsd),
                        )}`
                      : '—'}
                </Text>
              </View>
            </View>
          </Card>
        ) : null}

        {/* Automated Binance Position Table */}
        {binancePositionStats ? (
          <Card padding="none" style={styles.tableCard}>
            <View style={styles.tableHeader}>
              <Text style={[styles.sectionEyebrow, { color: colors.textTertiary }]}>
                BINANCE POSITION · {binancePositionStats.wallets.join(' / ').toUpperCase()}
              </Text>
              <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                {binancePositionStats.sharePct.toFixed(1)}% weight
              </Text>
            </View>
            <Divider />
            <View style={styles.twoColRow}>
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Balance</Text>
                <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                  {masked
                    ? '••••'
                    : `${formatCryptoQuantity(binancePositionStats.totalQty)} ${upperSymbol}`}
                </Text>
              </View>
              <View style={[styles.vertDivider, { backgroundColor: colors.border }]} />
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Value (USD)</Text>
                <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                  {masked ? '••••' : formatUsdPrice(binancePositionStats.totalValueUsd)}
                </Text>
              </View>
            </View>
            <Divider />
            <View style={styles.twoColRow}>
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Avg Entry</Text>
                <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.accent }]}>
                  {binancePositionStats.avgEntryUsd
                    ? formatUsdPrice(binancePositionStats.avgEntryUsd)
                    : '—'}
                </Text>
              </View>
              <View style={[styles.vertDivider, { backgroundColor: colors.border }]} />
              <View style={styles.cell}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Unrealized P&amp;L</Text>
                <Text
                  style={[
                    TYPOGRAPHY.amountSm,
                    TABULAR_NUMS,
                    {
                      color:
                        binancePositionStats.unrealizedUsd == null
                          ? colors.textSecondary
                          : binancePositionStats.unrealizedUsd >= 0
                            ? colors.income
                            : colors.expense,
                    },
                  ]}
                >
                  {masked
                    ? '••••'
                    : binancePositionStats.unrealizedUsd != null
                      ? `${binancePositionStats.unrealizedUsd >= 0 ? '+' : '-'}${formatUsdPrice(
                          Math.abs(binancePositionStats.unrealizedUsd),
                        )}`
                      : '—'}
                </Text>
              </View>
            </View>
            {binancePositionStats.realizedPnlUsd !== 0 || binancePositionStats.feesPaidUsd > 0 ? (
              <>
                <Divider />
                <View style={styles.twoColRow}>
                  <View style={styles.cell}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Realized P&amp;L
                    </Text>
                    <Text
                      style={[
                        TYPOGRAPHY.amountSm,
                        TABULAR_NUMS,
                        {
                          color:
                            binancePositionStats.realizedPnlUsd === 0
                              ? colors.textSecondary
                              : binancePositionStats.realizedPnlUsd > 0
                                ? colors.income
                                : colors.expense,
                        },
                      ]}
                    >
                      {masked
                        ? '••••'
                        : binancePositionStats.realizedPnlUsd !== 0
                          ? `${binancePositionStats.realizedPnlUsd >= 0 ? '+' : '-'}${formatUsdPrice(
                              Math.abs(binancePositionStats.realizedPnlUsd),
                            )}`
                          : '—'}
                    </Text>
                  </View>
                  <View style={[styles.vertDivider, { backgroundColor: colors.border }]} />
                  <View style={styles.cell}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Fees Paid
                    </Text>
                    <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textSecondary }]}>
                      {masked ? '••••' : formatUsdPrice(binancePositionStats.feesPaidUsd)}
                    </Text>
                  </View>
                </View>
              </>
            ) : null}
          </Card>
        ) : null}

        {/* Open Orders for this Coin */}
        {coinOrders.length > 0 ? (
          <Card padding="none" style={styles.tableCard}>
            <View style={styles.tableHeader}>
              <Text style={[styles.sectionEyebrow, { color: colors.textTertiary }]}>
                OPEN ORDERS ({coinOrders.length})
              </Text>
            </View>
            <Divider />
            {coinOrders.map((ord, idx) => (
              <React.Fragment key={ord.id}>
                <View style={styles.ledgerRow}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      <Text
                        style={{
                          color: ord.side === 'BUY' ? colors.income : colors.expense,
                          fontWeight: '700',
                        }}
                      >
                        {ord.side}{' '}
                      </Text>
                      {ord.orderType}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                      Target {formatUsdPrice(ord.priceUsd)} ·{' '}
                      {masked ? '••••' : `${formatCryptoQuantity(ord.quantity)} ${upperSymbol}`}
                    </Text>
                  </View>
                  <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                    {masked ? '••••' : formatUsdPrice(ord.totalUsd)}
                  </Text>
                </View>
                {idx < coinOrders.length - 1 ? <Divider /> : null}
              </React.Fragment>
            ))}
          </Card>
        ) : null}

        {/* Recent Trades for this Coin */}
        {coinTrades.length > 0 ? (
          <Card padding="none" style={styles.tableCard}>
            <View style={styles.tableHeader}>
              <Text style={[styles.sectionEyebrow, { color: colors.textTertiary }]}>
                RECENT EXECUTIONS ({coinTrades.length})
              </Text>
            </View>
            <Divider />
            {coinTrades.map((tr, idx) => (
              <React.Fragment key={tr.id}>
                <View style={styles.ledgerRow}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                      <Text
                        style={{
                          color: tr.side === 'BUY' ? colors.income : colors.expense,
                          fontWeight: '700',
                        }}
                      >
                        {tr.side}{' '}
                      </Text>
                      {masked ? '••••' : `${formatCryptoQuantity(tr.quantity)} ${upperSymbol}`}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                      @ {formatUsdPrice(tr.priceUsd)} ·{' '}
                      {formatRelativeSyncTime(new Date(tr.timestamp).toISOString())}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 1 }}>
                    <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                      {masked ? '••••' : formatUsdPrice(tr.quoteUsd)}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary, fontSize: 11 }]}>
                      Fee {masked ? '••••' : formatUsdPrice(tr.feeUsd)}
                    </Text>
                  </View>
                </View>
                {idx < coinTrades.length - 1 ? <Divider /> : null}
              </React.Fragment>
            ))}
          </Card>
        ) : null}

        {/* Market Fundamentals Table */}
        <Card padding="none" style={styles.tableCard}>
          <View style={styles.tableHeader}>
            <Text style={[styles.sectionEyebrow, { color: colors.textTertiary }]}>
              MARKET DATA
            </Text>
            {quote?.marketCapRank ? (
              <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
                Rank #{quote.marketCapRank}
              </Text>
            ) : null}
          </View>
          <Divider />
          <View style={styles.twoColRow}>
            <View style={styles.cell}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>24h Volume</Text>
              <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                {quote ? formatCompactUsd(quote.volume24hUsd) : '—'}
              </Text>
            </View>
            <View style={[styles.vertDivider, { backgroundColor: colors.border }]} />
            <View style={styles.cell}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Market Cap</Text>
              <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                {quote?.marketCapUsd != null ? formatCompactUsd(quote.marketCapUsd) : '—'}
              </Text>
            </View>
          </View>
        </Card>

        {/* Footer Actions */}
        {readOnly ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center', lineHeight: 17 }]}>
            Read-only market &amp; exchange analytics. Manage orders directly in Binance.
          </Text>
        ) : holding && onBuyMore && onSell ? (
          <View style={styles.actionRow}>
            <Button
              title="Buy More"
              variant="primary"
              style={{ flex: 1 }}
              leftElement={<Plus size={16} color={colors.onAccent} strokeWidth={2.2} />}
              onPress={() => {
                haptics.selection();
                onBuyMore(holding);
              }}
            />
            <Button
              title="Sell"
              variant="secondary"
              style={{ flex: 1 }}
              leftElement={<ArrowDownLeft size={16} color={colors.textPrimary} strokeWidth={2.2} />}
              onPress={() => {
                haptics.selection();
                onSell(holding);
              }}
            />
          </View>
        ) : onAddHolding ? (
          <Button
            title={`Buy / Add ${upperSymbol}`}
            fullWidth
            leftElement={<Plus size={17} color={colors.onAccent} strokeWidth={2.2} />}
            onPress={() => {
              haptics.selection();
              onAddHolding(upperSymbol);
            }}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  priceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    flex: 1,
  },
  starBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCard: {
    gap: SPACING.sm + 2,
  },
  intervalBar: {
    flexDirection: 'row',
    gap: SPACING.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  intervalTab: {
    paddingBottom: 6,
  },
  stateBox: {
    minHeight: 170,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  rangeWrap: {
    gap: 6,
    paddingTop: 2,
  },
  rangeLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rangeTrack: {
    height: 5,
    borderRadius: 2.5,
    position: 'relative',
    justifyContent: 'center',
  },
  rangeFill: {
    height: '100%',
    borderRadius: 2.5,
    opacity: 0.75,
  },
  rangeThumb: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderRadius: 5.5,
    marginLeft: -5.5,
    borderWidth: 2,
  },
  tableCard: {
    overflow: 'hidden',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  sectionEyebrow: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.65,
  },
  twoColRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  cell: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    gap: 3,
  },
  vertDivider: {
    width: StyleSheet.hairlineWidth,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
  },
  actionRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
});
