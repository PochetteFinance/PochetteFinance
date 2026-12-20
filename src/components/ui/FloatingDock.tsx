import { openScreen } from '@/utils/openScreen';
import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useCallback, useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import Animated, {
  type DerivedValue, type SharedValue, useAnimatedStyle, useDerivedValue, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { ChartNoAxesColumn, House, CircleEllipsis, Plus, List } from 'lucide-react-native';
import { useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { dockBottom, dockPosition, dockDestination, dockSlots } from './dockGeometry';

export interface FloatingDockRoute {
  key: string;
  name: string;
}

export interface FloatingDockProps {
  blurTargetKey?: string;
  blurTarget?: React.RefObject<React.ComponentRef<typeof View> | null>;
  state: {
    index: number;
    routes: readonly FloatingDockRoute[];
  };
  navigateToTab?: (routeKey: string) => void;
  emitter?: {
    emit: (options: {
      type: 'tabPress' | 'tabLongPress';
      target: string;
      canPreventDefault?: boolean;
    }) => unknown;
  };
  navigation?: {
    emit: (event: {
      type: 'tabPress' | 'tabLongPress';
      target: string;
      canPreventDefault?: boolean;
    }) => unknown;
    navigate: (name: string) => void;
  };
}

const items = [
  { label: 'Home', Icon: House },
  { label: 'Activity', Icon: List },
  { label: 'Add transaction', Icon: Plus },
  { label: 'Insights', Icon: ChartNoAxesColumn },
  { label: 'More', Icon: CircleEllipsis },
];
const spring = { damping: 30, stiffness: 440, mass: 0.67, overshootClamping: true };

function TabGlyph({ index, color }: { index: number; color: string }) {
  const { Icon, label } = items[index];
  return (
    <>
      <Icon size={23} strokeWidth={2} color={color} />
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25}
        style={[styles.label, { color }]}>{label}</Text>
    </>
  );
}

// Both layers share the parent transform. Only the clipping edge travels,
// so magnification never pulls the accent away from the underlying artwork.
function FilledGlyph({ index, position, drag }: {
  index: number;
  position: SharedValue<number>;
  drag: DerivedValue<number>;
}) {
  const { colors } = useTheme();
  const offset = useDerivedValue(() => {
    const delta = position.value - index;
    const distance = Math.max(0, Math.abs(delta) - drag.value * 0.075);
    return Math.sign(delta) * Math.min(1, distance) * 100;
  });
  const mask = useAnimatedStyle(() => ({
    transform: [{ translateX: (offset.value + '%') as `${number}%` }],
  }));
  const glyph = useAnimatedStyle(() => ({
    transform: [{ translateX: (-offset.value + '%') as `${number}%` }],
  }));
  return (
    <>
      <View style={[styles.item, styles.neutral]}>
        <TabGlyph index={index} color={colors.textPrimary} />
      </View>
      <Animated.View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[styles.mask, mask]}>
        <Animated.View style={[styles.item, glyph]}>
          <TabGlyph index={index} color={colors.accent} />
        </Animated.View>
      </Animated.View>
    </>
  );
}

function DockItem({ index, selected, position, drag, stretch, onSelect, onHold }: {
  index: number;
  selected: boolean;
  position: SharedValue<number>;
  drag: DerivedValue<number>;
  stretch: SharedValue<number>;
  onSelect: (slot: number) => void;
  onHold: (slot: number) => void;
}) {
  const { colors, isDark, reducedMotion } = useTheme();
  const { label } = items[index];
  const add = index === 2;
  const pressed = useSharedValue(0);
  const animated = useAnimatedStyle(() => {
    const proximity = add ? 0 : Math.max(0, 1 - Math.abs(position.value - index));
    const focus = proximity * proximity * (3 - 2 * proximity);
    const lift = reducedMotion ? 0 : focus * drag.value;
    const flex = reducedMotion ? 0 : focus * stretch.value;
    const press = reducedMotion ? 0 : pressed.value * (1 - lift);
    return {
      transform: [
        { scaleX: 1 + lift * 0.17 + flex * 0.045 - press * 0.055 },
        { scaleY: 1 + lift * 0.19 + flex * 0.015 - press * 0.055 },
      ],
    };
  });
  return (
    <Pressable
      accessibilityRole={add ? 'button' : 'tab'}
      aria-selected={add ? undefined : selected}
      accessibilityState={add ? undefined : { selected }}
      accessibilityLabel={label}
      accessibilityHint={add ? 'Hold to ask Pochette' : undefined}
      onPress={() => onSelect(index)}
      onLongPress={() => onHold(index)}
      onPressIn={() => { if (!reducedMotion) pressed.set(withTiming(1, {duration: 75})); }}
      onPressOut={() => pressed.set(reducedMotion ? 0 : withSpring(0, spring))}
      style={styles.hit}
    >
      <Animated.View pointerEvents="none" style={[styles.item, animated, add && [
        styles.action, {backgroundColor: colors.textPrimary, borderColor: isDark ? '#FFFFFFAB' : '#FFFFFF55'},
      ]]}>
        {add && <LinearGradient colors={['#FFFFFF32', '#FFFFFF00', '#00000010']} style={styles.shine} />}
        {add ? <Plus size={28} strokeWidth={2.35} color={colors.background} />
          : <FilledGlyph index={index} position={position} drag={drag} />}
      </Animated.View>
    </Pressable>
  );
}

function GlassSurface({ blurTarget, blurTargetKey, drag }: Pick<FloatingDockProps, 'blurTarget' | 'blurTargetKey'> & {
  drag: DerivedValue<number>;
}) {
  const tint = useAnimatedStyle(() => ({ opacity: 1 - drag.value * 0.56 }));
  const { isDark } = useTheme();
  const blur = Platform.OS !== 'android' || (Number(Platform.Version) >= 31 && !!blurTarget);
  return (
    <View pointerEvents="none" style={[styles.surface, {
      backgroundColor: blur ? 'transparent' : isDark ? '#18181AF7' : '#FFFFFFF7',
    }]}>
      {blur && <BlurView
        key={Platform.OS === 'android' ? blurTargetKey : undefined}
        blurTarget={blurTarget}
        blurMethod={blurTarget ? 'dimezisBlurViewSdk31Plus' : 'none'}
        intensity={70}
        tint={isDark ? 'dark' : 'light'}
        style={StyleSheet.absoluteFill}
      />}
      <Animated.View style={[StyleSheet.absoluteFill, tint]}>
        <LinearGradient
          colors={isDark ? ['#FFFFFF21', '#18181B99', '#101012B5', '#FFFFFF0D']
            : ['#FFFFFFBA', '#FFFFFF97', '#FFFFFF61', '#15151A0A']}
          locations={[0, 0.06, 0.95, 1]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

export function FloatingDock({ state, navigateToTab, emitter, navigation, blurTarget, blurTargetKey }: FloatingDockProps) {
  const { isDark, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [hidden, setHidden] = useState(() => Platform.OS !== 'web' && Keyboard.isVisible());
  const active = Math.max(0, dockSlots.indexOf(state.routes[state.index]?.name));
  const position = useSharedValue(active);
  const targetPosition = useSharedValue(active);
  const width = useSharedValue(0);
  const dragLift = useSharedValue(0);
  const tapLift = useSharedValue(0);
  // A tap finishes the pan recognizer too. Keep its pulse independent of
  // gesture cleanup so a quick release cannot cancel the glass animation.
  const drag = useDerivedValue(() => reducedMotion ? 0 : Math.max(dragLift.value, tapLift.value));
  const held = useSharedValue(0);
  const stretch = useSharedValue(0);
  const glint = useSharedValue(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setHidden(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setHidden(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (targetPosition.get() === active) return;
    targetPosition.set(active);
    position.set(reducedMotion ? active : withSpring(active, spring));
  }, [active, position, reducedMotion, targetPosition]);

  const select = useCallback((slot: number, fromDrag = false) => {
    if (slot === 2) {
      haptics.medium();
      openTransactionEditor('/transaction/new');
      return;
    }
    const route = state.routes.find(r => r.name === dockSlots[slot]);
    if (!route) return;
    const event = (emitter ?? navigation)?.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event && typeof event === 'object' && 'defaultPrevented' in event && event.defaultPrevented) {
      targetPosition.set(active);
      position.set(reducedMotion ? active : withSpring(active, spring));
      return;
    }
    if (!fromDrag && !reducedMotion) {
      tapLift.set(withSequence(withTiming(1, { duration: 145 }), withSpring(0, spring)));
    }
    if (slot === active) return;
    targetPosition.set(slot);
    position.set(reducedMotion ? slot : withSpring(slot, spring));
    if (!reducedMotion && !fromDrag) {
      // Match the lens deformation to travel, including a redirected spring.
      const direction = Math.sign(slot - active);
      stretch.set(withSequence(withTiming(1, {duration: 85}), withSpring(0, spring)));
      glint.set(withSequence(withTiming(direction, {duration: 90}), withSpring(0, spring)));
    }
    haptics.selection();
    if (navigateToTab) navigateToTab(route.key);
    else navigation?.navigate(route.name);
  }, [active, emitter, glint, navigateToTab, navigation, position, reducedMotion, state.routes, stretch, tapLift, targetPosition]);

  const hold = useCallback((slot: number) => {
    if (slot === 2) {
      haptics.light();
      openScreen('/assistant');
      return;
    }
    const route = state.routes.find(r => r.name === dockSlots[slot]);
    if (route) (emitter ?? navigation)?.emit({ type: 'tabLongPress', target: route.key });
  }, [emitter, navigation, state.routes]);

  // Only a horizontal pan within the dock scrubs. Commit once on release.
  const pan = usePanGesture({
    activeOffsetX: [-9, 9],
    failOffsetY: [-12, 12],
    maxPointers: 1,
    onBegin: (event) => {
      'worklet';
      if (width.value > 0 && Math.round(dockPosition(event.x, width.value)) === active) {
        held.set(reducedMotion ? 1 : withTiming(1, { duration: 80 }));
        dragLift.set(reducedMotion ? 0 : withSpring(1, spring));
      }
    },
    onFinalize: () => {
      'worklet';
      // Also runs on a stationary hold, cancelled touches and failed pans.
      held.set(reducedMotion ? 0 : withTiming(0, { duration: 135 }));
      dragLift.set(reducedMotion ? 0 : withSpring(0, spring));
    },
    onActivate: () => {
      'worklet';
      tapLift.set(0);
      held.set(1);
      dragLift.set(reducedMotion ? 0 : withSpring(1, spring));
    },
    onUpdate: (event) => {
      'worklet';
      const next = dockPosition(event.x, width.value);
      position.set(reducedMotion ? dockDestination(next, active) : next);
      const velocity = reducedMotion ? 0 : Math.max(-1, Math.min(1, event.velocityX / 1300));
      stretch.set(Math.abs(velocity));
      glint.set(velocity);
    },
    onDeactivate: (event) => {
      'worklet';
      const slot = event.canceled || event.y < -28 || event.y > 84 || !width.value
        ? active : dockDestination(dockPosition(event.x, width.value), active);
      stretch.set(reducedMotion ? 0 : withSpring(0, spring));
      glint.set(reducedMotion ? 0 : withSpring(0, spring));
      targetPosition.set(slot);
      position.set(reducedMotion ? slot : withSpring(slot, spring));
      if (slot !== active) scheduleOnRN(select, slot, true);
    },
  });
  const restingFill = useAnimatedStyle(() => ({ opacity: 1 - Math.max(held.value, drag.value) * 0.84 }));
  const reflection = useAnimatedStyle(() => ({
    opacity: 0.18 + 0.53 * drag.value + 0.18 * stretch.value,
    transform: [{ translateX: glint.value * 5 + (position.value - 2) * drag.value * 2 }],
  }));
  const indicator = useAnimatedStyle(() => {
    // Round out the lens as it meets either end, keeping the center on the glyph.
    const edge = Math.max(0, Math.abs(position.value - 2) - 1);
    const curve = edge * edge * (3 - 2 * edge) * drag.value;
    return {
      transform: [
        { translateX: position.value * width.value / 5 },
        { scaleX: 1 + drag.value * 0.20 + stretch.value * 0.105 - curve * 0.04 },
        { scaleY: 1 + drag.value * 0.40 - stretch.value * 0.055 + curve * 0.045 },
      ],
    };
  });

  if (hidden) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrapper, {
      bottom: dockBottom(insets.bottom), left: Math.max(16, insets.left), right: Math.max(16, insets.right),
    }]}>
      <View style={[styles.dock, {
        boxShadow: isDark ? '0 5px 18px rgba(0,0,0,0.33)' : '0 4px 18px rgba(0,0,0,0.13)',
      }]}>
        <GlassSurface drag={drag} blurTarget={blurTarget} blurTargetKey={blurTargetKey} />
        <GestureDetector gesture={pan} touchAction="none">
          <Animated.View collapsable={false} style={styles.track} onLayout={e => width.set(e.nativeEvent.layout.width)}>
            <Animated.View pointerEvents="none" style={[styles.pill, {
              boxShadow: isDark ? '0 2px 6px rgba(0,0,0,0.22)' : '0 2px 5px rgba(0,0,0,0.08)',
            }, indicator]}>
              <Animated.View style={[StyleSheet.absoluteFill, {
                backgroundColor: isDark ? '#FFFFFF24' : '#09090B14',
              }, restingFill]} />
              <Animated.View style={[styles.reflection, reflection]}>
                <LinearGradient
                  start={{x: 0.35, y: 0}} end={{x: 0.65, y: 1}}
                  colors={isDark ? ['#FFFFFF99', '#FFFFFF23', '#FFFFFF00', '#FFFFFF00', '#FFFFFF19', '#FFFFFF75']
                    : ['#FFFFFFCA', '#16161C1F', '#FFFFFF00', '#FFFFFF00', '#16161C18', '#FFFFFFA8']}
                  locations={[0, 0.08, 0.24, 0.76, 0.93, 1]}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </Animated.View>
            {items.map((item, index) => <DockItem key={item.label} index={index}
              selected={active === index} position={position} drag={drag} stretch={stretch}
              onSelect={select} onHold={hold} />)}
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { position: 'absolute', alignItems: 'center', zIndex: 40 },
  dock: { width: '100%', maxWidth: 460, height: 66, borderRadius: 33, padding: 5 },
  surface: { ...StyleSheet.absoluteFill, borderRadius: 33, overflow: 'hidden' },
  track: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '20%', borderRadius: 28, overflow: 'hidden' },
  reflection: { ...StyleSheet.absoluteFill, left: -10, right: -10 },
  hit: { flex: 1, height: '100%', justifyContent: 'center', alignItems: 'center' },
  item: { width: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  neutral: { opacity: 0.7 },
  mask: { ...StyleSheet.absoluteFill, overflow: 'hidden', justifyContent: 'center' },
  label: { fontSize: 10.5, lineHeight: 14, fontWeight: '600', includeFontPadding: false },
  action: { width: 54, maxWidth: '100%', aspectRatio: 1, borderRadius: 27, borderWidth: 1, marginTop: -3 },
  shine: { ...StyleSheet.absoluteFill, borderRadius: 27 },
});
