import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Bell,
  Car,
  ChevronRight,
  Cloud,
  Coins,
  Download,
  FlaskConical,
  PieChart,
  Repeat,
  Settings,
  Shield,
  Sparkles,
  Tags,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme, SPACING, RADII, TYPOGRAPHY } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { haptics } from '@/utils/haptics';

interface HubRowItem {
  id: string;
  label: string;
  subtitle: string;
  route: string;
  icon: LucideIcon;
  badge?: string;
}

export default function MoreHubScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const settings = useFinanceStore((s) => s.settings);
  const accounts = useFinanceStore((s) => s.accounts);
  const budgets = useFinanceStore((s) => s.budgets);
  const savingsGoals = useFinanceStore((s) => s.savingsGoals);
  const recurringRules = useFinanceStore((s) => s.recurringRules);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const exitDemoModeAndReset = useFinanceStore((s) => s.exitDemoModeAndReset);

  const [confirmExitDemo, setConfirmExitDemo] = useState(false);
  const [exitingDemo, setExitingDemo] = useState(false);

  const activeAccountCount = accounts.filter((a) => !a.deletedAt && !a.isArchived).length;
  const activeBudgetCount = budgets.filter((b) => !b.deletedAt && b.isActive).length;
  const activeGoalCount = savingsGoals.filter((g) => !g.deletedAt && !g.isArchived).length;
  const activeRecurringCount = recurringRules.filter((r) => !r.deletedAt && !r.isPaused).length;
  const activeVehicleCount = vehicles.filter((v) => !v.deletedAt && !v.isArchived).length;

  const financeItems: HubRowItem[] = [
    {
      id: 'accounts',
      label: 'Accounts & Net Worth',
      subtitle: `${activeAccountCount} active ${activeAccountCount === 1 ? 'account' : 'accounts'}`,
      route: '/accounts',
      icon: Wallet,
    },
    {
      id: 'budgets',
      label: 'Budgets',
      subtitle: activeBudgetCount > 0 ? `${activeBudgetCount} active limits` : 'Set weekly or monthly caps',
      route: '/budgets',
      icon: PieChart,
    },
    {
      id: 'goals',
      label: 'Savings Goals',
      subtitle: activeGoalCount > 0 ? `${activeGoalCount} active targets` : 'Track savings milestones',
      route: '/goals',
      icon: Target,
    },
    {
      id: 'recurring',
      label: 'Recurring & Subscriptions',
      subtitle: activeRecurringCount > 0 ? `${activeRecurringCount} scheduled items` : 'Bills, salary & subscriptions',
      route: '/recurring',
      icon: Repeat,
    },
    {
      id: 'vehicles',
      label: 'Vehicles',
      subtitle: activeVehicleCount > 0 ? `${activeVehicleCount} tracked in garage` : 'Fuel, maintenance & cost/km',
      route: '/vehicles',
      icon: Car,
    },
  ];

  const intelligenceItems: HubRowItem[] = [
    {
      id: 'assistant',
      label: 'AI Financial Assistant',
      subtitle: settings.aiConsentGranted ? 'Offline engine + Cloud AI ready' : 'Private offline financial Q&A',
      route: '/assistant',
      icon: Sparkles,
      badge: 'Private',
    },
  ];

  const configurationItems: HubRowItem[] = [
    {
      id: 'currencies',
      label: 'Exchange Rates & Currencies',
      subtitle: `Base currency: ${settings.baseCurrency}`,
      route: '/settings/currencies',
      icon: Coins,
    },
    {
      id: 'categories',
      label: 'Categories & Tags',
      subtitle: 'Custom categories, icons & colors',
      route: '/settings/categories',
      icon: Tags,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      subtitle: settings.hideNotificationAmounts ? 'Amounts hidden on lock screen' : 'Bills, budgets & reminders',
      route: '/settings/notifications',
      icon: Bell,
    },
    {
      id: 'security',
      label: 'Security & Privacy',
      subtitle: settings.appLockEnabled ? 'App Lock active' : 'Biometrics, PIN & balance privacy',
      route: '/settings/security',
      icon: Shield,
    },
    {
      id: 'sync',
      label: 'Cloud Sync',
      subtitle: syncStatus.userEmail
        ? `Signed in as ${syncStatus.userEmail}`
        : syncStatus.isConfigured
          ? 'Optional encrypted cloud backup'
          : 'Offline-only (not configured)',
      route: '/settings/sync',
      icon: Cloud,
    },
    {
      id: 'backup',
      label: 'Backup & Export',
      subtitle: 'CSV export, JSON backup & restore',
      route: '/settings/backup',
      icon: Download,
    },
    {
      id: 'settings',
      label: 'App Settings',
      subtitle: 'Appearance, accent, demo mode & info',
      route: '/settings',
      icon: Settings,
    },
  ];

  const navigate = (route: string) => {
    haptics.selection();
    router.push(route as never);
  };

  const handleExitDemo = async () => {
    setExitingDemo(true);
    try {
      await exitDemoModeAndReset();
      haptics.success();
      setConfirmExitDemo(false);
    } finally {
      setExitingDemo(false);
    }
  };

  const renderGroup = (title: string, items: HubRowItem[]) => (
    <View style={styles.section}>
      <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary, marginBottom: SPACING.xs, marginLeft: SPACING.xxs }]}>
        {title}
      </Text>
      <View
        style={[
          styles.groupCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {items.map((item, idx) => {
          const IconComp = item.icon;
          const isLast = idx === items.length - 1;
          return (
            <React.Fragment key={item.id}>
              <Pressable
                onPress={() => navigate(item.route)}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.row,
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <IconComp size={18} color={colors.textPrimary} strokeWidth={1.85} />
                </View>
                <View style={styles.rowText}>
                  <View style={styles.rowTitleLine}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
                      {item.label}
                    </Text>
                    {item.badge ? (
                      <View style={[styles.pillBadge, { backgroundColor: colors.accentSoft }]}>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontSize: 11 }]}>
                          {item.badge}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary }]} numberOfLines={1}>
                    {item.subtitle}
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.8} />
              </Pressable>
              {!isLast && <View style={[styles.divider, { backgroundColor: colors.hairline }]} />}
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={[TYPOGRAPHY.display, { color: colors.textPrimary }]}>More</Text>
          <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
            Planning tools, intelligence & preferences
          </Text>
        </View>

        {settings.isDemoMode && (
          <View
            style={[
              styles.demoBanner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.warning,
              },
            ]}
          >
            <View style={styles.demoHeader}>
              <View style={[styles.demoIconBox, { backgroundColor: colors.warningSoft }]}>
                <FlaskConical size={18} color={colors.warning} strokeWidth={1.9} />
              </View>
              <View style={styles.demoCopy}>
                <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                  Demo Mode Active
                </Text>
                <Text style={[TYPOGRAPHY.subheadline, { color: colors.textSecondary, marginTop: 2 }]}>
                  You are exploring sample accounts and transactions. Exit anytime to start with a clean ledger.
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => {
                haptics.medium();
                setConfirmExitDemo(true);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.demoExitBtn,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.textPrimary,
                },
              ]}
            >
              <Text style={[TYPOGRAPHY.callout, { color: colors.textInverse, fontWeight: '600' }]}>
                Exit Demo Mode & Start Fresh
              </Text>
            </Pressable>
          </View>
        )}

        {renderGroup('Finance', financeItems)}
        {renderGroup('Intelligence', intelligenceItems)}
        {renderGroup('Configuration', configurationItems)}
      </ScrollView>

      <Modal
        visible={confirmExitDemo}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmExitDemo(false)}
      >
        <View style={[styles.modalScrim, { backgroundColor: colors.scrim }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={[TYPOGRAPHY.title2, { color: colors.textPrimary }]}>
              Exit Demo Mode?
            </Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, marginTop: SPACING.xs }]}>
              All sample accounts, demo transactions, budgets, goals, and vehicles will be cleared so you can begin with your real finances.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setConfirmExitDemo(false)}
                disabled={exitingDemo}
                style={[
                  styles.modalBtn,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, borderWidth: 1 },
                ]}
              >
                <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleExitDemo}
                disabled={exitingDemo}
                style={[styles.modalBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={[TYPOGRAPHY.callout, { color: colors.onAccent, fontWeight: '600' }]}>
                  {exitingDemo ? 'Resetting...' : 'Start Fresh'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: 128,
  },
  header: {
    marginBottom: SPACING.lg,
    paddingHorizontal: SPACING.xxs,
  },
  demoBanner: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    gap: SPACING.md,
  },
  demoHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  demoIconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoCopy: {
    flex: 1,
  },
  demoExitBtn: {
    minHeight: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  section: {
    marginBottom: SPACING.lg,
  },
  groupCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    minHeight: 62,
    gap: SPACING.sm,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  pillBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
  },
  modalScrim: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  modalBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
