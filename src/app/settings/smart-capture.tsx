import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { Text } from '@/components/Typography';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { Button, Card, InputField, ScreenContainer } from '@/components/ui';
import { useFinanceStore } from '@/store/useFinanceStore';
import { SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { formatMoney } from '@/utils/money';
import { useVoicePreferences } from '@/voice/preferences';
import { candidateMatches, detectPayment, type CaptureSource } from '@/capture/detect';
import { changeInbox, saveCandidate, setCaptureStatus, useCaptureInbox } from '@/capture/inbox';
import { consumeNativeAssistant } from '@/components/voice/NativeAssistantListener';
import { parseAssistantRoute } from '@/voice/assistantHandoff';
import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { androidCapture } from '@/capture/native';

async function importNotifications(owner: string, authorized: () => boolean) {
  const pending = await androidCapture?.pendingCaptures?.(owner) ?? [];
  for (const event of pending) {
    if (!authorized() || useFinanceStore.getState().settings.hideBalances) return;
    const candidate = detectPayment(event.payment, 'notification', event.posted);
    if (candidate) await saveCandidate(owner, candidate, 'notification-' + event.id);
    await androidCapture?.acknowledgeCapture?.(owner, event.id);
  }
}

export default function SmartCaptureScreen() {
  const { colors } = useTheme();
  const profile = useVoicePreferences();
  const inbox = useCaptureInbox(state => profile.scope ? state[profile.scope] : undefined);
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  const transactions = useFinanceStore(state => state.transactions);
  const [raw, setRaw] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [packageName, setPackageName] = useState('');
  const [approved, setApproved] = useState<string[]>([]);
  const [permission, setPermission] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<CaptureSource | 'all'>('all');
  const scope = profile.scope;
  const { token } = useLocalSearchParams();
  const { shared } = useLocalSearchParams();
  const authorized = profile.authorized;
  const consumed = useRef<string | undefined>(undefined);
  const checked = useRef<string | null>(null);
  const captureEnabled = inbox?.enabled;
  useEffect(() => {
    if (!scope || hidden || !captureEnabled || !permission || !authorized() || checked.current === scope) return;
    checked.current = scope;
    void importNotifications(scope, authorized).catch(() => setMessage('Could not import all notifications. Review the inbox and try again.'));
  }, [scope, hidden, captureEnabled, permission, authorized]);
  useEffect(() => {
    if (Platform.OS !== 'android' || typeof shared !== 'string' || !/^\d+$/.test(shared) ||
        !scope || hidden || !inbox || !authorized()) return;
    const items = getSharedPayloads();
    if (!items.length) return;
    const payload = items.length === 1 && items[0].shareType === 'text' ? items[0].value : '';
    clearSharedPayloads();
    const candidate = detectPayment(payload, 'shared');
    void (async () => {
      if (!inbox.enabled) setMessage('Enable Smart Capture, then share the receipt again.');
      else if (!candidate) setMessage('Share one plain-text receipt with a completed payment and currency code.');
      else await saveCandidate(scope, candidate);
    })().catch(() => setMessage('Could not import this shared receipt.'));
  }, [scope, hidden, inbox, shared, authorized]);
  useEffect(() => {
    if (!scope || hidden || !inbox || !authorized() || typeof token !== 'string' ||
        consumed.current === token || !parseAssistantRoute(undefined, token)) return;
    consumed.current = token;
    const incoming = consumeNativeAssistant(token) as { action?: string; inputs?: { receipt?: unknown } } | undefined;
    if (incoming?.action !== 'capture-receipt' || typeof incoming.inputs?.receipt !== 'string') return;
    const candidate = detectPayment(incoming.inputs.receipt, 'shortcut');
    void (async () => {
      if (!inbox.enabled) setMessage('Enable Smart Capture, then run the shortcut again.');
      else if (!candidate) setMessage('The shortcut did not supply a clear completed payment.');
      else await saveCandidate(scope, candidate);
    })().catch(() => setMessage('Could not import this shortcut receipt.'));
  }, [scope, hidden, inbox, token, authorized]);

  useFocusEffect(useCallback(() => {
    if (scope) void changeInbox(scope).catch(() => setMessage('Could not open your local inbox.'));
    const status = () => {
      setPermission(androidCapture?.capturePermission?.() ?? false);
      setApproved(scope ? androidCapture?.captureApps?.(scope) ?? [] : []);
    };
    status();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') status();
      else setRaw('');
    });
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
        {!scope || hidden ? (
          <Card><Text style={{ color: colors.textSecondary }}>{hidden ? 'Turn off Hide Balances to review receipts.' : 'Unlock Pochette to open your inbox.'}</Text></Card>
        ) : (
          <>
            <Card style={styles.card}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Receipt inbox</Text>
              <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>Pochette reads receipts on this device. Only reviewed transactions you save affect your ledger.</Text>
              <Button variant="secondary" disabled={busy || !inbox} title={inbox?.enabled ? 'Turn off Smart Capture' : 'Enable Smart Capture'}
                onPress={() => void perform(async () => {
                  if (inbox?.enabled) {
                    await androidCapture?.configureCapture?.(scope, []);
                    setApproved([]);
                  }
                  await changeInbox(scope, state => ({ ...state, enabled: !state.enabled }));
                })} />
            </Card>
            {inbox?.enabled && (
              <Card style={styles.card}>
                <InputField label="Paste a payment receipt" placeholder="Paid USD 24.50 at the grocery store" multiline
                  maxLength={3500} value={raw} onChangeText={setRaw} />
                <Button title="Detect payment" disabled={busy || !raw.trim()} onPress={() => void perform(async () => {
                  const candidate = detectPayment(raw, 'paste');
                  setRaw('');
                  if (!candidate) { setMessage('No clear completed payment found. Include one amount and its currency code.'); return; }
                  await saveCandidate(scope, candidate);
                })} />
              </Card>
            )}
            {inbox?.enabled && Platform.OS === 'android' && (
              <Card style={styles.card}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Payment notifications</Text>
                <Text style={{ color: colors.textSecondary }}>Android grants broad notification access. Pochette checks only the exact app IDs you approve below. Alerts show no payment details.</Text>
                <Text style={{ color: colors.textSecondary }}>{androidCapture?.capturePermission
                  ? permission ? 'Access granted' : 'Permission required'
                  : 'Requires the updated Android build'}</Text>
                {!!androidCapture?.openCaptureSettings && <Button title="Notification access" size="sm" variant="secondary"
                  onPress={() => androidCapture?.openCaptureSettings?.()} />}
                {!!androidCapture?.configureCapture && (
                  <>
                    <InputField label="Approved payment app ID" placeholder="com.example.bank" value={packageName}
                      autoCapitalize="none" autoCorrect={false} onChangeText={setPackageName} />
                    <Button title="Approve app" size="sm" disabled={!permission || !packageName.trim() || busy} onPress={() => void perform(async () => {
                      const id = packageName.trim();
                      if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(id)) {
                        setMessage('Enter the exact Android application ID.');
                        return;
                      }
                      await androidCapture?.configureCapture?.(scope, [...new Set([...approved, id])]);
                      setApproved(androidCapture?.captureApps?.(scope) ?? []);
                      setPackageName('');
                    })} />
                    {approved.map(app => <Button key={app} title={`Remove ${app}`} size="sm" variant="secondary" disabled={busy}
                      onPress={() => void perform(async () => {
                        await androidCapture?.configureCapture?.(scope, approved.filter(id => id !== app));
                        setApproved(androidCapture?.captureApps?.(scope) ?? []);
                      })} />)}
                    <Button title="Check captured payments" size="sm" variant="secondary" disabled={busy || !permission}
                      onPress={() => void perform(() => importNotifications(scope, authorized))} />
                  </>
                )}
              </Card>
            )}
            {inbox?.enabled && Platform.OS === 'ios' && (
              <Card style={styles.card}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Apple Shortcuts</Text>
                <Text style={{ color: colors.textSecondary }}>Add the Import payment receipt action to a shortcut and assign a text input. You can run it manually or pass receipt text from an eligible personal automation. Review any result inside Pochette.</Text>
              </Card>
            )}
            {message ? <Text accessibilityRole="alert" style={{ color: colors.textSecondary }}>{message}</Text> : null}
            {!!inbox?.items.length && <View style={styles.actions}>
              <Button title="All receipts" size="sm" variant={sourceFilter === 'all' ? 'primary' : 'secondary'} onPress={() => setSourceFilter('all')} />
              {Array.from(new Set(inbox.items.map(item => item.source))).map(source => (
                <Button key={source} title={sourceLabels[source]} size="sm" variant={sourceFilter === source ? 'primary' : 'secondary'}
                  onPress={() => setSourceFilter(source)} />
              ))}
            </View>}
            {inbox?.items.filter(item => sourceFilter === 'all' || sourceFilter === item.source).map(item => {
              const duplicate = transactions.some(transaction => candidateMatches(item, transaction));
              const actionable = inbox.enabled && (item.status === 'pending' || item.status === 'deferred');
              return (
                <Card key={item.id} style={styles.card}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{item.merchant ?? (item.kind === 'refund' ? 'Refund' : 'Payment')} · {formatMoney(item.amountMinor, item.currency)}</Text>
                  <Text style={{ color: colors.textSecondary }}>{sourceLabels[item.source]} · {item.status}</Text>
                  {duplicate && actionable && <Text style={{ color: colors.textSecondary }}>Possible duplicate in Activity. Review before saving.</Text>}
                  {actionable && (
                    <View style={styles.actions}>
                      <Button title="Review" size="sm" onPress={() => {
                        if (profile.authorized()) router.push({ pathname: '/transaction/new', params: { capture: item.id } } as Href);
                      }} />
                      {item.status !== 'deferred' && <Button title="Later" size="sm" variant="secondary" disabled={busy} onPress={() => void perform(() => setCaptureStatus(scope, item.id, 'deferred'))} />}
                      <Button title="Ignore" size="sm" variant="secondary" disabled={busy} onPress={() => void perform(() => setCaptureStatus(scope, item.id, 'ignored'))} />
                    </View>
                  )}
                </Card>
              );
            })}
            {inbox && inbox.items.length === 0 && <Text style={{ color: colors.textSecondary }}>No receipts in your inbox.</Text>}
            {!!inbox?.items.length && <Button title="Clear capture history" variant="secondary" disabled={busy}
              onPress={() => void perform(() => changeInbox(scope, current => ({ ...current, items: [] })))} />}
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

const sourceLabels = {
  paste: 'Pasted receipt', shortcut: 'Apple Shortcuts', notification: 'Payment notification', shared: 'Shared receipt',
};

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: SPACING.md },
  card: { gap: SPACING.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
});
