import type { Reply } from './engine/types';

export const FOLLOW_UP_LISTEN_MS = 14_000;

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

// Supply a short list of vocabulary for this turn. Never bias the recognizer
// towards an approval, or use a secondary hypothesis to confirm a payment.
export function recognitionHints(reply?: Reply): string[] {
  if (reply?.kind === 'question' && reply.details?.length &&
    (reply.field === 'account' || reply.field === 'destination' || reply.field === 'category' || reply.field === 'vehicle')) {
    return reply.details.filter(value => value.length <= 60).slice(0, 32);
  }
  if (reply?.spokenConfirmation) return ['change the amount', 'use another wallet', 'change the category', 'cancel'];
  return ['Pochette', 'add an expense', 'groceries', 'fuel', 'Lebanese pounds', 'dollars', 'spending', 'budgets'];
}
