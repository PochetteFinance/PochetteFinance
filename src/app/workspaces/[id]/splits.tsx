import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import {
  ArrowRight,
  Check,
  Plus,
  Trash2,
} from 'lucide-react-native';
import { Text } from '@/components/Typography';
import { ResponsiveHeader, useDesktopContentStyle } from '@/components/web/DesktopPage';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Divider,
  EmptyState,
  InputField,
  SegmentedControl,
} from '@/components/ui';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useFinanceStore } from '@/store/useFinanceStore';
import { computeWorkspaceSplitBalances } from '@/services/workspaces/splittingEngine';
import { RADII, SPACING, TABULAR_NUMS, TYPOGRAPHY, useTheme } from '@/theme';
import { formatMoney, parseAmountToMinor } from '@/utils/money';
import { formatShortDate } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { showAlert } from '@/utils/alert';
import type { SplitMethod } from '@/types/workspaces';

const SPLIT_METHOD_OPTIONS: readonly { value: SplitMethod; label: string }[] = [
  { value: 'equal', label: 'Equal' },
  { value: 'exact', label: 'Exact' },
  { value: 'percentage', label: '%' },
  { value: 'shares', label: 'Shares' },
];

export default function WorkspaceSplitsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const desktopContentStyle = useDesktopContentStyle(820);

  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const membersByWorkspace = useWorkspaceStore((s) => s.membersByWorkspace);
  const splitsByWorkspace = useWorkspaceStore((s) => s.splitsByWorkspace);
  const settlementsByWorkspace = useWorkspaceStore((s) => s.settlementsByWorkspace);
  const getWorkspaceAccess = useWorkspaceStore((s) => s.getWorkspaceAccess);
  const upsertExpenseSplit = useWorkspaceStore((s) => s.upsertExpenseSplit);
  const deleteExpenseSplit = useWorkspaceStore((s) => s.deleteExpenseSplit);
  const recordSettlement = useWorkspaceStore((s) => s.recordSettlement);
  const deleteSettlement = useWorkspaceStore((s) => s.deleteSettlement);

  const transactions = useFinanceStore((s) => s.transactions);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);

  const workspace = useMemo(
    () => workspaces.find((w) => w.id === id && !w.deletedAt) ?? null,
    [id, workspaces],
  );
  const members = useMemo(
    () => (workspace ? (membersByWorkspace[workspace.id] ?? []).filter((m) => !m.removedAt) : []),
    [membersByWorkspace, workspace],
  );
  const splits = useMemo(
    () => (workspace ? (splitsByWorkspace[workspace.id] ?? []).filter((s) => !s.deletedAt) : []),
    [splitsByWorkspace, workspace],
  );
  const settlements = useMemo(
    () => (workspace ? (settlementsByWorkspace[workspace.id] ?? []).filter((s) => !s.deletedAt) : []),
    [settlementsByWorkspace, workspace],
  );
  const access = workspace ? getWorkspaceAccess(workspace.id) : null;
  const baseCurrency = workspace?.baseCurrency ?? settings.baseCurrency;

  const { balances, suggestions } = useMemo(
    () =>
      computeWorkspaceSplitBalances({
        splits,
        settlements,
        transactions,
        members,
        baseCurrency,
        exchangeRates,
      }),
    [baseCurrency, exchangeRates, members, settlements, splits, transactions],
  );

  // Split Expense sheet state
  const [splitSheetOpen, setSplitSheetOpen] = useState(false);
  const [selectedTxId, setSelectedTxId] = useState<string>('');
  const [method, setMethod] = useState<SplitMethod>('equal');
  const [paidByUserId, setPaidByUserId] = useState<string>('');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [splitError, setSplitError] = useState<string | null>(null);
  const [splitSaving, setSplitSaving] = useState(false);

  // Settlement sheet state
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleFromId, setSettleFromId] = useState('');
  const [settleToId, setSettleToId] = useState('');
  const [settleAmountInput, setSettleAmountInput] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [settleError, setSettleError] = useState<string | null>(null);
  const [settleSaving, setSettleSaving] = useState(false);

  const recentExpenses = useMemo(
    () => transactions.filter((t) => !t.deletedAt && t.type === 'expense').slice(0, 20),
    [transactions],
  );

  if (!workspace || !access) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <ResponsiveHeader title="Balances & Splits" backFallback="/(tabs)" />
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="scale"
            title="Workspace unavailable"
            description="Open a shared Pochette to manage expense splits and settlements."
          />
        </View>
      </SafeAreaView>
    );
  }

  const fmt = (minor: number, cur = baseCurrency) =>
    formatMoney(minor, cur, { masked: settings.hideBalances });

  const openSplitSheet = () => {
    const defaultTx = recentExpenses[0];
    setSelectedTxId(defaultTx?.id ?? '');
    setMethod('equal');
    setPaidByUserId(members[0]?.userId ?? '');
    setParticipantIds(members.map((m) => m.userId));
    setCustomValues({});
    setSplitError(null);
    setSplitSheetOpen(true);
  };

  const openSettleSheet = (prefill?: { fromUserId: string; toUserId: string; amountMinor: number }) => {
    setSettleFromId(prefill?.fromUserId ?? members[0]?.userId ?? '');
    setSettleToId(prefill?.toUserId ?? members[1]?.userId ?? members[0]?.userId ?? '');
    setSettleAmountInput(prefill ? (prefill.amountMinor / 100).toFixed(2) : '');
    setSettleNote('');
    setSettleError(null);
    setSettleOpen(true);
  };

  const handleSaveSplit = async () => {
    setSplitError(null);
    const tx = recentExpenses.find((t) => t.id === selectedTxId);
    if (!tx) {
      setSplitError('Select an expense to split.');
      return;
    }
    const payer = members.find((m) => m.userId === paidByUserId) ?? members[0];
    if (!payer) {
      setSplitError('Select who paid.');
      return;
    }
    const chosen = members.filter((m) => participantIds.includes(m.userId));
    if (chosen.length === 0) {
      setSplitError('Select at least one participating member.');
      return;
    }

    setSplitSaving(true);
    try {
      await upsertExpenseSplit({
        workspaceId: workspace.id,
        transactionId: tx.id,
        paidByUserId: payer.userId,
        paidByName: payer.displayName,
        method,
        totalAmountMinor: tx.amountMinor,
        currencyCode: tx.currencyCode,
        exchangeRateToBase: tx.exchangeRate,
        participants: chosen.map((m) => {
          const raw = customValues[m.userId] ?? '';
          const value =
            method === 'exact'
              ? (parseAmountToMinor(raw, tx.currencyCode) ?? 0)
              : method === 'percentage' || method === 'shares'
                ? Number.parseFloat(raw) || 0
                : 1;
          return { userId: m.userId, displayName: m.displayName, value };
        }),
      });
      haptics.success();
      setSplitSheetOpen(false);
    } catch (err) {
      haptics.error();
      setSplitError(err instanceof Error ? err.message : 'Unable to save split.');
    } finally {
      setSplitSaving(false);
    }
  };

  const handleSaveSettlement = async () => {
    setSettleError(null);
    const from = members.find((m) => m.userId === settleFromId);
    const to = members.find((m) => m.userId === settleToId);
    if (!from || !to || from.userId === to.userId) {
      setSettleError('Choose two different members.');
      return;
    }
    const minor = parseAmountToMinor(settleAmountInput, baseCurrency) ?? 0;
    if (minor <= 0) {
      setSettleError('Enter a positive settlement amount.');
      return;
    }
    setSettleSaving(true);
    try {
      await recordSettlement({
        workspaceId: workspace.id,
        fromUserId: from.userId,
        fromName: from.displayName,
        toUserId: to.userId,
        toName: to.displayName,
        amountMinor: minor,
        currencyCode: baseCurrency,
        note: settleNote.trim() || null,
      });
      haptics.success();
      setSettleOpen(false);
    } catch (err) {
      haptics.error();
      setSettleError(err instanceof Error ? err.message : 'Unable to record settlement.');
    } finally {
      setSettleSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <ResponsiveHeader title="Balances & Splits" backFallback="/(tabs)" />

      <ScrollView
        contentContainerStyle={[styles.content, desktopContentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {/* Action Bar */}
        {access.canUseBasicSplitting ? (
          <View style={styles.actionRow}>
            <Button
              title="Split Expense"
              leftElement={<Plus size={15} color={colors.onAccent} />}
              onPress={openSplitSheet}
              disabled={recentExpenses.length === 0}
              style={{ flex: 1 }}
            />
            <Button
              title="Record Settlement"
              variant="secondary"
              leftElement={<Check size={15} color={colors.textPrimary} />}
              onPress={() => openSettleSheet()}
              disabled={members.length < 2}
              style={{ flex: 1 }}
            />
          </View>
        ) : null}

        {/* Net Member Balances */}
        <View style={styles.section}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            MEMBER BALANCES ({baseCurrency})
          </Text>
          <Card padding="none">
            {balances.length === 0 ? (
              <View style={styles.padEmpty}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Split a shared expense to start tracking who owes whom.
                </Text>
              </View>
            ) : (
              balances.map((b, idx) => {
                const settled = b.netBalanceMinor === 0;
                const positive = b.netBalanceMinor > 0;
                const toneColor = settled
                  ? colors.textTertiary
                  : positive
                    ? colors.income
                    : colors.expense;
                return (
                  <React.Fragment key={b.userId}>
                    <View style={styles.row}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                          {b.displayName}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                          {settled
                            ? 'All settled'
                            : positive
                              ? 'Is owed'
                              : 'Owes others'}
                        </Text>
                      </View>
                      <Text style={[TYPOGRAPHY.amountMd, TABULAR_NUMS, { color: toneColor }]}>
                        {settled ? fmt(0) : `${positive ? '+' : '-'}${fmt(Math.abs(b.netBalanceMinor))}`}
                      </Text>
                    </View>
                    {idx < balances.length - 1 ? <Divider /> : null}
                  </React.Fragment>
                );
              })
            )}
          </Card>
        </View>

        {/* Simplified Settlement Suggestions */}
        {suggestions.length > 0 ? (
          <View style={styles.section}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              SUGGESTED SETTLEMENTS
            </Text>
            <Card padding="none">
              {suggestions.map((s, idx) => (
                <React.Fragment key={`${s.fromUserId}-${s.toUserId}`}>
                  <View style={styles.row}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.arrowLine}>
                        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                          {s.fromName}
                        </Text>
                        <ArrowRight size={13} color={colors.textTertiary} />
                        <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                          {s.toName}
                        </Text>
                      </View>
                      <Text style={[TYPOGRAPHY.caption, TABULAR_NUMS, { color: colors.textSecondary }]}>
                        {fmt(s.amountMinor, s.currencyCode)}
                      </Text>
                    </View>
                    {access.canUseBasicSplitting ? (
                      <Button
                        title="Settle"
                        size="sm"
                        variant="secondary"
                        onPress={() => openSettleSheet(s)}
                      />
                    ) : null}
                  </View>
                  {idx < suggestions.length - 1 ? <Divider /> : null}
                </React.Fragment>
              ))}
            </Card>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary, paddingHorizontal: 2 }]}>
              Suggestions are informational only and do not move money between accounts.
            </Text>
          </View>
        ) : null}

        {/* Split Expenses History */}
        <View style={styles.section}>
          <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
            SPLIT EXPENSES ({splits.length})
          </Text>
          {splits.length === 0 ? (
            <Card>
              <EmptyState
                icon="scale"
                title="No split expenses yet"
                description="Split any shared expense equally (Plus) or by exact amounts, percentages, or shares (Pro)."
              />
            </Card>
          ) : (
            <Card padding="none">
              {splits.map((s, idx) => {
                const tx = transactions.find((t) => t.id === s.transactionId);
                return (
                  <React.Fragment key={s.id}>
                    <View style={styles.row}>
                      <View style={{ flex: 1, gap: 3 }}>
                        <View style={styles.arrowLine}>
                          <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                            {tx?.merchant || 'Shared expense'}
                          </Text>
                          <Badge label={s.method} tone="neutral" />
                        </View>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                          Paid by {s.paidByName}, split {s.participants.length} ways
                        </Text>
                      </View>
                      <View style={styles.rightCol}>
                        <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.textPrimary }]}>
                          {fmt(s.totalAmountMinor, s.currencyCode)}
                        </Text>
                        {access.canWrite ? (
                          <Pressable
                            onPress={() => {
                              haptics.warning();
                              void deleteExpenseSplit(workspace.id, s.id);
                            }}
                            hitSlop={8}
                          >
                            <Trash2 size={14} color={colors.expense} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                    {idx < splits.length - 1 ? <Divider /> : null}
                  </React.Fragment>
                );
              })}
            </Card>
          )}
        </View>

        {/* Recorded Settlements History */}
        {settlements.length > 0 ? (
          <View style={styles.section}>
            <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
              SETTLEMENT HISTORY ({settlements.length})
            </Text>
            <Card padding="none">
              {settlements.map((st, idx) => (
                <React.Fragment key={st.id}>
                  <View style={styles.row}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                        {st.fromName} paid {st.toName}
                      </Text>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        {formatShortDate(st.settledAt)}
                        {st.note ? `, ${st.note}` : ''}
                      </Text>
                    </View>
                    <View style={styles.rightCol}>
                      <Text style={[TYPOGRAPHY.amountSm, TABULAR_NUMS, { color: colors.income }]}>
                        {fmt(st.amountMinor, st.currencyCode)}
                      </Text>
                      {access.canWrite ? (
                        <Pressable
                          onPress={() => {
                            haptics.warning();
                            void deleteSettlement(workspace.id, st.id);
                          }}
                          hitSlop={8}
                        >
                          <Trash2 size={14} color={colors.expense} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  {idx < settlements.length - 1 ? <Divider /> : null}
                </React.Fragment>
              ))}
            </Card>
          </View>
        ) : null}
      </ScrollView>

      {/* Split Expense Sheet */}
      <BottomSheet
        visible={splitSheetOpen}
        onClose={() => setSplitSheetOpen(false)}
        title="Split Expense"
        footer={
          <Button
            title="Save Split"
            loading={splitSaving}
            onPress={() => {
              void handleSaveSplit();
            }}
            fullWidth
          />
        }
      >
        <View style={{ gap: SPACING.md, paddingBottom: SPACING.sm }}>
          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Select Expense
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {recentExpenses.map((tx) => {
                const active = tx.id === selectedTxId;
                return (
                  <Pressable
                    key={tx.id}
                    onPress={() => setSelectedTxId(tx.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: active ? colors.accent : colors.textPrimary }]}>
                      {tx.merchant} ({fmt(tx.amountMinor, tx.currencyCode)})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Paid By
            </Text>
            <View style={styles.chipWrap}>
              {members.map((m) => {
                const active = m.userId === paidByUserId;
                return (
                  <Pressable
                    key={m.userId}
                    onPress={() => setPaidByUserId(m.userId)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: active ? colors.accent : colors.textPrimary }]}>
                      {m.displayName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Split Method {!access.canUseAdvancedSplitting ? '(Equal on Plus, custom on Pro)' : ''}
            </Text>
            <SegmentedControl
              options={
                access.canUseAdvancedSplitting
                  ? SPLIT_METHOD_OPTIONS
                  : [{ value: 'equal' as SplitMethod, label: 'Equal' }]
              }
              value={method}
              onChange={(next) => {
                if (next !== 'equal' && !access.canUseAdvancedSplitting) {
                  showAlert('Pochette Pro required', 'Upgrade the workspace to Pro for custom, percentage, and share splits.');
                  return;
                }
                setMethod(next);
              }}
              size="sm"
            />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Participants
            </Text>
            {members.map((m) => {
              const included = participantIds.includes(m.userId);
              return (
                <View key={m.userId} style={styles.participantRow}>
                  <Pressable
                    onPress={() =>
                      setParticipantIds((prev) =>
                        prev.includes(m.userId)
                          ? prev.filter((x) => x !== m.userId)
                          : [...prev, m.userId],
                      )
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: included ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: included ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: included ? colors.accent : colors.textSecondary }]}>
                      {m.displayName}
                    </Text>
                  </Pressable>

                  {included && method !== 'equal' ? (
                    <InputField
                      placeholder={
                        method === 'percentage' ? '50' : method === 'shares' ? '1' : '0.00'
                      }
                      keyboardType="decimal-pad"
                      value={customValues[m.userId] ?? ''}
                      onChangeText={(t) =>
                        setCustomValues((prev) => ({ ...prev, [m.userId]: t }))
                      }
                      containerStyle={{ width: 110 }}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>

          {splitError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{splitError}</Text>
          ) : null}
        </View>
      </BottomSheet>

      {/* Record Settlement Sheet */}
      <BottomSheet
        visible={settleOpen}
        onClose={() => setSettleOpen(false)}
        title="Record Settlement"
        subtitle="Marks a payment made outside Pochette to clear split balances"
        footer={
          <Button
            title="Record Settlement"
            loading={settleSaving}
            onPress={() => {
              void handleSaveSettlement();
            }}
            fullWidth
          />
        }
      >
        <View style={{ gap: SPACING.md, paddingBottom: SPACING.sm }}>
          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Who Paid
            </Text>
            <View style={styles.chipWrap}>
              {members.map((m) => {
                const active = m.userId === settleFromId;
                return (
                  <Pressable
                    key={m.userId}
                    onPress={() => setSettleFromId(m.userId)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: active ? colors.accent : colors.textPrimary }]}>
                      {m.displayName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, fontWeight: '600' }]}>
              Paid To
            </Text>
            <View style={styles.chipWrap}>
              {members.map((m) => {
                const active = m.userId === settleToId;
                return (
                  <Pressable
                    key={m.userId}
                    onPress={() => setSettleToId(m.userId)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.caption, { color: active ? colors.accent : colors.textPrimary }]}>
                      {m.displayName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <InputField
            label={`Amount (${baseCurrency})`}
            placeholder="0.00"
            keyboardType="decimal-pad"
            value={settleAmountInput}
            onChangeText={setSettleAmountInput}
          />

          <InputField
            label="Note (Optional)"
            placeholder="e.g. Cash / Bank transfer"
            value={settleNote}
            onChangeText={setSettleNote}
          />

          {settleError ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{settleError}</Text>
          ) : null}
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  emptyWrap: { flex: 1, justifyContent: 'center', padding: SPACING.lg },
  content: {
    padding: SPACING.md,
    paddingBottom: 56,
    gap: SPACING.md,
  },
  actionRow: { flexDirection: 'row', gap: SPACING.xs },
  section: { gap: SPACING.xs },
  padEmpty: { padding: SPACING.md, alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  arrowLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rightCol: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  participantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
});
