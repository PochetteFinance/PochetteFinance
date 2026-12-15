import { CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { formatMoney, parseAmountToMinor } from '@/utils/money';
import type { Account, Category, Transaction } from '@/types/domain';

export type CaptureSource = 'paste' | 'shortcut' | 'notification' | 'shared' | 'ios-notification' | 'ios-message' | 'ios-email' | 'ios-apple-pay';
export type Candidate = {
  amount: string;
  amountMinor: number;
  currency: string;
  direction: 'expense' | 'income';
  kind: 'payment' | 'deposit' | 'refund' | 'fee';
  merchant?: string;
  receivedAt: number;
  source: CaptureSource;
  sourceApp?: string;
  referenceHash?: string;
};
export type CaptureDraft = Candidate | (Omit<Candidate, 'amountMinor'> & { currency: '$'; amountMinor?: never });
type ReviewState = { id: string; ledgerId: string; status: 'pending' | 'deferred' | 'ignored' | 'confirmed' };
export type Suggestion = CaptureDraft & ReviewState;
export type ResolvedSuggestion = Candidate & ReviewState;
export const DOLLAR_CURRENCIES = ['USD', 'CAD', 'AUD'] as const;
export type DollarCurrency = typeof DOLLAR_CURRENCIES[number];
export const hasCaptureCurrency = <T extends CaptureDraft>(draft: T): draft is T & Candidate =>
  typeof draft.amountMinor === 'number';

export function resolveCaptureDollar(draft: CaptureDraft, currency: DollarCurrency): Candidate | null {
  if (hasCaptureCurrency(draft) || !DOLLAR_CURRENCIES.includes(currency)) return null;
  const amountMinor = parseAmountToMinor(draft.amount, currency);
  if (!amountMinor || !Number.isSafeInteger(amountMinor)) return null;
  return { ...draft, currency, amountMinor };
}

export function formatCaptureAmount(draft: CaptureDraft) {
  return hasCaptureCurrency(draft) ? formatMoney(draft.amountMinor, draft.currency) : '$' + draft.amount;
}
export type CaptureWalletUse = { sourceApp: string; transactionId: string };

const excluded = /(?<!\p{L})(?:otp|passcode|verification code|pin code|cvv|password|declined|failed|pending|pre.?authorization|authorization only|authorization hold|cancelled|canceled|reversed|reversal|unpaid|payment due|offer|promo(?:tion)?|insufficient funds|not (?:paid|received|charged)|refusé|échoué|annulé|en attente)(?!\p{L})|رمز التحقق|مرفوض|فشلت|قيد الانتظار|تم إلغاء|عرض خاص/iu;
const nonPayment = /\b(?:withdrawal|transfer to|internal transfer|order confirmation|will be|request(?:ed)?)\b|طلب دفع/iu;
const directions = [
  ['refund', 'income', /(?<!\p{L})(?:refund(?:ed)?|remboursé|remboursement)(?!\p{L})|استرداد|تم رد/iu],
  ['deposit', 'income', /(?<!\p{L})(?:received|credited|salary deposit|deposit received|virement reçu|crédité)(?!\p{L})|تم إيداع|تم استلام/iu],
  ['fee', 'expense', /(?<!\p{L})(?:fee (?:charged|debited)|frais débités)(?!\p{L})|تم خصم رسوم/iu],
  ['payment', 'expense', /(?<!\p{L})(?:paid|purchase(?:d)?|payment (?:successful|completed|approved|of)|card (?:(?:was|has been) )?charged|debited|paiement (?:effectué|accepté)|achat effectué|débité)(?!\p{L})|تم الدفع|عملية شراء ناجحة|تم خصم/iu],
] as const;
const secondary = /\b(?:available balance|remaining balance|balance|credit limit|tax(?:es)?|shipping|exchange rate|points|solde|tva)\b|الرصيد|الضريبة/iu;
const number = '\\d(?:[\\d.,٬٫\u00a0\u202f ]*\\d)?';
const code = '(?:' + Object.keys(CURRENCIES).join('|') + '|(?:US|CA|AU)\\$|\\$|€|£|ل\\.ل\\.?)';
const money = new RegExp('(?<![\\p{L}\\d.,+−-])(?:(' + code + ')\\s*(' + number + ')|(' + number + ')\\s*(' + code + '))(?=$|[^\\p{L}\\d])', 'giu');

function decimal(input: string, currency: string) {
  let value = input.replace(/٬/g, ',').replace(/٫/g, '.').replace(/[\u00a0\u202f]/g, ' ');
  if (value.includes(' ')) {
    if (!/^\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(value)) return;
    value = value.replace(/ /g, '');
  }
  const digits = getCurrencyInfo(currency).minorUnitDigits;
  const separators = value.match(/[.,]/g) ?? [];
  const last = separators.at(-1);
  if (last) {
    const groups = value.split(last);
    const grouped = /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every(group => /^\d{3}$/.test(group));
    if (grouped && (groups.length > 2 || digits < 3)) return groups.join('');
    if (grouped && digits === 3) return;
    if (groups.length !== 2 || !digits || groups[1].length > digits) return;
    const other = last === ',' ? '.' : ',';
    const whole = groups[0].split(other);
    if (whole.length > 1 && (!/^\d{1,3}$/.test(whole[0]) || !whole.slice(1).every(part => /^\d{3}$/.test(part)))) return;
    value = whole.join('') + '.' + groups[1];
  }
  return /^\d{1,14}(?:\.\d{1,3})?$/.test(value) ? value : undefined;
}

export const merchantKey = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function detectPayment(raw: string, source: CaptureSource, receivedAt = Date.now()): Candidate | null {
  const draft = detectPaymentDraft(raw, source, receivedAt);
  return draft && hasCaptureCurrency(draft) ? draft : null;
}

export function detectPaymentDraft(raw: string, source: CaptureSource, receivedAt = Date.now()): CaptureDraft | null {
  if (!raw.trim() || raw.length > 3500 || excluded.test(raw.normalize('NFKC'))) return null;
  const body = normalizePaymentText(raw);
  const primary = body.slice(0, body.search(secondary) < 0 ? body.length : body.search(secondary));
  const signal = directions.find(([, , pattern]) => pattern.test(primary));
  if (!signal || nonPayment.test(primary)) return null;
  const sums = [...primary.matchAll(money)];
  if (sums.length !== 1) return null;
  const item = sums[0];
  const label = (item[1] ?? item[4]).toUpperCase();
  // A dollar sign alone could be USD, CAD, AUD, or another dollar currency.
  const currency = ({ 'US$': 'USD', 'CA$': 'CAD', 'AU$': 'AUD', '€': 'EUR', '£': 'GBP', 'ل.ل': 'LBP', 'ل.ل.': 'LBP' } as Record<string, string>)[label] ?? label;
  if (currency !== '$' && !Object.prototype.hasOwnProperty.call(CURRENCIES, currency)) return null;
  // Supported dollar currencies all use two decimal places. Validate the amount before review.
  const precisionCurrency = currency === '$' ? DOLLAR_CURRENCIES[0] : currency;
  const amount = decimal(item[2] ?? item[3], precisionCurrency);
  const amountMinor = amount && parseAmountToMinor(amount, precisionCurrency);
  if (!amount || !amountMinor || !Number.isSafeInteger(amountMinor)) return null;
  const tail = primary.slice(item.index + item[0].length);
  if (/^\s*[-\u2212\u2013\u2014]\s*\d/u.test(tail)) return null;
  const merchantText = tail.match(/^\s+(?:at|from|chez|عند|لدى)\s+([\p{L}\p{M}][\p{L}\p{M} &'’.-]{0,47})/iu)?.[1]
    .split(/\s+(?:on|using|with|card|ref|le|avec|في|بتاريخ)\b/iu)[0].replace(/[ .-]+$/, '').trim();
  const fields = { amount, kind: signal[0], direction: signal[1], merchant: merchantText || undefined, receivedAt, source };
  return currency === '$' ? { ...fields, currency } : { ...fields, currency, amountMinor };
}

const normalizePaymentText = (raw: string) => raw.normalize('NFKC')
  .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/https?:\/\/\S+/gi, ' ');

export function candidateMatches(candidate: CaptureDraft, transaction: Transaction) {
  return Boolean(candidate.merchant && !transaction.deletedAt && transaction.type === candidate.direction &&
    transaction.amountMinor === candidate.amountMinor && transaction.currencyCode === candidate.currency &&
    merchantKey(transaction.merchant) === merchantKey(candidate.merchant) &&
    Math.abs(Date.parse(transaction.occurredAt) - candidate.receivedAt) < 24 * 60 * 60 * 1000);
}

const iosOrigins = ['ios-notification', 'ios-message', 'ios-email', 'ios-apple-pay'] as const;
type AppleCaptureInput = {
  origin: string;
  title?: string;
  subtitle?: string;
  message?: string;
  sourceApp?: string;
  amount?: string;
  currency?: string;
  merchant?: string;
};

const cleanLabel = (value?: string) => {
  const label = value?.normalize('NFKC').trim();
  if (!label || label.length > 80 || excluded.test(label) || !/^[\p{L}\p{M}\p{N} .&'’_()/-]+$/u.test(label)) return undefined;
  // App names and merchant labels may contain model numbers, but never retain a card number.
  return label.replace(/(?:\d[ -]*){5,}/g, '').trim() || undefined;
};

export function detectApplePayment(input: AppleCaptureInput, receivedAt: number): Candidate | null {
  const source = iosOrigins.find(origin => origin === input.origin);
  if (!source || !Number.isFinite(receivedAt) || receivedAt <= 0) return null;
  const lines = [...new Set([input.title, input.subtitle, input.message].map(line => line?.trim()).filter(Boolean))];
  const text = lines.join('\n');
  if (text.length > 3500 || excluded.test(text.normalize('NFKC'))) return null;
  const sourceApp = cleanLabel(input.sourceApp);
  if (source !== 'ios-apple-pay' || !input.amount?.trim() || !input.currency?.trim()) {
    if (!text) return null;
    let result = detectPayment(text, source, receivedAt);
    // Wallet and some bank alerts repeat the same amount in their title and body.
    // Reuse the normal detector and accept the better line only if both agree.
    if (!result && input.message && input.title && !nonPayment.test(normalizePaymentText(text))) {
      const header = detectPayment(input.title, source, receivedAt);
      const body = detectPayment(input.message, source, receivedAt);
      if (header && body && samePaymentValues(header, body) &&
          (!header.merchant || !body.merchant || merchantKey(header.merchant) === merchantKey(body.merchant)) &&
          ![...normalizePaymentText(input.subtitle ?? '').matchAll(money)].length) result = body.merchant ? body : header;
    }
    return result ? { ...result, sourceApp } : null;
  }
  // Explicit Wallet transaction fields are trusted only as draft inputs.
  const currency = input.currency.trim().toUpperCase();
  const amountText = input.amount.trim();
  if (!Object.prototype.hasOwnProperty.call(CURRENCIES, currency) || !/^\d[\d., \u00a0\u202f]*$/.test(amountText)) return null;
  const amount = decimal(amountText, currency);
  const amountMinor = amount && parseAmountToMinor(amount, currency);
  if (!amount || !amountMinor || !Number.isSafeInteger(amountMinor)) return null;
  return { amount, amountMinor, currency, direction: 'expense', kind: 'payment',
    merchant: cleanLabel(input.merchant), receivedAt, source, sourceApp };
}

export function readAppleCapture(json: string, now = Date.now()): Candidate | null {
  if (typeof json !== 'string' || json.length > 1200) return null;
  let data: Partial<Candidate> | null;
  try { data = JSON.parse(json); } catch { return null; }
  if (!data || !iosOrigins.some(source => source === data?.source) ||
      typeof data.receivedAt !== 'number' || !Number.isFinite(data.receivedAt) ||
      data.receivedAt > now + 1000 || now - data.receivedAt > 48 * 60 * 60 * 1000 ||
      (data.direction !== 'expense' && data.direction !== 'income') ||
      (data.kind !== 'payment' && data.kind !== 'deposit' && data.kind !== 'refund' && data.kind !== 'fee') ||
      typeof data.currency !== 'string' || !Object.prototype.hasOwnProperty.call(CURRENCIES, data.currency) ||
      typeof data.amount !== 'string' || !/^\d{1,14}(?:\.\d{1,3})?$/.test(data.amount) ||
      !Number.isSafeInteger(data.amountMinor) || !data.amountMinor || data.amountMinor < 0 ||
      parseAmountToMinor(data.amount, data.currency) !== data.amountMinor) return null;
  return {
    source: data.source!, receivedAt: data.receivedAt, direction: data.direction,
    kind: data.kind, currency: data.currency, amount: data.amount, amountMinor: data.amountMinor,
    merchant: typeof data.merchant === 'string' ? cleanLabel(data.merchant) : undefined,
    sourceApp: typeof data.sourceApp === 'string' ? cleanLabel(data.sourceApp) : undefined,
    referenceHash: typeof data.referenceHash === 'string' && /^[a-f0-9]{64}$/.test(data.referenceHash) ? data.referenceHash : undefined,
  };
}

const samePaymentValues = (a: Candidate, b: Candidate) =>
  a.amountMinor === b.amountMinor && a.currency === b.currency && a.direction === b.direction;

export function sameCaptureReference(a: CaptureDraft, b: CaptureDraft) {
  if (!hasCaptureCurrency(a) || !hasCaptureCurrency(b)) return false;
  return Boolean(a.referenceHash && a.referenceHash === b.referenceHash && samePaymentValues(a, b) &&
    Math.abs(a.receivedAt - b.receivedAt) < 24 * 60 * 60 * 1000);
}

export function possibleCrossSourceDuplicate(a: CaptureDraft, b: CaptureDraft) {
  if (!hasCaptureCurrency(a) || !hasCaptureCurrency(b)) return false;
  if (a.source === b.source && a.sourceApp === b.sourceApp) return false;
  const merchant = a.merchant && merchantKey(a.merchant);
  return Boolean(merchant && b.merchant && merchant === merchantKey(b.merchant) &&
    samePaymentValues(a, b) && Math.abs(a.receivedAt - b.receivedAt) < 5 * 60 * 1000);
}

const merchantCategories: [RegExp, string[]][] = [
  [/\b(?:spotify|netflix|disney plus)\b/, ['subscriptions']],
  [/\b(?:supermarket|grocery|groceries)\b/, ['groceries']],
  [/\b(?:pharmacy|pharmacie)\b/, ['health', 'healthcare', 'pharmacy']],
  [/\b(?:fuel station|gas station|petrol station)\b/, ['fuel']],
];

export function suggestFields(candidate: Candidate, accounts: Account[], categories: Category[], transactions: Transaction[],
  preferredAccount?: string, sourceHistory: readonly CaptureWalletUse[] = []) {
  const wallets = accounts.filter(account => !account.deletedAt && !account.isArchived && account.currencyCode === candidate.currency);
  const key = candidate.merchant && merchantKey(candidate.merchant);
  const history = key ? transactions.filter(tx => !tx.deletedAt && tx.type === candidate.direction && tx.currencyCode === candidate.currency && merchantKey(tx.merchant) === key) : [];
  const activeCategories = categories.filter(item => !item.deletedAt && !item.isArchived && item.kind === candidate.direction);
  const ids = new Set(history.map(tx => tx.subcategoryId ?? tx.categoryId).filter(Boolean));
  const hints = candidate.direction === 'expense' && key ? merchantCategories.find(([pattern]) => pattern.test(key))?.[1] : undefined;
  const hinted = !history.length && hints ? activeCategories.filter(item => hints.includes(merchantKey(item.name))) : [];
  const category = ids.size === 1 ? activeCategories.find(item => ids.has(item.id)) : hinted.length === 1 ? hinted[0] : undefined;
  const parent = category?.parentId ? categories.find(item => item.id === category.parentId && !item.deletedAt && !item.isArchived) : undefined;
  const historicalAccounts = new Set(history.map(tx => tx.accountId));
  const preferred = wallets.find(wallet => wallet.id === preferredAccount);
  const sourceIds = new Set(candidate.sourceApp ? sourceHistory.filter(entry => entry.sourceApp === candidate.sourceApp)
    .map(entry => entry.transactionId) : []);
  const sourcePayments = sourceIds.size ? transactions.filter(tx => sourceIds.has(tx.id) && !tx.deletedAt &&
    tx.currencyCode === candidate.currency && tx.type === candidate.direction) : [];
  const sourceWallets = new Set(sourcePayments.map(tx => tx.accountId));
  const learnedSource = sourcePayments.length >= 2 && sourceWallets.size === 1
    ? wallets.find(wallet => sourceWallets.has(wallet.id)) : undefined;
  const learnedMerchant = sourceWallets.size <= 1 && historicalAccounts.size === 1
    ? wallets.find(wallet => historicalAccounts.has(wallet.id) && (!sourceWallets.size || sourceWallets.has(wallet.id))) : undefined;
  return {
    accountId: (preferred ?? (wallets.length === 1 ? wallets[0] : learnedSource ?? learnedMerchant))?.id ?? '',
    categoryId: parent?.id ?? (category?.parentId ? null : category?.id) ?? null,
    subcategoryId: parent ? category?.id ?? null : null,
  };
}
