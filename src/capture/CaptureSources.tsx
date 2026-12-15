import { useCallback, useEffect, useState } from 'react';
import { AppState, Image, Keyboard, Linking, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Check, ChevronRight, Search, Smartphone } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Button, Card, InputField, WalletCard } from '@/components/ui';
import { getNotificationPermissionStatus, requestNotificationPermission, type NotificationPermissionState } from '@/services/notifications/scheduler';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { formatMoney } from '@/utils/money';
import { clearCaptureDollar, forgetCaptureApp, setCaptureWallet, useCaptureInbox } from './inbox';
import { androidCapture, type CaptureApp } from './native';

const native = androidCapture;
const pageSize = 24;
const suggestedPaymentApps = new Set([
  'money.whish.android',
  'com.tedmob.omt',
  'com.google.android.apps.walletnfcrel',
  'com.paypal.android.p2pmobile',
]);

export function CaptureSources({ scope, wallets, authorized }: {
  scope: string;
  wallets: Record<string, string>;
  authorized: () => boolean;
}) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const tileWidth = width >= 350 && fontScale < 1.65 ? '48%' : '100%';
  const accounts = useFinanceStore(state => state.accounts);
  const hideBalances = useFinanceStore(state => state.settings.hideBalances);
  const dollarCurrencies = useCaptureInbox(state => state[scope]?.dollarCurrencies);
  const [apps, setApps] = useState<CaptureApp[]>([]);
  const [permission, setPermission] = useState(false);
  const [approved, setApproved] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<NotificationPermissionState>();
  const [sheet, setSheet] = useState<'apps' | CaptureApp>();
  const [walletDraft, setWalletDraft] = useState<string>();
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closeAppPicker = () => {
    Keyboard.dismiss();
    setSheet(undefined);
  };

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

  const configureApps = async (next: string[]) => {
    if (!native?.configureCapture || !permission || !native.capturePermission?.()) return false;
    if (next.length > 15) { setError('Remove a source before approving more apps.'); return false; }
    await native.configureCapture(scope, next);
    setApproved(native.captureApps?.(scope) ?? []);
    return true;
  };

  const choose = async (id: string) => {
    const removing = approved.includes(id);
    const next = removing ? approved.filter(app => app !== id) : [...approved, id];
    if (await configureApps(next) && removing) await forgetCaptureApp(scope, id);
  };

  const suggestions = apps.filter(app => suggestedPaymentApps.has(app.id) && !approved.includes(app.id));
  const active = accounts.filter(account => !account.deletedAt && !account.isArchived);
  const walletPreview = active.find(account => account.id === walletDraft);
  const query = search.trim().toLocaleLowerCase();
  const listedApps = apps.filter(app => app.label.toLocaleLowerCase().includes(query));
  const visibleApps = listedApps.slice(0, visibleCount);
  const missingIcons = [...new Set([...approved, ...(sheet === 'apps' ? visibleApps.map(app => app.id) : [])])]
    .filter(id => icons[id] === undefined).slice(0, 32).join(' ');
  useEffect(() => {
    if (!native?.captureAppIcons || !missingIcons) return;
    const ids = missingIcons.split(' ');
    let active = true;
    void native.captureAppIcons(ids).then(result => {
      if (active) setIcons(current => ({ ...current, ...Object.fromEntries(ids.map(id => [id, result[id] ?? ''])) }));
    }).catch(() => {});
    return () => { active = false; };
  }, [missingIcons]);

  const appIcon = (id: string) => (
    <View style={[styles.appIcon, { backgroundColor: colors.surfaceSubtle }]} importantForAccessibility="no-hide-descendants">
      {icons[id] ? <Image source={{ uri: icons[id] }} style={styles.appImage} /> : <Smartphone size={18} color={colors.textSecondary} />}
    </View>
  );
  const rowStyle = ({ pressed }: { pressed: boolean }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }];
  const pickerRow = (app: CaptureApp, selected: boolean) => (
    <Pressable key={app.id} accessibilityRole="checkbox" accessibilityLabel={app.label}
      accessibilityState={{ checked: selected, disabled: busy }} disabled={busy}
      onPress={() => void run(() => choose(app.id))}
      style={({ pressed }) => [styles.pickerRow,
        { backgroundColor: pressed ? colors.surfacePressed : selected ? colors.surfaceSubtle : 'transparent' }]}>
      {appIcon(app.id)}
      <Text style={[styles.rowCopy, TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{app.label}</Text>
      <View style={[styles.check, { borderColor: selected ? colors.accent : colors.borderStrong,
        backgroundColor: selected ? colors.accent : 'transparent' }]}>
        {selected && <Check size={14} strokeWidth={2.5} color={colors.onAccent} />}
      </View>
    </Pressable>
  );

  return (
    <Card style={styles.card}>
      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Automatic capture</Text>
      <Text style={{ color: colors.textSecondary }}>
        {!native?.listCaptureApps ? 'Update the Android build to detect payment notifications.'
          : !permission ? 'Android grants notification access at the system level. Pochette reads only payment apps you approve.'
          : approved.length ? 'Payment alerts need visible text. If an alert only uses $, you can choose the currency during review.'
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
                onPress={() => { setWalletDraft(wallet?.id); setSheet(app); }} style={rowStyle}>
                {appIcon(id)}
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
          {suggestions.length > 0 && (
            <View style={styles.suggestions}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                {suggestions.map(app => app.label).join(', ')}
              </Text>
              <Button title={suggestions.length === 1 ? 'Approve suggested app' : 'Approve suggested apps'}
                variant="secondary" size="sm" disabled={busy} onPress={() => void run(async () => {
                  await configureApps([...approved, ...suggestions.map(app => app.id)]);
                })} />
            </View>
          )}
          <Button title={approved.length ? 'Manage payment apps' : 'Choose payment apps'}
            variant={approved.length ? 'secondary' : 'primary'} onPress={() => { setSearch(''); setVisibleCount(pageSize); setSheet('apps'); }} />
          {!!approved.length && alerts !== 'granted' && alerts !== 'unsupported' && (
            <Button title="Allow review alerts" size="sm" variant="secondary" disabled={busy}
              onPress={() => void run(async () => {
                if (alerts === 'denied') await Linking.openSettings();
                else setAlerts((await requestNotificationPermission()).status);
              })} />
          )}
          <BottomSheet visible={sheet === 'apps'} title="Payment apps"
            subtitle="Select the apps that send your payment alerts."
            onClose={closeAppPicker} stickyFooter
            headerContent={<View style={styles.pickerSearch}>
              <InputField accessibilityLabel="Find an installed app" placeholder="Search installed apps"
                value={search} onChangeText={value => { setSearch(value); setVisibleCount(pageSize); }} autoCorrect={false}
                leftElement={<Search size={17} color={colors.textSecondary} />} />
              {!!approved.length && <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                {approved.length} selected
              </Text>}
            </View>}
            footer={<Button title="Done" disabled={busy} onPress={closeAppPicker} />}>
            {!!visibleApps.length && <View style={styles.pickerList}>
              {visibleApps.map(app => pickerRow(app, approved.includes(app.id)))}
            </View>}
            {listedApps.length === 0 && <Text style={{ color: colors.textSecondary }}>{
              query ? 'No apps match your search.' : 'No installed apps are available.'
            }</Text>}
            {listedApps.length > visibleCount && <Button title="Show more apps" size="sm" variant="ghost"
              onPress={() => setVisibleCount(count => count + pageSize)} />}
            {error && <Text accessibilityRole="alert" style={{ color: colors.expense }}>{error}</Text>}
          </BottomSheet>
          {sheet && sheet !== 'apps' && (
            <BottomSheet visible title="Payment wallet" subtitle={sheet.label} onClose={() => setSheet(undefined)} stickyFooter
              contentStyle={styles.walletSheet}
              footer={<Button title="Save wallet setting" disabled={busy || (!!walletDraft && !walletPreview)}
                onPress={() => void run(async () => { await setCaptureWallet(scope, sheet.id, walletDraft); setSheet(undefined); })} />}>
              {!!dollarCurrencies?.[sheet.id] && (
                <Button title={`Reset $ currency (${dollarCurrencies[sheet.id]})`} size="sm" variant="secondary"
                  disabled={busy} onPress={() => void run(() => clearCaptureDollar(scope, sheet.id).then(() => {}))} />
              )}
              <View style={[styles.groupRows, { borderColor: colors.border }]}>
                <Pressable style={state => [...rowStyle(state), styles.automaticWallet]} accessibilityRole="radio" accessibilityState={{ checked: !walletDraft, disabled: busy }}
                  disabled={busy} onPress={() => setWalletDraft(undefined)}>
                  <View style={styles.rowCopy}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>Automatic</Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Suggest a wallet from confirmed payments.</Text>
                  </View>
                  {!walletDraft && <Check size={18} color={colors.accent} />}
                </Pressable>
              </View>
              <View style={styles.walletGrid}>
                {active.map(wallet => {
                  const selected = walletDraft === wallet.id;
                  return (
                    <Pressable key={wallet.id} accessibilityRole="radio"
                      accessibilityLabel={[wallet.name, wallet.currencyCode, hideBalances ? 'Balance hidden' : formatMoney(wallet.currentBalanceMinor, wallet.currencyCode)].join(', ')}
                      accessibilityState={{ checked: selected, disabled: busy }} disabled={busy} onPress={() => setWalletDraft(wallet.id)}
                      style={({ pressed }) => [styles.walletTile, { width: tileWidth,
                        borderColor: selected ? colors.accent : colors.border,
                        backgroundColor: pressed ? colors.surfacePressed : selected ? colors.accentSoft : colors.surface }]}>
                      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
                        <WalletCard account={wallet} masked compact fullWidth artworkOnly />
                      </View>
                      <View style={styles.walletTileDetails}>
                        <View style={styles.rowCopy}>
                          <Text numberOfLines={1} style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{wallet.name}</Text>
                          <Text numberOfLines={1} style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                            {formatMoney(wallet.currentBalanceMinor, wallet.currencyCode, { masked: hideBalances })}
                            {' · ' + wallet.currencyCode}
                          </Text>
                        </View>
                        {selected && <Check size={16} color={colors.accent} />}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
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
  suggestions: { gap: SPACING.xs, alignItems: 'flex-start', paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: SPACING.sm, borderRadius: RADII.md, gap: SPACING.sm },
  rowCopy: { flex: 1, gap: SPACING.xxs },
  groupRows: { borderWidth: StyleSheet.hairlineWidth, borderRadius: RADII.md, overflow: 'hidden' },
  pickerSearch: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm, gap: SPACING.xs },
  pickerList: { gap: SPACING.xxs },
  pickerRow: { minHeight: 52, borderRadius: RADII.sm, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
    paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  appIcon: { width: 35, height: 35, borderRadius: RADII.xs, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  appImage: { width: '100%', height: '100%' },
  check: { width: 22, height: 22, borderRadius: RADII.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  walletSheet: { gap: SPACING.md, paddingBottom: SPACING.lg },
  automaticWallet: { minHeight: 60, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  walletGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: SPACING.md },
  walletTile: { padding: SPACING.sm, gap: SPACING.sm, borderRadius: RADII.md, borderWidth: 1 },
  walletTileDetails: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs },
});
