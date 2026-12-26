export type OnlineExchangeRatesResult =
  | {
      ok: true;
      baseCurrency: string;
      rateDate: string;
      rates: Record<string, number>;
      sourceUrl: string;
    }
  | {
      ok: false;
      error: string;
    };

export interface FetchExchangeRatesOptions {
  timeoutMs?: number;
  customUrl?: string;
}

const DEFAULT_TIMEOUT_MS = 8000;

function resolveFxEndpoint(baseCurrency: string, customUrl?: string): string {
  const base = encodeURIComponent(baseCurrency.toUpperCase());
  const configured = (customUrl ?? process.env.EXPO_PUBLIC_FX_API_URL ?? '').trim();
  if (configured.length > 0) {
    if (configured.includes('{base}')) {
      return configured.replace(/\{base\}/g, base);
    }
    return configured.endsWith('/') ? `${configured}${base}` : `${configured}/${base}`;
  }
  return `https://open.er-api.com/v6/latest/${base}`;
}

/**
 * Optionally fetches latest live FX rates from a public endpoint.
 * STRICT RULE: Never returns hardcoded fake exchange rates on failure;
 * returns `{ ok: false, error }` cleanly when offline or unreachable.
 */
export async function fetchOnlineExchangeRates(
  baseCurrency: string,
  options: FetchExchangeRatesOptions = {},
): Promise<OnlineExchangeRatesResult> {
  const normalizedBase = baseCurrency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalizedBase)) {
    return {
      ok: false,
      error: `Invalid base currency code: "${baseCurrency}".`,
    };
  }

  const url = resolveFxEndpoint(normalizedBase, options.customUrl);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Exchange rate service returned HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const rawRates = (payload.rates ?? payload.conversion_rates) as
      | Record<string, unknown>
      | undefined;

    if (!rawRates || typeof rawRates !== 'object') {
      return {
        ok: false,
        error: 'Exchange rate service returned an unexpected response format.',
      };
    }

    const rates: Record<string, number> = {};
    for (const [code, value] of Object.entries(rawRates)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        rates[code.toUpperCase()] = value;
      }
    }

    if (Object.keys(rates).length === 0) {
      return {
        ok: false,
        error: 'No valid exchange rates were present in the server response.',
      };
    }

    const rateDate =
      typeof payload.time_last_update_utc === 'string' && !Number.isNaN(Date.parse(payload.time_last_update_utc))
        ? new Date(payload.time_last_update_utc).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

    return {
      ok: true,
      baseCurrency: normalizedBase,
      rateDate,
      rates,
      sourceUrl: url,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        error: 'Exchange rate request timed out. Please check your internet connection.',
      };
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not fetch online exchange rates: ${err.message}`
          : 'Could not fetch online exchange rates while offline.',
    };
  } finally {
    clearTimeout(timer);
  }
}

const AUTO_FX_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
let autoSyncInFlight = false;

export interface AutoSyncFxParams {
  baseCurrency: string;
  targetCurrencies: readonly string[];
  existingRates: readonly {
    fromCurrency: string;
    toCurrency: string;
    source: 'manual' | 'online';
    updatedAt: string;
    deletedAt?: string | null;
  }[];
  saveRate: (from: string, to: string, rate: number, source: 'online') => Promise<unknown>;
  force?: boolean;
}

/**
 * Silently fetches live FX rates for active foreign currencies when missing or older than 12h.
 * STRICT RULE: Never overwrites a `manual` override and never invents hardcoded fallback rates.
 */
export async function syncOnlineExchangeRatesIfNeeded(
  params: AutoSyncFxParams,
): Promise<{ ok: boolean; updatedCount: number; keptManualCount: number; rateDate?: string; error?: string }> {
  if (autoSyncInFlight) {
    return { ok: true, updatedCount: 0, keptManualCount: 0 };
  }

  const base = params.baseCurrency.trim().toUpperCase();
  const uniqueTargets = Array.from(
    new Set(
      params.targetCurrencies
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^[A-Z]{3}$/.test(c) && c !== base),
    ),
  );
  if (uniqueTargets.length === 0) {
    return { ok: true, updatedCount: 0, keptManualCount: 0 };
  }

  const nowMs = Date.now();
  const activeRates = params.existingRates.filter((r) => r.deletedAt == null);
  const manualTargets = new Set<string>();
  const freshOnlineTargets = new Set<string>();

  for (const r of activeRates) {
    const from = r.fromCurrency.toUpperCase();
    const to = r.toCurrency.toUpperCase();
    const pairTarget = from === base ? to : to === base ? from : null;
    if (!pairTarget) continue;
    if (r.source === 'manual') {
      manualTargets.add(pairTarget);
    } else if (!params.force) {
      const updatedMs = Date.parse(r.updatedAt);
      if (Number.isFinite(updatedMs) && nowMs - updatedMs < AUTO_FX_TTL_MS) {
        freshOnlineTargets.add(pairTarget);
      }
    }
  }

  const targetsToUpdate = uniqueTargets.filter(
    (code) => !manualTargets.has(code) && !freshOnlineTargets.has(code),
  );
  const keptManualCount = uniqueTargets.filter((code) => manualTargets.has(code)).length;

  if (targetsToUpdate.length === 0) {
    return { ok: true, updatedCount: 0, keptManualCount };
  }

  autoSyncInFlight = true;
  try {
    const res = await fetchOnlineExchangeRates(base);
    if (!res.ok) {
      return { ok: false, updatedCount: 0, keptManualCount, error: res.error };
    }
    let updatedCount = 0;
    for (const code of targetsToUpdate) {
      const rate = res.rates[code];
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
        await params.saveRate(base, code, rate, 'online');
        updatedCount += 1;
      }
    }
    return { ok: true, updatedCount, keptManualCount, rateDate: res.rateDate };
  } finally {
    autoSyncInFlight = false;
  }
}
