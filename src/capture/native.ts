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
  pendingCaptures?(scope: string): Promise<{id: string; payment: string; posted: number; app?: string}[]>;
  acknowledgeCapture?(scope: string, id: string): Promise<void>;
}>('PochetteVoice') : null;
