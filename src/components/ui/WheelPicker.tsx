import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Check, ChevronDown, Clock } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { MORPH_FIELD_COLLAPSED_HEIGHT, MorphingField } from '@/components/ui/MorphingField';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export const WHEEL_ITEM_HEIGHT = 40;
const VISIBLE_ITEMS = 5;
export const WHEEL_HEIGHT = WHEEL_ITEM_HEIGHT * VISIBLE_ITEMS;
const PAD_VERTICAL = WHEEL_ITEM_HEIGHT * 2;

export interface WheelOption<T extends string | number> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface WheelRowProps {
  index: number;
  label: string;
  disabled?: boolean;
  tabular?: boolean;
  align?: 'left' | 'center' | 'right';
  scrollY: SharedValue<number>;
  textColor: string;
  mutedColor: string;
  onPress: (index: number) => void;
}

const WheelRow = React.memo(function WheelRow({
  index,
  label,
  disabled = false,
  tabular = false,
  align = 'center',
  scrollY,
  textColor,
  mutedColor,
  onPress,
}: WheelRowProps) {
  const animStyle = useAnimatedStyle(() => {
    const distance = Math.abs(scrollY.value / WHEEL_ITEM_HEIGHT - index);
    const opacity = interpolate(
      distance,
      [0, 1, 2, 2.5],
      [disabled ? 0.35 : 1, disabled ? 0.22 : 0.52, disabled ? 0.14 : 0.24, 0.08],
      Extrapolation.CLAMP,
    );
    const scale = interpolate(
      distance,
      [0, 1, 2],
      [1, 0.91, 0.83],
      Extrapolation.CLAMP,
    );
    return {
      opacity,
      transform: [{ scale }],
    };
  }, [disabled, index, scrollY]);

  return (
    <Pressable
      disabled={disabled}
      onPress={() => onPress(index)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.row,
        align === 'left'
          ? { alignItems: 'flex-start', paddingLeft: 14 }
          : align === 'right'
            ? { alignItems: 'flex-end', paddingRight: 14 }
            : { alignItems: 'center' },
      ]}
    >
      <Animated.View style={animStyle}>
        <Text
          style={[
            styles.rowText,
            tabular && TABULAR_NUMS,
            { color: disabled ? mutedColor : textColor },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

export interface WheelColumnProps<T extends string | number> {
  options: readonly WheelOption<T>[];
  value: T;
  onChange: (value: T) => void;
  tabular?: boolean;
  align?: 'left' | 'center' | 'right';
  flex?: number;
  accessibilityLabel?: string;
}

/**
 * Single vertical cylindrical wheel column with inertial snapping,
 * smooth 3D-like scale/opacity falloff, and notch haptic ticks.
 */
export function WheelColumn<T extends string | number>({
  options,
  value,
  onChange,
  tabular = false,
  align = 'center',
  flex = 1,
  accessibilityLabel,
}: WheelColumnProps<T>) {
  const { colors } = useTheme();
  const scrollRef = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);

  const selectedIndex = useMemo(() => {
    const idx = options.findIndex((o) => o.value === value);
    return idx >= 0 ? idx : 0;
  }, [options, value]);

  const scrollY = useSharedValue(selectedIndex * WHEEL_ITEM_HEIGHT);
  const lastTickIndexSV = useSharedValue(selectedIndex);
  const optionCountSV = useSharedValue(options.length);
  const didInitialScrollRef = useRef(false);
  const lastCommittedIndexRef = useRef(selectedIndex);

  useEffect(() => {
    optionCountSV.set(options.length);
  }, [optionCountSV, options.length]);

  // Sync wheel position when external value changes (e.g. year change clamping month)
  useEffect(() => {
    if (!didInitialScrollRef.current) return;
    if (selectedIndex === lastCommittedIndexRef.current) return;
    lastCommittedIndexRef.current = selectedIndex;
    lastTickIndexSV.set(selectedIndex);
    scrollRef.current?.scrollTo({
      y: selectedIndex * WHEEL_ITEM_HEIGHT,
      animated: true,
    });
  }, [lastTickIndexSV, selectedIndex]);

  const triggerTick = useCallback(() => {
    haptics.selection();
  }, []);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      scrollY.set(y);
      const maxIdx = Math.max(0, optionCountSV.value - 1);
      const idx = Math.max(0, Math.min(maxIdx, Math.round(y / WHEEL_ITEM_HEIGHT)));
      if (idx !== lastTickIndexSV.value) {
        lastTickIndexSV.set(idx);
        scheduleOnRN(triggerTick);
      }
    },
  });

  const commitOffset = useCallback(
    (offsetY: number) => {
      if (options.length === 0) return;
      const rawIdx = Math.max(
        0,
        Math.min(options.length - 1, Math.round(offsetY / WHEEL_ITEM_HEIGHT)),
      );
      let targetIdx = rawIdx;
      // If landed on a disabled option, snap to the nearest enabled option
      if (options[targetIdx]?.disabled) {
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 0; i < options.length; i += 1) {
          if (!options[i].disabled) {
            const dist = Math.abs(i - rawIdx);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = i;
            }
          }
        }
        if (bestIdx >= 0) {
          targetIdx = bestIdx;
          scrollRef.current?.scrollTo({
            y: targetIdx * WHEEL_ITEM_HEIGHT,
            animated: true,
          });
        } else {
          return;
        }
      }
      lastCommittedIndexRef.current = targetIdx;
      const chosen = options[targetIdx];
      if (chosen && chosen.value !== value) {
        onChange(chosen.value);
      }
    },
    [onChange, options, value],
  );

  const handleMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      commitOffset(e.nativeEvent.contentOffset.y);
    },
    [commitOffset],
  );

  const handleScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const velY = Math.abs(e.nativeEvent.velocity?.y ?? 0);
      if (velY < 0.05) {
        commitOffset(e.nativeEvent.contentOffset.y);
      }
    },
    [commitOffset],
  );

  const handleRowPress = useCallback(
    (index: number) => {
      const target = options[index];
      if (!target || target.disabled) return;
      haptics.selection();
      lastCommittedIndexRef.current = index;
      lastTickIndexSV.set(index);
      scrollRef.current?.scrollTo({
        y: index * WHEEL_ITEM_HEIGHT,
        animated: true,
      });
      if (target.value !== value) {
        onChange(target.value);
      }
    },
    [lastTickIndexSV, onChange, options, value],
  );

  const handleLayout = useCallback(() => {
    if (didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;
    const y = selectedIndex * WHEEL_ITEM_HEIGHT;
    scrollY.set(y);
    lastTickIndexSV.set(selectedIndex);
    lastCommittedIndexRef.current = selectedIndex;
    scrollRef.current?.scrollTo({ y, animated: false });
  }, [lastTickIndexSV, scrollY, selectedIndex]);

  return (
    <View style={[styles.column, { flex }]} accessibilityLabel={accessibilityLabel}>
      <Animated.ScrollView
        ref={scrollRef}
        onLayout={handleLayout}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={handleMomentumEnd}
        onScrollEndDrag={handleScrollEndDrag}
        snapToInterval={WHEEL_ITEM_HEIGHT}
        decelerationRate={Platform.OS === 'ios' ? 'fast' : 0.92}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        bounces
        contentOffset={{ x: 0, y: selectedIndex * WHEEL_ITEM_HEIGHT }}
        contentContainerStyle={styles.scrollContent}
      >
        {options.map((opt, idx) => (
          <WheelRow
            key={String(opt.value)}
            index={idx}
            label={opt.label}
            disabled={opt.disabled}
            tabular={tabular}
            align={align}
            scrollY={scrollY}
            textColor={colors.textPrimary}
            mutedColor={colors.textTertiary}
            onPress={handleRowPress}
          />
        ))}
      </Animated.ScrollView>
    </View>
  );
}

/**
 * Container framing one or more `WheelColumn`s with an iOS-style centered
 * selection highlight band.
 */
export function WheelContainer({
  children,
  highlightColor,
}: {
  children: React.ReactNode;
  highlightColor?: string;
}) {
  const { colors, isDark } = useTheme();
  const bandBg =
    highlightColor ?? (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)');

  return (
    <View style={styles.wheelFrame}>
      <View
        pointerEvents="none"
        style={[
          styles.selectionBand,
          {
            backgroundColor: bandBg,
            borderColor: colors.hairline,
          },
        ]}
      />
      <View style={styles.columnsRow}>{children}</View>
    </View>
  );
}

const HOURS: readonly WheelOption<number>[] = Array.from({ length: 24 }, (_, i) => ({
  value: i,
  label: String(i).padStart(2, '0'),
}));

const MINUTES: readonly WheelOption<number>[] = Array.from({ length: 60 }, (_, i) => ({
  value: i,
  label: String(i).padStart(2, '0'),
}));

function parseTimeStr(value: string): { hour: number; minute: number } {
  const [hRaw, mRaw] = value.split(':').map(Number);
  const hour = Number.isFinite(hRaw) ? Math.max(0, Math.min(23, hRaw)) : 12;
  const minute = Number.isFinite(mRaw) ? Math.max(0, Math.min(59, mRaw)) : 0;
  return { hour, minute };
}

export interface TimeWheelFieldProps {
  label?: string;
  value: string; // HH:MM
  onChange: (nextTime: string) => void;
  containerStyle?: import('react-native').StyleProp<import('react-native').ViewStyle>;
}

/**
 * Tappable time field matching `CalendarDateField` that morphs smoothly in-place
 * into a 2-column iPhone-style Hour : Minute wheel roller using `MorphingField`.
 */
export function TimeWheelField({
  label = 'Time',
  value,
  onChange,
  containerStyle,
}: TimeWheelFieldProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const parsed = parseTimeStr(value);
  const [draftHour, setDraftHour] = useState(parsed.hour);
  const [draftMinute, setDraftMinute] = useState(parsed.minute);

  const displayStr = `${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')}`;
  const draftStr = `${String(draftHour).padStart(2, '0')}:${String(draftMinute).padStart(2, '0')}`;

  const handleOpen = () => {
    haptics.selection();
    const cur = parseTimeStr(value);
    setDraftHour(cur.hour);
    setDraftMinute(cur.minute);
    setOpen(true);
  };

  const handleConfirm = () => {
    haptics.selection();
    onChange(draftStr);
    setOpen(false);
  };

  const handleNow = () => {
    haptics.selection();
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    setDraftHour(h);
    setDraftMinute(m);
    onChange(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    setOpen(false);
  };

  return (
    <MorphingField
      label={label}
      open={open}
      onClose={handleConfirm}
      closeLabel="Done"
      estimatedExpandedHeight={254}
      containerStyle={containerStyle}
      trigger={
        <Pressable
          onPress={handleOpen}
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${displayStr}`}
          style={styles.timeTrigger}
        >
          <Clock size={16} color={colors.textSecondary} strokeWidth={1.9} />
          <Text
            style={[
              TYPOGRAPHY.bodyMedium,
              TABULAR_NUMS,
              { color: colors.textPrimary, flex: 1 },
            ]}
            numberOfLines={1}
          >
            {displayStr}
          </Text>
          <ChevronDown size={16} color={colors.textTertiary} strokeWidth={2} />
        </Pressable>
      }
    >
      <View style={styles.timeExpanded}>
        <View style={styles.timeHeader}>
          <Pressable
            onPress={handleNow}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Set time to now"
            style={({ pressed }) => [
              styles.nowChip,
              {
                backgroundColor: colors.accentSoft,
                borderColor: colors.accent,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
              Now
            </Text>
          </Pressable>

          <Text style={[TYPOGRAPHY.callout, TABULAR_NUMS, { color: colors.textPrimary, fontWeight: '700' }]}>
            {draftStr}
          </Text>

          <Pressable
            onPress={handleConfirm}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Confirm time"
            style={({ pressed }) => [
              styles.confirmBtn,
              { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Check size={15} color={colors.onAccent} strokeWidth={2.6} />
          </Pressable>
        </View>

        <WheelContainer>
          <WheelColumn
            options={HOURS}
            value={draftHour}
            onChange={(h) => {
              setDraftHour(h);
              onChange(`${String(h).padStart(2, '0')}:${String(draftMinute).padStart(2, '0')}`);
            }}
            tabular
            accessibilityLabel="Hour"
          />
          <View style={styles.colonWrap} pointerEvents="none">
            <Text style={[styles.colonText, { color: colors.textSecondary }]}>:</Text>
          </View>
          <WheelColumn
            options={MINUTES}
            value={draftMinute}
            onChange={(m) => {
              setDraftMinute(m);
              onChange(`${String(draftHour).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
            }}
            tabular
            accessibilityLabel="Minute"
          />
        </WheelContainer>
      </View>
    </MorphingField>
  );
}

const styles = StyleSheet.create({
  wheelFrame: {
    height: WHEEL_HEIGHT,
    width: '100%',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  selectionBand: {
    position: 'absolute',
    left: 4,
    right: 4,
    top: PAD_VERTICAL,
    height: WHEEL_ITEM_HEIGHT,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  columnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: WHEEL_HEIGHT,
    width: '100%',
  },
  column: {
    height: WHEEL_HEIGHT,
  },
  scrollContent: {
    paddingVertical: PAD_VERTICAL,
  },
  row: {
    height: WHEEL_ITEM_HEIGHT,
    justifyContent: 'center',
  },
  rowText: {
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
  },
  colonWrap: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
    height: WHEEL_HEIGHT,
  },
  colonText: {
    fontSize: 20,
    fontWeight: '700',
    marginTop: -2,
  },
  timeTrigger: {
    height: MORPH_FIELD_COLLAPSED_HEIGHT,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timeExpanded: {
    padding: SPACING.sm,
    gap: 6,
  },
  timeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  nowChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  confirmBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
