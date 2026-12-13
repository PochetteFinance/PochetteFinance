import { dockClearance } from '@/components/ui/dockGeometry';
import { NativeTabSwipeWrapper } from '@/components/ui/NativeTabSwipeWrapper';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Bell,
  Car,
  ChevronRight,
  Cloud,
  Coins,
  Download,
  FileBarChart2,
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
import { useTheme, getElevation, SPACING, RADII, TYPOGRAPHY } from '@/theme';
import { useFinanceStore } from '@/store/useFinanceStore';
import { haptics } from '@/utils/haptics';

interface HubRowItem {
  id: string;
  label: string;
  detail?: string;
  route: string;
  icon: LucideIcon;
}

export default function MoreHubScreen() {
  const bottomInset = useSafeAreaInsets().bottom;
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const settings = useFinanceStore((s) => s.settings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const monthlyReports = useFinanceStore((s) => s.monthlyReports);
  const exitDemoModeAndReset = useFinanceStore((s) => s.exitDemoModeAndReset);

  const unseenReportCount = monthlyReports.filter((r) => !r.isSeen && !r.isEmpty).length;

  const [confirmExitDemo, setConfirmExitDemo] = useState(false);
  const [exitingDemo, setExitingDemo] = useState(false);

  const financeItems: HubRowItem[] = [
    { id: 'accounts', label: 'Accounts', route: '/accounts', icon: Wallet },
    { id: 'budgets', label: 'Budgets', route: '/budgets', icon: PieChart },
    { id: 'goals', label: 'Savings goals', route: '/goals', icon: Target },
    { id: 'recurring', label: 'Recurring payments', route: '/recurring', icon: Repeat },
    { id: 'vehicles', label: 'Vehicles', route: '/vehicles', icon: Car },
    {
      id: 'monthly-reports',
      label: 'Monthly reports',
      detail:
        unseenReportCount > 0
          ? `${unseenReportCount} New`
          : monthlyReports.length > 0
            ? `${monthlyReports.length}`
            : undefined,
      route: '/reports',
      icon: FileBarChart2,
    },
  ];
  const preferences: HubRowItem[] = [
    { id: 'settings', label: 'App settings', route: '/settings', icon: Settings },
    { id: 'categories', label: 'Categories', route: '/settings/categories', icon: Tags },
    { id: 'currencies', label: 'Currencies', detail: settings.baseCurrency, route: '/settings/currencies', icon: Coins },
    { id: 'notifications', label: 'Notifications', route: '/settings/notifications', icon: Bell },
    { id: 'security', label: 'Security', route: '/settings/security', icon: Shield },
    { id: 'backup', label: 'Backup & export', route: '/settings/backup', icon: Download },
  ];
  const profile: HubRowItem[] = [
    { id: 'sync', label: syncStatus.userEmail || (syncStatus.isConfigured ? 'Sign in' : 'Cloud sync'),
      detail: syncStatus.userEmail ? 'Account' : undefined, route: '/settings/sync', icon: Cloud },
    { id: 'assistant', label: 'Ask Pochette', route: '/assistant', icon: Sparkles },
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
      <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary, marginBottom: SPACING.xs, marginLeft: SPACING.xxs }]}>
        {title}
      </Text>
      <View
        style={[
          styles.groupCard,
          getElevation(1, isDark),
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
                  idx === 0 && { borderTopLeftRadius: RADII.lg, borderTopRightRadius: RADII.lg },
                  isLast && { borderBottomLeftRadius: RADII.lg, borderBottomRightRadius: RADII.lg },
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}
              >
                <IconComp size={21} color={colors.accent} strokeWidth={1.85} />
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
                  {item.label}
                </Text>
                {item.detail && <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>{item.detail}</Text>}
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
    <NativeTabSwipeWrapper currentTab="more">
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: dockClearance(bottomInset) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>More</Text>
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

        {renderGroup('Pochette', profile)}
        {renderGroup('Money', financeItems)}
        {renderGroup('Preferences', preferences)}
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
    </NativeTabSwipeWrapper>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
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
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    minHeight: 52,
    gap: SPACING.sm,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 49,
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
