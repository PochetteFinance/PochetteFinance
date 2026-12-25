import { computeBudgetStatuses, computeCategoryBreakdown, computePeriodSummary } from '@/services/analytics/engine';
import { computeWorkspaceSplitBalances } from '@/services/workspaces/splittingEngine';
import { toDateKey } from '@/utils/date';
import { convertMinorAmount, formatMoney, resolveExchangeRate } from '@/utils/money';
import { dateRange, matchCategory, matchNamed, normalize, periodPattern } from './language';
import { budgetMatch } from './operations';
import { vehicleFor, vehicleKinds } from './transactions';
import { type Context, Missing, query, type Reply, VoiceError } from './types';

const answer = (message: string, details?: string[]): Reply => ({ kind: 'answer', message, details });
const totals = (ctx: Context) => ({
  accounts: ctx.state.accounts, transactions: ctx.state.transactions, exchangeRates: ctx.state.exchangeRates,
  baseCurrency: ctx.state.settings.baseCurrency, range: dateRange(ctx.text, ctx.now), now: ctx.now,
});

function wallets(ctx: Context) {
  const { text, state, fields } = ctx;
  const all = state.accounts.filter(a => !a.isArchived && !a.deletedAt);
  if (!all.length) return answer('No active accounts.');
  const named = fields.account ?? text.replace(/\b(?:what|whats|is|my|the|in|balance|account|wallet|show|me|how|much|do|i|have|money|available|of|on|total|there)\b/g, ' ').trim();
  const net = /\bnet worth\b/.test(text);
  const combined = /\b(?:across|all accounts|all wallets)\b/.test(text);
  if (named && !net && !combined) {
    const selected = matchNamed(named, all);
    if (!selected) throw new Missing('account', 'Which account?', all.map(a => a.name));
    return answer(selected.name + ' · ' + formatMoney(selected.currentBalanceMinor, selected.currencyCode));
  }
  const params = totals(ctx);
  const summary = computePeriodSummary({ ...params, transactions: [] });
  if (summary.unconvertedAccountIds.length) {
    return answer('Some exchange rates are missing. Here are your balances in their original currencies.',
      all.map(a => a.name + ' · ' + formatMoney(a.currentBalanceMinor, a.currencyCode)));
  }
  const total = combined ? all.reduce((sum, a) => {
    const rate = resolveExchangeRate(a.currencyCode, params.baseCurrency, state.exchangeRates);
    const value = convertMinorAmount(a.currentBalanceMinor, a.currencyCode, params.baseCurrency, rate?.rate);
    if (value == null) throw new VoiceError('An exchange rate is missing.');
    return sum + value;
  }, 0) : net ? summary.netWorthMinor : summary.availableBalanceMinor;
  return answer((net ? 'Net worth' : combined ? 'All accounts' : 'Available balance') + ' · ' + formatMoney(total, params.baseCurrency));
}

function spending(ctx: Context) {
  const { text, state } = ctx;
  const params = totals(ctx);
  const income = /\b(earn|earned|income|make|made)\b/.test(text);
  const compare = /\bcompare\b/.test(text);
  const category = matchCategory(ctx.fields.category ?? text, state.categories.filter(c => !c.deletedAt && c.kind === (income ? 'income' : 'expense')));
  if (ctx.fields.category && !category) throw new Missing('category', 'Choose a spending category.');
  const vehicle = vehicleFor(ctx, false);
  const vehicles = /\b(car|vehicle|cars|vehicles)\b/.test(text);
  const kind = vehicleKinds.find(([pattern]) => pattern.test(text))?.[1];
  const accountQuery = text.match(/\b(?:from|using|with) (?:my )?(.+)$/)?.[1];
  const account = !compare && accountQuery ? matchNamed(accountQuery, state.accounts.filter(a => !a.deletedAt && !a.isArchived)) : undefined;
  if (accountQuery && !compare && !account) throw new VoiceError('I couldn’t identify that account.');
  const subject = text.replace(periodPattern, '').replace(/\s+/g, ' ').trim().match(/\b(?:on|at|for) (.+?)(?: from| with| using|$)/)?.[1];
  const merchant = !vehicles && !vehicle && !kind && !category ? subject?.replace(/^the /, '') : undefined;
  if (vehicle || vehicles || kind || category || merchant || account) {
    params.transactions = state.transactions.filter(t => {
      if (account && t.accountId !== account.id) return false;
      if (vehicle && t.vehicleId !== vehicle.id || vehicles && !t.vehicleId) return false;
      if (kind && t.vehicleExpenseKind === kind) return true;
      if (category) return t.categoryId === category.id || t.subcategoryId === category.id;
      if (kind) return false;
      return !merchant || normalize(t.merchant).includes(merchant);
    });
  }
  const current = computePeriodSummary(params);
  const display = (amount: number) => formatMoney(amount, params.baseCurrency);
  if (current.unconvertedTransactionCount) return answer('Some entries have no historical conversion. I can’t give an accurate total for ' + params.range.label + '.');
  if (compare) {
    const previous = computePeriodSummary({ ...params, range: dateRange('last month', ctx.now) });
    if (previous.unconvertedTransactionCount) return answer('Last month is missing historical conversions.');
    return answer('Spent ' + display(current.expenseMinor) + ' this month so far and ' + display(previous.expenseMinor) + ' last month.',
      ['Income this month · ' + display(current.incomeMinor), 'Income last month · ' + display(previous.incomeMinor)]);
  }
  if (/\b(biggest|top|largest|most)\b/.test(text)) {
    const breakdown = computeCategoryBreakdown({ ...params, categories: state.categories });
    if (!breakdown.length) return answer('No expenses for ' + params.range.label + '.');
    return answer(breakdown[0].categoryName + ' led spending in ' + params.range.label + ' at ' + display(breakdown[0].amountMinor) + '.',
      breakdown.slice(1, 5).map(item => item.categoryName + ' · ' + display(item.amountMinor)));
  }
  const scope = [params.range.label, account?.name, vehicle?.name ?? (vehicles ? 'Vehicles' : undefined), category?.name ?? kind ?? merchant].filter(Boolean).join(' · ');
  if (/\b(save|saved|savings)\b/.test(text)) return answer('Net savings · ' + display(current.netSavingsMinor), [scope]);
  if (/\baverage\b/.test(text)) return answer('Daily average · ' + display(current.averageDailyExpenseMinor), [scope]);
  return answer((income ? 'Earned ' : 'Spent ') + display(income ? current.incomeMinor : current.expenseMinor) + '.', [scope]);
}

function budgets(ctx: Context) {
  const { budget, choices, category } = budgetMatch(ctx);
  if (!choices.length) return answer('No matching active budgets.');
  if (category && !budget) return answer('No active budget for ' + category.name + '.');
  if (ctx.fields.budget && !budget && !category) throw new Missing('budget', 'Which budget?', choices.map(item => item.name));
  const selected = budget ? [budget] : choices;
  const statuses = computeBudgetStatuses({ ...totals(ctx), budgets: selected });
  const lines = statuses.map(item => item.name + ' · ' + formatMoney(Math.abs(item.remainingMinor), item.currencyCode) +
    (item.remainingMinor < 0 ? ' over' : ' left'));
  const over = statuses.filter(item => item.remainingMinor < 0).length;
  return answer(lines.length === 1 ? lines[0] : over ? over + ' over budget.' : 'All within budget.',
    [...(lines.length === 1 ? [] : lines), 'Based on entries with available conversions.']);
}

function goals(ctx: Context) {
  const all = ctx.state.savingsGoals.filter(g => !g.deletedAt && !g.isArchived);
  const named = matchNamed(ctx.fields.goal ?? ctx.text, all);
  if (ctx.fields.goal && !named) throw new Missing('goal', 'Which savings goal?', all.map(goal => goal.name));
  if (!all.length) return answer('No active savings goals.');
  const lines = (named ? [named] : all).map(g => g.name + ' · ' +
    formatMoney(Math.max(0, g.targetAmountMinor - g.currentAmountMinor), g.currencyCode) + ' left of ' + formatMoney(g.targetAmountMinor, g.currencyCode));
  return lines.length === 1 ? answer(lines[0]) : answer('Savings progress', lines);
}

function bills(ctx: Context) {
  const subscriptions = /\bsubscriptions?\b/.test(ctx.text);
  const upcoming = ctx.state.recurringRules.filter(r => !r.deletedAt && !r.isPaused && r.type === 'expense' &&
    (!subscriptions || r.isSubscription) && (!r.endDate || r.nextDueDate <= r.endDate))
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  if (!upcoming.length) return answer('No matching recurring payments.');
  const items = upcoming.slice(0, 8).map(r => r.title + ' · ' + formatMoney(r.amountMinor, r.currencyCode) + ' · ' + r.nextDueDate);
  return answer(items[0], /\bnext\b/.test(ctx.text) ? undefined : items.slice(1));
}

function service(ctx: Context) {
  const car = vehicleFor(ctx, false);
  const found = ctx.state.transactions.filter(t => !t.deletedAt && t.type === 'expense' && t.vehicleId &&
    (!car || car.id === t.vehicleId) && ['oil_change', 'maintenance', 'repair', 'tires'].includes(t.vehicleExpenseKind ?? ''))
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0];
  return found ? answer(found.merchant + ' · ' + toDateKey(found.occurredAt), [formatMoney(found.amountMinor, found.currencyCode)]) : answer('No recorded maintenance.');
}

function splitBalances(ctx: Context) {
  const wsId = ctx.state.activeWorkspaceId ?? 'personal';
  if (wsId === 'personal') {
    return answer('Switch to a shared Pochette to check who owes whom.');
  }
  // Read lazily from workspace store if loaded in runtime without coupling unit test bundles
  let members: Parameters<typeof computeWorkspaceSplitBalances>[0]['members'] = [];
  let splits: Parameters<typeof computeWorkspaceSplitBalances>[0]['splits'] = [];
  let settlements: Parameters<typeof computeWorkspaceSplitBalances>[0]['settlements'] = [];
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@/store/useWorkspaceStore') as {
      useWorkspaceStore: {
        getState: () => {
          membersByWorkspace: Record<string, typeof members>;
          splitsByWorkspace: Record<string, typeof splits>;
          settlementsByWorkspace: Record<string, typeof settlements>;
        };
      };
    };
    const wsState = mod.useWorkspaceStore.getState();
    members = wsState.membersByWorkspace[wsId] ?? [];
    splits = wsState.splitsByWorkspace[wsId] ?? [];
    settlements = wsState.settlementsByWorkspace[wsId] ?? [];
  } catch {
    return answer('Open Splits in this shared Pochette to view balances.');
  }
  const summary = computeWorkspaceSplitBalances({
    members,
    splits,
    settlements,
    transactions: ctx.state.transactions,
    baseCurrency: ctx.state.settings.baseCurrency,
    exchangeRates: ctx.state.exchangeRates,
  });
  if (summary.suggestions.length === 0) {
    return answer('Everyone is settled up in this shared Pochette.');
  }
  const lines = summary.suggestions.map(
    (s) => `${s.fromName} owes ${s.toName} ${formatMoney(s.amountMinor, s.currencyCode)}`,
  );
  return answer(lines[0], lines.slice(1));
}

export const queries = [
  query({ id: 'splits.balance', category: 'Shared Pochettes', description: 'Check who owes whom in the active shared Pochette.',
    examples: ['How much do I owe?', 'Who owes me money?', 'Show split balances'],
    patterns: [/^(?:how much|who)\b.*\b(?:owe|owes|owed)\b/, /^(?:show|check|what)\b.*\bsplit balances?\b/],
    required: [], optional: [], run: splitBalances }),
  query({ id: 'balance', category: 'Accounts and wallets', description: 'Check balances or your net worth.',
    examples: ['How much money do I have?', 'What’s my cash balance?', 'Show my bank account', 'What’s my total net worth?', 'How much do I have across all accounts?'],
    patterns: [/^(?:how much|what|whats|show)\b.*\b(?:balance|net worth|account|across all accounts)\b/, /^how much (?:money )?do i have(?: in .+)?$/],
    required: [], optional: ['account'], run: wallets }),
  query({ id: 'budget.status', category: 'Budgets', description: 'Check remaining budget and overspending.',
    examples: ['How much is left in my monthly budget?', 'Am I over budget?', 'Show my transportation budget', 'How much can I still spend this month?'],
    patterns: [/^(?:how|what|whats|show|am|are)\b.*\b(?:budgets?|can i (?:still )?spend)\b/], required: [], optional: ['budget'], run: budgets }),
  query({ id: 'goal.status', category: 'Savings goals', description: 'See how far you are from your target.',
    examples: ['How much is left until I reach my goal?', 'Show my savings progress'],
    patterns: [/^(?:how|show|what|whats)\b.*\b(?:goals?|savings progress)\b/], required: [], optional: ['goal'], run: goals }),
  query({ id: 'service', category: 'Vehicle expenses', description: 'Find the last recorded service.',
    examples: ['When was my last maintenance?'], patterns: [/^(?:when|show)\b.*\blast (?:maintenance|service|oil change)\b/], required: [], optional: ['vehicle'], run: service }),
  query({ id: 'bills', category: 'Recurring payments', description: 'Find outstanding bills or subscriptions.',
    examples: ['What bills are coming up?', 'When is my next subscription payment?', 'Show my recurring expenses'],
    patterns: [/^(?:what|whats|when|show|list)\b.*\b(?:bills?|subscriptions?|recurring)\b/], required: [], run: bills }),
  query({ id: 'analytics', category: 'Analytics', description: 'Analyze local income, spending and savings by period.',
    examples: ['How much did I spend today?', 'How much have I spent on fuel this year?', 'Show my vehicle expenses', 'Compare this month with last month', 'What is my biggest spending category?', 'How much did I save this year?', 'What is my average daily spending?', 'How much did I earn this month?'],
    patterns: [/^(?:what|whats|how much|where)\b.*\b(?:spend|spent|spending|most|earn|earned|income|save|savings|saved|expenses)\b/, /^show (?:my )?(?:vehicle|car) expenses$/, /^compare this month (?:with|to|versus|and) last month$/],
    required: [], optional: ['period', 'category', 'vehicle', 'account'], run: spending }),
];
