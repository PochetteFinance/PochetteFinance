import React, { useRef } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { router, type Href } from 'expo-router';
import {
  ArrowUp, ArrowUpRight, BookOpen, Check, ChevronRight, CircleAlert, Pencil, Settings2, X,
} from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import { Card } from '@/components/ui';
import { VoiceOrb } from '@/components/voice/VoiceOrb';
import { VoiceAccessNotice } from '@/components/voice/VoiceAccessNotice';
import { useQuickVoice } from '@/components/voice/useQuickVoice';
import { safeGoBack } from '@/hooks/useResponsive';
import { RADII, TYPOGRAPHY, getElevation, useTheme } from '@/theme';
import { useVoicePreferences } from '@/voice/preferences';

const examples = ['How much did I spend this month?', 'Add a fuel expense', 'What bills are coming up?'];
const pressed = ({ pressed }: { pressed: boolean }) => ({ opacity: pressed ? 0.62 : 1 });

function Action({ label, onPress, secondary = false }: {
  label: string; onPress: () => void; secondary?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={state => [styles.action, {
        backgroundColor: secondary ? colors.surface : colors.accent,
        borderColor: secondary ? colors.borderStrong : colors.accent,
      }, pressed(state)]}
    >
      <Text style={[TYPOGRAPHY.headline, { color: secondary ? colors.textPrimary : colors.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

export default function QuickVoiceScreen() {
  const profile = useVoicePreferences();
  return <Assistant key={profile.scope} profile={profile} />;
}

function Assistant({ profile }: { profile: ReturnType<typeof useVoicePreferences> }) {
  const voice = useQuickVoice(profile);
  const { colors, reducedMotion, isDark } = useTheme();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const { reply, phase } = voice;
  const listening = phase === 'listening';
  const speaking = phase === 'speaking';
  const processing = phase === 'processing';
  const starting = phase === 'starting';
  const recording = starting || listening || phase === 'finishing';
  const drafting = !!voice.input.trim();
  const blocked = processing || recording;
  const showReply = !!reply && !blocked;
  const pending = reply?.kind === 'confirm' || reply?.kind === 'question';
  const typedOnly = !!voice.unavailable;
  const enter = reducedMotion ? undefined : FadeInDown.duration(185);
  const tone = reply?.kind === 'error' ? colors.expense : colors.accent;
  const settings = () => router.push('/settings/voice' as Href);
  const guide = () => router.push('/settings/voice-guide' as Href);
  const status = {
    idle: typedOnly ? 'Type a command' : 'Tap to speak',
    starting: 'Preparing microphone…',
    listening: 'Listening…',
    finishing: 'Finishing…',
    speaking: 'Reading aloud',
    processing: 'Working…',
  }[phase];
  const micLabel = speaking ? 'Stop reading aloud' : listening ? 'Finish listening'
    : recording ? 'Stop' : typedOnly ? 'Type a command' : 'Start listening';

  function fill(text: string) {
    voice.edit(text);
    input.current?.focus();
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.frame}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close Voice" onPress={() => safeGoBack()}
            style={state => [styles.icon, pressed(state)]}>
            <X size={23} color={colors.textPrimary} />
          </Pressable>
          <Text style={[styles.brand, { color: colors.textPrimary }]} numberOfLines={1}>Pochette Voice</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Voice settings" onPress={settings}
            style={state => [styles.icon, pressed(state)]}>
            <Settings2 size={22} color={colors.textPrimary} />
          </Pressable>
        </View>
        {!voice.ready ? (
          <VoiceAccessNotice scope={profile.scope} />
        ) : !voice.enabled ? (
          <View style={styles.content}>
            <Text style={[TYPOGRAPHY.title1, styles.center, { color: colors.textPrimary }]}>Pochette Voice is off</Text>
            <View style={styles.actions}>
              <Action label="Open Voice settings" onPress={settings} />
            </View>
          </View>
        ) : (
          <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={styles.content}
            >
              <View>
                <VoiceOrb
                  listening={listening} speaking={speaking} busy={processing || starting || phase === 'finishing'}
                  disabled={processing} typedOnly={typedOnly} level={voice.level} label={micLabel}
                  onPress={() => typedOnly && phase === 'idle' ? input.current?.focus() : voice.micPress()}
                />
                <Text accessibilityLiveRegion="polite" style={[
                  showReply ? TYPOGRAPHY.callout : TYPOGRAPHY.title1, styles.center,
                  { color: showReply ? colors.textSecondary : colors.textPrimary },
                ]}>{status}</Text>
                {recording || speaking ? (
                  <Pressable accessibilityRole="button" onPress={recording ? voice.reset : voice.interrupt}
                    style={state => [styles.link, pressed(state)]}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>{recording ? 'Cancel' : 'Stop reading'}</Text>
                  </Pressable>
                ) : !reply && !processing && !typedOnly && !voice.notice ? (
                  <Text style={[TYPOGRAPHY.callout, styles.subtitle, { color: colors.textSecondary }]}>
                    Speech and commands stay on this device.
                  </Text>
                ) : null}
              </View>
              {!!(voice.notice || voice.unavailable) && (
                <Pressable accessibilityRole="button" accessibilityHint="Open Voice settings" onPress={settings}
                  style={state => [styles.notice, pressed(state)]}>
                  <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.callout, styles.screen, { color: colors.textSecondary }]}>
                    {voice.notice || voice.unavailable}
                  </Text>
                  <ChevronRight size={16} color={colors.textTertiary} />
                </Pressable>
              )}
              {showReply && (
                <Animated.View entering={enter} key={reply.kind}>
                  <Card style={styles.reply}>
                    {!!voice.lastCommand && (
                      <Pressable accessibilityRole="button" accessibilityHint="Edit command"
                        onPress={() => fill(voice.lastCommand)} style={state => [styles.command, pressed(state)]}>
                        <Text numberOfLines={3} style={[TYPOGRAPHY.body, styles.screen, { color: colors.textSecondary }]}>
                          {voice.lastCommand}
                        </Text>
                        <Pencil size={15} color={colors.textSecondary} />
                      </Pressable>
                    )}
                    <View accessibilityLiveRegion="polite" accessible style={styles.response}>
                      {reply.kind === 'success' && (
                        <Animated.View entering={reducedMotion ? undefined : ZoomIn.duration(190)}
                          style={[styles.resultMark, { backgroundColor: colors.accentSoft }]}>
                          <Check size={21} color={colors.accent} strokeWidth={2.6} />
                        </Animated.View>
                      )}
                      {reply.kind === 'error' && <CircleAlert color={colors.expense} size={23} />}
                      {!!reply.title && <Text style={[TYPOGRAPHY.title2, { color: tone }]}>{reply.title}</Text>}
                      <Text selectable style={[reply.title ? TYPOGRAPHY.bodyMedium : TYPOGRAPHY.title1, { color: colors.textPrimary }]}>
                        {reply.message}
                      </Text>
                    </View>
                    {reply.details?.map((detail, index) => reply.kind === 'question' ? (
                      <Pressable accessibilityRole="button" key={index} onPress={() => voice.submit(detail)}
                        style={state => [styles.row, { borderColor: colors.border }, pressed(state)]}>
                        <Text style={[TYPOGRAPHY.bodyMedium, styles.screen, { color: colors.textPrimary }]}>{detail}</Text>
                        <ChevronRight size={17} color={colors.textSecondary} />
                      </Pressable>
                    ) : (
                      <Text selectable key={index} style={[TYPOGRAPHY.amountMd, { color: colors.textSecondary }]}>{detail}</Text>
                    ))}
                    {(pending || reply.canUndo) && (
                      <View style={styles.actions}>
                        {pending && <Action label="Cancel" onPress={voice.reset} secondary />}
                        {reply.kind === 'confirm' && !drafting && <Action label="Confirm" onPress={voice.confirm} />}
                        {reply.canUndo && <Action label="Undo" onPress={voice.undo} secondary />}
                      </View>
                    )}
                  </Card>
                </Animated.View>
              )}
              {!reply && !blocked && !drafting && (
                <Animated.View entering={enter}>
                  {examples.map(example => (
                    <Pressable key={example} accessibilityRole="button" accessibilityHint="Fill in this command"
                      onPress={() => fill(example)} style={state => [styles.row, { borderColor: colors.border }, pressed(state)]}>
                      <Text style={[TYPOGRAPHY.bodyMedium, styles.screen, { color: colors.textPrimary }]}>{example}</Text>
                      <ArrowUpRight size={17} color={colors.textTertiary} />
                    </Pressable>
                  ))}
                </Animated.View>
              )}
            </ScrollView>
            <View style={styles.footer}>
              <View style={[styles.composer, getElevation(1, isDark), {
                backgroundColor: colors.surfaceElevated, borderColor: listening ? colors.accent : colors.border,
              }]}>
                <TextInput
                  ref={input}
                  accessibilityLabel="Voice command"
                  editable={!blocked}
                  placeholder={recording ? 'Listening…' : pending ? 'Reply or correct a detail' : 'Type a command'}
                  placeholderTextColor={colors.textTertiary}
                  value={voice.input}
                  onChangeText={voice.edit}
                  onFocus={() => { if (speaking) voice.interrupt(); }}
                  multiline
                  maxLength={500}
                  autoCorrect={false}
                  spellCheck={false}
                  returnKeyType="send"
                  submitBehavior="submit"
                  onSubmitEditing={() => { if (!blocked) voice.submit(voice.input); }}
                  selectionColor={colors.accent}
                  style={[styles.field, { color: colors.textPrimary }]}
                />
                <Pressable
                  accessibilityLabel="Send command" accessibilityRole="button" disabled={blocked || !drafting}
                  onPress={() => voice.submit(voice.input)}
                  style={state => [styles.send, { backgroundColor: blocked || !drafting ? colors.accentSoft : colors.accent }, pressed(state)]}
                >
                  <ArrowUp size={21} color={blocked || !drafting ? colors.accent : colors.onAccent} />
                </Pressable>
              </View>
              <Pressable onPress={guide} accessibilityRole="button" style={state => [styles.link, pressed(state)]}>
                <BookOpen size={15} color={colors.textSecondary} />
                <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>Voice command guide</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  frame: { flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, minHeight: 56 },
  brand: { flexShrink: 1, fontFamily: 'MontserratExtraBold', fontSize: 18, letterSpacing: -0.6 },
  icon: { width: 46, height: 46, justifyContent: 'center', alignItems: 'center' },
  content: { flexGrow: 1, padding: 22, gap: 24, justifyContent: 'center' },
  center: { textAlign: 'center' },
  subtitle: { textAlign: 'center', marginTop: 7 },
  notice: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 10 },
  link: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, minHeight: 46 },
  row: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, minHeight: 49, alignItems: 'center', gap: 12, paddingVertical: 9 },
  reply: { gap: 12, paddingHorizontal: 18 },
  command: { flexDirection: 'row', minHeight: 40, alignItems: 'center', gap: 12 },
  response: { gap: 9 },
  resultMark: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  action: { flexGrow: 1, minHeight: 47, paddingHorizontal: 16, paddingVertical: 9, justifyContent: 'center', alignItems: 'center', borderRadius: RADII.pill, borderWidth: 1 },
  footer: { paddingHorizontal: 19, paddingTop: 10 },
  composer: { flexDirection: 'row', borderWidth: 1, borderRadius: RADII.xl, alignItems: 'center', padding: 6, paddingLeft: 17, gap: 8 },
  field: { flex: 1, minHeight: 42, maxHeight: 112, paddingVertical: 10, fontSize: 16, lineHeight: 22 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
