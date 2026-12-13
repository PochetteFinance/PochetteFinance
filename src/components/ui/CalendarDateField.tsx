import { SelectionLabel } from '@/components/ui/SelectionLabel';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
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
  if (dateKey === todayKey) return `Today · ${short}`;
  if (dateKey === yesterdayKey) return `Yesterday · ${short}`;
  return short;
}

export interface CalendarDateFieldProps {
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (dateKey: string) => void;
  /** Disallow selecting dates after today. Default: true */
  maxToday?: boolean;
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
  showShortcuts = true,
}: CalendarDateFieldProps) {
  const { colors, reducedMotion } = useTheme();
  const [open, setOpen] = useState(false);

  const selectedDate = useMemo(() => parseDateKey(value), [value]);
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());

  const todayKey = toDateKey(new Date());

  const daysGrid = useMemo(() => {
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
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewMonth, viewYear]);

  const shiftMonth = (delta: -1 | 1) => {
    haptics.selection();
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handleToggle = () => {
    haptics.selection();
    if (!open) {
      const d = parseDateKey(value);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    }
    setOpen((prev) => !prev);
  };

  const handleSelectDay = (key: string) => {
    haptics.selection();
    onChange(key);
    setOpen(false);
  };

  const jumpQuick = (daysAgo: number) => {
    haptics.selection();
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    const key = toDateKey(d);
    onChange(key);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setOpen(false);
  };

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
        accessibilityLabel={`Select date, currently ${formatFriendlyDate(value)}`}
        style={[
          styles.trigger,
          {
            backgroundColor: colors.surfaceSubtle,
            borderColor: open ? colors.accent : colors.border,
          },
        ]}
      >
        <Calendar size={16} color={open ? colors.accent : colors.textSecondary} strokeWidth={1.9} />
        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
          {formatFriendlyDate(value)}
        </Text>
        <ChevronDown
          size={16}
          color={colors.textTertiary}
          strokeWidth={2}
          style={open ? { transform: [{ rotate: '180deg' }] } : undefined}
        />
      </Pressable>

      {open ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          exiting={reducedMotion ? undefined : FadeOut.duration(140)}
          layout={
            reducedMotion
              ? undefined
              : LinearTransition.duration(220).easing(Easing.out(Easing.cubic))
          }
          style={[
            styles.calendarCard,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.borderStrong },
          ]}
        >
          {/* Quick Shortcuts + Month Switcher */}
          <View style={styles.calHeader}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              style={[styles.calNavBtn, { backgroundColor: colors.surface }]}
            >
              <ChevronLeft size={16} color={colors.textPrimary} strokeWidth={2} />
            </Pressable>

            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
              {MONTHS[viewMonth]} {viewYear}
            </Text>

            <Pressable
              onPress={() => shiftMonth(1)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              style={[styles.calNavBtn, { backgroundColor: colors.surface }]}
            >
              <ChevronRight size={16} color={colors.textPrimary} strokeWidth={2} />
            </Pressable>
          </View>

          {/* Weekday Headers */}
          <View style={styles.weekRow}>
            {WEEKDAYS.map((wd) => (
              <View key={wd} style={styles.dayCell}>
                <Text style={[styles.weekdayText, { color: colors.textTertiary }]}>{wd}</Text>
              </View>
            ))}
          </View>

          {/* Day Grid */}
          <View style={styles.daysGrid}>
            {daysGrid.map((cellKey, idx) => {
              if (!cellKey) {
                return <View key={`empty-${idx}`} style={styles.dayCell} />;
              }
              const dayNum = Number(cellKey.slice(8, 10));
              const isSelected = cellKey === value;
              const isToday = cellKey === todayKey;
              const isDisabled = maxToday && cellKey > todayKey;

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
                    <SelectionLabel
                      selected={isSelected || isToday}
                      style={[styles.dayText, TABULAR_NUMS, { color: isSelected
                            ? colors.onAccent
                            : isDisabled
                              ? colors.textTertiary
                              : colors.textPrimary, opacity: isDisabled ? 0.35 : 1, fontWeight: '500' }]}
                      selectedStyle={{ fontWeight: '700' }}
                    >
                      {dayNum}
                    </SelectionLabel>
                  </Pressable>
                </View>
              );
            })}
          </View>

          {/* Quick Footer Shortcuts */}
          {showShortcuts ? <View style={[styles.calFooter, { borderTopColor: colors.hairline }]}>
            <Pressable
              onPress={() => jumpQuick(1)}
              style={[styles.quickShortcut, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
                Yesterday
              </Text>
            </Pressable>
            <Pressable
              onPress={() => jumpQuick(0)}
              style={[styles.quickShortcut, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}
            >
              <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                Today
              </Text>
            </Pressable>
          </View> : null}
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
  calendarCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm,
    gap: 8,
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
  weekRow: {
    flexDirection: 'row',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 4,
  },
  dayCell: {
    width: '14.2857%',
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
