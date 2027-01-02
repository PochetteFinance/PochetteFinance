import type { ExchangeRate, Transaction } from '@/types/domain';
import { getCurrencyInfo } from './currencies';

/**
 * Safe integer minor-unit money engine.
 * Never performs floating-point accumulation on balances.
 */

export function minorFactor(currencyCode: string): number {
  const { minorUnitDigits } = getCurrencyInfo(currencyCode);
  return 10 ** minorUnitDigits;
}

/**
 * Parses a human decimal string (e.g. "12.50", "895,000", "1,234.56") into integer minor units.
 * Returns null if invalid or negative when allowNegative is false.
 */
export function parseAmountToMinor(
  input: string,
  currencyCode: string,
  allowNegative = false,
): number | null {
  const cleaned = input.replace(/,/g, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;
  if (!/^-?\d*(\.\d*)?$/.test(cleaned)) return null;
  if (cleaned === '-' || cleaned === '.' || cleaned === '-.') return null;

  const negative = cleaned.startsWith('-');
  if (negative && !allowNegative) return null;

  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [intPartRaw = '0', fracPartRaw = ''] = unsigned.split('.');
  const digits = getCurrencyInfo(currencyCode).minorUnitDigits;

  const intPart = Number.parseInt(intPartRaw || '0', 10);
  if (!Number.isSafeInteger(intPart)) return null;

  if (digits === 0) {
    // Round half away from zero if decimal entered for zero-decimal currency
    const rounded = fracPartRaw.length > 0 && Number.parseInt(fracPartRaw[0] ?? '0', 10) >= 5 ? intPart + 1 : intPart;
    return negative ? -rounded : rounded;
  }

  const paddedFrac = (fracPartRaw + '000').slice(0, digits);
  const extraDigit = Number.parseInt(fracPartRaw[digits] ?? '0', 10);
  const fracNum = Number.parseInt(paddedFrac, 10) + (extraDigit >= 5 ? 1 : 0);
  const total = intPart * 10 ** digits + fracNum;

  if (!Number.isSafeInteger(total)) return null;
  return negative ? -total : total;
}

export function minorToMajorNumber(amountMinor: number, currencyCode: string): number {
  return amountMinor / minorFactor(currencyCode);
}

/**
 * Converts integer minor units from one currency to another using an explicit positive exchange rate
 * defined as: 1 major unit of fromCurrency = rate major units of toCurrency.
 * Never silently guesses a missing rate: returns null if rate is missing or non-positive.
 */
export function convertMinorAmount(
  amountMinor: number,
  fromCurrency: string,
  toCurrency: string,
  rate: number | null | undefined,
): number | null {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return Math.round(amountMinor);
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return null;

  const fromFactor = minorFactor(from);
  const toFactor = minorFactor(to);
  // Multiply in high precision, then round to nearest integer minor unit of destination
  const converted = Math.round((amountMinor * rate * toFactor) / fromFactor);
  if (!Number.isSafeInteger(converted)) return null;
  return converted;
}

/**
 * Resolves the latest available exchange rate from `fromCurrency` to `toCurrency`.
 * Supports direct lookup, inverse lookup (1 / rate), and triangulation via USD if both pairs exist.
 * Returns null if no stored rate exists — never fabricates or hardcodes a rate.
 */
export function resolveExchangeRate(
  fromCurrency: string,
  toCurrency: string,
  rates: readonly ExchangeRate[],
): ExchangeRate | null {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) {
    return {
      id: `identity_${from}`,
      fromCurrency: from,
      toCurrency: to,
      rate: 1,
      rateDate: new Date().toISOString().slice(0, 10),
      source: 'manual',
      updatedAt: new Date().toISOString(),
    };
  }

  // Sort most recent first
  const sorted = [...rates].sort((a, b) =>
    b.rateDate !== a.rateDate
      ? b.rateDate.localeCompare(a.rateDate)
      : b.updatedAt.localeCompare(a.updatedAt),
  );

  // 1. Direct match
  const direct = sorted.find(
    (r) => r.fromCurrency.toUpperCase() === from && r.toCurrency.toUpperCase() === to && r.rate > 0,
  );
  if (direct) return direct;

  // 2. Inverse match (e.g. stored USD -> LBP = 89500 gives LBP -> USD = 1 / 89500)
  const inverse = sorted.find(
    (r) => r.fromCurrency.toUpperCase() === to && r.toCurrency.toUpperCase() === from && r.rate > 0,
  );
  if (inverse) {
    return {
      ...inverse,
      id: `inv_${inverse.id}`,
      fromCurrency: from,
      toCurrency: to,
      rate: 1 / inverse.rate,
    };
  }

  // 3. Triangulation via USD
  if (from !== 'USD' && to !== 'USD') {
    const toUsd = resolveExchangeRate(from, 'USD', sorted);
    const usdToTarget = resolveExchangeRate('USD', to, sorted);
    if (toUsd && usdToTarget) {
      return {
        id: `tri_${from}_${to}`,
        fromCurrency: from,
        toCurrency: to,
        rate: toUsd.rate * usdToTarget.rate,
        rateDate: toUsd.rateDate < usdToTarget.rateDate ? toUsd.rateDate : usdToTarget.rateDate,
        source: toUsd.source === 'manual' || usdToTarget.source === 'manual' ? 'manual' : 'online',
        updatedAt: toUsd.updatedAt > usdToTarget.updatedAt ? toUsd.updatedAt : usdToTarget.updatedAt,
      };
    }
  }

  return null;
}

/**
 * Resolves a transaction's source-side amount in the source account's currency minor units.
 * Preserves historical conversion whenever possible and NEVER mixes raw minor units across currencies.
 * Returns null if currencies differ and no exchange rate is available.
 */
export function resolveTransactionAccountAmountMinor(
  tx: Pick<
    Transaction,
    'amountMinor' | 'currencyCode' | 'baseCurrencyCode' | 'exchangeRate' | 'convertedBaseAmountMinor'
  >,
  accountCurrencyCode: string,
  exchangeRates: readonly ExchangeRate[] = [],
): number | null {
  const amount = Math.round(tx.amountMinor);
  if (!Number.isSafeInteger(amount) || amount < 0) return null;
  if (amount === 0) return 0;

  const txCur = tx.currencyCode.toUpperCase();
  const accCur = accountCurrencyCode.toUpperCase();
  if (txCur === accCur) {
    return amount;
  }

  const baseCur = tx.baseCurrencyCode ? tx.baseCurrencyCode.toUpperCase() : '';
  if (baseCur && accCur === baseCur) {
    if (tx.convertedBaseAmountMinor != null && Number.isFinite(tx.convertedBaseAmountMinor)) {
      return Math.round(tx.convertedBaseAmountMinor);
    }
    if (tx.exchangeRate != null && Number.isFinite(tx.exchangeRate) && tx.exchangeRate > 0) {
      return convertMinorAmount(amount, txCur, accCur, tx.exchangeRate);
    }
  }

  if (
    baseCur &&
    tx.convertedBaseAmountMinor != null &&
    Number.isFinite(tx.convertedBaseAmountMinor) &&
    exchangeRates.length > 0
  ) {
    const baseToAcc = resolveExchangeRate(baseCur, accCur, exchangeRates);
    if (baseToAcc) {
      const converted = convertMinorAmount(
        Math.round(tx.convertedBaseAmountMinor),
        baseCur,
        accCur,
        baseToAcc.rate,
      );
      if (converted !== null) return converted;
    }
  }

  if (exchangeRates.length > 0) {
    const direct = resolveExchangeRate(txCur, accCur, exchangeRates);
    if (direct) {
      return convertMinorAmount(amount, txCur, accCur, direct.rate);
    }
  }

  return null;
}

/**
 * Resolves a transfer's destination-side credit amount in the destination account's currency minor units.
 * Returns null if currencies differ and no exchange rate is available.
 */
export function resolveTransactionDestinationAmountMinor(
  tx: Pick<
    Transaction,
    | 'amountMinor'
    | 'currencyCode'
    | 'baseCurrencyCode'
    | 'exchangeRate'
    | 'convertedBaseAmountMinor'
    | 'toAmountMinor'
    | 'toCurrencyCode'
  >,
  destAccountCurrencyCode: string,
  exchangeRates: readonly ExchangeRate[] = [],
): number | null {
  const destCur = destAccountCurrencyCode.toUpperCase();
  const explicitToCur = (tx.toCurrencyCode || tx.currencyCode).toUpperCase();

  if (tx.toAmountMinor != null) {
    const toAmount = Math.round(tx.toAmountMinor);
    if (!Number.isSafeInteger(toAmount) || toAmount < 0) return null;
    if (explicitToCur === destCur) return toAmount;
    if (exchangeRates.length > 0) {
      const fx = resolveExchangeRate(explicitToCur, destCur, exchangeRates);
      if (fx) return convertMinorAmount(toAmount, explicitToCur, destCur, fx.rate);
    }
    return null;
  }

  return resolveTransactionAccountAmountMinor(tx, destCur, exchangeRates);
}

export interface FormatMoneyOptions {
  showSign?: boolean;
  compact?: boolean;
  hideSymbol?: boolean;
  masked?: boolean;
}

export function formatMoney(
  amountMinor: number,
  currencyCode: string,
  options: FormatMoneyOptions = {},
): string {
  const { showSign = false, compact = false, hideSymbol = false, masked = false } = options;
  const info = getCurrencyInfo(currencyCode);

  if (masked) {
    return hideSymbol ? '••••' : info.symbolPosition === 'prefix' ? `${info.symbol}••••` : `•••• ${info.symbol}`;
  }

  const isNegative = amountMinor < 0;
  const absMinor = Math.abs(amountMinor);
  const major = absMinor / minorFactor(currencyCode);

  let numberStr: string;
  if (compact && major >= 1000) {
    if (major >= 1_000_000_000) {
      numberStr = `${(major / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
    } else if (major >= 1_000_000) {
      numberStr = `${(major / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    } else {
      numberStr = `${(major / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    }
  } else {
    numberStr = major.toLocaleString('en-US', {
      minimumFractionDigits: info.minorUnitDigits,
      maximumFractionDigits: info.minorUnitDigits,
    });
  }

  const sign = isNegative ? '−' : showSign && amountMinor > 0 ? '+' : '';
  if (hideSymbol) return `${sign}${numberStr}`;

  if (info.symbolPosition === 'prefix') {
    return `${sign}${info.symbol}${numberStr}`;
  }
  return `${sign}${numberStr} ${info.symbol}`;
}

export function formatPercentage(value: number, decimals = 1, showSign = false): string {
  if (!Number.isFinite(value)) return '0%';
  const sign = value > 0 && showSign ? '+' : value < 0 ? '−' : '';
  return `${sign}${Math.abs(value).toFixed(decimals)}%`;
}

export function safeDivide(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }
  return numerator / denominator;
}
