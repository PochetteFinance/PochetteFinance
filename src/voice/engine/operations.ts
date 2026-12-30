import type { AccountType, AppearanceMode, RecurrenceFrequency } from '@/types/domain';
import type { CreateRecurringRuleInput } from '@/types/store';
import { toDateKey } from '@/utils/date';
import { formatMoney } from '@/utils/money';
import { CURRENCIES } from '@/utils/currencies';
import { currency, currencyCodesInText, datePattern, matchCategory, matchNamed, money, normalize, numberValue, singleDay, stripMoney } from './language';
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
  ['splits', '/ious', 'ious?|splits?(?: and ious?)?|shared expenses|debts'],
  ['investments', '/investments/overview', 'investments?|portfolio|crypto|stocks'],
  ['vehicles', '/vehicles', '(?:vehicle|car) analytics|vehicles|cars'],
  ['recurring payments', '/recurring', 'recurring payments|reminders|bills|upcoming bills|upcoming reminders|reminders widget'],
  ['reports', '/reports', '(?:monthly )?reports'],
  ['Ask Pochette', '/assistant', 'ask pochette|ai assistant|financial advisor|advisor'],
  ['settings', '/settings', 'settings|preferences'],
  ['categories', '/settings/categories', 'categories'],
  ['currencies', '/settings/currencies', 'currencies|exchange rates'],
  ['notifications', '/settings/notifications', 'notifications'],
  ['smart capture', '/settings/smart-capture', 'smart capture'],
  ['assistant integrations', '/settings/assistant-integrations', 'assistant integrations|siri settings|gemini settings'],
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
  navigation({
    id: 'open.scan.receipt', category: 'Navigation', description: 'Open the transaction editor ready to scan a receipt.',
    patterns: [/^(?:scan|snap|capture|open) (?:a |my |the )?receipt(?: scanner)?$/],
    examples: ['Scan a receipt'], required: [],
    run: ctx => { ctx.navigate('/transaction/new?mode=detailed'); return { kind: 'answer', message: 'Opening Add Transaction for receipt scan.' }; },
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
    id: 'open.' + label.toLowerCase().replace(/ /g, '.'), category: 'Navigation', description: 'Open ' + label + '.',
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
  const balancePart = text.match(/\b(?:with(?: an?)?(?: opening)?(?: balance of)?|starting (?:at|with)) (.+)$/);
  const mainText = balancePart ? text.slice(0, balancePart.index!).trim() : text;
  const proposed = fields.name ?? mainText.match(/\b(?:called|named|for) (.+?)(?: in .+)?$/)?.[1] ?? '';
  const name = title(proposed);
  const currencyCode = currency(text) ?? ctx.prefs.currency ?? state.settings.baseCurrency;
  if (!Object.prototype.hasOwnProperty.call(CURRENCIES, currencyCode)) throw new VoiceError('Choose a supported currency.');
  if (state.accounts.some(a => !a.deletedAt && normalize(a.name) === normalize(name))) throw new VoiceError('That account already exists.');
  const type: AccountType = /\bcredit card\b/.test(mainText) ? 'credit_card'
    : /\bsavings account\b/.test(mainText) ? 'savings'
      : /\bbank account\b/.test(mainText) ? 'bank'
        : /\bdebit(?: card)? account\b/.test(mainText) ? 'debit'
          : 'cash';
  const typeLabels: Record<AccountType, string> = {
    cash: 'Cash', bank: 'Bank', savings: 'Savings', debit: 'Debit', credit_card: 'Credit card',
    investment: 'Investment', asset: 'Asset', loan: 'Loan', other: 'Other',
  };
  let openingBalanceMinor = 0;
  if (balancePart || fields.amount) {
    const rawBal = fields.amount ?? balancePart![1];
    if (/\bcents?\b/.test(rawBal) || numberValue(rawBal)) {
      openingBalanceMinor = money(rawBal, currencyCode);
    }
  }
  const input = { name, currencyCode, type, openingBalanceMinor };
  return plan(type === 'cash' ? 'New wallet' : 'New account', name,
    [typeLabels[type] + ' · ' + currencyCode, 'Opening balance · ' + formatMoney(openingBalanceMinor, currencyCode)],
    input, async () => {
      await state.addAccount(input);
      return { message: 'Created ' + name + '.' };
    });
}

function reconcileBalance(ctx: Context) {
  const { state, text, fields } = ctx;
  const split = text.match(/^(.*?) to (.+)$/);
  const targetPart = split?.[1] ?? text;
  const amountPart = fields.amount ?? split?.[2] ?? '';
  const cleanedAccount = targetPart
    .replace(/^(?:set|reconcile|adjust|update)\s+(?:my |the )?/, '')
    .replace(/\bbalance\b.*$/, '')
    .trim();
  const explicitCode = currency(amountPart) ?? currency(text);
  const account = accountFor(ctx, 'expense', explicitCode, cleanedAccount || undefined);
  if (!/\bcents?\b/.test(amountPart) && !numberValue(amountPart)) {
    throw new Missing('amount', 'What should the balance of ' + account.name + ' be?');
  }
  const targetMinor = money(amountPart, account.currencyCode);
  if (targetMinor === account.currentBalanceMinor) {
    throw new VoiceError(account.name + ' is already at ' + formatMoney(targetMinor, account.currencyCode) + '.');
  }
  const delta = targetMinor - account.currentBalanceMinor;
  const deltaLabel = (delta > 0 ? '+' : '-') + formatMoney(Math.abs(delta), account.currencyCode);
  return plan(
    'Reconcile balance',
    account.name,
    [formatMoney(account.currentBalanceMinor, account.currencyCode) + ' → ' + formatMoney(targetMinor, account.currencyCode), 'Adjustment · ' + deltaLabel],
    [account.id, account.version, targetMinor],
    async () => {
      const adjustment = await state.reconcileAccountBalance(account.id, targetMinor, 'Reconciled via Pochette Voice');
      return {
        message: 'Updated ' + account.name + ' balance to ' + formatMoney(targetMinor, account.currencyCode) + '.',
        undo: adjustment ? async latest => {
          const saved = latest.transactions.find(t => t.id === adjustment.id);
          if (!saved || saved.version !== adjustment.version) throw new VoiceError('This adjustment changed. Review it in Activity.');
          await latest.deleteTransaction(adjustment.id);
        } : undefined,
      };
    },
  );
}

export function budgetMatch(ctx: Context) {
  const text = ctx.fields.budget ?? ctx.text;
  const period = ctx.text.match(/\b(weekly|monthly)\b/)?.[0] as 'weekly' | 'monthly' | undefined;
  const choices = ctx.state.budgets.filter(b => b.isActive && !b.deletedAt && (!period || b.period === period));
  const category = matchCategory(text, ctx.state.categories.filter(c => c.kind === 'expense' && !c.deletedAt && !c.isArchived));
  const overall = /\b(overall|total|general)\b/.test(text);
  const byName = matchNamed(text, choices, false);
  const byCategory = choices.filter(b => (category && (b.categoryIds ?? []).includes(category.parentId ?? category.id)) || (overall && (b.categoryIds ?? []).length === 0));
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
  const withdrawal = /^withdraw\b/.test(text);
  const contribution = !withdrawal && /^(?:contribute|save)\b|\b(?:to|into) (?:my )?.*\b(?:savings?|goal)\b/.test(text) && !/^create/.test(text);
  const create = !withdrawal && /^(?:create|start|add)\b/.test(text) && !contribution;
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
  const fromAccountMatch = contribution ? text.match(/\b(?:from|using|out of) (?:my |the )?(.+)$/) : undefined;
  const toAccountMatch = withdrawal ? text.match(/\b(?:to|into) (?:my |the )?(.+)$/) : undefined;
  const goalSearchText = fields.goal ?? (fromAccountMatch ? text.slice(0, fromAccountMatch.index!).trim() : toAccountMatch ? text.slice(0, toAccountMatch.index!).trim() : text);
  const item = matchNamed(goalSearchText, goals);
  if (!item) {
    if (!goals.length) throw new VoiceError('Create a savings goal first.');
    throw new Missing('goal', 'Which savings goal?', goals.map(g => g.name));
  }
  const { amountMinor, currencyCode } = amount(ctx, item.currencyCode, goalSearchText);
  if (withdrawal && amountMinor > item.currentAmountMinor) {
    throw new VoiceError('That exceeds the current balance of ' + item.name + ' (' + formatMoney(item.currentAmountMinor, item.currencyCode) + ').');
  }
  if (contribution && !Number.isSafeInteger(item.currentAmountMinor + amountMinor)) throw new VoiceError('Choose a smaller amount.');
  const linkedAccountText = fields.account ?? fromAccountMatch?.[1] ?? toAccountMatch?.[1];
  const linkedAccount = linkedAccountText
    ? accountFor(ctx, withdrawal ? 'income' : 'expense', item.currencyCode, linkedAccountText)
    : undefined;
  const label = formatMoney(amountMinor, currencyCode);
  if (withdrawal) {
    const details = linkedAccount ? [label, 'To wallet: ' + linkedAccount.name] : [label, 'Progress only · no account movement'];
    return plan('Withdraw from savings', item.name, details, [item.id, item.version, -amountMinor, linkedAccount?.id ?? null], async () => {
      await state.recordGoalContribution({ goalId: item.id, amountMinor: -amountMinor, ...(linkedAccount ? { accountId: linkedAccount.id } : {}) });
      return { message: 'Withdrew ' + label + ' from ' + item.name + (linkedAccount ? ' into ' + linkedAccount.name : '') + '.' };
    });
  }
  return plan(contribution ? 'Add to savings' : 'Change goal target', item.name,
    contribution
      ? [label, linkedAccount ? 'From wallet: ' + linkedAccount.name : 'Progress only · no account transfer']
      : [formatMoney(item.targetAmountMinor, currencyCode) + ' → ' + label],
    [item.id, item.version, amountMinor, linkedAccount?.id ?? null], async () => {
      if (contribution) {
        await state.recordGoalContribution({ goalId: item.id, amountMinor, ...(linkedAccount ? { accountId: linkedAccount.id } : {}) });
      } else {
        await state.updateSavingsGoal(item.id, { targetAmountMinor: amountMinor });
      }
      return {
        message: contribution
          ? 'Added ' + label + ' to ' + item.name + (linkedAccount ? ' from ' + linkedAccount.name : '') + '.'
          : 'Updated ' + item.name + ' to ' + label + '.',
      };
    });
}

function mileage(ctx: Context) {
  const vehicle = vehicleFor(ctx, true)!;
  const value = ctx.fields.amount ?? ctx.text;
  const raw = Number(numberValue(value));
  const explicitMiles = /\b(?:miles?|mi)\b/.test(value);
  const explicitKm = /\b(?:km|kilometers?|kilometres?)\b/.test(value);
  const useMiles = explicitMiles || (vehicle.mileageUnit === 'mi' && !explicitKm);
  const km = Number.isFinite(raw) ? (useMiles ? Math.round(raw * 1.609344) : raw) : NaN;
  if (!Number.isSafeInteger(km) || km < vehicle.currentOdometerKm) {
    const unitLabel = useMiles ? 'miles' : 'whole kilometers';
    const minDisplay = useMiles ? Math.round(vehicle.currentOdometerKm / 1.609344) + ' mi' : vehicle.currentOdometerKm + ' km';
    throw new Missing('amount', 'What is the current odometer in ' + unitLabel + '? Use at least ' + minDisplay + '.');
  }
  const detail = useMiles
    ? raw + ' mi (' + km + ' km) · was ' + vehicle.currentOdometerKm + ' km'
    : vehicle.currentOdometerKm + ' → ' + km + ' km';
  return plan('Record mileage', vehicle.name, [detail], [vehicle.id, vehicle.version, km], async () => {
    await ctx.state.updateVehicle(vehicle.id, { currentOdometerKm: km });
    return { message: 'Recorded ' + (useMiles ? raw + ' mi (' + km + ' km)' : km + ' km') + ' for ' + vehicle.name + '.' };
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
  const date = singleDay(fields.date ?? text, now, true);
  if (!date || toDateKey(date) < toDateKey(now)) throw new Missing('date', 'When is it next due? Say tomorrow, a date like May 5, or YYYY-MM-DD.');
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

function matchRecurringRule(ctx: Context) {
  const activeRules = ctx.state.recurringRules
    .filter(r => !r.deletedAt && !r.isPaused && (!r.endDate || r.nextDueDate <= r.endDate))
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  if (!activeRules.length) throw new VoiceError('No active recurring payments found.');
  const candidates = activeRules.map(rule => ({ name: rule.title, rule }));
  const searchText = ctx.fields.recurring ?? ctx.text
    .replace(/\b(?:mark|confirm|pay|complete|skip|my|the|as|paid|bill|payment|subscription|recurring|this|next|month|week|occurrence|due)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const matched = searchText ? matchNamed(searchText, candidates) : (candidates.length === 1 ? candidates[0] : undefined);
  if (!matched) {
    throw new Missing('recurring', 'Which recurring payment?', activeRules.slice(0, 8).map(r => r.title));
  }
  return matched.rule;
}

function confirmRecurring(ctx: Context) {
  const { state } = ctx;
  const rule = matchRecurringRule(ctx);
  const dueDate = rule.nextDueDate;
  const account = state.accounts.find(a => a.id === rule.accountId && !a.deletedAt && !a.isArchived);
  const label = formatMoney(rule.amountMinor, rule.currencyCode);
  return plan(
    'Confirm recurring payment',
    rule.title + ' · ' + label,
    [account ? account.name + ' · ' + rule.currencyCode : rule.currencyCode, 'Due ' + dueDate],
    [rule.id, rule.version, dueDate],
    async () => {
      const created = await state.confirmRecurringOccurrence(rule.id, dueDate);
      return {
        message: 'Confirmed ' + rule.title + ' (' + label + ').',
        undo: async latest => {
          const saved = latest.transactions.find(t => t.id === created.id);
          if (!saved || saved.version !== created.version) throw new VoiceError('This entry changed. Review it in Recurring.');
          await latest.undoRecurringConfirmation({
            ruleId: rule.id,
            dueDate,
            previousNextDueDate: dueDate,
            transactionId: created.id,
          });
        },
      };
    },
  );
}

function skipRecurring(ctx: Context) {
  const { state } = ctx;
  const rule = matchRecurringRule(ctx);
  const dueDate = rule.nextDueDate;
  return plan(
    'Skip recurring payment',
    rule.title,
    [formatMoney(rule.amountMinor, rule.currencyCode), 'Skip occurrence due ' + dueDate],
    [rule.id, rule.version, dueDate, 'skip'],
    async () => {
      await state.skipRecurringOccurrence(rule.id, dueDate);
      return { message: 'Skipped ' + rule.title + ' due ' + dueDate + '.' };
    },
  );
}

function setRate(ctx: Context) {
  const { state, text, fields } = ctx;
  const codes = currencyCodesInText(text);
  if (codes.length < 2) {
    throw new VoiceError('Specify both currencies, for example “Set the USD to LBP rate to 89,500”.');
  }
  const [from, to] = codes;
  if (from === to) throw new VoiceError('Choose two different currencies.');
  const rateSource = fields.rate ?? text.match(/\b(?:to|at)\s+([^a-z]*[\d.,a-z ]+?)$/)?.[1] ?? text;
  const rawRate = numberValue(rateSource);
  const rate = rawRate ? Number(rawRate) : NaN;
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Missing('rate', 'What exchange rate from ' + from + ' to ' + to + ' should I set?');
  }
  return plan(
    'Set exchange rate',
    '1 ' + from + ' = ' + rate + ' ' + to,
    ['Manual rate'],
    [from, to, rate],
    async () => {
      await state.setExchangeRate(from, to, rate, 'manual');
      return { message: 'Set exchange rate: 1 ' + from + ' = ' + rate + ' ' + to + '.' };
    },
  );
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
  action({ id: 'fx.set', category: 'Currencies', description: 'Set a manual exchange rate between two currencies.', required: ['currency', 'rate'],
    patterns: [/^(?:set|update|change)\b.*\b(?:exchange rate|rate)\b/],
    examples: ['Set the USD to LBP rate to 89,500'], prepare: setRate }),
  action({ id: 'account.reconcile', category: 'Accounts and wallets', description: 'Reconcile an account balance to a new amount.', required: ['account', 'amount'],
    patterns: [/^(?:set|reconcile|adjust|update)\b.*\bbalance\b/],
    examples: ['Set my Cash balance to $120'], prepare: reconcileBalance }),
  action({ id: 'wallet', category: 'Accounts and wallets', description: 'Create a wallet or account with an optional opening balance.', required: ['name'], optional: ['currency', 'amount'],
    patterns: [/^(?:create|add|new|make)\b.*\b(?:wallet|cash account|bank account|savings account|debit(?: card)? account|credit card(?: account)?)\b/],
    examples: ['Create a wallet called Travel', 'Create a bank account called Blom with $500'], prepare: wallet }),
  action({ id: 'budget', category: 'Budgets', description: 'Set a budget limit or adjust an existing one.', required: ['budget', 'amount'], optional: ['period', 'currency'],
    patterns: [/^(?:set|create|increase|raise|decrease|reduce|add|change|update)\b.*\bbudget\b/],
    examples: ['Set my food budget to $300', 'Increase my entertainment budget by $50'], prepare: setBudget }),
  action({ id: 'goal', category: 'Savings goals', description: 'Create a target, update it, contribute from a wallet, or withdraw.', required: ['goal', 'amount'], optional: ['currency', 'account'],
    patterns: [/^(?:set|create|add|start|contribute|save|withdraw|change|update)\b.*\b(?:goal|savings)\b/],
    examples: ['Create a savings goal for a new laptop', 'Set my laptop goal to $1,500', 'Add $100 to my vacation savings', 'Withdraw $50 from my vacation savings'], prepare: goal }),
  action({ id: 'odometer', category: 'Vehicle expenses', description: 'Record the odometer in kilometers or miles.', required: ['vehicle', 'amount'],
    patterns: [/^(?:record|update|log|set|add)\b.*\b(?:mileage|odometer)\b/], examples: ['Record my current mileage'], prepare: mileage }),
  action({ id: 'reminder.confirm', category: 'Recurring payments', description: 'Confirm and post the next due recurring payment.', required: ['recurring'],
    patterns: [/^(?:mark|confirm|complete)\b.*\b(?:as paid|bill|payment|subscription|recurring)\b/, /^pay (?:my |the )?.+?\b(?:bill|payment|subscription|recurring)\b/],
    examples: ['Mark Netflix as paid', 'Pay my rent bill'], prepare: confirmRecurring }),
  action({ id: 'reminder.skip', category: 'Recurring payments', description: 'Skip the next due occurrence of a recurring payment.', required: ['recurring'],
    patterns: [/^skip\b.*\b(?:bill|payment|subscription|recurring|this month|next)\b/],
    examples: ['Skip my Netflix payment'], prepare: skipRecurring }),
  action({ id: 'reminder', category: 'Recurring payments', description: 'Schedule a transaction for manual confirmation.', required: ['name', 'amount', 'frequency', 'account', 'date'], optional: ['category', 'destination'],
    patterns: [/^remind me\b/, /^(?:add|create|record|set|schedule|log)\b.*\b(?:subscription|recurring|weekly|biweekly|monthly|quarterly|yearly|reminder|every (?:two weeks|week|month|quarter|year))\b/],
    examples: ['Add a monthly Netflix payment of $15', 'Remind me about my insurance payment', 'Schedule a monthly transfer of $20 from Cash to Bank starting tomorrow'], prepare: reminder }),
];
