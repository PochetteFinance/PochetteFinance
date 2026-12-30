import type { FinanceStoreState } from '@/types/store';
import type { PortfolioSummary } from '@/services/investments/portfolioEngine';

export type Reply = {
  kind: 'answer' | 'question' | 'confirm' | 'success' | 'error';
  message: string;
  title?: string;
  details?: string[];
  canUndo?: boolean;
  canAskAi?: boolean;
  spokenConfirmation?: 'expense' | 'income' | 'transfer';
  retryNotice?: string;
  retryable?: boolean;
  field?: Field;
};

export interface SessionOptions {
  getState: () => FinanceStoreState;
  getPortfolio?: () => PortfolioSummary | null;
  askOffline?: (question: string) => { message: string; details?: string[] } | null;
  authorized: () => boolean;
  navigate: (path: string) => void;
  goBack?: () => boolean;
  allowedIntents?: ReadonlySet<string>;
  requireTapToConfirm?: boolean;
  allowSpokenConfirmation?: boolean;
  structuredFields?: boolean;
  preferences: () => {
    expenseAccount?: string;
    incomeAccount?: string;
    currency?: string;
    autoSave: boolean;
  };
  now?: () => Date;
}

export type Field = 'account' | 'destination' | 'amount' | 'currency' | 'category' | 'goal' | 'vehicle' | 'date' | 'note' | 'frequency' | 'name' | 'transaction' | 'budget' | 'person' | 'recurring' | 'rate';
export type Context = {
  text: string;
  state: FinanceStoreState;
  getPortfolio?: SessionOptions['getPortfolio'];
  now: Date;
  fields: Partial<Record<Field, string>>;
  prefs: ReturnType<SessionOptions['preferences']>;
  navigate: SessionOptions['navigate'];
  goBack?: SessionOptions['goBack'];
};

export class VoiceError extends Error {}
export class Missing extends VoiceError {
  constructor(public field: Field, message: string, public choices?: string[]) {
    super(message);
  }
}

export type Undo = (state: FinanceStoreState) => Promise<void>;
export interface Plan {
  kind: 'plan';
  title: string;
  message: string;
  details: string[];
  fingerprint: string;
  auto?: boolean;
  commit: () => Promise<{ message: string; undo?: Undo }>;
}
type Entry = {
  id: string;
  category: string;
  description: string;
  examples: string[];
  patterns: RegExp[];
  required: string[];
  optional?: string[];
};
export type Definition = Entry & {
  risk: 'read' | 'navigation' | 'low' | 'write' | 'destructive';
  confirmation: 'never' | 'always' | 'preference';
  validate: (ctx: Context) => Plan | Reply;
  execute: (plan: Plan) => ReturnType<Plan['commit']>;
  format: (message: string, canUndo: boolean) => Reply;
};

function definition(entry: Entry, risk: Definition['risk'], validate: Definition['validate']): Definition {
  return {
    ...entry, optional: entry.optional ?? [], risk, validate,
    confirmation: risk === 'read' || risk === 'navigation' ? 'never' : risk === 'low' ? 'preference' : 'always',
    execute: plan => plan.commit(),
    format: (message, canUndo) => ({ kind: 'success', message, canUndo }),
  };
}

export function query({ run, ...entry }: Entry & { run: (ctx: Context) => Reply }): Definition {
  return definition(entry, 'read', run);
}

export function navigation({ run, ...entry }: Entry & { run: (ctx: Context) => Reply }): Definition {
  return definition(entry, 'navigation', run);
}

export function action({ prepare, risk = 'write', ...entry }: Entry & {
  prepare: (ctx: Context) => Plan;
  risk?: 'write' | 'low' | 'destructive';
}): Definition {
  return definition(entry, risk, prepare);
}

export function plan(title: string, message: string, details: string[], args: unknown, commit: Plan['commit'], auto = false): Plan {
  return { kind: 'plan', title, message, details, fingerprint: JSON.stringify([title, message, details, args]), commit, auto };
}
