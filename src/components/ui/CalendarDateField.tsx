import React, { useCallback, useMemo, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { MORPH_FIELD_COLLAPSED_HEIGHT, MorphingField } from '@/components/ui/MorphingField';
import { WheelColumn, WheelContainer, type WheelOption } from '@/components/ui/WheelPicker';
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
 * Tappable date field that morphs smoothly into an inline interactive monthly
 * calendar grid (with a side-by-side Month/Year wheel roller).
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

  const hasValue = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const selectedDate = useMemo(
    () => parseDateKey(hasValue ? value : (minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) ? minDate : toDateKey(new Date()))),
    [hasValue, value, minDate],
  );
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());
  const [pickerMode, setPickerMode] = useState<'days' | 'monthYear'>('days');

  const [today] = useState(() => new Date());
  const todayKey = toDateKey(today);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const minYear = minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) ? Number(minDate.slice(0, 4)) : null;
  const minMonth = minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate) ? Number(minDate.slice(5, 7)) - 1 : null;
  const yesterdayKey = useMemo(() => {
    const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    return toDateKey(y);
  }, [today]);
  const isAllowed = (key: string) => (!maxToday || key <= todayKey) && (!minDate || key >= minDate);
  const isMonthDisabled = (year: number, month: number) =>
    (maxToday && (year > currentYear || (year === currentYear && month > currentMonth))) ||
    (minYear !== null &&
      minMonth !== null &&
      (year < minYear || (year === minYear && month < minMonth)));

  const monthWheelOptions: WheelOption<number>[] = MONTHS.map((name, idx) => ({
    value: idx,
    label: name,
    disabled: isMonthDisabled(viewYear, idx),
  }));

  const yearWheelOptions = useMemo<WheelOption<number>[]>(() => {
    const startYr = Math.min(viewYear, minYear ?? 1970);
    const endYr = Math.max(viewYear, maxToday ? currentYear : 2100);
    const list: WheelOption<number>[] = [];
    for (let yr = startYr; yr <= endYr; yr += 1) {
      list.push({ value: yr, label: String(yr) });
    }
    return list;
  }, [currentYear, maxToday, minYear, viewYear]);

  const handleWheelYearChange = (nextYear: number) => {
    setViewYear(nextYear);
    if (maxToday && nextYear === currentYear && viewMonth > currentMonth) {
      setViewMonth(currentMonth);
    } else if (minYear !== null && minMonth !== null && nextYear === minYear && viewMonth < minMonth) {
      setViewMonth(minMonth);
    }
  };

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

  const toggleMonthYearRoller = () => {
    haptics.selection();
    setPickerMode((prev) => (prev === 'monthYear' ? 'days' : 'monthYear'));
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
      style={[
        styles.calendarCard,
        embedded ? styles.calendarEmbedded : styles.calendarInlineContent,
      ]}
    >
      {/* Header: Prev / Unified Month & Year Roller Trigger / Next (or Check) */}
      <View style={styles.calHeader}>
        {pickerMode === 'days' ? (
          <Pressable
            onPress={() => shiftMonth(-1)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            style={[styles.calNavBtn, { backgroundColor: colors.surface }]}
          >
            <ChevronLeft size={16} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
        ) : (
          <View style={styles.calNavSpacer} />
        )}

        <Pressable
          onPress={toggleMonthYearRoller}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={
            pickerMode === 'monthYear'
              ? 'Back to calendar days'
              : `Choose month and year, currently ${MONTHS[viewMonth]} ${viewYear}`
          }
          style={({ pressed }) => [
            styles.headerTitleBtn,
            pressed && { opacity: 0.65 },
          ]}
        >
          <Text
            style={[
              TYPOGRAPHY.callout,
              TABULAR_NUMS,
              {
                color: pickerMode === 'monthYear' ? colors.accent : colors.textPrimary,
                fontWeight: '700',
              },
            ]}
          >
            {MONTHS[viewMonth]} {viewYear}
          </Text>
        </Pressable>

        {pickerMode === 'days' ? (
          <Pressable
            onPress={() => shiftMonth(1)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Next month"
            style={[styles.calNavBtn, { backgroundColor: colors.surface }]}
          >
            <ChevronRight size={16} color={colors.textPrimary} strokeWidth={2} />
          </Pressable>
        ) : (
          <Pressable
            onPress={toggleMonthYearRoller}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Confirm month and year"
            style={({ pressed }) => [
              styles.calNavBtn,
              { backgroundColor: colors.accent, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <Check size={15} color={colors.onAccent} strokeWidth={2.6} />
          </Pressable>
        )}
      </View>

      {pickerMode === 'monthYear' ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(160)}
          style={styles.rollerWrap}
        >
          <WheelContainer>
            <WheelColumn
              options={monthWheelOptions}
              value={viewMonth}
              onChange={setViewMonth}
              flex={1.35}
              accessibilityLabel="Month"
            />
            <WheelColumn
              options={yearWheelOptions}
              value={viewYear}
              onChange={handleWheelYearChange}
              tabular
              flex={1}
              accessibilityLabel="Year"
            />
          </WheelContainer>
        </Animated.View>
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
    <MorphingField
      label={label}
      open={open}
      onClose={handleToggle}
      estimatedExpandedHeight={showShortcuts ? 306 : 264}
      trigger={
        <Pressable
          onPress={handleToggle}
          accessibilityRole="button"
          accessibilityLabel={`${label || 'Date'}, ${hasValue ? formatFriendlyDate(value) : placeholder}`}
          style={styles.trigger}
        >
          <Calendar size={16} color={colors.textSecondary} strokeWidth={1.9} />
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
          <ChevronDown size={16} color={colors.textTertiary} strokeWidth={2} />
        </Pressable>
      }
    >
      {calendarCard}
    </MorphingField>
  );
}

const styles = StyleSheet.create({
  trigger: {
    height: MORPH_FIELD_COLLAPSED_HEIGHT,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  clearBtn: {
    padding: 2,
  },
  calendarInlineContent: {
    borderWidth: 0,
    borderRadius: 0,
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
  calNavSpacer: {
    width: 30,
    height: 30,
  },
  headerTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  rollerWrap: {
    paddingVertical: 2,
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
