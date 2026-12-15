import { expect, test } from '@jest/globals';
import { canContinueVoice, isCloseVoiceCommand, recognitionHints, shouldWaitForWake } from '@/voice/conversation';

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
  expect(shouldWaitForWake(false, retry, retry)).toBe(true);
  expect(shouldWaitForWake(false, retry, review)).toBe(false);
});

test('a missed command gets a bounded retry, never a retry for a failed write', () => {
  const miss = { kind: 'error', message: 'Try again.', retryable: true } as const;
  expect(canContinueVoice(miss)).toBe(true);
  expect(shouldWaitForWake(false, miss)).toBe(false);
  expect(canContinueVoice(miss, miss)).toBe(false);
  expect(shouldWaitForWake(false, miss, miss)).toBe(true);
  expect(canContinueVoice({ kind: 'error', message: 'Could not save.' })).toBe(false);
});

test('only prompt with relevant choices and never bias speech towards approving a change', () => {
  expect(recognitionHints({ kind: 'question', field: 'account', message: 'Which?', details: ['Travel Cash', 'Bank'] }))
    .toEqual(['Travel Cash', 'Bank']);
  expect(recognitionHints({ kind: 'confirm', message: '$15', spokenConfirmation: 'expense' }).join(' '))
    .not.toMatch(/confirm|yes|15/);
  expect(recognitionHints({ kind: 'answer', message: 'Balance', details: ['$123'] })).not.toContain('$123');
});

test('dynamically biases recognizer with active user wallets, categories, and vehicles while excluding unsafe strings', () => {
  const hints = recognitionHints(undefined, {
    accounts: [
      { name: 'Whish', currencyCode: 'USD', isArchived: false, deletedAt: null },
      { name: 'Byblos Bank', currencyCode: 'LBP', isArchived: false, deletedAt: null },
      { name: 'Old Wallet', currencyCode: 'USD', isArchived: true, deletedAt: null },
      { name: 'Card 4242', currencyCode: 'USD', isArchived: false, deletedAt: null },
    ],
    categories: [
      { name: 'Subscriptions', isArchived: false, deletedAt: null },
      { name: 'Confirm Bills', isArchived: false, deletedAt: null },
    ],
    vehicles: [
      { name: 'Mazda', make: 'Mazda', model: 'CX', isArchived: false, deletedAt: null },
    ],
  });
  expect(hints).toEqual(expect.arrayContaining(['Whish', 'Byblos Bank', 'LBP', 'Subscriptions', 'Mazda', 'Pochette']));
  expect(hints).not.toContain('Old Wallet');
  expect(hints).not.toContain('Card 4242');
  expect(hints).not.toContain('Confirm Bills');
});
