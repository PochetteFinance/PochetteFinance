import { useLayoutEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { cancelListening, getCapabilities, listen } from '@/voice/speech';
import { reportWakeMatch, reportWakeTranscript } from '@/voice/wakeCheck';
import { createWakePhraseDetector } from '@/voice/wakePhrase';

export function useWakePhrase(enabled: boolean, authorized: () => boolean, activate: (command: string) => void, wakeOnHey = false) {
  const latest = useRef({ authorized, activate });
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState('');
  useLayoutEffect(() => {
    latest.current = { authorized, activate };
  }, [authorized, activate]);

  useLayoutEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let attempt = 0;
    let interruptedStarts = 0;
    let ownsMicrophone = false;
    const retries: { lastHey: number | null } = { lastHey: null };
    let detector: ReturnType<typeof createWakePhraseDetector> | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const canListen = () => !disposed && AppState.currentState === 'active' && latest.current.authorized();
    const stop = () => {
      attempt++;
      retries.lastHey = null;
      clearTimeout(timer);
      detector?.cancel();
      detector = undefined;
      if (ownsMicrophone) cancelListening();
      ownsMicrophone = false;
      setWaiting(false);
    };
    const schedule = (delay: number) => {
      clearTimeout(timer);
      if (canListen()) timer = setTimeout(() => void arm(), delay);
    };
    const arm = async () => {
      if (!canListen()) return;
      const token = ++attempt;
      const valid = () => token === attempt && canListen();
      let startedAt: number | undefined;
      let rearmDelay = 420;
      let loggedPartial = false;
      let loggedFinal = false;
      const fail = (message: string) => {
        if (!valid()) return;
        stop();
        setNotice(message);
      };
      try {
        const capability = await getCapabilities(false);
        if (!valid()) return;
        if (!capability.available || !capability.permission) {
          fail(capability.reason ?? 'Allow microphone access to use “Hey Pochette.”');
          return;
        }
        ownsMicrophone = true;
        setNotice('');
        const phrase = createWakePhraseDetector(command => {
          if (!valid()) return;
          if (__DEV__) console.info('[Pochette wake] Phrase accepted.');
          const testing = reportWakeMatch();
          stop();
          latest.current.activate(testing ? '' : command);
        }, undefined, retries, { wakeOnHey });
        detector = phrase;
        await listen({
          onStart: () => {
            if (!valid()) return;
            startedAt = Date.now();
            setWaiting(true);
            if (__DEV__) console.info('[Pochette wake] Offline recognizer ready.');
          },
          onText: (text, final, alternatives) => {
            if (!valid()) return;
            if (text) reportWakeTranscript(text);
            // Development logs contain event types only. Recognition text stays in memory.
            if (__DEV__) {
              if (final && !loggedFinal) console.info('[Pochette wake] Received a final result.');
              if (!final && !loggedPartial) console.info('[Pochette wake] Received an interim result.');
              if (final) loggedFinal = true;
              else loggedPartial = true;
            }
            phrase.accept(text, final, alternatives);
          },
          onLevel: () => {},
          onEnd: () => {
            if (!valid()) return;
            ownsMicrophone = false;
            phrase.finish();
            if (!valid()) return;
            detector = undefined;
            setWaiting(false);
            schedule(rearmDelay);
          },
          onError: (message, retry) => {
            if (!valid()) return;
            if (retry === 'silence') {
              interruptedStarts = 0;
              return;
            }
            if (retry === 'interrupted') {
              if (startedAt !== undefined && Date.now() - startedAt > 3000) interruptedStarts = 0;
              if (interruptedStarts < 3) {
                rearmDelay = 800 * 2 ** interruptedStarts;
                interruptedStarts++;
                return;
              }
            }
            fail(message);
          },
        }, true);
      } catch {
        fail('“Hey Pochette” paused. You can still tap the microphone.');
      }
    };
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') {
        interruptedStarts = 0;
        schedule(250);
      }
      else stop();
    });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', stop) : undefined;
    const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', () => { if (!ownsMicrophone) schedule(250); }) : undefined;
    schedule(250);
    return () => {
      disposed = true;
      stop();
      setNotice('');
      app.remove();
      blur?.remove();
      focus?.remove();
    };
  }, [enabled, wakeOnHey]);

  return { waiting: enabled && waiting, notice: enabled ? notice : '' };
}
