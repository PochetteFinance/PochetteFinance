import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type CaptureApp = { id: string; label: string };

export const androidCapture = Platform.OS === 'android' ? requireOptionalNativeModule<{
  addListener?(event: 'onCaptureChange', listener: () => void): { remove(): void };
  capturePermission?(): boolean;
  openCaptureSettings?(): void;
  captureApps?(scope: string): string[];
  listCaptureApps?(): Promise<CaptureApp[]>;
  captureAppIcons?(ids: string[]): Promise<Record<string, string>>;
  configureCapture?(scope: string, apps: string[]): Promise<void>;
  clearCapture?(): void;
  pendingCaptures?(scope: string): Promise<{id: string; payment: string; posted: number; app?: string; referenceHash?: string}[]>;
  acknowledgeCapture?(scope: string, id: string): Promise<void>;
}>('PochetteVoice') : null;

export const iosCapture = Platform.OS === 'ios' ? requireOptionalNativeModule<{
  addListener(event: 'onCaptureChange', listener: () => void): { remove(): void };
  isEnabled(scope: string): Promise<boolean>;
  configure(scope: string, enabled: boolean): Promise<void>;
  clear(): Promise<void>;
  discard(scope: string): Promise<void>;
  pendingCaptures(scope: string): Promise<{ id: string; candidateJson: string }[]>;
  acknowledgeCapture(scope: string, id: string): Promise<void>;
}>('PochetteCaptureAutomation') : null;
