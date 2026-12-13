import React, { useCallback, useState } from 'react';
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href, useFocusEffect } from 'expo-router';
import { AudioLines, BookOpen, Check, ChevronRight, LayoutGrid, Mic, MicOff, type LucideIcon } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet, Card, Divider } from '@/components/ui';
import { VoiceAccessNotice } from '@/components/voice/VoiceAccessNotice';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';
import { useVoicePreferences } from '@/voice/preferences';
import { getCapabilities, requestPermission } from '@/voice/speech';

type Capabilities = Awaited<ReturnType<typeof getCapabilities>>;
type Choice = { id?: string; name: string };
type Sheet = { title: string; options: Choice[]; selected?: string; choose: (id?: string) => void };
const native = Platform.OS === 'ios' || Platform.OS === 'android';
const unavailable: Capabilities = {
  permission: false, available: false, voices: [], reason: 'Couldn’t check this device. Typed commands still work.',
};

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{title}</Text>
      <Card style={styles.rows}>
        {React.Children.toArray(children).map((child, index) => (
          <React.Fragment key={index}>
            {index > 0 && <Divider />}
            {child}
          </React.Fragment>
        ))}
      </Card>
    </View>
  );
}

function Row({ title, subtitle, icon: Icon, value, onToggle, onPress, danger }: {
  title: string; subtitle?: string; icon?: LucideIcon; value?: boolean; onToggle?: (value: boolean) => void;
  onPress?: () => void; danger?: boolean;
}) {
  const { colors } = useTheme();
  const content = (
    <>
      {Icon && <Icon size={20} color={colors.accent} />}
      <View style={styles.copy}>
        <Text style={[TYPOGRAPHY.bodyMedium, { color: danger ? colors.expense : colors.textPrimary }]}>{title}</Text>
        {!!subtitle && <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>{subtitle}</Text>}
      </View>
      {onToggle && <Switch accessibilityLabel={title} accessibilityHint={subtitle} value={value}
        trackColor={{ true: colors.accent }} onValueChange={onToggle} />}
      {onPress && <ChevronRight size={17} color={colors.textTertiary} />}
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {content}
    </Pressable>
  ) : <View style={styles.row}>{content}</View>;
}

export default function VoiceSettings() {
  const profile = useVoicePreferences();
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  return <Settings key={String(profile.scope) + hidden} profile={profile} hidden={hidden} />;
}

function Settings({ profile, hidden }: { profile: ReturnType<typeof useVoicePreferences>; hidden: boolean }) {
  const { colors } = useTheme();
  const { ready, preferences: prefs, update, entries, clearHistory } = profile;
  const accounts = useFinanceStore(state => state.accounts);
  const [device, setDevice] = useState<Capabilities>();
  const [sheet, setSheet] = useState<Sheet>();
  const [history, setHistory] = useState(false);
  const [permissionHint, setPermissionHint] = useState('');
  const [requesting, setRequesting] = useState(false);

  useFocusEffect(useCallback(() => {
    if (!ready) return;
    let focused = true;
    const refresh = async () => {
      const result = await getCapabilities().catch(() => unavailable);
      if (focused) {
        setDevice(result);
        if (result.permission) setPermissionHint('');
      }
    };
    void refresh();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
      else {
        setHistory(false);
        setSheet(undefined);
      }
    });
    return () => {
      focused = false;
      sub.remove();
    };
  }, [ready]));

  async function access() {
    if (requesting) return;
    if (device?.permission || permissionHint) {
      await Linking.openSettings().catch(() => setPermissionHint('Open your device settings and allow microphone access for Pochette.'));
      return;
    }
    setRequesting(true);
    try {
      const granted = await requestPermission().catch(() => false);
      if (!granted) setPermissionHint('Tap to allow the microphone in device settings.');
      setDevice(await getCapabilities().catch(() => unavailable));
    } finally {
      setRequesting(false);
    }
  }

  const active = accounts.filter(a => !a.deletedAt && !a.isArchived);
  const wallets = [{ name: 'Ask when needed' }, ...active.map(a => ({ id: a.id, name: a.name + ' · ' + a.currencyCode }))];
  const currencies = [{ name: 'Use account currency' }, ...Array.from(new Set(active.map(a => a.currencyCode)), id => ({ id, name: id }))];
  const voices = [{ name: 'Automatic' }, ...(device?.voices ?? [])];
  const speeds = [0.75, 0.9, 1, 1.1, 1.25, 1.5].map(rate => ({ name: rate + '×', id: String(rate) }));
  const status = !device ? 'Checking offline speech…' : !device.available ? 'Typed commands only'
    : !device.permission ? 'Microphone access needed' : device.reason ? 'Offline speech check' : 'Offline speech ready';

  function picker(title: string, options: Choice[], selected: string | undefined, choose: Sheet['choose']) {
    const subtitle = options.find(item => item.id === selected)?.name ?? 'Unavailable · choose another';
    return <Row title={title} subtitle={subtitle} onPress={() => setSheet({ title, options, selected, choose })} />;
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ResponsiveHeader title="Pochette Voice" backFallback="/settings" maxWidth={680} />
      {!ready ? <VoiceAccessNotice scope={profile.scope} /> : (
        <ScrollView contentContainerStyle={styles.content}>
          <Card>
            <Row icon={AudioLines} title="Pochette Voice" value={prefs.enabled}
              onToggle={enabled => update({ enabled })} subtitle="Speak or type commands on this device." />
            {prefs.enabled && <>
              <Divider />
              <Row icon={device?.available ? Mic : MicOff} title={status}
                subtitle={device?.reason ?? (device?.available ? 'English · on-device recognition' : undefined)} />
              <Pressable accessibilityRole="button" onPress={() => router.push('/voice' as Href)}
                style={({ pressed }) => [styles.action, { backgroundColor: colors.accent }, pressed && styles.pressed]}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.onAccent }]}>Open Quick Voice</Text>
              </Pressable>
            </>}
          </Card>
          <Group title="Getting started">
            <Row icon={BookOpen} title="How to use" subtitle="Browse commands and try examples."
              onPress={() => router.push('/settings/voice-guide' as Href)} />
            {native && <Row title="Add the widget" icon={LayoutGrid}
              subtitle={Platform.OS === 'android'
                ? 'Touch and hold your Home screen, choose Widgets and find Pochette Quick Voice.'
                : 'Touch and hold your Home Screen. Choose Edit, then Add Widget, and search for Pochette.'} />}
          </Group>
          {prefs.enabled && native && (
            <Group title="Listening & feedback">
              {device?.available && <Row title="Microphone" onPress={access}
                subtitle={requesting ? 'Requesting access…' : device.permission ? 'Allowed · manage in device settings' : permissionHint || 'Tap to allow access'} />}
              {device?.available && <Row title="Listen on open" subtitle="Start listening when Quick Voice opens."
                value={prefs.autoListen} onToggle={autoListen => update({ autoListen })} />}
              <Row title="Haptic feedback" value={prefs.haptics} onToggle={haptics => update({ haptics })} />
              {!!device?.voices.length && <Row title="Spoken responses" subtitle="Reads replies aloud, including amounts when visible."
                value={prefs.spoken} onToggle={spoken => update({ spoken })} />}
              {!!device?.voices.length && prefs.spoken && picker('Offline voice', voices, prefs.voiceId, voiceId => update({ voiceId }))}
              {!!device?.voices.length && prefs.spoken && picker('Speech speed', speeds, String(prefs.speed), rate => update({ speed: Number(rate) }))}
              {device && (!device.available || !device.voices.length) && <Row title="English speech resources"
                subtitle={Platform.OS === 'android'
                  ? 'Android 13 or later needs an on-device speech service. Check offline speech languages and install an English voice in text-to-speech settings.'
                  : 'Enable English dictation in Keyboard settings. For spoken responses, download an English voice in Accessibility.'} />}
            </Group>
          )}
          {prefs.enabled && !hidden && (
            <Group title="Ledger defaults">
              {!!active.length && picker('Expense account', wallets, prefs.expenseAccount, expenseAccount => update({ expenseAccount }))}
              {!!active.length && picker('Income account', wallets, prefs.incomeAccount, incomeAccount => update({ incomeAccount }))}
              {!!active.length && picker('Currency', currencies, prefs.currency, currency => update({ currency }))}
              <Row title="Confirm before saving" value={!prefs.autoSave} onToggle={confirm => update({ autoSave: !confirm })}
                subtitle="Turn off to save clear, eligible expenses and income immediately. Transfers and deletions still need approval." />
            </Group>
          )}
          <Group title="Privacy">
            <Row title="Keep command history" value={prefs.history} onToggle={history => update({ history })}
              subtitle="Keep the last five commands on this device. Turning this off clears them. Audio isn’t saved. Ledger changes use your usual sync settings." />
            {!!entries.length && <Row title={hidden ? 'Clear history' : 'Review or clear history'} onPress={() => setHistory(true)} />}
          </Group>
          <BottomSheet visible={!!sheet} onClose={() => setSheet(undefined)} title={sheet?.title}>
            {sheet?.options.map(({ id, name }) => (
              <Pressable key={id ?? 'default'} accessibilityRole="radio" accessibilityState={{ checked: sheet.selected === id }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => {
                  sheet.choose(id);
                  setSheet(undefined);
                }}>
                <Text style={[TYPOGRAPHY.bodyMedium, styles.screen, { color: colors.textPrimary }]}>{name}</Text>
                {sheet.selected === id && <Check size={20} color={colors.accent} />}
              </Pressable>
            ))}
          </BottomSheet>
          <BottomSheet visible={history} title="Command history" onClose={() => setHistory(false)}>
            <Row title="Delete all commands" subtitle="This only clears local command history. Your ledger stays intact."
              danger onPress={() => { clearHistory(); setHistory(false); }} />
            {!hidden && entries.map((entry, i) => <Row key={i} title={entry} />)}
          </BottomSheet>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { alignSelf: 'center', width: '100%', maxWidth: 680, padding: 20, gap: 25, paddingBottom: 46 },
  group: { gap: 10 },
  rows: { paddingVertical: 5 },
  row: { minHeight: 51, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  copy: { flex: 1, gap: 3 },
  pressed: { opacity: 0.63 },
  action: { alignItems: 'center', padding: 13, marginTop: 5, borderRadius: RADII.pill },
});
