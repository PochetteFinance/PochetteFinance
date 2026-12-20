import type {
  BinanceAssetCostBasis,
  BinanceDailyPoint,
  BinanceHolding,
  BinanceOpenOrder,
  BinanceSyncSnapshot,
  BinanceTradeFill,
  BinanceTransferRecord,
  BinanceWalletKind,
  BinanceYieldRecord,
} from '@/types/investments';
import { getSupabaseEnvConfig, isSupabaseConfigured } from '@/services/sync/supabaseClient';
import { type BinanceCredentials, maskApiKey } from './binanceCredentials';
import { hmacSha256Hex } from './hmacSha256';
import { fetchAllUsdPrices, fetchCoinChart } from './marketApi';

function isWebRuntime(): boolean {
  const isReactNative = typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
  return !isReactNative && typeof window !== 'undefined' && typeof document !== 'undefined';
}

const BINANCE_PRIVATE_BASE = 'https://api.binance.com';
const REQUEST_TIMEOUT_MS = 14_000;

export interface BinanceApiRestrictions {
  ipRestrict?: boolean;
  enableReading?: boolean;
  enableWithdrawals?: boolean;
  enableInternalTransfer?: boolean;
  permitsUniversalTransfer?: boolean;
  enableVanillaOptions?: boolean;
  enableFutures?: boolean;
  enableMargin?: boolean;
  enableSpotAndMarginTrading?: boolean;
}

const FORBIDDEN_WRITE_PERMISSIONS: readonly {
  key: keyof BinanceApiRestrictions;
  label: string;
}[] = [
  { key: 'enableWithdrawals', label: 'Enable Withdrawals' },
  { key: 'enableSpotAndMarginTrading', label: 'Enable Spot & Margin Trading' },
  { key: 'enableMargin', label: 'Enable Margin Loan, Repay & Transfer' },
  { key: 'enableFutures', label: 'Enable Futures' },
  { key: 'enableInternalTransfer', label: 'Enable Internal Transfer' },
  { key: 'permitsUniversalTransfer', label: 'Enable Universal Transfer' },
  { key: 'enableVanillaOptions', label: 'Enable Options' },
];

export class BinanceReadOnlyViolationError extends Error {
  readonly enabledPermissions: string[];
  constructor(enabledPermissions: string[]) {
    super(
      `For your security, Pochette only accepts strictly Read-Only Binance API keys. Please disable: ${enabledPermissions.join(
        ', ',
      )} in Binance API Management and try again.`,
    );
    this.name = 'BinanceReadOnlyViolationError';
    this.enabledPermissions = enabledPermissions;
  }
}

export function assertStrictlyReadOnlyRestrictions(restrictions: BinanceApiRestrictions): void {
  const forbidden = FORBIDDEN_WRITE_PERMISSIONS.filter((p) => restrictions[p.key] === true).map(
    (p) => p.label,
  );
  if (forbidden.length > 0) {
    throw new BinanceReadOnlyViolationError(forbidden);
  }
  if (restrictions.enableReading === false) {
    throw new Error(
      'This Binance API key does not have "Enable Reading" turned on. Enable Reading in Binance API Management.',
    );
  }
}

interface BinanceErrorBody {
  code?: number;
  msg?: string;
}

function mapBinanceError(status: number, body: BinanceErrorBody | null): string {
  const code = body?.code;
  const msg = body?.msg ?? '';
  if (status === 403 || status === 451) {
    return 'Binance blocked this request based on region or IP restrictions (HTTP ' + status + ').';
  }
  if (status === 429 || status === 418) {
    return 'Binance rate limit reached. Please wait a minute and refresh again.';
  }
  if (code === -2014 || code === -2015) {
    return 'Invalid Binance API key, secret, or IP restriction. Double-check your read-only key and make sure IP access is set to Unrestricted.';
  }
  if (code === -1022) {
    return 'Binance rejected the API secret signature. Double-check that you pasted the full Secret Key without extra spaces.';
  }
  if (code === -1021) {
    return 'Device clock drift detected when contacting Binance. Please retry in a moment.';
  }
  return msg ? `Binance error: ${msg}` : `Binance request failed (HTTP ${status}).`;
}

async function fetchBinanceTimeOffsetMs(): Promise<number> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(`${BINANCE_PRIVATE_BASE}/api/v3/time`, { signal: controller.signal });
      if (!res.ok) return 0;
      const data = (await res.json()) as { serverTime?: number };
      if (typeof data.serverTime === 'number' && Number.isFinite(data.serverTime)) {
        return data.serverTime - Date.now();
      }
      return 0;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return 0;
  }
}

async function signedBinanceRequest<T>(
  creds: BinanceCredentials,
  method: 'GET' | 'POST',
  path: string,
  params: Record<string, string | number | boolean>,
  timeOffsetMs: number,
): Promise<T> {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    search.set(k, String(v));
  }
  search.set('recvWindow', '10000');
  search.set('timestamp', String(Date.now() + timeOffsetMs));

  const queryString = search.toString();
  const signature = hmacSha256Hex(creds.apiSecret.trim(), queryString);
  const url = `${BINANCE_PRIVATE_BASE}${path}?${queryString}&signature=${signature}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        'X-MBX-APIKEY': creds.apiKey.trim(),
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      throw new Error(mapBinanceError(res.status, parsed as BinanceErrorBody | null));
    }
    return parsed as T;
  } finally {
    clearTimeout(timer);
  }
}

interface RawBinanceSpotAccount {
  balances?: { asset: string; free: string; locked: string }[];
}

interface RawFundingAsset {
  asset: string;
  free: string;
  locked: string;
  freeze?: string;
  withdrawing?: string;
}

interface RawEarnFlexibleResponse {
  rows?: { asset: string; totalAmount: string }[];
}

interface RawEarnLockedResponse {
  rows?: { asset: string; amount: string }[];
}

interface RawSnapshotResponse {
  code?: number;
  snapshotVos?: {
    updateTime: number;
    data?: {
      totalAssetOfBtc?: string;
    };
  }[];
}

interface RawBinanceTrade {
  id: number | string;
  symbol: string;
  price: string;
  qty: string;
  quoteQty: string;
  commission: string;
  commissionAsset: string;
  time: number;
  isBuyer: boolean;
}

interface RawBinanceDeposit {
  id?: string;
  txId?: string;
  coin: string;
  amount: string;
  status?: number;
  insertTime: number;
}

interface RawBinanceWithdrawal {
  id?: string;
  txId?: string;
  coin: string;
  amount: string;
  transactionFee?: string;
  status?: number;
  applyTime?: string;
}

interface RawBinanceOpenOrder {
  orderId: number | string;
  symbol: string;
  side: string;
  type: string;
  price: string;
  origQty: string;
  executedQty: string;
  time: number;
}

interface RawBinanceEarnRewardResponse {
  rows?: {
    asset: string;
    rewards: string;
    time: number;
    type?: string;
  }[];
}

const STABLECOIN_ASSETS = new Set(['USDT', 'USDC', 'BUSD', 'FDUSD', 'TUSD', 'DAI', 'USD']);

function toUtcDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface RawBinanceSyncPayload {
  holdings: {
    asset: string;
    free: number;
    locked: number;
    total: number;
    wallet: BinanceWalletKind;
  }[];
  dailyBtcHistory: { dateKey: string; totalBtc: number }[];
  warnings: string[];
  rawTrades?: {
    id: string;
    symbol: string;
    asset: string;
    side: 'BUY' | 'SELL';
    price: number;
    quantity: number;
    quoteQty: number;
    commission: number;
    commissionAsset: string;
    timestamp: number;
  }[];
  rawTransfers?: {
    id: string;
    kind: 'deposit' | 'withdrawal';
    asset: string;
    amount: number;
    status: string;
    timestamp: number;
  }[];
  rawOpenOrders?: {
    id: string;
    symbol: string;
    asset: string;
    side: 'BUY' | 'SELL';
    orderType: string;
    price: number;
    quantity: number;
    executedQty: number;
    timestamp: number;
  }[];
  rawYieldRewards?: {
    id: string;
    asset: string;
    amount: number;
    source: 'flexible_earn' | 'locked_earn' | 'staking';
    timestamp: number;
  }[];
}

async function syncBinanceDirectly(creds: BinanceCredentials): Promise<RawBinanceSyncPayload> {
  const timeOffsetMs = await fetchBinanceTimeOffsetMs();

  // 1. STRICT SECURITY GATE: verify read-only permissions BEFORE fetching any data
  const restrictions = await signedBinanceRequest<BinanceApiRestrictions>(
    creds,
    'GET',
    '/sapi/v1/account/apiRestrictions',
    {},
    timeOffsetMs,
  );
  assertStrictlyReadOnlyRestrictions(restrictions);

  const warnings: string[] = [];
  const holdings: RawBinanceSyncPayload['holdings'] = [];

  // 2. Spot balances (required)
  const spotAccount = await signedBinanceRequest<RawBinanceSpotAccount>(
    creds,
    'GET',
    '/api/v3/account',
    { omitZeroBalances: true },
    timeOffsetMs,
  );
  for (const row of spotAccount.balances ?? []) {
    const free = Number(row.free) || 0;
    const locked = Number(row.locked) || 0;
    const total = free + locked;
    if (total > 0) {
      holdings.push({
        asset: row.asset.toUpperCase(),
        free,
        locked,
        total,
        wallet: 'spot',
      });
    }
  }

  // 3. Funding wallet (optional — soft warning if unavailable)
  try {
    const fundingRows = await signedBinanceRequest<RawFundingAsset[]>(
      creds,
      'POST',
      '/sapi/v1/asset/get-funding-asset',
      {},
      timeOffsetMs,
    );
    if (Array.isArray(fundingRows)) {
      for (const row of fundingRows) {
        const free = Number(row.free) || 0;
        const locked = (Number(row.locked) || 0) + (Number(row.freeze) || 0);
        const total = free + locked;
        if (total > 0) {
          holdings.push({
            asset: row.asset.toUpperCase(),
            free,
            locked,
            total,
            wallet: 'funding',
          });
        }
      }
    }
  } catch {
    warnings.push('Funding wallet could not be read for this key.');
  }

  // 4. Simple Earn (Flexible + Locked, optional — soft warning if unavailable)
  const flexEarnAssets = new Set<string>();
  let flexFailed = false;
  let lockedFailed = false;
  try {
    const [flexRes, lockedRes] = await Promise.all([
      signedBinanceRequest<RawEarnFlexibleResponse>(
        creds,
        'GET',
        '/sapi/v1/simple-earn/flexible/position',
        { size: 100 },
        timeOffsetMs,
      ).catch(() => {
        flexFailed = true;
        return { rows: [] };
      }),
      signedBinanceRequest<RawEarnLockedResponse>(
        creds,
        'GET',
        '/sapi/v1/simple-earn/locked/position',
        { size: 100 },
        timeOffsetMs,
      ).catch(() => {
        lockedFailed = true;
        return { rows: [] };
      }),
    ]);

    if (flexFailed && lockedFailed) {
      warnings.push('Simple Earn balances could not be read for this key.');
    }

    const earnTotals = new Map<string, number>();
    for (const row of flexRes.rows ?? []) {
      const amt = Number(row.totalAmount) || 0;
      if (amt > 0) {
        const asset = row.asset.toUpperCase();
        flexEarnAssets.add(asset);
        earnTotals.set(asset, (earnTotals.get(asset) ?? 0) + amt);
      }
    }
    for (const row of lockedRes.rows ?? []) {
      const amt = Number(row.amount) || 0;
      if (amt > 0) {
        const asset = row.asset.toUpperCase();
        earnTotals.set(asset, (earnTotals.get(asset) ?? 0) + amt);
      }
    }
    // Binance Spot mirrors Flexible Simple Earn balances as LD<ASSET> tokens.
    // Remove those duplicate Spot placeholders when Simple Earn already reported the asset.
    if (flexEarnAssets.size > 0) {
      for (let i = holdings.length - 1; i >= 0; i--) {
        const h = holdings[i];
        if (
          h.wallet === 'spot' &&
          h.asset.startsWith('LD') &&
          h.asset.length > 3 &&
          flexEarnAssets.has(h.asset.slice(2))
        ) {
          holdings.splice(i, 1);
        }
      }
    }
    for (const [asset, total] of earnTotals.entries()) {
      holdings.push({
        asset,
        free: 0,
        locked: total,
        total,
        wallet: 'earn',
      });
    }
  } catch {
    warnings.push('Simple Earn balances could not be read for this key.');
  }

  // 5. 30-day daily SPOT balance snapshot
  const dailyBtcHistory: { dateKey: string; totalBtc: number }[] = [];
  try {
    const snapRes = await signedBinanceRequest<RawSnapshotResponse>(
      creds,
      'GET',
      '/sapi/v1/accountSnapshot',
      { type: 'SPOT', limit: 30 },
      timeOffsetMs,
    );
    for (const vo of snapRes.snapshotVos ?? []) {
      const totalBtc = Number(vo.data?.totalAssetOfBtc);
      if (Number.isFinite(totalBtc) && vo.updateTime) {
        dailyBtcHistory.push({
          dateKey: toUtcDateKey(vo.updateTime),
          totalBtc,
        });
      }
    }
    dailyBtcHistory.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  } catch {
    warnings.push('30-day historical balance snapshot is temporarily unavailable.');
  }

  // 6. Extended read-only analytics feeds (all optional & gracefully caught)
  const rawTrades: NonNullable<RawBinanceSyncPayload['rawTrades']> = [];
  const rawTransfers: NonNullable<RawBinanceSyncPayload['rawTransfers']> = [];
  const rawOpenOrders: NonNullable<RawBinanceSyncPayload['rawOpenOrders']> = [];
  const rawYieldRewards: NonNullable<RawBinanceSyncPayload['rawYieldRewards']> = [];

  const uniqueAssets = Array.from(
    new Set(
      holdings
        .map((h) => normalizeAssetForPricing(h.asset))
        .filter((a) => !STABLECOIN_ASSETS.has(a)),
    ),
  ).slice(0, 8);

  const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

  await Promise.all([
    // 6a. Trade history for top held assets (entry price, realized P&L, fees)
    Promise.all(
      uniqueAssets.map(async (asset) => {
        try {
          const fills = await signedBinanceRequest<RawBinanceTrade[]>(
            creds,
            'GET',
            '/api/v3/myTrades',
            { symbol: `${asset}USDT`, limit: 50 },
            timeOffsetMs,
          );
          if (Array.isArray(fills)) {
            for (const f of fills) {
              rawTrades.push({
                id: `${f.symbol}-${f.id}`,
                symbol: f.symbol,
                asset,
                side: f.isBuyer ? 'BUY' : 'SELL',
                price: Number(f.price) || 0,
                quantity: Number(f.qty) || 0,
                quoteQty: Number(f.quoteQty) || 0,
                commission: Number(f.commission) || 0,
                commissionAsset: (f.commissionAsset || 'USDT').toUpperCase(),
                timestamp: Number(f.time) || Date.now(),
              });
            }
          }
        } catch {
          // Pair may not exist or key may lack trade history scope
        }
      }),
    ),

    // 6b. Deposits & Withdrawals (last 90 days)
    (async () => {
      try {
        const [deposits, withdrawals] = await Promise.all([
          signedBinanceRequest<RawBinanceDeposit[]>(
            creds,
            'GET',
            '/sapi/v1/capital/deposit/hisrec',
            { startTime: ninetyDaysAgo, limit: 50 },
            timeOffsetMs,
          ).catch(() => []),
          signedBinanceRequest<RawBinanceWithdrawal[]>(
            creds,
            'GET',
            '/sapi/v1/capital/withdraw/history',
            { startTime: ninetyDaysAgo, limit: 50 },
            timeOffsetMs,
          ).catch(() => []),
        ]);
        for (const d of Array.isArray(deposits) ? deposits : []) {
          const amount = Number(d.amount) || 0;
          if (amount <= 0) continue;
          rawTransfers.push({
            id: `dep-${d.id ?? d.txId ?? d.insertTime}`,
            kind: 'deposit',
            asset: d.coin.toUpperCase(),
            amount,
            status: d.status === 1 ? 'Completed' : 'Pending',
            timestamp: Number(d.insertTime) || Date.now(),
          });
        }
        for (const w of Array.isArray(withdrawals) ? withdrawals : []) {
          const amount = Number(w.amount) || 0;
          if (amount <= 0) continue;
          const parsedTime = w.applyTime ? Date.parse(w.applyTime.replace(' ', 'T') + 'Z') : Date.now();
          rawTransfers.push({
            id: `wd-${w.id ?? w.txId ?? parsedTime}`,
            kind: 'withdrawal',
            asset: w.coin.toUpperCase(),
            amount,
            status: w.status === 6 ? 'Completed' : 'Pending',
            timestamp: Number.isFinite(parsedTime) ? parsedTime : Date.now(),
          });
        }
      } catch {
        // Optional feed
      }
    })(),

    // 6c. Open Orders
    (async () => {
      try {
        const orders = await signedBinanceRequest<RawBinanceOpenOrder[]>(
          creds,
          'GET',
          '/api/v3/openOrders',
          {},
          timeOffsetMs,
        );
        for (const o of Array.isArray(orders) ? orders : []) {
          const sym = o.symbol.toUpperCase();
          const asset = sym.endsWith('USDT') ? sym.slice(0, -4) : sym;
          rawOpenOrders.push({
            id: `ord-${o.orderId}`,
            symbol: sym,
            asset,
            side: o.side === 'SELL' ? 'SELL' : 'BUY',
            orderType: o.type || 'LIMIT',
            price: Number(o.price) || 0,
            quantity: Number(o.origQty) || 0,
            executedQty: Number(o.executedQty) || 0,
            timestamp: Number(o.time) || Date.now(),
          });
        }
      } catch {
        // Optional feed
      }
    })(),

    // 6d. Simple Earn Passive Yield Rewards (last 30 days)
    (async () => {
      try {
        const rewards = await signedBinanceRequest<RawBinanceEarnRewardResponse>(
          creds,
          'GET',
          '/sapi/v1/simple-earn/flexible/history/rewardsRecord',
          { type: 'ALL', startTime: thirtyDaysAgo, size: 100 },
          timeOffsetMs,
        );
        for (const r of rewards?.rows ?? []) {
          const amount = Number(r.rewards) || 0;
          if (amount <= 0) continue;
          rawYieldRewards.push({
            id: `yld-${r.asset}-${r.time}`,
            asset: r.asset.toUpperCase(),
            amount,
            source: 'flexible_earn',
            timestamp: Number(r.time) || Date.now(),
          });
        }
      } catch {
        // Optional feed
      }
    })(),
  ]);

  return {
    holdings,
    dailyBtcHistory,
    warnings,
    rawTrades,
    rawTransfers,
    rawOpenOrders,
    rawYieldRewards,
  };
}

async function syncBinanceViaWebProxy(creds: BinanceCredentials): Promise<RawBinanceSyncPayload> {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Web Binance sync requires the stateless Supabase proxy to be configured (EXPO_PUBLIC_SUPABASE_URL). On iOS and Android, Binance connects directly from your device.',
    );
  }
  const { url, anonKey } = getSupabaseEnvConfig();
  const endpoint = `${url.replace(/\/+$/, '')}/functions/v1/binance-proxy`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify({
        action: 'sync',
        apiKey: creds.apiKey.trim(),
        apiSecret: creds.apiSecret.trim(),
      }),
      signal: controller.signal,
    });
    const payload = (await res.json().catch(() => null)) as
      | (RawBinanceSyncPayload & { error?: string; enabledPermissions?: string[] })
      | null;

    if (!res.ok) {
      if (payload?.enabledPermissions && payload.enabledPermissions.length > 0) {
        throw new BinanceReadOnlyViolationError(payload.enabledPermissions);
      }
      throw new Error(
        payload?.error || `Unable to reach Binance web proxy (HTTP ${res.status}).`,
      );
    }
    if (!payload || !Array.isArray(payload.holdings)) {
      throw new Error('Unexpected response from Binance web proxy.');
    }
    return {
      holdings: payload.holdings,
      dailyBtcHistory: Array.isArray(payload.dailyBtcHistory) ? payload.dailyBtcHistory : [],
      warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
      rawTrades: Array.isArray(payload.rawTrades) ? payload.rawTrades : [],
      rawTransfers: Array.isArray(payload.rawTransfers) ? payload.rawTransfers : [],
      rawOpenOrders: Array.isArray(payload.rawOpenOrders) ? payload.rawOpenOrders : [],
      rawYieldRewards: Array.isArray(payload.rawYieldRewards) ? payload.rawYieldRewards : [],
    };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeAssetForPricing(asset: string): string {
  // Binance Simple Earn sometimes prefixes assets with LD (e.g. LDBTC, LDUSDT)
  if (asset.startsWith('LD') && asset.length > 3) {
    return asset.slice(2);
  }
  if (asset === 'BETH') return 'ETH';
  if (asset === 'WBETH') return 'ETH';
  return asset;
}

export async function verifyAndSyncBinanceAccount(
  creds: BinanceCredentials,
): Promise<BinanceSyncSnapshot> {
  const cleanKey = creds.apiKey.trim();
  const cleanSecret = creds.apiSecret.trim();
  if (cleanKey.length < 16 || cleanSecret.length < 16) {
    throw new Error('Please paste both your Binance API Key and Secret Key.');
  }

  const [raw, priceMap, btcHistory] = await Promise.all([
    isWebRuntime()
      ? syncBinanceViaWebProxy({ apiKey: cleanKey, apiSecret: cleanSecret })
      : syncBinanceDirectly({ apiKey: cleanKey, apiSecret: cleanSecret }),
    fetchAllUsdPrices(),
    fetchCoinChart('BTC', '1M').catch(() => []),
  ]);

  let spotUsd = 0;
  let fundingUsd = 0;
  let earnUsd = 0;

  const valuedHoldings: BinanceHolding[] = raw.holdings.map((h) => {
    const pricingSymbol = normalizeAssetForPricing(h.asset);
    // Prefer exact symbol price (e.g. WBETHUSDT) before falling back to normalized symbol
    const priceUsd = priceMap.priceUsd.get(h.asset) ?? priceMap.priceUsd.get(pricingSymbol) ?? 0;
    const change24hPct =
      priceMap.change24hPct.get(h.asset) ?? priceMap.change24hPct.get(pricingSymbol) ?? null;
    const valueUsd = h.total * priceUsd;
    if (h.wallet === 'spot') spotUsd += valueUsd;
    else if (h.wallet === 'funding') fundingUsd += valueUsd;
    else if (h.wallet === 'earn') earnUsd += valueUsd;

    return {
      asset: h.asset,
      free: h.free,
      locked: h.locked,
      total: h.total,
      wallet: h.wallet,
      priceUsd,
      valueUsd,
      change24hPct,
    };
  });

  valuedHoldings.sort((a, b) => b.valueUsd - a.valueUsd);

  const totalUsd = spotUsd + fundingUsd + earnUsd;
  const btcPriceUsd = priceMap.priceUsd.get('BTC') ?? 0;
  const todayKey = toUtcDateKey(Date.now());

  const btcCloseByDate = new Map<string, number>();
  for (const pt of btcHistory) {
    if (pt.timestamp > 0 && pt.priceUsd > 0) {
      btcCloseByDate.set(toUtcDateKey(pt.timestamp), pt.priceUsd);
    }
  }

  const dailyHistory: BinanceDailyPoint[] = raw.dailyBtcHistory
    .map((pt) => {
      const dayBtcPrice = btcCloseByDate.get(pt.dateKey) ?? btcPriceUsd;
      return {
        dateKey: pt.dateKey,
        totalUsd: dayBtcPrice > 0 ? pt.totalBtc * dayBtcPrice : 0,
      };
    })
    .filter((pt) => Number.isFinite(pt.totalUsd));

  // Ensure today's live total is the final point so the trend line matches the header
  if (totalUsd > 0) {
    const existingIdx = dailyHistory.findIndex((p) => p.dateKey === todayKey);
    if (existingIdx >= 0) {
      dailyHistory[existingIdx] = { dateKey: todayKey, totalUsd };
    } else {
      dailyHistory.push({ dateKey: todayKey, totalUsd });
    }
  }

  // Value extended analytics feeds (trades, cost basis, transfers, open orders, yield, fees)
  const priceFor = (sym: string): number => {
    const norm = normalizeAssetForPricing(sym.toUpperCase());
    if (STABLECOIN_ASSETS.has(norm)) return 1;
    return priceMap.priceUsd.get(norm) ?? priceMap.priceUsd.get(sym.toUpperCase()) ?? 0;
  };

  const trades: BinanceTradeFill[] = (raw.rawTrades ?? [])
    .map((t) => {
      const feePrice = priceFor(t.commissionAsset);
      const feeUsd = feePrice > 0 ? t.commission * feePrice : 0;
      return {
        id: t.id,
        symbol: t.symbol,
        asset: t.asset,
        side: t.side,
        priceUsd: t.price,
        quantity: t.quantity,
        quoteUsd: t.quoteQty > 0 ? t.quoteQty : t.price * t.quantity,
        feeUsd,
        feeAsset: t.commissionAsset,
        timestamp: t.timestamp,
      };
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  // Compute weighted-average entry price, realized P&L, and fees per asset
  const costBasisByAsset: Record<string, BinanceAssetCostBasis> = {};
  let totalFeesPaidUsd = 0;
  let totalRealizedPnlUsd = 0;

  const chronoTrades = [...trades].sort((a, b) => a.timestamp - b.timestamp);
  const runningState = new Map<
    string,
    { qty: number; avgPrice: number; realizedPnlUsd: number; feesPaidUsd: number }
  >();
  for (const t of chronoTrades) {
    const cur = runningState.get(t.asset) ?? {
      qty: 0,
      avgPrice: 0,
      realizedPnlUsd: 0,
      feesPaidUsd: 0,
    };
    cur.feesPaidUsd += t.feeUsd;
    totalFeesPaidUsd += t.feeUsd;
    if (t.side === 'BUY') {
      const nextQty = cur.qty + t.quantity;
      if (nextQty > 0) {
        cur.avgPrice = (cur.qty * cur.avgPrice + t.quantity * t.priceUsd) / nextQty;
      }
      cur.qty = nextQty;
    } else {
      const soldQty = Math.min(cur.qty, t.quantity);
      if (cur.avgPrice > 0 && soldQty > 0) {
        const pnl = (t.priceUsd - cur.avgPrice) * soldQty - t.feeUsd;
        cur.realizedPnlUsd += pnl;
        totalRealizedPnlUsd += pnl;
      }
      cur.qty = Math.max(0, cur.qty - t.quantity);
    }
    runningState.set(t.asset, cur);
  }
  for (const [asset, st] of runningState.entries()) {
    costBasisByAsset[asset] = {
      asset,
      avgEntryPriceUsd: st.avgPrice > 0 ? st.avgPrice : null,
      realizedPnlUsd: st.realizedPnlUsd,
      feesPaidUsd: st.feesPaidUsd,
    };
  }

  let totalDepositedUsd = 0;
  let totalWithdrawnUsd = 0;
  const transfers: BinanceTransferRecord[] = (raw.rawTransfers ?? [])
    .map((tr) => {
      const valueUsd = tr.amount * priceFor(tr.asset);
      if (tr.kind === 'deposit') totalDepositedUsd += valueUsd;
      else totalWithdrawnUsd += valueUsd;
      return {
        id: tr.id,
        kind: tr.kind,
        asset: tr.asset,
        amount: tr.amount,
        valueUsd,
        status: tr.status,
        timestamp: tr.timestamp,
      };
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  const openOrders: BinanceOpenOrder[] = (raw.rawOpenOrders ?? [])
    .map((o) => ({
      id: o.id,
      symbol: o.symbol,
      asset: o.asset,
      side: o.side,
      orderType: o.orderType,
      priceUsd: o.price,
      quantity: o.quantity,
      executedQty: o.executedQty,
      totalUsd: o.price * o.quantity,
      timestamp: o.timestamp,
    }))
    .sort((a, b) => b.timestamp - a.timestamp);

  let totalYield30dUsd = 0;
  const yieldRewards: BinanceYieldRecord[] = (raw.rawYieldRewards ?? [])
    .map((y) => {
      const valueUsd = y.amount * priceFor(y.asset);
      totalYield30dUsd += valueUsd;
      return {
        id: y.id,
        asset: y.asset,
        amount: y.amount,
        valueUsd,
        source: y.source,
        timestamp: y.timestamp,
      };
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  return {
    connected: true,
    apiKeyMasked: maskApiKey(cleanKey),
    lastSyncedAt: new Date().toISOString(),
    totalUsd,
    spotUsd,
    fundingUsd,
    earnUsd,
    holdings: valuedHoldings,
    dailyHistory,
    warnings: raw.warnings,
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
}
