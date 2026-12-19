import type {
  BinanceAssetCostBasis,
  BinanceOpenOrder,
  BinanceSyncSnapshot,
  BinanceTradeFill,
  BinanceTransferRecord,
  BinanceYieldRecord,
  CoinMarketQuote,
  InvestmentSnapshot,
  ManualInvestment,
  WatchlistCoin,
} from '@/types/investments';

function daysAgoMs(days: number, hoursOffset = 0): number {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(d.getUTCHours() - hoursOffset);
  return d.getTime();
}

function daysAgoIso(days: number): string {
  return new Date(daysAgoMs(days)).toISOString();
}

function daysAgoKey(days: number): string {
  return daysAgoIso(days).slice(0, 10);
}

function buildDemoCurve(
  days: number,
  startUsd: number,
  endUsd: number,
  seed: number,
): { dateKey: string; valueUsd: number }[] {
  let h = seed;
  const rnd = () => {
    h = (h * 16807) % 2147483647;
    return h / 2147483647;
  };
  const points: { dateKey: string; valueUsd: number }[] = [];
  for (let i = days; i >= 0; i -= 1) {
    const progress = (days - i) / Math.max(1, days);
    const trend = startUsd + (endUsd - startUsd) * progress;
    const wave = i === 0 ? 0 : (rnd() - 0.48) * startUsd * 0.045;
    points.push({
      dateKey: daysAgoKey(i),
      valueUsd: Math.max(100, Number((trend + wave).toFixed(4))),
    });
  }
  return points;
}

export function buildDemoInvestmentsData(): {
  investments: ManualInvestment[];
  snapshots: InvestmentSnapshot[];
  watchlist: WatchlistCoin[];
  quotes: Record<string, CoinMarketQuote>;
  binance: BinanceSyncSnapshot;
} {
  const nowIso = new Date().toISOString();

  const quotes: Record<string, CoinMarketQuote> = {
    BTC: {
      symbol: 'BTC',
      name: 'Bitcoin',
      pair: 'BTCUSDT',
      priceUsd: 94285.42,
      change24hPct: 2.84,
      change24hUsd: 2603.15,
      high24hUsd: 95120.0,
      low24hUsd: 91450.5,
      volume24hUsd: 38_420_000_000,
      marketCapUsd: 1_865_000_000_000,
      marketCapRank: 1,
      fetchedAt: nowIso,
    },
    ETH: {
      symbol: 'ETH',
      name: 'Ethereum',
      pair: 'ETHUSDT',
      priceUsd: 3368.75,
      change24hPct: 1.92,
      change24hUsd: 63.45,
      high24hUsd: 3422.1,
      low24hUsd: 3285.0,
      volume24hUsd: 17_910_000_000,
      marketCapUsd: 405_200_000_000,
      marketCapRank: 2,
      fetchedAt: nowIso,
    },
    SOL: {
      symbol: 'SOL',
      name: 'Solana',
      pair: 'SOLUSDT',
      priceUsd: 196.48,
      change24hPct: 4.35,
      change24hUsd: 8.19,
      high24hUsd: 201.2,
      low24hUsd: 186.9,
      volume24hUsd: 4_850_000_000,
      marketCapUsd: 93_400_000_000,
      marketCapRank: 5,
      fetchedAt: nowIso,
    },
    BNB: {
      symbol: 'BNB',
      name: 'BNB',
      pair: 'BNBUSDT',
      priceUsd: 684.3,
      change24hPct: -0.64,
      change24hUsd: -4.41,
      high24hUsd: 694.0,
      low24hUsd: 676.5,
      volume24hUsd: 1_920_000_000,
      marketCapUsd: 99_100_000_000,
      marketCapRank: 4,
      fetchedAt: nowIso,
    },
    XRP: {
      symbol: 'XRP',
      name: 'XRP',
      pair: 'XRPUSDT',
      priceUsd: 2.3845,
      change24hPct: 3.18,
      change24hUsd: 0.0735,
      high24hUsd: 2.441,
      low24hUsd: 2.29,
      volume24hUsd: 5_210_000_000,
      marketCapUsd: 136_000_000_000,
      marketCapRank: 3,
      fetchedAt: nowIso,
    },
    LINK: {
      symbol: 'LINK',
      name: 'Chainlink',
      pair: 'LINKUSDT',
      priceUsd: 22.84,
      change24hPct: -1.42,
      change24hUsd: -0.33,
      high24hUsd: 23.65,
      low24hUsd: 22.15,
      volume24hUsd: 780_000_000,
      marketCapUsd: 14_300_000_000,
      marketCapRank: 13,
      fetchedAt: nowIso,
    },
  };

  const investments: ManualInvestment[] = [
    {
      id: 'demo_inv_btc',
      mode: 'crypto_holding',
      name: 'Bitcoin',
      platform: 'Ledger Flex',
      assetClass: 'crypto',
      symbol: 'BTC',
      quantity: 0.342518,
      avgBuyPriceUsd: 78400,
      currencyCode: 'USD',
      currentValueMinor: Math.round(0.342518 * quotes.BTC.priceUsd * 100),
      costBasisMinor: null,
      notes: 'Long-term cold storage',
      createdAt: daysAgoIso(60),
      updatedAt: nowIso,
    },
    {
      id: 'demo_inv_eth',
      mode: 'crypto_holding',
      name: 'Ethereum',
      platform: 'MetaMask',
      assetClass: 'crypto',
      symbol: 'ETH',
      quantity: 3.6542,
      avgBuyPriceUsd: 2890,
      currencyCode: 'USD',
      currentValueMinor: Math.round(3.6542 * quotes.ETH.priceUsd * 100),
      costBasisMinor: null,
      notes: 'Core ETH position',
      createdAt: daysAgoIso(45),
      updatedAt: nowIso,
    },
    {
      id: 'demo_inv_sol',
      mode: 'crypto_holding',
      name: 'Solana',
      platform: 'Phantom',
      assetClass: 'crypto',
      symbol: 'SOL',
      quantity: 28.5,
      avgBuyPriceUsd: 148.2,
      currencyCode: 'USD',
      currentValueMinor: Math.round(28.5 * quotes.SOL.priceUsd * 100),
      costBasisMinor: null,
      notes: null,
      createdAt: daysAgoIso(32),
      updatedAt: nowIso,
    },
    {
      id: 'demo_inv_forex',
      mode: 'platform_balance',
      name: 'IC Markets Forex',
      platform: 'MetaTrader 5',
      assetClass: 'forex',
      symbol: null,
      quantity: null,
      avgBuyPriceUsd: null,
      currencyCode: 'USD',
      currentValueMinor: 485042,
      costBasisMinor: 420000,
      notes: 'EUR/USD & XAU/USD swing account',
      createdAt: daysAgoIso(40),
      updatedAt: nowIso,
    },
    {
      id: 'demo_inv_etf',
      mode: 'platform_balance',
      name: 'S&P 500 ETF (VOO)',
      platform: 'Interactive Brokers',
      assetClass: 'stocks',
      symbol: null,
      quantity: null,
      avgBuyPriceUsd: null,
      currencyCode: 'USD',
      currentValueMinor: 642015,
      costBasisMinor: 560000,
      notes: 'Monthly index contribution',
      createdAt: daysAgoIso(90),
      updatedAt: nowIso,
    },
  ];

  const manualTotalUsd =
    0.342518 * quotes.BTC.priceUsd +
    3.6542 * quotes.ETH.priceUsd +
    28.5 * quotes.SOL.priceUsd +
    4850.42 +
    6420.15;

  const binanceHoldings = [
    {
      asset: 'BTC',
      free: 0.12845,
      locked: 0,
      total: 0.12845,
      wallet: 'spot' as const,
      priceUsd: quotes.BTC.priceUsd,
      valueUsd: 0.12845 * quotes.BTC.priceUsd,
      change24hPct: quotes.BTC.change24hPct,
    },
    {
      asset: 'ETH',
      free: 1.8425,
      locked: 0,
      total: 1.8425,
      wallet: 'spot' as const,
      priceUsd: quotes.ETH.priceUsd,
      valueUsd: 1.8425 * quotes.ETH.priceUsd,
      change24hPct: quotes.ETH.change24hPct,
    },
    {
      asset: 'USDT',
      free: 3420.875,
      locked: 0,
      total: 3420.875,
      wallet: 'funding' as const,
      priceUsd: 1,
      valueUsd: 3420.875,
      change24hPct: 0,
    },
    {
      asset: 'BNB',
      free: 0,
      locked: 6.4215,
      total: 6.4215,
      wallet: 'earn' as const,
      priceUsd: quotes.BNB.priceUsd,
      valueUsd: 6.4215 * quotes.BNB.priceUsd,
      change24hPct: quotes.BNB.change24hPct,
    },
    {
      asset: 'SOL',
      free: 0,
      locked: 14.25,
      total: 14.25,
      wallet: 'earn' as const,
      priceUsd: quotes.SOL.priceUsd,
      valueUsd: 14.25 * quotes.SOL.priceUsd,
      change24hPct: quotes.SOL.change24hPct,
    },
    {
      asset: 'XRP',
      free: 620.5,
      locked: 0,
      total: 620.5,
      wallet: 'spot' as const,
      priceUsd: quotes.XRP.priceUsd,
      valueUsd: 620.5 * quotes.XRP.priceUsd,
      change24hPct: quotes.XRP.change24hPct,
    },
  ];

  const spotUsd = binanceHoldings
    .filter((h) => h.wallet === 'spot')
    .reduce((sum, h) => sum + h.valueUsd, 0);
  const fundingUsd = binanceHoldings
    .filter((h) => h.wallet === 'funding')
    .reduce((sum, h) => sum + h.valueUsd, 0);
  const earnUsd = binanceHoldings
    .filter((h) => h.wallet === 'earn')
    .reduce((sum, h) => sum + h.valueUsd, 0);
  const binanceTotalUsd = spotUsd + fundingUsd + earnUsd;

  const binanceCurve = buildDemoCurve(90, binanceTotalUsd * 0.78, binanceTotalUsd, 19);
  const manualCurve = buildDemoCurve(90, manualTotalUsd * 0.81, manualTotalUsd, 41);

  // Realistic executed trade fills across BTC, ETH, SOL, BNB, XRP
  const trades: BinanceTradeFill[] = [
    {
      id: 'demo_tr_1',
      symbol: 'BTCUSDT',
      asset: 'BTC',
      side: 'BUY',
      priceUsd: 91840.0,
      quantity: 0.0325,
      quoteUsd: 2984.8,
      feeUsd: 2.24,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(2, 4),
    },
    {
      id: 'demo_tr_2',
      symbol: 'SOLUSDT',
      asset: 'SOL',
      side: 'SELL',
      priceUsd: 192.4,
      quantity: 6.5,
      quoteUsd: 1250.6,
      feeUsd: 0.94,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(5, 7),
    },
    {
      id: 'demo_tr_3',
      symbol: 'ETHUSDT',
      asset: 'ETH',
      side: 'BUY',
      priceUsd: 3142.5,
      quantity: 0.85,
      quoteUsd: 2671.13,
      feeUsd: 2.0,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(9, 2),
    },
    {
      id: 'demo_tr_4',
      symbol: 'XRPUSDT',
      asset: 'XRP',
      side: 'BUY',
      priceUsd: 2.12,
      quantity: 620.5,
      quoteUsd: 1315.46,
      feeUsd: 1.32,
      feeAsset: 'USDT',
      timestamp: daysAgoMs(14, 11),
    },
    {
      id: 'demo_tr_5',
      symbol: 'BNBUSDT',
      asset: 'BNB',
      side: 'BUY',
      priceUsd: 698.5,
      quantity: 6.4215,
      quoteUsd: 4485.42,
      feeUsd: 3.36,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(21, 5),
    },
    {
      id: 'demo_tr_6',
      symbol: 'BTCUSDT',
      asset: 'BTC',
      side: 'BUY',
      priceUsd: 84200.0,
      quantity: 0.09595,
      quoteUsd: 8078.99,
      feeUsd: 6.06,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(34, 9),
    },
    {
      id: 'demo_tr_7',
      symbol: 'SOLUSDT',
      asset: 'SOL',
      side: 'BUY',
      priceUsd: 158.6,
      quantity: 20.75,
      quoteUsd: 3290.95,
      feeUsd: 2.47,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(42, 3),
    },
    {
      id: 'demo_tr_8',
      symbol: 'ETHUSDT',
      asset: 'ETH',
      side: 'SELL',
      priceUsd: 3290.0,
      quantity: 0.5,
      quoteUsd: 1645.0,
      feeUsd: 1.23,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(49, 6),
    },
    {
      id: 'demo_tr_9',
      symbol: 'ETHUSDT',
      asset: 'ETH',
      side: 'BUY',
      priceUsd: 2860.0,
      quantity: 1.4925,
      quoteUsd: 4268.55,
      feeUsd: 3.2,
      feeAsset: 'BNB',
      timestamp: daysAgoMs(63, 8),
    },
  ];

  // Realistic cost basis & realized P&L per asset (BNB intentionally slightly underwater for contrast)
  const costBasisByAsset: Record<string, BinanceAssetCostBasis> = {
    BTC: { asset: 'BTC', avgEntryPriceUsd: 86133.12, realizedPnlUsd: 0, feesPaidUsd: 8.3 },
    ETH: { asset: 'ETH', avgEntryPriceUsd: 2962.54, realizedPnlUsd: 213.77, feesPaidUsd: 6.43 },
    SOL: { asset: 'SOL', avgEntryPriceUsd: 158.6, realizedPnlUsd: 218.76, feesPaidUsd: 3.41 },
    BNB: { asset: 'BNB', avgEntryPriceUsd: 698.5, realizedPnlUsd: 0, feesPaidUsd: 3.36 },
    XRP: { asset: 'XRP', avgEntryPriceUsd: 2.12, realizedPnlUsd: 0, feesPaidUsd: 1.32 },
  };
  const totalFeesPaidUsd = trades.reduce((acc, t) => acc + t.feeUsd, 0);
  const totalRealizedPnlUsd = Object.values(costBasisByAsset).reduce(
    (acc, c) => acc + c.realizedPnlUsd,
    0,
  );

  // Realistic deposits & withdrawals (last 90 days)
  const transfers: BinanceTransferRecord[] = [
    {
      id: 'demo_trf_1',
      kind: 'deposit',
      asset: 'USDT',
      amount: 6500,
      valueUsd: 6500,
      status: 'Completed',
      timestamp: daysAgoMs(6, 3),
    },
    {
      id: 'demo_trf_2',
      kind: 'withdrawal',
      asset: 'USDT',
      amount: 2200,
      valueUsd: 2200,
      status: 'Completed',
      timestamp: daysAgoMs(18, 9),
    },
    {
      id: 'demo_trf_3',
      kind: 'deposit',
      asset: 'BTC',
      amount: 0.08,
      valueUsd: Number((0.08 * quotes.BTC.priceUsd).toFixed(2)),
      status: 'Completed',
      timestamp: daysAgoMs(38, 12),
    },
    {
      id: 'demo_trf_4',
      kind: 'deposit',
      asset: 'USDT',
      amount: 14500,
      valueUsd: 14500,
      status: 'Completed',
      timestamp: daysAgoMs(65, 5),
    },
  ];
  const totalDepositedUsd = transfers
    .filter((t) => t.kind === 'deposit')
    .reduce((acc, t) => acc + t.valueUsd, 0);
  const totalWithdrawnUsd = transfers
    .filter((t) => t.kind === 'withdrawal')
    .reduce((acc, t) => acc + t.valueUsd, 0);

  // Realistic active limit / stop orders
  const openOrders: BinanceOpenOrder[] = [
    {
      id: 'demo_ord_1',
      symbol: 'BTCUSDT',
      asset: 'BTC',
      side: 'BUY',
      orderType: 'LIMIT',
      priceUsd: 89500,
      quantity: 0.02,
      executedQty: 0,
      totalUsd: 1790,
      timestamp: daysAgoMs(1, 3),
    },
    {
      id: 'demo_ord_2',
      symbol: 'SOLUSDT',
      asset: 'SOL',
      side: 'SELL',
      orderType: 'LIMIT',
      priceUsd: 215.0,
      quantity: 5.0,
      executedQty: 0,
      totalUsd: 1075,
      timestamp: daysAgoMs(3, 6),
    },
    {
      id: 'demo_ord_3',
      symbol: 'ETHUSDT',
      asset: 'ETH',
      side: 'BUY',
      orderType: 'STOP_LOSS_LIMIT',
      priceUsd: 3150.0,
      quantity: 0.35,
      executedQty: 0,
      totalUsd: 1102.5,
      timestamp: daysAgoMs(4, 9),
    },
  ];

  // Realistic Simple Earn & Staking yield rewards (last 30 days)
  const yieldRewards: BinanceYieldRecord[] = [
    {
      id: 'demo_yld_1',
      asset: 'USDT',
      amount: 14.82,
      valueUsd: 14.82,
      source: 'flexible_earn',
      timestamp: daysAgoMs(1, 2),
    },
    {
      id: 'demo_yld_2',
      asset: 'SOL',
      amount: 0.145,
      valueUsd: Number((0.145 * quotes.SOL.priceUsd).toFixed(2)),
      source: 'locked_earn',
      timestamp: daysAgoMs(4, 4),
    },
    {
      id: 'demo_yld_3',
      asset: 'BNB',
      amount: 0.052,
      valueUsd: Number((0.052 * quotes.BNB.priceUsd).toFixed(2)),
      source: 'staking',
      timestamp: daysAgoMs(7, 5),
    },
    {
      id: 'demo_yld_4',
      asset: 'USDT',
      amount: 13.95,
      valueUsd: 13.95,
      source: 'flexible_earn',
      timestamp: daysAgoMs(11, 2),
    },
    {
      id: 'demo_yld_5',
      asset: 'SOL',
      amount: 0.138,
      valueUsd: Number((0.138 * quotes.SOL.priceUsd).toFixed(2)),
      source: 'locked_earn',
      timestamp: daysAgoMs(18, 6),
    },
    {
      id: 'demo_yld_6',
      asset: 'BNB',
      amount: 0.049,
      valueUsd: Number((0.049 * quotes.BNB.priceUsd).toFixed(2)),
      source: 'staking',
      timestamp: daysAgoMs(24, 3),
    },
  ];
  const totalYield30dUsd = yieldRewards.reduce((acc, y) => acc + y.valueUsd, 0);

  const binance: BinanceSyncSnapshot = {
    connected: true,
    apiKeyMasked: 'DEMO…9K4Q',
    lastSyncedAt: nowIso,
    totalUsd: binanceTotalUsd,
    spotUsd,
    fundingUsd,
    earnUsd,
    holdings: binanceHoldings.sort((a, b) => b.valueUsd - a.valueUsd),
    dailyHistory: binanceCurve.map((pt) => ({ dateKey: pt.dateKey, totalUsd: pt.valueUsd })),
    warnings: ['Demo Binance snapshot loaded locally (no real API key used).'],
    trades,
    transfers,
    openOrders,
    yieldRewards,
    costBasisByAsset,
    totalDepositedUsd,
    totalWithdrawnUsd,
    totalFeesPaidUsd,
    totalYield30dUsd,
    totalRealizedPnlUsd,
  };

  const snapshots: InvestmentSnapshot[] = manualCurve.map((pt, idx) => ({
    id: `demo_snap_${idx}`,
    source: 'portfolio',
    investmentId: null,
    dateKey: pt.dateKey,
    valueUsd: pt.valueUsd,
    createdAt: nowIso,
  }));

  const watchlist: WatchlistCoin[] = [
    { symbol: 'BTC', name: 'Bitcoin', pair: 'BTCUSDT', addedAt: nowIso, sortOrder: 0 },
    { symbol: 'ETH', name: 'Ethereum', pair: 'ETHUSDT', addedAt: nowIso, sortOrder: 1 },
    { symbol: 'SOL', name: 'Solana', pair: 'SOLUSDT', addedAt: nowIso, sortOrder: 2 },
    { symbol: 'BNB', name: 'BNB', pair: 'BNBUSDT', addedAt: nowIso, sortOrder: 3 },
    { symbol: 'XRP', name: 'XRP', pair: 'XRPUSDT', addedAt: nowIso, sortOrder: 4 },
    { symbol: 'LINK', name: 'Chainlink', pair: 'LINKUSDT', addedAt: nowIso, sortOrder: 5 },
  ];

  return { investments, snapshots, watchlist, quotes, binance };
}
