import { openScreen } from '@/utils/openScreen';
import React, { useCallback, useState } from 'react';
import { AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type Href, useFocusEffect } from 'expo-router';
import { AudioLines, BookOpen, Check, ChevronRight, LayoutGrid, Mic, MicOff, Sparkles, type LucideIcon } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { AccentSwitch, BottomSheet, Card, Divider } from '@/components/ui';
import { VoiceAccessNotice } from '@/components/voice/VoiceAccessNotice';
import { useOpenVoice, useSetVoicePreview } from '@/components/voice/VoiceDock';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';
import { useVoicePreferences } from '@/voice/preferences';
import { downloadOfflineEnglishModel, getCapabilities, requestPermission, speak, stopSpeaking } from '@/voice/speech';
import { clearWakeCheck, startWakeCheck, useWakeCheck } from '@/voice/wakeCheck';

type Capabilities = Awaited<ReturnType<typeof getCapabilities>>;
type Choice = { id?: string; name: string };
type Sheet = { title: string; options: Choice[]; selected?: string; choose: (id?: string) => void };
const native = Platform.OS === 'ios' || Platform.OS === 'android';
const unavailable: Capabilities = {
  permission: false, available: false, voices: [], reason: 'Couldn’t check this device. Typed commands still work.',
  locale: null, canDownloadEnUs: false,
};

function WakeCheckRow() {
  const { stage, text } = useWakeCheck();
  const running = stage === 'waiting' || stage === 'heard' || stage === 'matched';
  const heard = text ? ' Heard “' + text + '”.' : '';
  const subtitle = stage === 'idle' ? 'See what this device hears when you try the wake phrase.'
    : stage === 'waiting' ? 'Say “Hey Pochette” and pause.'
      : stage === 'heard' ? 'Waiting for a wake phrase match.' + heard
        : stage === 'matched' ? 'Phrase matched. Opening Voice.'
          : stage === 'opened' ? 'The Voice panel opened.' + heard
            : stage === 'not-opened' ? 'The phrase matched, but the Voice panel did not open.' + heard
              : text ? 'The recognizer returned speech, but there was no wake phrase match.' + heard
                : 'No speech result arrived during this test.';
  return <Row title={running ? 'Stop wake phrase test' : 'Test wake phrase'} subtitle={subtitle}
    onPress={running ? clearWakeCheck : startWakeCheck} />;
}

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
      {onToggle && (
        <AccentSwitch
          accessibilityLabel={title}
          accessibilityHint={subtitle}
          value={Boolean(value)}
          onValueChange={onToggle}
        />
      )}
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
  const openVoice = useOpenVoice();
  const { colors } = useTheme();
  const { ready, preferences: prefs, update, entries, clearHistory } = profile;
  const accounts = useFinanceStore(state => state.accounts);
  const [device, setDevice] = useState<Capabilities>();
  const [sheet, setSheet] = useState<Sheet>();
  const [history, setHistory] = useState(false);
  const [permissionHint, setPermissionHint] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [modelHint, setModelHint] = useState('');
  const [downloadingModel, setDownloadingModel] = useState(false);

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
        clearWakeCheck();
        setHistory(false);
        setSheet(undefined);
      }
    });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', clearWakeCheck) : undefined;
    return () => {
      focused = false;
      clearWakeCheck();
      sub.remove();
      blur?.remove();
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

  async function installUsEnglish() {
    if (downloadingModel) return;
    setDownloadingModel(true);
    setModelHint('Installing US English offline speech model…');
    try {
      const outcome = await downloadOfflineEnglishModel();
      if (outcome === 'downloaded') setModelHint('US English offline model installed.');
      else if (outcome === 'scheduled') setModelHint('Download scheduled. Android will finish installing it in the background.');
      else if (outcome === 'opened') setModelHint('Follow the system prompt to install US English.');
      else setModelHint('Open Android Settings → System → Languages → Speech to install English (US).');
      setDevice(await getCapabilities().catch(() => unavailable));
    } finally {
      setDownloadingModel(false);
    }
  }

  const active = accounts.filter(a => !a.deletedAt && !a.isArchived);
  const wallets = [{ name: 'Ask when needed' }, ...active.map(a => ({ id: a.id, name: a.name + ' · ' + a.currencyCode }))];
  const currencies = [{ name: 'Use account currency' }, ...Array.from(new Set(active.map(a => a.currencyCode)), id => ({ id, name: id }))];
  const setPreviewingInDock = useSetVoicePreview();
  const [previewing, setPreviewing] = useState(false);
  function updatePreview(playing: boolean) {
    setPreviewingInDock(playing);
    setPreviewing(playing);
  }
  const [previewError, setPreviewError] = useState(false);
  useFocusEffect(useCallback(() => () => {
    stopSpeaking();
    setPreviewingInDock(false);
    setPreviewing(false);
    setPreviewError(false);
  }, [setPreviewingInDock]));

  async function previewVoice() {
    if (previewing) {
      stopSpeaking();
      updatePreview(false);
      return;
    }
    setPreviewError(false);
    updatePreview(true);
    try {
      await speak('Hi, I am Pochette. Tell me what you spent, and I can help you record it.', prefs.voiceId, prefs.speed, () => updatePreview(false));
    } catch {
      updatePreview(false);
      setPreviewError(true);
    }
  }

  const voices = [{ name: 'Automatic' }, ...(device?.voices ?? [])];
  const speeds = [0.75, 0.9, 0.95, 1, 1.1, 1.25, 1.5].map(rate => ({ name: rate + '×', id: String(rate) }));
  const status = !device ? 'Checking offline speech…' : !device.available ? 'Typed commands only'
    : !device.permission ? 'Microphone access needed' : device.reason ? 'Offline speech check' : 'Offline speech ready';
  const engineSubtitle = device?.reason ?? (device?.available
    ? `On-device recognition · ${device.locale ?? 'English'}`
    : undefined);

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
              <Row icon={device?.available ? Mic : MicOff} title={status} subtitle={engineSubtitle} />
              {device?.canDownloadEnUs && (
                <>
                  <Divider />
                  <Row
                    title={downloadingModel ? 'Installing US English model…' : 'Install US English model'}
                    subtitle={modelHint || `Currently using ${device.locale ?? 'system English'}. Try US English if your current model often mishears amounts or wallet names.`}
                    onPress={installUsEnglish}
                  />
                </>
              )}
              <Pressable accessibilityRole="button" onPress={() => openVoice({ listen: prefs.autoListen })}
                style={({ pressed }) => [styles.action, { backgroundColor: colors.accent }, pressed && styles.pressed]}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.onAccent }]}>Open Quick Voice</Text>
              </Pressable>
            </>}
          </Card>
          {prefs.enabled && prefs.wakePhrase && device?.available && device.permission && (
            <Group title="Wake phrase"><WakeCheckRow /></Group>
          )}
          <Group title="Getting started">
            <Row icon={BookOpen} title="How to use" subtitle="Get better recognition, browse commands, and try examples."
              onPress={() => openScreen('/settings/voice-guide' as Href)} />
            <Row icon={Mic} title="Voice practice" subtitle="Try three short lessons using sample data."
              onPress={() => openScreen('/settings/voice-practice')} />
            <Row icon={Sparkles} title="Assistant Integrations" subtitle="Siri, Gemini, and shortcuts."
              onPress={() => openScreen('/settings/assistant-integrations' as Href)} />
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
              {(device?.available || prefs.wakePhrase) && <Row title="“Hey Pochette”"
                subtitle="While Pochette is open and unlocked, say it once and wait for Listening. Answer directly after each reply. Say “Close Voice” to end the conversation. Speech stays on this device."
                value={prefs.wakePhrase} onToggle={async wakePhrase => {
                  if (!wakePhrase || device?.permission || await requestPermission().catch(() => false)) {
                    if (!wakePhrase) clearWakeCheck();
                    update({ wakePhrase });
                    if (wakePhrase && !device?.permission) setDevice(await getCapabilities().catch(() => unavailable));
                  } else setPermissionHint('Allow the microphone in device settings to use “Hey Pochette.”');
                }} />}
              {prefs.wakePhrase && device?.available && <Row title="Wake on just Hey"
                subtitle="A standalone Hey opens Voice while Pochette is open and unlocked. Nearby conversations may trigger it."
                value={prefs.wakeOnHey} onToggle={wakeOnHey => update({ wakeOnHey })} />}
              <Row title="Haptic feedback" value={prefs.haptics} onToggle={haptics => update({ haptics })} />
              {!!device?.voices.length && <Row title="Spoken responses" subtitle="Reads replies aloud, including amounts when visible."
                value={prefs.spoken} onToggle={spoken => update({ spoken })} />}
              {!!device?.voices.length && picker('Offline voice', voices, prefs.voiceId, voiceId => update({ voiceId }))}
              {!!device?.voices.length && picker('Speech speed', speeds, String(prefs.speed), rate => update({ speed: Number(rate) }))}
              {!!device?.voices.length && <Row icon={AudioLines} title={previewing ? 'Stop preview' : 'Preview voice'}
                subtitle={previewError ? 'Could not play this voice. Try another installed voice.' : 'Hear a sample with your current voice and speed.'}
                onPress={() => void previewVoice()} />}
              {device && (!device.available || !device.voices.length) && <Row title="English speech resources"
                subtitle={Platform.OS === 'android'
                  ? 'Android 13 or later needs an on-device speech service. Check offline speech languages and install an English voice in text-to-speech settings.'
                  : 'Enable English dictation in Keyboard settings. For spoken responses, download an English voice in Accessibility.'} />}
            </Group>
          )}
          {prefs.enabled && !hidden && (
            <Group title="Account defaults">
              {!!active.length && picker('Expense account', wallets, prefs.expenseAccount, expenseAccount => update({ expenseAccount }))}
              {!!active.length && picker('Income account', wallets, prefs.incomeAccount, incomeAccount => update({ incomeAccount }))}
              {!!active.length && picker('Currency', currencies, prefs.currency, currency => update({ currency }))}
              <Row title="Confirm before saving" value={!prefs.autoSave} onToggle={confirm => update({ autoSave: !confirm })}
                subtitle="Turn off to save eligible expenses and income from a manual command. Hands-free follow-ups and transfers still require review." />
            </Group>
          )}
          <Group title="Privacy">
            <Row title="Keep command history" value={prefs.history} onToggle={history => update({ history })}
              subtitle="Keep the last five commands on this device. Turning this off clears them. Audio isn’t saved. Saved entries use your usual sync settings." />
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
            <Row title="Delete all commands" subtitle="This only clears local command history. Your transactions stay intact."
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
