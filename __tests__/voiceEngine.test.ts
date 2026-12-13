import { jest, test, describe, expect } from '@jest/globals';
import { DEFAULT_APP_SETTINGS, DEFAULT_CATEGORIES } from '@/db/defaultCategories';
import { buildTransactionRecord, buildUpdatedTransactionRecord, applyBalanceDeltasToAccounts } from '@/db/ledger';
import type { CreateTransactionInput, FinanceStoreState } from '@/types/store';
import { createSession, registry, type SessionOptions } from '@/voice/engine';
import { currency, dateRange, matchCategory, matchNamed, money, normalize, singleDay } from '@/voice/engine/language';
import { toDateKey } from '@/utils/date';

jest.mock('@/utils/id', () => ({ generateId: () => 'test' }));

function setup() {
  let now = new Date('2026-12-13T12:00:00');
  const state = {
    isHydrated: true, isLoading: false,
    settings: { ...DEFAULT_APP_SETTINGS }, syncStatus: { userEmail: null },
    accounts: ['Cash', 'Bank', 'Lira'].map((name, i) => ({
      name, id: name.toLowerCase(), version: 1, type: i === 1 ? 'bank' : 'cash',
      currentBalanceMinor: 100000, currencyCode: i === 2 ? 'LBP' : 'USD', includeInNetWorth: true, deletedAt: null,
    })),
    categories: DEFAULT_CATEGORIES.map(c => ({ ...c, deletedAt: null })),
    transactions: [], recurringRules: [], exchangeRates: [],
    budgets: [{ name: 'Entertainment', id: 'fun', period: 'monthly', isActive: true, amountMinor: 15000,
      categoryId: 'cat_entertainment', currencyCode: 'USD', version: 1, deletedAt: null }],
    vehicles: [{ name: 'Mazda', id: 'mazda', model: 'CX', make: 'Mazda', mileageUnit: 'km', currentOdometerKm: 500, version: 1 }],
    savingsGoals: [{ name: 'Vacation', id: 'vacation', targetAmountMinor: 100000, currentAmountMinor: 20000, currencyCode: 'USD', version: 1 }],
    addAccount: jest.fn(), addBudget: jest.fn(), updateBudget: jest.fn(), addSavingsGoal: jest.fn(), updateSavingsGoal: jest.fn(),
    recordGoalContribution: jest.fn(), addRecurringRule: jest.fn(), updateVehicle: jest.fn(), updateSettings: jest.fn(),
    deleteTransaction: jest.fn(), restoreTransaction: jest.fn(),
  } as unknown as FinanceStoreState;
  function common() {
    return { accounts: state.accounts, baseCurrency: 'USD', exchangeRates: [], nowIso: now.toISOString() };
  }
  state.addTransaction = jest.fn(async (input: CreateTransactionInput) => {
    const { transaction, deltas } = buildTransactionRecord({ ...common(), input, id: 'tx' + state.transactions.length });
    state.accounts = applyBalanceDeltasToAccounts(state.accounts, deltas, now.toISOString()).accounts;
    state.transactions.unshift(transaction);
    return transaction;
  });
  state.updateTransaction = jest.fn(async (id: string, patch: Partial<CreateTransactionInput>) => {
    const index = state.transactions.findIndex(t => t.id === id);
    const { transaction, deltas } = buildUpdatedTransactionRecord({ ...common(), existing: state.transactions[index], patch });
    state.accounts = applyBalanceDeltasToAccounts(state.accounts, deltas, now.toISOString()).accounts;
    state.transactions[index] = transaction;
    return transaction;
  });
  const preferences: ReturnType<SessionOptions['preferences']> = { autoSave: false };
  const options = { preferences: () => preferences, now: () => now, getState: () => state,
    authorized: jest.fn(() => true), navigate: jest.fn() };
  const session = createSession(options);
  async function approve(text: string) {
    expect(await session.submit(text)).toMatchObject({ kind: 'confirm' });
    expect(await session.confirm()).toMatchObject({ kind: 'success' });
  }
  return { state, session, options, preferences, approve, pass: (ms: number) => { now = new Date(+now + ms); } };
}

describe('local language', () => {
  test.each<[string, string, number]>([
    ['twenty-five dollars', 'USD', 2500], ['one thousand five hundred bucks', 'USD', 150000],
    ['I spent two hundred and fifty dollars and five cents on fuel', 'USD', 25005],
    ['fifty cents', 'USD', 50], ['500,000 Lebanese pounds', 'LBP', 500000],
    ['one point two five euros', 'EUR', 125], ['£12.30', 'GBP', 1230], ['12.345 KWD', 'KWD', 12345],
  ])('parses %s', (input, code, expected) => {
    expect(money(normalize(input), code)).toBe(expected);
    if (!input.includes('fifty cents')) expect(currency(normalize(input))).toBe(code);
  });
  test.each(['0', '-$1', '1.234', '1,00', '$20 or $30', 'twenty five euros', '50 rupees', '20a', '999999999999999999'])('rejects %s', value => {
    expect(() => money(value, 'USD')).toThrow();
  });
  test('dates use local calendar boundaries', () => {
    const d = new Date('2026-01-01T00:30:00');
    expect(toDateKey(singleDay('yesterday', d)!)).toBe('2025-12-31');
    expect(toDateKey(dateRange('last seven days', d).startIso)).toBe('2025-12-26');
    expect(toDateKey(dateRange('last month', d).startIso)).toBe('2025-12-01');
    expect(() => singleDay('2026-02-31', d)).toThrow();
  });
  test('fuzzy matching asks on collisions', () => {
    expect(matchCategory('grocerries', setup().state.categories)?.id).toBe('cat_groceries');
    expect(matchNamed('Banq', [{ name: 'Bank' }])?.name).toBe('Bank');
    expect(() => matchNamed('Bank', [{ name: 'Bank' }, { name: 'Bank' }])).toThrow();
  });
  test('every guide example matches its own entry', () => {
    expect(new Set(registry.map(item => item.id)).size).toBe(registry.length);
    for (const entry of registry) {
      for (const sample of entry.examples) {
        const first = registry.find(e => e.patterns.some(pattern => pattern.test(normalize(sample))));
        expect([sample, first?.id]).toEqual([sample, entry.id]);
      }
    }
  });
});

describe('local ledger integration', () => {
  test.each(['I spent 50 dollars on fuel.', 'Add a fuel expense of 50 dollars.', 'Put 50 bucks under fuel.',
    'Record 50 dollars for gas.', 'I paid 50 for fuel today.', 'Could you please log fifty dollars on gas?'])('fuel variation: %s', async text => {
    const { state, preferences, approve } = setup();
    preferences.expenseAccount = 'cash';
    await approve(text);
    expect(state.transactions[0]).toMatchObject({ type: 'expense', amountMinor: 5000, accountId: 'cash', categoryId: 'cat_fuel' });
    expect(state.accounts[0].currentBalanceMinor).toBe(95000);
  });
  test('resolve missing fields, correct preview, commit once, undo once', async () => {
    const { session, state } = setup();
    expect((await session.submit('Add a fuel expense')).message).toContain('How much');
    expect((await session.submit('50 dollars')).details).toEqual(['Cash', 'Bank']);
    expect((await session.submit('cash')).kind).toBe('confirm');
    expect((await session.submit('Actually 25 dollars')).message).toContain('25');
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect((await session.confirm()).kind).toBe('success');
    expect((await session.confirm()).kind).toBe('error');
    expect(state.transactions[0].amountMinor).toBe(2500);
    expect((await session.undo()).kind).toBe('success');
  });
  test('undo creation with version precondition', async () => {
    const { approve, session, state } = setup();
    await approve('Add 500,000 Lebanese pounds for groceries');
    expect(state.transactions[0]).toMatchObject({ currencyCode: 'LBP', amountMinor: 500000 });
    expect((await session.undo()).kind).toBe('success');
    expect(state.deleteTransaction).toHaveBeenCalledWith('tx0');
    expect((await session.undo()).kind).toBe('error');
    expect(state.deleteTransaction).toHaveBeenCalledTimes(1);
  });
  test('edit, undo, append note, filter and confirm delete by date', async () => {
    const { state, session, approve } = setup();
    await approve('I spent $50 on fuel at Shell yesterday from cash');
    await approve('Change my last expense to $25');
    expect(state.transactions[0].amountMinor).toBe(2500);
    expect((await session.undo()).kind).toBe('success');
    expect(state.transactions[0].amountMinor).toBe(5000);
    expect((await session.submit('Add a note to my last expense')).kind).toBe('question');
    await approve('work trip');
    expect(state.transactions[0].notes).toBe('work trip');
    expect((await session.submit('Show my last transaction')).message).toContain('shell');
    await approve('Delete the fuel expense from yesterday');
    expect(state.deleteTransaction).toHaveBeenCalledWith('tx0');
  });
  test('transfer uses both sides of existing ledger, refuses missing rates', async () => {
    const { state, session, approve } = setup();
    await approve('Transfer $200 from bank to cash');
    expect(state.accounts.map(a => a.currentBalanceMinor)).toEqual([120000, 80000, 100000]);
    expect((await session.submit('Move $200 from bank to lira')).kind).toBe('error');
    expect((await session.submit('Move $200 from bank to bank')).kind).toBe('question');
  });
  test('multiple instructions get separate previews', async () => {
    const { state, session, preferences } = setup();
    Object.assign(preferences, { autoSave: true, expenseAccount: 'cash', incomeAccount: 'bank' });
    expect((await session.submit('I spent $20 on fuel and I received $1,500 as salary')).kind).toBe('confirm');
    expect((await session.confirm()).kind).toBe('confirm');
    expect(state.transactions).toHaveLength(1);
    expect((await session.confirm()).kind).toBe('success');
    expect(state.transactions[0]).toMatchObject({ type: 'income', amountMinor: 150000, accountId: 'bank', categoryId: 'cat_salary' });
  });
  test('budgets, savings and wallet use existing store actions', async () => {
    const { state, session, approve } = setup();
    await approve('Set my food budget to $300');
    expect(state.addBudget).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 'cat_groceries', amountMinor: 30000 }));
    await approve('Increase my entertainment budget by $50');
    expect(state.updateBudget).toHaveBeenCalledWith('fun', { amountMinor: 20000 });
    expect((await session.submit('Create a savings goal for a new laptop')).kind).toBe('question');
    await approve('$1500');
    expect(state.addSavingsGoal).toHaveBeenCalledWith(expect.objectContaining({ name: 'Laptop', targetAmountMinor: 150000 }));
    await approve('Set my vacation goal to $1,500');
    expect(state.updateSavingsGoal).toHaveBeenCalledWith('vacation', { targetAmountMinor: 150000 });
    await approve('Add $100 to my vacation savings');
    expect(state.recordGoalContribution).toHaveBeenCalledWith({ goalId: 'vacation', amountMinor: 10000 });
    await approve('Create a wallet called Travel');
    expect(state.addAccount).toHaveBeenCalledWith(expect.objectContaining({ name: 'Travel', openingBalanceMinor: 0 }));
  });
  test('vehicle and manual recurring actions', async () => {
    const { state, session, approve, preferences } = setup();
    preferences.expenseAccount = 'cash';
    await approve('I spent $50 on fuel for my Mazda');
    expect(state.transactions[0]).toMatchObject({ vehicleId: 'mazda', vehicleExpenseKind: 'fuel' });
    await approve('Record my Mazda mileage at 5,000 kilometers');
    expect(state.updateVehicle).toHaveBeenCalledWith('mazda', { currentOdometerKm: 5000 });
    expect((await session.submit('Add a monthly Netflix payment of $15')).kind).toBe('question');
    await approve('Tomorrow');
    expect(state.addRecurringRule).toHaveBeenCalledWith(expect.objectContaining({ title: 'Netflix', startDate: '2026-12-14', frequency: 'monthly', amountMinor: 1500 }));
    expect(state.addTransaction).toHaveBeenCalledTimes(1);
  });
});

describe('read-only commands, context and security', () => {
  test('real reportable records and date followups', async () => {
    const { approve, session } = setup();
    await approve('I spent $52 on fuel from cash');
    await approve('Add a $12 lunch expense from bank on 2026-11-15');
    await approve('Transfer $10 from bank to cash');
    expect((await session.submit('How much did I spend this month?')).message).toContain('52');
    expect((await session.submit('What about last month?')).message).toContain('12');
    expect((await session.submit('What is my biggest spending category?')).message).toContain('Fuel');
    expect((await session.submit('How much did I spend on fuel this year?')).message).toContain('52');
    expect((await session.submit('How much is left in my monthly budget?')).message).toContain('150');
    expect((await session.submit('Show my savings progress')).message).toContain('800');
    expect((await session.submit('What’s my cash balance?')).message).toContain('958');
    expect((await session.submit('How much money do I have?')).message).toContain('missing');
  });
  test('navigation allowlist and theme changes', async () => {
    const { session, options, approve, state } = setup();
    await session.submit('Go home');
    await session.submit('What can you do?');
    expect(options.navigate.mock.calls).toEqual([['/(tabs)'], ['/settings/voice-guide']]);
    expect((await session.submit('Open https://malicious.example')).kind).toBe('error');
    expect((await session.submit('Disable app lock')).kind).toBe('error');
    await approve('Switch to dark mode');
    expect(state.updateSettings).toHaveBeenCalledWith({ appearanceMode: 'dark' });
  });
  test.each(['cancel', 'stale', 'locked', 'changed owner', 'expired', 'hidden', 'replaced'])('pending change denied after %s', async reason => {
    const { session, state, options, pass } = setup();
    expect((await session.submit('I spent $20 on fuel from cash')).kind).toBe('confirm');
    if (reason === 'cancel') session.cancel();
    if (reason === 'stale') state.accounts[0].version++;
    if (reason === 'locked') options.authorized.mockReturnValue(false);
    if (reason === 'changed owner') state.settings.syncOwnerId = 'other';
    if (reason === 'expired') pass(121000);
    if (reason === 'hidden') state.settings.hideBalances = true;
    if (reason === 'replaced') await session.submit('unknown action');
    expect((await session.confirm()).kind).toBe('error');
    expect(state.addTransaction).not.toHaveBeenCalled();
  });
  test('duplicate recognizer and widget callbacks cannot double post', async () => {
    const { session, state, options, preferences } = setup();
    Object.assign(preferences, { autoSave: true, expenseAccount: 'cash' });
    const text = 'I spent $20 on fuel';
    const [a, b] = await Promise.all([session.submit(text), session.submit(text)]);
    expect([a.kind, b.kind]).toEqual(['success', 'error']);
    const second = createSession(options);
    await second.submit(text);
    expect((await second.confirm()).kind).toBe('error');
    expect(state.addTransaction).toHaveBeenCalledTimes(1);
  });
  test('failed persistence never claims success or leaks diagnostics', async () => {
    const { session, state } = setup();
    state.addTransaction = jest.fn<FinanceStoreState['addTransaction']>().mockRejectedValue(new Error('INTERNAL'));
    await session.submit('I spent $20 on fuel from cash');
    const result = await session.confirm();
    expect(result.kind).toBe('error');
    expect(result.message).not.toContain('INTERNAL');
  });
});
