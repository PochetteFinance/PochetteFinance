import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useFinanceStore } from '@/store/useFinanceStore';
import { canScanReceiptsMembership } from '@/membership/access';
import type { CategoryKind } from '@/types/domain';
import { VoiceAccess } from '@/voice/access';
import { getActiveVoiceScope } from '@/voice/preferences';
import { matchReceiptCategory, type ReceiptCategory } from './categories';
import { readReceiptFeedback, receiptFeedbackKey } from './feedback';
import { scanReceiptImage, type ReceiptSource } from './native';
import { parseReceipt, type ReceiptDraft } from './parse';
import { beginReceiptSession } from './session';

export interface ReceiptReview {
  draft: ReceiptDraft;
  category?: ReceiptCategory;
  feedbackKey?: string;
  kind: CategoryKind;
  scope: string | null;
}

type Outcome = { scope: string | null } & (
  | { status: 'canceled' }
  | { status: 'permission'; canAskAgain: boolean }
  | { status: 'error' }
  | { status: 'too-many' }
  | { status: 'review'; review: ReceiptReview }
);

export function useReceiptScan(
  kind: CategoryKind | null,
  currency: string,
  onReview: (review: ReceiptReview) => void,
) {
  const { unlocked } = useContext(VoiceAccess);
  const finishSession = useRef<(() => void) | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const [error, setError] = useState<string>();
  const [cameraSettings, setCameraSettings] = useState(false);

  useEffect(() => () => {
    finishSession.current?.();
    finishSession.current = undefined;
  }, []);

  useEffect(() => {
    if (!outcome || !unlocked) return;
    // Deliver after the unlock or picker transition gives the form its focus back.
    const frame = requestAnimationFrame(() => {
      setOutcome(undefined);
      setBusy(false);
      setProcessing(false);
      finishSession.current?.();
      finishSession.current = undefined;
      if (outcome.scope !== getActiveVoiceScope()) return;
      if (outcome.status === 'review' && outcome.review.kind === kind) onReview(outcome.review);
      if (outcome.status === 'error') {
        setError('Couldn’t read the receipt. Try a clear photo of the whole receipt, or enter the details manually.');
      }
      if (outcome.status === 'too-many') {
        setError('Choose one receipt photo at a time.');
      }
      if (outcome.status === 'permission') {
        setError('Camera access is needed to take a receipt photo. You can choose a photo or continue manually.');
        setCameraSettings(!outcome.canAskAgain);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [kind, onReview, outcome, unlocked]);

  const run = useCallback(async (source: ReceiptSource) => {
    if (!kind || finishSession.current) return;
    if (!canScanReceiptsMembership()) {
      setError('Receipt scanning is included in Pochette Plus. Upgrade in Membership to scan receipts.');
      return;
    }
    const release = beginReceiptSession();
    if (!release) return;
    const scope = getActiveVoiceScope();
    finishSession.current = release;
    setBusy(true);
    setError(undefined);
    setCameraSettings(false);
    let next: Outcome = { scope, status: 'canceled' };
    try {
      const result = await scanReceiptImage(source, () => {
        if (finishSession.current === release) setProcessing(true);
      });
      if (result.status === 'permission') next = { scope, ...result };
      if (result.status === 'too-many') next = { scope, ...result };
      if (result.status === 'empty') next = { scope, status: 'error' };
      if (result.status === 'read' && finishSession.current === release && scope === getActiveVoiceScope()) {
        const draft = parseReceipt(result.lines, currency);
        const feedbackKey = await receiptFeedbackKey(draft.merchant, kind).catch(() => undefined);
        const remembered = await readReceiptFeedback(feedbackKey);
        const category = matchReceiptCategory(useFinanceStore.getState().categories, kind, draft.merchant, result.lines, remembered);
        next = draft.amount || draft.merchant || draft.date || draft.currency || category || draft.amountNeedsCurrency
          ? { scope, status: 'review', review: { draft, category, feedbackKey, kind, scope } }
          : { scope, status: 'error' };
      }
    } catch {
      next = { scope, status: 'error' };
    }
    if (finishSession.current === release) setOutcome(next);
  }, [kind, currency]);

  return { run, busy, processing, error, cameraSettings, clearError: () => { setError(undefined); setCameraSettings(false); } };
}
