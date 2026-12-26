import type { AppearanceMode, RecurrenceFrequency } from '@/types/domain';
import type { CreateRecurringRuleInput } from '@/types/store';
import { toDateKey } from '@/utils/date';
import { formatMoney } from '@/utils/money';
import { CURRENCIES } from '@/utils/currencies';
import { currency, datePattern, matchCategory, matchNamed, money, normalize, numberValue, singleDay, stripMoney } from './language';
import { accountFor, categoryFor, vehicleFor } from './transactions';
import { action, type Context, Missing, navigation, plan, VoiceError } from './types';

const routes: [string, string, string][] = [
  ['home', '/(tabs)', 'home|dashboard'],
  ['activity', '/(tabs)/activity', 'activity|transactions|transaction history|recent activity|transaction list'],
  ['insights', '/(tabs)/insights', 'analytics|insights'],
  ['more', '/(tabs)/more', 'more'],
  ['accounts', '/accounts', 'accounts|wallets?|bank accounts'],
  ['budgets', '/budgets', 'budgets?'],
  ['goals', '/goals', '(?:savings? )?goals'],
  ['vehicles', '/vehicles', '(?:vehicle|car) analytics|vehicles|cars'],
  ['recurring payments', '/recurring', 'recurring payments|reminders|bills|upcoming bills|upcoming reminders|reminders widget'],
  ['reports', '/reports', '(?:monthly )?reports'],
  ['settings', '/settings', 'settings|preferences'],
  ['categories', '/settings/categories', 'categories'],
  ['currencies', '/settings/currencies', 'currencies|exchange rates'],
  ['notifications', '/settings/notifications', 'notifications'],
  ['export', '/settings/backup', '(?:backup|export)(?: page)?'],
  ['voice settings', '/settings/voice', '(?:pochette )?voice settings'],
  ['voice practice', '/settings/voice-practice', 'voice practice|voice tutorial|voice lessons'],
  ['help', '/settings/help', 'help|support'],
];
export const destinations = [
  navigation({
    id: 'open.add.transaction', category: 'Navigation', description: 'Open the transaction editor to enter the details yourself.',
    patterns: [/^(?:add|create|start) (?:a |an )?(?:new )?transaction$/, /^(?:open|show(?: me)?) (?:the )?(?:add transaction|new transaction|transaction editor|quick expense(?: widget)?)$/],
    examples: ['Add a transaction', 'Open quick expense'], required: [],
    run: ctx => { ctx.navigate('/transaction/new'); return { kind: 'answer', message: 'Opening Add Transaction.' }; },
  }),
  ...(['expense', 'income', 'transfer'] as const).map(type => navigation({
    id: 'open.form.' + type, category: 'Navigation', description: 'Open the ' + type + ' form.',
    patterns: [new RegExp('^(?:open|show(?: me)?) (?:the )?(?:new |add )?' + type + ' (?:form|editor)$')],
    examples: ['Open ' + type + ' form'], required: [],
    run: ctx => {
      ctx.navigate('/transaction/new?type=' + type);
      return { kind: 'answer', message: 'Opening the ' + type + ' form.' };
    },
  })),
  ...([
    ['overview', 'insights overview|monthly spending|month spending(?: widget)?'],
    ['trends', 'trends|spending trends'],
    ['breakdown', 'breakdown|spending breakdown|category breakdown'],
    ['findings', 'findings|spending findings'],
  ] as const).map(([name, aliases]) => navigation({
    id: 'open.insights.' + name, category: 'Navigation', description: 'Open Insights ' + name + '.',
    patterns: [new RegExp('^(?:open|go to|take me to|show(?: me)?) (?:the |my )?(?:' + aliases + ')$')],
    examples: ['Open ' + (name === 'overview' ? 'Insights overview' : name)], required: [],
    run: ctx => {
      ctx.navigate('/(tabs)/insights?section=' + name);
      return { kind: 'answer', message: 'Opening Insights ' + name + '.' };
    },
  })),
  navigation({ id: 'back', category: 'Navigation', description: 'Return to the previous page.',
    patterns: [/^(?:back|go back(?: a page)?|previous (?:page|screen)|go to the previous (?:page|screen)|take me back)$/],
    examples: ['Go back', 'Previous page'], required: [],
    run: ctx => ({ kind: 'answer', message: ctx.goBack?.() ? 'Going back.' : 'There’s no previous page.' }),
  }),
  navigation({ id: 'guide', category: 'Navigation', description: 'Explore commands and practice with examples.',
    patterns: [/^(?:what can you do|help(?: me.*)?|how (?:can|do) i .+|(?:show|tell) me how .+|(?:show|open) (?:the )?(?:voice|assistant) guide)$/],
    examples: ['What can you do?', 'Help me add an expense'], required: [],
    run: ctx => { ctx.navigate('/settings/voice-guide'); return { kind: 'answer', message: 'Opening the voice guide.' }; },
  }),
  ...routes.map(([label, path, names]) => navigation({
    id: 'open.' + label.replace(/ /g, '.'), category: 'Navigation', description: 'Open ' + label + '.',
    patterns: [new RegExp('^(?:open|go(?: to)?|take me to|show(?: me)?|navigate to) (?:my |the )?(?:' + names + ')$')],
    examples: ['Open ' + label], required: [],
    run: ctx => { ctx.navigate(path); return { kind: 'answer', message: 'Opening ' + label + '.' }; },
  })),
];

function amount(ctx: Context, existing?: string, text = ctx.text) {
  const source = ctx.fields.amount ?? text;
  const code = existing ?? currency(source) ?? currency(text) ?? ctx.prefs.currency ?? ctx.state.settings.baseCurrency;
  if (!ctx.fields.amount && !/\bcents?\b/.test(text) && !numberValue(text)) throw new Missing('amount', 'What amount should I use?');
  return { amountMinor: money(source, code), currencyCode: code };
}

function title(value: string) {
  const name = value.trim();
  if (!name || name.length > 60 || !/[\p{L}]/u.test(name)) throw new Missing('name', 'What short name should I use?');
  return name[0].toUpperCase() + name.slice(1);
}

function wallet(ctx: Context) {
  const { state, fields, text } = ctx;
  const proposed = fields.name ?? text.match(/\b(?:called|named|for) (.+?)(?: in .+)?$/)?.[1] ?? '';
  const name = title(proposed);
  const currencyCode = currency(text) ?? ctx.prefs.currency ?? state.settings.baseCurrency;
  if (!Object.prototype.hasOwnProperty.call(CURRENCIES, currencyCode)) throw new VoiceError('Choose a supported currency.');
  if (state.accounts.some(a => !a.deletedAt && normalize(a.name) === normalize(name))) throw new VoiceError('That account already exists.');
  const input = { name, currencyCode, type: 'cash' as const, openingBalanceMinor: 0 };
  return plan('New wallet', name, ['Cash · ' + currencyCode, 'Opening balance · ' + formatMoney(0, currencyCode)], input, async () => {
    await state.addAccount(input);
    return { message: 'Created ' + name + '.' };
  });
}

export function budgetMatch(ctx: Context) {
  const text = ctx.fields.budget ?? ctx.text;
  const period = ctx.text.match(/\b(weekly|monthly)\b/)?.[0] as 'weekly' | 'monthly' | undefined;
  const choices = ctx.state.budgets.filter(b => b.isActive && !b.deletedAt && (!period || b.period === period));
  const category = matchCategory(text, ctx.state.categories.filter(c => c.kind === 'expense' && !c.deletedAt && !c.isArchived));
  const overall = /\b(overall|total|general)\b/.test(text);
  const byName = matchNamed(text, choices, false);
  const byCategory = choices.filter(b => (category && b.categoryIds.includes(category.parentId ?? category.id)) || (overall && b.categoryIds.length === 0));
  if ((!byName && byCategory.length > 1) || (byName && byCategory.length && !byCategory.includes(byName))) {
    throw new Missing('budget', 'Which budget?', choices.slice(0, 8).map(b => b.name));
  }
  return { period, budget: byName ?? byCategory[0], category, overall, choices };
}

function setBudget(ctx: Context) {
  const { state, text } = ctx;
  const { period, budget, category, overall, choices } = budgetMatch(ctx);
  const delta = /^(?:increase|raise|reduce|decrease)\b/.test(text);
  if (delta && /\bto\b/.test(text)) throw new VoiceError('Say “increase by” or “set to” for this budget.');
  if (!budget && (delta || !category && !overall)) {
    throw new Missing('budget', delta ? 'Which existing budget?' : 'Which category or overall budget?',
      delta ? choices.map(b => b.name) : ['Overall', ...state.categories.filter(c => c.kind === 'expense' && !c.deletedAt && !c.isArchived && !c.parentId).slice(0, 7).map(c => c.name)]);
  }
  const { amountMinor, currencyCode } = amount(ctx, budget?.currencyCode);
  if (budget) {
    const updated = delta ? budget.amountMinor + (/^(?:reduce|decrease)/.test(text) ? -amountMinor : amountMinor) : amountMinor;
    if (!Number.isSafeInteger(updated) || updated <= 0) throw new VoiceError('Choose a positive limit.');
    return plan('Update budget', budget.name, [budget.period, formatMoney(budget.amountMinor, currencyCode) + ' → ' + formatMoney(updated, currencyCode)], [budget.id, budget.version, updated], async () => {
      await state.updateBudget(budget.id, { amountMinor: updated });
      return { message: 'Updated ' + budget.name + ' to ' + formatMoney(updated, currencyCode) + '.' };
    });
  }
  if (category?.parentId) throw new VoiceError('Use a top-level category for budgets.');
  const input = { name: category?.name ?? 'Overall', categoryIds: category ? [category.id] : [], amountMinor, currencyCode, period: period ?? 'monthly' as const };
  return plan('Create budget', input.name, [formatMoney(amountMinor, currencyCode), input.period], input, async () => {
    await state.addBudget(input);
    return { message: 'Created your ' + input.name + ' budget.' };
  });
}

function goal(ctx: Context) {
  const { state, text, fields } = ctx;
  const goals = state.savingsGoals.filter(g => !g.isArchived && !g.deletedAt);
  const contribution = /^(?:contribute|save)\b|\b(?:to|into) (?:my )?.*\b(?:savings?|goal)\b/.test(text) && !/^create/.test(text);
  const create = /^(?:create|start|add)\b/.test(text) && !contribution;
  if (create) {
    const name = title(fields.name ?? stripMoney(text).replace(/^(?:create|start|add) (?:an? )?(?:new )?(?:savings? )?goal (?:for |called |named )?(?:an? |my )?(?:new )?/, '').replace(/ (?:of|for|at|to|with a target of)$/, ''));
    if (/^(?:create|start|add) /.test(normalize(name))) throw new Missing('name', 'What should I call this goal?');
    if (goals.some(g => normalize(g.name) === normalize(name))) throw new VoiceError('That goal already exists.');
    const { amountMinor, currencyCode } = amount(ctx);
    const input = { name, currencyCode, targetAmountMinor: amountMinor };
    return plan('New savings goal', name, [formatMoney(amountMinor, currencyCode)], input, async () => {
      await state.addSavingsGoal(input);
      return { message: 'Created ' + name + '.' };
    });
  }
  const item = matchNamed(fields.goal ?? text, goals);
  if (!item) {
    if (!goals.length) throw new VoiceError('Create a savings goal first.');
    throw new Missing('goal', 'Which savings goal?', goals.map(g => g.name));
  }
  const { amountMinor, currencyCode } = amount(ctx, item.currencyCode);
  if (contribution && /\bfrom\b/.test(text)) throw new VoiceError('Use Savings Goals to link a contribution to an account.');
  if (contribution && !Number.isSafeInteger(item.currentAmountMinor + amountMinor)) throw new VoiceError('Choose a smaller amount.');
  const label = formatMoney(amountMinor, currencyCode);
  return plan(contribution ? 'Add to savings' : 'Change goal target', item.name,
    contribution ? [label, 'Progress only · no account transfer'] : [formatMoney(item.targetAmountMinor, currencyCode) + ' → ' + label],
    [item.id, item.version, amountMinor], async () => {
      if (contribution) await state.recordGoalContribution({ goalId: item.id, amountMinor });
      else await state.updateSavingsGoal(item.id, { targetAmountMinor: amountMinor });
      return { message: contribution ? 'Added ' + label + ' to ' + item.name + '.' : 'Updated ' + item.name + ' to ' + label + '.' };
    });
}

function mileage(ctx: Context) {
  const vehicle = vehicleFor(ctx, true)!;
  const value = ctx.fields.amount ?? ctx.text;
  const km = Number(numberValue(value));
  if (!Number.isSafeInteger(km) || km < vehicle.currentOdometerKm || /\b(?:miles?|mi)\b/.test(value) || vehicle.mileageUnit === 'mi' && !/\b(?:km|kilometers?)\b/.test(value)) {
    throw new Missing('amount', 'What is the current odometer in whole kilometers? Use at least ' + vehicle.currentOdometerKm + ' km.');
  }
  return plan('Record mileage', vehicle.name, [vehicle.currentOdometerKm + ' → ' + km + ' km'], [vehicle.id, vehicle.version, km], async () => {
    await ctx.state.updateVehicle(vehicle.id, { currentOdometerKm: km });
    return { message: 'Recorded ' + km + ' km for ' + vehicle.name + '.' };
  });
}

function reminder(ctx: Context) {
  const { state, text, fields, now } = ctx;
  const schedule = (value: string) => value.replace(/\bevery (two weeks|week|month|quarter|year)\b/g, (_match, period: string) => ({
    'two weeks': 'biweekly', week: 'weekly', month: 'monthly', quarter: 'quarterly', year: 'yearly',
  })[period] ?? _match);
  const scheduleText = schedule(text);
  const found = schedule(fields.frequency ?? text).match(/\b(weekly|biweekly|monthly|quarterly|yearly)\b/)?.[0] as RecurrenceFrequency | undefined;
  if (!found) throw new Missing('frequency', 'How often does this bill repeat?', ['Weekly', 'Biweekly', 'Monthly', 'Quarterly', 'Yearly']);
  const type = /\btransfer\b/.test(text) ? 'transfer' : /\b(?:income|salary|paycheck|pay cheque)\b/.test(text) ? 'income' : 'expense';
  const clean = scheduleText.replace(datePattern, ' ').replace(/\b(?:weekly|biweekly|monthly|quarterly|yearly)\b/, ' ')
    .replace(/\b(?:starting|on)\s*$/, '').replace(/\s+/g, ' ').trim();
  const routing = type === 'transfer' ? clean.match(/\b(?:from|out of) (.+?) (?:to|into) (.+)$/) : undefined;
  const accountPattern = type === 'income' ? /\b(?:into|using|in) (.+)$/ : /\b(?:from|using|out of) (.+)$/;
  const source = routing?.[1] ?? clean.match(accountPattern)?.[1];
  const destination = routing?.[2] ?? (type === 'transfer' ? clean.match(/\b(?:to|into) (.+)$/)?.[1] : undefined);
  const body = type === 'transfer' ? clean.replace(/\b(?:from|out of|to|into) .+$/, '') : clean.replace(accountPattern, '');
  const rawName = stripMoney(body).replace(/\b(?:add|set|up|remind|me|about|my|a|an|the|create|record|recurring|subscription|payment|bill|reminder|of|for|starting|on|every|expense)\b/g, ' ').replace(/\s+/g, ' ');
  const name = title(fields.name ?? (rawName.trim() || type));
  if (state.recurringRules.some(r => !r.deletedAt && normalize(r.title) === normalize(name))) throw new VoiceError('That reminder already exists. Check Recurring payments.');
  const raw = fields.amount ?? body;
  if (!/\bcents?\b/.test(raw) && !numberValue(raw)) throw new Missing('amount', 'How much is each payment?');
  const account = accountFor(ctx, type, currency(raw) ?? currency(body) ?? (fields.account || source ? undefined : ctx.prefs.currency), source);
  const amountMinor = money(raw, account.currencyCode);
  const to = type === 'transfer' ? accountFor(ctx, 'transfer', undefined, destination, true) : undefined;
  if (to?.id === account.id) throw new Missing('destination', 'Choose a different destination account.');
  const debitCurrency = account.currencyCode;
  if (to && to.currencyCode !== debitCurrency) throw new VoiceError('Choose wallets with the same currency for a recurring transfer, or set it up in Recurring.');
  const date = singleDay(fields.date ?? text, now);
  if (!date || toDateKey(date) < toDateKey(now)) throw new Missing('date', 'When is it next due? Say tomorrow or enter YYYY-MM-DD.');
  const category = type === 'transfer' ? undefined : categoryFor(ctx, type, body);
  const input: CreateRecurringRuleInput = { title: name, accountId: account.id, toAccountId: to?.id,
    categoryId: category?.parentId ?? category?.id, type,
    currencyCode: account.currencyCode, amountMinor, frequency: found, startDate: toDateKey(date), reminderDaysBefore: 1,
    isSubscription: type === 'expense' && (/\bsubscription\b/.test(text) || category?.id === 'cat_subscriptions') };
  return plan(type === 'expense' ? 'Recurring payment' : 'Recurring ' + type, name,
    [formatMoney(amountMinor, account.currencyCode) + ' · ' + found, account.name,
      to ? 'To ' + to.name : category?.name ?? 'Uncategorized', 'Starting ' + input.startDate, 'Confirm each occurrence manually'], input, async () => {
    await state.addRecurringRule(input);
    return { message: 'Scheduled ' + name + '. Confirm each payment in Recurring.' };
  });
}

export const operations = [
  action({ id: 'theme', category: 'Settings', description: 'Change how Pochette looks.', required: ['appearance'],
    patterns: [/^(?:switch to|enable|use|set|change to) (?:the )?(?:dark|light|system)(?: mode| theme| appearance)?$/],
    examples: ['Switch to dark mode', 'Enable light mode', 'Use the system theme'],
    prepare: ctx => {
      const appearanceMode = ctx.text.match(/\b(?:dark|light|system)\b/)![0] as AppearanceMode;
      return plan('Change appearance', 'Use ' + appearanceMode + ' mode?', [], appearanceMode, async () => {
        await ctx.state.updateSettings({ appearanceMode });
        return { message: 'Switched to ' + appearanceMode + ' mode.' };
      });
    },
  }),
  action({ id: 'wallet', category: 'Accounts and wallets', description: 'Create an empty cash wallet.', required: ['name'], optional: ['currency'],
    patterns: [/^(?:create|add|new|make)\b.*\b(?:wallet|cash account)\b/], examples: ['Create a wallet called Travel'], prepare: wallet }),
  action({ id: 'budget', category: 'Budgets', description: 'Set a budget limit or adjust an existing one.', required: ['budget', 'amount'], optional: ['period', 'currency'],
    patterns: [/^(?:set|create|increase|raise|decrease|reduce|add|change|update)\b.*\bbudget\b/],
    examples: ['Set my food budget to $300', 'Increase my entertainment budget by $50'], prepare: setBudget }),
  action({ id: 'goal', category: 'Savings goals', description: 'Create a target, update it or record progress.', required: ['goal', 'amount'], optional: ['currency'],
    patterns: [/^(?:set|create|add|start|contribute|save|change|update)\b.*\b(?:goal|savings)\b/],
    examples: ['Create a savings goal for a new laptop', 'Set my laptop goal to $1,500', 'Add $100 to my vacation savings'], prepare: goal }),
  action({ id: 'odometer', category: 'Vehicle expenses', description: 'Record the odometer in kilometers.', required: ['vehicle', 'kilometers'],
    patterns: [/^(?:record|update|log|set|add)\b.*\b(?:mileage|odometer)\b/], examples: ['Record my current mileage'], prepare: mileage }),
  action({ id: 'reminder', category: 'Recurring payments', description: 'Schedule a transaction for manual confirmation.', required: ['name', 'amount', 'frequency', 'account', 'date'], optional: ['category', 'destination'],
    patterns: [/^remind me\b/, /^(?:add|create|record|set|schedule|log)\b.*\b(?:subscription|recurring|weekly|biweekly|monthly|quarterly|yearly|reminder|every (?:two weeks|week|month|quarter|year))\b/],
    examples: ['Add a monthly Netflix payment of $15', 'Remind me about my insurance payment', 'Schedule a monthly transfer of $20 from Cash to Bank starting tomorrow'], prepare: reminder }),
];
