import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useSharedValue } from 'react-native-reanimated';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import { computePortfolioSummary } from '@/services/investments/portfolioEngine';
import { answerFinancialQuestionOffline } from '@/services/ai/assistant';
import { haptics } from '@/utils/haptics';
import { isCloseVoiceCommand, recognitionHints } from '@/voice/conversation';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import { openScreen } from '@/utils/openScreen';
import { wakeRequest } from '@/voice/wakePhrase';
import { createSession, type Reply } from '@/voice/engine';
import { createPracticeSession, type VoiceLessonId } from '@/voice/practice';
import { consumeVoiceExample, onQuickVoice, type useVoicePreferences } from '@/voice/preferences';
import {
  cancelListening, getCapabilities, listen, requestPermission, speak, stopListening, stopSpeaking,
} from '@/voice/speech';

type Phase = 'idle' | 'starting' | 'listening' | 'finishing' | 'processing' | 'speaking';
type Action = 'submit' | 'confirm' | 'undo';
const idleLimitMs = 120_000;
const recordingLimitMs = 45_000;

export function useQuickVoice(voice: ReturnType<typeof useVoicePreferences>, listenOnOpen = true, lesson?: VoiceLessonId) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  return useVoiceSession(voice, focused, listenOnOpen, lesson);
}

export function useVoiceSession(
  voice: ReturnType<typeof useVoicePreferences>, active: boolean,
  listenOnOpen = false, lesson?: VoiceLessonId, inline = false, requireConfirmation = false,
  onClose?: () => void,
  onRepeatWake?: (command: string) => void,
) {
  const { ready, preferences } = voice;
  const hidden = useFinanceStore((state) => state.settings.hideBalances);
  // Guide examples are held in memory. URLs must never supply a command or confirmation.
  const [example] = useState(() => voice.scope && !lesson && !inline ? consumeVoiceExample() : undefined);
  const [input, setInput] = useState(example ?? '');
  const [phase, setPhase] = useState<Phase>('idle');
  const [reply, setReply] = useState<Reply>();
  const currentReply = useRef<Reply | undefined>(undefined);
  const [notice, setNotice] = useState('');
  const [captureQuiet, setCaptureQuiet] = useState(false);
  const [unavailable, setUnavailable] = useState('');
  const [lastCommand, setLastCommand] = useState('');
  const level = useSharedValue(0);
  const current = useRef(voice);
  const alwaysReview = useRef(requireConfirmation);
  const focused = useRef(false);
  const started = useRef(false);
  const widgetPending = useRef(false);
  const previousHidden = useRef(hidden);
  const generation = useRef(0);
  const permissionDialog = useRef(false);
  const busy = useRef<Phase>('idle');
  const captureTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    current.current = voice;
    alwaysReview.current = requireConfirmation;
  }, [requireConfirmation, voice]);

  const authorized = useCallback(() => {
    const context = current.current;
    return focused.current && AppState.currentState === 'active' &&
      context.ready && (!!lesson || context.preferences.enabled) && context.authorized();
  }, [lesson]);

  const engine = useRef<ReturnType<typeof createSession> | null>(null);
  const getSession = useCallback(() => {
    engine.current ??= lesson ? createPracticeSession(lesson, authorized) : createSession({
      getState: useFinanceStore.getState,
      getPortfolio: () => {
        const finance = useFinanceStore.getState();
        const inv = useInvestmentStore.getState();
        if (!inv.isHydrated) return null;
        return computePortfolioSummary({
          investments: inv.investments,
          quotes: inv.quotes,
          binance: inv.binance,
          snapshots: inv.snapshots,
          baseCurrency: finance.settings.baseCurrency,
          exchangeRates: finance.exchangeRates,
        });
      },
      askOffline: (question: string) => {
        const finance = useFinanceStore.getState();
        if (finance.settings.hideBalances) return null;
        const msg = answerFinancialQuestionOffline(question, {
          accounts: finance.accounts,
          categories: finance.categories,
          transactions: finance.transactions,
          budgets: finance.budgets,
          recurringRules: finance.recurringRules,
          savingsGoals: finance.savingsGoals,
          vehicles: finance.vehicles,
          exchangeRates: finance.exchangeRates,
          baseCurrency: finance.settings.baseCurrency,
          goalContributions: finance.goalContributions,
          recurringOccurrences: finance.recurringOccurrences,
          iouPeople: finance.iouPeople,
          iouItems: finance.iouItems,
          includeIousInNetWorth: finance.settings.includeIousInNetWorth,
        });
        const cleanLines = msg.content
          .replace(/\*\*/g, '')
          .split('\n')
          .map(line => line.replace(/^•\s*/, '').trim())
          .filter(Boolean);
        if (!cleanLines.length) return null;
        return { message: cleanLines[0], details: cleanLines.slice(1, 5) };
      },
      authorized,
      requireTapToConfirm: true,
      allowSpokenConfirmation: true,
      structuredFields: true,
      goBack: () => {
        if (!authorized() || !router.canGoBack()) return false;
        router.back();
        return true;
      },
      preferences: () => {
        const settings = current.current.preferences;
        return example || alwaysReview.current ? { ...settings, autoSave: false } : settings;
      },
      navigate: (path) => {
        if (authorized() && path.startsWith('/') && !path.startsWith('//')) {
          if (inline && (path === '/transaction/new' || path.startsWith('/transaction/new?'))) openTransactionEditor(path as Href);
          else if (inline) openScreen(path as Href);
          else router.replace(path as Href);
        }
      },
    });
    return engine.current;
  }, [authorized, example, inline, lesson]);

  const transition = useCallback((next: Phase) => {
    busy.current = next;
    setPhase(next);
  }, []);

  const interrupt = useCallback(() => {
    // Invalidate delayed recognizer and TTS callbacks before stopping the native services.
    generation.current++;
    clearTimeout(captureTimer.current);
    level.set(0);
    if (busy.current === 'speaking') stopSpeaking();
    if (['listening', 'starting', 'finishing'].includes(busy.current)) cancelListening();
    transition('idle');
  }, [level, transition]);

  const reset = useCallback(() => {
    interrupt();
    clearTimeout(expiry.current);
    engine.current?.cancel();
    setInput('');
    setLastCommand('');
    currentReply.current = undefined;
    setReply(undefined);
    setNotice('');
    setCaptureQuiet(false);
  }, [interrupt]);

  const run = useCallback(async (action: Action, raw = '', spokenReview = false, alternatives?: readonly string[]) => {
    const command = raw.trim();
    if (!authorized() || (action === 'submit' && !command) || busy.current === 'processing') return;
    if (action === 'submit' && onClose && isCloseVoiceCommand(command)) {
      reset();
      onClose();
      return;
    }
    Keyboard.dismiss();
    interrupt();
    const token = generation.current;
    clearTimeout(expiry.current);
    transition('processing');
    setNotice('');
    setCaptureQuiet(false);
    if (action === 'submit') {
      setLastCommand(command);
      setInput('');
    }
    let response: Reply;
    const session = getSession();
    try {
      response = await (action === 'submit'
        ? spokenReview ? session.submitSpokenReview(command) : session.submit(command, alternatives)
        : session[action]());
    } catch {
      response = { kind: 'error', message: lesson ? 'Try the example again.' : 'I couldn’t finish that. Check your transactions before trying again.' };
      session.cancel();
    }
    if (token !== generation.current || !authorized()) return;
    currentReply.current = response;
    setReply(response);
    if (response.retryNotice) setNotice(response.retryNotice);
    transition('idle');
    expiry.current = setTimeout(() => {
      reset();
      onClose?.();
    }, idleLimitMs);
    const { preferences: settings, remember } = current.current;
    if (settings.haptics) {
      if (response.kind === 'success') haptics.success();
      else if (response.kind === 'error') haptics.error();
      else haptics.selection();
    }
    if (!lesson && settings.history && !useFinanceStore.getState().settings.hideBalances && command) remember(command);
    if (lesson || !settings.spoken || useFinanceStore.getState().settings.hideBalances) return;
    transition('speaking');
    try {
      const details = response.kind === 'question' ? response.details?.slice(0, 3)
        : response.spokenConfirmation ? response.details
          : response.kind === 'answer' || response.kind === 'confirm' ? response.details?.slice(0, 2) : [];
      const reviewPrompt = response.spokenConfirmation ? `Say confirm ${response.spokenConfirmation} or cancel` : undefined;
      const speech = [...(response.retryNotice ? [response.retryNotice] : [response.title, response.message, ...(details ?? [])]),
        reviewPrompt].filter(Boolean).join('. ');
      await speak(speech, settings.voiceId, settings.speed, () => {
        if (token === generation.current) transition('idle');
      });
    } catch {
      if (token === generation.current) setNotice('Spoken replies are unavailable. Check the voice in Settings.');
    } finally {
      if (token === generation.current) transition('idle');
    }
  }, [authorized, getSession, interrupt, lesson, onClose, reset, transition]);

  const start = useCallback(async (timeout = recordingLimitMs, prompt = true) => {
    if (!authorized() || !current.current.preferences.enabled || busy.current !== 'idle') return;
    Keyboard.dismiss();
    const review = currentReply.current;
    const token = ++generation.current;
    const valid = () => token === generation.current && authorized();
    setNotice('');
    setCaptureQuiet(false);
    transition('starting');
    const fail = (message: string) => {
      if (token !== generation.current) return;
      interrupt();
      setNotice(message);
    };
    try {
      const capability = await getCapabilities(false);
      if (!valid()) return;
      if (!capability.available) {
        setUnavailable(capability.reason || 'Offline speech is unavailable. Type a command below.');
        interrupt();
        return;
      }
      setUnavailable('');
      if (!capability.permission) {
        if (!prompt) return fail('Allow microphone access in Settings, or type a command.');
        permissionDialog.current = true;
        let allowed: boolean;
        try {
          allowed = await requestPermission();
        } finally {
          permissionDialog.current = false;
        }
        if (!allowed) return fail('Allow microphone access in Settings, or type a command.');
        if (!valid()) return fail('Tap the microphone when you’re ready.');
      }
      setInput('');
      let hasTranscript = false;
      const onSilence = () => {
        if (!valid()) return;
        if ((review?.spokenConfirmation || (inline && review?.kind === 'question')) && review === currentReply.current) {
          interrupt();
          const retry = { ...review, retryNotice: review.spokenConfirmation
            ? 'I didn’t hear a confirmation. Your draft is still open.' : 'I didn’t catch that detail.' };
          currentReply.current = retry;
          setReply(retry);
          setNotice(retry.retryNotice);
          return;
        }
        if (!inline || !current.current.preferences.wakePhrase) {
          fail('Listening stopped. Review the text or try again.');
          return;
        }
        interrupt();
        setCaptureQuiet(true);
        if (hasTranscript) setNotice('Tap the keyboard to edit what I heard.');
      };
      captureTimer.current = setTimeout(onSilence, timeout);
      const markListening = () => {
        if (!valid() || busy.current !== 'starting') return;
        if (__DEV__) console.info('[Pochette voice] Command microphone ready.');
        transition('listening');
        if (current.current.preferences.haptics) haptics.light();
      };
      const ledgerState = useFinanceStore.getState();
      const hints = recognitionHints(
        review,
        ledgerState.settings.hideBalances
          ? undefined
          : {
              accounts: ledgerState.accounts,
              categories: ledgerState.categories,
              vehicles: ledgerState.vehicles,
              iouPeople: ledgerState.iouPeople,
              recurringRules: ledgerState.recurringRules,
            },
      );
      await listen({
        onStart: markListening,
        onLevel: (value) => {
          if (valid()) level.set(Math.min(1, Math.max(0, value)));
        },
        onText: (text, final, alternatives) => {
          if (!valid()) return;
          markListening();
          hasTranscript = Boolean(text.trim());
          setInput(text);
          // Only an explicit final result can trigger a submission. Partial speech stays editable.
          if (final && text.trim()) {
            if (__DEV__) console.info('[Pochette voice] Received a final command transcript.');
            const wake = current.current.preferences.wakePhrase ? wakeRequest(text) : undefined;
            const reviewingPayment = !!review?.spokenConfirmation && review === currentReply.current;
            if (onRepeatWake && wake !== undefined && (!reviewingPayment || !wake)) {
              interrupt();
              setInput('');
              onRepeatWake(wake);
            } else {
              void run('submit', reviewingPayment && wake ? wake : text, reviewingPayment, reviewingPayment ? undefined : alternatives);
            }
          }
        },
        onSilence,
        onEnd: () => fail('Listening stopped. Review the text or try again.'),
        onError: (message) => {
          if (valid() && __DEV__) console.info('[Pochette voice] Command recognition failed.');
          fail(message);
        },
      }, false, hints);
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Couldn’t start the microphone. You can still type.');
    }
  }, [authorized, inline, interrupt, level, onRepeatWake, run, transition]);

  const micPress = () => {
    if (busy.current === 'listening') {
      transition('finishing');
      clearTimeout(captureTimer.current);
      const token = generation.current;
      captureTimer.current = setTimeout(() => {
        if (token === generation.current) interrupt();
      }, 3000);
      stopListening();
    } else if (busy.current === 'idle') {
      void start();
    } else if (busy.current !== 'processing') {
      interrupt();
    }
  };

  const hasDraft = useRef(false);
  useLayoutEffect(() => {
    hasDraft.current = !!input.trim() || reply?.kind === 'confirm';
  }, [input, reply]);

  useLayoutEffect(() => {
    if (!active || !ready || (!preferences.enabled && !lesson)) return;
    focused.current = true;
    let mounted = true;
    const open = (repeated = false) => {
      if (repeated) widgetPending.current = true;
      if (!authorized()) return;
      const shouldListen = widgetPending.current || (listenOnOpen && !started.current);
      widgetPending.current = false;
      started.current = true;
      if (busy.current !== 'idle') return;
      if (!lesson && shouldListen && current.current.preferences.autoListen && !hasDraft.current && !example) {
        void start();
      } else if (current.current.preferences.enabled) {
        void getCapabilities(false).then((result) => {
          if (mounted) setUnavailable(result.available ? '' : result.reason || 'Offline speech is unavailable. Type below.');
        }).catch(() => {
          if (mounted) setUnavailable('Offline speech is unavailable. Type below.');
        });
      }
    };
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') open();
      else if (state === 'background' || !permissionDialog.current) reset();
    });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', () => { if (!permissionDialog.current) reset(); }) : undefined;
    const unsubscribeFromWidget = lesson || inline ? undefined : onQuickVoice(() => open(true));
    // Wait until the focused route commits before entering a native permission prompt.
    const frame = requestAnimationFrame(() => open());
    return () => {
      cancelAnimationFrame(frame);
      mounted = false;
      focused.current = false;
      app.remove();
      blur?.remove();
      unsubscribeFromWidget?.();
      widgetPending.current = false;
      if (started.current || busy.current !== 'idle') reset();
    };
  }, [active, authorized, example, inline, lesson, listenOnOpen, preferences.enabled, ready, reset, start]);

  useEffect(() => {
    const changed = previousHidden.current !== hidden;
    previousHidden.current = hidden;
    if (!changed || !hidden) return;
    const frame = requestAnimationFrame(reset);
    return () => cancelAnimationFrame(frame);
  }, [hidden, reset]);

  const edit = (value: string) => {
    if (busy.current === 'processing') return;
    if (busy.current !== 'idle') interrupt();
    setInput(value);
    setNotice('');
    setCaptureQuiet(false);
  };

  return {
    ready, enabled: preferences.enabled, phase, level, reply, notice, unavailable, input, lastCommand, captureQuiet,
    edit, reset, micPress, interrupt, start, run,
    submit: (text: string) => void run('submit', text),
    confirm: () => void run('confirm'),
    undo: () => void run('undo'),
  };
}
