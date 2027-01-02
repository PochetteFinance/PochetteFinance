import type { Account, Category, Transaction } from '@/types/domain';
import { createEmptySnapshot, type DatabaseSnapshot } from './database';
import { recalculateAllAccountBalances } from './ledger';

type Row = Record<string, unknown>;

function required(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing Wallet identifier or name.');
  return value.trim();
}

function date(value: unknown) {
  const parsed = new Date(required(value));
  if (!Number.isFinite(parsed.getTime())) throw new Error('Invalid Wallet date.');
  return parsed.toISOString();
}

function rows(file: Row, key: string): Row[] {
  const list = file[key];
  const summary = file.summary as Row;
  if (!Array.isArray(list) || list.length !== summary?.[key]) {
    throw new Error('Incomplete Wallet export. Check the ' + key + ' count.');
  }
  const ids = new Set<string>();
  for (const row of list) {
    const id = required(row?.id);
    if (ids.has(id)) throw new Error('Duplicate Wallet ID in ' + key + '.');
    ids.add(id);
  }
  return list;
}

function metadata(row: Row) {
  return {
    id: 'wallet_' + required(row.id),
    createdAt: date(row.reservedCreatedAt),
    updatedAt: date(row.reservedUpdatedAt),
    version: 1, deletedAt: null,
  };
}

function cents(value: unknown, decimal: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) ||
      Math.round(Number(decimal) * 100) !== value) throw new Error('Invalid Wallet amount.');
  return value;
}

export function readWallet(file: Row, existing?: DatabaseSnapshot) {
  const currencies = rows(file, 'currencies');
  if (file.schemaVersion !== 1 || currencies.length === 0) {
    throw new Error('Choose a Wallet v1 JSON export.');
  }
  const currencyCodeById = new Map<string, string>();
  for (const c of currencies) {
    const id = required(c.id);
    const code = required(c.code).toUpperCase();
    currencyCodeById.set(id, code);
  }
  const snapshot = createEmptySnapshot(existing?.settings);
  const warnings: string[] = [];
  const accounts = rows(file, 'accounts').map((row, index): Account => {
    const code = currencyCodeById.get(required(row.currencyId));
    if (!code) throw new Error('Unknown Wallet account currency.');
    const openingBalanceMinor = cents(row.initAmount, row.decimalInitAmount);
    const cash = row.accountType === 1;
    return {
      ...metadata(row), name: required(row.name), type: cash ? 'cash' : 'other',
      currencyCode: code, openingBalanceMinor, currentBalanceMinor: openingBalanceMinor,
      creditLimitMinor: null, icon: cash ? 'banknote' : 'wallet',
      cardStyle: cash ? 'graphite' : 'slate',
      includeInNetWorth: !row.excludeFromStats, isArchived: row.archived === true,
      sortOrder: typeof row.position === 'number' ? row.position : index, notes: null,
    };
  });
  const records = rows(file, 'transactions');
  const transfers = new Map<string, Row[]>();
  const incomeIds = new Set<string>();
  const expenseIds = new Set<string>();
  for (const row of records) {
    const expectedCode = currencyCodeById.get(required(row.currencyId));
    const rowCode = typeof row.currencyCode === 'string' ? row.currencyCode.trim().toUpperCase() : expectedCode;
    if (!expectedCode || rowCode !== expectedCode || row.recordState !== 1 ||
        (row.type !== 0 && row.type !== 1) || cents(row.amount, row.decimalAmount) <= 0 ||
        !accounts.some(a => a.id === 'wallet_' + required(row.accountId))) {
      throw new Error('Unsupported Wallet transaction or missing account.');
    }
    if (row.transferId != null) {
      const key = required(row.transferId);
      const group = transfers.get(key) ?? [];
      group.push(row);
      transfers.set(key, group);
    } else {
      (row.type === 0 ? incomeIds : expenseIds).add(required(row.categoryId));
    }
  }
  const mixedCategoryIds = new Set<string>();
  const categoriesOut: Category[] = [];
  rows(file, 'categories').forEach((row, index) => {
    const id = required(row.id);
    const isMixed = incomeIds.has(id) && expenseIds.has(id);
    const color =
      typeof row.color === 'string' && /^#[a-f0-9]{6}$/i.test(row.color) ? row.color : '#64748B';
    const name = required(row.name);
    if (isMixed) {
      mixedCategoryIds.add(id);
      categoriesOut.push({
        ...metadata(row),
        name,
        kind: 'expense',
        color,
        icon: 'tag',
        sortOrder: index,
        parentId: null,
        isSystem: false,
        isArchived: false,
      });
      categoriesOut.push({
        ...metadata(row),
        id: 'wallet_' + id + '_inc',
        name,
        kind: 'income',
        color,
        icon: 'banknote',
        sortOrder: index,
        parentId: null,
        isSystem: false,
        isArchived: false,
      });
      return;
    }
    const income =
      incomeIds.has(id) || (!expenseIds.has(id) && Math.floor(Number(row.envelopeId) / 1000) === 10);
    categoriesOut.push({
      ...metadata(row),
      name,
      kind: income ? 'income' : 'expense',
      color,
      icon: income ? 'banknote' : 'tag',
      sortOrder: index,
      parentId: null,
      isSystem: false,
      isArchived: false,
    });
  });
  snapshot.categories = categoriesOut;
  if (mixedCategoryIds.size > 0) {
    warnings.push(
      `${mixedCategoryIds.size} category(ies) used for both income and expenses were split into matching income & expense categories.`,
    );
  }
  const labels = new Map<string, string>();
  if (Array.isArray(file.additionalDocuments)) {
    for (const doc of file.additionalDocuments) {
      if (doc?.reservedModelType === 'HashTag') labels.set(required(doc.id), required(doc.name));
    }
    warnings.push('Wallet budgets, scheduled orders, notifications and app preferences are excluded.');
  }
  let paired = 0;
  let unmatched = 0;
  for (const row of records) {
    const group = row.transferId == null ? undefined : transfers.get(required(row.transferId));
    const incoming = group?.find(r => r.type === 0);
    const outgoing = group?.find(r => r.type === 1);
    let type: Transaction['type'] = row.type === 0 ? 'income' : 'expense';
    if (group?.length === 1) {
      type = 'adjustment';
      unmatched++;
    } else if (group) {
      if (group.length !== 2 || !incoming || !outgoing ||
          incoming.accountId === outgoing.accountId) throw new Error('Ambiguous Wallet transfer pair.');
      const outCode = currencyCodeById.get(required(outgoing.currencyId))!;
      const inCode = currencyCodeById.get(required(incoming.currencyId))!;
      if (outCode === inCode && incoming.amount !== outgoing.amount) {
        throw new Error('Ambiguous Wallet transfer pair.');
      }
      if (row === incoming) continue;
      type = 'transfer';
      paired++;
    }
    const rawCategoryId = group ? null : required(row.categoryId);
    const categoryId = rawCategoryId
      ? mixedCategoryIds.has(rawCategoryId) && type === 'income'
        ? 'wallet_' + rawCategoryId + '_inc'
        : 'wallet_' + rawCategoryId
      : null;
    if (categoryId && !snapshot.categories.some(c => c.id === categoryId)) {
      throw new Error('Wallet transaction references a missing category.');
    }
    const txCurrencyCode = currencyCodeById.get(required(row.currencyId))!;
    const amountMinor = cents(row.amount, row.decimalAmount);
    const inAmountMinor = incoming ? cents(incoming.amount, incoming.decimalAmount) : amountMinor;
    const inCurrencyCode = incoming ? currencyCodeById.get(required(incoming.currencyId))! : txCurrencyCode;
    const baseCurrencyCode = snapshot.settings.baseCurrency.toUpperCase();
    const sameCurrency = baseCurrencyCode === txCurrencyCode;
    const tags = Array.isArray(row.labels) ? row.labels.map(id => labels.get(id) ?? required(id)) : [];
    snapshot.transactions.push({
      ...metadata(row), type, amountMinor, currencyCode: txCurrencyCode, baseCurrencyCode,
      adjustmentSign: type === 'adjustment' ? (row.type === 0 ? 1 : -1) : null,
      exchangeRate: sameCurrency ? 1 : null, convertedBaseAmountMinor: sameCurrency ? amountMinor : null,
      accountId: 'wallet_' + required(row.accountId),
      toAccountId: type === 'transfer' ? 'wallet_' + required(incoming?.accountId) : null,
      toAmountMinor: type === 'transfer' ? inAmountMinor : null,
      toCurrencyCode: type === 'transfer' ? inCurrencyCode : null,
      categoryId, subcategoryId: null, occurredAt: date(row.recordDate),
      merchant: type === 'adjustment' ? 'Unmatched Wallet transfer' :
        typeof row.payee === 'string' && row.payee.trim() ? row.payee :
        type === 'transfer' ? 'Transfer' : required(row.categoryName),
      notes: typeof row.note === 'string' ? row.note : null, tags,
      recurringId: null, recurringOccurrenceDate: null, savingsGoalId: null, vehicleId: null,
      vehicleExpenseKind: null, fuelLiters: null, fuelPricePerLiterMinor: null, odometerKm: null,
      isFullTank: null, isExcludedFromReports: type === 'adjustment',
    });
  }
  warnings.unshift(`${records.length} rows include ${paired} paired transfers. Each pair counts once.`);
  if (unmatched) warnings.push(`${unmatched} unmatched transfer(s) will be recorded as balance adjustments, excluded from spending.`);
  snapshot.accounts = recalculateAllAccountBalances(
    accounts,
    snapshot.transactions,
    snapshot.exchangeRates,
  );
  if (snapshot.accounts.some(account => !Number.isSafeInteger(account.currentBalanceMinor))) {
    throw new Error('Wallet account balance exceeds the supported range.');
  }
  return { snapshot, warnings };
}
