import { assistantInputs, isAssistantAction, type AssistantAction, type AssistantInputs } from './externalActions';

export type AssistantRequest = { action: AssistantAction; inputs: AssistantInputs };
const MAX_AGE_MS = 120_000;
const tokenPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function readAssistantRequest(raw: unknown, now = Date.now()): AssistantRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const { action, inputs, timestamp } = raw as Record<string, unknown>;
  if (!isAssistantAction(action) || typeof timestamp !== 'number' || !Number.isFinite(timestamp) ||
    timestamp > now + 1000 || now - timestamp > MAX_AGE_MS) return null;
  return { action, inputs: assistantInputs(action, inputs) };
}

export function parseAssistantRoute(action: unknown, token: unknown) {
  if (typeof token === 'string' && tokenPattern.test(token) && action === undefined) return { token };
  if (token === undefined && isAssistantAction(action)) return { action };
  return null;
}
