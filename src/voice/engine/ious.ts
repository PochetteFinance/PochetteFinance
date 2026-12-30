import {
  computeEqualSplitShares,
  computeGlobalIouSummary,
  computePersonSummaries,
  isIouOpen,
} from '@/services/ious/engine';
import type { IouDirection, IouPerson } from '@/types/domain';
import { toDateKey } from '@/utils/date';
import { formatMoney } from '@/utils/money';
import { currency, matchNamed, money, numberValue, stripMoney } from './language';
import { accountFor, categoryFor } from './transactions';
import { action, type Context, Missing, plan, query, type Reply, VoiceError } from './types';

const activePeople = (state: Context['state']) =>
  (state.iouPeople ?? []).filter(p => !p.deletedAt && !p.isArchived);

function cleanPersonName(raw: string): string {
  const cleaned = raw
    .replace(/^(?:my friend |to |from |with |for )+/i, '')
    .replace(/\b(?:back|money|dollars?|usd|lbp|eur|euros?|gbp|pounds?)\b.*$/i, '')
    .trim();
  if (!cleaned || cleaned.length > 50 || !/[\p{L}]/u.test(cleaned)) {
    throw new Missing('person', 'Who is this with?');
  }
  return cleaned.split(/\s+/).map(part => part[0].toUpperCase() + part.slice(1)).join(' ');
}

function resolveOrPreparePerson(
  state: Context['state'],
  rawName: string,
): { existing?: IouPerson; displayName: string } {
  const people = activePeople(state);
  const cleaned = cleanPersonName(rawName);
  let matched: IouPerson | undefined;
  try {
    matched = matchNamed(cleaned, people);
  } catch {
    throw new Missing('person', 'Which person?', people.slice(0, 8).map(p => p.name));
  }
  return { existing: matched, displayName: matched?.name ?? cleaned };
}

function iouSummary(ctx: Context): Reply {
  const { state, text, fields } = ctx;
  const people = activePeople(state);
  const items = state.iouItems ?? [];
  const personQuery = fields.person ?? text
    .replace(/^(?:how much (?:does|do|is|am)|what (?:does|do)|who|show|list|check)\b/, '')
    .replace(/\b(?:does|do|owe|owes|me|i|money|splits?|ious?|shared expenses?|debts?|my|the|all|balance|balances|with|to|from|still|currently|right now)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();

  if (personQuery) {
    const matched = matchNamed(personQuery, people);
    if (!matched) {
      return { kind: 'answer', message: 'No open IOUs found for ' + personQuery + '.' };
    }
    const summaries = computePersonSummaries([matched], items);
    const summary = summaries[0];
    if (!summary || !summary.balancesByCurrency.length) {
      return { kind: 'answer', message: 'All settled up with ' + matched.name + '.' };
    }
    const lines = summary.balancesByCurrency.map(b => {
      if (b.netMinor > 0) return matched.name + ' owes you ' + formatMoney(b.netMinor, b.currencyCode);
      if (b.netMinor < 0) return 'You owe ' + matched.name + ' ' + formatMoney(Math.abs(b.netMinor), b.currencyCode);
      return matched.name + ' · Settled in ' + b.currencyCode;
    });
    return { kind: 'answer', message: lines[0], details: lines.slice(1) };
  }

  const summaries = computePersonSummaries(people, items).filter(s => s.openItemCount > 0);
  if (!summaries.length) {
    return { kind: 'answer', message: 'No open IOUs or splits.' };
  }
  const askingWhatIOwe = /\b(?:do i owe|what i owe|i owe)\b/.test(text);
  const askingWhoOwesMe = /\b(?:who owes me|owes me|owed to me)\b/.test(text);
  const lines: string[] = [];
  for (const s of summaries) {
    for (const b of s.balancesByCurrency) {
      if (askingWhatIOwe && b.netMinor >= 0) continue;
      if (askingWhoOwesMe && b.netMinor <= 0) continue;
      if (b.netMinor > 0) lines.push(s.person.name + ' owes you ' + formatMoney(b.netMinor, b.currencyCode));
      else if (b.netMinor < 0) lines.push('You owe ' + s.person.name + ' ' + formatMoney(Math.abs(b.netMinor), b.currencyCode));
    }
  }
  if (!lines.length) {
    return { kind: 'answer', message: askingWhatIOwe ? 'You don’t owe anyone right now.' : 'Nobody owes you money right now.' };
  }
  const global = computeGlobalIouSummary(items, state.settings.baseCurrency, state.exchangeRates);
  const headline = askingWhatIOwe
    ? 'You owe ' + formatMoney(global.iOweBaseMinor, state.settings.baseCurrency) + ' total.'
    : askingWhoOwesMe
      ? 'Others owe you ' + formatMoney(global.owedToMeBaseMinor, state.settings.baseCurrency) + ' total.'
      : lines.length === 1
        ? lines[0]
        : summaries.length + ' open ' + (summaries.length === 1 ? 'person' : 'people') + ' in Splits & IOUs.';
  return { kind: 'answer', message: headline, details: lines.length === 1 && !askingWhatIOwe && !askingWhoOwesMe ? undefined : lines.slice(0, 8) };
}

function recordIou(ctx: Context) {
  const { state, text, fields, prefs, now } = ctx;
  // Patterns:
  // "Alex owes me $25 for dinner"
  // "I owe Sam $30 for tickets"
  // "I lent Alex $50 from Cash"
  // "I borrowed $40 from Sam into Cash"
  let direction: IouDirection;
  let personRaw = '';
  let rest = text;
  let walletText: string | undefined = fields.account;

  const owesMe = text.match(/^(.+?) owes me (.+)$/);
  const iOwe = text.match(/^i owe (.+?) (.+)$/);
  const iLent = text.match(/^(?:i )?lent (.+?) (.+)$/);
  const iBorrowed = text.match(/^(?:i )?borrowed (.+?) from (.+)$/);

  if (owesMe) {
    direction = 'owed_to_me';
    personRaw = owesMe[1];
    rest = owesMe[2];
  } else if (iOwe) {
    direction = 'i_owe';
    const tail = text.replace(/^i owe /, '');
    const split = tail.match(/^([a-z][a-z ]{0,30}?) ((?:[$€£¥]|\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a |half ).+)$/);
    personRaw = split ? split[1] : iOwe[1];
    rest = split ? split[2] : iOwe[2];
  } else if (iLent) {
    direction = 'owed_to_me';
    const tail = text.replace(/^(?:i )?lent /, '');
    const split = tail.match(/^([a-z][a-z ]{0,30}?) ((?:[$€£¥]|\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a |half ).+)$/);
    personRaw = split ? split[1] : iLent[1];
    rest = split ? split[2] : iLent[2];
  } else if (iBorrowed) {
    direction = 'i_owe';
    rest = iBorrowed[1];
    const fromSide = iBorrowed[2];
    const intoWallet = fromSide.match(/^(.+?) (?:into|to|in) (.+)$/);
    const forNote = (intoWallet ? intoWallet[1] : fromSide).match(/^(.+?) (?:for|on) (.+)$/);
    if (intoWallet && !walletText) walletText = intoWallet[2];
    personRaw = forNote ? forNote[1] : (intoWallet ? intoWallet[1] : fromSide);
    if (forNote) rest = rest + ' for ' + forNote[2];
  } else {
    throw new VoiceError('Try “Alex owes me $25 for dinner” or “I owe Sam $30”.');
  }

  // Extract optional wallet ("from Cash" for lent, "into Cash" for borrowed)
  if (!walletText && (iLent || owesMe)) {
    const fromMatch = rest.match(/\b(?:from|using|out of) (?:my |the )?(.+)$/);
    if (fromMatch) {
      walletText = fromMatch[1];
      rest = rest.slice(0, fromMatch.index!).trim();
    }
  } else if (!walletText && iOwe) {
    const intoMatch = rest.match(/\b(?:into|using) (?:my |the )?(.+)$/);
    if (intoMatch) {
      walletText = intoMatch[1];
      rest = rest.slice(0, intoMatch.index!).trim();
    }
  }

  const { existing, displayName } = resolveOrPreparePerson(state, fields.person ?? personRaw);
  const amountSource = fields.amount ?? rest;
  if (!/\bcents?\b/.test(amountSource) && !numberValue(amountSource)) {
    throw new Missing('amount', 'What amount should I record with ' + displayName + '?');
  }
  const explicitCode = fields.currency ?? currency(amountSource) ?? currency(rest);
  const linkedAccount = walletText
    ? accountFor(ctx, direction === 'owed_to_me' ? 'expense' : 'income', explicitCode, walletText)
    : undefined;
  const currencyCode = linkedAccount?.currencyCode ?? explicitCode ?? prefs.currency ?? state.settings.baseCurrency;
  const amountMinor = money(amountSource, currencyCode);
  const noteMatch = rest.match(/\b(?:for|on) (.+)$/);
  const note = fields.note ?? (noteMatch ? noteMatch[1].trim() : undefined);
  const label = formatMoney(amountMinor, currencyCode);
  const titleText = direction === 'owed_to_me' ? displayName + ' owes you' : 'You owe ' + displayName;
  const details = [
    ...(existing ? [] : ['Creates new contact · ' + displayName]),
    ...(linkedAccount ? [(direction === 'owed_to_me' ? 'From wallet: ' : 'To wallet: ') + linkedAccount.name] : ['IOU only · no wallet movement']),
    ...(note ? ['Note · ' + note] : []),
    toDateKey(now),
  ];

  return plan(titleText, label, details, [displayName, direction, amountMinor, currencyCode, linkedAccount?.id ?? null, note ?? null], async () => {
    const person = existing ?? (await state.addIouPerson(displayName));
    const result = await state.addStandaloneIou({
      personId: person.id,
      direction,
      amountMinor,
      currencyCode,
      accountId: linkedAccount?.id ?? null,
      occurredAt: now.toISOString(),
      note: note ?? null,
    });
    return {
      message: direction === 'owed_to_me'
        ? 'Recorded that ' + person.name + ' owes you ' + label + '.'
        : 'Recorded that you owe ' + person.name + ' ' + label + '.',
      undo: async latest => {
        await latest.deleteIouItem(result.item.id);
      },
    };
  });
}

function splitExpense(ctx: Context) {
  const { state, text, fields, prefs, now } = ctx;
  // "Split $60 for dinner with Alex and Sam from Cash"
  const fromMatch = text.match(/\b(?:from|using|out of) (?:my |the )?(.+)$/);
  const sourceAccount = fields.account ?? fromMatch?.[1];
  const main = fromMatch ? text.slice(0, fromMatch.index!).trim() : text;
  const withMatch = main.match(/^(.+?)\bwith (.+)$/);
  if (!withMatch) {
    throw new Missing('person', 'Who are you splitting this expense with?');
  }
  const left = withMatch[1].trim();
  const peoplePart = fields.person ?? withMatch[2].trim();
  const rawNames = peoplePart
    .split(/\s*(?:,| and )\s*/i)
    .map(part => part.trim())
    .filter(Boolean);
  if (!rawNames.length) throw new Missing('person', 'Who are you splitting this expense with?');
  if (rawNames.length > 8) throw new VoiceError('Split with up to eight people at a time.');

  const resolvedPeople = rawNames.map(name => resolveOrPreparePerson(state, name));
  const amountText = fields.amount ?? left;
  if (!/\bcents?\b/.test(amountText) && !numberValue(amountText)) {
    throw new Missing('amount', 'What is the total amount to split?');
  }
  const explicitCode = fields.currency ?? currency(amountText) ?? currency(left);
  const code = explicitCode ?? (!sourceAccount ? prefs.currency : undefined);
  const account = accountFor(ctx, 'expense', code, sourceAccount);
  const totalMinor = money(amountText, account.currencyCode);
  const shares = computeEqualSplitShares(totalMinor, resolvedPeople.length + 1);
  const yourShare = shares[0];
  const participantShares = shares.slice(1);

  const purposeRaw = stripMoney(left)
    .replace(/^(?:split|divide|share)\s+(?:an?|the)?\s*/i, '')
    .replace(/^(?:for|on|at)\s+/i, '')
    .replace(/\b(?:expense|bill|cost)\b/g, '')
    .replace(/\s+/g, ' ').trim();
  const category = categoryFor(ctx, 'expense', purposeRaw || left);
  const merchant = purposeRaw ? purposeRaw[0].toUpperCase() + purposeRaw.slice(1) : (category?.name ?? 'Shared expense');
  const totalLabel = formatMoney(totalMinor, account.currencyCode);
  const details = [
    'From wallet: ' + account.name + ' · ' + account.currencyCode,
    'Your share · ' + formatMoney(yourShare, account.currencyCode),
    ...resolvedPeople.map((p, i) => p.displayName + ' owes you ' + formatMoney(participantShares[i], account.currencyCode)),
    category?.name ?? 'Uncategorized',
  ];

  return plan(
    'Split expense',
    totalLabel + ' · ' + merchant,
    details,
    [account.id, account.version, totalMinor, merchant, resolvedPeople.map(p => p.displayName)],
    async () => {
      const participants = [];
      for (let i = 0; i < resolvedPeople.length; i++) {
        const entry = resolvedPeople[i];
        const person = entry.existing ?? (await state.addIouPerson(entry.displayName));
        participants.push({ personId: person.id, amountMinor: participantShares[i], note: merchant });
      }
      const { transaction } = await state.addTransactionWithSplits(
        {
          type: 'expense',
          amountMinor: totalMinor,
          accountId: account.id,
          currencyCode: account.currencyCode,
          categoryId: category?.parentId ?? category?.id,
          subcategoryId: category?.parentId ? category.id : undefined,
          merchant,
          occurredAt: now.toISOString(),
        },
        participants,
      );
      return {
        message: 'Split ' + totalLabel + ' for ' + merchant + ' with ' + resolvedPeople.map(p => p.displayName).join(', ') + '.',
        undo: async latest => {
          const saved = latest.transactions.find(t => t.id === transaction.id);
          if (!saved || saved.version !== transaction.version) throw new VoiceError('This entry changed. Review it in Activity.');
          await latest.deleteTransaction(transaction.id);
        },
      };
    },
  );
}

function settleIou(ctx: Context) {
  const { state, text, fields, now } = ctx;
  const people = activePeople(state);
  const items = state.iouItems ?? [];
  // Patterns:
  // "Alex paid me back $25 into Cash"
  // "I paid Sam back $30 from Cash"
  // "Settle up with Alex"
  const paidMe = text.match(/^(.+?) paid me(?: back)?(?: (.+))?$/);
  const iPaid = text.match(/^i paid (.+?) back(?: (.+))?$/);
  const settleWith = text.match(/^settle(?: up)? with (.+)$/);

  let directionFilter: IouDirection | undefined;
  let personRaw = '';
  let rest = '';
  if (paidMe) {
    directionFilter = 'owed_to_me';
    personRaw = paidMe[1];
    rest = paidMe[2] ?? '';
  } else if (iPaid) {
    directionFilter = 'i_owe';
    personRaw = iPaid[1];
    rest = iPaid[2] ?? '';
  } else if (settleWith) {
    personRaw = settleWith[1];
  } else {
    throw new VoiceError('Try “Alex paid me back $25” or “I paid Sam back $30”.');
  }

  let walletText = fields.account;
  if (!walletText && rest) {
    const walletMatch = rest.match(/\b(?:into|to|from|using|in) (?:my |the )?(.+)$/);
    if (walletMatch) {
      walletText = walletMatch[1];
      rest = rest.slice(0, walletMatch.index!).trim();
    }
  }
  const person = matchNamed(fields.person ?? personRaw, people);
  if (!person) {
    if (!people.length) throw new VoiceError('No people found in Splits & IOUs.');
    throw new Missing('person', 'Which person?', people.slice(0, 8).map(p => p.name));
  }
  const openItems = items
    .filter(item => item.personId === person.id && isIouOpen(item) && (!directionFilter || item.direction === directionFilter))
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  if (!openItems.length) {
    throw new VoiceError('No matching open IOU found for ' + person.name + '.');
  }
  const target = openItems[0];
  const amountText = fields.amount ?? rest;
  const hasExplicitAmount = Boolean(amountText && (/\bcents?\b/.test(amountText) || numberValue(amountText)));
  const explicitCode = fields.currency ?? (amountText ? currency(amountText) : undefined);
  const linkedAccount = walletText
    ? accountFor(ctx, target.direction === 'owed_to_me' ? 'income' : 'expense', explicitCode ?? target.currencyCode, walletText)
    : undefined;
  const paymentCurrencyCode = linkedAccount?.currencyCode ?? explicitCode ?? target.currencyCode;
  const amountMinor = hasExplicitAmount ? money(amountText, paymentCurrencyCode) : target.remainingAmountMinor;
  const label = formatMoney(amountMinor, paymentCurrencyCode);
  const titleText = target.direction === 'owed_to_me' ? person.name + ' paid you back' : 'Paid ' + person.name + ' back';
  const details = [
    ...(linkedAccount ? [(target.direction === 'owed_to_me' ? 'To wallet: ' : 'From wallet: ') + linkedAccount.name] : ['IOU settlement only · no wallet movement']),
    'Remaining before · ' + formatMoney(target.remainingAmountMinor, target.currencyCode),
    ...(target.note ? ['For · ' + target.note] : []),
  ];

  return plan(titleText, label, details, [target.id, target.version, amountMinor, paymentCurrencyCode, linkedAccount?.id ?? null], async () => {
    await state.settleIouItem({
      iouItemId: target.id,
      amountMinor,
      paymentCurrencyCode,
      accountId: linkedAccount?.id ?? null,
      occurredAt: now.toISOString(),
    });
    return {
      message: target.direction === 'owed_to_me'
        ? 'Recorded ' + label + ' repayment from ' + person.name + '.'
        : 'Recorded ' + label + ' payment to ' + person.name + '.',
    };
  });
}

export const iouDefinitions = [
  query({
    id: 'iou.summary',
    category: 'Splits and IOUs',
    description: 'Check who owes you money or what you owe others.',
    examples: ['Who owes me money?', 'What do I owe?', 'How much does Alex owe me?'],
    patterns: [
      /^(?:who owes me|what do i owe|how much do i owe|how much does .+ owe me|show (?:my )?(?:ious?|splits?|debts?))\b/,
    ],
    required: [],
    optional: ['person'],
    run: iouSummary,
  }),
  action({
    id: 'iou.split',
    category: 'Splits and IOUs',
    description: 'Log an expense and split it equally with friends.',
    examples: ['Split $60 for dinner with Alex and Sam'],
    patterns: [/^split\b.*\bwith\b/],
    required: ['amount', 'person', 'account'],
    optional: ['currency', 'category'],
    prepare: splitExpense,
  }),
  action({
    id: 'iou.settle',
    category: 'Splits and IOUs',
    description: 'Record a repayment or settle an open IOU.',
    examples: ['Alex paid me back $25', 'I paid Sam back $30'],
    patterns: [
      /^.+ paid me(?: back)?\b/,
      /^i paid .+ back\b/,
      /^settle(?: up)? with .+/,
    ],
    required: ['person'],
    optional: ['amount', 'account'],
    prepare: settleIou,
  }),
  action({
    id: 'iou.record',
    category: 'Splits and IOUs',
    description: 'Record money someone owes you or money you owe someone.',
    examples: ['Alex owes me $25 for dinner', 'I owe Sam $30 for tickets', 'I lent Alex $50 from Cash'],
    patterns: [
      /^.+ owes me\b/,
      /^i owe .+/,
      /^(?:i )?lent .+/,
      /^(?:i )?borrowed .+ from .+/,
    ],
    required: ['person', 'amount'],
    optional: ['currency', 'account', 'note'],
    prepare: recordIou,
  }),
];
