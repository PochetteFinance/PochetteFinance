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
  Bell,
  BookOpen,
  Car,
  ChevronRight,
  Cloud,
  Coins,
  CreditCard,
  Download,
  FileBarChart2,
  Mic,
  PieChart,
  Repeat,
  Settings,
  Shield,
  Sparkles,
  Tags,
  Target,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme, getElevation, SPACING, RADII, TYPOGRAPHY } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { AnimatedPageTitle } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { haptics } from '@/utils/haptics';
import { CloudPullToRefresh } from '@/components/ui';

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
  const { isDesktop, pageMaxWidth } = useResponsive();
  const settings = useFinanceStore((s) => s.settings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const monthlyReports = useFinanceStore((s) => s.monthlyReports);

  const unseenReportCount = monthlyReports.filter((r) => !r.isSeen && !r.isEmpty).length;

  const financeItems: HubRowItem[] = [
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
    { id: 'membership', label: 'Membership', detail: 'Free, Plus, and Pro', route: '/settings/membership', icon: CreditCard },
    { id: 'sync', label: syncStatus.userEmail || (syncStatus.isConfigured ? 'Sign in' : 'Cloud sync'),
      detail: syncStatus.userEmail ? 'Account' : undefined, route: '/settings/sync', icon: Cloud },
    { id: 'voice', label: 'Pochette Voice', detail: 'Settings & help', route: '/settings/voice', icon: Mic },
    { id: 'voice-practice', label: 'Voice practice', route: '/settings/voice-practice', icon: BookOpen },
    { id: 'assistant', label: 'Ask Pochette', route: '/assistant', icon: Sparkles },
  ];

  const navigate = (route: string) => {
    haptics.selection();
    openScreen(route as never);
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

        {isDesktop ? (
          <View style={styles.desktopGrid}>
            <View style={styles.desktopCol}>{renderGroup('Money', financeItems)}</View>
            <View style={styles.desktopCol}>
              {renderGroup('Preferences', preferences)}
              {renderGroup('Pochette', profile)}
            </View>
          </View>
        ) : (
          <>
            {renderGroup('Pochette', profile)}
            {renderGroup('Money', financeItems)}
            {renderGroup('Preferences', preferences)}
          </>
        )}
      </ScrollView>
        )}
      </CloudPullToRefresh>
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
