import { repairAsrTranscript } from './asrNormalize';
import { datePattern, isExpenseLabel, normalize, numberValue, periodPattern, stripMoney } from './language';
import { interpretPhrasing, uncertainWrite } from './intent';
import { iouDefinitions } from './ious';
import { destinations, operations } from './operations';
import { scoreCommand } from './scoring';
import { queries } from './queries';
import { history, transactions } from './transactions';
import { type Context, type Definition, type Field, Missing, type Plan, type Reply, type SessionOptions, type Undo, VoiceError } from './types';

export type { Definition, Reply, SessionOptions } from './types';
export const registry: Definition[] = [...destinations, ...operations, ...iouDefinitions, ...transactions, ...queries, history];

type Draft = { entry: Definition; text: string; fields: Context['fields']; question?: Field; choices?: string[]; preview?: string; manual?: boolean; inferred?: boolean };
const failure = (message: string): Reply => ({ kind: 'error', message });
const expiry = 120_000;
const duplicateWindow = 12_000;
// Repeated OS launches may mount a new assistant while the first database operation is in flight.
const inFlight = new WeakSet<SessionOptions['getState']>();
const recent = new WeakMap<SessionOptions['getState'], Map<number, number>>();

function spokenConfirmationFor(entryId: string): Reply['spokenConfirmation'] {
  if (entryId === 'expense' || entryId === 'vehicle.expense') return 'expense';
  return entryId === 'income' || entryId === 'transfer' ? entryId : undefined;
}

// Retain short-lived duplicate keys only, never the session's text or preview.
function duplicateKey(values: unknown[]) {
  const input = JSON.stringify(values);
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  return hash;
}

function cleanCommand(text: string) {
  return text.replace(/^(?:(?:hey )?pochette |please |(?:can|could|would) you |just |um |uh )+/, '').replace(/ please$/, '');
}

function matches(entry: Definition, command: string) {
  return entry.patterns.some(pattern => pattern.test(command));
}

function scored(command: string) {
  return scoreCommand(command, canonical => destinations.some(entry => entry.id !== 'guide' && matches(entry, canonical)));
}

class CommandChoice extends VoiceError {
  constructor(readonly choices: string[]) { super('Which appearance would you like?'); }
}

class UnknownCommand extends VoiceError {}

function classify(text: string, categories?: Context['state']['categories']): Draft {
  const command = cleanCommand(text);
  const entry = registry.find(item => matches(item, command));
  if (!entry || entry.id === 'guide') {
    const variant = interpretPhrasing(command, categories);
    if (variant) {
      const allowed = variant.kind === 'query' ? ['analytics', 'balance', 'bills'] :
        ['expense', 'vehicle.expense', 'income'];
      const inferred = registry.find(item =>
        allowed.includes(item.id) &&
        item.patterns.some(pattern => pattern.test(variant.text)));
      if (inferred) return {
        entry: inferred, text: variant.text, fields: {},
        inferred: true, manual: true,
      };
    }
    const fallback = scored(command);
    if (fallback?.kind === 'question') throw new CommandChoice(fallback.choices);
    if (fallback?.kind === 'match') {
      const matched = registry.find(item => (item.id === 'theme' || item.risk === 'navigation') && matches(item, fallback.text));
      if (matched) return { entry: matched, text: fallback.text, fields: {}, inferred: true, manual: true };
    }
  }
  if (!entry) throw new UnknownCommand('I didn’t catch that. Try “I spent 10 dollars on lunch” or “What can you do?”');
  if (entry.confirmation !== 'never' && uncertainWrite.test(command)) {
    throw new VoiceError('Give one clear instruction or cancel.');
  }
  return { entry, text: command, fields: {} };
}

function correct(text: string, draft: Draft): Draft | undefined {
  if (spokenConfirmationFor(draft.entry.id)) {
    text = text.replace(/^(?:no )?i meant /, 'actually ')
      .replace(/^(?:that|it) was (?:actually )?/, 'actually ')
      .replace(/^(?:no |actually )(?=use |from |put (?:it|that) under |charge (?:it|that) to )/, '')
      .replace(/^(?:charge|bill) (?:it|that) to |^(?:pay|paid) (?:with|from) |^from /, 'use account ')
      .replace(/^(?:put|file) (?:it|that) (?:under|in) |^categorize (?:it|that) as |^under /, 'use category ')
      .replace(/^(?:add|include) (?:a )?note (?:saying )?/, 'use note ')
      .replace(/^(?:make|change) (?:it|that) (?:to )?(?:from|using) /, 'use account ');
    if (text.match(datePattern)?.[0] === text) text = 'actually ' + text;
    const combined = text.match(/^(?:actually|make (?:it|that)|change (?:it|that) to|change the amount to) (.+?) (?:from|using|with|out of) (.+?)(?: instead)?$/);
    if (combined && !stripMoney(combined[1])) {
      return { ...draft, fields: { ...draft.fields, amount: combined[1], account: combined[2] },
        manual: true, preview: undefined };
    }
  }
  const requestedEdit = text.match(/^(?:actually )?(?:change|switch|set|update) (?:the |my )?(wallet|account|amount|category|date|note|destination) to (.+?)(?: instead)?$/);
  if (requestedEdit) {
    const field = (requestedEdit[1] === 'wallet' ? 'account' : requestedEdit[1]) as Field;
    if (![...draft.entry.optional ?? [], ...draft.entry.required].includes(field)) return;
    return { ...draft, fields: { ...draft.fields, [field]: requestedEdit[2] }, manual: true, preview: undefined };
  }
  if (!/^(?:actually|no |use |make (?:it|that)|change (?:it|that)|instead )/.test(text)) return;
  const value = text.replace(/^(?:actually |no |use |make (?:it|that) |change (?:it|that) (?:to )?|instead )+/, '').replace(/ instead$/, '');
  const qualified = value.match(/^(?:from |account |category |under |to |into |note |vehicle |date |amount )/);
  const field: Field = qualified ? /^(from|account)/.test(value) ? 'account' : /^(to|into)/.test(value) ? 'destination' :
    /^(category|under)/.test(value) ? 'category' : qualified[0].trim() as Field :
    datePattern.test(value) ? 'date' : /^use /.test(text) && !/\d/.test(value) ? 'account' : 'amount';
  if (![...draft.entry.optional ?? [], ...draft.entry.required].includes(field)) return;
  return { ...draft, fields: { ...draft.fields, [field]: value.replace(qualified?.[0] ?? '', '') }, manual: true, preview: undefined };
}

function followUpValue(field: Field, text: string, choices?: string[]) {
  if (choices?.length && ['account', 'destination', 'category', 'vehicle', 'person', 'recurring', 'budget', 'goal'].includes(field)) {
    const ordinal = text.match(/^(?:(?:use|choose|pick) )?(?:the )?(first|second|third|fourth|fifth)(?: one| option)?$/)?.[1];
    if (ordinal) return choices[['first', 'second', 'third', 'fourth', 'fifth'].indexOf(ordinal)] ?? text;
  }
  if (field === 'amount') return text.replace(/^(?:it (?:was|is)|that was|its|make it|(?:about|around|roughly))\s+/, '');
  if (field === 'account' || field === 'destination') {
    return text.replace(/^(?:use|from|using|with|in|to|into|out of)\s+/, '');
  }
  if (field === 'category') return text.replace(/^(?:under|for|as|category)\s+/, '');
  return text;
}

export function createSession(options: SessionOptions) {
  const now = options.now ?? (() => new Date());
  let owner: string | undefined;
  let touched = 0;
  let pending: Draft | undefined;
  let previous: Draft | undefined;
  let appearanceChoices: string[] = [];
  let remaining: Draft[] = [];
  let undo: Undo | undefined;
  let generation = 0;
  let running = false;

  function cancel() {
    generation++;
    pending = previous = undo = undefined;
    appearanceChoices = [];
    owner = undefined;
    remaining = [];
  }

  function guard(entry?: Definition) {
    if (!options.authorized()) throw new VoiceError('Unlock Pochette to continue.');
    if (entry && options.allowedIntents && !options.allowedIntents.has(entry.id)) {
      throw new VoiceError('Try the example for this lesson.');
    }
    const state = options.getState();
    const identity = JSON.stringify([state.settings.syncOwnerId, state.syncStatus.userEmail]);
    if (!state.isHydrated || state.isLoading || owner !== undefined && owner !== identity) {
      throw new VoiceError('Your ledger changed or is still loading. Start again.');
    }
    if (state.settings.hideBalances && entry?.risk !== 'navigation' && entry?.id !== 'theme') {
      throw new VoiceError('Financial commands are unavailable while balances are hidden.');
    }
    owner = identity;
    return state;
  }

  async function commit(draft: Draft, plan: Plan): Promise<Reply> {
    const token = generation;
    const key = options.getState;
    guard(draft.entry);
    if (inFlight.has(key)) throw new VoiceError('A change is already in progress.');
    const instant = now().getTime();
    const changes = recent.get(key) ?? new Map<number, number>();
    for (const [id, stamp] of changes) if (instant - stamp >= duplicateWindow || stamp > instant) changes.delete(id);
    // The account version changes after saving. Compare the normalized details as well as the request.
    const signature = duplicateKey([owner, draft.entry.id, draft.text, draft.fields]);
    const result = duplicateKey([owner, draft.entry.id, plan.title, plan.message, plan.details]);
    if (changes.has(signature) || changes.has(result)) throw new VoiceError('That change was already saved. Check it before repeating it.');
    inFlight.add(key);
    try {
      const saved = await draft.entry.execute(plan);
      changes.set(signature, instant);
      changes.set(result, instant);
      recent.set(key, changes);
      if (generation !== token) return failure('Session closed. Check your ledger before repeating the command.');
      guard(draft.entry);
      undo = saved.undo;
      return draft.entry.format(saved.message, Boolean(undo));
    } finally {
      inFlight.delete(key);
    }
  }

  async function resolve(draft: Draft, confirming = false, review?: 'retry' | 'correction'): Promise<Reply> {
    const state = guard(draft.entry);
    pending = undefined;
    let response: Reply | Plan;
    try {
      response = draft.entry.validate({
        ...draft, state, getPortfolio: options.getPortfolio, prefs: options.preferences(), now: now(), navigate: options.navigate, goBack: options.goBack,
      });
    } catch (error) {
      if (!(error instanceof Missing) || confirming || review) throw error;
      pending = { ...draft, question: error.field, choices: error.choices, preview: undefined, manual: true };
      return { kind: 'question', message: error.message, details: error.choices, ...(options.structuredFields ? { field: error.field } : {}) };
    }
    if (response.kind !== 'plan') {
      if (draft.entry.risk === 'read') previous = draft;
      return response;
    }
    if ((confirming || review === 'retry') && response.fingerprint !== draft.preview) {
      throw new VoiceError('The details changed. Please review a new command.');
    }
    if (confirming || !draft.manual && draft.entry.confirmation === 'preference' && response.auto && options.preferences().autoSave) {
      return commit(draft, response);
    }
    pending = { ...draft, question: undefined, preview: response.fingerprint };
    const spokenConfirmation = options.allowSpokenConfirmation ? spokenConfirmationFor(draft.entry.id) : undefined;
    return { kind: 'confirm', title: response.title, message: response.message, details: response.details,
      ...(spokenConfirmation ? { spokenConfirmation } : {}) };
  }

  async function runSequence(draft: Draft, confirming = false): Promise<Reply> {
    const completed: string[] = [];
    let current: Draft | undefined = draft;
    while (current) {
      let reply: Reply;
      try {
        reply = await resolve(current, confirming);
      } catch (error) {
        if (!completed.length || !options.authorized()) throw error;
        remaining = [];
        return { kind: 'error', message: 'The next command could not be completed.', details: completed };
      }
      if (reply.kind === 'question' || reply.kind === 'confirm' || reply.kind === 'error' || !remaining.length) {
        if (!completed.length) return reply;
        if (reply.kind === 'question') return { ...reply, title: completed.join(' ') };
        return { ...reply, details: [...completed, ...(reply.details ?? [])] };
      }
      completed.push(reply.message, ...(reply.details ?? []));
      current = remaining.shift();
      confirming = false;
    }
    return failure('No command to process.');
  }

  function scoreAlternative(rawCandidate: string, state: Context['state'] | undefined): { score: number; intent?: string } {
    const repaired = normalize(repairAsrTranscript(rawCandidate, state?.accounts));
    if (!repaired) return { score: 0 };
    try {
      const draft = classify(repaired, state?.settings.hideBalances ? undefined : state?.categories);
      const intent = spokenConfirmationFor(draft.entry.id) ?? draft.entry.id;
      if (!state || !options.authorized()) return { score: 2, intent };
      if (state.settings.hideBalances && draft.entry.risk !== 'navigation' && draft.entry.id !== 'theme') return { score: 1, intent };
      if (options.allowedIntents && !options.allowedIntents.has(draft.entry.id)) return { score: 1, intent };
      try {
        draft.entry.validate({
          ...draft,
          state,
          getPortfolio: options.getPortfolio,
          prefs: options.preferences(),
          now: now(),
          // Dry-run validation must never trigger navigation side effects.
          navigate: () => {},
          goBack: () => false,
        });
        // Complete, unambiguous parse with all required entities resolved.
        return { score: 4, intent };
      } catch (error) {
        if (error instanceof Missing) return { score: 2, intent };
        return { score: 1, intent };
      }
    } catch (error) {
      if (error instanceof CommandChoice) return { score: 2 };
      return { score: 0 };
    }
  }

  async function dispatch(action: 'submit' | 'confirm' | 'undo', raw = '', spokenReview = false,
    structured?: { id: string; text: string; fields: Context['fields'] },
    alternatives?: readonly string[]): Promise<Reply> {
    if (running) return failure('Please wait for the current command.');
    running = true;
    try {
      const instant = now().getTime();
      if (instant - touched >= expiry || instant < touched) cancel();
      touched = instant;
      if (structured) {
        const entry = registry.find(item => item.id === structured.id);
        if (!entry || !options.allowedIntents?.has(entry.id)) throw new VoiceError('This shortcut is unavailable.');
        const edit = pending?.entry === entry && pending.text === structured.text;
        const priorFields = edit ? pending?.fields : undefined;
        pending = previous = undefined;
        remaining = [];
        appearanceChoices = [];
        return await runSequence({
          entry, text: structured.text, fields: { ...priorFields, ...structured.fields }, manual: true,
        });
      }
      const reviewKind = spokenReview && options.allowSpokenConfirmation && pending?.preview
        ? spokenConfirmationFor(pending.entry.id) : undefined;
      const reviewingPayment = reviewKind ? pending : undefined;
      if (raw.length > 500 && !reviewingPayment) throw new VoiceError('Try a shorter command.');
      const liveState = options.authorized() ? options.getState() : undefined;
      let chosenRaw = raw;
      let usedAlternative = false;
      // N-best hypothesis rescoring: only for regular commands, NEVER for spoken payment confirmations.
      const primaryText = normalize(raw);
      const control = /^(?:cancel|stop|never ?mind|forget|discard|start over|no|undo|confirm|yes|save it)\b/.test(primaryText);
      if (action === 'submit' && !spokenReview && !pending && !control && alternatives?.length) {
        const primary = scoreAlternative(raw, liveState);
        let bestScore = primary.score;
        for (const candidate of alternatives.slice(0, 4)) {
          if (bestScore >= 4) break;
          if (!candidate.trim() || candidate.length > 500) continue;
          const result = scoreAlternative(candidate, liveState);
          if (primary.intent && result.intent !== primary.intent) continue;
          if (result.score > bestScore) {
            bestScore = result.score;
            chosenRaw = candidate;
            usedAlternative = true;
          }
        }
      }
      const preparedRaw = reviewingPayment ? chosenRaw : repairAsrTranscript(chosenRaw, liveState?.accounts);
      const text = preparedRaw.length > 500 ? '' : normalize(preparedRaw);
      if (action === 'submit' && (/^(?:cancel(?: it| that| this)?|stop|never ?mind|forget it|discard (?:it|that)|start over)$/.test(text) || text === 'no' && !reviewingPayment)) {
        cancel();
        return { kind: 'answer', message: 'Canceled.' };
      }
      const explicitConfirmation = /^(?:please |yes |go ahead and )?confirm(?: (?:the |this |that )?(expense|income|transfer)| it| that)?(?: please)?$/.exec(text);
      if (reviewingPayment) {
        if (explicitConfirmation && (!explicitConfirmation[1] || explicitConfirmation[1] === reviewKind)) {
          return await runSequence(reviewingPayment, true);
        }
        const command = cleanCommand(text);
        const correction = !scored(command) && !destinations.some(entry => matches(entry, command)) &&
          !uncertainWrite.test(command) && correct(command, reviewingPayment);
        let retryNotice = 'I didn’t hear a confirmation. Your draft is still open.';
        if (correction) {
          try {
            return await resolve(correction, false, 'correction');
          } catch (error) {
            if (!(error instanceof VoiceError)) throw error;
            retryNotice = 'That detail wasn’t changed. You can try the correction again or close Voice.';
          }
        }
        const reply = await resolve({ ...reviewingPayment, manual: true }, false, 'retry');
        return { ...reply, retryNotice };
      }
      if (action === 'undo' || text === 'undo') {
        const state = guard();
        if (!undo || pending) throw new VoiceError('No recent change is available to undo.');
        if (inFlight.has(options.getState)) throw new VoiceError('A change is already in progress.');
        const rollback = undo;
        undo = undefined;
        const token = generation;
        inFlight.add(options.getState);
        try { await rollback(state); } finally { inFlight.delete(options.getState); }
        if (token !== generation) return failure('Session closed. Check your ledger.');
        guard();
        cancel();
        return { kind: 'success', message: 'Undone.' };
      }
      if (action === 'confirm' || explicitConfirmation || /^(?:yes|save it)$/.test(text)) {
        if (action === 'submit' && pending?.question && spokenConfirmationFor(pending.entry.id)) {
          // A confirmation cannot supply a missing amount, wallet or category.
          return await runSequence({ ...pending, manual: true });
        }
        if (!pending?.preview) return failure('No pending change. Say the command again.');
        if (action !== 'confirm' && (options.requireTapToConfirm || pending.entry.risk !== 'low' || pending.inferred)) {
          return await runSequence(pending);
        }
        return await runSequence(pending, true);
      }
      if (appearanceChoices.length) {
        const choice = cleanCommand(text).match(/^(?:the )?(dark|light|system)(?: (?:one|mode|theme))?$/)?.[1];
        const selected = choice && appearanceChoices.some(label => label === 'Use ' + choice + ' mode');
        appearanceChoices = [];
        if (selected) {
          return await runSequence({ ...classify('use ' + choice + ' mode'), inferred: true, manual: true });
        }
      }
      const prior = pending;
      pending = undefined;
      const command = cleanCommand(text);
      const newControl = prior && (scored(command) || destinations.some(entry => matches(entry, command)));
      const amountAnswer = prior?.question === 'amount' && spokenConfirmationFor(prior.entry.id);
      const ordinalAnswer = prior?.choices?.length && /^(?:use|choose|pick) (?:the )?(?:first|second|third|fourth|fifth)(?: one| option)?$/.test(text);
      const correction = prior && !newControl && !ordinalAnswer && !(amountAnswer && /^(?:it was|that was|make it) /.test(text)) && correct(text, prior);
      if (correction) return await runSequence(correction);
      const followUp = text.replace(/^(?:and |what about |how about |for )+/, '').replace(/ (?:then|instead)$/, '');
      if (previous && !prior && (followUp.match(periodPattern)?.[0] === followUp || followUp.match(datePattern)?.[0] === followUp)) {
        const next = previous.text.replace(periodPattern, '').replace(datePattern, '').trim() + ' ' + followUp;
        return await runSequence({ ...previous, text: next });
      }
      if (previous?.entry.id === 'analytics' && !prior && /^(?:what about|how about|and) /.test(text) &&
        !/\b(?:earn|earned|income|savings|saved|compare|most|biggest|average|from|using|with)\b/.test(previous.text)) {
        const state = guard(previous.entry);
        const category = followUp.replace(periodPattern, '').replace(/^on /, '').trim();
        if (isExpenseLabel(category, state.categories)) {
          const period = followUp.match(periodPattern)?.[0] ?? previous.text.match(periodPattern)?.[0] ?? '';
          return await runSequence({ ...previous, text: ('how much did i spend on ' + category + ' ' + period).trim(), fields: {} });
        }
      }
      if (prior?.question && text && !newControl && !registry.some(entry => matches(entry, command))) {
        if (uncertainWrite.test(text) && prior.entry.confirmation !== 'never') {
          if (spokenConfirmationFor(prior.entry.id)) {
            const reply = await resolve(prior);
            return { ...reply, retryNotice: 'Please give one detail at a time, or say “Cancel”.' };
          }
          throw new VoiceError('Give one clear detail or start a new command.');
        }
        const value = followUpValue(prior.question, text, prior.choices);
        if (amountAnswer) {
          // Keep wallet, date and purpose when they arrive with the amount.
          // Re-parse the whole answer instead of silently charging a default wallet.
          const undated = value.replace(datePattern, '').replace(/\s+/g, ' ').trim();
          const detail = undated.split(/ (?=(?:from|using|into|with|out of|via|for|on|at|under|to|in)\b)/)[0];
          try {
            if (datePattern.test(undated) || stripMoney(detail) || (!/\bcents?\b/.test(detail) && !numberValue(detail))) {
              throw new VoiceError('Say the amount, for example “fifteen dollars from Cash”.');
            }
          } catch (error) {
            if (!(error instanceof VoiceError)) throw error;
            guard(prior.entry);
            pending = prior;
            return { kind: 'question', message: 'How much?', retryNotice: error.message };
          }
          const suffix = undated.slice(detail.length);
          const date = value.match(datePattern)?.[0];
          return await runSequence({ ...prior, text: prior.text + suffix,
            fields: { ...prior.fields, amount: detail, ...(date ? { date } : {}) } });
        }
        return await runSequence({ ...prior, fields: { ...prior.fields, [prior.question]: value } });
      }
      previous = undefined;
      remaining = [];
      let commands = text.split(/\s+(?:and then|and|then) (?=(?:i )?(?:spent|paid|received|earned|add|put|record|log|transfer|create|change|increase|show|find|open|what|how|set|delete|remove|go|split|mark|skip|convert|repeat)\b)/);
      // Also split implicit chained purchases like "I spent $10 on coffee and $5 on parking".
      if (commands.length === 1 && /^(?:i )?(?:spent|paid|bought|purchased)\b/.test(text)) {
        const implicitParts = text.split(/\s+and\s+(?=(?:[$€£¥]|\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a |half ).+?\b(?:on|for|at)\b)/);
        if (implicitParts.length > 1) {
          commands = [implicitParts[0], ...implicitParts.slice(1).map(part => 'i spent ' + part)];
        }
      }
      if (commands.length > 4) throw new VoiceError('Try up to four commands at a time.');
      const state = options.authorized() ? options.getState() : undefined;
      let drafts: Draft[];
      try {
        drafts = commands.map(item => {
          const draft = classify(item, state?.settings.hideBalances ? undefined : state?.categories);
          // Any write picked from a secondary ASR hypothesis must always be reviewed before saving.
          if ((usedAlternative || preparedRaw !== chosenRaw.trim()) && draft.entry.confirmation !== 'never') {
            draft.manual = true;
          }
          return draft;
        });
      } catch (err) {
        if (err instanceof UnknownCommand && commands.length === 1) {
          const cleaned = cleanCommand(text);
          const isReadOnlyQuestion = /^(?:can i afford|will i|why|what|whats|how|which|where|when|am i|compare|summarize|summary|forecast|do i spend|is my)\b/.test(cleaned)
            && /\b(?:afford|money|spend|spent|spending|expense|expenses|income|earn|salary|budget|budgets|save|saving|savings|bill|bills|subscription|subscriptions|recurring|balance|account|wallet|owe|owes|split|splits|iou|invest|investments|portfolio|crypto|stocks|car|vehicle|merchant|category|month|week|year|weekday|weekend|runway|forecast|summary|overview|reduce|increase|average|most|biggest)\b/.test(cleaned)
            && !/\b(?:add|create|delete|remove|transfer|pay|set|edit|update|log|record|spend \$|spent \$|split \$)\b/.test(text);
          if (isReadOnlyQuestion && options.askOffline && !options.allowedIntents) {
            guard();
            const offline = options.askOffline(preparedRaw.trim());
            if (offline?.message) {
              return { kind: 'answer', message: offline.message, details: offline.details };
            }
          }
          if (isReadOnlyQuestion) {
            cancel();
            return { ...failure(err.message), retryable: true, canAskAi: true };
          }
        }
        throw err;
      }
      if (drafts.length > 1) {
        if (drafts.some(d => d.entry.risk === 'navigation' || d.entry.risk === 'destructive')) throw new VoiceError('Give navigation or deletion commands separately.');
        drafts.forEach(d => { d.manual = true; });
        remaining = drafts.slice(1);
      }
      return await runSequence(drafts[0]);
    } catch (error) {
      cancel();
      if (error instanceof UnknownCommand) return { ...failure(error.message), retryable: true };
      if (error instanceof CommandChoice) {
        if (!options.authorized()) return failure('Unlock Pochette to continue.');
        if (options.allowedIntents && !options.allowedIntents.has('theme')) return failure('Try the example for this lesson.');
        appearanceChoices = error.choices;
        return { kind: 'question', message: error.message, details: error.choices };
      }
      return failure(error instanceof VoiceError ? error.message : 'I couldn’t complete that. Check your ledger before trying again.');
    } finally {
      running = false;
    }
  }

  return {
    submit: (text: string, alternatives?: readonly string[]) => dispatch('submit', text, false, undefined, alternatives),
    prepareAction: (id: string, text: string, fields: Context['fields']) =>
      dispatch('submit', '', false, { id, text, fields }),
    submitSpokenReview: (text: string) => dispatch('submit', text, true),
    confirm: () => dispatch('confirm'),
    undo: () => dispatch('undo'),
    cancel,
  };
}
