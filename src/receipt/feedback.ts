import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { getActiveVoiceScope } from '@/voice/preferences';
import type { CategoryKind } from '@/types/domain';
import { normalizeReceiptName } from './categories';

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function receiptFeedbackKey(merchant: string | undefined, kind: CategoryKind) {
  const scope = getActiveVoiceScope();
  const name = normalizeReceiptName(merchant ?? '');
  if (!scope || name.length < 3) return undefined;
  const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([scope, kind, name]));
  if (scope === getActiveVoiceScope()) return `pochette.receipt.category.${digest}`;
  return undefined;
}

export async function readReceiptFeedback(key: string | undefined) {
  return key ? SecureStore.getItemAsync(key, options).catch(() => null) : null;
}

export function writeReceiptFeedback(key: string, categoryId: string) {
  return SecureStore.setItemAsync(key, categoryId, options).catch(() => {});
}
