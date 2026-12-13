import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform } from 'react-native';
import { haptics } from '@/utils/haptics';

type SpeechAPI = typeof import('expo-speech-recognition');

export function useDictation(input: string, setInput: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const session = useRef<{ end: (abort: boolean) => void; stop: () => void } | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') session.current?.end(true);
    });
    return () => {
      sub.remove();
      session.current?.end(true);
    };
  }, []);

  const toggle = async () => {
    if (session.current) {
      session.current.stop();
      return;
    }
    Keyboard.dismiss();
    setError('');
    let speech: SpeechAPI['ExpoSpeechRecognitionModule'];
    try {
      // Defer loading so the text assistant still works in Expo Go.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      speech = (require('expo-speech-recognition') as SpeechAPI).ExpoSpeechRecognitionModule;
      if (!speech.isRecognitionAvailable()) throw new Error();
    } catch {
      setError('Dictation is unavailable here. Try your keyboard microphone or type a question.');
      return;
    }

    const subscriptions: { remove: () => void }[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let started = false;
    let received = false;
    let requestedStop = false;
    const end = (abort: boolean) => {
      if (session.current?.end !== end) return;
      session.current = null;
      clearTimeout(timer);
      subscriptions.forEach(sub => sub.remove());
      setListening(false);
      if (abort && started) speech.abort();
    };
    const stop = () => {
      if (!started) return end(true);
      requestedStop = true;
      clearTimeout(timer);
      timer = setTimeout(() => end(true), 3000);
      speech.stop();
    };
    session.current = { end, stop };
    setListening(true);
    try {
      if (Platform.OS !== 'web') {
        const permission = await speech.requestPermissionsAsync();
        if (session.current?.end !== end) return;
        if (!permission.granted) {
          setError('Allow microphone and speech access in Settings to dictate.');
          return end(false);
        }
      }
      subscriptions.push(
        speech.addListener('result', event => {
          const transcript = event.results[0]?.transcript.trim();
          if (transcript && session.current?.end === end) {
            received = true;
            setInput([input.trimEnd(), transcript].filter(Boolean).join(' '));
          }
        }),
        speech.addListener('error', event => {
          if (session.current?.end !== end) return;
          setError(event.error === 'not-allowed'
            ? 'Microphone access was denied. Check your permissions.'
            : 'Couldn’t hear your question. Try again or type it.');
          end(false);
        }),
        speech.addListener('end', () => {
          if (session.current?.end !== end) return;
          if (!requestedStop) {
            timer = setTimeout(() => {
              if (!received) setError('No speech detected. Tap the mic to try again.');
              end(false);
            }, 1200);
            return;
          }
          if (!received) setError('No speech detected. Tap the mic to try again.');
          end(false);
        }),
      );
      timer = setTimeout(stop, 45000);
      haptics.selection();
      speech.start({ lang: 'en-US', interimResults: true, continuous: true });
      started = true;
    } catch {
      setError('Dictation couldn’t start. You can still type your question.');
      end(true);
    }
  };
  return { listening, error, toggle };
}
