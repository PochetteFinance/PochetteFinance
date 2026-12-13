import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Pencil,
  Plus,
  Scale,
} from 'lucide-react-native';
import {
  isLiabilityAccount,
  type AccountCardStyle,
  type AccountType,
} from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY, WALLET_CARD_PALETTES } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { useFinanceStore } from '@/store/useFinanceStore';
import { computeAccountBalanceHistory } from '@/services/analytics/engine';
import { formatMoney, minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { getPeriodRange } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import { ChartCard, ScrubLineChart } from '@/components/charts';
import {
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
const ALL_ACCOUNT_TYPES: readonly { type: AccountType; label: string; icon: string }[] = [
  { type: 'cash', label: 'Cash', icon: 'wallet' },
  { type: 'bank', label: 'Bank', icon: 'landmark' },
  { type: 'debit', label: 'Debit', icon: 'credit-card' },
  { type: 'credit_card', label: 'Credit Card', icon: 'credit-card' },
  { type: 'savings', label: 'Savings', icon: 'piggy-bank' },
  { type: 'investment', label: 'Investment', icon: 'trending-up' },
  { type: 'asset', label: 'Asset', icon: 'building' },
  { type: 'loan', label: 'Loan', icon: 'hand-coins' },
  { type: 'other', label: 'Other', icon: 'layers' },
];

const CARD_STYLES: readonly { style: AccountCardStyle; label: string }[] = [
  { style: 'obsidian', label: 'Obsidian' },
  { style: 'graphite', label: 'Graphite' },
  { style: 'jade', label: 'Jade' },
  { style: 'porcelain', label: 'Porcelain' },
  { style: 'slate', label: 'Slate' },
  { style: 'bronze', label: 'Bronze' },
];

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
  const reconcileAccountBalance = useFinanceStore((s) => s.reconcileAccountBalance);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);

  const account = useMemo(
    () => accounts.find((a) => a.id === id && !a.deletedAt),
    [accounts, id],
  );

  const [historySpan, setHistorySpan] = useState<HistorySpan>('month');
  const reconcileNoteRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const editCreditLimitRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [targetBalanceInput, setTargetBalanceInput] = useState('');
  const [reconcileNote, setReconcileNote] = useState('');
  const [reconciling, setReconciling] = useState(false);
  const [reconcileError, setReconcileError] = useState<string | null>(null);

  // Edit account modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<AccountType>('bank');
  const [editCardStyle, setEditCardStyle] = useState<AccountCardStyle>('obsidian');
  const [editCreditLimit, setEditCreditLimit] = useState('');
  const [editIncludeNetWorth, setEditIncludeNetWorth] = useState(true);
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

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
    setEditName(account.name);
    setEditType(account.type);
    setEditCardStyle(account.cardStyle);
    setEditCreditLimit(
      account.creditLimitMinor
        ? String(minorToMajorNumber(account.creditLimitMinor, account.currencyCode))
        : '',
    );
    setEditIncludeNetWorth(account.includeInNetWorth);
    setEditNotes(account.notes ?? '');
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editName.trim()) return;
    setSavingEdit(true);
    try {
      const meta = ALL_ACCOUNT_TYPES.find((t) => t.type === editType) ?? ALL_ACCOUNT_TYPES[0];
      const parsedLimit =
        editType === 'credit_card' && editCreditLimit.trim()
          ? parseAmountToMinor(editCreditLimit, account.currencyCode)
          : null;

      await updateAccount(account.id, {
        name: editName.trim(),
        type: editType,
        icon: meta.icon,
        cardStyle: editCardStyle,
        creditLimitMinor: parsedLimit,
        includeInNetWorth: editIncludeNetWorth,
        notes: editNotes.trim() || null,
      });
      haptics.success();
      setEditOpen(false);
    } finally {
      setSavingEdit(false);
    }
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
            router.push({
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
            router.push({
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
                router.push({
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
      <BottomSheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Account"
        footer={
          <View style={styles.sheetFooter}>
            <Button
              title={account.isArchived ? 'Restore' : 'Archive'}
              variant="danger"
              onPress={async () => {
                await archiveAccount(account.id, !account.isArchived);
                setEditOpen(false);
                if (!account.isArchived) router.back();
              }}
              leftElement={<Archive size={15} color={colors.expense} />}
            />
            <Button
              title="Save Changes"
              loading={savingEdit}
              onPress={handleSaveEdit}
              style={{ flex: 1 }}
            />
          </View>
        }
      >
        <View style={{ gap: SPACING.md }}>
          <WalletCard
            account={{
              ...account,
              name: editName.trim() || account.name,
              type: editType,
              cardStyle: editCardStyle,
              icon: ALL_ACCOUNT_TYPES.find((item) => item.type === editType)?.icon ?? account.icon,
              creditLimitMinor:
                editType === 'credit_card'
                  ? (parseAmountToMinor(editCreditLimit, account.currencyCode) ?? account.creditLimitMinor)
                  : null,
            }}
            fullWidth
          />

          <InputField
            label="Account Name"
            value={editName}
            onChangeText={setEditName}
            returnKeyType={editType === 'credit_card' ? 'next' : 'done'}
            submitBehavior={editType === 'credit_card' ? 'submit' : 'blurAndSubmit'}
            onSubmitEditing={() => {
              if (editType === 'credit_card') editCreditLimitRef.current?.focus();
            }}
          />

          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Type</Text>
            <View style={styles.chipWrap}>
              {ALL_ACCOUNT_TYPES.map((item) => {
                const active = editType === item.type;
                return (
                  <Pressable
                    key={item.type}
                    onPress={() => setEditType(item.type)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <AppIcon
                      name={item.icon}
                      size={14}
                      color={active ? colors.accent : colors.textSecondary}
                    />
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: active ? colors.accent : colors.textPrimary },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {editType === 'credit_card' ? (
            <InputField
              ref={editCreditLimitRef}
              label={`Credit Limit (${account.currencyCode})`}
              keyboardType="decimal-pad"
              value={editCreditLimit}
              onChangeText={setEditCreditLimit}
              returnKeyType="done"
            />
          ) : null}

          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Card Finish</Text>
            <View style={styles.chipWrap}>
              {CARD_STYLES.map((c) => {
                const active = editCardStyle === c.style;
                return (
                  <Pressable
                    key={c.style}
                    onPress={() => setEditCardStyle(c.style)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.colorDot,
                        {
                          backgroundColor: WALLET_CARD_PALETTES[c.style].bg[0],
                          borderColor: colors.borderStrong,
                        },
                      ]}
                    />
                    <Text
                      style={[
                        TYPOGRAPHY.caption,
                        { color: active ? colors.accent : colors.textPrimary },
                      ]}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.switchRow}>
            <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
              Include in Net Worth
            </Text>
            <Switch
              value={editIncludeNetWorth}
              onValueChange={setEditIncludeNetWorth}
              trackColor={{ false: colors.borderStrong, true: colors.accent }}
            />
          </View>

          <InputField label="Notes" value={editNotes} onChangeText={setEditNotes} />
        </View>
      </BottomSheet>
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
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
