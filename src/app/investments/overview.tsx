import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  Eye,
  EyeOff,
  RefreshCw,
  TrendingUp,
  WifiOff,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { Button, Card, Divider, SegmentedControl } from '@/components/ui';
import { ScrubLineChart } from '@/components/charts';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { ActivityCashFlowCard } from '@/components/investments/ActivityCashFlowCard';
import {
  AllocationTreemap,
  getAnalyticsTileColor,
  type TreemapItem,
} from '@/components/investments/AllocationTreemap';
import { CoinDetailSheet } from '@/components/investments/CoinDetailSheet';
import { DailyPnlBarChart } from '@/components/investments/DailyPnlBarChart';
import { OrdersAndPnlCard } from '@/components/investments/OrdersAndPnlCard';
import { PerformanceAttributionCard } from '@/components/investments/PerformanceAttributionCard';
import {
  formatExactCurrencyAmount,
  formatRelativeSyncTime,
  formatSignedPct,
} from '@/components/investments/formatters';
import { EMPTY_BINANCE_SNAPSHOT } from '@/db/investmentsDb';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useEntitlements } from '@/membership/access';
import { useResponsive } from '@/hooks/useResponsive';
import {
  ASSET_CLASS_META,
  computePortfolioSummary,
} from '@/services/investments/portfolioEngine';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { formatMoney, minorFactor, resolveExchangeRate } from '@/utils/money';

type OverviewScope = 'all' | 'manual' | 'automated';
type ChartRange = '1W' | '1M' | '1Y';
type AllocationView = 'asset' | 'class';

const PAGER_SPRING = { damping: 28, stiffness: 280, mass: 0.85, overshootClamping: true };

const SCOPE_OPTIONS: readonly { value: OverviewScope; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'manual', label: 'Manual' },
  { value: 'automated', label: 'Automated' },
];

const ALLOC_VIEW_OPTIONS: readonly { value: AllocationView; label: string }[] = [
  { value: 'asset', label: 'By Asset' },
  { value: 'class', label: 'By Class' },
];

const CHART_RANGE_OPTIONS: readonly { value: ChartRange; label: string }[] = [
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: '1Y', label: '1Y' },
];

export default function InvestmentsOverviewScreen() {
  const { scope: routeScope } = useLocalSearchParams<{ scope?: string }>();
  const { colors, reducedMotion } = useTheme();
  const bottomInset = useSafeAreaInsets().bottom;
  const { isDesktop, isTablet, pageMaxWidth } = useResponsive();
  const isWideGrid = isDesktop;
  const isOnline = useOnlineStatus();
  const { canUseLiveInvestmentSync } = useEntitlements();

  const settings = useFinanceStore((s) => s.settings);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const accounts = useFinanceStore((s) => s.accounts);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const isHydrated = useInvestmentStore((s) => s.isHydrated);
  const isRefreshingQuotes = useInvestmentStore((s) => s.isRefreshingQuotes);
  const isSyncingBinance = useInvestmentStore((s) => s.isSyncingBinance);
  const hasLocalBinanceCreds = useInvestmentStore((s) => s.hasLocalBinanceCreds);
  const lastQuoteError = useInvestmentStore((s) => s.lastQuoteError);
  const lastBinanceError = useInvestmentStore((s) => s.lastBinanceError);
  const investments = useInvestmentStore((s) => s.investments);
  const snapshots = useInvestmentStore((s) => s.snapshots);
  const watchlist = useInvestmentStore((s) => s.watchlist);
  const quotes = useInvestmentStore((s) => s.quotes);
  const binance = useInvestmentStore((s) => s.binance);
  const preferences = useInvestmentStore((s) => s.preferences);

  const hydrate = useInvestmentStore((s) => s.hydrate);
  const refreshQuotes = useInvestmentStore((s) => s.refreshQuotes);
  const refreshBinance = useInvestmentStore((s) => s.refreshBinance);
  const addToWatchlist = useInvestmentStore((s) => s.addToWatchlist);
  const removeFromWatchlist = useInvestmentStore((s) => s.removeFromWatchlist);

  const normalizedRouteScope: OverviewScope | null =
    routeScope === 'manual' || routeScope === 'automated' || routeScope === 'all'
      ? routeScope
      : null;

  const [scope, setScope] = useState<OverviewScope>(normalizedRouteScope ?? 'all');
  const [allocView, setAllocView] = useState<AllocationView>('asset');
  const [lastSyncedRouteScope, setLastSyncedRouteScope] = useState<OverviewScope | null>(
    normalizedRouteScope,
  );
  if (normalizedRouteScope && normalizedRouteScope !== lastSyncedRouteScope) {
    setLastSyncedRouteScope(normalizedRouteScope);
    setScope(normalizedRouteScope);
  }

  const scopeDragX = useSharedValue(0);
  const scopeIndexSV = useSharedValue(
    Math.max(0, SCOPE_OPTIONS.findIndex((o) => o.value === (normalizedRouteScope ?? 'all'))),
  );

  useEffect(() => {
    const idx = SCOPE_OPTIONS.findIndex((o) => o.value === scope);
    if (idx >= 0) scopeIndexSV.set(idx);
  }, [scope, scopeIndexSV]);

  const selectScope = useCallback(
    (nextScope: OverviewScope) => {
      setScope((prev) => {
        if (prev === nextScope) return prev;
        const prevIdx = SCOPE_OPTIONS.findIndex((o) => o.value === prev);
        const nextIdx = SCOPE_OPTIONS.findIndex((o) => o.value === nextScope);
        if (!reducedMotion) {
          scopeDragX.set(nextIdx >= prevIdx ? 42 : -42);
          scopeDragX.set(withSpring(0, PAGER_SPRING));
        }
        return nextScope;
      });
      if (nextScope === 'automated') setAllocView('asset');
    },
    [reducedMotion, scopeDragX],
  );

  const stepScopeBySwipe = useCallback(
    (delta: 1 | -1) => {
      const idx = SCOPE_OPTIONS.findIndex((o) => o.value === scope);
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= SCOPE_OPTIONS.length) return;
      haptics.selection();
      selectScope(SCOPE_OPTIONS[nextIdx].value);
    },
    [scope, selectScope],
  );

  const scopeSwipePan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!isDesktop)
        .activeOffsetX([-14, 14])
        .failOffsetY([-16, 16])
        .onStart(() => {
          'worklet';
          cancelAnimation(scopeDragX);
        })
        .onUpdate((e) => {
          'worklet';
          const idx = scopeIndexSV.value;
          const atLeftEdge = idx === 0 && e.translationX > 0;
          const atRightEdge = idx === SCOPE_OPTIONS.length - 1 && e.translationX < 0;
          scopeDragX.set(atLeftEdge || atRightEdge ? e.translationX * 0.25 : e.translationX * 0.65);
        })
        .onEnd((e) => {
          'worklet';
          const idx = scopeIndexSV.value;
          if ((e.translationX < -52 || e.velocityX < -420) && idx < SCOPE_OPTIONS.length - 1) {
            scheduleOnRN(stepScopeBySwipe, 1);
          } else if ((e.translationX > 52 || e.velocityX > 420) && idx > 0) {
            scheduleOnRN(stepScopeBySwipe, -1);
          } else {
            scopeDragX.set(reducedMotion ? 0 : withSpring(0, PAGER_SPRING));
          }
        })
        .onFinalize((_, success) => {
          'worklet';
          if (!success) {
            scopeDragX.set(reducedMotion ? 0 : withSpring(0, PAGER_SPRING));
          }
        }),
    [isDesktop, reducedMotion, scopeDragX, scopeIndexSV, stepScopeBySwipe],
  );

  const scopeBodyAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: scopeDragX.value }],
  }));

  const [chartRange, setChartRange] = useState<ChartRange>('1M');
  const [selectedCoinSymbol, setSelectedCoinSymbol] = useState<string | null>(null);
  const [pullRefreshing, setPullRefreshing] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const hasHoldings = investments.length > 0 || (binance.connected && binance.holdings.length > 0);
  const hasCryptoHoldings = investments.some((i) => i.mode === 'crypto_holding');

  useEffect(() => {
    if (!isHydrated || !isOnline || (!hasHoldings && !hasCryptoHoldings)) return;
    const latestQuoteMs = Object.values(quotes).reduce((max, q) => {
      const ts = q.fetchedAt ? Date.parse(q.fetchedAt) : 0;
      return Number.isFinite(ts) && ts > max ? ts : max;
    }, 0);
    // Avoid re-fetching on every screen visit if quotes are still fresh (< 60s old).
    if (latestQuoteMs > 0 && Date.now() - latestQuoteMs < 60_000) return;
    void refreshQuotes();
  }, [isHydrated, isOnline, hasHoldings, hasCryptoHoldings, quotes, refreshQuotes]);

  const baseCurrency = settings.baseCurrency;
  const masked = settings.hideBalances;

  const usdToBaseMultiplier = useMemo(() => {
    if (baseCurrency.toUpperCase() === 'USD') return 1;
    const rate = resolveExchangeRate('USD', baseCurrency, exchangeRates);
    return rate?.rate && rate.rate > 0 ? rate.rate : 1;
  }, [baseCurrency, exchangeRates]);

  const combinedSummary = useMemo(
    () =>
      computePortfolioSummary({
        investments,
        quotes,
        binance,
        snapshots,
        baseCurrency,
        exchangeRates,
      }),
    [investments, quotes, binance, snapshots, baseCurrency, exchangeRates],
  );

  const manualSummary = useMemo(
    () =>
      computePortfolioSummary({
        investments,
        quotes,
        binance: EMPTY_BINANCE_SNAPSHOT,
        snapshots,
        baseCurrency,
        exchangeRates,
      }),
    [investments, quotes, snapshots, baseCurrency, exchangeRates],
  );

  const automatedSummary = useMemo(
    () =>
      computePortfolioSummary({
        investments: [],
        quotes,
        binance,
        snapshots: [],
        baseCurrency,
        exchangeRates,
      }),
    [quotes, binance, baseCurrency, exchangeRates],
  );

  const activeSummary =
    scope === 'manual'
      ? manualSummary
      : scope === 'automated'
        ? automatedSummary
        : combinedSummary;

  const activeTotalExact = activeSummary.totalUsd * usdToBaseMultiplier;
  const manualTotalExact = manualSummary.totalUsd * usdToBaseMultiplier;
  const automatedTotalExact = (binance.connected ? binance.totalUsd : 0) * usdToBaseMultiplier;

  const scopedTrendPoints = useMemo(() => {
    const pts = activeSummary.trendPoints;
    if (pts.length === 0) return pts;
    const days = chartRange === '1W' ? 7 : chartRange === '1M' ? 30 : 365;
    const latestMs = new Date(pts[pts.length - 1].dateIso).getTime();
    const cutoffMs = latestMs - (days - 1) * 86400000;
    const filtered = pts.filter((pt) => new Date(pt.dateIso).getTime() >= cutoffMs);
    return filtered.length >= 2 ? filtered : pts.slice(-days);
  }, [activeSummary.trendPoints, chartRange]);

  const periodStats = useMemo(() => {
    if (scopedTrendPoints.length < 2) return null;
    const first = scopedTrendPoints[0].valueMinor;
    const last = scopedTrendPoints[scopedTrendPoints.length - 1].valueMinor;
    let high = -Infinity;
    let low = Infinity;
    for (const pt of scopedTrendPoints) {
      if (pt.valueMinor > high) high = pt.valueMinor;
      if (pt.valueMinor < low) low = pt.valueMinor;
    }
    const diffMinor = last - first;
    const pct = first > 0 ? (diffMinor / first) * 100 : 0;
    return { diffMinor, pct, high, low };
  }, [scopedTrendPoints]);

  // Semantic curve color (green on gain, red on loss, calm accent if flat)
  const curveLineColor =
    periodStats === null
      ? colors.accent
      : periodStats.diffMinor >= 0
        ? colors.income
        : colors.expense;

  // Scoped positions for Allocation Treemap & Performance Attribution
  const scopedPositions = useMemo(() => {
    type PositionMetric = {
      key: string;
      source: 'manual' | 'binance';
      label: string;
      subLabel: string;
      symbol: string | null;
      valueExact: number;
      gainExact: number | null;
      pct: number | null;
      hasReturnBasis: boolean;
    };
    const rows: PositionMetric[] = [];

    if (scope === 'manual' || scope === 'all') {
      for (const entry of manualSummary.valuedManualItems) {
        const { item } = entry;
        const isCrypto = item.mode === 'crypto_holding' && Boolean(item.symbol);
        const meta = ASSET_CLASS_META[item.assetClass];
        const hasReturnBasis = entry.gainPct !== null;
        const subLabel =
          scope === 'all'
            ? hasReturnBasis
              ? 'Manual · Return'
              : entry.change24hPct !== null
                ? 'Manual · 24h'
                : 'Manual'
            : hasReturnBasis
              ? meta.label
              : entry.change24hPct !== null
                ? `${meta.label} · 24h`
                : meta.label;
        rows.push({
          key: `m-${item.id}`,
          source: 'manual',
          label: isCrypto ? item.symbol!.toUpperCase() : item.name,
          subLabel,
          symbol: isCrypto ? item.symbol : null,
          valueExact: entry.valueUsd * usdToBaseMultiplier,
          gainExact:
            entry.gainBaseMinor !== null ? entry.gainBaseMinor / minorFactor(baseCurrency) : null,
          pct: entry.gainPct ?? entry.change24hPct,
          hasReturnBasis,
        });
      }
    }

    if ((scope === 'automated' || scope === 'all') && binance.connected) {
      const visible = preferences.hideDust
        ? binance.holdings.filter((h) => h.valueUsd >= 1)
        : binance.holdings;
      const byCoin = new Map<
        string,
        { totalQty: number; valueUsd: number; priceUsd: number; change24hPct: number | null }
      >();
      for (const h of visible) {
        const prev = byCoin.get(h.asset);
        byCoin.set(h.asset, {
          totalQty: (prev?.totalQty ?? 0) + h.total,
          valueUsd: (prev?.valueUsd ?? 0) + h.valueUsd,
          priceUsd: h.priceUsd > 0 ? h.priceUsd : (prev?.priceUsd ?? 0),
          change24hPct: h.change24hPct ?? prev?.change24hPct ?? null,
        });
      }
      for (const [asset, info] of byCoin.entries()) {
        const valueExact = info.valueUsd * usdToBaseMultiplier;
        const cb = binance.costBasisByAsset?.[asset.toUpperCase()];
        const avgEntry = cb?.avgEntryPriceUsd ?? null;
        const hasEntryReturn =
          avgEntry !== null && avgEntry > 0 && info.priceUsd > 0 && info.totalQty > 0;

        let gainExact: number | null = null;
        let pct: number | null = null;
        if (hasEntryReturn) {
          gainExact = (info.priceUsd - avgEntry) * info.totalQty * usdToBaseMultiplier;
          pct = ((info.priceUsd - avgEntry) / avgEntry) * 100;
        } else if (info.change24hPct !== null) {
          gainExact = (valueExact * info.change24hPct) / (100 + info.change24hPct);
          pct = info.change24hPct;
        }

        const subLabel =
          scope === 'all'
            ? hasEntryReturn
              ? 'Binance · Return'
              : 'Binance · 24h'
            : hasEntryReturn
              ? 'Return'
              : '24h';

        rows.push({
          key: `b-${asset}`,
          source: 'binance',
          label: asset,
          subLabel,
          symbol: asset,
          valueExact,
          gainExact,
          pct,
          hasReturnBasis: hasEntryReturn,
        });
      }
    }

    rows.sort((a, b) => b.valueExact - a.valueExact);
    return rows;
  }, [
    scope,
    baseCurrency,
    manualSummary.valuedManualItems,
    binance.connected,
    binance.holdings,
    binance.costBasisByAsset,
    preferences.hideDust,
    usdToBaseMultiplier,
  ]);

  const treemapItems: TreemapItem[] = useMemo(() => {
    if (allocView === 'class' && scope !== 'automated') {
      return activeSummary.allocation.map((b, idx) => ({
        key: `cls-${b.assetClass}`,
        label: b.label,
        valueLabel: formatExactCurrencyAmount(
          (b.sharePct / 100) * activeTotalExact,
          baseCurrency,
          { masked },
        ),
        sharePct: b.sharePct,
        color: getAnalyticsTileColor(idx),
      }));
    }

    const positive = scopedPositions.filter((r) => r.valueExact > 0);
    const total = positive.reduce((acc, r) => acc + r.valueExact, 0);
    if (total <= 0) return [];

    // Disambiguate identical tickers held in both Manual and Binance in 'all' scope
    const labelCounts = new Map<string, number>();
    for (const r of positive) {
      const k = r.label.toUpperCase();
      labelCounts.set(k, (labelCounts.get(k) ?? 0) + 1);
    }

    const top = positive.slice(0, 7).map((row, idx) => {
      const isDuplicate = scope === 'all' && (labelCounts.get(row.label.toUpperCase()) ?? 0) > 1;
      const displayLabel = isDuplicate
        ? `${row.label} (${row.source === 'manual' ? 'Manual' : 'Binance'})`
        : row.label;
      return {
        key: row.key,
        label: displayLabel,
        valueLabel: formatExactCurrencyAmount(row.valueExact, baseCurrency, { masked }),
        sharePct: (row.valueExact / total) * 100,
        color: getAnalyticsTileColor(idx),
        onPress: row.symbol ? () => setSelectedCoinSymbol(row.symbol!) : undefined,
      };
    });
    const restVal = positive.slice(7).reduce((acc, r) => acc + r.valueExact, 0);
    if (restVal > 0) {
      top.push({
        key: 'other',
        label: 'Other',
        valueLabel: formatExactCurrencyAmount(restVal, baseCurrency, { masked }),
        sharePct: (restVal / total) * 100,
        color: getAnalyticsTileColor(7),
        onPress: undefined,
      });
    }
    return top;
  }, [
    allocView,
    scope,
    activeSummary.allocation,
    activeTotalExact,
    scopedPositions,
    baseCurrency,
    masked,
  ]);

  const attributionData = useMemo(() => {
    const withPct = scopedPositions.filter((r) => r.pct !== null);
    const sorted = [...withPct].sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
    const maxAbsPct = Math.max(...sorted.map((r) => Math.abs(r.pct ?? 0)), 1);
    const hasReturn = sorted.some((r) => r.hasReturnBasis);
    const has24h = sorted.some((r) => !r.hasReturnBasis);
    const headerBadge =
      hasReturn && has24h ? 'Return / 24h' : hasReturn ? 'Return' : '24h';
    return { rows: sorted.slice(0, 7), maxAbsPct, headerBadge };
  }, [scopedPositions]);

  const topWeight = useMemo(() => {
    const total = scopedPositions.reduce((acc, r) => acc + r.valueExact, 0);
    const first = scopedPositions[0];
    if (!first || total <= 0) return null;
    return { label: first.label, pct: (first.valueExact / total) * 100 };
  }, [scopedPositions]);

  const handleRefreshAll = useCallback(async () => {
    if (!isOnline) return;
    await refreshQuotes();
    if (canUseLiveInvestmentSync && binance.connected && hasLocalBinanceCreds) {
      await refreshBinance();
    }
  }, [isOnline, refreshQuotes, canUseLiveInvestmentSync, binance.connected, hasLocalBinanceCreds, refreshBinance]);

  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await handleRefreshAll();
    } finally {
      setPullRefreshing(false);
    }
  }, [handleRefreshAll]);

  const handleSelectSymbol = useCallback((symbol: string) => {
    setSelectedCoinSymbol(symbol);
  }, []);

  const linkedManualAccount = useMemo(
    () =>
      preferences.manualAccountId
        ? accounts.find(
            (a) => a.id === preferences.manualAccountId && !a.deletedAt && !a.isArchived,
          ) ?? null
        : null,
    [accounts, preferences.manualAccountId],
  );

  const linkedAutomatedAccount = useMemo(
    () =>
      preferences.automatedAccountId
        ? accounts.find(
            (a) => a.id === preferences.automatedAccountId && !a.deletedAt && !a.isArchived,
          ) ?? null
        : null,
    [accounts, preferences.automatedAccountId],
  );

  const handleOpenManualSetup = useCallback(() => {
    haptics.selection();
    if (linkedManualAccount) {
      router.push(`/accounts/${linkedManualAccount.id}` as never);
    } else {
      router.push('/accounts' as never);
    }
  }, [linkedManualAccount]);

  const handleOpenAutomatedSetup = useCallback(() => {
    haptics.selection();
    if (linkedAutomatedAccount) {
      router.push(`/accounts/${linkedAutomatedAccount.id}` as never);
    } else {
      router.push('/accounts' as never);
    }
  }, [linkedAutomatedAccount]);

  const selectedHolding = useMemo(() => {
    if (!selectedCoinSymbol) return null;
    const sym = selectedCoinSymbol.toUpperCase();
    return (
      investments.find((i) => i.mode === 'crypto_holding' && i.symbol?.toUpperCase() === sym) ??
      null
    );
  }, [investments, selectedCoinSymbol]);

  const selectedCoinQuote = selectedCoinSymbol
    ? quotes[selectedCoinSymbol.toUpperCase()] ?? null
    : null;
  const selectedCoinStarred = selectedCoinSymbol
    ? watchlist.some((c) => c.symbol.toUpperCase() === selectedCoinSymbol.toUpperCase())
    : false;

  const hasManualGain =
    manualSummary.totalGainBaseMinor !== null && manualSummary.totalGainPct !== null;
  const manualGainPositive = (manualSummary.totalGainBaseMinor ?? 0) >= 0;
  const isRefreshing = isRefreshingQuotes || isSyncingBinance;
  const activeSyncError = isOnline ? lastBinanceError || lastQuoteError : null;

  // Extended read-only analytics: Trades, Net Deposits, Open Orders, Passive Yield, Fees & Net P&L
  const extendedAnalytics = useMemo(() => {
    const includeAutomated = scope === 'automated' || scope === 'all';
    const includeManual = scope === 'manual' || scope === 'all';

    const trades = includeAutomated ? (binance.trades ?? []) : [];
    const transfers = includeAutomated ? (binance.transfers ?? []) : [];
    const openOrders = includeAutomated ? (binance.openOrders ?? []) : [];
    const yieldRewards = includeAutomated ? (binance.yieldRewards ?? []) : [];

    // Automated unrealized P&L derived from trade-history weighted average entry price
    let autoUnrealizedUsd = 0;
    let hasAutoEntry = false;
    if (includeAutomated && binance.costBasisByAsset) {
      for (const h of binance.holdings) {
        const cb = binance.costBasisByAsset[h.asset.toUpperCase()];
        if (cb?.avgEntryPriceUsd && cb.avgEntryPriceUsd > 0 && h.priceUsd > 0) {
          autoUnrealizedUsd += (h.priceUsd - cb.avgEntryPriceUsd) * h.total;
          hasAutoEntry = true;
        }
      }
    }

    const baseFactor = minorFactor(baseCurrency);
    const manualUnrealizedExact =
      includeManual && manualSummary.totalGainBaseMinor !== null
        ? manualSummary.totalGainBaseMinor / baseFactor
        : 0;
    const autoUnrealizedExact = autoUnrealizedUsd * usdToBaseMultiplier;
    const hasUnrealized = (includeManual && hasManualGain) || hasAutoEntry;
    const unrealizedExact = manualUnrealizedExact + autoUnrealizedExact;

    const realizedExact = includeAutomated
      ? (binance.totalRealizedPnlUsd ?? 0) * usdToBaseMultiplier
      : 0;
    const feesExact = includeAutomated
      ? (binance.totalFeesPaidUsd ?? 0) * usdToBaseMultiplier
      : 0;
    const yield30dExact = includeAutomated
      ? (binance.totalYield30dUsd ?? 0) * usdToBaseMultiplier
      : 0;

    const depositedUsd = includeAutomated ? (binance.totalDepositedUsd ?? 0) : 0;
    const withdrawnUsd = includeAutomated ? (binance.totalWithdrawnUsd ?? 0) : 0;
    const manualCostExact =
      includeManual && manualSummary.totalCostBasisBaseMinor !== null
        ? manualSummary.totalCostBasisBaseMinor / baseFactor
        : 0;
    const netDepositsExact =
      (depositedUsd - withdrawnUsd) * usdToBaseMultiplier + manualCostExact;
    const hasDepositsData =
      (includeAutomated && (depositedUsd > 0 || withdrawnUsd > 0)) ||
      (includeManual && manualSummary.totalCostBasisBaseMinor !== null);
    const trueProfitExact = hasDepositsData ? activeTotalExact - netDepositsExact : null;
    const netPnlExact = realizedExact + unrealizedExact + yield30dExact - feesExact;

    return {
      trades,
      transfers,
      openOrders,
      yieldRewards,
      unrealizedExact,
      hasUnrealized,
      realizedExact,
      feesExact,
      yield30dExact,
      netDepositsExact,
      hasDepositsData,
      trueProfitExact,
      netPnlExact,
    };
  }, [
    scope,
    binance.trades,
    binance.transfers,
    binance.openOrders,
    binance.yieldRewards,
    binance.costBasisByAsset,
    binance.holdings,
    binance.totalRealizedPnlUsd,
    binance.totalFeesPaidUsd,
    binance.totalYield30dUsd,
    binance.totalDepositedUsd,
    binance.totalWithdrawnUsd,
    manualSummary.totalGainBaseMinor,
    manualSummary.totalCostBasisBaseMinor,
    baseCurrency,
    hasManualGain,
    usdToBaseMultiplier,
    activeTotalExact,
  ]);

  const kpiItems = useMemo(() => {
    const periodText = periodStats
      ? formatMoney(periodStats.diffMinor, baseCurrency, { masked, showSign: true })
      : '—';
    const periodSub = periodStats ? formatSignedPct(periodStats.pct) : `${chartRange} window`;
    const periodColor =
      periodStats === null
        ? colors.textPrimary
        : periodStats.diffMinor >= 0
          ? colors.income
          : colors.expense;

    if (scope === 'manual') {
      const tracked = manualSummary.valuedManualItems.filter((i) => i.gainBaseMinor !== null);
      const winners = tracked.filter((i) => (i.gainBaseMinor ?? 0) >= 0).length;
      return [
        {
          label: 'Total Equity',
          value: formatExactCurrencyAmount(manualTotalExact, baseCurrency, { masked }),
          sub: `${investments.length} position${investments.length === 1 ? '' : 's'}`,
          color: colors.textPrimary,
        },
        {
          label: `${chartRange} Change`,
          value: periodText,
          sub: periodSub,
          color: periodColor,
        },
        {
          label: 'Unrealized P/L',
          value: hasManualGain
            ? formatMoney(manualSummary.totalGainBaseMinor!, baseCurrency, {
                masked,
                showSign: true,
              })
            : '—',
          sub: hasManualGain ? formatSignedPct(manualSummary.totalGainPct) : 'vs entry cost',
          color: hasManualGain
            ? manualGainPositive
              ? colors.income
              : colors.expense
            : colors.textSecondary,
        },
        {
          label: 'Win Rate',
          value: tracked.length > 0 ? `${winners} / ${tracked.length}` : '—',
          sub: topWeight ? `Top: ${topWeight.label} ${topWeight.pct.toFixed(0)}%` : 'Profitable',
          color: colors.textPrimary,
        },
      ];
    }

    if (scope === 'automated') {
      return [
        {
          label: 'Binance Equity',
          value: formatExactCurrencyAmount(automatedTotalExact, baseCurrency, { masked }),
          sub: binance.connected
            ? `Synced ${formatRelativeSyncTime(binance.lastSyncedAt)}`
            : 'Not connected',
          color: colors.textPrimary,
        },
        {
          label: `${chartRange} Change`,
          value: periodText,
          sub: periodSub,
          color: periodColor,
        },
        {
          label: 'Spot Wallet',
          value: formatExactCurrencyAmount(binance.spotUsd * usdToBaseMultiplier, baseCurrency, {
            masked,
          }),
          sub: `Earn ${formatExactCurrencyAmount(binance.earnUsd * usdToBaseMultiplier, baseCurrency, {
            masked,
          })}`,
          color: colors.textPrimary,
        },
        {
          label: 'Top Weight',
          value: topWeight ? `${topWeight.label} ${topWeight.pct.toFixed(1)}%` : '—',
          sub: `${scopedPositions.length} active coin${scopedPositions.length === 1 ? '' : 's'}`,
          color: colors.textPrimary,
        },
      ];
    }

    return [
      {
        label: 'Total Equity',
        value: formatExactCurrencyAmount(activeTotalExact, baseCurrency, { masked }),
        sub: `${scopedPositions.length} total position${scopedPositions.length === 1 ? '' : 's'}`,
        color: colors.textPrimary,
      },
      {
        label: `${chartRange} Change`,
        value: periodText,
        sub: periodSub,
        color: periodColor,
      },
      {
        label: 'Manual',
        value: formatExactCurrencyAmount(manualTotalExact, baseCurrency, { masked }),
        sub:
          activeTotalExact > 0
            ? `${Math.round((manualTotalExact / activeTotalExact) * 100)}% of total`
            : '0%',
        color: colors.textPrimary,
      },
      {
        label: 'Automated',
        value: formatExactCurrencyAmount(automatedTotalExact, baseCurrency, { masked }),
        sub:
          activeTotalExact > 0
            ? `${Math.round((automatedTotalExact / activeTotalExact) * 100)}% of total`
            : '0%',
        color: colors.textPrimary,
      },
    ];
  }, [
    scope,
    periodStats,
    chartRange,
    baseCurrency,
    masked,
    colors,
    manualTotalExact,
    automatedTotalExact,
    activeTotalExact,
    investments.length,
    manualSummary.valuedManualItems,
    manualSummary.totalGainBaseMinor,
    manualSummary.totalGainPct,
    hasManualGain,
    manualGainPositive,
    binance.connected,
    binance.lastSyncedAt,
    binance.spotUsd,
    binance.earnUsd,
    usdToBaseMultiplier,
    topWeight,
    scopedPositions.length,
  ]);

  const rangeTabs = (
    <SegmentedControl
      options={CHART_RANGE_OPTIONS}
      value={chartRange}
      onChange={setChartRange}
      style={{ width: 156 }}
    />
  );

  const equityCurveCard = (
    <Card style={[styles.panelCard, isDesktop && { flex: 1 }]}>
      <View style={styles.cardHeaderRow}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
          Equity Curve
        </Text>
        {!isDesktop ? rangeTabs : (
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
            {periodStats
              ? `H ${formatMoney(periodStats.high, baseCurrency, { masked })} · L ${formatMoney(
                  periodStats.low,
                  baseCurrency,
                  { masked },
                )}`
              : chartRange}
          </Text>
        )}
      </View>

      {scopedTrendPoints.length >= 2 ? (
        <ScrubLineChart
          data={scopedTrendPoints}
          currencyCode={baseCurrency}
          hideBalances={masked}
          height={isDesktop ? 224 : 182}
          lineColor={curveLineColor}
          revealKey={`${scope}:${chartRange}`}
        />
      ) : (
        <View style={styles.emptyHint}>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, textAlign: 'center' }]}>
            Needs at least 2 daily snapshots to plot equity curve.
          </Text>
        </View>
      )}

      {!isDesktop && periodStats ? (
        <>
          <Divider />
          <View style={styles.rangeFooterRow}>
            <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
              {chartRange} High{' '}
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
                {formatMoney(periodStats.high, baseCurrency, { masked })}
              </Text>
            </Text>
            <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
              {chartRange} Low{' '}
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
                {formatMoney(periodStats.low, baseCurrency, { masked })}
              </Text>
            </Text>
          </View>
        </>
      ) : null}
    </Card>
  );

  const dailyPnlCard = (
    <Card style={[styles.panelCard, isDesktop && { flex: 1 }]}>
      <View style={styles.cardHeaderRow}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
          Daily P&amp;L
        </Text>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
          {chartRange}
        </Text>
      </View>

      <DailyPnlBarChart
        points={scopedTrendPoints}
        currencyCode={baseCurrency}
        masked={masked}
        height={isDesktop ? 176 : 132}
      />
    </Card>
  );

  const allocationCard = (
    <Card style={[styles.panelCard, isDesktop && { flex: 1 }]}>
      <View style={styles.cardHeaderRow}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
          Allocation
        </Text>

        {scope !== 'automated' ? (
          <SegmentedControl
            options={ALLOC_VIEW_OPTIONS}
            value={allocView}
            onChange={setAllocView}
            style={{ width: 172 }}
          />
        ) : (
          <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textTertiary }]}>
            {scopedPositions.length} coins
          </Text>
        )}
      </View>

      <Animated.View
        key={allocView}
        entering={reducedMotion ? undefined : FadeIn.duration(200)}
      >
        <AllocationTreemap items={treemapItems} height={isDesktop ? 276 : isTablet ? 256 : 224} />
      </Animated.View>
    </Card>
  );

  const attributionCard = (
    <PerformanceAttributionCard
      rows={attributionData.rows}
      maxAbsPct={attributionData.maxAbsPct}
      headerBadge={attributionData.headerBadge}
      baseCurrency={baseCurrency}
      masked={masked}
      isDesktop={isDesktop}
      onSelectSymbol={handleSelectSymbol}
    />
  );

  const activityCashFlowCard = (
    <ActivityCashFlowCard
      scope={scope}
      trades={extendedAnalytics.trades}
      transfers={extendedAnalytics.transfers}
      yieldRewards={extendedAnalytics.yieldRewards}
      hasDepositsData={extendedAnalytics.hasDepositsData}
      netDepositsExact={extendedAnalytics.netDepositsExact}
      trueProfitExact={extendedAnalytics.trueProfitExact}
      yield30dExact={extendedAnalytics.yield30dExact}
      feesExact={extendedAnalytics.feesExact}
      usdToBaseMultiplier={usdToBaseMultiplier}
      baseCurrency={baseCurrency}
      masked={masked}
      isDesktop={isDesktop}
    />
  );

  const ordersAndPnlCard = (
    <OrdersAndPnlCard
      hasUnrealized={extendedAnalytics.hasUnrealized}
      unrealizedExact={extendedAnalytics.unrealizedExact}
      realizedExact={extendedAnalytics.realizedExact}
      yield30dExact={extendedAnalytics.yield30dExact}
      feesExact={extendedAnalytics.feesExact}
      netPnlExact={extendedAnalytics.netPnlExact}
      openOrders={extendedAnalytics.openOrders}
      usdToBaseMultiplier={usdToBaseMultiplier}
      baseCurrency={baseCurrency}
      masked={masked}
      isDesktop={isDesktop}
    />
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader
        title="Investments"
        hideBackOnDesktop
        right={
          <View style={styles.headerRight}>
            {!isDesktop ? (
              <Pressable
                onPress={() => {
                  haptics.selection();
                  void updateSettings({ hideBalances: !masked });
                }}
                accessibilityRole="button"
                accessibilityLabel={masked ? 'Show balances' : 'Hide balances'}
                style={[
                  styles.headerIconBtn,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                {masked ? (
                  <EyeOff size={16} color={colors.textPrimary} />
                ) : (
                  <Eye size={16} color={colors.textPrimary} />
                )}
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                haptics.selection();
                void handleRefreshAll();
              }}
              disabled={!isOnline || isRefreshing}
              accessibilityRole="button"
              accessibilityLabel="Refresh live data"
              style={[
                styles.headerIconBtn,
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
                <RefreshCw size={16} color={colors.textPrimary} />
              )}
            </Pressable>
          </View>
        }
      />

      {!isHydrated ? (
        <View style={styles.loadingState}>
          <ActivityIndicator size="small" color={colors.accent} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
            Loading portfolio analytics…
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(bottomInset, 16) + 40 },
            isTablet && !isDesktop && {
              width: '100%',
              maxWidth: 760,
              alignSelf: 'center',
              paddingHorizontal: SPACING.lg,
            },
            isWideGrid && {
              width: '100%',
              maxWidth: Math.max(pageMaxWidth, 1180),
              alignSelf: 'center',
              paddingHorizontal: SPACING.xl,
            },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={pullRefreshing}
              onRefresh={() => void handlePullRefresh()}
              tintColor={colors.accent}
            />
          }
        >
          {!combinedSummary.hasAnyInvestments ? (
            <Card style={styles.emptyPortfolioCard}>
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: colors.accentSoft, borderColor: colors.border },
                ]}
              >
                <TrendingUp size={24} color={colors.accent} />
              </View>
              <Text
                style={[
                  TYPOGRAPHY.headline,
                  { color: colors.textPrimary, textAlign: 'center' },
                ]}
              >
                Track your investments in one place
              </Text>
              <Text
                style={[
                  TYPOGRAPHY.caption,
                  { color: colors.textSecondary, textAlign: 'center', maxWidth: 420 },
                ]}
              >
                Add manual crypto, stocks, or broker balances, or connect a read-only Binance API
                key from your Accounts tab to see equity curves, allocation, and P&amp;L analytics.
              </Text>
              <View style={styles.emptyCtaRow}>
                <Button
                  title={linkedManualAccount ? 'Open Manual Portfolio' : 'Set Up Manual Portfolio'}
                  onPress={handleOpenManualSetup}
                  variant="primary"
                  size="sm"
                />
                <Button
                  title={linkedAutomatedAccount ? 'Connect Binance' : 'Manage Accounts'}
                  onPress={handleOpenAutomatedSetup}
                  variant="secondary"
                  size="sm"
                />
              </View>
            </Card>
          ) : (
            <>
              {/* Top Control Bar: Standard SegmentedControl Scope Switch (+ Timeframe Tabs on Desktop) */}
              <View style={[styles.controlBar, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                <View style={isDesktop ? { width: 320 } : { flex: 1 }}>
                  <SegmentedControl
                    options={SCOPE_OPTIONS}
                    value={scope}
                    onChange={selectScope}
                  />
                </View>
                {isDesktop ? rangeTabs : null}
              </View>

              {!isOnline ? (
                <View
                  style={[
                    styles.statusBanner,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <WifiOff size={14} color={colors.textSecondary} strokeWidth={2} />
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}>
                    Offline — showing saved analytics.
                  </Text>
                </View>
              ) : activeSyncError ? (
                <View
                  style={[
                    styles.statusBanner,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.expense },
                  ]}
                >
                  <AlertCircle size={14} color={colors.expense} strokeWidth={2} />
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textSecondary, flex: 1 }]}
                    numberOfLines={2}
                  >
                    {activeSyncError}
                  </Text>
                  <Pressable
                    onPress={() => {
                      haptics.selection();
                      void handleRefreshAll();
                    }}
                    disabled={isRefreshing}
                    accessibilityRole="button"
                    accessibilityLabel="Retry live refresh"
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: colors.accent, fontWeight: '700' },
                      ]}
                    >
                      Retry
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {/* Swipeable Scoped Analytics Body */}
              <GestureDetector gesture={scopeSwipePan}>
                <Animated.View style={[{ gap: SPACING.md }, scopeBodyAnimStyle]}>
              {/* Top KPI Ribbon: 4-col hairline strip on desktop, 2x2 grid on mobile */}
              <Card padding="none">
                {isDesktop ? (
                  <View style={styles.kpiRowDesktop}>
                    {kpiItems.map((item, idx) => (
                      <React.Fragment key={item.label}>
                        <View style={styles.kpiCell}>
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                            {item.label}
                          </Text>
                          <Text
                            style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: item.color }]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                          >
                            {item.value}
                          </Text>
                          <Text
                            style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                            numberOfLines={1}
                          >
                            {item.sub}
                          </Text>
                        </View>
                        {idx < kpiItems.length - 1 ? (
                          <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
                        ) : null}
                      </React.Fragment>
                    ))}
                  </View>
                ) : (
                  <View>
                    <View style={styles.kpiRowMobile}>
                      {kpiItems.slice(0, 2).map((item, idx) => (
                        <React.Fragment key={item.label}>
                          <View style={styles.kpiCellMobile}>
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                              {item.label}
                            </Text>
                            <Text
                              style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: item.color }]}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                            >
                              {item.value}
                            </Text>
                            <Text
                              style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                              numberOfLines={1}
                            >
                              {item.sub}
                            </Text>
                          </View>
                          {idx === 0 ? (
                            <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
                          ) : null}
                        </React.Fragment>
                      ))}
                    </View>
                    <Divider />
                    <View style={styles.kpiRowMobile}>
                      {kpiItems.slice(2, 4).map((item, idx) => (
                        <React.Fragment key={item.label}>
                          <View style={styles.kpiCellMobile}>
                            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                              {item.label}
                            </Text>
                            <Text
                              style={[TYPOGRAPHY.headline, TABULAR_NUMS, { color: item.color }]}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                            >
                              {item.value}
                            </Text>
                            <Text
                              style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}
                              numberOfLines={1}
                            >
                              {item.sub}
                            </Text>
                          </View>
                          {idx === 0 ? (
                            <View style={[styles.kpiVertDivider, { backgroundColor: colors.border }]} />
                          ) : null}
                        </React.Fragment>
                      ))}
                    </View>
                  </View>
                )}
              </Card>

              {/* Responsive 2-Column Analytics Grid on Laptop/Desktop, Clean Stack on Mobile */}
              {isDesktop ? (
                <>
                  <View style={styles.desktopGridRow}>
                    <View style={styles.col7}>{equityCurveCard}</View>
                    <View style={styles.col5}>{dailyPnlCard}</View>
                  </View>
                  <View style={styles.desktopGridRow}>
                    <View style={styles.col7}>{allocationCard}</View>
                    <View style={styles.col5}>{attributionCard}</View>
                  </View>
                  <View style={styles.desktopGridRow}>
                    <View style={styles.col7}>{activityCashFlowCard}</View>
                    <View style={styles.col5}>{ordersAndPnlCard}</View>
                  </View>
                </>
              ) : (
                <View style={styles.mobileStack}>
                  {equityCurveCard}
                  {dailyPnlCard}
                  {allocationCard}
                  {attributionCard}
                  {activityCashFlowCard}
                  {ordersAndPnlCard}
                </View>
              )}
                </Animated.View>
              </GestureDetector>
            </>
          )}
        </ScrollView>
      )}

      <CoinDetailSheet
        visible={Boolean(selectedCoinSymbol)}
        symbol={selectedCoinSymbol}
        quote={selectedCoinQuote}
        holding={scope === 'automated' ? null : selectedHolding}
        binanceHoldings={scope === 'manual' ? [] : binance.holdings}
        binanceTotalUsd={binance.totalUsd}
        costBasis={
          scope === 'manual' || !selectedCoinSymbol
            ? null
            : binance.costBasisByAsset?.[selectedCoinSymbol.toUpperCase()] ?? null
        }
        trades={scope === 'manual' ? [] : binance.trades ?? []}
        openOrders={scope === 'manual' ? [] : binance.openOrders ?? []}
        readOnly
        isStarred={selectedCoinStarred}
        isOnline={isOnline}
        masked={masked}
        onClose={() => setSelectedCoinSymbol(null)}
        onToggleStar={(sym) => {
          if (selectedCoinStarred) void removeFromWatchlist(sym);
          else void addToWatchlist(sym);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  emptyPortfolioCard: {
    alignItems: 'center',
    paddingVertical: SPACING.xl + 8,
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm + 4,
    marginTop: SPACING.md,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCtaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextBtn: {
    height: 34,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: 56,
    gap: SPACING.md,
  },
  controlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  underlineTabRow: {
    flexDirection: 'row',
    gap: SPACING.lg,
  },
  underlineTab: {
    paddingBottom: SPACING.sm,
  },
  rangeTabRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  rangeTab: {
    paddingBottom: 6,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  kpiRowDesktop: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  kpiRowMobile: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  kpiCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    gap: 3,
  },
  kpiCellMobile: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 4,
    gap: 2,
  },
  kpiVertDivider: {
    width: StyleSheet.hairlineWidth,
  },
  desktopGridRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    alignItems: 'stretch',
  },
  col7: {
    flex: 7,
    minWidth: 0,
  },
  col5: {
    flex: 5,
    minWidth: 0,
  },
  mobileStack: {
    gap: SPACING.md,
  },
  panelCard: {
    gap: SPACING.sm + 4,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  rangeFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emptyHint: {
    paddingVertical: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
