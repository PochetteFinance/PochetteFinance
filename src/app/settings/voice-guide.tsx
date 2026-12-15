import { openScreen } from '@/utils/openScreen';
import React, { useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { type Href } from 'expo-router';
import { BookOpen, ChevronDown, ChevronRight, Mic, Search, X } from 'lucide-react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { Text, TextInput } from '@/components/Typography';
import { Card, Divider } from '@/components/ui';
import { VoiceAccessNotice } from '@/components/voice/VoiceAccessNotice';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';
import { registry } from '@/voice/engine';
import { setVoiceExample, useVoicePreferences } from '@/voice/preferences';

const everydayExamples = [
  ['Quick coffee', 'Coffee five dollars'],
  ['Log an expense', 'Lunch was fifteen from Cash'],
  ['Check a balance', 'How much money is in Cash?'],
  ['See upcoming bills', 'Any subscriptions renewing soon?'],
  ['Open a page', 'Pull up my budgets'],
] as const;

const speakingTips = [
  ['Wait for Listening', 'Say "Hey Pochette" with the app open and unlocked, or tap the mic. Wait for Listening before speaking. You can answer follow-up questions without saying the wake phrase again.'],
  ['Speak in a normal voice', 'Keep the phone near you with the microphone clear. If music, a fan, or other voices are louder than you, move closer or tap the mic to skip the wake phrase.'],
  ['Say one transaction at a time', 'Try "I spent twelve dollars on lunch from Cash." Say the currency out loud and use the wallet or category name shown in Pochette. If a name keeps getting misheard, leave it out and choose from the options when Pochette asks.'],
  ['Check what Pochette heard', 'Review the amount, currency, and wallet before confirming. Say "Make that fifteen dollars" to correct a draft, or use the keyboard to edit the command.'],
] as const;

const troubleshooting = [
  ['Why does Voice need the microphone?', 'The microphone lets this device transcribe your speech while Voice is open. Allow it in Voice settings, or type commands without granting access. Pochette doesn’t save the audio.'],
  ['How do I use Voice offline?', Platform.OS === 'android'
    ? 'Use Android 13 or later with an on-device recognition service. In your device settings, search for offline speech recognition and download English if offered. Some phones lack this service. Voice stays in typed mode if offline speech isn’t available.'
    : Platform.OS === 'ios'
      ? 'Enable Dictation in Settings › General › Keyboard and add English. Give the device time to download the language. If your iPhone doesn’t support on-device speech, you can still type.'
      : 'Use typed commands here. On-device speech requires the Pochette app on a supported Android phone or iPhone.'],
  ['Why can’t I hear responses?', 'Check your media volume and turn on Spoken responses in Voice settings. You need an installed English voice. Hiding balances also silences replies and prevents financial commands.'],
  ['How do I keep talking?', 'Say “Hey Pochette” once with the app open and unlocked, or tap the mic. Wait for Listening, then speak. Answer follow-ups directly. After a pause, say “Hey Pochette” to resume or tap the mic. Say “Close Voice” to finish.'],
  ['What if my phone mishears the name?', 'Use Test wake phrase in Voice settings to see what your phone hears. If it misses the name, try saying “Hey” twice, about a second apart. Wait for the panel to open before giving the command.'],
  ['Can I wake Voice with just Hey?', 'In Voice settings, enable the wake phrase and turn on Wake on just Hey. Say Hey on its own, wait for Listening, then give your command. Nearby conversations can also open Voice with this setting.'],
  ['How can I correct a command?', 'While reviewing an expense, say “Make that fifteen dollars”, “Charge it to Cash”, “Put it under groceries”, or “That was yesterday”. Check the updated preview. Say “Start over” to discard it, or “Undo” after saving when offered.'],
  ['How do I confirm by voice?', 'Review the amount, account and date, then say “Confirm expense,” “Confirm income,” or “Confirm transfer” when the preview asks for it. Say “Cancel” to discard the draft. Deletions still require the Confirm button.'],
  ...(Platform.OS === 'web' ? [] : [['How do I add the widget?', Platform.OS === 'ios'
    ? 'Touch and hold the Home Screen. Choose Edit, then Add Widget. Search for Pochette, choose Quick Voice and select a size. Tap it to open Voice and unlock Pochette if needed.'
    : 'Touch and hold the Home screen, then choose Widgets. Find Pochette Quick Voice and drag it onto the screen. Tap it to open Voice and unlock Pochette if needed.']]),
];

function Fold({ title, children, forceOpen = false }: { title: string; children: React.ReactNode; forceOpen?: boolean }) {
  const { colors, reducedMotion } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const open = forceOpen || expanded;
  const Chevron = open ? ChevronDown : ChevronRight;
  const label = <Text style={[styles.flex, TYPOGRAPHY.headline, { color: colors.textPrimary }]}>{title}</Text>;
  return (
    <View>
      {forceOpen ? <View style={styles.row}>{label}</View> : (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          {label}
          <Chevron size={18} color={colors.textSecondary} />
        </Pressable>
      )}
      {open && <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(150)} style={styles.fold}>
        {children}
      </Animated.View>}
    </View>
  );
}

const active = (item: { isArchived: boolean; deletedAt: string | null }) => !item.isArchived && !item.deletedAt;

function useExamples() {
  const hidden = useFinanceStore(state => state.settings.hideBalances);
  const wallet = useFinanceStore(state => state.accounts.find(active));
  const category = useFinanceStore(state => state.categories.find(c => active(c) && c.kind === 'expense'));
  const car = useFinanceStore(state => state.vehicles.find(active));
  const goal = useFinanceStore(state => state.savingsGoals.find(g => active(g) && !g.isCompleted));
  const personalized: Record<string, string | undefined> = {};
  if (!hidden) {
    if (wallet && category) personalized.expense = 'I spent 20 ' + wallet.currencyCode + ' on ' + category.name + ' from ' + wallet.name;
    if (car) personalized['vehicle.expense'] = 'I spent 50 ' + car.currencyCode + ' on fuel for my ' + car.name;
    if (goal) personalized.goal = 'Add 10 ' + goal.currencyCode + ' to my ' + goal.name + ' savings';
  }
  return personalized;
}

export default function VoiceGuide() {
  const voice = useVoicePreferences();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
      <ResponsiveHeader title="How to use Pochette Voice" backFallback="/settings/voice" maxWidth={680} />
      {voice.ready ? <Guide key={voice.scope} profile={voice} /> : <VoiceAccessNotice scope={voice.scope} />}
    </SafeAreaView>
  );
}

function Guide({ profile }: { profile: ReturnType<typeof useVoicePreferences> }) {
  const { colors } = useTheme();
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const custom = useExamples();
  const entries = registry.map(action => {
    const local = custom[action.id];
    const examples = local ? [local, ...action.examples] : action.examples;
    return { ...action, examples };
  }).filter(action => [action.category, action.description, ...action.examples, ...action.required, ...(action.optional ?? [])]
    .some(part => part.toLowerCase().includes(term)));
  const categories = Array.from(new Set(entries.map(entry => entry.category)));
  const tips = speakingTips.filter(parts => parts.join(' ').toLowerCase().includes(term));
  const help = troubleshooting.filter(parts => parts.join(' ').toLowerCase().includes(term));
  const settings = () => openScreen('/settings/voice' as Href);
  const enabled = profile.preferences.enabled;

  function tryExample(example: string) {
    if (!profile.authorized()) return;
    Keyboard.dismiss();
    if (!enabled) return settings();
    setVoiceExample(example);
    openScreen('/voice?mode=example' as Href);
  }

  return (
    <View style={styles.body}>
      <View style={[styles.search, { borderColor: colors.border }]}>
        <Search color={colors.textSecondary} size={19} />
        <TextInput value={search} onChangeText={setSearch} accessibilityLabel="Search voice commands"
          placeholder="Search commands and help" placeholderTextColor={colors.textTertiary}
          autoCorrect={false} autoCapitalize="none" spellCheck={false} returnKeyType="search"
          style={[styles.input, { color: colors.textPrimary }]} />
        {!!search && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10}
          onPress={() => setSearch('')}><X size={19} color={colors.textSecondary} /></Pressable>}
      </View>
      <KeyboardAwareScrollView contentContainerStyle={styles.content} keyboardDismissMode="on-drag">
        {!term && <View style={styles.intro}>
          <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary }]}>Your first command</Text>
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            Enable Pochette Voice in settings. Open Quick Voice and allow the microphone to speak in English, or type instead.
          </Text>
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            Say “Add a lunch expense”, then “Twelve dollars from Cash”. To correct it, say “Make that fifteen”. Check the preview and say “Confirm expense”.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => openScreen('/settings/voice-practice' as Href)}
            style={({ pressed }) => [styles.settings, pressed && styles.pressed]}>
            <BookOpen color={colors.accent} size={18} />
            <Text style={[TYPOGRAPHY.headline, { color: colors.accent }]}>Start quick practice</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={settings} style={({ pressed }) => [styles.settings, pressed && styles.pressed]}>
            <Mic color={colors.accent} size={18} />
            <Text style={[TYPOGRAPHY.headline, { color: colors.accent }]}>Voice settings</Text>
          </Pressable>
        </View>}
        {!!tips.length && <View style={styles.intro}>
          <Text accessibilityRole="header" style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>Get better recognition</Text>
          <Card style={styles.card}>
            {tips.map(([title, body], index) => (
              <React.Fragment key={title}>
                {index > 0 && <Divider />}
                <View style={styles.tip}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{title}</Text>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>{body}</Text>
                </View>
              </React.Fragment>
            ))}
          </Card>
        </View>}
        {!term && <Card style={styles.card}>
          {everydayExamples.map(([label, example], index) => (
            <React.Fragment key={label}>
              {index > 0 && <Divider />}
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{label}</Text>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>{example}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={enabled ? 'Try ' + example : 'Open Voice settings'}
                  onPress={() => tryExample(example)} style={styles.try}>
                  <Text style={[TYPOGRAPHY.headline, { color: colors.accent }]}>{enabled ? 'Try it' : 'Enable'}</Text>
                </Pressable>
              </View>
            </React.Fragment>
          ))}
        </Card>}
        {!!categories.length && <View style={styles.intro}>
          <Text accessibilityRole="header" style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>Commands</Text>
          <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
            {enabled ? 'Try it fills the composer. Changes need your confirmation. Press and hold an example to copy it.'
              : 'Enable Voice in settings to try examples.'}
          </Text>
          <Card style={styles.card}>
            {categories.map((category, index) => (
              <React.Fragment key={category}>
                {index > 0 && <Divider />}
                <Fold title={category} forceOpen={!!term}>
                  {entries.filter(entry => entry.category === category).map(entry => (
                    <View key={entry.id} style={styles.definition}>
                      <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{entry.description}</Text>
                      {!!entry.required.length && <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
                        Needs {entry.required.join(', ')}{entry.confirmation === 'always' ? ' · review required' : ''}
                      </Text>}
                      {entry.examples.map(example => (
                        <View key={example} style={styles.row}>
                          <Text selectable style={[styles.flex, TYPOGRAPHY.body, { color: colors.textSecondary }]}>{example}</Text>
                          <Pressable accessibilityRole="button" accessibilityLabel={enabled ? 'Try ' + example : 'Open Voice settings'}
                            onPress={() => tryExample(example)} style={({ pressed }) => [styles.try, pressed && styles.pressed]}>
                            <Text style={[TYPOGRAPHY.headline, { color: colors.accent }]}>{enabled ? 'Try it' : 'Enable'}</Text>
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  ))}
                </Fold>
              </React.Fragment>
            ))}
          </Card>
        </View>}
        {!!help.length && <View style={styles.intro}>
          <Text accessibilityRole="header" style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>Help & troubleshooting</Text>
          <Card style={styles.card}>
            {help.map(([title, body], index) => (
              <React.Fragment key={title}>
                {index > 0 && <Divider />}
                <Fold title={title} forceOpen={!!term}>
                  <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>{body}</Text>
                </Fold>
              </React.Fragment>
            ))}
          </Card>
        </View>}
        {!tips.length && !help.length && !categories.length && <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
          No matches. Try “expense”, “savings” or “offline”.
        </Text>}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 680 },
  search: { flexDirection: 'row', gap: 12, alignItems: 'center', marginHorizontal: 20, marginVertical: 12, paddingHorizontal: 15, borderWidth: 1, borderRadius: RADII.lg },
  input: { flex: 1, fontSize: 16, minHeight: 46, paddingVertical: 9 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 22 },
  intro: { gap: 10 },
  settings: { flexDirection: 'row', gap: 7, alignItems: 'center', alignSelf: 'flex-start', minHeight: 44 },
  card: { paddingVertical: 4 },
  fold: { gap: 20, paddingBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 4 },
  definition: { gap: 4 },
  tip: { gap: 4, paddingVertical: 12 },
  try: { minHeight: 44, minWidth: 48, justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.6 },
});
