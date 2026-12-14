import { openTransactionEditor } from '@/utils/openTransactionEditor';
import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  ArrowLeftRight,
  Pencil,
  Plus,
  Scale,
} from 'lucide-react-native';
import { isLiabilityAccount } from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { computeAccountBalanceHistory } from '@/services/analytics/engine';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { getPeriodRange } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { ChartCard, ScrubLineChart } from '@/components/charts';
import {
  AccountFormSheet,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  InputField,
  ScreenContainer,
  SectionHeader,
  SegmentedControl,
  TransactionRow,
  UndoBanner,
  WalletCard,
} from '@/components/ui';

type HistorySpan = 'month' | 'quarter' | 'year';

const HISTORY_SPANS: readonly { value: HistorySpan; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
];

export default function AccountDetailScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const { id } = useLocalSearchParams<{ id: string }>();

  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const transactions = useFinanceStore((s) => s.transactions);
  const settings = useFinanceStore((s) => s.settings);
  const updateAccount = useFinanceStore((s) => s.updateAccount);
  const archiveAccount = useFinanceStore((s) => s.archiveAccount);
  const deleteAccount = useFinanceStore((s) => s.deleteAccount);
  const reconcileAccountBalance = useFinanceStore((s) => s.reconcileAccountBalance);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);

  const account = useMemo(
    () => accounts.find((a) => a.id === id && !a.deletedAt),
    [accounts, id],
  );

  const [historySpan, setHistorySpan] = useState<HistorySpan>('month');
  const reconcileNoteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [targetBalanceInput, setTargetBalanceInput] = useState('');
  const [reconcileNote, setReconcileNote] = useState('');
  const [reconciling, setReconciling] = useState(false);
  const [reconcileError, setReconcileError] = useState<string | null>(null);

  // Edit account modal state
  const [editOpen, setEditOpen] = useState(false);

  const masked = settings.hideBalances;
  const baseCurrency = settings.baseCurrency;

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const historyRange = useMemo(() => getPeriodRange(historySpan, 0), [historySpan]);

  const balanceHistory = useMemo(() => {
    if (!account) return [];
    return computeAccountBalanceHistory({
      account,
      transactions,
      range: historyRange,
    });
  }, [account, transactions, historyRange]);

  const accountTransactions = useMemo(() => {
    if (!account) return [];
    return transactions
      .filter(
        (t) =>
          !t.deletedAt && (t.accountId === account.id || t.toAccountId === account.id),
      )
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [account, transactions]);

  if (!account) {
    return (
      <ScreenContainer>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <ArrowLeft size={18} color={colors.textPrimary} />
          </Pressable>
        </View>
        <EmptyState
          icon="wallet"
          title="Account not found"
          description="This account may have been removed."
          actionLabel="Back to Accounts"
          onAction={() => router.back()}
        />
      </ScreenContainer>
    );
  }

  const openReconcile = () => {
    haptics.selection();
    setTargetBalanceInput(String(minorToMajorNumber(account.currentBalanceMinor, account.currencyCode)));
    setReconcileNote('');
    setReconcileError(null);
    setReconcileOpen(true);
  };

  const handleReconcile = async () => {
    setReconcileError(null);
    const parsedTarget = parseAmountToMinor(targetBalanceInput, account.currencyCode, true);
    if (parsedTarget === null) {
      haptics.error();
      setReconcileError('Enter a valid numeric balance (negative allowed for debt).');
      return;
    }

    setReconciling(true);
    try {
      await reconcileAccountBalance(
        account.id,
        parsedTarget,
        reconcileNote.trim() || 'Manual balance reconciliation',
      );
      haptics.success();
      setReconcileOpen(false);
    } catch (err) {
      haptics.error();
      setReconcileError(err instanceof Error ? err.message : 'Unable to reconcile balance.');
    } finally {
      setReconciling(false);
    }
  };

  const openEdit = () => {
    haptics.selection();
    setEditOpen(true);
  };

  const parsedPreviewTarget = parseAmountToMinor(targetBalanceInput, account.currencyCode, true);
  const previewDelta =
    parsedPreviewTarget !== null ? parsedPreviewTarget - account.currentBalanceMinor : null;

  return (
    <ScreenContainer scroll>
      {/* Top Bar */}
      <View style={[styles.topBar, isDesktop && { paddingTop: SPACING.md }]}>
        <Pressable
          onPress={() => safeGoBack('/accounts')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeft size={18} color={colors.textPrimary} />
        </Pressable>

        <Text
          style={[TYPOGRAPHY.headline, { color: colors.textPrimary, flex: 1, textAlign: 'center' }]}
          numberOfLines={1}
        >
          {account.name}
        </Text>

        <Pressable
          onPress={openEdit}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Edit account"
          style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Pencil size={17} color={colors.textPrimary} />
        </Pressable>
      </View>

      {/* Expanded Wallet Card */}
      <View style={{ marginTop: SPACING.xs }}>
        <WalletCard account={account} masked={masked} fullWidth />
      </View>

      {/* Quick Actions */}
      <View style={styles.quickActions}>
        <Pressable
          onPress={() => {
            haptics.light();
            openTransactionEditor({
              pathname: '/transaction/new',
              params: { accountId: account.id },
            });
          }}
          style={[styles.actionTile, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Plus size={18} color={colors.accent} strokeWidth={2.2} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>Record</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            haptics.light();
            openTransactionEditor({
              pathname: '/transaction/new',
              params: { accountId: account.id, type: 'transfer' },
            });
          }}
          style={[styles.actionTile, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeftRight size={18} color={colors.transfer} strokeWidth={2} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>Transfer</Text>
        </Pressable>

        <Pressable
          onPress={openReconcile}
          style={[styles.actionTile, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Scale size={18} color={colors.textPrimary} strokeWidth={2} />
          <Text style={[TYPOGRAPHY.caption, { color: colors.textPrimary }]}>Reconcile</Text>
        </Pressable>
      </View>

      {/* Balance History Scrub Chart */}
      <View style={{ marginTop: SPACING.lg }}>
        <ChartCard
          title="Balance History"
          subtitle={historyRange.label}
          headerRight={
            <View style={{ width: 170 }}>
              <SegmentedControl
                options={HISTORY_SPANS}
                value={historySpan}
                onChange={setHistorySpan}
                size="sm"
              />
            </View>
          }
          isEmpty={balanceHistory.length === 0}
        >
          <ScrubLineChart
            data={balanceHistory}
            currencyCode={account.currencyCode}
            height={160}
            hideBalances={masked}
          />
        </ChartCard>
      </View>

      {/* Credit Limit Details if credit card */}
      {account.type === 'credit_card' && account.creditLimitMinor ? (
        <Card style={{ marginTop: SPACING.md, gap: 6 }}>
          <View style={styles.creditInfoRow}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Credit Limit</Text>
            <Text style={[TYPOGRAPHY.amountMd, { color: colors.textPrimary }]}>
              {formatMoney(account.creditLimitMinor, account.currencyCode, { masked })}
            </Text>
          </View>
          <View style={styles.creditInfoRow}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Available Credit
            </Text>
            <Text style={[TYPOGRAPHY.amountMd, { color: colors.income }]}>
              {formatMoney(
                Math.max(0, account.creditLimitMinor + account.currentBalanceMinor),
                account.currencyCode,
                { masked },
              )}
            </Text>
          </View>
        </Card>
      ) : null}

      {/* Account Transactions */}
      <View style={{ marginTop: SPACING.xl }}>
        <SectionHeader
          title="Account Activity"
          subtitle={`${accountTransactions.length} ${accountTransactions.length === 1 ? 'transaction' : 'transactions'}`}
        />

        {accountTransactions.length === 0 ? (
          <Card>
            <EmptyState
              icon="layers"
              title="No transactions yet"
              description="Record an expense, income, or transfer on this account."
              actionLabel="Record Transaction"
              onAction={() =>
                openTransactionEditor({
                  pathname: '/transaction/new',
                  params: { accountId: account.id },
                })
              }
              style={{ paddingVertical: SPACING.lg }}
            />
          </Card>
        ) : (
          <Card padding="none" style={{ overflow: 'hidden' }}>
            {accountTransactions.map((tx, idx) => (
              <TransactionRow
                key={tx.id}
                transaction={tx}
                category={tx.categoryId ? categoryMap.get(tx.categoryId) : null}
                account={accountMap.get(tx.accountId)}
                toAccount={tx.toAccountId ? accountMap.get(tx.toAccountId) : null}
                baseCurrency={baseCurrency}
                masked={masked}
                showDivider={idx < accountTransactions.length - 1}
                onPress={() =>
                  router.push({ pathname: '/transaction/[id]', params: { id: tx.id } })
                }
                onEdit={() =>
                  router.push({
                    pathname: '/transaction/[id]',
                    params: { id: tx.id, edit: '1' },
                  })
                }
                onDelete={() => deleteTransaction(tx.id).catch(() => {})}
              />
            ))}
          </Card>
        )}
      </View>

      <UndoBanner aboveDock={false} />

      {/* Balance Reconciliation Sheet */}
      <BottomSheet
        visible={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        title="Reconcile Balance"
        subtitle="Creates an explicit adjustment entry without affecting income or expense reports."
        footer={
          <Button
            title="Apply Reconciliation"
            fullWidth
            loading={reconciling}
            disabled={previewDelta === null || previewDelta === 0}
            onPress={handleReconcile}
          />
        }
      >
        <View style={{ gap: SPACING.md }}>
          <Card style={{ gap: 6 }}>
            <View style={styles.creditInfoRow}>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                Current Ledger Balance
              </Text>
              <Text style={[TYPOGRAPHY.amountMd, { color: colors.textPrimary }]}>
                {formatMoney(account.currentBalanceMinor, account.currencyCode)}
              </Text>
            </View>
            {previewDelta !== null && previewDelta !== 0 ? (
              <View style={styles.creditInfoRow}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Adjustment Entry
                </Text>
                <Text
                  style={[
                    TYPOGRAPHY.amountMd,
                    { color: previewDelta > 0 ? colors.income : colors.expense },
                  ]}
                >
                  {formatMoney(previewDelta, account.currencyCode, { showSign: true })}
                </Text>
              </View>
            ) : null}
          </Card>

          <InputField
            label={`Actual Balance (${account.currencyCode})`}
            placeholder="0.00"
            keyboardType="numbers-and-punctuation"
            value={targetBalanceInput}
            onChangeText={setTargetBalanceInput}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => reconcileNoteRef.current?.focus()}
            helperText={
              isLiabilityAccount(account.type)
                ? 'Enter debt as a negative value (e.g. -420.50).'
                : 'Enter your actual verified wallet or statement balance.'
            }
          />

          <InputField
            ref={reconcileNoteRef}
            label="Reason / Note (Optional)"
            placeholder="e.g. Bank statement sync"
            value={reconcileNote}
            onChangeText={setReconcileNote}
            returnKeyType="done"
          />

          {reconcileError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{reconcileError}</Text>
          ) : null}
        </View>
      </BottomSheet>

      {/* Edit Account Sheet */}
      <AccountFormSheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        account={account}
        baseCurrency={baseCurrency}
        masked={masked}
        transactionCount={accountTransactions.length}
        onArchiveToggle={async (acc) => {
          await archiveAccount(acc.id, !acc.isArchived);
          if (!acc.isArchived) router.back();
        }}
        onDelete={async (acc) => {
          await deleteAccount(acc.id);
          safeGoBack('/accounts');
        }}
        onSubmit={async (payload) => {
          await updateAccount(account.id, {
            name: payload.name,
            type: payload.type,
            icon: payload.icon,
            cardStyle: payload.cardStyle,
            creditLimitMinor: payload.creditLimitMinor,
            includeInNetWorth: payload.includeInNetWorth,
            notes: payload.notes,
          });
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: SPACING.md,
  },
  actionTile: {
    flex: 1,
    minHeight: 60,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  creditInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
