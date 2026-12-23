import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/Typography';
import {
  openAccountDetailFromNode,
  preloadAccountDetailRoute,
} from '@/utils/openAccountDetail';
import { useFocusEffect } from 'expo-router';
import {
  Archive,
  ArrowDownUp,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import {
  isLiabilityAccount,
  type Account,
} from '@/types/domain';
import { FREE_MAX_ACTIVE_WALLETS } from '@/membership/catalog';
import { PlanLimitError, useEntitlements } from '@/membership/access';
import { openScreen } from '@/utils/openScreen';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { HeaderAddButton, ResponsiveHeader } from '@/components/web/DesktopPage';
import { AccountOrderSheet } from '@/components/ui/AccountOrderSheet';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useInvestmentStore } from '@/store/useInvestmentStore';
import {
  convertMinorAmount,
  formatMoney,
  resolveExchangeRate,
} from '@/utils/money';
import { haptics } from '@/utils/haptics';
import {
  AccountFormSheet,
  AnimatedBalance,
  AppDialog,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  MetricPill,
  ScreenContainer,
  SectionHeader,
  SegmentedControl,
  UndoBanner,
  WalletCard,
} from '@/components/ui';

type AccountFilter = 'all' | 'assets' | 'liabilities';

interface AccountCardCellProps {
  account: Account;
  index: number;
  masked: boolean;
  isLifted: boolean;
  reducedMotion: boolean;
  gridCols: 1 | 2 | 3;
  gridGap: number;
  onOpen: (accountId: string, node: React.ComponentRef<typeof View> | null) => void;
  onEdit: (account: Account) => void;
}

const AccountCardCell = React.memo(function AccountCardCell({
  account,
  index,
  masked,
  isLifted,
  reducedMotion,
  gridCols,
  gridGap,
  onOpen,
  onEdit,
}: AccountCardCellProps) {
  const cardRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const progress = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      progress.value = 1;
      return;
    }
    const delayMs = Math.min(index, 6) * 45;
    progress.value = withDelay(
      delayMs,
      withTiming(1, {
        duration: 280,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [index, progress, reducedMotion]);

  const enterStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: (1 - progress.value) * 14 },
      { scale: 0.975 + progress.value * 0.025 },
    ],
  }));

  const cellLayoutStyle =
    gridCols === 3
      ? { width: '33.3333%' as const, paddingHorizontal: gridGap / 2, marginBottom: gridGap }
      : gridCols === 2
        ? { width: '50%' as const, paddingHorizontal: gridGap / 2, marginBottom: gridGap }
        : styles.mobileCardCell;

  return (
    <View style={cellLayoutStyle}>
      <Animated.View style={[enterStyle, isLifted && { opacity: 0 }]}>
        <View ref={cardRef} collapsable={false}>
          <WalletCard
            account={account}
            masked={masked}
            fullWidth
            onPress={() => onOpen(account.id, cardRef.current)}
            onLongPress={() => onEdit(account)}
          />
        </View>
      </Animated.View>
    </View>
  );
});

export default function AccountsIndexScreen() {
  const { colors, reducedMotion } = useTheme();
  const {
    isDesktop,
    isTablet,
    isWideDesktop,
    isWideLayout,
  } = useResponsive();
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
  const manualInvestmentAccountId = useInvestmentStore((s) => s.preferences.manualAccountId);
  const automatedInvestmentAccountId = useInvestmentStore((s) => s.preferences.automatedAccountId);
  const linkInvestmentAccount = useInvestmentStore((s) => s.linkInvestmentAccount);
  const hydrateInvestments = useInvestmentStore((s) => s.hydrate);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [walletLimitDialogOpen, setWalletLimitDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [menuAccount, setMenuAccount] = useState<Account | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const { canCreateWallet, maxActiveWallets } = useEntitlements();
  const [showArchived, setShowArchived] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [filter, setFilter] = useState<AccountFilter>('all');
  const [liftedAccountId, setLiftedAccountId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setLiftedAccountId(null);
    }, []),
  );

  useEffect(() => {
    void hydrateInvestments();
    const timer = setTimeout(() => {
      preloadAccountDetailRoute();
    }, 250);
    return () => clearTimeout(timer);
  }, [hydrateInvestments]);

  const openAccountDetail = useCallback(
    (accountId: string, node: React.ComponentRef<typeof View> | null) => {
      openAccountDetailFromNode(accountId, node, setLiftedAccountId);
    },
    [],
  );

  const countAccountTransactions = useCallback(
    (accountId: string) =>
      transactions.filter(
        (t) =>
          !t.deletedAt &&
          (t.accountId === accountId || t.toAccountId === accountId),
      ).length,
    [transactions],
  );

  const editingAccountTransactionCount = useMemo(
    () => (editingAccount ? countAccountTransactions(editingAccount.id) : 0),
    [countAccountTransactions, editingAccount],
  );

  const menuAccountTransactionCount = useMemo(
    () => (menuAccount ? countAccountTransactions(menuAccount.id) : 0),
    [countAccountTransactions, menuAccount],
  );

  const handleOpenAccountMenu = useCallback((acc: Account) => {
    setMenuAccount(acc);
  }, []);

  const handleArchiveAccount = useCallback(
    async (acc: Account) => {
      await archiveAccount(acc.id, !acc.isArchived);
      if (!acc.isArchived) {
        if (acc.id === manualInvestmentAccountId) await linkInvestmentAccount('manual', null);
        if (acc.id === automatedInvestmentAccountId) await linkInvestmentAccount('automated', null);
      }
    },
    [archiveAccount, automatedInvestmentAccountId, linkInvestmentAccount, manualInvestmentAccountId],
  );

  const handleDeleteAccount = useCallback(
    async (acc: Account) => {
      await deleteAccount(acc.id);
      if (acc.id === manualInvestmentAccountId) await linkInvestmentAccount('manual', null);
      if (acc.id === automatedInvestmentAccountId) await linkInvestmentAccount('automated', null);
    },
    [automatedInvestmentAccountId, deleteAccount, linkInvestmentAccount, manualInvestmentAccountId],
  );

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

    const totalGross = assetsMinor + liabilitiesMinor;
    const assetSharePct = totalGross > 0 ? Math.round((assetsMinor / totalGross) * 100) : 100;

    return {
      assetsMinor,
      liabilitiesMinor,
      netWorthMinor: assetsMinor - liabilitiesMinor,
      missingRates,
      assetSharePct,
    };
  }, [activeAccounts, baseCurrency, exchangeRates]);

  const hasBothGroups = assetAccounts.length > 0 && liabilityAccounts.length > 0;
  const effectiveFilter: AccountFilter =
    (filter === 'assets' && assetAccounts.length === 0) ||
    (filter === 'liabilities' && liabilityAccounts.length === 0)
      ? 'all'
      : filter;

  const showAssetsSection = effectiveFilter === 'all' || effectiveFilter === 'assets';
  const showLiabilitiesSection =
    liabilityAccounts.length > 0 && (effectiveFilter === 'all' || effectiveFilter === 'liabilities');

  // Percentage-based responsive grid: exact column slots on frame 0 with zero layout jump.
  const gridCols: 1 | 2 | 3 = isWideDesktop ? 3 : isDesktop || isTablet ? 2 : 1;
  const gridGap = isDesktop ? 20 : 16;

  const openAddModal = () => {
    haptics.selection();
    if (!canCreateWallet(activeAccounts.length)) {
      haptics.warning();
      setWalletLimitDialogOpen(true);
      return;
    }
    setEditingAccount(null);
    setSheetOpen(true);
  };

  const openEditModal = useCallback((acc: Account) => {
    haptics.selection();
    setEditingAccount(acc);
    setSheetOpen(true);
  }, []);

  const toggleMask = useCallback(() => {
    haptics.selection();
    updateSettings({ hideBalances: !masked }).catch(() => {});
  }, [masked, updateSettings]);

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

  const renderCardGrid = (items: Account[], indexOffset = 0) => (
    <View
      style={
        gridCols > 1
          ? [
              styles.cardsGrid,
              {
                marginHorizontal: -(gridGap / 2),
                marginBottom: -gridGap,
              },
            ]
          : [styles.cardsStack, { gap: gridGap }]
      }
    >
      {items.map((acc, index) => (
        <AccountCardCell
          key={acc.id}
          account={acc}
          index={indexOffset + index}
          masked={masked}
          isLifted={liftedAccountId === acc.id}
          reducedMotion={reducedMotion}
          gridCols={gridCols}
          gridGap={gridGap}
          onOpen={openAccountDetail}
          onEdit={handleOpenAccountMenu}
        />
      ))}
    </View>
  );

  return (
    <ScreenContainer
      scroll
      contentContainerStyle={styles.scrollContent}
      header={(
        <ResponsiveHeader
          title="Accounts"
          subtitle={
            !isDesktop && activeAccounts.length > 0
              ? maxActiveWallets !== null
                ? `${activeAccounts.length}/${maxActiveWallets} Free`
                : `${activeAccounts.length} active`
              : undefined
          }
          backFallback="/(tabs)"
          hideBackOnDesktop
          right={(
            <View style={styles.headerActions}>
              {reorderButton}
              <HeaderAddButton label="Add Account" onPress={openAddModal} />
            </View>
          )}
        />
      )}
    >

      {/* Net Worth Hero Summary */}
      <Card elevated padding="lg" style={styles.heroCard}>
        <View style={isWideLayout ? styles.heroWideRow : styles.heroStack}>
          <View style={styles.heroPrimary}>
            <View style={styles.heroEyebrowRow}>
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                TOTAL NET WORTH
              </Text>
              {!isDesktop ? (
                <Pressable
                  onPress={toggleMask}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={masked ? 'Show balances' : 'Hide balances'}
                  style={[
                    styles.maskToggleBtn,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  {masked ? (
                    <EyeOff size={14} color={colors.textSecondary} />
                  ) : (
                    <Eye size={14} color={colors.textSecondary} />
                  )}
                </Pressable>
              ) : null}
            </View>
            <AnimatedBalance
              amountMinor={netWorthSummary.netWorthMinor}
              currencyCode={baseCurrency}
              masked={masked}
              onToggleMask={toggleMask}
              size="display"
            />
            {netWorthSummary.missingRates > 0 ? (
              <Badge
                label={`${netWorthSummary.missingRates} foreign account excluded (rate missing)`}
                tone="warning"
                style={{ alignSelf: 'flex-start', marginTop: 4 }}
              />
            ) : null}
          </View>

          <View style={[styles.kpiRow, isWideLayout && styles.kpiRowWide]}>
            <MetricPill
              label="Total Assets"
              value={formatMoney(netWorthSummary.assetsMinor, baseCurrency, { masked })}
              tone="income"
            />
            <MetricPill
              label="Liabilities"
              value={formatMoney(netWorthSummary.liabilitiesMinor, baseCurrency, { masked })}
              tone={netWorthSummary.liabilitiesMinor > 0 ? 'expense' : 'default'}
            />
          </View>
        </View>

        {netWorthSummary.assetsMinor > 0 && netWorthSummary.liabilitiesMinor > 0 ? (
          <View style={styles.ratioWrap}>
            <View style={[styles.ratioTrack, { backgroundColor: colors.surfaceSubtle }]}>
              <View
                style={[
                  styles.ratioFill,
                  {
                    width: `${Math.max(4, Math.min(96, netWorthSummary.assetSharePct))}%`,
                    backgroundColor: colors.income,
                  },
                ]}
              />
              <View
                style={[
                  styles.ratioFill,
                  {
                    flex: 1,
                    backgroundColor: colors.expense,
                  },
                ]}
              />
            </View>
          </View>
        ) : null}
      </Card>

      {/* Filter Control (shown when both assets and liabilities exist) */}
      {hasBothGroups ? (
        <View style={[styles.filterWrap, isWideLayout && styles.filterWrapWide]}>
          <SegmentedControl<AccountFilter>
            size="sm"
            value={effectiveFilter}
            onChange={(val) => {
              haptics.selection();
              setFilter(val);
            }}
            options={[
              { value: 'all', label: `All (${activeAccounts.length})` },
              { value: 'assets', label: `Assets (${assetAccounts.length})` },
              { value: 'liabilities', label: `Liabilities (${liabilityAccounts.length})` },
            ]}
          />
        </View>
      ) : null}

      {/* Assets Section */}
      {showAssetsSection ? (
        <View style={styles.section}>
          <SectionHeader
            title="Assets & Wallets"
            subtitle={`${assetAccounts.length} active`}
            rightElement={assetAccounts.length > 0 ? (
              <Text
                style={[
                  TYPOGRAPHY.amountSm,
                  { color: colors.income, fontVariant: ['tabular-nums'] },
                ]}
              >
                {formatMoney(netWorthSummary.assetsMinor, baseCurrency, { masked })}
              </Text>
            ) : undefined}
            actionLabel={assetAccounts.length === 0 ? '+ Add' : undefined}
            onAction={assetAccounts.length === 0 ? openAddModal : undefined}
          />

          {assetAccounts.length === 0 ? (
            <EmptyState
              icon="wallet"
              title="No asset accounts"
              description="Add your cash wallet, bank account, or savings vault."
              actionLabel="Add Account"
              onAction={openAddModal}
            />
          ) : (
            renderCardGrid(assetAccounts)
          )}
        </View>
      ) : null}

      {/* Liabilities Section */}
      {showLiabilitiesSection ? (
        <View style={styles.section}>
          <SectionHeader
            title="Credit & Liabilities"
            subtitle={`${liabilityAccounts.length} active`}
            rightElement={(
              <Text
                style={[
                  TYPOGRAPHY.amountSm,
                  { color: colors.expense, fontVariant: ['tabular-nums'] },
                ]}
              >
                {formatMoney(netWorthSummary.liabilitiesMinor, baseCurrency, { masked })}
              </Text>
            )}
          />
          {renderCardGrid(liabilityAccounts, showAssetsSection ? assetAccounts.length : 0)}
        </View>
      ) : null}

      {/* Archived Accounts Toggle */}
      {archivedAccounts.length > 0 ? (
        <View style={styles.section}>
          <SectionHeader
            title={`Archived (${archivedAccounts.length})`}
            actionLabel={showArchived ? 'Hide' : 'Show'}
            onAction={() => {
              haptics.selection();
              setShowArchived((s) => !s);
            }}
          />
          {showArchived ? (
            <Card padding="none">
              {archivedAccounts.map((acc, index) => (
                <View
                  key={acc.id}
                  style={[
                    styles.archivedRow,
                    index < archivedAccounts.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.archivedIconWrap,
                      { backgroundColor: colors.surfaceSubtle },
                    ]}
                  >
                    <Archive size={15} color={colors.textTertiary} />
                  </View>
                  <Pressable
                    onPress={() => openEditModal(acc)}
                    style={{ flex: 1 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${acc.name}`}
                  >
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]} numberOfLines={1}>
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
                    onPress={() => {
                      archiveAccount(acc.id, false).catch((err) => {
                        if (err instanceof PlanLimitError) {
                          setWalletLimitDialogOpen(true);
                        }
                      });
                    }}
                  />
                </View>
              ))}
            </Card>
          ) : null}
        </View>
      ) : null}

      {/* Add / Edit Account Sheet */}
      <AccountFormSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        account={editingAccount}
        baseCurrency={baseCurrency}
        masked={masked}
        transactionCount={editingAccountTransactionCount}
        hasManualInvestmentAccount={Boolean(
          manualInvestmentAccountId &&
            activeAccounts.some((a) => a.id === manualInvestmentAccountId),
        )}
        hasAutomatedInvestmentAccount={Boolean(
          automatedInvestmentAccountId &&
            activeAccounts.some((a) => a.id === automatedInvestmentAccountId),
        )}
        onArchiveToggle={handleArchiveAccount}
        onDelete={handleDeleteAccount}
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
            try {
              const created = await addAccount(payload);
              if (payload.type === 'investment' && payload.investmentMode) {
                await linkInvestmentAccount(payload.investmentMode, created.id);
              }
            } catch (err) {
              if (err instanceof PlanLimitError) {
                setSheetOpen(false);
                setWalletLimitDialogOpen(true);
                return;
              }
              throw err;
            }
          }
        }}
      />
      <AccountOrderSheet
        accounts={activeAccounts}
        visible={orderOpen}
        onClose={() => setOrderOpen(false)}
        onSave={reorderAccounts}
      />
      {/* Long-Press Quick Action Popup */}
      <AppDialog
        visible={menuAccount !== null}
        onClose={() => setMenuAccount(null)}
        title={menuAccount?.name ?? ''}
        message={
          menuAccount
            ? formatMoney(menuAccount.currentBalanceMinor, menuAccount.currencyCode, { masked })
            : undefined
        }
      >
        {menuAccount ? (
          <View style={styles.actionMenuList}>
            <Pressable
              onPress={() => {
                haptics.selection();
                const target = menuAccount;
                setMenuAccount(null);
                setEditingAccount(target);
                setSheetOpen(true);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pencil size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                Edit Account
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                haptics.selection();
                const target = menuAccount;
                setMenuAccount(null);
                void handleArchiveAccount(target);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Archive size={18} color={colors.textPrimary} strokeWidth={1.9} />
              <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]}>
                {menuAccount.isArchived ? 'Restore Account' : 'Archive Account'}
              </Text>
            </Pressable>

            <Pressable
              disabled={menuAccountTransactionCount > 0}
              onPress={() => {
                haptics.selection();
                const target = menuAccount;
                setMenuAccount(null);
                setDeleteTarget(target);
              }}
              accessibilityRole="button"
              accessibilityState={{ disabled: menuAccountTransactionCount > 0 }}
              style={({ pressed }) => [
                styles.actionMenuRow,
                {
                  backgroundColor:
                    menuAccountTransactionCount > 0
                      ? colors.surfaceSubtle
                      : pressed
                        ? colors.expenseSoft
                        : colors.expenseSoft,
                  borderColor:
                    menuAccountTransactionCount > 0 ? colors.border : colors.expense,
                  opacity: menuAccountTransactionCount > 0 ? 0.5 : 1,
                },
              ]}
            >
              <Trash2
                size={18}
                color={menuAccountTransactionCount > 0 ? colors.textTertiary : colors.expense}
                strokeWidth={1.9}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    TYPOGRAPHY.callout,
                    {
                      color:
                        menuAccountTransactionCount > 0 ? colors.textSecondary : colors.expense,
                      fontWeight: '600',
                    },
                  ]}
                >
                  Delete Account
                </Text>
                {menuAccountTransactionCount > 0 ? (
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Has {menuAccountTransactionCount}{' '}
                    {menuAccountTransactionCount === 1 ? 'transaction' : 'transactions'} · archive instead
                  </Text>
                ) : null}
              </View>
            </Pressable>
          </View>
        ) : null}
      </AppDialog>

      <ConfirmDialog
        visible={deleteTarget !== null}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : 'Delete Account?'}
        message="This will remove this account from your wallet. This action cannot be undone."
        confirmLabel="Delete Account"
        destructive
        loading={deletingAccount}
        preview={
          deleteTarget
            ? {
                label: deleteTarget.name,
                value: formatMoney(deleteTarget.currentBalanceMinor, deleteTarget.currencyCode, {
                  masked,
                }),
              }
            : null
        }
        onCancel={() => {
          if (!deletingAccount) setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget || deletingAccount) return;
          setDeletingAccount(true);
          try {
            await handleDeleteAccount(deleteTarget);
            haptics.warning();
            setDeleteTarget(null);
          } catch {
            haptics.error();
          } finally {
            setDeletingAccount(false);
          }
        }}
      />

      <AppDialog
        visible={walletLimitDialogOpen}
        onClose={() => setWalletLimitDialogOpen(false)}
        icon={<Lock size={22} color={colors.accent} strokeWidth={2} />}
        title={`Free plan limit (${FREE_MAX_ACTIVE_WALLETS} wallets)`}
        message={`Pochette Free includes up to ${FREE_MAX_ACTIVE_WALLETS} active accounts or wallets. Upgrade to Plus for unlimited wallets, or archive an existing wallet to add a new one. Your existing wallets and transactions remain safe.`}
        footer={(
          <View style={{ flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md }}>
            <Button
              title="Not now"
              variant="secondary"
              size="md"
              onPress={() => setWalletLimitDialogOpen(false)}
              style={{ flex: 1 }}
            />
            <Button
              title="View Plus"
              size="md"
              onPress={() => {
                setWalletLimitDialogOpen(false);
                openScreen('/settings/membership?plan=plus');
              }}
              style={{ flex: 1 }}
            />
          </View>
        )}
      />
      <UndoBanner aboveDock={false} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: 96,
  },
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
  mobileTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  actionMenuList: {
    gap: SPACING.sm,
  },
  actionMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  heroCard: {
    marginTop: SPACING.sm,
    gap: SPACING.md,
  },
  heroWideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xl,
  },
  heroStack: {
    gap: SPACING.md,
  },
  heroPrimary: {
    gap: 4,
    flex: 1,
  },
  heroEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  maskToggleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 12,
  },
  kpiRowWide: {
    minWidth: 320,
    maxWidth: 420,
    flex: 0.9,
  },
  ratioWrap: {
    paddingTop: 2,
  },
  ratioTrack: {
    height: 6,
    borderRadius: RADII.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },
  ratioFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  filterWrap: {
    marginTop: SPACING.lg,
  },
  filterWrapWide: {
    maxWidth: 420,
  },
  section: {
    marginTop: SPACING.xl,
  },
  cardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  cardsStack: {
    flexDirection: 'column',
  },
  mobileCardCell: {
    width: '100%',
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
  },
  archivedIconWrap: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
