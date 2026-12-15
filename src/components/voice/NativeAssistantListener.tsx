import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { Href } from 'expo-router';
import { openScreen } from '@/utils/openScreen';
import { parseAssistantRoute } from '@/voice/assistantHandoff';

type SiriModule = {
  isCapture?(token: string): boolean;
  pendingToken(): string | null;
  takeRequest(token: string): unknown;
  addListener(event: 'onRequest', listener: () => void): { remove(): void };
};
type AndroidModule = { takeAssistantRequest(token: string): unknown; appFunctionsAvailable?(): boolean };

const siri = Platform.OS === 'ios' ? requireOptionalNativeModule<SiriModule>('PochetteSiriInbox') : null;
const android = Platform.OS === 'android' ? requireOptionalNativeModule<AndroidModule>('PochetteVoice') : null;

export const hasSiriIntents = Boolean(siri);
export const hasAndroidAppFunctions = () => android?.appFunctionsAvailable?.() ?? false;
export const consumeNativeAssistant = (token: string) =>
  Platform.OS === 'ios' ? siri?.takeRequest(token) : android?.takeAssistantRequest?.(token);

export function NativeAssistantListener() {
  useEffect(() => {
    if (!siri) return;
    let lastToken: string | undefined;
    const open = () => {
      if (AppState.currentState !== 'active') return;
      const token = siri.pendingToken();
      if (!token || token === lastToken || !parseAssistantRoute(undefined, token)) return;
      lastToken = token;
      const route = siri.isCapture?.(token) ? '/settings/smart-capture' : '/assistant-action';
      openScreen(`${route}?token=${token}` as Href);
    };
    const event = siri.addListener('onRequest', open);
    const resume = AppState.addEventListener('change', open);
    const frame = requestAnimationFrame(open);
    return () => {
      event.remove();
      resume.remove();
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
