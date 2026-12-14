import { expect, test } from '@jest/globals';
import { canContinueVoice, isCloseVoiceCommand, shouldWaitForWake } from '@/voice/conversation';

test.each(['Close Voice', 'close', 'Could you stop listening, please?', 'End the voice session.'])(
  'recognizes the session control %s', command => {
    expect(isCloseVoiceCommand(command)).toBe(true);
  },
);

test.each(['Cancel', 'Close my bank account', 'Stop recurring payments', 'How do I close Voice?'])(
  'does not dismiss Voice for %s', command => {
    expect(isCloseVoiceCommand(command)).toBe(false);
  },
);

test('opens another listen window for navigation, results and missing details, and pauses for review', () => {
  expect(canContinueVoice({ kind: 'answer', message: 'Opening budgets.' })).toBe(true);
  expect(canContinueVoice({ kind: 'success', message: 'Saved.' })).toBe(true);
  expect(canContinueVoice({ kind: 'question', message: 'Which account?' })).toBe(true);
  expect(canContinueVoice({ kind: 'confirm', message: 'Review this expense.' })).toBe(false);
  expect(canContinueVoice({ kind: 'confirm', message: 'Review this expense.', spokenConfirmation: 'expense' })).toBe(true);
  expect(canContinueVoice({ kind: 'error', message: 'Command unavailable.' })).toBe(false);
});

test('a failed command can be reawakened while a pending write stays in review', () => {
  expect(shouldWaitForWake(false, { kind: 'error', message: 'Try a different command.' })).toBe(true);
  expect(shouldWaitForWake(true, { kind: 'answer', message: 'Opening budgets.' })).toBe(true);
  expect(shouldWaitForWake(true, { kind: 'confirm', message: 'Review this expense.' })).toBe(false);
  expect(shouldWaitForWake(false, { kind: 'answer', message: 'Opening budgets.' })).toBe(false);
});

test('automatically listens once after a misheard confirmation while keeping the review visible', () => {
  const review = { kind: 'confirm', message: '$10.00', spokenConfirmation: 'expense' } as const;
  const retry = { ...review, retryNotice: 'Say confirm expense again.' };
  expect(canContinueVoice(retry, review)).toBe(true);
  expect(canContinueVoice(retry, retry)).toBe(false);
  expect(shouldWaitForWake(true, retry)).toBe(false);
});
