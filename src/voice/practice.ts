import { DEFAULT_APP_SETTINGS, DEFAULT_CATEGORIES } from '@/db/defaultCategories';
import { applyBalanceDeltasToAccounts, buildTransactionRecord, computeTransactionBalanceDeltas, reverseBalanceDeltas } from '@/db/ledger';
import type { Account, Transaction } from '@/types/domain';
import type { CreateTransactionInput, FinanceStoreState, SyncStatusState } from '@/types/store';
import { createSession } from './engine';

export const voiceLessons = [
  {
    id: 'expense',
    title: 'Log an expense',
    instruction: 'Say the amount, what you bought, and the account. Check the preview before saving.',
    command: 'I spent twelve dollars on lunch from Cash',
  },
  {
    id: 'detail',
    title: 'Answer a follow-up',
    instruction: 'Start with what you bought. When Voice asks for the amount, just say the amount.',
    command: 'Add a fuel expense',
    followUp: 'Fifty dollars',
  },
  {
    id: 'spending',
    title: 'Ask about spending',
    instruction: 'Ask for a total, then change the time period in a follow-up.',
    command: 'How much did I spend this month?',
    followUp: 'What about last month?',
  },
] as const;

export type VoiceLessonId = (typeof voiceLessons)[number]['id'];

type PracticeState = Pick<FinanceStoreState,
  'isHydrated' | 'isLoading' | 'settings' | 'accounts' | 'categories' | 'transactions' | 'exchangeRates' |
  'vehicles' | 'budgets' | 'savingsGoals' | 'recurringRules' | 'addTransaction' | 'deleteTransaction'
> & { syncStatus: Pick<SyncStatusState, 'userEmail'> };

export function createPracticeSession(lesson: VoiceLessonId, authorized: () => boolean, clock = () => new Date()) {
  const now = clock();
  const nowIso = now.toISOString();
  const cash: Account = {
    id: 'practice-cash', name: 'Cash', type: 'cash', currencyCode: 'USD', openingBalanceMinor: 10000,
    currentBalanceMinor: 10000, creditLimitMinor: null, icon: 'wallet', cardStyle: 'slate',
    includeInNetWorth: true, isArchived: false, sortOrder: 0, notes: null, version: 1,
    createdAt: nowIso, updatedAt: nowIso, deletedAt: null,
  };
  let accounts = [cash];
  let transactions: Transaction[] = [];
  const settings = { ...DEFAULT_APP_SETTINGS, baseCurrency: 'USD', hideBalances: false };
  const categories = DEFAULT_CATEGORIES.map(category => ({
    ...category, createdAt: nowIso, updatedAt: nowIso, version: 1, deletedAt: null,
  }));
  let nextId = 0;

  function saveSample(input: CreateTransactionInput) {
    const { transaction, deltas } = buildTransactionRecord({
      input, accounts, id: 'practice-' + nextId++, exchangeRates: [], baseCurrency: 'USD', nowIso,
    });
    accounts = applyBalanceDeltasToAccounts(accounts, deltas, nowIso).accounts;
    transactions = [transaction, ...transactions];
    return transaction;
  }

  if (lesson === 'spending') {
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15, 12);
    const entry = { type: 'expense' as const, accountId: cash.id, currencyCode: 'USD', categoryId: 'cat_restaurants' };
    saveSample({ ...entry, amountMinor: 1200, merchant: 'Sample lunch', occurredAt: nowIso });
    saveSample({ ...entry, amountMinor: 800, merchant: 'Sample coffee', occurredAt: lastMonth.toISOString() });
  }

  // Every function supplied here operates on an in-memory sample. The
  // practice session has no reference to the app store or its repositories.
  const getState = (): PracticeState => ({
    isHydrated: true, isLoading: false, settings, accounts, categories, transactions,
    syncStatus: { userEmail: null }, exchangeRates: [], vehicles: [], budgets: [], savingsGoals: [], recurringRules: [],
    addTransaction: async (input: CreateTransactionInput) => saveSample(input),
    deleteTransaction: async (id: string) => {
      const entry = transactions.find(transaction => transaction.id === id);
      if (!entry) return;
      const deltas = reverseBalanceDeltas(computeTransactionBalanceDeltas(entry, accounts));
      accounts = applyBalanceDeltasToAccounts(accounts, deltas, nowIso).accounts;
      transactions = transactions.filter(transaction => transaction.id !== id);
    },
  });

  return createSession({
    // The allowed intents below only use the smaller PracticeState contract.
    getState: () => getState() as unknown as FinanceStoreState, authorized, now: clock,
    preferences: () => ({ autoSave: false, expenseAccount: cash.id }),
    navigate: () => {},
    allowedIntents: new Set(lesson === 'spending' ? ['analytics'] : ['expense', 'vehicle.expense']),
  });
}
