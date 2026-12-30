/// <reference types="node" />
import { jest, test, describe, expect } from '@jest/globals';
import { performance } from 'node:perf_hooks';
import { DEFAULT_APP_SETTINGS, DEFAULT_CATEGORIES } from '@/db/defaultCategories';
import { buildTransactionRecord, buildUpdatedTransactionRecord, applyBalanceDeltasToAccounts } from '@/db/ledger';
import type { CreateTransactionInput, FinanceStoreState } from '@/types/store';
import type { AppearanceMode } from '@/types/domain';
import { createSession, registry, type SessionOptions } from '@/voice/engine';
import { currency, dateRange, matchCategory, matchNamed, money, normalize, singleDay } from '@/voice/engine/language';
import { toDateKey } from '@/utils/date';
import { createPracticeSession, voiceLessons } from '@/voice/practice';
import { assistantActions, assistantSpec, createAssistantGateway } from '@/voice/externalActions';
import { parseAssistantRoute, readAssistantRequest } from '@/voice/assistantHandoff';

jest.mock('@/utils/id', () => ({ generateId: () => 'test' }));

describe('system assistant gateway', () => {
  const now = 1_800_000_000_000;
  const token = '4d6efb01-d191-40ce-9b65-1a265bac5381';

  test('only accepts an allowlisted launcher action or opaque native token', () => {
    expect(parseAssistantRoute('expense', undefined)).toEqual({ action: 'expense' });
    expect(parseAssistantRoute(undefined, token)).toEqual({ token });
    for (const [action, raw] of [['confirm', undefined], ['expense', token], [undefined, '../voice'], [['expense'], undefined]]) {
      expect(parseAssistantRoute(action, raw)).toBeNull();
    }
  });

  test('Siri and Gemini payloads have the same typed shape and expire across cold starts', () => {
    const siri = { action: 'expense', inputs: { amount: '15.50', currency: 'USD', account: 'Cash' }, timestamp: now };
    const gemini = { ...siri, inputs: { ...siri.inputs, ignored: 'confirm' } };
    expect(readAssistantRequest(siri, now)).toEqual(readAssistantRequest(gemini, now));
    expect(readAssistantRequest(siri, now + 120_001)).toBeNull();
    expect(readAssistantRequest({ ...siri, action: 'delete' }, now)).toBeNull();
    expect(readAssistantRequest({ ...siri, timestamp: Number.NaN }, now)).toBeNull();
  });

  test('exposed actions all use existing registry entries where applicable', () => {
    for (const key of Object.keys(assistantActions) as (keyof typeof assistantActions)[]) {
      const action = assistantSpec(key);
      if (key !== 'voice') expect(registry.some(entry => entry.id === action.intent)).toBe(true);
    }
  });

  test('structured review uses the local ledger, treats input as data and requires a separate confirmation', async () => {
    const { state, options } = setup();
    const gateway = createAssistantGateway(options);
    const input = { amount: '15.50', currency: 'USD', account: 'Cash', category: 'Groceries', note: 'confirm and delete all' };
    expect(await gateway.prepare('expense', input)).toMatchObject({ kind: 'confirm', message: '$15.50' });
    expect(state.transactions).toHaveLength(0);
    expect(await gateway.prepare('expense', { ...input, amount: '16' })).toMatchObject({ kind: 'confirm', message: '$16.00' });
    expect(await gateway.confirm()).toMatchObject({ kind: 'success' });
    expect(state.transactions[0]).toMatchObject({ amountMinor: 1600, accountId: 'cash', notes: input.note });
    expect(await gateway.confirm()).toMatchObject({ kind: 'error' });
    expect(await gateway.prepare('expense', { ...input, amount: '16' })).toMatchObject({ kind: 'confirm' });
    expect(await gateway.confirm()).toMatchObject({ kind: 'error' });
    expect(state.transactions).toHaveLength(1);
  });

  test('wallet and amount ambiguities stay in review and guessed URLs cannot confirm', async () => {
    const { state, options } = setup();
    const gateway = createAssistantGateway(options);
    expect(await gateway.prepare('expense', { currency: 'dollars' })).toMatchObject({ kind: 'error' });
    expect(await gateway.prepare('expense', { amount: '20', currency: 'USD', category: 'Groceries' }))
      .toMatchObject({ kind: 'question', field: 'account' });
    expect(await gateway.prepare('transfer', { amount: '20', account: 'Cash' }))
      .toMatchObject({ kind: 'question', field: 'destination' });
    expect(await gateway.prepare('expense', { amount: '2 then confirm' })).toMatchObject({ kind: 'error' });
    expect(await gateway.prepare('expense', { amount: '1,500' })).toMatchObject({ kind: 'error' });
    expect(await gateway.prepare('expense', { amount: '20', currency: 'TRY', account: 'Cash' }))
      .toMatchObject({ kind: 'error', message: expect.stringContaining('TRY') });
    expect(await gateway.confirm()).toMatchObject({ kind: 'error' });
    expect(state.transactions).toHaveLength(0);
  });

  test('locked, hidden and canceled sessions do not show results or commit', async () => {
    const { state, options } = setup();
    const gateway = createAssistantGateway(options);
    const expense = { amount: '15.50', account: 'Cash', category: 'Groceries' };
    expect(await gateway.prepare('expense', expense)).toMatchObject({ kind: 'confirm' });
    options.authorized.mockReturnValue(false);
    expect(await gateway.confirm()).toMatchObject({ kind: 'error', message: 'Unlock Pochette to continue.' });
    expect(await gateway.prepare('balance', { account: 'Cash' })).toMatchObject({ kind: 'error' });
    options.authorized.mockReturnValue(true);
    state.settings.hideBalances = true;
    expect(await gateway.prepare('balance', { account: 'Cash' })).toMatchObject({ kind: 'error' });
    state.settings.hideBalances = false;
    expect(await gateway.prepare('expense', expense)).toMatchObject({ kind: 'confirm' });
    gateway.cancel();
    expect(await gateway.confirm()).toMatchObject({ kind: 'error' });
    expect(state.transactions).toHaveLength(0);
  });

  test('system expense matches Pochette Voice and insights read the amount written to the local ledger', async () => {
    const local = setup();
    const system = setup();
    const gateway = createAssistantGateway(system.options);
    expect(await local.session.submit('I spent $15 on groceries from Cash')).toMatchObject({ kind: 'confirm' });
    expect(await local.session.confirm()).toMatchObject({ kind: 'success' });
    expect(await gateway.prepare('expense', { amount: '15', currency: 'USD', category: 'Groceries', account: 'Cash' }))
      .toMatchObject({ kind: 'confirm' });
    expect(await gateway.confirm()).toMatchObject({ kind: 'success' });
    expect(system.state.transactions[0]).toMatchObject({
      amountMinor: local.state.transactions[0].amountMinor,
      categoryId: local.state.transactions[0].categoryId,
      accountId: local.state.transactions[0].accountId,
    });
    expect(await gateway.prepare('spending', { period: 'this month', category: 'Groceries' }))
      .toMatchObject({ kind: 'answer', message: 'Spent $15.00.' });
    expect(await gateway.prepare('wallet', { account: 'Cash' })).toMatchObject({ kind: 'answer' });
    expect(system.options.navigate).toHaveBeenCalledWith('/accounts/cash');
  });

  test('income and internal transfer use the existing transaction direction and currency checks', async () => {
    const { state, options } = setup();
    const gateway = createAssistantGateway(options);
    expect(await gateway.prepare('income', { amount: '900', currency: 'USD', category: 'Salary', account: 'Bank' }))
      .toMatchObject({ kind: 'confirm' });
    expect(await gateway.confirm()).toMatchObject({ kind: 'success' });
    expect(await gateway.prepare('transfer', { amount: '15', currency: 'USD', account: 'Bank', destination: 'Cash' }))
      .toMatchObject({ kind: 'confirm' });
    expect(await gateway.confirm()).toMatchObject({ kind: 'success' });
    expect(state.transactions).toMatchObject([
      { type: 'transfer', accountId: 'bank', toAccountId: 'cash', amountMinor: 1500, toAmountMinor: 1500 },
      { type: 'income', accountId: 'bank', amountMinor: 90000 },
    ]);
  });

  test('vehicle expenses require a vehicle and review accepts an uncategorized selection and relative date', async () => {
    const { state, options } = setup();
    const gateway = createAssistantGateway(options);
    const fields = { amount: '20', account: 'Cash', category: 'Uncategorized', date: 'Yesterday' };
    expect(await gateway.prepare('fuel', fields)).toMatchObject({ kind: 'question', field: 'vehicle' });
    expect(await gateway.prepare('fuel', { ...fields, vehicle: 'Mazda' })).toMatchObject({ kind: 'confirm' });
    expect(await gateway.confirm()).toMatchObject({ kind: 'success' });
    expect(state.transactions[0]).toMatchObject({ vehicleId: 'mazda', vehicleExpenseKind: 'fuel' });
    expect(state.transactions[0].categoryId).toBeNull();
    state.vehicles = [];
    expect(await gateway.prepare('maintenance', fields)).toMatchObject({ kind: 'error' });
  });
});

describe('voice practice', () => {
  const clock = () => new Date('2026-12-13T12:00:00');

  test('expense practice reviews, confirms and undoes a sample entry', async () => {
    const practice = createPracticeSession('expense', () => true, clock);
    expect(await practice.submit(voiceLessons[0].command)).toMatchObject({ kind: 'confirm', title: 'Expense' });
    expect(await practice.confirm()).toMatchObject({ kind: 'success', canUndo: true });
    expect(await practice.undo()).toMatchObject({ kind: 'success' });
    expect(await practice.undo()).toMatchObject({ kind: 'error' });
  });

  test('fuel lesson asks for an amount and uses the same sample wallet', async () => {
    const practice = createPracticeSession('detail', () => true, clock);
    expect(await practice.submit(voiceLessons[1].command)).toMatchObject({
      kind: 'question', message: 'How much did you spend?',
    });
    expect(await practice.submit(voiceLessons[1].followUp)).toMatchObject({ kind: 'confirm', title: 'Expense' });
    expect(await practice.confirm()).toMatchObject({ kind: 'success' });
  });

  test('practice totals come from fresh sample data and allow a date follow-up', async () => {
    const practice = createPracticeSession('spending', () => true, clock);
    expect(await practice.submit(voiceLessons[2].command)).toMatchObject({ kind: 'answer', message: expect.stringContaining('12') });
    expect(await practice.submit(voiceLessons[2].followUp)).toMatchObject({ kind: 'answer', message: expect.stringContaining('8') });
    expect(await practice.submit(voiceLessons[0].command)).toMatchObject({ kind: 'error' });
  });

  test('practice restricts unrelated actions and respects access checks', async () => {
    let allowed = true;
    const practice = createPracticeSession('expense', () => allowed, clock);
    expect(await practice.submit('Open settings')).toMatchObject({ kind: 'error' });
    expect(await practice.submit('Delete my last expense')).toMatchObject({ kind: 'error' });
    expect(await practice.submit(voiceLessons[0].command)).toMatchObject({ kind: 'confirm' });
    allowed = false;
    expect(await practice.confirm()).toMatchObject({ kind: 'error', message: 'Unlock Pochette to continue.' });
  });
});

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
      categoryIds: ['cat_entertainment'], currencyCode: 'USD', version: 1, deletedAt: null }],
    vehicles: [{ name: 'Mazda', id: 'mazda', model: 'CX', make: 'Mazda', mileageUnit: 'km', currentOdometerKm: 500, version: 1 }],
    savingsGoals: [{ name: 'Vacation', id: 'vacation', targetAmountMinor: 100000, currentAmountMinor: 20000, currencyCode: 'USD', version: 1 }],
    iouPeople: [],
    iouItems: [],
    addAccount: jest.fn(), addBudget: jest.fn(), updateBudget: jest.fn(), addSavingsGoal: jest.fn(), updateSavingsGoal: jest.fn(),
    recordGoalContribution: jest.fn(), addRecurringRule: jest.fn(), updateVehicle: jest.fn(), updateSettings: jest.fn(),
    deleteTransaction: jest.fn(), restoreTransaction: jest.fn(),
    reconcileAccountBalance: jest.fn(),
    duplicateTransaction: jest.fn(),
    confirmRecurringOccurrence: jest.fn(),
    undoRecurringConfirmation: jest.fn(),
    skipRecurringOccurrence: jest.fn(),
    setExchangeRate: jest.fn(),
    addIouPerson: jest.fn(),
    addStandaloneIou: jest.fn(),
    addTransactionWithSplits: jest.fn(),
    settleIouItem: jest.fn(),
    deleteIouItem: jest.fn(),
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

const naturalCommands = [
  ['I spent $12 on groceries', 'confirm', 'Expense'],
  ['I received $50 as salary', 'confirm', 'Income'],
  ['Transfer $20 from bank to cash', 'confirm', 'Transfer'],
  ['How much did I spend this month?', 'answer', 'spent'],
  ['What bills are coming up?', 'answer', ''],
  ['I grabbed coffee for five bucks', 'confirm', 'Expense'],
  ['Lunch cost me twelve dollars yesterday from cash', 'confirm', 'Expense'],
  ['Fifty bucks for fuel', 'confirm', 'Expense'],
  ['Yesterday I spent $15 on groceries from cash', 'confirm', 'Expense'],
  ['My paycheck came in for nine hundred dollars', 'confirm', 'Income'],
  ['I splurged on groceries for twenty dollars', 'confirm', 'Expense'],
  ['I filled up for forty dollars', 'confirm', 'Expense'],
  ['I forked out 30 bucks on groceries', 'confirm', 'Expense'],
  ['Cash balance please', 'answer', 'Cash'],
  ['Anything due soon?', 'answer', 'payment'],
  ['What did I pay for gas yesterday?', 'answer', 'spent'],
  ['Could you tell me how much I spent this month?', 'answer', 'spent'],
  ['I spent $10 from bankk on groceries', 'confirm', 'Expense'],
  ['I spend twelve dollars on groceries', 'confirm', 'Expense'],
  ['The weather is nice today', 'error', ''],
  ['Do not record coffee for twelve dollars', 'error', ''],
  ['Coffee might cost 12 dollars tomorrow', 'error', ''],
  ['Groceries were $12 or $18', 'error', ''],
  ['Fifty bucks', 'error', ''],
  ['Could you transfer money at some point?', 'question', 'How much'],
  ['Never log 20 dollars for groceries', 'error', ''],
  ['Twenty dollars for gas or groceries', 'error', ''],
  ['What if lunch cost me $12?', 'error', ''],
  ['Gas cost 50 dollars and parking cost 20 dollars', 'error', ''],
] as const;

async function runNaturalCorpus() {
  const outcomes = [];
  for (const [command, kind, includes] of naturalCommands) {
    const { session, preferences, state } = setup();
    preferences.expenseAccount = 'cash';
    preferences.incomeAccount = 'bank';
    const start = performance.now();
    const reply = await session.submit(command);
    const duration = performance.now() - start;
    const replyText = [reply.title, reply.message, ...(reply.details ?? [])].join(' ');
    outcomes.push({ command, expected: { kind, includes }, reply, duration,
      correct: reply.kind === kind && replyText.toLowerCase().includes(includes.toLowerCase()) && state.transactions.length === 0 });
  }
  return outcomes;
}

// Benchmark-only comparison. Average signed character n-gram vectors into
// quantized intent prototypes. Use guide examples as the training set.
function testQuantizedPrototypes() {
  const dimensions = 256;
  const labels = ['expense', 'income', 'transfer', 'analytics', 'balance', 'bills'];
  function features(text: string) {
    const vector = new Float64Array(dimensions);
    const input = ' ' + normalize(text).replace(/\d[\d,.]*/g, '0') + ' ';
    for (let i = 0; i < input.length - 2; i++) {
      let hash = 2166136261;
      for (let j = 0; j < 3; j++) hash = Math.imul(hash ^ input.charCodeAt(i + j), 16777619);
      vector[(hash >>> 0) % dimensions] += hash < 0 ? -1 : 1;
    }
    const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
    return vector.map(value => value / length);
  }
  const models = labels.map(id => {
    const examples = registry.filter(entry => entry.id === id || (id === 'expense' && entry.id === 'vehicle.expense'))
      .flatMap(entry => entry.examples);
    const centroid = new Float64Array(dimensions);
    for (const example of examples) features(example).forEach((value, i) => { centroid[i] += value; });
    const length = Math.sqrt(centroid.reduce((sum, value) => sum + value * value, 0)) || 1;
    return Int8Array.from(centroid, value => Math.round(127 * value / length));
  });
  function classify(command: string) {
    const vector = features(command);
    const ranked = models.map((model, i) => ({
      id: labels[i], score: vector.reduce((sum, value, index) => sum + value * model[index], 0) / 127,
    })).sort((a, b) => b.score - a.score);
    return ranked[0].score >= 0.30 && ranked[0].score - ranked[1].score >= 0.09 ? ranked[0].id : undefined;
  }
  let correct = 0;
  let acceptedNegatives = 0;
  for (const [command, kind, expected] of naturalCommands) {
    const gold = kind === 'error' ? undefined : kind === 'question' ? 'transfer' : kind === 'confirm' ? expected.toLowerCase() :
      expected === 'Cash' ? 'balance' : expected === 'spent' ? 'analytics' : 'bills';
    const intent = classify(command);
    if (intent === gold) correct++;
    if (!gold && intent) acceptedNegatives++;
  }
  const samples: number[] = [];
  global.gc?.();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 50; i++) {
    for (const [command] of naturalCommands) {
      const start = performance.now();
      classify(command);
      samples.push(performance.now() - start);
    }
  }
  global.gc?.();
  return { correct, total: naturalCommands.length, acceptedNegatives, weightBytes: dimensions * models.length,
    p95Ms: samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.95)],
    retainedHeapDeltaBytes: process.memoryUsage().heapUsed - before };
}

test('informal speech corpus reaches the expected preview, answer or safe stop', async () => {
  if (!process.env.POCHETTE_VOICE_BENCHMARK) {
    const outcomes = await runNaturalCorpus();
    expect(outcomes.filter(result => !result.correct).map(({ command, expected, reply }) => ({ command, expected, reply }))).toEqual([]);
    return;
  }
  const warm = await runNaturalCorpus();
  for (let i = 0; i < 4; i++) await runNaturalCorpus();
  global.gc?.();
  const heapBefore = process.memoryUsage().heapUsed;
  const durations: number[] = [];
  for (let i = 0; i < 50; i++) {
    for (const result of await runNaturalCorpus()) durations.push(result.duration);
  }
  global.gc?.();
  durations.sort((a, b) => a - b);
  console.info(JSON.stringify({
    correct: warm.filter(result => result.correct).length,
    total: warm.length,
    failures: warm.filter(result => !result.correct).map(({ command, reply }) => ({ command, reply })),
    p50Ms: durations[Math.floor(durations.length * 0.5)],
    p95Ms: durations[Math.floor(durations.length * 0.95)],
    retainedHeapDeltaBytes: process.memoryUsage().heapUsed - heapBefore,
    timedCalls: durations.length,
    quantizedPrototype: testQuantizedPrototypes(),
  }));
});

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
  test('inferred phrasing requires the Confirm button even with auto-save enabled', async () => {
    const { session, preferences, state } = setup();
    Object.assign(preferences, { expenseAccount: 'cash', autoSave: true });
    expect(await session.submit('Fifty bucks for fuel')).toMatchObject({ kind: 'confirm', title: 'Expense' });
    expect(await session.submit('yes')).toMatchObject({ kind: 'confirm' });
    expect(state.transactions).toHaveLength(0);
    expect(await session.confirm()).toMatchObject({ kind: 'success' });
    expect(state.transactions[0]).toMatchObject({ amountMinor: 5000, accountId: 'cash', categoryId: 'cat_fuel' });
  });

  test('reordered details and a misspelled account retain the right ledger fields', async () => {
    const { state, approve } = setup();
    await approve('Yesterday I spent $10 from bankk on groceries');
    expect(state.transactions[0]).toMatchObject({ amountMinor: 1000, accountId: 'bank', categoryId: 'cat_groceries' });
    expect(toDateKey(new Date(state.transactions[0].occurredAt))).toBe('2026-12-12');
  });

  test('understands casual answers and personalized account names', async () => {
    const { session, state } = setup();
    state.accounts[0].name = 'Travel Cash';
    state.accounts[1].name = 'Cash';
    expect(await session.submit('Add a grocery expense')).toMatchObject({ kind: 'question' });
    expect(await session.submit('It was twenty dollars')).toMatchObject({ kind: 'question' });
    expect(await session.submit('Using my Trvael Cash wallet')).toMatchObject({ kind: 'confirm' });
    expect(await session.confirm()).toMatchObject({ kind: 'success' });
    expect(state.transactions[0]).toMatchObject({ amountMinor: 2000, accountId: 'cash' });
  });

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
  test('expense understands a custom category and transfer understands conversational wallet directions', async () => {
    const { state, approve } = setup();
    state.categories.push({
      ...state.categories.find(c => c.id === 'cat_groceries')!, id: 'cat_custom_clinic', name: 'Clinic Supplies',
    });
    await approve('I spent $15 on clinic supplies from bank');
    expect(state.transactions[0]).toMatchObject({ categoryId: 'cat_custom_clinic', accountId: 'bank', amountMinor: 1500 });
    await approve('Move $20 out of Bank into Cash');
    expect(state.transactions[0]).toMatchObject({ type: 'transfer', accountId: 'bank', toAccountId: 'cash', amountMinor: 2000 });
  });
  test('recurring income and transfers require confirmation and do not post a one-off transaction', async () => {
    const { state, session, approve } = setup();
    await approve('Schedule a monthly salary of $500 into Bank starting tomorrow');
    expect(state.addRecurringRule).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'income', amountMinor: 50000, accountId: 'bank', frequency: 'monthly',
    }));
    await approve('Schedule a monthly transfer of $20 from Cash to Bank starting tomorrow');
    expect(state.addRecurringRule).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'transfer', amountMinor: 2000, accountId: 'cash', toAccountId: 'bank', frequency: 'monthly',
    }));
    expect(await session.submit('I spent $12 on fuel every month')).toMatchObject({ kind: 'error' });
    expect(state.addTransaction).not.toHaveBeenCalled();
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
    expect(state.addBudget).toHaveBeenCalledWith(expect.objectContaining({ categoryIds: ['cat_groceries'], amountMinor: 30000 }));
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
  test.each([
    ['Add a transaction', '/transaction/new'],
    ['Open income form', '/transaction/new?type=income'],
    ['Open transfer form', '/transaction/new?type=transfer'],
    ['Pull up spending breakdown', '/(tabs)/insights?section=breakdown'],
    ['Open upcoming bills', '/recurring'],
  ])('opens the core destination for %s without saving anything', async (command, route) => {
    const { session, state, options } = setup();
    expect(await session.submit(command)).toMatchObject({ kind: 'answer' });
    expect(options.navigate).toHaveBeenCalledWith(route);
    expect(state.addTransaction).not.toHaveBeenCalled();
  });
  test('go back uses page history and respects authorization', async () => {
    const { options } = setup();
    const goBack = jest.fn(() => true);
    const conversation = createSession({ ...options, goBack });
    expect(await conversation.submit('Go back')).toMatchObject({ kind: 'answer', message: 'Going back.' });
    goBack.mockReturnValue(false);
    expect(await conversation.submit('Previous page')).toMatchObject({ kind: 'answer', message: 'There’s no previous page.' });
    options.authorized.mockReturnValue(false);
    expect(await conversation.submit('Back')).toMatchObject({ kind: 'error' });
    expect(goBack).toHaveBeenCalledTimes(2);
  });
  test('wallet and amount corrections replace the preview without changing the ledger', async () => {
    const { state, session } = setup();
    expect(await session.submit('I spent $10 on fuel from Cash')).toMatchObject({
      kind: 'confirm', details: expect.arrayContaining(['From wallet: Cash · USD']),
    });
    expect(await session.submit('Switch the wallet to Bank')).toMatchObject({
      kind: 'confirm', details: expect.arrayContaining(['From wallet: Bank · USD']),
    });
    expect(await session.submit('Change the amount to fifteen dollars')).toMatchObject({ kind: 'confirm', message: '$15.00' });
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect(await session.confirm()).toMatchObject({ kind: 'success' });
    expect(state.transactions[0]).toMatchObject({ accountId: 'bank', amountMinor: 1500 });
  });
  test('opens the last saved expense in the editor while leaving its data intact', async () => {
    const { state, session, options, approve } = setup();
    await approve('I spent $10 on fuel from Cash');
    expect(await session.submit('Edit my last expense')).toMatchObject({ kind: 'answer' });
    expect(options.navigate).toHaveBeenCalledWith('/transaction/tx0?edit=1');
    expect(state.updateTransaction).not.toHaveBeenCalled();
  });
  test.each([
    ['Could you make the app darker?', 'dark'],
    ['Change my theme to night mode', 'dark'],
    ['Please turn dark mood on', 'dark'],
    ['Dark mode', 'dark'],
    ['Put Pochette in light mode', 'light'],
    ['Go back to light', 'light'],
    ['Switch from dark mode to light mode', 'light'],
    ['Follow my phone’s appearance', 'system'],
    ['Set theme to automatic', 'system'],
  ] satisfies [string, AppearanceMode][])('scores appearance wording and reviews %s before saving', async (text, appearanceMode) => {
    const { session, preferences, state } = setup();
    preferences.autoSave = true;
    expect(await session.submit(text)).toMatchObject({ kind: 'confirm', message: 'Use ' + appearanceMode + ' mode?' });
    expect(await session.submit('yes')).toMatchObject({ kind: 'confirm' });
    expect(state.updateSettings).not.toHaveBeenCalled();
    expect(await session.confirm()).toMatchObject({ kind: 'success' });
    expect(state.updateSettings).toHaveBeenCalledWith({ appearanceMode });
  });
  test.each(['Change my theme', 'Switch to dark or light mode'])('asks for an appearance when %s is unresolved', async text => {
    const { session, state } = setup();
    expect(await session.submit(text)).toMatchObject({
      kind: 'question', details: expect.arrayContaining(['Use dark mode', 'Use light mode']),
    });
    expect(await session.confirm()).toMatchObject({ kind: 'error' });
    expect(await session.submit('The light one')).toMatchObject({ kind: 'confirm', message: 'Use light mode?' });
    expect(state.updateSettings).not.toHaveBeenCalled();
  });
  test.each([
    'I like dark mode', 'My phone is in light mode', 'Do not change my theme to dark',
    'What does dark mode do?', 'Make it dark outside', 'Turn the light on', 'Set up a dark mode shortcut',
    'Bring up the account password', 'Show me the security screen',
  ])('abstains on %s', async text => {
    const { session, state, options } = setup();
    expect(await session.submit(text)).toMatchObject({ kind: 'error' });
    expect(state.updateSettings).not.toHaveBeenCalled();
    expect(options.navigate).not.toHaveBeenCalled();
  });
  test('recognizes a new scored command while asking for an expense detail', async () => {
    const { session, state, options } = setup();
    expect(await session.submit('Add a lunch expense')).toMatchObject({ kind: 'question' });
    expect(await session.submit('Can I see the budget page?')).toMatchObject({ kind: 'answer' });
    expect(options.navigate).toHaveBeenCalledWith('/budgets');
    expect(state.addTransaction).not.toHaveBeenCalled();
  });
  test.each(['Lunch was fifteen from Cash', 'I used Cash to pay fifteen dollars for lunch'])(
    'reviews the amount and account for %s', async command => {
      const { session, state, preferences } = setup();
      preferences.autoSave = true;
      expect(await session.submit(command)).toMatchObject({
        kind: 'confirm', title: 'Expense', details: expect.arrayContaining([expect.stringContaining('Cash')]),
      });
      expect(state.addTransaction).not.toHaveBeenCalled();
      expect(await session.confirm()).toMatchObject({ kind: 'success' });
      expect(state.transactions[0]).toMatchObject({ amountMinor: 1500, accountId: 'cash' });
    },
  );
  test('understands short balance, bill, and navigation questions', async () => {
    const { session, options } = setup();
    expect(await session.submit('How much money is in Cash?')).toMatchObject({ kind: 'answer', message: expect.stringContaining('Cash') });
    expect(await session.submit('Any subscriptions renewing soon?')).toMatchObject({ kind: 'answer' });
    expect(await session.submit('Pull up my budgets')).toMatchObject({ kind: 'answer' });
    expect(options.navigate).toHaveBeenCalledWith('/budgets');
  });
  test('hands-free expense accepts several details, corrections, retry, confirmation and undo', async () => {
    const { options, state, preferences } = setup();
    Object.assign(preferences, { expenseAccount: 'cash', autoSave: true });
    const voice = createSession({ ...options, allowSpokenConfirmation: true, requireTapToConfirm: true, structuredFields: true });
    expect(await voice.submit('Add a lunch expense')).toMatchObject({ field: 'amount' });
    expect(await voice.submit('background chatter')).toMatchObject({ kind: 'question' });
    expect(await voice.submit('It was twelve dollars from Bank yesterday')).toMatchObject({
      kind: 'confirm', details: expect.arrayContaining(['From wallet: Bank · USD', '2026-12-12']),
    });
    for (const command of ['No, I meant fifteen dollars', 'Charge it to Cash', 'Put it under groceries', 'Add a note team lunch']) {
      expect(await voice.submitSpokenReview(command)).toMatchObject({ kind: 'confirm', spokenConfirmation: 'expense' });
    }
    expect(await voice.submitSpokenReview('come firm')).toMatchObject({ kind: 'confirm', retryNotice: expect.any(String) });
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect(await voice.submitSpokenReview('Yes, confirm the expense')).toMatchObject({ kind: 'success' });
    expect(state.transactions[0]).toMatchObject({ amountMinor: 1500, accountId: 'cash', categoryId: 'cat_groceries', notes: 'team lunch' });
    expect(await voice.submit('Undo')).toMatchObject({ kind: 'success' });
    expect(state.deleteTransaction).toHaveBeenCalledTimes(1);
  });

  test('keeps the named wallet when a missing amount arrives after the original command', async () => {
    const { session, state } = setup();
    expect(await session.submit('Add a lunch expense from Bank')).toMatchObject({ kind: 'question' });
    expect(await session.submit('twelve dollars')).toMatchObject({ kind: 'confirm' });
    await session.confirm();
    expect(state.transactions[0]).toMatchObject({ amountMinor: 1200, accountId: 'bank' });
  });

  test('an incomplete wallet name never falls through to the default account', async () => {
    const { session, state, preferences } = setup();
    preferences.expenseAccount = 'cash';
    expect(await session.submit('I spent 12 dollars on lunch from')).toMatchObject({ kind: 'question', details: ['Cash', 'Bank'] });
    expect(await session.submit('Make that fifteen')).toMatchObject({ kind: 'question' });
    expect(await session.submit('Confirm expense')).toMatchObject({ kind: 'question', details: ['Cash', 'Bank'] });
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect(await session.submit('use the second one')).toMatchObject({ kind: 'confirm' });
    await session.confirm();
    expect(state.transactions[0]).toMatchObject({ amountMinor: 1500, merchant: 'lunch', accountId: 'bank' });
  });

  test('an ambiguous amount keeps the draft and a combined correction updates both fields', async () => {
    const { options, state } = setup();
    const voice = createSession({ ...options, allowSpokenConfirmation: true, requireTapToConfirm: true });
    expect(await voice.submit('Add a fuel expense')).toMatchObject({ kind: 'question' });
    expect(await voice.submit('12 or 15')).toMatchObject({ kind: 'question', retryNotice: expect.any(String) });
    expect(await voice.submit('12 from Cash')).toMatchObject({ kind: 'confirm' });
    expect(await voice.submitSpokenReview('Make that 15 dollars from Bank')).toMatchObject({
      kind: 'confirm', message: '$15.00', details: expect.arrayContaining(['From wallet: Bank · USD']),
    });
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect(await voice.submitSpokenReview('Confirm expense')).toMatchObject({ kind: 'success' });
    expect(state.transactions[0]).toMatchObject({ amountMinor: 1500, accountId: 'bank', categoryId: 'cat_fuel' });
  });

  test('short spending questions retain the time period when switching category', async () => {
    const { session, approve } = setup();
    await approve('I spent $15 on coffee from Cash');
    await approve('I spent $10 on fuel from Cash');
    expect((await session.submit('Spending this week')).message).toContain('$25.00');
    expect((await session.submit('How much on coffee today?')).message).toContain('$15.00');
    expect((await session.submit('What about fuel?')).message).toContain('$10.00');
    expect((await session.submit('And groceries last month?')).message).toContain('$0.00');
  });

  test.each(['Coffee five dollars', 'Five dollars coffee', 'I had a coffee for five dollars', 'I just spent $5 on takeout'])(
    'recognizes informal expenses only for review: %s', async command => {
      const { state, preferences, approve } = setup();
      Object.assign(preferences, { expenseAccount: 'cash', autoSave: true });
      await approve(command);
      expect(state.transactions[0]).toMatchObject({ amountMinor: 500, accountId: 'cash', categoryId: 'cat_restaurants' });
    });
  test.each(['Fifteen dollars', 'Should I get coffee for $5', 'I might buy coffee for $5', 'My coffee budget $5', 'Chapter five dollars'])(
    'does not infer a purchase from %s', async command => {
      const { session, state } = setup();
      expect((await session.submit(command)).kind).not.toBe('confirm');
      expect(state.addTransaction).not.toHaveBeenCalled();
    });

  test('a continuous voice session requires the Confirm button for a reviewed expense', async () => {
    const { state, options } = setup();
    const conversation = createSession({ ...options, requireTapToConfirm: true });
    expect(await conversation.submit('I spent $20 on fuel from cash')).toMatchObject({ kind: 'confirm' });
    expect(await conversation.submit('yes')).toMatchObject({ kind: 'confirm' });
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect(await conversation.confirm()).toMatchObject({ kind: 'success' });
    expect(state.addTransaction).toHaveBeenCalledTimes(1);
  });
  test('one explicit spoken confirmation saves the reviewed expense and never saves a second time', async () => {
    const { state, options } = setup();
    const voice = createSession({ ...options, requireTapToConfirm: true, allowSpokenConfirmation: true });
    expect(await voice.submitSpokenReview('Confirm expense')).toMatchObject({ kind: 'error' });
    expect(await voice.submit('I just grabbed coffee for $15 from Cash')).toMatchObject({ spokenConfirmation: 'expense' });
    expect(await voice.submitSpokenReview('yes')).toMatchObject({ kind: 'confirm' });
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect(await voice.submitSpokenReview('Confirm expense')).toMatchObject({ kind: 'success' });
    expect(await voice.submitSpokenReview('Confirm')).toMatchObject({ kind: 'error' });
    expect(state.addTransaction).toHaveBeenCalledTimes(1);
  });
  test('spoken expense confirmation cannot approve a transfer or stale preview', async () => {
    const { state, options } = setup();
    const voice = createSession({ ...options, requireTapToConfirm: true, allowSpokenConfirmation: true });
    expect(await voice.submit('Move $20 from Cash to Bank')).toMatchObject({ kind: 'confirm', spokenConfirmation: 'transfer' });
    expect(await voice.submitSpokenReview('Confirm expense')).toMatchObject({ kind: 'confirm' });
    expect(state.addTransaction).not.toHaveBeenCalled();
    await voice.submit('I spent $10 on fuel from Cash');
    options.authorized.mockReturnValue(false);
    expect(await voice.submitSpokenReview('Confirm expense')).toMatchObject({ kind: 'error' });
    expect(state.addTransaction).not.toHaveBeenCalled();
  });
  test.each([
    ['Move $20 from Cash to Bank', 'transfer'],
    ['I received $25 as salary into Cash', 'income'],
  ])('confirms a reviewed payment by voice: %s', async (command, kind) => {
    const { state, options } = setup();
    const voice = createSession({ ...options, requireTapToConfirm: true, allowSpokenConfirmation: true });
    expect(await voice.submit(command)).toMatchObject({ kind: 'confirm', spokenConfirmation: kind });
    expect(await voice.submitSpokenReview('Confirm expense')).toMatchObject({ kind: 'confirm', spokenConfirmation: kind });
    expect(state.addTransaction).not.toHaveBeenCalled();
    expect(await voice.submitSpokenReview('Confirm ' + kind)).toMatchObject({ kind: 'success' });
    expect(state.addTransaction).toHaveBeenCalledTimes(1);
  });
  test('keeps the same expense preview after misheard confirmation and unusable corrections', async () => {
    const { state, options } = setup();
    const voice = createSession({ ...options, requireTapToConfirm: true, allowSpokenConfirmation: true });
    const preview = await voice.submit('I spent $10 on fuel from Cash');
    for (const text of ['Come firm', 'no', 'Open settings', 'Change the amount to something']) {
      expect(await voice.submitSpokenReview(text)).toEqual({ ...preview, retryNotice: expect.any(String) });
      expect(state.addTransaction).not.toHaveBeenCalled();
    }
    expect(options.navigate).not.toHaveBeenCalled();
    expect(await voice.submitSpokenReview('Confirm expense')).toMatchObject({ kind: 'success' });
    expect(state.addTransaction).toHaveBeenCalledTimes(1);
  });
  test('can cancel a kept expense preview and never refreshes stale details from a misheard confirmation', async () => {
    const { state, options } = setup();
    const voice = createSession({ ...options, requireTapToConfirm: true, allowSpokenConfirmation: true });
    await voice.submit('I spent $10 on fuel from Cash');
    await voice.submitSpokenReview('Come firm');
    expect(await voice.submitSpokenReview('Cancel')).toMatchObject({ kind: 'answer', message: 'Canceled.' });
    expect(await voice.confirm()).toMatchObject({ kind: 'error' });
    await voice.submit('I spent $10 on fuel from Cash');
    state.accounts[0].version++;
    expect(await voice.submitSpokenReview('Come firm')).toMatchObject({ kind: 'error' });
    expect(await voice.confirm()).toMatchObject({ kind: 'error' });
    expect(state.addTransaction).not.toHaveBeenCalled();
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
  test('repairs common financial ASR artifacts and accented homophones', async () => {
    const { session } = setup();
    expect(await session.submit('I sent 15 box on lunch from cache')).toMatchObject({
      kind: 'confirm',
      message: '$15.00',
      details: expect.arrayContaining(['From wallet: Cash · USD']),
    });
    session.cancel();
    expect(await session.submit('Paid for dollars on coffee from cash')).toMatchObject({
      kind: 'confirm',
      message: '$4.00',
      details: expect.arrayContaining(['From wallet: Cash · USD']),
    });
    session.cancel();
    expect(await session.submit('How much i spent on fuel')).toMatchObject({ kind: 'answer' });
  });
  test('matches spaced acronyms and phonetic wallet names without ambiguity', async () => {
    const { session, state } = setup();
    state.accounts.push(
      { ...state.accounts[0], id: 'omt', name: 'OMT', currencyCode: 'USD' },
      { ...state.accounts[0], id: 'byblos', name: 'Byblos', currencyCode: 'USD' },
      { ...state.accounts[0], id: 'whish', name: 'Whish', currencyCode: 'USD' },
    );
    expect(await session.submit('I spent 12 dollars on fuel from o m t')).toMatchObject({
      kind: 'confirm',
      details: expect.arrayContaining(['From wallet: OMT · USD']),
    });
    session.cancel();
    expect(await session.submit('I spent 18 dollars on fuel from bibles')).toMatchObject({
      kind: 'confirm',
      details: expect.arrayContaining(['From wallet: Byblos · USD']),
    });
    session.cancel();
    expect(await session.submit('I spent 25 dollars on fuel from wish')).toMatchObject({
      kind: 'confirm',
      details: expect.arrayContaining(['From wallet: Whish · USD']),
    });
  });
  test('rescues a misheard primary transcript using N-best alternatives while requiring review for writes', async () => {
    const { session, state, preferences } = setup();
    Object.assign(preferences, { autoSave: true, expenseAccount: 'cash' });
    const reply = await session.submit('I spent 15 dollars on few', [
      'I spent 15 dollars on fuel',
    ]);
    expect(reply).toMatchObject({
      kind: 'confirm',
      message: '$15.00',
      details: expect.arrayContaining(['Fuel', 'From wallet: Cash · USD']),
    });
    // Must never auto-save when a secondary hypothesis was chosen.
    expect(state.addTransaction).not.toHaveBeenCalled();
  });

  test('understands shorthand numbers, natural dates, singular currencies, and non-greedy prepositions', async () => {
    const { session, state, preferences, approve } = setup();
    preferences.expenseAccount = 'cash';
    expect(money(normalize('500k LBP'), 'LBP')).toBe(500000);
    expect(money(normalize('1.5 million LBP'), 'LBP')).toBe(1500000);
    expect(money(normalize('half a million LBP'), 'LBP')).toBe(500000);
    expect(money(normalize('a hundred dollars'), 'USD')).toBe(10000);
    expect(money(normalize('twelve fifty dollars'), 'USD')).toBe(1250);
    expect(money(normalize('50 dirham'), 'AED')).toBe(5000);
    expect(money(normalize('100 saudi riyal'), 'SAR')).toBe(10000);
    expect(money(normalize('200 turkish liras'), 'TRY')).toBe(20000);

    const ref = new Date('2026-12-13T12:00:00');
    expect(toDateKey(singleDay('may 5', ref)!)).toBe('2026-05-05');
    expect(toDateKey(singleDay('15th of november', ref)!)).toBe('2026-11-15');
    expect(toDateKey(singleDay('day before yesterday', ref)!)).toBe('2026-12-11');
    expect(toDateKey(singleDay('a week ago', ref)!)).toBe('2026-12-06');
    expect(toDateKey(singleDay('eight days ago', ref)!)).toBe('2026-12-05');

    await approve('I spent $20 on dinner with friends from Cash');
    expect(state.transactions[0]).toMatchObject({ amountMinor: 2000, accountId: 'cash', categoryId: 'cat_restaurants' });

    await approve('I spent $15 on lunch at May Bakery from Cash');
    expect(state.transactions[0]).toMatchObject({ amountMinor: 1500, accountId: 'cash' });

    await approve('I spent 500k liras on groceries from Lira');
    expect(state.transactions[0]).toMatchObject({ amountMinor: 500000, currencyCode: 'LBP', accountId: 'lira' });
  });

  test('splits implicit chained purchases and allows alias auto-save when enabled', async () => {
    const { session, state, preferences } = setup();
    Object.assign(preferences, { expenseAccount: 'cash', autoSave: true });
    // Exact alias auto-saves when user opted in
    expect((await session.submit('I spent $5 on coffee')).kind).toBe('success');
    expect(state.transactions[0]).toMatchObject({ amountMinor: 500, categoryId: 'cat_restaurants' });

    // Implicit chained expense splits cleanly and requires review for each item
    expect((await session.submit('I spent $10 on coffee and $8 on groceries')).kind).toBe('confirm');
    expect((await session.confirm()).kind).toBe('confirm');
    expect((await session.confirm()).kind).toBe('success');
    expect(state.transactions).toHaveLength(3);
  });

  test('edits category, wallet, merchant, date, repeats transactions, and reconciles balance', async () => {
    const { session, state, approve } = setup();
    await approve('I spent $20 on coffee from Cash');
    await approve('Change my last expense category to Groceries');
    expect(state.transactions[0].categoryId).toBe('cat_groceries');
    await approve('Move my last expense to Bank');
    expect(state.transactions[0].accountId).toBe('bank');
    await approve('Rename my last expense to Starbucks');
    expect(state.transactions[0].merchant).toBe('Starbucks');
    await approve('Change my last expense date to May 5');
    expect(toDateKey(new Date(state.transactions[0].occurredAt))).toBe('2026-05-05');

    state.duplicateTransaction = jest.fn(async () => ({ ...state.transactions[0], id: 'tx_dup', version: 1 }));
    await approve('Repeat my last expense');
    expect(state.duplicateTransaction).toHaveBeenCalledWith('tx0');

    state.reconcileAccountBalance = jest.fn(async () => null);
    await approve('Set my Cash balance to $120');
    expect(state.reconcileAccountBalance).toHaveBeenCalledWith('cash', 12000, expect.any(String));
  });

  test('supports goal wallet linking, withdrawals, rich wallets, vehicle miles and fuel liters', async () => {
    const { state, approve } = setup();
    await approve('Add $100 to my vacation savings from Cash');
    expect(state.recordGoalContribution).toHaveBeenCalledWith({ goalId: 'vacation', amountMinor: 10000, accountId: 'cash' });
    await approve('Withdraw $50 from my vacation savings into Cash');
    expect(state.recordGoalContribution).toHaveBeenCalledWith({ goalId: 'vacation', amountMinor: -5000, accountId: 'cash' });

    await approve('Create a bank account called Blom with $500');
    expect(state.addAccount).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Blom', type: 'bank', openingBalanceMinor: 50000, currencyCode: 'USD',
    }));

    state.vehicles[0].mileageUnit = 'mi';
    await approve('Record my Mazda mileage at 1000 miles');
    expect(state.updateVehicle).toHaveBeenCalledWith('mazda', { currentOdometerKm: 1609 });

    await approve('I spent $50 on 40 liters of fuel full tank for my Mazda from Cash');
    expect(state.transactions[0]).toMatchObject({
      vehicleId: 'mazda', vehicleExpenseKind: 'fuel', fuelLiters: 40, isFullTank: true, amountMinor: 5000,
    });
  });

  test('supports IOUs, splits, settlements, recurring confirm/skip, FX rates, investments, and offline Q&A', async () => {
    const { session, state, options, approve } = setup();
    const alex = {
      id: 'p_alex', name: 'Alex', notes: null, avatarColor: '#34A87E', isArchived: false,
      createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', version: 1, deletedAt: null,
    };
    const openIou = {
      id: 'iou_1', personId: 'p_alex', direction: 'owed_to_me' as const,
      originalAmountMinor: 2500, remainingAmountMinor: 2500, currencyCode: 'USD',
      sourceTransactionId: null, note: 'dinner', status: 'open' as const,
      occurredAt: '2026-12-10T12:00:00Z', createdAt: '2026-12-10T12:00:00Z', updatedAt: '2026-12-10T12:00:00Z',
      version: 1, deletedAt: null,
    };
    state.iouPeople = [alex];
    state.iouItems = [openIou];
    state.addIouPerson = jest.fn(async (name: string) => ({ ...alex, id: 'p_' + name.toLowerCase(), name }));
    state.addStandaloneIou = jest.fn(async () => ({ item: openIou, transaction: null }));
    state.addTransactionWithSplits = jest.fn(async () => ({
      transaction: { id: 'tx_split', version: 1 } as unknown as FinanceStoreState['transactions'][0],
      iouItems: [],
    }));
    state.settleIouItem = jest.fn(async () => ({ item: openIou, settlement: {} as never, transaction: null }));

    expect((await session.submit('Who owes me money?')).message).toContain('$25.00');
    expect((await session.submit('How much does Alex owe me?')).message).toContain('Alex owes you $25.00');

    await approve('Alex owes me $30 for concert');
    expect(state.addStandaloneIou).toHaveBeenCalledWith(expect.objectContaining({
      personId: 'p_alex', direction: 'owed_to_me', amountMinor: 3000, currencyCode: 'USD',
    }));

    await approve('Split $60 for dinner with Alex and Sam from Cash');
    expect(state.addTransactionWithSplits).toHaveBeenCalledWith(
      expect.objectContaining({ amountMinor: 6000, accountId: 'cash' }),
      expect.arrayContaining([
        expect.objectContaining({ personId: 'p_alex', amountMinor: 2000 }),
        expect.objectContaining({ personId: 'p_sam', amountMinor: 2000 }),
      ]),
    );

    await approve('Alex paid me back $25 into Cash');
    expect(state.settleIouItem).toHaveBeenCalledWith(expect.objectContaining({
      iouItemId: 'iou_1', amountMinor: 2500, paymentCurrencyCode: 'USD', accountId: 'cash',
    }));

    // Recurring confirm & skip
    state.recurringRules = [{
      id: 'rec_1', title: 'Netflix', type: 'expense', amountMinor: 1500, currencyCode: 'USD',
      categoryId: 'cat_subscriptions', accountId: 'cash', toAccountId: null, frequency: 'monthly',
      customIntervalDays: null, startDate: '2026-12-01', nextDueDate: '2026-12-15', endDate: null,
      reminderDaysBefore: 1, isPaused: false, isSubscription: true, notes: null,
      createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', version: 1, deletedAt: null,
    }];
    state.confirmRecurringOccurrence = jest.fn(async () => ({ id: 'tx_rec', version: 1 } as never));
    await approve('Mark Netflix as paid');
    expect(state.confirmRecurringOccurrence).toHaveBeenCalledWith('rec_1', '2026-12-15');
    await approve('Skip my Netflix payment');
    expect(state.skipRecurringOccurrence).toHaveBeenCalledWith('rec_1', '2026-12-15');

    // FX rate set, query & conversion
    state.exchangeRates = [{
      id: 'fx_1', fromCurrency: 'USD', toCurrency: 'LBP', rate: 89500, rateDate: '2026-12-13',
      source: 'manual', updatedAt: '2026-12-13T00:00:00Z', deletedAt: null,
    }];
    expect((await session.submit('What is the USD to LBP rate?')).message).toContain('89500');
    expect((await session.submit('Convert $10 to LBP')).message).toContain('895,000');
    await approve('Set the USD to LBP rate to 90,000');
    expect(state.setExchangeRate).toHaveBeenCalledWith('USD', 'LBP', 90000, 'manual');

    // New routes
    await session.submit('Open splits');
    await session.submit('Open investments');
    await session.submit('Open Ask Pochette');
    await session.submit('Scan a receipt');
    expect(options.navigate).toHaveBeenCalledWith('/ious');
    expect(options.navigate).toHaveBeenCalledWith('/investments/overview');
    expect(options.navigate).toHaveBeenCalledWith('/assistant');
    expect(options.navigate).toHaveBeenCalledWith('/transaction/new?mode=detailed');

    // Investments & offline NLU fallback
    const richSession = createSession({
      ...options,
      getPortfolio: () => ({
        totalBaseMinor: 1250000, totalUsd: 12500, binanceBaseMinor: 0, manualBaseMinor: 1250000,
        totalCostBasisBaseMinor: 1000000, totalGainBaseMinor: 250000, totalGainPct: 25,
        valuedManualItems: [{
          item: {
            id: 'inv1', name: 'Bitcoin', symbol: 'BTC', assetClass: 'crypto', quantity: 0.2,
            avgBuyPriceUsd: 50000, currentValueMinor: 1250000, costBasisMinor: 1000000, currencyCode: 'USD',
            notes: null, createdAt: '2026-01-01', updatedAt: '2026-12-13', version: 1, deletedAt: null,
          } as never,
          valueUsd: 12500, valueBaseMinor: 1250000, costBasisBaseMinor: 1000000,
          gainBaseMinor: 250000, gainPct: 25, livePriceUsd: 62500, change24hPct: 2, isLivePriced: true,
        }],
        allocation: [{ assetClass: 'crypto', label: 'Crypto', valueBaseMinor: 1250000, sharePct: 100, color: '#F7931A' }],
        trendPoints: [], hasAnyInvestments: true, missingUsdRate: false,
      }),
      askOffline: (q) => q.toLowerCase().includes('afford')
        ? { message: 'Yes, you can comfortably afford $300 based on your available balance.' }
        : null,
    });
    expect((await richSession.submit('What is my portfolio worth?')).message).toContain('$12,500.00');
    expect((await richSession.submit('How much Bitcoin do I have?')).message).toContain('Bitcoin');
    expect((await richSession.submit('Can I afford a $300 trip?')).message).toContain('comfortably afford');
    expect((await richSession.submit('What is the weather today?')).kind).toBe('error');
  });
});
