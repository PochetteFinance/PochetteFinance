import { CURRENCIES } from '@/utils/currencies';
import { createSession, registry, type SessionOptions } from './engine';
import { normalize } from './engine/language';
import type { Context, Field } from './engine/types';

type Input = Field | 'period';
type Spec = { title: string; intent?: string; text?: string; example?: string; inputs?: readonly Input[] };

export const assistantActions = {
  expense: { title: 'Add expense', intent: 'expense', text: 'add an expense', inputs: ['amount', 'currency', 'account', 'category', 'date', 'note'] },
  income: { title: 'Add income', intent: 'income', text: 'add income', inputs: ['amount', 'currency', 'account', 'category', 'date', 'note'] },
  transfer: { title: 'Prepare transfer', intent: 'transfer', text: 'transfer', inputs: ['amount', 'currency', 'account', 'destination', 'date', 'note'] },
  fuel: { title: 'Record fuel', intent: 'vehicle.expense', text: 'add a fuel expense', inputs: ['amount', 'currency', 'account', 'vehicle', 'category', 'date', 'note'] },
  maintenance: { title: 'Record maintenance', intent: 'vehicle.expense', text: 'add a maintenance expense', example: 'I spent $80 on car maintenance for my Mazda', inputs: ['amount', 'currency', 'account', 'vehicle', 'category', 'date', 'note'] },
  spending: { title: 'Check spending', intent: 'analytics', text: 'how much did i spend', inputs: ['period', 'category'] },
  'vehicle-spending': { title: 'Vehicle spending', intent: 'analytics', text: 'show my vehicle expenses', example: 'How much did I spend on my car this month?', inputs: ['period', 'vehicle'] },
  balance: { title: 'Check balance', intent: 'balance', text: 'how much money do i have', inputs: ['account'] },
  'net-worth': { title: 'Show net worth', intent: 'balance', text: 'show my net worth', example: 'What is my net worth?' },
  'budget-status': { title: 'Check remaining budgets', intent: 'budget.status', text: 'how much is left in my budget', inputs: ['budget'] },
  'goal-status': { title: 'Check savings progress', intent: 'goal.status', text: 'show my savings progress', inputs: ['goal'] },
  wallet: { title: 'Open a wallet', intent: 'open.wallet', text: 'open wallet', inputs: ['account'] },
  activity: { title: 'Open Activity', intent: 'open.activity', text: 'open activity' },
  budgets: { title: 'Open budgets', intent: 'open.budgets', text: 'open budgets' },
  savings: { title: 'Open savings goals', intent: 'open.goals', text: 'open goals' },
  vehicles: { title: 'Open vehicles', intent: 'open.vehicles', text: 'open vehicles' },
  home: { title: 'Open dashboard', intent: 'open.home', text: 'go home' },
  voice: { title: 'Open Pochette Voice' },
} satisfies Record<string, Spec>;

export type AssistantAction = keyof typeof assistantActions;
export type AssistantInputs = Partial<Record<Input, string>>;
export const assistantSpec = (action: AssistantAction): Spec => assistantActions[action];
export const isAssistantAction = (value: unknown): value is AssistantAction =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(assistantActions, value);
export const assistantExamples = (action: AssistantAction) => {
  const spec = assistantSpec(action);
  if (spec.example) return [spec.example];
  return registry.find(item => item.id === spec.intent)?.examples.slice(0, 1) ?? ['Open Pochette Voice'];
};

export const periods = ['this month', 'last month', 'this week', 'last week', 'today', 'last seven days', 'this year'] as const;
const currencyCodes = new Set(Object.keys(CURRENCIES));

export function assistantInputs(action: AssistantAction, values: unknown): AssistantInputs {
  const result: AssistantInputs = {};
  if (!values || typeof values !== 'object' || Array.isArray(values)) return result;
  const source = values as Record<string, unknown>;
  for (const field of assistantSpec(action).inputs ?? []) {
    const raw = source[field];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (value.length <= 120 && !/[\u0000-\u001f\u007f]/.test(value) && value) result[field] = value;
  }
  return result;
}

export function createAssistantGateway(options: SessionOptions) {
  const allowedIntents = new Set(Object.values(assistantActions).flatMap((spec: Spec) => spec.intent ? [spec.intent] : []));
  const engine = createSession({
    ...options,
    allowedIntents,
    structuredFields: true,
    requireTapToConfirm: true,
    allowSpokenConfirmation: false,
    preferences: () => ({ ...options.preferences(), autoSave: false }),
  });
  return {
    async prepare(action: AssistantAction, input: unknown) {
      engine.cancel();
      if (!options.authorized()) return { kind: 'error' as const, message: 'Unlock Pochette to continue.' };
      if (!isAssistantAction(action)) return { kind: 'error' as const, message: 'This shortcut is unavailable.' };
      const spec = assistantSpec(action);
      const { currency, period, ...fields } = assistantInputs(action, input);
      const code = currency?.toUpperCase();
      if (code && !currencyCodes.has(code)) {
        return { kind: 'error' as const, message: 'Enter a currency code such as USD or LBP.' };
      }
      if (fields.amount && !/^\d{1,14}(?:\.\d{1,3})?$/.test(fields.amount)) {
        return { kind: 'error' as const, message: 'Enter an amount such as 25 or 25.50.' };
      }
      if (period && !periods.some(item => item === period)) {
        return { kind: 'error' as const, message: 'Choose a supported spending period.' };
      }
      if (!spec.intent || !spec.text) {
        options.navigate('/voice?mode=manual');
        return { kind: 'answer' as const, message: 'Opening Pochette Voice.' };
      }
      const isVehicleExpense = action === 'fuel' || action === 'maintenance';
      if (isVehicleExpense && !options.getState().vehicles.some(vehicle => !vehicle.deletedAt && !vehicle.isArchived)) {
        return { kind: 'error' as const, message: 'Add a vehicle before recording a vehicle expense.' };
      }
      const registryFields: Context['fields'] = {
        ...fields,
        ...(code ? { currency: code } : {}),
        ...(fields.date ? { date: normalize(fields.date) } : {}),
        ...(isVehicleExpense && !fields.category ? { category: action === 'fuel' ? 'Fuel' : 'Car Maintenance' } : {}),
      };
      const timeframe = period ?? (spec.inputs?.includes('period') ? 'this month' : '');
      const text = [spec.text, isVehicleExpense ? 'for my vehicle' : '', timeframe].filter(Boolean).join(' ');
      return engine.prepareAction(spec.intent, text, registryFields);
    },
    confirm: engine.confirm,
    cancel: engine.cancel,
  };
}
