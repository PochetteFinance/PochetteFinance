import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowUp, Check, X } from 'lucide-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { Text, TextInput } from '@/components/Typography';
import { Card } from '@/components/ui';
import { useQuickVoice } from '@/components/voice/useQuickVoice';
import { VoiceAccessNotice } from '@/components/voice/VoiceAccessNotice';
import { safeGoBack } from '@/hooks/useResponsive';
import { RADII, TYPOGRAPHY, useTheme } from '@/theme';
import { useVoicePreferences } from '@/voice/preferences';
import { voiceLessons } from '@/voice/practice';

function LessonButton({ label, onPress, secondary = false }: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [
      styles.action, { backgroundColor: secondary ? colors.accentSoft : colors.accent, opacity: pressed ? 0.65 : 1 },
    ]}>
      <Text style={[TYPOGRAPHY.bodyMedium, { color: secondary ? colors.textPrimary : colors.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

export default function VoicePracticeScreen() {
  const profile = useVoicePreferences();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.frame}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close practice"
            onPress={() => safeGoBack('/(tabs)/more')} style={({ pressed }) => [styles.icon, { opacity: pressed ? 0.6 : 1 }]}>
            <X size={24} color={colors.textPrimary} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Voice practice</Text>
          <View style={styles.icon} />
        </View>
        {profile.ready ? <Course key={profile.scope} profile={profile} /> : <VoiceAccessNotice scope={profile.scope} />}
      </View>
    </SafeAreaView>
  );
}

function Course({ profile }: { profile: ReturnType<typeof useVoicePreferences> }) {
  const [step, setStep] = useState(0);
  const { colors } = useTheme();
  const finished = step === voiceLessons.length;
  return (
    <>
      <View style={styles.progress} accessibilityRole="progressbar"
        accessibilityLabel="Course progress"
        accessibilityValue={{ min: 0, max: voiceLessons.length, now: step }}>
        {voiceLessons.map((lesson, i) => (
          <View key={lesson.id} style={[styles.segment, { backgroundColor: i <= step ? colors.accent : colors.borderStrong }]} />
        ))}
      </View>
      {finished ? (
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          <View style={[styles.mark, { backgroundColor: colors.accentSoft }]}>
            <Check color={colors.accent} size={26} />
          </View>
          <Text accessibilityRole="header" style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>Practice complete</Text>
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            Try the same commands with your own accounts. Tap the mic or open the Quick Voice widget.
          </Text>
          <LessonButton label="Open Pochette Voice" onPress={() => router.replace('/voice?mode=manual')} />
          <LessonButton label="Practice again" secondary onPress={() => setStep(0)} />
        </KeyboardAwareScrollView>
      ) : <Lesson key={step} index={step} profile={profile} onNext={() => setStep(step + 1)} />}
    </>
  );
}

function Lesson({ index, profile, onNext }: {
  index: number;
  profile: ReturnType<typeof useVoicePreferences>;
  onNext: () => void;
}) {
  const lesson = voiceLessons[index];
  const voice = useQuickVoice(profile, false, lesson.id);
  const [typing, setTyping] = useState(false);
  const { colors, reducedMotion } = useTheme();
  const { phase, reply } = voice;
  const recording = phase === 'starting' || phase === 'listening' || phase === 'finishing';
  const blocked = recording || phase === 'processing';
  const question = reply?.kind === 'question';
  const review = reply?.kind === 'confirm';
  const complete = reply?.kind === 'success' || (lesson.id === 'spending' && reply?.kind === 'answer' && reply.message !== 'Canceled.');
  const example = 'followUp' in lesson && (question || (complete && lesson.id === 'spending'))
    ? lesson.followUp : lesson.command;
  const showExample = !review && !blocked && (!complete || (lesson.id === 'spending' && voice.lastCommand !== example));
  return (
    <KeyboardAwareScrollView contentContainerStyle={styles.content} keyboardDismissMode="on-drag">
      <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(165)} style={styles.section}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>Lesson {index + 1} of {voiceLessons.length}</Text>
        <Text accessibilityRole="header" style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>{lesson.title}</Text>
        <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>{lesson.instruction}</Text>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>Your real transactions stay unchanged.</Text>
      </Animated.View>

      {reply && !blocked && (
        <Card style={styles.section}>
          <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
            {reply.title ? reply.title + ' · ' : ''}{reply.message}
          </Text>
          {reply.details?.map((detail, i) => question ? (
            <LessonButton key={i} label={detail} secondary onPress={() => voice.submit(detail)} />
          ) : <Text key={i} style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>{detail}</Text>)}
          {review && (
            <>
              <LessonButton label="Confirm practice expense" onPress={voice.confirm} />
              <LessonButton label="Cancel practice expense" onPress={voice.reset} secondary />
            </>
          )}
          {complete && reply.canUndo && <LessonButton label="Undo practice expense" secondary onPress={voice.undo} />}
        </Card>
      )}

      {showExample && (
        <Card style={styles.section}>
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>
            {question ? 'Try this reply' : complete ? 'Try a follow-up' : 'Start with this example'}
          </Text>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>“{example}”</Text>
          <LessonButton label={question ? 'Send example reply' : 'Try example'} onPress={() => {
            setTyping(false);
            voice.submit(example);
          }} />
        </Card>
      )}

      {!review && (!complete || lesson.id === 'spending') && (
        <View style={styles.section}>
          {phase !== 'processing' && <View style={styles.options}>
            {voice.enabled && !voice.unavailable && <LessonButton label={recording ? 'Finish speaking' : 'Speak instead'}
              secondary onPress={() => { setTyping(false); voice.micPress(); }} />}
            {!recording && <LessonButton label={typing ? 'Hide keyboard' : 'Type instead'}
              secondary onPress={() => setTyping(value => !value)} />}
          </View>}
          {recording && <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.callout, { color: colors.accent }]}>
            {phase === 'listening' ? 'Listening…' : 'Getting the microphone ready…'}
          </Text>}
          {typing && !recording && <View style={[styles.composer, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}>
            <TextInput autoFocus accessibilityLabel="Practice command" editable={!blocked}
              style={[styles.input, { color: colors.textPrimary }]} value={voice.input} onChangeText={voice.edit}
              placeholder={recording ? 'Listening…' : question ? 'Type your answer' : 'Type your own command'}
              placeholderTextColor={colors.textSecondary}
              maxLength={500} returnKeyType="send" onSubmitEditing={() => voice.submit(voice.input)} />
            <Pressable accessibilityRole="button" accessibilityLabel="Send practice command"
              disabled={blocked || !voice.input.trim()} onPress={() => voice.submit(voice.input)} style={styles.icon}>
              <ArrowUp size={22} color={blocked || !voice.input.trim() ? colors.textTertiary : colors.accent} />
            </Pressable>
          </View>}
          {!!(voice.notice || voice.unavailable) &&
            <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
              {voice.notice || voice.unavailable}
            </Text>}
        </View>
      )}
      {complete && !blocked && (
        <LessonButton label={index === voiceLessons.length - 1 ? 'Finish practice' : 'Next lesson'} onPress={onNext} />
      )}
      {!complete && !blocked && <Pressable accessibilityRole="button" onPress={onNext} style={styles.skip}>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>Skip lesson</Text>
      </Pressable>}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  frame: { flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, paddingHorizontal: 10 },
  icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  progress: { flexDirection: 'row', gap: 6, paddingHorizontal: 22, paddingVertical: 10 },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  content: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 32, gap: 16 },
  section: { gap: 10 },
  mark: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skip: { alignSelf: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 14 },
  composer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, borderWidth: 1, borderRadius: RADII.xl },
  input: { flex: 1, paddingHorizontal: 10, paddingVertical: 12, minHeight: 48, fontSize: 16 },
  action: { borderRadius: RADII.pill, minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 9 },
});
