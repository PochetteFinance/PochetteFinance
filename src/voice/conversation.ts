import type { Account, Category, IouPerson, RecurringRule, Vehicle } from '@/types/domain';
import type { Reply } from './engine/types';

export const FOLLOW_UP_LISTEN_MS = 14_000;

export type RecognitionLedgerContext = {
  accounts?: readonly Pick<Account, 'name' | 'currencyCode' | 'isArchived' | 'deletedAt'>[];
  categories?: readonly Pick<Category, 'name' | 'isArchived' | 'deletedAt'>[];
  vehicles?: readonly Pick<Vehicle, 'name' | 'make' | 'model' | 'isArchived' | 'deletedAt'>[];
  iouPeople?: readonly Pick<IouPerson, 'name' | 'isArchived' | 'deletedAt'>[];
  recurringRules?: readonly Pick<RecurringRule, 'title' | 'isPaused' | 'deletedAt'>[];
};

const BASE_FINANCIAL_HINTS: readonly string[] = [
  'Pochette',
  'add an expense',
  'add income',
  'transfer',
  'spent',
  'paid',
  'received',
  'salary',
  'groceries',
  'fuel',
  'coffee',
  'lunch',
  'dinner',
  'rent',
  'subscriptions',
  'pharmacy',
  'Lebanese pounds',
  'LBP',
  'lira',
  'dollars',
  'USD',
  'euros',
  'bucks',
  'cents',
  'spending',
  'balance',
  'net worth',
  'budgets',
  'goals',
  'recurring',
  'mark paid',
  'skip',
  'split',
  'owes me',
  'paid me back',
  'lent',
  'borrowed',
  'portfolio',
  'investments',
  'exchange rate',
  'convert',
  'reconcile',
  'repeat',
  'insights',
  'activity',
  'accounts',
  'settings',
  'dark mode',
  'light mode',
  'undo',
  'cancel',
];

const UNSAFE_HINT_PATTERN = /\b(?:confirm|yes|approve|save)\b|\d/i;

export function isCloseVoiceCommand(command: string) {
  const words = command.toLowerCase().replace(/[,.!?;:]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(?:please |(?:can|could|would) you )+/, '').replace(/ please$/, '');
  return /^(?:close(?: (?:pochette )?voice)?|dismiss (?:pochette )?voice|stop(?: listening)?|end (?:the )?(?:voice )?session|thats all|that's all|i'm done|im done|all done)$/.test(words);
}

export function canContinueVoice(reply: Reply, previous?: Reply): boolean {
  if (reply.retryNotice && previous?.retryNotice) return false;
  if (reply.kind === 'error') return !!reply.retryable && !previous?.retryable;
  return reply.kind === 'question' || reply.kind === 'answer' || reply.kind === 'success' ||
    (reply.kind === 'confirm' && Boolean(reply.spokenConfirmation));
}

export function shouldWaitForWake(captureQuiet: boolean, reply?: Reply, previous?: Reply): boolean {
  if (reply?.kind === 'confirm') return !!(reply.spokenConfirmation && reply.retryNotice && previous?.retryNotice);
  return captureQuiet || !!(reply && (reply.kind === 'error' || reply.retryNotice) && !canContinueVoice(reply, previous));
}

// Supply focused domain + user-ledger vocabulary for this turn. Never bias the
// recognizer towards an approval, or include sensitive balances/amounts.
export function recognitionHints(reply?: Reply, ledger?: RecognitionLedgerContext): string[] {
  if (reply?.kind === 'question' && reply.details?.length &&
    (reply.field === 'account' || reply.field === 'destination' || reply.field === 'category' || reply.field === 'vehicle' || reply.field === 'person' || reply.field === 'recurring')) {
    return reply.details.filter(value => value.length <= 60).slice(0, 32);
  }
  if (reply?.spokenConfirmation) {
    return ['change the amount', 'use another wallet', 'change the category', 'change the date', 'cancel'];
  }

  const seen = new Set<string>();
  const hints: string[] = [];
  const push = (raw?: string | null) => {
    const clean = raw?.trim();
    if (!clean || clean.length < 2 || clean.length > 60 || UNSAFE_HINT_PATTERN.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    hints.push(clean);
  };

  for (const acc of ledger?.accounts ?? []) {
    if (!acc.deletedAt && !acc.isArchived) {
      push(acc.name);
      push(acc.currencyCode);
    }
  }
  for (const cat of ledger?.categories ?? []) {
    if (!cat.deletedAt && !cat.isArchived) push(cat.name);
  }
  for (const vehicle of ledger?.vehicles ?? []) {
    if (!vehicle.deletedAt && !vehicle.isArchived) {
      push(vehicle.name);
      push(vehicle.make);
      push(vehicle.model);
    }
  }
  for (const person of ledger?.iouPeople ?? []) {
    if (!person.deletedAt && !person.isArchived) push(person.name);
  }
  for (const rule of ledger?.recurringRules ?? []) {
    if (!rule.deletedAt && !rule.isPaused) push(rule.title);
  }
  for (const term of BASE_FINANCIAL_HINTS) {
    push(term);
  }

  return hints.slice(0, 96);
}
