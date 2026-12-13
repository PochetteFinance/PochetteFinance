import type { Account, ExchangeRate, SavingsGoal } from '@/types/domain';
import { convertMinorAmount, resolveExchangeRate } from '@/utils/money';

/**
 * Resolves a linked account's non-negative balance in the goal's currency.
 * Returns null if the account is not found or if a required FX rate is missing.
 */
export function resolveLinkedAccountBalanceMinor(
  linkedAccountId: string | null | undefined,
  goalCurrencyCode: string,
  accounts: readonly Account[],
  exchangeRates: readonly ExchangeRate[],
): number | null {
  if (!linkedAccountId) return null;
  const account = accounts.find((a) => !a.deletedAt && a.id === linkedAccountId);
  if (!account) return null;

  const balanceMinor = Math.max(0, account.currentBalanceMinor);
  const from = account.currencyCode.toUpperCase();
  const to = goalCurrencyCode.toUpperCase();
  if (from === to) return balanceMinor;

  const rate = resolveExchangeRate(from, to, exchangeRates);
  return convertMinorAmount(balanceMinor, from, to, rate?.rate);
}

/**
 * Returns the live saved amount for a SavingsGoal.
 * When linked to an account, progress tracks the linked account's real balance
 * rather than starting from 0.
 */
export function getGoalCurrentMinor(
  goal: SavingsGoal,
  accounts: readonly Account[],
  exchangeRates: readonly ExchangeRate[],
): number {
  const linkedMinor = resolveLinkedAccountBalanceMinor(
    goal.linkedAccountId,
    goal.currencyCode,
    accounts,
    exchangeRates,
  );
  return linkedMinor !== null ? linkedMinor : goal.currentAmountMinor;
}

export function isGoalCompleted(goal: SavingsGoal, currentMinor: number): boolean {
  return goal.targetAmountMinor > 0 && currentMinor >= goal.targetAmountMinor;
}
