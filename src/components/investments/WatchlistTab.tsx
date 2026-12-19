import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import {
  Plus,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Card, Divider, EmptyState, InputField } from '@/components/ui';
import { CoinSparkline } from './CoinSparkline';
import {
  CRYPTO_CATALOG,
  getCoinAccentColor,
} from '@/services/investments/cryptoCatalog';
import {
  type SearchableCoin,
  fetchTradableUsdtCoins,
  filterCoins,
} from '@/services/investments/marketApi';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import type { CoinMarketQuote, WatchlistCoin } from '@/types/investments';
import { haptics } from '@/utils/haptics';
import {
  formatCompactUsd,
  formatRelativeSyncTime,
  formatSignedPct,
  formatUsdPrice,
} from './formatters';

export interface WatchlistTabProps {
  watchlist: readonly WatchlistCoin[];
  quotes: Record<string, CoinMarketQuote>;
  isOnline: boolean;
  isRefreshing: boolean;
  lastError: string | null;
  onRefresh: () => void;
  onSelectCoin: (symbol: string) => void;
  onAddCoin: (symbol: string, name?: string, pair?: string) => void;
  onRemoveCoin: (symbol: string) => void;
}

export function WatchlistTab({
  watchlist,
  quotes,
  isOnline,
  isRefreshing,
  lastError,
  onRefresh,
  onSelectCoin,
  onAddCoin,
  onRemoveCoin,
}: WatchlistTabProps) {
  const { colors } = useTheme();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [allCoins, setAllCoins] = useState<SearchableCoin[]>(() =>
    CRYPTO_CATALOG.map((c) => ({ symbol: c.symbol, name: c.name, pair: c.pair })),
  );

  useEffect(() => {
    if (!searchOpen || !isOnline) return;
    let active = true;
    void fetchTradableUsdtCoins().then((coins) => {
      if (active) setAllCoins(coins);
    });
    return () => {
      active = false;
    };
  }, [searchOpen, isOnline]);

  const watchedSymbols = useMemo(
    () => new Set(watchlist.map((c) => c.symbol.toUpperCase())),
    [watchlist],
  );

  const searchResults = useMemo(
    () => filterCoins(allCoins, query),
    [allCoins, query],
  );

  const latestFetchIso = useMemo(() => {
    let newest: string | null = null;
    for (const coin of watchlist) {
      const q = quotes[coin.symbol.toUpperCase()];
      if (q?.fetchedAt && (!newest || q.fetchedAt > newest)) {
        newest = q.fetchedAt;
      }
    }
    return newest;
  }, [watchlist, quotes]);

  return (
    <View style={styles.stack}>
      {/* Minimal Header & Controls */}
      <View style={styles.toolbarRow}>
        <View style={{ flex: 1 }}>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
            Watchlist ({watchlist.length})
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            {isOnline
              ? `Updated ${formatRelativeSyncTime(latestFetchIso)}`
              : 'Offline · cached prices'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
          <Pressable
            onPress={() => {
              haptics.selection();
              onRefresh();
            }}
            disabled={!isOnline || isRefreshing}
            accessibilityRole="button"
            accessibilityLabel="Refresh live coin prices"
            style={[
              styles.iconBtn,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
                opacity: !isOnline ? 0.45 : 1,
              },
            ]}
          >
            {isRefreshing ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <RefreshCw size={15} color={colors.textPrimary} strokeWidth={2} />
            )}
          </Pressable>
          <Pressable
            onPress={() => {
              haptics.selection();
              setSearchOpen((prev) => !prev);
              setQuery('');
            }}
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? 'Close coin search' : 'Add coin to watchlist'}
            style={[
              styles.iconBtn,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            {searchOpen ? (
              <X size={16} color={colors.textPrimary} strokeWidth={2} />
            ) : (
              <Plus size={16} color={colors.textPrimary} strokeWidth={2} />
            )}
          </Pressable>
        </View>
      </View>

      {lastError ? (
        <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{lastError}</Text>
      ) : null}

      {searchOpen ? (
        <Card style={{ gap: SPACING.sm }}>
          <InputField
            value={query}
            onChangeText={setQuery}
            placeholder="Search symbol or coin (e.g. BTC, Solana, XRP)…"
            leftElement={<Search size={16} color={colors.textTertiary} />}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.searchList}>
            {searchResults.slice(0, 12).map((coin, idx) => {
              const isAdded = watchedSymbols.has(coin.symbol.toUpperCase());
              return (
                <React.Fragment key={coin.symbol}>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      if (isAdded) onRemoveCoin(coin.symbol);
                      else onAddCoin(coin.symbol, coin.name, coin.pair);
                    }}
                    style={({ pressed }) => [
                      styles.searchRow,
                      pressed && { backgroundColor: colors.surfacePressed },
                    ]}
                  >
                    <View
                      style={[
                        styles.miniDot,
                        { backgroundColor: getCoinAccentColor(coin.symbol) },
                      ]}
                    >
                      <Text style={styles.miniDotText}>{coin.symbol.slice(0, 3)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        {coin.symbol}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                        {coin.name}
                      </Text>
                    </View>
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        {
                          color: isAdded ? colors.accent : colors.textSecondary,
                          fontWeight: '600',
                        },
                      ]}
                    >
                      {isAdded ? 'Added' : 'Add'}
                    </Text>
                  </Pressable>
                  {idx < Math.min(searchResults.length, 12) - 1 ? <Divider /> : null}
                </React.Fragment>
              );
            })}
          </View>
        </Card>
      ) : null}

      {/* Watchlist Cards */}
      {watchlist.length === 0 ? (
        <Card>
          <EmptyState
            icon="trending-up"
            title="No liked coins yet"
            description="Add Bitcoin, Ethereum, Solana, or any crypto coin to follow live prices, 24h range, and interactive trend charts."
            actionLabel="Browse Coins"
            onAction={() => setSearchOpen(true)}
          />
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4, paddingHorizontal: 0 }}>
          <View style={styles.tableHeaderRow}>
            <Text style={[styles.tableHeaderText, { color: colors.textTertiary, flex: 1 }]}>
              COIN
            </Text>
            <Text style={[styles.tableHeaderText, { color: colors.textTertiary, width: 66, textAlign: 'center' }]}>
              24H
            </Text>
            <Text style={[styles.tableHeaderText, { color: colors.textTertiary, minWidth: 74, textAlign: 'right' }]}>
              PRICE
            </Text>
          </View>
          <Divider style={{ marginHorizontal: SPACING.md }} />
          {watchlist.map((coin, idx) => {
            const sym = coin.symbol.toUpperCase();
            const q = quotes[sym];
            const pct = q?.change24hPct ?? 0;
            const isUp = pct >= 0;
            const isStable = Math.abs(pct) < 0.06;
            const accent = getCoinAccentColor(sym);
            const sparkColor = isStable
              ? colors.textTertiary
              : isUp
                ? colors.income
                : colors.expense;
            return (
              <React.Fragment key={sym}>
                <Pressable
                  onPress={() => {
                    haptics.selection();
                    onSelectCoin(sym);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Inspect ${coin.name} trends and market details`}
                  style={({ pressed }) => [
                    styles.coinRow,
                    pressed && { backgroundColor: colors.surfacePressed },
                  ]}
                >
                  <View style={[styles.coinAvatar, { backgroundColor: accent }]}>
                    <Text style={styles.coinAvatarText}>{sym.slice(0, 3)}</Text>
                  </View>

                  <View style={styles.coinInfo}>
                    <View style={styles.coinTitleRow}>
                      <Text
                        style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600', flexShrink: 1 }]}
                        numberOfLines={1}
                      >
                        {coin.name}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        {sym}
                      </Text>
                    </View>
                    <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]} numberOfLines={1}>
                      {q
                        ? `Vol ${formatCompactUsd(q.volume24hUsd)}`
                        : isOnline
                          ? 'Loading…'
                          : 'Cached'}
                    </Text>
                  </View>

                  <View style={styles.sparklineWrap} pointerEvents="none">
                    <CoinSparkline
                      asset={sym}
                      change24hPct={q?.change24hPct ?? null}
                      quote={q}
                      color={sparkColor}
                    />
                  </View>

                  <View style={styles.coinPriceCol}>
                    <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                      {q ? formatUsdPrice(q.priceUsd) : '—'}
                    </Text>
                    {q ? (
                      <Text
                        style={[
                          TYPOGRAPHY.caption,
                          TABULAR_NUMS,
                          { color: isUp ? colors.income : colors.expense, fontWeight: '600' },
                        ]}
                      >
                        {formatSignedPct(pct)}
                      </Text>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation?.();
                      haptics.selection();
                      onRemoveCoin(sym);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${sym} from watchlist`}
                    style={styles.starHit}
                  >
                    <Star size={15} color={colors.accent} fill={colors.accent} />
                  </Pressable>
                </Pressable>
                {idx < watchlist.length - 1 ? <Divider style={{ marginHorizontal: SPACING.md }} /> : null}
              </React.Fragment>
            );
          })}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: SPACING.md,
  },
  statusCard: {
    paddingVertical: SPACING.sm,
  },
  statusTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  searchList: {
    gap: 2,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
    paddingHorizontal: SPACING.xs,
    borderRadius: RADII.sm,
  },
  miniDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniDotText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  coinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
  },
  tableHeaderText: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  sparklineWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  coinAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinAvatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  coinInfo: {
    flex: 1,
    gap: 2,
  },
  coinTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  coinPriceCol: {
    alignItems: 'flex-end',
    gap: 2,
  },
  pctRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  starHit: {
    padding: 4,
  },
});
