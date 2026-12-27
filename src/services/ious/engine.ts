import type {
  ExchangeRate,
  IouItem,
  IouPerson,
  Transaction,
} from '@/types/domain';
import { formatShortDate } from '@/utils/date';
import { convertMinorAmount, formatMoney, resolveExchangeRate } from '@/utils/money';

export const IOU_AVATAR_COLORS: readonly string[] = [
  '#34A87E',
  '#5A85B5',
  '#D97757',
  '#9D6EB8',
  '#C98A3A',
  '#4B8EA3',
  '#B86E8E',
  '#6E74C9',
];

export function pickAvatarColor(name: string, indexHint = 0): string {
  const trimmed = name.trim();
  if (!trimmed) return IOU_AVATAR_COLORS[indexHint % IOU_AVATAR_COLORS.length];
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  }
  return IOU_AVATAR_COLORS[hash % IOU_AVATAR_COLORS.length];
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Splits an integer minor-unit total equally across `participantCount` people
 * with zero floating-point drift. Remainder minor units are distributed 1-by-1
 * starting from index 0 (typically "You" when includeMe is true).
 */
export function computeEqualSplitShares(
  totalMinor: number,
  participantCount: number,
): number[] {
  const safeTotal = Math.max(0, Math.round(totalMinor));
  const count = Math.max(1, Math.floor(participantCount));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal - base * count;
  const shares: number[] = [];
  for (let i = 0; i < count; i++) {
    shares.push(base + (i < remainder ? 1 : 0));
  }
  return shares;
}

/**
 * Builds a fast lookup map of transactionId -> total owed_to_me minor units
 * (in the transaction's native currency) that should be deducted from the
 * parent expense for net-share analytics.
 *
 * Written-off items are NOT deducted because the user absorbed them as their own expense.
 */
export function buildTransactionSplitDeductionMap(
  iouItems: readonly IouItem[] | undefined,
): Map<string, number> {
  const map = new Map<string, number>();
  if (!iouItems || iouItems.length === 0) return map;

  for (const item of iouItems) {
    if (item.deletedAt != null) continue;
    if (item.direction !== 'owed_to_me') continue;
    if (!item.sourceTransactionId) continue;

    // If an item was partially settled and then written off, only the settled portion
    // was actually reimbursed; the written-off remainder becomes the user's expense.
    const recoverableMinor =
      item.status === 'written_off'
        ? Math.max(0, item.originalAmountMinor - item.remainingAmountMinor)
        : item.originalAmountMinor;

    if (recoverableMinor <= 0) continue;
    map.set(
      item.sourceTransactionId,
      (map.get(item.sourceTransactionId) ?? 0) + recoverableMinor,
    );
  }
  return map;
}

/**
 * Returns the user's net personal share (in transaction native minor units)
 * for an expense transaction. Non-expense transactions return `tx.amountMinor`.
 */
export function getTransactionPersonalAmountMinor(
  tx: Pick<Transaction, 'id' | 'type' | 'amountMinor'>,
  splitDeductionMap?: ReadonlyMap<string, number>,
): number {
  if (tx.type !== 'expense' || !splitDeductionMap) {
    return Math.round(tx.amountMinor);
  }
  const deduction = splitDeductionMap.get(tx.id) ?? 0;
  if (deduction <= 0) return Math.round(tx.amountMinor);
  return Math.max(0, Math.round(tx.amountMinor) - Math.round(deduction));
}

/**
 * Returns a view of transactions where split expense transactions carry the user's
 * net personal share in `amountMinor` and `convertedBaseAmountMinor`.
 * When `iouItems` is empty or has no linked splits, returns the original array reference.
 */
export function applyNetShareToTransactions(
  transactions: readonly Transaction[],
  iouItems?: readonly IouItem[],
): readonly Transaction[] {
  if (!iouItems || iouItems.length === 0) return transactions;
  const deductionMap = buildTransactionSplitDeductionMap(iouItems);
  if (deductionMap.size === 0) return transactions;

  return transactions.map((tx) => {
    if (tx.type !== 'expense' || tx.deletedAt != null) return tx;
    const deduction = deductionMap.get(tx.id);
    if (!deduction || deduction <= 0) return tx;
    const personalMinor = Math.max(0, Math.round(tx.amountMinor) - Math.round(deduction));
    const convertedBaseAmountMinor =
      tx.convertedBaseAmountMinor != null && tx.amountMinor > 0
        ? Math.round((tx.convertedBaseAmountMinor * personalMinor) / tx.amountMinor)
        : tx.convertedBaseAmountMinor;
    return {
      ...tx,
      amountMinor: personalMinor,
      convertedBaseAmountMinor,
    };
  });
}

export interface CurrencyIouBalance {
  currencyCode: string;
  owedToMeMinor: number;
  iOweMinor: number;
  /** Positive => person owes you; Negative => you owe person */
  netMinor: number;
  openCount: number;
}

export interface PersonIouSummary {
  person: IouPerson;
  balancesByCurrency: CurrencyIouBalance[];
  openItemCount: number;
  totalItemCount: number;
  /** True when the person has both open owed_to_me and i_owe items in the same currency */
  offsettableCurrencies: string[];
  lastActivityAt: string;
}

export interface GlobalIouSummary {
  byCurrency: CurrencyIouBalance[];
  totalOpenItems: number;
  activePeopleCount: number;
  owedToMeBaseMinor: number;
  iOweBaseMinor: number;
  netBaseMinor: number;
}

export function isIouOpen(item: Pick<IouItem, 'status' | 'remainingAmountMinor' | 'deletedAt'>): boolean {
  return (
    item.deletedAt == null &&
    (item.status === 'open' || item.status === 'partial') &&
    item.remainingAmountMinor > 0
  );
}

export function computePersonSummaries(
  people: readonly IouPerson[],
  items: readonly IouItem[],
): PersonIouSummary[] {
  const itemsByPerson = new Map<string, IouItem[]>();
  for (const item of items) {
    if (item.deletedAt != null) continue;
    const list = itemsByPerson.get(item.personId);
    if (list) list.push(item);
    else itemsByPerson.set(item.personId, [item]);
  }

  const summaries: PersonIouSummary[] = [];

  for (const person of people) {
    if (person.deletedAt != null) continue;
    const personItems = itemsByPerson.get(person.id) ?? [];
    const currencyMap = new Map<string, CurrencyIouBalance>();
    let openItemCount = 0;
    let lastActivityAt = person.updatedAt;

    for (const item of personItems) {
      if (item.occurredAt > lastActivityAt) lastActivityAt = item.occurredAt;
      if (!isIouOpen(item)) continue;
      openItemCount += 1;
      const code = item.currencyCode.toUpperCase();
      const entry = currencyMap.get(code) ?? {
        currencyCode: code,
        owedToMeMinor: 0,
        iOweMinor: 0,
        netMinor: 0,
        openCount: 0,
      };
      if (item.direction === 'owed_to_me') {
        entry.owedToMeMinor += item.remainingAmountMinor;
      } else {
        entry.iOweMinor += item.remainingAmountMinor;
      }
      entry.netMinor = entry.owedToMeMinor - entry.iOweMinor;
      entry.openCount += 1;
      currencyMap.set(code, entry);
    }

    const balancesByCurrency = Array.from(currencyMap.values()).sort(
      (a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor),
    );
    const offsettableCurrencies = balancesByCurrency
      .filter((b) => b.owedToMeMinor > 0 && b.iOweMinor > 0)
      .map((b) => b.currencyCode);

    summaries.push({
      person,
      balancesByCurrency,
      openItemCount,
      totalItemCount: personItems.length,
      offsettableCurrencies,
      lastActivityAt,
    });
  }

  return summaries.sort((a, b) => {
    if ((a.openItemCount > 0) !== (b.openItemCount > 0)) {
      return a.openItemCount > 0 ? -1 : 1;
    }
    return b.lastActivityAt.localeCompare(a.lastActivityAt);
  });
}

export function computeGlobalIouSummary(
  items: readonly IouItem[],
  baseCurrency: string,
  exchangeRates: readonly ExchangeRate[],
): GlobalIouSummary {
  const currencyMap = new Map<string, CurrencyIouBalance>();
  const activePeople = new Set<string>();
  let totalOpenItems = 0;
  let owedToMeBaseMinor = 0;
  let iOweBaseMinor = 0;

  for (const item of items) {
    if (!isIouOpen(item)) continue;
    totalOpenItems += 1;
    activePeople.add(item.personId);

    const code = item.currencyCode.toUpperCase();
    const entry = currencyMap.get(code) ?? {
      currencyCode: code,
      owedToMeMinor: 0,
      iOweMinor: 0,
      netMinor: 0,
      openCount: 0,
    };
    if (item.direction === 'owed_to_me') {
      entry.owedToMeMinor += item.remainingAmountMinor;
    } else {
      entry.iOweMinor += item.remainingAmountMinor;
    }
    entry.netMinor = entry.owedToMeMinor - entry.iOweMinor;
    entry.openCount += 1;
    currencyMap.set(code, entry);

    const rate = resolveExchangeRate(code, baseCurrency, exchangeRates);
    const converted = convertMinorAmount(
      item.remainingAmountMinor,
      code,
      baseCurrency,
      rate?.rate,
    );
    if (converted !== null) {
      if (item.direction === 'owed_to_me') {
        owedToMeBaseMinor += converted;
      } else {
        iOweBaseMinor += converted;
      }
    }
  }

  return {
    byCurrency: Array.from(currencyMap.values()).sort(
      (a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor),
    ),
    totalOpenItems,
    activePeopleCount: activePeople.size,
    owedToMeBaseMinor,
    iOweBaseMinor,
    netBaseMinor: owedToMeBaseMinor - iOweBaseMinor,
  };
}

/**
 * Formats a clean, human-friendly text breakdown for WhatsApp, Messages, or clipboard.
 */
export function formatPersonShareSummary(
  person: Pick<IouPerson, 'name'>,
  items: readonly IouItem[],
): string {
  const openItems = items
    .filter((i) => isIouOpen(i))
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));

  if (openItems.length === 0) {
    return `All settled up with ${person.name}!`;
  }

  const currencyMap = new Map<string, { owedToMe: number; iOwe: number }>();
  for (const item of openItems) {
    const code = item.currencyCode.toUpperCase();
    const entry = currencyMap.get(code) ?? { owedToMe: 0, iOwe: 0 };
    if (item.direction === 'owed_to_me') entry.owedToMe += item.remainingAmountMinor;
    else entry.iOwe += item.remainingAmountMinor;
    currencyMap.set(code, entry);
  }

  const headerLines: string[] = [];
  for (const [code, totals] of currencyMap.entries()) {
    const net = totals.owedToMe - totals.iOwe;
    if (net > 0) {
      headerLines.push(`Total you owe me: ${formatMoney(net, code)}`);
    } else if (net < 0) {
      headerLines.push(`Total I owe you: ${formatMoney(Math.abs(net), code)}`);
    } else {
      headerLines.push(`Net balance in ${code}: Settled (${formatMoney(0, code)})`);
    }
  }

  const itemLines = openItems.map((item) => {
    const label = item.note?.trim() || (item.direction === 'owed_to_me' ? 'Split / Paid for you' : 'Borrowed');
    const sign = item.direction === 'owed_to_me' ? '' : '-';
    const dateLabel = formatShortDate(item.occurredAt);
    const partialSuffix =
      item.remainingAmountMinor < item.originalAmountMinor
        ? ` (remaining of ${formatMoney(item.originalAmountMinor, item.currencyCode)})`
        : '';
    return `• ${sign}${formatMoney(item.remainingAmountMinor, item.currencyCode)} — ${label} (${dateLabel})${partialSuffix}`;
  });

  return [
    `Hey ${person.name}, here's our split summary:`,
    ...headerLines,
    '',
    ...itemLines,
  ].join('\n');
}
