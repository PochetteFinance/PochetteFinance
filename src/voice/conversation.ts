import type { Reply } from './engine/types';

export const FOLLOW_UP_LISTEN_MS = 14_000;

export function isCloseVoiceCommand(command: string) {
  const words = command.toLowerCase().replace(/[,.!?;:]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(?:please |(?:can|could|would) you )+/, '').replace(/ please$/, '');
  return /^(?:close(?: (?:pochette )?voice)?|dismiss (?:pochette )?voice|stop(?: listening)?|end (?:the )?(?:voice )?session)$/.test(words);
}

export function canContinueVoice(reply: Reply, previous?: Reply): boolean {
  if (reply.retryNotice && previous?.retryNotice) return false;
  return reply.kind === 'question' || reply.kind === 'answer' || reply.kind === 'success' ||
    (reply.kind === 'confirm' && reply.spokenConfirmation === 'expense');
}

export function shouldWaitForWake(captureQuiet: boolean, reply?: Reply): boolean {
  return reply?.kind !== 'confirm' && (captureQuiet || reply?.kind === 'error');
}
