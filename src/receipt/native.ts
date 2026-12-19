import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

interface ScanDocumentResult {
  canceled?: boolean;
  uri?: string;
  width?: number;
  height?: number;
}

interface ReceiptOcrModule {
  recognizeReceipt(uri: string): Promise<{ lines: unknown; positionedLines?: unknown }>;
  scanDocument?: () => Promise<ScanDocumentResult>;
}

const ocr = Platform.OS === 'android' || Platform.OS === 'ios'
  ? requireOptionalNativeModule<ReceiptOcrModule>('PochetteReceipt')
  : null;

export const canScanReceipts = Boolean(ocr);

let recovery: Promise<void> | undefined;
let pickerBusy = false;

export function clearInterruptedReceiptScan() {
  if (!ocr) return Promise.resolve();
  recovery ??= (async () => {
    const { Directory, Paths } = await import('expo-file-system');
    const picker = await import('expo-image-picker');
    // Receipts are the only consumer of ImagePicker in Pochette. Drain the Android
    // result first, since recovering it may create another file in this directory.
    if (Platform.OS === 'android') await picker.getPendingResultAsync().catch(() => null);
    const cache = new Directory(Paths.cache, 'ImagePicker');
    if (cache.exists) cache.delete();
  })().catch(() => {});
  return recovery;
}

export type ReceiptSource = 'camera' | 'library';
export type ReceiptScanResult =
  | { status: 'canceled' }
  | { status: 'permission'; canAskAgain: boolean }
  | { status: 'empty' }
  | { status: 'too-many' }
  | { status: 'read'; lines: string[] };

export async function scanReceiptImage(
  source: ReceiptSource,
  onProcessing?: () => void,
): Promise<ReceiptScanResult> {
  if (!ocr) throw new Error('Receipt scanner unavailable.');
  if (pickerBusy) return { status: 'canceled' };
  pickerBusy = true;
  try {
    return await pickAndRecognize(source, ocr, onProcessing);
  } finally {
    pickerBusy = false;
  }
}

async function pickAndRecognize(
  source: ReceiptSource,
  recognizer: ReceiptOcrModule,
  onProcessing?: () => void,
): Promise<ReceiptScanResult> {
  await clearInterruptedReceiptScan();
  const picker = await import('expo-image-picker');
  const { Directory, Paths } = await import('expo-file-system');
  const { readReceiptLines, readPositionedReceiptLines } = await import('./parse');

  if (source === 'camera') {
    let permission = await picker.getCameraPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await picker.requestCameraPermissionsAsync();
    }
    if (!permission.granted) return { status: 'permission', canAskAgain: permission.canAskAgain };
  }

  const options = {
    mediaTypes: ['images'],
    allowsEditing: false,
    allowsMultipleSelection: false,
    selectionLimit: 1,
    base64: false,
    exif: false,
    quality: 1,
  } satisfies import('expo-image-picker').ImagePickerOptions;

  try {
    const readAsset = async ({ uri, width, height }: { uri: string; width: number; height: number }) => {
      if (width * height > 30_000_000) return [];
      const result = await recognizer.recognizeReceipt(uri);
      const positioned = readPositionedReceiptLines(result?.positionedLines);
      return positioned.length ? positioned : readReceiptLines(result?.lines);
    };

    if (source === 'camera' && typeof recognizer.scanDocument === 'function') {
      try {
        const scanned = await recognizer.scanDocument();
        if (scanned?.canceled) return { status: 'canceled' };
        if (typeof scanned?.uri === 'string' && scanned.uri) {
          onProcessing?.();
          const lines = await readAsset({
            uri: scanned.uri,
            width: typeof scanned.width === 'number' && scanned.width > 0 ? scanned.width : 1,
            height: typeof scanned.height === 'number' && scanned.height > 0 ? scanned.height : 1,
          });
          return lines.length ? { status: 'read', lines } : { status: 'empty' };
        }
      } catch {
        // Fall back to standard camera capture if the device lacks ML Kit Document Scanner / VisionKit.
      }
    }

    const result = source === 'camera'
      ? await picker.launchCameraAsync(options)
      : await picker.launchImageLibraryAsync(options);
    if (result.canceled) return { status: 'canceled' };
    if (result.assets.length > 1) return { status: 'too-many' };
    const asset = result.assets[0];
    if (asset) onProcessing?.();
    const lines = asset ? await readAsset(asset) : [];
    return lines.length ? { status: 'read', lines } : { status: 'empty' };
  } finally {
    // Delete app-owned copies only. Library originals live outside this directory.
    const cache = new Directory(Paths.cache, 'ImagePicker');
    if (cache.exists) cache.delete();
  }
}
