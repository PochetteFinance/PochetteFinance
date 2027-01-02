import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSegments, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ArrowUp, AudioLines, Keyboard as KeyboardIcon, Mic, Pencil, Sparkles, Square, Volume2, VolumeX, X } from 'lucide-react-native';
import { Text, TextInput } from '@/components/Typography';
import { KeyboardClearanceView } from '@/components/KeyboardClearanceView';
import { useKeyboardFrame } from '@/components/KeyboardAwareScrollView';
import { CloudPullGlowOverlay } from '@/components/ui';
import { voiceDockTabClearance } from '@/components/ui/dockGeometry';
import { useFinanceStore } from '@/store/useFinanceStore';
import { getElevation, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { canContinueVoice, FOLLOW_UP_LISTEN_MS, shouldWaitForWake } from '@/voice/conversation';
import { useVoicePreferences } from '@/voice/preferences';
import { reportWakePanelOpened } from '@/voice/wakeCheck';
import { useVoiceSession } from './useQuickVoice';
import { useWakePhrase } from './useWakePhrase';
import type { Reply } from '@/voice/engine';

const VOICE_DOCK_POS_STORAGE_KEY = 'pochette_voice_dock_edge_pos_v1';
const EDGE_SNAP_SPRING = { damping: 24, stiffness: 280, mass: 0.85 };

type VoiceRequest = { listen: boolean };
const OpenVoice = createContext((_options?: VoiceRequest) => openScreen('/voice'));
export const useOpenVoice = () => useContext(OpenVoice);
const VoicePreview = createContext((_playing: boolean) => {});
export const useSetVoicePreview = () => useContext(VoicePreview);
const mobile = Platform.OS === 'ios' || Platform.OS === 'android';
const USES_NATIVE_IOS_TAB_BAR =
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;
const micSize = 48;
const dockWaveAmplitudes = [0.35, 0.78, 1, 0.68, 0.32];

function DockWaveBar({ level, amplitude, color }: {
  level: SharedValue<number>;
  amplitude: number;
  color: string;
}) {
  const motion = useAnimatedStyle(() => ({
    transform: [{ scaleY: withTiming(0.2 + amplitude * (0.18 + 0.62 * level.get()), { duration: 90 }) }],
  }));
  return <Animated.View style={[styles.waveBar, { backgroundColor: color }, motion]} />;
}

function DockLevelBars({ level, color }: { level: SharedValue<number>; color: string }) {
  return (
    <View style={styles.waveRow} pointerEvents="none">
      {dockWaveAmplitudes.map((amplitude, i) => (
        <DockWaveBar key={i} level={level} amplitude={amplitude} color={color} />
      ))}
    </View>
  );
}

export function VoiceDockProvider({ children }: { children: ReactNode }) {
  const profile = useVoicePreferences();
  const [segment, subpage]: readonly string[] = useSegments();
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const blocked = previewPlaying || segment === 'voice' || segment === 'assistant' || segment === 'assistant-action' || segment === 'onboarding' ||
    segment === 'reset-password' || segment === 'auth' || (segment === 'settings' && subpage === 'voice-practice') ||
    (segment === 'transaction' && subpage === 'new');
  const [request, setRequest] = useState<(VoiceRequest & { scope: string | null })>();
  const show = mobile && profile.ready && profile.preferences.enabled;
  const open = useCallback((options?: VoiceRequest) => {
    if (show) setRequest({ listen: options?.listen ?? true, scope: profile.scope });
    else openScreen('/voice');
  }, [profile.scope, show]);
  const consume = useCallback(() => setRequest(undefined), []);
  useEffect(() => {
    if (show || !request) return;
    const frame = requestAnimationFrame(consume);
    return () => cancelAnimationFrame(frame);
  }, [consume, request, show]);

  return (
    <OpenVoice.Provider value={open}>
      <VoicePreview.Provider value={setPreviewPlaying}>{children}</VoicePreview.Provider>
      {show ? <VoiceDock key={profile.scope} profile={profile} available={!blocked} tab={segment === '(tabs)'}
        showLauncher={!(segment === 'settings' && subpage === 'voice')}
        request={request?.scope === profile.scope ? request : undefined} consume={consume} />
        : <CloudPullGlowOverlay />}
    </OpenVoice.Provider>
  );
}

function VoiceDock({ profile, available, tab, showLauncher, request, consume }: {
  profile: ReturnType<typeof useVoicePreferences>;
  available: boolean;
  tab: boolean;
  showLauncher: boolean;
  request?: VoiceRequest;
  consume: () => void;
}) {
  const { colors, isDark, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [handledReply, setHandledReply] = useState<Reply>();
  const keyboard = Boolean(useKeyboardFrame());
  const [reviewVoiceWrites, setReviewVoiceWrites] = useState(false);
  const [activation, setActivation] = useState<{ command: string; prompt: boolean }>();
  const active = available && open;
  const morph = useSharedValue(0);
  const panelWidth = useSharedValue(Math.min(Math.max(micSize, windowWidth - insets.left - insets.right - 28), 390));
  const panelHeight = useSharedValue(64);
  const dockedEdge = useSharedValue<'left' | 'right'>('right');
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const dragScale = useSharedValue(1);
  const maxUpwardTravel = useSharedValue(Math.max(0, windowHeight - insets.top - insets.bottom - 160));
  useEffect(() => {
    const goal = active ? 1 : 0;
    morph.set(reducedMotion ? goal : withSpring(goal, {
      duration: active ? 720 : 510,
      dampingRatio: active ? 0.98 : 1,
    }));
  }, [active, morph, reducedMotion]);

  const persistDockPos = useCallback((edge: 'left' | 'right', yOffset: number) => {
    void AsyncStorage.setItem(VOICE_DOCK_POS_STORAGE_KEY, JSON.stringify({ edge, yOffset })).catch(() => {});
  }, []);

  const triggerDragHaptic = useCallback((kind: 'start' | 'snap') => {
    if (kind === 'start') haptics.medium();
    else haptics.light();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(VOICE_DOCK_POS_STORAGE_KEY)
      .then((raw) => {
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw) as { edge?: unknown; yOffset?: unknown };
        const edge: 'left' | 'right' = parsed.edge === 'left' ? 'left' : 'right';
        const minX = -Math.max(0, panelWidth.get() - micSize);
        const y = typeof parsed.yOffset === 'number' && Number.isFinite(parsed.yOffset)
          ? Math.max(-maxUpwardTravel.get(), Math.min(0, parsed.yOffset))
          : 0;
        dockedEdge.set(edge);
        dragX.set(edge === 'left' ? minX : 0);
        dragY.set(y);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dockedEdge, dragX, dragY, maxUpwardTravel, panelWidth]);

  const lift = useDerivedValue(() => interpolate(morph.get(), [0, 0.38, 0.72, 1], [0, -10, -5, 0], 'clamp'));
  const surfaceMotion = useAnimatedStyle(() => {
    const progress = Math.max(0, Math.min(1, morph.get()));
    const height = micSize + (panelHeight.get() - micSize) * progress;
    // Let the mic lift as a rounded bubble before it stretches into the panel.
    const width = micSize + (panelWidth.get() - micSize) * progress ** 1.8;
    const tx = dragX.get() * (1 - progress);
    const ty = lift.get() + dragY.get() * (1 - progress);
    return {
      width,
      height,
      borderRadius: interpolate(progress, [0, 0.55, 1], [micSize / 2, Math.min(height / 2, 34), 26]),
      transform: [{ translateX: tx }, { translateY: ty }, { scale: dragScale.get() }],
    };
  });
  const panelMotion = useAnimatedStyle(() => ({
    opacity: interpolate(morph.get(), [0.64, 0.96], [0, 1], 'clamp'),
    transform: [{ translateY: lift.get() + interpolate(morph.get(), [0.64, 1], [5, 0], 'clamp') }],
  }));
  const micMotion = useAnimatedStyle(() => {
    const progress = Math.max(0, Math.min(1, morph.get()));
    const tx = dragX.get() * (1 - progress) + interpolate(progress, [0, 0.52], [0, -12], 'clamp');
    const ty = lift.get() + dragY.get() * (1 - progress);
    const scale = interpolate(progress, [0, 0.52], [1, 0.92], 'clamp') * dragScale.get();
    return {
      opacity: interpolate(progress, [0, 0.52], [1, 0], 'clamp'),
      transform: [{ translateX: tx }, { translateY: ty }, { scale }],
    };
  });
  const closePanel = useCallback(() => {
    Keyboard.dismiss();
    setOpen(false);
    setTyping(false);
    setContinuing(false);
    setHandledReply(undefined);
    setReviewVoiceWrites(false);
    setActivation(undefined);
  }, []);
  const showPanel = useCallback((listen: boolean, wakeCommand?: string) => {
    const fromWake = wakeCommand !== undefined;
    if (fromWake) setReviewVoiceWrites(true);
    if (listen) {
      setContinuing(true);
      setActivation({ command: wakeCommand ?? '', prompt: !fromWake });
    }
    setOpen(true);
  }, []);
  const repeatWake = useCallback((command: string) => showPanel(true, command), [showPanel]);
  const voice = useVoiceSession(profile, active, false, undefined, true, reviewVoiceWrites, closePanel, repeatWake);
  const { reset, run, start, reply, phase } = voice;
  const recording = phase === 'starting' || phase === 'listening' || phase === 'finishing';
  const busy = recording || phase === 'processing';
  // A visible result can stay on screen after a quiet turn. The microphone
  // should be available for the wake phrase again unless there is work to review.
  const standby = phase === 'idle' && !typing && !activation && shouldWaitForWake(voice.captureQuiet, reply, handledReply);
  const wake = useWakePhrase(available && (!open || standby) && !keyboard && profile.preferences.wakePhrase,
    profile.authorized, command => showPanel(true, reply?.kind === 'confirm' ? '' : command),
    profile.preferences.wakeOnHey);

  const close = useCallback(() => {
    reset();
    closePanel();
  }, [closePanel, reset]);

  useEffect(() => {
    if (available || !open) return;
    const frame = requestAnimationFrame(close);
    return () => cancelAnimationFrame(frame);
  }, [available, close, open]);
  useEffect(() => {
    if (!active) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    const app = AppState.addEventListener('change', state => { if (state === 'background') close(); });
    return () => {
      back.remove();
      app.remove();
    };
  }, [active, close]);
  function launch() {
    if (active) return;
    showPanel(true);
  }

  useEffect(() => {
    if (!request || !available) return;
    const frame = requestAnimationFrame(() => {
      consume();
      if (active) return;
      showPanel(request.listen);
    });
    return () => cancelAnimationFrame(frame);
  }, [active, available, consume, request, showPanel]);

  useEffect(() => {
    if (!active || !activation) return;
    // Show the control before any native microphone permission dialog.
    const frame = requestAnimationFrame(() => {
      if (!activation.prompt) {
        reportWakePanelOpened();
        if (__DEV__) console.info('[Pochette wake] Voice panel opened.');
      }
      setActivation(undefined);
      if (activation.command) void run('submit', activation.command);
      else void start(FOLLOW_UP_LISTEN_MS, activation.prompt);
    });
    return () => cancelAnimationFrame(frame);
  }, [activation, active, run, start]);

  useEffect(() => {
    if (!active || !continuing || typing || activation || phase !== 'idle' || !reply ||
      !canContinueVoice(reply, handledReply) || handledReply === reply) return;
    // Wait for a spoken response and its audio session to end before reopening the mic.
    const timer = setTimeout(() => {
      setHandledReply(reply);
      setReviewVoiceWrites(true);
      void start(FOLLOW_UP_LISTEN_MS, false);
    }, profile.preferences.spoken ? 480 : 260);
    return () => clearTimeout(timer);
  }, [activation, active, continuing, handledReply, phase, profile.preferences.spoken, reply, start, typing]);

  function pressMic() {
    if (phase === 'idle') {
      setHandledReply(reply);
      setTyping(false);
      setContinuing(true);
      setActivation({ command: '', prompt: true });
    } else {
      setContinuing(false);
      voice.micPress();
    }
  }

  const hideBalances = useFinanceStore(state => state.settings.hideBalances);
  const bottom = keyboard
    ? 8
    : tab
      ? voiceDockTabClearance(insets.bottom, USES_NATIVE_IOS_TAB_BAR)
      : insets.bottom + 14;
  useEffect(() => {
    const travel = Math.max(0, windowHeight - insets.top - 16 - bottom - micSize);
    maxUpwardTravel.set(travel);
    if (dragY.get() < -travel) {
      dragY.set(-travel);
    }
  }, [bottom, dragY, insets.top, maxUpwardTravel, windowHeight]);
  const dragLauncherGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!active)
        .activateAfterLongPress(220)
        .onStart(() => {
          'worklet';
          dragStartX.set(dragX.value);
          dragStartY.set(dragY.value);
          dragScale.set(reducedMotion ? 1.06 : withSpring(1.12, EDGE_SNAP_SPRING));
          scheduleOnRN(triggerDragHaptic, 'start');
        })
        .onUpdate((e) => {
          'worklet';
          const minX = -Math.max(0, panelWidth.value - micSize);
          const minY = -maxUpwardTravel.value;
          const nextX = Math.max(minX, Math.min(0, dragStartX.value + e.translationX));
          const nextY = Math.max(minY, Math.min(0, dragStartY.value + e.translationY));
          dragX.set(nextX);
          dragY.set(nextY);
        })
        .onEnd((e) => {
          'worklet';
          const minX = -Math.max(0, panelWidth.value - micSize);
          const minY = -maxUpwardTravel.value;
          const projectedX = dragX.value + e.velocityX * 0.08;
          const edge: 'left' | 'right' = projectedX < minX / 2 ? 'left' : 'right';
          const targetX = edge === 'left' ? minX : 0;
          const targetY = Math.max(minY, Math.min(0, dragY.value));
          dockedEdge.set(edge);
          if (reducedMotion) {
            dragX.set(targetX);
            dragY.set(targetY);
            dragScale.set(1);
          } else {
            dragX.set(withSpring(targetX, EDGE_SNAP_SPRING));
            dragY.set(withSpring(targetY, EDGE_SNAP_SPRING));
            dragScale.set(withSpring(1, EDGE_SNAP_SPRING));
          }
          scheduleOnRN(triggerDragHaptic, 'snap');
          scheduleOnRN(persistDockPos, edge, targetY);
        })
        .onFinalize(() => {
          'worklet';
          dragScale.set(reducedMotion ? 1 : withSpring(1, EDGE_SNAP_SPRING));
        }),
    [active, dockedEdge, dragScale, dragStartX, dragStartY, dragX, dragY, maxUpwardTravel, panelWidth, persistDockPos, reducedMotion, triggerDragHaptic],
  );
  const animatedBottom = useSharedValue(bottom);
  useEffect(() => {
    animatedBottom.set(
      reducedMotion
        ? bottom
        : withSpring(bottom, {
            damping: 22,
            stiffness: 240,
            mass: 0.85,
          }),
    );
  }, [animatedBottom, bottom, reducedMotion]);
  const dockPositionMotion = useAnimatedStyle(() => ({
    transform: [{ translateY: -animatedBottom.get() }],
  }));
  const status = phase === 'listening' ? 'Listening…' : phase === 'starting' ? 'Opening microphone…'
    : phase === 'finishing' ? 'Finishing…' : phase === 'processing' ? 'Working…'
      : phase === 'speaking' ? 'Reading aloud…' : wake.waiting ? 'Waiting for “Hey Pochette”'
        : reply?.kind === 'confirm' ? 'Review and confirm' : 'Pochette Voice';
  const visibleReply = phase === 'processing' ? undefined : reply;
  const spokenReview = reply?.kind === 'confirm' ? reply.spokenConfirmation : undefined;
  const showReviewActions = reply?.kind === 'confirm' && phase !== 'processing' && (!typing || !voice.input.trim());
  const showAskAi = Boolean(!busy && visibleReply?.canAskAi);
  const showRecentChips = typing && !voice.input.trim() && !hideBalances && profile.entries.length > 0;
  const note = voice.notice || (!recording && reply?.retryNotice) || voice.unavailable || wake.notice;
  const iconColor = colors.textPrimary;
  const glow = active && phase === 'listening' ? 1 : 0;

  function editLastCommand() {
    if (!voice.lastCommand) return;
    setContinuing(false);
    voice.edit(voice.lastCommand);
    setTyping(true);
  }

  function toggleSpoken() {
    const next = !profile.preferences.spoken;
    if (!next && phase === 'speaking') voice.interrupt();
    profile.update({ spoken: next });
  }

  function openInForm() {
    const draftType = reply?.spokenConfirmation;
    close();
    openTransactionEditor((draftType ? '/transaction/new?type=' + draftType : '/transaction/new') as Href);
  }

  function openAskAi() {
    close();
    openScreen('/assistant');
  }

  return (
    <>
      <CloudPullGlowOverlay voiceStrength={glow} />
      {available && (active || (showLauncher && !keyboard)) && (
        <KeyboardClearanceView pointerEvents="box-none" style={styles.overlay}>
          <View pointerEvents="box-none" style={[styles.anchor, { paddingLeft: insets.left + 14, paddingRight: insets.right + 14 }]}>
            <Animated.View pointerEvents="box-none" style={[styles.morphHost, dockPositionMotion]}
              onLayout={event => {
                const w = event.nativeEvent.layout.width;
                panelWidth.set(w);
                if (dockedEdge.get() === 'left') {
                  dragX.set(-Math.max(0, w - micSize));
                }
              }}>
              <Animated.View pointerEvents="none" style={[styles.surface, Platform.OS === 'android' ? {
                boxShadow: isDark ? '0px 5px 16px rgba(0, 0, 0, 0.45)' : '0px 5px 16px rgba(9, 9, 11, 0.14)',
              } : getElevation(2, isDark),
                { backgroundColor: colors.surface, borderColor: colors.border }, surfaceMotion]} />
              {active && (
              <Animated.View style={[styles.panel, panelMotion]}
                onLayout={event => panelHeight.set(event.nativeEvent.layout.height)}>
                <View style={styles.row}>
                  <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Finish listening' : phase === 'speaking' ? 'Stop reading aloud' : 'Start listening'}
                    onPress={pressMic} disabled={phase === 'processing'}
                    style={[styles.icon, { backgroundColor: recording ? colors.accent : colors.accentSoft }]}>
                    {phase === 'listening' && !reducedMotion
                      ? <DockLevelBars level={voice.level} color={colors.onAccent} />
                      : recording
                        ? <Square size={15} color={colors.onAccent} />
                        : <Mic size={19} color={colors.accent} />}
                  </Pressable>
                  <View style={styles.status}>
                    <Text accessibilityLiveRegion="polite" style={[TYPOGRAPHY.bodyMedium, { color: iconColor }]}>{status}</Text>
                    {phase === 'listening' && continuing && !spokenReview && (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Say “Close Voice” to stop
                      </Text>
                    )}
                  </View>
                  {!hideBalances && (
                    <Pressable accessibilityRole="button"
                      accessibilityLabel={profile.preferences.spoken ? 'Mute spoken responses' : 'Enable spoken responses'}
                      style={styles.icon} onPress={toggleSpoken}>
                      {profile.preferences.spoken
                        ? <Volume2 size={18} color={colors.accent} />
                        : <VolumeX size={18} color={colors.textSecondary} />}
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" accessibilityLabel="Type a command" style={styles.icon} onPress={() => {
                    setContinuing(false);
                    voice.interrupt();
                    setTyping(value => !value);
                  }}><KeyboardIcon size={19} color={typing ? colors.accent : iconColor} /></Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close Voice" style={styles.icon} onPress={close}>
                    <X size={20} color={iconColor} />
                  </Pressable>
                </View>
                {(visibleReply || note || (voice.input && !typing)) && (
                  <ScrollView style={styles.result} contentContainerStyle={styles.resultContent}
                    keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                    {!!visibleReply && !!voice.lastCommand && !recording && (
                      <Pressable accessibilityRole="button" accessibilityHint="Edit what Pochette heard"
                        onPress={editLastCommand}
                        style={({ pressed }) => [styles.heardRow, pressed && { opacity: 0.65 }]}>
                        <Text numberOfLines={2} style={[TYPOGRAPHY.caption, styles.heardText, { color: colors.textSecondary }]}>
                          “{voice.lastCommand}”
                        </Text>
                        <Pencil size={13} color={colors.textSecondary} />
                      </Pressable>
                    )}
                    {visibleReply?.title && <Text style={[TYPOGRAPHY.headline, { color: iconColor }]}>{visibleReply.title}</Text>}
                    {visibleReply && <Text style={[TYPOGRAPHY.body, { color: iconColor }]}>{visibleReply.message}</Text>}
                    {visibleReply?.spokenConfirmation && (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        {wake.waiting ? 'Say “Hey Pochette” to resume your draft.' :
                          'Say “Confirm ' + visibleReply.spokenConfirmation + '”, “Make it 15”, or “Cancel”.'}
                      </Text>
                    )}
                    {visibleReply?.details?.map((detail, index) => (
                      visibleReply.kind === 'question'
                        ? <Pressable key={index} accessibilityRole="button" onPress={() => voice.submit(detail)}
                            style={({ pressed }) => [styles.choice,
                              { backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle },
                            ]}>
                            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>{detail}</Text>
                          </Pressable>
                        : <Text key={index} style={[TYPOGRAPHY.callout, styles.detail, { color: colors.textSecondary }]}>{detail}</Text>
                    ))}
                    {!!(note || (!typing && voice.input)) && (
                      <Text style={[TYPOGRAPHY.callout, styles.detail, { color: colors.textSecondary }]}>{note || voice.input}</Text>
                    )}
                  </ScrollView>
                )}
                {(showReviewActions || (!busy && reply?.canUndo) || showAskAi) && (
                  <View style={styles.actions}>
                    {showReviewActions && reply.kind === 'confirm' ? <>
                      {reply.spokenConfirmation && (
                        <Pressable accessibilityRole="button" style={[styles.action, styles.actionLeading]} onPress={openInForm}>
                          <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>Edit in form</Text>
                        </Pressable>
                      )}
                      <Pressable accessibilityRole="button" style={styles.action} onPress={reset}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: iconColor }]}>Cancel</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" style={[styles.action, { backgroundColor: colors.accent }]} onPress={voice.confirm}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.onAccent }]}>Confirm</Text>
                      </Pressable>
                    </> : showAskAi ? (
                      <Pressable accessibilityRole="button" style={[styles.action, styles.askAiAction, { backgroundColor: colors.accentSoft }]} onPress={openAskAi}>
                        <Sparkles size={15} color={colors.accent} />
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>Ask Pochette AI</Text>
                      </Pressable>
                    ) : (
                      <Pressable accessibilityRole="button" style={styles.action} onPress={voice.undo}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.accent }]}>Undo</Text>
                      </Pressable>
                    )}
                  </View>
                )}
                {showRecentChips && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
                    style={styles.recentRow} contentContainerStyle={styles.recentContent}>
                    {profile.entries.map((entry, idx) => (
                      <Pressable key={idx} accessibilityRole="button" onPress={() => voice.submit(entry)}
                        style={({ pressed }) => [styles.recentChip, {
                          backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                          borderColor: colors.border,
                        }]}>
                        <Text numberOfLines={1} style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>{entry}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
                {typing && <View style={[styles.row, styles.composer, { borderColor: colors.border }]}>
                  <TextInput autoFocus accessibilityLabel="Voice command" placeholder="Type a command" placeholderTextColor={colors.textSecondary}
                    value={voice.input} onChangeText={voice.edit} style={[styles.input, TYPOGRAPHY.body, { color: iconColor }]}
                    returnKeyType="send" onSubmitEditing={() => voice.submit(voice.input)} />
                  <Pressable accessibilityRole="button" accessibilityLabel="Run command" style={styles.icon}
                    disabled={busy || !voice.input.trim()} onPress={() => voice.submit(voice.input)}>
                    <ArrowUp size={20} color={voice.input.trim() ? colors.accent : colors.textSecondary} />
                  </Pressable>
                </View>}
              </Animated.View>
              )}
              {showLauncher && !keyboard && (
                <GestureDetector gesture={dragLauncherGesture}>
                  <Animated.View pointerEvents={active ? 'none' : 'box-none'} importantForAccessibility={active ? 'no-hide-descendants' : 'auto'}
                    accessibilityElementsHidden={active} style={[styles.micPosition, micMotion]}>
                    <Pressable accessibilityRole="button" accessibilityLabel={wake.waiting ? 'Open Voice. Wake phrase listening' : 'Start Pochette Voice'}
                      accessibilityHint={wake.notice || 'Hold and drag to move along the screen edge'} onPress={launch}
                      style={({ pressed }) => [styles.launcher, { opacity: pressed ? 0.7 : 1 }]}>
                      {wake.waiting ? <AudioLines size={20} color={colors.accent} /> : <Mic size={20} color={iconColor} />}
                    </Pressable>
                  </Animated.View>
                </GestureDetector>
              )}
            </Animated.View>
          </View>
        </KeyboardClearanceView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, zIndex: 60 },
  anchor: { flex: 1, justifyContent: 'flex-end', alignItems: 'flex-end' },
  morphHost: { width: '100%', maxWidth: 390, minHeight: micSize, flexShrink: 1 },
  surface: { position: 'absolute', bottom: 0, right: 0, borderWidth: StyleSheet.hairlineWidth },
  micPosition: { position: 'absolute', bottom: 0, right: 0 },
  launcher: { width: micSize, height: micSize, borderRadius: micSize / 2, alignItems: 'center', justifyContent: 'center' },
  panel: { width: '100%', flexShrink: 1, padding: 9, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  status: { flex: 1, minWidth: 0 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  waveRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2.5, height: 20 },
  waveBar: { width: 2.5, height: 18, borderRadius: 1.5 },
  result: { maxHeight: 230, flexShrink: 1, marginHorizontal: 9, marginBottom: 5 },
  resultContent: { paddingVertical: 3, gap: 5 },
  heardRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 2 },
  heardText: { flex: 1 },
  choice: { minHeight: 44, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 },
  detail: { paddingVertical: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  action: { minHeight: 44, paddingHorizontal: 15, borderRadius: 22, justifyContent: 'center' },
  actionLeading: { marginRight: 'auto', paddingHorizontal: 10 },
  askAiAction: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  recentRow: { maxHeight: 38, marginHorizontal: 4 },
  recentContent: { gap: 6, alignItems: 'center', paddingHorizontal: 4 },
  recentChip: { maxWidth: 220, minHeight: 32, paddingHorizontal: 11, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  composer: { borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 44, paddingHorizontal: 10 },
});
