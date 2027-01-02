import type {
  Account,
  ExchangeRate,
  SavingsGoal,
  Transaction,
} from '@/types/domain';
import type { CreateTransactionInput } from '@/types/store';
import { generateId } from '@/utils/id';
import {
  convertMinorAmount,
  resolveExchangeRate,
  resolveTransactionAccountAmountMinor,
  resolveTransactionDestinationAmountMinor,
} from '@/utils/money';

export {
  resolveTransactionAccountAmountMinor,
  resolveTransactionDestinationAmountMinor,
};

export class LedgerValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerValidationError';
  }
}

export class DuplicateRecurringOccurrenceError extends LedgerValidationError {
  readonly recurringId: string;
  readonly occurrenceDate: string;

  constructor(recurringId: string, occurrenceDate: string) {
    super(`Recurring occurrence (${recurringId}, ${occurrenceDate}) has already been confirmed.`);
    this.name = 'DuplicateRecurringOccurrenceError';
    this.recurringId = recurringId;
    this.occurrenceDate = occurrenceDate;
  }
}

export interface BalanceDelta {
  accountId: string;
  deltaMinor: number;
}

export function assertSafeMinorInteger(value: number, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new LedgerValidationError(`${fieldName} must be a safe integer in minor units.`);
  }
  return value;
}

export function assertNonNegativeMinor(value: number, fieldName: string): number {
  assertSafeMinorInteger(value, fieldName);
  if (value < 0) {
    throw new LedgerValidationError(`${fieldName} cannot be negative.`);
  }
  return value;
}

export function assertPositiveMinor(value: number, fieldName: string): number {
  assertSafeMinorInteger(value, fieldName);
  if (value <= 0) {
    throw new LedgerValidationError(`${fieldName} must be greater than zero.`);
  }
  return value;
}

export function isIncomeClassification(tx: Pick<Transaction, 'type'>): boolean {
  return tx.type === 'income';
}

export function isExpenseClassification(tx: Pick<Transaction, 'type'>): boolean {
  return tx.type === 'expense';
}

/**
 * Computes exact integer minor-unit balance deltas for a single transaction.
 * - Soft-deleted transactions produce zero deltas.
 * - When `accounts` (or a map) is provided and `tx.currencyCode !== account.currencyCode`,
 *   the delta is converted into the account's currency minor units (never mixing raw minor units!).
 * - Income increases account balance (+accountAmountMinor).
 * - Expense decreases account balance (-accountAmountMinor). For liability accounts (credit_card, loan)
 *   where debt is stored as negative minor units, an expense makes the balance more negative.
 * - Transfer debits source (-sourceAmountMinor) and credits destination (+destAmountMinor),
 *   supporting both cross-currency transfers and credit-card repayments without double-counting expenses.
 * - Adjustment applies (adjustmentSign ?? 1) * accountAmountMinor and is never classified as income/expense.
 */
export function computeTransactionBalanceDeltas(
  tx: Pick<
    Transaction,
    | 'type'
    | 'amountMinor'
    | 'adjustmentSign'
    | 'currencyCode'
    | 'baseCurrencyCode'
    | 'exchangeRate'
    | 'convertedBaseAmountMinor'
    | 'accountId'
    | 'toAccountId'
    | 'toAmountMinor'
    | 'toCurrencyCode'
    | 'deletedAt'
  >,
  accountsOrMap?: readonly Account[] | ReadonlyMap<string, Account>,
  exchangeRates: readonly ExchangeRate[] = [],
): BalanceDelta[] {
  if (tx.deletedAt != null) {
    return [];
  }

  const rawAmount = assertNonNegativeMinor(tx.amountMinor, 'amountMinor');
  if (rawAmount === 0) {
    return [];
  }

  const findAccount = (id: string): Account | undefined => {
    if (!accountsOrMap) return undefined;
    if (accountsOrMap instanceof Map) return accountsOrMap.get(id);
    return (accountsOrMap as readonly Account[]).find((a) => a.id === id);
  };

  const sourceAccount = findAccount(tx.accountId);
  const resolvedSourceAmount = sourceAccount
    ? resolveTransactionAccountAmountMinor(tx, sourceAccount.currencyCode, exchangeRates)
    : rawAmount;

  switch (tx.type) {
    case 'income':
      if (resolvedSourceAmount == null || resolvedSourceAmount === 0) return [];
      return [{ accountId: tx.accountId, deltaMinor: resolvedSourceAmount }];

    case 'expense':
      if (resolvedSourceAmount == null || resolvedSourceAmount === 0) return [];
      return [{ accountId: tx.accountId, deltaMinor: -resolvedSourceAmount }];

    case 'transfer': {
      if (!tx.toAccountId) {
        throw new LedgerValidationError('Transfer transaction requires a destination account (toAccountId).');
      }
      if (tx.toAccountId === tx.accountId) {
        throw new LedgerValidationError('Transfer source and destination accounts must be different.');
      }
      const destAccount = findAccount(tx.toAccountId);
      const creditAmount = destAccount
        ? resolveTransactionDestinationAmountMinor(tx, destAccount.currencyCode, exchangeRates)
        : tx.toAmountMinor != null
          ? assertNonNegativeMinor(tx.toAmountMinor, 'toAmountMinor')
          : rawAmount;
      const deltas: BalanceDelta[] = [];
      if (resolvedSourceAmount != null && resolvedSourceAmount !== 0) {
        deltas.push({ accountId: tx.accountId, deltaMinor: -resolvedSourceAmount });
      }
      if (creditAmount != null && creditAmount !== 0) {
        deltas.push({ accountId: tx.toAccountId, deltaMinor: creditAmount });
      }
      return deltas;
    }

    case 'adjustment': {
      const sign = tx.adjustmentSign ?? 1;
      if (sign !== 1 && sign !== -1) {
        throw new LedgerValidationError('Adjustment sign must be 1 or -1.');
      }
      if (resolvedSourceAmount == null || resolvedSourceAmount === 0) return [];
      return [{ accountId: tx.accountId, deltaMinor: sign * resolvedSourceAmount }];
    }
  }
}

export function reverseBalanceDeltas(deltas: readonly BalanceDelta[]): BalanceDelta[] {
  return deltas.map((d) => ({
    accountId: d.accountId,
    deltaMinor: d.deltaMinor === 0 ? 0 : -d.deltaMinor,
  }));
}

export function mergeBalanceDeltas(deltas: readonly BalanceDelta[]): BalanceDelta[] {
  const totals = new Map<string, number>();
  for (const delta of deltas) {
    const prev = totals.get(delta.accountId) ?? 0;
    const next = prev + assertSafeMinorInteger(delta.deltaMinor, 'deltaMinor');
    if (!Number.isSafeInteger(next)) {
      throw new LedgerValidationError('Balance delta overflowed safe integer precision.');
    }
    totals.set(delta.accountId, next);
  }

  const merged: BalanceDelta[] = [];
  for (const [accountId, deltaMinor] of totals.entries()) {
    if (deltaMinor !== 0) {
      merged.push({ accountId, deltaMinor });
    }
  }
  return merged;
}

/**
 * Computes net atomic balance deltas when editing an existing transaction:
 * reverses the prior transaction's deltas and applies the new transaction's deltas.
 */
export function computeEditBalanceDeltas(
  previousTx: Transaction,
  nextTx: Transaction,
  accounts?: readonly Account[] | ReadonlyMap<string, Account>,
  exchangeRates: readonly ExchangeRate[] = [],
): BalanceDelta[] {
  const reversePrev = reverseBalanceDeltas(
    computeTransactionBalanceDeltas(previousTx, accounts, exchangeRates),
  );
  const applyNext = computeTransactionBalanceDeltas(nextTx, accounts, exchangeRates);
  return mergeBalanceDeltas([...reversePrev, ...applyNext]);
}

export function applyBalanceDeltasToAccounts(
  accounts: readonly Account[],
  deltas: readonly BalanceDelta[],
  nowIso = new Date().toISOString(),
): { accounts: Account[]; updatedAccountIds: string[] } {
  const merged = mergeBalanceDeltas(deltas);
  if (merged.length === 0) {
    return { accounts: [...accounts], updatedAccountIds: [] };
  }

  const deltaMap = new Map<string, number>();
  for (const item of merged) {
    deltaMap.set(item.accountId, item.deltaMinor);
  }

  const updatedAccountIds: string[] = [];
  const nextAccounts = accounts.map((acc) => {
    const delta = deltaMap.get(acc.id);
    if (delta == null || delta === 0) {
      return acc;
    }
    const nextBalance = acc.currentBalanceMinor + delta;
    if (!Number.isSafeInteger(nextBalance)) {
      throw new LedgerValidationError(`Account balance overflow for account ${acc.id}.`);
    }
    updatedAccountIds.push(acc.id);
    return {
      ...acc,
      currentBalanceMinor: nextBalance,
      updatedAt: nowIso,
      version: acc.version + 1,
    };
  });

  // Ensure every referenced account existed
  for (const accountId of deltaMap.keys()) {
    if (!updatedAccountIds.includes(accountId)) {
      throw new LedgerValidationError(`Account not found for balance update: ${accountId}`);
    }
  }

  return { accounts: nextAccounts, updatedAccountIds };
}

/**
 * Recomputes an account's exact balance from openingBalanceMinor + all non-deleted transactions.
 * Useful for integrity checks, migration verification, and full restores.
 */
export function recalculateAccountBalance(
  account: Account,
  transactions: readonly Transaction[],
  exchangeRates: readonly ExchangeRate[] = [],
): number {
  let balance = assertSafeMinorInteger(account.openingBalanceMinor, 'openingBalanceMinor');
  const accountMap = new Map<string, Account>([[account.id, account]]);
  for (const tx of transactions) {
    if (tx.deletedAt != null) continue;
    if (tx.accountId !== account.id && tx.toAccountId !== account.id) continue;
    const deltas = computeTransactionBalanceDeltas(tx, accountMap, exchangeRates);
    for (const d of deltas) {
      if (d.accountId === account.id) {
        balance += d.deltaMinor;
      }
    }
  }
  return assertSafeMinorInteger(balance, 'recalculatedBalance');
}

export function recalculateAllAccountBalances(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  exchangeRates: readonly ExchangeRate[] = [],
): Account[] {
  const accountMap = new Map<string, Account>();
  for (const acc of accounts) {
    accountMap.set(acc.id, acc);
  }
  const deltaByAccount = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.deletedAt != null) continue;
    const deltas = computeTransactionBalanceDeltas(tx, accountMap, exchangeRates);
    for (const d of deltas) {
      deltaByAccount.set(d.accountId, (deltaByAccount.get(d.accountId) ?? 0) + d.deltaMinor);
    }
  }

  return accounts.map((acc) => ({
    ...acc,
    currentBalanceMinor: acc.openingBalanceMinor + (deltaByAccount.get(acc.id) ?? 0),
  }));
}

/**
 * Resolves historical exchange rate & converted base amount at transaction time.
 * Never fabricates or hardcodes a rate when missing: returns nulls instead.
 */
export function resolveHistoricalConversion(params: {
  amountMinor: number;
  currencyCode: string;
  baseCurrencyCode: string;
  explicitExchangeRate?: number | null;
  exchangeRates: readonly ExchangeRate[];
}): { exchangeRate: number | null; convertedBaseAmountMinor: number | null } {
  const from = params.currencyCode.toUpperCase();
  const base = params.baseCurrencyCode.toUpperCase();
  const amount = assertNonNegativeMinor(params.amountMinor, 'amountMinor');

  if (from === base) {
    return {
      exchangeRate: 1,
      convertedBaseAmountMinor: amount,
    };
  }

  if (
    params.explicitExchangeRate != null &&
    Number.isFinite(params.explicitExchangeRate) &&
    params.explicitExchangeRate > 0
  ) {
    const converted = convertMinorAmount(amount, from, base, params.explicitExchangeRate);
    return {
      exchangeRate: params.explicitExchangeRate,
      convertedBaseAmountMinor: converted,
    };
  }

  const resolved = resolveExchangeRate(from, base, params.exchangeRates);
  if (!resolved || !Number.isFinite(resolved.rate) || resolved.rate <= 0) {
    return {
      exchangeRate: null,
      convertedBaseAmountMinor: null,
    };
  }

  return {
    exchangeRate: resolved.rate,
    convertedBaseAmountMinor: convertMinorAmount(amount, from, base, resolved.rate),
  };
}

export function validateTransactionInput(
  input: CreateTransactionInput,
  accounts: readonly Account[],
): { sourceAccount: Account; destAccount: Account | null } {
  assertPositiveMinor(input.amountMinor, 'amountMinor');

  const sourceAccount = accounts.find((a) => a.id === input.accountId && a.deletedAt == null);
  if (!sourceAccount) {
    throw new LedgerValidationError(`Source account not found: ${input.accountId}`);
  }

  let destAccount: Account | null = null;
  if (input.type === 'transfer') {
    if (!input.toAccountId) {
      throw new LedgerValidationError('Transfer requires a destination account.');
    }
    if (input.toAccountId === input.accountId) {
      throw new LedgerValidationError('Cannot transfer to the same account.');
    }
    destAccount = accounts.find((a) => a.id === input.toAccountId && a.deletedAt == null) ?? null;
    if (!destAccount) {
      throw new LedgerValidationError(`Destination account not found: ${input.toAccountId}`);
    }
    if (input.toAmountMinor != null) {
      assertPositiveMinor(input.toAmountMinor, 'toAmountMinor');
    }
  }

  if (input.type === 'adjustment') {
    const sign = input.adjustmentSign ?? 1;
    if (sign !== 1 && sign !== -1) {
      throw new LedgerValidationError('Adjustment sign must be 1 or -1.');
    }
  }

  if (input.exchangeRate != null) {
    if (!Number.isFinite(input.exchangeRate) || input.exchangeRate <= 0) {
      throw new LedgerValidationError('Exchange rate must be a positive number.');
    }
  }

  return { sourceAccount, destAccount };
}

export function assertUniqueRecurringOccurrence(
  recurringId: string | null | undefined,
  recurringOccurrenceDate: string | null | undefined,
  existingTransactions: readonly Transaction[],
  ignoreTransactionId?: string,
): void {
  if (!recurringId || !recurringOccurrenceDate) return;
  const duplicate = existingTransactions.find(
    (tx) =>
      tx.deletedAt == null &&
      tx.id !== ignoreTransactionId &&
      tx.recurringId === recurringId &&
      tx.recurringOccurrenceDate === recurringOccurrenceDate,
  );
  if (duplicate) {
    throw new DuplicateRecurringOccurrenceError(recurringId, recurringOccurrenceDate);
  }
}

export function buildTransactionRecord(params: {
  id?: string;
  input: CreateTransactionInput;
  accounts: readonly Account[];
  baseCurrency: string;
  exchangeRates: readonly ExchangeRate[];
  existingTransactions?: readonly Transaction[];
  nowIso?: string;
}): { transaction: Transaction; deltas: BalanceDelta[] } {
  const { input, accounts, baseCurrency, exchangeRates, existingTransactions = [] } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const { sourceAccount, destAccount } = validateTransactionInput(input, accounts);
  assertUniqueRecurringOccurrence(
    input.recurringId,
    input.recurringOccurrenceDate,
    existingTransactions,
  );

  const currencyCode = (input.currencyCode || sourceAccount.currencyCode).toUpperCase();
  const baseCurrencyCode = baseCurrency.toUpperCase();

  const conversion = resolveHistoricalConversion({
    amountMinor: input.amountMinor,
    currencyCode,
    baseCurrencyCode,
    explicitExchangeRate: input.exchangeRate,
    exchangeRates,
  });

  let toAmountMinor: number | null = null;
  let toCurrencyCode: string | null = null;

  if (input.type === 'transfer' && destAccount) {
    const destCurrency = destAccount.currencyCode.toUpperCase();
    toCurrencyCode = destCurrency;
    const inputToCur = (input.toCurrencyCode || destCurrency).toUpperCase();
    if (input.toAmountMinor != null) {
      const parsedTo = assertPositiveMinor(input.toAmountMinor, 'toAmountMinor');
      if (inputToCur === destCurrency) {
        toAmountMinor = parsedTo;
      } else {
        const fx = resolveExchangeRate(inputToCur, destCurrency, exchangeRates);
        const convertedDest = fx
          ? convertMinorAmount(parsedTo, inputToCur, destCurrency, fx.rate)
          : null;
        if (convertedDest == null || convertedDest <= 0) {
          throw new LedgerValidationError(
            `Cross-currency transfer to ${destCurrency} requires a destination amount in ${destCurrency} or a stored exchange rate.`,
          );
        }
        toAmountMinor = convertedDest;
      }
    } else if (destCurrency === currencyCode) {
      toAmountMinor = input.amountMinor;
    } else {
      const fx = resolveExchangeRate(currencyCode, destCurrency, exchangeRates);
      const convertedDest = fx
        ? convertMinorAmount(input.amountMinor, currencyCode, destCurrency, fx.rate)
        : null;
      if (convertedDest == null || convertedDest <= 0) {
        throw new LedgerValidationError(
          `Cross-currency transfer from ${currencyCode} to ${destCurrency} requires an explicit destination amount or stored exchange rate.`,
        );
      }
      toAmountMinor = convertedDest;
    }
  }

  const transaction: Transaction = {
    id: params.id ?? generateId(),
    type: input.type,
    amountMinor: input.amountMinor,
    adjustmentSign: input.type === 'adjustment' ? (input.adjustmentSign ?? 1) : null,
    currencyCode,
    baseCurrencyCode,
    exchangeRate: conversion.exchangeRate,
    convertedBaseAmountMinor: conversion.convertedBaseAmountMinor,
    accountId: sourceAccount.id,
    toAccountId: input.type === 'transfer' && destAccount ? destAccount.id : null,
    toAmountMinor,
    toCurrencyCode,
    categoryId:
      input.type === 'transfer' || input.type === 'adjustment'
        ? null
        : (input.categoryId ?? null),
    subcategoryId:
      input.type === 'transfer' || input.type === 'adjustment'
        ? null
        : (input.subcategoryId ?? null),
    merchant: input.merchant.trim() || (input.type === 'transfer' ? 'Transfer' : input.type === 'adjustment' ? 'Balance Adjustment' : 'Transaction'),
    notes: input.notes?.trim() ? input.notes.trim() : null,
    tags: Array.from(new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean))),
    occurredAt: input.occurredAt ?? nowIso,
    recurringId: input.recurringId ?? null,
    recurringOccurrenceDate: input.recurringOccurrenceDate ?? null,
    savingsGoalId: input.savingsGoalId ?? null,
    vehicleId: input.vehicleId ?? null,
    vehicleExpenseKind: input.vehicleExpenseKind ?? null,
    fuelLiters: input.fuelLiters ?? null,
    fuelPricePerLiterMinor: input.fuelPricePerLiterMinor ?? null,
    odometerKm: input.odometerKm ?? null,
    isFullTank: input.isFullTank ?? null,
    isExcludedFromReports: input.isExcludedFromReports ?? input.type === 'adjustment',
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
    deletedAt: null,
  };

  // Validate cross-currency source account conversion so we NEVER mix raw minor units across currencies.
  if (currencyCode !== sourceAccount.currencyCode.toUpperCase()) {
    const convertedForSource = resolveTransactionAccountAmountMinor(
      transaction,
      sourceAccount.currencyCode,
      exchangeRates,
    );
    if (convertedForSource == null) {
      throw new LedgerValidationError(
        `Transaction in ${currencyCode} on ${sourceAccount.currencyCode.toUpperCase()} account "${sourceAccount.name}" requires an exchange rate from ${currencyCode} to ${sourceAccount.currencyCode.toUpperCase()}.`,
      );
    }
  }

  const deltas = computeTransactionBalanceDeltas(transaction, accounts, exchangeRates);
  return { transaction, deltas };
}

export function buildUpdatedTransactionRecord(params: {
  existing: Transaction;
  patch: Partial<CreateTransactionInput>;
  accounts: readonly Account[];
  baseCurrency: string;
  exchangeRates: readonly ExchangeRate[];
  existingTransactions?: readonly Transaction[];
  nowIso?: string;
}): { transaction: Transaction; deltas: BalanceDelta[] } {
  const { existing, patch, accounts, exchangeRates, existingTransactions = [] } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const mergedType = patch.type ?? existing.type;
  const mergedCurrency = (patch.currencyCode ?? existing.currencyCode).toUpperCase();
  const mergedAmount = patch.amountMinor ?? existing.amountMinor;
  const mergedAccountId = patch.accountId ?? existing.accountId;
  const mergedToAccountId =
    mergedType === 'transfer'
      ? (patch.toAccountId !== undefined ? patch.toAccountId : existing.toAccountId)
      : null;

  // Preserve historical exchange rate unless currency changed or caller explicitly provided a new rate
  const currencyChanged = mergedCurrency !== existing.currencyCode.toUpperCase();
  const explicitRate =
    patch.exchangeRate !== undefined
      ? patch.exchangeRate
      : currencyChanged
        ? undefined
        : existing.exchangeRate;

  const destAccountChanged =
    mergedType === 'transfer' &&
    mergedToAccountId !== existing.toAccountId;
  const amountChanged = mergedAmount !== existing.amountMinor;
  const nextDestAccount =
    mergedType === 'transfer' && mergedToAccountId
      ? accounts.find((a) => a.id === mergedToAccountId && a.deletedAt == null) ?? null
      : null;

  const resolvedTransferToCurrency =
    mergedType === 'transfer'
      ? (patch.toCurrencyCode !== undefined
          ? patch.toCurrencyCode
          : destAccountChanged && nextDestAccount
            ? nextDestAccount.currencyCode
            : existing.toCurrencyCode)
      : null;

  const resolvedTransferToAmount =
    mergedType === 'transfer'
      ? (patch.toAmountMinor !== undefined
          ? patch.toAmountMinor
          : destAccountChanged || currencyChanged || amountChanged
            ? (resolvedTransferToCurrency?.toUpperCase() === mergedCurrency
                ? mergedAmount
                : null)
            : existing.toAmountMinor)
      : null;

  const mergedInput: CreateTransactionInput = {
    type: mergedType,
    amountMinor: mergedAmount,
    adjustmentSign:
      mergedType === 'adjustment'
        ? (patch.adjustmentSign !== undefined ? patch.adjustmentSign : existing.adjustmentSign ?? 1)
        : null,
    currencyCode: mergedCurrency,
    exchangeRate: explicitRate,
    accountId: mergedAccountId,
    toAccountId: mergedToAccountId,
    toAmountMinor: resolvedTransferToAmount,
    toCurrencyCode: resolvedTransferToCurrency,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : existing.categoryId,
    subcategoryId: patch.subcategoryId !== undefined ? patch.subcategoryId : existing.subcategoryId,
    merchant: patch.merchant !== undefined ? patch.merchant : existing.merchant,
    notes: patch.notes !== undefined ? patch.notes : existing.notes,
    tags: patch.tags !== undefined ? patch.tags : existing.tags,
    occurredAt: patch.occurredAt !== undefined ? patch.occurredAt : existing.occurredAt,
    recurringId: patch.recurringId !== undefined ? patch.recurringId : existing.recurringId,
    recurringOccurrenceDate:
      patch.recurringOccurrenceDate !== undefined
        ? patch.recurringOccurrenceDate
        : existing.recurringOccurrenceDate,
    savingsGoalId: patch.savingsGoalId !== undefined ? patch.savingsGoalId : existing.savingsGoalId,
    vehicleId: patch.vehicleId !== undefined ? patch.vehicleId : existing.vehicleId,
    vehicleExpenseKind:
      patch.vehicleExpenseKind !== undefined ? patch.vehicleExpenseKind : existing.vehicleExpenseKind,
    fuelLiters: patch.fuelLiters !== undefined ? patch.fuelLiters : existing.fuelLiters,
    fuelPricePerLiterMinor:
      patch.fuelPricePerLiterMinor !== undefined
        ? patch.fuelPricePerLiterMinor
        : existing.fuelPricePerLiterMinor,
    odometerKm: patch.odometerKm !== undefined ? patch.odometerKm : existing.odometerKm,
    isFullTank: patch.isFullTank !== undefined ? patch.isFullTank : existing.isFullTank,
    isExcludedFromReports:
      patch.isExcludedFromReports !== undefined
        ? patch.isExcludedFromReports
        : existing.isExcludedFromReports,
  };

  assertUniqueRecurringOccurrence(
    mergedInput.recurringId,
    mergedInput.recurringOccurrenceDate,
    existingTransactions,
    existing.id,
  );

  // Preserve original baseCurrencyCode on historical transaction so historical conversion remains consistent
  const built = buildTransactionRecord({
    id: existing.id,
    input: mergedInput,
    accounts,
    baseCurrency: existing.baseCurrencyCode || params.baseCurrency,
    exchangeRates,
    existingTransactions: existingTransactions.filter((t) => t.id !== existing.id),
    nowIso,
  });

  const updated: Transaction = {
    ...built.transaction,
    createdAt: existing.createdAt,
    updatedAt: nowIso,
    version: existing.version + 1,
    deletedAt: existing.deletedAt,
  };

  const deltas = computeEditBalanceDeltas(existing, updated, accounts, exchangeRates);
  return { transaction: updated, deltas };
}

export function buildSoftDeletedTransaction(
  existing: Transaction,
  nowIso = new Date().toISOString(),
  accounts?: readonly Account[],
  exchangeRates: readonly ExchangeRate[] = [],
): { transaction: Transaction; deltas: BalanceDelta[] } {
  if (existing.deletedAt != null) {
    return { transaction: existing, deltas: [] };
  }
  const deleted: Transaction = {
    ...existing,
    deletedAt: nowIso,
    updatedAt: nowIso,
    version: existing.version + 1,
  };
  const deltas = computeEditBalanceDeltas(existing, deleted, accounts, exchangeRates);
  return { transaction: deleted, deltas };
}

export function buildRestoredTransaction(
  existing: Transaction,
  existingTransactions: readonly Transaction[] = [],
  nowIso = new Date().toISOString(),
  accounts?: readonly Account[],
  exchangeRates: readonly ExchangeRate[] = [],
): { transaction: Transaction; deltas: BalanceDelta[] } {
  if (existing.deletedAt == null) {
    return { transaction: existing, deltas: [] };
  }
  assertUniqueRecurringOccurrence(
    existing.recurringId,
    existing.recurringOccurrenceDate,
    existingTransactions,
    existing.id,
  );
  const restored: Transaction = {
    ...existing,
    deletedAt: null,
    updatedAt: nowIso,
    version: existing.version + 1,
  };
  const deltas = computeEditBalanceDeltas(existing, restored, accounts, exchangeRates);
  return { transaction: restored, deltas };
}

export function buildReconciliationInput(
  account: Account,
  targetBalanceMinor: number,
  note?: string,
): CreateTransactionInput | null {
  assertSafeMinorInteger(targetBalanceMinor, 'targetBalanceMinor');
  const diff = targetBalanceMinor - account.currentBalanceMinor;
  if (diff === 0) return null;

  return {
    type: 'adjustment',
    amountMinor: Math.abs(diff),
    adjustmentSign: diff > 0 ? 1 : -1,
    currencyCode: account.currencyCode,
    accountId: account.id,
    merchant: 'Balance Adjustment',
    notes: note?.trim() ? note.trim() : 'Manual balance reconciliation',
    isExcludedFromReports: true,
  };
}

/**
 * Applies a savings goal contribution (+amountMinor) or withdrawal (-amountMinor) cleanly
 * to `savings_goals.currentAmountMinor` without double-counting as an expense or fabricating money.
 */
export function applyGoalContributionToGoal(
  goal: SavingsGoal,
  amountMinor: number,
  nowIso = new Date().toISOString(),
): SavingsGoal {
  assertSafeMinorInteger(amountMinor, 'amountMinor');
  if (amountMinor === 0) {
    throw new LedgerValidationError('Goal contribution amount must be non-zero.');
  }
  const nextAmount = goal.currentAmountMinor + amountMinor;
  if (nextAmount < 0) {
    throw new LedgerValidationError('Withdrawal exceeds current savings goal balance.');
  }
  return {
    ...goal,
    currentAmountMinor: nextAmount,
    isCompleted: nextAmount >= goal.targetAmountMinor,
    updatedAt: nowIso,
    version: goal.version + 1,
  };
}
