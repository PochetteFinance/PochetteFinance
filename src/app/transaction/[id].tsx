import { CategorySelectField } from '@/components/CategoryPicker';
import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  Calendar,
  Car,
  Copy,
  Pencil,
  Repeat,
  Scale,
  Tag,
  Trash2,
  Users,
} from 'lucide-react-native';
import type { TransactionType } from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { canUserModifyTransaction } from '@/workspaces/permissions';
import {
  formatMoney,
  minorToMajorNumber,
  parseAmountToMinor,
} from '@/utils/money';
import { formatFullDate, formatTime, toDateKey } from '@/utils/date';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import {
  Badge,
  Button,
  CalendarDateField,
  Card,
  ConfirmDialog,
  Divider,
  EmptyState,
  IconBadge,
  InputField,
  ScreenContainer,
  SegmentedControl,
} from '@/components/ui';

const EDIT_TYPES: readonly { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'adjustment', label: 'Adjust' },
];

export default function TransactionDetailScreen() {
  const { colors } = useTheme();
  const { isWideLayout } = useResponsive();
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const merchantRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notesRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const tagsRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const transactions = useFinanceStore((s) => s.transactions);
  const accounts = useFinanceStore((s) => s.accounts);
  const categories = useFinanceStore((s) => s.categories);
  const vehicles = useFinanceStore((s) => s.vehicles);
  const settings = useFinanceStore((s) => s.settings);
  const updateTransaction = useFinanceStore((s) => s.updateTransaction);
  const deleteTransaction = useFinanceStore((s) => s.deleteTransaction);
  const duplicateTransaction = useFinanceStore((s) => s.duplicateTransaction);
  const syncStatus = useFinanceStore((s) => s.syncStatus);
  const activeWorkspace = useWorkspaceStore((s) => s.getActiveWorkspace());
  const workspaceAccess = useWorkspaceStore((s) => s.getActiveWorkspaceAccess());
  const workspaceSplits = useWorkspaceStore(
    (s) => s.splitsByWorkspace[activeWorkspace.id] ?? [],
  );

  const tx = useMemo(
    () => transactions.find((t) => t.id === id && t.deletedAt == null),
    [transactions, id],
  );

  const openedInEditMode = edit === '1';
  const [isEditing, setIsEditing] = useState(openedInEditMode);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Edit form state initialized from tx
  const [txType, setTxType] = useState<TransactionType>(tx?.type ?? 'expense');
  const [amountInput, setAmountInput] = useState(() =>
    tx ? String(minorToMajorNumber(tx.amountMinor, tx.currencyCode)) : '',
  );
  const [merchant, setMerchant] = useState(tx?.merchant ?? '');
  const [notes, setNotes] = useState(tx?.notes ?? '');
  const [accountId, setAccountId] = useState(tx?.accountId ?? '');
  const [toAccountId, setToAccountId] = useState(tx?.toAccountId ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(tx?.categoryId ?? null);
  const [dateKey, setDateKey] = useState(() => (tx ? toDateKey(tx.occurredAt) : toDateKey(new Date())));
  const [tagsInput, setTagsInput] = useState(tx?.tags.join(', ') ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.deletedAt && (!a.isArchived || a.id === tx?.accountId)),
    [accounts, tx?.accountId],
  );

  if (!tx) {
    return (
      <ScreenContainer>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.iconBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <ArrowLeft size={18} color={colors.textPrimary} />
          </Pressable>
        </View>
        <EmptyState
          icon="file-text"
          title="Transaction not found"
          description="This transaction may have been deleted."
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      </ScreenContainer>
    );
  }

  const account = accounts.find((a) => a.id === tx.accountId);
  const toAccount = tx.toAccountId ? accounts.find((a) => a.id === tx.toAccountId) : null;
  const category = tx.categoryId ? categories.find((c) => c.id === tx.categoryId) : null;
  const subcategory = tx.subcategoryId ? categories.find((c) => c.id === tx.subcategoryId) : null;
  const vehicle = tx.vehicleId ? vehicles.find((v) => v.id === tx.vehicleId) : null;
  const masked = settings.hideBalances;
  const actorId = settings.syncOwnerId || syncStatus.userEmail || 'local';
  const isSharedWorkspace = !activeWorkspace.isPersonal;
  const canModifyTx = !isSharedWorkspace || canUserModifyTransaction(workspaceAccess, tx, actorId);
  const existingSplit = isSharedWorkspace
    ? workspaceSplits.find((s) => !s.deletedAt && s.transactionId === tx.id)
    : undefined;

  const signedMinor =
    tx.type === 'income'
      ? tx.amountMinor
      : tx.type === 'adjustment'
        ? (tx.adjustmentSign ?? 1) * tx.amountMinor
        : tx.type === 'expense'
          ? -tx.amountMinor
          : tx.amountMinor;

  const amountColor =
    tx.type === 'income'
      ? colors.income
      : tx.type === 'transfer'
        ? colors.transfer
        : tx.type === 'adjustment'
          ? colors.textSecondary
          : colors.textPrimary;

  const startEdit = () => {
    haptics.selection();
    setTxType(tx.type);
    setAmountInput(String(minorToMajorNumber(tx.amountMinor, tx.currencyCode)));
    setMerchant(tx.merchant);
    setNotes(tx.notes ?? '');
    setAccountId(tx.accountId);
    setToAccountId(tx.toAccountId ?? '');
    setCategoryId(tx.categoryId);
    setDateKey(toDateKey(tx.occurredAt));
    setTagsInput(tx.tags.join(', '));
    setErrorMsg(null);
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    setErrorMsg(null);
    const parsedMinor = parseAmountToMinor(amountInput, tx.currencyCode);
    if (!parsedMinor || parsedMinor <= 0) {
      haptics.error();
      setErrorMsg('Enter a valid amount greater than zero.');
      return;
    }
    if (txType === 'transfer' && (!toAccountId || toAccountId === accountId)) {
      haptics.error();
      setErrorMsg('Choose a different destination account.');
      return;
    }

    setSaving(true);
    try {
      const orig = new Date(tx.occurredAt);
      const [y, m, d] = dateKey.split('-').map(Number);
      const nextDate = new Date(
        y || orig.getFullYear(),
        (m || 1) - 1,
        d || 1,
        orig.getHours(),
        orig.getMinutes(),
      );
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      const nextCategory =
        (txType === 'expense' || txType === 'income') && categoryId
          ? categories.find((c) => c.id === categoryId)
          : null;

      await updateTransaction(tx.id, {
        type: txType,
        amountMinor: parsedMinor,
        accountId,
        toAccountId: txType === 'transfer' ? toAccountId : null,
        categoryId: txType === 'expense' || txType === 'income' ? categoryId : null,
        merchant: merchant.trim() || nextCategory?.name || tx.merchant,
        notes: notes.trim() || null,
        occurredAt: Number.isNaN(nextDate.getTime()) ? tx.occurredAt : nextDate.toISOString(),
        tags: parsedTags,
      });
      if (isSharedWorkspace) {
        await useWorkspaceStore.getState().reconcileSplitOnTransactionEdit(tx.id, parsedMinor);
        void useWorkspaceStore.getState().logActivity({
          workspaceId: activeWorkspace.id,
          actionType: 'transaction_updated',
          summary: `Edited ${merchant.trim() || tx.merchant}`,
          entityType: 'transactions',
          entityId: tx.id,
        });
      }
      haptics.success();
      setIsEditing(false);
    } catch (err) {
      haptics.error();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    haptics.light();
    const copy = await duplicateTransaction(tx.id);
    haptics.success();
    router.replace({ pathname: '/transaction/[id]', params: { id: copy.id } });
  };

  const handleDelete = () => {
    haptics.selection();
    setDeleteConfirmOpen(true);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      haptics.warning();
      await deleteTransaction(tx.id);
      if (isSharedWorkspace) {
        void useWorkspaceStore.getState().logActivity({
          workspaceId: activeWorkspace.id,
          actionType: 'transaction_deleted',
          summary: `Deleted ${tx.merchant || category?.name || 'transaction'}`,
          entityType: 'transactions',
          entityId: tx.id,
        });
      }
      setDeleteConfirmOpen(false);
      safeGoBack('/(tabs)/activity');
    } catch {
      haptics.error();
    } finally {
      setDeleting(false);
    }
  };

  const handleCancelEdit = () => {
    if (openedInEditMode) {
      safeGoBack('/(tabs)/activity');
    } else {
      setIsEditing(false);
    }
  };

  return (
    <ScreenContainer
      scroll
      keyboardAvoiding
      maxWidth={960}
      edges={['top', 'left', 'right', 'bottom']}
      header={(
        <ResponsiveHeader
          title={isEditing ? 'Edit Transaction' : 'Details'}
          maxWidth={960}
          onBack={() => {
            if (isEditing) {
              handleCancelEdit();
            } else {
              safeGoBack('/(tabs)/activity');
            }
          }}
          right={!isEditing && canModifyTx ? (
            <Pressable
              onPress={startEdit}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Edit transaction"
              style={({ pressed, hovered }) => [
                styles.iconBtn,
                {
                  backgroundColor: pressed
                    ? colors.surfacePressed
                    : hovered
                      ? colors.surfaceElevated
                      : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pencil size={17} color={colors.textPrimary} />
            </Pressable>
          ) : undefined}
        />
      )}
      footer={isEditing ? (
        <View
          style={[
            styles.footerOuter,
            isWideLayout && {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.hairline,
            },
          ]}
        >
          <View
            style={[
              styles.actionRow,
              isWideLayout && {
                width: '100%',
                maxWidth: 960,
                alignSelf: 'center',
                paddingHorizontal: SPACING.xl,
                paddingVertical: SPACING.md,
              },
            ]}
          >
            <Button
              title="Cancel"
              variant="secondary"
              onPress={handleCancelEdit}
              style={{ flex: 1 }}
            />
            <Button
              title="Save Changes"
              loading={saving}
              onPress={handleSaveEdit}
              style={{ flex: 1.4 }}
            />
          </View>
        </View>
      ) : null}
    >
      {!isEditing ? (
        <View
          style={[
            isWideLayout ? styles.wideDetailColumns : styles.singleDetailCol,
            { marginTop: SPACING.sm },
          ]}
        >
          <View style={isWideLayout ? styles.wideLeftCol : styles.singleDetailCol}>
            {/* Hero Summary Card */}
            <Card padding="lg" style={styles.heroCard}>
              <IconBadge
                name={category?.icon ?? (tx.type === 'transfer' ? 'repeat' : 'tag')}
                size={54}
                color={category?.color ?? colors.accent}
                backgroundColor={
                  category?.color ? `${category.color}1F` : colors.accentSoft
                }
              />
              <Text
                style={[
                  TYPOGRAPHY.title2,
                  { color: colors.textPrimary, marginTop: SPACING.sm, textAlign: 'center' },
                ]}
              >
                {tx.merchant || category?.name || 'Transaction'}
              </Text>
              <Badge
                label={tx.type.toUpperCase()}
                size="md"
                tone={
                  tx.type === 'income'
                    ? 'income'
                    : tx.type === 'transfer'
                      ? 'transfer'
                      : tx.type === 'expense'
                        ? 'expense'
                        : 'neutral'
                }
                style={{ alignSelf: 'center', marginTop: 6 }}
              />
              <Text
                style={[
                  TYPOGRAPHY.heroBalance,
                  { color: amountColor, marginTop: SPACING.md, textAlign: 'center' },
                ]}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                numberOfLines={1}
              >
                {formatMoney(signedMinor, tx.currencyCode, {
                  showSign: tx.type === 'income' || tx.type === 'adjustment',
                  masked,
                })}
              </Text>

              {tx.currencyCode.toUpperCase() !== tx.baseCurrencyCode.toUpperCase() ? (
                <Text
                  style={[
                    TYPOGRAPHY.caption,
                    { color: colors.textTertiary, marginTop: 4, textAlign: 'center' },
                  ]}
                >
                  {tx.convertedBaseAmountMinor !== null
                    ? `Recorded at ≈ ${formatMoney(tx.convertedBaseAmountMinor, tx.baseCurrencyCode, { masked })} (historical rate ${tx.exchangeRate?.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')})`
                    : `Recorded without ${tx.currencyCode} → ${tx.baseCurrencyCode} conversion rate`}
                </Text>
              ) : null}
            </Card>

            {isWideLayout && canModifyTx ? (
              <View style={styles.wideActionRow}>
                <Button
                  title="Duplicate"
                  variant="secondary"
                  onPress={handleDuplicate}
                  leftElement={<Copy size={16} color={colors.textPrimary} />}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Delete"
                  variant="danger"
                  onPress={handleDelete}
                  leftElement={<Trash2 size={16} color={colors.expense} />}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}
          </View>

          <View style={isWideLayout ? styles.wideRightCol : styles.singleDetailCol}>
            {/* Metadata Ledger Details */}
            <Card padding="none">
              <DetailRow
                label="Account"
                value={
                  tx.type === 'transfer' && toAccount
                    ? `${account?.name ?? 'Unknown'} → ${toAccount.name}`
                    : account?.name ?? 'Unknown'
                }
              />
              <Divider inset={SPACING.md} />
              {category ? (
                <>
                  <DetailRow
                    label="Category"
                    value={subcategory ? `${category.name} / ${subcategory.name}` : category.name}
                  />
                  <Divider inset={SPACING.md} />
                </>
              ) : null}
              <DetailRow
                label="Date & Time"
                value={`${formatFullDate(tx.occurredAt)} at ${formatTime(tx.occurredAt)}`}
                icon={<Calendar size={14} color={colors.textTertiary} />}
              />
              {isSharedWorkspace ? (
                <>
                  <Divider inset={SPACING.md} />
                  <DetailRow
                    label="Shared Pochette"
                    value={activeWorkspace.name}
                    icon={<Users size={14} color={colors.textTertiary} />}
                  />
                  {tx.createdByName ? (
                    <>
                      <Divider inset={SPACING.md} />
                      <DetailRow
                        label="Added by"
                        value={tx.createdByName === 'You' ? 'You' : tx.createdByName}
                      />
                    </>
                  ) : null}
                  {tx.updatedByName && tx.updatedByUserId !== tx.createdByUserId ? (
                    <>
                      <Divider inset={SPACING.md} />
                      <DetailRow
                        label="Last edited by"
                        value={tx.updatedByName}
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              {tx.recurringId ? (
                <>
                  <Divider inset={SPACING.md} />
                  <DetailRow
                    label="Recurring"
                    value={tx.recurringOccurrenceDate ?? 'Linked rule'}
                    icon={<Repeat size={14} color={colors.textTertiary} />}
                  />
                </>
              ) : null}
              {vehicle ? (
                <>
                  <Divider inset={SPACING.md} />
                  <DetailRow
                    label="Vehicle"
                    value={`${vehicle.name}${tx.vehicleExpenseKind ? ` (${tx.vehicleExpenseKind})` : ''}`}
                    icon={<Car size={14} color={colors.textTertiary} />}
                  />
                  {tx.fuelLiters || tx.odometerKm ? (
                    <>
                      <Divider inset={SPACING.md} />
                      <DetailRow
                        label="Fuel / Odometer"
                        value={[
                          tx.fuelLiters ? `${tx.fuelLiters} L${tx.isFullTank ? ' (Full)' : ''}` : null,
                          tx.odometerKm ? `${tx.odometerKm.toLocaleString()} km` : null,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              {tx.notes ? (
                <>
                  <Divider inset={SPACING.md} />
                  <DetailRow label="Notes" value={tx.notes} />
                </>
              ) : null}
              {tx.tags.length > 0 ? (
                <>
                  <Divider inset={SPACING.md} />
                  <View style={styles.tagsDetail}>
                    <View style={styles.inlineIconLabel}>
                      <Tag size={14} color={colors.textTertiary} />
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>Tags</Text>
                    </View>
                    <View style={styles.tagWrap}>
                      {tx.tags.map((t) => (
                        <Badge key={t} label={`#${t}`} tone="neutral" />
                      ))}
                    </View>
                  </View>
                </>
              ) : null}
            </Card>

            {isSharedWorkspace && tx.type === 'expense' ? (
              <Button
                title={existingSplit ? 'View Expense Split' : 'Split This Expense'}
                variant="secondary"
                onPress={() => {
                  haptics.selection();
                  router.push(`/workspaces/${activeWorkspace.id}/splits` as never);
                }}
                leftElement={<Scale size={16} color={colors.accent} />}
                fullWidth
              />
            ) : null}

            {!isWideLayout && canModifyTx ? (
              <View style={styles.actionRow}>
                <Button
                  title="Duplicate"
                  variant="secondary"
                  onPress={handleDuplicate}
                  leftElement={<Copy size={16} color={colors.textPrimary} />}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Delete"
                  variant="danger"
                  onPress={handleDelete}
                  leftElement={<Trash2 size={16} color={colors.expense} />}
                  style={{ flex: 1 }}
                />
              </View>
            ) : null}
          </View>
        </View>
      ) : (
        /* ========================== EDIT MODE ========================== */
        <View style={{ gap: SPACING.md, marginTop: SPACING.sm }}>
          <SegmentedControl
            options={EDIT_TYPES}
            value={txType}
            onChange={setTxType}
            size="sm"
          />

          <View style={isWideLayout ? styles.wideDetailColumns : styles.singleDetailCol}>
            <View style={isWideLayout ? styles.wideEditCol : styles.singleDetailCol}>
              <Card style={{ gap: SPACING.md }}>
                <InputField
                  label={`Amount (${tx.currencyCode})`}
                  keyboardType="decimal-pad"
                  value={amountInput}
                  onChangeText={setAmountInput}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => merchantRef.current?.focus()}
                  style={[TYPOGRAPHY.amountLg, { fontSize: 20 }]}
                />
                <InputField
                  ref={merchantRef}
                  label="Merchant / Description"
                  value={merchant}
                  onChangeText={setMerchant}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => notesRef.current?.focus()}
                />
                <CalendarDateField
                  label="Transaction date"
                  value={dateKey}
                  onChange={setDateKey}
                  maxToday={false}
                />
              </Card>

              {isWideLayout ? (
                <Card style={{ gap: SPACING.md }}>
                  <InputField
                    ref={notesRef}
                    label="Notes"
                    multiline
                    value={notes}
                    onChangeText={setNotes}
                  />
                  <InputField
                    ref={tagsRef}
                    label="Tags (comma-separated)"
                    value={tagsInput}
                    onChangeText={setTagsInput}
                    placeholder="work, coffee"
                    returnKeyType="done"
                  />
                </Card>
              ) : null}
            </View>

            <View style={isWideLayout ? styles.wideEditCol : styles.singleDetailCol}>
              {/* Category Picker */}
              {txType === 'expense' || txType === 'income' ? (
                <Card>
                  <CategorySelectField
                    kind={txType === 'income' ? 'income' : 'expense'}
                    selectedId={categoryId}
                    onSelect={(nextCategoryId) => {
                      const prevCat = categoryId
                        ? categories.find((c) => c.id === categoryId)
                        : null;
                      const nextCat = nextCategoryId
                        ? categories.find((c) => c.id === nextCategoryId)
                        : null;
                      setCategoryId(nextCategoryId);
                      const trimmed = merchant.trim();
                      const wasDefaultLabel =
                        !trimmed ||
                        (prevCat != null &&
                          trimmed.toLowerCase() === prevCat.name.trim().toLowerCase());
                      if (wasDefaultLabel && nextCat) {
                        setMerchant(nextCat.name);
                      }
                    }}
                  />
                </Card>
              ) : null}

              {/* Account Picker */}
              <Card style={{ gap: SPACING.sm }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Account</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {activeAccounts.map((acc) => {
                    const active = acc.id === accountId;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => setAccountId(acc.id)}
                        style={[
                          styles.chipBtn,
                          {
                            backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <AppIcon name={acc.icon} size={14} color={active ? colors.accent : colors.textSecondary} />
                        <Text style={[TYPOGRAPHY.caption, { color: active ? colors.accent : colors.textPrimary }]}>
                          {acc.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {txType === 'transfer' ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      Destination Account
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {activeAccounts
                        .filter((a) => a.id !== accountId)
                        .map((acc) => {
                          const active = acc.id === toAccountId;
                          return (
                            <Pressable
                              key={acc.id}
                              onPress={() => setToAccountId(acc.id)}
                              style={[
                                styles.chipBtn,
                                {
                                  backgroundColor: active ? colors.transferSoft : colors.surfaceSubtle,
                                  borderColor: active ? colors.transfer : colors.border,
                                },
                              ]}
                            >
                              <Text style={[TYPOGRAPHY.caption, { color: active ? colors.transfer : colors.textPrimary }]}>
                                {acc.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                    </ScrollView>
                  </View>
                ) : null}
              </Card>

              {!isWideLayout ? (
                <Card style={{ gap: SPACING.md }}>
                  <InputField
                    ref={notesRef}
                    label="Notes"
                    multiline
                    value={notes}
                    onChangeText={setNotes}
                  />
                  <InputField
                    ref={tagsRef}
                    label="Tags (comma-separated)"
                    value={tagsInput}
                    onChangeText={setTagsInput}
                    placeholder="work, coffee"
                    returnKeyType="done"
                  />
                </Card>
              ) : null}
            </View>
          </View>

          {errorMsg ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense, textAlign: 'center' }]}>
              {errorMsg}
            </Text>
          ) : null}

        </View>
      )}

      <ConfirmDialog
        visible={deleteConfirmOpen}
        title="Delete transaction?"
        message="Your account balance will be adjusted automatically. You can undo right after."
        confirmLabel="Delete"
        cancelLabel="Keep"
        destructive
        loading={deleting}
        preview={{
          label: tx.merchant.trim() || category?.name || 'Transaction',
          sublabel: account?.name,
          value: formatMoney(
            tx.type === 'expense' ? -tx.amountMinor : tx.amountMinor,
            tx.currencyCode,
            { showSign: tx.type === 'income', masked: settings.hideBalances },
          ),
        }}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={() => {
          confirmDelete().catch(() => {});
        }}
      />
    </ScreenContainer>
  );
}

function DetailRow({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.detailRow}>
      <View style={styles.inlineIconLabel}>
        {icon}
        <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>{label}</Text>
      </View>
      <Text
        style={[
          TYPOGRAPHY.callout,
          { color: colors.textPrimary, flex: 1, textAlign: 'right' },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    alignItems: 'center',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: SPACING.md,
  },
  inlineIconLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tagsDetail: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    gap: 8,
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  footerOuter: {
    width: '100%',
  },
  singleDetailCol: {
    gap: SPACING.md,
  },
  wideDetailColumns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.lg,
  },
  wideLeftCol: {
    flex: 0.92,
    minWidth: 280,
    gap: SPACING.md,
  },
  wideRightCol: {
    flex: 1.25,
    minWidth: 320,
    gap: SPACING.md,
  },
  wideEditCol: {
    flex: 1,
    minWidth: 0,
    gap: SPACING.md,
  },
  wideActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
});
