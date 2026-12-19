export interface BinanceCredentials {
  apiKey: string;
  apiSecret: string;
}

declare const require: ((id: string) => unknown) | undefined;

interface SecureStoreModule {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: number;
  isAvailableAsync: () => Promise<boolean>;
  getItemAsync: (key: string, options?: { keychainAccessible?: number }) => Promise<string | null>;
  setItemAsync: (
    key: string,
    value: string,
    options?: { keychainAccessible?: number },
  ) => Promise<void>;
  deleteItemAsync: (key: string, options?: { keychainAccessible?: number }) => Promise<void>;
}

const NATIVE_KEY = 'pochette.binance.readonly.v1';
const WEB_SESSION_KEY = 'pochette_binance_session_v1';

let memoryWebCreds: BinanceCredentials | null = null;

function isWebRuntime(): boolean {
  const isReactNative = typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
  return !isReactNative && typeof window !== 'undefined' && typeof document !== 'undefined';
}

function getNativeSecureStore(): SecureStoreModule | null {
  if (isWebRuntime() || typeof require !== 'function') return null;
  try {
    return require('expo-secure-store') as SecureStoreModule;
  } catch {
    return null;
  }
}

export function maskApiKey(apiKey: string): string {
  const clean = apiKey.trim();
  if (clean.length <= 10) return '••••••';
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

export async function loadBinanceCredentials(): Promise<BinanceCredentials | null> {
  if (isWebRuntime()) {
    if (memoryWebCreds) return memoryWebCreds;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const raw = window.sessionStorage.getItem(WEB_SESSION_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<BinanceCredentials>;
        if (parsed.apiKey && parsed.apiSecret) {
          memoryWebCreds = { apiKey: parsed.apiKey, apiSecret: parsed.apiSecret };
          return memoryWebCreds;
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  try {
    const SecureStore = getNativeSecureStore();
    if (!SecureStore) return null;
    const available = await SecureStore.isAvailableAsync();
    if (!available) return null;
    const raw = await SecureStore.getItemAsync(NATIVE_KEY, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BinanceCredentials>;
    if (parsed.apiKey && parsed.apiSecret) {
      return { apiKey: parsed.apiKey, apiSecret: parsed.apiSecret };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveBinanceCredentials(creds: BinanceCredentials): Promise<void> {
  const normalized: BinanceCredentials = {
    apiKey: creds.apiKey.trim(),
    apiSecret: creds.apiSecret.trim(),
  };

  if (isWebRuntime()) {
    // Web uses sessionStorage (cleared on tab close) because browsers lack hardware keychain storage.
    memoryWebCreds = normalized;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(WEB_SESSION_KEY, JSON.stringify(normalized));
      }
    } catch {
      // Fall back to in-memory session storage only
    }
    return;
  }

  const SecureStore = getNativeSecureStore();
  if (!SecureStore) {
    throw new Error('Device secure storage is unavailable on this device.');
  }
  const available = await SecureStore.isAvailableAsync();
  if (!available) {
    throw new Error('Device secure storage is unavailable on this device.');
  }
  await SecureStore.setItemAsync(NATIVE_KEY, JSON.stringify(normalized), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearBinanceCredentials(): Promise<void> {
  memoryWebCreds = null;
  if (isWebRuntime()) {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(WEB_SESSION_KEY);
      }
    } catch {
      // Ignore
    }
    return;
  }

  try {
    const SecureStore = getNativeSecureStore();
    if (!SecureStore) return;
    await SecureStore.deleteItemAsync(NATIVE_KEY, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch {
    // Ignore if already removed
  }
}
