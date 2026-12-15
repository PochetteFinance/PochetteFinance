import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { detectPaymentDraft, paymentReferenceKey, type CaptureSource } from './detect';

export async function importReceiptDraft(text: string, source: CaptureSource) {
  const draft = detectPaymentDraft(text, source);
  if (!draft) return null;
  const key = paymentReferenceKey(text);
  if (!key) return draft;
  return { ...draft, referenceHash: await digestStringAsync(CryptoDigestAlgorithm.SHA256, key) };
}
