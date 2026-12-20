import { useEffect, useMemo, useState } from 'react';
import { AppState, Image, Platform } from 'react-native';
import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import { useFinanceStore } from '@/store/useFinanceStore';
import { buildThemeColors, type ThemeColors } from '@/theme/tokens';
import { formatMoney } from '@/utils/money';
import { endOfDayIso, getPeriodRange, toDateKey } from '@/utils/date';
import { computePeriodSummary } from '@/services/analytics/engine';
import type { SpendingProps, WidgetPalette } from './types';

const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';

function widgetPalette({ surface, textPrimary, textSecondary, accent, onAccent, accentSoft }: ThemeColors): WidgetPalette {
  return { surface, primary: textPrimary, secondary: textSecondary, accent, onAccent, accentSoft };
}

async function getWidgetLogoUri(directory: string): Promise<string | undefined> {
  const logo = new File(directory, 'pochette-widget-mark.png');
  if (!logo.exists) {
    const source = Image.resolveAssetSource(require('../../assets/images/pochette-mark.png'));
    if (!source) return undefined;
    if (source.uri.startsWith('file:')) {
      await new File(source.uri).copy(logo);
    } else {
      await File.downloadFileAsync(source.uri, logo, { idempotent: true });
    }
  }
  return logo.uri;
}

export function WidgetSync() {
  const ready = useFinanceStore((state) => state.isHydrated);
  const appearance = useFinanceStore((state) => state.settings.appearanceMode);
  const accent = useFinanceStore((state) => state.settings.accentPreset);
  const locked = useFinanceStore((state) => state.settings.appLockEnabled);
  const hideBalances = useFinanceStore((state) => state.settings.hideBalances);
  const rules = useFinanceStore((state) => state.recurringRules);
  const accounts = useFinanceStore((state) => state.accounts);
  const transactions = useFinanceStore((state) => state.transactions);
  const exchangeRates = useFinanceStore((state) => state.exchangeRates);
  const baseCurrency = useFinanceStore((state) => state.settings.baseCurrency);
  const [today, setToday] = useState(() => toDateKey(new Date()));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(toDateKey(new Date()));
    });
    return () => subscription.remove();
  }, []);

  const scheduled = useMemo(() => {
    if (locked) return [];
    return rules
      .filter((rule) => !rule.deletedAt && !rule.isPaused && rule.type === 'expense' &&
        (!rule.endDate || rule.nextDueDate <= rule.endDate))
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate) || a.id.localeCompare(b.id));
  }, [locked, rules]);

  const bills = useMemo(() => scheduled.slice(0, 2).map((rule) => {
    const due = new Date(`${rule.nextDueDate}T12:00:00`);
    const valid = Number.isFinite(due.getTime());
    return {
      title: rule.title,
      detail: valid ? due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : rule.nextDueDate,
      day: valid ? String(due.getDate()) : undefined,
      month: valid ? due.toLocaleDateString(undefined, { month: 'short' }) : undefined,
      amount: hideBalances ? undefined : formatMoney(rule.amountMinor, rule.currencyCode, { compact: true }),
      overdue: valid && rule.nextDueDate < today,
    };
  }), [hideBalances, scheduled, today]);

  const spending = useMemo<SpendingProps>(() => {
    if (!ready || Platform.OS === 'web') return {};
    const now = new Date(`${today}T12:00:00`);
    const month = now.toLocaleDateString(undefined, { month: 'long' });
    if (locked || hideBalances) return { month, private: true };
    const range = { ...getPeriodRange('month', 0, undefined, undefined, now), endIso: endOfDayIso(now) };
    const summary = computePeriodSummary({ accounts, transactions, exchangeRates, baseCurrency, range, now });
    return {
      month,
      spent: formatMoney(summary.expenseMinor, baseCurrency, { compact: true }),
      income: formatMoney(summary.incomeMinor, baseCurrency, { compact: true }),
      partial: summary.unconvertedTransactionCount > 0,
    };
  }, [accounts, baseCurrency, exchangeRates, hideBalances, locked, ready, today, transactions]);

  useEffect(() => {
    if (!ready || IS_EXPO_GO || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    let cancelled = false;
    const theme = {
      appearance,
      light: widgetPalette(buildThemeColors(false, accent)),
      dark: widgetPalette(buildThemeColors(true, accent)),
    };
    const publish = async () => {
      const layouts = Platform.OS === 'android'
        ? await Promise.all([import('./QuickVoiceAndroid'), import('./QuickVoiceWideAndroid')])
        : [await import('./QuickVoiceIOS')];
      if (!cancelled) for (const layout of layouts) layout.default.updateSnapshot(theme);
    };
    void publish().catch((error) => {
      if (__DEV__) console.warn('Could not refresh Quick Voice widgets', error);
    });
    return () => { cancelled = true; };
  }, [ready, appearance, accent]);

  useEffect(() => {
    if (!ready || IS_EXPO_GO || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    let cancelled = false;
    const theme = {
      appearance,
      light: widgetPalette(buildThemeColors(false, accent)),
      dark: widgetPalette(buildThemeColors(true, accent)),
    };
    const remindersSnapshot = { ...theme, bills, locked, scheduledCount: scheduled.length };

    const publish = async () => {
      if (Platform.OS === 'android') {
        const [expense, reminders, monthSpending] = await Promise.all([
          import('./QuickExpenseAndroid'), import('./UpcomingRemindersAndroid'), import('./MonthSpendingAndroid'),
        ]);
        if (cancelled) return;
        expense.default.updateSnapshot(theme);
        reminders.default.updateSnapshot(remindersSnapshot);
        monthSpending.default.updateSnapshot({ ...theme, ...spending });
      } else {
        const [expense, reminders, monthSpending, { widgetsDirectory }] = await Promise.all([
          import('./QuickExpenseIOS'), import('./UpcomingRemindersIOS'), import('./MonthSpendingIOS'), import('expo-widgets'),
        ]);
        if (cancelled) return;
        reminders.default.updateSnapshot(remindersSnapshot);
        monthSpending.default.updateSnapshot({ ...theme, ...spending });
        const logoUri = widgetsDirectory ? await getWidgetLogoUri(widgetsDirectory).catch(() => undefined) : undefined;
        if (!cancelled) expense.default.updateSnapshot({ ...theme, logoUri });
      }
    };
    void publish().catch((error) => {
      if (__DEV__) console.warn('Could not refresh Pochette widgets', error);
    });
    return () => { cancelled = true; };
  }, [ready, appearance, accent, bills, locked, scheduled.length, spending]);

  return null;
}
