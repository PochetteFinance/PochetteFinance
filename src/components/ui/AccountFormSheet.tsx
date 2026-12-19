import React, { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Archive, Check, Lock, Trash2 } from 'lucide-react-native';
import { Text } from '@/components/Typography';
import {
  isLiabilityAccount,
  type Account,
  type AccountCardStyle,
  type AccountType,
} from '@/types/domain';
import type { InvestmentAccountMode } from '@/types/investments';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import { FEATURED_CURRENCIES, getCurrencyInfo } from '@/utils/currencies';
import { minorToMajorNumber, parseAmountToMinor } from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { showConfirm } from '@/utils/alert';
import { AppIcon } from '@/utils/icons';
import { AccentSwitch } from './AccentSwitch';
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

const ACCOUNT_TYPE_ROWS = [
  ALL_ACCOUNT_TYPES.slice(0, 3),
  ALL_ACCOUNT_TYPES.slice(3, 6),
  ALL_ACCOUNT_TYPES.slice(6, 9),
] as const;

const CURRENCY_ROWS = [
  FEATURED_CURRENCIES.slice(0, 3),
  FEATURED_CURRENCIES.slice(3, 6),
] as const;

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
  investmentMode?: InvestmentAccountMode;
}

export interface AccountFormSheetProps {
  visible: boolean;
  onClose: () => void;
  account?: Account | null;
  baseCurrency: string;
  masked?: boolean;
  transactionCount?: number;
  hasManualInvestmentAccount?: boolean;
  hasAutomatedInvestmentAccount?: boolean;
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
  hasManualInvestmentAccount = false,
  hasAutomatedInvestmentAccount = false,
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
  const [investmentMode, setInvestmentMode] = useState<InvestmentAccountMode>('manual');
  const [investmentModeModalOpen, setInvestmentModeModalOpen] = useState(false);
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
      setInvestmentModeModalOpen(false);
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
        setInvestmentMode(hasManualInvestmentAccount && !hasAutomatedInvestmentAccount ? 'automated' : 'manual');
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
  const isLockedInvestment = isEditing && account?.type === 'investment';
  const bothInvestmentSlotsUsed =
    !isEditing && type === 'investment' && hasManualInvestmentAccount && hasAutomatedInvestmentAccount;

  const selectInvestmentMode = (nextMode: InvestmentAccountMode) => {
    if (nextMode === 'manual' && hasManualInvestmentAccount) return;
    if (nextMode === 'automated' && hasAutomatedInvestmentAccount) return;
    haptics.selection();
    setType('investment');
    setInvestmentMode(nextMode);
    if (
      !name.trim() ||
      name.trim() === 'Manual Investments' ||
      name.trim() === 'Automated Investments'
    ) {
      setName(nextMode === 'manual' ? 'Manual Investments' : 'Automated Investments');
    }
    setCardStyle(nextMode === 'manual' ? 'amethyst:orbit' : 'obsidian:circuit');
    setErrorMsg(null);
    setInvestmentModeModalOpen(false);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (bothInvestmentSlotsUsed) {
      haptics.error();
      setErrorMsg('You already have both Manual and Automated Investment cards.');
      return;
    }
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

    const parsedOpening =
      !isEditing && type === 'investment'
        ? 0
        : openingBalance.trim()
          ? (parseAmountToMinor(openingBalance, currencyCode, true) ?? 0)
          : 0;
    const normalizedOpening =
      isLiabilityAccount(type) && parsedOpening > 0 ? -parsedOpening : parsedOpening;

    const effectiveType: AccountType = isLockedInvestment ? 'investment' : type;
    const effectiveIcon = isLockedInvestment ? 'trending-up' : typeMeta.icon;

    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        type: effectiveType,
        currencyCode,
        openingBalanceMinor: normalizedOpening,
        creditLimitMinor: parsedLimit,
        icon: effectiveIcon,
        cardStyle,
        includeInNetWorth,
        notes: notes.trim() || null,
        investmentMode: !isEditing && effectiveType === 'investment' ? investmentMode : undefined,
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
        <WalletCard
          account={previewAccount}
          masked={masked}
          fullWidth
          investmentMode={!isEditing && type === 'investment' ? investmentMode : undefined}
        />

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
                <View style={styles.fieldHeaderRow}>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    Account Type
                  </Text>
                  <View style={[styles.activePill, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.activePillText, { color: colors.accent }]}>
                      {isLockedInvestment ? 'Investment' : typeMeta.label}
                    </Text>
                  </View>
                </View>
                {isLockedInvestment ? (
                  <View
                    style={[
                      styles.lockedTypeBox,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={styles.lockedTypeRow}>
                      <View
                        style={[
                          styles.typeIconBadge,
                          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                        ]}
                      >
                        <AppIcon name="trending-up" size={15} color={colors.textPrimary} />
                      </View>
                      <Text
                        style={[
                          TYPOGRAPHY.callout,
                          { color: colors.textPrimary, fontWeight: '600', flex: 1 },
                        ]}
                      >
                        Investment
                      </Text>
                      <Lock size={14} color={colors.textTertiary} />
                    </View>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 17 }]}>
                      Investment cards stay as Investment and cannot be switched to another type. Delete this card below if you want to remove it.
                    </Text>
                  </View>
                ) : (
                  <View accessibilityRole="radiogroup" style={styles.tileGrid}>
                  {ACCOUNT_TYPE_ROWS.map((row, rowIdx) => (
                    <View key={rowIdx} style={styles.tileRow}>
                      {row.map((item) => {
                        const active = type === item.type;
                        const investmentUnavailable =
                          item.type === 'investment' &&
                          !isEditing &&
                          hasManualInvestmentAccount &&
                          hasAutomatedInvestmentAccount;
                        return (
                          <Pressable
                            key={item.type}
                            accessibilityRole="radio"
                            accessibilityLabel={item.label}
                            accessibilityState={{ checked: active, disabled: investmentUnavailable }}
                            disabled={investmentUnavailable}
                            onPress={() => {
                              if (!isEditing && item.type === 'investment') {
                                if (hasManualInvestmentAccount && hasAutomatedInvestmentAccount) {
                                  haptics.error();
                                  setErrorMsg(
                                    'You already have both Manual and Automated investment accounts (max 2).',
                                  );
                                  return;
                                }
                                haptics.selection();
                                setErrorMsg(null);
                                setInvestmentModeModalOpen(true);
                                return;
                              }
                              haptics.selection();
                              setType(item.type);
                            }}
                            style={({ pressed }) => [
                              styles.typeTile,
                              {
                                backgroundColor: active ? colors.accentSoft : colors.surface,
                                borderColor: active ? colors.accent : colors.border,
                                opacity: investmentUnavailable ? 0.42 : pressed ? 0.78 : 1,
                              },
                            ]}
                          >
                            {active ? (
                              <View style={styles.tileCheck}>
                                <Check size={11} color={colors.accent} strokeWidth={2.8} />
                              </View>
                            ) : null}
                            <View
                              style={[
                                styles.typeIconBadge,
                                {
                                  backgroundColor: active ? colors.surface : colors.surfaceSubtle,
                                  borderColor: active ? colors.accent : colors.border,
                                },
                              ]}
                            >
                              <AppIcon
                                name={item.icon}
                                size={15}
                                color={active ? colors.accent : colors.textSecondary}
                              />
                            </View>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.typeTileLabel,
                                {
                                  color: active ? colors.accent : colors.textPrimary,
                                  fontWeight: active ? '600' : '500',
                                },
                              ]}
                            >
                              {item.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
                )}

                {!isEditing && type === 'investment' ? (
                  <View
                    style={[
                      styles.selectedModeRow,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                        Investment Mode
                      </Text>
                      <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '600' }]}>
                        {investmentMode === 'manual' ? 'Manual' : 'Automated'}
                      </Text>
                    </View>
                    {!(hasManualInvestmentAccount || hasAutomatedInvestmentAccount) ? (
                      <Pressable
                        onPress={() => {
                          haptics.selection();
                          setInvestmentModeModalOpen(true);
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                      >
                        <Text style={[TYPOGRAPHY.caption, { color: colors.accent, fontWeight: '600' }]}>
                          Change
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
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
                      <View style={styles.fieldHeaderRow}>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                          Currency
                        </Text>
                        <View style={[styles.activePill, { backgroundColor: colors.accentSoft }]}>
                          <Text style={[styles.activePillText, { color: colors.accent }]}>
                            {getCurrencyInfo(currencyCode).name}
                          </Text>
                        </View>
                      </View>
                      <View accessibilityRole="radiogroup" style={styles.tileGrid}>
                        {CURRENCY_ROWS.map((row, rowIdx) => (
                          <View key={rowIdx} style={styles.tileRow}>
                            {row.map((code) => {
                              const info = getCurrencyInfo(code);
                              const active = currencyCode === code;
                              const showDistinctSymbol = info.symbol !== info.code;
                              return (
                                <Pressable
                                  key={code}
                                  accessibilityRole="radio"
                                  accessibilityLabel={`${info.code} ${info.name}`}
                                  accessibilityState={{ checked: active }}
                                  onPress={() => {
                                    haptics.selection();
                                    setCurrencyCode(code);
                                  }}
                                  style={({ pressed }) => [
                                    styles.currencyTile,
                                    {
                                      backgroundColor: active ? colors.accentSoft : colors.surface,
                                      borderColor: active ? colors.accent : colors.border,
                                      opacity: pressed ? 0.78 : 1,
                                    },
                                  ]}
                                >
                                  <View style={styles.currencyTopRow}>
                                    <Text
                                      style={[
                                        styles.currencyCode,
                                        { color: active ? colors.accent : colors.textPrimary },
                                      ]}
                                    >
                                      {info.code}
                                    </Text>
                                    {active ? (
                                      <Check size={12} color={colors.accent} strokeWidth={2.8} />
                                    ) : showDistinctSymbol ? (
                                      <Text
                                        style={[
                                          styles.currencySymbol,
                                          { color: colors.textTertiary },
                                        ]}
                                      >
                                        {info.symbol}
                                      </Text>
                                    ) : null}
                                  </View>
                                  <Text
                                    numberOfLines={1}
                                    style={[
                                      styles.currencyName,
                                      { color: active ? colors.textPrimary : colors.textTertiary },
                                    ]}
                                  >
                                    {info.name}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        ))}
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
                <AccentSwitch
                  value={includeInNetWorth}
                  onValueChange={(val) => {
                    haptics.selection();
                    setIncludeInNetWorth(val);
                  }}
                  accessibilityLabel="Include in Net Worth"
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

      {/* Popup asking whether the new investment account is Automated or Manual */}
      <Modal
        visible={investmentModeModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setInvestmentModeModalOpen(false)}
      >
        <View style={styles.modeModalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setInvestmentModeModalOpen(false)}
          />
          <View
            style={[
              styles.modeModalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={{ gap: 4 }}>
              <Text style={[TYPOGRAPHY.headline, { color: colors.textPrimary }]}>
                Choose Investment Type
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 18 }]}>
                Do you want this investment account to be Manual or Automated? You can have 1 of each (max 2).
              </Text>
            </View>

            <View style={{ gap: SPACING.sm }}>
              <Pressable
                onPress={() => selectInvestmentMode('manual')}
                disabled={hasManualInvestmentAccount}
                style={({ pressed }) => [
                  styles.modeOptionCard,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor:
                      type === 'investment' && investmentMode === 'manual' && !hasManualInvestmentAccount
                        ? colors.accent
                        : colors.border,
                    opacity: hasManualInvestmentAccount ? 0.45 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={styles.modeOptionHeader}>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
                    Manual
                  </Text>
                  {hasManualInvestmentAccount ? (
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Already created
                    </Text>
                  ) : null}
                </View>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 17 }]}>
                  Track your own holdings, entry prices, Buy/Sell &amp; Watchlist.
                </Text>
              </Pressable>

              <Pressable
                onPress={() => selectInvestmentMode('automated')}
                disabled={hasAutomatedInvestmentAccount}
                style={({ pressed }) => [
                  styles.modeOptionCard,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor:
                      type === 'investment' &&
                      investmentMode === 'automated' &&
                      !hasAutomatedInvestmentAccount
                        ? colors.accent
                        : colors.border,
                    opacity: hasAutomatedInvestmentAccount ? 0.45 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={styles.modeOptionHeader}>
                  <Text style={[TYPOGRAPHY.callout, { color: colors.textPrimary, fontWeight: '700' }]}>
                    Automated
                  </Text>
                  {hasAutomatedInvestmentAccount ? (
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      Already created
                    </Text>
                  ) : null}
                </View>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 17 }]}>
                  Connect your read-only Binance API for automatic live balance sync.
                </Text>
              </Pressable>
            </View>

            <Button
              title="Cancel"
              variant="secondary"
              size="sm"
              fullWidth
              onPress={() => setInvestmentModeModalOpen(false)}
            />
          </View>
        </View>
      </Modal>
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
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  activePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  activePillText: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 14,
  },
  tileGrid: {
    gap: 8,
  },
  lockedTypeBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.sm + 2,
    gap: SPACING.xs + 2,
  },
  lockedTypeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  selectedModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 4,
    marginTop: 4,
  },
  modeModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modeModalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  modeOptionCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  modeOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  tileRow: {
    flexDirection: 'row',
    gap: 8,
  },
  typeTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: RADII.sm,
    borderWidth: 1,
    gap: 6,
    position: 'relative',
  },
  tileCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  typeIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeTileLabel: {
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: 'center',
  },
  currencyTile: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: RADII.sm,
    borderWidth: 1,
    gap: 2,
  },
  currencyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  currencyCode: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 17,
  },
  currencySymbol: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  currencyName: {
    fontSize: 10.5,
    lineHeight: 14,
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
