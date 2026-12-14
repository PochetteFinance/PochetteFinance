import { useEffect, useEffectEvent } from 'react';
import { AppState } from 'react-native';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useVoicePreferences } from '@/voice/preferences';
import { detectPayment } from './detect';
import { canReceiveCapture, changeInbox, saveCandidate, useCaptureInbox } from './inbox';
import { androidCapture } from './native';

const native = androidCapture;

export function CaptureDelivery() {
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
    if (!native?.listCaptureApps || !scope || !enabled || hidden || !hasSpace) return;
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
          const pending = await native.pendingCaptures?.(scope) ?? [];
          for (const event of pending) {
            const inbox = useCaptureInbox.getState()[scope];
            if (ended || !mayImport(scope) || !inbox?.enabled || !canReceiveCapture(inbox.items)) break;
            if (Date.now() - event.posted > 48 * 60 * 60 * 1000) {
              await native.acknowledgeCapture?.(scope, event.id);
              continue;
            }
            const candidate = detectPayment(event.payment, 'notification', event.posted);
            if (candidate) {
              await saveCandidate(scope, { ...candidate, sourceApp: event.app || undefined }, 'notification-' + event.id);
            }
            await native.acknowledgeCapture?.(scope, event.id);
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
    void drain();
    return () => { ended = true; events?.remove(); states.remove(); };
  }, [scope, enabled, hidden, hasSpace]);

  return null;
}
