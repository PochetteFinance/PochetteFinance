import type { TimeSeriesPoint } from '@/types/analytics';
import type { ExchangeRate } from '@/types/domain';
import type {
  BinanceSyncSnapshot,
  CoinMarketQuote,
  InvestmentAssetClass,
  InvestmentSnapshot,
  ManualInvestment,
} from '@/types/investments';
import {
  convertMinorAmount,
  minorFactor,
  minorToMajorNumber,
  resolveExchangeRate,
} from '@/utils/money';

export function majorToMinor(amount: number, currencyCode: string): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * minorFactor(currencyCode));
}

export interface ValuedManualInvestment {
  item: ManualInvestment;
  valueUsd: number;
  valueBaseMinor: number;
  costBasisBaseMinor: number | null;
  gainBaseMinor: number | null;
  gainPct: number | null;
  livePriceUsd: number | null;
  change24hPct: number | null;
  isLivePriced: boolean;
}

export interface AllocationBucket {
  assetClass: InvestmentAssetClass;
  label: string;
  valueBaseMinor: number;
  sharePct: number;
  color: string;
}

export interface PortfolioSummary {
  totalBaseMinor: number;
  totalUsd: number;
  binanceBaseMinor: number;
  manualBaseMinor: number;
  totalCostBasisBaseMinor: number | null;
  totalGainBaseMinor: number | null;
  totalGainPct: number | null;
  valuedManualItems: ValuedManualInvestment[];
  allocation: AllocationBucket[];
  trendPoints: TimeSeriesPoint[];
  hasAnyInvestments: boolean;
  missingUsdRate: boolean;
}

export const ASSET_CLASS_META: Record<
  InvestmentAssetClass,
  { label: string; color: string }
> = {
  crypto: { label: 'Crypto', color: '#F7931A' },
  forex: { label: 'Forex', color: '#3B82F6' },
  stocks: { label: 'Stocks & ETFs', color: '#10B981' },
  commodities: { label: 'Commodities', color: '#D4AF37' },
  other: { label: 'Other', color: '#8B5CF6' },
};

export function usdToBaseMinor(
  usdAmount: number,
  baseCurrency: string,
  exchangeRates: readonly ExchangeRate[],
): { minor: number; missingRate: boolean } {
  if (!Number.isFinite(usdAmount)) return { minor: 0, missingRate: false };
  const target = baseCurrency.toUpperCase();
  const usdMinor = majorToMinor(usdAmount, 'USD');
  if (target === 'USD') {
    return { minor: usdMinor, missingRate: false };
  }
  const rate = resolveExchangeRate('USD', target, exchangeRates);
  const converted = convertMinorAmount(usdMinor, 'USD', target, rate?.rate);
  if (converted !== null) {
    return { minor: converted, missingRate: false };
  }
  // Fallback: display in USD scale if user hasn't added a USD -> base rate yet
  return { minor: majorToMinor(usdAmount, target), missingRate: true };
}

export function minorToUsd(
  amountMinor: number,
  currencyCode: string,
  exchangeRates: readonly ExchangeRate[],
): number {
  const code = currencyCode.toUpperCase();
  if (code === 'USD') {
    return minorToMajorNumber(amountMinor, 'USD');
  }
  const rate = resolveExchangeRate(code, 'USD', exchangeRates);
  const conv = convertMinorAmount(amountMinor, code, 'USD', rate?.rate);
  if (conv !== null) {
    return minorToMajorNumber(conv, 'USD');
  }
  return minorToMajorNumber(amountMinor, code);
}

function formatDateKeyLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  const day = Number(parts[2]);
  return `${months[monthIdx]} ${day}`;
}

export function computeWeightedAveragePrice(
  currentQty: number,
  currentAvgPrice: number | null,
  addedQty: number,
  buyPrice: number,
): number {
  const safeCurrentQty = Math.max(0, currentQty);
  const safeAddedQty = Math.max(0, addedQty);
  const totalQty = safeCurrentQty + safeAddedQty;
  if (totalQty <= 0) return buyPrice;
  if (currentAvgPrice == null || currentAvgPrice <= 0 || safeCurrentQty === 0) {
    return buyPrice;
  }
  return (safeCurrentQty * currentAvgPrice + safeAddedQty * buyPrice) / totalQty;
}

export function computePortfolioSummary(params: {
  investments: readonly ManualInvestment[];
  quotes: Record<string, CoinMarketQuote>;
  binance: BinanceSyncSnapshot;
  snapshots: readonly InvestmentSnapshot[];
  baseCurrency: string;
  exchangeRates: readonly ExchangeRate[];
}): PortfolioSummary {
  const { investments, quotes, binance, snapshots, baseCurrency, exchangeRates } = params;
  const target = baseCurrency.toUpperCase();
  let missingUsdRate = false;

  const binanceConv = usdToBaseMinor(binance.connected ? binance.totalUsd : 0, target, exchangeRates);
  if (binance.connected && binance.totalUsd > 0 && binanceConv.missingRate) {
    missingUsdRate = true;
  }
  const binanceBaseMinor = binanceConv.minor;

  let manualBaseMinor = 0;
  let manualUsdTotal = 0;
  let trackedCostBasisMinor = 0;
  let trackedValueForCostMinor = 0;
  let hasAnyCostBasis = false;

  const byClass = new Map<InvestmentAssetClass, number>();
  if (binanceBaseMinor > 0) {
    byClass.set('crypto', binanceBaseMinor);
  }

  const valuedManualItems: ValuedManualInvestment[] = investments.map((item) => {
    let valueUsd = 0;
    let valueBaseMinor = 0;
    let costBasisBaseMinor: number | null = null;
    let livePriceUsd: number | null = null;
    let change24hPct: number | null = null;
    let isLivePriced = false;

    if (item.mode === 'crypto_holding' && item.symbol && item.quantity != null) {
      const sym = item.symbol.toUpperCase();
      const quote = quotes[sym];
      if (quote && Number.isFinite(quote.priceUsd) && quote.priceUsd > 0) {
        livePriceUsd = quote.priceUsd;
        change24hPct = quote.change24hPct;
        valueUsd = item.quantity * quote.priceUsd;
        isLivePriced = true;
      } else {
        valueUsd = minorToMajorNumber(item.currentValueMinor, 'USD');
      }
      const conv = usdToBaseMinor(valueUsd, target, exchangeRates);
      if (conv.missingRate) missingUsdRate = true;
      valueBaseMinor = conv.minor;

      if (item.avgBuyPriceUsd != null && item.avgBuyPriceUsd > 0) {
        const costUsd = item.quantity * item.avgBuyPriceUsd;
        costBasisBaseMinor = usdToBaseMinor(costUsd, target, exchangeRates).minor;
      } else if (item.costBasisMinor != null && item.costBasisMinor > 0) {
        costBasisBaseMinor = usdToBaseMinor(
          minorToMajorNumber(item.costBasisMinor, 'USD'),
          target,
          exchangeRates,
        ).minor;
      }
    } else {
      const itemCurrency = item.currencyCode.toUpperCase();
      if (itemCurrency === target) {
        valueBaseMinor = item.currentValueMinor;
      } else {
        const rate = resolveExchangeRate(itemCurrency, target, exchangeRates);
        const conv = convertMinorAmount(item.currentValueMinor, itemCurrency, target, rate?.rate);
        valueBaseMinor = conv ?? item.currentValueMinor;
      }
      valueUsd = minorToUsd(item.currentValueMinor, itemCurrency, exchangeRates);

      if (item.costBasisMinor != null && item.costBasisMinor > 0) {
        if (itemCurrency === target) {
          costBasisBaseMinor = item.costBasisMinor;
        } else {
          const rate = resolveExchangeRate(itemCurrency, target, exchangeRates);
          const conv = convertMinorAmount(item.costBasisMinor, itemCurrency, target, rate?.rate);
          costBasisBaseMinor = conv ?? item.costBasisMinor;
        }
      }
    }

    manualBaseMinor += valueBaseMinor;
    manualUsdTotal += valueUsd;
    byClass.set(item.assetClass, (byClass.get(item.assetClass) ?? 0) + valueBaseMinor);

    let gainBaseMinor: number | null = null;
    let gainPct: number | null = null;
    if (costBasisBaseMinor !== null && costBasisBaseMinor > 0) {
      hasAnyCostBasis = true;
      trackedCostBasisMinor += costBasisBaseMinor;
      trackedValueForCostMinor += valueBaseMinor;
      gainBaseMinor = valueBaseMinor - costBasisBaseMinor;
      gainPct = (gainBaseMinor / costBasisBaseMinor) * 100;
    }

    return {
      item,
      valueUsd,
      valueBaseMinor,
      costBasisBaseMinor,
      gainBaseMinor,
      gainPct,
      livePriceUsd,
      change24hPct,
      isLivePriced,
    };
  });

  const totalBaseMinor = binanceBaseMinor + manualBaseMinor;
  const totalUsd = (binance.connected ? binance.totalUsd : 0) + manualUsdTotal;
  const totalGainBaseMinor = hasAnyCostBasis
    ? trackedValueForCostMinor - trackedCostBasisMinor
    : null;
  const totalGainPct =
    hasAnyCostBasis && trackedCostBasisMinor > 0 && totalGainBaseMinor !== null
      ? (totalGainBaseMinor / trackedCostBasisMinor) * 100
      : null;

  const allocation: AllocationBucket[] = Array.from(byClass.entries())
    .filter(([, val]) => val > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([assetClass, valueBaseMinor]) => ({
      assetClass,
      label: ASSET_CLASS_META[assetClass].label,
      valueBaseMinor,
      sharePct: totalBaseMinor > 0 ? (valueBaseMinor / totalBaseMinor) * 100 : 0,
      color: ASSET_CLASS_META[assetClass].color,
    }));

  // Build combined daily portfolio trend from manual portfolio snapshots + Binance daily history
  const manualByDateUsd = new Map<string, number>();
  for (const snap of snapshots) {
    if (snap.source === 'portfolio' && snap.investmentId === null) {
      manualByDateUsd.set(snap.dateKey, snap.valueUsd);
    }
  }

  const binanceByDateUsd = new Map<string, number>();
  if (binance.connected && binance.dailyHistory.length > 0) {
    for (const pt of binance.dailyHistory) {
      binanceByDateUsd.set(pt.dateKey, pt.totalUsd);
    }
  }

  const sortedDateKeys = Array.from(
    new Set<string>([...manualByDateUsd.keys(), ...binanceByDateUsd.keys()]),
  ).sort((a, b) => a.localeCompare(b));

  const byDateUsd = new Map<string, number>();
  let lastKnownManualUsd: number | null = null;
  let lastKnownBinanceUsd: number | null = null;
  const hasManualHistory = manualByDateUsd.size > 0;
  const hasBinanceHistory = binanceByDateUsd.size > 0;

  for (const dateKey of sortedDateKeys) {
    if (manualByDateUsd.has(dateKey)) {
      lastKnownManualUsd = manualByDateUsd.get(dateKey)!;
    }
    if (binanceByDateUsd.has(dateKey)) {
      lastKnownBinanceUsd = binanceByDateUsd.get(dateKey)!;
    }

    // Carry forward each source once it has appeared; never backfill today's
    // manual balance onto earlier dates or drop Binance to 0 mid-series.
    const manualVal =
      lastKnownManualUsd !== null
        ? lastKnownManualUsd
        : !hasManualHistory && investments.length > 0
          ? manualUsdTotal
          : 0;
    const binanceVal =
      binance.connected && hasBinanceHistory ? (lastKnownBinanceUsd ?? 0) : 0;
    const sum = manualVal + binanceVal;
    if (sum > 0) {
      byDateUsd.set(dateKey, sum);
    }
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  if (totalUsd > 0) {
    byDateUsd.set(todayKey, totalUsd);
  } else if (byDateUsd.has(todayKey)) {
    byDateUsd.delete(todayKey);
  }

  const trendPoints: TimeSeriesPoint[] = Array.from(byDateUsd.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-365)
    .map(([dateKey, valueUsd]) => ({
      key: dateKey,
      dateIso: `${dateKey}T00:00:00.000Z`,
      label: formatDateKeyLabel(dateKey),
      valueMinor: usdToBaseMinor(valueUsd, target, exchangeRates).minor,
    }));

  return {
    totalBaseMinor,
    totalUsd,
    binanceBaseMinor,
    manualBaseMinor,
    totalCostBasisBaseMinor: hasAnyCostBasis ? trackedCostBasisMinor : null,
    totalGainBaseMinor,
    totalGainPct,
    valuedManualItems,
    allocation,
    trendPoints,
    hasAnyInvestments: investments.length > 0 || binance.connected,
    missingUsdRate,
  };
}
