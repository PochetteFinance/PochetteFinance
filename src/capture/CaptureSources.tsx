import { useCallback, useState } from 'react';
import { AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Check, ChevronRight } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button, Card, InputField } from '@/components/ui';
import { getNotificationPermissionStatus, requestNotificationPermission, type NotificationPermissionState } from '@/services/notifications/scheduler';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { setCaptureWallet } from './inbox';
import { androidCapture, type CaptureApp } from './native';

const native = androidCapture;

export function CaptureSources({ scope, wallets, authorized }: {
  scope: string;
  wallets: Record<string, string>;
  authorized: () => boolean;
}) {
  const { colors } = useTheme();
  const accounts = useFinanceStore(state => state.accounts);
  const [apps, setApps] = useState<CaptureApp[]>([]);
  const [permission, setPermission] = useState(false);
  const [approved, setApproved] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<NotificationPermissionState>();
  const [sheet, setSheet] = useState<'apps' | CaptureApp>();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    if (!native?.listCaptureApps) return;
    let active = true;
    const refresh = async () => {
      setPermission(native.capturePermission?.() ?? false);
      setApproved(native.captureApps?.(scope) ?? []);
      try {
        const [installed, alertPermission] = await Promise.all([
          native.listCaptureApps?.(), getNotificationPermissionStatus(),
        ]);
        if (active) {
          setApps(installed ?? []);
          setAlerts(alertPermission);
        }
      } catch {
        if (active) setError('Could not list the apps on this device.');
      }
    };
    void refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { active = false; subscription.remove(); };
  }, [scope]));

  async function run(task: () => Promise<void>) {
    if (busy || !authorized()) return;
    setBusy(true);
    setError('');
    try { await task(); }
    catch { setError('Could not update payment sources. Try again.'); }
    finally { setBusy(false); }
  }

  const choose = async (id: string) => {
    if (!native?.configureCapture || !permission || !native.capturePermission?.()) return;
    const removing = approved.includes(id);
    const next = removing ? approved.filter(app => app !== id) : [...approved, id];
    if (next.length > 15) { setError('Remove a source before approving another.'); return; }
    await native.configureCapture(scope, next);
    setApproved(native.captureApps?.(scope) ?? []);
    if (removing && wallets[id]) await setCaptureWallet(scope, id);
  };

  const active = accounts.filter(account => !account.deletedAt && !account.isArchived);
  const listedApps = apps.filter(app => !search.trim() || app.label.toLowerCase().includes(search.trim().toLowerCase()));
  const rowStyle = ({ pressed }: { pressed: boolean }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }];

  return (
    <Card style={styles.card}>
      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Automatic capture</Text>
      <Text style={{ color: colors.textSecondary }}>
        {!native?.listCaptureApps ? 'Update the Android build to detect payment notifications.'
          : !permission ? 'Android grants notification access at the system level. Pochette reads only payment apps you approve.'
          : approved.length ? 'Pochette looks for completed payments from these apps.'
          : 'Choose the payment apps you want Pochette to check.'}
      </Text>
      {!!native?.listCaptureApps && !permission && (
        <Button title="Grant notification access" onPress={() => native.openCaptureSettings?.()} />
      )}
      {permission && (
        <>
          {approved.map(id => {
            const app = apps.find(item => item.id === id) ?? { id, label: 'Unavailable app' };
            const wallet = active.find(account => account.id === wallets[id]);
            return (
              <Pressable key={id} accessibilityRole="button" accessibilityLabel={app.label + ' wallet settings'}
                onPress={() => setSheet(app)} style={rowStyle}>
                <View style={styles.rowCopy}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{app.label}</Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {wallet ? wallet.name + ' · ' + wallet.currencyCode : 'Automatic wallet suggestion'}
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} />
              </Pressable>
            );
          })}
          <Button title={approved.length ? 'Manage payment apps' : 'Choose payment apps'}
            variant={approved.length ? 'secondary' : 'primary'} onPress={() => { setSearch(''); setSheet('apps'); }} />
          {!!approved.length && alerts !== 'granted' && alerts !== 'unsupported' && (
            <Button title="Allow review alerts" size="sm" variant="secondary" disabled={busy}
              onPress={() => void run(async () => {
                if (alerts === 'denied') await Linking.openSettings();
                else setAlerts((await requestNotificationPermission()).status);
              })} />
          )}
          <BottomSheet visible={sheet === 'apps'} title="Payment apps" onClose={() => setSheet(undefined)}>
            <InputField label="Find an installed app" value={search} onChangeText={setSearch} autoCorrect={false} />
            {listedApps.length === 0 && <Text style={{ color: colors.textSecondary }}>No matching apps.</Text>}
            {listedApps.map(app => {
              const selected = approved.includes(app.id);
              return (
                <Pressable key={app.id} style={rowStyle} accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled: busy }}
                  disabled={busy} onPress={() => void run(() => choose(app.id))}>
                  <Text style={[styles.rowCopy, TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{app.label}</Text>
                  {selected && <Check size={18} color={colors.accent} />}
                </Pressable>
              );
            })}
            {error && <Text accessibilityRole="alert" style={{ color: colors.expense }}>{error}</Text>}
            <Button title="Done" disabled={busy} onPress={() => setSheet(undefined)} />
          </BottomSheet>
          {sheet && sheet !== 'apps' && (
            <BottomSheet visible title={sheet.label} subtitle="Choose a preferred wallet for matching currencies." onClose={() => setSheet(undefined)}>
              <Button title="Suggest wallet automatically" variant={wallets[sheet.id] ? 'secondary' : 'primary'} disabled={busy}
                onPress={() => void run(async () => { await setCaptureWallet(scope, sheet.id); setSheet(undefined); })} />
              {active.map(wallet => (
                <Pressable key={wallet.id} style={rowStyle} accessibilityRole="radio" accessibilityState={{ checked: wallets[sheet.id] === wallet.id, disabled: busy }}
                  disabled={busy} onPress={() => void run(async () => { await setCaptureWallet(scope, sheet.id, wallet.id); setSheet(undefined); })}>
                  <Text style={[styles.rowCopy, TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{wallet.name} · {wallet.currencyCode}</Text>
                  {wallets[sheet.id] === wallet.id && <Check size={18} color={colors.accent} />}
                </Pressable>
              ))}
              {error && <Text accessibilityRole="alert" style={{ color: colors.expense }}>{error}</Text>}
              <Button title="Stop capturing this app" size="sm" variant="secondary" disabled={busy}
                onPress={() => void run(async () => { await choose(sheet.id); setSheet(undefined); })} />
            </BottomSheet>
          )}
        </>
      )}
      {error && !sheet && <Text accessibilityRole="alert" style={{ color: colors.expense }}>{error}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: SPACING.sm, borderRadius: RADII.md, gap: SPACING.sm },
  rowCopy: { flex: 1, gap: SPACING.xxs },
});
