import type { DatePeriodPreset, DateRange, RecurrenceFrequency, RecurringRule } from '@/types/domain';

const MONTH_YEAR_FMT = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const SHORT_DATE_FMT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const FULL_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const TIME_FMT = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const REL_DAY_SAME_YEAR_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const REL_DAY_OTHER_YEAR_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

export function toDateKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function startOfDayIso(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  return d.toISOString();
}

export function endOfDayIso(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
  return d.toISOString();
}

export function getPeriodRange(
  preset: DatePeriodPreset,
  offset = 0,
  customStart?: Date,
  customEnd?: Date,
  referenceDate = new Date(),
): DateRange {
  const ref = new Date(referenceDate);

  if (preset === 'custom' && customStart && customEnd) {
    return {
      startIso: startOfDayIso(customStart),
      endIso: endOfDayIso(customEnd),
      label: `${formatShortDate(customStart)} – ${formatShortDate(customEnd)}`,
      preset: 'custom',
    };
  }

  if (preset === 'week') {
    const day = ref.getDay(); // 0 = Sun, 1 = Mon
    const diffToMon = (day + 6) % 7;
    const start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - diffToMon + offset * 7);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    const label =
      offset === 0
        ? 'This Week'
        : offset === -1
          ? 'Last Week'
          : `${formatShortDate(start)} – ${formatShortDate(end)}`;
    return { startIso: startOfDayIso(start), endIso: endOfDayIso(end), label, preset: 'week' };
  }

  if (preset === 'quarter') {
    const currentQ = Math.floor(ref.getMonth() / 3);
    const targetQTotal = ref.getFullYear() * 4 + currentQ + offset;
    const year = Math.floor(targetQTotal / 4);
    const q = ((targetQTotal % 4) + 4) % 4;
    const start = new Date(year, q * 3, 1);
    const end = new Date(year, q * 3 + 3, 0);
    return {
      startIso: startOfDayIso(start),
      endIso: endOfDayIso(end),
      label: `Q${q + 1} ${year}`,
      preset: 'quarter',
    };
  }

  if (preset === 'year') {
    const year = ref.getFullYear() + offset;
    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31);
    return {
      startIso: startOfDayIso(start),
      endIso: endOfDayIso(end),
      label: String(year),
      preset: 'year',
    };
  }

  // Default: month
  const start = new Date(ref.getFullYear(), ref.getMonth() + offset, 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  const label = MONTH_YEAR_FMT.format(start);
  return { startIso: startOfDayIso(start), endIso: endOfDayIso(end), label, preset: 'month' };
}

export function getPreviousPeriodRange(range: DateRange): DateRange {
  const start = new Date(range.startIso);
  const end = new Date(range.endIso);

  if (range.preset === 'month') {
    const prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1);
    const prevEnd = new Date(prevStart.getFullYear(), prevStart.getMonth() + 1, 0);
    return {
      startIso: startOfDayIso(prevStart),
      endIso: endOfDayIso(prevEnd),
      label: MONTH_YEAR_FMT.format(prevStart),
      preset: 'month',
    };
  }

  if (range.preset === 'quarter') {
    const prevStart = new Date(start.getFullYear(), start.getMonth() - 3, 1);
    const prevEnd = new Date(prevStart.getFullYear(), prevStart.getMonth() + 3, 0);
    const q = Math.floor(prevStart.getMonth() / 3) + 1;
    return {
      startIso: startOfDayIso(prevStart),
      endIso: endOfDayIso(prevEnd),
      label: `Q${q} ${prevStart.getFullYear()}`,
      preset: 'quarter',
    };
  }

  if (range.preset === 'year') {
    const prevYear = start.getFullYear() - 1;
    return {
      startIso: startOfDayIso(new Date(prevYear, 0, 1)),
      endIso: endOfDayIso(new Date(prevYear, 11, 31)),
      label: String(prevYear),
      preset: 'year',
    };
  }

  const durationMs = end.getTime() - start.getTime() + 1;
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs + 1);
  return {
    startIso: prevStart.toISOString(),
    endIso: prevEnd.toISOString(),
    label: `${formatShortDate(prevStart)} – ${formatShortDate(prevEnd)}`,
    preset: range.preset,
  };
}

export function formatShortDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return SHORT_DATE_FMT.format(d);
}

export function formatFullDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return FULL_DATE_FMT.format(d);
}

export function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return TIME_FMT.format(d);
}

export function formatRelativeDayHeader(dateKey: string, now = new Date()): string {
  const todayKey = toDateKey(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = toDateKey(yesterday);
  if (dateKey === todayKey) return 'Today';
  if (dateKey === yesterdayKey) return 'Yesterday';

  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return y === now.getFullYear()
    ? REL_DAY_SAME_YEAR_FMT.format(date)
    : REL_DAY_OTHER_YEAR_FMT.format(date);
}

export function advanceRecurrenceDate(
  dateKey: string,
  frequency: RecurrenceFrequency,
  customIntervalDays?: number | null,
): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);

  switch (frequency) {
    case 'weekly':
      date.setDate(date.getDate() + 7);
      break;
    case 'biweekly':
      date.setDate(date.getDate() + 14);
      break;
    case 'monthly': {
      const targetMonth = date.getMonth() + 1;
      const targetDay = d ?? 1;
      const next = new Date(date.getFullYear(), targetMonth, 1);
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, lastDay));
      return toDateKey(next);
    }
    case 'quarterly': {
      const targetMonth = date.getMonth() + 3;
      const targetDay = d ?? 1;
      const next = new Date(date.getFullYear(), targetMonth, 1);
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(targetDay, lastDay));
      return toDateKey(next);
    }
    case 'yearly': {
      const next = new Date(date.getFullYear() + 1, (m ?? 1) - 1, 1);
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(d ?? 1, lastDay));
      return toDateKey(next);
    }
    case 'custom_days':
      date.setDate(date.getDate() + Math.max(1, customIntervalDays ?? 30));
      break;
  }

  return toDateKey(date);
}

/**
 * Returns the first upcoming due date on or after `todayKey` starting from
 * `startDate`. When a recurring subscription starts in the past (e.g. started
 * Nov 30 and added on Dec 26), advances by the recurrence interval so the user
 * isn't prompted to pay a past cycle.
 */
export function computeInitialNextDueDate(
  startDate: string,
  frequency: RecurrenceFrequency,
  customIntervalDays?: number | null,
  todayKey = toDateKey(new Date()),
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return startDate;
  if (startDate >= todayKey) return startDate;

  let cursor = startDate;
  let guard = 0;
  while (cursor < todayKey && guard < 1200) {
    const next = advanceRecurrenceDate(cursor, frequency, customIntervalDays);
    if (next <= cursor) break;
    cursor = next;
    guard += 1;
  }
  return cursor;
}

export function daysBetween(startIso: string, endIso: string): number {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(1, Math.round(ms / (1000 * 60 * 60 * 24)));
}

export function daysUntilDateKey(targetDateKey: string, todayKey = toDateKey(new Date())): number {
  const [ty, tm, td] = targetDateKey.split('-').map(Number);
  const [cy, cm, cd] = todayKey.split('-').map(Number);
  if (!ty || !tm || !td || !cy || !cm || !cd) return 0;
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const todayUtc = Date.UTC(cy, cm - 1, cd);
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

/**
 * How many days before `nextDueDate` a recurring item should surface in
 * Upcoming Payments / widgets. Scales with frequency and respects any larger
 * per-rule `reminderDaysBefore`.
 */
export function getUpcomingLeadDays(
  frequency: RecurrenceFrequency,
  customIntervalDays?: number | null,
  reminderDaysBefore?: number | null,
): number {
  let baseDays: number;
  switch (frequency) {
    case 'weekly':
      baseDays = 2;
      break;
    case 'biweekly':
      baseDays = 3;
      break;
    case 'monthly':
      baseDays = 5;
      break;
    case 'quarterly':
      baseDays = 10;
      break;
    case 'yearly':
      baseDays = 14;
      break;
    case 'custom_days': {
      const interval = Math.max(1, customIntervalDays ?? 30);
      baseDays = Math.min(14, Math.max(2, Math.round(interval * 0.2)));
      break;
    }
  }
  const customReminder =
    typeof reminderDaysBefore === 'number' && Number.isFinite(reminderDaysBefore)
      ? Math.max(0, Math.round(reminderDaysBefore))
      : 0;
  return Math.max(baseDays, customReminder);
}

export function isRecurringDueSoon(
  rule: Pick<
    RecurringRule,
    | 'deletedAt'
    | 'isPaused'
    | 'nextDueDate'
    | 'endDate'
    | 'frequency'
    | 'customIntervalDays'
    | 'reminderDaysBefore'
  >,
  todayKey = toDateKey(new Date()),
): boolean {
  if (rule.deletedAt || rule.isPaused) return false;
  if (rule.endDate && rule.nextDueDate > rule.endDate) return false;
  const daysUntil = daysUntilDateKey(rule.nextDueDate, todayKey);
  const leadDays = getUpcomingLeadDays(
    rule.frequency,
    rule.customIntervalDays,
    rule.reminderDaysBefore,
  );
  return daysUntil <= leadDays;
}
