import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

declare const require: ((id: string) => unknown) | undefined;

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      return navigator.onLine;
    }
    return true;
  });

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined') return;
      const onOnline = () => setIsOnline(true);
      const onOffline = () => setIsOnline(false);
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      return () => {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      };
    }

    if (typeof require !== 'function') return;
    let unsubscribe: (() => void) | undefined;
    try {
      const mod = require('@react-native-community/netinfo') as {
        default?: {
          fetch?: () => Promise<{ isConnected?: boolean | null; isInternetReachable?: boolean | null }>;
          addEventListener?: (
            cb: (state: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) => void,
          ) => () => void;
        };
      };
      const NetInfo = mod.default;
      const evaluate = (state: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) => {
        if (state.isConnected === false) {
          setIsOnline(false);
        } else if (state.isInternetReachable === false) {
          setIsOnline(false);
        } else {
          setIsOnline(true);
        }
      };
      void NetInfo?.fetch?.().then(evaluate).catch(() => {});
      unsubscribe = NetInfo?.addEventListener?.(evaluate);
    } catch {
      // Assume online if NetInfo is unavailable in test environment
    }
    return () => {
      unsubscribe?.();
    };
  }, []);

  return isOnline;
}
