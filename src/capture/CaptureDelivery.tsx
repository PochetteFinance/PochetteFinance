import { useEffect, useEffectEvent } from 'react';
import { AppState, Platform } from 'react-native';
import { useGlobalSearchParams } from 'expo-router';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useVoicePreferences } from '@/voice/preferences';
import { detectPaymentDraft, readAppleCapture, type CaptureDraft } from './detect';
import { canReceiveCapture, changeInbox, saveCandidate, useCaptureInbox } from './inbox';
import { androidCapture, iosCapture } from './native';

const native = iosCapture ?? androidCapture;

async function pendingCandidates(owner: string): Promise<{ id: string; candidate: CaptureDraft | null }[]> {
  if (iosCapture) {
    const queue = await iosCapture.pendingCaptures(owner);
    return queue.map(event => ({ id: 'apple-' + event.id, candidate: readAppleCapture(event.candidateJson) }));
  }
  const queue = await androidCapture?.pendingCaptures?.(owner) ?? [];
  return queue.map(event => {
    const candidate = Date.now() - event.posted <= 48 * 60 * 60 * 1000
      ? detectPaymentDraft(event.payment, 'notification', event.posted) : null;
    return { id: 'notification-' + event.id, candidate: candidate && {
      ...candidate, sourceApp: event.app || undefined,
      referenceHash: event.referenceHash && /^[a-f0-9]{64}$/.test(event.referenceHash) ? event.referenceHash : undefined,
    } };
  });
}

export async function checkPendingCaptures(scope: string): Promise<number> {
  if (!native) return 0;
  const before = useCaptureInbox.getState()[scope]?.items.length ?? 0;
  const pending = await pendingCandidates(scope);
  for (const event of pending) {
    const inbox = useCaptureInbox.getState()[scope];
    if (!inbox?.enabled || !canReceiveCapture(inbox.items)) break;
    if (event.candidate) await saveCandidate(scope, event.candidate, event.id);
    if (iosCapture) await iosCapture.acknowledgeCapture(scope, event.id.slice('apple-'.length));
    else await androidCapture?.acknowledgeCapture?.(scope, event.id.slice('notification-'.length));
  }
  const after = useCaptureInbox.getState()[scope]?.items.length ?? 0;
  return Math.max(0, after - before);
}

export function CaptureDelivery() {
  const { captureReview } = useGlobalSearchParams<{ captureReview?: string }>();
  const { scope, authorized } = useVoicePreferences();
  const enabled = useCaptureInbox(state => scope ? state[scope]?.enabled : undefined);
  const hasSpace = useCaptureInbox(state => scope && state[scope] ? canReceiveCapture(state[scope].items) : false);
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  const mayImport = useEffectEvent((owner: string) =>
    scope === owner && authorized() && !useFinanceStore.getState().settings.hideBalances);

  useEffect(() => {
    if (!scope || hidden || enabled !== undefined) return;
    void changeInbox(scope).catch(() => {});
  }, [scope, hidden, enabled]);

  useEffect(() => {
    if (!native || !scope || !enabled || hidden || !hasSpace) return;
    let ended = false;
    let running = false;
    let requested = false;

    const drain = async () => {
      requested = true;
      if (running || ended || !mayImport(scope)) return;
      running = true;
      try {
        while (requested && !ended && mayImport(scope)) {
          requested = false;
          const pending = await pendingCandidates(scope);
          for (const event of pending) {
            const inbox = useCaptureInbox.getState()[scope];
            if (ended || !mayImport(scope) || !inbox?.enabled || !canReceiveCapture(inbox.items)) break;
            if (event.candidate) await saveCandidate(scope, event.candidate, event.id);
            if (iosCapture) await iosCapture.acknowledgeCapture(scope, event.id.slice('apple-'.length));
            else await androidCapture?.acknowledgeCapture?.(scope, event.id.slice('notification-'.length));
          }
        }
      } catch {
        // The encrypted queue remains available for the next foreground or notification event.
      } finally {
        running = false;
      }
    };

    const events = native.addListener?.('onCaptureChange', () => void drain());
    const states = AppState.addEventListener('change', state => { if (state === 'active') void drain(); });
    // On Android, the notification shade can take focus without changing AppState.
    const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', () => void drain()) : undefined;
    void drain();
    return () => { ended = true; events?.remove(); states.remove(); focus?.remove(); };
  }, [scope, enabled, hidden, hasSpace, captureReview]);

  return null;
}
