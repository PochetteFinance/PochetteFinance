import { openScreen } from '@/utils/openScreen';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Text } from '@/components/Typography';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { Button, Card, EmptyState, InputField, ScreenContainer } from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useMembershipAccess } from '@/membership/access';
import { useVoicePreferences } from '@/voice/preferences';
import { candidateMatches, formatCaptureAmount, hasCaptureCurrency, MAX_CAPTURE_TEXT_LENGTH, possibleCrossSourceDuplicate, type CaptureSource } from '@/capture/detect';
import { importReceiptDraft } from '@/capture/importReceipt';
import { canReceiveCapture, changeInbox, saveCandidate, setCaptureStatus, useCaptureInbox } from '@/capture/inbox';
import { checkPendingCaptures } from '@/capture/CaptureDelivery';
import { consumeNativeAssistant } from '@/components/voice/NativeAssistantListener';
import { parseAssistantRoute } from '@/voice/assistantHandoff';
import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { androidCapture, iosCapture } from '@/capture/native';
import { CaptureSources } from '@/capture/CaptureSources';
import { AppleCaptureSetup } from '@/capture/AppleCaptureSetup';

export default function SmartCaptureScreen() {
  const { colors } = useTheme();
  const { canUsePro } = useMembershipAccess();
  const profile = useVoicePreferences();
  const inbox = useCaptureInbox(state => profile.scope ? state[profile.scope] : undefined);
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  const transactions = useFinanceStore(state => state.transactions);
  const [raw, setRaw] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<CaptureSource | 'all'>('all');
  const scope = profile.scope;
  const { token, shared } = useLocalSearchParams();
  const authorized = profile.authorized;
  const consumed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (Platform.OS !== 'android' || typeof shared !== 'string' || !/^\d+$/.test(shared) ||
        !scope || hidden || !inbox || !authorized()) return;
    const items = getSharedPayloads();
    if (!items.length) return;
    const payload = items.length === 1 && items[0].shareType === 'text' ? items[0].value : '';
    clearSharedPayloads();
    void (async () => {
      if (payload.length > MAX_CAPTURE_TEXT_LENGTH) {
        setMessage('This receipt is too long. Share only the part that shows the completed payment.');
        return;
      }
      const candidate = await importReceiptDraft(payload, 'shared');
      if (!authorized()) return;
      if (!inbox.enabled) setMessage('Enable Smart Capture, then share the receipt again.');
      else if (!candidate) setMessage('Share one plain-text receipt with a completed payment and one amount.');
      else await saveCandidate(scope, candidate);
    })().catch(() => setMessage('Could not import this shared receipt.'));
  }, [scope, hidden, inbox, shared, authorized]);
  useEffect(() => {
    if (!scope || hidden || !inbox || !authorized() || typeof token !== 'string' ||
        consumed.current === token || !parseAssistantRoute(undefined, token)) return;
    consumed.current = token;
    const incoming = consumeNativeAssistant(token) as { action?: string; inputs?: { receipt?: unknown } } | undefined;
    if (incoming?.action !== 'capture-receipt' || typeof incoming.inputs?.receipt !== 'string') return;
    const receipt = incoming.inputs.receipt;
    void (async () => {
      const candidate = await importReceiptDraft(receipt, 'shortcut');
      if (!authorized()) return;
      if (!inbox.enabled) setMessage('Enable Smart Capture, then run the shortcut again.');
      else if (!candidate) setMessage('The shortcut did not supply a clear completed payment.');
      else await saveCandidate(scope, candidate);
    })().catch(() => setMessage('Could not import this shortcut receipt.'));
  }, [scope, hidden, inbox, token, authorized]);

  useFocusEffect(useCallback(() => {
    if (scope) void changeInbox(scope).catch(() => setMessage('Could not open your local inbox.'));
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') setRaw(''); });
    return () => { subscription.remove(); setRaw(''); };
  }, [scope]));

  const perform = async (task: () => Promise<unknown>) => {
    if (!scope || hidden || !profile.authorized() || busy) return;
    setBusy(true);
    setMessage('');
    try { await task(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update Smart Capture.'); }
    finally { setBusy(false); }
  };

  return (
    <ScreenContainer scroll cloudRefresh={false}>
      <ResponsiveHeader title="Smart Capture" backFallback="/settings" maxWidth={640} />
      <View style={styles.content}>
        {!canUsePro ? (
          <Card style={styles.card}>
            <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Smart Capture is included in Pro</Text>
            <Button title="View Pro" onPress={() => openScreen('/settings/membership?plan=pro')} />
          </Card>
        ) : !scope || hidden ? (
          <Card>
            <EmptyState
              icon={hidden ? 'eye-off' : 'lock'}
              title={hidden ? 'Balances Are Hidden' : 'Unlock Pochette'}
              description={
                hidden
                  ? 'Turn off Hide Balances to review detected receipts and payment amounts in your Smart Capture inbox.'
                  : 'Unlock Pochette with Face ID, Fingerprint, or your PIN to open your private Smart Capture inbox.'
              }
              actionLabel={hidden ? 'Turn Off Hide Balances' : undefined}
              onAction={
                hidden
                  ? () => void useFinanceStore.getState().updateSettings({ hideBalances: false })
                  : undefined
              }
            />
          </Card>
        ) : (
          <>
            <Card style={styles.card}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Receipt inbox</Text>
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>Detect payments from approved apps. Review each transaction before saving.</Text>
              <Button variant="secondary" disabled={busy || !inbox} title={inbox?.enabled ? 'Turn off Smart Capture' : 'Enable Smart Capture'}
                onPress={() => void perform(async () => {
                  if (inbox?.enabled) {
                    await androidCapture?.configureCapture?.(scope, []);
                    await iosCapture?.configure(scope, false);
                  }
                  await changeInbox(scope, state => ({ ...state, enabled: !state.enabled,
                    wallets: state.enabled ? {} : state.wallets, walletHistory: state.enabled ? [] : state.walletHistory }));
                })} />
              {inbox?.enabled && Platform.OS !== 'web' && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy || !canReceiveCapture(inbox.items)}
                  title="Check for payments"
                  onPress={() => void perform(async () => {
                    const found = await checkPendingCaptures(scope);
                    setMessage(
                      found > 0
                        ? `Found ${found} new payment${found === 1 ? '' : 's'} to review.`
                        : 'No new payments found.',
                    );
                  })}
                />
              )}
            </Card>
            {message ? <Text accessibilityRole="alert" style={{ color: colors.textSecondary }}>{message}</Text> : null}
            {inbox?.enabled && !canReceiveCapture(inbox.items) && (
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Your inbox is full. Review or ignore a receipt to make room for new captures.
              </Text>
            )}
            {inbox?.enabled && Platform.OS === 'android' && (
              <CaptureSources key={scope} scope={scope} wallets={inbox.wallets} authorized={authorized} />
            )}
            {inbox?.enabled && Platform.OS === 'ios' && (
              <AppleCaptureSetup key={scope} scope={scope} authorized={authorized} />
            )}
            {!!inbox?.items.length && <View style={styles.actions}>
              <Button title="All receipts" size="sm" variant={sourceFilter === 'all' ? 'primary' : 'secondary'} onPress={() => setSourceFilter('all')} />
              {Array.from(new Set(inbox.items.map(item => item.source))).map(source => (
                <Button key={source} title={sourceLabels[source]} size="sm" variant={sourceFilter === source ? 'primary' : 'secondary'}
                  onPress={() => setSourceFilter(source)} />
              ))}
            </View>}
            {inbox?.items.filter(item => sourceFilter === 'all' || sourceFilter === item.source).map(item => {
              const duplicate = transactions.some(transaction => candidateMatches(item, transaction)) ||
                inbox.items.some(other => other.id !== item.id && other.status !== 'ignored' && possibleCrossSourceDuplicate(item, other));
              const actionable = inbox.enabled && (item.status === 'pending' || item.status === 'deferred');
              return (
                <Card key={item.id} style={styles.card}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{item.merchant ?? (item.kind === 'refund' ? 'Refund' : 'Payment')} · {formatCaptureAmount(item)}</Text>
                  <Text style={{ color: colors.textSecondary }}>{sourceLabels[item.source]} · {item.status}</Text>
                  {duplicate && actionable && <Text style={{ color: colors.textSecondary }}>Possible duplicate. Review before saving.</Text>}
                  {actionable && (
                    <View style={styles.actions}>
                      <Button title={hasCaptureCurrency(item) ? 'Review transaction' : 'Choose currency'} size="sm" onPress={() => {
                        if (profile.authorized()) openScreen({ pathname: '/transaction/new', params: { capture: item.id } } as Href);
                      }} />
                      {item.status !== 'deferred' && <Button title="Later" size="sm" variant="secondary" disabled={busy} onPress={() => void perform(() => setCaptureStatus(scope, item.id, 'deferred'))} />}
                      <Button title="Ignore" size="sm" variant="secondary" disabled={busy} onPress={() => void perform(() => setCaptureStatus(scope, item.id, 'ignored'))} />
                    </View>
                  )}
                </Card>
              );
            })}
            {inbox?.enabled && Platform.OS === 'android' && inbox.items.length === 0 && (
              <Card>
                <EmptyState
                  icon="receipt"
                  title="No Receipts Captured Yet"
                  description="Approve the app that sends your payment alerts. If a notification only shows a short preview, share or paste the full receipt below."
                />
              </Card>
            )}
            {!!inbox && (inbox.items.length > 0 || inbox.walletHistory.length > 0) && <Button title="Clear capture history" variant="secondary" disabled={busy}
              onPress={() => void perform(async () => {
                await iosCapture?.discard(scope);
                await changeInbox(scope, current => ({ ...current, items: [], walletHistory: [] }));
              })} />}
            {inbox?.enabled && <Button title={manual ? 'Hide paste receipt' : 'Paste a receipt'} variant="secondary"
              onPress={() => { setManual(!manual); if (manual) setRaw(''); }} />}
            {inbox?.enabled && manual && (
              <Card style={styles.card}>
                <InputField label="Paste a payment receipt" placeholder="Paid USD 24.50 at the grocery store" multiline
                  maxLength={MAX_CAPTURE_TEXT_LENGTH + 1} value={raw} onChangeText={setRaw} />
                <Button title="Detect payment" disabled={busy || !raw.trim()} onPress={() => void perform(async () => {
                  const receipt = raw;
                  if (receipt.length > MAX_CAPTURE_TEXT_LENGTH) {
                    setMessage('This receipt is too long. Keep only the part that shows the completed payment.');
                    return;
                  }
                  setRaw('');
                  const candidate = await importReceiptDraft(receipt, 'paste');
                  if (!authorized()) return;
                  if (!candidate) { setMessage('No clear completed payment found. Include the full receipt with the amount paid and its currency. A plan price or next billing date alone is not enough.'); return; }
                  const before = useCaptureInbox.getState()[scope]?.items.length ?? 0;
                  const next = await saveCandidate(scope, candidate);
                  if (next.items.length === before) {
                    setMessage('Already in your receipt inbox.');
                  }
                })} />
              </Card>
            )}
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

const sourceLabels = {
  paste: 'Pasted receipt', shortcut: 'Apple Shortcuts', notification: 'Payment notification', shared: 'Shared receipt',
  'ios-notification': 'iPhone notification', 'ios-message': 'Message automation', 'ios-email': 'Email automation',
  'ios-apple-pay': 'Wallet transaction',
};

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: SPACING.md },
  card: { gap: SPACING.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
