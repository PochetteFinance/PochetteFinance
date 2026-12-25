import { openScreen } from '@/utils/openScreen';
import { dockClearance } from '@/components/ui/dockGeometry';
import { NativeTabSwipeWrapper } from '@/components/ui/NativeTabSwipeWrapper';
import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Car,
  ChevronRight,
  Cloud,
  Coins,
  CreditCard,
  FileBarChart2,
  Gift,
  LifeBuoy,
  Mic,
  PieChart,
  Repeat,
  Settings,
  Sparkles,
  Zap,
  Tags,
  Target,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme, getElevation, SPACING, RADII, TYPOGRAPHY } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { AnimatedPageTitle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { WorkspaceSwitcherSheet } from '@/components/workspaces/WorkspaceSwitcherSheet';
import { useEntitlements } from '@/membership/access';
import { useVoicePreferences } from '@/voice/preferences';
import { useCaptureInbox } from '@/capture/inbox';
import { haptics } from '@/utils/haptics';
import { CloudPullToRefresh } from '@/components/ui';

interface HubRowItem {
  id: string;
  label: string;
  detail?: string;
  detailAccent?: boolean;
  route: string;
  icon: LucideIcon;
}

export default function MoreHubScreen() {
  const bottomInset = useSafeAreaInsets().bottom;
  const { colors, isDark } = useTheme();
  const { isDesktop, pageMaxWidth } = useResponsive();
  const settings = useFinanceStore((s) => s.settings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const monthlyReports = useFinanceStore((s) => s.monthlyReports);
  const { tier: planTier, hasPlusLifetime, temporaryGrant } = useEntitlements();
  const [workspaceSwitcherOpen, setWorkspaceSwitcherOpen] = React.useState(false);
  const activeWorkspace = useWorkspaceStore((s) => s.getActiveWorkspace());
  const sharedCount = useWorkspaceStore(
    (s) => s.workspaces.filter((w) => !w.isPersonal && w.status !== 'archived').length,
  );
  const { scope: captureScope } = useVoicePreferences();
  const pendingCaptureCount = useCaptureInbox((state) => {
    const inbox = captureScope ? state[captureScope] : undefined;
    return inbox?.enabled ? inbox.items.filter((item) => item.status === 'pending').length : 0;
  });

  const unseenReportCount = monthlyReports.filter((r) => !r.isSeen && !r.isEmpty).length;
  const planLabel =
    planTier === 'pro'
      ? 'Pro'
      : planTier === 'plus'
        ? hasPlusLifetime
          ? 'Plus Lifetime'
          : temporaryGrant
            ? `Plus (${temporaryGrant.remainingDays}d)`
            : 'Plus'
        : 'Free';

  const moneyItems: HubRowItem[] = [
    { id: 'accounts', label: 'Accounts', route: '/accounts', icon: Wallet },
    { id: 'investments', label: 'Investments', route: '/investments/overview', icon: TrendingUp },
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
      detailAccent: unseenReportCount > 0,
      route: '/reports',
      icon: FileBarChart2,
    },
  ];

  const smartTools: HubRowItem[] = [
    { id: 'assistant', label: 'Ask Pochette', route: '/assistant', icon: Sparkles },
    {
      id: 'smart-capture',
      label: 'Smart Capture',
      detail:
        pendingCaptureCount > 0 && !settings.hideBalances
          ? `${pendingCaptureCount} New`
          : undefined,
      detailAccent: pendingCaptureCount > 0 && !settings.hideBalances,
      route: '/settings/smart-capture',
      icon: Zap,
    },
    { id: 'voice', label: 'Pochette Voice', route: '/settings/voice', icon: Mic },
  ];

  const settingsItems: HubRowItem[] = [
    { id: 'categories', label: 'Categories', route: '/settings/categories', icon: Tags },
    {
      id: 'currencies',
      label: 'Currencies',
      detail: settings.baseCurrency,
      route: '/settings/currencies',
      icon: Coins,
    },
    { id: 'settings', label: 'App settings', route: '/settings', icon: Settings },
    { id: 'referrals', label: 'Invite friends', route: '/settings/referrals', icon: Gift },
    { id: 'support', label: 'Support', route: '/settings/support', icon: LifeBuoy },
  ];

  const navigate = (route: string) => {
    haptics.selection();
    openScreen(route as never);
  };

  const renderAccountCard = () => (
    <View
      style={[
        styles.accountCard,
        getElevation(1, isDark),
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <Pressable
        onPress={() => navigate('/settings/sync')}
        accessibilityRole="button"
        accessibilityLabel={
          syncStatus.userEmail ? `Account ${syncStatus.userEmail}` : 'Sign in and Cloud Sync'
        }
        style={({ pressed }) => [
          styles.accountRow,
          { borderTopLeftRadius: RADII.lg, borderTopRightRadius: RADII.lg },
          pressed && { backgroundColor: colors.surfacePressed },
        ]}
      >
        <View style={[styles.accountIcon, { backgroundColor: colors.accentSoft }]}>
          <Cloud size={20} color={colors.accent} strokeWidth={1.9} />
        </View>
        <View style={styles.accountCopy}>
          <Text
            style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, fontWeight: '600' }]}
            numberOfLines={1}
          >
            {syncStatus.userEmail || (syncStatus.isConfigured ? 'Sign in & Cloud Sync' : 'Cloud sync')}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={1}>
            {syncStatus.userEmail ? 'Synced Pochette account' : 'Sync your wallets across devices'}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.8} />
      </Pressable>

      <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

      <Pressable
        onPress={() => navigate('/settings/membership')}
        accessibilityRole="button"
        accessibilityLabel={`Membership plan: ${planLabel}`}
        style={({ pressed }) => [
          styles.row,
          pressed && { backgroundColor: colors.surfacePressed },
        ]}
      >
        <CreditCard size={21} color={colors.accent} strokeWidth={1.85} />
        <Text
          style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}
          numberOfLines={1}
        >
          Membership
        </Text>
        <View
          style={[
            styles.planPill,
            {
              backgroundColor: planLabel === 'Free' ? colors.surfaceSubtle : colors.accentSoft,
              borderColor: planLabel === 'Free' ? colors.border : colors.accent,
            },
          ]}
        >
          <Text
            style={[
              styles.planPillText,
              { color: planLabel === 'Free' ? colors.textPrimary : colors.accent },
            ]}
          >
            {planLabel}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.8} />
      </Pressable>

      <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

      <Pressable
        onPress={() => {
          haptics.selection();
          setWorkspaceSwitcherOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Shared Pochettes, current workspace ${activeWorkspace.name}`}
        style={({ pressed }) => [
          styles.row,
          { borderBottomLeftRadius: RADII.lg, borderBottomRightRadius: RADII.lg },
          pressed && { backgroundColor: colors.surfacePressed },
        ]}
      >
        <Users size={21} color={colors.accent} strokeWidth={1.85} />
        <Text
          style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}
          numberOfLines={1}
        >
          Shared Pochettes
        </Text>
        <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]} numberOfLines={1}>
          {activeWorkspace.isPersonal
            ? sharedCount > 0
              ? `${sharedCount} shared`
              : 'Personal'
            : activeWorkspace.name}
        </Text>
        <ChevronRight size={18} color={colors.textTertiary} strokeWidth={1.8} />
      </Pressable>
    </View>
  );

  const renderGroup = (title: string, items: HubRowItem[]) => (
    <View style={styles.section}>
      <Text
        style={[
          TYPOGRAPHY.headline,
          { color: colors.textPrimary, marginBottom: SPACING.xs, marginLeft: SPACING.xxs },
        ]}
      >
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
                <Text
                  style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flex: 1 }]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
                {item.detail ? (
                  item.detailAccent ? (
                    <View style={[styles.badgePill, { backgroundColor: colors.accentSoft }]}>
                      <Text style={[styles.badgePillText, { color: colors.accent }]}>
                        {item.detail}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[TYPOGRAPHY.callout, { color: colors.textSecondary }]}>
                      {item.detail}
                    </Text>
                  )
                ) : null}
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
        <CloudPullToRefresh>
          {({ scrollProps }) => (
            <ScrollView
              contentContainerStyle={[
                styles.scrollContent,
                isDesktop && {
                  width: '100%',
                  maxWidth: pageMaxWidth,
                  alignSelf: 'center',
                  paddingHorizontal: SPACING.xl,
                  paddingTop: SPACING.lg,
                },
                { paddingBottom: isDesktop ? 56 : dockClearance(bottomInset) },
              ]}
              showsVerticalScrollIndicator={false}
              {...scrollProps}
            >
              <View style={[styles.header, isDesktop && { paddingHorizontal: 0 }]}>
                {isDesktop ? (
                  <AnimatedPageTitle>More</AnimatedPageTitle>
                ) : (
                  <Text style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>More</Text>
                )}
              </View>

              {renderAccountCard()}

              {isDesktop ? (
                <View style={styles.desktopGrid}>
                  <View style={styles.desktopCol}>{renderGroup('Money', moneyItems)}</View>
                  <View style={styles.desktopCol}>
                    {renderGroup('Smart Tools', smartTools)}
                    {renderGroup('Settings', settingsItems)}
                  </View>
                </View>
              ) : (
                <>
                  {renderGroup('Money', moneyItems)}
                  {renderGroup('Smart Tools', smartTools)}
                  {renderGroup('Settings', settingsItems)}
                </>
              )}
            </ScrollView>
          )}
        </CloudPullToRefresh>
      </SafeAreaView>
      <WorkspaceSwitcherSheet
        visible={workspaceSwitcherOpen}
        onClose={() => setWorkspaceSwitcherOpen(false)}
      />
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
    marginBottom: SPACING.md,
    paddingHorizontal: SPACING.xxs,
  },
  accountCard: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: SPACING.lg,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    minHeight: 62,
  },
  accountIcon: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  planPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  planPillText: {
    fontSize: 12,
    fontWeight: '700',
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
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  badgePillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 49,
  },
  desktopGrid: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.lg,
  },
  desktopCol: {
    flex: 1,
    minWidth: 0,
  },
});
