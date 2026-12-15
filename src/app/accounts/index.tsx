import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { router, useFocusEffect } from 'expo-router';
import { ArrowDownUp, ArrowLeft, Plus } from 'lucide-react-native';
import {
  isLiabilityAccount,
  type Account,
} from '@/types/domain';
import { useTheme, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { AccountOrderSheet } from '@/components/ui/AccountOrderSheet';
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
  Button,
  Card,
  EmptyState,
  MetricPill,
  ScreenContainer,
  SectionHeader,
  WalletCard,
} from '@/components/ui';

export default function AccountsIndexScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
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
  const [showArchived, setShowArchived] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [liftedAccountId, setLiftedAccountId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, React.ComponentRef<typeof View> | null>>({});

  useFocusEffect(
    useCallback(() => {
      setLiftedAccountId(null);
    }, []),
  );

  const openAccountDetail = (accountId: string) => {
    const node = cardRefs.current[accountId];
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x: number, y: number, width: number, height: number) => {
        setLiftedAccountId(accountId);
        router.push({
          pathname: '/accounts/[id]',
          params: {
            id: accountId,
            originX: String(Math.round(x)),
            originY: String(Math.round(y)),
            originW: String(Math.round(width)),
            originH: String(Math.round(height)),
          },
        });
      });
      return;
    }
    router.push({ pathname: '/accounts/[id]', params: { id: accountId } });
  };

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

  const openEditModal = (acc: Account) => {
    haptics.selection();
    setEditingAccount(acc);
    setSheetOpen(true);
  };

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

  return (
    <ScreenContainer scroll header={isDesktop ? (
      <ResponsiveHeader
        title="Accounts & Net Worth"
        hideBackOnDesktop
        right={(
          <View style={styles.headerActions}>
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
    )}>
      {!isDesktop ? (
        <Text accessibilityRole="header" style={[TYPOGRAPHY.pageTitle, { color: colors.textPrimary }]}>
          Accounts & Net Worth
        </Text>
      ) : null}

      {/* Net Worth Hero Summary */}
      <Card padding="lg" style={{ marginTop: SPACING.sm, gap: SPACING.md }}>
        <View style={{ gap: 4 }}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            TOTAL NET WORTH
          </Text>
          <AnimatedBalance
            amountMinor={netWorthSummary.netWorthMinor}
            currencyCode={baseCurrency}
            masked={masked}
            onToggleMask={() => updateSettings({ hideBalances: !masked }).catch(() => {})}
            size="display"
          />
          {netWorthSummary.missingRates > 0 ? (
            <Badge
              label={`${netWorthSummary.missingRates} foreign account excluded (rate missing)`}
              tone="warning"
              style={{ marginTop: 4 }}
            />
          ) : null}
        </View>

        <View style={styles.kpiRow}>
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
      </Card>

      {/* Assets Section */}
      <View style={{ marginTop: SPACING.xl }}>
        <SectionHeader
          title="Assets & Wallets"
          subtitle={`${assetAccounts.length} active`}
          actionLabel="+ Add"
          onAction={openAddModal}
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
          <View style={isDesktop ? styles.desktopCardsGrid : { gap: SPACING.sm }}>
            {assetAccounts.map((acc) => (
              <View
                key={acc.id}
                ref={(el) => {
                  cardRefs.current[acc.id] = el;
                }}
                collapsable={false}
                style={[
                  isDesktop ? styles.desktopCardCell : undefined,
                  liftedAccountId === acc.id && { opacity: 0 },
                ]}
              >
                <WalletCard
                  account={acc}
                  masked={masked}
                  fullWidth
                  onPress={() => openAccountDetail(acc.id)}
                  onLongPress={() => openEditModal(acc)}
                />
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Liabilities Section */}
      {liabilityAccounts.length > 0 ? (
        <View style={{ marginTop: SPACING.xl }}>
          <SectionHeader
            title="Credit & Liabilities"
            subtitle={`${liabilityAccounts.length} active`}
          />
          <View style={{ gap: SPACING.sm }}>
            {liabilityAccounts.map((acc) => (
              <View
                key={acc.id}
                ref={(el) => {
                  cardRefs.current[acc.id] = el;
                }}
                collapsable={false}
                style={liftedAccountId === acc.id ? { opacity: 0 } : undefined}
              >
                <WalletCard
                  account={acc}
                  masked={masked}
                  fullWidth
                  onPress={() => openAccountDetail(acc.id)}
                  onLongPress={() => openEditModal(acc)}
                />
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Archived Accounts Toggle */}
      {archivedAccounts.length > 0 ? (
        <View style={{ marginTop: SPACING.xl }}>
          <SectionHeader
            title={`Archived (${archivedAccounts.length})`}
            actionLabel={showArchived ? 'Hide' : 'Show'}
            onAction={() => setShowArchived((s) => !s)}
          />
          {showArchived ? (
            <Card padding="none">
              {archivedAccounts.map((acc) => (
                <View key={acc.id} style={styles.archivedRow}>
                  <Pressable
                    onPress={() => openEditModal(acc)}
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
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  desktopCardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  desktopCardCell: {
    width: '48.8%',
    minWidth: 280,
    flexGrow: 1,
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
});
