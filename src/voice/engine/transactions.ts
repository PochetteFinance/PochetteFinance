import type { Account, Category, Transaction, VehicleExpenseKind } from '@/types/domain';
import type { CreateTransactionInput } from '@/types/store';
import { validateTransactionInput } from '@/db/ledger';
import { toDateKey } from '@/utils/date';
import { convertMinorAmount, formatMoney, resolveExchangeRate } from '@/utils/money';
import { action, type Context, Missing, navigation, plan, query, VoiceError } from './types';
import { contains, currency, datePattern, dateRange, matchCategory, matchNamed, money, normalize, numberValue, periodPattern, singleDay, stripMoney } from './language';

const active = <T extends { isArchived: boolean; deletedAt: string | null }>(item: T) => !item.deletedAt && !item.isArchived;
const options = <T extends { name: string }>(items: T[]) => items.slice(0, 8).map(item => item.name);
const accountPart = /\b(?:from|using|with|into|via|out of|in)\s+(?:my |the )?(.+)$/;
const clippedAccount = /\b(?:from|using|with|into|via|out of|in)(?: my| the)?$/;
const notePart = /\b(?:with (?:a )?note|note|notes|memo)(?: saying| that| of)? (.+)$/;
const dateWithPreposition = new RegExp('(?:\\bon\\s+)?' + datePattern.source);

export function accountFor(ctx: Context, type: 'income' | 'expense' | 'transfer', code: string | undefined, request?: string, destination = false) {
  const { state, fields, prefs } = ctx;
  const all = state.accounts.filter(active);
  const accounts = all.filter(a => !code || a.currencyCode === code);
  if (!accounts.length) throw new VoiceError(code ? 'No active ' + code + ' account. Create one or use another currency.' : 'Create an account first.');
  const key = destination ? 'destination' : 'account';
  const label = destination ? 'Which account should receive it?' : 'Which account should I use?';
  const requested = fields[key] ?? request;
  if (requested) {
    const value = normalize(requested).replace(/^(?:(?:my|the) )+/, '');
    const rawName = value.replace(/\s+(?:account|wallet)$/, '');
    const name = /^[a-z](?: [a-z]){2,4}$/.test(rawName) ? rawName.replace(/\s+/g, '') : rawName;
    let found: Account | undefined;
    try {
      // Resolve the full name before treating "wallet" or "account" as a descriptor.
      // A shorter account name must not win just because it appears inside a typo.
      found = matchNamed(value, all.filter(a => normalize(a.name) === value), false) ??
        matchNamed(name, all.filter(a => normalize(a.name) === name), false);
      // Only repair a typo in the isolated account name. A longer phrase
      // might include an additional payee, amount, or account.
      if (!found && (type !== 'transfer' || fields[key]) && !/\b(?:and|or|from|to)\b/.test(value)) {
        found = matchNamed(name, all.filter(a => normalize(a.name).split(' ').length === name.split(' ').length));
      }
    } catch {
      throw new Missing(key, label, options(accounts));
    }
    if (found && code && code !== found.currencyCode) throw new Missing(key, 'Choose an account in ' + code + '.', options(accounts));
    if (!found) throw new Missing(key, label, options(accounts));
    return found;
  }
  if (type !== 'transfer') {
    const preferred = accounts.find(a => a.id === (type === 'income' ? prefs.incomeAccount : prefs.expenseAccount));
    if (preferred) return preferred;
    if (accounts.length === 1) return accounts[0];
  }
  throw new Missing(key, label, options(accounts));
}

export function categoryFor(ctx: Context, type: 'income' | 'expense', text: string) {
  const list = ctx.state.categories.filter(c => active(c) && c.kind === type);
  const name = ctx.fields.category ?? text;
  if (ctx.fields.category && normalize(ctx.fields.category) === 'uncategorized') return undefined;
  let found: Category | undefined;
  try { found = matchCategory(name, list); } catch { /* ask for a unique choice */ }
  if (found || !list.length) return found;
  throw new Missing('category', 'Which category fits?', [...new Set(list.map(category => category.name)), 'Uncategorized']);
}

export function vehicleFor(ctx: Context, required: boolean) {
  const vehicles = ctx.state.vehicles.filter(active);
  if (!vehicles.length) {
    if (required) throw new VoiceError('Add a vehicle first.');
    return;
  }
  const text = ctx.fields.vehicle ?? ctx.text;
  try {
    const found = matchNamed(text, vehicles, Boolean(ctx.fields.vehicle));
    if (found) return found;
    const byMake = vehicles.filter(v => [v.make, v.model].some(part => contains(text, normalize(part))));
    if (byMake.length === 1) return byMake[0];
    if (!byMake.length && !required && !ctx.fields.vehicle) return;
  } catch { /* ask for a unique choice */ }
  throw new Missing('vehicle', 'Which vehicle?', options(vehicles));
}

export const vehicleKinds: [RegExp, VehicleExpenseKind][] = [
  [/\b(fuel|gas|petrol|gasoline|diesel)\b/, 'fuel'], [/\boil change\b/, 'oil_change'],
  [/\b(tires|tyres)\b/, 'tires'], [/\bmaintenance\b/, 'maintenance'], [/\brepair\b/, 'repair'],
  [/\binsurance\b/, 'insurance'], [/\bregistration\b/, 'registration'], [/\bparking\b/, 'parking'], [/\bcar wash\b/, 'wash'],
];

function entryDay(text: string, now: Date) {
  const day = singleDay(text, now);
  if (!day && /\b(ago|last|next|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)\b/.test(text)) {
    throw new Missing('date', 'Which date? Use today, yesterday or YYYY-MM-DD.');
  }
  if (day && toDateKey(day) > toDateKey(now)) throw new VoiceError('Use a recurring reminder for future payments.');
  return day ?? now;
}

function cleanMerchant(text: string) {
  return stripMoney(text).replace(/^(?:(?:i|just|have|spent|paid|received|earned|got|made|an?|record|put|add|log|create|track|new|for|on|under|as|expense|income|of|the|at|my) )+/g, '')
    .replace(/\b(?:expense|income|of|at|for|under|on)\b$/g, '').trim();
}

function prepareEntry(ctx: Context, type: 'expense' | 'income' | 'transfer') {
  const { text, fields, prefs, state, now } = ctx;
  const notes = fields.note ?? text.match(notePart)?.[1];
  const body = text.replace(notePart, '').trim();
  if (/\b(?:recurring|weekly|biweekly|monthly|quarterly|yearly|every (?:day|week|month|quarter|year))\b/.test(body)) {
    throw new VoiceError('To schedule this, say “Schedule a monthly expense, income, or transfer” with the details.');
  }
  if (fields.date && !singleDay(fields.date, now)) throw new Missing('date', 'Use today, yesterday or YYYY-MM-DD.');
  const day = entryDay(fields.date ?? body, now);
  const dated = body.replace(dateWithPreposition, '').replace(/\s+/g, ' ').trim();
  const transfer = type === 'transfer';
  const routing = transfer ? dated.match(/\b(?:from|out of) (.+?) (?:to|into) (.+)$/) : undefined;
  const accountBeforePurpose = transfer ? undefined : dated.match(/^(.*?)\b(from|using|via|out of) (.+?) (for|on|under|at) (.+)$/);
  const source = transfer ? routing?.[1] ?? dated.match(/\b(?:from|out of) (.+)$/)?.[1] :
    accountBeforePurpose?.[3] ?? dated.match(accountPart)?.[1];
  const destination = transfer ? routing?.[2] ?? dated.match(/\b(?:to|into) (.+)$/)?.[1] : undefined;
  const description = (transfer ? dated.replace(/\b(?:from|out of|to|into) .+$/, '') :
    accountBeforePurpose ? [accountBeforePurpose[1], accountBeforePurpose[4], accountBeforePurpose[5]].join(' ') :
      dated.replace(accountPart, '').replace(clippedAccount, '')).trim();
  const amountText = fields.amount ?? description;
  const explicitCode = fields.currency ?? currency(amountText) ?? currency(description);
  const code = explicitCode ?? (!source && !fields.account ? prefs.currency : undefined);
  if (!/\bcents?\b/.test(amountText) && !numberValue(amountText)) {
    throw new Missing('amount', type === 'expense' ? 'How much did you spend?' : type === 'transfer' ? 'How much should I transfer?' : 'How much did you receive?');
  }
  // Android may finalize before the last word of "from Cash". A clipped
  // wallet instruction must never fall through to a preferred account.
  if (!transfer && !fields.account && clippedAccount.test(dated)) {
    throw new Missing('account', 'Which account should I use?', options(state.accounts.filter(a => active(a) && (!explicitCode || a.currencyCode === explicitCode))));
  }
  const account = accountFor(ctx, type, code, source);
  const amountMinor = money(amountText, account.currencyCode);
  const label = formatMoney(amountMinor, account.currencyCode);
  const input: CreateTransactionInput = {
    type, amountMinor, accountId: account.id, currencyCode: account.currencyCode,
    merchant: 'Transfer', occurredAt: day.toISOString(), notes,
  };
  const walletLabel = type === 'income' ? 'To wallet: ' : 'From wallet: ';
  const details: string[] = [walletLabel + account.name + ' · ' + account.currencyCode, toDateKey(day)];
  let canAuto = false;
  if (transfer) {
    const to = accountFor(ctx, 'transfer', undefined, destination, true);
    if (to.id === account.id) throw new Missing('destination', 'Choose a different destination account.');
    const rate = resolveExchangeRate(account.currencyCode, to.currencyCode, state.exchangeRates);
    const credit = convertMinorAmount(amountMinor, account.currencyCode, to.currencyCode, rate?.rate);
    if (!credit || !Number.isSafeInteger(credit)) throw new VoiceError('Set an exchange rate first or transfer between accounts in the same currency.');
    input.toAccountId = to.id;
    input.toAmountMinor = credit;
    input.toCurrencyCode = to.currencyCode;
    details.push('To ' + to.name + ' · ' + formatMoney(credit, to.currencyCode), 'Internal ledger transfer only');
  } else {
    const merchant = description.match(/\b(?:at|merchant|to) (.+?)(?: (?:for|on|under) |$)/)?.[1];
    const category = categoryFor(ctx, type, description);
    const kind = vehicleKinds.find(([test]) => test.test(description))?.[1];
    const mustLink = /\b(my car|my vehicle|for my|oil change)\b/.test(description) && !!kind && state.vehicles.some(active);
    const vehicle = type === 'expense' ? vehicleFor(ctx, mustLink) : undefined;
    const short = cleanMerchant(description);
    input.merchant = merchant || (short && !/^(expense|income|spent|paid|received|add|record|log|new|my|for|a)$/.test(short) ? short : category?.name ?? type);
    if (category?.parentId) input.subcategoryId = category.id;
    input.categoryId = category?.parentId ?? category?.id;
    if (vehicle) {
      input.vehicleId = vehicle.id;
      input.vehicleExpenseKind = kind ?? 'other';
      details.push(vehicle.name);
    }
    details.push(category?.name ?? 'Uncategorized');
    if (normalize(input.merchant) !== normalize(category?.name ?? '')) details.push(input.merchant);
    canAuto = Boolean(!notes && !vehicle && !fields.amount && !fields.category && !fields.account &&
      category && short === normalize(category.name) && explicitCode &&
      account.id === (type === 'income' ? prefs.incomeAccount : prefs.expenseAccount) &&
      !source && !/\b(?:not|instead|maybe|about|approximately|around|or|except|next|last)\b/.test(text) &&
      !state.transactions.some(tx => !tx.deletedAt && tx.accountId === account.id && tx.type === type &&
        tx.amountMinor === amountMinor && Math.abs(now.getTime() - Date.parse(tx.createdAt)) < 60000));
  }
  if (notes) details.push('Note · ' + notes);
  validateTransactionInput(input, state.accounts);
  const fingerprint = { ...input, occurredAt: toDateKey(day), version: account.version };
  return plan(transfer ? 'Transfer' : type === 'expense' ? 'Expense' : 'Income', label, details, fingerprint, async () => {
    const created = await state.addTransaction(input);
    return {
      message: 'Recorded ' + label + ' ' + type + ' in ' + account.name + '.',
      undo: async latest => {
        const saved = latest.transactions.find(t => t.id === created.id);
        if (!saved || saved.version !== created.version) throw new VoiceError('This entry changed. Review it in Activity.');
        await latest.deleteTransaction(created.id);
      },
    };
  }, canAuto);
}

function findTransactions({ text, state, now }: Context) {
  const day = datePattern.test(text) || periodPattern.test(text) ? dateRange(text, now) : null;
  const type = /\bexpenses?\b/.test(text) ? 'expense' : /\bincome\b/.test(text) ? 'income' : /\btransfers?\b/.test(text) ? 'transfer' : undefined;
  const filter = text.replace(periodPattern, ' ').replace(datePattern, ' ')
    .replace(/\b(?:find|search|all|payments?|show|my|me|list|from|for|on|to|delete|remove|last|latest|undo|expense[s]?|income|transfers?|transactions?|the|of|in|at|change|update|edit|yesterdays)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const category = filter ? matchCategory(filter, state.categories) : undefined;
  const results = state.transactions.filter(tx => {
    if (tx.deletedAt || type && tx.type !== type) return false;
    const ms = Date.parse(tx.occurredAt);
    if (day && !(ms >= Date.parse(day.startIso) && ms <= Date.parse(day.endIso))) return false;
    if (!filter) return true;
    return (category && (tx.subcategoryId === category.id || tx.categoryId === category.id) && contains(filter, normalize(category.name))) ||
      normalize([tx.merchant, tx.notes, ...tx.tags].join(' ')).includes(filter);
  }).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  return /\b(last|latest) (?:transaction|expense|income|transfer)\b/.test(text) ? results.slice(0, 1) : results;
}
function row(tx: Transaction) {
  return [tx.merchant, formatMoney(tx.amountMinor, tx.currencyCode), toDateKey(tx.occurredAt)].join(' · ');
}
function changeTransaction(ctx: Context, operation: 'delete' | 'amount' | 'note') {
  const { state, fields, text } = ctx;
  if (/\b(all|every|bulk|transactions|expenses)\b/.test(text)) throw new VoiceError('Change one transaction at a time.');
  const target = operation === 'amount' ? text.split(' to ')[0] : operation === 'note' ?
    text.match(/\b(?:last|latest) (?:transaction|expense|income|transfer)\b/)?.[0] : text;
  if (!target) throw new VoiceError('Say which entry needs the note, for example “add a note to my last expense”.');
  const results = findTransactions({ ...ctx, text: target });
  if (!results.length) throw new VoiceError('No matching transaction found.');
  const tx = results.length === 1 ? results[0] : results.find((t, i) => normalize((i + 1) + '. ' + row(t)) === fields.transaction);
  if (!tx) throw new Missing('transaction', 'Which transaction?', results.slice(0, 6).map((t, i) => (i + 1) + '. ' + row(t)));
  if (tx.type === 'adjustment' || tx.recurringId || tx.savingsGoalId) throw new VoiceError('Review this linked entry in Activity.');
  const account = state.accounts.find(a => a.id === tx.accountId && active(a));
  if (!account) throw new VoiceError('The original account is unavailable.');
  const identity = [tx.id, tx.version];
  if (operation === 'delete') {
    return plan('Delete transaction', row(tx), [account.name], identity, async () => {
      await state.deleteTransaction(tx.id);
      return { message: 'Deleted ' + tx.merchant + '.', undo: async latest => {
        if (latest.undoToast?.transactionId !== tx.id) throw new VoiceError('That deletion can no longer be undone here.');
        await latest.restoreTransaction(tx.id);
      } };
    });
  }
  if (operation === 'amount' && tx.type === 'transfer') throw new VoiceError('Edit the transfer and its destination amount in Activity.');
  const notes = fields.note ?? text.match(/\b(?:saying|that says|reading) (.+)$/)?.[1];
  if (operation === 'note' && !notes) throw new Missing('note', 'What should the note say?');
  const patch = operation === 'note' ? { notes: [tx.notes, notes].filter(Boolean).join('\n') } :
    { amountMinor: money(fields.amount ?? text.split(' to ')[1] ?? '', tx.currencyCode) };
  const details = operation === 'note' ? [account.name, 'Append · ' + notes] : [account.name, 'New amount · ' + formatMoney(patch.amountMinor!, tx.currencyCode)];
  return plan(operation === 'amount' ? 'Change amount' : 'Add note', row(tx), details, [identity, patch], async () => {
    const updated = await state.updateTransaction(tx.id, patch);
    return { message: 'Updated ' + tx.merchant + '.', undo: async latest => {
      if (latest.transactions.find(t => t.id === tx.id)?.version !== updated.version) throw new VoiceError('That entry changed. Open Activity to review it.');
      await latest.updateTransaction(tx.id, operation === 'note' ? { notes: tx.notes } : { amountMinor: tx.amountMinor });
    } };
  });
}

export const transactions = [
  navigation({ id: 'open.wallet', category: 'Accounts and wallets', description: 'Open a wallet by name.',
    examples: ['Open my Cash wallet'], patterns: [/^open (?:my )?(.+) wallet$/], required: ['account'],
    run: (ctx) => {
      const account = accountFor(ctx, 'transfer', undefined, ctx.text.match(/^open (?:my )?(.+) wallet$/)?.[1]);
      ctx.navigate('/accounts/' + encodeURIComponent(account.id));
      return { kind: 'answer', message: 'Opening your wallet.' };
    } }),
  navigation({ id: 'transaction.open.edit', category: 'Expenses', description: 'Open the edit form for your latest matching transaction.',
    examples: ['Edit my last expense', 'Edit my latest transaction'],
    patterns: [/^(?:edit|open (?:the )?edit form for) (?:my |the )?(?:last|latest) (?:expense|income|transfer|transaction)$/],
    required: [],
    run: ctx => {
      if (ctx.state.settings.hideBalances) throw new VoiceError('Show balances before opening an expense for editing.');
      const text = ctx.text.replace(/^open (?:the )?edit form for /, '');
      const tx = findTransactions({ ...ctx, text })[0];
      if (!tx) return { kind: 'error', message: 'No matching transaction found.' };
      ctx.navigate('/transaction/' + encodeURIComponent(tx.id) + '?edit=1');
      return { kind: 'answer', message: 'Opening the transaction editor.' };
    },
  }),
  action({ id: 'transaction.delete', category: 'Expenses', description: 'Review and delete one matching transaction.', risk: 'destructive',
    examples: ['Delete the fuel expense from yesterday', 'Undo my last transaction'], patterns: [/^(?:delete|undo|remove)\b.*\b(?:expense|transaction|income|transfer)\b/],
    required: ['transaction'], optional: ['date', 'merchant'], prepare: ctx => changeTransaction(ctx, 'delete') }),
  action({ id: 'transaction.note', category: 'Expenses', description: 'Append a note to one recent entry.',
    examples: ['Add a note to my last expense'], patterns: [/^(?:add|append|write|put)\b.*\bnote\b.*\b(?:last|latest)\b/],
    required: ['transaction', 'note'], prepare: ctx => changeTransaction(ctx, 'note') }),
  action({ id: 'transaction.edit', category: 'Expenses', description: 'Review and change the amount of one entry.',
    examples: ['Change my last expense to $25'], patterns: [/^(?:edit|change|update)\b.*\b(?:income|transaction|expense)\b/],
    required: ['transaction', 'amount'], prepare: ctx => changeTransaction(ctx, 'amount') }),
  action({ id: 'transfer', category: 'Transfers', description: 'Move funds between two local ledger accounts.',
    examples: ['Transfer $200 from bank to cash'], patterns: [/^(?:move|transfer)\b/, /^(?:add|record|log) (?:a )?transfer\b/], required: ['amount', 'account', 'destination'],
    optional: ['currency', 'date', 'note'], prepare: ctx => prepareEntry(ctx, 'transfer') }),
  action({ id: 'income', category: 'Income', description: 'Record income in an account.', risk: 'low',
    examples: ['I received $1,500 as salary'], patterns: [/^(?:i )?(?:received|got paid|earned|made)\b/, /^(?:log|record|add|put|create)\b.*\b(?:salary|income|paycheck)\b/],
    required: ['amount', 'account'], optional: ['currency', 'category', 'merchant', 'date', 'note'], prepare: ctx => prepareEntry(ctx, 'income') }),
  action({ id: 'vehicle.expense', category: 'Vehicle expenses', description: 'Log fuel or service for a vehicle.', risk: 'low',
    examples: ['I spent $50 on fuel for my Mazda', 'Record an oil change'], patterns: [/^(?:i )?(?:spent|paid|record|add|log|put)\b.*\b(?:gas|petrol|fuel|oil change|car wash|repair|maintenance|tires|parking)\b/],
    required: ['amount', 'account'], optional: ['vehicle', 'currency', 'category', 'merchant', 'date', 'note'], prepare: ctx => prepareEntry(ctx, 'expense') }),
  action({ id: 'expense', category: 'Expenses', description: 'Add a purchase to a local account.', risk: 'low',
    examples: ['I spent 50 dollars on groceries', 'Add a $12 lunch expense', 'Add 500,000 Lebanese pounds for groceries'],
    patterns: [/^(?:i )?(?:spent|paid|bought|purchased)\b/, /^(?:log|record|add|put|create|track|new)\b.*(?:\b(?:expense|purchase|payment|lunch|groceries|coffee|dinner|breakfast|food|bill)\b|[$€£¥]|\d|\b(?:for|under|on)\b)/],
    required: ['amount', 'account'], optional: ['currency', 'category', 'merchant', 'date', 'note'], prepare: ctx => prepareEntry(ctx, 'expense') }),
];

export const history = query({ id: 'transaction.search', category: 'Expenses', description: 'Look up recent entries by merchant, category, or time.',
  examples: ['Show my last transaction', 'Find all my Netflix payments', 'Show transactions from last week'],
  patterns: [/^(?:show|find|list|search)\b.*\b(?:transactions?|expenses?|payments?|transfers?|income)\b/],
  required: [], optional: ['date', 'merchant', 'category'],
  run: ctx => {
    const results = findTransactions(ctx);
    if (!results.length) return { kind: 'answer', message: 'No matching transactions.' };
    return results.length === 1 ? { kind: 'answer', message: row(results[0]) } :
      { kind: 'answer', message: results.length + ' matching transactions.', details: results.slice(0, 10).map(row) };
  },
});
