import { describe, expect, it } from '@jest/globals';
import {
  BinanceReadOnlyViolationError,
  assertStrictlyReadOnlyRestrictions,
} from '@/services/investments/binanceApi';
import { maskApiKey } from '@/services/investments/binanceCredentials';
import { parseFlexibleDecimal } from '@/components/investments/formatters';
import { hasCoinLogo, normalizeCoinLogoSymbol } from '@/services/investments/coinLogos';
import { CRYPTO_CATALOG } from '@/services/investments/cryptoCatalog';
import { hmacSha256Hex } from '@/services/investments/hmacSha256';
import { filterCoins } from '@/services/investments/marketApi';
import {
  computePortfolioSummary,
  computeWeightedAveragePrice,
} from '@/services/investments/portfolioEngine';
import type { ExchangeRate } from '@/types/domain';
import type {
  BinanceSyncSnapshot,
  CoinMarketQuote,
  InvestmentSnapshot,
  ManualInvestment,
} from '@/types/investments';

describe('HMAC-SHA256 signer', () => {
  it('matches official Binance Spot API documentation test vector', () => {
    const secret = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j';
    const query =
      'symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559';
    expect(hmacSha256Hex(secret, query)).toBe(
      'c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71',
    );
  });

  it('matches RFC 4231 test case 2 ("Jefe")', () => {
    expect(hmacSha256Hex('Jefe', 'what do ya want for nothing?')).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
  });
});

describe('Binance read-only security gate', () => {
  it('accepts strictly read-only keys', () => {
    expect(() =>
      assertStrictlyReadOnlyRestrictions({
        enableReading: true,
        enableWithdrawals: false,
        enableSpotAndMarginTrading: false,
        enableMargin: false,
        enableFutures: false,
        enableInternalTransfer: false,
        permitsUniversalTransfer: false,
        enableVanillaOptions: false,
      }),
    ).not.toThrow();
  });

  it('rejects any key with trading or withdrawal permissions enabled', () => {
    let caught: unknown = null;
    try {
      assertStrictlyReadOnlyRestrictions({
        enableReading: true,
        enableWithdrawals: true,
        enableSpotAndMarginTrading: true,
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BinanceReadOnlyViolationError);
    const violation = caught as BinanceReadOnlyViolationError;
    expect(violation.enabledPermissions).toEqual([
      'Enable Withdrawals',
      'Enable Spot & Margin Trading',
    ]);
  });

  it('rejects keys without reading enabled', () => {
    expect(() =>
      assertStrictlyReadOnlyRestrictions({
        enableReading: false,
      }),
    ).toThrow(/Enable Reading/);
  });

  it('masks API keys safely for UI display', () => {
    expect(maskApiKey('ABCDEF1234567890WXYZ')).toBe('ABCD…WXYZ');
    expect(maskApiKey('short')).toBe('••••••');
  });
});

describe('Portfolio valuation engine', () => {
  const rates: ExchangeRate[] = [
    {
      id: 'fx_eur_usd',
      fromCurrency: 'EUR',
      toCurrency: 'USD',
      rate: 1.1,
      rateDate: '2026-12-18',
      source: 'manual',
      updatedAt: '2026-12-18T00:00:00.000Z',
    },
  ];

  const quotes: Record<string, CoinMarketQuote> = {
    BTC: {
      symbol: 'BTC',
      name: 'Bitcoin',
      pair: 'BTCUSDT',
      priceUsd: 100_000,
      change24hPct: 2.5,
      change24hUsd: 2439,
      high24hUsd: 101_000,
      low24hUsd: 97_500,
      volume24hUsd: 40_000_000_000,
      marketCapUsd: 1_980_000_000_000,
      marketCapRank: 1,
      fetchedAt: '2026-12-18T20:00:00.000Z',
    },
  };

  const manualItems: ManualInvestment[] = [
    {
      id: 'inv_btc',
      mode: 'crypto_holding',
      name: 'Bitcoin',
      platform: 'Ledger',
      assetClass: 'crypto',
      symbol: 'BTC',
      quantity: 0.5,
      avgBuyPriceUsd: 80_000,
      currencyCode: 'USD',
      currentValueMinor: 4_000_000,
      costBasisMinor: null,
      notes: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    },
    {
      id: 'inv_fx',
      mode: 'platform_balance',
      name: 'IC Markets',
      platform: 'MetaTrader 5',
      assetClass: 'forex',
      symbol: null,
      quantity: null,
      avgBuyPriceUsd: null,
      currencyCode: 'EUR',
      currentValueMinor: 100_000, // 1,000 EUR -> 1,100 USD
      costBasisMinor: 90_000, // 900 EUR -> 990 USD
      notes: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    },
  ];

  const binance: BinanceSyncSnapshot = {
    connected: true,
    apiKeyMasked: 'ABCD…WXYZ',
    lastSyncedAt: '2026-12-18T20:00:00.000Z',
    totalUsd: 10_000,
    spotUsd: 8_000,
    fundingUsd: 500,
    earnUsd: 1_500,
    holdings: [],
    dailyHistory: [
      { dateKey: '2026-12-16', totalUsd: 9_500 },
      { dateKey: '2026-12-17', totalUsd: 9_800 },
    ],
    warnings: [],
  };

  it('combines live crypto, multi-currency forex, and Binance into unified totals & allocation', () => {
    const summary = computePortfolioSummary({
      investments: manualItems,
      quotes,
      binance,
      snapshots: [],
      baseCurrency: 'USD',
      exchangeRates: rates,
    });

    // 0.5 BTC @ $100,000 = $50,000 (5,000,000 cents)
    // 1,000 EUR @ 1.1 = $1,100 (110,000 cents)
    // Binance = $10,000 (1,000,000 cents)
    // Total = $61,100 (6,110,000 cents)
    expect(summary.totalBaseMinor).toBe(6_110_000);
    expect(summary.binanceBaseMinor).toBe(1_000_000);
    expect(summary.manualBaseMinor).toBe(5_110_000);

    // Cost basis: 0.5 BTC * $80,000 = $40,000 + 900 EUR * 1.1 = $990 => $40,990
    // Tracked value for cost: $50,000 + $1,100 = $51,100 -> Gain = $10,110
    expect(summary.totalCostBasisBaseMinor).toBe(4_099_000);
    expect(summary.totalGainBaseMinor).toBe(1_011_000);

    expect(summary.allocation.map((a) => a.assetClass)).toEqual(['crypto', 'forex']);
    expect(summary.trendPoints.length).toBeGreaterThanOrEqual(3);
  });

  it('computes weighted average entry price on Buy More', () => {
    // 0.5 BTC @ $80,000 + 0.5 BTC @ $100,000 => $90,000 avg entry
    expect(computeWeightedAveragePrice(0.5, 80_000, 0.5, 100_000)).toBe(90_000);
    // First entry when previous avg is null
    expect(computeWeightedAveragePrice(1, null, 0.5, 60_000)).toBe(60_000);
  });

  it('sums manual snapshots and Binance daily history on matching dates without overwriting', () => {
    const snapshots = [
      {
        id: 'snap-1',
        source: 'portfolio' as const,
        investmentId: null,
        dateKey: '2026-12-16',
        valueUsd: 50_000,
        createdAt: '2026-12-16T20:00:00.000Z',
      },
      {
        id: 'snap-2',
        source: 'portfolio' as const,
        investmentId: null,
        dateKey: '2026-12-17',
        valueUsd: 51_000,
        createdAt: '2026-12-17T20:00:00.000Z',
      },
    ];

    const combined = computePortfolioSummary({
      investments: manualItems,
      quotes,
      binance,
      snapshots,
      baseCurrency: 'USD',
      exchangeRates: rates,
    });

    const dec16 = combined.trendPoints.find((p) => p.key === '2026-12-16');
    const dec17 = combined.trendPoints.find((p) => p.key === '2026-12-17');
    // $50,000 manual + $9,500 Binance = $59,500 (5,950,000 cents)
    expect(dec16?.valueMinor).toBe(5_950_000);
    // $51,000 manual + $9,800 Binance = $60,800 (6,080,000 cents)
    expect(dec17?.valueMinor).toBe(6_080_000);

    const manualOnly = computePortfolioSummary({
      investments: manualItems,
      quotes,
      binance: { ...binance, connected: false, totalUsd: 0, dailyHistory: [] },
      snapshots,
      baseCurrency: 'USD',
      exchangeRates: rates,
    });
    expect(manualOnly.trendPoints.find((p) => p.key === '2026-12-16')?.valueMinor).toBe(5_000_000);
    expect(manualOnly.trendPoints.find((p) => p.key === '2026-12-17')?.valueMinor).toBe(5_100_000);
  });

  it('retains up to 365 daily trend points for 1Y range', () => {
    const snapshots = Array.from({ length: 140 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 0, 1 + i));
      const dateKey = d.toISOString().slice(0, 10);
      return {
        id: `snap-${i}`,
        source: 'portfolio' as const,
        investmentId: null,
        dateKey,
        valueUsd: 10_000 + i * 10,
        createdAt: d.toISOString(),
      };
    });

    const summary = computePortfolioSummary({
      investments: manualItems,
      quotes,
      binance: { ...binance, connected: false, totalUsd: 0, dailyHistory: [] },
      snapshots,
      baseCurrency: 'USD',
      exchangeRates: rates,
    });

    // 140 historical points + today (not capped at 90)
    expect(summary.trendPoints.length).toBeGreaterThanOrEqual(140);
  });

  it('filters coins with exact and prefix priority', () => {
    const coins = [
      { symbol: 'SOL', name: 'Solana', pair: 'SOLUSDT' },
      { symbol: 'BTC', name: 'Bitcoin', pair: 'BTCUSDT' },
      { symbol: 'BCH', name: 'Bitcoin Cash', pair: 'BCHUSDT' },
    ];
    const results = filterCoins(coins, 'btc');
    expect(results[0].symbol).toBe('BTC');
  });

  it('provides a dedicated vector logo for every coin in CRYPTO_CATALOG and common aliases', () => {
    for (const coin of CRYPTO_CATALOG) {
      expect(hasCoinLogo(coin.symbol)).toBe(true);
    }
    expect(normalizeCoinLogoSymbol('matic')).toBe('POL');
    expect(normalizeCoinLogoSymbol('LDUSDT')).toBe('USDT');
    expect(normalizeCoinLogoSymbol('wbtc')).toBe('BTC');
    expect(hasCoinLogo('FDUSD')).toBe(true);
    expect(hasCoinLogo('UNKNOWN_EXOTIC_TOKEN')).toBe(false);
  });

  it('parses both thousands-separator commas and European decimal commas cleanly', () => {
    expect(parseFlexibleDecimal('64,000')).toBe(64000);
    expect(parseFlexibleDecimal('64,000.50')).toBe(64000.5);
    expect(parseFlexibleDecimal('1,250,000')).toBe(1250000);
    expect(parseFlexibleDecimal('0,5')).toBe(0.5);
    expect(parseFlexibleDecimal('12,34')).toBe(12.34);
    expect(parseFlexibleDecimal('   ')).toBeNaN();
  });

  it('carries forward trend points without backfilling today manual balance onto earlier dates', () => {
    const manualSnap: InvestmentSnapshot[] = [
      {
        id: 'snap-day-2',
        source: 'portfolio',
        investmentId: null,
        dateKey: '2026-04-02',
        valueUsd: 5_000,
        createdAt: '2026-04-02T00:00:00Z',
      },
    ];
    const binanceWithGap: BinanceSyncSnapshot = {
      ...binance,
      dailyHistory: [
        { dateKey: '2026-04-01', totalUsd: 10_000 },
        { dateKey: '2026-04-02', totalUsd: 10_500 },
        { dateKey: '2026-04-03', totalUsd: 11_000 },
      ],
    };
    const summary = computePortfolioSummary({
      investments: manualItems,
      quotes,
      binance: binanceWithGap,
      snapshots: manualSnap,
      baseCurrency: 'USD',
      exchangeRates: rates,
    });

    const day1 = summary.trendPoints.find((p) => p.key === '2026-04-01');
    const day2 = summary.trendPoints.find((p) => p.key === '2026-04-02');
    const day3 = summary.trendPoints.find((p) => p.key === '2026-04-03');
    // Day 1 precedes manual history -> should not backfill today's manual balance
    expect(day1?.valueMinor).toBe(1_000_000);
    // Day 2 has both manual (5,000) + binance (10,500) = 15,500
    expect(day2?.valueMinor).toBe(1_550_000);
    // Day 3 carries forward manual (5,000) + binance (11,000) = 16,000
    expect(day3?.valueMinor).toBe(1_600_000);
  });
});
