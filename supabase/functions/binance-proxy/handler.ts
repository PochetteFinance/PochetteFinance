// Stateless read-only Binance proxy for Web clients (avoids browser CORS).
// STRICT SECURITY INVARIANTS:
// 1. NEVER stores, persists, or logs apiKey or apiSecret.
// 2. ALWAYS calls /sapi/v1/account/apiRestrictions FIRST and rejects any key
//    with trading, withdrawal, futures, margin, options, or transfer permissions.
// 3. Only invokes read-only balance & snapshot endpoints.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const BINANCE_BASE = 'https://api.binance.com';
const MAX_BODY_BYTES = 4_096;

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

interface ApiRestrictions {
  enableReading?: boolean;
  enableWithdrawals?: boolean;
  enableInternalTransfer?: boolean;
  permitsUniversalTransfer?: boolean;
  enableVanillaOptions?: boolean;
  enableFutures?: boolean;
  enableMargin?: boolean;
  enableSpotAndMarginTrading?: boolean;
}

const FORBIDDEN_PERMISSIONS: readonly { key: keyof ApiRestrictions; label: string }[] = [
  { key: 'enableWithdrawals', label: 'Enable Withdrawals' },
  { key: 'enableSpotAndMarginTrading', label: 'Enable Spot & Margin Trading' },
  { key: 'enableMargin', label: 'Enable Margin Loan, Repay & Transfer' },
  { key: 'enableFutures', label: 'Enable Futures' },
  { key: 'enableInternalTransfer', label: 'Enable Internal Transfer' },
  { key: 'permitsUniversalTransfer', label: 'Enable Universal Transfer' },
  { key: 'enableVanillaOptions', label: 'Enable Options' },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function mapBinanceStatus(status: number, body: { code?: number; msg?: string } | null): string {
  if (status === 403 || status === 451) {
    return 'Binance blocked this proxy region (HTTP ' + status + '). For full direct access, connect from the mobile app.';
  }
  if (status === 429 || status === 418) {
    return 'Binance rate limit reached. Please try again in a minute.';
  }
  if (body?.code === -2014 || body?.code === -2015) {
    return 'Invalid Binance API key, secret, or IP restriction. Ensure IP access is Unrestricted.';
  }
  if (body?.code === -1022) {
    return 'Invalid Binance API secret signature.';
  }
  return body?.msg ? `Binance error: ${body.msg}` : `Binance request failed (HTTP ${status}).`;
}

async function signedRequest<T>(
  fetchFn: FetchLike,
  apiKey: string,
  apiSecret: string,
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
  const query = search.toString();
  const signature = await hmacSha256Hex(apiSecret, query);

  const res = await fetchFn(`${BINANCE_BASE}${path}?${query}&signature=${signature}`, {
    method,
    headers: {
      'X-MBX-APIKEY': apiKey,
      Accept: 'application/json',
    },
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    throw new Error(mapBinanceStatus(res.status, parsed as { code?: number; msg?: string } | null));
  }
  return parsed as T;
}

function toUtcDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`;
}

export function createBinanceProxyHandler(fetchFn: FetchLike = fetch) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405);
    }

    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'Payload too large.' }, 413);
    }

    let body: { action?: string; apiKey?: string; apiSecret?: string } | null = null;
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400);
    }

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    const apiSecret = typeof body?.apiSecret === 'string' ? body.apiSecret.trim() : '';
    if (apiKey.length < 16 || apiSecret.length < 16) {
      return jsonResponse({ error: 'Valid read-only API Key and Secret Key are required.' }, 400);
    }

    try {
      let timeOffsetMs = 0;
      try {
        const timeRes = await fetchFn(`${BINANCE_BASE}/api/v3/time`);
        if (timeRes.ok) {
          const t = (await timeRes.json()) as { serverTime?: number };
          if (typeof t.serverTime === 'number') timeOffsetMs = t.serverTime - Date.now();
        }
      } catch {
        timeOffsetMs = 0;
      }

      // 1. Enforce strictly read-only permissions FIRST
      const restrictions = await signedRequest<ApiRestrictions>(
        fetchFn,
        apiKey,
        apiSecret,
        'GET',
        '/sapi/v1/account/apiRestrictions',
        {},
        timeOffsetMs,
      );
      const forbidden = FORBIDDEN_PERMISSIONS.filter((p) => restrictions[p.key] === true).map(
        (p) => p.label,
      );
      if (forbidden.length > 0) {
        return jsonResponse(
          {
            error: `Pochette only accepts strictly Read-Only Binance API keys. Disable: ${forbidden.join(', ')}.`,
            enabledPermissions: forbidden,
          },
          403,
        );
      }
      if (restrictions.enableReading === false) {
        return jsonResponse(
          { error: 'This Binance API key does not have "Enable Reading" enabled.' },
          403,
        );
      }

      if (body?.action === 'verify') {
        return jsonResponse({ ok: true, readOnly: true });
      }

      const warnings: string[] = [];
      const holdings: {
        asset: string;
        free: number;
        locked: number;
        total: number;
        wallet: 'spot' | 'funding' | 'earn';
      }[] = [];

      // 2. Spot balances
      const spot = await signedRequest<{
        balances?: { asset: string; free: string; locked: string }[];
      }>(fetchFn, apiKey, apiSecret, 'GET', '/api/v3/account', { omitZeroBalances: true }, timeOffsetMs);
      for (const row of spot.balances ?? []) {
        const free = Number(row.free) || 0;
        const locked = Number(row.locked) || 0;
        const total = free + locked;
        if (total > 0) {
          holdings.push({ asset: row.asset.toUpperCase(), free, locked, total, wallet: 'spot' });
        }
      }

      // 3. Funding wallet
      try {
        const funding = await signedRequest<
          { asset: string; free: string; locked: string; freeze?: string }[]
        >(fetchFn, apiKey, apiSecret, 'POST', '/sapi/v1/asset/get-funding-asset', {}, timeOffsetMs);
        if (Array.isArray(funding)) {
          for (const row of funding) {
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

      // 4. Simple Earn
      try {
        const [flex, locked] = await Promise.all([
          signedRequest<{ rows?: { asset: string; totalAmount: string }[] }>(
            fetchFn,
            apiKey,
            apiSecret,
            'GET',
            '/sapi/v1/simple-earn/flexible/position',
            { size: 100 },
            timeOffsetMs,
          ).catch(() => ({ rows: [] })),
          signedRequest<{ rows?: { asset: string; amount: string }[] }>(
            fetchFn,
            apiKey,
            apiSecret,
            'GET',
            '/sapi/v1/simple-earn/locked/position',
            { size: 100 },
            timeOffsetMs,
          ).catch(() => ({ rows: [] })),
        ]);
        const earnMap = new Map<string, number>();
        for (const r of flex.rows ?? []) {
          const n = Number(r.totalAmount) || 0;
          if (n > 0) earnMap.set(r.asset.toUpperCase(), (earnMap.get(r.asset.toUpperCase()) ?? 0) + n);
        }
        for (const r of locked.rows ?? []) {
          const n = Number(r.amount) || 0;
          if (n > 0) earnMap.set(r.asset.toUpperCase(), (earnMap.get(r.asset.toUpperCase()) ?? 0) + n);
        }
        for (const [asset, total] of earnMap.entries()) {
          holdings.push({ asset, free: 0, locked: total, total, wallet: 'earn' });
        }
      } catch {
        warnings.push('Simple Earn balances could not be read for this key.');
      }

      // 5. 30-day daily balance snapshot
      const dailyBtcHistory: { dateKey: string; totalBtc: number }[] = [];
      try {
        const snap = await signedRequest<{
          snapshotVos?: { updateTime: number; data?: { totalAssetOfBtc?: string } }[];
        }>(
          fetchFn,
          apiKey,
          apiSecret,
          'GET',
          '/sapi/v1/accountSnapshot',
          { type: 'SPOT', limit: 30 },
          timeOffsetMs,
        );
        for (const vo of snap.snapshotVos ?? []) {
          const totalBtc = Number(vo.data?.totalAssetOfBtc);
          if (Number.isFinite(totalBtc) && vo.updateTime) {
            dailyBtcHistory.push({ dateKey: toUtcDateKey(vo.updateTime), totalBtc });
          }
        }
        dailyBtcHistory.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
      } catch {
        warnings.push('30-day historical balance snapshot is temporarily unavailable.');
      }

      return jsonResponse({ holdings, dailyBtcHistory, warnings });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sync Binance account.';
      return jsonResponse({ error: message }, 502);
    }
  };
}
