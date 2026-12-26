import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { commandAfterWakePhrase, createWakePhraseDetector, wakeRequest } from '@/voice/wakePhrase';

it('recognizes a repeated wake during command capture without trusting weakly matched trailing text', () => {
  expect(wakeRequest('Hey Pochette, go back')).toBe('go back');
  expect(wakeRequest('Hey posit, go back')).toBe('');
  expect(wakeRequest('go back')).toBeUndefined();
});

describe('Pochette wake phrase', () => {
  it.each([
    ['Hey Pochette', ''],
    ['Hey Pochette, Hey Pochette', ''],
    ['Hey, Pochette!', ''],
    ['Hey pocket', ''],
    ['Hey post chat', ''],
    ['Hey post-chat, open budgets', 'open budgets'],
    ['Hey po chette, open settings', 'open settings'],
    ['Hey po shet', ''],
    ['Hey poshette', ''],
    [' hey pochette, I spent $12 on lunch. ', 'I spent $12 on lunch.'],
  ])('extracts only the command after %s', (transcript, expected) => {
    expect(commandAfterWakePhrase(transcript)).toBe(expected);
  });

  it.each([
    'I spent $12 on lunch',
    'She said hey Pochette earlier',
    'Hey Pochetteville',
    'Pochette spent $12',
    'post chat',
  ])('does not activate on %s', (transcript) => {
    expect(commandAfterWakePhrase(transcript)).toBeUndefined();
  });
});

describe('on-device wake recognition', () => {
  afterEach(() => { jest.useRealTimers(); });

  it.each(['Hey Poshat', 'Hey porshet', 'hey, um, Pochette', 'hey posh it', 'Hey posette',
    'Hey poach if', 'Hey Poach f', 'Hey poachette', 'Hey poach it', 'Hey poach it open budgets', 'Hey poachette log five dollars',
    'Hey po shit', 'Hey poh shed', 'Hey pauchette', 'Hey pouchette', 'Hey posh head', 'Hey posh hat', 'Hey pot shed', 'Hey pos', 'Hey posh'])(
    'only opens the panel for a familiar mishearing: %s', phrase => {
      expect(wakeRequest(phrase)).toBe('');
    });
  it.each(['A Pochette', 'A push chat', 'A pocket of change', 'Hey push it to me', 'Hey poach it in water', 'Hey post office', 'I said hey Poshat', 'Hey', 'A'])(
    'ignores everyday speech: %s', phrase => expect(wakeRequest(phrase)).toBeUndefined());

  it('keeps a split greeting across a natural recognizer restart, but never after cancellation', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const attempts = { lastHey: null };
    const first = createWakePhraseDetector(activate, undefined, attempts);
    first.accept('hey', true);
    first.finish();
    jest.advanceTimersByTime(700);
    createWakePhraseDetector(activate, undefined, attempts).accept('Poshat, confirm', true);
    expect(activate.mock.calls).toEqual([['']]);
    const next = createWakePhraseDetector(activate, undefined, attempts);
    next.accept('hey', false);
    next.cancel();
    createWakePhraseDetector(activate, undefined, attempts).accept('Pochette', true);
    expect(activate).toHaveBeenCalledTimes(1);
  });

  it('does not let repeated interim names starve the activation timer', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    for (let i = 0; i < 5; i++) {
      detector.accept('Hey Poshat', false);
      jest.advanceTimersByTime(200);
    }
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('opens for a plausible mishearing without running the trailing command', () => {
    const activate = jest.fn();
    createWakePhraseDetector(activate).accept('Hay posh yet, add an expense', true);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('opens on any Hey in the transcript when wakeOnHey is enabled', () => {
    const activate = jest.fn();
    createWakePhraseDetector(activate, undefined, undefined, { wakeOnHey: true }).accept('Hey pos', true);
    expect(activate.mock.calls).toEqual([['']]);

    const activateInline = jest.fn();
    createWakePhraseDetector(activateInline, undefined, undefined, { wakeOnHey: true }).accept('so hey what is up', true);
    expect(activateInline.mock.calls).toEqual([['']]);

    const activateAlt = jest.fn();
    createWakePhraseDetector(activateAlt, undefined, undefined, { wakeOnHey: true }).accept('Background noise', true, ['Hey']);
    expect(activateAlt.mock.calls).toEqual([['']]);

    const activateCmd = jest.fn();
    createWakePhraseDetector(activateCmd, undefined, undefined, { wakeOnHey: true }).accept('Hey Pochette, open budgets', true);
    expect(activateCmd.mock.calls).toEqual([['open budgets']]);

    const activateStandalone = jest.fn();
    createWakePhraseDetector(activateStandalone, undefined, undefined, { wakeOnHey: true }).accept('Hey!', true);
    expect(activateStandalone.mock.calls).toEqual([['']]);

    const activateNoHey = jest.fn();
    createWakePhraseDetector(activateNoHey, undefined, undefined, { wakeOnHey: true }).accept('They said something', true);
    expect(activateNoHey).not.toHaveBeenCalled();
  });

  it('requires two separate greetings when noise hides the name in the primary result', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Background noise', true, ['hey']);
    expect(activate).not.toHaveBeenCalled();
    jest.advanceTimersByTime(900);
    detector.accept('Background noise again', true, ['hey']);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('opens after clearly separated background speech without using the trailing words as a command', () => {
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('She said hey Pochette earlier', true);
    expect(activate).not.toHaveBeenCalled();
    detector.accept('Thanks for watching. Hey Pochette, go back', true);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it.each(['Hey porset', 'Hey posit, open settings', 'Hey post', 'Hey ppost', 'Hey, hey!', 'Hey push chat', 'Hay po sheet'])('opens the panel without executing speech after %s', transcript => {
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept(transcript, true);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('opens on a known alias after an unknown greeting', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey porst', true);
    expect(activate).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1050);
    detector.accept('Hey posette', true);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('ignores back-to-back greetings addressed to other people', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey Alex', true);
    jest.advanceTimersByTime(900);
    detector.accept('Hey Sam', true);
    expect(activate).not.toHaveBeenCalled();
  });

  it('never interprets ordinary long greetings as a repeated wake attempt', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey can you help me now', true);
    jest.advanceTimersByTime(1000);
    detector.accept('Hey are you coming to lunch', true);
    expect(activate).not.toHaveBeenCalled();
  });

  it('wakes after two separate final greetings across normal recognizer restarts', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const retries = { lastHey: null };
    const first = createWakePhraseDetector(activate, undefined, retries);
    first.accept('Hey', true);
    first.finish();
    expect(activate).not.toHaveBeenCalled();
    jest.advanceTimersByTime(900);
    createWakePhraseDetector(activate, undefined, retries).accept('Hey', true);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('ignores duplicate, delayed and interrupted greetings', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey', true);
    detector.accept('Hey', true);
    jest.advanceTimersByTime(4500);
    detector.accept('Hey', true);
    detector.accept('Something else', true);
    jest.advanceTimersByTime(500);
    detector.accept('Hey', true);
    expect(activate).not.toHaveBeenCalled();
  });

  it('keeps the wake-only spellings tied to the greeting', () => {
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('posit', true);
    detector.accept('hey position the card', true);
    expect(activate).not.toHaveBeenCalled();
  });

  it('opens the panel without submitting any interim command when a final result never arrives', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey pocket, transfer 30', false);
    expect(activate).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('uses the full primary command when it finalizes and only wakes once', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey Pochette', false);
    detector.accept('Hey Pochette, open settings', true);
    jest.advanceTimersByTime(1000);
    expect(activate.mock.calls).toEqual([['open settings']]);
  });

  it('uses an alternative only to open the panel', () => {
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('A pocket expense', true, ['Hey po shet, log lunch']);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('can open the panel from an interim alternative without submitting its command', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('a pocket expense', false, ['Hey Pochette, add lunch']);
    jest.advanceTimersByTime(1000);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('joins adjacent greeting and name segments without submitting any trailing command', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey', true);
    jest.advanceTimersByTime(750);
    detector.accept('Pochette, add lunch for 12 dollars', true);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('can also open from a greeting and name in separate interim results', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey', false);
    jest.advanceTimersByTime(500);
    detector.accept('Pochette', false);
    jest.advanceTimersByTime(1000);
    expect(activate.mock.calls).toEqual([['']]);
  });

  it('ignores a standalone name when the greeting is stale or separated by other speech', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey', true);
    jest.advanceTimersByTime(2500);
    detector.accept('Pochette', true);
    detector.accept('Hey', true);
    detector.accept('look at this', true);
    detector.accept('Pocket', true);
    expect(activate).not.toHaveBeenCalled();
  });

  it('clears the pending wake on a transcript correction or session cancellation', () => {
    jest.useFakeTimers();
    const activate = jest.fn();
    const detector = createWakePhraseDetector(activate);
    detector.accept('Hey pocket', false);
    detector.accept('A pocket of change', true);
    detector.finish();
    detector.accept('Hey Pochette', false);
    detector.cancel();
    jest.advanceTimersByTime(1000);
    expect(activate).not.toHaveBeenCalled();
  });
});
