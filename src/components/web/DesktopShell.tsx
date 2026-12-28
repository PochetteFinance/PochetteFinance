import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useEffect, useMemo } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { router, usePathname, useSegments } from 'expo-router';
import {
  Activity,
  BarChart3,
  Bell,
  Car,
  Cloud,
  Coins,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileBarChart2,
  Gift,
  Home,
  LifeBuoy,
  Moon,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  Shield,
  Sparkles,
  Star,
  Sun,
  Tags,
  Target,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import { BrandLogo } from '@/components/BrandLogo';
import { Text } from '@/components/Typography';
import { useResponsive, SIDEBAR_WIDTH } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { isIouOpen } from '@/services/ious/engine';
import { useEntitlements } from '@/membership/access';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';

interface SidebarNavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  match: (pathname: string, segments: string[]) => boolean;
  badge?: string;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = (el.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

export function DesktopShell({ children }: { children: React.ReactNode }) {
  const { isDesktop } = useResponsive();
  const { colors, isDark } = useTheme();

  // Sync browser document background & theme-color with active app theme on web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.backgroundColor = colors.background;
    document.body.style.backgroundColor = colors.background;
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', colors.background);
    }
  }, [colors.background, isDark]);

  if (!isDesktop) {
    return <>{children}</>;
  }

  return <DesktopShellLayout>{children}</DesktopShellLayout>;
}

function DesktopShellLayout({ children }: { children: React.ReactNode }) {
  const { colors, isDark } = useTheme();
  const pathname = usePathname();
  const segments = useSegments() as string[];

  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const triggerSync = useFinanceStore((s) => s.triggerSync);
  const monthlyReports = useFinanceStore((s) => s.monthlyReports);
  const iouItems = useFinanceStore((s) => s.iouItems);
  const { tier: planTier, hasPlusLifetime, temporaryGrant } = useEntitlements();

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

  const unseenReportCount = useMemo(
    () => monthlyReports.filter((r) => !r.isSeen && !r.isEmpty).length,
    [monthlyReports],
  );
  const openIouCount = useMemo(
    () => iouItems.filter((i) => isIouOpen(i)).length,
    [iouItems],
  );
  const isOnboarding = segments[0] === 'onboarding';

  // Global desktop keyboard shortcuts (when no input is focused)
  useEffect(() => {
    if (isOnboarding || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (event.key === 'n' || event.key === 'N') {
        if (pathname !== '/transaction/new') {
          event.preventDefault();
          openTransactionEditor('/transaction/new');
        }
      } else if (event.key === '/') {
        if (pathname !== '/activity') {
          event.preventDefault();
          router.navigate('/(tabs)/activity');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOnboarding, pathname]);

  if (isOnboarding) {
    return <>{children}</>;
  }

  const workspaceItems: SidebarNavItem[] = [
    {
      id: 'home',
      label: 'Overview',
      href: '/(tabs)',
      icon: Home,
      match: (p, segs) =>
        p === '/' || (segs[0] === '(tabs)' && (!segs[1] || segs[1] === 'index')),
    },
    {
      id: 'activity',
      label: 'Activity',
      href: '/(tabs)/activity',
      icon: Activity,
      match: (p, segs) => p === '/activity' || segs[1] === 'activity' || segs[0] === 'transaction',
    },
    {
      id: 'insights',
      label: 'Insights',
      href: '/(tabs)/insights',
      icon: BarChart3,
      match: (p, segs) => p === '/insights' || segs[1] === 'insights',
    },
    {
      id: 'assistant',
      label: 'Ask Pochette',
      href: '/assistant',
      icon: Sparkles,
      match: (p, segs) => p === '/assistant' || segs[0] === 'assistant',
    },
  ];

  const moneyItems: SidebarNavItem[] = [
    {
      id: 'accounts',
      label: 'Accounts',
      href: '/accounts',
      icon: Wallet,
      match: (p, segs) => p.startsWith('/accounts') || segs[0] === 'accounts',
    },
    {
      id: 'investments',
      label: 'Investments',
      href: '/investments/overview',
      icon: TrendingUp,
      match: (p, segs) => p.startsWith('/investments') || segs[0] === 'investments',
    },
    {
      id: 'budgets',
      label: 'Budgets',
      href: '/budgets',
      icon: PieChart,
      match: (p, segs) => p.startsWith('/budgets') || segs[0] === 'budgets',
    },
    {
      id: 'goals',
      label: 'Savings Goals',
      href: '/goals',
      icon: Target,
      match: (p, segs) => p.startsWith('/goals') || segs[0] === 'goals',
    },
    {
      id: 'ious',
      label: 'Shared & Splits',
      href: '/ious',
      icon: Users,
      match: (p, segs) => p.startsWith('/ious') || segs[0] === 'ious',
      badge: openIouCount > 0 && !settings.hideBalances ? `${openIouCount}` : undefined,
    },
    {
      id: 'recurring',
      label: 'Recurring',
      href: '/recurring',
      icon: Repeat,
      match: (p, segs) => p.startsWith('/recurring') || segs[0] === 'recurring',
    },
    {
      id: 'vehicles',
      label: 'Vehicles',
      href: '/vehicles',
      icon: Car,
      match: (p, segs) => p.startsWith('/vehicles') || segs[0] === 'vehicles',
    },
    {
      id: 'reports',
      label: 'Monthly Reports',
      href: '/reports',
      icon: FileBarChart2,
      match: (p, segs) => p.startsWith('/reports') || segs[0] === 'reports',
      badge: unseenReportCount > 0 ? `${unseenReportCount}` : undefined,
    },
  ];

  const preferencesItems: SidebarNavItem[] = [
    {
      id: 'membership',
      label: 'Membership',
      href: '/settings/membership',
      icon: CreditCard,
      match: (p) => p === '/settings/membership',
      badge: planLabel,
    },
    {
      id: 'settings',
      label: 'Settings',
      href: '/settings',
      icon: Settings,
      match: (p) => p === '/settings',
    },
    {
      id: 'categories',
      label: 'Categories',
      href: '/settings/categories',
      icon: Tags,
      match: (p) => p === '/settings/categories',
    },
    {
      id: 'currencies',
      label: 'Currencies',
      href: '/settings/currencies',
      icon: Coins,
      match: (p) => p === '/settings/currencies',
      badge: settings.baseCurrency,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      href: '/settings/notifications',
      icon: Bell,
      match: (p) => p === '/settings/notifications',
    },
    {
      id: 'backup',
      label: 'Backup & Export',
      href: '/settings/backup',
      icon: Download,
      match: (p) => p === '/settings/backup',
    },
    {
      id: 'security',
      label: 'Security',
      href: '/settings/security',
      icon: Shield,
      match: (p) => p === '/settings/security',
    },
    {
      id: 'referrals',
      label: 'Invite Friends',
      href: '/settings/referrals',
      icon: Gift,
      match: (p) => p === '/settings/referrals',
    },
    {
      id: 'review',
      label: 'Rate & Review',
      href: '/settings/review',
      icon: Star,
      match: (p) => p === '/settings/review',
    },
    {
      id: 'support',
      label: 'Support',
      href: '/settings/support',
      icon: LifeBuoy,
      match: (p) => p === '/settings/support',
    },
  ];

  const renderSection = (title: string, items: SidebarNavItem[]) => (
    <View style={styles.navSection}>
      <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>{title}</Text>
      {items.map((item) => {
        const active = item.match(pathname, segments);
        const Icon = item.icon;
        return (
          <Pressable
            key={item.id}
            onPress={() => router.navigate(item.href as never)}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            style={({ pressed, hovered }) => [
              styles.navItem,
              {
                backgroundColor: active
                  ? colors.accentSoft
                  : pressed
                    ? colors.surfacePressed
                    : hovered
                      ? isDark
                        ? 'rgba(255,255,255,0.05)'
                        : 'rgba(9,9,11,0.04)'
                      : 'transparent',
              },
            ]}
          >
            <Icon
              size={18}
              color={active ? colors.accent : colors.textSecondary}
              strokeWidth={active ? 2.2 : 1.8}
            />
            <Text
              style={[
                TYPOGRAPHY.callout,
                {
                  flex: 1,
                  color: active ? colors.accent : colors.textPrimary,
                  fontWeight: active ? '600' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {item.label}
            </Text>
            {item.badge ? (
              <View
                style={[
                  styles.navBadge,
                  {
                    backgroundColor: active ? colors.accent : colors.surfaceSubtle,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.navBadgeText,
                    { color: active ? colors.onAccent : colors.textSecondary },
                  ]}
                >
                  {item.badge}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );

  const toggleTheme = () => {
    updateSettings({ appearanceMode: isDark ? 'light' : 'dark' }).catch(() => {});
  };

  const toggleMask = () => {
    updateSettings({ hideBalances: !settings.hideBalances }).catch(() => {});
  };

  return (
    <View style={[styles.shell, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.sidebar,
          {
            width: SIDEBAR_WIDTH,
            backgroundColor: isDark ? colors.surface : '#FAFAFB',
            borderRightColor: colors.border,
          },
        ]}
      >
        {/* Brand Header */}
        <View style={styles.brandHeader}>
          <Pressable
            onPress={() => router.navigate('/(tabs)')}
            style={styles.brandBtn}
            accessibilityRole="button"
            accessibilityLabel="Pochette Home"
          >
            <View style={{ marginRight: 0, marginTop: -3 }}>
              <BrandLogo size={20} />
            </View>
            <Text style={[styles.brandWordmark, { color: colors.textPrimary }]}>ochette</Text>
          </Pressable>
          <View style={styles.quickIcons}>
            <Pressable
              onPress={toggleMask}
              accessibilityRole="button"
              accessibilityLabel={settings.hideBalances ? 'Show balances' : 'Hide balances'}
              style={({ hovered }) => [
                styles.iconBtn,
                {
                  backgroundColor: hovered ? colors.surfacePressed : 'transparent',
                },
              ]}
            >
              {settings.hideBalances ? (
                <EyeOff size={16} color={colors.textSecondary} strokeWidth={1.9} />
              ) : (
                <Eye size={16} color={colors.textSecondary} strokeWidth={1.9} />
              )}
            </Pressable>
            <Pressable
              onPress={toggleTheme}
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              style={({ hovered }) => [
                styles.iconBtn,
                {
                  backgroundColor: hovered ? colors.surfacePressed : 'transparent',
                },
              ]}
            >
              {isDark ? (
                <Sun size={16} color={colors.textSecondary} strokeWidth={1.9} />
              ) : (
                <Moon size={16} color={colors.textSecondary} strokeWidth={1.9} />
              )}
            </Pressable>
          </View>
        </View>

        {/* Primary New Transaction CTA */}
        <View style={styles.ctaWrap}>
          <Pressable
            onPress={() => openTransactionEditor('/transaction/new')}
            accessibilityRole="button"
            accessibilityLabel="Record new transaction"
            style={({ pressed, hovered }) => [
              styles.ctaBtn,
              {
                backgroundColor: colors.accent,
                opacity: pressed ? 0.88 : hovered ? 0.94 : 1,
              },
            ]}
          >
            <Plus size={18} color={colors.onAccent} strokeWidth={2.4} />
            <Text style={[TYPOGRAPHY.callout, { color: colors.onAccent, fontWeight: '600', flex: 1 }]}>
              New Transaction
            </Text>
            <View
              style={[
                styles.kbdPill,
                { backgroundColor: isDark ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.22)' },
              ]}
            >
              <Text style={[styles.kbdText, { color: colors.onAccent }]}>N</Text>
            </View>
          </Pressable>
        </View>

        {/* Scrollable Navigation Links */}
        <ScrollView
          style={styles.navScroll}
          contentContainerStyle={styles.navScrollContent}
          showsVerticalScrollIndicator={false}
        >
          {renderSection('WORKSPACE', workspaceItems)}
          {renderSection('MONEY', moneyItems)}
          {renderSection('PREFERENCES', preferencesItems)}
        </ScrollView>

        {/* Footer: Cloud Sync Status */}
        <View style={[styles.sidebarFooter, { borderTopColor: colors.hairline }]}>
          <View style={styles.syncFooterWrap}>
            <Pressable
              onPress={() => router.navigate('/settings/sync' as never)}
              accessibilityRole="button"
              accessibilityLabel="Cloud sync settings"
              style={({ hovered }) => [
                styles.syncRow,
                {
                  flex: 1,
                  backgroundColor:
                    pathname === '/settings/sync'
                      ? colors.accentSoft
                      : hovered
                        ? colors.surfacePressed
                        : 'transparent',
                },
              ]}
            >
              <Cloud
                size={17}
                color={
                  syncStatus.lastError
                    ? colors.expense
                    : syncStatus.userEmail
                      ? colors.accent
                      : colors.textSecondary
                }
                strokeWidth={1.9}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[TYPOGRAPHY.caption, { color: colors.textPrimary, fontWeight: '600' }]}
                  numberOfLines={1}
                >
                  {syncStatus.userEmail || (syncStatus.isConfigured ? 'Sign in to Sync' : 'Local Storage')}
                </Text>
                <Text
                  style={[
                    styles.syncSub,
                    { color: syncStatus.lastError ? colors.expense : colors.textTertiary },
                  ]}
                  numberOfLines={1}
                >
                  {syncStatus.isSyncing
                    ? 'Syncing...'
                    : syncStatus.lastError
                      ? 'Sync error · tap to inspect'
                      : syncStatus.pendingCount > 0
                        ? `${syncStatus.pendingCount} pending change${syncStatus.pendingCount === 1 ? '' : 's'}`
                        : syncStatus.userEmail
                          ? 'Cloud sync active'
                          : 'Saved in browser'}
                </Text>
              </View>
            </Pressable>

            {syncStatus.userEmail ? (
              <Pressable
                onPress={() => void triggerSync({ fullPull: true })}
                disabled={syncStatus.isSyncing}
                accessibilityRole="button"
                accessibilityLabel="Sync now with cloud"
                style={({ hovered, pressed }) => [
                  styles.quickSyncBtn,
                  {
                    backgroundColor: hovered ? colors.surfacePressed : 'transparent',
                    opacity: syncStatus.isSyncing ? 0.45 : pressed ? 0.7 : 1,
                  },
                ]}
              >
                <RefreshCw
                  size={15}
                  color={syncStatus.lastError ? colors.expense : colors.textSecondary}
                  strokeWidth={2}
                />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      {/* Main Content Pane */}
      <View style={[styles.main, { backgroundColor: colors.background }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  sidebar: {
    height: '100%',
    borderRightWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  brandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandWordmark: {
    fontFamily: 'MontserratExtraBold',
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -1.0,
  },
  quickIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaWrap: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
  },
  kbdPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  kbdText: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
  },
  navScroll: {
    flex: 1,
  },
  navScrollContent: {
    paddingHorizontal: SPACING.sm,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
  },
  navSection: {
    gap: 2,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    paddingHorizontal: 10,
    marginBottom: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: RADII.sm,
  },
  navBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  navBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  sidebarFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm,
  },
  syncFooterWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  quickSyncBtn: {
    width: 32,
    height: 32,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },
  syncSub: {
    fontSize: 11,
    lineHeight: 14,
    marginTop: 1,
  },
  main: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    height: '100%',
  },
});
