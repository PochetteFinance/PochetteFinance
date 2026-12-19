import { useSyncExternalStore } from 'react';

let owner: symbol | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const isScanning = () => owner !== null;
export const useReceiptScanActive = () => useSyncExternalStore(subscribe, isScanning, isScanning);

export function beginReceiptSession() {
  if (owner) return undefined;
  const token = Symbol();
  owner = token;
  listeners.forEach((listener) => listener());
  return () => {
    if (owner !== token) return;
    owner = null;
    listeners.forEach((listener) => listener());
  };
}
