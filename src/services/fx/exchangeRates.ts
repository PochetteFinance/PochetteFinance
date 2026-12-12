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
