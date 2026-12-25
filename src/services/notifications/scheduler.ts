import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import type {
  AppSettings,
  RecurringRule,
  SavingsGoal,
  Vehicle,
  WorkspaceMemberPreferences,
} from '@/types/domain';
import type { BudgetStatus } from '@/types/analytics';
import { formatMoney } from '@/utils/money';

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

const ANDROID_CHANNEL_ID = 'mizan_reminders';

let handlerConfigured = false;

function ensureNotificationHandler(): void {
  if (Platform.OS === 'web' || handlerConfigured) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    handlerConfigured = true;
  } catch {
    // Safe fallback if native module is unavailable
  }
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Pochette Finance Reminders',
      importance: AndroidImportance.DEFAULT,
      vibrationPattern: [0, 150],
      lightColor: '#34C796',
    });
  } catch {
    // Ignore on unsupported environments
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') return 'unsupported';
  try {
    const perms = await Notifications.getPermissionsAsync();
    if (perms.granted) return 'granted';
    if (perms.canAskAgain) return 'undetermined';
    return 'denied';
  } catch {
    return 'unsupported';
  }
}

/**
 * Contextual permission request — MUST only be called from an explicit user action in Settings.
 */
export async function requestNotificationPermission(): Promise<{
  granted: boolean;
  status: NotificationPermissionState;
}> {
  if (Platform.OS === 'web') {
    return { granted: false, status: 'unsupported' };
  }

  ensureNotificationHandler();
  await ensureAndroidChannel();

  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) {
      return { granted: true, status: 'granted' };
    }
    const requested = await Notifications.requestPermissionsAsync();
    if (requested.granted) {
      return { granted: true, status: 'granted' };
    }
    return {
      granted: false,
      status: requested.canAskAgain ? 'undetermined' : 'denied',
    };
  } catch {
    return { granted: false, status: 'unsupported' };
  }
}

export async function cancelAllScheduledNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Safe no-op
  }
}

export interface SyncNotificationsParams {
  settings: AppSettings;
  recurringRules: readonly RecurringRule[];
  budgetStatuses: readonly BudgetStatus[];
  savingsGoals: readonly SavingsGoal[];
  vehicles: readonly Vehicle[];
  baseCurrency: string;
  /** Optional shared workspace context; when set, member-specific notification preferences apply. */
  workspaceName?: string | null;
  workspacePreferences?: WorkspaceMemberPreferences | null;
}

export interface SyncNotificationsResult {
  scheduledCount: number;
  skippedReason?: string;
}

function parseLocalMorningDate(dateKey: string, daysBefore = 0, hour = 9): Date | null {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  const target = new Date(y, m - 1, d - daysBefore, hour, 0, 0, 0);
  return Number.isNaN(target.getTime()) ? null : target;
}

/**
 * Rebuilds local scheduled reminders from current user preferences & financial records.
 * Strictly respects `settings.hideNotificationAmounts` to avoid leaking balances/amounts on lock screens.
 */
export async function syncScheduledNotifications(
  params: SyncNotificationsParams,
): Promise<SyncNotificationsResult> {
  if (Platform.OS === 'web') {
    return {
      scheduledCount: 0,
      skippedReason: 'Local notifications are available on iOS and Android devices.',
    };
  }

  ensureNotificationHandler();

  const status = await getNotificationPermissionStatus();
  if (status !== 'granted') {
    return {
      scheduledCount: 0,
      skippedReason: 'Notification permission has not been granted.',
    };
  }

  await ensureAndroidChannel();
  await cancelAllScheduledNotifications();

  const { settings, recurringRules, budgetStatuses, savingsGoals, vehicles, workspaceName, workspacePreferences } = params;
  const prefs = settings.notifications;
  const hideAmounts = settings.hideNotificationAmounts;
  const isShared = Boolean(workspaceName);
  const allowRecurring = isShared
    ? (workspacePreferences ? workspacePreferences.notifyRecurringDue : true) && (prefs.bills || prefs.recurring)
    : (prefs.bills || prefs.recurring);
  const allowBudgets = isShared
    ? (workspacePreferences ? workspacePreferences.notifyBudgetLimit : true) && (prefs.budgetThresholds || prefs.budgetOverruns)
    : (prefs.budgetThresholds || prefs.budgetOverruns);
  const allowGoals = isShared
    ? (workspacePreferences ? workspacePreferences.notifyGoalMilestone : true) && prefs.goalMilestones
    : prefs.goalMilestones;
  const now = new Date();
  const thirtyDaysAhead = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  let scheduledCount = 0;

  // 1. Daily expense logging reminder
  if (prefs.dailyReminder) {
    const hour = Math.max(0, Math.min(23, Math.floor(prefs.dailyReminderHour)));
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Daily Finance Check-In',
          body: 'Take 10 seconds to log today’s expenses in Pochette.',
          data: { route: '/transaction/new' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute: 0,
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
      });
      scheduledCount += 1;
    } catch {
      // Continue scheduling remaining reminders
    }
  }

  // 2. Upcoming recurring payments & bills
  if (allowRecurring) {
    const activeRules = recurringRules.filter((r) => !r.deletedAt && !r.isPaused);
    for (const rule of activeRules) {
      if (rule.type === 'expense' && !prefs.bills && !prefs.recurring) continue;
      if (rule.type !== 'expense' && !prefs.recurring) continue;

      const triggerDate = parseLocalMorningDate(rule.nextDueDate, rule.reminderDaysBefore, 9);
      if (!triggerDate || triggerDate <= now || triggerDate > thirtyDaysAhead) continue;

      const daysWord =
        rule.reminderDaysBefore === 0
          ? 'today'
          : rule.reminderDaysBefore === 1
            ? 'tomorrow'
            : `in ${rule.reminderDaysBefore} days`;

      const title = hideAmounts
        ? 'Upcoming Payment Reminder'
        : `${rule.title} due ${daysWord}`;
      const body = hideAmounts
        ? `An upcoming scheduled item is due ${daysWord}.`
        : `${formatMoney(rule.amountMinor, rule.currencyCode)} scheduled for ${rule.nextDueDate}.`;

      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title,
            body,
            data: { route: '/recurring', ruleId: rule.id },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
            ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
          },
        });
        scheduledCount += 1;
      } catch {
        // Skip failed schedule
      }
    }
  }

  // 3. Budget thresholds & overruns (scheduled gently for next morning at 9:30 AM)
  if (allowBudgets) {
    const tomorrowMorning = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      9,
      30,
      0,
      0,
    );

    for (const statusItem of budgetStatuses) {
      if (statusItem.health === 'exceeded' && prefs.budgetOverruns) {
        const title = hideAmounts ? 'Budget Alert' : `${statusItem.name} Exceeded`;
        const body = hideAmounts
          ? 'One of your active budgets has exceeded its monthly limit.'
          : `${formatMoney(statusItem.spentMinor, statusItem.currencyCode)} spent of ${formatMoney(statusItem.effectiveLimitMinor, statusItem.currencyCode)} (${Math.round(statusItem.utilizationPct)}%).`;
        try {
          await Notifications.scheduleNotificationAsync({
            content: {
              title,
              body,
              data: { route: '/budgets', budgetId: statusItem.budgetId },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: tomorrowMorning,
              ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
            },
          });
          scheduledCount += 1;
        } catch {
          // Skip
        }
      } else if (statusItem.health === 'approaching' && prefs.budgetThresholds) {
        const title = hideAmounts ? 'Budget Check-In' : `${statusItem.name} Approaching Limit`;
        const body = hideAmounts
          ? 'One of your budgets is approaching its configured threshold.'
          : `${Math.round(statusItem.utilizationPct)}% used with ${formatMoney(Math.max(0, statusItem.remainingMinor), statusItem.currencyCode)} remaining.`;
        try {
          await Notifications.scheduleNotificationAsync({
            content: {
              title,
              body,
              data: { route: '/budgets', budgetId: statusItem.budgetId },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: tomorrowMorning,
              ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
            },
          });
          scheduledCount += 1;
        } catch {
          // Skip
        }
      }
    }
  }

  // 4. Savings goal milestones (target date reminder within 14 days)
  if (allowGoals) {
    const fourteenDaysAhead = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    for (const goal of savingsGoals) {
      if (goal.deletedAt || goal.isArchived || goal.isCompleted || !goal.targetDate) continue;
      const reminderDate = parseLocalMorningDate(goal.targetDate, 3, 10);
      if (!reminderDate || reminderDate <= now || reminderDate > fourteenDaysAhead) continue;

      const pct =
        goal.targetAmountMinor > 0
          ? Math.min(100, Math.round((goal.currentAmountMinor / goal.targetAmountMinor) * 100))
          : 0;
      const title = hideAmounts ? 'Savings Goal Reminder' : `${goal.name} Target Approaching`;
      const body = hideAmounts
        ? 'One of your savings goals has an upcoming target date.'
        : `Currently at ${pct}% (${formatMoney(goal.currentAmountMinor, goal.currencyCode)} of ${formatMoney(goal.targetAmountMinor, goal.currencyCode)}).`;

      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title,
            body,
            data: { route: '/goals', goalId: goal.id },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: reminderDate,
            ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
          },
        });
        scheduledCount += 1;
      } catch {
        // Skip
      }
    }
  }

  // 5. Vehicle maintenance & insurance reminders
  if (prefs.vehicleMaintenance) {
    for (const vehicle of vehicles) {
      if (vehicle.deletedAt || vehicle.isArchived) continue;

      if (vehicle.nextServiceDate) {
        const serviceReminder = parseLocalMorningDate(vehicle.nextServiceDate, 7, 10);
        if (serviceReminder && serviceReminder > now && serviceReminder <= thirtyDaysAhead) {
          try {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: 'Vehicle Service Reminder',
                body: `${vehicle.name} has scheduled maintenance on ${vehicle.nextServiceDate}.`,
                data: { route: '/vehicles', vehicleId: vehicle.id },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: serviceReminder,
                ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
              },
            });
            scheduledCount += 1;
          } catch {
            // Skip
          }
        }
      }

      if (vehicle.nextInsuranceDate) {
        const insuranceReminder = parseLocalMorningDate(vehicle.nextInsuranceDate, 10, 10);
        if (insuranceReminder && insuranceReminder > now && insuranceReminder <= thirtyDaysAhead) {
          try {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: 'Vehicle Insurance Renewal',
                body: `${vehicle.name} insurance renewal is coming up on ${vehicle.nextInsuranceDate}.`,
                data: { route: '/vehicles', vehicleId: vehicle.id },
              },
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: insuranceReminder,
                ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
              },
            });
            scheduledCount += 1;
          } catch {
            // Skip
          }
        }
      }
    }
  }

  return { scheduledCount };
}
