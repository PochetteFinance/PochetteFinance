import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Car,
  Clock,
  EyeOff,
  Minus,
  PieChart,
  Plus,
  Repeat,
  Target,
} from 'lucide-react-native';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { Badge, Button, Card, Divider } from '@/components/ui';
import {
  getNotificationPermissionStatus,
  requestNotificationPermission,
  syncScheduledNotifications,
  type NotificationPermissionState,
} from '@/services/notifications/scheduler';
import { computeBudgetStatuses } from '@/services/analytics/engine';
import { getPeriodRange } from '@/utils/date';
import type { NotificationSettings } from '@/types/domain';
import { haptics } from '@/utils/haptics';

function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:00 ${suffix}`;
}

export default function NotificationsSettingsScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const desktopContentStyle = useDesktopContentStyle(860);
  const settings = useFinanceStore((s) => s.settings);
  const budgets = useFinanceStore((s) => s.budgets);
  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const [permission, setPermission] = useState<NotificationPermissionState>('undetermined');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getNotificationPermissionStatus().then(setPermission);
  }, []);

  const reschedule = useCallback(
    async (nextSettings = settings) => {
      const budgetStatuses = computeBudgetStatuses({
        budgets,
        transactions,
        exchangeRates,
        baseCurrency: nextSettings.baseCurrency,
        range: getPeriodRange('month', 0),
      });
      const result = await syncScheduledNotifications({
        settings: nextSettings,
        recurringRules,
        budgetStatuses,
        savingsGoals,
        vehicles,
        baseCurrency: nextSettings.baseCurrency,
      });
      if (result.skippedReason) {
        setSyncMessage(result.skippedReason);
      } else {
        setSyncMessage(
          result.scheduledCount > 0
            ? `${result.scheduledCount} local ${result.scheduledCount === 1 ? 'reminder' : 'reminders'} scheduled.`
            : 'No upcoming reminders needed right now.',
        );
      }
    },
    [budgets, exchangeRates, recurringRules, savingsGoals, settings, transactions, vehicles],
  );

  const handleEnablePermission = async () => {
    setBusy(true);
    try {
      const res = await requestNotificationPermission();
      setPermission(res.status);
      if (res.granted) {
        haptics.success();
        await reschedule(settings);
      } else {
        haptics.warning();
        setSyncMessage(
          res.status === 'unsupported'
            ? 'Local notifications are only available on iOS and Android devices.'
            : 'Notification permission was denied. Enable notifications for Pochette in system settings.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const updateNotifPref = async <K extends keyof NotificationSettings>(
    key: K,
    value: NotificationSettings[K],
  ) => {
    haptics.selection();
    const nextSettings = {
      ...settings,
      notifications: {
        ...settings.notifications,
        [key]: value,
      },
    };
    await updateSettings({ notifications: nextSettings.notifications });
    if (permission === 'granted') {
      await reschedule(nextSettings);
    }
  };

  const handleHideAmounts = async (val: boolean) => {
    haptics.selection();
    const nextSettings = { ...settings, hideNotificationAmounts: val };
    await updateSettings({ hideNotificationAmounts: val });
    if (permission === 'granted') {
      await reschedule(nextSettings);
    }
  };

  const prefs = settings.notifications;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      {isDesktop ? (
        <ResponsiveHeader title="Notifications" hideBackOnDesktop maxWidth={860} />
      ) : (
        <View style={[styles.navBar, { borderBottomColor: colors.hairline }]}>
          <Pressable onPress={() => safeGoBack('/settings')} accessibilityRole="button" style={styles.backBtn}>
            <ArrowLeft size={22} color={colors.textPrimary} strokeWidth={1.9} />
          </Pressable>
          <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>Notifications</Text>
          <View style={styles.navSpacer} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={isDesktop}
      >
        {/* Permission Status Card */}
        <Card style={styles.permissionCard}>
          <View style={styles.permHeader}>
            <View style={[styles.iconBox, { backgroundColor: permission === 'granted' ? colors.accentSoft : colors.surfaceSubtle }]}>
              {permission === 'granted' ? (
                <Bell size={20} color={colors.accent} strokeWidth={1.9} />
              ) : (
                <BellOff size={20} color={colors.textSecondary} strokeWidth={1.9} />
              )}
            </View>
            <View style={styles.rowCopy}>
              <View style={styles.titleRow}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  Local Reminders
                </Text>
                <Badge
                  label={
                    permission === 'granted'
                      ? 'Enabled'
                      : permission === 'denied'
                        ? 'Blocked'
                        : permission === 'unsupported'
                          ? 'Mobile Only'
                          : 'Off'
                  }
                  tone={permission === 'granted' ? 'accent' : permission === 'denied' ? 'expense' : 'neutral'}
                />
              </View>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
                {Platform.OS === 'web'
                  ? 'Scheduled local reminders run on iOS and Android. Preferences below are still saved.'
                  : 'All reminders are scheduled locally on your device — no push tracking servers.'}
              </Text>
            </View>
          </View>

          {permission !== 'granted' && Platform.OS !== 'web' ? (
            <Button
              title={permission === 'denied' ? 'Retry Permission Request' : 'Enable Notifications'}
              onPress={handleEnablePermission}
              loading={busy}
              fullWidth
              style={{ marginTop: SPACING.md }}
            />
          ) : permission === 'granted' ? (
            <Button
              title="Refresh Scheduled Reminders"
              variant="secondary"
              size="sm"
              onPress={() => reschedule(settings)}
              style={{ marginTop: SPACING.md }}
            />
          ) : null}

          {syncMessage ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: SPACING.sm }]}>
              {syncMessage}
            </Text>
          ) : null}
        </Card>

        {/* Privacy Preview */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Lock-Screen Privacy
        </Text>
        <Card padding="none">
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
              <EyeOff size={18} color={colors.textPrimary} strokeWidth={1.85} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                Hide Amounts in Previews
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>
                Show generic phrasing instead of numbers or merchant names
              </Text>
            </View>
            <Switch
              value={settings.hideNotificationAmounts}
              onValueChange={handleHideAmounts}
              trackColor={{ false: colors.borderStrong, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={[styles.previewBox, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>NOTIFICATION PREVIEW</Text>
            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, marginTop: 4 }]}>
              {settings.hideNotificationAmounts
                ? 'Upcoming Payment Reminder'
                : 'Internet Bill due tomorrow'}
            </Text>
            <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
              {settings.hideNotificationAmounts
                ? 'An upcoming scheduled item is due tomorrow.'
                : '$45.00 scheduled for tomorrow.'}
            </Text>
          </View>
        </Card>

        {/* Alert Categories */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Reminder Types
        </Text>
        <Card padding="none">
          <ToggleRow
            icon={Repeat}
            title="Upcoming Bills"
            subtitle="Alert before scheduled expense bills are due"
            value={prefs.bills}
            onValueChange={(v) => updateNotifPref('bills', v)}
          />
          <Divider inset={64} />
          <ToggleRow
            icon={Repeat}
            title="Recurring Income & Subscriptions"
            subtitle="Remind when recurring entries are ready to confirm"
            value={prefs.recurring}
            onValueChange={(v) => updateNotifPref('recurring', v)}
          />
          <Divider inset={64} />
          <ToggleRow
            icon={PieChart}
            title="Budget Threshold Alerts"
            subtitle="Notify when a budget approaches its alert percentage"
            value={prefs.budgetThresholds}
            onValueChange={(v) => updateNotifPref('budgetThresholds', v)}
          />
          <Divider inset={64} />
          <ToggleRow
            icon={PieChart}
            title="Budget Overrun Alerts"
            subtitle="Notify if spending surpasses a budget cap"
            value={prefs.budgetOverruns}
            onValueChange={(v) => updateNotifPref('budgetOverruns', v)}
          />
          <Divider inset={64} />
          <ToggleRow
            icon={Target}
            title="Savings Goal Milestones"
            subtitle="Reminders ahead of goal target dates"
            value={prefs.goalMilestones}
            onValueChange={(v) => updateNotifPref('goalMilestones', v)}
          />
          <Divider inset={64} />
          <ToggleRow
            icon={Car}
            title="Vehicle Maintenance & Insurance"
            subtitle="Service dates and insurance renewal reminders"
            value={prefs.vehicleMaintenance}
            onValueChange={(v) => updateNotifPref('vehicleMaintenance', v)}
          />
        </Card>

        {/* Daily Check-in */}
        <Text style={[TYPOGRAPHY.eyebrow, styles.sectionLabel, { color: colors.textTertiary }]}>
          Daily Check-In
        </Text>
        <Card padding="none">
          <ToggleRow
            icon={Clock}
            title="Daily Logging Reminder"
            subtitle="Gentle daily nudge to record expenses"
            value={prefs.dailyReminder}
            onValueChange={(v) => updateNotifPref('dailyReminder', v)}
          />
          {prefs.dailyReminder ? (
            <>
              <Divider inset={64} />
              <View style={styles.hourRow}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  Reminder Time
                </Text>
                <View style={styles.stepper}>
                  <Pressable
                    onPress={() => updateNotifPref('dailyReminderHour', (prefs.dailyReminderHour + 23) % 24)}
                    accessibilityRole="button"
                    accessibilityLabel="Earlier hour"
                    style={[styles.stepBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                  >
                    <Minus size={16} color={colors.textPrimary} />
                  </Pressable>
                  <Text style={[TYPOGRAPHY.amountMd, { color: colors.textPrimary, minWidth: 82, textAlign: 'center' }]}>
                    {formatHour(prefs.dailyReminderHour)}
                  </Text>
                  <Pressable
                    onPress={() => updateNotifPref('dailyReminderHour', (prefs.dailyReminderHour + 1) % 24)}
                    accessibilityRole="button"
                    accessibilityLabel="Later hour"
                    style={[styles.stepBtn, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}
                  >
                    <Plus size={16} color={colors.textPrimary} />
                  </Pressable>
                </View>
              </View>
            </>
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

interface ToggleRowProps {
  icon: typeof Bell;
  title: string;
  subtitle: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}

function ToggleRow({ icon: IconComp, title, subtitle, value, onValueChange }: ToggleRowProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View style={[styles.iconBox, { backgroundColor: colors.surfaceSubtle }]}>
        <IconComp size={18} color={colors.textPrimary} strokeWidth={1.85} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.borderStrong, true: colors.accent }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  navSpacer: { width: 44 },
  content: { padding: SPACING.md, paddingBottom: 56 },
  permissionCard: { marginBottom: SPACING.xs },
  permHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  sectionLabel: { marginTop: SPACING.md, marginBottom: SPACING.xs, marginLeft: SPACING.xxs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: SPACING.sm,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowCopy: { flex: 1, gap: 2 },
  previewBox: {
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm,
  },
  hourRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
