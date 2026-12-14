import { CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { parseAmountToMinor } from '@/utils/money';
import type { Account, Category, Transaction } from '@/types/domain';

export type CaptureSource = 'paste' | 'shortcut' | 'notification' | 'shared';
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
};
export type Suggestion = Candidate & { id: string; ledgerId: string; status: 'pending' | 'deferred' | 'ignored' | 'confirmed' };
export type CaptureWalletUse = { sourceApp: string; transactionId: string };

const excluded = /(?<!\p{L})(?:otp|passcode|verification code|pin code|cvv|password|declined|failed|pending|authorization only|cancelled|canceled|reversed|reversal|unpaid|payment due|offer|promo(?:tion)?|insufficient funds|not (?:paid|received|charged)|refusé|échoué|annulé|en attente)(?!\p{L})|رمز التحقق|مرفوض|فشلت|قيد الانتظار|تم إلغاء|عرض خاص/iu;
const directions = [
  ['refund', 'income', /(?<!\p{L})(?:refund(?:ed)?|remboursé|remboursement)(?!\p{L})|استرداد|تم رد/iu],
  ['deposit', 'income', /(?<!\p{L})(?:received|credited|salary deposit|deposit received|virement reçu|crédité)(?!\p{L})|تم إيداع|تم استلام/iu],
  ['fee', 'expense', /(?<!\p{L})(?:fee (?:charged|debited)|frais débités)(?!\p{L})|تم خصم رسوم/iu],
  ['payment', 'expense', /(?<!\p{L})(?:paid|purchase(?:d)?|payment (?:successful|completed|approved|of)|card charged|debited|paiement (?:effectué|accepté)|achat effectué|débité)(?!\p{L})|تم الدفع|عملية شراء ناجحة|تم خصم/iu],
] as const;
const secondary = /\b(?:available balance|remaining balance|balance|credit limit|tax(?:es)?|shipping|exchange rate|points|solde|tva)\b|الرصيد|الضريبة/iu;
const number = '\\d(?:[\\d.,٬٫\u00a0\u202f ]*\\d)?';
const code = '(?:' + Object.keys(CURRENCIES).join('|') + '|(?:US|CA|AU)\\$|\\$|€|£|ل\\.ل\\.?)';
const money = new RegExp('(?:(' + code + ')\\s*(' + number + ')|(' + number + ')\\s*(' + code + '))(?=$|[^\\p{L}\\d])', 'giu');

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
  if (!raw.trim() || raw.length > 3500 || excluded.test(raw)) return null;
  const body = raw.normalize('NFKC').replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/https?:\/\/\S+/gi, ' ');
  const primary = body.slice(0, body.search(secondary) < 0 ? body.length : body.search(secondary));
  const signal = directions.find(([, , pattern]) => pattern.test(primary));
  if (!signal || /\b(?:withdrawal|transfer to|internal transfer|order confirmation|will be|request(?:ed)?)\b|طلب دفع/iu.test(primary)) return null;
  const sums = [...primary.matchAll(money)].filter(match => !/[\p{L}\d.,+−-]/u.test(primary[match.index - 1] ?? ''));
  if (sums.length !== 1) return null;
  const item = sums[0];
  const label = (item[1] ?? item[4]).toUpperCase();
  // A dollar sign alone could be USD, CAD, AUD, or another dollar currency.
  const currency = ({ 'US$': 'USD', 'CA$': 'CAD', 'AU$': 'AUD', '€': 'EUR', '£': 'GBP', 'ل.ل': 'LBP', 'ل.ل.': 'LBP' } as Record<string, string>)[label] ?? label;
  if (!Object.prototype.hasOwnProperty.call(CURRENCIES, currency)) return null;
  const amount = decimal(item[2] ?? item[3], currency);
  const amountMinor = amount && parseAmountToMinor(amount, currency);
  if (!amount || !amountMinor || !Number.isSafeInteger(amountMinor)) return null;
  const tail = primary.slice(item.index + item[0].length);
  if (/^\s*[-\u2212\u2013\u2014]\s*\d/u.test(tail)) return null;
  const merchantText = tail.match(/^\s+(?:at|from|chez|عند|لدى)\s+([\p{L}\p{M}][\p{L}\p{M} &'’.-]{0,47})/iu)?.[1]
    .split(/\s+(?:on|using|with|card|ref|le|avec|في|بتاريخ)\b/iu)[0].replace(/[ .-]+$/, '').trim();
  return { amount, amountMinor, currency, kind: signal[0], direction: signal[1], merchant: merchantText || undefined, receivedAt, source };
}

export function candidateMatches(candidate: Candidate, transaction: Transaction) {
  return Boolean(candidate.merchant && !transaction.deletedAt && transaction.type === candidate.direction &&
    transaction.amountMinor === candidate.amountMinor && transaction.currencyCode === candidate.currency &&
    merchantKey(transaction.merchant) === merchantKey(candidate.merchant) &&
    Math.abs(Date.parse(transaction.occurredAt) - candidate.receivedAt) < 24 * 60 * 60 * 1000);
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
