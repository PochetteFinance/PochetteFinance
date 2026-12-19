export const COIN_LOGO_ALIASES: Record<string, string> = {
  MATIC: 'POL',
  RNDR: 'RENDER',
  WBTC: 'BTC',
  WETH: 'ETH',
  STETH: 'ETH',
  BETH: 'ETH',
  LDUSDT: 'USDT',
  LDUSDC: 'USDC',
  LDBTC: 'BTC',
  LDETH: 'ETH',
  LDSOL: 'SOL',
  LDBNB: 'BNB',
};

export const DOLLAR_STABLECOIN_LOGOS = new Set([
  'FDUSD',
  'BUSD',
  'TUSD',
  'USDP',
  'USDS',
  'PYUSD',
  'USD',
]);

export const SUPPORTED_COIN_LOGOS = new Set([
  'BTC',
  'ETH',
  'SOL',
  'BNB',
  'XRP',
  'ADA',
  'DOGE',
  'TRX',
  'TON',
  'AVAX',
  'LINK',
  'SUI',
  'DOT',
  'LTC',
  'BCH',
  'UNI',
  'NEAR',
  'APT',
  'ATOM',
  'POL',
  'ARB',
  'OP',
  'AAVE',
  'XLM',
  'HBAR',
  'ICP',
  'FIL',
  'INJ',
  'RENDER',
  'FET',
  'SHIB',
  'PEPE',
  'ALGO',
  'VET',
  'ENA',
  'PAXG',
  'USDC',
  'USDT',
  'DAI',
]);

export function normalizeCoinLogoSymbol(symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  return COIN_LOGO_ALIASES[clean] ?? clean;
}

export function hasCoinLogo(symbol: string): boolean {
  const norm = normalizeCoinLogoSymbol(symbol);
  return SUPPORTED_COIN_LOGOS.has(norm) || DOLLAR_STABLECOIN_LOGOS.has(norm);
}
