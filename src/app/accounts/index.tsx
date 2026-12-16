import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import {
  openAccountDetailFromNode,
  preloadAccountDetailRoute,
} from '@/utils/openAccountDetail';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Archive,
  ArrowDownUp,
  ArrowLeft,
  ChevronRight,
  Pencil,
  Plus,
} from 'lucide-react-native';
import {
  isLiabilityAccount,
  type Account,
} from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { AccountOrderSheet } from '@/components/ui/AccountOrderSheet';
import { AccountCardCarousel3D } from '@/components/ui/AccountCardCarousel3D';
import { useFinanceStore } from '@/store/useFinanceStore';
import {
  convertMinorAmount,
  formatMoney,
  resolveExchangeRate,
} from '@/utils/money';
import { haptics } from '@/utils/haptics';
import {
  AccountFormSheet,
  AnimatedBalance,
  Badge,
  BottomSheet,
  Button,
  EmptyState,
  ScreenContainer,
} from '@/components/ui';

type AccountFilter = 'all' | 'assets' | 'liabilities';

export default function AccountsIndexScreen() {
  const { colors, isDark } = useTheme();
  const { isDesktop } = useResponsive();
  const insets = useSafeAreaInsets();
  const accounts = useFinanceStore((s) => s.accounts);
  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addAccount = useFinanceStore((s) => s.addAccount);
  const updateAccount = useFinanceStore((s) => s.updateAccount);
  const reorderAccounts = useFinanceStore((s) => s.reorderAccounts);
  const archiveAccount = useFinanceStore((s) => s.archiveAccount);
  const deleteAccount = useFinanceStore((s) => s.deleteAccount);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [archivedSheetOpen, setArchivedSheetOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [filter, setFilter] = useState<AccountFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [liftedAccountId, setLiftedAccountId] = useState<string | null>(null);
  const [isScreenFocused, setIsScreenFocused] = useState(true);
  const activeNodeRef = useRef<React.ComponentRef<typeof View> | null>(null);

  useFocusEffect(
    useCallback(() => {
      setIsScreenFocused(true);
      setLiftedAccountId(null);
      return () => {
        setIsScreenFocused(false);
      };
    }, []),
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      preloadAccountDetailRoute();
    }, 250);
    return () => clearTimeout(timer);
  }, []);

  const handleCardPress = useCallback(
    (acc: Account, node: React.ComponentRef<typeof View> | null) => {
      activeNodeRef.current = node;
      openAccountDetailFromNode(acc.id, node, setLiftedAccountId);
    },
    [],
  );

  const editingAccountTransactionCount = useMemo(() => {
    if (!editingAccount) return 0;
    return transactions.filter(
      (t) =>
        !t.deletedAt &&
        (t.accountId === editingAccount.id || t.toAccountId === editingAccount.id),
    ).length;
  }, [editingAccount, transactions]);

  const baseCurrency = settings.baseCurrency;
  const masked = settings.hideBalances;

  const activeAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !a.deletedAt && !a.isArchived)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [accounts],
  );

  const archivedAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && a.isArchived),
    [accounts],
  );

  const assetAccounts = useMemo(
    () => activeAccounts.filter((a) => !isLiabilityAccount(a.type)),
    [activeAccounts],
  );

  const liabilityAccounts = useMemo(
    () => activeAccounts.filter((a) => isLiabilityAccount(a.type)),
    [activeAccounts],
  );

  const effectiveFilter: AccountFilter =
    (filter === 'assets' && assetAccounts.length === 0) ||
    (filter === 'liabilities' && liabilityAccounts.length === 0)
      ? 'all'
      : filter;

  const visibleAccounts = useMemo(() => {
    if (effectiveFilter === 'assets') return assetAccounts;
    if (effectiveFilter === 'liabilities') return liabilityAccounts;
    return activeAccounts;
  }, [activeAccounts, assetAccounts, effectiveFilter, liabilityAccounts]);

  const activeAccount = visibleAccounts[Math.min(activeIndex, Math.max(0, visibleAccounts.length - 1))] ?? null;

  const activeCreditPct = useMemo(() => {
    if (!activeAccount || activeAccount.type !== 'credit_card') return null;
    const limit = activeAccount.creditLimitMinor ?? 0;
    if (limit <= 0) return null;
    const used = Math.max(0, -activeAccount.currentBalanceMinor);
    return Math.min(100, Math.round((used / limit) * 100));
  }, [activeAccount]);

  const netWorthSummary = useMemo(() => {
    let assetsMinor = 0;
    let liabilitiesMinor = 0;
    let missingRates = 0;

    for (const acc of activeAccounts) {
      if (!acc.includeInNetWorth) continue;
      let val = acc.currentBalanceMinor;
      if (acc.currencyCode.toUpperCase() !== baseCurrency.toUpperCase()) {
        const rate = resolveExchangeRate(acc.currencyCode, baseCurrency, exchangeRates);
        const conv = convertMinorAmount(acc.currentBalanceMinor, acc.currencyCode, baseCurrency, rate?.rate);
        if (conv === null) {
          missingRates += 1;
          continue;
        }
        val = conv;
      }

      if (isLiabilityAccount(acc.type) || val < 0) {
        liabilitiesMinor += Math.abs(val);
      } else {
        assetsMinor += val;
      }
    }

    return {
      assetsMinor,
      liabilitiesMinor,
      netWorthMinor: assetsMinor - liabilitiesMinor,
      missingRates,
    };
  }, [activeAccounts, baseCurrency, exchangeRates]);

  const openAddModal = () => {
    haptics.selection();
    setEditingAccount(null);
    setSheetOpen(true);
  };

  const openEditModal = useCallback((acc: Account) => {
    haptics.selection();
    setEditingAccount(acc);
    setSheetOpen(true);
  }, []);

  const reorderButton = activeAccounts.length > 1 ? (
    <Button
      title="Reorder"
      variant="secondary"
      size="sm"
      leftElement={<ArrowDownUp size={15} color={colors.textPrimary} />}
      onPress={() => {
        haptics.selection();
        setOrderOpen(true);
      }}
    />
  ) : null;

  const archivedButton = archivedAccounts.length > 0 ? (
    <Button
      title={`Archived (${archivedAccounts.length})`}
      variant="secondary"
      size="sm"
      leftElement={<Archive size={14} color={colors.textSecondary} />}
      onPress={() => {
        haptics.selection();
        setArchivedSheetOpen(true);
      }}
    />
  ) : null;

  const hasBothGroups = assetAccounts.length > 0 && liabilityAccounts.length > 0;
  const isModalOpen = sheetOpen || orderOpen || archivedSheetOpen;

  return (
    <ScreenContainer
      scroll={false}
      padded={false}
      style={{ backgroundColor: isDark ? '#000000' : colors.background }}
      header={isDesktop ? (
        <ResponsiveHeader
          title="Accounts"
          hideBackOnDesktop
          right={(
            <View style={styles.headerActions}>
              {archivedButton}
              {reorderButton}
              <Button
                title="Add Account"
                size="sm"
                onPress={openAddModal}
                leftElement={<Plus size={16} color={colors.onAccent} strokeWidth={2.4} />}
              />
            </View>
          )}
        />
      ) : (
        <View style={styles.topBar}>
          <Pressable
            onPress={() => safeGoBack('/(tabs)')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <ArrowLeft size={18} color={colors.textPrimary} />
          </Pressable>

          <View style={styles.headerActions}>
            {archivedAccounts.length > 0 ? (
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setArchivedSheetOpen(true);
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Archived accounts (${archivedAccounts.length})`}
                style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Archive size={16} color={colors.textSecondary} />
              </Pressable>
            ) : null}
            {reorderButton}
            <Pressable
              onPress={openAddModal}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Add account"
              style={[styles.iconBtn, { backgroundColor: colors.accent, borderWidth: 0 }]}
            >
              <Plus size={19} color={colors.onAccent} strokeWidth={2.4} />
            </Pressable>
          </View>
        </View>
      )}
    >
      <View style={styles.screenBody}>
        {/* Compact Net Worth & Filter Header Strip */}
        <View
          style={[
            styles.summaryBar,
            {
              borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border,
              backgroundColor: isDark ? 'rgba(0,0,0,0.86)' : colors.background,
            },
          ]}
        >
          <View style={isDesktop ? styles.summaryTopRow : styles.summaryStack}>
            <View style={{ gap: 2, flex: isDesktop ? 1 : undefined }}>
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                TOTAL NET WORTH
              </Text>
              <AnimatedBalance
                amountMinor={netWorthSummary.netWorthMinor}
                currencyCode={baseCurrency}
                masked={masked}
                onToggleMask={() => updateSettings({ hideBalances: !masked }).catch(() => {})}
                size="lg"
              />
            </View>

            <View style={styles.compactKpis}>
              <View style={[styles.kpiChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.kpiChipLabel, { color: colors.textTertiary }]}>Assets</Text>
                <Text
                  style={[styles.kpiChipValue, { color: colors.income, fontVariant: ['tabular-nums'] }]}
                  numberOfLines={1}
                >
                  {formatMoney(netWorthSummary.assetsMinor, baseCurrency, { masked })}
                </Text>
              </View>
              {netWorthSummary.liabilitiesMinor > 0 ? (
                <View style={[styles.kpiChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={[styles.kpiChipLabel, { color: colors.textTertiary }]}>Liabilities</Text>
                  <Text
                    style={[styles.kpiChipValue, { color: colors.expense, fontVariant: ['tabular-nums'] }]}
                    numberOfLines={1}
                  >
                    {formatMoney(netWorthSummary.liabilitiesMinor, baseCurrency, { masked })}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {netWorthSummary.missingRates > 0 ? (
            <Badge
              label={`${netWorthSummary.missingRates} foreign account excluded (rate missing)`}
              tone="warning"
              style={{ alignSelf: 'flex-start', marginTop: 4 }}
            />
          ) : null}

          {hasBothGroups ? (
            <View style={styles.filterRow}>
              {(
                [
                  { key: 'all', label: `All (${activeAccounts.length})` },
                  { key: 'assets', label: `Assets (${assetAccounts.length})` },
                  { key: 'liabilities', label: `Liabilities (${liabilityAccounts.length})` },
                ] as const
              ).map((tab) => {
                const selected = effectiveFilter === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => {
                      haptics.selection();
                      setFilter(tab.key);
                      setActiveIndex(0);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: selected
                          ? colors.accent
                          : isDark
                            ? 'rgba(255,255,255,0.07)'
                            : colors.surface,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        { color: selected ? colors.onAccent : colors.textSecondary },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        {/* 3D Interactive Card Carousel Stage */}
        {visibleAccounts.length === 0 ? (
          <View style={styles.emptyWrap}>
            <EmptyState
              icon="wallet"
              title="No accounts yet"
              description="Add your cash wallet, bank account, credit card, or savings vault."
              actionLabel="Add Account"
              onAction={openAddModal}
            />
          </View>
        ) : (
          <View style={styles.carouselStage}>
            <AccountCardCarousel3D
              accounts={visibleAccounts}
              masked={masked}
              onActiveIndexChange={setActiveIndex}
              onCardPress={handleCardPress}
              onCardLongPress={openEditModal}
              liftedAccountId={liftedAccountId}
              paused={isModalOpen || !isScreenFocused}
            />

            {/* Floating Active-Card Footer Controls (clears bottom-right VoiceDock FAB on mobile) */}
            {activeAccount ? (
              <View
                style={[
                  styles.activeFooter,
                  {
                    borderTopColor: isDark ? 'rgba(255,255,255,0.08)' : colors.border,
                    backgroundColor: isDark ? 'rgba(0,0,0,0.88)' : colors.background,
                    paddingBottom: isDesktop ? SPACING.sm : Math.max(insets.bottom, 14) + 6,
                    paddingRight: isDesktop ? SPACING.md : 78,
                  },
                ]}
              >
                <View style={styles.activeFooterRow}>
                  <View style={styles.activeMeta}>
                    <View style={styles.activeTitleRow}>
                      <Text
                        style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary, flexShrink: 1 }]}
                        numberOfLines={1}
                      >
                        {activeAccount.name}
                      </Text>
                      {visibleAccounts.length > 1 ? (
                        <Text style={[styles.counterText, { color: colors.textTertiary }]}>
                          {activeIndex + 1} / {visibleAccounts.length}
                        </Text>
                      ) : null}
                    </View>
                    {activeCreditPct !== null ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Credit used: {masked ? '••%' : `${activeCreditPct}%`}
                      </Text>
                    ) : visibleAccounts.length > 1 ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        {Platform.OS === 'web'
                          ? 'Scroll, drag, or use ↑↓ keys • Click card to open'
                          : 'Swipe up or down to browse • Tap card to open'}
                      </Text>
                    ) : (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        Tap card to view transactions
                      </Text>
                    )}
                  </View>

                  <View style={styles.activeActions}>
                    <Pressable
                      onPress={() => openEditModal(activeAccount)}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${activeAccount.name}`}
                      style={[
                        styles.footerActionBtn,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <Pencil size={14} color={colors.textPrimary} />
                      <Text style={[styles.footerActionText, { color: colors.textPrimary }]}>
                        Edit
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleCardPress(activeAccount, activeNodeRef.current)}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${activeAccount.name} details`}
                      style={[
                        styles.footerActionBtn,
                        { backgroundColor: colors.accent, borderColor: colors.accent },
                      ]}
                    >
                      <Text style={[styles.footerActionText, { color: colors.onAccent }]}>
                        Open
                      </Text>
                      <ChevronRight size={14} color={colors.onAccent} />
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        )}
      </View>

      {/* Archived Accounts Sheet */}
      <BottomSheet
        visible={archivedSheetOpen}
        onClose={() => setArchivedSheetOpen(false)}
        title="Archived Accounts"
        subtitle={`${archivedAccounts.length} archived`}
      >
        <View style={{ gap: SPACING.xs }}>
          {archivedAccounts.map((acc) => (
            <View
              key={acc.id}
              style={[
                styles.archivedRow,
                { borderBottomColor: colors.border },
              ]}
            >
              <Pressable
                onPress={() => {
                  setArchivedSheetOpen(false);
                  openEditModal(acc);
                }}
                style={{ flex: 1 }}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${acc.name}`}
              >
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                  {acc.name}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                  {formatMoney(acc.currentBalanceMinor, acc.currencyCode, { masked })}
                </Text>
              </Pressable>
              <Button
                title="Restore"
                variant="secondary"
                size="sm"
                onPress={() => archiveAccount(acc.id, false).catch(() => {})}
              />
            </View>
          ))}
        </View>
      </BottomSheet>

      {/* Add / Edit Account Sheet */}
      <AccountFormSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        account={editingAccount}
        baseCurrency={baseCurrency}
        masked={masked}
        transactionCount={editingAccountTransactionCount}
        onArchiveToggle={async (acc) => {
          await archiveAccount(acc.id, !acc.isArchived);
        }}
        onDelete={async (acc) => {
          await deleteAccount(acc.id);
        }}
        onSubmit={async (payload) => {
          if (editingAccount) {
            await updateAccount(editingAccount.id, {
              name: payload.name,
              type: payload.type,
              icon: payload.icon,
              cardStyle: payload.cardStyle,
              creditLimitMinor: payload.creditLimitMinor,
              includeInNetWorth: payload.includeInNetWorth,
              notes: payload.notes,
            });
          } else {
            await addAccount(payload);
          }
        }}
      />

      <AccountOrderSheet
        accounts={activeAccounts}
        visible={orderOpen}
        onClose={() => setOrderOpen(false)}
        onSave={reorderAccounts}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  screenBody: {
    flex: 1,
    width: '100%',
  },
  summaryBar: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: SPACING.xs,
    zIndex: 20,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  summaryStack: {
    gap: SPACING.xs,
  },
  compactKpis: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  kpiChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kpiChipLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  kpiChipValue: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  carouselStage: {
    flex: 1,
    width: '100%',
    position: 'relative',
  },
  activeFooter: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    zIndex: 20,
  },
  activeFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  activeMeta: {
    flex: 1,
    gap: 2,
  },
  activeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  counterText: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  activeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footerActionText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
