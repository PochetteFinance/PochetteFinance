import { Platform } from 'react-native';

const WEB_KEY_PREFIX = 'pochette_vehicle_photo_';

function safeVehicleKey(vehicleId: string): string {
  return vehicleId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function getVehiclePhotoUri(vehicleId: string): Promise<string | null> {
  if (!vehicleId) return null;
  const safeId = safeVehicleKey(vehicleId);

  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(`${WEB_KEY_PREFIX}${safeId}`);
      }
    } catch {
      return null;
    }
    return null;
  }

  try {
    const { Directory, File, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, 'vehicle-photos');
    if (!dir.exists) return null;
    const file = new File(dir, `vehicle_${safeId}.jpg`);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

export type VehiclePhotoPickResult =
  | { status: 'saved'; uri: string }
  | { status: 'canceled' }
  | { status: 'permission' }
  | { status: 'error'; message: string };

export async function pickAndSaveVehiclePhoto(
  vehicleId: string,
  source: 'library' | 'camera',
): Promise<VehiclePhotoPickResult> {
  try {
    const picker = await import('expo-image-picker');

    if (source === 'camera') {
      let perm = await picker.getCameraPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) {
        perm = await picker.requestCameraPermissionsAsync();
      }
      if (!perm.granted) return { status: 'permission' };
    } else if (Platform.OS !== 'web') {
      let perm = await picker.getMediaLibraryPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) {
        perm = await picker.requestMediaLibraryPermissionsAsync();
      }
      if (!perm.granted) return { status: 'permission' };
    }

    const options = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 10] as [number, number],
      quality: 0.85,
      base64: Platform.OS === 'web',
      exif: false,
    } satisfies import('expo-image-picker').ImagePickerOptions;

    const result =
      source === 'camera'
        ? await picker.launchCameraAsync(options)
        : await picker.launchImageLibraryAsync(options);

    if (result.canceled || !result.assets?.[0]?.uri) {
      return { status: 'canceled' };
    }

    const asset = result.assets[0];
    const safeId = safeVehicleKey(vehicleId);

    if (Platform.OS === 'web') {
      const dataUri = asset.base64
        ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`
        : asset.uri;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(`${WEB_KEY_PREFIX}${safeId}`, dataUri);
        }
      } catch {
        // Ignore quota errors; still return uri for current session
      }
      return { status: 'saved', uri: dataUri };
    }

    const { Directory, File, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, 'vehicle-photos');
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const dest = new File(dir, `vehicle_${safeId}.jpg`);
    if (dest.exists) {
      dest.delete();
    }
    const src = new File(asset.uri);
    src.copy(dest);

    return { status: 'saved', uri: `${dest.uri}?t=${Date.now()}` };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to save vehicle photo.',
    };
  }
}

export async function removeVehiclePhoto(vehicleId: string): Promise<void> {
  if (!vehicleId) return;
  const safeId = safeVehicleKey(vehicleId);

  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(`${WEB_KEY_PREFIX}${safeId}`);
      }
    } catch {
      // Ignore storage errors
    }
    return;
  }

  try {
    const { Directory, File, Paths } = await import('expo-file-system');
    const dir = new Directory(Paths.document, 'vehicle-photos');
    if (!dir.exists) return;
    const file = new File(dir, `vehicle_${safeId}.jpg`);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore cleanup errors
  }
}
