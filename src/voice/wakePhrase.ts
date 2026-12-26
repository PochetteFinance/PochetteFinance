const wakePrefix = /^hey[\s,]+(?:poch[eé]t(?:tes?)?|pocket|poshet(?:te)?|post[\s-]*chat|po[\s-]+(?:chat|chette|shet))\b[\s.,!?;:–—-]*/i;
// The offline English recognizer can render the French name this way.
// A weaker match may open the panel, but cannot supply a command.
const wakeOnlyPrefix = /^(?:hey+|hay|ay|eh)[\s,.-]+(?:(?:uh|um)[\s,]+)?(?:porset|posit|push[\s-]*(?:chat|et(?:te)?)|p(?:o|oh|oe|au|ou|our)[\s-]*(?:shet(?:te)?|chette|chat|sheet|set|shat|shit|shed)|p(?:o|a|au|ou)chet(?:te)?|pocket|posh[\s-]*(?:yet|et(?:te)?|at|it|hat|head|ed)|p(?:o|or)s[eh]t(?:te)?|poachette|porschette|posette|porshet(?:te)?|poshit|po[\s-]+chet|pot[\s-]*shed|paw[\s-]*shed)\b/i;
// Common English words are too broad for a prefix match.
// Accept only a whole utterance, never "a pocket of change" or "hey post office".
const clippedWake = /^(?:(?:hey+|hay|ay|eh)[\s,]+(?:p{1,2}ost|poche|posh|pos|poach(?:ette| if| f)|p(?:o|u)sh[\s-]*it))[\s,.!?]*$/i;
// Android sometimes transcribes the name as "poach it". Limit the alias
// to a short wake or a command-shaped continuation and only open the panel.
const poachItWake = /^(?:hey|hay)[\s,]+poach[\s-]+it(?:[\s,]+(?:open|show|record|log|add|go back|how much|i spent|i paid)\b.*)?[\s,.!?]*$/i;
const greeting = /^(?:hey+|hay)[\s,.!?]*$/i;
const anyHey = /\b(?:hey+|hay)\b/i;
const repeatedGreeting = /^(?:hey+|hay)[\s,.!?]+(?:hey+|hay)[\s,.!?]*$/i;
const repeatWindowMs = 4000;
// Some recognizers attach surrounding speech before a pause. Only the exact
// phrase can wake from inside the transcript, and it cannot supply a command.
const wakeAfterPause = /[.!?;:]\s+hey[\s,]+poch[eé]tte\b/i;

export function commandAfterWakePhrase(transcript: string): string | undefined {
  let command = transcript.trim();
  if (!wakePrefix.test(command)) return undefined;
  while (wakePrefix.test(command)) command = command.replace(wakePrefix, '').trim();
  return command;
}

export function wakeRequest(transcript: string): string | undefined {
  const text = transcript.trim();
  return commandAfterWakePhrase(text) ?? (wakeOnlyPrefix.test(text) || clippedWake.test(text) || poachItWake.test(text) || repeatedGreeting.test(text) ? '' : undefined);
}

// Some on-device recognizers send an interim result without finalizing it.
// That can open the panel, but only a final primary result can supply a command.
export function createWakePhraseDetector(
  activate: (command: string) => void,
  delay = 950,
  retries: { lastHey: number | null; greetingUntil?: number } = { lastHey: null },
  { wakeOnHey = false } = {},
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let provisional = false;
  let activated = false;

  function clearProvisional() {
    clearTimeout(timer);
    timer = undefined;
    provisional = false;
  }

  function cancel() {
    clearProvisional();
    retries.greetingUntil = 0;
    retries.lastHey = null;
  }

  function wake(command: string) {
    if (activated) return;
    activated = true;
    cancel();
    activate(command);
  }

  function finish() {
    if (provisional) wake('');
  }

  return {
    accept(text: string, final: boolean, alternatives: readonly string[] = []) {
      if (activated) return;
      const command = wakeRequest(text);
      const now = Date.now();
      const noisyPhrase = wakeAfterPause.test(text);
      const matches = (value: string) => !repeatedGreeting.test(value.trim()) &&
        (wakeRequest(value) !== undefined || wakeAfterPause.test(value));
      const afterGreeting = now < (retries.greetingUntil ?? 0);
      const splitPhrase = afterGreeting && matches('hey ' + text);
      const alternativePhrase = alternatives.some(value => matches(value) ||
        (afterGreeting && matches('hey ' + value)));
      const anyHeyMatch =
        wakeOnHey && (anyHey.test(text) || alternatives.some((value) => anyHey.test(value)));
      if (final) {
        clearProvisional();
        if (command !== undefined) wake(command);
        else if (noisyPhrase || splitPhrase || alternativePhrase || anyHeyMatch) wake('');
        else if (greeting.test(text.trim()) ||
          alternatives.some(value => greeting.test(value.trim()))) {
          const elapsed = retries.lastHey === null ? Infinity : now - retries.lastHey;
          // Two short greetings also cover cases where the name is repeatedly
          // misheard. Ignore immediate duplicate result callbacks.
          if (elapsed >= 250 && elapsed <= repeatWindowMs) wake('');
          else if (elapsed >= 250) retries.lastHey = now;
          retries.greetingUntil = greeting.test(text.trim()) ? now + 2200 : 0;
        } else {
          retries.lastHey = null;
          retries.greetingUntil = 0;
        }
      } else if (
        command !== undefined ||
        noisyPhrase ||
        splitPhrase ||
        alternativePhrase ||
        anyHeyMatch
      ) {
        // Identical interim callbacks must not postpone activation indefinitely.
        // Give a growing inline command time to reach its final result.
        if (provisional && !command) return;
        clearTimeout(timer);
        provisional = true;
        timer = setTimeout(finish, delay);
      } else {
        clearProvisional();
        // Some recognizers emit replacement interim segments and never send a
        // final result for the greeting. Keep only an isolated "hey" briefly.
        retries.greetingUntil = greeting.test(text.trim()) ? now + 2200 : 0;
      }
    },
    finish,
    cancel,
  };
}
