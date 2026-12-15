import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

const PIN_STORAGE_KEY = 'mizan_app_pin_v1';
const PIN_HASH_ROUNDS = 4096;

export interface BiometricCapability {
  supported: boolean;
  enrolled: boolean;
  label: string;
  types: LocalAuthentication.AuthenticationType[];
}

export interface AuthResult {
  success: boolean;
  error?: string;
}

interface StoredPinRecord {
  version: 1;
  salt: string;
  hash: string;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Pure-JS SHA-256 fallback used only when Web Crypto is unavailable (e.g. non-HTTPS local preview).
 */
function sha256Fallback(message: string): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  const utf8: number[] = [];
  for (let i = 0; i < message.length; i += 1) {
    let c = message.charCodeAt(i);
    if (c < 0x80) utf8.push(c);
    else if (c < 0x800) utf8.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else utf8.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }

  const bitLen = utf8.length * 8;
  utf8.push(0x80);
  while ((utf8.length % 64) !== 56) utf8.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  utf8.push(
    (hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff,
    (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff,
  );

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < utf8.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const idx = offset + i * 4;
      w[i] = ((utf8[idx] << 24) | (utf8[idx + 1] << 16) | (utf8[idx + 2] << 8) | utf8[idx + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

async function sha256Hex(input: string): Promise<string> {
  try {
    return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
  } catch {
    return sha256Fallback(input);
  }
}

async function derivePinHash(pin: string, salt: string): Promise<string> {
  let digest = await sha256Hex(`mizan-pin-v1:${salt}:${pin}`);
  // Iterated key stretching to slow offline brute-force against 6-digit PINs
  for (let i = 0; i < PIN_HASH_ROUNDS; i += 1) {
    digest = sha256Fallback(`${digest}:${salt}:${i}`);
  }
  return sha256Hex(`${digest}:${salt}`);
}

async function generateSalt(): Promise<string> {
  try {
    const bytes = await Crypto.getRandomBytesAsync(16);
    return bytesToHex(bytes);
  } catch {
    const bytes = new Uint8Array(16);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
    return bytesToHex(bytes);
  }
}

/**
 * Storage adapter:
 * - Native (iOS/Android): expo-secure-store backed by iOS Keychain / Android Keystore.
 * - Web fallback: window.localStorage (documented limitation: browser storage is not hardware-backed).
 */
async function readPinStorage(): Promise<string | null> {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(PIN_STORAGE_KEY);
  }
  try {
    const available = await SecureStore.isAvailableAsync();
    if (!available) return null;
    return await SecureStore.getItemAsync(PIN_STORAGE_KEY);
  } catch {
    return null;
  }
}

async function writePinStorage(value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PIN_STORAGE_KEY, value);
    }
    return;
  }
  await SecureStore.setItemAsync(PIN_STORAGE_KEY, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

async function deletePinStorage(): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(PIN_STORAGE_KEY);
    }
    return;
  }
  try {
    await SecureStore.deleteItemAsync(PIN_STORAGE_KEY);
  } catch {
    // Ignore if already absent
  }
}

export async function getBiometricCapability(): Promise<BiometricCapability> {
  if (Platform.OS === 'web') {
    return {
      supported: false,
      enrolled: false,
      label: 'Unavailable on Web',
      types: [],
    };
  }

  try {
    const [hasHardware, isEnrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);

    let label = 'Biometrics';
    if (Platform.OS === 'ios') {
      if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
        label = 'Face ID';
      } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
        label = 'Touch ID';
      }
    } else if (Platform.OS === 'android') {
      if (
        types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT) &&
        types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
      ) {
        label = 'Biometrics';
      } else if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
        label = 'Face Unlock';
      } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
        label = 'Fingerprint';
      }
    }

    return {
      supported: hasHardware,
      enrolled: hasHardware && isEnrolled,
      label,
      types,
    };
  } catch {
    return {
      supported: false,
      enrolled: false,
      label: 'Biometrics',
      types: [],
    };
  }
}

export async function authenticateBiometrics(
  promptMessage = 'Unlock Pochette',
  options?: { cancelLabel?: string },
): Promise<AuthResult> {
  if (Platform.OS === 'web') {
    return { success: false, error: 'Biometric authentication is not supported on Web.' };
  }

  try {
    const capability = await getBiometricCapability();
    if (!capability.supported) {
      return { success: false, error: 'Biometric hardware is not available on this device.' };
    }
    if (!capability.enrolled) {
      return { success: false, error: `No ${capability.label} enrolled in device settings.` };
    }

    const cancelLabel = options?.cancelLabel ?? 'Use PIN';
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel,
      fallbackLabel: cancelLabel,
      disableDeviceFallback: true,
    });

    if (result.success) {
      return { success: true };
    }

    if (result.error === 'user_cancel' || result.error === 'system_cancel' || result.error === 'user_fallback') {
      return { success: false, error: 'Cancelled' };
    }
    return { success: false, error: 'Biometric verification failed. Please try again or enter your PIN.' };
  } catch {
    return { success: false, error: 'Biometric authentication could not be started.' };
  }
}

export async function hasPinConfigured(): Promise<boolean> {
  const raw = await readPinStorage();
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPinRecord>;
    return parsed.version === 1 && typeof parsed.salt === 'string' && typeof parsed.hash === 'string';
  } catch {
    return false;
  }
}

export async function setAppPin(pin: string): Promise<void> {
  const normalized = pin.trim();
  if (!/^\d{6}$/.test(normalized)) {
    throw new Error('PIN must be exactly 6 digits.');
  }
  const salt = await generateSalt();
  const hash = await derivePinHash(normalized, salt);
  const record: StoredPinRecord = { version: 1, salt, hash };
  await writePinStorage(JSON.stringify(record));
}

export async function verifyAppPin(pin: string): Promise<boolean> {
  const normalized = pin.trim();
  if (!/^\d{6}$/.test(normalized)) return false;
  const raw = await readPinStorage();
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredPinRecord>;
    if (parsed.version !== 1 || !parsed.salt || !parsed.hash) return false;
    const candidate = await derivePinHash(normalized, parsed.salt);
    return constantTimeEqual(candidate, parsed.hash);
  } catch {
    return false;
  }
}

export async function clearAppPin(): Promise<void> {
  await deletePinStorage();
}
