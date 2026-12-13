import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/Typography';
import { router } from 'expo-router';
import { Archive, ArrowLeft, Plus } from 'lucide-react-native';
import {
  isLiabilityAccount,
  type Account,
  type AccountCardStyle,
  type AccountType,
} from '@/types/domain';
import { useTheme, RADII, SPACING, TYPOGRAPHY, WALLET_CARD_PALETTES } from '@/theme';
import { useResponsive, safeGoBack } from '@/hooks/useResponsive';
import { ResponsiveHeader } from '@/components/web/DesktopPage';
import { useFinanceStore } from '@/store/useFinanceStore';
import { FEATURED_CURRENCIES } from '@/utils/currencies';
import {
  convertMinorAmount,
  formatMoney,
  minorToMajorNumber,
  parseAmountToMinor,
  resolveExchangeRate,
} from '@/utils/money';
import { haptics } from '@/utils/haptics';
import { AppIcon } from '@/utils/icons';
import {
  AnimatedBalance,
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  InputField,
  MetricPill,
  ScreenContainer,
  SectionHeader,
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

export default function AccountsIndexScreen() {
  const { colors } = useTheme();
  const { isDesktop } = useResponsive();
  const accounts = useFinanceStore((s) => s.accounts);
  const exchangeRates = useFinanceStore((s) => s.exchangeRates);
  const settings = useFinanceStore((s) => s.settings);
  const addAccount = useFinanceStore((s) => s.addAccount);
  const updateAccount = useFinanceStore((s) => s.updateAccount);
  const archiveAccount = useFinanceStore((s) => s.archiveAccount);
  const updateSettings = useFinanceStore((s) => s.updateSettings);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  // Form states
  const openingBalanceRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const creditLimitRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notesRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [currencyCode, setCurrencyCode] = useState(settings.baseCurrency);
  const [openingBalance, setOpeningBalance] = useState('');
  const [creditLimit, setCreditLimit] = useState('');
  const [cardStyle, setCardStyle] = useState<AccountCardStyle>('obsidian');
  const [includeInNetWorth, setIncludeInNetWorth] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    setName('');
    setType('bank');
    setCurrencyCode(baseCurrency);
    setOpeningBalance('');
    setCreditLimit('');
    setCardStyle('obsidian');
    setIncludeInNetWorth(true);
    setNotes('');
    setErrorMsg(null);
    setSheetOpen(true);
  };

  const openEditModal = (acc: Account) => {
    haptics.selection();
    setEditingAccount(acc);
    setName(acc.name);
    setType(acc.type);
    setCurrencyCode(acc.currencyCode);
    setOpeningBalance(String(minorToMajorNumber(acc.openingBalanceMinor, acc.currencyCode)));
    setCreditLimit(
      acc.creditLimitMinor
        ? String(minorToMajorNumber(acc.creditLimitMinor, acc.currencyCode))
        : '',
    );
    setCardStyle(acc.cardStyle);
    setIncludeInNetWorth(acc.includeInNetWorth);
    setNotes(acc.notes ?? '');
    setErrorMsg(null);
    setSheetOpen(true);
  };

  const handleSaveAccount = async () => {
    setErrorMsg(null);
    if (!name.trim()) {
      haptics.error();
      setErrorMsg('Please enter an account name.');
      return;
    }

    const typeMeta = ALL_ACCOUNT_TYPES.find((t) => t.type === type) ?? ALL_ACCOUNT_TYPES[0];
    const parsedLimit =
      type === 'credit_card' && creditLimit.trim()
        ? parseAmountToMinor(creditLimit, currencyCode)
        : null;

    setSaving(true);
    try {
      if (editingAccount) {
        await updateAccount(editingAccount.id, {
          name: name.trim(),
          type,
          icon: typeMeta.icon,
          cardStyle,
          creditLimitMinor: parsedLimit,
          includeInNetWorth,
          notes: notes.trim() || null,
        });
      } else {
        const parsedOpening = openingBalance.trim()
          ? parseAmountToMinor(openingBalance, currencyCode, true) ?? 0
          : 0;
        // Liability accounts store owed debt as negative minor units
        const normalizedOpening =
          isLiabilityAccount(type) && parsedOpening > 0
            ? -parsedOpening
            : parsedOpening;

        await addAccount({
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
      }

      haptics.success();
      setSheetOpen(false);
    } catch (err) {
      haptics.error();
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer scroll header={isDesktop ? (
      <ResponsiveHeader
        title="Accounts & Net Worth"
        hideBackOnDesktop
        right={(
          <Button
            title="Add Account"
            size="sm"
            onPress={openAddModal}
            leftElement={<Plus size={16} color={colors.onAccent} strokeWidth={2.4} />}
          />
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
              <View key={acc.id} style={isDesktop ? styles.desktopCardCell : undefined}>
                <WalletCard
                  account={acc}
                  masked={masked}
                  fullWidth
                  onPress={() =>
                    router.push({ pathname: '/accounts/[id]', params: { id: acc.id } })
                  }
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
              <WalletCard
                key={acc.id}
                account={acc}
                masked={masked}
                fullWidth
                onPress={() =>
                  router.push({ pathname: '/accounts/[id]', params: { id: acc.id } })
                }
                onLongPress={() => openEditModal(acc)}
              />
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
                  <View style={{ flex: 1 }}>
                    <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textPrimary }]}>
                      {acc.name}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textTertiary }]}>
                      {formatMoney(acc.currentBalanceMinor, acc.currencyCode, { masked })}
                    </Text>
                  </View>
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
      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingAccount ? 'Edit Account' : 'New Account'}
        subtitle="Configure wallet type, currency, and card finish"
        footer={
          <View style={styles.sheetFooter}>
            {editingAccount ? (
              <Button
                title="Archive"
                variant="danger"
                onPress={async () => {
                  await archiveAccount(editingAccount.id, true);
                  setSheetOpen(false);
                }}
                leftElement={<Archive size={15} color={colors.expense} />}
              />
            ) : null}
            <Button
              title={editingAccount ? 'Save Changes' : 'Create Account'}
              loading={saving}
              onPress={handleSaveAccount}
              style={{ flex: 1 }}
            />
          </View>
        }
      >
        <View style={{ gap: SPACING.md }}>
          {/* Live Card Preview */}
          <WalletCard
            account={{
              id: editingAccount?.id ?? 'preview',
              name: name.trim() || (editingAccount ? editingAccount.name : 'My Account'),
              type,
              currencyCode,
              openingBalanceMinor: editingAccount?.openingBalanceMinor ?? 0,
              currentBalanceMinor: editingAccount
                ? editingAccount.currentBalanceMinor
                : (() => {
                    const parsed = parseAmountToMinor(openingBalance, currencyCode) ?? 0;
                    return isLiabilityAccount(type) ? -Math.abs(parsed) : parsed;
                  })(),
              creditLimitMinor:
                type === 'credit_card'
                  ? (parseAmountToMinor(creditLimit, currencyCode) ?? null)
                  : null,
              icon: ALL_ACCOUNT_TYPES.find((item) => item.type === type)?.icon ?? 'wallet',
              cardStyle,
              includeInNetWorth,
              isArchived: false,
              sortOrder: 0,
              notes: null,
              createdAt: '',
              updatedAt: '',
              version: 1,
              deletedAt: null,
            }}
            fullWidth
          />

          {/* Card Style Picker */}
          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Card color</Text>
            <View style={styles.chipWrap}>
              {CARD_STYLES.map((c) => {
                const active = cardStyle === c.style;
                const swatch = WALLET_CARD_PALETTES[c.style].bg[0];
                return (
                  <Pressable
                    key={c.style}
                    accessibilityRole="button"
                    accessibilityLabel={c.label}
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      haptics.selection();
                      setCardStyle(c.style);
                    }}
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
                        { backgroundColor: swatch, borderColor: colors.borderStrong },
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

          <InputField
            label="Account Name"
            placeholder="e.g. Cash Wallet, Visa Signature"
            value={name}
            onChangeText={setName}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => {
              if (!editingAccount) {
                openingBalanceRef.current?.focus();
              } else if (type === 'credit_card') {
                creditLimitRef.current?.focus();
              } else {
                notesRef.current?.focus();
              }
            }}
          />

          <View style={{ gap: 8 }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Account Type</Text>
            <View style={styles.chipWrap}>
              {ALL_ACCOUNT_TYPES.map((item) => {
                const active = type === item.type;
                return (
                  <Pressable
                    key={item.type}
                    onPress={() => {
                      haptics.selection();
                      setType(item.type);
                    }}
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

          {!editingAccount ? (
            <>
              <View style={{ gap: 8 }}>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>Currency</Text>
                <View style={styles.chipWrap}>
                  {FEATURED_CURRENCIES.map((code) => {
                    const active = currencyCode === code;
                    return (
                      <Pressable
                        key={code}
                        onPress={() => {
                          haptics.selection();
                          setCurrencyCode(code);
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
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

          <InputField
            ref={notesRef}
            label="Notes (Optional)"
            placeholder="Institution, last 4 digits, etc."
            value={notes}
            onChangeText={setNotes}
            returnKeyType="done"
          />

          {errorMsg ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.expense }]}>{errorMsg}</Text>
          ) : null}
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
    gap: SPACING.sm,
  },
});
