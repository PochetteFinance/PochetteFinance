import { SelectionLabel } from './SelectionLabel';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import type { DatePeriodPreset } from '@/types/domain';
import { useTheme, MOTION, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { haptics } from '@/utils/haptics';
import { SegmentedControl } from './Primitives';

export type SelectablePeriodPreset = Exclude<DatePeriodPreset, 'custom'>;

const PERIOD_OPTIONS: readonly { value: SelectablePeriodPreset; label: string }[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
];

export interface PeriodSelectorProps {
  preset: SelectablePeriodPreset;
  onPresetChange: (preset: SelectablePeriodPreset) => void;
  label: string;
  offset: number;
  onOffsetChange: (nextOffset: number) => void;
  allowFuture?: boolean;
  variant?: 'segmented' | 'plain';
  style?: StyleProp<ViewStyle>;
}

export function PeriodSelector({
  preset,
  onPresetChange,
  label,
  offset,
  onOffsetChange,
  allowFuture = false,
  variant = 'segmented',
  style,
}: PeriodSelectorProps) {
  const { colors, reducedMotion } = useTheme();
  const canGoForward = allowFuture || offset < 0;
  const activeIdx = Math.max(0, PERIOD_OPTIONS.findIndex((o) => o.value === preset));
  const trackWidth = useSharedValue(0);
  const pillIndex = useSharedValue(activeIdx);

  useEffect(() => {
    if (reducedMotion) {
      pillIndex.set(activeIdx);
    } else {
      pillIndex.set(withSpring(activeIdx, MOTION.springSnappy));
    }
  }, [activeIdx, pillIndex, reducedMotion]);

  const slidingPillStyle = useAnimatedStyle(() => {
    const slotW = trackWidth.value / PERIOD_OPTIONS.length;
    if (slotW <= 0) return { opacity: 0, width: 0 };
    return {
      opacity: 1,
      width: Math.max(0, slotW - 10),
      transform: [{ translateX: pillIndex.value * slotW + 5 }],
    };
  });

  return (
    <View style={[styles.container, style]}>
      {variant === 'plain' ? (
        <View
          style={styles.periodOptions}
          onLayout={(e) => trackWidth.set(e.nativeEvent.layout.width)}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.slidingPill,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.borderStrong,
              },
              slidingPillStyle,
            ]}
          />
          {PERIOD_OPTIONS.map((option, idx) => {
            const active = preset === option.value;
            return (
              <React.Fragment key={option.value}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    haptics.selection();
                    onPresetChange(option.value);
                    onOffsetChange(0);
                  }}
                  style={styles.periodOption}
                >
                  <SelectionLabel
                    selected={active}
                    style={[TYPOGRAPHY.callout, { color: colors.textTertiary, fontWeight: '500' }]}
                    selectedStyle={{ color: colors.textPrimary, fontWeight: '700' }}
                  >
                    {option.label}
                  </SelectionLabel>
                </Pressable>
                {idx < PERIOD_OPTIONS.length - 1 ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.periodDivider,
                      {
                        backgroundColor: colors.borderStrong,
                        opacity: active || activeIdx === idx + 1 ? 0.25 : 0.9,
                      },
                    ]}
                  />
                ) : null}
              </React.Fragment>
            );
          })}
        </View>
      ) : <SegmentedControl
        options={PERIOD_OPTIONS}
        value={preset}
        onChange={(next) => {
          onPresetChange(next);
          if (offset !== 0) onOffsetChange(0);
        }}
        size="sm"
      />}

      <View style={styles.navRow}>
        <Pressable
          onPress={() => {
            haptics.selection();
            onOffsetChange(offset - 1);
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Previous period"
          style={[
            styles.arrowBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <ChevronLeft size={17} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>

        <Pressable
          onPress={() => {
            if (offset !== 0) {
              haptics.selection();
              onOffsetChange(0);
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={`Selected period ${label}`}
          style={styles.labelWrap}
        >
          <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]} numberOfLines={1}>
            {label}
          </Text>
          {offset !== 0 ? (
            <Text style={[styles.resetHint, { color: colors.accent }]}>Tap for current</Text>
          ) : null}
        </Pressable>

        <Pressable
          onPress={() => {
            if (!canGoForward) return;
            haptics.selection();
            onOffsetChange(offset + 1);
          }}
          disabled={!canGoForward}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Next period"
          style={[
            styles.arrowBtn,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: canGoForward ? 1 : 0.35,
            },
          ]}
        >
          <ChevronRight size={17} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  periodOptions: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  slidingPill: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 0,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  periodOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
  },
  periodDivider: {
    width: 1.5,
    height: 16,
    borderRadius: 1,
  },
  container: {
    gap: 10,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  arrowBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
  },
  resetHint: {
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 1,
  },
});
