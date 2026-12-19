export interface CryptoCatalogEntry {
  symbol: string;
  name: string;
  pair: string;
  coingeckoId?: string;
  accentColor: string;
}

export const STABLECOIN_SYMBOLS = new Set([
  'USDT',
  'USDC',
  'FDUSD',
  'BUSD',
  'TUSD',
  'DAI',
  'USDP',
  'USDS',
  'PYUSD',
  'USD',
]);

export const CRYPTO_CATALOG: readonly CryptoCatalogEntry[] = [
  { symbol: 'BTC', name: 'Bitcoin', pair: 'BTCUSDT', coingeckoId: 'bitcoin', accentColor: '#F7931A' },
  { symbol: 'ETH', name: 'Ethereum', pair: 'ETHUSDT', coingeckoId: 'ethereum', accentColor: '#627EEA' },
  { symbol: 'SOL', name: 'Solana', pair: 'SOLUSDT', coingeckoId: 'solana', accentColor: '#14F195' },
  { symbol: 'BNB', name: 'BNB', pair: 'BNBUSDT', coingeckoId: 'binancecoin', accentColor: '#F0B90B' },
  { symbol: 'XRP', name: 'XRP', pair: 'XRPUSDT', coingeckoId: 'ripple', accentColor: '#25A768' },
  { symbol: 'ADA', name: 'Cardano', pair: 'ADAUSDT', coingeckoId: 'cardano', accentColor: '#0033AD' },
  { symbol: 'DOGE', name: 'Dogecoin', pair: 'DOGEUSDT', coingeckoId: 'dogecoin', accentColor: '#C2A633' },
  { symbol: 'TRX', name: 'TRON', pair: 'TRXUSDT', coingeckoId: 'tron', accentColor: '#EB0029' },
  { symbol: 'TON', name: 'Toncoin', pair: 'TONUSDT', coingeckoId: 'the-open-network', accentColor: '#0098EA' },
  { symbol: 'AVAX', name: 'Avalanche', pair: 'AVAXUSDT', coingeckoId: 'avalanche-2', accentColor: '#E84142' },
  { symbol: 'LINK', name: 'Chainlink', pair: 'LINKUSDT', coingeckoId: 'chainlink', accentColor: '#375BD2' },
  { symbol: 'SUI', name: 'Sui', pair: 'SUIUSDT', coingeckoId: 'sui', accentColor: '#4DA2FF' },
  { symbol: 'DOT', name: 'Polkadot', pair: 'DOTUSDT', coingeckoId: 'polkadot', accentColor: '#E6007A' },
  { symbol: 'LTC', name: 'Litecoin', pair: 'LTCUSDT', coingeckoId: 'litecoin', accentColor: '#345D9D' },
  { symbol: 'BCH', name: 'Bitcoin Cash', pair: 'BCHUSDT', coingeckoId: 'bitcoin-cash', accentColor: '#0AC18E' },
  { symbol: 'UNI', name: 'Uniswap', pair: 'UNIUSDT', coingeckoId: 'uniswap', accentColor: '#FF007A' },
  { symbol: 'NEAR', name: 'NEAR Protocol', pair: 'NEARUSDT', coingeckoId: 'near', accentColor: '#00C08B' },
  { symbol: 'APT', name: 'Aptos', pair: 'APTUSDT', coingeckoId: 'aptos', accentColor: '#2DD8A3' },
  { symbol: 'ATOM', name: 'Cosmos', pair: 'ATOMUSDT', coingeckoId: 'cosmos', accentColor: '#6F7390' },
  { symbol: 'POL', name: 'Polygon', pair: 'POLUSDT', coingeckoId: 'polygon-ecosystem-token', accentColor: '#8247E5' },
  { symbol: 'ARB', name: 'Arbitrum', pair: 'ARBUSDT', coingeckoId: 'arbitrum', accentColor: '#28A0F0' },
  { symbol: 'OP', name: 'Optimism', pair: 'OPUSDT', coingeckoId: 'optimism', accentColor: '#FF0420' },
  { symbol: 'AAVE', name: 'Aave', pair: 'AAVEUSDT', coingeckoId: 'aave', accentColor: '#B6509E' },
  { symbol: 'XLM', name: 'Stellar', pair: 'XLMUSDT', coingeckoId: 'stellar', accentColor: '#14B6E7' },
  { symbol: 'HBAR', name: 'Hedera', pair: 'HBARUSDT', coingeckoId: 'hedera-hashgraph', accentColor: '#222222' },
  { symbol: 'ICP', name: 'Internet Computer', pair: 'ICPUSDT', coingeckoId: 'internet-computer', accentColor: '#29ABE2' },
  { symbol: 'FIL', name: 'Filecoin', pair: 'FILUSDT', coingeckoId: 'filecoin', accentColor: '#0090FF' },
  { symbol: 'INJ', name: 'Injective', pair: 'INJUSDT', coingeckoId: 'injective-protocol', accentColor: '#00F2FE' },
  { symbol: 'RENDER', name: 'Render', pair: 'RENDERUSDT', coingeckoId: 'render-token', accentColor: '#E54033' },
  { symbol: 'FET', name: 'Artificial Superintelligence', pair: 'FETUSDT', coingeckoId: 'fetch-ai', accentColor: '#1D2951' },
  { symbol: 'SHIB', name: 'Shiba Inu', pair: 'SHIBUSDT', coingeckoId: 'shiba-inu', accentColor: '#FFA409' },
  { symbol: 'PEPE', name: 'Pepe', pair: 'PEPEUSDT', coingeckoId: 'pepe', accentColor: '#3B9E4A' },
  { symbol: 'ALGO', name: 'Algorand', pair: 'ALGOUSDT', coingeckoId: 'algorand', accentColor: '#00A8E8' },
  { symbol: 'VET', name: 'VeChain', pair: 'VETUSDT', coingeckoId: 'vechain', accentColor: '#15BDFF' },
  { symbol: 'ENA', name: 'Ethena', pair: 'ENAUSDT', coingeckoId: 'ethena', accentColor: '#4A90E2' },
  { symbol: 'PAXG', name: 'PAX Gold', pair: 'PAXGUSDT', coingeckoId: 'pax-gold', accentColor: '#D4AF37' },
  { symbol: 'USDC', name: 'USD Coin', pair: 'USDCUSDT', coingeckoId: 'usd-coin', accentColor: '#2775CA' },
  { symbol: 'USDT', name: 'Tether', pair: 'USDTUSDT', coingeckoId: 'tether', accentColor: '#26A17B' },
];

const CATALOG_BY_SYMBOL = new Map<string, CryptoCatalogEntry>(
  CRYPTO_CATALOG.map((entry) => [entry.symbol.toUpperCase(), entry]),
);

export function getCatalogEntry(symbol: string): CryptoCatalogEntry | undefined {
  return CATALOG_BY_SYMBOL.get(symbol.trim().toUpperCase());
}

export function getCoinDisplayName(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  return CATALOG_BY_SYMBOL.get(clean)?.name ?? clean;
}

export function getCoinAccentColor(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  const known = CATALOG_BY_SYMBOL.get(clean);
  if (known) return known.accentColor;
  const fallbackPalette = ['#34C796', '#5E9EFF', '#D4A15E', '#A78BFA', '#F472B6', '#38BDF8'];
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return fallbackPalette[hash % fallbackPalette.length];
}

export function getDefaultPairForSymbol(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  return CATALOG_BY_SYMBOL.get(clean)?.pair ?? `${clean}USDT`;
}
