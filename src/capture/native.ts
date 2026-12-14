import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export const androidCapture = Platform.OS === 'android' ? requireOptionalNativeModule<{
  capturePermission?(): boolean;
  openCaptureSettings?(): void;
  captureApps?(scope: string): string[];
  configureCapture?(scope: string, apps: string[]): Promise<void>;
  clearCapture?(): void;
  pendingCaptures?(scope: string): Promise<{id: string; payment: string; posted: number}[]>;
  acknowledgeCapture?(scope: string, id: string): Promise<void>;
}>('PochetteVoice') : null;
