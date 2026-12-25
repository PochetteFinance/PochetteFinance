import type { Account, Budget, DateRange, ExchangeRate, Transaction } from '@/types/domain';
import type { Workspace, WorkspaceMember } from '@/types/workspaces';
import { computeBudgetStatuses, getTransactionBaseAmountMinor } from '@/services/analytics/engine';
import { convertMinorAmount, resolveExchangeRate } from '@/utils/money';

export interface MemberContributionSummary {
  userId: string;
  displayName: string;
  expenseMinor: number;
  incomeMinor: number;
  transactionCount: number;
  expenseSharePct: number;
}

export interface SharedIntelligenceAlert {
  id: string;
  severity: 'info' | 'warning' | 'positive';
  title: string;
  body: string;
  metricLabel?: string;
}

export interface SharedWorkspaceAnalytics {
  totalSharedExpenseMinor: number;
  totalSharedIncomeMinor: number;
  memberContributions: MemberContributionSummary[];
  projectedMonthlyExpenseMinor: number;
  /** Pro deterministic shared intelligence alerts (never exposes personal data) */
  intelligenceAlerts: SharedIntelligenceAlert[];
}

export interface CombinedNetWorthBreakdown {
  personalNetWorthMinor: number;
  sharedWorkspaces: {
    workspaceId: string;
    workspaceName: string;
    sharedBalanceMinor: number;
    currencyCode: string;
    memberCount: number;
  }[];
  /**
   * IMPORTANT: Personal net worth NEVER automatically adds full shared workspace
   * balances — they are always presented separately to avoid double-counting.
   */
  totalSharedBalancesMinor: number;
}

export function computeSharedWorkspaceAnalytics(params: {
  transactions: readonly Transaction[];
  budgets: readonly Budget[];
  members: readonly WorkspaceMember[];
  exchangeRates: readonly ExchangeRate[];
  baseCurrency: string;
  range: DateRange;
  now?: Date;
}): SharedWorkspaceAnalytics {
  const { transactions, budgets, members, exchangeRates, baseCurrency, range, now = new Date() } = params;
  const startMs = new Date(range.startIso).getTime();
  const endMs = new Date(range.endIso).getTime();

  const byMember = new Map<string, MemberContributionSummary>();
  for (const m of members) {
    if (!m.removedAt) {
      byMember.set(m.userId, {
        userId: m.userId,
        displayName: m.displayName,
        expenseMinor: 0,
        incomeMinor: 0,
        transactionCount: 0,
        expenseSharePct: 0,
      });
    }
  }

  let totalSharedExpenseMinor = 0;
  let totalSharedIncomeMinor = 0;

  for (const tx of transactions) {
    if (tx.deletedAt || tx.isExcludedFromReports) continue;
    if (tx.type !== 'expense' && tx.type !== 'income') continue;
    const ts = new Date(tx.occurredAt).getTime();
    if (ts < startMs || ts > endMs) continue;

    const baseAmt = getTransactionBaseAmountMinor(tx, baseCurrency);
    if (baseAmt === null) continue;

    const uid = tx.createdByUserId ?? 'unknown';
    const name = tx.createdByName?.trim() || byMember.get(uid)?.displayName || 'Member';
    let entry = byMember.get(uid);
    if (!entry) {
      entry = {
        userId: uid,
        displayName: name,
        expenseMinor: 0,
        incomeMinor: 0,
        transactionCount: 0,
        expenseSharePct: 0,
      };
      byMember.set(uid, entry);
    }

    if (tx.type === 'expense') {
      totalSharedExpenseMinor += baseAmt;
      entry.expenseMinor += baseAmt;
    } else {
      totalSharedIncomeMinor += baseAmt;
      entry.incomeMinor += baseAmt;
    }
    entry.transactionCount += 1;
  }

  const memberContributions = Array.from(byMember.values())
    .map((m) => ({
      ...m,
      expenseSharePct: totalSharedExpenseMinor > 0 ? (m.expenseMinor / totalSharedExpenseMinor) * 100 : 0,
    }))
    .sort((a, b) => b.expenseMinor - a.expenseMinor);

  // Deterministic projected monthly spend based on current period elapsed pace
  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
  const clampedNow = Math.min(Math.max(now.getTime(), startMs), endMs);
  const elapsedDays = Math.max(1, Math.round((clampedNow - startMs) / 86_400_000) + 1);
  const projectedMonthlyExpenseMinor =
    totalSharedExpenseMinor > 0
      ? Math.round((totalSharedExpenseMinor / elapsedDays) * totalDays)
      : 0;

  const intelligenceAlerts: SharedIntelligenceAlert[] = [];

  if (projectedMonthlyExpenseMinor > 0 && elapsedDays >= 3) {
    intelligenceAlerts.push({
      id: 'shared_pace_projection',
      severity: 'info',
      title: 'Shared pace forecast',
      body: `Based on ${elapsedDays} days in this period, shared spending is pacing toward this total by period end.`,
      metricLabel: `${Math.round((elapsedDays / totalDays) * 100)}% of period`,
    });
  }

  const budgetStatuses = computeBudgetStatuses({
    budgets,
    transactions,
    exchangeRates,
    baseCurrency,
    range,
    now,
  });

  for (const bs of budgetStatuses) {
    if (bs.health === 'exceeded') {
      intelligenceAlerts.push({
        id: `shared_budget_over_${bs.budgetId}`,
        severity: 'warning',
        title: `${bs.name} exceeded`,
        body: `Shared spending in ${bs.name} reached ${Math.round(bs.utilizationPct)}% of its limit.`,
        metricLabel: `${Math.round(bs.utilizationPct)}%`,
      });
    } else if (bs.health === 'approaching') {
      intelligenceAlerts.push({
        id: `shared_budget_near_${bs.budgetId}`,
        severity: 'warning',
        title: `${bs.name} nearing limit`,
        body: `${Math.round(bs.utilizationPct)}% used with ${bs.daysRemaining} ${bs.daysRemaining === 1 ? 'day' : 'days'} left.`,
        metricLabel: `${Math.round(bs.utilizationPct)}%`,
      });
    }
  }

  // Flag contribution imbalance only as neutral insight when >= 2 active contributors
  const activeSpenders = memberContributions.filter((m) => m.expenseMinor > 0);
  if (activeSpenders.length >= 2 && activeSpenders[0].expenseSharePct >= 75) {
    intelligenceAlerts.push({
      id: 'shared_contribution_balance',
      severity: 'info',
      title: `${activeSpenders[0].displayName} covered ${Math.round(activeSpenders[0].expenseSharePct)}% of shared spend`,
      body: 'Review Balances & Splits to settle up if these expenses are meant to be shared.',
      metricLabel: `${Math.round(activeSpenders[0].expenseSharePct)}%`,
    });
  }

  return {
    totalSharedExpenseMinor,
    totalSharedIncomeMinor,
    memberContributions,
    projectedMonthlyExpenseMinor,
    intelligenceAlerts,
  };
}

/**
 * Computes a clean separation between Personal Net Worth and Shared Workspace
 * balances so shared money is NEVER double-counted into personal net worth.
 */
export function computeCombinedNetWorthSeparation(params: {
  personalAccounts: readonly Account[];
  sharedWorkspaces: readonly { workspace: Workspace; accounts: readonly Account[] }[];
  baseCurrency: string;
  exchangeRates: readonly ExchangeRate[];
}): CombinedNetWorthBreakdown {
  const { personalAccounts, sharedWorkspaces, baseCurrency, exchangeRates } = params;

  const sumAccountsInBase = (accs: readonly Account[]) => {
    let total = 0;
    for (const acc of accs) {
      if (acc.deletedAt || acc.isArchived || !acc.includeInNetWorth) continue;
      if (acc.currencyCode.toUpperCase() === baseCurrency.toUpperCase()) {
        total += acc.currentBalanceMinor;
      } else {
        const rate = resolveExchangeRate(acc.currencyCode, baseCurrency, exchangeRates)?.rate ?? null;
        const conv = convertMinorAmount(acc.currentBalanceMinor, acc.currencyCode, baseCurrency, rate);
        if (conv !== null) total += conv;
      }
    }
    return total;
  };

  const personalNetWorthMinor = sumAccountsInBase(personalAccounts);
  const sharedSummaries = sharedWorkspaces
    .filter((entry) => !entry.workspace.isPersonal && !entry.workspace.deletedAt)
    .map((entry) => ({
      workspaceId: entry.workspace.id,
      workspaceName: entry.workspace.name,
      sharedBalanceMinor: sumAccountsInBase(entry.accounts),
      currencyCode: baseCurrency,
      memberCount: entry.workspace.memberCount,
    }));

  const totalSharedBalancesMinor = sharedSummaries.reduce((acc, s) => acc + s.sharedBalanceMinor, 0);

  return {
    personalNetWorthMinor,
    sharedWorkspaces: sharedSummaries,
    totalSharedBalancesMinor,
  };
}
