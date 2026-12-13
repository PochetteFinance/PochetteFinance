import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useSharedValue } from 'react-native-reanimated';
import { useFinanceStore } from '@/store/useFinanceStore';
import { haptics } from '@/utils/haptics';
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
  const { ready, preferences } = voice;
  const hidden = useFinanceStore((state) => state.settings.hideBalances);
  // Guide examples are held in memory. URLs must never supply a command or confirmation.
  const [example] = useState(() => voice.scope && !lesson ? consumeVoiceExample() : undefined);
  const [input, setInput] = useState(example ?? '');
  const [phase, setPhase] = useState<Phase>('idle');
  const [reply, setReply] = useState<Reply>();
  const [notice, setNotice] = useState('');
  const [unavailable, setUnavailable] = useState('');
  const [lastCommand, setLastCommand] = useState('');
  const level = useSharedValue(0);
  const current = useRef(voice);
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
  }, [voice]);

  const authorized = useCallback(() => {
    const context = current.current;
    return focused.current && AppState.currentState === 'active' &&
      context.ready && (!!lesson || context.preferences.enabled) && context.authorized();
  }, [lesson]);

  const engine = useRef<ReturnType<typeof createSession> | null>(null);
  const getSession = useCallback(() => {
    engine.current ??= lesson ? createPracticeSession(lesson, authorized) : createSession({
      getState: useFinanceStore.getState,
      authorized,
      preferences: () => {
        const settings = current.current.preferences;
        return example ? { ...settings, autoSave: false } : settings;
      },
      navigate: (path) => {
        if (authorized() && path.startsWith('/') && !path.startsWith('//')) router.replace(path as Href);
      },
    });
    return engine.current;
  }, [authorized, example, lesson]);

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
    setReply(undefined);
    setNotice('');
  }, [interrupt]);

  const run = useCallback(async (action: Action, raw = '') => {
    const command = raw.trim();
    if (!authorized() || (action === 'submit' && !command) || busy.current === 'processing') return;
    Keyboard.dismiss();
    interrupt();
    const token = generation.current;
    clearTimeout(expiry.current);
    transition('processing');
    setNotice('');
    if (action === 'submit') {
      setLastCommand(command);
      setInput('');
    }
    let response: Reply;
    const session = getSession();
    try {
      response = await (action === 'submit' ? session.submit(command) : session[action]());
    } catch {
      response = { kind: 'error', message: lesson ? 'Try the example again.' : 'I couldn’t finish that. Check your ledger before trying again.' };
      session.cancel();
    }
    if (token !== generation.current || !authorized()) return;
    setReply(response);
    transition('idle');
    expiry.current = setTimeout(reset, idleLimitMs);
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
      const details = response.kind === 'answer' || response.kind === 'confirm' ? response.details?.slice(0, 2) : [];
      const speech = [response.title, response.message, ...(details ?? [])].filter(Boolean).join('. ');
      await speak(speech, settings.voiceId, settings.speed, () => {
        if (token === generation.current) transition('idle');
      });
    } catch {
      if (token === generation.current) setNotice('Spoken replies are unavailable. Check the voice in Settings.');
    } finally {
      if (token === generation.current) transition('idle');
    }
  }, [authorized, getSession, interrupt, lesson, reset, transition]);

  const start = useCallback(async () => {
    if (!authorized() || !current.current.preferences.enabled || busy.current !== 'idle') return;
    Keyboard.dismiss();
    const token = ++generation.current;
    const valid = () => token === generation.current && authorized();
    setNotice('');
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
      transition('listening');
      if (current.current.preferences.haptics) haptics.light();
      captureTimer.current = setTimeout(() => fail('Listening timed out. Review the text or try again.'), recordingLimitMs);
      await listen({
        onLevel: (value) => {
          if (valid()) level.set(Math.min(1, Math.max(0, value)));
        },
        onText: (text, final) => {
          if (!valid()) return;
          setInput(text);
          // Only an explicit final result can trigger a submission. Partial speech stays editable.
          if (final && text.trim()) void run('submit', text);
        },
        onEnd: () => fail('Listening stopped. Review the text or try again.'),
        onError: fail,
      });
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Couldn’t start the microphone. You can still type.');
    }
  }, [authorized, interrupt, level, run, transition]);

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

  useFocusEffect(useCallback(() => {
    if (!ready || (!preferences.enabled && !lesson)) return;
    focused.current = true;
    let active = true;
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
          if (active) setUnavailable(result.available ? '' : result.reason || 'Offline speech is unavailable. Type below.');
        }).catch(() => {
          if (active) setUnavailable('Offline speech is unavailable. Type below.');
        });
      }
    };
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') open();
      else if (state === 'background' || !permissionDialog.current) reset();
    });
    const unsubscribeFromWidget = lesson ? undefined : onQuickVoice(() => open(true));
    // Wait until the focused route commits before entering a native permission prompt.
    const frame = requestAnimationFrame(() => open());
    return () => {
      cancelAnimationFrame(frame);
      active = false;
      focused.current = false;
      app.remove();
      unsubscribeFromWidget?.();
      widgetPending.current = false;
      if (started.current || busy.current !== 'idle') reset();
    };
  }, [authorized, example, lesson, listenOnOpen, preferences.enabled, ready, reset, start]));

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
  };

  return {
    ready, enabled: preferences.enabled, phase, level, reply, notice, unavailable, input, lastCommand,
    edit, reset, micPress, interrupt,
    submit: (text: string) => void run('submit', text),
    confirm: () => void run('confirm'),
    undo: () => void run('undo'),
  };
}
