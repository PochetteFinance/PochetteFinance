import { getCurrencyInfo } from '@/utils/currencies';

export function formatUsdPrice(price: number): string {
  if (!Number.isFinite(price)) return '$0.00';
  const abs = Math.abs(price);
  if (abs === 0) return '$0.00';
  if (abs >= 1) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 8 })}`;
  }
  return `$${price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 8 })}`;
}

/**
 * Formats an exact investment currency amount without compact truncation (K/M)
 * and without dropping non-zero fractional decimals (up to 8 decimal places).
 */
export function formatExactCurrencyAmount(
  majorAmount: number,
  currencyCode: string,
  options: { masked?: boolean; showSign?: boolean } = {},
): string {
  const { masked = false, showSign = false } = options;
  const info = getCurrencyInfo(currencyCode);

  if (masked) {
    return info.symbolPosition === 'prefix' ? `${info.symbol}••••` : `•••• ${info.symbol}`;
  }
  if (!Number.isFinite(majorAmount)) {
    const zero = (0).toLocaleString('en-US', {
      minimumFractionDigits: info.minorUnitDigits,
      maximumFractionDigits: info.minorUnitDigits,
    });
    return info.symbolPosition === 'prefix' ? `${info.symbol}${zero}` : `${zero} ${info.symbol}`;
  }

  const isNegative = majorAmount < 0;
  const abs = Math.abs(majorAmount);
  const minDigits = info.minorUnitDigits;
  const maxDigits = Math.max(minDigits, 8);
  const formattedNum = abs.toLocaleString('en-US', {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  });

  const sign = isNegative ? '−' : showSign && majorAmount > 0 ? '+' : '';
  return info.symbolPosition === 'prefix'
    ? `${sign}${info.symbol}${formattedNum}`
    : `${sign}${formattedNum} ${info.symbol}`;
}

export function formatCompactUsd(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return '—';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) return `${sign}$${(abs / 1_000_000_000_000).toFixed(2)}T`;
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

export function formatSignedPct(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return '0.00%';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

export function formatCryptoQuantity(qty: number): string {
  if (!Number.isFinite(qty) || qty === 0) return '0';
  return qty.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  });
}

export function formatRelativeSyncTime(iso: string | null | undefined): string {
  if (!iso) return 'Not synced yet';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'Just now';
  const sec = Math.floor(ms / 1000);
  if (sec < 45) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

/**
 * Parses numeric input supporting both thousands-separator commas ("64,000.50", "64,000")
 * and European decimal commas ("0,5", "12,34").
 */
export function parseFlexibleDecimal(raw: string): number {
  const cleaned = raw.replace(/\s+/g, '').trim();
  if (!cleaned) return Number.NaN;
  if (cleaned.includes('.') && cleaned.includes(',')) {
    return Number(cleaned.replace(/,/g, ''));
  }
  if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
    return Number(cleaned.replace(/,/g, ''));
  }
  return Number(cleaned.replace(/,/g, '.'));
}
