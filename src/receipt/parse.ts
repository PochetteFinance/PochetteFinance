import { CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { toDateKey } from '@/utils/date';
import { parseAmountToMinor } from '@/utils/money';
import { findReceiptMerchant } from './merchant';

export interface ReceiptDraft {
  merchant?: string;
  amount?: string;
  currency?: string;
  date?: string;
  amountNeedsCurrency: boolean;
}

const codePattern = Object.keys(CURRENCIES).join('|');
const currencyPattern = new RegExp(
  `(?<![A-Za-z])(?:${codePattern}|LL|RM)(?![A-Za-z])|\\bL\\.L\\.?|(?:US|CA|AU|A)\\$|[$€£¥₺]|ل[. ]?ل\\.?`, 'giu',
);
const symbolCodes: Record<string, string> = {
  'US$': 'USD', 'CA$': 'CAD', 'AU$': 'AUD', 'A$': 'AUD',
  '€': 'EUR', '£': 'GBP', '₺': 'TRY', LL: 'LBP', 'L.L': 'LBP', 'L.L.': 'LBP', 'ل.ل': 'LBP',
  RM: 'MYR',
};
const totalLabel = /^(?:[ *#-]*)(?:grand\s*total|(?:amount|balance|total)\s+due|total\s+(?:sales\s+(?:incl(?:us[il]ve)?\.?\s*(?:of\s*)?(?:gst|vat|tax)(?:\s*@?\s*\d+\s*%)?)|amount|amt|paid|payable|ttc|rounded|sales|gross|(?:with|incl(?:us[il]ve)?\.?|inco\.?)\s*(?:of\s*)?(?:gst|vat|tax)(?:\s*@?\s*\d+\s*%)?|rm\s+incl(?:us[il]ve)?\.?\s*(?:of\s*)?(?:gst|vat|tax)(?:\s*@?\s*\d+\s*%)?)|(?:rounded|round[ -]?d)\s+total|amount\s+(?:paid|payable)|net\s+(?:total|payable|amount)|takeout\s+total|total)\b/i;
const excluded = /\b(?:sub[ -]*total|discount|change|tender(?:ed)?|savings|tip|gratuity|deposit|items?|qty|quantity|tax\s+total|total\s+(?:tax|g\.?s\.?t\.?|v\.?a\.?t\.?)|excl(?:uding|usive)?\.?|excluding|before\s+tax)\b/i;

function moneyCurrency(text: string, fallback: string) {
  const codes = new Set<string>();
  const ambiguous = new Set<string>();
  for (const [raw] of text.matchAll(currencyPattern)) {
    const token = raw.toUpperCase().replace(/ل[. ]?ل\.?/, 'ل.ل');
    if (token === '$' || token === '¥') ambiguous.add(token);
    else codes.add(symbolCodes[token] ?? token);
  }
  if (codes.size > 1) return { conflict: true };
  const code = [...codes][0];
  const resolved = code ?? fallback;
  const possibleDollar = ['USD', 'CAD', 'AUD'];
  const conflict = (ambiguous.has('$') && !possibleDollar.includes(resolved)) ||
    (ambiguous.has('¥') && resolved !== 'JPY');
  return { code, conflict, ambiguousCode: conflict && !code && ambiguous.size === 1 ? (ambiguous.has('$') ? 'USD' : 'JPY') : undefined };
}

/** Normalize grouping and decimal notation without guessing an ambiguous separator. */
function parseTotalNumber(raw: string, currency: string): string | undefined {
  const value = raw.replace(/[’']/g, ' ').replace(/[\u00a0\u202f]/g, ' ')
    .replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2');
  const digits = getCurrencyInfo(currency).minorUnitDigits;
  const decimal = (last: string) => {
    const [major, fraction, ...extra] = value.split(last);
    const grouping = last === '.' ? ',' : '.';
    const groupingPattern = new RegExp(`^\\d{1,3}(?:[${grouping} ]\\d{3})+$`);
    if (extra.length || !fraction || !/^\d+$/.test(fraction) || fraction.length > Math.max(digits, 2)) return undefined;
    if (!/^\d+$/.test(major) && !groupingPattern.test(major)) return undefined;
    if (/[^0]/.test(fraction.slice(digits))) return undefined;
    const cleanedMajor = major.replace(/[., ]/g, '');
    return digits === 0 ? cleanedMajor : `${cleanedMajor}.${fraction}`;
  };
  if (/^\d+$/.test(value)) return value;
  if (value.includes('.') && value.includes(',')) {
    return decimal(value.lastIndexOf('.') > value.lastIndexOf(',') ? '.' : ',');
  }
  const separator = value.includes('.') ? '.' : value.includes(',') ? ',' : undefined;
  if (separator) {
    const parts = value.split(separator);
    const last = parts[parts.length - 1];
    if (parts.length === 2 && last.length === 3 && digits === 3) return undefined;
    if (parts.length === 2 && last.length === 3 && separator === '.' && digits > 0) return undefined;
    if (last.length !== 3 || parts[0].length > 3) return decimal(separator);
  }
  if (/^\d{1,3}([., ])\d{3}(?:\1\d{3})*$/.test(value)) {
    return value.replace(/[., ]/g, '');
  }
  return undefined;
}

function validDate(year: number, month: number, day: number) {
  if (year < 1900 || year > 2100) return undefined;
  const value = new Date(year, month - 1, day);
  if (value.getFullYear() === year && value.getMonth() === month - 1 && value.getDate() === day) {
    return toDateKey(value);
  }
  return undefined;
}

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function readDate(line: string, usDate = false, dayFirstLocale = false) {
  if (/\b(?:due|expires?|expiry|valid through|print(?:ed)?)\b/i.test(line)) return undefined;
  const iso = line.match(/\b(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})\b/);
  if (iso) return validDate(+iso[1], +iso[2], +iso[3]);
  const monthFirst = line.match(/\b([a-z]{3,9})[-\s]+(\d{1,2}),?[-\s]+(\d{4}|\d{2})\b/i);
  const dayFirst = line.match(/\b(\d{1,2})[-\s]+([a-z]{3,9})[-\s]+(\d{4}|\d{2})\b/i);
  const named = monthFirst ?? dayFirst;
  if (named) {
    const month = months.indexOf(named[monthFirst ? 1 : 2].slice(0, 3).toLowerCase()) + 1;
    if (month) return validDate(named[3].length === 2 ? 2000 + +named[3] : +named[3], month, +named[monthFirst ? 2 : 1]);
  }
  const numeric = line.match(/\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4}|\d{2})\b/);
  if (!numeric) return undefined;
  const [, a, b, y] = numeric;
  const year = y.length === 2 ? 2000 + +y : +y;
  if (+a > 12) return validDate(year, +b, +a);
  if (+b > 12 || +a === +b) return validDate(year, +a, +b);
  if (usDate) return validDate(year, +a, +b);
  if (dayFirstLocale) return validDate(year, +b, +a);
  return undefined;
}

/** Reassemble receipt rows from OCR bounding boxes instead of relying on block order. */
export function readPositionedReceiptLines(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const boxes = value.slice(0, 800).flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const { text, left, top, right, bottom } = entry as Record<string, unknown>;
    if (typeof text !== 'string' || !text.trim() || typeof left !== 'number' || typeof top !== 'number' ||
        typeof right !== 'number' || typeof bottom !== 'number' || ![left, top, right, bottom].every(Number.isFinite) ||
        right <= left || bottom <= top) return [];
    return [{ text: text.slice(0, 500), left, top, bottom, center: (top + bottom) / 2 }];
  }).sort((a, b) => a.center - b.center || a.left - b.left);
  const rows: (typeof boxes)[] = [];
  for (const box of boxes) {
    const row = rows[rows.length - 1];
    const anchor = row?.[0];
    if (anchor && Math.abs(box.center - anchor.center) <= 0.42 * Math.min(box.bottom - box.top, anchor.bottom - anchor.top)) {
      row.push(box);
    } else rows.push([box]);
  }
  return readReceiptLines(rows.map(row => row.sort((a, b) => a.left - b.left).map(box => box.text).join(' ')));
}

export function readReceiptLines(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 400).flatMap((line: unknown) => {
    if (typeof line !== 'string') return [];
    const cleaned = line.slice(0, 500).replace(/\p{Cf}/gu, '').trim();
    return cleaned ? [cleaned] : [];
  });
}

export function parseReceipt(lines: readonly string[], defaultCurrency: string): ReceiptDraft {
  lines = readReceiptLines(lines);
  // A US address provides evidence for both the dollar currency and month-first dates.
  const usReceipt = lines.some(line => /,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\s+\d{5}(?:-\d{4})?\b/i.test(line));
  const malaysiaReceipt = defaultCurrency === 'MYR' || lines.some(line => /(?<![A-Za-z])(?:RM|MYR)(?![A-Za-z])/i.test(line));
  // Repair common OCR confusion in known labels only. Avoid replacing letters
  // throughout receipt item descriptions or changing arbitrary monetary digits.
  lines = lines.map(line => {
    let cleaned = line.replace(/^\s*T[O0]TA[L1I](?=\b|[.$€£])/i, 'TOTAL');
    cleaned = /^\s*(?:total|cash|change|round)/i.test(cleaned) ? cleaned
      .replace(/\b[il]nclus[il]ve\b/gi, 'inclusive')
      .replace(/\binco\./gi, 'incl.')
      .replace(/\b6ST\b/g, 'GST')
      .replace(/\bpaydble\b/gi, 'payable').replace(/\bO(?=\d%)/g, '0') : line;
    if (malaysiaReceipt && /^\s*(?:total|cash|change|round)/i.test(cleaned)) {
      cleaned = cleaned.replace(/\bRN(?=\s*[\d.])/g, 'RM').replace(/\bRM\s*O(?=\.\d{2}\b)/g, 'RM 0');
    }
    return cleaned;
  });
  const currencyHeaders = new Set(lines.flatMap((line) => {
    const match = new RegExp(`^currency\\s*:?\\s*(${codePattern})$`, 'i').exec(line);
    return match ? [match[1].toUpperCase()] : [];
  }));
  const headerCurrency = currencyHeaders.size === 1 ? [...currencyHeaders][0] : currencyHeaders.size === 0 ?
    usReceipt ? 'USD' : malaysiaReceipt ? 'MYR' : undefined : undefined;
  lines = recoverDetachedCashSummary(lines, headerCurrency ?? defaultCurrency);
  lines = recoverPrecedingCashSummary(lines, headerCurrency ?? defaultCurrency);
  // Split two-column rows where a right-hand TOTAL sits after an item count or TOTAL SAVINGS.
  lines = lines.flatMap((line) => {
    const trailing = /^(.*?\S)\s+((?:grand\s*total|net\s*total|total\s+(?:with|incl(?:usive)?\.?)\s*(?:of\s*)?(?:gst|vat|tax)(?:\s*@\s*\d+\s*%)?|total)\s*[:.]?\s*(?:RM|USD|EUR|GBP|MYR|[$€£])?\s*\d[\d., '’\u00a0\u202f]*)$/i.exec(line);
    if (trailing && /\b(?:item|items|qty|saving|savings|disc|discount|count)\b/i.test(trailing[1]) && !excluded.test(trailing[2])) {
      return [trailing[1], trailing[2]];
    }
    return [line];
  });
  // Older native builds return blocks in reading order, including detached price columns.
  // Recover a subtotal/tax/total group only when its monetary values reconcile exactly.
  const detachedGroup = lines.findIndex((line, index) => /^sub[ -]*total\s*:?$/i.test(line) &&
    /^(?:tax|vat)\s*:?$/i.test(lines[index + 1] ?? '') && /^total\s*:?$/i.test(lines[index + 2] ?? ''));
  if (detachedGroup >= 0) {
    const candidates = lines.slice(detachedGroup + 3).filter(line => line.match(currencyPattern) &&
      /^\d[\d., ]*$/.test(line.replace(currencyPattern, '').trim()));
    const reconciled: string[] = [];
    for (let index = 0; index + 2 < candidates.length; index++) {
      const group = candidates.slice(index, index + 3);
      const currencies = group.map(line => moneyCurrency(line, headerCurrency ?? defaultCurrency));
      if (currencies.some(currency => currency.conflict)) continue;
      const codes = new Set(currencies.map(currency => currency.code ?? headerCurrency ?? defaultCurrency));
      if (codes.size !== 1) continue;
      const code = [...codes][0];
      const amounts = group.map(line => parseTotalNumber(line.replace(currencyPattern, '').trim(), code));
      const minors = amounts.map(amount => amount ? parseAmountToMinor(amount, code) : null);
      if (minors.every((minor): minor is number => minor !== null) && minors[0] > 0 && minors[1] >= 0 && minors[0] + minors[1] === minors[2]) {
        reconciled.push(group[2]);
      }
    }
    // Never associate the first item price with a detached total label.
    lines = lines.map((line, index) => index === detachedGroup + 2 ?
      reconciled.length === 1 ? `Total ${reconciled[0]}` : '' : line);
  }
  const totals: { amount?: string; currency?: string; rank: number; conflict: boolean; ambiguousCode?: string; hasDollar?: boolean }[] = [];
  for (const [index, line] of lines.entries()) {
    const label = totalLabel.exec(line);
    if (!label || excluded.test(line)) continue;
    let rest = line.slice(label.index + label[0].length)
      .replace(/^\.(?=\s|[$€£])/, '')
      .replace(/^\s*(?:payable|paid|due)\b/i, '')
      .replace(/^\s*\(?\s*(?:with|incl(?:usive)?\.?)\s*(?:of\s*)?(?:gst|vat|tax)(?:\s*@?\s*\d+\s*%)?\s*\)?/i, '')
      .replace(/^\s*@?\s*\d+\s*%\s*/i, '')
      .replace(/^\s*\(\s*(?:eat\s*in|dine\s*in|take\s*out)\s*\)/i, '')
      .replace(/^\s*(?:rounded|round[ -]?d)\b/i, '').trim();
    if (/^[\s:=.()-]*$/.test(rest.replace(currencyPattern, ''))) {
      const next = lines[index + 1] ?? '';
      if (!/^[\d\s.,'’\u00a0\u202f]+$/.test(next.replace(currencyPattern, '').trim())) continue;
      rest = `${rest} ${next}`;
    }
    // Parentheses around a currency are common labels, unlike parentheses around an amount.
    rest = rest.replace(/\(([^()]*)\)/g, (full, inner: string) => inner.replace(currencyPattern, '').trim() ? full : inner);
    if (/[%()−]|-\s*\d/.test(rest)) continue;
    const currency = moneyCurrency(line + ' ' + rest, headerCurrency ?? defaultCurrency);
    const numberText = rest.replace(currencyPattern, '').replace(/^[\s:=]+/, '').replace(/^\.{2,}\s*/, '').trim();
    if (!/^\d[\d., '’\u00a0\u202f]*\d$|^\d$/.test(numberText)) continue;
    const code = currency.code ?? currency.ambiguousCode ?? headerCurrency ?? defaultCurrency;
    const amount = parseTotalNumber(numberText, code);
    const minor = amount && parseAmountToMinor(amount, code);
    const rank = /\b(?:rounded|round[ -]?d)\b/i.test(line) ? 4 :
      /\b(?:grand|due|payable|incl(?:usive)?|ttc|paid)\b/i.test(line) ? 3 :
      /\b(?:amount|amt|net)\b/i.test(label[0]) ? 2 : 1;
    totals.push({ amount: typeof minor === 'number' && minor > 0 ? amount : undefined, currency: currency.code, rank, conflict: currency.conflict, ambiguousCode: currency.ambiguousCode, hasDollar: /\$/u.test(line) });
  }
  const bestRank = Math.max(0, ...totals.map((total) => total.rank));
  const best = totals.filter((total) => total.rank === bestRank);
  const currencies = new Set(best.flatMap((total) => total.currency ? [total.currency] : []));
  const effectiveCode = (total: typeof best[number]) => total.currency ?? total.ambiguousCode ?? (total.hasDollar && currencies.has('LBP') ? 'USD' : undefined);
  const allCurrencies = new Set(best.flatMap((total) => {
    const code = effectiveCode(total);
    return code ? [code] : [];
  }));
  // Dual-currency Lebanese receipts commonly print both "Total LL" and "Total $" on separate lines.
  // Pick the total matching the user's active currency (or USD if neither matches) only for the LBP + USD pair.
  let chosenTotals = best;
  let resolvedDualCurrency = false;
  if (allCurrencies.size === 2 && allCurrencies.has('LBP') && allCurrencies.has('USD') &&
      best.every((total) => total.amount && (!total.conflict || total.ambiguousCode === 'USD') && effectiveCode(total))) {
    const byCurrency = new Map<string, typeof best>();
    for (const total of best) {
      const code = effectiveCode(total)!;
      const list = byCurrency.get(code) ?? [];
      list.push(total);
      byCurrency.set(code, list);
    }
    const preferred = byCurrency.has(defaultCurrency) ? defaultCurrency : 'USD';
    const matching = byCurrency.get(preferred);
    if (matching) {
      const distinct = new Set(matching.map((total) => parseAmountToMinor(total.amount!, preferred)));
      if (distinct.size === 1) {
        chosenTotals = matching;
        resolvedDualCurrency = true;
      }
    }
  }
  const chosenCurrencies = new Set(chosenTotals.flatMap((total) => {
    const code = resolvedDualCurrency ? effectiveCode(total) : total.currency;
    return code ? [code] : [];
  }));
  let amountNeedsCurrency = !resolvedDualCurrency && (currencies.size > 1 || best.some((total) => total.conflict));
  let currency = amountNeedsCurrency
    ? undefined : chosenCurrencies.size === 1 ? [...chosenCurrencies][0] : headerCurrency;
  const amounts = new Set(chosenTotals.map(({ amount }) =>
    amount === undefined ? null : parseAmountToMinor(amount, currency ?? defaultCurrency),
  ));
  let amount = !amountNeedsCurrency && amounts.size === 1 ? chosenTotals[0]?.amount : undefined;
  // Currency uncertainty need not discard a clearly printed number. The form
  // requires an explicit currency selection before this draft can be saved.
  if (amountNeedsCurrency && currencies.size === 0 && best.length && best.every(total => total.ambiguousCode && total.ambiguousCode === best[0].ambiguousCode && total.amount === best[0].amount)) {
    amount = best[0].amount;
  }
  const uniqueAmbiguous = amountNeedsCurrency && currencies.size === 0 && best.length > 0 &&
    best.every(total => total.ambiguousCode && total.ambiguousCode === best[0].ambiguousCode);
  if ((!amountNeedsCurrency || uniqueAmbiguous) && currencyHeaders.size <= 1) {
    const tenderCurrency = moneyCurrency(lines.filter(line => /^(?:cash|change)\b/i.test(line)).join(' '), currency ?? defaultCurrency);
    const tentativeCurrency = uniqueAmbiguous ? best[0].ambiguousCode : undefined;
    // A currency symbol may be uncertain while the amount and cash arithmetic
    // remain clear. Reconcile using the symbol's decimal precision and require
    // a currency choice before saving.
    const tenderFallback = !best.length ? tenderCurrency.ambiguousCode ?? tenderCurrency.code : undefined;
    amount = reconcilePaymentTotal(lines, totals, amount, tentativeCurrency ?? currency ?? tenderFallback ?? defaultCurrency);
    if (amount && !best.length && tenderFallback) {
      amountNeedsCurrency = !!tenderCurrency.ambiguousCode;
      currency = amountNeedsCurrency ? undefined : tenderCurrency.code;
    }
  }
  const dates = new Set(lines.map(line => readDate(line, usReceipt, malaysiaReceipt)).filter(Boolean));
  const merchant = findReceiptMerchant(lines);
  const creditDocument = lines.slice(0, 12).some(line => /^(?:(?:tax\s+)?invoice\s*[/:-]\s*)?(?:credit\s+note|adjustment\s+note|refund\s+(?:receipt|note)|return\s+(?:receipt|note)|reversal\s+(?:receipt|note))\b/i.test(line));
  // Some Lebanese cash registers print the final value next to item counts and
  // the foreign-currency equivalent underneath. Require independent arithmetic
  // corroboration before treating that amount as a total.
  const summary = !best.length ? readLebaneseSummary(lines) : undefined;
  return { merchant, amount: creditDocument ? undefined : summary ?? amount, currency: summary ? 'LBP' : currency, date: dates.size === 1 ? [...dates][0] : undefined, amountNeedsCurrency };
}

function recoverPrecedingCashSummary(lines: readonly string[], defaultCurrency: string): string[] {
  const recovered = [...lines];
  const isStandaloneAmount = (line: string | undefined) => {
    if (!line) return false;
    const stripped = line.replace(currencyPattern, '').trim();
    return /^\d[\d., '’\u00a0\u202f]*$/.test(stripped) && /\d/.test(stripped);
  };
  for (let index = 1; index + 3 < lines.length; index++) {
    if (!/^(?:net\s+|grand\s+)?total\s*[:.]?$/i.test(lines[index])) continue;
    if (!/^cash(?:\s+tendered)?\s*[:.]?$/i.test(lines[index + 2])) continue;
    if (!/^change(?:\s+due)?\s*[:.]?$/i.test(lines[index + 4] ?? '')) continue;
    const prices = [lines[index - 1], lines[index + 1], lines[index + 3]];
    if (!prices.every(isStandaloneAmount)) continue;
    const printCurrency = moneyCurrency(prices.join(' '), defaultCurrency);
    if (printCurrency.conflict && !printCurrency.ambiguousCode) continue;
    const code = printCurrency.code ?? printCurrency.ambiguousCode ?? defaultCurrency;
    const values = prices.map(price => {
      const amount = parseTotalNumber(price.replace(currencyPattern, '').trim(), code);
      return amount ? parseAmountToMinor(amount, code) : null;
    });
    if (values.every((value): value is number => value !== null) && values[0] > 0 && values[1] >= values[0] && values[1] - values[2] === values[0]) {
      recovered[index - 1] = '';
      recovered[index] = `TOTAL ${prices[0]}`;
      recovered[index + 1] = '';
      recovered[index + 2] = `CASH ${prices[1]}`;
      recovered[index + 3] = '';
      recovered[index + 4] = `CHANGE ${prices[2]}`;
    }
  }
  return recovered;
}

function recoverDetachedCashSummary(lines: readonly string[], defaultCurrency: string): string[] {
  const recovered = [...lines];
  for (let index = 0; index + 5 < lines.length; index++) {
    if (!/^total\s*[:.]?$/i.test(lines[index]) || !/^cash(?:\s+tendered)?\s*[:.]?$/i.test(lines[index + 1]) || !/^change\s*[:.]?$/i.test(lines[index + 2])) continue;
    const prices = lines.slice(index + 3, index + 6);
    const printCurrency = moneyCurrency(prices.join(' '), defaultCurrency);
    if (printCurrency.conflict && !printCurrency.ambiguousCode) continue;
    const code = printCurrency.code ?? printCurrency.ambiguousCode ?? defaultCurrency;
    const values = prices.map(price => {
      const amount = parseTotalNumber(price.replace(currencyPattern, '').trim(), code);
      return amount ? parseAmountToMinor(amount, code) : null;
    });
    if (values.every((value): value is number => value !== null) && values[0] > 0 && values[1] >= values[0] && values[1] - values[2] === values[0]) {
      recovered[index] = `TOTAL ${prices[0]}`;
      recovered[index + 1] = `CASH ${prices[1]}`;
      recovered[index + 2] = `CHANGE ${prices[2]}`;
    }
  }
  return recovered;
}

function reconcilePaymentTotal(lines: readonly string[], totals: readonly { amount?: string; currency?: string; conflict: boolean; ambiguousCode?: string }[], amount: string | undefined, currency: string) {
  const labeledValues = (label: RegExp, signed = false) => {
    const found: number[] = [];
    for (const [index, line] of lines.entries()) {
      const match = label.exec(line);
      if (!match) continue;
      let rest = line.slice(match[0].length);
      if (/^[\s:=.()]*$/.test(rest.replace(currencyPattern, ''))) {
        const next = lines[index + 1] ?? '';
        if (!/^\s*\d[\d., '’]*\s*$/.test(next.replace(currencyPattern, ''))) continue;
        rest += ` ${next}`;
      }
      const printedCurrency = moneyCurrency(rest, currency);
      if (printedCurrency.conflict || printedCurrency.code && printedCurrency.code !== currency) continue;
      const number = rest.replace(currencyPattern, '').replace(/^[\s:=()]+/, '').replace(/^\.{2,}\s*/, '').trim();
      const negative = number.startsWith('-');
      const normalized = parseTotalNumber(number.replace(/^[+-]\s*/, ''), currency);
      if (!normalized || negative && !signed) continue;
      const minor = parseAmountToMinor(normalized, currency);
      if (minor !== null) found.push(negative ? -minor : minor);
    }
    return found;
  };
  const uniqueMinor = (label: RegExp, signed = false) => {
    const found = new Set(labeledValues(label, signed));
    return found.size === 1 ? [...found][0] : undefined;
  };
  const cash = uniqueMinor(/^cash(?:\s+(?:tendered|received))?\b/i);
  const change = uniqueMinor(/^change(?:\s+due)?\b/i);
  const rounding = uniqueMinor(/^rounding(?:\s+(?:adj(?:ustment)?))?\b/i, true);
  const finalSubtotal = labeledValues(/^sub[ -]*total\b/i).at(-1);
  const cashOnly = !lines.some(line => /\b(?:card|visa|mastercard|debit|credit|transfer|voucher|gift\s+card|refund|reversal)\b/i.test(line));
  const candidateValues = totals.filter(total => total.amount && (!total.conflict || total.ambiguousCode === currency) && (!total.currency || total.currency === currency))
    .map(total => parseAmountToMinor(total.amount!, currency)).filter((minor): minor is number => minor !== null && minor > 0);
  if (cash !== undefined && change !== undefined && cash > change) {
    const paid = cash - change;
    const current = amount ? parseAmountToMinor(amount, currency) : undefined;
    const agrees = candidateValues.includes(paid) || rounding !== undefined && candidateValues.some(value => value + rounding === paid);
    if (agrees) return (paid / 10 ** getCurrencyInfo(currency).minorUnitDigits).toFixed(getCurrencyInfo(currency).minorUnitDigits);
    // A common column-alignment failure pairs TOTAL with the tendered cash.
    // Accept the paid amount when the final subtotal independently confirms it.
    if (cashOnly && (finalSubtotal === paid || current === cash && change > 0)) {
      return (paid / 10 ** getCurrencyInfo(currency).minorUnitDigits).toFixed(getCurrencyInfo(currency).minorUnitDigits);
    }
    if (current !== undefined && current !== paid) return undefined;
    // A cash-only receipt can state the paid amount through tender and change
    // even when its printed total is damaged or missed by OCR.
    if (!candidateValues.length && cashOnly &&
        lines.some(line => /\b(?:receipt|invoice|tax|gst|vat|cashier|subtotal|qty|item|order)\b/i.test(line))) {
      return (paid / 10 ** getCurrencyInfo(currency).minorUnitDigits).toFixed(getCurrencyInfo(currency).minorUnitDigits);
    }
  }
  if (rounding !== undefined && amount && Math.abs(rounding) <= 10) {
    const before = parseAmountToMinor(amount, currency);
    // Only use a final amount that is separately printed on the receipt.
    if (before !== null && before + rounding > 0 && candidateValues.includes(before + rounding)) {
      return ((before + rounding) / 10 ** getCurrencyInfo(currency).minorUnitDigits).toFixed(getCurrencyInfo(currency).minorUnitDigits);
    }
  }
  return amount;
}

function readLebaneseSummary(lines: readonly string[]): string | undefined {
  const trailingLbp = (line: string) => {
    const match = line.match(/(?:^|\s)(\d[\d,.]*)\s*(?:LL|LBP|L\.L\.?)\s*$/i);
    return match ? parseTotalNumber(match[1], 'LBP') : undefined;
  };
  const candidates = lines.filter(line => /^lines?\s+\d+\s+(?:[qo]ty|quantity)\s+\d+\s+/i.test(line))
    .map(trailingLbp).filter((value): value is string => !!value);
  if (candidates.length !== 1) return undefined;
  const total = Number(candidates[0]);
  const paid = lines.filter(line => /^paid\s+/i.test(line)).map(trailingLbp).filter(Boolean).map(Number);
  const taxParts = lines.filter(line => /^(?:un(?:taxable|taxed)|taxable)\s+items\b|^(?:vat|tax)\s+\d+\s*%/i.test(line))
    .map(trailingLbp).filter(Boolean).map(Number);
  if (total > 0 && Number.isSafeInteger(total) && [paid, taxParts].some(parts => parts.length >= 2 && parts.reduce((sum, part) => sum + part, 0) === total)) return candidates[0];
  return undefined;
}
