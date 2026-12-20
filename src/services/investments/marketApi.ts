import type {
  CoinChartInterval,
  CoinChartPoint,
  CoinMarketQuote,
} from '@/types/investments';
import {
  CRYPTO_CATALOG,
  STABLECOIN_SYMBOLS,
  getCatalogEntry,
  getCoinDisplayName,
  getDefaultPairForSymbol,
} from './cryptoCatalog';

// data-api.binance.vision is Binance's dedicated public market data endpoint:
// zero API key required, CORS-enabled, and not geo-restricted.
const MARKET_API_BASES = [
  'https://data-api.binance.vision',
  'https://api.binance.com',
] as const;

const REQUEST_TIMEOUT_MS = 10_000;
const COINGECKO_TTL_MS = 10 * 60 * 1000;

interface Binance24hTicker {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  quoteVolume: string;
}

interface CoinGeckoMarketRow {
  id: string;
  symbol: string;
  market_cap: number | null;
  market_cap_rank: number | null;
}

let cachedEnrichment: {
  fetchedAt: number;
  bySymbol: Map<string, { marketCapUsd: number | null; marketCapRank: number | null }>;
} | null = null;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMarketEndpoint<T>(path: string): Promise<T> {
  let lastError: unknown = null;
  for (const base of MARKET_API_BASES) {
    try {
      return await fetchJsonWithTimeout<T>(`${base}${path}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Unable to reach market data API.');
}

async function fetchCoinGeckoEnrichment(
  symbols: readonly string[],
): Promise<Map<string, { marketCapUsd: number | null; marketCapRank: number | null }>> {
  const now = Date.now();
  const isFresh = Boolean(cachedEnrichment && now - cachedEnrichment.fetchedAt < COINGECKO_TTL_MS);

  const missingSymbols = symbols.filter((s) => {
    const sym = s.toUpperCase();
    return Boolean(getCatalogEntry(sym)?.coingeckoId) && (!isFresh || !cachedEnrichment?.bySymbol.has(sym));
  });

  if (isFresh && missingSymbols.length === 0 && cachedEnrichment) {
    return cachedEnrichment.bySymbol;
  }

  const ids = Array.from(
    new Set(
      (isFresh ? missingSymbols : symbols)
        .map((s) => getCatalogEntry(s)?.coingeckoId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  if (ids.length === 0) {
    return cachedEnrichment?.bySymbol ?? new Map();
  }

  try {
    const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(
      ids.join(','),
    )}&per_page=100&page=1&sparkline=false`;
    const rows = await fetchJsonWithTimeout<CoinGeckoMarketRow[]>(url, 5_000);
    const bySymbol = new Map<string, { marketCapUsd: number | null; marketCapRank: number | null }>(
      isFresh && cachedEnrichment ? cachedEnrichment.bySymbol : undefined,
    );
    for (const row of rows) {
      const sym = row.symbol.toUpperCase();
      bySymbol.set(sym, {
        marketCapUsd: typeof row.market_cap === 'number' && Number.isFinite(row.market_cap)
          ? row.market_cap
          : null,
        marketCapRank: typeof row.market_cap_rank === 'number' && Number.isFinite(row.market_cap_rank)
          ? row.market_cap_rank
          : null,
      });
    }
    cachedEnrichment = { fetchedAt: now, bySymbol };
    return bySymbol;
  } catch {
    // Graceful degradation: CoinGecko free tier may rate-limit or fail; Binance quotes still render cleanly.
    return cachedEnrichment?.bySymbol ?? new Map();
  }
}

export async function fetchCoinQuotes(
  symbols: readonly string[],
): Promise<Record<string, CoinMarketQuote>> {
  const uniqueSymbols = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  );
  if (uniqueSymbols.length === 0) return {};

  const nowIso = new Date().toISOString();
  const result: Record<string, CoinMarketQuote> = {};
  const pairsToFetch: { symbol: string; pair: string }[] = [];

  for (const sym of uniqueSymbols) {
    if (sym === 'USDT' || sym === 'USD') {
      result[sym] = {
        symbol: sym,
        name: getCoinDisplayName(sym),
        pair: 'USDTUSDT',
        priceUsd: 1,
        change24hPct: 0,
        change24hUsd: 0,
        high24hUsd: 1,
        low24hUsd: 1,
        volume24hUsd: 0,
        marketCapUsd: null,
        marketCapRank: null,
        fetchedAt: nowIso,
      };
      continue;
    }
    pairsToFetch.push({ symbol: sym, pair: getDefaultPairForSymbol(sym) });
  }

  const [enrichment, tickers] = await Promise.all([
    fetchCoinGeckoEnrichment(uniqueSymbols),
    pairsToFetch.length > 0
      ? fetchBinanceTickersResilient(pairsToFetch.map((p) => p.pair))
      : Promise.resolve([] as Binance24hTicker[]),
  ]);

  const tickerByPair = new Map<string, Binance24hTicker>(
    tickers.map((t) => [t.symbol.toUpperCase(), t]),
  );

  for (const { symbol, pair } of pairsToFetch) {
    const ticker = tickerByPair.get(pair.toUpperCase());
    if (!ticker) continue;
    const priceUsd = Number(ticker.lastPrice);
    if (!Number.isFinite(priceUsd)) continue;
    const extra = enrichment.get(symbol);
    result[symbol] = {
      symbol,
      name: getCoinDisplayName(symbol),
      pair,
      priceUsd,
      change24hPct: Number(ticker.priceChangePercent) || 0,
      change24hUsd: Number(ticker.priceChange) || 0,
      high24hUsd: Number(ticker.highPrice) || priceUsd,
      low24hUsd: Number(ticker.lowPrice) || priceUsd,
      volume24hUsd: Number(ticker.quoteVolume) || 0,
      marketCapUsd: extra?.marketCapUsd ?? null,
      marketCapRank: extra?.marketCapRank ?? null,
      fetchedAt: nowIso,
    };
  }

  // Apply enrichment for USDT if present
  for (const sym of Object.keys(result)) {
    const extra = enrichment.get(sym);
    if (extra && result[sym].marketCapUsd == null) {
      result[sym].marketCapUsd = extra.marketCapUsd;
      result[sym].marketCapRank = extra.marketCapRank;
    }
  }

  return result;
}

/**
 * Fetches 24h tickers in one batched query; if any single unknown pair causes
 * Binance to reject the batch, falls back to fetching individually so valid
 * coins never break.
 */
async function fetchBinanceTickersResilient(pairs: readonly string[]): Promise<Binance24hTicker[]> {
  if (pairs.length === 0) return [];
  const encoded = encodeURIComponent(JSON.stringify(pairs));
  try {
    const data = await fetchMarketEndpoint<Binance24hTicker[] | Binance24hTicker>(
      `/api/v3/ticker/24hr?symbols=${encoded}`,
    );
    return Array.isArray(data) ? data : [data];
  } catch {
    const settled = await Promise.allSettled(
      pairs.map((pair) =>
        fetchMarketEndpoint<Binance24hTicker>(
          `/api/v3/ticker/24hr?symbol=${encodeURIComponent(pair)}`,
        ),
      ),
    );
    const out: Binance24hTicker[] = [];
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value) {
        out.push(item.value);
      }
    }
    if (out.length === 0 && settled.length > 0) {
      const firstRejected = settled.find((s) => s.status === 'rejected');
      if (firstRejected && firstRejected.status === 'rejected') {
        throw firstRejected.reason;
      }
    }
    return out;
  }
}

const INTERVAL_CONFIG: Record<CoinChartInterval, { kline: string; limit: number }> = {
  '1D': { kline: '15m', limit: 96 },
  '1W': { kline: '2h', limit: 84 },
  '1M': { kline: '6h', limit: 120 },
  '3M': { kline: '1d', limit: 90 },
  '1Y': { kline: '1w', limit: 52 },
};

function formatChartLabel(ts: number, interval: CoinChartInterval): string {
  const date = new Date(ts);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (interval === '1D') {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  if (interval === '1W') {
    const hh = String(date.getHours()).padStart(2, '0');
    return `${months[date.getMonth()]} ${date.getDate()} ${hh}:00`;
  }
  if (interval === '1Y') {
    return `${months[date.getMonth()]} ${date.getDate()}, '${String(date.getFullYear()).slice(-2)}`;
  }
  return `${months[date.getMonth()]} ${date.getDate()}`;
}

export async function fetchCoinChart(
  symbol: string,
  interval: CoinChartInterval,
): Promise<CoinChartPoint[]> {
  const clean = symbol.trim().toUpperCase();
  if (clean === 'USDT' || clean === 'USD') {
    const now = Date.now();
    return [
      { timestamp: now - 86_400_000, label: 'Start', priceUsd: 1 },
      { timestamp: now, label: 'Now', priceUsd: 1 },
    ];
  }
  const pair = getDefaultPairForSymbol(clean);
  const cfg = INTERVAL_CONFIG[interval];
  const raw = await fetchMarketEndpoint<unknown[][]>(
    `/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${cfg.kline}&limit=${cfg.limit}`,
  );

  const points: CoinChartPoint[] = [];
  for (const candle of raw) {
    if (!Array.isArray(candle) || candle.length < 5) continue;
    const openTime = Number(candle[0]);
    const closePrice = Number(candle[4]);
    if (!Number.isFinite(openTime) || !Number.isFinite(closePrice)) continue;
    points.push({
      timestamp: openTime,
      label: formatChartLabel(openTime, interval),
      priceUsd: closePrice,
    });
  }
  return points;
}

export interface AssetUsdPriceMap {
  priceUsd: Map<string, number>;
  change24hPct: Map<string, number>;
}

/**
 * Fetches live USD pricing + 24h change for all Binance-listed assets.
 * Resolves direct *USDT pairs first, then cross-converts *BTC or *ETH pairs.
 */
export async function fetchAllUsdPrices(): Promise<AssetUsdPriceMap> {
  const tickers = await fetchMarketEndpoint<Binance24hTicker[]>('/api/v3/ticker/24hr');
  const priceUsd = new Map<string, number>();
  const change24hPct = new Map<string, number>();

  for (const stable of STABLECOIN_SYMBOLS) {
    priceUsd.set(stable, 1);
    change24hPct.set(stable, 0);
  }

  const btcCross: { base: string; priceInBtc: number; pct: number }[] = [];
  const ethCross: { base: string; priceInEth: number; pct: number }[] = [];

  for (const t of tickers) {
    const sym = t.symbol.toUpperCase();
    const last = Number(t.lastPrice);
    const pct = Number(t.priceChangePercent);
    if (!Number.isFinite(last) || last <= 0) continue;

    if (sym.endsWith('USDT') && sym.length > 4) {
      const base = sym.slice(0, -4);
      priceUsd.set(base, last);
      if (Number.isFinite(pct)) change24hPct.set(base, pct);
    } else if (sym.endsWith('BTC') && sym.length > 3) {
      btcCross.push({ base: sym.slice(0, -3), priceInBtc: last, pct: Number.isFinite(pct) ? pct : 0 });
    } else if (sym.endsWith('ETH') && sym.length > 3) {
      ethCross.push({ base: sym.slice(0, -3), priceInEth: last, pct: Number.isFinite(pct) ? pct : 0 });
    }
  }

  const btcUsd = priceUsd.get('BTC') ?? 0;
  const btcPct = change24hPct.get('BTC') ?? 0;
  if (btcUsd > 0) {
    for (const row of btcCross) {
      if (!priceUsd.has(row.base)) {
        priceUsd.set(row.base, row.priceInBtc * btcUsd);
        const usdPct = ((1 + row.pct / 100) * (1 + btcPct / 100) - 1) * 100;
        change24hPct.set(row.base, usdPct);
      }
    }
  }

  const ethUsd = priceUsd.get('ETH') ?? 0;
  const ethPct = change24hPct.get('ETH') ?? 0;
  if (ethUsd > 0) {
    for (const row of ethCross) {
      if (!priceUsd.has(row.base)) {
        priceUsd.set(row.base, row.priceInEth * ethUsd);
        const usdPct = ((1 + row.pct / 100) * (1 + ethPct / 100) - 1) * 100;
        change24hPct.set(row.base, usdPct);
      }
    }
  }

  return { priceUsd, change24hPct };
}

export interface SearchableCoin {
  symbol: string;
  name: string;
  pair: string;
}

let cachedRemotePairs: SearchableCoin[] | null = null;

export async function fetchTradableUsdtCoins(): Promise<SearchableCoin[]> {
  if (cachedRemotePairs) return cachedRemotePairs;
  try {
    const prices = await fetchMarketEndpoint<{ symbol: string; price: string }[]>('/api/v3/ticker/price');
    const seen = new Set<string>();
    const list: SearchableCoin[] = [];

    for (const entry of CRYPTO_CATALOG) {
      seen.add(entry.symbol);
      list.push({ symbol: entry.symbol, name: entry.name, pair: entry.pair });
    }

    for (const row of prices) {
      const pair = row.symbol.toUpperCase();
      if (!pair.endsWith('USDT') || pair.length <= 4) continue;
      const base = pair.slice(0, -4);
      if (seen.has(base) || base.endsWith('UP') || base.endsWith('DOWN')) continue;
      seen.add(base);
      list.push({ symbol: base, name: getCoinDisplayName(base), pair });
    }
    cachedRemotePairs = list;
    return list;
  } catch {
    return CRYPTO_CATALOG.map((c) => ({ symbol: c.symbol, name: c.name, pair: c.pair }));
  }
}

export function filterCoins(coins: readonly SearchableCoin[], query: string): SearchableCoin[] {
  const q = query.trim().toLowerCase();
  if (!q) return coins.slice(0, 30);
  const exact: SearchableCoin[] = [];
  const starts: SearchableCoin[] = [];
  const contains: SearchableCoin[] = [];
  for (const coin of coins) {
    const sym = coin.symbol.toLowerCase();
    const name = coin.name.toLowerCase();
    if (sym === q || name === q) exact.push(coin);
    else if (sym.startsWith(q) || name.startsWith(q)) starts.push(coin);
    else if (sym.includes(q) || name.includes(q)) contains.push(coin);
  }
  return [...exact, ...starts, ...contains].slice(0, 30);
}
