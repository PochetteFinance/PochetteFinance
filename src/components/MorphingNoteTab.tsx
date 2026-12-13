import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StickyNote, Store, X } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useKeyboardScroll } from '@/components/KeyboardAwareScrollView';
import { useTheme, SPACING, TYPOGRAPHY } from '@/theme';
import { haptics } from '@/utils/haptics';

/**
 * Edge-docked note button that physically becomes the note card.
 *
 * - Docked flush against the right edge of its container.
 * - While dragging, it travels along a counter-clockwise quarter (elliptical) arc
 *   from the edge to the centre of the screen. The finger is projected onto the arc
 *   every frame, so the button always tracks the finger (with a tiny elastic lean).
 * - Its size grows progressively along the arc until it IS the note card.
 * - Release past halfway (or flick) to open; otherwise it springs back to the edge.
 * - When open, drag the card's header back toward the edge (or tap the backdrop/X) to close.
 */

export interface MorphingNoteHandle {
  open: () => void;
  close: () => void;
}

interface MorphingNoteTabProps {
  ref?: React.Ref<MorphingNoteHandle>;
  merchant: string;
  notes: string;
  onChangeMerchant: (v: string) => void;
  onChangeNotes: (v: string) => void;
  merchantLabel: string;
  merchantPlaceholder: string;
  title: string;
  suggestions: readonly string[];
  tabTop?: number;
}

const TAB_W = 62;
const TAB_H = 50;
const TAB_OVERHANG = 12;
const DEFAULT_TAB_TOP = 148;
const CARD_TOP = 10;
const CARD_H = 292;
const CARD_MAX_W = 440;
const CARD_RADIUS = 26;
const HALF_PI = Math.PI / 2;

// Duration-based springs: predictable timing, no long settling tail, and they accept the
// release velocity so the hand-off from finger to animation has no visible "hitch".
const OPEN_SPRING = { duration: 520, dampingRatio: 0.86 };
const CLOSE_SPRING = { duration: 440, dampingRatio: 1 };
const LEAN_SPRING = { duration: 320, dampingRatio: 1 };
const MAX_P_VELOCITY = 7; // progress units / second

/** Geometry of the quarter arc for a given container width. */
function arcGeom(W: number, tabTop: number) {
  'worklet';
  const sx = W - TAB_W / 2 + TAB_OVERHANG;
  const sy = tabTop + TAB_H / 2;
  const ex = W / 2;
  const ey = CARD_TOP + CARD_H / 2;
  return { sx, ey, rx: Math.max(1, sx - ex), dy: ey - sy };
}

/** Converts a finger velocity (px/s) into progress velocity along the arc at progress p. */
function progressVelocity(p: number, vx: number, vy: number, rx: number, dy: number) {
  'worklet';
  const theta = Math.min(1, Math.max(0, p)) * HALF_PI;
  // Tangent d(position)/dθ of x = sx - rx·sinθ, y = ey - dy·cosθ
  const tx = -rx * Math.cos(theta);
  const ty = dy * Math.sin(theta);
  const len2 = Math.max(1, tx * tx + ty * ty);
  const dTheta = (vx * tx + vy * ty) / len2;
  const pv = dTheta / HALF_PI;
  return Math.min(MAX_P_VELOCITY, Math.max(-MAX_P_VELOCITY, pv));
}

export function MorphingNoteTab(props: MorphingNoteTabProps) {
  return Platform.OS === 'android' ? <AndroidNoteTab {...props} /> : <InlineNoteTab {...props} />;
}

function AndroidNoteTab({ ref, tabTop = DEFAULT_TAB_TOP, title, ...fields }: MorphingNoteTabProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const noteInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const hasContent = fields.merchant.trim().length > 0 || fields.notes.trim().length > 0;
  const show = useCallback(() => {
    haptics.medium();
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    Keyboard.dismiss();
    setOpen(false);
  }, []);

  useImperativeHandle(ref, () => ({ open: show, close }), [show, close]);

  const pull = useMemo(() => Gesture.Pan()
    .activeOffsetX(-10)
    .failOffsetY([-18, 18])
    .onEnd(({ translationX, velocityX }) => {
      if (translationX < -36 || velocityX < -440) scheduleOnRN(show);
    }), [show]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <GestureDetector gesture={pull}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hasContent ? 'Edit note' : 'Add note'}
          onPress={show}
          style={[
            styles.androidTab,
            { top: tabTop, backgroundColor: colors.surfaceElevated, borderColor: hasContent ? colors.accent : colors.borderStrong },
          ]}
        >
          <StickyNote size={19} color={hasContent ? colors.accent : colors.textPrimary} strokeWidth={1.9} />
          {hasContent ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
        </Pressable>
      </GestureDetector>
      <BottomSheet visible={open} onClose={close} title={title}
        footer={<Pressable onPress={close} accessibilityRole="button" style={[styles.doneBtn, styles.androidDone, { backgroundColor: colors.accent }]}>
          <Text style={[TYPOGRAPHY.callout, { color: colors.onAccent, fontWeight: '700' }]}>Done</Text>
        </Pressable>}
      >
        <NoteFields {...fields} noteInputRef={noteInputRef} />
        {fields.notes.length > 0 ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>{fields.notes.length}/500</Text>
        ) : null}
      </BottomSheet>
    </View>
  );
}

function InlineNoteTab({
  ref,
  merchant,
  notes,
  onChangeMerchant,
  onChangeNotes,
  merchantLabel,
  merchantPlaceholder,
  title,
  suggestions,
  tabTop = DEFAULT_TAB_TOP,
}: MorphingNoteTabProps) {
  const { colors, reducedMotion } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [open, setOpen] = useState(false);
  const noteInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);

  const progress = useSharedValue(0); // 0 = docked on edge, 1 = full note card
  const boxW = useSharedValue(0);
  const tabTopSV = useSharedValue(tabTop);
  const startP = useSharedValue(0);
  const leanX = useSharedValue(0);
  const leanY = useSharedValue(0);
  const pastHalf = useSharedValue(false);

  useEffect(() => {
    tabTopSV.set(tabTop);
  }, [tabTop, tabTopSV]);

  const hasContent = merchant.trim().length > 0 || notes.trim().length > 0;
  const cardW = Math.min(Math.max(box.w - 28, 0), CARD_MAX_W);

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      boxW.set(width);
      setBox((prev) => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
    },
    [boxW],
  );

  // ---------- JS-side callbacks (scheduled from worklets) ----------
  const tick = useCallback(() => haptics.selection(), []);
  const markOpen = useCallback(() => {
    haptics.medium();
    setOpen(true);
  }, []);
  const markClosed = useCallback(() => {
    setOpen(false);
  }, []);
  // Focus is requested via state so gesture callbacks never touch refs during render.
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest > 0) noteInputRef.current?.focus();
  }, [focusRequest]);
  const focusNote = useCallback(() => {
    setFocusRequest((n) => n + 1);
  }, []);
  const beginDragBack = useCallback(() => {
    Keyboard.dismiss();
  }, []);

  const animateOpen = useCallback(() => {
    if (reducedMotion) {
      progress.set(withTiming(1, { duration: 160 }, (fin) => fin && scheduleOnRN(focusNote)));
    } else {
      progress.set(withSpring(1, OPEN_SPRING, (fin) => fin && scheduleOnRN(focusNote)));
    }
    markOpen();
  }, [focusNote, markOpen, progress, reducedMotion]);

  const animateClose = useCallback(() => {
    Keyboard.dismiss();
    setOpen(false);
    haptics.light();
    progress.set(reducedMotion ? withTiming(0, { duration: 160 }) : withSpring(0, CLOSE_SPRING));
  }, [progress, reducedMotion]);

  useImperativeHandle(ref, () => ({ open: animateOpen, close: animateClose }), [
    animateOpen,
    animateClose,
  ]);

  // Android back closes the note first (later listeners run first).
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      animateClose();
      return true;
    });
    return () => sub.remove();
  }, [open, animateClose]);

  // One-time "peek" nudge so the user discovers the arc.
  useEffect(() => {
    if (reducedMotion || hasContent || box.w === 0) return;
    progress.set(
      withSequence(
        withDelay(650, withTiming(0.08, { duration: 280 })),
        withSpring(0, { duration: 520, dampingRatio: 0.6 }),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.w > 0]);

  // ---------- Gestures ----------
  const buildPan = useCallback(
    (enabled: boolean, fromOpen: boolean) =>
      Gesture.Pan()
        .enabled(enabled)
        .minDistance(fromOpen ? 6 : 2)
        .onBegin(() => {
          'worklet';
          cancelAnimation(progress);
          startP.set(Math.min(1, Math.max(0, progress.get())));
          pastHalf.set(startP.get() >= 0.5);
        })
        .onStart(() => {
          'worklet';
          if (fromOpen) scheduleOnRN(beginDragBack);
        })
        .onUpdate((e) => {
          'worklet';
          const { sx, ey, rx, dy } = arcGeom(boxW.get(), tabTopSV.get());
          // Anchor = point on arc where the drag started; finger = anchor + translation.
          const t0 = startP.get() * HALF_PI;
          const fx = sx - rx * Math.sin(t0) + e.translationX;
          const fy = ey - dy * Math.cos(t0) + e.translationY;
          let theta: number;
          if (Math.abs(dy) >= 12) {
            theta = Math.atan2((sx - fx) / rx, (ey - fy) / dy);
            if (theta < -HALF_PI) theta = HALF_PI;
            theta = Math.min(HALF_PI, Math.max(0, theta));
          } else {
            const pLinear = Math.min(1, Math.max(0, (sx - fx) / rx));
            theta = pLinear * HALF_PI;
          }
          const p = theta / HALF_PI;
          progress.set(p);
          // Elastic lean toward the finger so it feels glued to it.
          const ax = sx - rx * Math.sin(theta);
          const ay = ey - dy * Math.cos(theta);
          leanX.set((fx - ax) * 0.14);
          leanY.set((fy - ay) * 0.14);
          const half = p >= 0.5;
          if (half !== pastHalf.get()) {
            pastHalf.set(half);
            scheduleOnRN(tick);
          }
        })
        .onEnd((e) => {
          'worklet';
          const { rx, dy } = arcGeom(boxW.get(), tabTopSV.get());
          const p = progress.get();
          // Exact velocity along the arc (projected onto its tangent), used both to
          // decide flicks and to seed the spring so motion continues seamlessly.
          const pv = progressVelocity(p, e.velocityX, e.velocityY, rx, dy);
          const projected = p + pv * 0.16;
          leanX.set(withSpring(0, { ...LEAN_SPRING, velocity: 0 }));
          leanY.set(withSpring(0, { ...LEAN_SPRING, velocity: 0 }));
          if (projected >= 0.5) {
            progress.set(
              withSpring(1, { ...OPEN_SPRING, velocity: Math.max(0, pv) }, (fin) => fin && scheduleOnRN(focusNote)),
            );
            if (!fromOpen) scheduleOnRN(markOpen);
          } else {
            progress.set(withSpring(0, { ...CLOSE_SPRING, velocity: Math.min(0, pv) }));
            scheduleOnRN(markClosed);
          }
        })
        .onFinalize((_e, success) => {
          'worklet';
          if (!success) {
            leanX.set(withSpring(0, LEAN_SPRING));
            leanY.set(withSpring(0, LEAN_SPRING));
          }
        }),
    [beginDragBack, boxW, focusNote, leanX, leanY, markClosed, markOpen, pastHalf, progress, startP, tabTopSV, tick],
  );

  const tabGesture = useMemo(() => {
    const tap = Gesture.Tap()
      .enabled(!open)
      .onEnd((_e, success) => {
        'worklet';
        if (success) scheduleOnRN(animateOpen);
      });
    return Gesture.Exclusive(buildPan(!open, false), tap);
  }, [animateOpen, buildPan, open]);

  const headerGesture = useMemo(() => buildPan(open, true), [buildPan, open]);

  // ---------- Animated styles ----------
  const morphStyle = useAnimatedStyle(() => {
    const W = boxW.get();
    const raw = progress.get();
    const p = Math.min(1, Math.max(0, raw));
    const { sx, ey, rx, dy } = arcGeom(W, tabTopSV.get());
    const theta = p * HALF_PI;
    const cx = sx - rx * Math.sin(theta) + leanX.get();
    const cy = ey - dy * Math.cos(theta) + leanY.get();

    // Accelerating growth (gets bigger and bigger). Allow a hair of spring overshoot to
    // "bloom" the size naturally instead of a separate scale transform.
    const g = Math.min(1.04, Math.max(0, raw));
    const grow = g <= 1 ? Math.pow(g, 1.55) : 1 + (g - 1) * 1.55;
    const targetW = Math.min(Math.max(W - 28, 0), CARD_MAX_W);
    const w = TAB_W + (targetW - TAB_W) * grow;
    const h = TAB_H + (CARD_H - TAB_H) * grow;

    return {
      width: w,
      height: h,
      transform: [{ translateX: cx - w / 2 }, { translateY: cy - h / 2 }],
    };
  });

  const tabIconStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, progress.get()));
    return {
      opacity: interpolate(p, [0, 0.4], [1, 0], 'clamp'),
      transform: [
        { scale: interpolate(p, [0, 0.4], [1, 1.9], 'clamp') },
        { rotate: `${interpolate(p, [0, 0.4], [0, -35], 'clamp')}deg` },
      ],
    };
  });

  const contentStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, progress.get()));
    return {
      opacity: interpolate(p, [0.45, 0.9], [0, 1], 'clamp'),
      transform: [{ translateY: interpolate(p, [0.45, 1], [8, 0], 'clamp') }],
    };
  });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0, 1], 'clamp'),
  }));

  const accent = hasContent ? colors.accent : colors.textPrimary;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={onLayout}>
      {/* Scrim (fades in as the button travels) */}
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, backdropStyle]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={animateClose} accessibilityLabel="Close note" />
      </Animated.View>

      {box.w > 0 ? (
        <GestureDetector gesture={tabGesture}>
          <Animated.View
            accessible={!open}
            accessibilityRole={open ? undefined : 'button'}
            accessibilityLabel={open ? undefined : hasContent ? 'Edit note' : 'Add note'}
            accessibilityHint={open ? undefined : 'Drag toward the centre or tap to open the note'}
            onAccessibilityTap={open ? undefined : animateOpen}
            style={[
              styles.morph,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: hasContent ? colors.accent : colors.borderStrong,
                shadowColor: '#000',
              },
              morphStyle,
            ]}
          >
            {/* Docked button face */}
            <Animated.View pointerEvents="none" style={[styles.tabFace, tabIconStyle]}>
              <StickyNote size={19} color={accent} strokeWidth={1.9} />
              {hasContent ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
            </Animated.View>

            {/* The note card itself (laid out at final size, revealed as it grows) */}
            <Animated.View
              pointerEvents={open ? 'auto' : 'none'}
              style={[styles.content, { width: cardW, height: CARD_H }, contentStyle]}
            >
              <GestureDetector gesture={headerGesture}>
                <View style={styles.header}>
                  <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
                  <View style={styles.headerRow}>
                    <View style={[styles.headerIcon, { backgroundColor: colors.accentSoft }]}>
                      <StickyNote size={15} color={colors.accent} strokeWidth={2} />
                    </View>
                    <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flex: 1 }]}>
                      {title}
                    </Text>
                    <Pressable
                      onPress={animateClose}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel="Close note"
                      style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
                    >
                      <X size={15} color={colors.textSecondary} strokeWidth={2.2} />
                    </Pressable>
                  </View>
                </View>
              </GestureDetector>

              <NoteFields
                merchant={merchant}
                notes={notes}
                onChangeMerchant={onChangeMerchant}
                onChangeNotes={onChangeNotes}
                merchantLabel={merchantLabel}
                merchantPlaceholder={merchantPlaceholder}
                suggestions={suggestions}
                noteInputRef={noteInputRef}
              />

              <View style={styles.footer}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, flex: 1 }]}>
                  {notes.length > 0 ? `${notes.length}/500` : 'Drag the header back to dock'}
                </Text>
                <Pressable
                  onPress={animateClose}
                  accessibilityRole="button"
                  accessibilityLabel="Done"
                  style={({ pressed }) => [
                    styles.doneBtn,
                    { backgroundColor: colors.accent, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Text style={[TYPOGRAPHY.callout, { color: colors.onAccent, fontWeight: '700' }]}>Done</Text>
                </Pressable>
              </View>
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      ) : null}
    </View>
  );
}


function NoteFields({
  merchant, notes, onChangeMerchant, onChangeNotes, merchantLabel, merchantPlaceholder, suggestions, noteInputRef,
}: Omit<MorphingNoteTabProps, 'ref' | 'title' | 'tabTop'> & {
  noteInputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
}) {
  const { colors } = useTheme();
  const keyboardScroll = useKeyboardScroll();
  const merchantInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <>
      <View style={[styles.merchantRow, { borderColor: colors.border, backgroundColor: colors.surfaceSubtle }]}>
        <Store size={15} color={colors.textTertiary} strokeWidth={2} />
        <TextInput
          ref={merchantInputRef}
          onFocus={() => keyboardScroll?.notifyFocus(merchantInputRef.current)}
          onBlur={() => keyboardScroll?.notifyBlur(merchantInputRef.current)}
          value={merchant}
          onChangeText={onChangeMerchant}
          placeholder={merchantPlaceholder}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={merchantLabel}
          returnKeyType="next"
          onSubmitEditing={() => noteInputRef.current?.focus()}
          style={[TYPOGRAPHY.callout, styles.merchantInput, { color: colors.textPrimary }]}
        />
      </View>

      {suggestions.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.suggestions}
          contentContainerStyle={styles.suggestionsContent}
        >
          {suggestions.map((m) => {
            const active = merchant.trim() === m;
            return (
              <Pressable
                key={m}
                onPress={() => {
                  haptics.selection();
                  onChangeMerchant(m);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text style={[TYPOGRAPHY.caption, { color: active ? colors.accent : colors.textPrimary }]}>
                  {m}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <TextInput
        ref={noteInputRef}
        autoFocus={Platform.OS === 'android'}
        onFocus={() => keyboardScroll?.notifyFocus(noteInputRef.current)}
        onBlur={() => keyboardScroll?.notifyBlur(noteInputRef.current)}
        value={notes}
        onChangeText={onChangeNotes}
        placeholder="Write a note…"
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel="Note"
        multiline
        maxLength={500}
        textAlignVertical="top"
        style={[TYPOGRAPHY.body, styles.noteInput, Platform.OS === 'android' && styles.androidNoteInput, { color: colors.textPrimary }]}
      />

    </>
  );
}

const styles = StyleSheet.create({
  androidTab: {
    position: 'absolute',
    right: -TAB_OVERHANG,
    width: TAB_W,
    height: TAB_H,
    paddingRight: TAB_OVERHANG - 2,
    borderWidth: 1,
    borderRadius: CARD_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  androidDone: {
    alignItems: 'center',
  },
  androidNoteInput: {
    minHeight: 100,
  },

  morph: {
    position: 'absolute',
    left: 0,
    top: 0,
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: CARD_RADIUS,
    // Static shadow: animating elevation/shadow re-renders the shadow every frame.
    elevation: 10,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 20,
    shadowOpacity: 0.2,
  },
  tabFace: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: TAB_W - TAB_OVERHANG,
    height: TAB_H,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
  },
  dot: {
    position: 'absolute',
    top: 11,
    right: 12,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  content: {
    position: 'absolute',
    left: 0,
    top: 0,
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
  },
  header: {
    paddingTop: 8,
    paddingBottom: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  merchantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  merchantInput: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
  },
  suggestions: {
    flexGrow: 0,
    marginTop: 8,
  },
  suggestionsContent: {
    gap: 6,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  noteInput: {
    flex: 1,
    marginTop: 8,
    paddingHorizontal: 2,
    paddingVertical: 6,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  doneBtn: {
    paddingHorizontal: 20,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
