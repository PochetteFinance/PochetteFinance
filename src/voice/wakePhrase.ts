const wakePrefix = /^hey[\s,]+(?:poch[eé]t(?:tes?)?|pocket|poshet(?:te)?|post[\s-]*chat|po[\s-]+(?:chat|chette|shet))\b[\s.,!?;:–—-]*/i;
// The offline English recognizer can render the French name this way.
// A weaker match may open the panel, but cannot supply a command.
const wakeOnlyPrefix = /^(?:hey+|hay)[\s,]+(?:porset|posit|p{1,2}ost|push[\s-]*chat|poh[\s-]*(?:shet|chette)|po[\s-]*(?:sheet|set|shat)|pochet(?:te)?|pocket|poshette)\b/i;
const greeting = /^(?:hey+|hay)[\s,.!?]*$/i;
const repeatedGreeting = /^(?:hey+|hay)[\s,.!?]+(?:hey+|hay)[\s,.!?]*$/i;
const shortWakeAttempt = /^(?:hey+|hay)[\s,]+[a-z]{2,12}(?:[\s-]+[a-z]{2,8})?[\s,.!?]*$/i;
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
  return commandAfterWakePhrase(text) ?? (wakeOnlyPrefix.test(text) || repeatedGreeting.test(text) ? '' : undefined);
}

// Some on-device recognizers send an interim result without finalizing it.
// That can open the panel, but only a final primary result can supply a command.
export function createWakePhraseDetector(
  activate: (command: string) => void,
  delay = 950,
  retries: { lastHey: number | null } = { lastHey: null },
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let provisional = false;
  let activated = false;
  let greetingUntil = 0;

  function clearProvisional() {
    clearTimeout(timer);
    timer = undefined;
    provisional = false;
  }

  function cancel() {
    clearProvisional();
    greetingUntil = 0;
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
      const command = commandAfterWakePhrase(text);
      const wakeOnly = wakeOnlyPrefix.test(text.trim());
      const now = Date.now();
      const noisyPhrase = wakeAfterPause.test(text);
      const matches = (value: string) => commandAfterWakePhrase(value) !== undefined ||
        wakeOnlyPrefix.test(value.trim()) || wakeAfterPause.test(value);
      const splitPhrase = now < greetingUntil && matches('hey ' + text);
      const alternativePhrase = alternatives.some(value => matches(value) ||
        (now < greetingUntil && matches('hey ' + value)));
      if (final) {
        clearProvisional();
        if (command !== undefined) wake(command);
        else if (wakeOnly || noisyPhrase || splitPhrase || alternativePhrase || repeatedGreeting.test(text.trim())) wake('');
        else if (greeting.test(text.trim()) || shortWakeAttempt.test(text.trim())) {
          const elapsed = retries.lastHey === null ? Infinity : now - retries.lastHey;
          // Two short greetings also cover cases where the name is repeatedly
          // misheard. Ignore immediate duplicate result callbacks.
          if (elapsed >= 250 && elapsed <= repeatWindowMs) wake('');
          else if (elapsed >= 250) retries.lastHey = now;
          greetingUntil = now + 2200;
        } else {
          // Android may finalize the greeting on its own, then return the name
          // in the next segment. Only use that pair to open the microphone.
          retries.lastHey = null;
          greetingUntil = [text, ...alternatives].some(value => greeting.test(value.trim())) ? now + 2200 : 0;
        }
      } else if (command !== undefined || wakeOnly || noisyPhrase || splitPhrase || alternativePhrase) {
        clearTimeout(timer);
        provisional = true;
        timer = setTimeout(finish, delay);
      } else {
        clearProvisional();
        // Some recognizers emit replacement interim segments and never send a
        // final result for the greeting. Keep only an isolated "hey" briefly.
        if (greeting.test(text.trim())) greetingUntil = now + 2200;
      }
    },
    finish,
    cancel,
  };
}
