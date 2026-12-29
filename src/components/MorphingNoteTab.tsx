import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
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
import { Text, TextInput } from '@/components/Typography';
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
  onOpenChange?: (open: boolean) => void;
}

const TAB_W = 62;
const TAB_H = 50;
const TAB_OVERHANG = 12;
const DEFAULT_TAB_TOP = 148;
const CARD_TOP = 10;
const CARD_H = 292;
const CARD_MIN_H = 220;
const CARD_MAX_W = 440;
const CARD_RADIUS = 26;
const HALF_PI = Math.PI / 2;

const IS_IOS = Platform.OS === 'ios';

// Duration-based springs: predictable timing, no long settling tail, and they accept the
// release velocity so the hand-off from finger to animation has no visible "hitch".
const OPEN_SPRING = IS_IOS
  ? { duration: 280, dampingRatio: 0.9, energyThreshold: 1.5e-3 }
  : { duration: 480, dampingRatio: 0.88, energyThreshold: 2e-4 };
const CLOSE_SPRING = IS_IOS
  ? { duration: 240, dampingRatio: 1, energyThreshold: 1.5e-3 }
  : { duration: 420, dampingRatio: 1, energyThreshold: 2e-4 };
const LEAN_SPRING = IS_IOS
  ? { duration: 180, dampingRatio: 1, energyThreshold: 1.5e-3 }
  : { duration: 320, dampingRatio: 1, energyThreshold: 2e-4 };
const REDUCED_MOTION_DURATION = IS_IOS ? 120 : 160;
const MAX_P_VELOCITY = IS_IOS ? 9 : 7; // progress units / second
const FLICK_LOOKAHEAD = IS_IOS ? 0.2 : 0.16;

/** Geometry of the quarter arc for a given container width and card height. */
function arcGeom(W: number, tabTop: number, cardH: number) {
  'worklet';
  const sx = W - TAB_W / 2 + TAB_OVERHANG;
  const sy = tabTop + TAB_H / 2;
  const ex = W / 2;
  const ey = CARD_TOP + cardH / 2;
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

export function MorphingNoteTab({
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
  onOpenChange,
}: MorphingNoteTabProps) {
  const { colors, reducedMotion } = useTheme();
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [open, setOpen] = useState(false);
  const merchantInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const noteInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);

  const progress = useSharedValue(0); // 0 = docked on edge, 1 = full note card
  const boxW = useSharedValue(0);
  const cardHSV = useSharedValue(CARD_H);
  const tabTopSV = useSharedValue(tabTop);
  const isOpenSV = useSharedValue(false);
  const reducedMotionSV = useSharedValue(reducedMotion);
  const dragging = useSharedValue(false);
  const startP = useSharedValue(0);
  const leanX = useSharedValue(0);
  const leanY = useSharedValue(0);
  const pastHalf = useSharedValue(false);

  const cardW = Math.min(Math.max(box.w - 28, 0), CARD_MAX_W);
  const cardH = box.h > 0 ? Math.min(CARD_H, Math.max(CARD_MIN_H, box.h - CARD_TOP - 8)) : CARD_H;

  useEffect(() => {
    tabTopSV.set(tabTop);
  }, [tabTop, tabTopSV]);

  useEffect(() => {
    cardHSV.set(cardH);
  }, [cardH, cardHSV]);

  useEffect(() => {
    reducedMotionSV.set(reducedMotion);
  }, [reducedMotion, reducedMotionSV]);

  const hasContent = merchant.trim().length > 0 || notes.trim().length > 0;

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
    onOpenChange?.(true);
  }, [onOpenChange]);
  // Focus is requested via state so gesture callbacks never touch refs during render.
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest > 0 && open) {
      if (!merchantInputRef.current?.isFocused?.() && !noteInputRef.current?.isFocused?.()) {
        noteInputRef.current?.focus();
      }
    }
  }, [focusRequest, open]);
  const focusNote = useCallback(() => {
    setFocusRequest((n) => n + 1);
  }, []);
  const markClosed = useCallback(() => {
    setFocusRequest(0);
    setOpen(false);
    onOpenChange?.(false);
  }, [onOpenChange]);
  const beginDragBack = useCallback(() => {
    Keyboard.dismiss();
  }, []);

  const animateOpen = useCallback(() => {
    isOpenSV.set(true);
    dragging.set(false);
    cancelAnimation(progress);
    cancelAnimation(leanX);
    cancelAnimation(leanY);
    leanX.set(0);
    leanY.set(0);
    markOpen();
    if (reducedMotion) {
      progress.set(
        withTiming(1, { duration: REDUCED_MOTION_DURATION }, (fin) => {
          'worklet';
          if (fin) scheduleOnRN(focusNote);
        }),
      );
    } else {
      progress.set(
        withSpring(1, OPEN_SPRING, (fin) => {
          'worklet';
          if (fin) scheduleOnRN(focusNote);
        }),
      );
    }
  }, [dragging, focusNote, isOpenSV, leanX, leanY, markOpen, progress, reducedMotion]);

  const animateClose = useCallback(() => {
    Keyboard.dismiss();
    isOpenSV.set(false);
    dragging.set(false);
    setFocusRequest(0);
    setOpen(false);
    onOpenChange?.(false);
    haptics.light();
    cancelAnimation(progress);
    cancelAnimation(leanX);
    cancelAnimation(leanY);
    leanX.set(withSpring(0, LEAN_SPRING));
    leanY.set(withSpring(0, LEAN_SPRING));
    progress.set(
      reducedMotion ? withTiming(0, { duration: REDUCED_MOTION_DURATION }) : withSpring(0, CLOSE_SPRING),
    );
  }, [dragging, isOpenSV, leanX, leanY, onOpenChange, progress, reducedMotion]);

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
    if (reducedMotion || hasContent || box.w === 0 || open) return;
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
        .minDistance(IS_IOS ? (fromOpen ? 6 : 8) : fromOpen ? 8 : 10)
        .onStart(() => {
          'worklet';
          if (fromOpen !== isOpenSV.get()) return;
          dragging.set(true);
          cancelAnimation(progress);
          cancelAnimation(leanX);
          cancelAnimation(leanY);
          startP.set(Math.min(1, Math.max(0, progress.get())));
          pastHalf.set(startP.get() >= 0.5);
          if (fromOpen) scheduleOnRN(beginDragBack);
        })
        .onUpdate((e) => {
          'worklet';
          if (!dragging.get()) return;
          const { sx, ey, rx, dy } = arcGeom(boxW.get(), tabTopSV.get(), cardHSV.get());
          // Anchor = point on arc where the drag started; finger = anchor + translation.
          const t0 = startP.get() * HALF_PI;
          const fx = sx - rx * Math.sin(t0) + e.translationX;
          const fy = ey - dy * Math.cos(t0) + e.translationY;
          let theta: number;
          let p: number;
          if (IS_IOS) {
            const sy = ey - dy;
            const denom = Math.max(1, rx * rx + dy * dy);
            p = Math.min(1, Math.max(0, ((sx - fx) * rx + (fy - sy) * dy) / denom));
            theta = p * HALF_PI;
          } else {
            if (Math.abs(dy) >= 12) {
              theta = Math.atan2((sx - fx) / rx, (ey - fy) / dy);
              if (theta < -HALF_PI) theta = HALF_PI;
              theta = Math.min(HALF_PI, Math.max(0, theta));
            } else {
              const pLinear = Math.min(1, Math.max(0, (sx - fx) / rx));
              theta = pLinear * HALF_PI;
            }
            p = theta / HALF_PI;
          }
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
          if (!dragging.get()) return;
          dragging.set(false);
          const { rx, dy } = arcGeom(boxW.get(), tabTopSV.get(), cardHSV.get());
          const p = progress.get();
          // Exact velocity along the arc (projected onto its tangent), used both to
          // decide flicks and to seed the spring so motion continues seamlessly.
          const pv = progressVelocity(p, e.velocityX, e.velocityY, rx, dy);
          const projected = p + pv * FLICK_LOOKAHEAD;
          leanX.set(withSpring(0, { ...LEAN_SPRING, velocity: 0 }));
          leanY.set(withSpring(0, { ...LEAN_SPRING, velocity: 0 }));
          if (projected >= 0.5) {
            isOpenSV.set(true);
            if (!fromOpen) scheduleOnRN(markOpen);
            progress.set(
              withSpring(1, { ...OPEN_SPRING, velocity: Math.max(0, pv) }, (fin) => {
                'worklet';
                if (fin) scheduleOnRN(focusNote);
              }),
            );
          } else {
            isOpenSV.set(false);
            progress.set(withSpring(0, { ...CLOSE_SPRING, velocity: Math.min(0, pv) }));
            scheduleOnRN(markClosed);
          }
        })
        .onFinalize((_e, success) => {
          'worklet';
          const wasDragging = dragging.get();
          dragging.set(false);
          if (!success && wasDragging) {
            leanX.set(withSpring(0, LEAN_SPRING));
            leanY.set(withSpring(0, LEAN_SPRING));
            if (progress.get() > 0 && progress.get() < 1) {
              isOpenSV.set(fromOpen);
              progress.set(withSpring(fromOpen ? 1 : 0, fromOpen ? OPEN_SPRING : CLOSE_SPRING));
              if (!fromOpen) scheduleOnRN(markClosed);
            }
          }
        }),
    [beginDragBack, boxW, cardHSV, dragging, focusNote, isOpenSV, leanX, leanY, markClosed, markOpen, pastHalf, progress, startP, tabTopSV, tick],
  );

  const tabGesture = useMemo(() => {
    const tap = Gesture.Tap()
      .enabled(!open)
      .maxDistance(10)
      .onEnd((_e, success) => {
        'worklet';
        if (!success || isOpenSV.get()) return;
        isOpenSV.set(true);
        dragging.set(false);
        cancelAnimation(progress);
        cancelAnimation(leanX);
        cancelAnimation(leanY);
        leanX.set(0);
        leanY.set(0);
        if (!IS_IOS) scheduleOnRN(markOpen);
        if (reducedMotionSV.get()) {
          progress.set(
            withTiming(1, { duration: REDUCED_MOTION_DURATION }, (fin) => {
              'worklet';
              if (fin) scheduleOnRN(focusNote);
            }),
          );
        } else {
          progress.set(
            withSpring(1, OPEN_SPRING, (fin) => {
              'worklet';
              if (fin) scheduleOnRN(focusNote);
            }),
          );
        }
        if (IS_IOS) scheduleOnRN(markOpen);
      });
    return Gesture.Race(buildPan(!open, false), tap);
  }, [buildPan, dragging, focusNote, isOpenSV, leanX, leanY, markOpen, open, progress, reducedMotionSV]);

  const headerGesture = useMemo(() => buildPan(open, true), [buildPan, open]);

  // ---------- Animated styles ----------
  const morphStyle = useAnimatedStyle(() => {
    const W = boxW.get();
    const targetH = cardHSV.get();
    const raw = progress.get();
    const p = Math.min(1, Math.max(0, raw));
    const { sx, ey, rx, dy } = arcGeom(W, tabTopSV.get(), targetH);
    const theta = p * HALF_PI;
    const cx = sx - rx * Math.sin(theta) + leanX.get();
    const cy = ey - dy * Math.cos(theta) + leanY.get();

    // Accelerating growth (gets bigger and bigger). Allow a hair of spring overshoot to
    // "bloom" the size naturally instead of a separate scale transform.
    const g = Math.min(1.04, Math.max(0, raw));
    const grow = g <= 1 ? Math.pow(g, 1.55) : 1 + (g - 1) * 1.55;
    const targetW = Math.min(Math.max(W - 28, 0), CARD_MAX_W);
    const w = TAB_W + (targetW - TAB_W) * grow;
    const h = TAB_H + (targetH - TAB_H) * grow;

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
    <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} pointerEvents="box-none" onLayout={onLayout}>
      {/* Scrim (fades in as the button travels) */}
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: colors.scrim }, backdropStyle]}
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
              style={[styles.content, { width: cardW, height: cardH }, contentStyle]}
            >
              <View style={styles.header}>
                <GestureDetector gesture={headerGesture}>
                  <View style={styles.headerDragArea}>
                    <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
                    <View style={styles.headerTitleRow}>
                      <View style={[styles.headerIcon, { backgroundColor: colors.accentSoft }]}>
                        <StickyNote size={15} color={colors.accent} strokeWidth={2} />
                      </View>
                      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flex: 1 }]}>
                        {title}
                      </Text>
                    </View>
                  </View>
                </GestureDetector>
                <Pressable
                  onPress={animateClose}
                  hitSlop={10}
                  disabled={!open}
                  accessible={open}
                  accessibilityRole={open ? 'button' : undefined}
                  accessibilityLabel={open ? 'Close note' : undefined}
                  style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
                >
                  <X size={15} color={colors.textSecondary} strokeWidth={2.2} />
                </Pressable>
              </View>

              <NoteFields
                merchant={merchant}
                notes={notes}
                onChangeMerchant={onChangeMerchant}
                onChangeNotes={onChangeNotes}
                merchantLabel={merchantLabel}
                merchantPlaceholder={merchantPlaceholder}
                suggestions={suggestions}
                merchantInputRef={merchantInputRef}
                noteInputRef={noteInputRef}
              />

              <View style={styles.footer}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, flex: 1 }]}>
                  {notes.length > 0 ? `${notes.length}/500` : 'Drag the header back to dock'}
                </Text>
                <Pressable
                  onPress={animateClose}
                  disabled={!open}
                  accessible={open}
                  accessibilityRole={open ? 'button' : undefined}
                  accessibilityLabel={open ? 'Done' : undefined}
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


const NoteFields = React.memo(function NoteFields({
  merchant, notes, onChangeMerchant, onChangeNotes, merchantLabel, merchantPlaceholder, suggestions, merchantInputRef, noteInputRef,
}: Omit<MorphingNoteTabProps, 'ref' | 'title' | 'tabTop' | 'onOpenChange'> & {
  merchantInputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  noteInputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
}) {
  const { colors } = useTheme();
  return (
    <>
      <View style={[styles.merchantRow, { borderColor: colors.border, backgroundColor: colors.surfaceSubtle }]}>
        <Store size={15} color={colors.textTertiary} strokeWidth={2} />
        <TextInput
          ref={merchantInputRef}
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
        value={notes}
        onChangeText={onChangeNotes}
        placeholder="Write a note…"
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel="Note"
        multiline
        maxLength={500}
        textAlignVertical="top"
        style={[TYPOGRAPHY.body, styles.noteInput, { color: colors.textPrimary }]}
      />

    </>
  );
});

const styles = StyleSheet.create({
  overlayRoot: {
    zIndex: 20,
  },
  scrim: {
    zIndex: 10,
  },
  morph: {
    position: 'absolute',
    left: 0,
    top: 0,
    zIndex: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: CARD_RADIUS,
    // Android-only elevation; iOS clips shadow* when overflow is 'hidden' and
    // offscreen-rasterizes it on every frame while width/height animate.
    elevation: 10,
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
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingTop: 8,
    paddingBottom: 10,
    gap: 10,
  },
  headerDragArea: {
    flex: 1,
  },
  grabber: {
    alignSelf: 'center',
    marginLeft: 40,
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: 10,
  },
  headerTitleRow: {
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
