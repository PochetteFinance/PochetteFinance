export type InvestmentAccountMode = 'manual' | 'automated';

export type InvestmentAssetClass =
  | 'crypto'
  | 'forex'
  | 'stocks'
  | 'commodities'
  | 'other';

export type ManualInvestmentMode = 'crypto_holding' | 'platform_balance';

export interface ManualInvestment {
  id: string;
  mode: ManualInvestmentMode;
  name: string;
  platform: string;
  assetClass: InvestmentAssetClass;
  /** Ticker symbol (e.g. 'BTC', 'ETH') when mode === 'crypto_holding' */
  symbol: string | null;
  /** High-precision coin quantity when mode === 'crypto_holding' */
  quantity: number | null;
  /** Optional average buy price per coin in USD when mode === 'crypto_holding' */
  avgBuyPriceUsd: number | null;
  /** Currency for platform_balance (e.g. 'USD', 'EUR'); 'USD' for crypto_holding */
  currencyCode: string;
  /** Current value in integer minor units of currencyCode (fallback for crypto when offline) */
  currentValueMinor: number;
  /** Optional total cost basis in minor units of currencyCode */
  costBasisMinor: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateManualInvestmentInput {
  mode: ManualInvestmentMode;
  name: string;
  platform: string;
  assetClass: InvestmentAssetClass;
  symbol?: string | null;
  quantity?: number | null;
  avgBuyPriceUsd?: number | null;
  currencyCode?: string;
  currentValueMinor?: number;
  costBasisMinor?: number | null;
  notes?: string | null;
  /** Optional Cash/Bank account ID to deduct purchase amount from */
  deductAccountId?: string | null;
}

export interface BuyMoreCryptoInput {
  investmentId: string;
  addedQuantity: number;
  buyPriceUsd: number;
  deductAccountId?: string | null;
}

export interface SellManualInvestmentInput {
  investmentId: string;
  /** For crypto_holding: quantity to sell (partial or full) */
  quantitySold?: number;
  /** For crypto_holding: sale price per unit in USD */
  sellPriceUsd?: number;
  /** For platform_balance: amount withdrawn/sold in investment currency minor units */
  proceedsMinor?: number;
  /** If true, closes the entire position regardless of rounding */
  sellAll?: boolean;
  /** Optional Cash/Bank account ID to deposit proceeds into (null = tracking only) */
  depositAccountId: string | null;
}

export interface SellResult {
  proceedsBaseMinor: number;
  realizedGainBaseMinor: number | null;
  closedPosition: boolean;
}

export interface InvestmentSnapshot {
  id: string;
  source: 'portfolio' | 'binance' | 'manual';
  investmentId: string | null;
  /** YYYY-MM-DD */
  dateKey: string;
  valueUsd: number;
  createdAt: string;
}

export interface WatchlistCoin {
  symbol: string;
  name: string;
  /** Binance quote pair, e.g. 'BTCUSDT' */
  pair: string;
  addedAt: string;
  sortOrder: number;
}

export interface CoinMarketQuote {
  symbol: string;
  name: string;
  pair: string;
  priceUsd: number;
  change24hPct: number;
  change24hUsd: number;
  high24hUsd: number;
  low24hUsd: number;
  volume24hUsd: number;
  marketCapUsd: number | null;
  marketCapRank: number | null;
  fetchedAt: string;
}

export type CoinChartInterval = '1D' | '1W' | '1M' | '3M' | '1Y';

export interface CoinChartPoint {
  timestamp: number;
  label: string;
  priceUsd: number;
}

export type BinanceWalletKind = 'spot' | 'funding' | 'earn';

export interface BinanceHolding {
  asset: string;
  free: number;
  locked: number;
  total: number;
  wallet: BinanceWalletKind;
  priceUsd: number;
  valueUsd: number;
  change24hPct: number | null;
}

export interface BinanceDailyPoint {
  dateKey: string;
  totalUsd: number;
}

export interface BinanceTradeFill {
  id: string;
  symbol: string;
  asset: string;
  side: 'BUY' | 'SELL';
  priceUsd: number;
  quantity: number;
  quoteUsd: number;
  feeUsd: number;
  feeAsset: string;
  timestamp: number;
}

export interface BinanceTransferRecord {
  id: string;
  kind: 'deposit' | 'withdrawal';
  asset: string;
  amount: number;
  valueUsd: number;
  status: string;
  timestamp: number;
}

export interface BinanceOpenOrder {
  id: string;
  symbol: string;
  asset: string;
  side: 'BUY' | 'SELL';
  orderType: string;
  priceUsd: number;
  quantity: number;
  executedQty: number;
  totalUsd: number;
  timestamp: number;
}

export interface BinanceYieldRecord {
  id: string;
  asset: string;
  amount: number;
  valueUsd: number;
  source: 'flexible_earn' | 'locked_earn' | 'staking';
  timestamp: number;
}

export interface BinanceAssetCostBasis {
  asset: string;
  avgEntryPriceUsd: number | null;
  realizedPnlUsd: number;
  feesPaidUsd: number;
}

export interface BinanceSyncSnapshot {
  connected: boolean;
  /** Masked display hint only (e.g. "AbCd…wXyZ") — never stores secrets */
  apiKeyMasked: string | null;
  lastSyncedAt: string | null;
  totalUsd: number;
  spotUsd: number;
  fundingUsd: number;
  earnUsd: number;
  holdings: BinanceHolding[];
  dailyHistory: BinanceDailyPoint[];
  warnings: string[];
  /** Optional extended read-only analytics feeds */
  trades?: BinanceTradeFill[];
  transfers?: BinanceTransferRecord[];
  openOrders?: BinanceOpenOrder[];
  yieldRewards?: BinanceYieldRecord[];
  costBasisByAsset?: Record<string, BinanceAssetCostBasis>;
  totalDepositedUsd?: number;
  totalWithdrawnUsd?: number;
  totalFeesPaidUsd?: number;
  totalYield30dUsd?: number;
  totalRealizedPnlUsd?: number;
}

export interface InvestmentPreferences {
  manualAccountId: string | null;
  automatedAccountId: string | null;
  hideDust: boolean;
}

export interface InvestmentsPersistedState {
  investments: ManualInvestment[];
  snapshots: InvestmentSnapshot[];
  watchlist: WatchlistCoin[];
  quotes: Record<string, CoinMarketQuote>;
  binance: BinanceSyncSnapshot;
  preferences: InvestmentPreferences;
}
