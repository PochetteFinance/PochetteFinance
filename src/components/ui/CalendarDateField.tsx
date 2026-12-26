import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { toDateKey } from '@/utils/date';
import { haptics } from '@/utils/haptics';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (y && m && d) return new Date(y, m - 1, d);
  return new Date();
}

function formatFriendlyDate(dateKey: string): string {
  const todayKey = toDateKey(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toDateKey(yesterday);

  const d = parseDateKey(dateKey);
  const short = `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`;
  if (dateKey === todayKey) return `Today, ${short}`;
  if (dateKey === yesterdayKey) return `Yesterday, ${short}`;
  return short;
}

export interface CalendarDateFieldProps {
  label?: string;
  value: string; // YYYY-MM-DD or '' when optional/empty
  onChange: (dateKey: string) => void;
  /** Disallow selecting dates after today. Default: true */
  maxToday?: boolean;
  /** Optional earliest selectable date (YYYY-MM-DD) */
  minDate?: string;
  /** Placeholder shown when value is empty */
  placeholder?: string;
  /** Allow clearing the date back to '' */
  clearable?: boolean;
  /** Start with the calendar expanded */
  defaultOpen?: boolean;
  /** Render only the calendar grid without the collapsible trigger row (e.g. inside a dialog) */
  embedded?: boolean;
  showShortcuts?: boolean;
}

/**
 * Tappable date field that opens a clean inline interactive monthly calendar grid.
 */
export function CalendarDateField({
  label = 'Date',
  value,
  onChange,
  maxToday = true,
  minDate,
  placeholder = 'Select date',
  clearable = false,
  defaultOpen = false,
  embedded = false,
  showShortcuts = true,
}: CalendarDateFieldProps) {
  const { colors, reducedMotion } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const [rendered, setRendered] = useState(defaultOpen);
  const [measuredHeight, setMeasuredHeight] = useState(showShortcuts ? 306 : 264);

  const expandProgress = useSharedValue(defaultOpen ? 1 : 0);
  const targetHeightSV = useSharedValue(showShortcuts ? 306 : 264);

  const finishClose = useCallback(() => {
    setRendered(false);
  }, []);

  if (open && !rendered) {
    setRendered(true);
  } else if (!open && rendered && reducedMotion) {
    setRendered(false);
  }

  useEffect(() => {
    if (open) {
      expandProgress.value = withTiming(1, {
        duration: reducedMotion ? 100 : 250,
        easing: Easing.out(Easing.cubic),
      });
    } else if (rendered) {
      if (reducedMotion) {
        expandProgress.value = 0;
      } else {
        expandProgress.value = withTiming(
          0,
          {
            duration: 210,
            easing: Easing.out(Easing.cubic),
          },
          (finished) => {
            if (finished) scheduleOnRN(finishClose);
          },
        );
      }
    }
  }, [open, rendered, reducedMotion, expandProgress, finishClose]);

  useEffect(() => {
    targetHeightSV.value = withTiming(measuredHeight, {
      duration: reducedMotion ? 80 : 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [measuredHeight, reducedMotion, targetHeightSV]);

  const accordionStyle = useAnimatedStyle(() => ({
    height: expandProgress.value * targetHeightSV.value,
    opacity: expandProgress.value,
    marginTop: expandProgress.value * 4,
  }));

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${expandProgress.value * 180}deg` }],
  }));

  const hasValue = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const selectedDate = useMemo(
    () => parseDateKey(hasValue ? value : (minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) ? minDate : toDateKey(new Date()))),
    [hasValue, value, minDate],
  );
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());
  const [pickerMode, setPickerMode] = useState<'days' | 'months' | 'years'>('days');
  const [yearPageStart, setYearPageStart] = useState(() => selectedDate.getFullYear() - 5);

  const today = new Date();
  const todayKey = toDateKey(today);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const minYear = minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) ? Number(minDate.slice(0, 4)) : null;
  const minMonth = minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) ? Number(minDate.slice(5, 7)) - 1 : null;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toDateKey(yesterday);
  const isAllowed = (key: string) => (!maxToday || key <= todayKey) && (!minDate || key >= minDate);
  const isYearDisabled = (year: number) =>
    (maxToday && year > currentYear) || (minYear !== null && year < minYear);
  const isMonthDisabled = (year: number, month: number) =>
    (maxToday && (year > currentYear || (year === currentYear && month > currentMonth))) ||
    (minYear !== null &&
      minMonth !== null &&
      (year < minYear || (year === minYear && month < minMonth)));

  const weeks = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const startOffset = (firstOfMonth.getDay() + 6) % 7;

    const cells: (string | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      cells.push(`${viewYear}-${mm}-${dd}`);
    }
    const targetCells = embedded ? 42 : Math.ceil(cells.length / 7) * 7;
    while (cells.length < targetCells) cells.push(null);

    const rows: (string | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [embedded, viewMonth, viewYear]);

  const shiftMonth = useCallback((delta: -1 | 1) => {
    haptics.selection();
    setViewYear((y) => {
      const next = new Date(y, viewMonth + delta, 1);
      setViewMonth(next.getMonth());
      return next.getFullYear();
    });
  }, [viewMonth]);

  const monthSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-18, 18])
        .failOffsetY([-16, 16])
        .onEnd((e) => {
          'worklet';
          if (e.translationX < -36 || (e.translationX < -16 && e.velocityX < -350)) {
            scheduleOnRN(shiftMonth, 1);
          } else if (e.translationX > 36 || (e.translationX > 16 && e.velocityX > 350)) {
            scheduleOnRN(shiftMonth, -1);
          }
        }),
    [shiftMonth],
  );

  const handleToggle = () => {
    haptics.selection();
    if (!open) {
      Keyboard.dismiss();
      const baseKey = hasValue
        ? value
        : minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate)
          ? minDate
          : toDateKey(new Date());
      const d = parseDateKey(baseKey);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
      setYearPageStart(d.getFullYear() - 5);
      setPickerMode('days');
    } else {
      setPickerMode('days');
    }
    setOpen((prev) => !prev);
  };

  const handleSelectDay = (key: string) => {
    if (!isAllowed(key)) return;
    haptics.selection();
    onChange(key);
    setPickerMode('days');
    setOpen(false);
  };

  const openMonthPicker = () => {
    haptics.selection();
    setPickerMode((prev) => (prev === 'months' ? 'days' : 'months'));
  };

  const openYearPicker = () => {
    haptics.selection();
    setYearPageStart(viewYear - 5);
    setPickerMode((prev) => (prev === 'years' ? 'days' : 'years'));
  };

  const handleHeaderPrev = () => {
    if (pickerMode === 'years') {
      haptics.selection();
      setYearPageStart((start) => start - 12);
    } else if (pickerMode === 'months') {
      haptics.selection();
      setViewYear((y) => y - 1);
    } else {
      shiftMonth(-1);
    }
  };

  const handleHeaderNext = () => {
    if (pickerMode === 'years') {
      haptics.selection();
      setYearPageStart((start) => start + 12);
    } else if (pickerMode === 'months') {
      haptics.selection();
      setViewYear((y) => y + 1);
    } else {
      shiftMonth(1);
    }
  };

  const jumpQuick = (daysAgo: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const key = toDateKey(d);
    if (!isAllowed(key)) return;
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    handleSelectDay(key);
  };

  const calendarCard = (
    <View
      onLayout={
        embedded
          ? undefined
          : (e) => {
              const h = Math.ceil(e.nativeEvent.layout.height);
              if (h > 0 && Math.abs(h - measuredHeight) > 2) {
                setMeasuredHeight(h);
              }
            }
      }
      style={[
        styles.calendarCard,
        embedded
          ? styles.calendarEmbedded
          : [
              styles.calendarMeasureBox,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong },
            ],
      ]}
    >
      {/* Header: Prev / Tappable Month & Year / Next */}
      <View style={styles.calHeader}>
        <Pressable
          onPress={handleHeaderPrev}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={
            pickerMode === 'years'
              ? 'Previous years'
              : pickerMode === 'months'
                ? 'Previous year'
                : 'Previous month'
          }
          style={[styles.calNavBtn, { backgroundColor: colors.surface }]}
        >
          <ChevronLeft size={16} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>

        {pickerMode === 'days' ? (
          <View style={styles.headerTitleRow}>
            <Pressable
              onPress={openMonthPicker}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Change month, currently ${MONTHS[viewMonth]}`}
              style={({ pressed }) => [
                styles.headerPill,
                { backgroundColor: pressed ? colors.surfacePressed : colors.surface },
              ]}
            >
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
                {MONTHS[viewMonth]}
              </Text>
              <ChevronDown size={12} color={colors.textTertiary} strokeWidth={2.4} />
            </Pressable>
            <Pressable
              onPress={openYearPicker}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Change year, currently ${viewYear}`}
              style={({ pressed }) => [
                styles.headerPill,
                { backgroundColor: pressed ? colors.surfacePressed : colors.surface },
              ]}
            >
              <Text
                style={[
                  TYPOGRAPHY.callout,
                  TABULAR_NUMS,
                  { color: colors.textPrimary, fontWeight: '700' },
                ]}
              >
                {viewYear}
              </Text>
              <ChevronDown size={12} color={colors.textTertiary} strokeWidth={2.4} />
            </Pressable>
          </View>
        ) : pickerMode === 'months' ? (
          <Pressable
            onPress={openYearPicker}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Change year, currently ${viewYear}`}
            style={({ pressed }) => [
              styles.headerPill,
              { backgroundColor: pressed ? colors.surfacePressed : colors.surface },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.callout,
                TABULAR_NUMS,
                { color: colors.textPrimary, fontWeight: '700' },
              ]}
            >
              {viewYear}
            </Text>
            <ChevronDown size={12} color={colors.textTertiary} strokeWidth={2.4} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => {
              haptics.selection();
              setPickerMode('days');
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Back to calendar days"
            style={({ pressed }) => [
              styles.headerPill,
              { backgroundColor: pressed ? colors.surfacePressed : colors.surface },
            ]}
          >
            <Text
              style={[
                TYPOGRAPHY.callout,
                TABULAR_NUMS,
                { color: colors.textPrimary, fontWeight: '700' },
              ]}
            >
              {yearPageStart} – {yearPageStart + 11}
            </Text>
          </Pressable>
        )}

        <Pressable
          onPress={handleHeaderNext}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={
            pickerMode === 'years'
              ? 'Next years'
              : pickerMode === 'months'
                ? 'Next year'
                : 'Next month'
          }
          style={[styles.calNavBtn, { backgroundColor: colors.surface }]}
        >
          <ChevronRight size={16} color={colors.textPrimary} strokeWidth={2} />
        </Pressable>
      </View>

      {pickerMode === 'months' ? (
        <View style={styles.pickerGrid}>
          {MONTHS.map((name, idx) => {
            const isSelected = idx === viewMonth;
            const isCurrent = viewYear === currentYear && idx === currentMonth;
            const disabled = isMonthDisabled(viewYear, idx);
            return (
              <Pressable
                key={name}
                disabled={disabled}
                onPress={() => {
                  haptics.selection();
                  setViewMonth(idx);
                  setPickerMode('days');
                }}
                accessibilityRole="button"
                accessibilityLabel={name}
                accessibilityState={{ selected: isSelected, disabled }}
                style={[
                  styles.pickerCell,
                  {
                    backgroundColor: isSelected ? colors.accent : colors.surface,
                    borderColor: !isSelected && isCurrent ? colors.accent : colors.border,
                    opacity: disabled ? 0.35 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    {
                      color: isSelected
                        ? colors.onAccent
                        : disabled
                          ? colors.textTertiary
                          : colors.textPrimary,
                      fontWeight: isSelected || isCurrent ? '700' : '500',
                    },
                  ]}
                >
                  {name.slice(0, 3)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : pickerMode === 'years' ? (
        <View style={styles.pickerGrid}>
          {Array.from({ length: 12 }, (_, i) => yearPageStart + i).map((yr) => {
            const isSelected = yr === viewYear;
            const isCurrent = yr === currentYear;
            const disabled = isYearDisabled(yr);
            return (
              <Pressable
                key={yr}
                disabled={disabled}
                onPress={() => {
                  haptics.selection();
                  setViewYear(yr);
                  if (maxToday && yr === currentYear && viewMonth > currentMonth) {
                    setViewMonth(currentMonth);
                  } else if (minYear !== null && minMonth !== null && yr === minYear && viewMonth < minMonth) {
                    setViewMonth(minMonth);
                  }
                  setPickerMode('months');
                }}
                accessibilityRole="button"
                accessibilityLabel={String(yr)}
                accessibilityState={{ selected: isSelected, disabled }}
                style={[
                  styles.pickerCell,
                  {
                    backgroundColor: isSelected ? colors.accent : colors.surface,
                    borderColor: !isSelected && isCurrent ? colors.accent : colors.border,
                    opacity: disabled ? 0.35 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    TABULAR_NUMS,
                    {
                      color: isSelected
                        ? colors.onAccent
                        : disabled
                          ? colors.textTertiary
                          : colors.textPrimary,
                      fontWeight: isSelected || isCurrent ? '700' : '500',
                    },
                  ]}
                >
                  {yr}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <>
      {/* Weekday Headers */}
      <View style={styles.weekRow}>
        {WEEKDAYS.map((wd) => (
          <View key={wd} style={styles.dayCell}>
            <Text style={[styles.weekdayText, { color: colors.textTertiary }]}>{wd}</Text>
          </View>
        ))}
      </View>

      {/* Day Grid — explicit 7-column rows prevent percentage-wrap jitter on mount */}
      <GestureDetector gesture={monthSwipeGesture}>
        <View style={styles.daysGrid}>
          {weeks.map((week, rowIdx) => (
            <View key={`week-${rowIdx}`} style={styles.weekRow}>
              {week.map((cellKey, colIdx) => {
                if (!cellKey) {
                  return <View key={`empty-${rowIdx}-${colIdx}`} style={styles.dayCell} />;
                }
                const dayNum = Number(cellKey.slice(8, 10));
                const isSelected = hasValue && cellKey === value;
                const isToday = cellKey === todayKey;
                const isDisabled = !isAllowed(cellKey);

                return (
                  <View key={cellKey} style={styles.dayCell}>
                    <Pressable
                      disabled={isDisabled}
                      onPress={() => handleSelectDay(cellKey)}
                      accessibilityRole="button"
                      accessibilityLabel={cellKey}
                      accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                      style={[
                        styles.dayBtn,
                        isSelected && { backgroundColor: colors.accent },
                        !isSelected && isToday && { borderWidth: 1, borderColor: colors.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          TABULAR_NUMS,
                          {
                            color: isSelected
                              ? colors.onAccent
                              : isDisabled
                                ? colors.textTertiary
                                : colors.textPrimary,
                            opacity: isDisabled ? 0.35 : 1,
                            fontWeight: isSelected || isToday ? '700' : '500',
                          },
                        ]}
                      >
                        {dayNum}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </GestureDetector>
        </>
      )}

      {/* Quick Footer Shortcuts */}
      {showShortcuts && (isAllowed(yesterdayKey) || isAllowed(todayKey)) ? <View style={[styles.calFooter, { borderTopColor: colors.hairline }]}>
        {isAllowed(yesterdayKey) && <Pressable
          onPress={() => jumpQuick(1)}
          accessibilityRole="button"
          style={[styles.quickShortcut, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
            Yesterday
          </Text>
        </Pressable>}
        {isAllowed(todayKey) && <Pressable
          onPress={() => jumpQuick(0)}
          accessibilityRole="button"
          style={[styles.quickShortcut, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}
        >
          <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
            Today
          </Text>
        </Pressable>}
      </View> : null}
    </View>
  );

  if (embedded) {
    return calendarCard;
  }

  return (
    <View style={styles.root}>
      {label ? (
        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
          {label}
        </Text>
      ) : null}

      <Pressable
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityLabel={`${label || 'Date'}, ${hasValue ? formatFriendlyDate(value) : placeholder}`}
        style={[
          styles.trigger,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor: open ? colors.accent : colors.border,
          },
        ]}
      >
        <Calendar size={16} color={open ? colors.accent : colors.textSecondary} strokeWidth={1.9} />
        <Text
          style={[
            TYPOGRAPHY.bodyMedium,
            { color: hasValue ? colors.textPrimary : colors.textTertiary, flex: 1 },
          ]}
          numberOfLines={1}
        >
          {hasValue ? formatFriendlyDate(value) : placeholder}
        </Text>
        {clearable && hasValue ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              haptics.selection();
              onChange('');
              setOpen(false);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear date"
            style={styles.clearBtn}
          >
            <X size={15} color={colors.textTertiary} strokeWidth={2} />
          </Pressable>
        ) : null}
        <Animated.View style={chevronStyle}>
          <ChevronDown
            size={16}
            color={colors.textTertiary}
            strokeWidth={2}
          />
        </Animated.View>
      </Pressable>

      {rendered ? (
        <Animated.View style={[styles.accordionClip, accordionStyle]}>
          {calendarCard}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 5,
  },
  trigger: {
    minHeight: 42,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  clearBtn: {
    padding: 2,
  },
  accordionClip: {
    overflow: 'hidden',
  },
  calendarMeasureBox: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  calendarCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm,
    gap: 8,
  },
  calendarEmbedded: {
    borderRadius: 0,
    borderWidth: 0,
    padding: 0,
    backgroundColor: 'transparent',
    gap: 10,
  },
  calHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calNavBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
    paddingVertical: 6,
  },
  pickerCell: {
    width: '31%',
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: {
    flexDirection: 'row',
    width: '100%',
  },
  daysGrid: {
    width: '100%',
    gap: 4,
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: '600',
  },
  dayBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: {
    fontSize: 13,
  },
  calFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  quickShortcut: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
