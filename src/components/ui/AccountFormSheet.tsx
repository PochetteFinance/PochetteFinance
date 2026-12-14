import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Archive, Trash2 } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import {
  isLiabilityAccount,
  type Account,
  type AccountCardStyle,
  type AccountType,
} from '@/types/domain';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import { minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { showConfirm } from '@/utils/alert';
import { AppIcon } from '@/utils/icons';
import { BottomSheet } from './BottomSheet';
import { CardStylePicker } from './CardStylePicker';
import { Button, InputField, SegmentedControl } from './Primitives';
import { WalletCard } from './WalletCard';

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

type SheetTab = 'details' | 'design';

const SHEET_TABS: readonly { value: SheetTab; label: string }[] = [
  { value: 'details', label: 'Details' },
  { value: 'design', label: 'Card Design' },
];

export interface AccountFormSubmitPayload {
  name: string;
  type: AccountType;
  currencyCode: string;
  openingBalanceMinor: number;
  creditLimitMinor: number | null;
  icon: string;
  cardStyle: AccountCardStyle;
  includeInNetWorth: boolean;
  notes: string | null;
}

export interface AccountFormSheetProps {
  visible: boolean;
  onClose: () => void;
  account?: Account | null;
  baseCurrency: string;
  masked?: boolean;
  transactionCount?: number;
  onSubmit: (payload: AccountFormSubmitPayload) => Promise<void>;
  onArchiveToggle?: (account: Account) => Promise<void>;
  onDelete?: (account: Account) => Promise<void>;
}

export function AccountFormSheet({
  visible,
  onClose,
  account = null,
  baseCurrency,
  masked = false,
  transactionCount = 0,
  onSubmit,
  onArchiveToggle,
  onDelete,
}: AccountFormSheetProps) {
  const { colors } = useTheme();
  const isEditing = Boolean(account);

  const openingBalanceRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const creditLimitRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notesRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [syncedSession, setSyncedSession] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SheetTab>('details');
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [currencyCode, setCurrencyCode] = useState(baseCurrency);
  const [openingBalance, setOpeningBalance] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [cardStyle, setCardStyle] = useState<AccountCardStyle>('royal');
  const [includeInNetWorth, setIncludeInNetWorth] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sessionKey = visible ? (account ? `${account.id}:${account.updatedAt}` : '__new__') : null;
  if (sessionKey !== syncedSession) {
    setSyncedSession(sessionKey);
    if (sessionKey) {
      setActiveTab('details');
      setDeleting(false);
      setErrorMsg(null);
      if (account) {
        setName(account.name);
        setType(account.type);
        setCurrencyCode(account.currencyCode);
        setOpeningBalance(
          String(minorToMajorNumber(account.openingBalanceMinor, account.currencyCode)),
        );
        setCreditLimit(
          account.creditLimitMinor
            ? String(minorToMajorNumber(account.creditLimitMinor, account.currencyCode))
            : '',
        );
        setCardStyle(account.cardStyle);
        setIncludeInNetWorth(account.includeInNetWorth);
        setNotes(account.notes ?? '');
      } else {
        setName('');
        setType('bank');
        setCurrencyCode(baseCurrency);
        setOpeningBalance('');
        setCreditLimit('');
        setCardStyle('royal');
        setIncludeInNetWorth(true);
        setNotes('');
      }
    }
  }

  const typeMeta = ALL_ACCOUNT_TYPES.find((item) => item.type === type) ?? ALL_ACCOUNT_TYPES[0];

  const handleSave = async () => {
    setErrorMsg(null);
    if (!name.trim()) {
      haptics.error();
      setActiveTab('details');
      setErrorMsg('Please enter an account name.');
      return;
    }

    const parsedLimit =
      type === 'credit_card' && creditLimit.trim()
        ? parseAmountToMinor(creditLimit, currencyCode)
        : null;

    const parsedOpening = openingBalance.trim()
      ? (parseAmountToMinor(openingBalance, currencyCode, true) ?? 0)
      : 0;
    const normalizedOpening =
      isLiabilityAccount(type) && parsedOpening > 0 ? -parsedOpening : parsedOpening;

    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        type,
        currencyCode,
        openingBalanceMinor: normalizedOpening,
        creditLimitMinor: parsedLimit,
        icon: typeMeta.icon,
        cardStyle,
        includeInNetWorth,
        notes: notes.trim() || null,
      });
      haptics.success();
      onClose();
    } catch (err) {
      haptics.error();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save account.');
    } finally {
      setSaving(false);
    }
  };

  const previewAccount: Account = {
    id: account?.id ?? 'preview',
    name: name.trim() || (account ? account.name : 'My Account'),
    type,
    currencyCode,
    openingBalanceMinor: account?.openingBalanceMinor ?? 0,
    currentBalanceMinor: account
      ? account.currentBalanceMinor
      : (() => {
          const parsed = parseAmountToMinor(openingBalance, currencyCode) ?? 0;
          return isLiabilityAccount(type) ? -Math.abs(parsed) : parsed;
        })(),
    creditLimitMinor:
      type === 'credit_card'
        ? (parseAmountToMinor(creditLimit, currencyCode) ?? account?.creditLimitMinor ?? null)
        : null,
    icon: typeMeta.icon,
    cardStyle,
    includeInNetWorth,
    isArchived: account?.isArchived ?? false,
    sortOrder: account?.sortOrder ?? 0,
    notes: notes.trim() || null,
    createdAt: account?.createdAt ?? '',
    updatedAt: account?.updatedAt ?? '',
    version: account?.version ?? 1,
    deletedAt: null,
  };

  const handleDeletePress = () => {
    if (!account || !onDelete || transactionCount > 0 || deleting) return;
    haptics.selection();
    showConfirm({
      title: `Delete "${account.name}"?`,
      message: 'This will remove this account from your wallet. This action cannot be undone.',
      confirmLabel: 'Delete Account',
      destructive: true,
      onConfirm: async () => {
        setErrorMsg(null);
        setDeleting(true);
        try {
          await onDelete(account);
          haptics.warning();
          onClose();
        } catch (err) {
          haptics.error();
          setErrorMsg(err instanceof Error ? err.message : 'Unable to delete account.');
        } finally {
          setDeleting(false);
        }
      },
    });
  };

  const showBalanceSection = !isEditing || type === 'credit_card';

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={isEditing ? 'Edit Account' : 'New Account'}
      subtitle={
        activeTab === 'design'
          ? 'Choose an issuer, color, and pattern'
          : 'Configure wallet details, balance, and preferences'
      }
      footer={
        <View style={styles.sheetFooter}>
          {account && onArchiveToggle ? (
            <Button
              title={account.isArchived ? 'Restore' : 'Archive'}
              variant="secondary"
              disabled={saving || deleting}
              onPress={async () => {
                await onArchiveToggle(account);
                onClose();
              }}
              leftElement={<Archive size={15} color={colors.textSecondary} />}
            />
          ) : null}
          <Button
            title={isEditing ? 'Save Changes' : 'Create Account'}
            loading={saving}
            disabled={deleting}
            onPress={handleSave}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <View style={styles.body}>
        {/* Live Card Preview */}
        <WalletCard account={previewAccount} masked={masked} fullWidth />

        {/* Section Switcher: Details | Card Design */}
        <SegmentedControl
          options={SHEET_TABS}
          value={activeTab}
          onChange={setActiveTab}
          size="md"
        />

        {activeTab === 'design' ? (
          <CardStylePicker value={cardStyle} onChange={setCardStyle} />
        ) : (
          <View style={styles.sections}>
            {/* Section 1: Identity */}
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                ACCOUNT INFO
              </Text>

              <InputField
                label="Account Name"
                placeholder="e.g. Cash Wallet, Visa Signature"
                value={name}
                onChangeText={setName}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => {
                  if (!isEditing) {
                    openingBalanceRef.current?.focus();
                  } else if (type === 'credit_card') {
                    creditLimitRef.current?.focus();
                  } else {
                    notesRef.current?.focus();
                  }
                }}
              />

              <View style={styles.fieldGroup}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  Account Type
                </Text>
                <View style={styles.chipWrap}>
                  {ALL_ACCOUNT_TYPES.map((item) => {
                    const active = type === item.type;
                    return (
                      <Pressable
                        key={item.type}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          haptics.selection();
                          setType(item.type);
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.accentSoft : colors.surface,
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
            </View>

            {/* Section 2: Balance & Currency / Credit Limit */}
            {showBalanceSection ? (
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                  {!isEditing ? 'BALANCE & CURRENCY' : 'CREDIT LIMIT'}
                </Text>

                {!isEditing ? (
                  <>
                    <View style={styles.fieldGroup}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                        Currency
                      </Text>
                      <View style={styles.chipWrap}>
                        {FEATURED_CURRENCIES.map((code) => {
                          const active = currencyCode === code;
                          return (
                            <Pressable
                              key={code}
                              accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                              onPress={() => {
                                haptics.selection();
                                setCurrencyCode(code);
                              }}
                              style={[
                                styles.chip,
                                {
                                  backgroundColor: active ? colors.accentSoft : colors.surface,
                                  borderColor: active ? colors.accent : colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  TYPOGRAPHY.caption,
                                  { color: active ? colors.accent : colors.textPrimary },
                                ]}
                              >
                                {code}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <InputField
                      ref={openingBalanceRef}
                      label={
                        isLiabilityAccount(type)
                          ? `Current Owed Balance (${currencyCode})`
                          : `Opening Balance (${currencyCode})`
                      }
                      placeholder="0.00"
                      keyboardType="decimal-pad"
                      value={openingBalance}
                      onChangeText={setOpeningBalance}
                      helperText="Opening balance never counts as income or expense."
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() =>
                        (type === 'credit_card' ? creditLimitRef.current : notesRef.current)?.focus()
                      }
                    />
                  </>
                ) : null}

                {type === 'credit_card' ? (
                  <InputField
                    ref={creditLimitRef}
                    label={`Credit Limit (${currencyCode})`}
                    placeholder="e.g. 3000"
                    keyboardType="decimal-pad"
                    value={creditLimit}
                    onChangeText={setCreditLimit}
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => notesRef.current?.focus()}
                  />
                ) : null}
              </View>
            ) : null}

            {/* Section 3: Preferences & Notes */}
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}
            >
              <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                PREFERENCES
              </Text>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary }]}>
                    Include in Net Worth
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                    Count this account toward total wealth metrics.
                  </Text>
                </View>
                <Switch
                  value={includeInNetWorth}
                  onValueChange={setIncludeInNetWorth}
                  trackColor={{ false: colors.borderStrong, true: colors.accent }}
                />
              </View>

              <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

              <InputField
                ref={notesRef}
                label="Notes (Optional)"
                placeholder="Institution, last 4 digits, etc."
                value={notes}
                onChangeText={setNotes}
                returnKeyType="done"
              />
            </View>

            {/* Section 4: Delete Account */}
            {account && onDelete ? (
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}
              >
                <Text style={[TYPOGRAPHY.eyebrow, { color: colors.textTertiary }]}>
                  DELETE ACCOUNT
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                  {transactionCount > 0
                    ? `This account has ${transactionCount} recorded ${transactionCount === 1 ? 'transaction' : 'transactions'}. Delete ${transactionCount === 1 ? 'it' : 'them'} manually before deleting this account.`
                    : 'No transactions are recorded on this account. You can remove it permanently from your wallet.'}
                </Text>
                <Button
                  title="Delete Account"
                  variant="danger"
                  size="sm"
                  fullWidth
                  loading={deleting}
                  disabled={transactionCount > 0 || saving}
                  onPress={handleDeletePress}
                  leftElement={<Trash2 size={15} color={colors.expense} />}
                />
              </View>
            ) : null}
          </View>
        )}

        {errorMsg ? (
          <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{errorMsg}</Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
  },
  sections: {
    gap: SPACING.sm,
  },
  sectionCard: {
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.sm + 2,
    gap: SPACING.sm,
  },
  fieldGroup: {
    gap: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
  },
});
