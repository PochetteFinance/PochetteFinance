import { useCallback, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { haptics } from '@/utils/haptics';
import { cancelListening, getCapabilities, listen, requestPermission, stopListening } from '@/voice/speech';

export function useDictation(input: string, setInput: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<{ started: boolean } | null>(null);

  useFocusEffect(useCallback(() => () => {
    if (!active.current) return;
    active.current = null;
    cancelListening();
    setListening(false);
  }, []));

  const toggle = async () => {
    if (active.current) {
      if (active.current.started) return stopListening();
      active.current = null;
      cancelListening();
      setListening(false);
      return;
    }
    Keyboard.dismiss();
    setError('');
    const session = { started: false };
    active.current = session;
    setListening(true);
    const end = () => {
      if (active.current !== session) return;
      active.current = null;
      setListening(false);
    };
    try {
      const status = await getCapabilities(false);
      if (active.current !== session) return;
      if (!status.available) throw new Error(status.reason);
      if (!status.permission && !(await requestPermission())) {
        throw new Error('Allow microphone access in Settings or type your question.');
      }
      if (active.current !== session) return;
      haptics.selection();
      await listen({
        onText: text => setInput([input.trimEnd(), text].filter(Boolean).join(' ')),
        onLevel: () => {},
        onError: setError,
        onEnd: end,
      });
      session.started = true;
    } catch (reason) {
      if (active.current !== session) return;
      setError(reason instanceof Error ? reason.message : 'Dictation is unavailable. Type your question.');
      end();
    }
  };
  return { listening, error, toggle };
}
